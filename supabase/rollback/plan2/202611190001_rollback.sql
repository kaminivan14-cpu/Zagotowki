-- ROLLBACK of supabase/migrations/202611190001_work_stage1.sql  —  TEST PROJECT ONLY (meuzkduxttjcuiynsnaa).
-- NEVER run against production. See supabase/rollback/plan2/README.md for target verification and the procedure.
--
-- Reverses: Backlog status and the nullable assignee, task_can_edit / checklist / comment / Backlog commands,
-- Task_comment_states, the tasks.comments.moderate grants, and restores the previous bodies of task_can_read,
-- tasks_details, tasks_events, tasks_notifications and tasks_list(jsonb) verbatim (generated with
-- scripts/plan2-rollback-defs.mjs 202611190001 ...).
-- Refuses (and changes nothing) while Backlog or unassigned tasks exist: those rows cannot be represented by the
-- previous schema. Move them out of Backlog (set_backlog {backlog:false}) or restore the full backup instead.
-- Not reversible individually (kept, harmless): CHECKLIST_* / COMMENT_EDITED / COMMENT_DELETED rows in the append-only
-- Task_events log (the previous UI shows them as «Зміна завдання»). Comment edits/tombstones are archived in
-- app_private.rollback_202611190001_comment_states before the table is dropped (deleted comments become visible
-- again in the previous UI — their original text was never removed from Task_events).
BEGIN;
DO $$ BEGIN
 IF EXISTS(SELECT FROM public."Tasks" WHERE status='backlog' OR assigned_to_employee_id IS NULL) THEN
  RAISE EXCEPTION 'ROLLBACK_BLOCKED: % task(s) are in Backlog or unassigned; move them out of Backlog first or use the full restore',
   (SELECT count(*) FROM public."Tasks" WHERE status='backlog' OR assigned_to_employee_id IS NULL);
 END IF;
 IF to_regprocedure('app_private.task_dispatch_20261111(text,jsonb,uuid)') IS NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: 202611190001 is not applied'; END IF;
 IF to_regprocedure('app_private.task_trash_command(text,jsonb,uuid)') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202611190002 first'; END IF;
END $$;

CREATE TABLE app_private.rollback_202611190001_comment_states AS SELECT *,clock_timestamp() AS archived_at FROM public."Task_comment_states";
REVOKE ALL ON app_private.rollback_202611190001_comment_states FROM PUBLIC,anon,authenticated;

DROP FUNCTION app_private.task_dispatch(text,jsonb,uuid);
ALTER FUNCTION app_private.task_dispatch_20261111(text,jsonb,uuid) RENAME TO task_dispatch;
DROP FUNCTION app_private.task_validate_args(text,jsonb);
ALTER FUNCTION app_private.task_validate_args_20261111(text,jsonb) RENAME TO task_validate_args;

-- app_private.task_can_read(p_task "Tasks") as defined before 202611190001
CREATE OR REPLACE FUNCTION app_private.task_can_read(p_task "Tasks")
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$ DECLARE a public."Employees"; BEGIN a:=app_private.task_actor(); RETURN EXISTS(SELECT FROM public."Task_approval_requests" r WHERE r.task_id=p_task.id AND r.status='pending' AND r.approver_employee_id=a.id AND app_private.has_permission('tasks.approve')) OR p_task.assigned_to_employee_id=a.id OR p_task.created_by_employee_id=a.id OR app_private.task_scope('tasks.read.scope',p_task.assigned_to_employee_id); END $function$
;

