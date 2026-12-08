# TEST database — backup, restore and rollback manual

Status of this document: 2026-11-20. Applies to the Work module upgrade «Plan 2» (task2.md РБ-015 … РБ-029).
Companion files: `supabase/rollback/plan2/README.md` (per-migration rollback reference),
`docs/implementation/plan2-execution-log.md` (what was actually done, when).

## 1. Purpose and scope

How to back up, verify, restore and roll back the **TEST** Supabase project used to accept the Work module upgrade:
the PostgreSQL database (all schemas and data) and Supabase Storage (attachment files). It covers the seven Plan 2
migrations `202611190001 … 202611190007` and their rollbacks. It does not cover production.

## 2. TEST versus PRODUCTION

| | TEST | PRODUCTION |
|---|---|---|
| Project reference | `meuzkduxttjcuiynsnaa` | `ssheqxdgsmndiutthxvd` |
| Plan 2 changes | authorized by the owner | **NOT AUTHORIZED — NOT EXECUTED** |
| Tools in this manual | allowed after the checks in §19 | **never** |

The backup tool refuses any URL that contains the production reference and any target that is not provably TEST.
Never copy commands from this manual to production; a production procedure needs its own written authorization.

## 3. Authorized project

Only `meuzkduxttjcuiynsnaa`. Verify it three ways before any change:
1. Supabase MCP `get_project_url` → `https://meuzkduxttjcuiynsnaa.supabase.co` (verified 2026-11-20).
2. Dashboard URL contains `/project/meuzkduxttjcuiynsnaa/`.
3. The connection string for `pg_dump`/`psql` has host `db.meuzkduxttjcuiynsnaa.supabase.co` or user
   `postgres.meuzkduxttjcuiynsnaa` (session pooler). The backup script enforces this (`verifyTarget`).

## 4. Backup architecture

`scripts/plan2-test-backup.mjs` (Node 20+, PostgreSQL 18 client/server binaries from Homebrew `postgresql@18`):
1. **Target guard** — TEST database URL **and** TEST API URL required; production reference refused.
2. **Database** — `pg_dump --format=custom` of the whole database (every schema, data, functions, triggers,
   constraints, indexes, sequences, views, RLS policies, grants) + `pg_dump --schema-only` as readable SQL.
3. **Storage** — every object of every bucket downloaded through the Storage API with the TEST service-role key
   (SQL can read only `storage.objects` metadata, not the bytes).
4. **Manifest** — project, timestamp, tool and server versions, extensions with versions, Supabase migration history,
   row counts of every application table, catalog fingerprint (tables, views, sequences, indexes, functions, a hash of
   all function bodies, triggers, constraints, policies, RLS tables) per schema, storage list with SHA-256.
5. **Restore verification** — a disposable local PostgreSQL cluster (`initdb` in a temp directory, Unix socket only,
   removed afterwards) receives schemas `auth`, `storage`, `app_private`, `public` from `database.dump`; row counts and
   the catalog fingerprint of `public` and `app_private` must equal the source.
6. **Checksums** — `checksums.txt` (SHA-256 of every file) and a final self-check.

Verified: the complete tool was executed end to end against a local PostgreSQL 18 copy of the TEST-shaped migration
chain with a mock Storage API (`tests/plan2-real-postgres.test.mjs`): restore verification PASSED, `--verify` OK,
a tampered file is detected. **It has not yet run against TEST** — the session has no TEST database password or
service-role key (see `plan2-execution-log.md`).

## 5. Backup directory structure

```text
backups/test/plan2/<YYYYMMDD-HHMMSS-UTC>/   (git-ignored: .gitignore has `backups/`)
  database.dump              pg_dump custom format
  database-schema.sql        schema only, plain SQL
  storage/<bucket>/<path>    object bytes
  manifest.json              no secrets
  checksums.txt              sha256sum format
  restore-verification.md    PASSED / FAILED + comparison table
```

## 6. Create a complete TEST backup

