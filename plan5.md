# Work Module — Stage 5 Implementation Plan

**Scope:** RB-055–RB-082 (28 requirements covering 33 requested changes), decisions U-054–U-066, and questions P-26–P-33. The identifiers RB, U and P correspond to the original Ukrainian identifiers РБ, У and П in the specification.

**Primary specification:** `/Users/nazarii/Desktop/Zagotowki/task5.pdf`

**Implementation plan:** `/Users/nazarii/Desktop/Zagotowki/plan5.md`

**Purpose:** An implementation and verification plan for Claude Code, OpenAI Codex or a developer working in the existing repository. The deliverable is working code, safe migrations, UAT verification evidence and a handoff for independent code review.

**Status:** Not started. No requirement or test is marked complete.

---

## 0. Scope, mandatory environment restrictions and working rules

### 0.1. Authorized environment — UAT only

The only remote Supabase database authorized for this implementation and all initial database changes is:

```dotenv
VITE_SUPABASE_URL=https://meuzkduxttjcuiynsnaa.supabase.co
```

Project reference: `meuzkduxttjcuiynsnaa`.

- [ ] Before any remote read or write required by this work, resolve the effective runtime environment and confirm the exact Supabase project reference and URL. Verify the target independently for the frontend, server, CLI, database connection, migrations, Edge Functions, Storage and test runners where applicable.
- [ ] Use UAT-specific authorized credentials already available through the project's secure configuration. Never reuse production credentials, expose secrets, invent credentials, commit secrets or modify production environment files.
- [ ] If the target cannot be proven to be UAT, a connection points to any other project, or required UAT credentials are missing, stop the affected operation and report the blocker. Do not silently fall back to another environment.
- [ ] Prepare additive, reversible migrations where feasible. Inspect the UAT schema and dependencies first, dry-run or rehearse against an authorized local test copy, verify a recovery route, and apply migrations only to the confirmed UAT database. Review risky operations before running them.
- [ ] Verify row counts, relationship integrity, permissions, migration repeatability and preserved historical records on UAT. Use synthetic or explicitly authorized test fixtures; avoid exposing or using real personal data unnecessarily.
- [ ] Database schema changes, data backfills, test mutations, Storage operations and background jobs must stay within the confirmed UAT project. Ensure background triggers and integrations cannot affect production or send unintended real-world notifications.
- [ ] Do not deploy to production or another staging project, apply production migrations, alter production data, run production smoke tests, change production configuration, or carry out RB-029 release actions. A production rollout requires separate approval after review and UAT acceptance.
- [ ] Do not change Git state: no commits, push, merge, rebase, reset or PR creation. Do not conduct a Git-history audit (blame, branches, release comparisons). Inspect the working code and project documentation only.
- [ ] Do not change CI/CD or infrastructure unless separately requested. Local application checks connected solely to UAT are allowed. No application deployment is requested.

### 0.2. Implementation principles

- Extend the existing Work module, reusing its components, data models, APIs, routes, authentication and design conventions. Do not create a parallel application or duplicate existing functionality.
- Implement RB-055–RB-082 and the agreed decisions U-054–U-066. Apply the documented defaults for unresolved P-26–P-33 unless the owner explicitly directs otherwise.
- Retain the behavior and invariants of RB-001–RB-054 / U-001–U-053 except where Stage 5 expressly replaces them.
- Enforce access permissions and business rules at the server/database boundary, including relevant Supabase RLS policies and RPCs. Client-side checks alone do not authorize a mutation or a read.
- Log every successful new operation in the existing task activity history or administrator audit log. Include actor, timestamp, entity and meaningful before/after details. Avoid duplicate logs on retries.
- Preserve existing records, IDs, historical references, comments, attachments and activity. No unnecessary physical deletion or destructive migrations.
- Inspect the repository before choosing physical file names, table names, permission keys, APIs, libraries or migration strategy. Logical names in this plan are illustrative, not mandated renames.
- Where the requirements do not determine a business decision, preserve existing behavior. If no safe established answer exists, document the ambiguity, isolate that part and continue independent work. Do not implement speculative business rules.
- Add or update unit, integration and UI tests using the repository's existing tooling. Do not declare a requirement complete without actual verification. Report unexecuted tests and reasons.
- After each implementation package, report requirements, actual changed files, migration effects, UAT verification evidence, remaining risks and next steps.

### 0.3. Changes to previously approved behavior

| Previous behavior | New Stage 5 behavior | Requirement |
|---|---|---|
| Recurring instances generated within one month; a single unfinished monthly/less-frequent occurrence | Current sprint plus three subsequent sprints; remove the old unfinished-instance limit | RB-080 / U-063 |
| Status to the right of the task-card header | Remove this duplicate; retain status under the title and in the right column | RB-060 |
| One department per task | Multiple departments, optional | RB-062 / U-057 |
| View/filter preferences retained only for a session | Server-side per-user preferences across sessions and devices | RB-076 / U-062 |
| Weekly grouping by deadline only | Planned date first, deadline as fallback | RB-064 / U-059 |
| Attachments up to 20 MB | New uploads up to 5 MB; preserve existing larger files | RB-066 / U-061 |
| Save buttons for right-column card fields | Automatic saving | RB-058 / U-056 |

### 0.4. Agreed decisions and question defaults

| Decision | Implementation |
|---|---|
| U-054 | Only authorized role managers may edit roles; never lock out the last effective administrator. |
| U-055 | Selectors contain only active records; inactive historical references remain visible, marked inactive. Directory lists hide inactive records by default. |
| U-056 | Right-column card fields save automatically. |
| U-057 | Multiple departments and participants per task. |
| U-058 | New subtasks copy the parent's departments and category, then remain independent. |
| U-059 | Planned date determines the week; deadline determines sprint and overdue state. |
| U-060 | One open timer per user; pause, stop and manual time entry. |
| U-061 | New attachment limit: 5 MB per file. |
| U-062 | Persist filters, sorting, columns and view across sessions; allow resetting to defaults. |
| U-063 | Generate recurring tasks for current plus three future sprints. |
| U-064 | Per-event notification modes: normal, background, off. |
| U-065 | Addressable pages and opened tasks; step-by-step browser history. |
| U-066 | Duplicate name suffix “(copy)”; reset status; do not copy comments, history or spent time. |

