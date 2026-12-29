-- Rollback of 202612240004_stage5_files_duplicate. Run only with the owner's authorisation, newest first (before
-- 202612240003_rollback.sql). Restores the previous bucket limit and the three patched bodies, drops the duplication
-- functions. Not undone (business data): tasks created as copies and their copied attachments stay ordinary tasks / files.
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240005_prior') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612240005 first'; END IF;
END $$;
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT signature,definition FROM app_private.migration_202612240004_prior WHERE signature NOT LIKE 'bucket:%' LOOP EXECUTE r.definition; END LOOP;
 UPDATE storage.buckets b SET file_size_limit=nullif(p.definition,'')::bigint FROM app_private.migration_202612240004_prior p
  WHERE p.signature='bucket:tasks-private' AND b.id='tasks-private';
END $$;
DROP TABLE app_private.migration_202612240004_prior;
DROP FUNCTION app_private.task_duplicate(jsonb,uuid);
DROP FUNCTION app_private.task_copy_node(public."Tasks",bigint,text,jsonb,uuid);
DROP FUNCTION app_private.task_file_copy(jsonb,uuid);
COMMIT;
