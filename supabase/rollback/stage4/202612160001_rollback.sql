-- Rollback of 202612160001_stage4_sprints. Run only with the owner's authorisation, after 202612160002_rollback.sql.
-- Data created after the release is archived, never destroyed (plan4 §7.1): sprints, the membership history, the close
-- snapshots, the per-task membership / transfer counter and both logs go to app_private.rollback_202612160001_* (each
-- removed only when empty). Then the four patched bodies (validator, dispatcher, set_backlog, maintenance tick) are
-- restored from app_private.migration_202612160001_prior and the Stage 4 objects are dropped.
-- Not undone (business data, kept as it is): statuses / deadlines changed by Stage 4 commands (e.g. a deadline cleared
-- on the way to Backlog — the old value stays in the archived membership history, column deadline_before).
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612160002_prior') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612160002 first'; END IF;
END $$;
CREATE TABLE app_private.rollback_202612160001_sprints AS SELECT * FROM public."Task_sprints";
CREATE TABLE app_private.rollback_202612160001_memberships AS SELECT * FROM public."Task_sprint_memberships";
CREATE TABLE app_private.rollback_202612160001_snapshots AS SELECT * FROM public."Task_sprint_snapshots";
CREATE TABLE app_private.rollback_202612160001_tasks AS SELECT id AS task_id,sprint_id,sprint_transfer_count FROM public."Tasks" WHERE sprint_id IS NOT NULL OR sprint_transfer_count>0;
CREATE TABLE app_private.rollback_202612160001_logs AS SELECT 'maintenance' AS kind,to_jsonb(l) AS row FROM app_private.sprint_maintenance_log l
 UNION ALL SELECT 'bootstrap',to_jsonb(b) FROM app_private.sprint_bootstrap_runs b;
REVOKE ALL ON app_private.rollback_202612160001_sprints,app_private.rollback_202612160001_memberships,app_private.rollback_202612160001_snapshots,
 app_private.rollback_202612160001_tasks,app_private.rollback_202612160001_logs FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT definition FROM app_private.migration_202612160001_prior LOOP EXECUTE r.definition; END LOOP;
END $$;
DROP TABLE app_private.migration_202612160001_prior;
DROP TRIGGER b_task_sprint_rules ON public."Tasks";
DROP TRIGGER b_task_sprint_rules_update ON public."Tasks";
DROP TRIGGER task_sprint_history ON public."Tasks";
DROP FUNCTION app_private.sprint_bootstrap_apply(text,date);
DROP FUNCTION app_private.sprint_bootstrap_report(date);
DROP FUNCTION app_private.sprint_bootstrap_plan(date);
DROP FUNCTION app_private.sprint_maintain(timestamptz);
DROP FUNCTION app_private.sprint_close(bigint,bigint,timestamptz,uuid);
DROP FUNCTION app_private.sprint_create_args(jsonb);
DROP FUNCTION app_private.sprint_command(text,jsonb,uuid);
DROP FUNCTION app_private.sprint_move_apply(public."Tasks",jsonb,boolean,uuid,text);
DROP FUNCTION app_private.sprint_move_set(bigint);
DROP FUNCTION app_private.sprint_event_meta(bigint,bigint,text);
DROP FUNCTION app_private.task_sprint_history();
DROP FUNCTION app_private.task_sprint_rules();
DROP FUNCTION app_private.sprint_actor_id();
DROP FUNCTION app_private.sprint_default(public."Tasks");
DROP FUNCTION app_private.sprint_check_target(bigint);
DROP FUNCTION app_private.sprint_is_open(bigint,date);
DROP FUNCTION app_private.sprint_for_day(date,date);
DROP FUNCTION app_private.sprint_ensure(date,text,date);
DROP FUNCTION app_private.sprint_json(public."Task_sprints",date);
DROP FUNCTION app_private.sprint_state(public."Task_sprints",date);
DROP FUNCTION app_private.sprint_local_day(timestamptz);
DROP FUNCTION app_private.sprint_zone();
-- tables after the functions taking the Task_sprints / Tasks row type; the tables' own trigger functions after them
ALTER TABLE public."Tasks" DROP CONSTRAINT IF EXISTS tasks_open_in_sprint, DROP CONSTRAINT tasks_backlog_no_sprint;
ALTER TABLE public."Tasks" DROP COLUMN sprint_id, DROP COLUMN sprint_transfer_count;
DROP TABLE public."Task_sprint_snapshots";
DROP TABLE public."Task_sprint_memberships";
DROP TABLE public."Task_sprints";
DROP TABLE app_private.sprint_maintenance_log;
DROP TABLE app_private.sprint_bootstrap_runs;
DROP FUNCTION app_private.task_sprint_append_only();
DROP FUNCTION app_private.task_sprint_guard();
-- archive tables are data, not schema: removed when empty
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['sprints','memberships','snapshots','tasks','logs'] LOOP
  EXECUTE format('DO $x$ BEGIN IF NOT EXISTS(SELECT FROM app_private.%I) THEN DROP TABLE app_private.%I; END IF; END $x$','rollback_202612160001_'||t,'rollback_202612160001_'||t);
 END LOOP;
END $$;
COMMIT;
