-- Rollback of 202612100007_stage3_compat_rules: restores app_private.task_status_command (no process result check on
-- «→ Виконано»), app_private.task_status_rules (pending_approval refused again), public.tasks_processes,
-- app_private.task_queue_candidate, app_private.task_load_balancer, public.tasks_planning, public.tasks_work_state,
-- app_private.task_next, app_private.task_work_command and app_private.task_manual_command (bodies before 202612100007). Tasks of
-- approval requests created meanwhile stay in «Беклог». Run only with the owner's authorisation.
BEGIN;
DO $$ BEGIN IF to_regclass('app_private.migration_202612100008_prior') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612100008 first'; END IF; END $$;
DO $$ DECLARE r record; BEGIN FOR r IN SELECT definition FROM app_private.migration_202612100007_prior LOOP EXECUTE r.definition; END LOOP; END $$;
DROP TABLE app_private.migration_202612100007_prior;
COMMIT;