| Question | Default unless explicitly overridden |
|---|---|
| P-26 | Department management uses the existing Manage Directories permission, granted to Administrator by default. |
| P-27 | Planned date takes precedence when grouping tasks into a week. |
| P-28 | Quick-created task defaults to the author as assignee. |
| P-29 | Subtasks and attachments selected by default in duplication options. |
| P-30 | Background notification appears only in the notification center, without a badge increment or toast. |
| P-31 | Remove the single-unfinished-instance restriction for monthly and quarterly/less frequent recurrence. |
| P-32 | Warn when a running timer exceeds 10 hours; do not stop it automatically. |
| P-33 | Department managers see only their actual subordinates in Team. |

---

## 1. Implementation order and checkpoints

| Package | Deliverable | Requirements | Dependencies |
|---|---|---|---|
| A | Repository discovery, contracts, UAT verification and migration preparation | All | — |
| B | Active records, roles, departments | 055, 056, 057 | A |
| C | Task data: departments, participants, inheritance, planned date, tags | 062, 063, 064, 077 | B |
| D | Card: autosave, date/time, estimate, status, subtask sprint | 058, 059, 060, 061 | C |
| E | Text editor, attachments, draft protection | 065, 066, 068 | D |
| F | Navigation and direct task links | 075, 082 | E |
| G | Timer and time entries | 069, 070 | D, F |
| H | List preferences, columns, inline/quick/bulk actions and duplication | 071, 072, 073, 074, 076, 067 | C–G |
| I | Summaries and Team management view | 078, 079 | B, C, G, H |
| J | Recurring generation and notifications | 080, 081 | B, C, G, H |
| K | Integration, UAT regression and handoff | All | B–J |

Packages describe technical dependencies, not separate releases. Implement shared authorization and validation early. For a limited batch, complete only requirements explicitly authorized by the batch prompt; do not implement later requirements wholesale merely because they appear in this full plan. Where necessary, create minimal compatible integration points and document deferred work.

**Checkpoint before advancing:** data compatibility validated; server invariants and permission checks implemented; relevant UI and negative tests completed; UAT is confirmed for every database operation; blockers and deferred dependencies explicitly listed.

---

## 2. Package A — Discovery and preparation (no Git audit)

### A1. Discover the system

- [ ] Read AGENTS.md, README, architecture notes and the current and earlier requirements available in the repository.
- [ ] Locate Active Sprint, Task Planning, Recurring Tasks, Backlog, administration, directories, profile, global header, task card, creation form, subtask tree, comments, attachments, activity, time tracking, lists and boards.
- [ ] Discover existing schema, types, API calls, migrations, RLS/RPC policies, role/permission keys, departments, categories, tags, users, sprint data, recurring templates, notification models and server time source.
- [ ] Locate existing rules for status transitions, backlog/deadline/sprint consistency, parent progress, overdue calculation and filters. Find referenced RB-013, 014, 024, 025, 030, 032–034, 042, 046, 047, 050, 051 and U-013 implementations.
- [ ] Inspect routing, query parameters, authentication redirects, client caching, state invalidation, list preferences and background jobs.
- [ ] Locate the test, lint, type-checking, build, migration and fixture workflows.
- [ ] Confirm the UAT project and effective service endpoints using Section 0.1.
- [ ] Build a technical matrix: requirement → current behavior → needed change → actual files/tables/policies → dependencies → migration/test risks. Record what already exists and reuse it.

### A2. Shared operations and consistency

- [ ] Reuse a single authorized server operation for each create/update/status transition/sprint move/duplicate regardless of entry point: card, list, recursive operations, bulk actions or recurrence engine.
- [ ] Centralize validation: permissions, active-record references, status, sprint, backlog, deadline, dates, duration and progress.
- [ ] Return authoritative server state and structured errors (permission denial, inactive ID, validation failure, conflict, failed upload).
- [ ] Update card, row, parent progress, counts and summaries via the existing cache/invalidation or event mechanism.
- [ ] Record real successful mutations in existing activity logs. For system-generated events, use the existing system actor.
- [ ] Avoid lost updates, duplicate mutations and race conditions using the project's transactions, unique constraints, conditional updates and locking mechanisms. Do not overwrite unrelated fields with stale data.

### A3. Logical data contracts

Adapt to actual repository names. Add only missing capabilities.

| Entity | Contract |
|---|---|
| Roles / permissions | Stable IDs, active state, role-permission associations, employee assignments; prevent administrator lockout. |
| Department | Stable ID, name, active state, palette color token. |
| Task | Existing status/sprint/deadline; nullable planned date with optional time; estimate in canonical units, ideally integer minutes if compatible. |
| Task departments | Unique task–department associations; optional many-to-many; preserve old values. |
| Participants | Unique task–employee associations, independent of assignee. |
| Tags | Stable ID, name, color, active state; unique task–tag associations. |
| Rich text | Controlled format with safe server validation and backward-compatible rendering. |
| Attachments | Existing metadata, references and access model; new files limited to 5 MB. |
| Timer session | User, task, state, server timestamps, accumulated elapsed time; at most one open session per user. |
| Time entry | Task, author, date, duration, source, optional comment; unique session reference for timer entries. |
| List preferences | Per-user/per-page key, structured versioned preference data. |
| Notifications | Per-user/per-event delivery mode; use existing notification delivery model. |
| Recurring occurrence | Template ID + stable unique occurrence identity; preserve modified and completed occurrences. |

### A4. Migration discipline

- [ ] Use additive schema changes first, then backfill, validation, transition of application code and only safe cleanup.
- [ ] Rehearse on an authorized local test copy if available. Inspect UAT current state, determine migration order and recovery strategy, then apply only to verified UAT.
- [ ] Backfill each existing non-null department reference into one association; null means no departments. Preserve employee–department relations and inactive historical references.
- [ ] Preserve IDs, descriptions, comments, historical records, large attachments, prior time and recurring occurrences. Do not silently drop old columns or data.
- [ ] Use unique constraints, foreign keys, indexes and RLS appropriate to the existing model, including organization/tenant scope when applicable.
- [ ] Check counts, orphan/duplicate links, permission behavior and idempotency before and after each migration. Document rollback or forward-recovery constraints.
- [ ] If fixtures are needed, use isolated UAT test users/tasks and clean up only those known synthetic records under the project's established policy.

---

## 3. Package B — Administration and directories

### B1. RB-055 — Editable role permissions (U-054)

