-- ROLLBACK of supabase/migrations/202611190008_owner_hierarchy.sql  —  TEST PROJECT ONLY (meuzkduxttjcuiynsnaa).
-- NEVER run against production. Restores the exact previous function definitions saved by the migration, removes only
-- the permission rows the migration inserted, and drops the guard. No employee row is touched (the migration changed
-- none). After this rollback an administrator can again manage owner/administrator accounts (P-6 reopens).
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202611190008_prior') IS NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: 202611190008 is not applied'; END IF;
END $$;
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT definition FROM app_private.migration_202611190008_prior LOOP EXECUTE r.definition; END LOOP;
END $$;
DELETE FROM app_private.role_permissions p USING app_private.migration_202611190008_permissions m WHERE p.role=m.role AND p.permission=m.permission;
DROP FUNCTION app_private.account_authority(public."Employees",public."Employees",text,boolean);
DROP TABLE app_private.migration_202611190008_permissions;
DROP TABLE app_private.migration_202611190008_prior;
COMMIT;
