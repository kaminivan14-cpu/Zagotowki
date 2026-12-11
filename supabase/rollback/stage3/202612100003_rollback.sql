-- Rollback of 202612100003_stage3_lists: restores tasks_list and tasks_recurring_list verbatim
-- (app_private.migration_202612100003_prior) and the previous tasks_details. Run only with the owner's authorisation.
BEGIN;
DO $$ DECLARE r record; BEGIN
 IF to_regprocedure('app_private.process_root_create(bigint,bigint,date)') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612100004 first'; END IF;
 FOR r IN SELECT definition FROM app_private.migration_202612100003_prior LOOP EXECUTE r.definition; END LOOP;
END $$;
DROP FUNCTION public.tasks_details(bigint);
ALTER FUNCTION app_private.tasks_details_20261210(bigint) SET SCHEMA public;
ALTER FUNCTION public.tasks_details_20261210(bigint) RENAME TO tasks_details;
GRANT EXECUTE ON FUNCTION public.tasks_details(bigint) TO authenticated;
DROP FUNCTION app_private.task_filter_match(jsonb,bigint);
DROP FUNCTION app_private.task_filter_ids(jsonb,text);
DROP TABLE app_private.migration_202612100003_prior;
COMMIT;
