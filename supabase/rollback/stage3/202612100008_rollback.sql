-- Rollback of 202612100008_stage3_recurring_counts: restores public.tasks_recurring_list(jsonb) of 202612100003 (status
-- tab counters over every readable template). Run only with the owner's authorisation.
BEGIN;
DO $$ BEGIN IF to_regclass('app_private.migration_202612100009_prior') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612100009 first'; END IF; END $$;
DO $$ BEGIN EXECUTE (SELECT definition FROM app_private.migration_202612100008_prior WHERE signature='public.tasks_recurring_list(jsonb)'); END $$;
DROP TABLE app_private.migration_202612100008_prior;
COMMIT;
