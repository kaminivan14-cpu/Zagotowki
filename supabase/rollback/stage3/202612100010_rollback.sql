-- Rollback of 202612100010_stage3_recurring_views: restores public.tasks_recurring_list(jsonb) of 202612100008 (each
-- template row matches the views on its own assignee / author only). Run only with the owner's authorisation.
BEGIN;
DO $$ BEGIN EXECUTE (SELECT definition FROM app_private.migration_202612100010_prior WHERE signature='public.tasks_recurring_list(jsonb)'); END $$;
DROP TABLE app_private.migration_202612100010_prior;
COMMIT;
