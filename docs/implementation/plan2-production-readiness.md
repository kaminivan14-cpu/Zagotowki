# Plan 2 — production readiness (task2.md РБ-029)

> **Update 2026-12-09: EXECUTED (database + Edge Functions) on `ssheqxdgsmndiutthxvd` with the owner's written authorisation;
> frontend not deployed; scheduler secret / cron, SMTP and the Storage policy fix still open.** See
> `docs/implementation/prod-release-plan2-2026-12-09-uk.md` (D-88). The text below is the original runbook.

> **Status: NOT EXECUTED — PRODUCTION NOT AUTHORIZED.** This is a prepared runbook only. No production project
> (`ssheqxdgsmndiutthxvd`) was contacted, migrated, configured or deployed. Execution requires a separate, explicit
> written authorization from the owner naming the production project and the execution window, a verified production
> backup and an approved rollback plan. Prerequisite: test acceptance on `meuzkduxttjcuiynsnaa` — status
> 2026-11-23: **CONDITIONALLY ACCEPTED ON TEST** — RB-024 automatic creation PASS (real cron run 22.11, task #116);
> open: real invitation / reset e-mail BLOCKED (SMTP, reachable TEST app origin), deployed-frontend check PENDING;
> evidence: `docs/implementation/plan2-final-acceptance-2026-11-23.md` (supersedes the 2026-11-21 report),
> `plan2-test-verification-2026-11-21.md` §5, `final-audit-2026-11-23.md`.
> Migration-history rule: production has no `supabase_migrations.schema_migrations` (D-55); TEST must never receive
> `supabase db push` (interlock, D-77).

## 1. Order of changes

1. Database (in this order; each in one transaction; production applies SQL by hand — it has **no**
   `supabase_migrations.schema_migrations`, D-55):
   1. Production gap from Plan 1, if still open: `202611140001_attachment_storage_read.sql` +
      `supabase/storage/tasks-private-policies-202611140001.sql` (see `docs/production-database-rollout-uk.md`).
   2. `202611190001_work_stage1.sql` — Backlog, checklist, comments, list filters.
   3. `202611190002_work_trash.sql` — cascade delete, trash, purge RPCs.
   4. `202611190003_work_recurring.sql` — recurring templates and generation.
   5. `202611190004_work_recurring_legacy.sql` — legacy-recurrence helpers (no data change).
   6. **Data step:** inventory → owner review → dry run → `recurring_legacy_migrate {execute:true}` (administrator).
   7. `202611190005_work_recurring_legacy_off.sql` — refuses until step 6 is done.
   8. `202611190006_employee_access.sql` — e-mail, invitations, deactivation.
   9. `202611190007_work_recurring_files.sql` — template attachments (roll back before 006).
   10. `202611190008_owner_hierarchy.sql` — OWNER > ADMINISTRATOR (P-6 / D-66).
   11. `202611210001_plan2_remediation.sql` — trashed-task files / activity, canonical employee creation with
       mandatory e-mail, managers in canonical form (D-71, D-72, D-76).
   12. `202611210002_tasks_maintenance_schedule.sql` — scheduler tick and run history (D-73).
   13. `202611210003_recurring_propagate_version.sql` — template saves no longer bump instance versions without a
       history entry (final acceptance audit 2026-11-21).
   Also check whether `202610280001_shift_functions.sql` (applied on TEST before Plan 2) is wanted on production; its
   rollback is `supabase/rollback/202610280001_rollback.sql`. Never apply `202610260002` again (superseded, D-77).
   After each: `supabase/upgrades/uat/plan2_stage0_inventory.sql` section 2 (markers), regenerate and run the
   production inventory package (`scripts/generate-prod-inventory.mjs`, `supabase/upgrades/prod/`).
   **Role permissions:** production differs on purpose (`upgrades/production/06,10,11`); confirm `tasks.delete.any`
   and `tasks.comments.moderate` grants (and the P-6 owner decision) before step 2.
2. Edge Functions: deploy `tasks-maintenance` and `employee-access` (both `verify_jwt = false`, see `supabase/config.toml`).
3. Secrets (production values supplied by the owner; never committed):
   `TASKS_MAINTENANCE_SECRET` (≥ 32 random chars), `INVITATION_APP_URL` (https origin of the production app, path `/`),
   `MAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` (TLS on connect),
   `APP_ENV=production` (refuses the test mail sink), `COMPANY_TIMEZONE=Europe/Warsaw` (mail text only; dates come
   from `Task_module_settings`). `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` are provided by the platform.
4. Scheduler (as on TEST, `docs/operations/TASKS_MAINTENANCE_SCHEDULER.md`): migration 12 above, then the secret
   script (Vault `tasks_maintenance_url` / `tasks_maintenance_secret` = Edge `TASKS_MAINTENANCE_SECRET`; the TEST script
   `scripts/tasks-maintenance-secret.mjs` refuses other projects — production needs its own authorised run), then
   `supabase/upgrades/uat/tasks_maintenance_schedule.sql` (pg_net in `extensions`, pg_cron `*/15` tick, one run per
   Europe/Warsaw day from 03:00). Generation also runs immediately after template changes and instance completion.
   `ADDITIONAL_APP_ORIGINS` must stay unset on production (TEST-only local origins; plain http is refused when
   `APP_ENV=production`).
5. Frontend: deploy the build of this branch after steps 1–4 (the UI falls back to older list contracts, but the new
   sections need the new RPCs).
6. Auth settings: e-mail + password only (П-5, no Google); keep Supabase sign-in rate limits enabled; custom SMTP in
   Auth settings for password recovery e-mails.

## 2. Downtime and compatibility

No planned downtime: migrations are additive (new columns nullable/defaulted, wrappers keep older RPC contracts). Short
exclusive locks on `Tasks` / `Employees` while columns and constraints are added (seconds at current volume).
Recommended: quiet hour, scheduler paused, announce a 15-minute window.

## 3. Backup and restore verification (before step 1)

Full database dump + Storage archive + manifest + restore into an isolated cluster, as in
`scripts/plan2-test-backup.mjs` — that script is TEST-only by design; a production run needs its own authorized copy
of the procedure with the production target named explicitly. Keep the backup outside the repository.

## 4. Rollback

Per migration, newest first: `supabase/rollback/plan2/<id>_rollback.sql` (README there; written for TEST — the
production use needs the same separate authorization). The validator step of the 004–007 rollbacks is
order-independent since 2026-11-23 (TEST applied 006 / 007 before 005; `tests/plan2-rollback-test-order.test.mjs`);
record production's real application order the same way and roll back newest first by number. Full restore from the step-3 backup when a rollback is refused
or data was purged.

## 5. Smoke test (after deployment; production data writes only with authorization)

Login (e-mail + password) · task list (Show closed, multi-select filters, counters) · create ordinary / Backlog task ·
checklist edit · comment edit/delete · delete + restore from trash · recurring template creates instances (↻, «↑
group») · deactivate/reactivate template · notifications · file upload/open · invitation e-mail delivered and accepted
on a controlled test mailbox · deactivated test employee cannot log in · other modules (Orders, Production, Worktime,
Audit, Organization) open.

## 6. Monitoring and stop conditions

Watch Edge Function logs (`tasks-maintenance`: `purge`/`recurring` counts and failures; `employee-access`: delivery
outcomes) and Postgres logs (`tasks_trash_purge`, `tasks_recurring_generate`). Stop and roll back if: a migration
raises, the inventory markers do not match, login fails, task lists error, generation creates duplicates (impossible by
the unique index — investigate), or SMTP rejects mail repeatedly. Escalation: owner.
