-- Daily scheduler for the tasks-maintenance Edge Function (task2.md РБ-020 30-day trash purge, РБ-024 recurring
-- generation; plan2 §13). Rollback: supabase/rollback/plan2/202611210002_rollback.sql
--
-- pg_cron calls app_private.tasks_maintenance_tick() every 15 minutes (operator step, supabase/upgrades/uat/
-- tasks_maintenance_schedule.sql + scripts/tasks-maintenance-secret.mjs). The tick:
--  * runs once per company-local day (Task_module_settings.company_timezone, Europe/Warsaw) at or after run_at — the
--    local time is computed by PostgreSQL's time-zone rules, so CET/CEST changes need no cron edits;
--  * never overlaps: an advisory lock serialises ticks and no request starts while one is still open;
--  * calls the Edge Function through pg_net with the URL and the shared secret read from Supabase Vault at run time, so
--    the secret is never stored in cron.job, in a migration, in a table or in the frontend;
--  * records every attempt with its HTTP result in app_private.maintenance_runs (history), retries a failed or partial
--    day up to max_attempts times with retry_after between attempts;
--  * is idempotent: both jobs are idempotent themselves (purge claims with leases, generation skips existing instances).
-- Nothing here is reachable by anon / authenticated / service_role clients.
BEGIN;
CREATE TABLE app_private.maintenance_settings(
 id boolean PRIMARY KEY DEFAULT true CHECK(id),
 enabled boolean NOT NULL DEFAULT true,
 run_at time NOT NULL DEFAULT '03:00',
 max_attempts integer NOT NULL DEFAULT 3 CHECK(max_attempts BETWEEN 1 AND 10),
 retry_after interval NOT NULL DEFAULT '30 minutes' CHECK(retry_after>=interval '1 minute'),
 request_timeout_ms integer NOT NULL DEFAULT 150000 CHECK(request_timeout_ms BETWEEN 1000 AND 600000),
 response_wait interval NOT NULL DEFAULT '15 minutes' CHECK(response_wait>=interval '1 minute'));
INSERT INTO app_private.maintenance_settings DEFAULT VALUES;

CREATE TABLE app_private.maintenance_runs(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 local_date date NOT NULL,
 attempt integer NOT NULL CHECK(attempt>=1),
 trigger text NOT NULL CHECK(trigger IN ('cron','manual')),
 request_id bigint,
 requested_at timestamptz NOT NULL,
 finished_at timestamptz,
 status text NOT NULL CHECK(status IN ('requested','succeeded','partial','failed')),
 http_status integer,
 result jsonb,
 error text CHECK(length(error)<=300),
 UNIQUE(local_date,attempt),
 CHECK((status='requested')=(finished_at IS NULL)));
