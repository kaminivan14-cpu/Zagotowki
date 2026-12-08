# Plan 2 rollback package — TEST ONLY

> **WARNING — TEST PROJECT ONLY.** Everything here is for the Supabase project **`meuzkduxttjcuiynsnaa`** (TEST/UAT).
> Never run any of these files against production (`ssheqxdgsmndiutthxvd`) or any other project. Production is
> **NOT AUTHORIZED** for Plan 2 (see `docs/implementation/plan2-production-readiness.md`).

Directory: `supabase/rollback/plan2/` (this folder). Migrations: `supabase/migrations/2026111900NN_*.sql`.

## 1. Migration → rollback map

Apply migrations in ascending order; roll back in **descending** order (each rollback refuses if a later Plan 2
migration is still applied).

> **TEST's real application order differs (final acceptance audit 2026-11-23).** TEST applied
> 001, 002, 003, 004, **006 (13:15:45 UTC), 007 (13:15:50), 005 (13:16:48)**, 008, 210001, 210002, 210003 (see
> `supabase_migrations.schema_migrations`; D-68 «005 runs last»). The `task_validate_args` wrappers of 004–007 are
> therefore nested in another order than in a file-order replay (same bodies, other names). The validator step of the
> 004 / 005 / 006 / 007 rollbacks is order-independent since 2026-11-23: each removes the wrapper its own migration
> added (the one calling `task_validate_args_20261119s3 / s4 / s5 / s6`) wherever it sits and gives its name to its
> predecessor, and refuses (`ROLLBACK_BLOCKED: validator chain unexpected`) if that wrapper is not found exactly once.
> Still roll back **newest first by number** (the guards enforce 007 → 006 → 005 → 004). Before this change, rolling
> back 007 / 006 on TEST silently removed 005's `RECURRENCE_MOVED` guard, and after 005's rollback every task command
> failed until 004 was rolled back too. Verified on real PostgreSQL 18 in TEST order (every intermediate catalog = a
> fresh TEST-order replay of the remaining migrations; validator works at every step):
> `tests/plan2-rollback-test-order.test.mjs`. File-order behaviour is unchanged (`tests/plan2-rollback.test.mjs`,
> `tests/plan2-real-postgres.test.mjs`).

| Migration | Rollback file | Reverses | Cannot be reversed individually (needs the full restore, §6) |
|---|---|---|---|
| `202611190001_work_stage1.sql` (РБ-015/016/017/018/019/021/026) | `202611190001_rollback.sql` | Backlog status + nullable assignee, checklist edit/delete/reorder, comment edit/delete overlay (`Task_comment_states`), multi-select / Show-closed list contract, `tasks.comments.moderate` grants; restores `task_can_read`, `tasks_details`, `tasks_events`, `tasks_notifications`, `tasks_list(jsonb)` verbatim | Refuses while Backlog/unassigned tasks exist (move them out of Backlog first). New event rows (`CHECKLIST_*`, `COMMENT_EDITED/DELETED`) stay in the append-only log. Comment edits/tombstones are archived to `app_private.rollback_202611190001_comment_states` (deleted comments become visible again in the old UI). |
| `202611190002_work_trash.sql` (РБ-020) | `202611190002_rollback.sql` | Deletion operations/items, cascade delete, trash, restore, purge RPCs, `tasks.delete.any`; restores `task_append_only`, `task_notify`, `tasks_notifications(_unread)`, `tasks_details`, dispatcher | Refuses while the trash holds operations unless `SET app.rollback_force='on'`; operations/items archived to `app_private.rollback_202611190002_*`. Already **purged** tasks/files are gone for good. Trashed tasks stay soft-deleted. |
| `202611190003_work_recurring.sql` (РБ-023/024/025) | `202611190003_rollback.sql` | Recurring templates, events, instance link columns, unique occurrence index, generator, list/details RPCs, job RPC | Generated instances stay as ordinary tasks; templates/events/links archived to `app_private.rollback_202611190003_*`; instances hidden by deactivation stay soft-deleted (previous status in the archive). |
| `202611190004_work_recurring_legacy.sql` (РБ-022 helpers) | `202611190004_rollback.sql` | Inventory, dry run, migration command | An **executed** legacy migration is data (templates + links), see §5. Log archived to `app_private.rollback_202611190004_migrations`. |
| `202611190005_work_recurring_legacy_off.sql` (РБ-022 switch-off) | `202611190005_rollback.sql` | Re-enables ordinary-task recurrence and `recurring_save/generate` | — (no data change) |
| `202611190007_work_recurring_files.sql` (РБ-024 template attachments, D-63) | `202611190007_rollback.sql` | Template file rows, `Task_files.template_id`, the instance-files trigger, template-file RPCs; restores `task_file_read`, `tasks_details`, dispatcher | Template file rows archived to `app_private.rollback_202611190007_files`; their Storage objects stay (remove with the Storage API if wanted). |
| `202611190006_employee_access.sql` (РБ-028) | `202611190006_rollback.sql` | E-mail columns + unique index, invitations, access events, mail outbox, deactivation/quality RPCs | E-mails, deactivation stamps, events, outbox archived to `app_private.rollback_202611190006_*`; open invitation links stop working; Auth accounts created by accepted invitations stay linked; reassigned work keeps its new assignee. |
| `202611280001_comment_replies.sql` (РБ-021 replies; applied to TEST 2026-11-28 13:55 UTC, remote `20261128135519`) | `202611280001_rollback.sql` | `comment` with `reply_to`, the reply-link trigger on `Task_events`, thread fields in the event rendering; restores `task_validate_args`, `task_dispatch`, `task_event_json` (kept as `*_20261128`) | — (reply events stay as ordinary comments; their immutable metadata keeps `reply_to`, which the previous UI ignores) |
| `202611290001_comment_reply_target.sql` (РБ-021: a reply to a reply records whom it answers; applied to TEST 2026-11-29 15:24 UTC, remote `20261129152400`) | `202611290001_rollback.sql` | `reply_to_comment` in the reply link and the `reply_target` summary; replays the exact previous `task_dispatch`, `task_comment_reply_link`, `task_event_json` saved in `app_private.migration_202611290001_prior` | — (replies keep `reply_to_comment` in their immutable metadata; the previous rendering ignores it) |

