# Daily maintenance scheduler (trash purge + recurring generation)

Scope: Work module jobs of task2.md РБ-020 (30-day trash purge, incl. attachments) and РБ-024 (recurring instances for
today … +1 month). Installed on **TEST `meuzkduxttjcuiynsnaa` only** (2026-11-21). Production is not authorised; for a
later production rollout, every step below must be repeated with a separate owner authorisation.

## How it works

| Part | What | Where |
|---|---|---|
| pg_cron job `tasks-maintenance` | `*/15 * * * *` → `SELECT app_private.tasks_maintenance_tick()` (no secret in the command) | `supabase/upgrades/uat/tasks_maintenance_schedule.sql` |
| `app_private.tasks_maintenance_tick()` | Once per company-local day (Task_module_settings.company_timezone = Europe/Warsaw) at or after `run_at` 03:00; no overlap (advisory lock + at most one open request); retries a failed / partial day up to 3 attempts, 30 min apart | migration `202611210002` |
| pg_net | `net.http_post` to the Edge Function, request timeout 150 s; the answer is collected by the next tick (missing after 15 min → `NO_RESPONSE`) | extension in schema `extensions` |
| Supabase Vault | `tasks_maintenance_url`, `tasks_maintenance_secret` — read inside the tick at run time | `scripts/tasks-maintenance-secret.mjs` |
| Edge Function `tasks-maintenance` | Checks `x-maintenance-secret` against `TASKS_MAINTENANCE_SECRET`, purges due trash (Storage API, then rows), generates instances; answers ids and counts | `supabase/functions/tasks-maintenance` |
| History | `app_private.maintenance_runs` (one row per attempt: local date, attempt, trigger, HTTP status, result counts, error) + `cron.job_run_details` | migration `202611210002` |

Why 03:00 every day works across DST: the tick converts the current instant with PostgreSQL's time-zone rules; cron only
fires every 15 minutes. On 29.03 (CET→CEST) and 25.10 (CEST→CET) the run still starts at the first tick ≥ 03:00 local,
once (`tests/plan2-maintenance-schedule.test.mjs`).

Security: nothing is reachable by `anon` / `authenticated` / `service_role` clients (function and tables revoked); the
secret is never in `cron.job`, a migration, a repository file, a table outside Vault, the frontend or a log line. While a
request is queued, pg_net keeps its headers in `net.http_request_queue` (server-side, not exposed through the API) and
deletes the row once sent.

## Install / re-install (operator, TEST)

1. Apply migration `202611210002_tasks_maintenance_schedule.sql` (after `202611210001`).
2. `node scripts/tasks-maintenance-secret.mjs --project-ref meuzkduxttjcuiynsnaa` — generates a new secret, writes Vault
   and the Edge secret, prints only `vault_secret_matches` / `edge_secret_matches` (SHA-256 digest comparison). The
   script refuses any other project.
3. Run `supabase/upgrades/uat/tasks_maintenance_schedule.sql` as `postgres` (installs pg_net in `extensions`, checks the
   `net.http_post` signature and both Vault secrets, schedules the job; idempotent).

## Check

```sql
SELECT local_date,attempt,trigger,status,http_status,requested_at,finished_at,error,
       result->'purge'->>'claimed' AS purge_claimed,jsonb_array_length(result->'purge'->'purged') AS purged,
       result->'recurring'->>'created' AS generated
FROM app_private.maintenance_runs ORDER BY id DESC LIMIT 10;
SELECT status,return_message,start_time FROM cron.job_run_details
 WHERE jobid=(SELECT jobid FROM cron.job WHERE jobname='tasks-maintenance') ORDER BY start_time DESC LIMIT 5;
```
`status`: `succeeded` (200), `partial` (207 — some purge failed, retried), `failed` (`HTTP_<code>`, `TIMED_OUT`,
`NO_RESPONSE`, `NOT_CONFIGURED`). After 3 failed attempts the day stays failed (`attempts_exhausted`); the next day starts
again. A failed purge item keeps its 15-minute lease and is claimed again by the next run.

## Operate

- Run now (e.g. after a fix): `SELECT app_private.tasks_maintenance_tick('manual');` — ignores the 03:00 / once-a-day
  rule, never starts while a request is open.
- Pause / resume: `UPDATE app_private.maintenance_settings SET enabled=false|true;`
- Change time / retries: `UPDATE app_private.maintenance_settings SET run_at='04:00', max_attempts=3, retry_after='30 minutes';`
- Rotate the secret: step 2 again (both copies change together).
- Remove: `supabase/rollback/plan2/202611210002_rollback.sql` (unschedules the job; see the rollback README).

## Verification on TEST (2026-11-21)

See `docs/implementation/plan2-execution-log.md`, session 11: automatic run by pg_cron with disposable records — purge of
a 31-day-old deletion including its Storage object, a restored deletion and a recent deletion kept, active tasks
untouched, recurring generation idempotent; a disposable template starting 22.12 waits for the 22.11 run.
