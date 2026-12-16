begin;
create table public.noggy_sync_devices (
 owner_id uuid not null references auth.users(id) on delete cascade,
 device_id uuid not null,
 device_name text not null check(device_name in ('iPhone','iPad','PC','Android','その他の端末')),
 primary key(owner_id,device_id)
);
alter table public.noggy_sync_devices enable row level security;
revoke all on public.noggy_sync_devices from public,anon,authenticated;
grant select,insert,update on public.noggy_sync_devices to authenticated;
create policy noggy_device_read on public.noggy_sync_devices for select to authenticated using ((select auth.uid())=owner_id and (select noggy_private.can_sync()));
create policy noggy_device_insert on public.noggy_sync_devices for insert to authenticated with check ((select auth.uid())=owner_id and (select noggy_private.can_sync()));
create policy noggy_device_update on public.noggy_sync_devices for update to authenticated using ((select auth.uid())=owner_id and (select noggy_private.can_sync())) with check ((select auth.uid())=owner_id and (select noggy_private.can_sync()));
commit;