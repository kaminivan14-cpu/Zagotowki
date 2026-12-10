-- ROLLBACK of supabase/migrations/202611190002_work_trash.sql  —  TEST PROJECT ONLY (meuzkduxttjcuiynsnaa).
-- NEVER run against production. See supabase/rollback/plan2/README.md for target verification and the procedure.
--
-- Reverses: deletion operations / items, Tasks.deletion_id, cascade delete / trash / restore / purge functions,
-- tasks.delete.any grants, and restores task_append_only, task_notify, tasks_notifications(_unread), tasks_details,
-- task_dispatch and task_validate_args exactly as they were before 202611190002.
-- Refuses while the trash holds operations ('deleted' / 'purging'): their tasks would stay soft-deleted with no
-- restore path in the previous version. Restore or wait for purge first, or run with
--   SET app.rollback_force = 'on';   (same session, before this script)
-- to proceed anyway; the operation and item rows are always archived first in
-- app_private.rollback_202611190002_operations / _items so a manual restore stays possible.
-- Not reversible individually: TASK_DELETED / TASK_RESTORED events (append-only log) and rows already purged.
BEGIN;
DO $$ BEGIN
 IF to_regprocedure('app_private.task_trash_command(text,jsonb,uuid)') IS NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: 202611190002 is not applied'; END IF;
 IF to_regclass('public."Recurring_templates"') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202611190003 first'; END IF;
 IF EXISTS(SELECT FROM public."Task_deletion_operations" WHERE status IN ('deleted','purging')) AND coalesce(current_setting('app.rollback_force',true),'')<>'on' THEN
  RAISE EXCEPTION 'ROLLBACK_BLOCKED: % deletion operation(s) are in the trash; restore them or SET app.rollback_force = ''on''',
   (SELECT count(*) FROM public."Task_deletion_operations" WHERE status IN ('deleted','purging'));
 END IF;
END $$;
CREATE TABLE app_private.rollback_202611190002_operations AS SELECT *,clock_timestamp() AS archived_at FROM public."Task_deletion_operations";
CREATE TABLE app_private.rollback_202611190002_items AS SELECT * FROM public."Task_deletion_items";
REVOKE ALL ON app_private.rollback_202611190002_operations,app_private.rollback_202611190002_items FROM PUBLIC,anon,authenticated;

DROP FUNCTION public.tasks_details(bigint);
ALTER FUNCTION app_private.tasks_details_20261119(bigint) SET SCHEMA public;
ALTER FUNCTION public.tasks_details_20261119(bigint) RENAME TO tasks_details;
GRANT EXECUTE ON FUNCTION public.tasks_details(bigint) TO authenticated;
DROP FUNCTION app_private.task_dispatch(text,jsonb,uuid);
ALTER FUNCTION app_private.task_dispatch_20261119(text,jsonb,uuid) RENAME TO task_dispatch;
DROP FUNCTION app_private.task_validate_args(text,jsonb);
ALTER FUNCTION app_private.task_validate_args_20261119(text,jsonb) RENAME TO task_validate_args;

-- app_private.task_append_only() as defined before 202611190002
CREATE OR REPLACE FUNCTION app_private.task_append_only()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$ BEGIN RAISE EXCEPTION 'APPEND_ONLY'; END $function$
;

