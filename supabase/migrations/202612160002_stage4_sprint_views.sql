-- Stage 4 — monthly sprints, part 2: read contracts (РБ-043, РБ-044, РБ-047, РБ-050 … РБ-054).
--  * public.tasks_sprints(): every sprint with its effective state (future / active / closing / completed) and the
--    company day; no task data, no totals.
--  * public.tasks_sprint_data(query): the rows of Planning / Active Sprint (list, board, month, week) — every readable
--    live task of the open sprints and of Backlog (closed tasks of open sprints always, for progress; closed tasks
--    without a sprint, «До спринтів», only with show_closed) plus the minimum readable ancestor chain as context
--    (У-004 / У-040). The same visibility and view flags as tasks_list (task_can_read, my / team / relevant), the shared
--    overdue predicate (РБ-050: not Done, Cancelled, Backlog, On hold), the type (regular / recurring / process,
--    РБ-052), per-sprint distribution of the eligible direct subtasks (РБ-047; Cancelled excluded, У-032), transfer
--    path for «↪ N». Grouping, filters, counts and the people row are computed by the client from these rows only,
--    so a count never includes a task the caller cannot read.
--  * public.tasks_sprint_history(query): completed sprints, newest first, with the immutable close-time groups of the
--    snapshot (status at close, destination, partial U-051) joined to the CURRENT readable task (title, status,
--    sprint) — a task that is unreadable or in the trash is left out; nothing is recalculated.
--  * public.tasks_sprint_move_preview(query): what a move would do (moving set, subtasks, deadlines to clear, refusals)
--    for the confirmations of У-039 / У-052 / П-22; the command re-checks everything.
--  * public.tasks_details: current sprint, sprint path (membership history, RB-053), distribution of the direct
--    subtasks, each subtask's sprint (two exact anchors of the Stage 3 wrapper, prior body kept).
-- Rollback: supabase/rollback/stage4/202612160002_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612160001_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612160001'; END IF;
 IF to_regclass('app_private.migration_202612160002_prior') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612160002 already applied'; END IF;
END $$;
CREATE TABLE app_private.migration_202612160002_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612160002_prior FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.task_type(p_task public."Tasks") RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN p_task.recurring_template_id IS NOT NULL OR p_task.source_type='recurring' OR p_task.source_namespace LIKE 'recurring:%' THEN 'recurring'
  WHEN p_task.source_type='process' OR p_task.source_namespace LIKE 'process:%' OR p_task.source_metadata->>'process_root'='true' THEN 'process' ELSE 'regular' END $$;
-- eligible direct subtasks by sprint (NULL = Backlog / none); Cancelled are not counted (У-032)
CREATE FUNCTION app_private.task_child_sprints(p_task bigint) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('sprint_id',x.sprint_id,'total',x.total,'done',x.done) ORDER BY x.month_start NULLS LAST),'[]') FROM (
  SELECT c.sprint_id,s.month_start,count(*) total,count(*) FILTER(WHERE c.status='completed') done FROM public."Tasks" c LEFT JOIN public."Task_sprints" s ON s.id=c.sprint_id
  WHERE c.parent_task_id=p_task AND c.deleted_at IS NULL AND c.status<>'cancelled' GROUP BY c.sprint_id,s.month_start) x $$;
-- the sprint months a task went through, in order (Backlog is not a sprint): the first sprint is the `from` of the first
-- history row, or the current sprint when the task never moved (the entry at creation is not stored)
CREATE FUNCTION app_private.task_sprint_initial(p_task bigint) RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN EXISTS(SELECT FROM public."Task_sprint_memberships" WHERE task_id=p_task)
  THEN (SELECT from_sprint_id FROM public."Task_sprint_memberships" WHERE task_id=p_task ORDER BY id LIMIT 1)
  ELSE (SELECT sprint_id FROM public."Tasks" WHERE id=p_task) END $$;
CREATE FUNCTION app_private.task_sprint_path(p_task bigint) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce(jsonb_agg(x.m ORDER BY x.o),'[]') FROM (
  SELECT 0::bigint o,s.month_start m FROM public."Task_sprints" s WHERE s.id=app_private.task_sprint_initial(p_task)
  UNION ALL SELECT m.id,s.month_start FROM public."Task_sprint_memberships" m JOIN public."Task_sprints" s ON s.id=m.to_sprint_id WHERE m.task_id=p_task) x $$;

