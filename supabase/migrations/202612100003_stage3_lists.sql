-- Stage 3 — task list, task details and recurring list contracts:
--  * РБ-035 / У-027: with «Показати закриті» off a closed task (Done, Cancelled) is never shown, not even as ancestor
--    context; an active task whose parent is closed is shown at the top level with `parent_ref` {id, title, status} —
--    only when that parent is readable (no title of an unreadable task is exposed). Counters come from the visible set.
--  * У-031: an On hold task is never overdue.
--  * РБ-033 / У-026: `assignees`, `categories`, `departments` arrays (OR within, AND between; "none" = not set); the
--    status filter takes the Stage 3 codes (older codes in a stale saved filter are mapped: planned / unplanned → todo,
--    paused → in_progress). `assignees` in the answer carry `active` (inactive employees: found by search only).
--  * РБ-034: rows and details carry `task_department` {id, name, archived}; the answer lists the departments.
--  * РБ-032: rows carry `can_status` / `can_cancel` (inline status change); details add permissions.status / .cancel,
--    `timer` {running, mine, sessions, minutes} (РБ-031 «Додатковий час не буде записано»).
--  * РБ-039: rows carry `process_root` (the run id) when the task is the root of a process run.
--  * РБ-037 / У-030: tasks_recurring_list gains `view` (mine | team | relevant | all; default all for older callers —
--    the page opens «Мої»), per-view counters, and the РБ-033 filters (assignees, categories, departments, priorities).
-- Rollback: supabase/rollback/stage3/202612100003_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regprocedure('app_private.task_department_command(jsonb,uuid)') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612100002'; END IF;
 IF to_regclass('app_private.migration_202612100003_prior') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612100003 already applied'; END IF;
END $$;
CREATE TABLE app_private.migration_202612100003_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612100003_prior FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO app_private.migration_202612100003_prior
SELECT s, pg_get_functiondef(to_regprocedure(s)) FROM unnest(ARRAY['public.tasks_list(jsonb)','public.tasks_recurring_list(jsonb)']) s;

-- array filter helper: ids + 'none'; NULL = no filter
CREATE FUNCTION app_private.task_filter_ids(p_query jsonb,p_key text) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
BEGIN
 IF NOT p_query ? p_key THEN RETURN NULL; END IF;
 IF jsonb_typeof(p_query->p_key)<>'array' OR EXISTS(SELECT FROM jsonb_array_elements(p_query->p_key) v
   WHERE NOT (jsonb_typeof(v)='number' OR v='"none"'::jsonb)) THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 RETURN CASE WHEN jsonb_array_length(p_query->p_key)=0 THEN NULL ELSE p_query->p_key END;
END $$;
CREATE FUNCTION app_private.task_filter_match(p_filter jsonb,p_value bigint) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT p_filter IS NULL OR (p_value IS NULL AND p_filter @> '["none"]'::jsonb) OR (p_value IS NOT NULL AND p_filter @> to_jsonb(p_value)) $$;

