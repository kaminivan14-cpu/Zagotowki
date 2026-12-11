-- Rollback of 202612100009_stage3_subtask_status: restores public.tasks_details(bigint) of 202612100003 (subtask rows
-- without the status-selector fields; the card then shows the subtask status as a badge again). Run only with the
-- owner's authorisation.
BEGIN;
DO $$ BEGIN IF to_regclass('app_private.migration_202612100010_prior') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612100010 first'; END IF; END $$;
DO $$ BEGIN EXECUTE (SELECT definition FROM app_private.migration_202612100009_prior WHERE signature='public.tasks_details(bigint)'); END $$;
DROP TABLE app_private.migration_202612100009_prior;
COMMIT;
