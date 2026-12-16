begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('noggy-receipts','noggy-receipts',false,10485760,array['image/jpeg','image/png','image/heic','image/heif','application/pdf']);
create policy noggy_receipts_read on storage.objects for select to authenticated using (
 bucket_id='noggy-receipts' and (select noggy_private.can_sync()) and (storage.foldername(name))[1]=(select auth.uid())::text
);
create policy noggy_receipts_insert on storage.objects for insert to authenticated with check (
 bucket_id='noggy-receipts' and (select noggy_private.can_sync()) and (storage.foldername(name))[1]=(select auth.uid())::text
 and name ~ '^[0-9a-f-]{36}/[0-9a-f]{64}\.(jpg|png|heic|heif|pdf)$'
);
commit;