-- Rollback of 202612240001_stage5_access. Run only with the owner's authorisation, after 202612240002_rollback.sql.
-- Refused while an employee holds a role created in Stage 5 (reassign first). Archived: the role directory, the
-- permission catalog, every matrix row of custom roles and of roles.manage, department colours →
-- app_private.rollback_202612240001_*. Matrix changes made to the existing roles after the release are kept (business
-- data, the matrix was editable): only the rows the old schema cannot hold are removed.
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240002_prior') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612240002 first'; END IF;
 IF EXISTS(SELECT FROM public."Employees" WHERE role ~ '^custom-[0-9]+$') THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: employees hold Stage 5 roles'; END IF;
END $$;
-- the guards go first: their deferred checks must not fire on the cleanup below
DROP TRIGGER role_manager_guard_permissions ON app_private.role_permissions;
DROP TRIGGER role_manager_guard_roles ON app_private.roles;
DROP TRIGGER role_manager_guard_employees ON public."Employees";
DROP TRIGGER role_manager_guard_employees_delete ON public."Employees";
DROP TRIGGER employee_role_active ON public."Employees";
DROP TRIGGER category_parent_active ON public."Task_categories";
DROP TRIGGER permission_catalog_add ON app_private.role_permissions;
CREATE TABLE app_private.rollback_202612240001_roles AS SELECT * FROM app_private.roles;
CREATE TABLE app_private.rollback_202612240001_catalog AS SELECT * FROM app_private.permission_catalog;
CREATE TABLE app_private.rollback_202612240001_matrix AS SELECT * FROM app_private.role_permissions WHERE role ~ '^custom-[0-9]+$' OR permission='roles.manage';
CREATE TABLE app_private.rollback_202612240001_department_colors AS SELECT id,color FROM public."Departments";
REVOKE ALL ON app_private.rollback_202612240001_roles,app_private.rollback_202612240001_catalog,app_private.rollback_202612240001_matrix,
 app_private.rollback_202612240001_department_colors FROM PUBLIC,anon,authenticated,service_role;
DELETE FROM app_private.role_permissions WHERE role ~ '^custom-[0-9]+$' OR permission='roles.manage';
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT definition FROM app_private.migration_202612240001_prior WHERE signature NOT LIKE 'constraint:%' LOOP EXECUTE r.definition; END LOOP;
END $$;
ALTER TABLE app_private.role_permissions DROP CONSTRAINT role_permissions_role_fkey;
ALTER TABLE public."Employees" DROP CONSTRAINT employees_role_known, DROP CONSTRAINT employees_auth_role, DROP CONSTRAINT employees_auth_location;
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT substr(signature,12) AS name,definition FROM app_private.migration_202612240001_prior WHERE signature LIKE 'constraint:%' ORDER BY signature LOOP
  EXECUTE format('ALTER TABLE public."Employees" ADD CONSTRAINT %I %s',r.name,r.definition);
 END LOOP;
END $$;
ALTER TABLE public."Departments" DROP COLUMN color;
DROP FUNCTION public.tasks_roles();
DROP FUNCTION app_private.role_command(text,jsonb,uuid);
DROP FUNCTION app_private.department_command(text,jsonb,uuid);
DROP FUNCTION app_private.role_permission_list(text);
DROP FUNCTION app_private.role_manager_check();
DROP FUNCTION app_private.role_manager_guard();
DROP FUNCTION app_private.employee_role_active();
DROP FUNCTION app_private.category_parent_active();
DROP FUNCTION app_private.department_palette();
DROP FUNCTION app_private.permission_catalog_add();
DROP TABLE app_private.roles;
DROP TABLE app_private.permission_catalog;
DROP SEQUENCE app_private.custom_role_seq;
DROP TABLE app_private.migration_202612240001_prior;
DROP TABLE app_private.migration_202612240001_permissions;
-- archives that stayed empty are not kept
DO $$ DECLARE r record; n bigint; BEGIN
 FOR r IN SELECT relname FROM pg_class WHERE relnamespace='app_private'::regnamespace AND relkind='r' AND relname LIKE 'rollback\_202612240001\_%' LOOP
  EXECUTE format('SELECT count(*) FROM app_private.%I',r.relname) INTO n;
  IF n=0 THEN EXECUTE format('DROP TABLE app_private.%I',r.relname); END IF;
 END LOOP;
END $$;
COMMIT;
