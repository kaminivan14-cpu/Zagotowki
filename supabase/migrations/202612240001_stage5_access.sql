-- Stage 5, part 1 — administration and directories (РБ-055, РБ-056, РБ-057; У-054, У-055; П-26).
--  * app_private.roles: the role directory. Every existing role code becomes a system row (labels stay localised by the
--    client); new roles get a stable code custom-<n> and a stored name. Roles are never deleted: a role is deactivated
--    after its active holders were reassigned (ROLE_IN_USE); a deactivated role grants nothing (role_has_permission /
--    auth_capabilities) and cannot be newly assigned or keep a reactivated employee (INACTIVE_ROLE, trigger on Employees).
--  * app_private.permission_catalog: the keys a role may hold (the keys that exist in the matrix of this environment +
--    the new roles.manage «Керування ролями», granted to owner and administrator). owner_only keys
--    (access.owner.manage / access.admin.manage) and the owner role itself are edited only by a holder of
--    access.owner.manage (P-6 hierarchy, D-89).
--  * Lockout protection (У-054): deferred constraint triggers on role_permissions, roles and Employees refuse the commit
--    when a change removed the last active role with roles.manage (LAST_ROLE_MANAGER_ROLE) or the last active,
--    linked employee holding it (LAST_ROLE_MANAGER). The check runs under the account lock (20260923,1) with a fresh
--    snapshot, so two concurrent removals cannot both pass. Every application path is covered (any request with a JWT):
--    the role commands, employee edits, deactivation, archiving, unlinking. Owner sessions without a JWT (migrations,
--    maintenance) are not blocked.
--  * Permissions are read live from the tables on every server check, so a change applies at once, without a new login.
--  * Commands (tasks_command): role_create, role_update (name), role_set_active, role_permission_set — all need
--    roles.manage; each real change goes to Task_admin_events (entity role, before / after).
--  * РБ-056: a category cannot get a deactivated parent (INACTIVE_CATEGORY); a deactivated role cannot be assigned.
--  * РБ-057: Departments get a palette colour (12 calm tones, stable token), commands department_create /
--    department_update (name, colour) / department_set_active with dictionaries.manage (П-26); deactivation is refused
--    while active employees are assigned to the department today (DEPARTMENT_IN_USE). References stay by id.
--  * Read: public.tasks_roles() (role directory + catalog + rights); tasks_context also returns department_directory
--    (all departments with colour / active, for chips of historical references) and roles (names of every role).
-- The dispatcher / validator are patched in place by exact anchors (prior bodies kept). Rollback:
-- supabase/rollback/stage5/202612240001_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612160003_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612160003'; END IF;
 IF to_regclass('app_private.migration_202612240001_prior') IS NOT NULL OR to_regclass('app_private.roles') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612240001 already applied'; END IF;
END $$;
CREATE TABLE app_private.migration_202612240001_prior(signature text PRIMARY KEY, definition text NOT NULL);
CREATE TABLE app_private.migration_202612240001_permissions(role text NOT NULL, permission text NOT NULL, PRIMARY KEY(role,permission));
REVOKE ALL ON app_private.migration_202612240001_prior,app_private.migration_202612240001_permissions FROM PUBLIC,anon,authenticated,service_role;

-- 1. role directory and permission catalog ----------------------------------------------------------------------------
CREATE TABLE app_private.roles(
 role text PRIMARY KEY CONSTRAINT roles_code CHECK (role ~ '^[a-z][a-z0-9-]{1,40}$'),
 name text CONSTRAINT roles_name CHECK (name IS NULL OR length(btrim(name)) BETWEEN 1 AND 80),
 system boolean NOT NULL DEFAULT false,
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 created_by_employee_id bigint REFERENCES public."Employees"(id),
 deactivated_at timestamptz,
 deactivated_by_employee_id bigint REFERENCES public."Employees"(id),
 CONSTRAINT roles_custom_named CHECK (system OR (name IS NOT NULL AND role ~ '^custom-[0-9]+$')),
 CONSTRAINT roles_active_state CHECK (active = (deactivated_at IS NULL))
);
CREATE UNIQUE INDEX roles_name_unique ON app_private.roles(lower(btrim(name))) WHERE name IS NOT NULL;
CREATE SEQUENCE app_private.custom_role_seq;
INSERT INTO app_private.roles(role,system)
 SELECT r,true FROM unnest(ARRAY['owner','administrator','director','manager','expert','specialist','su-chef','shift-manager','sushi-master','crafter','employee']) r
 UNION SELECT DISTINCT role,true FROM app_private.role_permissions
 UNION SELECT DISTINCT role,true FROM public."Employees";