- [ ] Inventory current roles, permission matrix, authorization checks and admin auditing. Reuse existing permission keys.
- [ ] Implement server read/update of role permissions; create, rename, deactivate and restore roles using the existing role policy.
- [ ] Require the actual Manage Roles permission for all mutations. Enforce valid names, IDs, permission keys and organization scope.
- [ ] Never delete assigned roles; require reassignment before deactivation. Historical references remain intact.
- [ ] Transactionally prevent removal of the last active Manage Roles role or last effective active administrator. Protect the current user if they are the only administrator. Cover permission removal, role deactivation, employee reassignment and deactivation; concurrent operations must not bypass the guard.
- [ ] Changes take effect immediately without re-login. Refresh frontend permission state and enforce current authoritative permissions on each protected server/database operation; do not rely on stale JWT claims alone.
- [ ] Audit actor, time, role ID, added/removed permission keys, rename and active-state changes.
- [ ] Render the editable role × permission matrix in Access, grouped by the existing functional permissions. Include create/rename/deactivate/restore controls, read-only states, validation, confirmed-state updates and failure rollback.

**Acceptance:** permission changes affect an already signed-in user; unauthorized direct API calls fail; sole administrator and concurrent lockout attempts fail; assigned role cannot be deactivated before reassignment; administrator log proves each change.

### B2. RB-056 — Active records by default (U-055)

- [ ] Inventory all directories and selectors across the system: employees, roles, departments, categories, parent categories, tags, assignees and participants.
- [ ] Use existing active flags. Default directory/employee queries to active records; expose an authorized include-inactive option for administration.
- [ ] Add a default-off Show inactive toggle; display inactive records in a muted state with an inactive label and authorized Restore action.
- [ ] New selector/search/autocomplete results include active values only. Validate new assignments server-side even if an inactive ID is manually submitted.
- [ ] Load existing inactive references separately and display “(inactive)”; allow removal or replacement. Do not erase existing relationships or block unrelated field edits solely because a historical reference is inactive.
- [ ] Preserve category hierarchy/cycle safeguards and update caches on deactivation/restoration. Audit each change.

**Acceptance:** inactive employee or category absent from normal lists, parent-category picker and new assignments; old task reference remains visible; show/restore works; validate all relevant entry points again after later packages.

### B3. RB-057 — Department directory and colors (P-26)

- [ ] Reuse the department entity. Add a palette of 12 subdued colors with readable contrast in supported themes.
- [ ] Implement authorized creation, rename, color assignment, deactivation and restoration using Manage Directories by default (P-26).
- [ ] Validate names, palette tokens, active status, ownership and permission server-side.
- [ ] Use stable IDs so renaming or recoloring is reflected everywhere without replacing references.
- [ ] Reuse a common department chip in lists, filters, task cards and forms; mark existing inactive departments and support the multiple-department model.
- [ ] Record administrative activity.

**Acceptance:** create a green Marketing department; chip appearance matches in card/list/filter; rename propagates by ID; unauthorized mutation denied.

---

## 4. Package C — Task data and multi-value relationships

### C1. RB-062 — Multiple departments and participants (U-057)

- [ ] Migrate one department per task to unique many-to-many associations without losing existing non-null or inactive references. Keep old employee-department relations separate.
- [ ] Extend create/read/patch contracts and list/subtask DTOs with arrays of IDs and chip metadata. Provide a compatible transition from the old API where necessary; never silently truncate arrays to one value.
- [ ] Validate task permissions and newly assigned active records. Deduplicate IDs; departments are optional and an empty array is valid.
- [ ] Update relationships atomically with related mutations; a patch of an unrelated property must not clear departments or participants.
- [ ] Add searchable multi-selects for departments (colored chips) and participants (employees) in create forms and card fields. Preserve the separate assignee field.
- [ ] Extend Relevant to me to include participation, without bypassing task visibility permissions. Update department/participant filters per RB-033; prevent duplicated list rows or aggregates from joins.
- [ ] Record added/removed associations in activity. Emit a compatible participant-added event for existing notification handling; full RB-081 delivery preferences are a later requirement.
- [ ] Integrate with inline/quick/bulk and duplicate flows when those packages are authorized.

**Acceptance:** two departments and three participants persist; participant sees an authorized task in Relevant to me; multi-filter results are unique; legacy data is unchanged.

### C2. RB-063 — Parent field inheritance (U-058)

- [ ] In the shared subtask creation operation, read the current authorized parent and copy its department IDs and category by default. Support ordinary form creation and later quick creation.
- [ ] The user may modify inherited values during or after creation; later parent edits must not change previously created subtasks.
- [ ] Do not inherit tags or participants unless existing earlier requirements explicitly require another field.
- [ ] Preserve U-055: inactive parent references must not become new assignments. Where necessary, skip inactive values with an explicit explanation or request replacement; document the final policy for review while preserving the original parent.
- [ ] Update parent activity/progress using existing rules.

**Acceptance:** new subtask copies active departments and category, no tags; subsequent parent changes do not cascade.

### C3. RB-064 — Planned execution date (U-059, P-27)

- [ ] Add a nullable Planned for field; support date-only and date plus optional time as distinct values, using the established business timezone.
- [ ] Wire the field into task create/read/update, card, task list column and sorting; use the shared calendar/time picker. Connect inline, filters and duplication where applicable.
- [ ] In weekly views, use planned date if present, otherwise deadline. If both are missing, retain existing unscheduled behavior; do not invent a date.
- [ ] Deadline remains the only source of overdue status and sprint assignment (RB-046/050). Planned date never moves a task into another sprint.
- [ ] Past planned date on an unfinished task appears yellow, with a meaningful accessible label, not as overdue. A date-only value expires at the end of its calendar day.
- [ ] Sort by actual date, with deterministic null ordering and stable tie-breaks. Update backend queries and summaries, not only a client filter.

**Acceptance:** deadline January 15 with a planned Thursday appears in the planned week, remains in January sprint and is not overdue solely due to planned date. Clearing planned date restores fallback; date-only, timezone and week/month boundaries tested.

### C4. RB-077 — Tags (later batch unless authorized)

- [ ] Reuse or create the tag directory: stable ID, name, color, active state; unique task–tag links and normalized names using project conventions.
- [ ] Search active tags and create from text + Enter under an appropriate server permission. Do not grant admin directory mutation rights implicitly.
- [ ] Implement administrator rename, color change, merge, deactivate and restore. Merge transactionally: move source links to active target, remove duplicate pairs and preserve history; reconcile templates and preferences without data loss.
- [ ] Add multi-select chips, list column and inline editing. Filter multiple tags by OR by default, with an AND/all selected option.
- [ ] Sort by the alphabetically first tag, tasks without tags last; stable ordering without join multiplication.
- [ ] Copy selected tags on duplication; never inherit tags on subtask creation. Integrate U-055 and activity logging.