-- public.tasks_details(p_task bigint) as defined before 202611190001
CREATE OR REPLACE FUNCTION public.tasks_details(p_task bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE a public."Employees"; t public."Tasks"; can_edit boolean; BEGIN
 a:=app_private.task_actor(); SELECT * INTO t FROM public."Tasks" WHERE id=p_task;
 IF NOT FOUND OR NOT app_private.task_can_read(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 can_edit:=t.deleted_at IS NULL AND (t.created_by_employee_id=a.id OR app_private.task_scope('tasks.plan.scope',t.assigned_to_employee_id));
 RETURN jsonb_build_object('task',to_jsonb(t),
  'assignee',(SELECT jsonb_build_object('id',e.id,'name',e.name,'avatar_path',e.avatar_path) FROM public."Employees" e WHERE e.id=t.assigned_to_employee_id),
  'creator',(SELECT jsonb_build_object('id',e.id,'name',e.name,'avatar_path',e.avatar_path) FROM public."Employees" e WHERE e.id=t.created_by_employee_id),
  'parent',(SELECT jsonb_build_object('id',p.id,'title',p.title,'status',p.status) FROM public."Tasks" p WHERE p.id=t.parent_task_id AND p.deleted_at IS NULL AND app_private.task_can_read(p)),
  'ancestors',(WITH RECURSIVE up AS (SELECT p.id,p.parent_task_id,p.title,p.status,1 AS level FROM public."Tasks" p WHERE p.id=t.parent_task_id AND p.deleted_at IS NULL AND app_private.task_can_read(p)
   UNION ALL SELECT p.id,p.parent_task_id,p.title,p.status,up.level+1 FROM up JOIN public."Tasks" p ON p.id=up.parent_task_id WHERE p.deleted_at IS NULL AND app_private.task_can_read(p) AND up.level<100)
   SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'status',status) ORDER BY level DESC),'[]') FROM up),
  'children',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'status',c.status,'priority',c.priority,'deadline_at',c.deadline_at,'version',c.version,'parent_task_id',c.parent_task_id,'assigned_to_employee_id',c.assigned_to_employee_id,'created_by_employee_id',c.created_by_employee_id,
    'assignee',(SELECT jsonb_build_object('id',e.id,'name',e.name,'avatar_path',e.avatar_path) FROM public."Employees" e WHERE e.id=c.assigned_to_employee_id),'progress',app_private.task_progress(c.id)) ORDER BY c.id),'[]')
   FROM public."Tasks" c WHERE c.parent_task_id=t.id AND c.deleted_at IS NULL AND app_private.task_can_read(c)),
  'children_hidden',(SELECT count(*) FROM public."Tasks" c WHERE c.parent_task_id=t.id AND c.deleted_at IS NULL AND NOT app_private.task_can_read(c)),
  'incomplete_children',(SELECT count(*) FROM public."Tasks" c WHERE c.parent_task_id=t.id AND c.deleted_at IS NULL AND c.status NOT IN ('completed','cancelled')),
  'progress',app_private.task_progress(t.id),
  'checklist',(SELECT coalesce(jsonb_agg(c ORDER BY sort_order,id),'[]') FROM public."Task_checklist_items" c WHERE task_id=t.id),
  'attachments',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'mime',f.mime,'size_bytes',f.size_bytes,'created_at',f.created_at,'uploaded_by',jsonb_build_object('id',e.id,'name',e.name),'can_remove',t.deleted_at IS NULL AND (f.uploaded_by=a.id OR can_edit)) ORDER BY f.created_at DESC),'[]') FROM public."Task_files" f JOIN public."Employees" e ON e.id=f.uploaded_by WHERE f.task_id=t.id AND f.removed_at IS NULL),
  'dependencies',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',d.id,'title',d.title,'status',d.status) ORDER BY d.id),'[]') FROM public."Task_dependencies" dep JOIN public."Tasks" d ON d.id=dep.depends_on_task_id WHERE dep.task_id=t.id AND app_private.task_can_read(d)),
  'permissions',jsonb_build_object('edit',can_edit,'assign',can_edit AND app_private.has_permission('tasks.assign'),'delete',can_edit,'attach',t.deleted_at IS NULL AND (can_edit OR t.assigned_to_employee_id=a.id),'work',t.deleted_at IS NULL AND t.assigned_to_employee_id=a.id),
  'events',(SELECT coalesce(jsonb_agg(x ORDER BY x.id),'[]') FROM (SELECT e.*,(SELECT jsonb_build_object('id',p.id,'name',p.name,'avatar_path',p.avatar_path) FROM public."Employees" p WHERE p.id=e.actor_employee_id) AS actor FROM public."Task_events" e WHERE e.task_id=t.id ORDER BY e.id DESC LIMIT 100) x));
