-- Rollback of 202612280003_stage5_owner_lockout (run first, before 202612280002_rollback.sql): the role command and the
-- deferred guard are the bodies of 202612240001 again (roles.manage rule only), the permission guard fires for
-- roles.manage only, the owner-level check is dropped. Data is not touched.
BEGIN;
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT definition FROM app_private.migration_202612280003_prior LOOP EXECUTE r.definition; END LOOP;
END $$;
DROP TRIGGER role_manager_guard_permissions ON app_private.role_permissions;
CREATE CONSTRAINT TRIGGER role_manager_guard_permissions AFTER DELETE OR UPDATE ON app_private.role_permissions DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (OLD.permission='roles.manage') EXECUTE FUNCTION app_private.role_manager_guard('permission');
DROP FUNCTION app_private.owner_manager_check(text,text);
DROP TABLE app_private.migration_202612280003_prior;
COMMIT;