CREATE TABLE app_private.permission_catalog(permission text PRIMARY KEY CONSTRAINT permission_code CHECK (permission ~ '^[a-z][a-z0-9_.-]{1,80}$'), owner_only boolean NOT NULL DEFAULT false);
INSERT INTO app_private.permission_catalog(permission) SELECT DISTINCT permission FROM app_private.role_permissions UNION SELECT 'roles.manage';
UPDATE app_private.permission_catalog SET owner_only=true WHERE permission IN ('access.owner.manage','access.admin.manage');
WITH added AS (INSERT INTO app_private.role_permissions(role,permission) VALUES('owner','roles.manage'),('administrator','roles.manage')
 ON CONFLICT DO NOTHING RETURNING role,permission)
INSERT INTO app_private.migration_202612240001_permissions SELECT role,permission FROM added;
-- every role of the matrix is a directory row; the catalog is open (an environment or a later migration may add keys:
-- they join the catalog through the trigger below, so role_permission_set offers exactly the keys that exist)
ALTER TABLE app_private.role_permissions ADD CONSTRAINT role_permissions_role_fkey FOREIGN KEY(role) REFERENCES app_private.roles(role);
CREATE FUNCTION app_private.permission_catalog_add() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO app_private.permission_catalog(permission,owner_only) VALUES(NEW.permission,NEW.permission IN ('access.owner.manage','access.admin.manage')) ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER permission_catalog_add BEFORE INSERT OR UPDATE OF permission ON app_private.role_permissions FOR EACH ROW EXECUTE FUNCTION app_private.permission_catalog_add();
REVOKE ALL ON app_private.roles,app_private.permission_catalog FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON SEQUENCE app_private.custom_role_seq FROM PUBLIC,anon,authenticated,service_role;

-- employees may hold a custom role (task-type: no location, no PIN); every code must exist in the directory
-- (the original definitions are kept for the rollback)
INSERT INTO app_private.migration_202612240001_prior SELECT 'constraint:'||conname,pg_get_constraintdef(oid) FROM pg_constraint
 WHERE conrelid='public."Employees"'::regclass AND conname IN ('employees_auth_role','employees_auth_location');
ALTER TABLE public."Employees" DROP CONSTRAINT employees_auth_role,
 ADD CONSTRAINT employees_auth_role CHECK (role = ANY (ARRAY['owner','administrator','director','expert','specialist','manager','su-chef','shift-manager','sushi-master','crafter','employee']) OR role ~ '^custom-[0-9]+$'),
 DROP CONSTRAINT employees_auth_location,
 ADD CONSTRAINT employees_auth_location CHECK ((role = ANY (ARRAY['owner','administrator','director','expert','specialist'])) OR role ~ '^custom-[0-9]+$' OR location_id IS NOT NULL),
 ADD CONSTRAINT employees_role_known FOREIGN KEY(role) REFERENCES app_private.roles(role);

-- 2. effective permissions: a deactivated role grants nothing ---------------------------------------------------------
INSERT INTO app_private.migration_202612240001_prior SELECT s,pg_get_functiondef(to_regprocedure(s)) FROM unnest(ARRAY['app_private.role_has_permission(text,text)','public.auth_capabilities()','public.tasks_context()']) s;
CREATE OR REPLACE FUNCTION app_private.role_has_permission(p_role text,p_permission text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT FROM app_private.role_permissions p JOIN app_private.roles r ON r.role=p.role AND r.active
 WHERE p.role=p_role AND p.permission=p_permission)
$$;
CREATE OR REPLACE FUNCTION public.auth_capabilities() RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p.permission FROM public."Employees" e JOIN app_private.roles r ON r.role=e.role AND r.active JOIN app_private.role_permissions p ON p.role=e.role
 WHERE e.auth_user_id=auth.uid() AND e.active IS TRUE AND e.archived_at IS NULL ORDER BY p.permission
$$;

