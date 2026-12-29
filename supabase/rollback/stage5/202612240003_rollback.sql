-- Rollback of 202612240003_stage5_time. Run only with the owner's authorisation, after 202612240004_rollback.sql.
-- Data is archived, never destroyed: every time entry (manual, timer, legacy, deleted ones too) and the pause state of the
-- sessions go to app_private.rollback_202612240003_*; Tasks.actual_minutes returns to the value recorded before the
-- release (0 for tasks without one). A session paused at rollback time becomes an ordinary open session (its paused
-- time is in the archive).
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240004_prior') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612240004 first'; END IF;
END $$;
CREATE TABLE app_private.rollback_202612240003_time_entries AS SELECT * FROM public."Task_time_entries";
CREATE TABLE app_private.rollback_202612240003_sessions AS SELECT id,paused_at,paused_seconds FROM public."Task_work_sessions" WHERE paused_at IS NOT NULL OR paused_seconds>0;
REVOKE ALL ON app_private.rollback_202612240003_time_entries,app_private.rollback_202612240003_sessions FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT definition FROM app_private.migration_202612240003_prior LOOP EXECUTE r.definition; END LOOP;
END $$;
DROP TRIGGER time_entry_cache ON public."Task_time_entries";
UPDATE public."Tasks" t SET actual_minutes=coalesce((SELECT a.actual_minutes FROM app_private.migration_202612240003_actual a WHERE a.task_id=t.id),0)
 WHERE t.actual_minutes<>coalesce((SELECT a.actual_minutes FROM app_private.migration_202612240003_actual a WHERE a.task_id=t.id),0);
DROP TRIGGER session_close_entry ON public."Task_work_sessions";
DROP TRIGGER session_close_fold ON public."Task_work_sessions";
DROP FUNCTION public.tasks_timer_current();
DROP FUNCTION app_private.task_time_json(public."Tasks");
DROP FUNCTION app_private.time_entry_command(text,jsonb,uuid);
DROP FUNCTION app_private.time_entry_json(public."Task_time_entries");
DROP FUNCTION app_private.timer_close(public."Task_work_sessions",text,uuid);
DROP FUNCTION app_private.timer_json(public."Task_work_sessions");
DROP FUNCTION app_private.time_entry_cache();
DROP FUNCTION app_private.session_close_entry();
DROP FUNCTION app_private.session_close_fold();
DROP FUNCTION app_private.session_seconds(public."Task_work_sessions",timestamptz);
DROP TABLE public."Task_time_entries";
ALTER TABLE public."Task_work_sessions" DROP COLUMN paused_at, DROP COLUMN paused_seconds;
DROP TABLE app_private.migration_202612240003_prior;
DROP TABLE app_private.migration_202612240003_actual;
-- archives that stayed empty are not kept
DO $$ DECLARE r record; n bigint; BEGIN
 FOR r IN SELECT relname FROM pg_class WHERE relnamespace='app_private'::regnamespace AND relkind='r' AND relname LIKE 'rollback\_202612240003\_%' LOOP
  EXECUTE format('SELECT count(*) FROM app_private.%I',r.relname) INTO n;
  IF n=0 THEN EXECUTE format('DROP TABLE app_private.%I',r.relname); END IF;
 END LOOP;
END $$;
COMMIT;