-- app_private.task_notify(p_event bigint, p_task "Tasks", p_actor bigint, p_type text, p_extra jsonb) as defined before 202611190002
CREATE OR REPLACE FUNCTION app_private.task_notify(p_event bigint, p_task "Tasks", p_actor bigint, p_type text, p_extra jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE parent public."Tasks"; BEGIN
 -- 202611120001: unchanged assignee => no assignment notification
 IF p_type='TASK_ASSIGNED' AND EXISTS(SELECT FROM public."Task_events" e WHERE e.id=p_event
     AND (e.metadata->'before'->>'assigned_to_employee_id')::bigint IS NOT DISTINCT FROM p_task.assigned_to_employee_id) THEN RETURN; END IF;
 IF p_type='TASK_UPDATED' AND (p_extra ? 'recurrence' OR p_extra->>'reason'='process_launch') THEN RETURN; END IF;
 IF p_type NOT IN ('TASK_CREATED','COMMENT_ADDED','TASK_UPDATED','TASK_ASSIGNED','TASK_PLANNED','TASK_STARTED','TASK_RESUMED','TASK_PAUSED','TASK_COMPLETED','TASK_POSTPONED','TASK_CANCELLED','TASK_DELETED','TASK_REOPENED','TASK_PARENT_CHANGED','TASK_ATTACHMENT_ADDED','TASK_ATTACHMENT_REMOVED','TASK_AUTO_RESCHEDULED','TASK_RESCHEDULE_REQUESTED','TASK_RESCHEDULE_APPROVED','TASK_RESCHEDULE_REJECTED','TASK_APPROVAL_REQUESTED','TASK_APPROVAL_APPROVED','TASK_APPROVAL_REJECTED','TASK_RESULT_SUBMITTED','TASK_RESULT_APPROVED','TASK_CRITICAL_DECLINED') THEN RETURN; END IF;
 INSERT INTO public."Task_notifications"(recipient_employee_id,task_id,event_id,kind)
 SELECT DISTINCT r.id,p_task.id,p_event,p_type FROM (
  SELECT p_task.assigned_to_employee_id AS id UNION SELECT p_task.created_by_employee_id
  UNION SELECT e.actor_employee_id FROM public."Task_events" e WHERE e.task_id=p_task.id AND e.event_type='COMMENT_ADDED'
  UNION SELECT r.approver_employee_id FROM public."Task_approval_requests" r WHERE r.task_id=p_task.id AND r.status='pending'
  UNION SELECT i.owner_employee_id FROM public."Process_instances" i WHERE p_task.source_type='process' AND i.id=(p_task.source_metadata->>'process_instance_id')::bigint
  UNION SELECT (p_task.source_metadata->'step'->>'approver_id')::bigint
 ) r JOIN public."Employees" e ON e.id=r.id AND e.active AND e.archived_at IS NULL WHERE r.id IS NOT NULL AND r.id<>p_actor
 ON CONFLICT DO NOTHING;
 IF p_type IN ('TASK_COMPLETED','TASK_CANCELLED','TASK_DELETED','TASK_CREATED','TASK_PARENT_CHANGED','TASK_REOPENED') THEN
  FOR parent IN SELECT * FROM public."Tasks" WHERE deleted_at IS NULL AND (id=p_task.parent_task_id OR (p_type='TASK_PARENT_CHANGED' AND id=(p_extra->>'previous_parent_task_id')::bigint)) LOOP
   INSERT INTO public."Task_notifications"(recipient_employee_id,task_id,event_id,kind)
   SELECT DISTINCT r.id,parent.id,p_event,'PROGRESS_CHANGED' FROM (SELECT parent.assigned_to_employee_id AS id UNION SELECT parent.created_by_employee_id) r JOIN public."Employees" e ON e.id=r.id AND e.active AND e.archived_at IS NULL WHERE r.id<>p_actor
   ON CONFLICT DO NOTHING;
  END LOOP;
 END IF;
END $function$
;

-- public.tasks_notifications(p_filter text, p_before bigint, p_limit integer) as defined before 202611190002
CREATE OR REPLACE FUNCTION public.tasks_notifications(p_filter text DEFAULT 'all'::text, p_before bigint DEFAULT NULL::bigint, p_limit integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 IF coalesce(p_filter,'all') NOT IN ('all','unread','read') THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 RETURN jsonb_build_object(
  'items',(SELECT coalesce(jsonb_agg(x ORDER BY x.id DESC),'[]') FROM (
   SELECT n.id,n.kind,n.read_at,n.created_at,n.task_id,e.event_type,
    CASE WHEN NOT r.readable THEN '{}'::jsonb
     WHEN s.deleted_at IS NOT NULL THEN (e.metadata-ARRAY['before','after','text'])||jsonb_build_object('comment_deleted',true)
     WHEN s.body IS NOT NULL THEN (e.metadata-ARRAY['before','after'])||jsonb_build_object('text',s.body,'comment_edited',true)
     ELSE e.metadata-ARRAY['before','after'] END AS metadata,
    (SELECT jsonb_build_object('id',p.id,'name',p.name,'avatar_path',p.avatar_path) FROM public."Employees" p WHERE p.id=e.actor_employee_id) AS actor,
    CASE WHEN r.readable THEN jsonb_build_object('id',t.id,'title',t.title,'status',t.status,'deleted',t.deleted_at IS NOT NULL) END AS task
   FROM public."Task_notifications" n JOIN public."Task_events" e ON e.id=n.event_id JOIN public."Tasks" t ON t.id=n.task_id
   LEFT JOIN public."Task_comment_states" s ON s.event_id=e.id
   CROSS JOIN LATERAL (SELECT app_private.task_can_read(t) AS readable) r
   WHERE n.recipient_employee_id=a.id AND (p_before IS NULL OR n.id<p_before) AND CASE coalesce(p_filter,'all') WHEN 'unread' THEN n.read_at IS NULL WHEN 'read' THEN n.read_at IS NOT NULL ELSE true END
   ORDER BY n.id DESC LIMIT greatest(1,least(coalesce(p_limit,30),100))) x),
  'unread',(SELECT count(*) FROM public."Task_notifications" WHERE recipient_employee_id=a.id AND read_at IS NULL),
  'latest_id',(SELECT max(id) FROM public."Task_notifications" WHERE recipient_employee_id=a.id));
END $function$
;

-- public.tasks_notifications_unread() as defined before 202611190002
CREATE OR REPLACE FUNCTION public.tasks_notifications_unread()
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$ DECLARE a public."Employees"; BEGIN a:=app_private.task_actor(); RETURN (SELECT count(*) FROM public."Task_notifications" WHERE recipient_employee_id=a.id AND read_at IS NULL); END $function$
;

-- public.tasks_execution_state() as defined before 202611190002
CREATE OR REPLACE FUNCTION public.tasks_execution_state()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE a public."Employees"; BEGIN a:=app_private.task_actor();
 RETURN public.tasks_work_state() || jsonb_build_object(
 'next',(SELECT to_jsonb(t) FROM app_private.task_queue_candidate(a.id)t),
 'session_started_at',(SELECT started_at FROM public."Task_work_sessions" WHERE employee_id=a.id AND ended_at IS NULL),
 'completed_today',(SELECT count(*) FROM public."Tasks" WHERE assigned_to_employee_id=a.id AND status='completed' AND (completed_at AT TIME ZONE (SELECT company_timezone FROM public."Task_module_settings"))::date=app_private.task_today()),
 'locations',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name),'[]') FROM public."Locations" WHERE active AND (a.role IN ('owner','administrator') OR id=a.location_id))
 );END $function$
