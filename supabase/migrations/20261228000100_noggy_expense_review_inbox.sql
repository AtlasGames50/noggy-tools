create table public.noggy_expense_inbox (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 source_hash text check(source_hash ~ '^[0-9a-f]{64}$'),
 request_text text check(length(request_text) between 1 and 16000),
 drafts jsonb check(jsonb_typeof(drafts)='array' and jsonb_array_length(drafts) between 1 and 200 and octet_length(drafts::text)<=200000),
 check (drafts is not null or request_text is not null)
);
create index noggy_inbox_owner on public.noggy_expense_inbox(owner_id,created_at);
create unique index noggy_inbox_original on public.noggy_expense_inbox(owner_id,source_hash) where source_hash is not null;
alter table public.noggy_expense_inbox enable row level security;
revoke all on public.noggy_expense_inbox from public,anon,authenticated;
grant select,delete on public.noggy_expense_inbox to authenticated;
grant insert (source_hash,request_text) on public.noggy_expense_inbox to authenticated;
create policy my_expense_inbox on public.noggy_expense_inbox for all to authenticated using(owner_id=(select auth.uid()) and (select public.noggy_sync_access())) with check(owner_id=(select auth.uid()) and (select public.noggy_sync_access()));