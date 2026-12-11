-- Rollback of 202612100002_stage3_task_department: the chosen departments are archived in
-- app_private.rollback_202612100002_departments, then the columns, trigger, command and validator wrapper are removed and
-- the 202612100001 dispatcher is restored from app_private.migration_202612100002_prior.
-- Run only with the owner's authorisation.
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612100003_prior') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612100003 first'; END IF;
END $$;
CREATE TABLE app_private.rollback_202612100002_departments(kind text NOT NULL, id bigint NOT NULL, task_department_id bigint NOT NULL, archived_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(kind,id));
REVOKE ALL ON app_private.rollback_202612100002_departments FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO app_private.rollback_202612100002_departments(kind,id,task_department_id)
 SELECT 'task',id,task_department_id FROM public."Tasks" WHERE task_department_id IS NOT NULL
 UNION ALL SELECT 'template',id,task_department_id FROM public."Recurring_templates" WHERE task_department_id IS NOT NULL;
DROP TRIGGER tasks_recurring_department ON public."Tasks";
DO $$ BEGIN EXECUTE (SELECT definition FROM app_private.migration_202612100002_prior WHERE signature='app_private.task_dispatch(text,jsonb,uuid)'); END $$;
DROP TABLE app_private.migration_202612100002_prior;
DROP FUNCTION app_private.task_validate_args(text,jsonb);
ALTER FUNCTION app_private.task_validate_args_20261210b(text,jsonb) RENAME TO task_validate_args;
DROP FUNCTION app_private.rt_department_set(bigint,bigint,uuid);
DROP FUNCTION app_private.task_department_command(jsonb,uuid);
DROP FUNCTION app_private.rt_instance_department();
DROP FUNCTION app_private.task_department_json(bigint);
DROP FUNCTION app_private.task_department_check(bigint,bigint);
ALTER TABLE public."Recurring_templates" DROP COLUMN task_department_id;
ALTER TABLE public."Tasks" DROP COLUMN task_department_id;
-- the archive table is data, not schema: keep it out of the catalog comparison by removing it when empty
DO $$ BEGIN IF NOT EXISTS(SELECT FROM app_private.rollback_202612100002_departments) THEN DROP TABLE app_private.rollback_202612100002_departments; END IF; END $$;
COMMIT;