CREATE OR REPLACE FUNCTION public.tasks_list(p_query jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; result jsonb; zone text; today date;
 page integer:=greatest(1,least(coalesce((p_query->>'page')::integer,1),1000000));
 size integer:=greatest(1,least(coalesce((p_query->>'page_size')::integer,10),50));
 view text:=coalesce(nullif(p_query->>'view',''),'all'); tab text:=coalesce(nullif(p_query->>'tab',''),'all');
 sort text:=coalesce(nullif(p_query->>'sort',''),'deadline'); dir text;
 v2 boolean:=p_query ? 'show_closed'; show_closed boolean; hide_closed boolean; st text[]; pr text[]; fa jsonb; fc jsonb; fd jsonb;
BEGIN
 a:=app_private.task_actor(); SELECT company_timezone INTO zone FROM public."Task_module_settings"; today:=app_private.task_today();
 IF jsonb_typeof(p_query) IS DISTINCT FROM 'object' OR p_query-ARRAY['page','page_size','search','tab','view','status','priority','statuses','priorities','show_closed','assignee','category','assignees','categories','departments','deadline_from','deadline_to','sort','dir']<>'{}' THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 IF view NOT IN ('my','team','relevant','all') OR tab NOT IN ('active','completed','overdue','all') OR sort NOT IN ('deadline','priority','created','updated','status','title') OR coalesce(p_query->>'dir','') NOT IN ('','asc','desc') THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 IF v2 AND (jsonb_typeof(p_query->'show_closed')<>'boolean' OR tab='completed') THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 show_closed:=coalesce((p_query->>'show_closed')::boolean,false); hide_closed:=v2 AND NOT show_closed;
 IF p_query ? 'statuses' THEN
  IF jsonb_typeof(p_query->'statuses')<>'array' THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
  SELECT array_agg(DISTINCT CASE WHEN v IN ('planned','unplanned') THEN 'todo' WHEN v='paused' THEN 'in_progress' ELSE v END) INTO st FROM jsonb_array_elements_text(p_query->'statuses') v;
 ELSIF coalesce(p_query->>'status','')<>'' THEN st:=ARRAY[CASE WHEN p_query->>'status' IN ('planned','unplanned') THEN 'todo' WHEN p_query->>'status'='paused' THEN 'in_progress' ELSE p_query->>'status' END]; END IF;
 IF p_query ? 'priorities' THEN
  IF jsonb_typeof(p_query->'priorities')<>'array' THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
  SELECT array_agg(DISTINCT v) INTO pr FROM jsonb_array_elements_text(p_query->'priorities') v;
 ELSIF coalesce(p_query->>'priority','')<>'' THEN pr:=ARRAY[p_query->>'priority']; END IF;
 IF EXISTS(SELECT FROM unnest(st) x WHERE x NOT IN ('backlog','todo','in_progress','review','completed','on_hold','cancelled'))
  OR EXISTS(SELECT FROM unnest(pr) x WHERE x NOT IN ('low','medium','high','critical')) THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 fa:=app_private.task_filter_ids(p_query,'assignees'); fc:=app_private.task_filter_ids(p_query,'categories'); fd:=app_private.task_filter_ids(p_query,'departments');
 IF fa IS NULL AND coalesce(p_query->>'assignee','')<>'' THEN fa:=jsonb_build_array((p_query->>'assignee')::bigint); END IF;
 IF fc IS NULL AND coalesce(p_query->>'category','')<>'' THEN fc:=jsonb_build_array((p_query->>'category')::bigint); END IF;
 dir:=coalesce(nullif(p_query->>'dir',''),CASE WHEN sort IN ('priority','created','updated') THEN 'desc' ELSE 'asc' END);
 WITH RECURSIVE reports AS MATERIALIZED (SELECT employee_id FROM app_private.org_assignments(today) WHERE manager_employee_id=a.id),
 visible AS MATERIALIZED (
  SELECT t.*,t.status NOT IN ('completed','cancelled','backlog','on_hold') AND t.deadline_at<now() AS overdue,
   t.status IN ('completed','cancelled') AS closed,
   t.assigned_to_employee_id IN (SELECT employee_id FROM reports) AS team,
   t.assigned_to_employee_id=a.id OR t.created_by_employee_id=a.id
    OR EXISTS(SELECT FROM public."Task_events" e WHERE e.task_id=t.id AND e.event_type='COMMENT_ADDED' AND e.actor_employee_id=a.id)
    OR EXISTS(SELECT FROM public."Task_approval_requests" r WHERE r.task_id=t.id AND r.status='pending' AND r.approver_employee_id=a.id)
    OR (t.source_type='process' AND (t.source_metadata->'step'->>'approver_id'=a.id::text OR EXISTS(SELECT FROM public."Process_instances" i WHERE i.id=(t.source_metadata->>'process_instance_id')::bigint AND i.owner_employee_id=a.id))) AS relevant
  FROM public."Tasks" t WHERE t.deleted_at IS NULL AND app_private.task_can_read(t)
 ), base AS MATERIALIZED (
  SELECT t.* FROM visible t WHERE
   (coalesce(p_query->>'search','')='' OR strpos(lower(t.title),lower(p_query->>'search'))>0 OR t.id::text=trim(leading '#' from p_query->>'search'))
   AND (st IS NULL OR cardinality(st)=0 OR t.status=ANY(st))
   AND (pr IS NULL OR cardinality(pr)=0 OR t.priority=ANY(pr))
   AND app_private.task_filter_match(fa,t.assigned_to_employee_id) AND app_private.task_filter_match(fc,t.category_id) AND app_private.task_filter_match(fd,t.task_department_id)
   AND (coalesce(p_query->>'deadline_from','')='' OR (t.deadline_at AT TIME ZONE zone)::date>=nullif(p_query->>'deadline_from','')::date)
   AND (coalesce(p_query->>'deadline_to','')='' OR (t.deadline_at AT TIME ZONE zone)::date<=nullif(p_query->>'deadline_to','')::date)
 ), filtered AS MATERIALIZED (
  SELECT b.* FROM base b WHERE CASE view WHEN 'my' THEN b.assigned_to_employee_id=a.id WHEN 'team' THEN b.team WHEN 'relevant' THEN b.relevant ELSE true END
 ), matching AS MATERIALIZED (
  SELECT * FROM filtered WHERE CASE WHEN v2 THEN (show_closed OR NOT closed) AND (tab<>'overdue' OR overdue)
   ELSE CASE tab WHEN 'active' THEN NOT closed WHEN 'completed' THEN closed WHEN 'overdue' THEN overdue ELSE true END END
 ), chain AS (
  -- matching tasks plus the minimum authorized ancestor chain (У-004); with closed tasks hidden the chain stops at a
  -- closed ancestor (У-027)
  SELECT m.id,m.parent_task_id FROM matching m
  UNION SELECT v.id,v.parent_task_id FROM chain c JOIN visible v ON v.id=c.parent_task_id WHERE NOT (hide_closed AND v.closed)
 ), nodes AS MATERIALIZED (
  SELECT v.*,EXISTS(SELECT FROM matching m WHERE m.id=v.id) AS match,
   CASE WHEN EXISTS(SELECT FROM chain c WHERE c.id=v.parent_task_id) THEN v.parent_task_id END AS tree_parent,
   CASE sort WHEN 'deadline' THEN extract(epoch FROM v.deadline_at) WHEN 'created' THEN extract(epoch FROM v.created_at) WHEN 'updated' THEN extract(epoch FROM v.updated_at) WHEN 'priority' THEN CASE v.priority WHEN 'critical' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END END AS key_num,
   CASE sort WHEN 'status' THEN app_private.task_status_rank(v.status)::text||v.status WHEN 'title' THEN lower(v.title) END AS key_text
  FROM visible v WHERE EXISTS(SELECT FROM chain c WHERE c.id=v.id)
 ), ranked AS MATERIALIZED (
  SELECT n.*,row_number() OVER (PARTITION BY n.tree_parent ORDER BY
   CASE WHEN dir='asc' THEN n.key_num END ASC NULLS LAST,CASE WHEN dir='desc' THEN n.key_num END DESC NULLS LAST,
   CASE WHEN dir='asc' THEN n.key_text END ASC NULLS LAST,CASE WHEN dir='desc' THEN n.key_text END DESC NULLS LAST,n.id DESC) AS sibling_rank FROM nodes n
 ), tree AS (
  SELECT r.id,0 AS depth,ARRAY[r.sibling_rank] AS path FROM ranked r WHERE r.tree_parent IS NULL
  UNION ALL SELECT r.id,w.depth+1,w.path||r.sibling_rank FROM tree w JOIN ranked r ON r.tree_parent=w.id WHERE w.depth<200
 ), page_rows AS (
  SELECT r.*,w.depth,w.path FROM ranked r JOIN tree w ON w.id=r.id WHERE w.path[1]>(page-1)*size AND w.path[1]<=page*size
 )
 SELECT jsonb_build_object(
  'items',coalesce((SELECT jsonb_agg((to_jsonb(t)-ARRAY['key_num','key_text','sibling_rank','path','team','relevant','tree_parent'])||jsonb_build_object(
   'tree_parent_id',t.tree_parent,'depth',t.depth,'match',t.match,
   'assignee',CASE WHEN e.id IS NOT NULL THEN jsonb_build_object('id',e.id,'name',e.name,'avatar_path',e.avatar_path) END,
   'category',CASE WHEN c.id IS NOT NULL THEN jsonb_build_object('id',c.id,'name',c.name) END,
   'task_department',app_private.task_department_json(t.task_department_id),
   'parent_ref',CASE WHEN t.tree_parent IS NULL AND t.parent_task_id IS NOT NULL THEN (SELECT jsonb_build_object('id',p.id,'title',p.title,'status',p.status) FROM visible p WHERE p.id=t.parent_task_id) END,
   'process_root',CASE WHEN t.source_metadata->>'process_root'='true' THEN (t.source_metadata->>'process_instance_id')::bigint END,
   'can_status',app_private.task_can_status((SELECT x FROM public."Tasks" x WHERE x.id=t.id)),'can_cancel',app_private.task_can_cancel((SELECT x FROM public."Tasks" x WHERE x.id=t.id)),
   'progress',app_private.task_progress(t.id),
   'checklist',coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'text',i.text,'completed',i.completed) ORDER BY i.sort_order,i.id) FROM public."Task_checklist_items" i WHERE i.task_id=t.id),'[]')
  ) ORDER BY t.path) FROM page_rows t LEFT JOIN public."Employees" e ON e.id=t.assigned_to_employee_id LEFT JOIN public."Task_categories" c ON c.id=t.category_id),'[]'),
  'total',(SELECT count(*) FROM tree WHERE depth=0),'matching',(SELECT count(*) FROM matching),'page',page,'page_size',size,
  'counts',(SELECT jsonb_build_object('all',count(*) FILTER(WHERE NOT (hide_closed AND closed)),'active',count(*) FILTER(WHERE NOT closed),'completed',count(*) FILTER(WHERE closed),'overdue',count(*) FILTER(WHERE overdue)) FROM filtered),
  'views',CASE WHEN v2 THEN
    (SELECT jsonb_build_object('my',count(*) FILTER(WHERE assigned_to_employee_id=a.id),'team',count(*) FILTER(WHERE team),'relevant',count(*) FILTER(WHERE relevant),'all',count(*))
     FROM base WHERE (show_closed OR NOT closed) AND (tab<>'overdue' OR overdue))
   ELSE (SELECT jsonb_build_object('my',count(*) FILTER(WHERE assigned_to_employee_id=a.id),'team',count(*) FILTER(WHERE team),'relevant',count(*) FILTER(WHERE relevant),'all',count(*)) FROM visible WHERE NOT closed) END,
  'show_closed',CASE WHEN v2 THEN show_closed END,
  'team_available',EXISTS(SELECT FROM reports),
  'assignees',coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'active',e.active AND e.archived_at IS NULL) ORDER BY e.name) FROM public."Employees" e WHERE e.id IN (SELECT assigned_to_employee_id FROM visible)),'[]'),
  'departments',coalesce((SELECT jsonb_agg(jsonb_build_object('id',d.id,'name',d.name,'archived',NOT d.active) ORDER BY NOT d.active,d.name) FROM public."Departments" d),'[]')
 ) INTO result;
 RETURN result;
