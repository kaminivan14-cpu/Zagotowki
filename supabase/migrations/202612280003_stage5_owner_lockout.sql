-- Stage 5 fix (РБ-055 / У-054, PROD incident 2026-12-28): the owner level cannot be switched off by its last holder.
-- On PROD the only owner revoked «Керування власниками» (access.owner.manage) from the role «Власник» in the matrix
-- (Task_admin_events #282). The lockout guard of 202612240001 protected roles.manage only, so the change was accepted,
-- and afterwards nobody could grant the key back: owner-only keys and the owner role are edited only by a holder of
-- access.owner.manage (OWNER_ONLY, P-6). The same happens when «Керування ролями» (roles.manage) is taken from the owner
-- role while another role (the administrator) keeps it: the owner cannot open the matrix any more and the
-- administrator may not touch the owner role.
-- New rule (owner level): while it exists, at least one active, linked employee in an active role must keep BOTH
-- access.owner.manage and roles.manage (LAST_OWNER_MANAGER, 42501). It is checked where the owner level can be lost:
--  * immediately in role_permission_set (revoke of either key) and role_set_active (deactivation), so the matrix shows
--    the reason before the commit (anchor patch of app_private.role_command, prior body kept);
--  * in the deferred guard app_private.role_manager_guard() at commit, for every path with a JWT — role_permissions
--    (now also for access.owner.manage), roles (deactivation) and Employees (role / active / archived / unlinked).
-- The check runs only when the change removed the level from someone who had it (the role keeps the other key and has
-- active, linked holders, or the employee's role had both), so environments without a full owner are not blocked, and
-- sessions without a JWT (migrations, maintenance) are not blocked — as before. Grants are never refused.
-- The roles.manage rule (LAST_ROLE_MANAGER_ROLE / LAST_ROLE_MANAGER) is unchanged.
-- Rollback: supabase/rollback/stage5/202612280003_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612280002_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612280002'; END IF;
 IF to_regclass('app_private.migration_202612280003_prior') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612280003 already applied'; END IF;
 IF to_regprocedure('app_private.role_manager_guard()') IS NULL OR to_regprocedure('app_private.role_command(text,jsonb,uuid)') IS NULL THEN
  RAISE EXCEPTION 'SCHEMA_DRIFT: role guard of 202612240001 missing'; END IF;
END $$;
CREATE TABLE app_private.migration_202612280003_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612280003_prior FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO app_private.migration_202612280003_prior SELECT s,pg_get_functiondef(to_regprocedure(s)) FROM unnest(ARRAY[
 'app_private.role_manager_guard()','app_private.role_command(text,jsonb,uuid)']) s;

-- immediate form for the role commands: p_role lost p_permission (a revoke) or was deactivated (p_permission NULL)
CREATE FUNCTION app_private.owner_manager_check(p_role text,p_permission text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_permission IS NOT NULL AND p_permission NOT IN ('access.owner.manage','roles.manage') THEN RETURN; END IF;
 -- did p_role give the owner level before the change? it keeps the other key (revoke) / holds both (deactivation) …
 IF (SELECT count(*) FROM app_private.role_permissions p WHERE p.role=p_role AND p.permission IN ('access.owner.manage','roles.manage'))
   <> (CASE WHEN p_permission IS NULL THEN 2 ELSE 1 END) THEN RETURN; END IF;
 IF p_permission IS NOT NULL AND NOT EXISTS(SELECT FROM app_private.roles r WHERE r.role=p_role AND r.active) THEN RETURN; END IF;
 -- … and somebody held it through p_role
 IF NOT EXISTS(SELECT FROM public."Employees" e WHERE e.role=p_role AND e.active IS TRUE AND e.archived_at IS NULL AND e.auth_user_id IS NOT NULL) THEN RETURN; END IF;
 IF NOT EXISTS(SELECT FROM public."Employees" e JOIN app_private.roles r ON r.role=e.role AND r.active
   WHERE e.active IS TRUE AND e.archived_at IS NULL AND e.auth_user_id IS NOT NULL
    AND EXISTS(SELECT FROM app_private.role_permissions p WHERE p.role=e.role AND p.permission='access.owner.manage')
    AND EXISTS(SELECT FROM app_private.role_permissions p WHERE p.role=e.role AND p.permission='roles.manage')) THEN
  RAISE EXCEPTION 'LAST_OWNER_MANAGER' USING ERRCODE='42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION app_private.owner_manager_check(text,text) FROM PUBLIC,anon,authenticated,service_role;

-- deferred guard: the roles.manage rule as before + the owner level
CREATE OR REPLACE FUNCTION app_private.role_manager_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE kind text:=TG_ARGV[0]; manager boolean; owner_level boolean; BEGIN
 -- application requests only (a user or service-role JWT): migrations and maintenance sessions of the database owner
 -- are not blocked
 IF auth.uid() IS NULL AND coalesce(current_setting('request.jwt.claims',true),'') IN ('','null') THEN RETURN NULL; END IF;
 -- manager: roles.manage could have been removed (as in 202612240001); owner_level: the owner level
 -- (access.owner.manage + roles.manage) could have been removed from someone who had it. Separate branches: OLD of
 -- roles / Employees has no «permission» field.
 IF kind='permission' THEN
  manager:=OLD.permission='roles.manage';
  owner_level:=OLD.permission IN ('access.owner.manage','roles.manage')
   AND EXISTS(SELECT FROM app_private.role_permissions p WHERE p.role=OLD.role AND p.permission IN ('access.owner.manage','roles.manage') AND p.permission<>OLD.permission)
   AND EXISTS(SELECT FROM app_private.roles r WHERE r.role=OLD.role AND r.active)
   AND EXISTS(SELECT FROM public."Employees" e WHERE e.role=OLD.role AND e.active IS TRUE AND e.archived_at IS NULL AND e.auth_user_id IS NOT NULL);
 ELSE
  manager:=EXISTS(SELECT FROM app_private.role_permissions p WHERE p.role=OLD.role AND p.permission='roles.manage');
  owner_level:=(SELECT count(*) FROM app_private.role_permissions p WHERE p.role=OLD.role AND p.permission IN ('access.owner.manage','roles.manage'))=2
   -- a deactivated role: only if somebody held the level through it (the employee of an Employees change did)
   AND (kind='employee' OR EXISTS(SELECT FROM public."Employees" e WHERE e.role=OLD.role AND e.active IS TRUE AND e.archived_at IS NULL AND e.auth_user_id IS NOT NULL));
 END IF;
 IF NOT manager AND NOT owner_level THEN RETURN NULL; END IF;
 PERFORM pg_advisory_xact_lock(20260923,1); -- the account lock: concurrent removals are checked one after the other
 IF manager THEN
  IF NOT EXISTS(SELECT FROM app_private.role_permissions p JOIN app_private.roles r ON r.role=p.role AND r.active WHERE p.permission='roles.manage') THEN
   RAISE EXCEPTION 'LAST_ROLE_MANAGER_ROLE' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT FROM public."Employees" e JOIN app_private.roles r ON r.role=e.role AND r.active
    JOIN app_private.role_permissions p ON p.role=e.role AND p.permission='roles.manage'
    WHERE e.active IS TRUE AND e.archived_at IS NULL AND e.auth_user_id IS NOT NULL) THEN
   RAISE EXCEPTION 'LAST_ROLE_MANAGER' USING ERRCODE='42501'; END IF;
 END IF;
 IF owner_level AND NOT EXISTS(SELECT FROM public."Employees" e JOIN app_private.roles r ON r.role=e.role AND r.active
   WHERE e.active IS TRUE AND e.archived_at IS NULL AND e.auth_user_id IS NOT NULL
    AND EXISTS(SELECT FROM app_private.role_permissions p WHERE p.role=e.role AND p.permission='access.owner.manage')
    AND EXISTS(SELECT FROM app_private.role_permissions p WHERE p.role=e.role AND p.permission='roles.manage')) THEN
  RAISE EXCEPTION 'LAST_OWNER_MANAGER' USING ERRCODE='42501'; END IF;
 RETURN NULL;
END $$;
DROP TRIGGER role_manager_guard_permissions ON app_private.role_permissions;
CREATE CONSTRAINT TRIGGER role_manager_guard_permissions AFTER DELETE OR UPDATE ON app_private.role_permissions DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (OLD.permission IN ('roles.manage','access.owner.manage')) EXECUTE FUNCTION app_private.role_manager_guard('permission');

-- role commands: the immediate check after a revoke / a deactivation (exact anchors of 202612240001)
DO $$ DECLARE d text; a1 text; a2 text; BEGIN
 d:=pg_get_functiondef('app_private.role_command(text,jsonb,uuid)'::regprocedure);
 a1:=E'  PERFORM app_private.role_manager_check();\n ELSE RAISE EXCEPTION ''INVALID_ACTION''; END IF;';
 a2:=E' IF p_action=''role_set_active'' THEN PERFORM app_private.role_manager_check(); END IF;';
 IF (length(d)-length(replace(d,a1,'')))/length(a1)<>1 OR (length(d)-length(replace(d,a2,'')))/length(a2)<>1 THEN
  RAISE EXCEPTION 'SCHEMA_DRIFT: role_command anchors'; END IF;
 d:=replace(d,a1,E'  PERFORM app_private.role_manager_check();\n  IF NOT (p_args->>''granted'')::boolean THEN PERFORM app_private.owner_manager_check(r.role,perm.permission); END IF;\n ELSE RAISE EXCEPTION ''INVALID_ACTION''; END IF;');
 d:=replace(d,a2,E' IF p_action=''role_set_active'' THEN PERFORM app_private.role_manager_check(); IF NOT r.active THEN PERFORM app_private.owner_manager_check(r.role,NULL); END IF; END IF;');
 EXECUTE d;
END $$;
COMMIT;
