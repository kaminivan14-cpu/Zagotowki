-- Stage 5, part 10 — РБ-079 «Команда» (П-33).
--  * Access (server side; the menu only mirrors it):
--      `team.view.all` (owner, administrator, director by default) — every active employee with access to Work;
--      `team.view` (also managers) — only the people below the viewer in the reporting hierarchy (Employee_reporting_lines
--      as of today, every level: the same relationship the manager's task read / plan scope uses). Nobody is added by a
--      department name or a role label. Both keys are editable in the РБ-055 matrix. Without either (or with `team.view`
--      but no subordinates) tasks_team() is refused (42501) and tasks_context.team_access is null.
--  * tasks_team({period:'sprint'|'week', sprint_id?, week?, department_id?}) — one set-based aggregation (no per-person
--    queries) over the tasks the VIEWER may read (task_can_read), so a figure never includes an unreadable task:
--      active (not Done / Cancelled), overdue (the РБ-050 rule), completed, completion % (У-032: Done / not Cancelled),
--      estimated minutes (not Cancelled) and actual minutes (Tasks.actual_minutes = the cache of the task's own time
--      entries, РБ-070: time recorded ON the employee's assigned tasks, not time the employee recorded elsewhere).
--    Period: a sprint (default: the current one) = tasks of that sprint; a week (Monday) = tasks whose planned date, else
--    deadline, falls in the week (РБ-064 / П-27). Each task counts once for its assignee (parents and subtasks are rows of
--    their own, as in the lists). Deactivated employees are not listed (РБ-056).
-- Rollback: supabase/rollback/stage5/202612240010_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240009_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612240009'; END IF;
 IF to_regclass('app_private.migration_202612240010_prior') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612240010 already applied'; END IF;
END $$;
CREATE TABLE app_private.migration_202612240010_prior(signature text PRIMARY KEY, definition text NOT NULL);
CREATE TABLE app_private.migration_202612240010_permissions(role text NOT NULL, permission text NOT NULL, PRIMARY KEY(role,permission));
REVOKE ALL ON app_private.migration_202612240010_prior,app_private.migration_202612240010_permissions FROM PUBLIC,anon,authenticated,service_role;

INSERT INTO app_private.permission_catalog(permission) VALUES('team.view'),('team.view.all') ON CONFLICT DO NOTHING;
WITH added AS (INSERT INTO app_private.role_permissions(role,permission)
  SELECT r.role,p FROM app_private.roles r CROSS JOIN unnest(ARRAY['team.view','team.view.all']) p
  WHERE r.role IN ('owner','administrator','director') OR (r.role='manager' AND p='team.view')
  ON CONFLICT DO NOTHING RETURNING role,permission)
INSERT INTO app_private.migration_202612240010_permissions SELECT role,permission FROM added;

-- who the caller may see: 'all' | 'subordinates' | NULL
CREATE FUNCTION app_private.team_access() RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 IF app_private.has_permission('team.view.all') THEN RETURN 'all'; END IF;
 IF app_private.has_permission('team.view') AND EXISTS(SELECT FROM app_private.org_assignments(app_private.task_today()) x JOIN public."Employees" e ON e.id=x.employee_id
   WHERE x.manager_employee_id=a.id AND e.active IS TRUE AND e.archived_at IS NULL) THEN RETURN 'subordinates'; END IF;
 RETURN NULL;
END $$;

CREATE FUNCTION public.tasks_team(p_query jsonb DEFAULT '{}'::jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; access text; today date:=app_private.task_today(); zone text:=app_private.sprint_zone(); period text; s public."Task_sprints"; wk date; dep bigint; result jsonb; BEGIN
 a:=app_private.task_actor();
 access:=app_private.team_access();
 IF access IS NULL THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_query) IS DISTINCT FROM 'object' OR p_query-ARRAY['period','sprint_id','week','department_id']<>'{}'
  OR coalesce(p_query->>'period','sprint') NOT IN ('sprint','week')
  OR (p_query ? 'sprint_id' AND jsonb_typeof(p_query->'sprint_id') NOT IN ('number','null'))
  OR (p_query ? 'department_id' AND jsonb_typeof(p_query->'department_id') NOT IN ('number','null'))
  OR (p_query ? 'week' AND (jsonb_typeof(p_query->'week') NOT IN ('string','null') OR coalesce(p_query->>'week','2026-01-05') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')) THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 period:=coalesce(p_query->>'period','sprint'); dep:=(p_query->>'department_id')::bigint;
 IF period='sprint' THEN
  SELECT * INTO s FROM public."Task_sprints" WHERE id=coalesce((p_query->>'sprint_id')::bigint,(SELECT id FROM public."Task_sprints" WHERE month_start=date_trunc('month',today)::date));
  IF NOT FOUND AND p_query->>'sprint_id' IS NOT NULL THEN RAISE EXCEPTION 'SPRINT_NOT_FOUND'; END IF;
 ELSE
  wk:=coalesce((p_query->>'week')::date,today);
  wk:=wk-(extract(isodow FROM wk)::integer-1); -- Monday
 END IF;
 WITH scope AS MATERIALIZED (
  SELECT e.id,e.name,e.avatar_path,x.department_id FROM public."Employees" e LEFT JOIN app_private.org_assignments(today) x ON x.employee_id=e.id
  WHERE e.active IS TRUE AND e.archived_at IS NULL AND app_private.role_has_permission(e.role,'tasks.access')
   AND (access='all' OR (e.id<>a.id AND app_private.task_descendant(a.id,e.id,today)))
 ), listed AS (SELECT * FROM scope WHERE dep IS NULL OR department_id=dep),
 tasks AS MATERIALIZED (
  SELECT t.* FROM public."Tasks" t JOIN listed l ON l.id=t.assigned_to_employee_id
  WHERE t.deleted_at IS NULL
   AND CASE WHEN period='sprint' THEN t.sprint_id IS NOT DISTINCT FROM s.id AND s.id IS NOT NULL
    ELSE t.status<>'backlog' AND coalesce(t.planned_for_date,(t.deadline_at AT TIME ZONE zone)::date) BETWEEN wk AND wk+6 END
   AND app_private.task_can_read(t)
 ), agg AS (
  SELECT t.assigned_to_employee_id AS id,
   count(*) FILTER (WHERE t.status NOT IN ('completed','cancelled')) AS active,
   count(*) FILTER (WHERE t.status NOT IN ('completed','cancelled','backlog','on_hold') AND t.deadline_at<now()) AS overdue,
   count(*) FILTER (WHERE t.status='completed') AS completed,
   count(*) FILTER (WHERE t.status<>'cancelled') AS counted,
   coalesce(sum(t.estimated_minutes) FILTER (WHERE t.status<>'cancelled'),0) AS estimated_minutes,
   coalesce(sum(t.actual_minutes),0) AS actual_minutes
  FROM tasks t GROUP BY t.assigned_to_employee_id
 )
 SELECT jsonb_build_object('scope',access,'period',period,
  'sprint',CASE WHEN period='sprint' AND s.id IS NOT NULL THEN app_private.sprint_json(s,today) END,
  'week',CASE WHEN period='week' THEN jsonb_build_object('start',wk,'end',wk+6) END,
  'today',today,
  'sprints',(SELECT coalesce(jsonb_agg(app_private.sprint_json(x,today) ORDER BY x.month_start),'[]') FROM public."Task_sprints" x
    WHERE x.closed_at IS NULL OR x.id IN (SELECT y.id FROM public."Task_sprints" y WHERE y.closed_at IS NOT NULL ORDER BY y.month_start DESC LIMIT 3)),
  'departments',(SELECT coalesce(jsonb_agg(DISTINCT jsonb_build_object('id',d.id,'name',d.name,'color',d.color,'active',d.active)),'[]') FROM scope sc JOIN public."Departments" d ON d.id=sc.department_id),
  'employees',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',l.id,'name',l.name,'avatar_path',l.avatar_path,
    'department',(SELECT jsonb_build_object('id',d.id,'name',d.name,'color',d.color,'active',d.active) FROM public."Departments" d WHERE d.id=l.department_id),
    'active',coalesce(g.active,0),'overdue',coalesce(g.overdue,0),'completed',coalesce(g.completed,0),'counted',coalesce(g.counted,0),
    'percent',CASE WHEN coalesce(g.counted,0)>0 THEN round(100.0*g.completed/g.counted) END,
    'estimated_minutes',coalesce(g.estimated_minutes,0),'actual_minutes',coalesce(g.actual_minutes,0)) ORDER BY l.name,l.id),'[]')
   FROM listed l LEFT JOIN agg g ON g.id=l.id)) INTO result;
 RETURN result;
END $$;

-- tasks_context tells the menu whether «Команда» exists for the caller
DO $$ DECLARE d text; anchor text:=$a$  'manager_id',app_private.task_approver(a.id,NULL));$a$; BEGIN
 d:=pg_get_functiondef('public.tasks_context()'::regprocedure);
 IF (length(d)-length(replace(d,anchor,'')))/length(anchor)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT tasks_context anchor'; END IF;
 INSERT INTO app_private.migration_202612240010_prior VALUES('public.tasks_context()',d);
 EXECUTE replace(d,anchor,$b$  -- 202612240010: «Команда» (РБ-079): 'all' | 'subordinates' | null
  'team_access',app_private.team_access(),
  'manager_id',app_private.task_approver(a.id,NULL));$b$);
END $$;

REVOKE ALL ON FUNCTION app_private.team_access() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.tasks_team(jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.tasks_team(jsonb) TO authenticated;
COMMIT;
