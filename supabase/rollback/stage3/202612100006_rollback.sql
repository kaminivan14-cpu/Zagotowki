-- Rollback of 202612100006_stage3_process_followup: restores the 202612100004 dispatcher and tasks_list, drops the helper.
-- Departments already given to launched process tasks stay (ordinary task data, editable in the card).
-- Run only with the owner's authorisation.
BEGIN;
DO $$ BEGIN IF to_regclass('app_private.migration_202612100007_prior') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612100007 first'; END IF; END $$;
DO $$ DECLARE r record; BEGIN FOR r IN SELECT definition FROM app_private.migration_202612100006_prior LOOP EXECUTE r.definition; END LOOP; END $$;
DROP TABLE app_private.migration_202612100006_prior;
DROP FUNCTION app_private.process_launch_departments(bigint);
COMMIT;