-- a deactivated role is never newly assigned, and an employee holding one cannot be reactivated (РБ-056)
CREATE FUNCTION app_private.employee_role_active() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.active IS TRUE AND (TG_OP='INSERT' OR NEW.role IS DISTINCT FROM OLD.role OR OLD.active IS NOT TRUE)
  AND NOT EXISTS(SELECT FROM app_private.roles r WHERE r.role=NEW.role AND r.active) THEN RAISE EXCEPTION 'INACTIVE_ROLE'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER employee_role_active BEFORE INSERT OR UPDATE OF role,active ON public."Employees" FOR EACH ROW EXECUTE FUNCTION app_private.employee_role_active();

-- 3. lockout protection (У-054) --------------------------------------------------------------------------------------
-- TG_ARGV[0] = what changed. A check runs only when the change could have removed role management (the role / employee
-- had it before), so a database that never had a role manager (fresh fixtures) is not blocked.
CREATE FUNCTION app_private.role_manager_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE kind text:=TG_ARGV[0]; BEGIN
 -- application requests only (a user or service-role JWT): migrations and maintenance sessions of the database owner
 -- are not blocked
 IF auth.uid() IS NULL AND coalesce(current_setting('request.jwt.claims',true),'') IN ('','null') THEN RETURN NULL; END IF;
 IF kind='employee' AND NOT EXISTS(SELECT FROM app_private.role_permissions p WHERE p.role=OLD.role AND p.permission='roles.manage') THEN RETURN NULL; END IF;
 IF kind='role' AND NOT EXISTS(SELECT FROM app_private.role_permissions p WHERE p.role=OLD.role AND p.permission='roles.manage') THEN RETURN NULL; END IF;
 PERFORM pg_advisory_xact_lock(20260923,1); -- the account lock: concurrent removals are checked one after the other
 IF NOT EXISTS(SELECT FROM app_private.role_permissions p JOIN app_private.roles r ON r.role=p.role AND r.active WHERE p.permission='roles.manage') THEN
  RAISE EXCEPTION 'LAST_ROLE_MANAGER_ROLE' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT FROM public."Employees" e JOIN app_private.roles r ON r.role=e.role AND r.active
   JOIN app_private.role_permissions p ON p.role=e.role AND p.permission='roles.manage'
   WHERE e.active IS TRUE AND e.archived_at IS NULL AND e.auth_user_id IS NOT NULL) THEN
  RAISE EXCEPTION 'LAST_ROLE_MANAGER' USING ERRCODE='42501'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER role_manager_guard_permissions AFTER DELETE OR UPDATE ON app_private.role_permissions DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (OLD.permission='roles.manage') EXECUTE FUNCTION app_private.role_manager_guard('permission');
CREATE CONSTRAINT TRIGGER role_manager_guard_roles AFTER UPDATE OF active ON app_private.roles DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (OLD.active AND NOT NEW.active) EXECUTE FUNCTION app_private.role_manager_guard('role');
CREATE CONSTRAINT TRIGGER role_manager_guard_employees AFTER UPDATE OF role,active,archived_at,auth_user_id ON public."Employees" DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (OLD.active IS TRUE AND OLD.archived_at IS NULL AND OLD.auth_user_id IS NOT NULL
  AND (NEW.role IS DISTINCT FROM OLD.role OR NEW.active IS NOT TRUE OR NEW.archived_at IS NOT NULL OR NEW.auth_user_id IS NULL))
 EXECUTE FUNCTION app_private.role_manager_guard('employee');
CREATE CONSTRAINT TRIGGER role_manager_guard_employees_delete AFTER DELETE ON public."Employees" DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (OLD.active IS TRUE AND OLD.archived_at IS NULL AND OLD.auth_user_id IS NOT NULL) EXECUTE FUNCTION app_private.role_manager_guard('employee');

-- 4. РБ-056: no deactivated parent category ---------------------------------------------------------------------------
CREATE FUNCTION app_private.category_parent_active() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.parent_id IS NOT NULL AND (TG_OP='INSERT' OR NEW.parent_id IS DISTINCT FROM OLD.parent_id)
  AND NOT EXISTS(SELECT FROM public."Task_categories" c WHERE c.id=NEW.parent_id AND c.active) THEN RAISE EXCEPTION 'INACTIVE_CATEGORY'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER category_parent_active BEFORE INSERT OR UPDATE OF parent_id ON public."Task_categories" FOR EACH ROW EXECUTE FUNCTION app_private.category_parent_active();

