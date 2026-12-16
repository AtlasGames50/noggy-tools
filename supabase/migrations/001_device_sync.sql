-- Noggy Tools private device sync, migration 001.
-- Apply in a dedicated Supabase project after reviewing and testing.
begin;
create table if not exists public.noggy_documents (
  owner_id uuid not null references auth.users(id) on delete cascade,
  document_key text not null check (document_key in (
    'order.draft','equipment.list','equipment.history','invoice.draft',
    'invoice.profile','invoice.history','labor.state','expense.state')),
  version bigint not null check (version > 0),
  payload jsonb not null check (jsonb_typeof(payload) in ('object','array') and octet_length(payload::text) <= 4194304),
  device_id uuid not null,
  updated_at timestamptz not null default now(),
  primary key (owner_id, document_key)
);
create table if not exists public.noggy_document_versions (
  owner_id uuid not null,
  document_key text not null,
  version bigint not null,
  payload jsonb not null,
  device_id uuid not null,
  updated_at timestamptz not null,
  primary key (owner_id, document_key, version),
  foreign key (owner_id, document_key)
    references public.noggy_documents(owner_id, document_key) on delete cascade
);
alter table public.noggy_documents enable row level security;
alter table public.noggy_document_versions enable row level security;
revoke all on public.noggy_documents, public.noggy_document_versions from public, anon, authenticated;
grant select on public.noggy_documents, public.noggy_document_versions to authenticated;
drop policy if exists noggy_read_own on public.noggy_documents;
create policy noggy_read_own on public.noggy_documents for select to authenticated
  using ((select auth.uid()) = owner_id);
drop policy if exists noggy_read_own on public.noggy_document_versions;
create policy noggy_read_own on public.noggy_document_versions for select to authenticated
  using ((select auth.uid()) = owner_id);
-- Writes only via compare-and-swap. Never accept an owner_id from the client.
create schema if not exists noggy_private;
revoke all on schema noggy_private from public, anon, authenticated;
grant usage on schema noggy_private to authenticated;
create table noggy_private.allowed_users (user_id uuid primary key references auth.users(id) on delete cascade);
alter table noggy_private.allowed_users enable row level security;
revoke all on noggy_private.allowed_users from public, anon, authenticated;
create or replace function noggy_private.noggy_save_document(
  p_key text, p_expected_version bigint, p_payload jsonb, p_device_id uuid
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  doc public.noggy_documents%rowtype;
begin
  if uid is null or not exists(select 1 from noggy_private.allowed_users where user_id=uid) then raise exception 'account not authorized' using errcode='42501'; end if;
  if p_key is null or p_key not in ('order.draft','equipment.list','equipment.history','invoice.draft',
    'invoice.profile','invoice.history','labor.state','expense.state')
    or p_expected_version is null or p_expected_version < 0 or p_device_id is null
    or p_payload is null or jsonb_typeof(p_payload) not in ('object','array')
    or octet_length(p_payload::text) > 4194304 then
    raise exception 'invalid document' using errcode='22023';
  end if;
  if p_expected_version = 0 then
    insert into public.noggy_documents(owner_id,document_key,version,payload,device_id)
    values(uid,p_key,1,p_payload,p_device_id)
    on conflict (owner_id,document_key) do nothing returning * into doc;
  else
    update public.noggy_documents set version=version+1,payload=p_payload,
      device_id=p_device_id,updated_at=now()
    where owner_id=uid and document_key=p_key and version=p_expected_version
    returning * into doc;
  end if;
  if found then
    insert into public.noggy_document_versions(owner_id,document_key,version,payload,device_id,updated_at)
    values(doc.owner_id,doc.document_key,doc.version,doc.payload,doc.device_id,doc.updated_at);
    return jsonb_build_object('status','saved','document',to_jsonb(doc));
  end if;
  select * into doc from public.noggy_documents where owner_id=uid and document_key=p_key;
  return jsonb_build_object('status','conflict','document',case when found then to_jsonb(doc) else null end);
end;
$$;
revoke all on function noggy_private.noggy_save_document(text,bigint,jsonb,uuid) from public, anon, authenticated;
grant execute on function noggy_private.noggy_save_document(text,bigint,jsonb,uuid) to authenticated;
create or replace function public.noggy_save_document(p_key text,p_expected_version bigint,p_payload jsonb,p_device_id uuid)
returns jsonb language sql security invoker set search_path = ''
as $$ select noggy_private.noggy_save_document(p_key,p_expected_version,p_payload,p_device_id) $$;
revoke all on function public.noggy_save_document(text,bigint,jsonb,uuid) from public, anon, authenticated;
grant execute on function public.noggy_save_document(text,bigint,jsonb,uuid) to authenticated;
commit;
