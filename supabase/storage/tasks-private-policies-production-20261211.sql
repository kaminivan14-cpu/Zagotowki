-- PRODUCTION ONLY (ssheqxdgsmndiutthxvd) — operator step in Supabase Dashboard > SQL editor (owner request 2026-12-11,
-- Production audit finding for РБ-020 / У-011). storage.objects belongs to supabase_storage_admin, so the CLI database
-- login (postgres) cannot change its policies; run this in the Dashboard.
-- Same change as tasks-private-policies-202611140001.sql (decision D-47), for Production's Dashboard-named policy
-- «tasks_file_select 1iuorb8_0»: only the USING expression of that policy changes; the insert policy, the bucket, objects
-- and metadata are untouched; no data is read, changed or removed.
--   Before: own folder OR public.tasks_storage_read(name) -> the uploader could still read the file of a deleted task (or
--           a removed attachment) until the 30-day purge, even without the right to see it in the Trash.
--   After:  public.tasks_storage_select(name)              -> registered files follow the server read rule
--           (app_private.task_file_read); not yet registered uploads stay readable in the uploader's own folder only.
-- Production had 0 objects in bucket tasks-private on 2026-12-11, so no current file access changes.
-- Rollback (restores the previous rule, including the exposure):
--   ALTER POLICY "tasks_file_select 1iuorb8_0" ON storage.objects USING (bucket_id = 'tasks-private'
--     AND app_private.has_permission('tasks.access')
--     AND ((storage.foldername(name))[1] = auth.uid()::text OR public.tasks_storage_read(name)));
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.production_module_releases') IS NULL
  OR NOT EXISTS (SELECT FROM app_private.production_module_releases WHERE release = 'work_stage3_v1') THEN
  RAISE EXCEPTION 'STOP: this is not the Production database';
 END IF;
 IF EXISTS (SELECT FROM app_private.production_module_releases WHERE release = 'tasks_file_select_d47_v1') THEN
  RAISE EXCEPTION 'STOP: already applied (tasks_file_select_d47_v1)';
 END IF;
 IF to_regprocedure('public.tasks_storage_select(text)') IS NULL THEN
  RAISE EXCEPTION 'STOP: public.tasks_storage_select(text) is missing';
 END IF;
 IF NOT EXISTS (SELECT FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
                AND policyname = 'tasks_file_select 1iuorb8_0' AND cmd = 'SELECT'
                AND qual LIKE '%tasks_storage_read%' AND qual LIKE '%foldername%') THEN
  RAISE EXCEPTION 'STOP: «tasks_file_select 1iuorb8_0» differs from the expected old definition; review it manually';
 END IF;
 IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND cmd = 'SELECT'
      AND coalesce(qual, '') LIKE '%tasks-private%') <> 1 THEN
  RAISE EXCEPTION 'STOP: expected exactly one SELECT policy for bucket tasks-private';
 END IF;
END $$;
ALTER POLICY "tasks_file_select 1iuorb8_0" ON storage.objects
USING (
  bucket_id = 'tasks-private'
  AND app_private.has_permission('tasks.access')
  AND public.tasks_storage_select(name)
);
INSERT INTO app_private.production_module_releases(release, manifest, applied_at)
VALUES ('tasks_file_select_d47_v1', jsonb_build_object(
  'scope', 'storage.objects policy «tasks_file_select 1iuorb8_0»: read rule of D-47 (public.tasks_storage_select)',
  'reason', 'Production audit 2026-12-11: uploader could read files of deleted tasks (РБ-020 / У-011)',
  'file', 'supabase/storage/tasks-private-policies-production-20261211.sql',
  'rollback', 'ALTER POLICY back to own folder OR public.tasks_storage_read(name) (see the file header)',
  'requested_by', 'owner request 2026-12-11'), now());
COMMIT;
-- Verification (expected: one row, using = … tasks_storage_select(name) …)
SELECT policyname, cmd, qual FROM pg_policies
WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname LIKE 'tasks_file_%';
