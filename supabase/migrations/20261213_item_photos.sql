-- Menu photos (Tee, run 7): one photo per item, in the private Storage bucket "item-photos" at <shop id>/<item id>-<ts>.jpg.
-- The bucket is made on live by hand (PGlite has no storage schema), and only the service role reads or writes it:
--   insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
--   values ('item-photos', 'item-photos', false, 2097152, array['image/jpeg','image/png','image/webp']) on conflict do nothing;
alter table items add column if not exists photo_path text;
