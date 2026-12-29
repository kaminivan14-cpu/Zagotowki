# Implementation Prompt — Work Module, Stage 5, Sections 1–4 (RB-055–RB-070)

You are an experienced full-stack engineer working in the existing UI project. Implement the authorized portion of Stage 5 of the existing Work module, not a new module or redesign.

## 1. Read the source documents first

Read both complete local files before making changes:

- Implementation plan: `/Users/nazarii/Desktop/Zagotowki/plan5.md`
- Full technical specification: `/Users/nazarii/Desktop/Zagotowki/task5.pdf`

Read the applicable repository instructions (AGENTS.md and nested instructions, README, architecture notes, database migrations, test conventions and prior requirements where available).

The PDF is the authoritative business specification; the English implementation plan explains its technical implementation and dependencies. Requirement IDs RB-055–RB-082 correspond to РБ-055–РБ-082 in the original specification. If an explicit Stage 5 requirement replaces an earlier rule, implement that replacement. Preserve all earlier functionality that is not explicitly changed. If the documents conflict in a material way not resolved by the agreed decisions, report the discrepancy rather than silently making a new business decision.

If either document is inaccessible, request it or its correct path before implementing undocumented behavior.

## 2. HARD SAFETY BOUNDARY — UAT DATABASE ONLY

All initial database work MUST target the following test environment only:

```dotenv
VITE_SUPABASE_URL=https://meuzkduxttjcuiynsnaa.supabase.co
```

Authorized Supabase project reference: `meuzkduxttjcuiynsnaa`.

This is a non-negotiable requirement.

1. Before executing any database-connected command, inspect the effective environment configuration for the application, backend, Supabase CLI, database connection, migrations, tests, Edge Functions, Storage and any other relevant service. Verify that every remote database target belongs to exactly the authorized UAT project. Confirm the effective URL/project ref without printing secret keys or passwords.
2. Use only existing authorized UAT credentials from the project's secure environment configuration. Never reuse production keys, invent credentials, commit secrets or expose sensitive values.
3. Do not rely solely on the value of VITE_SUPABASE_URL to establish safety: the server, CLI, direct SQL connection, service-role key, storage and migration commands may independently point to another project. Verify them before use.
4. If you cannot prove the target is UAT, a URL/project ref does not match, or UAT credentials are missing, STOP the affected operation. Describe the blocker. Never substitute production, staging or any other remote project.
5. Inspect current UAT schema, policies and dependencies before changes. Prepare additive, reversible migrations where feasible; rehearse against an authorized local test copy, where available; establish a recovery strategy and verify data integrity. Apply necessary migrations ONLY to UAT after the target checks. Do not run destructive migrations or irreversible backfills without explicit approval.
6. All remote database modifications, backfills, test data, Storage operations and database-related verification must be isolated to UAT. Use synthetic test records; preserve existing UAT historical data. Do not trigger outbound notifications or external integrations affecting real users/production.
7. Do not deploy the application, publish or deploy Edge Functions to any environment, change production environment files, modify production DB/schema/Storage, run production migrations or smoke tests, or execute the production release process in RB-029. If deployment is necessary for a particular verification, report that dependency as blocked rather than deploying.
8. Do not perform Git-history audits or Git-state changes: no commit, push, merge, rebase, reset or PR creation. Inspect current working code only. Do not change CI/CD or unrelated infrastructure.

At the beginning and end of your report, explicitly confirm whether the authorized UAT environment was verified and whether any operation was actually executed there. Never claim verification without evidence.

## 3. Exact implementation scope

Implement **only Sections 1–4 of task5.pdf**, i.e. the 16 requirements **RB-055 through RB-070 inclusive**. Section 1 contains general instructions, Section 2 administration/directories, Section 3 task card, and Section 4 timer/time tracking.

