begin;
create function noggy_private.can_sync() returns boolean language sql stable security definer set search_path = ''
as $$ select auth.uid() is not null and exists(select 1 from noggy_private.allowed_users where user_id=auth.uid()) $$;
revoke all on function noggy_private.can_sync() from public, anon, authenticated;
grant execute on function noggy_private.can_sync() to authenticated;
create function public.noggy_sync_access() returns boolean language sql stable security invoker set search_path = ''
as $$ select noggy_private.can_sync() $$;
revoke all on function public.noggy_sync_access() from public, anon, authenticated;
grant execute on function public.noggy_sync_access() to authenticated;
alter policy noggy_read_own on public.noggy_documents using ((select auth.uid())=owner_id and (select noggy_private.can_sync()));
alter policy noggy_read_own on public.noggy_document_versions using ((select auth.uid())=owner_id and (select noggy_private.can_sync()));
-- Existing dashboard-created event trigger function is not a public RPC.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
commit;