**Acceptance:** create/select/merge/inactivate tags; OR and AND filtering; deterministic tag sorting; no duplicate rows; authorized operations only.

---

## 5. Package D — Task card, autosave and planning controls

### D1. RB-058 — Autosave, calendar and deadline time (U-056)

- [ ] Remove Save buttons beside deadline and estimate; all editable right-column task fields auto-save after a valid committed change (selection, date selection or field blur).
- [ ] Use field-specific server patches and shared authorization/validation. Avoid sending stale full objects. Handle rapid changes and out-of-order responses with per-field mutation sequencing or equivalent.
- [ ] On success show a brief Saved indication only after confirmation, update cache and activity. On failure show an inline reason, restore the last confirmed value without overwriting newer successful edits.
- [ ] Reuse/build one date-time picker: calendar, 15-minute time increments, shortcuts 09:00 / 12:00 / 18:00 / 23:59, manual entry and clearing where permitted.
- [ ] Use the same control for date-time input in creation, card, planned date and relevant filters. Respect date-only behavior for planned date and existing timezone conventions.
- [ ] Preserve backlog, deadline, sprint, status and permission rules. A pending autosave is not an explicit text draft; ensure pending/error state is handled without data loss.

**Acceptance:** no Save buttons on right-column fields; date and time save immediately; clear, manual entry, quick times, validation, permission failure, response races and rollback tested.

### D2. RB-059 — Estimated time in hours and minutes

- [ ] Use one duration picker with 15, 30, 45 minutes; 1, 1.5, 2, 3, 4, 6, 8 hours; and Other for arbitrary hours/minutes.
- [ ] Reuse canonical duration units and parser/formatter; use integer minutes if compatible. Validate negative, invalid, overflow and out-of-range values consistently.
- [ ] For new tasks set the server and form default to 30 minutes. Existing estimates remain unchanged.
- [ ] Display values below 60 minutes in minutes; 60+ in hours and remaining minutes (for example 2 h 30 min). Reuse formatter in lists, time tracking and summaries.
- [ ] Integrate autosave in card and later inline controls.

**Acceptance:** presets, default 30 minutes, custom 2 h 30 min persists as correct duration and renders consistently.

### D3. RB-060 — Remove duplicate header status

- [ ] Remove only the status next to the timer on the right of the card header.
- [ ] Keep the status chip under the title and right-column Status control, synchronized through one validated operation.
- [ ] Preserve timer and actions menu placement.

**Acceptance:** duplicate absent; both remaining status controls work and obey transition rules.

### D4. RB-061 — Change subtask sprint from parent card

- [ ] Display a sprint chip (or Backlog) per subtask; use a shared sprint picker.
- [ ] Show allowed sprints and Backlog according to RB-042/046, state and permissions.
- [ ] Update the subtask by its ID via the existing sprint-move operation, not the parent.
- [ ] Moving to Backlog requires confirmation and clears deadline only on successful authorized move. In progress / In review / Paused cannot move to Backlog; cancellation changes nothing.
- [ ] Preserve existing status/deadline/sprint rules; atomically update and refresh parent progress per RB-047.
- [ ] Record activity and surface server errors with confirmed values.

**Acceptance:** change child sprint without opening its card; parent progress immediately refreshed; forbidden move and cancel unchanged.

---

## 6. Package E — Rich text, attachments and draft protection

### E1. RB-065 — Rich text descriptions and comments

- [ ] Reuse the project's editor and format, supporting bold, italic, strikethrough, bulleted/numbered lists, links, headings, quotes and code blocks.
- [ ] Add toolbar controls, standard Ctrl/Cmd shortcuts and Markdown input rules (** , - , 1. and supported formats).
- [ ] Choose a backward-compatible persisted document format. Preserve old plaintext, line breaks and legacy content without double escaping or interpreting arbitrary old text as HTML.
- [ ] Validate document structure and sanitize content on the server with an allowlist of supported elements, attributes and protocols. Block scripts, event handlers, unsafe URLs and embedded frames.
- [ ] Use a common safe renderer for descriptions, comments and previews; sanitize pasted content. Do not rely solely on browser sanitization.
- [ ] Keep text draft/save behavior independent of field autosave. Preserve drafts on error; clear dirty state only after success.
- [ ] Integrate screenshot uploads with the shared attachment service using controlled references rather than arbitrary external URLs/base64, unless existing safe storage format requires otherwise.
- [ ] Record activity and reuse comment event handling.

**Acceptance:** all formats and shortcuts work after reload; old text is intact; unsafe direct payload is rejected or safely sanitized; failed save retains draft.

### E2. RB-066 — 5 MB attachment limit, drag-and-drop and paste (U-061)

- [ ] Define a single 5 MB byte limit consistent with the project and apply it per new file at UI and server/storage upload boundaries. Validate actual size, file type and existing allowlist, name safety and task permission.
- [ ] Preserve existing files larger than 5 MB and their authorized downloads. Do not classify safe internal attachment duplication as a new user upload.
- [ ] Display “up to 5 MB” near upload control. Support multiple files, drag-and-drop with highlighted attachment area, and clipboard screenshot paste in card, description and comment.
- [ ] Intercept supported file/image clipboard items only; preserve normal text paste and prevent duplicate uploads from bubbling.
- [ ] Display per-file queue/progress/success/error/retry. One rejected file does not prevent other valid files uploading.
- [ ] Preserve association of pasted screenshot with the intended description/comment. Follow existing draft upload lifecycle and clean only genuinely orphaned authorized test objects.
- [ ] Enforce upload/download/delete permissions and audit successful changes. Never weaken file type or access restrictions.

**Acceptance:** a 6 MB file fails with explanation; exact limit tested; multi-file transfer, drag/drop, screenshot paste in all three contexts; legacy larger file remains accessible.

### E3. RB-068 — Unsaved-change confirmation

- [ ] Implement a common dirty-state model for description editing, comment drafts and task creation fields. Compare against initial/last saved content; failed save retains user data.
- [ ] Guard card/form close, X, backdrop, Esc, internal navigation and browser history where supported.
- [ ] Show “There are unsaved changes. Close without saving?” with Stay / Close equivalents using existing app locale. Stay retains draft and cancels original action; Close discards only affected draft and performs action once.
- [ ] Use browser beforeunload only while genuinely dirty; accept browser-native wording.
- [ ] Do not warn for already saved fields, unchanged forms or regular autosave fields. Avoid duplicated dialogs from nested modals.
- [ ] Provide the integration contract for RB-082 without implementing the full later navigation requirement in a limited batch.

