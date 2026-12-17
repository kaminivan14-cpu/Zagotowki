# Stage 4 rollbacks (202612160001 … 202612160003)

Run only with the owner's authorisation, **newest first**, one file per transaction, after a fresh backup.

| Order | File | Undoes | Keeps (data) | Guard |
|---|---|---|---|---|
| −2 | `202612160003_rollback.sql` | a changed deadline no longer creates its month's sprint at once (the scheduler still does) | sprints created meanwhile | — |
| −1 | `202612160002_rollback.sql` | read contracts `tasks_sprints`, `tasks_sprint_data`, `tasks_sprint_history`, `tasks_sprint_move_preview`; `tasks_details` of 202612100009 | — | — |
| 0 | `202612160001_rollback.sql` | sprints, membership rules, sprint commands, rollover, RB-049 tooling; validator / dispatcher / `set_backlog` / maintenance tick bodies restored | sprints, membership history, snapshots, per-task sprint + ↪ counter and both logs archived in `app_private.rollback_202612160001_*` (dropped when empty); statuses / deadlines changed by Stage 4 commands stay as they are (old deadlines are in the archived history, `deadline_before`) | refuses while 202612160002 is applied |

`tests/plan2-rollback.test.mjs` proves on the full chain (PGlite) that each rollback, newest first, restores the exact
previous catalog; chains that undo Stage 3 or Plan 2 undo Stage 4 first (`tests/helpers/stage3.mjs`).

UAT history rows (apply time): `20261216113727`, `20261216113743`, `20261216120951` — classified in
`supabase/migration-status/meuzkduxttjcuiynsnaa.json`; after a rollback classify them again, never
`migration repair --status reverted`. RB-049 data on UAT: run `app_private.sprint_bootstrap_runs` /
`Task_sprint_memberships` (reason `bootstrap`) identify every task the backfill assigned.