| Requirement | Required change |
|---|---|
| RB-055 | Editable role permissions, role lifecycle and administrator lockout protection |
| RB-056 | Active-only directory listings and selectors; historical inactive references |
| RB-057 | Department management and 12-color palette |
| RB-058 | Automatic field saving and shared date/time picker |
| RB-059 | Estimated duration presets/custom value and 30-minute default |
| RB-060 | Remove duplicate status from right side of task-card header |
| RB-061 | Change subtask sprint from parent card |
| RB-062 | Multiple departments and participants |
| RB-063 | Inherit departments/category when creating subtasks |
| RB-064 | Planned execution date distinct from deadline |
| RB-065 | Rich text descriptions and comments |
| RB-066 | 5 MB per file, drag/drop, clipboard screenshot paste |
| RB-067 | Task duplication with selectable fields |
| RB-068 | Unsaved text draft confirmation |
| RB-069 | Global timer, pause/resume/stop, one open session |
| RB-070 | Manual time entries, authorized editing/deletion and totals |

Do not implement RB-071–RB-082 in this batch. The full plan contains those requirements for context; they are not authorized implementation scope now.

The batch necessarily interacts with future work: tags (RB-077), quick creation (RB-073), notification preferences (RB-081), personalized columns (RB-071/076), inline/bulk editing (RB-072/074), task links/navigation (RB-075/082) and Team/summaries (RB-078/079). Reuse existing capabilities if present; where a later requirement is genuinely missing, add only a minimal safe contract or integration point necessary for RB-055–RB-070, and identify deferred acceptance scenarios. Do not implement complete later features or silently mark them done. For example, use the existing task-opening routing for timer clicks, wire draft protection into current navigation, and do not implement a full new browser history system.

## 4. Execution process

### Step A — Inspect the code and verify UAT

- Read the two documents and repository instructions; inspect current implementation before writing code.
- Locate routes, task card/form, list views, administration/Access, directories, auth/permissions, Supabase schema and RLS/RPC policies, activity logs, attachments/Storage, timer/time models, existing date and duration controls, notifications, sprint/backlog and parent-progress rules.
- Establish the verified UAT boundary in Section 2 and list the actual tools/configuration used, without credentials.
- Create a matrix for all 16 requirements: current behavior, missing changes, actual relevant files/entities, migrations, dependencies, risk and proposed tests.
- Reuse the current design system, API patterns, table names, permission keys, server-side rules and test infrastructure. Do not invent a second architecture.

### Step B — Implement RB-055–RB-057: access and directories

1. **RB-055:** implement editable role-permission matrix and role creation, rename, deactivation/restoration. Only users with the actual Manage Roles permission can mutate roles. Assigned roles cannot be deleted or deactivated before reassignment. Protect the last effective active administrator and the last active role with Manage Roles in a transaction, including concurrent operations and related employee/role state changes. Changes apply immediately without re-login. Server/RLS/RPC permission decisions must reflect current permissions. Audit before/after details.
2. **RB-056:** hide inactive employees, roles and directory records by default. Add Show inactive and authorized Restore actions. All selectors exclude inactive new choices, including parent category, assignee, participants, departments and tags. Existing inactive references remain visible and marked inactive; new assignment of an inactive ID fails server-side. Do not block unrelated updates to records with historical inactive references.
3. **RB-057:** enable department create/rename/deactivate/restore and a 12-color palette with readable contrast. Use the existing Manage Directories permission per P-26. Reuse stable IDs and show matching colored chips in applicable list/card/filter locations. Audit changes.

### Step C — Implement RB-062–RB-064: task data and relationships

1. **RB-062:** safely migrate existing single department references to optional multi-department links. Preserve old non-null values, inactive historical references and unrelated employee–department relations. Add multiple participants as a separate field from assignee; support filtering and Relevant to me within access rules. Deduplicate links/rows, validate new assignments server-side and log activity. Connect participant-added events to existing handling; full RB-081 preferences are deferred.
2. **RB-063:** in the shared subtask creation process, copy parent departments and category when creating a child. Do not cascade later parent changes. Respect active-only rules and preserve old references. Support ordinary subtask creation now and preserve a compatible contract for later quick creation.
3. **RB-064:** add optional Planned for date, with optional time and proper date-only semantics. Use planned date for week placement when present, otherwise deadline; deadline alone controls sprint assignment and overdue status. A past planned date on an unfinished task appears yellow, not overdue. Support sorting and the applicable list column, without implementing the full later column-preference system.

