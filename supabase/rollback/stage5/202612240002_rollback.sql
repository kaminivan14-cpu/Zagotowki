-- Rollback of 202612240002_stage5_task_fields. Run only with the owner's authorisation, after 202612240003_rollback.sql.
-- Archived (never destroyed): department and participant links, the planned dates and description formats, comment
-- formats → app_private.rollback_202612240002_*. Tasks.task_department_id keeps the first department (the Stage 3 single
-- value). Restores the nine patched bodies and drops the Stage 5 task objects. Rich descriptions stay as their text.
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240003_prior') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612240003 first'; END IF;
END $$;
CREATE TABLE app_private.rollback_202612240002_departments AS SELECT * FROM public."Task_departments";
CREATE TABLE app_private.rollback_202612240002_participants AS SELECT * FROM public."Task_participants";
CREATE TABLE app_private.rollback_202612240002_tasks AS SELECT id AS task_id,planned_for_date,planned_for_time,description_format FROM public."Tasks"
 WHERE planned_for_date IS NOT NULL OR description_format<>'plain';
CREATE TABLE app_private.rollback_202612240002_comment_formats AS SELECT event_id,format FROM public."Task_comment_states" WHERE format IS NOT NULL;
REVOKE ALL ON app_private.rollback_202612240002_departments,app_private.rollback_202612240002_participants,app_private.rollback_202612240002_tasks,
 app_private.rollback_202612240002_comment_formats FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT definition FROM app_private.migration_202612240002_prior LOOP EXECUTE r.definition; END LOOP;
END $$;
DROP TRIGGER task_department_mirror_insert ON public."Tasks";
DROP TRIGGER task_department_mirror_update ON public."Tasks";
DROP TRIGGER task_create_fields ON public."Tasks";
DROP TRIGGER task_create_links ON public."Tasks";
DROP TRIGGER task_description_format ON public."Tasks";
DROP TRIGGER task_event_stage5_meta ON public."Task_events";
DROP TRIGGER task_event_stage5_notify ON public."Task_events";
DROP TRIGGER comment_state_format ON public."Task_comment_states";
DROP FUNCTION public.tasks_people();
DROP FUNCTION app_private.task_field_command(text,jsonb,uuid);
DROP FUNCTION app_private.task_create_prepare(jsonb);
DROP FUNCTION app_private.task_participants_notify(bigint,bigint,bigint[],bigint);
DROP FUNCTION app_private.task_participants_set(bigint,bigint[],bigint);
DROP FUNCTION app_private.task_departments_set(bigint,bigint[],bigint);
DROP FUNCTION app_private.task_participants_json(bigint);
DROP FUNCTION app_private.task_departments_json(bigint);
DROP FUNCTION app_private.json_id_list(jsonb);
DROP FUNCTION app_private.rich_text_clean(text);
DROP FUNCTION app_private.task_department_mirror();
DROP FUNCTION app_private.task_create_fields();
DROP FUNCTION app_private.task_create_links();
DROP FUNCTION app_private.task_description_format();
DROP FUNCTION app_private.task_event_stage5_meta();
DROP FUNCTION app_private.task_event_stage5_notify();
DROP FUNCTION app_private.comment_state_format();
DROP FUNCTION app_private.s5_take(text);
DROP TABLE public."Task_departments";
DROP TABLE public."Task_participants";
ALTER TABLE public."Tasks" DROP COLUMN planned_for_date, DROP COLUMN planned_for_time, DROP COLUMN description_format;
ALTER TABLE public."Tasks" ALTER COLUMN estimated_minutes DROP DEFAULT;
ALTER TABLE public."Task_comment_states" DROP COLUMN format;
DROP TABLE app_private.migration_202612240002_prior;
-- archives that stayed empty are not kept
DO $$ DECLARE r record; n bigint; BEGIN
 FOR r IN SELECT relname FROM pg_class WHERE relnamespace='app_private'::regnamespace AND relkind='r' AND relname LIKE 'rollback\_202612240002\_%' LOOP
  EXECUTE format('SELECT count(*) FROM app_private.%I',r.relname) INTO n;
  IF n=0 THEN EXECUTE format('DROP TABLE app_private.%I',r.relname); END IF;
 END LOOP;
END $$;
COMMIT;
