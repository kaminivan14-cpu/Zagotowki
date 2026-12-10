-- ROLLBACK of supabase/migrations/202611210001_plan2_remediation.sql  —  TEST PROJECT ONLY (meuzkduxttjcuiynsnaa).
-- NEVER run against production. Restores the exact previous definitions saved by the migration (trashed-task files and
-- activity readable again by every former reader; employee creation again possible without an e-mail and through the
-- legacy auth_save_employee call; managers again refused by the Work admin command). No data row is touched: employees
-- created after the migration keep their e-mail, trashed tasks stay in the trash.
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202611210001_prior') IS NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: 202611210001 is not applied'; END IF;
END $$;
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT definition FROM app_private.migration_202611210001_prior LOOP EXECUTE r.definition; END LOOP;
END $$;
DROP FUNCTION app_private.ea_employee_save(jsonb,uuid);
ALTER FUNCTION app_private.ea_employee_save_20261121(jsonb,uuid) RENAME TO ea_employee_save;
DROP FUNCTION app_private.task_trash_readable(public."Tasks");
DROP TABLE app_private.migration_202611210001_prior;
COMMIT;