Edge Functions (not SQL): `supabase/functions/tasks-maintenance` (trash purge + recurring generation) and
`supabase/functions/employee-access` (invitations, session revocation). Rolling back = deleting/undeploying the function
in the TEST dashboard and removing its schedule (§4).

Verification (2026-11-20, all on disposable databases — nothing was rolled back on the shared TEST project):
- PGlite replay of the whole chain, each migration individually: forward + rollback returns the catalog (functions with
  bodies and ACLs, tables, columns, constraints, indexes, triggers, RLS, policies, role permissions) exactly to the
  pre-migration state — `tests/plan2-rollback.test.mjs`; data-dependent refusals and archives are tested there too.
- The same suite on a **TEST-shaped** chain (TEST lacks `202610070001`, `202610100001`, `202610100002`; verified via
  MCP): `ZAG_SKIP_MIGRATIONS=202610070001,202610100001,202610100002 node --test tests/plan2-*.test.mjs` — all pass.
- **Real PostgreSQL 18**, TEST-shaped chain: all seven migrations forward, then the complete reverse sequence; a
  `pg_dump --schema-only` of `public`/`app_private` is byte-identical to the pre-Plan-2 schema (archive tables aside) —
  `tests/plan2-real-postgres.test.mjs`.
- The current TEST function bodies of every function Plan 2 replaces were compared (md5 of `pg_get_functiondef`) with
  the local pre-Plan-2 replay: identical (32/32), so the rollbacks restore exactly what TEST has today.

Migration mechanism on TEST: the Supabase MCP `apply_migration` (records the version in
`supabase_migrations.schema_migrations`); TEST's history table lists only migrations up to `202610150001` although
later ones are present by schema evidence (D-54). Operations manual (backup, restore, rollback, checklists):
`docs/operations/TEST_DATABASE_BACKUP_AND_ROLLBACK.md`.

## 2. Prerequisites

- Owner approval for the specific rollback on TEST.
- A fresh backup of the current TEST state (`scripts/plan2-test-backup.mjs`, §6.1) — a rollback is also a change.
- Access to the TEST project's Dashboard SQL editor (the project's established procedure,
  `docs/work-module-uat-sql-editor.md`). This repository has **no Supabase CLI** and no linked project: do not use
  `supabase db reset/push` here.