-- 5. РБ-057: department colours -----------------------------------------------------------------------------------------
CREATE FUNCTION app_private.department_palette() RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT ARRAY['slate','red','orange','amber','lime','green','teal','cyan','blue','indigo','violet','pink'] $$;
ALTER TABLE public."Departments" ADD COLUMN color text;
-- existing departments get distinct tones in id order (admins can recolour); new ones choose a token
UPDATE public."Departments" d SET color=(app_private.department_palette())[1+((x.n-1)%12)] FROM (SELECT id,row_number() OVER (ORDER BY id) n FROM public."Departments") x WHERE x.id=d.id;
ALTER TABLE public."Departments" ALTER COLUMN color SET DEFAULT 'slate', ALTER COLUMN color SET NOT NULL,
 ADD CONSTRAINT departments_color CHECK (color = ANY (ARRAY['slate','red','orange','amber','lime','green','teal','cyan','blue','indigo','violet','pink']));

-- 6. commands ----------------------------------------------------------------------------------------------------------
CREATE FUNCTION app_private.role_command(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; r app_private.roles; b jsonb; nm text; perm app_private.permission_catalog; code text; owner_manager boolean; BEGIN
 a:=app_private.task_actor();
 IF NOT app_private.has_permission('roles.manage') THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 owner_manager:=app_private.has_permission('access.owner.manage');
 PERFORM pg_advisory_xact_lock(20260923,1);
 IF p_action='role_create' THEN
  nm:=btrim(coalesce(p_args->>'name',''));
  IF length(nm) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION 'INVALID_ROLE_NAME'; END IF;
  IF EXISTS(SELECT FROM app_private.roles x WHERE lower(btrim(x.name))=lower(nm)) THEN RAISE EXCEPTION 'ROLE_NAME_TAKEN'; END IF;
  code:='custom-'||nextval('app_private.custom_role_seq');
  INSERT INTO app_private.roles(role,name,system,created_by_employee_id) VALUES(code,nm,false,a.id) RETURNING * INTO r;
  PERFORM app_private.task_admin_audit('role',r.role,'created',NULL,to_jsonb(r),p_op);
  RETURN to_jsonb(r);
 END IF;
 SELECT * INTO r FROM app_private.roles WHERE role=p_args->>'role' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_ROLE'; END IF;
 IF r.role='owner' AND NOT owner_manager THEN RAISE EXCEPTION 'OWNER_ONLY' USING ERRCODE='42501'; END IF;
 b:=to_jsonb(r);
 IF p_action='role_update' THEN
  nm:=btrim(coalesce(p_args->>'name',''));
  IF length(nm) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION 'INVALID_ROLE_NAME'; END IF;
  IF EXISTS(SELECT FROM app_private.roles x WHERE lower(btrim(x.name))=lower(nm) AND x.role<>r.role) THEN RAISE EXCEPTION 'ROLE_NAME_TAKEN'; END IF;
  IF nm IS NOT DISTINCT FROM r.name THEN RETURN to_jsonb(r); END IF;
  UPDATE app_private.roles SET name=nm WHERE role=r.role RETURNING * INTO r;
  PERFORM app_private.task_admin_audit('role',r.role,'renamed',b,to_jsonb(r),p_op);
 ELSIF p_action='role_set_active' THEN
  IF (p_args->>'active')::boolean IS NOT DISTINCT FROM r.active THEN RETURN to_jsonb(r); END IF;
  IF NOT (p_args->>'active')::boolean THEN
   -- assigned roles are never deleted; they are deactivated only after the active holders were reassigned
   IF EXISTS(SELECT FROM public."Employees" e WHERE e.role=r.role AND e.active IS TRUE AND e.archived_at IS NULL) THEN RAISE EXCEPTION 'ROLE_IN_USE'; END IF;
   UPDATE app_private.roles SET active=false,deactivated_at=clock_timestamp(),deactivated_by_employee_id=a.id WHERE role=r.role RETURNING * INTO r;
   PERFORM app_private.task_admin_audit('role',r.role,'deactivated',b,to_jsonb(r),p_op);
  ELSE
   UPDATE app_private.roles SET active=true,deactivated_at=NULL,deactivated_by_employee_id=NULL WHERE role=r.role RETURNING * INTO r;
   PERFORM app_private.task_admin_audit('role',r.role,'reactivated',b,to_jsonb(r),p_op);
  END IF;
 ELSIF p_action='role_permission_set' THEN
  SELECT * INTO perm FROM app_private.permission_catalog WHERE permission=p_args->>'permission';
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_PERMISSION'; END IF;
  IF perm.owner_only AND NOT owner_manager THEN RAISE EXCEPTION 'OWNER_ONLY' USING ERRCODE='42501'; END IF;
  IF (p_args->>'granted')::boolean THEN
   INSERT INTO app_private.role_permissions(role,permission) VALUES(r.role,perm.permission) ON CONFLICT DO NOTHING;
   IF NOT FOUND THEN RETURN to_jsonb(r)||jsonb_build_object('permissions',app_private.role_permission_list(r.role)); END IF;
   PERFORM app_private.task_admin_audit('role',r.role,'permission_granted',jsonb_build_object('permission',perm.permission,'granted',false),jsonb_build_object('permission',perm.permission,'granted',true),p_op);
  ELSE
   DELETE FROM app_private.role_permissions WHERE role=r.role AND permission=perm.permission;
   IF NOT FOUND THEN RETURN to_jsonb(r)||jsonb_build_object('permissions',app_private.role_permission_list(r.role)); END IF;
   PERFORM app_private.task_admin_audit('role',r.role,'permission_revoked',jsonb_build_object('permission',perm.permission,'granted',true),jsonb_build_object('permission',perm.permission,'granted',false),p_op);
  END IF;
  -- the lockout rule is checked here as well, so the caller gets the reason before the commit
  PERFORM app_private.role_manager_check();
 ELSE RAISE EXCEPTION 'INVALID_ACTION'; END IF;
 IF p_action='role_set_active' THEN PERFORM app_private.role_manager_check(); END IF;
 RETURN to_jsonb(r)||jsonb_build_object('permissions',app_private.role_permission_list(r.role));
END $$;
CREATE FUNCTION app_private.role_permission_list(p_role text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce(jsonb_agg(permission ORDER BY permission),'[]') FROM app_private.role_permissions WHERE role=p_role $$;
-- immediate form of the deferred guard (same rule), used by the role commands
CREATE FUNCTION app_private.role_manager_check() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS(SELECT FROM app_private.role_permissions p JOIN app_private.roles r ON r.role=p.role AND r.active WHERE p.permission='roles.manage') THEN
  RAISE EXCEPTION 'LAST_ROLE_MANAGER_ROLE' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT FROM public."Employees" e JOIN app_private.roles r ON r.role=e.role AND r.active
   JOIN app_private.role_permissions p ON p.role=e.role AND p.permission='roles.manage'
   WHERE e.active IS TRUE AND e.archived_at IS NULL AND e.auth_user_id IS NOT NULL) THEN
  RAISE EXCEPTION 'LAST_ROLE_MANAGER' USING ERRCODE='42501'; END IF;
END $$;

CREATE FUNCTION app_private.department_command(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d public."Departments"; b jsonb; nm text; BEGIN
 PERFORM app_private.task_actor();
 IF NOT app_private.has_permission('dictionaries.manage') THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(20261002,1);
 IF p_args ? 'color' AND NOT (p_args->>'color' = ANY (app_private.department_palette())) THEN RAISE EXCEPTION 'INVALID_COLOR'; END IF;
 IF p_args ? 'name' THEN
  nm:=btrim(coalesce(p_args->>'name',''));
  IF length(nm) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'INVALID_DEPARTMENT_NAME'; END IF;
  IF EXISTS(SELECT FROM public."Departments" x WHERE lower(btrim(x.name))=lower(nm) AND x.id IS DISTINCT FROM (p_args->>'id')::bigint) THEN RAISE EXCEPTION 'DEPARTMENT_NAME_TAKEN'; END IF;
 END IF;
 IF p_action='department_create' THEN
  INSERT INTO public."Departments"(name,color) VALUES(nm,coalesce(p_args->>'color','slate')) RETURNING * INTO d;
  PERFORM app_private.task_admin_audit('department',d.id::text,'created',NULL,to_jsonb(d),p_op);
  RETURN to_jsonb(d);
 END IF;
 SELECT * INTO d FROM public."Departments" WHERE id=(p_args->>'id')::bigint FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_DEPARTMENT'; END IF;
 b:=to_jsonb(d);
 IF p_action='department_update' THEN
  UPDATE public."Departments" SET name=coalesce(nm,name),color=coalesce(p_args->>'color',color) WHERE id=d.id RETURNING * INTO d;
  IF to_jsonb(d)<>b THEN PERFORM app_private.task_admin_audit('department',d.id::text,'updated',b,to_jsonb(d),p_op); END IF;
 ELSIF p_action='department_set_active' THEN
  IF (p_args->>'active')::boolean IS NOT DISTINCT FROM d.active THEN RETURN to_jsonb(d); END IF;
  IF NOT (p_args->>'active')::boolean AND EXISTS(SELECT FROM app_private.org_assignments(app_private.task_today()) x JOIN public."Employees" e ON e.id=x.employee_id
    WHERE x.department_id=d.id AND e.active IS TRUE AND e.archived_at IS NULL) THEN RAISE EXCEPTION 'DEPARTMENT_IN_USE'; END IF;
  UPDATE public."Departments" SET active=(p_args->>'active')::boolean WHERE id=d.id RETURNING * INTO d;
  PERFORM app_private.task_admin_audit('department',d.id::text,CASE WHEN d.active THEN 'reactivated' ELSE 'deactivated' END,b,to_jsonb(d),p_op);
 ELSE RAISE EXCEPTION 'INVALID_ACTION'; END IF;
 RETURN to_jsonb(d);
END $$;

-- 7. reads ---------------------------------------------------------------------------------------------------------------
CREATE FUNCTION public.tasks_roles() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM app_private.task_actor();
 IF NOT (app_private.has_permission('tasks.admin') OR app_private.has_permission('roles.manage')) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object(
  'can_manage',app_private.has_permission('roles.manage'),
  'can_manage_owner',app_private.has_permission('access.owner.manage'),
  'catalog',(SELECT coalesce(jsonb_agg(jsonb_build_object('permission',c.permission,'owner_only',c.owner_only) ORDER BY c.permission),'[]') FROM app_private.permission_catalog c),
  'roles',(SELECT coalesce(jsonb_agg(jsonb_build_object('role',r.role,'name',r.name,'system',r.system,'active',r.active,'deactivated_at',r.deactivated_at,
    'user_count',(SELECT count(*) FROM public."Employees" e WHERE e.role=r.role),
    'active_user_count',(SELECT count(*) FROM public."Employees" e WHERE e.role=r.role AND e.active IS TRUE AND e.archived_at IS NULL),
    'permissions',app_private.role_permission_list(r.role)) ORDER BY r.system DESC,r.created_at,r.role),'[]') FROM app_private.roles r));
END $$;
CREATE OR REPLACE FUNCTION public.tasks_context() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 RETURN jsonb_build_object('employee_id',a.id,'today',app_private.task_today(),'capabilities',(SELECT jsonb_agg(p) FROM public.auth_capabilities() p),
  'settings',(SELECT to_jsonb(s) FROM public."Task_module_settings" s),
  'category_history',(SELECT coalesce(jsonb_agg(c ORDER BY sort_order,id),'[]') FROM public."Task_categories"c),
  'categories',(SELECT coalesce(jsonb_agg(c ORDER BY c.sort_order,c.id),'[]') FROM public."Task_categories" c WHERE active),
  'departments',(SELECT coalesce(jsonb_agg(d ORDER BY name),'[]') FROM public."Departments" d WHERE active),
  -- 202612240001: every department (chips of historical references) and the names of every role
  'department_directory',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',d.id,'name',d.name,'color',d.color,'active',d.active) ORDER BY d.name),'[]') FROM public."Departments" d),
  'roles',(SELECT coalesce(jsonb_agg(jsonb_build_object('role',r.role,'name',r.name,'system',r.system,'active',r.active) ORDER BY r.role),'[]') FROM app_private.roles r),
  'manager_id',app_private.task_approver(a.id,NULL));
END $$;

-- 8. custom roles in the employee form; routing ------------------------------------------------------------------------
DO $$ DECLARE r record; d text; BEGIN
 FOR r IN SELECT * FROM (VALUES
  ('public.auth_save_employee(bigint,text,text,bigint,boolean)',
   $a$p_role NOT IN ('employee','crafter','sushi-master','shift-manager','su-chef','manager','administrator','owner','director','expert','specialist') OR$a$,
   $b$(p_role NOT IN ('employee','crafter','sushi-master','shift-manager','su-chef','manager','administrator','owner','director','expert','specialist') AND NOT EXISTS(SELECT FROM app_private.roles x WHERE x.role=p_role AND NOT x.system)) OR$b$),
  ('public.auth_save_employee(bigint,text,text,bigint,boolean)',
   $a$IF p_role NOT IN ('owner','administrator','director','expert','specialist') AND p_location_id IS NULL THEN$a$,
   $b$IF p_role NOT IN ('owner','administrator','director','expert','specialist') AND p_role !~ '^custom-[0-9]+$' AND p_location_id IS NULL THEN$b$),
  ('app_private.task_validate_args(text,jsonb)',$a$BEGIN
 -- 202612160001: monthly sprints (РБ-043, РБ-046)$a$,$b$BEGIN
 -- 202612240001: roles and departments (РБ-055 / РБ-057)
 IF p_action IN ('role_create','role_update','role_set_active','role_permission_set','department_create','department_update','department_set_active') THEN
  IF p_args-(CASE p_action WHEN 'role_create' THEN ARRAY['name'] WHEN 'role_update' THEN ARRAY['role','name'] WHEN 'role_set_active' THEN ARRAY['role','active']
    WHEN 'role_permission_set' THEN ARRAY['role','permission','granted'] WHEN 'department_create' THEN ARRAY['name','color']
    WHEN 'department_update' THEN ARRAY['id','name','color'] ELSE ARRAY['id','active'] END)<>'{}'
   OR (p_action LIKE 'role\_%' AND p_action<>'role_create' AND jsonb_typeof(p_args->'role') IS DISTINCT FROM 'string')
   OR (p_action IN ('role_create','role_update','department_create') AND jsonb_typeof(p_args->'name') IS DISTINCT FROM 'string')
   OR (p_action IN ('role_set_active','department_set_active') AND jsonb_typeof(p_args->'active') IS DISTINCT FROM 'boolean')
   OR (p_action='role_permission_set' AND (jsonb_typeof(p_args->'permission') IS DISTINCT FROM 'string' OR jsonb_typeof(p_args->'granted') IS DISTINCT FROM 'boolean'))
   OR (p_action IN ('department_update','department_set_active') AND jsonb_typeof(p_args->'id') IS DISTINCT FROM 'number')
   OR (p_args ? 'name' AND jsonb_typeof(p_args->'name')<>'string') OR (p_args ? 'color' AND jsonb_typeof(p_args->'color')<>'string') THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  RETURN;
 END IF;
 -- 202612160001: monthly sprints (РБ-043, РБ-046)$b$),
  ('app_private.task_dispatch(text,jsonb,uuid)',$a$ -- 202612160001: monthly sprints (РБ-043, РБ-046, У-039, П-22)
$a$,$b$ -- 202612240001: roles and departments (РБ-055 / РБ-057)
 IF p_action IN ('role_create','role_update','role_set_active','role_permission_set') THEN RETURN app_private.role_command(p_action,p_args,p_op); END IF;
 IF p_action IN ('department_create','department_update','department_set_active') THEN RETURN app_private.department_command(p_action,p_args,p_op); END IF;
 -- 202612160001: monthly sprints (РБ-043, РБ-046, У-039, П-22)
$b$)
 ) v(sig,anchor,replacement) LOOP
  IF to_regprocedure(r.sig) IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT % missing',r.sig; END IF;
  d:=pg_get_functiondef(to_regprocedure(r.sig));
  IF (length(d)-length(replace(d,r.anchor,'')))/length(r.anchor)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT % anchor',r.sig; END IF;
  INSERT INTO app_private.migration_202612240001_prior VALUES(r.sig,d) ON CONFLICT(signature) DO NOTHING; -- first (original) body only
  EXECUTE replace(d,r.anchor,r.replacement);
 END LOOP;
END $$;

REVOKE ALL ON FUNCTION app_private.permission_catalog_add(),app_private.employee_role_active(),app_private.role_manager_guard(),app_private.category_parent_active(),app_private.department_palette(),
 app_private.role_command(text,jsonb,uuid),app_private.role_permission_list(text),app_private.role_manager_check(),app_private.department_command(text,jsonb,uuid),
 public.tasks_roles() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.tasks_roles() TO authenticated;
COMMIT;