### Step D — Implement RB-058–RB-061: task card

1. **RB-058:** all editable right-column card fields auto-save on valid completed change, without individual Save buttons. Show confirmed Saved state; on error display reason and restore last confirmed value. Protect rapid edits/out-of-order responses with field-specific patches or sequencing. Shared calendar/time picker supports 15-minute increments, 09:00, 12:00, 18:00, 23:59, manual entry and clearing according to backlog/deadline rules. Reuse in creation, planned date and existing applicable filters.
2. **RB-059:** estimated duration presets 15/30/45 min, 1/1.5/2/3/4/6/8 h and Other for custom hours/minutes. Default new tasks to 30 minutes at server and UI. Preserve old estimates and canonical time precision.
3. **RB-060:** remove the duplicate status on the right of the card header only. Keep the status chip under title and the right-column Status control, synchronized under current transition rules.
4. **RB-061:** display clickable sprint chip for each subtask in parent card. Allow valid sprint moves without opening the child. Backlog move requires confirmation and clears deadline only upon successful permitted move. In progress/In review/Paused must not move to Backlog. Recalculate parent progress immediately using RB-047.

### Step E — Implement RB-065–RB-068: text, files, duplication and drafts

1. **RB-065:** descriptions/comments support bold, italic, strikethrough, bulleted/numbered lists, links, headings, quotes, code blocks, toolbar, Ctrl/Cmd shortcuts and Markdown input rules. Reuse the existing editor. Validate and sanitize on the server; block unsafe HTML/URLs. Preserve historical descriptions and comments. Keep draft state on failed save.
2. **RB-066:** enforce the same 5 MB per-file limit at client and server/storage boundary, including actual byte-size and existing allowed file types. Preserve previously uploaded larger files. Support drag/drop, multiple simultaneous files, per-file progress/error, and clipboard screenshot insertion into card, description and comment. Preserve normal text paste and attachment access permissions.
3. **RB-067:** add Duplicate action in both list and card menus. Dialog allows copying description, checklist (all unchecked), deadline, planned date, assignee, participants, priority, category, departments, tags if already supported, estimate, attachments and subtasks. Attachments/subtasks checked by default (P-29); document other defaults. New editable name uses “(copy)” in app locale; same sprint/backlog; reset status to To do or Backlog. Do not copy comments, previous activity, spent time, time entries, timer sessions or recurring identity. Create new subtask IDs and preserve originals. Copy only authorized files and references; preserve safety with transaction/compensation and retries. Create new history event referencing original task. Do not implement a full tag feature if absent; document the dependency on RB-077.
4. **RB-068:** warn about unsaved text/form drafts on closing, outside click, Esc or navigation. Stay retains draft; confirm discards only the affected draft. Never show warning for ordinary completed autosave fields. Integrate with existing navigation without wholesale RB-082 implementation. Use browser-native unload protection where appropriate.

### Step F — Implement RB-069–RB-070: global timer and time tracking

1. **RB-069:** add a globally visible timer in the application header and the task card, showing elapsed duration and clickable task reference. Pause/resume/stop. Authoritative duration is derived from server timestamps, persists across reload/tab close/device login and excludes pause time. Enforce at most one open session per user including paused status. Starting another timer requires explicit confirmation to stop old and start new; cancellation changes nothing. Stop produces exactly one time entry even on retries; concurrent start requests cannot create duplicates. Warn after 10 running hours without automatically stopping. Do not implement RB-082 merely to open the task; reuse existing route mechanism.
2. **RB-070:** manual time entry accepts hours/minutes or “1h 30m”, default date today, optional comment. Show estimate, actual time, separate total including subtasks and list of time records with user/date/duration/source/comment. Own entries editable/deletable by owner; other entries only by authorized administrator. Validate positive duration, protect API/RLS access, preserve past data, avoid double counting, and audit mutations.

Use the actual dependencies and checkpoints in plan5.md. Preserve existing behavior beyond the batch scope. Reorder implementation only where technically necessary and document why.

## 5. Migration and security requirements

