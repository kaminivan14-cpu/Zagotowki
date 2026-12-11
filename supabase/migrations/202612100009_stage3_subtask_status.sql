-- Stage 3 follow-up (D-106, owner review 2026-12-11 «we can't change the status of a subtask inside a task»): the
-- «Підзавдання» section of the task card showed each subtask's status as a plain badge. The card now offers the same
-- status selector as the task list, so each subtask row of public.tasks_details carries what the selector needs, read
-- with the caller's rights: `can_status` / `can_cancel` (app_private.task_can_status / task_can_cancel, as in
-- tasks_list), `paused_from_status`, `source_type`, `recurring_template_id` (Backlog rule П-10), `actual_minutes` and
-- `checklist_open` (completion confirmation). Hidden subtasks stay hidden (the list is unchanged, only enriched); the
-- server still validates every change (tasks_command 'status'). One exact anchor of the Stage 3 wrapper
-- public.tasks_details(bigint) (202612100003); prior body kept. No data change.
-- Rollback: supabase/rollback/stage3/202612100009_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612100008_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612100008'; END IF;
 IF to_regclass('app_private.migration_202612100009_prior') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612100009 already applied'; END IF;
END $$;
CREATE TABLE app_private.migration_202612100009_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612100009_prior FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE d text:=pg_get_functiondef('public.tasks_details(bigint)'::regprocedure); x text;
 a text:=$a$'process_root',CASE WHEN t.source_metadata->>'process_root'='true' THEN (t.source_metadata->>'process_instance_id')::bigint END);$a$;
 b text:=$b$'process_root',CASE WHEN t.source_metadata->>'process_root'='true' THEN (t.source_metadata->>'process_instance_id')::bigint END,
   -- D-106: the subtask rows carry what the card's status selector needs
   'children',(SELECT coalesce(jsonb_agg(x.ch||jsonb_build_object('can_status',app_private.task_can_status(c),'can_cancel',app_private.task_can_cancel(c),
     'paused_from_status',c.paused_from_status,'source_type',c.source_type,'recurring_template_id',c.recurring_template_id,'actual_minutes',c.actual_minutes,
     'checklist_open',(SELECT count(*) FROM public."Task_checklist_items" i WHERE i.task_id=c.id AND NOT i.completed)) ORDER BY x.ord),'[]')
    FROM jsonb_array_elements(coalesce(r->'children','[]')) WITH ORDINALITY x(ch,ord) JOIN public."Tasks" c ON c.id=(x.ch->>'id')::bigint));$b$;
BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: tasks_details anchor'; END IF;
 x:=replace(d,a,b);
 INSERT INTO app_private.migration_202612100009_prior VALUES('public.tasks_details(bigint)',d);
 EXECUTE x;
END $$;
COMMIT;
