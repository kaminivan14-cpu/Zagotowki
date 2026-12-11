-- Stage 3 follow-up — Stage 1–2 rules and readers kept under the new status model (D-103):
--  1. Process step results: «→ Виконано» through the `status` command now runs app_private.task_result_check, exactly
--     like the former `mark_completed` / `complete` actions (RESULT_REQUIRED, RESULT_APPROVAL_REQUIRED). Without it a step
--     that needs a result (photo, file, approval) could have been completed from the status selector.
--  2. Approval requests: `request_creation` used to park the task in the retired status `pending_approval`, which the
--     202612100001 trigger refuses (STATUS_RETIRED). The value is now read as «Беклог» (not in work yet; assigned to the
--     approver), so request / approval (→ «До виконання») / rejection (→ «Скасовано») and the frozen approver /
--     organisation-structure version work as before. `draft` and `blocked` stay retired (never used).
--  3. Processes page: `tasks_processes` lists the tasks of a run by `process_instance_id`, which since 202612100004 also
--     matched the run's root task — shown as an extra step and keeping the run progress below 100 %. The list is limited
--     to the steps (`source_namespace` set), as before the roots existed. Run completion was not affected (it uses the
--     step namespace).
--  4. Kept readers of the former values (work queue `next` / execution preview, load balancer, planning calendar) read the
--     Stage 3 codes: «Заплановано» / «Не заплановано» = «До виконання» (`todo`, with or without a planned date); the former
--     «Призупинено для перенесення» = «В роботі» without a running timer. Writers of old values need no change (the
--     status trigger normalises them).
--  5. «Current task» = the task with the person's open timer session (D-92), no longer «the» In progress task: since
--     Stage 3 a person may have several tasks In progress, and `tasks_work_state` (read by the module on every refresh
--     through `tasks_execution_state`) failed with «more than one row returned by a subquery» as soon as they did; the
--     critical start paused an arbitrary In progress task and then broke the one-open-session rule; `next` and the
--     legacy `start_task` busy check are aligned the same way.
-- Exact anchors in app_private.task_status_command, app_private.task_status_rules, public.tasks_processes,
-- app_private.task_queue_candidate, app_private.task_load_balancer, public.tasks_planning, public.tasks_work_state,
-- app_private.task_next, app_private.task_work_command, app_private.task_manual_command; prior bodies kept.
-- UAT: no data is changed (0 approval requests exist).
-- Rollback: supabase/rollback/stage3/202612100007_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612100006_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612100006'; END IF;
 IF to_regclass('app_private.migration_202612100007_prior') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612100007 already applied'; END IF;
END $$;
CREATE TABLE app_private.migration_202612100007_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612100007_prior FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE d text:=pg_get_functiondef('app_private.task_status_command(jsonb,uuid)'::regprocedure);
 a text:=$a$  IF n>0 THEN RAISE EXCEPTION 'SUBTASKS_INCOMPLETE'; END IF;$a$;
 b text:=$b$  IF n>0 THEN RAISE EXCEPTION 'SUBTASKS_INCOMPLETE'; END IF;
  PERFORM app_private.task_result_check(t.id); -- process step result, as the former mark_completed / complete (D-103)$b$; BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: task_status_command anchor'; END IF;
 INSERT INTO app_private.migration_202612100007_prior VALUES('app_private.task_status_command(jsonb,uuid)',d);
 EXECUTE replace(d,a,b);
END $$;
DO $$ DECLARE d text:=pg_get_functiondef('public.tasks_processes()'::regprocedure);
 a text:=$a$t.source_type='process' AND t.source_metadata->>'process_instance_id'=i.id::text$a$;
 b text:=$b$t.source_type='process' AND t.source_metadata->>'process_instance_id'=i.id::text AND t.source_namespace IS NOT NULL$b$; BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: tasks_processes anchor'; END IF;
 INSERT INTO app_private.migration_202612100007_prior VALUES('public.tasks_processes()',d);
 EXECUTE replace(d,a,b);
END $$;
DO $$ DECLARE d text:=pg_get_functiondef('app_private.task_queue_candidate(bigint)'::regprocedure);
 a text:=$a$status IN ('planned','unplanned','paused') AND$a$;
 b text:=$b$(status='todo' OR status='in_progress' AND NOT EXISTS(SELECT FROM public."Task_work_sessions" ws WHERE ws.task_id="Tasks".id AND ws.ended_at IS NULL)) AND$b$; BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: app_private.task_queue_candidate(bigint) anchor'; END IF;
 INSERT INTO app_private.migration_202612100007_prior VALUES('app_private.task_queue_candidate(bigint)',d) ON CONFLICT (signature) DO NOTHING;
 EXECUTE replace(d,a,b);
END $$;
DO $$ DECLARE d text:=pg_get_functiondef('app_private.task_load_balancer(bigint,date,bigint,uuid)'::regprocedure);
 a text:=$a$AND planned_date=p_date AND status='planned' AND$a$;
 b text:=$b$AND planned_date=p_date AND status='todo' AND$b$; BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: app_private.task_load_balancer(bigint,date,bigint,uuid) anchor'; END IF;
 INSERT INTO app_private.migration_202612100007_prior VALUES('app_private.task_load_balancer(bigint,date,bigint,uuid)',d) ON CONFLICT (signature) DO NOTHING;
 EXECUTE replace(d,a,b);