END $$;

-- details: department, timer, status / cancel rights
ALTER FUNCTION public.tasks_details(bigint) RENAME TO tasks_details_20261210;
REVOKE ALL ON FUNCTION public.tasks_details_20261210(bigint) FROM PUBLIC,anon,authenticated;
ALTER FUNCTION public.tasks_details_20261210(bigint) SET SCHEMA app_private;
CREATE FUNCTION public.tasks_details(p_task bigint) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; r jsonb; t public."Tasks"; BEGIN
 a:=app_private.task_actor();
 r:=app_private.tasks_details_20261210(p_task);
 IF NOT r ? 'task' OR coalesce((r->>'deleted')::boolean,false) THEN RETURN r; END IF;
 SELECT * INTO t FROM public."Tasks" WHERE id=p_task;
 RETURN jsonb_set(r,'{permissions}',coalesce(r->'permissions','{}')||jsonb_build_object('status',app_private.task_can_status(t),'cancel',app_private.task_can_cancel(t)))
  ||jsonb_build_object('task_department',app_private.task_department_json(t.task_department_id),
   'timer',(SELECT jsonb_build_object('running',coalesce(bool_or(s.ended_at IS NULL),false),'mine',coalesce(bool_or(s.ended_at IS NULL AND s.employee_id=a.id),false),'sessions',count(*),
     'minutes',coalesce(round(sum(extract(epoch FROM coalesce(s.ended_at,clock_timestamp())-s.started_at))/60),0)) FROM public."Task_work_sessions" s WHERE s.task_id=t.id),
   'process_root',CASE WHEN t.source_metadata->>'process_root'='true' THEN (t.source_metadata->>'process_instance_id')::bigint END);