Needs (from the owner, kept only in the shell environment, never written to files):
- `TEST_DB_URL` — Dashboard → Project Settings → Database → Connection string → **Session pooler** (port 5432), user
  `postgres.meuzkduxttjcuiynsnaa`, with the database password.
- `SUPABASE_SERVICE_ROLE_KEY` — Dashboard → Project Settings → API → `service_role` key of TEST.

```bash
cd /Users/nazarii/Desktop/Zagotowki
read -rs TEST_DB_URL; export TEST_DB_URL          # paste, not echoed
read -rs SUPABASE_SERVICE_ROLE_KEY; export SUPABASE_SERVICE_ROLE_KEY
export SUPABASE_URL=https://meuzkduxttjcuiynsnaa.supabase.co
node scripts/plan2-test-backup.mjs
# → backup written to backups/test/plan2/<ts> — N files checksummed — restore verification PASSED — integrity OK
unset TEST_DB_URL SUPABASE_SERVICE_ROLE_KEY
```
Exit code 0 = usable backup; 2 = backup written but restore/integrity failed (do not migrate); 1 = refused.

Before anything is dumped the tool refuses unless:
- `TEST_DB_URL` names `meuzkduxttjcuiynsnaa` (host `db.<ref>.supabase.co` or user `postgres.<ref>`), `SUPABASE_URL` is
  `https://meuzkduxttjcuiynsnaa.supabase.co`, and nothing names production;
- `SUPABASE_SERVICE_ROLE_KEY` is a service key of TEST: a legacy JWT key must carry `ref=meuzkduxttjcuiynsnaa` and
  `role=service_role`; a publishable key is refused; every key (also opaque `sb_secret_…`) must be accepted by the
  service-role-only endpoint `GET /auth/v1/admin/users?per_page=1` of the TEST URL (response body discarded). The result
  is recorded in `manifest.json → service_key_check` without the key.

**Who runs it.** The owner can run the command above in their own terminal; the credentials then never reach an
assistant session or a log. The assistant afterwards runs only `--verify` (no credentials needed) and compares
`manifest.json → row_counts` with live read-only counts of TEST to confirm the backup is of the current state.
Variables exported in the owner's terminal are **not** visible to an already running assistant session.

## 7. Verify a backup

```bash
node scripts/plan2-test-backup.mjs --verify backups/test/plan2/<ts>
# backup OK — N files verified      |  backup INVALID — <reasons>
```
Checks: every file in `checksums.txt` exists and matches; the manifest names TEST and a passed restore; every storage
object of the manifest is covered; `database.dump` contains table data.

## 8. Inspect manifest and checksums

```bash
cd backups/test/plan2/<ts>
shasum -a 256 -c checksums.txt                    # macOS; sha256sum -c on Linux
node -e "const m=require('./manifest.json');console.log(m.project_ref,m.created_at,m.tools,m.storage.objects,m.restore_verified)"
```

## 9. Restore a backup into an isolated environment

Done automatically by §6 (disposable cluster). Manually:
```bash
PG=/opt/homebrew/opt/postgresql@18/bin; W=$(mktemp -d)
LC_ALL=C $PG/initdb -D $W/data -U postgres --auth=trust
LC_ALL=C $PG/pg_ctl -D $W/data -o "-p 55432 -k $W -c listen_addresses=''" -l $W/log -w start
L="postgresql://postgres@localhost:55432/postgres?host=$W"
$PG/psql "$L" -c "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE ROLE supabase_admin; CREATE ROLE authenticator; CREATE ROLE supabase_auth_admin; CREATE ROLE supabase_storage_admin;" \
  -c "CREATE PUBLICATION supabase_realtime; CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE SCHEMA app_private; CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions; CREATE EXTENSION \"uuid-ossp\" WITH SCHEMA extensions;"
$PG/pg_restore --no-owner --no-acl --schema auth --schema storage --schema app_private --schema public -d "$L" backups/test/plan2/<ts>/database.dump
# inspect, then:
LC_ALL=C $PG/pg_ctl -D $W/data -m immediate stop; rm -rf $W
```
`LC_ALL=C` is required on macOS (otherwise: "postmaster became multithreaded during startup").

