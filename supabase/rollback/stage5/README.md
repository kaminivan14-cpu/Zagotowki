# Stage 5 rollbacks (202612240001 … 202612240012, 202612280001 … 003; РБ-055 … РБ-082)

Run only with the owner's authorisation, **newest first**, one file per transaction, after a fresh backup.

| Order | File | Undoes | Keeps (data) | Guard |
|---|---|---|---|---|
| −14 | `202612280003_rollback.sql` | Owner-level lockout guard (`LAST_OWNER_MANAGER`): the role command and the deferred guard of 001 again, the permission guard fires for `roles.manage` only, `owner_manager_check` dropped | all data (no data change) | ⚠ the last owner could again switch off «Керування власниками» on «Власник» (PROD incident 2026-12-28) |
| −13 | `202612280002_rollback.sql` | QA fix D2: ordered preference writes (`p_writer` / `p_seq`, `Task_view_preferences.write_order`) → the three-argument save of 007 | every saved page view (only the write order is dropped) | roll back the client with it |
| −12 | `202612280001_rollback.sql` | QA fix D3: unchanged field commands are no longer detected (a repeated value raises the version again) | — | — |
| −11 | `202612240012_rollback.sql` | delivery mode at commit (deferred trigger) → back to the BEFORE INSERT trigger of 009 | — | — |
| −10 | `202612240011_rollback.sql` | the sprint horizon of recurring instances (back to one month + the П-3 rule), generation on a new sprint | the instances already generated (ordinary tasks with history) | refuses while 012 is applied |
| −9 | `202612240010_rollback.sql` | «Команда» (`tasks_team`, `team_access`), keys `team.view` / `team.view.all` | role rows of both keys in `app_private.rollback_202612240010_permissions` | refuses while 011 is applied |
| −8 | `202612240009_rollback.sql` | personal notification modes, delivery trigger, reminders, pop-up feed, counter of «Звичайне» only | modes (`…_preferences`), reminder rows (`…_reminders`, removed from the centre), ids of «Фонове» rows (`…_background`, they count as unread again) | refuses while 010 is applied |
| −7 | `202612240008_rollback.sql` | tags, `set_tags`, tag directory, `tags.create`, list row fields (tags, author, inline rights) | tags, task × tag links, role rows of `tags.create` (`app_private.rollback_202612240008_*`); `TASK_TAGS_CHANGED` events stay | refuses while 009 is applied |
| −6 | `202612240007_rollback.sql` | server-side list preferences | every saved page view (`app_private.rollback_202612240007_preferences`) | refuses while 008 is applied |
| −5 | `202612240006_rollback.sql` | the role / department log in `tasks_roles` | — | refuses while 007 is applied |
| −4 | `202612240005_rollback.sql` | the closed-parent rule of `duplicate` | — | refuses while 006 is applied |
| −3 | `202612240004_rollback.sql` | duplication commands, `file_copy`, the 5 MB checks; restores the previous bucket limit | tasks created as copies, copied files | refuses while 005 is applied |
| −2 | `202612240003_rollback.sql` | time entries, timer pause / switch, `tasks_timer_current`; `actual_minutes` back to the pre-release values | every entry archived in `app_private.rollback_202612240003_time_entries`; pause state of sessions in `…_sessions` | refuses while 004 is applied |
| −1 | `202612240002_rollback.sql` | department links, participants, «Заплановано на», rich-text formats, inheritance, 30-minute default | links, participants, planned dates, formats archived in `app_private.rollback_202612240002_*`; `task_department_id` keeps the first department | refuses while 003 is applied |
| 0 | `202612240001_rollback.sql` | role directory, permission catalog, `roles.manage`, lockout guard, inactive-role / inactive-parent guards, department colours | roles, catalog, removed matrix rows, colours archived in `app_private.rollback_202612240001_*` | refuses while 002 is applied or an employee holds a custom role |

Empty archives are dropped. `tests/plan2-rollback.test.mjs` proves on the full chain (PGlite) that each rollback, newest
first, restores the exact previous catalog; every older chain undoes Stage 5 first (`tests/helpers/stage3.mjs`). A
rehearsal on the UAT backup restore (2026-12-24) gave the exact catalog and data back.

UAT history rows (apply time): `20261224123025`, `20261224123033`, `20261224123040`, `20261224123045`, `20261224124907`,
`20261224125643`; batch 2: `20261224140615` (007), `20261224140619` (008), `20261224140624` (009), `20261224140629` (010),
`20261224140633` (011) — classified in
`supabase/migration-status/meuzkduxttjcuiynsnaa.json`; after a rollback classify them again, never
`migration repair --status reverted`.

Batch 2 (2026-12-24): rehearsed on the restore of `backups/test/stage5/20261224-140214-UTC` — forward 007 → 011 (function
fingerprint per step = the UAT gate), integrity checks, rollback 011 → 007 = identical catalog and data fingerprints
(only the two permission archives remain), forward again + the РБ-080 backfill. The backfill itself
(`supabase/upgrades/uat/stage5_rb080_recurring_backfill.sql`) is not undone by 011's rollback: its instances are ordinary
tasks; remove them only by an explicit owner decision (they carry `source_metadata.recurring` and their creation events).

QA fixes (2026-12-28): `202612280001` (D3) and `202612280002` (D2) rehearsed on a local copy of the UAT backup
`backups/test/stage5/20261228-164838-UTC` (forward, functional check, rollback = identical function bodies — the copy
has no ACLs because the backup is taken with `--no-privileges`; the rollback re-grants exactly the UAT ACL
`{postgres=X, authenticated=X}` — forward again identical); applied on UAT after the backup
`backups/test/stage5/20261228-182459-UTC` with a per-function fingerprint gate: history `20261228182726`, `20261228182734`.

Owner-level fix (2026-12-28, PROD incident: the only owner switched off `access.owner.manage` on «Власник», Task_admin_events
#282 / #284): `202612280003` rehearsed on the local UAT copy `rh_fix` (forward, acceptance 11/11, rollback = identical
function bodies and triggers, forward again identical); applied on UAT with a body / trigger fingerprint gate (history
`20261228220759`, rolled-back acceptance 11/11); PROD: backup `backups/prod/owner-lockout/20261228-220844-UTC` (restore
verified), acceptance on that restore with the single owner #9 11/11, applied 22:11 UTC with the same gate (ACL unchanged),
journal `work_stage5_owner_lockout_v1`; the owner key was restored by database maintenance (events #283, #285).