END $$;
DO $$ DECLARE d text:=pg_get_functiondef('app_private.task_load_balancer(bigint,date,bigint,uuid)'::regprocedure);
 a text:=$a$AND status='unplanned' AND planned_date IS NULL AND$a$;
 b text:=$b$AND status='todo' AND planned_date IS NULL AND$b$; BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: app_private.task_load_balancer(bigint,date,bigint,uuid) anchor'; END IF;
 INSERT INTO app_private.migration_202612100007_prior VALUES('app_private.task_load_balancer(bigint,date,bigint,uuid)',d) ON CONFLICT (signature) DO NOTHING;
 EXECUTE replace(d,a,b);
END $$;
DO $$ DECLARE d text:=pg_get_functiondef('public.tasks_planning(bigint,date,date,bigint)'::regprocedure);
 a text:=$a$planned_date IS NULL AND status='unplanned')$a$;
 b text:=$b$planned_date IS NULL AND status='todo')$b$; BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: public.tasks_planning(bigint,date,date,bigint) anchor'; END IF;
 INSERT INTO app_private.migration_202612100007_prior VALUES('public.tasks_planning(bigint,date,date,bigint)',d) ON CONFLICT (signature) DO NOTHING;
 EXECUTE replace(d,a,b);
END $$;
DO $$ DECLARE d text:=pg_get_functiondef('public.tasks_work_state()'::regprocedure);
 a text:=$a$(SELECT to_jsonb(t) FROM public."Tasks" t WHERE assigned_to_employee_id=a.id AND status='in_progress')$a$;
 b text:=$b$(SELECT to_jsonb(t) FROM public."Tasks" t WHERE t.id=(SELECT ws.task_id FROM public."Task_work_sessions" ws WHERE ws.employee_id=a.id AND ws.ended_at IS NULL ORDER BY ws.id DESC LIMIT 1))$b$; BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: public.tasks_work_state() anchor'; END IF;
 INSERT INTO app_private.migration_202612100007_prior VALUES('public.tasks_work_state()',d) ON CONFLICT (signature) DO NOTHING;
 EXECUTE replace(d,a,b);
END $$;
DO $$ DECLARE d text:=pg_get_functiondef('app_private.task_next(uuid)'::regprocedure);
 a text:=$a$SELECT * INTO t FROM public."Tasks" WHERE assigned_to_employee_id=a.id AND status='in_progress';$a$;
 b text:=$b$SELECT * INTO t FROM public."Tasks" WHERE id=(SELECT ws.task_id FROM public."Task_work_sessions" ws WHERE ws.employee_id=a.id AND ws.ended_at IS NULL ORDER BY ws.id DESC LIMIT 1);$b$; BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: app_private.task_next(uuid) anchor'; END IF;
 INSERT INTO app_private.migration_202612100007_prior VALUES('app_private.task_next(uuid)',d) ON CONFLICT (signature) DO NOTHING;
 EXECUTE replace(d,a,b);
END $$;
DO $$ DECLARE d text:=pg_get_functiondef('app_private.task_work_command(text,jsonb,uuid)'::regprocedure);
 a text:=$a$SELECT * INTO current_task FROM public."Tasks" WHERE assigned_to_employee_id=a.id AND status='in_progress' FOR UPDATE;$a$;
 b text:=$b$SELECT * INTO current_task FROM public."Tasks" WHERE id=(SELECT ws.task_id FROM public."Task_work_sessions" ws WHERE ws.employee_id=a.id AND ws.ended_at IS NULL ORDER BY ws.id DESC LIMIT 1) FOR UPDATE;$b$; BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: app_private.task_work_command(text,jsonb,uuid) anchor'; END IF;
 INSERT INTO app_private.migration_202612100007_prior VALUES('app_private.task_work_command(text,jsonb,uuid)',d) ON CONFLICT (signature) DO NOTHING;
 EXECUTE replace(d,a,b);
END $$;
DO $$ DECLARE d text:=pg_get_functiondef('app_private.task_manual_command(text,jsonb,uuid)'::regprocedure);
 a text:=$a$IF EXISTS(SELECT FROM public."Tasks" WHERE assigned_to_employee_id=a.id AND status='in_progress') THEN RAISE EXCEPTION 'ACTIVE_TASK_EXISTS';END IF;$a$;
 b text:=$b$IF EXISTS(SELECT FROM public."Task_work_sessions" ws WHERE ws.employee_id=a.id AND ws.ended_at IS NULL) THEN RAISE EXCEPTION 'ACTIVE_TASK_EXISTS';END IF;$b$; BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: app_private.task_manual_command(text,jsonb,uuid) anchor'; END IF;
 INSERT INTO app_private.migration_202612100007_prior VALUES('app_private.task_manual_command(text,jsonb,uuid)',d) ON CONFLICT (signature) DO NOTHING;
 EXECUTE replace(d,a,b);
END $$;
DO $$ DECLARE d text:=pg_get_functiondef('app_private.task_status_rules()'::regprocedure);
 a text:=$a$ELSIF NEW.status IN ('draft','pending_approval','blocked') THEN RAISE EXCEPTION 'STATUS_RETIRED';$a$;
 b text:=$b$ELSIF NEW.status='pending_approval' THEN NEW.status:='backlog'; legacy:=true; -- approval request (D-103)
 ELSIF NEW.status IN ('draft','blocked') THEN RAISE EXCEPTION 'STATUS_RETIRED';$b$; BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: task_status_rules anchor'; END IF;
 INSERT INTO app_private.migration_202612100007_prior VALUES('app_private.task_status_rules()',d);
 EXECUTE replace(d,a,b);
END $$;
COMMIT;
