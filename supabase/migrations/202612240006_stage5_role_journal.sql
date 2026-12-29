-- Stage 5, part 6 — РБ-055: «зміна видна в журналі». tasks_roles() also returns the latest 100 administrator-log entries
-- of roles and departments (who, when, which role / department, what changed: permission key, name, active state).
-- Read only, same access rule (tasks.admin or roles.manage). Rollback: supabase/rollback/stage5/202612240006_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240005_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612240005'; END IF;
 IF to_regclass('app_private.migration_202612240006_prior') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612240006 already applied'; END IF;
END $$;
CREATE TABLE app_private.migration_202612240006_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612240006_prior FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO app_private.migration_202612240006_prior SELECT s,pg_get_functiondef(to_regprocedure(s)) FROM unnest(ARRAY['public.tasks_roles()']) s;
CREATE OR REPLACE FUNCTION public.tasks_roles() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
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
    'permissions',app_private.role_permission_list(r.role)) ORDER BY r.system DESC,r.created_at,r.role),'[]') FROM app_private.roles r),
  -- 202612240006: the administrator log of roles and departments (РБ-055 / РБ-057)
  'journal',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',x.id,'at',x.created_at,'entity',x.entity,'entity_id',x.entity_id,'action',x.action,
    'actor',(SELECT jsonb_build_object('id',e.id,'name',e.name) FROM public."Employees" e WHERE e.id=x.actor_employee_id),
    'permission',coalesce(x.new_value->>'permission',x.old_value->>'permission'),
    'name_before',x.old_value->>'name','name_after',x.new_value->>'name','color_before',x.old_value->>'color','color_after',x.new_value->>'color') ORDER BY x.id DESC),'[]')
   FROM (SELECT * FROM public."Task_admin_events" WHERE entity IN ('role','department') ORDER BY id DESC LIMIT 100) x));
END $$;
COMMIT;