**Acceptance:** every close path tested with/without dirty text; Stay retains input; confirm discards draft; save clears guard; autosaved field alone does not trigger it.

---

## 7. Package F — URL, history and deep links

### F1. RB-082 — Back/Forward and route restoration (U-065)

- [ ] Use the existing router for canonical page and task URLs (route segment or task query parameter). URL is the source of truth for opened page/task, including overlay cards.
- [ ] Page/task/subtask navigation pushes a distinct history entry; filter and sort changes replace the current URL without adding history steps.
- [ ] Preserve filter state, mode, expanded groups and scroll position per history entry. Preferences are persisted separately under RB-076.
- [ ] Back from a task closes/returns to the previous list or card with restored state; Forward reopens. Direct URL without a prior internal page has a safe explicit close destination.
- [ ] F5 restores the same page/task. Guests authenticate and are redirected to the validated internal destination, without open redirects.
- [ ] Denied, deleted or nonexistent tasks show a clear safe message, not protected data.
- [ ] Integrate E3 with router blockers and Back/Forward. Stay must restore the intended history position; confirm performs the intended transition.
- [ ] Restoration priority: explicit URL → history entry → personal page preferences → defaults. Avoid duplicate history entries on rendering.
- [ ] Verify navigation from timer, list, notification, parent/child, Team and direct links.

**Acceptance:** Active Sprint → #226 → #228 → Task Planning can be reversed and replayed one step at a time; filters do not add steps; refresh, login redirect, permissions, scroll and dirty guard work.

### F2. RB-075 — Copy task link

- [ ] Centralize a canonical task URL and add Copy link in card and list action menus.
- [ ] Show copied confirmation only after clipboard success, or offer a manually copyable URL on failure.
- [ ] Do not include credentials, tokens or private filter data in links. Enforce authorization on opening.
- [ ] Test new tab, unauthenticated/login flow, missing task and no-access scenarios.

**Acceptance:** link opens the correct task, permission denial is clear, clipboard errors handled.

---

## 8. Package G — Timer and time tracking

### G1. RB-069 — One active timer per user (U-060, P-32)

| State | Actions | Result |
|---|---|---|
| No open session | Start | Running, server timestamp |
| Running | Pause, Stop, confirmed Switch | Paused or Closed; switch starts a new session |
| Paused | Resume, Stop, confirmed Switch | Running or Closed; paused duration excluded |
| Closed | None | Final session and one corresponding time entry |

- [ ] Reuse existing timer/time data; preserve prior time records. Store user/task IDs, state, accumulated elapsed time and authoritative server timestamps. Client ticker is display only.
- [ ] Enforce at most one open session per user, including paused sessions, with a database/transaction invariant against concurrent devices.
- [ ] Provide authorized get current/start/pause/resume/stop/switch operations; check task access, session ownership and state transitions.
- [ ] Pause accumulates time up to serverNow; resume begins a new running interval. Stop atomically closes and creates exactly one time entry, with idempotent retry handling.
- [ ] Starting on a different task returns an explicit conflict and current timer. Show “Timer is running on #226 (00:42:10). Stop it and start here?” with Stop and start / Cancel. On confirmation, atomically close old session and start new one; if start fails, do not lose the old session.
- [ ] Running elapsed over 10 hours triggers a reminder, not automatic stop or time deduction.
- [ ] Handle task completion/deletion, user deactivation and loss of access according to existing policy; do not expose unauthorized task titles. Document unresolved safe closure behavior.
- [ ] Add global header timer visible throughout the app: “00:12:34 · #226 Task title”; click opens the accessible task. Use the same session state in the task card with Pause/Resume/Stop controls.
- [ ] Restore on login, refresh, re-entry and another device. Derive a one-second UI display from server timestamps and elapsed offset, synchronize on focus/visibility change and server mutation; do not query the server every second.
- [ ] Use existing realtime/polling/invalidation for cross-device changes. Audit actual timer actions, not ticks.

**Acceptance:** global live timer, pause/resume/stop; refresh and cross-device persistence; confirmed switch records previous time; cancel unchanged; concurrent starts and repeated stop create no duplicates; paused time excluded; >10-hour warning.

### G2. RB-070 — Manual time entries

- [ ] Unify timer and manual entries: task, user, work date, duration in canonical units, source, optional comment and unique timer session link.
- [ ] Preserve existing actual-time records; avoid counting a legacy aggregate and corresponding entries twice.
- [ ] Implement authorized read/create/edit/delete. Users edit/delete their own entries; administrator may edit/delete others within authorized object scope. Validate positive duration and safe comments.
- [ ] Support hours/minutes and “1h 30m” input, default date today in application timezone, optional comment.
- [ ] Calculate own task actual as the sum of confirmed entries; show estimate separately and total including subtasks separately. Avoid multiplying through joins or summing child totals twice.
- [ ] Time tracking block: estimated/actual/total with subtasks; entries list with user, date, duration, source and comment; Add time, edit, delete with confirmation.
- [ ] Refresh card, parent totals, lists, and later summaries/Team. Audit creation and before/after edits/deletion. Editing a timer entry does not reopen session.
- [ ] On mutation error retain confirmed state.

**Acceptance:** manual 1h 30m plus stopped timer sums correctly; invalid/negative duration rejected; own edit/delete succeeds; foreign entry denied except authorized administrator; child time separate.

---

## 9. Package H — Lists, preferences, quick/bulk actions and duplication

Apply to Active Sprint, Task Planning, Recurring Tasks, Backlog and other applicable lists. Respect the distinct model/permissions of recurrence templates; do not treat a template ID as a task.

### H1. RB-076 — Cross-session personal view preferences (U-062)

- [ ] Persist per-user/per-page filters, sort, display mode, visible/order of columns, list/board, month/week, collapsed groups and summary state server-side.
- [ ] Use versioned, validated defaults and stable page keys. Authorize only the current user's preference operations.
- [ ] Load preferences before initializing default queries; do not overwrite server values with startup defaults. Save after meaningful changes with debounce/patch semantics and avoid cross-device lost updates.
- [ ] Maintain separation between persistent preferences and URL/history state (F1). Invalid, inactive or unauthorized saved IDs must never grant access.
- [ ] Reset to defaults affects only current page. Indicator shows normalized filters/view differ from default.
- [ ] On failed save, explain that current view is not persisted; retain runtime state and allow retry.

**Acceptance:** independent users/pages, login and cross-device persistence, reset, indicator, invalid IDs and version compatibility.