;

-- public.tasks_planning(p_employee bigint, p_from date, p_to date, p_cursor bigint) as defined before 202611190002
CREATE OR REPLACE FUNCTION public.tasks_planning(p_employee bigint, p_from date, p_to date, p_cursor bigint DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$ DECLARE a public."Employees"; page jsonb; next_id bigint; BEGIN
 a:=app_private.task_actor(); IF p_employee IS NULL OR p_from IS NULL OR p_to IS NULL OR p_to<p_from OR p_to-p_from>62 THEN RAISE EXCEPTION 'INVALID_RANGE'; END IF;
 IF a.id<>p_employee AND NOT app_private.task_scope('tasks.read.scope',p_employee) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(x ORDER BY id),'[]'),CASE WHEN count(*)=100 THEN max(id) END INTO page,next_id FROM (SELECT * FROM public."Tasks" WHERE assigned_to_employee_id=p_employee AND id>p_cursor AND (planned_date BETWEEN p_from AND p_to OR planned_date IS NULL AND status='unplanned') ORDER BY id LIMIT 100)x;
 RETURN jsonb_build_object('days',(SELECT jsonb_agg(jsonb_build_object('date',d,'capacity_minutes',app_private.task_capacity(p_employee,d),'planned_minutes',app_private.task_load(p_employee,d),'task_count',(SELECT count(*) FROM public."Tasks" WHERE assigned_to_employee_id=p_employee AND planned_date=d AND status<>'cancelled'),'unknown_count',(SELECT count(*) FROM public."Tasks" WHERE assigned_to_employee_id=p_employee AND planned_date=d AND estimated_minutes IS NULL AND status NOT IN ('completed','cancelled')))) FROM (SELECT p_from+i AS d FROM generate_series(0,p_to-p_from)i) dates),
 'tasks',(SELECT coalesce(jsonb_agg(v ORDER BY v->>'planned_date',v->>'planned_order'),'[]') FROM jsonb_array_elements(page)v WHERE v->>'planned_date' IS NOT NULL),
 'unplanned',(SELECT coalesce(jsonb_agg(v),'[]') FROM jsonb_array_elements(page)v WHERE v->>'planned_date' IS NULL),'next_cursor',next_id);
END $function$
;

DROP FUNCTION public.tasks_maintenance_purge_finish(bigint);
DROP FUNCTION public.tasks_maintenance_purge_claim(integer);
DROP FUNCTION public.tasks_trash();
DROP FUNCTION public.tasks_delete_preview(bigint);
DROP FUNCTION app_private.task_trash_command(text,jsonb,uuid);
DROP FUNCTION app_private.task_active_subtree(bigint);
DROP FUNCTION app_private.task_trash_visible(public."Task_deletion_operations");
DROP FUNCTION app_private.task_can_delete(public."Tasks");
DELETE FROM app_private.role_permissions WHERE permission='tasks.delete.any' AND role IN ('administrator','director');
DROP INDEX public.tasks_deletion;
ALTER TABLE public."Tasks" DROP COLUMN deletion_id;
DROP TABLE public."Task_deletion_items";
DROP TABLE public."Task_deletion_operations";
COMMIT;