CREATE FUNCTION public.tasks_sprints() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE today date; BEGIN
 PERFORM app_private.task_actor(); today:=app_private.task_today();
 RETURN jsonb_build_object('today',today,'now',now(),'zone',app_private.sprint_zone(),'current_month',date_trunc('month',today)::date,
  'current_sprint_id',(SELECT id FROM public."Task_sprints" WHERE month_start=date_trunc('month',today)::date),
  'sprints',(SELECT coalesce(jsonb_agg(app_private.sprint_json(s,today) ORDER BY s.month_start),'[]') FROM public."Task_sprints" s));
END $$;

CREATE FUNCTION public.tasks_sprint_data(p_query jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; today date; show_closed boolean; result jsonb; BEGIN
 a:=app_private.task_actor(); today:=app_private.task_today();
 IF jsonb_typeof(p_query) IS DISTINCT FROM 'object' OR p_query-ARRAY['show_closed']<>'{}' OR (p_query ? 'show_closed' AND jsonb_typeof(p_query->'show_closed')<>'boolean') THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 show_closed:=coalesce((p_query->>'show_closed')::boolean,false);
 WITH RECURSIVE reports AS MATERIALIZED (SELECT employee_id FROM app_private.org_assignments(today) WHERE manager_employee_id=a.id),
 open_sprints AS MATERIALIZED (SELECT id FROM public."Task_sprints" WHERE closed_at IS NULL),
 visible AS MATERIALIZED (SELECT t.* FROM public."Tasks" t WHERE t.deleted_at IS NULL AND app_private.task_can_read(t)),
 scope AS MATERIALIZED (
  SELECT v.id,v.parent_task_id FROM visible v WHERE v.sprint_id IN (SELECT id FROM open_sprints) OR v.status='backlog'
   OR (v.sprint_id IS NULL AND v.status NOT IN ('completed','cancelled')) OR (show_closed AND v.sprint_id IS NULL)
 ), chain AS (
  SELECT id,parent_task_id FROM scope UNION SELECT v.id,v.parent_task_id FROM chain c JOIN visible v ON v.id=c.parent_task_id
 ), rows AS MATERIALIZED (
  SELECT v.*,EXISTS(SELECT FROM scope s WHERE s.id=v.id) AS in_scope FROM visible v WHERE v.id IN (SELECT id FROM chain)
 )
 SELECT jsonb_build_object('today',today,'now',now(),'zone',app_private.sprint_zone(),'employee_id',a.id,'team_available',EXISTS(SELECT FROM reports),
  'current_sprint_id',(SELECT id FROM public."Task_sprints" WHERE month_start=date_trunc('month',today)::date),
  'sprints',(SELECT coalesce(jsonb_agg(app_private.sprint_json(s,today) ORDER BY s.month_start),'[]') FROM public."Task_sprints" s),
  'rows',coalesce((SELECT jsonb_agg((to_jsonb(t)-ARRAY['description','in_scope'])||jsonb_build_object(
    'in_scope',t.in_scope,
    'overdue',t.status NOT IN ('completed','cancelled','backlog','on_hold') AND t.deadline_at<now(),
    'closed',t.status IN ('completed','cancelled'),
    'mine',t.assigned_to_employee_id=a.id,
    'team',coalesce(t.assigned_to_employee_id IN (SELECT employee_id FROM reports),false),
    'relevant',t.assigned_to_employee_id=a.id OR t.created_by_employee_id=a.id
      OR EXISTS(SELECT FROM public."Task_events" e WHERE e.task_id=t.id AND e.event_type='COMMENT_ADDED' AND e.actor_employee_id=a.id)
      OR EXISTS(SELECT FROM public."Task_approval_requests" r WHERE r.task_id=t.id AND r.status='pending' AND r.approver_employee_id=a.id)
      OR (t.source_type='process' AND (t.source_metadata->'step'->>'approver_id'=a.id::text OR EXISTS(SELECT FROM public."Process_instances" i WHERE i.id=(t.source_metadata->>'process_instance_id')::bigint AND i.owner_employee_id=a.id))),
    'type',app_private.task_type((SELECT x FROM public."Tasks" x WHERE x.id=t.id)),
    'assignee',CASE WHEN e.id IS NOT NULL THEN jsonb_build_object('id',e.id,'name',e.name,'avatar_path',e.avatar_path) END,
    'category',CASE WHEN c.id IS NOT NULL THEN jsonb_build_object('id',c.id,'name',c.name) END,
    'task_department',app_private.task_department_json(t.task_department_id),
    'process_root',CASE WHEN t.source_metadata->>'process_root'='true' THEN (t.source_metadata->>'process_instance_id')::bigint END,
    'can_status',app_private.task_can_status((SELECT x FROM public."Tasks" x WHERE x.id=t.id)),
    'can_cancel',app_private.task_can_cancel((SELECT x FROM public."Tasks" x WHERE x.id=t.id)),
    'can_edit',app_private.task_can_edit((SELECT x FROM public."Tasks" x WHERE x.id=t.id)),
    'progress',app_private.task_progress(t.id),
    'child_sprints',app_private.task_child_sprints(t.id),
    'sprint_path',CASE WHEN t.sprint_transfer_count>0 THEN app_private.task_sprint_path(t.id) END,
    'checklist',coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'text',i.text,'completed',i.completed) ORDER BY i.sort_order,i.id) FROM public."Task_checklist_items" i WHERE i.task_id=t.id),'[]')
   ) ORDER BY t.id) FROM rows t LEFT JOIN public."Employees" e ON e.id=t.assigned_to_employee_id LEFT JOIN public."Task_categories" c ON c.id=t.category_id),'[]'),
  'assignees',coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'avatar_path',e.avatar_path,'active',e.active AND e.archived_at IS NULL) ORDER BY e.name) FROM public."Employees" e WHERE e.id IN (SELECT assigned_to_employee_id FROM visible)),'[]'),
  'departments',coalesce((SELECT jsonb_agg(jsonb_build_object('id',d.id,'name',d.name,'archived',NOT d.active) ORDER BY NOT d.active,d.name) FROM public."Departments" d),'[]')
 ) INTO result;
 RETURN result;