### H2. RB-071 — Select and order visible columns

- [ ] Create/reuse a column registry with visibility, ordering, rendering, sorting and access constraints.
- [ ] Expose Status, Priority, Assignee, Participants, Departments, Category, Tags, Sprint, Progress, Deadline, Planned for, Estimated time, Actual time, Author and Created. Name always visible.
- [ ] Checkbox show/hide, drag reorder, accessible alternative if practical; Standard set resets columns only.
- [ ] Persist by user/page via H1. Fetch required data efficiently and do not expose forbidden fields. Maintain usable scrolling and stable row selection.

**Acceptance:** all 15 optional columns, mandatory Name, reorder/hide, default restoration and independent page persistence.

### H3. RB-072 — Inline editing

- [ ] Extend existing inline status editing to priority, assignee, participants, departments, category, tags, deadline, planned date, estimate and sprint.
- [ ] Reuse card editors, validators and mutations. Do not make read-only cells interactive. Editor click must not open the entire row.
- [ ] Commit after valid selection, cancel without mutation, handle permission/validation failure with rollback and meaningful error.
- [ ] Enforce U-055 and backlog/status/deadline/sprint restrictions server-side; update groups, filters, parent progress, activity and aggregates.

**Acceptance:** all fields editable where authorized; read-only and direct API denial; backlog/active-record constraints; no duplicate mutations.

### H4. RB-073 — Quick task creation (P-28)

- [ ] Add + Add task beneath each allowed sprint, backlog and parent task. Click opens inline title with focus; Enter creates once; Esc cancels; keep next input ready after success.
- [ ] Server defaults: group sprint, To do, author as assignee, Medium priority, 30-minute estimate, no deadline; Backlog group uses Backlog status and no deadline.
- [ ] Optional assignee, deadline and priority controls near title. Preserve group/deadline consistency and shared validation.
- [ ] For subtasks pass parent ID and inherit fields under C2. Validate permissions, nonempty trimmed title and hierarchy.
- [ ] Preserve input on error, guard duplicate Enter, report actual server response and refresh list/activity.

**Acceptance:** February sprint, backlog and parent creation; defaults; repeated creation, Enter/Esc, errors, duplicate request and unauthorized user.

### H5. RB-067 — Duplicate task (U-066, P-29)

- [ ] Add Duplicate in card/list menus. Dialog allows copying description, checklist, deadline, planned date, assignee, participants, priority, category, departments, tags, estimate, attachments and subtasks. Attachments and subtasks checked by default. Preserve/document other checkbox defaults.
- [ ] Default editable name “Original title (copy)”, same sprint or backlog, To do status (Backlog in backlog). Reset all copied checklist items to incomplete.
- [ ] Do not copy comments, activity history, actual time, time entries, timer sessions or recurring occurrence identity.
- [ ] Check source read and destination create permissions; create new IDs and child relationships without reparenting originals. Preserve legitimate hierarchy and order.
- [ ] Apply deadline/backlog rules and active-reference validation. Handle inactive source fields consistently with subtask inheritance.
- [ ] Copy only accessible selected attachments using authorized storage/reference mechanism; independent metadata/reference lifecycle, no unauthorized comment or private content.
- [ ] Make clone transactional where feasible, with compensation for storage failures and idempotent retries. Original unaffected.
- [ ] New activity: “Created as a copy of #226” (actual source ID). Return new task ID and update list.

**Acceptance:** correct name/sprint/status, selected values, subtasks, unchecked checklist; no comments/history/time; source unchanged; attachments safe; backlog and denied access tested.

### H6. RB-074 — Bulk operations

- [ ] Select stable task IDs via checkboxes. Show selection count and clear selection. Avoid acting on hidden IDs without clear indication.
- [ ] Bottom bar: Status, Priority, Assignee, Participants, Departments, Tags, Sprint, Deadline, Duplicate, Delete.
- [ ] For multi-value fields clearly specify replace/add/remove semantics; do not silently erase values.
- [ ] Validate every task independently through shared server operations. Confirm destructive actions and backlog deadline clearing. Respect existing deletion/subtask policy.
- [ ] Partial success: return per-task results and safe reason; e.g., “Changed 4 of 5. Skipped #111: unfinished subtasks.” Do not roll back unrelated successful tasks.
- [ ] Log each successful mutation and refresh lists, card, progress and summaries. Handle parent/child simultaneous selection without duplicate processing.
- [ ] Batch sufficiently large selections according to existing limits; retain failed selections for retry where useful.

**Acceptance:** mixed-permission/status test with four successes and one skipped reason; audit per success; confirm/cancel; duplication reused.

---

## 10. Package I — Summaries and Team

### I1. RB-078 — Summary dashboard

- [ ] Use the same authorized filtered dataset as Active Sprint and Task Planning, across the full filtered result rather than the visible page.
- [ ] Aggregate count by status, overdue, sprint/week completion percentage, total estimate, total actual and unassigned tasks.
- [ ] Reuse existing completion denominator/formula; where absent, document a proposed completed/eligible-total calculation and confirm before finalizing. Prevent double counting due to associations/time joins or parent totals.
- [ ] Panel collapsed by default; Show summary control and persisted state via H1. Clicking meaningful metric counts applies the corresponding filter; do not fabricate ambiguous time/percentage filters.
- [ ] Recalculate on filter and task/time changes; accurate loading/empty/error states. No exposure of inaccessible task totals.

**Acceptance:** collapsed by default, persisted state, figures equal authorized list, working overdue/status/unassigned filters, zero-state and multi-join checks.

### I2. RB-079 — Team for managers (P-33)

- [ ] Discover actual manager/subordinate relationships. Owner/directors/admins see permitted organization employees; department managers only their subordinates. Do not assume department membership automatically implies reporting relationship.
- [ ] Restrict menu, route, backend queries and drill-down; enforce scope independent of manipulable UI filters.
- [ ] Table of active employees: name, department, active tasks, overdue, completed in selected sprint, completion %, estimated and actual time in sprint/week.
- [ ] Reuse existing status, week, deadlines and metric definitions. Document denominator and whether employee actual time is their own entries or time on assigned tasks; do not mix these. Seek confirmation if unspecified.
- [ ] Sort every column, filter department, pick sprint/week. Drill down to Task Planning with selected assignee and period; preserve manager scope. Avoid N+1 queries and double-counted joins.
- [ ] Invalidate aggregates after task/time/organizational changes.

**Acceptance:** correct director/admin/manager/ordinary-user access; inactive employees hidden; sorting/filtering/period; authorized drill-down; figures reconcile.

