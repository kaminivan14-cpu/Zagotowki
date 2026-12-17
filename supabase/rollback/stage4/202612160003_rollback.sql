-- Rollback of 202612160003_stage4_deadline_month: restores app_private.task_sprint_rules() of 202612160001 (a changed
-- deadline no longer creates its month's sprint immediately; the scheduler still does on its next tick). Sprints that
-- were created meanwhile stay (system-managed rows are never deleted). Run only with the owner's authorisation.
BEGIN;
DO $$ BEGIN EXECUTE (SELECT definition FROM app_private.migration_202612160003_prior WHERE signature='app_private.task_sprint_rules()'); END $$;
DROP TABLE app_private.migration_202612160003_prior;
COMMIT;