## 10. Restore TEST from a backup (destructive recovery)

Only with explicit owner approval for that restore; **never on production**. Not executed so far.
1. Verify the target (§3). Announce a write freeze; pause the scheduler (`tasks-maintenance` cron, §4 of `supabase/rollback/plan2/README.md`).
2. Take a fresh backup of the current state (§6) — the restore replaces it.
3. `node scripts/plan2-test-backup.mjs --verify backups/test/plan2/<chosen-ts>` must print `backup OK`.
4. Application schemas (keeps Supabase-managed schemas intact):
   `pg_restore --clean --if-exists --no-owner --schema public --schema app_private -d "$TEST_DB_URL" backups/test/plan2/<ts>/database.dump`
   Grants are part of the dump; review errors in the output.
   // TODO: Rehearse this exact TEST restore command against a Supabase branch or a scratch TEST copy before relying on it; it has not been executed.
5. Storage: re-upload `storage/<bucket>/<path>` with the Storage API (service role), same bucket and path; compare
   count, bytes and SHA-256 with `manifest.storage.files`.
6. Verify (§16), resume the scheduler, lift the freeze, record the restore in `plan2-execution-log.md`.

## 11. Execute one migration rollback

Newest first; each rollback refuses when a later Plan 2 migration is still applied.
```bash
psql "$TEST_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/rollback/plan2/<id>_rollback.sql
```
(or paste the file into the TEST Dashboard SQL editor). One transaction; on `ROLLBACK_BLOCKED: …` nothing changed.
After a successful rollback remove the row from the CLI history so it matches the schema:
`DELETE FROM supabase_migrations.schema_migrations WHERE version='<id>';` (TEST only).

## 12. Complete rollback sequence

```bash
for id in 202611190007 202611190006 202611190005 202611190004 202611190003 202611190002 202611190001; do
  psql "$TEST_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/rollback/plan2/${id}_rollback.sql || break
done
```
Verified on real PostgreSQL 18 (TEST-shaped chain): forward + this sequence restores a `pg_dump --schema-only` of
`public`/`app_private` byte-identical to the pre-Plan-2 schema, the archive tables being the only difference.

## 13. Migration → rollback mapping

| Migration | Rollback | Requires first |
|---|---|---|
| `202611190001_work_stage1.sql` | `202611190001_rollback.sql` | 002 rolled back; no Backlog/unassigned tasks |
| `202611190002_work_trash.sql` | `202611190002_rollback.sql` | 003 rolled back; trash empty or `SET app.rollback_force='on'` |
| `202611190003_work_recurring.sql` | `202611190003_rollback.sql` | 004 rolled back |
| `202611190004_work_recurring_legacy.sql` | `202611190004_rollback.sql` | 005 rolled back |
| `202611190005_work_recurring_legacy_off.sql` | `202611190005_rollback.sql` | 006 rolled back |
| `202611190006_employee_access.sql` | `202611190006_rollback.sql` | 007 rolled back |
| `202611190007_work_recurring_files.sql` | `202611190007_rollback.sql` | — |

Details of what each reverses and cannot reverse: `supabase/rollback/plan2/README.md`.

## 14. Data preservation and archive tables

Rollbacks never drop data silently: before dropping, they copy it into `app_private.rollback_<id>_*` (service-role
only): comment edits/tombstones (001), deletion operations/items (002), templates/events/instance links (003), legacy
migration log (004), employee e-mails/deactivation stamps/access events/outbox (006), template file rows (007).
Restoring from an archive is a manual, reviewed SQL step. Purged tasks (after 30 days in the trash) cannot be brought
back by a rollback — only from a backup taken before the purge.

## 15. Storage backup and restore

Backup: §6 (Storage API download, SHA-256 per object). Restore: upload each file to the same bucket/path with the
service role; Task_files rows reference objects by `object_key`, so paths must be identical. Soft-deleted tasks keep
their files until the 30-day purge; the purge removes objects through the Storage API (Edge Function
`tasks-maintenance`), never by SQL.