---

## 11. Package J — Recurring tasks and notifications

### J1. RB-080 — Recurring instances across the sprint horizon (U-063, P-31)

- [ ] Reuse recurrence engine, ending modes, sprint creation trigger, active template policy and modified-instance marker.
- [ ] Generate from today through the actual end of the last available sprint: current + three subsequent sprints, not a hardcoded day count. Assign each occurrence to its correct month sprint.
- [ ] Preserve past/finished instances and recurrence frequency anchors, workdays, ending dates and total repetition counts. Never means extend when a new sprint is created; date/count limits still apply.
- [ ] Remove only the prior one-unfinished monthly/less-frequent restriction.
- [ ] Use a stable unique template + occurrence identity independent of a manually edited deadline. Transactional upsert ensures retries and concurrent generators are idempotent.
- [ ] On first-of-month sprint creation, template activation and normal reconciliation, generate only missing occurrences through horizon.
- [ ] Template deactivation removes future unfinished occurrences using existing safe lifecycle policy, across all sprints; preserve past and completed instances/history.
- [ ] Template changes update future unmodified instances under U-013, not manually edited or completed instances. Respect suppression/cancellation policy and reconcile rule/end changes safely.
- [ ] Backfill active templates only after rehearsal and UAT verification; match existing occurrence keys. Recover keys from recurrence metadata where possible, flag ambiguous cases rather than recreating them.
- [ ] Verify historical counts, no duplicate occurrences, permissions, data integrity and safe retry. UAT only; no production job or backfill.

**Acceptance:** weekday daily tasks across four sprints; monthly occurrences in each applicable month; quarterly where due; date/count/never; new sprint extension; repeated/concurrent generation; preserved manual changes and deactivation rules.

### J2. RB-081 — Per-event notifications (U-064, P-30)

- [ ] Reuse notification center, bell, toast/realtime and deadline scheduler. Stable event types: new comment, reply to my comment, assigned to me, added as participant, status changed, completed/reopened, deadline changed, deadline tomorrow, overdue, progress changed, task deleted.
- [ ] Per-user/event mode normal/background/off, defaults normal except progress changed = background. Provide profile get/update/reset, current-user authorization and mode validation.
- [ ] Centralize dispatcher and existing recipient rules, including relevant task participants. Deduplicate recipients/event IDs and suppress notifications for one's own actions under RB-013.
- [ ] Normal: center + unread badge + toast. Background: center only, no badge or toast. Off: no delivery record. Apply changes to new events without silently deleting historical notifications.
- [ ] Use deadline (not planned date) for due tomorrow/overdue. Avoid duplicate jobs, overlapping status/completion or comment/reply delivery where not intended.
- [ ] Protect notification content and check task access on opening, including revoked permissions.
- [ ] Profile Notifications screen: all types, mode controls, clear labels, reset; authoritative pending/error state.
- [ ] Integrate relevant task events with established delivery mechanism. Notification failure must not corrupt an already confirmed task mutation.

**Acceptance:** all eleven event types; defaults/reset; off status change suppressed; background progress no badge/toast; normal delivery; self-event suppression; participants and job deduplication.

---

## 12. Package K — Integration, UAT verification and review handoff

### K1. Integration matrix

| Changed entity/operation | Required synchronization |
|---|---|
| Roles | Server permissions, UI controls/menu, permission cache, audit |
| Active state | Directories, selectors, existing references, filters |
| Departments/participants/tags | Cards, rows, chips, filters, relevance, activity, events, aggregates |
| Deadline/planned date/sprint/status | Week view, overdue, grouping, progress, lists, activity |
| Subtasks | Child card, parent list/progress, parent time and totals |
| Estimate/time entries | Card, list, actual time, separate child totals, summaries/Team |
| Autosave/inline/bulk | Identical validation, confirmed state, cache invalidation, history |
| Create/duplicate/delete | Lists, summaries, parent, related references, route, audit |
| Timer | Global header, task card, cross-device state, time totals after stop |
| Rich text/attachments | Safe rendering, attachment references, drafts, activity |
| Preferences | Page key, URL replace, route restore, defaults, columns |
| Recurrence | Sprint horizon, template changes, unique occurrences, historical protection |
| Notifications | Preference keys, dispatcher, center, badge, toast |

### K2. Acceptance checklist and requirement traceability

| Done | Requirement | Package | Required verification |
|---|---|---|---|
| [ ] | RB-055 | B1 | Immediate role access update, direct API denial, last admin lockout guard and audit |
| [ ] | RB-056 | B2 | Active-only selectors and lists; existing inactive references; restore |
| [ ] | RB-057 | B3 | 12 colors, department CRUD by permission, green chip and rename |
| [ ] | RB-058 | D1 | Autosave, calendar/time, shortcuts, clearing, rollback and concurrency |
| [ ] | RB-059 | D2 | Presets, 30-minute default, custom duration |
| [ ] | RB-060 | D3 | Remove only duplicate right-header status |
| [ ] | RB-061 | D4 | Child sprint move, backlog rules, immediate parent progress |
| [ ] | RB-062 | C1 | Two departments, three participants, relevance/filter, legacy migration |
| [ ] | RB-063 | C2 | Parent department/category copy; independent subsequent edits |
| [ ] | RB-064 | C3 | Planned week, deadline sprint/overdue, past planned date yellow |
| [ ] | RB-065 | E1 | Rich formatting, reload, legacy rendering, server sanitization |
| [ ] | RB-066 | E2 | 5 MB boundary, 6 MB rejection, drag/drop, paste, multi-upload and legacy files |
| [ ] | RB-067 | H5 | Duplication options, new ID, reset checklist/status; no comments/history/time |
| [ ] | RB-068 | E3 | Dirty draft guards for all exit paths, no autosave warning |
| [ ] | RB-069 | G1 | Global timer, pause/resume/stop, switches, refresh/device, concurrency, 10h warning |
| [ ] | RB-070 | G2 | Manual 1h 30m, duration validation, own vs admin edits and child total |
| [ ] | RB-071 | H2 | Columns visibility/order/default, Name always visible |
| [ ] | RB-072 | H3 | Inline edits obey same permission and validation |
| [ ] | RB-073 | H4 | Quick create sprint/backlog/subtask, defaults, Enter/Esc |
| [ ] | RB-074 | H6 | Partial bulk success and per-task reason/audit |
| [ ] | RB-075 | F2 | Copy URL opens correct authorized task |
| [ ] | RB-076 | H1 | Server-persisted preferences independent by user/page/device |
| [ ] | RB-077 | C4 | Tags, inactive/merge, OR/AND filter and sorting |
| [ ] | RB-078 | I1 | Collapsed summary, filtered metrics and click-to-filter |
| [ ] | RB-079 | I2 | Team permissions, manager scope, drill-down, metrics |
| [ ] | RB-080 | J1 | Four-sprint generation and idempotent backfill |
| [ ] | RB-081 | J2 | Normal/background/off, reset, no self-events, deduplication |
| [ ] | RB-082 | F1 | Back/Forward, refresh, nested tasks, auth redirect, scroll, draft guard |