END $function$
;

-- public.tasks_events(p_task bigint, p_before bigint) as defined before 202611190001
CREATE OR REPLACE FUNCTION public.tasks_events(p_task bigint, p_before bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$ DECLARE t public."Tasks"; result jsonb; BEGIN
 PERFORM app_private.task_actor(); SELECT * INTO t FROM public."Tasks" WHERE id=p_task; IF NOT FOUND OR NOT app_private.task_can_read(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('events',coalesce(jsonb_agg(e ORDER BY id),'[]'),'next_cursor',CASE WHEN count(*)=100 THEN min(id) END) INTO result FROM(SELECT x.*,(SELECT jsonb_build_object('id',p.id,'name',p.name,'avatar_path',p.avatar_path) FROM public."Employees" p WHERE p.id=x.actor_employee_id) AS actor FROM public."Task_events" x WHERE x.task_id=p_task AND (p_before IS NULL OR x.id<p_before) ORDER BY x.id DESC LIMIT 100)e; RETURN result;
END $function$
;

-- public.tasks_notifications(p_filter text, p_before bigint, p_limit integer) as defined before 202611190001
CREATE OR REPLACE FUNCTION public.tasks_notifications(p_filter text DEFAULT 'all'::text, p_before bigint DEFAULT NULL::bigint, p_limit integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$ DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 IF coalesce(p_filter,'all') NOT IN ('all','unread','read') THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 RETURN jsonb_build_object(
  'items',(SELECT coalesce(jsonb_agg(x ORDER BY x.id DESC),'[]') FROM (
   SELECT n.id,n.kind,n.read_at,n.created_at,n.task_id,e.event_type,
    CASE WHEN r.readable THEN e.metadata-ARRAY['before','after'] ELSE '{}'::jsonb END AS metadata,
    (SELECT jsonb_build_object('id',p.id,'name',p.name,'avatar_path',p.avatar_path) FROM public."Employees" p WHERE p.id=e.actor_employee_id) AS actor,
    CASE WHEN r.readable THEN jsonb_build_object('id',t.id,'title',t.title,'status',t.status,'deleted',t.deleted_at IS NOT NULL) END AS task
   FROM public."Task_notifications" n JOIN public."Task_events" e ON e.id=n.event_id JOIN public."Tasks" t ON t.id=n.task_id
   CROSS JOIN LATERAL (SELECT app_private.task_can_read(t) AS readable) r
   WHERE n.recipient_employee_id=a.id AND (p_before IS NULL OR n.id<p_before) AND CASE coalesce(p_filter,'all') WHEN 'unread' THEN n.read_at IS NULL WHEN 'read' THEN n.read_at IS NOT NULL ELSE true END
   ORDER BY n.id DESC LIMIT greatest(1,least(coalesce(p_limit,30),100))) x),
  'unread',(SELECT count(*) FROM public."Task_notifications" WHERE recipient_employee_id=a.id AND read_at IS NULL),
  'latest_id',(SELECT max(id) FROM public."Task_notifications" WHERE recipient_employee_id=a.id));
END $function$
;

-- public.tasks_list(p_query jsonb) as defined before 202611190001
CREATE OR REPLACE FUNCTION public.tasks_list(p_query jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE a public."Employees"; result jsonb; zone text; today date;
 page integer:=greatest(1,least(coalesce((p_query->>'page')::integer,1),1000000));
 size integer:=greatest(1,least(coalesce((p_query->>'page_size')::integer,10),50));
 view text:=coalesce(nullif(p_query->>'view',''),'all'); tab text:=coalesce(nullif(p_query->>'tab',''),'all'); -- defaults keep the 2026-10-26 contract; the UI requests 'active'
 sort text:=coalesce(nullif(p_query->>'sort',''),'deadline'); dir text;
BEGIN
 a:=app_private.task_actor(); SELECT company_timezone INTO zone FROM public."Task_module_settings"; today:=app_private.task_today();
 IF jsonb_typeof(p_query) IS DISTINCT FROM 'object' OR p_query-ARRAY['page','page_size','search','tab','view','status','priority','assignee','category','deadline_from','deadline_to','sort','dir']<>'{}' THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 IF view NOT IN ('my','team','relevant','all') OR tab NOT IN ('active','completed','overdue','all') OR sort NOT IN ('deadline','priority','created','updated','status','title') OR coalesce(p_query->>'dir','') NOT IN ('','asc','desc') THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 dir:=coalesce(nullif(p_query->>'dir',''),CASE WHEN sort IN ('priority','created','updated') THEN 'desc' ELSE 'asc' END);
 WITH RECURSIVE reports AS MATERIALIZED (SELECT employee_id FROM app_private.org_assignments(today) WHERE manager_employee_id=a.id),
 visible AS MATERIALIZED (
  SELECT t.*,t.status NOT IN ('completed','cancelled') AND t.deadline_at<now() AS overdue,
   t.assigned_to_employee_id IN (SELECT employee_id FROM reports) AS team,
   t.assigned_to_employee_id=a.id OR t.created_by_employee_id=a.id
    OR EXISTS(SELECT FROM public."Task_events" e WHERE e.task_id=t.id AND e.event_type='COMMENT_ADDED' AND e.actor_employee_id=a.id)
    OR EXISTS(SELECT FROM public."Task_approval_requests" r WHERE r.task_id=t.id AND r.status='pending' AND r.approver_employee_id=a.id)
    OR (t.source_type='process' AND (t.source_metadata->'step'->>'approver_id'=a.id::text OR EXISTS(SELECT FROM public."Process_instances" i WHERE i.id=(t.source_metadata->>'process_instance_id')::bigint AND i.owner_employee_id=a.id))) AS relevant
  FROM public."Tasks" t WHERE t.deleted_at IS NULL AND app_private.task_can_read(t)
 ), scoped AS MATERIALIZED (
  SELECT v.* FROM visible v WHERE CASE view WHEN 'my' THEN v.assigned_to_employee_id=a.id WHEN 'team' THEN v.team WHEN 'relevant' THEN v.relevant ELSE true END
 ), filtered AS MATERIALIZED (
  SELECT t.* FROM scoped t WHERE
   (coalesce(p_query->>'search','')='' OR strpos(lower(t.title),lower(p_query->>'search'))>0 OR t.id::text=trim(leading '#' from p_query->>'search'))
   AND (coalesce(p_query->>'status','')='' OR t.status=p_query->>'status')
   AND (coalesce(p_query->>'priority','')='' OR t.priority=p_query->>'priority')
   AND (coalesce(p_query->>'assignee','')='' OR t.assigned_to_employee_id=(p_query->>'assignee')::bigint)
   AND (coalesce(p_query->>'category','')='' OR t.category_id=(p_query->>'category')::bigint)
   AND (coalesce(p_query->>'deadline_from','')='' OR (t.deadline_at AT TIME ZONE zone)::date>=nullif(p_query->>'deadline_from','')::date)
   AND (coalesce(p_query->>'deadline_to','')='' OR (t.deadline_at AT TIME ZONE zone)::date<=nullif(p_query->>'deadline_to','')::date)
 ), matching AS MATERIALIZED (
  SELECT * FROM filtered WHERE CASE tab WHEN 'active' THEN status NOT IN ('completed','cancelled') WHEN 'completed' THEN status IN ('completed','cancelled') WHEN 'overdue' THEN overdue ELSE true END
 ), chain AS (
  -- Matching tasks plus the minimum authorized ancestor chain (У-004).
  SELECT m.id,m.parent_task_id FROM matching m
  UNION SELECT v.id,v.parent_task_id FROM chain c JOIN visible v ON v.id=c.parent_task_id
 ), nodes AS MATERIALIZED (
  SELECT v.*,EXISTS(SELECT FROM matching m WHERE m.id=v.id) AS match,
   CASE WHEN EXISTS(SELECT FROM chain c WHERE c.id=v.parent_task_id) THEN v.parent_task_id END AS tree_parent,
   CASE sort WHEN 'deadline' THEN extract(epoch FROM v.deadline_at) WHEN 'created' THEN extract(epoch FROM v.created_at) WHEN 'updated' THEN extract(epoch FROM v.updated_at) WHEN 'priority' THEN CASE v.priority WHEN 'critical' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END END AS key_num,
   CASE sort WHEN 'status' THEN v.status WHEN 'title' THEN lower(v.title) END AS key_text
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
   'progress',app_private.task_progress(t.id),
   'checklist',coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'text',i.text,'completed',i.completed) ORDER BY i.sort_order,i.id) FROM public."Task_checklist_items" i WHERE i.task_id=t.id),'[]')
  ) ORDER BY t.path) FROM page_rows t LEFT JOIN public."Employees" e ON e.id=t.assigned_to_employee_id LEFT JOIN public."Task_categories" c ON c.id=t.category_id),'[]'),
  'total',(SELECT count(*) FROM tree WHERE depth=0),'matching',(SELECT count(*) FROM matching),'page',page,'page_size',size,
  'counts',(SELECT jsonb_build_object('all',count(*),'active',count(*) FILTER(WHERE status NOT IN ('completed','cancelled')),'completed',count(*) FILTER(WHERE status IN ('completed','cancelled')),'overdue',count(*) FILTER(WHERE overdue)) FROM filtered),
  'views',(SELECT jsonb_build_object('my',count(*) FILTER(WHERE assigned_to_employee_id=a.id),'team',count(*) FILTER(WHERE team),'relevant',count(*) FILTER(WHERE relevant),'all',count(*)) FROM visible WHERE status NOT IN ('completed','cancelled')),
  'team_available',EXISTS(SELECT FROM reports),
  'assignees',coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'name',e.name) ORDER BY e.name) FROM public."Employees" e WHERE e.id IN (SELECT assigned_to_employee_id FROM visible)),'[]')
 ) INTO result;
 RETURN result;
