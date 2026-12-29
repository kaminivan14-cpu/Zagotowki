-- Rollback of 202612240011_stage5_recurring_horizon (run first, before 202612240010_rollback.sql). Restores the one-month
-- window and the «one unfinished instance» rule of monthly / yearly templates (П-3) and the sprint rollover without the
-- immediate generation. Instances already generated stay (they are ordinary tasks with their history); the old rules
-- simply create the next ones later.
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240012_prior') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612240012 first'; END IF;
END $$;
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT definition FROM app_private.migration_202612240011_prior LOOP EXECUTE r.definition; END LOOP;
END $$;
DROP TABLE app_private.migration_202612240011_prior;
COMMIT;
