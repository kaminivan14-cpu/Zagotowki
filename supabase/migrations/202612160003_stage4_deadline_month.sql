-- Stage 4 follow-up (У-036 / П-25 / П-21): a deadline changed to a month that has no sprint yet creates that month's
-- sprint at once (before: only on creation and on the next scheduler tick). The task stays in its sprint — the card then
-- offers «Перенести в спринт …?» (П-21); nothing moves by itself. One exact anchor of app_private.task_sprint_rules()
-- (202612160001); prior body kept.
-- Rollback: supabase/rollback/stage4/202612160003_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612160002_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612160002'; END IF;
 IF to_regclass('app_private.migration_202612160003_prior') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612160003 already applied'; END IF;
END $$;
CREATE TABLE app_private.migration_202612160003_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612160003_prior FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE d text:=pg_get_functiondef('app_private.task_sprint_rules()'::regprocedure);
 a text:=$a$ -- open, outside Backlog
 IF NEW.sprint_id IS NULL THEN$a$;
 b text:=$b$ -- 202612160003: a new deadline in a month without a sprint creates that sprint now (У-036); the task stays (П-21)
 IF NEW.deadline_at IS NOT NULL AND NEW.deadline_at IS DISTINCT FROM OLD.deadline_at THEN
  cur:=date_trunc('month',app_private.task_today())::date;
  m:=date_trunc('month',(NEW.deadline_at AT TIME ZONE coalesce((SELECT company_timezone FROM public."Task_module_settings" LIMIT 1),'Europe/Warsaw'))::date)::date;
  IF m>cur AND NOT EXISTS(SELECT FROM public."Task_sprints" WHERE month_start=m) THEN
   PERFORM app_private.sprint_ensure(m,CASE WHEN m>cur+interval '3 months' THEN 'deadline' ELSE 'horizon' END);
  END IF;
 END IF;
 -- open, outside Backlog
 IF NEW.sprint_id IS NULL THEN$b$; BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: task_sprint_rules anchor'; END IF;
 INSERT INTO app_private.migration_202612160003_prior VALUES('app_private.task_sprint_rules()',d);
 EXECUTE replace(d,a,b);
END $$;
COMMIT;