### K3. Cross-cutting negative and regression tests

- [ ] All authorized and denied operations tested at server/database boundary, including appropriate Supabase RLS and RPC calls. Test tenant isolation if applicable.
- [ ] Permission revocation during open card prevents subsequent unauthorized operations.
- [ ] Backlog cannot contain incompatible deadlines/statuses; cancellation makes no changes. Verify card, inline, bulk, child, clone and quick-create paths where implemented.
- [ ] Existing inactive references survive; new assignments blocked from UI and API.
- [ ] Multiple joins do not multiply records, aggregates or time.
- [ ] Date-only, midnight/week/month boundaries, timezone/DST, 23:59, duration, pause and retry behavior.
- [ ] Concurrent permission updates, timer starts, autosave responses, repeated create/duplicate and recurrence jobs cannot corrupt state.
- [ ] Failed network/validation/storage/settings operations report real errors, not false success.
- [ ] Preserve historical associations, time, large attachments, text, history and finished instances before/after migrations.
- [ ] Browser history, refresh, authorization redirects and overlays restore the appropriate view without unauthorized disclosure.
- [ ] Use synthetic UAT fixtures covering permissions, active/inactive directory items, parent/child tasks, four sprints, recurrence, time entries and preferences.
- [ ] Run available regression tests for Stages 1–4, changing expectations only for explicitly replaced behavior.
- [ ] Run repository lint, typecheck, unit/integration/UI tests and local build where available. Application may connect only to approved UAT if remote data is needed.
- [ ] Report actual commands and results. Distinguish passed, failed, not run and blocked. Do not disable tests to hide regressions.

### K4. Technical decisions requiring review if not already defined

| Issue | Safe direction |
|---|---|
| Inactive references in inheritance/cloning/recurrence | Preserve source; skip with explicit explanation or require replacement; no new inactive assignment. |
| Existing large attachments when duplicating | Authorized internal references/copy; 5 MB still applies to new uploads. |
| Duplicate checkboxes other than attachments/subtasks | Document UX default; only those two are mandated ON. |
| Bulk multi-value updates | Make add/remove/replace semantics explicit. |
| Paused timer, task removal or access loss | One open session; confirmed switch and safe closure per current policy. |
| Duration units and upload byte limit | Same client/server units, preserve historical precision. |
| Team completion %, actual time metric | Reuse existing formula/scope; confirm any absent definitions. |
| Aggregate click for total hours or percentage | Use a meaningful defined filter; do not invent one. |
| Date-only planned value | Store calendar day, preserve timezone semantics; sprint and overdue remain deadline-based. |
| Recurrence rule changes / suppressed instances | Stable occurrence keys; preserve manual decisions; no unintended regeneration. |
| Administrator employee active state | Lockout protection includes role assignments and active-state mutations. |
| Manager scope | Real reporting relationships, no inferred broad access by role label. |

### K5. Server permission verification matrix

Use existing permission codes, not these illustrative labels as new keys.

| Operation | Required authorization |
|---|---|
| Role administration | Manage Roles + transactional anti-lockout constraints |
| Department management | Manage Directories, per P-26 |
| Tag directory | Existing administrator/directory permission |
| Create tag from task | Appropriate explicit create permission, not blanket administration |
| Read task/attachment | Object-level access, regardless of direct route or link |
| Task field/status/sprint change | Field/operation permission + task business rules |
| Create/quick create/duplicate | Destination create permission; source read for duplicate |
| Time entries | Task and user scope; own edit/delete or authorized administrator |
| Timer | Own session and task access; safe session closure |
| Team | Authorized organization/subordinate scope including drill-down |
| Preferences | Own user settings only unless separately authorized |
| Recurring generation | Authorized system operation with template/occurrence invariants |

### K6. Handoff

- [ ] Identify actual modified code, migration and test file paths.
- [ ] List migrations, UAT target project confirmation, pre/post integrity checks, rollback/recovery strategy and future release dependencies. Distinguish migrations prepared from those applied to UAT.
- [ ] Describe changed API/RPC/RLS and authorization contracts.
- [ ] Provide requirement matrix with verified status, actual files and evidence; list unresolved business/technical decisions and limitations.
- [ ] Supply test commands/results, unexecuted and blocked checks. Never claim production or deployment validation.
- [ ] Stop after requested implementation scope and review handoff. No commits, pushes, PRs or production changes.

---

## 13. Reporting template for each package

```markdown
## Package [ID] — [Name]
Status: Not started / In progress / Implemented, unverified / Verified on UAT / Blocked

### Environment verification
- Effective Supabase URL and project reference (no secrets):
- UAT confirmed: yes/no
- Production touched: no

### Requirements implemented
- RB-... — ...

### Actual modified files / entities / APIs
- [actual path] — [change]

### Migrations and data integrity
- [migration] — [prepared / applied on UAT / verified]
- Pre/post checks and recovery:

### Verification
- [actual command/scenario] — passed / failed / not run
- Evidence and reasons:

### Remaining issues, risks and deferred work
- ...

### Next package or independent code review
- ...
```

## 14. Definition of Done

- [ ] All 28 requirements implemented or covered by an explicitly approved exception; no false completion claims.
- [ ] U-054–U-066 and P-26–P-33 defaults accounted for.
- [ ] Card autosave, rich text, drafts, planned date, multi-value fields, duplication and attachments work without regressions.
- [ ] Timer and manual time tracking preserve data and enforce permissions and server invariants.
- [ ] List preferences, inline/quick/bulk operations, dashboard and Team access work as specified.
- [ ] Four-sprint recurrence is idempotent; notification preferences and stepwise navigation operate correctly.
- [ ] Verified migrations and UAT regression evidence; historical data preserved. No production changes.
- [ ] Review handoff contains exact changes, test outcomes, technical decisions, limitations and any deferred work.
- [ ] No Git-state modification, deployment, production migration or release action performed.

**End of implementation plan.**