END $$;

CREATE FUNCTION public.tasks_sprint_history(p_query jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; today date; lim integer; result jsonb; BEGIN
 a:=app_private.task_actor(); today:=app_private.task_today();
 IF jsonb_typeof(p_query) IS DISTINCT FROM 'object' OR p_query-ARRAY['limit']<>'{}' OR (p_query ? 'limit' AND jsonb_typeof(p_query->'limit')<>'number') THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 lim:=greatest(1,least(coalesce((p_query->>'limit')::integer,1000),1000));
 WITH reports AS MATERIALIZED (SELECT employee_id FROM app_private.org_assignments(today) WHERE manager_employee_id=a.id),
 sp AS (SELECT s.*,n.items,n.closed_at snap_closed_at FROM public."Task_sprints" s JOIN public."Task_sprint_snapshots" n ON n.sprint_id=s.id WHERE s.closed_at IS NOT NULL ORDER BY s.month_start DESC LIMIT lim)
 SELECT jsonb_build_object('today',today,'employee_id',a.id,'team_available',EXISTS(SELECT FROM reports),
  'sprints',coalesce((SELECT jsonb_agg(app_private.sprint_json((SELECT x FROM public."Task_sprints" x WHERE x.id=sp.id),today)||jsonb_build_object('closed_at',sp.snap_closed_at,
    'items',coalesce((SELECT jsonb_agg(i.item||jsonb_build_object(
      'title',t.title,'current_status',t.status,'current_sprint',app_private.sprint_json(cs,today),'parent_task_id',t.parent_task_id,'priority',t.priority,
      'category_id',t.category_id,'task_department_id',t.task_department_id,'deadline_at',t.deadline_at,'current_assignee_id',t.assigned_to_employee_id,
      'current_transfer_count',t.sprint_transfer_count,'type',app_private.task_type(t),'closed',t.status IN ('completed','cancelled'),
      'mine',coalesce((i.item->>'assignee_id')::bigint=a.id,false),'team',coalesce((i.item->>'assignee_id')::bigint IN (SELECT employee_id FROM reports),false),
      'relevant',t.assigned_to_employee_id=a.id OR t.created_by_employee_id=a.id OR coalesce((i.item->>'assignee_id')::bigint=a.id,false)
        OR EXISTS(SELECT FROM public."Task_events" e WHERE e.task_id=t.id AND e.event_type='COMMENT_ADDED' AND e.actor_employee_id=a.id),
      'assignee',(SELECT jsonb_build_object('id',e.id,'name',e.name,'avatar_path',e.avatar_path) FROM public."Employees" e WHERE e.id=(i.item->>'assignee_id')::bigint),
      'cancelled_by_name',(SELECT e.name FROM public."Employees" e WHERE e.id=(i.item->>'cancelled_by')::bigint),
      'removed_by_name',(SELECT e.name FROM public."Employees" e WHERE e.id=(i.item->>'removed_by')::bigint),
      'to_sprint',(SELECT app_private.sprint_json(ts,today) FROM public."Task_sprints" ts WHERE ts.id=(i.item->>'to_sprint_id')::bigint),
      'sprint_path',app_private.task_sprint_path(t.id),
      'parent_ref',(SELECT jsonb_build_object('id',p.id,'title',p.title,'status',p.status) FROM public."Tasks" p WHERE p.id=t.parent_task_id AND p.deleted_at IS NULL AND app_private.task_can_read(p))
     ) ORDER BY i.ord) FROM jsonb_array_elements(sp.items) WITH ORDINALITY i(item,ord)
      JOIN public."Tasks" t ON t.id=(i.item->>'task_id')::bigint AND t.deleted_at IS NULL AND app_private.task_can_read(t)
      LEFT JOIN public."Task_sprints" cs ON cs.id=t.sprint_id),'[]'))
   ORDER BY sp.month_start DESC) FROM sp),'[]'),
  'departments',coalesce((SELECT jsonb_agg(jsonb_build_object('id',d.id,'name',d.name,'archived',NOT d.active) ORDER BY NOT d.active,d.name) FROM public."Departments" d),'[]')
 ) INTO result;
 RETURN result;
END $$;

CREATE FUNCTION public.tasks_sprint_move_preview(p_query jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ids bigint[]:=ARRAY[]::bigint[]; tid bigint; t public."Tasks"; to_backlog boolean; target bigint; roots jsonb:='[]'; BEGIN
 PERFORM app_private.task_actor();
 IF jsonb_typeof(p_query) IS DISTINCT FROM 'object' OR p_query-ARRAY['task_ids','sprint']<>'{}' OR jsonb_typeof(p_query->'task_ids') IS DISTINCT FROM 'array'
  OR jsonb_array_length(p_query->'task_ids') NOT BETWEEN 1 AND 200 OR NOT (jsonb_typeof(p_query->'sprint')='number' OR p_query->'sprint'='"backlog"'::jsonb) THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 to_backlog:=p_query->'sprint'='"backlog"'::jsonb;
 IF NOT to_backlog THEN target:=(p_query->>'sprint')::bigint; END IF;
 FOR tid IN SELECT DISTINCT (v#>>'{}')::bigint FROM jsonb_array_elements(p_query->'task_ids') v ORDER BY 1 LOOP
  SELECT * INTO t FROM public."Tasks" x WHERE x.id=tid;
  IF NOT FOUND OR t.deleted_at IS NOT NULL OR NOT app_private.task_can_read(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
  IF t.id=ANY(ids) THEN CONTINUE; END IF;
  roots:=roots||jsonb_build_array(jsonb_build_object('id',t.id,'deadline_at',t.deadline_at,'status',t.status));
  IF t.status NOT IN ('completed','cancelled') AND NOT ((to_backlog AND t.status='backlog') OR (NOT to_backlog AND t.sprint_id IS NOT DISTINCT FROM target)) THEN
   ids:=ids||app_private.sprint_move_set(t.id);
  END IF;
 END LOOP;
 RETURN jsonb_build_object('task_ids',to_jsonb(ids),'roots',roots,
  'subtasks',cardinality(ids)-(SELECT count(*) FROM jsonb_array_elements(roots) r WHERE (r->>'id')::bigint=ANY(ids)),
  'with_deadline',(SELECT count(*) FROM public."Tasks" x WHERE x.id=ANY(ids) AND x.deadline_at IS NOT NULL),
  'active_state',(SELECT coalesce(jsonb_agg(x.id ORDER BY x.id),'[]') FROM public."Tasks" x WHERE x.id=ANY(ids) AND x.status IN ('in_progress','review','on_hold')),
  'generated',(SELECT coalesce(jsonb_agg(x.id ORDER BY x.id),'[]') FROM public."Tasks" x WHERE x.id=ANY(ids) AND app_private.task_status_generated(x)),
  'unassigned',(SELECT coalesce(jsonb_agg(x.id ORDER BY x.id),'[]') FROM public."Tasks" x WHERE x.id=ANY(ids) AND x.status='backlog' AND x.assigned_to_employee_id IS NULL),
  'denied',(SELECT coalesce(jsonb_agg(x.id ORDER BY x.id),'[]') FROM public."Tasks" x WHERE x.id=ANY(ids) AND NOT app_private.task_can_edit(x)),
  'closed',(SELECT coalesce(jsonb_agg((r->>'id')::bigint),'[]') FROM jsonb_array_elements(roots) r WHERE r->>'status' IN ('completed','cancelled')),
  'target_open',CASE WHEN to_backlog THEN true ELSE app_private.sprint_is_open(target) END);
END $$;

CREATE FUNCTION app_private.task_sprint_details(p_task public."Tasks",p_details jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE today date:=app_private.task_today(); BEGIN
 RETURN p_details||jsonb_build_object(
  'sprint',(SELECT app_private.sprint_json(s,today) FROM public."Task_sprints" s WHERE s.id=p_task.sprint_id),
  'sprint_transfer_count',p_task.sprint_transfer_count,
  'sprint_path',(SELECT CASE WHEN i.id IS NOT NULL THEN jsonb_build_array(jsonb_build_object('reason','created','to',app_private.sprint_json(i,today),'at',p_task.created_at,'has_event',true)) ELSE '[]'::jsonb END
    FROM (SELECT NULL) z LEFT JOIN public."Task_sprints" i ON i.id=app_private.task_sprint_initial(p_task.id))
   ||(SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',m.id,'from',app_private.sprint_json(fs,today),'to',app_private.sprint_json(ts,today),'reason',m.reason,
    'at',m.created_at,'actor',CASE WHEN e.id IS NOT NULL THEN jsonb_build_object('id',e.id,'name',e.name) END,'status_before',m.status_before,'status_after',m.status_after,
    'deadline_before',m.deadline_before,'deadline_after',m.deadline_after,
    -- the activity already has an event of this operation (sprint commands, rollover): the card shows the row once
    'has_event',EXISTS(SELECT FROM public."Task_events" ev WHERE ev.task_id=m.task_id AND ev.operation_id=m.operation_id AND ev.event_type IN ('TASK_SPRINT_CHANGED','TASK_STATUS_CHANGED')))) ORDER BY m.id),'[]')
   FROM public."Task_sprint_memberships" m LEFT JOIN public."Task_sprints" fs ON fs.id=m.from_sprint_id LEFT JOIN public."Task_sprints" ts ON ts.id=m.to_sprint_id
   LEFT JOIN public."Employees" e ON e.id=m.actor_employee_id WHERE m.task_id=p_task.id),
  'child_sprints',app_private.task_child_sprints(p_task.id),
  'children',(SELECT coalesce(jsonb_agg(x.ch||jsonb_build_object('sprint_id',c.sprint_id) ORDER BY x.ord),'[]')
   FROM jsonb_array_elements(coalesce(p_details->'children','[]')) WITH ORDINALITY x(ch,ord) JOIN public."Tasks" c ON c.id=(x.ch->>'id')::bigint));
END $$;
DO $$ DECLARE d text:=pg_get_functiondef('public.tasks_details(bigint)'::regprocedure); x text;
 a1 text:=$a$ RETURN jsonb_set(r,'{permissions}',coalesce(r->'permissions','{}')||$a$; b1 text:=$b$ r:=jsonb_set(r,'{permissions}',coalesce(r->'permissions','{}')||$b$;
 a2 text:=$a$JOIN public."Tasks" c ON c.id=(x.ch->>'id')::bigint));$a$;
 b2 text:=$b$JOIN public."Tasks" c ON c.id=(x.ch->>'id')::bigint));
 -- 202612160002: sprint, sprint path, subtask sprints (РБ-047 / РБ-053)
 RETURN app_private.task_sprint_details(t,r);$b$; BEGIN
 IF (length(d)-length(replace(d,a1,'')))/length(a1)<>1 OR (length(d)-length(replace(d,a2,'')))/length(a2)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: tasks_details anchors'; END IF;
 INSERT INTO app_private.migration_202612160002_prior VALUES('public.tasks_details(bigint)',d);
 EXECUTE replace(replace(d,a1,b1),a2,b2);
END $$;

REVOKE ALL ON FUNCTION app_private.task_type(public."Tasks"),app_private.task_child_sprints(bigint),app_private.task_sprint_initial(bigint),app_private.task_sprint_path(bigint),
 app_private.task_sprint_details(public."Tasks",jsonb) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.tasks_sprints(),public.tasks_sprint_data(jsonb),public.tasks_sprint_history(jsonb),public.tasks_sprint_move_preview(jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.tasks_sprints(),public.tasks_sprint_data(jsonb),public.tasks_sprint_history(jsonb),public.tasks_sprint_move_preview(jsonb) TO authenticated;
COMMIT;