-- at most one open request at any time (no overlap, also across days)
CREATE UNIQUE INDEX maintenance_runs_one_open ON app_private.maintenance_runs((true)) WHERE status='requested';
REVOKE ALL ON app_private.maintenance_settings,app_private.maintenance_runs FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.tasks_maintenance_tick(p_trigger text DEFAULT 'cron',p_now timestamptz DEFAULT clock_timestamp()) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s app_private.maintenance_settings; r app_private.maintenance_runs; code integer; body text; timed_out boolean; err text; parsed jsonb;
 tz text; local_ts timestamp; today date; attempts integer; url text; secret text; rid bigint; BEGIN
 IF p_trigger NOT IN ('cron','manual') THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
 IF NOT pg_try_advisory_xact_lock(20261121,2) THEN RETURN jsonb_build_object('state','busy'); END IF;
 SELECT * INTO s FROM app_private.maintenance_settings;
 -- 1. collect the answer of the open request (pg_net stores it asynchronously)
 FOR r IN SELECT * FROM app_private.maintenance_runs WHERE status='requested' ORDER BY id FOR UPDATE LOOP
  code:=NULL; body:=NULL; timed_out:=NULL; err:=NULL; parsed:=NULL;
  IF r.request_id IS NOT NULL AND to_regclass('net._http_response') IS NOT NULL THEN
   EXECUTE 'SELECT status_code,content,timed_out,error_msg FROM net._http_response WHERE id=$1' INTO code,body,timed_out,err USING r.request_id;
  END IF;
  IF code IS NULL AND timed_out IS NULL AND err IS NULL THEN
   IF r.requested_at<p_now-s.response_wait THEN
    UPDATE app_private.maintenance_runs SET status='failed',finished_at=p_now,error='NO_RESPONSE' WHERE id=r.id;
   END IF;
   CONTINUE;
  END IF;
  BEGIN parsed:=body::jsonb; EXCEPTION WHEN OTHERS THEN parsed:=NULL; END;
  UPDATE app_private.maintenance_runs SET finished_at=greatest(p_now,r.requested_at),http_status=code,
   status=CASE WHEN code=200 THEN 'succeeded' WHEN code=207 THEN 'partial' ELSE 'failed' END,
   -- the Edge Function answers ids and counts only; anything else is not kept
   result=CASE WHEN jsonb_typeof(parsed)='object' THEN parsed-'error'||CASE WHEN parsed ? 'error' THEN jsonb_build_object('error',left(parsed->>'error',100)) ELSE '{}' END END,
   error=CASE WHEN timed_out THEN 'TIMED_OUT' WHEN err IS NOT NULL THEN left(err,300) WHEN code NOT IN (200,207) THEN 'HTTP_'||code END
  WHERE id=r.id;
 END LOOP;
 -- 2. decide whether today's run is due
 SELECT coalesce(company_timezone,'Europe/Warsaw') INTO tz FROM public."Task_module_settings";
 local_ts:=p_now AT TIME ZONE coalesce(tz,'Europe/Warsaw'); today:=local_ts::date;
 IF EXISTS(SELECT FROM app_private.maintenance_runs WHERE status='requested') THEN RETURN jsonb_build_object('state','in_progress','local_date',today); END IF;
 IF p_trigger='cron' THEN
  IF NOT s.enabled THEN RETURN jsonb_build_object('state','disabled'); END IF;
  IF local_ts::time<s.run_at THEN RETURN jsonb_build_object('state','not_due','local_date',today,'local_time',local_ts::time); END IF;
  IF EXISTS(SELECT FROM app_private.maintenance_runs WHERE local_date=today AND status='succeeded') THEN RETURN jsonb_build_object('state','done','local_date',today); END IF;
  IF (SELECT count(*) FROM app_private.maintenance_runs WHERE local_date=today)>=s.max_attempts THEN RETURN jsonb_build_object('state','attempts_exhausted','local_date',today); END IF;
  IF EXISTS(SELECT FROM app_private.maintenance_runs WHERE local_date=today AND finished_at>p_now-s.retry_after) THEN RETURN jsonb_build_object('state','retry_wait','local_date',today); END IF;
 END IF;
 SELECT coalesce(max(attempt),0)+1 INTO attempts FROM app_private.maintenance_runs WHERE local_date=today;
 -- 3. start the request (URL and secret only from Vault, never logged or stored)
 IF to_regclass('vault.decrypted_secrets') IS NOT NULL THEN
  EXECUTE 'SELECT max(decrypted_secret) FILTER (WHERE name=''tasks_maintenance_url''),max(decrypted_secret) FILTER (WHERE name=''tasks_maintenance_secret'') FROM vault.decrypted_secrets WHERE name IN (''tasks_maintenance_url'',''tasks_maintenance_secret'')' INTO url,secret;
 END IF;
 IF url IS NULL OR url !~ '^https://[a-z0-9]+\.supabase\.co/functions/v1/tasks-maintenance$' OR length(coalesce(secret,''))<32 OR to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') IS NULL THEN
  INSERT INTO app_private.maintenance_runs(local_date,attempt,trigger,requested_at,status,finished_at,error) VALUES(today,attempts,p_trigger,p_now,'failed',p_now,'NOT_CONFIGURED');
  RETURN jsonb_build_object('state','not_configured','local_date',today);
 END IF;
 EXECUTE 'SELECT net.http_post(url:=$1,body:=$2,params:=''{}''::jsonb,headers:=$3,timeout_milliseconds:=$4)' INTO rid
  USING url,jsonb_build_object('jobs',jsonb_build_array('purge','recurring')),jsonb_build_object('Content-Type','application/json','x-maintenance-secret',secret),s.request_timeout_ms;
 INSERT INTO app_private.maintenance_runs(local_date,attempt,trigger,request_id,requested_at,status) VALUES(today,attempts,p_trigger,rid,p_now,'requested');
 RETURN jsonb_build_object('state','requested','local_date',today,'attempt',attempts,'request_id',rid);
END $$;
REVOKE ALL ON FUNCTION app_private.tasks_maintenance_tick(text,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