## 3. Execute one rollback on TEST

1. Open the Supabase Dashboard and confirm the URL is `https://supabase.com/dashboard/project/meuzkduxttjcuiynsnaa/…`
   and the project name is the TEST/UAT project. If not, **stop**.
2. Pause the scheduler (§4) so no job writes during the rollback.
3. Preflight (read-only): run `supabase/upgrades/uat/plan2_stage0_inventory.sql`; section 2 must show the migration you
   roll back as `present = true` and every later Plan 2 migration as `false` (roll those back first, newest first).
4. Paste the whole rollback file into the SQL editor and run it once. It is one transaction: on any error
   (`ROLLBACK_BLOCKED: …`) nothing changed — read the message, fix the precondition, run again.
   Equivalent with psql when the owner provides the TEST connection string (host must contain the TEST ref):
   `psql "$TEST_DB_URL" -v ON_ERROR_STOP=1 -f supabase/rollback/plan2/<id>_rollback.sql`
5. Post-check: run the inventory again — the migration shows `present = false`; row counts of untouched tables are
   unchanged; `app_private.rollback_<id>_*` archive tables exist when the rollback archives data.
6. Smoke test the old UI (task list, task detail, comment, attachment) as a normal user and as an administrator.
7. Resume the scheduler only if the remaining migrations still need it.

## 4. Scheduler (jobs) — pause / resume

Since `202611210002` (TEST, 2026-11-21) the pg_cron job `tasks-maintenance` (`*/15 * * * *`, command
`SELECT app_private.tasks_maintenance_tick()`) starts one daily run at 03:00 Europe/Warsaw: `POST
/functions/v1/tasks-maintenance` with `{"jobs":["purge","recurring"]}` and the header `x-maintenance-secret`, both URL and
secret read from Vault (`tasks_maintenance_url`, `tasks_maintenance_secret`). Operations manual:
`docs/operations/TASKS_MAINTENANCE_SCHEDULER.md`.
- Pause: `UPDATE app_private.maintenance_settings SET enabled=false;` (the tick keeps collecting answers, starts nothing)
  or `SELECT cron.alter_job((SELECT jobid FROM cron.job WHERE jobname='tasks-maintenance'), active := false);`
- Resume: `enabled=true` / `active := true`. Both jobs are idempotent and safe to run twice.

## 5. Undo an executed legacy migration (РБ-022) on TEST

For one legacy row `L` (template `T` from `app_private.recurring_legacy_migrations`), in one transaction:
```sql
BEGIN;
-- instances generated after the migration (not the pre-existing legacy tasks) are hidden like a deactivation
SELECT app_private.rt_hide_future(ARRAY[T], 'template_deleted', <admin employee id>, gen_random_uuid());
UPDATE public."Tasks" SET recurring_template_id=NULL, recurring_occurrence=NULL, recurring_edited=false,
  source_metadata = source_metadata - 'recurring'
 WHERE id = ANY((SELECT linked_task_ids FROM app_private.recurring_legacy_migrations WHERE legacy_template_id=L));
UPDATE public."Recurring_templates" SET deleted_at=now(), deleted_by_employee_id=<admin employee id> WHERE id=T;
DELETE FROM app_private.recurring_legacy_migrations WHERE legacy_template_id=L;
COMMIT;
```
The legacy row in `Recurring_task_templates` was never changed, so it is intact. If 202611190005 is applied, roll it
back first (otherwise the legacy paths stay switched off).

## 6. Full restore of database and attachments (destructive — owner approval required)

A full restore replaces the current TEST state. It is a recovery operation, not a routine rollback. **Never adapt
this to production.**

1. Confirm the target is `meuzkduxttjcuiynsnaa` (dashboard URL + project name). Stop otherwise.
2. Stop application writes (tell testers; disable the TEST frontend preview if needed) and pause the scheduler (§4).
3. Take a fresh backup of the current state: `node scripts/plan2-test-backup.mjs` (env `TEST_DB_URL`,
   `SUPABASE_URL=https://meuzkduxttjcuiynsnaa.supabase.co`, `SUPABASE_SERVICE_ROLE_KEY` of TEST). The script refuses any
   other target and any production reference.
