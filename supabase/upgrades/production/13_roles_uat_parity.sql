-- PRODUCTION ONLY (ssheqxdgsmndiutthxvd). Owner request 2026-12-09: role access on Production the same as on UAT,
-- keeping the Production-only order rights (owner decision «Keep PROD extras»), and serhiivenhrynovych@gmail.com
-- (employee #9) as owner, as on UAT (#10 there).
--  1. app_private.role_has_permission, public.auth_capabilities, app_private.orders_actor get UAT's exact code: the
--     role matrix (app_private.role_permissions) is the only source of truth, without the filter added by
--     upgrades/production/06, 10 and 11. Every Production order right those scripts kept stays in the matrix.
--  2. The 24 matrix rows UAT has and Production lacks are added (director / expert / specialist task rights,
--     shift-manager / su-chef dispatch + location history, sushi-master own history). UAT's test-only
--     orders.test.generate is NOT added (the UAT test generator is not installed on Production).
--  3. Employee #9 administrator -> owner (operator bootstrap: Production has no owner who could do it in the app).
-- Exact previous state is saved in app_private.migration_20261209_roles_prior.
-- Rollback: supabase/upgrades/production/13_roles_uat_parity_rollback.sql
BEGIN;
SET LOCAL lock_timeout = '8s';
SET LOCAL search_path = pg_catalog;  -- pg_get_functiondef output (and its md5) depends on search_path
DO $$ BEGIN
 IF to_regclass('app_private.production_module_releases') IS NULL OR to_regclass('supabase_migrations.schema_migrations') IS NOT NULL
  THEN RAISE EXCEPTION 'STOP: not the Production database'; END IF;
 IF md5(pg_get_functiondef('app_private.role_has_permission(text,text)'::regprocedure))<>'7f9862908ad7e52f716055391d8abb65'
  OR md5(pg_get_functiondef('public.auth_capabilities()'::regprocedure))<>'52e3922568ce5e9820df21984851db0a'
  OR md5(pg_get_functiondef('app_private.orders_actor(text,bigint)'::regprocedure))<>'0a72c5f81da451cd0acbd8dfd98be2fc'
  THEN RAISE EXCEPTION 'SCHEMA_DRIFT: permission functions differ from the reviewed Production definitions'; END IF;
END $$;

CREATE TABLE app_private.migration_20261209_roles_prior(kind text NOT NULL, key text NOT NULL, definition text NOT NULL, PRIMARY KEY(kind,key));
REVOKE ALL ON app_private.migration_20261209_roles_prior FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO app_private.migration_20261209_roles_prior
SELECT 'function', s, pg_get_functiondef(to_regprocedure(s)) FROM unnest(ARRAY['app_private.role_has_permission(text,text)','public.auth_capabilities()','app_private.orders_actor(text,bigint)']) s;

-- 1. UAT code (pg_get_functiondef of UAT meuzkduxttjcuiynsnaa, 2026-12-09)
CREATE OR REPLACE FUNCTION app_private.orders_actor(p_permission text, p_location bigint DEFAULT NULL::bigint)
 RETURNS public."Employees"
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$ DECLARE a public."Employees"; BEGIN
 a:=app_private.actor();
 IF a.archived_at IS NOT NULL OR NOT app_private.has_permission(p_permission) OR
 (p_location IS NOT NULL AND a.role NOT IN ('owner','administrator') AND a.location_id IS DISTINCT FROM p_location) THEN RAISE EXCEPTION 'ORDERS_DENIED' USING ERRCODE='42501'; END IF;
 RETURN a;
END $function$;

CREATE OR REPLACE FUNCTION app_private.role_has_permission(p_role text, p_permission text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT EXISTS(SELECT FROM app_private.role_permissions p
 WHERE p.role=p_role AND p.permission=p_permission)
$function$;

CREATE OR REPLACE FUNCTION public.auth_capabilities()
 RETURNS SETOF text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT p.permission FROM public."Employees" e JOIN app_private.role_permissions p ON p.role=e.role
 WHERE e.auth_user_id=auth.uid() AND e.active IS TRUE AND e.archived_at IS NULL ORDER BY p.permission
$function$;

-- 2. matrix rows UAT has and Production lacks (orders.test.generate excluded on purpose)
WITH added AS (
 INSERT INTO app_private.role_permissions(role,permission) VALUES
  ('director','tasks.approve'),('director','tasks.assign'),('director','tasks.create.request'),('director','tasks.create.self'),
  ('director','tasks.plan.scope'),('director','tasks.plan.self'),('director','tasks.read.scope'),('director','tasks.report.scope'),('director','tasks.schedule.manage'),
  ('expert','tasks.assign'),('expert','tasks.create.request'),('expert','tasks.create.self'),('expert','tasks.plan.scope'),('expert','tasks.plan.self'),
  ('expert','tasks.read.scope'),('expert','tasks.report.scope'),
  ('specialist','tasks.create.request'),('specialist','tasks.create.self'),('specialist','tasks.plan.self'),
  ('shift-manager','orders.dispatch'),('shift-manager','orders.history.local'),
  ('su-chef','orders.dispatch'),('su-chef','orders.history.local'),
  ('sushi-master','orders.history.own')
 ON CONFLICT DO NOTHING RETURNING role,permission)
INSERT INTO app_private.migration_20261209_roles_prior SELECT 'permission_added', role||'|'||permission, '' FROM added;

-- 3. owner: employee #9 = serhiivenhrynovych@gmail.com
INSERT INTO app_private.migration_20261209_roles_prior
SELECT 'employee_role', e.id::text, e.role FROM public."Employees" e JOIN auth.users u ON u.id=e.auth_user_id
 WHERE e.id=9 AND lower(u.email)=lower('serhiivenhrynovych@gmail.com') AND e.role='administrator' AND e.active AND e.archived_at IS NULL;
UPDATE public."Employees" e SET role='owner' FROM auth.users u
 WHERE u.id=e.auth_user_id AND e.id=9 AND lower(u.email)=lower('serhiivenhrynovych@gmail.com') AND e.role='administrator' AND e.active AND e.archived_at IS NULL;

DO $$ BEGIN
 IF (SELECT count(*) FROM app_private.migration_20261209_roles_prior WHERE kind='permission_added')<>24 THEN RAISE EXCEPTION 'STOP: expected 24 added permission rows'; END IF;
 IF (SELECT count(*) FROM app_private.migration_20261209_roles_prior WHERE kind='employee_role')<>1
  OR (SELECT role FROM public."Employees" WHERE id=9)<>'owner' THEN RAISE EXCEPTION 'STOP: employee #9 was not promoted exactly once'; END IF;
 IF md5(pg_get_functiondef('app_private.role_has_permission(text,text)'::regprocedure))<>'c03891506d92d3b146317ea457df9540'
  OR md5(pg_get_functiondef('public.auth_capabilities()'::regprocedure))<>'4c05faa21e530253acd8e1d3ff6418f8'
  OR md5(pg_get_functiondef('app_private.orders_actor(text,bigint)'::regprocedure))<>'d33febf785eff76adf412983df94cde9'
  THEN RAISE EXCEPTION 'STOP: functions do not match UAT after the change'; END IF;
 IF EXISTS(SELECT permission FROM app_private.role_permissions WHERE role='administrator' EXCEPT SELECT permission FROM app_private.role_permissions WHERE role='owner')
  THEN RAISE EXCEPTION 'OWNER_HIERARCHY_INVARIANT'; END IF;
 IF EXISTS(SELECT FROM app_private.role_permissions WHERE permission='orders.test.generate') THEN RAISE EXCEPTION 'STOP: test-only permission present'; END IF;
END $$;
COMMIT;
