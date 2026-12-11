# Stage 3 rollbacks (202612100001 … 202612100010)

Run only with the owner's authorisation, **newest first**, one file per transaction, after a fresh backup:

| Order | File | Undoes | Keeps (data) | Guard |
|---|---|---|---|---|
| −3 | `202612100010_rollback.sql` | recurring views match each template row on its own assignee / author again | — | — |
| −2 | `202612100009_rollback.sql` | subtask rows of `tasks_details` without the status-selector fields (the card shows a plain badge again) | — | refuses while 010 is applied |
| −1 | `202612100008_rollback.sql` | recurring status-tab counters over every readable template again | — | refuses while 009 is applied |
| 0 | `202612100007_rollback.sql` | compatibility rules: result check on Done, approval requests in Backlog, steps-only run list, `todo` readers, session-based current task (10 function bodies restored) | approval-request tasks created meanwhile stay in Backlog | refuses while 008 is applied |
| 1 | `202612100006_rollback.sql` | launch-department hook in `task_dispatch`, process-step tie-break in `tasks_list` | departments already copied to launched steps | refuses while 007 is applied |
| 2 | `202612100005_rollback.sql` | regroup of the runs regrouped by the migration: steps get their previous parent back, the run loses its root, the root goes to the trash (soft delete) | root rows (soft-deleted), their own events | refuses if a root has a child that the migration did not attach |
| 3 | `202612100004_rollback.sql` | `root_task_id`, regroup map, root creation / read rule, Stage 3 dispatcher of 004 → 002 | — | refuses while 006 is applied or any run still has a root |
| 4 | `202612100003_rollback.sql` | `tasks_list`, `tasks_recurring_list`, `tasks_details` restored verbatim | — | refuses while 004 is applied |
| 5 | `202612100002_rollback.sql` | department columns, command, trigger; dispatcher of 002 → 001 | chosen departments archived in `app_private.rollback_202612100002_departments` (dropped when empty) | refuses while 003 is applied |
| 6 | `202612100001_rollback.sql` | status model: every task gets its **own** previous value back (`migration_202612100001_status`), later tasks map `todo`→`unplanned`, `review`→`in_progress`, `on_hold`→`paused`; constraint, index `tasks_one_running`, default and all patched functions restored | Stage 3 statuses archived in `app_private.rollback_202612100001_status` | — |

Rehearsed on restores of the UAT backup `backups/test/stage3/20261210-183323-UTC` (real PostgreSQL 18): the full chain
001 → 007 applied to a fresh restore reproduces the UAT catalog fingerprint; rolling back 007 → 001 leaves every
function (definition and grants) identical to the pristine restore and all 268 pre-existing task rows (status, parent,
version, completion, assignee, deadline, deletion) identical; the only extra object is the archive table
`app_private.rollback_202612100001_status` (plus the three regroup roots, soft-deleted). Each of 006, 007, 008, 009 and 010 was also
rehearsed alone (apply → rollback → catalog identical to the previous state → re-apply identical).
`tests/plan2-rollback.test.mjs` replays every rollback on the full chain (PGlite).

History rows: `supabase_migrations.schema_migrations` keeps the apply-time rows (`2026121018…`, `20261210200642`,
`20261210205511`, `20261211055152`, `20261211184848`, `20261211192722`);
after a rollback classify the versions again in `supabase/migration-status/meuzkduxttjcuiynsnaa.json` — never
`migration repair --status reverted` (see the manifest rules).