## 16. Post-restore / post-rollback verification

- `supabase/upgrades/uat/plan2_stage0_inventory.sql` section 2 (migration markers) and section 3 (row counts) match the
  manifest.
- MCP `get_advisors` (security) shows no new RLS warnings.
- Smoke test as an administrator and as an ordinary employee: login, task list, task detail, comment, attachment
  open, notifications, recurring list (if 003 present), employee list.

## 17. Troubleshooting

| Symptom | Cause / action |
|---|---|
| `backup refused/failed: TEST_DB_URL does not name the TEST project` | Use the session-pooler string with user `postgres.meuzkduxttjcuiynsnaa` or host `db.meuzkduxttjcuiynsnaa.supabase.co`. |
| `postmaster became multithreaded during startup` | Run PostgreSQL binaries with `LC_ALL=C` (the script does). |
| `pg_dump: server version mismatch` | Use client ≥ server (TEST is PostgreSQL 17.6; Homebrew 18 works). |
| restore errors about `schema "…" does not exist` | `pg_restore --schema` does not create schemas; create them first (§9). |
| `ROLLBACK_BLOCKED: …` | Read the message: roll back the later migration first, or resolve the data precondition. |
| `Storage API 401/403` | Wrong or production key; use the TEST service-role key. |

## 18. Known limitations

- Not covered by the dump: Supabase project settings (Auth, SMTP, rate limits), Edge Function secrets, scheduled jobs,
  managed roles' passwords — record them in the dashboard before risky changes.
- The isolated restore checks `public` and `app_private` exactly; `auth`/`storage` are restored for references but
  their Supabase-managed functions/extensions are not compared.
- A full TEST restore (§10) has not been rehearsed on Supabase.

## 19. Pre-migration checklist

- [ ] Target verified three ways (§3).
- [ ] Fresh backup created, `restore verification PASSED`, `--verify` OK; path written in the execution log.
- [ ] Read-only inventory run; markers show which migrations are already present (never re-run an applied one).
- [ ] Function bodies on TEST compared with the expected pre-migration versions (no newer definition is overwritten).
- [ ] Rollback for the migration exists and passed `tests/plan2-rollback.test.mjs` and `tests/plan2-real-postgres.test.mjs`.
- [ ] Scheduler paused if the migration touches generation/purge.

## 20. Post-migration checklist

- [ ] Markers and MCP `list_migrations` show the migration once.
- [ ] Security advisors: no new findings.
- [ ] Relevant integration scenarios executed (acceptance doc) and recorded in the execution log.

## 21. Retention and cleanup

Keep at least the pre-Plan-2 backup until TEST acceptance is signed off, and every backup taken before a destructive
step until the next verified one exists. Delete a backup directory only after `--verify` of a newer one passed.
Backups contain personal data: keep them on the owner's encrypted machine, never in Git or shared folders.

## 22. Security precautions

Credentials only as environment variables for one command, never in files, logs, manifests or chat. The script never
prints them. Never use production credentials, never edit `.mcp.json`, never run these tools with an ambiguous target.

## Future maintenance

// TODO: Schedule automated TEST backups (e.g. nightly) with the TEST credentials stored in a secret manager, not in files.
// TODO: Define backup retention periods (count/age) with the owner and implement automatic cleanup accordingly.
// TODO: Automate backup verification (`--verify`) after every backup and alert on failure.
// TODO: Automate the isolated restore test on a schedule independently of backup creation.
// TODO: Monitor backup failures (exit codes 1/2) and notify the owner.
// TODO: Document the rollback procedure of every future migration in supabase/rollback/ and extend tests/plan2-rollback.test.mjs.
// TODO: Review TEST/PRODUCTION separation (refs, credentials, scheduler, SMTP) before any production authorization.
// TODO: Confirm with the owner the remaining owner-dependent recovery procedures: who may approve a TEST restore, and how Supabase platform backups/PITR are used for TEST.
