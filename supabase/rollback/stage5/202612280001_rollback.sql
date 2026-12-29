-- Rollback of 202612280001_stage5_unchanged_commands (run first, before 202612240012_rollback.sql; after
-- 202612280002_rollback.sql): the dispatcher calls every command directly again; a field command with the same value
-- raises the version again. Nothing to keep (no data was written by the migration).
BEGIN;
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT definition FROM app_private.migration_202612280001_prior LOOP EXECUTE r.definition; END LOOP;
END $$;
DROP FUNCTION app_private.task_dispatch_unchanged(text,jsonb,uuid);
DROP FUNCTION app_private.task_change_state(bigint);
DROP TABLE app_private.migration_202612280001_prior;
COMMIT;
