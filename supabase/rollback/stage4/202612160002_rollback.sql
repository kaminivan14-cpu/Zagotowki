-- Rollback of 202612160002_stage4_sprint_views: restores public.tasks_details(bigint) of 202612100009 and removes the
-- Stage 4 read contracts (tasks_sprints, tasks_sprint_data, tasks_sprint_history, tasks_sprint_move_preview). No data
-- change. Run only with the owner's authorisation.
BEGIN;
DO $$ BEGIN EXECUTE (SELECT definition FROM app_private.migration_202612160002_prior WHERE signature='public.tasks_details(bigint)'); END $$;
DROP FUNCTION public.tasks_sprints();
DROP FUNCTION public.tasks_sprint_data(jsonb);
DROP FUNCTION public.tasks_sprint_history(jsonb);
DROP FUNCTION public.tasks_sprint_move_preview(jsonb);
DROP FUNCTION app_private.task_sprint_details(public."Tasks",jsonb);
DROP FUNCTION app_private.task_sprint_path(bigint);
DROP FUNCTION app_private.task_sprint_initial(bigint);
DROP FUNCTION app_private.task_child_sprints(bigint);
DROP FUNCTION app_private.task_type(public."Tasks");
DROP TABLE app_private.migration_202612160002_prior;
COMMIT;
