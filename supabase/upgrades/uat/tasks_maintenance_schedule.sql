-- TEST / UAT operator step after migration 202611210002_tasks_maintenance_schedule.sql, as postgres, on the verified
-- target project only (check the project ref first; NEVER production without a separate authorisation).
-- Prerequisites (scripts/tasks-maintenance-secret.mjs does both without printing the value):
--   * Vault secrets  tasks_maintenance_url    = https://<ref>.supabase.co/functions/v1/tasks-maintenance
--                    tasks_maintenance_secret = the same value as the Edge Function secret TASKS_MAINTENANCE_SECRET
-- Idempotent: re-running replaces the job with the same definition. The cron command contains no secret.
-- Rollback: SELECT cron.unschedule('tasks-maintenance');  (pg_net may stay installed; it is used by nothing else)
BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;  -- objects live in schema net; never in public
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_extension WHERE extname='pg_cron') THEN
  RAISE EXCEPTION 'MAINTENANCE_CRON_NOT_ENABLED: enable Cron in Supabase Dashboard > Integrations > Cron';
 END IF;
 IF to_regprocedure('app_private.tasks_maintenance_tick(text,timestamptz)') IS NULL THEN
  RAISE EXCEPTION 'STOP: apply migration 202611210002_tasks_maintenance_schedule.sql first';
 END IF;
 IF to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') IS NULL THEN
  RAISE EXCEPTION 'STOP: net.http_post(url,body,params,headers,timeout_milliseconds) not found — pg_net version differs';
 END IF;
 IF (SELECT count(*) FROM vault.decrypted_secrets WHERE name IN ('tasks_maintenance_url','tasks_maintenance_secret')
      AND decrypted_secret IS NOT NULL)<>2 THEN
  RAISE EXCEPTION 'STOP: Vault secrets tasks_maintenance_url / tasks_maintenance_secret missing (scripts/tasks-maintenance-secret.mjs)';
 END IF;
 IF EXISTS(SELECT FROM cron.job WHERE jobname='tasks-maintenance' AND username<>current_user) THEN
  RAISE EXCEPTION 'MAINTENANCE_CRON_DRIFT: a tasks-maintenance job of another user exists';
 END IF;
END $$;
SELECT cron.schedule('tasks-maintenance','*/15 * * * *','SELECT app_private.tasks_maintenance_tick()');
COMMIT;
