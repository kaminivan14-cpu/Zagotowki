-- Rollback of 202612240006_stage5_role_journal (run first, before 202612240005_rollback.sql): tasks_roles without the log.
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240007_prior') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612240007 first'; END IF;
END $$;
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT definition FROM app_private.migration_202612240006_prior LOOP EXECUTE r.definition; END LOOP;
END $$;
DROP TABLE app_private.migration_202612240006_prior;
COMMIT;