END $$;
REVOKE ALL ON FUNCTION public.tasks_details(bigint) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.tasks_details(bigint) TO authenticated;

-- recurring list: views (РБ-037) and filters (РБ-033)
CREATE OR REPLACE FUNCTION public.tasks_recurring_list(p_query jsonb DEFAULT '{}'::jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; st text:=coalesce(nullif(p_query->>'status',''),'all'); q text:=lower(coalesce(p_query->>'search','')); view text:=coalesce(nullif(p_query->>'view',''),'all');
 pr text[]; fa jsonb; fc jsonb; fd jsonb; BEGIN
 a:=app_private.task_actor();
 IF jsonb_typeof(p_query) IS DISTINCT FROM 'object' OR p_query-ARRAY['status','search','view','assignees','categories','departments','priorities']<>'{}' OR st NOT IN ('active','inactive','all') OR view NOT IN ('my','team','relevant','all') THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 IF p_query ? 'priorities' THEN
  IF jsonb_typeof(p_query->'priorities')<>'array' THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
  SELECT array_agg(DISTINCT v) INTO pr FROM jsonb_array_elements_text(p_query->'priorities') v;
  IF EXISTS(SELECT FROM unnest(pr) x WHERE x NOT IN ('low','medium','high','critical')) THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 END IF;
 fa:=app_private.task_filter_ids(p_query,'assignees'); fc:=app_private.task_filter_ids(p_query,'categories'); fd:=app_private.task_filter_ids(p_query,'departments');
 RETURN (WITH RECURSIVE reports AS MATERIALIZED (SELECT employee_id FROM app_private.org_assignments(app_private.task_today()) WHERE manager_employee_id=a.id),
  visible AS MATERIALIZED (
   SELECT t.*,app_private.rt_effective(t.id) AS effective,app_private.rt_can_edit(t) AS can_edit,app_private.rt_can_delete(t) AS can_delete,
    t.assigned_to_employee_id=a.id AS mine,t.assigned_to_employee_id IN (SELECT employee_id FROM reports) AS team,
    (t.assigned_to_employee_id=a.id OR t.created_by_employee_id=a.id) AS relevant
   FROM public."Recurring_templates" t WHERE t.deleted_at IS NULL AND app_private.rt_can_read(t)
  ), base AS MATERIALIZED (
   SELECT v.* FROM visible v WHERE (st='all' OR (st='active')=v.effective) AND (q='' OR strpos(lower(v.title),q)>0)
    AND (pr IS NULL OR cardinality(pr)=0 OR v.priority=ANY(pr))
    AND app_private.task_filter_match(fa,v.assigned_to_employee_id) AND app_private.task_filter_match(fc,v.category_id) AND app_private.task_filter_match(fd,v.task_department_id)
  ), matching AS (
   SELECT b.id FROM base b WHERE CASE view WHEN 'my' THEN b.mine WHEN 'team' THEN b.team WHEN 'relevant' THEN b.relevant ELSE true END
  ), chain AS (
   SELECT m.id FROM matching m UNION SELECT v.parent_id FROM chain c JOIN visible v ON v.id=c.id WHERE v.parent_id IS NOT NULL
  ), nodes AS (
   SELECT v.*,EXISTS(SELECT FROM matching m WHERE m.id=v.id) AS match,CASE WHEN EXISTS(SELECT FROM chain c WHERE c.id=v.parent_id) THEN v.parent_id END AS tree_parent FROM visible v WHERE v.id IN (SELECT id FROM chain)
  ), tree AS (
   SELECT n.id,0 AS depth,ARRAY[n.sort_order::bigint,n.id] AS path FROM nodes n WHERE n.tree_parent IS NULL
   UNION ALL SELECT n.id,w.depth+1,w.path||n.sort_order::bigint||n.id FROM tree w JOIN nodes n ON n.tree_parent=w.id WHERE w.depth<1000
  )
  SELECT jsonb_build_object('items',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'id',n.id,'parent_id',n.parent_id,'tree_parent_id',n.tree_parent,'depth',w.depth,'match',n.match,'title',n.title,'priority',n.priority,'recurrence',n.recurrence,
    'kind',CASE WHEN n.recurrence IS NOT NULL THEN 'recurring' WHEN app_private.rt_recurring_ancestor(n.id) IS NOT NULL THEN 'copied' ELSE 'group' END,
    'assignee',(SELECT jsonb_build_object('id',e.id,'name',e.name,'avatar_path',e.avatar_path) FROM public."Employees" e WHERE e.id=n.assigned_to_employee_id),
    'category',(SELECT jsonb_build_object('id',c.id,'name',c.name) FROM public."Task_categories" c WHERE c.id=n.category_id),
    'task_department',app_private.task_department_json(n.task_department_id),
    'active',n.active,'effective_active',n.effective,'inactive_reason',n.inactive_reason,'next_occurrence',app_private.rt_next(n.id),'version',n.version,
    'can_edit',n.can_edit,'can_delete',n.can_delete) ORDER BY w.path) FROM nodes n JOIN tree w ON w.id=n.id),'[]'),
   'counts',(SELECT jsonb_build_object('all',count(*),'active',count(*) FILTER(WHERE effective),'inactive',count(*) FILTER(WHERE NOT effective)) FROM visible),
   'views',(SELECT jsonb_build_object('my',count(*) FILTER(WHERE mine),'team',count(*) FILTER(WHERE team),'relevant',count(*) FILTER(WHERE relevant),'all',count(*)) FROM base),
   'team_available',EXISTS(SELECT FROM reports),
   'assignees',coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'active',e.active AND e.archived_at IS NULL) ORDER BY e.name) FROM public."Employees" e WHERE e.id IN (SELECT assigned_to_employee_id FROM visible)),'[]'),
   'departments',coalesce((SELECT jsonb_agg(jsonb_build_object('id',d.id,'name',d.name,'archived',NOT d.active) ORDER BY NOT d.active,d.name) FROM public."Departments" d),'[]'))
 );
END $$;
REVOKE ALL ON FUNCTION app_private.task_filter_ids(jsonb,text),app_private.task_filter_match(jsonb,bigint) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
