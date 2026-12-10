-- ROLLBACK of supabase/migrations/202611210003_recurring_propagate_version.sql  —  TEST PROJECT ONLY (meuzkduxttjcuiynsnaa).
-- NEVER run against production. Restores the exact previous app_private.rt_propagate saved by the migration (template
-- saves then again bump instance versions without a history entry). No data row is touched.
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202611210003_prior') IS NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: 202611210003 is not applied'; END IF;
END $$;
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT definition FROM app_private.migration_202611210003_prior LOOP EXECUTE r.definition; END LOOP;
END $$;
DROP TABLE app_private.migration_202611210003_prior;
COMMIT;
