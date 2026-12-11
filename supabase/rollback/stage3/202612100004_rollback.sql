-- Rollback of 202612100004_stage3_process_roots: restores the 202612100002 dispatcher and task_can_read, removes the root link,
-- the regroup map and the helpers. Refuses while any run still has a root (roll back 202612100005 first; roots created by
-- later launches must be detached manually). Run only with the owner's authorisation.
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612100006_prior') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612100006 first'; END IF;
 IF EXISTS(SELECT FROM public."Process_instances" WHERE root_task_id IS NOT NULL) THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: process runs with a root task exist'; END IF;
END $$;
DROP FUNCTION app_private.process_regroup_execute(integer,integer);
DROP FUNCTION app_private.process_regroup_plan();
DO $$ BEGIN EXECUTE (SELECT definition FROM app_private.migration_202612100004_prior WHERE signature='app_private.task_dispatch(text,jsonb,uuid)'); END $$;
DROP TABLE app_private.migration_202612100004_prior;
DROP FUNCTION app_private.task_can_read(public."Tasks");
ALTER FUNCTION app_private.task_can_read_20261210(public."Tasks") RENAME TO task_can_read;
DROP FUNCTION app_private.process_root_create(bigint,bigint,date);
DROP TABLE app_private.process_regroup_map;
ALTER TABLE public."Process_instances" DROP COLUMN root_task_id;
COMMIT;
