-- Rollback of 202612100001_stage3_status_model. Current statuses are archived in app_private.rollback_202612100001_status;
-- then every task returns to a Stage 2 code: To do → its recorded original (planned / unplanned, else unplanned),
-- Review → in_progress, On hold → paused. Recreating tasks_one_running fails (and nothing changes) when one assignee has
-- several tasks in progress — resolve those first. Restores every patched function verbatim
-- (app_private.migration_202612100001_prior). Run only with the owner's authorisation.
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.rollback_202612100002_departments') IS NULL AND EXISTS(SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name='Tasks' AND column_name='task_department_id')
  THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612100002 first'; END IF;
END $$;
DROP TRIGGER a_task_status_rules ON public."Tasks";
CREATE TABLE app_private.rollback_202612100001_status(task_id bigint PRIMARY KEY, status text NOT NULL, paused_from_status text, archived_at timestamptz NOT NULL DEFAULT clock_timestamp());
REVOKE ALL ON app_private.rollback_202612100001_status FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO app_private.rollback_202612100001_status(task_id,status,paused_from_status) SELECT id,status,paused_from_status FROM public."Tasks" WHERE status IN ('todo','review','on_hold');
ALTER TABLE public."Tasks" DROP CONSTRAINT tasks_paused_from_check;
ALTER TABLE public."Tasks" DROP CONSTRAINT "Tasks_status_check";
UPDATE public."Tasks" t SET status=CASE t.status WHEN 'todo' THEN coalesce((SELECT m.old_status FROM app_private.migration_202612100001_status m WHERE m.task_id=t.id),'unplanned') WHEN 'review' THEN 'in_progress' WHEN 'on_hold' THEN 'paused' END
 WHERE t.status IN ('todo','review','on_hold');
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT signature,definition FROM app_private.migration_202612100001_prior LOOP
  IF r.signature='constraint Tasks_status_check' THEN EXECUTE 'ALTER TABLE public."Tasks" ADD CONSTRAINT "Tasks_status_check" '||r.definition;
  ELSIF r.signature='index tasks_one_running' THEN EXECUTE r.definition;
  ELSIF r.signature='default Tasks.status' THEN EXECUTE 'ALTER TABLE public."Tasks" ALTER COLUMN status SET DEFAULT '||r.definition;
  ELSE EXECUTE r.definition; END IF;
 END LOOP;
END $$;
DROP FUNCTION app_private.task_notify(bigint,public."Tasks",bigint,text,jsonb);
ALTER FUNCTION app_private.task_notify_20261210(bigint,public."Tasks",bigint,text,jsonb) RENAME TO task_notify;
DROP FUNCTION app_private.task_dispatch(text,jsonb,uuid);
ALTER FUNCTION app_private.task_dispatch_20261210(text,jsonb,uuid) RENAME TO task_dispatch;
DROP FUNCTION app_private.task_validate_args(text,jsonb);
ALTER FUNCTION app_private.task_validate_args_20261210(text,jsonb) RENAME TO task_validate_args;
DROP FUNCTION app_private.task_timer_command(text,jsonb,uuid);
DROP FUNCTION app_private.task_status_command(jsonb,uuid);
DROP FUNCTION app_private.task_can_status(public."Tasks");
DROP FUNCTION app_private.task_can_cancel(public."Tasks");
DROP FUNCTION app_private.task_status_rules();
DROP FUNCTION app_private.task_status_transition(text,text,text,boolean);
DROP FUNCTION app_private.task_status_generated(public."Tasks");
DROP FUNCTION app_private.task_status_rank(text);
ALTER TABLE public."Tasks" DROP COLUMN paused_from_status;
DROP TABLE app_private.migration_202612100001_prior;
DROP TABLE app_private.migration_202612100001_status;
DO $$ BEGIN IF NOT EXISTS(SELECT FROM app_private.rollback_202612100001_status) THEN DROP TABLE app_private.rollback_202612100001_status; END IF; END $$;
COMMIT;
