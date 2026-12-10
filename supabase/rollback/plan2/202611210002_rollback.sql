-- ROLLBACK of supabase/migrations/202611210002_tasks_maintenance_schedule.sql  —  TEST PROJECT ONLY (meuzkduxttjcuiynsnaa).
-- NEVER run against production. Removes the pg_cron job (if scheduled), the tick function, its settings and the run
-- history. Trash purge and recurring generation then run only when tasks-maintenance is called by hand again.
-- The Vault secrets tasks_maintenance_url / tasks_maintenance_secret and the pg_net extension are left in place (an
-- operator removes them separately: SELECT vault... / DROP EXTENSION pg_net, after checking nothing else uses them).
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.maintenance_runs') IS NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: 202611210002 is not applied'; END IF;
 IF to_regclass('cron.job') IS NOT NULL THEN
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname='tasks-maintenance';
 END IF;
END $$;
DROP FUNCTION app_private.tasks_maintenance_tick(text,timestamptz);
DROP TABLE app_private.maintenance_runs;
DROP TABLE app_private.maintenance_settings;
COMMIT;
