-- PRODUCTION ONLY. Reverses 13_roles_uat_parity.sql exactly from app_private.migration_20261209_roles_prior:
-- the three previous function definitions, the 24 added matrix rows, and employee #9's previous role.
-- Refuses if #9's role was changed again in the meantime. Run only with the owner's authorisation.
BEGIN;
SET LOCAL lock_timeout = '8s';
SET LOCAL search_path = pg_catalog;  -- pg_get_functiondef output (and its md5) depends on search_path
DO $$ DECLARE r record; BEGIN
 IF to_regclass('app_private.migration_20261209_roles_prior') IS NULL THEN RAISE EXCEPTION 'STOP: 13_roles_uat_parity is not applied'; END IF;
 IF (SELECT role FROM public."Employees" WHERE id=9)<>'owner' THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: employee #9 is no longer owner'; END IF;
 FOR r IN SELECT definition FROM app_private.migration_20261209_roles_prior WHERE kind='function' LOOP EXECUTE r.definition; END LOOP;
 DELETE FROM app_private.role_permissions p USING app_private.migration_20261209_roles_prior x
  WHERE x.kind='permission_added' AND x.key=p.role||'|'||p.permission;
 UPDATE public."Employees" e SET role=x.definition FROM app_private.migration_20261209_roles_prior x WHERE x.kind='employee_role' AND e.id=x.key::bigint;
END $$;
DROP TABLE app_private.migration_20261209_roles_prior;
COMMIT;
