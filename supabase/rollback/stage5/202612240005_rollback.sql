-- Rollback of 202612240005_stage5_duplicate_parent (run before 202612240004_rollback.sql): restores task_duplicate.
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240006_prior') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612240006 first'; END IF;
END $$;
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT definition FROM app_private.migration_202612240005_prior LOOP EXECUTE r.definition; END LOOP;
END $$;
DROP TABLE app_private.migration_202612240005_prior;
COMMIT;