END $function$
;

DROP FUNCTION app_private.task_event_json(public."Task_events",public."Tasks");
DROP FUNCTION app_private.task_comment_command(text,jsonb,uuid);
DROP FUNCTION app_private.task_checklist_command(text,jsonb,uuid);
DROP FUNCTION app_private.task_backlog_command(text,jsonb,uuid);
DROP FUNCTION app_private.task_backlog_create(jsonb,uuid);
DROP FUNCTION app_private.task_assignee_check(bigint);
DROP FUNCTION app_private.task_for_update(jsonb);
DROP FUNCTION app_private.task_can_edit(public."Tasks");
DROP TABLE public."Task_comment_states";
DELETE FROM app_private.role_permissions WHERE permission='tasks.comments.moderate' AND role IN ('administrator','director');

ALTER TABLE public."Tasks" DROP CONSTRAINT tasks_assignee_outside_backlog;
ALTER TABLE public."Tasks" ALTER COLUMN assigned_to_employee_id SET NOT NULL;
ALTER TABLE public."Tasks" DROP CONSTRAINT "Tasks_status_check";
ALTER TABLE public."Tasks" ADD CONSTRAINT "Tasks_status_check" CHECK (status IN ('draft','pending_approval','unplanned','planned','in_progress','paused','completed','cancelled','blocked'));
COMMIT;
