-- Stage 3 follow-up (D-107, РБ-037 as restated by the owner 2026-12-11): the views of «Періодичні завдання» match a
-- template through the template itself OR any of its subtasks, at any depth (only subtasks the caller may read count):
--  * Мої — the caller is the assignee of the template or of at least one of its subtasks;
--  * Команди — the assignee of the template or of a subtask is a direct report of the caller (У-002, org_assignments);
--  * Релевантні мені — the caller is the assignee, the author or a participant of the template or of its subtasks;
--    a participant of a template (D-4 carried over from tasks) = commented on, or is the pending approver of, a task
--    generated from that template;
--  * Всі — every template the caller may read (unchanged).
-- Until now each row matched on its own assignee / author only (a parent template whose subtask is mine was shown as a
-- context row and not counted). The status-tab and view counters follow automatically (202612100008). One exact anchor
-- of public.tasks_recurring_list(jsonb) (prior body kept). No data change.
-- Rollback: supabase/rollback/stage3/202612100010_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612100009_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612100009'; END IF;
 IF to_regclass('app_private.migration_202612100010_prior') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612100010 already applied'; END IF;
END $$;
CREATE TABLE app_private.migration_202612100010_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612100010_prior FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE d text:=pg_get_functiondef('public.tasks_recurring_list(jsonb)'::regprocedure); x text;
 a text:=$a$  visible AS MATERIALIZED (
   SELECT t.*,app_private.rt_effective(t.id) AS effective,app_private.rt_can_edit(t) AS can_edit,app_private.rt_can_delete(t) AS can_delete,
    t.assigned_to_employee_id=a.id AS mine,t.assigned_to_employee_id IN (SELECT employee_id FROM reports) AS team,
    (t.assigned_to_employee_id=a.id OR t.created_by_employee_id=a.id) AS relevant
   FROM public."Recurring_templates" t WHERE t.deleted_at IS NULL AND app_private.rt_can_read(t)
  ), $a$;
 b text:=$b$  took_part AS MATERIALIZED (
   -- D-107: a participant of a template commented on, or is the pending approver of, a task generated from it
   SELECT DISTINCT x.recurring_template_id AS id FROM public."Tasks" x WHERE x.recurring_template_id IS NOT NULL AND (
    EXISTS(SELECT FROM public."Task_events" e WHERE e.task_id=x.id AND e.event_type='COMMENT_ADDED' AND e.actor_employee_id=a.id)
    OR EXISTS(SELECT FROM public."Task_approval_requests" r WHERE r.task_id=x.id AND r.status='pending' AND r.approver_employee_id=a.id))
  ), own AS MATERIALIZED (
   SELECT t.*,app_private.rt_effective(t.id) AS effective,app_private.rt_can_edit(t) AS can_edit,app_private.rt_can_delete(t) AS can_delete,
    coalesce(t.assigned_to_employee_id=a.id,false) AS self_mine,coalesce(t.assigned_to_employee_id IN (SELECT employee_id FROM reports),false) AS self_team,
    coalesce(t.assigned_to_employee_id=a.id OR t.created_by_employee_id=a.id OR t.id IN (SELECT id FROM took_part),false) AS self_relevant
   FROM public."Recurring_templates" t WHERE t.deleted_at IS NULL AND app_private.rt_can_read(t)
  ), up AS (
   -- D-107: every readable subtask (any depth) with each of its readable ancestors
   SELECT o.id AS src,o.parent_id AS anc FROM own o WHERE o.parent_id IS NOT NULL
   UNION SELECT u.src,o.parent_id FROM up u JOIN own o ON o.id=u.anc WHERE o.parent_id IS NOT NULL
  ), sub AS MATERIALIZED (
   SELECT u.anc AS id,bool_or(d.self_mine) AS m,bool_or(d.self_team) AS tm,bool_or(d.self_relevant) AS r FROM up u JOIN own d ON d.id=u.src GROUP BY u.anc
  ), visible AS MATERIALIZED (
   SELECT o.*,o.self_mine OR coalesce(s.m,false) AS mine,o.self_team OR coalesce(s.tm,false) AS team,o.self_relevant OR coalesce(s.r,false) AS relevant
   FROM own o LEFT JOIN sub s ON s.id=o.id
  ), $b$;
BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: tasks_recurring_list anchor'; END IF;
 x:=replace(d,a,b);
 INSERT INTO app_private.migration_202612100010_prior VALUES('public.tasks_recurring_list(jsonb)',d);
 EXECUTE x;
END $$;
COMMIT;