4. Choose the backup directory `backups/test/plan2/<YYYYMMDD-HHMMSS-UTC>/`; check `manifest.json`
   (`project_ref`, `restore_verified: true`) and compare `sha256sum database.dump` with `manifest.database.sha256`.
5. Restore the database (Supabase-documented path for a custom-format dump; clean the application schemas only):
   `pg_restore --clean --if-exists --no-owner --no-acl --schema=public --schema=app_private -d "$TEST_DB_URL" database.dump`
   then re-apply grants by re-running the migrations' grant blocks if `--no-acl` was used, or use the Supabase
   dashboard "Restore" (PITR/daily backup) when the plan provides it.
6. Restore attachments: upload every file under `storage/<bucket>/<path>` back to the same bucket and path with the
   Storage API (service role), then compare the object list (count, bytes, SHA-256) with `manifest.storage.files`.
7. Validate: `plan2_stage0_inventory.sql` row counts = manifest row counts; open a task with an attachment.
8. Re-enable writes and the scheduler only after 5–7 pass.
9. Smoke test: login, task list, task detail, comments, attachments, notifications, recurring generation, employee
   access.
10. Record operator, time, source backup, target ref, actions and results in `docs/work-module-decisions.md`.

## 202611190008_owner_hierarchy (P-6)

`202611190008_rollback.sql` re-executes the exact function definitions the migration saved in
`app_private.migration_202611190008_prior`, deletes only the permission rows recorded in
`app_private.migration_202611190008_permissions`, drops `app_private.account_authority` and both tables. No employee row
is touched. Verified: PGlite catalog test (`plan2-rollback`), permission rows + function bodies identical
(`plan2-owner-hierarchy`), and the real-PostgreSQL complete reverse sequence (byte-identical schema). Roll back 008
before 007. After it, an administrator can again manage owner/administrator accounts (P-6 reopens).

## 202611210001_plan2_remediation (audit 2026-11-21)

`202611210001_rollback.sql` re-executes the five definitions saved in `app_private.migration_202611210001_prior`
(`task_file_read`, `tasks_events`, `auth_save_employee`, `tasks_employee_save`, `task_dispatch_20261119s6`), drops the
new `ea_employee_save` wrapper and renames `ea_employee_save_20261121` back, drops `task_trash_readable` and the prior
table. No data row is touched. After it: files and activity of trashed tasks are readable again by former readers,
employees can again be created without an e-mail and through the legacy `auth_save_employee` call, managers are again
refused by the Work admin command, and editing a linked employee without a stored e-mail fails again with
`EMAIL_LINKED_LOGIN`. Roll back `202611210002` first. Verified: `plan2-rollback` (catalog-exact on PGlite) and the
TEST-order replay on PostgreSQL 18.

## 202611210002_tasks_maintenance_schedule (daily scheduler)

`202611210002_rollback.sql` unschedules the pg_cron job `tasks-maintenance` (when pg_cron exists), drops
`app_private.tasks_maintenance_tick`, `maintenance_runs` (the run history — export it first if it is needed) and
`maintenance_settings`. It leaves the Vault secrets and the pg_net extension: remove them separately
(`DELETE FROM vault.secrets WHERE name IN ('tasks_maintenance_url','tasks_maintenance_secret');`, and
`DROP EXTENSION pg_net;` only if nothing else uses it). Without the scheduler, trash purge and recurring generation run
only when `tasks-maintenance` is called by hand. Verified: `plan2-rollback` (catalog-exact).

## 202610280001_shift_functions (outside this package)

Its rollback lives in `supabase/rollback/202610280001_rollback.sql` (the file name keeps this folder's 1:1 Plan 2
mapping intact). On TEST it was applied before Plan 2, so roll back every Plan 2 migration above first (newest first),
then run it. It refuses while `WORK_SHIFT_FUNCTION_CHANGED` events exist (append-only history → full restore, §6) and
archives shift functions recorded on shifts. Verified catalog-exact alone and after the full Plan 2 sequence
(`tests/rollback-202610280001.test.mjs`). Not executed on TEST.

## Migration history interlock (TEST)

Do not use `supabase db push` on TEST. See `supabase/migration-status/meuzkduxttjcuiynsnaa.json` and run
`node scripts/migration-push-guard.mjs --project-ref meuzkduxttjcuiynsnaa` before any migration work.