- Prefer additive schema changes and controlled many-to-many backfill. Examine current schema and use existing tables/functions when suitable.
- For every migration, identify the purpose, dependencies, UAT-only application, before/after integrity checks and rollback/recovery path. Apply only after the UAT target is confirmed.
- Protect role management, task updates, inactive reference assignment, timer state transitions, time records and attachment operations at the server/database boundary. Verify relevant RLS/RPC behavior with ordinary and administrator users, not only service-role access.
- Avoid exposing unauthorized data through joins, direct links, timer displays, filters or API errors.
- Preserve all historical IDs, descriptions, comments, attachments, time records and activity. Do not silently overwrite data.
- Use transactions, constraints and idempotent operations to protect concurrent updates and duplicate requests.
- Use existing activity logging and admin audit infrastructure. Log only successful real changes.
- If an existing implementation or business invariant conflicts with a requirement, apply explicitly documented replacements; otherwise report the ambiguity and do not guess.

## 6. Required verification before reporting completion

Run available lint, type checks, local build and appropriate unit/integration/UI tests in the existing project. Perform UAT verification using isolated test fixtures and the authorized environment only. Run relevant earlier-stage regression scenarios.

Check at least:

- Role permission changes without re-login, direct API authorization and concurrent last-administrator lockout attempts.
- Inactive employee/category hidden in default directory and selectors, existing historical reference remains visible, restore works, inactive assignment rejected server-side.
- New green department chip appears consistently; rename updates by ID.
- Two departments and three participants persist; correct filters and Relevant to me; old department references remain intact.
- Parent/subtask copying and later independent edits.
- Autosave success/error/rapid edits, shared calendar controls including 23:59 and clearing, 30-minute default/custom estimate and removal of only duplicate header status.
- Subtask sprint moves and backlog confirmation/restrictions; immediate parent progress.
- Planned date and deadline give correct week/sprint/overdue behavior, date-only and timezone boundaries.
- Rich formatting persists after refresh, legacy descriptions display correctly, unsafe content is rejected or sanitized server-side.
- 6 MB file rejected; exact 5 MB boundary tested consistently; multiple uploads, drag-and-drop, Ctrl/Cmd+V in card/description/comment; old large files remain accessible.
- Duplicated task options, new ID, correct title/status/sprint, checklist reset, subtasks/files when selected; no copied comments/history/time; source intact.
- Dirty comment/description/form closing, Esc, backdrop and navigation; Stay preserves input, no warning for saved autosave fields.
- Header timer on all pages, one-second display, pause/resume/stop, reload/cross-device restore, switch/cancel, 10-hour reminder, concurrency, no duplicate stopped time.
- Manual time 1h 30m plus timer time, edit/delete own records, unauthorized change of others denied, administrator scope, child total separately, no double count.
- Database migration pre/post counts, unique associations, orphan checks, historical record preservation and secure authorization policies.

For each check, record passed, failed, not run or blocked. If a necessary test depends on RB-071–RB-082 or requires a deployment not authorized by this prompt, state the deferred dependency and don't claim it passed.

## 7. Final handoff and stopping point

Provide a structured report with:

1. UAT target confirmation: exact project reference/URL and actual environment verification; whether UAT migrations/test writes were performed. Confirm no secrets disclosed and no production environment or production database modifications.
2. A 16-row requirement matrix (RB-055–RB-070): status, actual files changed, migration/policy effects, verification result and remaining limitation.
3. Actual changed files, SQL migrations, RPCs/RLS policies and briefly why each changed.
4. Migration execution status on UAT, before/after checks and recovery plan.
5. Actual test commands and results; failed/unexecuted tests with reasons.
6. Assumptions, problems, security/data risks and deferred dependencies (especially RB-071–RB-082).
7. Explicit confirmation that no Git commit/push/merge, application deployment, production migration or RB-029 release action was performed.

Implement the code and necessary UAT-only database changes, not merely a theoretical proposal. Stop after verifying and reporting the requested batch, **RB-055–RB-070**. Do not proceed to RB-071 or any later requirement without a new instruction and review. If UAT access is blocked, do not bypass the restriction; complete safe local work if possible and clearly report unverified database-dependent parts.
