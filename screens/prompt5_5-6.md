# Implementation Prompt — Work Module, Stage 5, Batch 2
## Sections 5–6: RB-071–RB-082 | UAT only

You are an experienced full-stack engineer continuing Stage 5 of the existing Work module in the UI project. This is the second implementation batch, following RB-055–RB-070. Implement the remaining 12 functional requirements, integrate them with the first batch and existing system, verify the result, and prepare the code for independent review. Do not rebuild the module or create parallel implementations.

## 1. Required source documents and previous work

Read both complete local files before making changes:

- Implementation plan: `/Users/nazarii/Desktop/Zagotowki/plan5.md`
- Full technical specification: `/Users/nazarii/Desktop/Zagotowki/task5.pdf`

Read the applicable repository instructions (AGENTS.md and nested instructions, README, architecture notes, database migrations, test conventions and earlier requirements). Locate the implementation and handoff report for the preceding batch, RB-055–RB-070, if available.

The PDF is the authoritative business specification; the English plan describes its technical implementation and dependencies. RB, U and P correspond to the Ukrainian identifiers РБ, У and П. Apply decisions U-054–U-066 and the documented defaults for questions P-26–P-33. Preserve previous requirements RB-001–RB-054 except where Stage 5 explicitly replaces their behavior.

Do not assume the previous batch is complete merely because it was requested. Inspect actual working code, tests, UAT schema and prior report. Identify completed, incomplete and blocked prerequisites. Reuse implementations that exist. If a necessary RB-055–RB-070 integration is defective, make only the focused, documented correction needed for this batch and re-test it. Do not overhaul or reimplement the entire first batch. Flag material unresolved prerequisites before implementing dependent features.

If the source files are inaccessible, report the missing paths rather than guessing requirements.

## 2. HARD SAFETY BOUNDARY — UAT DATABASE ONLY

All remote database operations and initial database changes must use ONLY:

```dotenv
VITE_SUPABASE_URL=https://meuzkduxttjcuiynsnaa.supabase.co
```

Authorized Supabase project reference: `meuzkduxttjcuiynsnaa`.

1. Independently verify the effective runtime target for the frontend, backend, Supabase CLI, direct database connections, SQL migrations, RPCs, Storage, Edge Functions, recurrence jobs, notification scheduler, tests and other relevant connections. Confirm the exact UAT project reference and URL before any database-connected command. Do not rely on VITE_SUPABASE_URL alone.
2. Use existing authorized UAT-specific credentials through the project's secure configuration. Never reuse production credentials, invent secrets, print keys, commit them or modify production environment files.
3. If any target cannot be proven to be UAT, differs from the authorized project or lacks credentials, STOP the affected operation. Report the blocker. Never substitute production, another staging database or any other remote project.
4. Inspect the UAT schema, RLS policies, functions, migrations and current data before changes. Prepare additive, reversible migrations where feasible. Rehearse on an authorized local test copy if available, verify the recovery path, and apply only necessary migrations to confirmed UAT. Require separate approval for destructive or irreversible migrations.
5. Apply recurring-task backfills and notification-related jobs only to verified UAT, using bounded, idempotent operations. Do not activate production schedulers, send unintended messages to real users, trigger external production integrations or copy production data into UAT without authorization.
6. Use isolated synthetic test users, roles, tasks, tags, recurrence templates and notification fixtures. Preserve existing UAT historical data, relationships and completed instances. Clean up only known synthetic records where the existing policy permits.
7. Do not deploy the application or Edge Functions, modify any production schema/data/Storage/configuration, run production smoke tests, change CI/CD or perform RB-029 release actions. If a necessary verification requires a deployment not authorized by this prompt, report that dependency as blocked.
8. No Git-history audit or Git-state changes: no commit, push, merge, rebase, reset or PR creation. Inspect current working code and preserve unrelated changes.

Record the effective UAT target (without secrets), how it was verified, which operations were performed, and any unverified connection. If UAT access is blocked, continue only safe local work and label database-dependent results as unverified. Do not claim completion based solely on local assumptions.

## 3. Exact authorized scope

Implement **all remaining 12 requirements RB-071–RB-082 inclusive**, which are the functional requirements in Sections 5–6 of task5.pdf. Sections 7–9 provide applicable decisions, open-question defaults and sequencing guidance.

| Requirement | Required outcome |
|---|---|
| RB-071 | User-configurable visible columns and ordering |
| RB-072 | Inline editing of task fields using shared validation |
| RB-073 | Quick task/subtask creation from list rows |
| RB-074 | Bulk operations with per-task validation and results |
| RB-075 | Copy direct task link |
| RB-076 | Server-persisted personal filters, sorting and views |
| RB-077 | Multiple tags, tag dictionary, filtering and sorting |
| RB-078 | Filter-aware summary dashboard |
| RB-079 | Permission-scoped Team view for managers |
| RB-080 | Recurring task generation across current + 3 upcoming sprints |
| RB-081 | Per-user, per-event notification delivery preferences |
| RB-082 | Addressable pages/tasks with browser Back/Forward and restoration |

Also complete the directly related integration points deferred in the first batch, including tags in task duplication, quick-subtask inheritance, participant notifications, planned-date columns/filtering, timer deep links, dirty-draft guards and actual-time aggregates.

Do not expand the scope beyond Stage 5. Production release is not authorized by this prompt.

## 4. Implementation sequence

Follow the technical dependencies in plan5.md rather than implementing the requirements in numeric order when dependencies make another order safer. First establish shared data and routing contracts, then add UI actions and downstream aggregates/events. Document any necessary sequencing deviation.

### Step A — Verify the existing implementation and prerequisites

- Locate the current Active Sprint, Task Planning, Recurring Tasks and Backlog views; task card, creation form and subtasks; list/board/table components; task mutations; authentication, organizational relationships and RLS/RPC policies.
- Inspect existing tags, preferences, routing, auth redirect, draft guard, sprint/backlog constraints, recurrence engine, scheduler, activity history, notifications, department/participant associations, estimated/spent time and parent progress.
- Check whether previous-batch migrations exist and are applied to UAT, with correct permissions and data integrity.
- Produce a compact implementation matrix for RB-071–RB-082: current behavior, missing work, exact repository files/entities, required migrations, dependencies, risks and tests.
- Reuse the project's real permission keys, established business timezone, status constants, design system, router, data access, queries, components and test tools. Do not introduce duplicate models or guessed permission keys.
- Verify UAT before database operations. Identify safe migration sequence, data validation and recovery strategy.

### Step B — RB-077: Tags and their shared data contract

- Reuse or extend the existing tag dictionary. Each tag has a stable ID, name, color and active state. Tasks may have multiple tags; enforce unique task–tag links and normalized naming consistent with the project.
- Search and select existing active tags. Typing a new name and pressing Enter creates the tag through an authorized server operation. Do not implicitly grant tag administration permissions to every task editor.
- In the administrator dictionary support rename, merge, color change, deactivate and restore. Apply RB-056/U-055: inactive tags are hidden for new choices, existing references remain visible, and unauthorized or inactive new assignment is rejected on the server.
- Merge tags transactionally: move source links to authorized active target, eliminate duplicate links, preserve historical context and reconcile affected saved filters/templates where applicable. Do not lose tasks or silently recreate tags.
- Add tag chips, Tags column and inline editor. Multi-tag filter uses OR by default, with an All selected toggle for AND. Sort by each task's alphabetically first tag, tasks without tags last; stable ordering without duplicated result rows.
- Include selected tags when duplicating tasks under RB-067. Do not inherit tags in subtasks under RB-063. Update activity history and relevant caches.
- Protect read and mutation operations through the existing permissions and RLS/RPC mechanisms.

### Step C — RB-082 and RB-075: Routing, browser history and task links

**RB-082 — Back/Forward, refresh and authentication**
- Give each Work module page and opened task a canonical URL using the existing router. A task may remain a modal/panel, but URL is the source of truth for the opened item.
- Navigating between pages, opening a task and opening its subtask must create distinct browser history entries. Filter and sorting changes must use history replacement rather than adding entries.
- Preserve the exact prior list context, filters, selected view, group expansion and scroll position when returning from a card. Forward reopens the corresponding task. Restore scroll after async data loading.
- Refresh must keep the same page/task. A guest with a valid direct URL must be redirected to that same authorized internal destination after login. Validate destinations to prevent open redirects.
- Show a clear, safe no-access/not-found state for inaccessible/deleted tasks without leaking protected title or data. Closing a directly opened task must return to a sensible in-app location; do not unexpectedly exit the application.
- Integrate the existing RB-068 draft guard with browser Back/Forward, internal routing and modal closing. Stay preserves the draft and correct navigation state; confirmation executes the intended transition once. Test nested parent/child routes.
- Restoration precedence: explicit URL, then that history entry's context, then personal page preferences, then defaults. Do not override restored history with later preferences.
- Connect task-opening actions from the global timer, notifications, lists and Team to the same canonical task location.

**RB-075 — Copy link**
- Add Copy link to the action menu in task card and task list. Use the canonical task URL (for example the existing route or ?task=226).
- Show Link copied only when clipboard writing succeeds; handle clipboard failure with a manual copy fallback.
- Never include tokens, secrets, private filter data or authorization grants in the URL. Access is independently enforced on the server.
- Test opening in a new tab, after login, and as a user without task access.

### Step D — RB-076 and RB-071: Personal preferences and column management

**RB-076 — Persistent personal view**
- Replace session-only behavior in RB-017/RB-037/RB-052/RB-054 with server-persisted preferences per authenticated user AND per page.
- Persist last-used filters, sorting, mode, visible columns and their order, list/board, month/week mode, collapsed groups and summary-panel state.
- Create or reuse a validated, versioned preference model with stable page keys and unique user/page ownership. Users cannot read or modify another user's preferences via client-supplied IDs.
- Load saved preferences before applying initial defaults or issuing inappropriate list queries. Preserve new defaults through safe schema-version merges. Do not overwrite remote preferences with startup values.
- Save after meaningful changes through debounced or granular patches as appropriate; handle cross-device/concurrent changes without discarding unrelated values. Separate persisted preferences from per-history-entry routing and scroll state.
- Reset to defaults must restore all preferences for the current page with one action; it must not reset other pages or notification settings.
- Show Filters changed when the normalized current view differs from the standard state. Handle missing, inactive or unauthorized filter IDs safely. Failed save must not falsely show persistence.

**RB-071 — Visible columns and ordering**
- Implement or extend one reusable column registry for applicable task lists.
- Columns/Display menu contains checkboxes and drag-reordering for exactly these 15 optional columns:
  Status, Priority, Assignee, Participants, Departments, Category, Tags, Sprint, Progress, Deadline, Planned for, Estimated time, Actual time, Author, Created.
- Name is always visible; it cannot be hidden. Standard set restores the standard column visibility and order only, without resetting unrelated filters.
- Persist visibility/order per user and per page via RB-076; changes survive sign-out and different devices. Keep a usable layout and stable row selection, with efficient queries and no exposure of unauthorized fields.

### Step E — RB-072–RB-074: Inline, quick and bulk operations

**RB-072 — Inline editing**
- Extend existing inline status editing under RB-032 to priority, assignee, participants, departments, category, tags, deadline, planned date, estimated duration, sprint.
- Clicking an editable cell opens the appropriate existing selector, multi-select, date/time or duration picker without opening the task card. Read-only cells must not be interactive.
- Save immediately after a valid committed change. Use exactly the same server operations, authorization, active-record validation and business logic as task card edits. Never bypass status transitions, backlog/deadline constraints, parent progress or U-055.
- On errors, restore last confirmed value and show a useful reason. Prevent duplicate writes and stale responses. Refresh row, open card, relevant groups, parent progress, filters and related aggregates. Log each successful mutation.

**RB-073 — Quick creation**
- Add + Add task beneath every applicable sprint group/backlog and beneath parent tasks for subtasks.
- Click opens inline title input. Enter creates one task and keeps a clean input ready for the next task. Esc cancels without mutation. Preserve pending input on failure and prevent duplicate Enter requests.
- Server-enforce defaults: current group sprint, To do status, author as assignee (P-28), Medium priority, 30-minute estimate, no deadline; Backlog group creates a backlog task with Backlog status and no deadline.
- Offer optional inline assignee, deadline and priority selectors beside title. Respect active records, permitted creation scope and sprint/deadline consistency.
- Subtasks use the same parent-authorized creation operation and inherit parent's departments/category under RB-063. Do not copy tags. Existing parent-child relationships/progress remain consistent.
- For recurring-template lists, distinguish a task occurrence from a template record: do not misuse template IDs in ordinary task mutations or create unsupported items.

**RB-074 — Bulk operations**
- Add multi-select checkboxes using stable task IDs and a bottom action bar showing Selected: N.
- Required actions: Status, Priority, Assignee, Participants, Departments, Tags, Sprint, Deadline, Duplicate, Delete, Clear selection.
- Apply each action to each selected task independently through shared server validation and permission checks. Confirm destructive actions and deadline clearing when moving to Backlog. Never bypass blocked statuses, incomplete-subtask rules, user access or active-record restrictions.
- Repeat the RB-067 duplication semantics, copying permitted selected values and resetting status/checklist; do not copy previous history, comments or time. Ensure original remains intact.
- Make the behavior for multi-value bulk fields explicit (replace/add/remove, or clearly identified replacement if that is the supported choice). Do not silently erase associations.
- Return a per-task result and a clear aggregate summary. Example: Changed 4 of 5; skipped #111: unfinished subtasks. An unauthorized/invalid task must not prevent unrelated permitted changes.
- Every successful task mutation creates its own activity entry. Failed/skipped actions must not be logged as successful.
- Handle selection across filters/pagination without unexpectedly acting on hidden IDs; batch large requests; prevent duplicate parent/child processing; refresh affected queries and counts.

### Step F — RB-078 and RB-079: Summaries and Team management view

**RB-078 — Summary dashboard**
- Add a collapsible Summary panel above Active Sprint and Task Planning, collapsed by default, with Show summary. Persist expansion state via RB-076.
- Show task counts by status, overdue count, completion percentage for the selected sprint or week, estimated and actual time, and unassigned task count.
- Use the exact same authorized dataset, filters and displayed time scope as the list, across all filtered results including paginated rows. Planned date/deadline/week/overdue rules must align with RB-064 and previous requirements.
- Reuse existing completion percentage formula and metric definitions. If absent, document the denominator and seek clarification where necessary; do not present invented metrics as agreed facts.
- Click on an actionable figure applies its corresponding filter (e.g. Overdue, status, unassigned). For time totals/percentage, use a meaningful documented filtering behavior; flag ambiguity rather than inventing arbitrary filters.
- Prevent multi-table joins, multiple time entries and parent/child rollups from multiplying task counts or double-counting spent time. Refresh after mutations, filters and time entries.
- Ensure no unauthorized task or time information leaks through aggregate counts. Include loading/error/empty states.

**RB-079 — Team**
- Add Team navigation and route restricted to authorized users: owner/directors/admins see all employees within permitted organization scope; department managers see only their actual subordinates (P-33). Regular employees do not see the menu or access its backend/route.
- Determine manager/subordinate relationships from actual organizational data and permission policy. Do not grant access merely by department name or inferred role label. If such a relationship is missing, report the dependency before broadening access.
- Show active employees only, with Name, Department, Active tasks, Overdue, Completed in selected/current sprint, Completion %, Estimated time and Actual time for sprint/week.
- Sort each column, filter department and choose sprint/week. Drill down to the same Task Planning view filtered by the employee and applicable time period.
- Enforce manager scope in server queries and drill-down regardless of manipulated URL/filters or frontend state. Removing an assignee filter must never expand access beyond authorized scope.
- Align metrics with the task list and time records. Distinguish time recorded by the employee from time on tasks assigned to the employee; reuse current accepted definition or document a question instead of mixing them. Validate results and avoid N+1 queries/duplicate joins.

### Step G — RB-080: Recurring tasks across all four sprints

This update replaces RB-024/U-012 and the previous single-unfinished monthly/less-frequent occurrence restriction.

- Reuse the current recurrence engine, recurrence rule anchors, calendar logic, ending conditions, sprint generation process, deactivation mechanism and manually modified instance markers.
- Generate expected occurrences from today through the actual end of the last available sprint: the current sprint plus 3 subsequent sprints. Assign each occurrence to its corresponding month sprint. Do not hardcode a 120-day window.
- Whenever the next sprint is created on the first day of a month, extend generation through its final date. Never-ending recurrence continues as the horizon expands; date/count-limited recurrence respects its true ending date or total number from the original anchor.
- Remove only the previous one-unfinished monthly/quarterly/less-frequent restriction (P-31). Preserve all other valid recurrence behavior, including workdays, frequency and intervals.
- Enforce stable unique template + occurrence identity independent of an instance's manually changed deadline. Use database uniqueness/transactional upserts and safe retries so repeated/concurrent runs and migration backfill cannot create duplicates.
- On template deactivation, remove future unfinished instances across ALL available sprints according to existing safe RB-025 lifecycle policy. Preserve past and completed occurrences, history and meaningful relationships. Do not invent destructive cascade deletion.
- When a template changes, update all future unmodified instances under U-013; protect manually edited and completed instances. Respect existing cancellation/suppression policy and avoid unintentionally regenerating deliberately removed occurrences.
- Prepare an idempotent UAT-only backfill for existing active templates. Inspect current instances and recover canonical occurrence identities from recurrence metadata where possible. Flag ambiguous existing rows rather than guessing or duplicating. Create only missing valid occurrences.
- Rehearse migration and verify UAT project, date horizon, existing counts, duplicates, completed/manual instance preservation and permissions before and after the backfill. Do not schedule or run production jobs.
- Integration with newly supported departments, participants, tags and activity follows the current template-copy policy and active-only references.

### Step H — RB-081: Notification preferences

- Reuse the existing notification center, bell counter, toast system, recipient calculation and reminder scheduler. In Profile add Notifications settings with per-event modes Normal, Background, Off.
- Support all 11 event types: new comment; reply to my comment; assigned to me; added as participant; status changed; completed/reopened; deadline changed; deadline tomorrow; task overdue; progress changed; task deleted.
- Store preferences server-side per user and event. Default every type to Normal except progress changed = Background. Missing settings resolve to defaults; include Reset to defaults. Only the authenticated user may modify their own preferences unless an existing explicit administrative policy says otherwise.
- Apply event mode at generation/delivery:
  - Normal: notification-center item + unread bell count + toast.
  - Background: notification-center item only, no counter increment and no toast.
  - Off: no delivery.
- Never notify a user about their own actions (RB-013). Include new participants where recipient policy applies; deduplicate when a user is simultaneously assignee, author or participant.
- Use stable event identity/idempotency and avoid duplicate deliveries from overlapping or retried events. Use deadline, not planned date, for deadline tomorrow and overdue reminders; respect business timezone, scheduler policy and repeated-job deduplication.
- Protect content and verify access on notification open through canonical task routing. Preference changes apply to future delivery; do not delete or silently reclassify historical notifications absent an explicit requirement.
- Integrate actual authorized task events and avoid external side effects. Simulate or use isolated synthetic notifications in UAT. Do not send real-user or production communications.
- Ensure a failed notification delivery does not corrupt a successful underlying task mutation.

## 5. Cross-cutting engineering rules

- Use existing secure shared server/task mutation contracts for card/list/inline/bulk/quick/duplicate and recurrence entry points.
- Implement fine-grained authorization and object scope in backend/RLS/RPC, not only hidden frontend menu items. Validate organization boundaries where applicable, including Team, preference ownership and tag administration.
- All successful operations must use existing activity/audit history. No false successful logs, duplicate mutation events or notification delivery on retries.
- Prefer additive schema changes, safe backfills, indexes, constraints and transactional operations; preserve all historical IDs, descriptions, comments, attachments, task relations and time entries.
- Use deterministic ordering, normalized filter semantics and efficient SQL/server aggregation. Avoid join multiplication, N+1 fetching and permission-dependent cache leaks.
- Preserve the existing application locale and component styles; English is the instruction language, not a request to change application labels.
- If a material business rule is not defined by the PDFs, plan or existing behavior, document it as an open decision. Do not claim a proposed technical assumption is formally agreed.
- Do not silently remove earlier-stage functionality, disable tests, weaken RLS or replace existing permission logic with client-only checks.

## 6. Required verification and UAT acceptance

Run the repository's available lint, type-checking, unit/integration/UI suites, and local build. Use actual UAT data access only after target verification. Exercise the following at minimum:

| ID | Required acceptance evidence |
|---|---|
| RB-071 | All 15 optional columns available; Name always visible; drag/order/hide; Standard set; different pages and users retain their own selection. |
| RB-072 | Each field edits inline without opening a card; card/list converge; unauthorized direct API calls fail; backlog/deadline/inactive references rejected; rollback on failure. |
| RB-073 | Quick create in a chosen sprint, backlog and parent; exact defaults, Enter continuation, Esc cancel, duplicate-submit protection, parent department/category inheritance without tags. |
| RB-074 | Five tasks with four allowed and one blocked produce a clear 4/5 summary and correct skipped reason; correct audit entries, mixed permissions, cancel/delete/duplicate semantics. |
| RB-075 | Copy link from card/list, open in new tab, correct task, login redirect, unauthorized access safe, clipboard failure handled. |
| RB-076 | Independent users/pages, filters/sort/columns/view/groups/summary across logout/login and another device; reset; changed indicator; ownership and error cases. |
| RB-077 | Multiple tags, create/search, administrator rename/merge/color/deactivate/restore, OR/AND filters, alphabetic-first sorting, no duplicate rows, duplicate copies tags, new subtask does not. |
| RB-078 | Summary initially collapsed and state restored; metrics match the complete authorized filtered list; overdue/status/unassigned links; week mode, joins and time totals. |
| RB-079 | Owner/director/admin permitted scope, department manager only actual subordinates, ordinary user denied UI/API/direct route, inactive hidden, drill-down, sort/filter/period and reconciled metrics. |
| RB-080 | Weekday daily instances in four sprints; monthly and quarterly within horizon; never/date/count modes; new month extension; rerun/concurrent backfill no duplicates; edited/completed preserved, template deactivation affects future unfinished only. |
| RB-081 | All eleven types, defaults/reset; Off suppresses status event; Background appears in center with no badge/toast; Normal has all channels; own actions never notify; recipients and repeated job deduplication. |
| RB-082 | Active Sprint → task #226 → subtask #228 → Task Planning; Back/Forward step-by-step; sorting/filtering not adding entries; refresh restores card; same list context/scroll; login redirect and dirty guard. |

### Mandatory cross-feature regression

- Re-run relevant Stage 1–4 scenarios and earlier Stage 5 RB-055–RB-070 acceptance tests, particularly immediate permissions, last-admin protection, inactive records, multi-department/participant relationships, planned dates, parent progress, autosave, attachment limit, safe duplication, timer and time totals.
- Verify that inline/bulk/quick actions enforce the same RB-046/RB-047 rules as task-card actions. No changes upon canceled backlog move; correct parent progress and audit after successful mutation.
- Verify direct API/RLS access with ordinary users, managers and administrators, including attempt to modify another user's preferences, read unauthorized counts and manipulate Team drill-down.
- Verify migration pre/post counts, unique/foreign-key associations, data preservation, completed/manual recurring instances, repeated backfill and rollback/recovery path.
- Verify multi-department/participant/tag/time joins do not multiply counts, rows or hours.
- Verify recurrence/calendar edge cases: month/year boundary, February, time zone and ending count from original anchor.
- Verify concurrent mutation/retry cases: tag merge, preference writes, repeated quick create, bulk operations, recurrence and notification jobs.
- Verify planned week vs deadline sprint/overdue logic, app-wide timer links and actual time from RB-069/RB-070.
- Verify no accidental production configuration or target changes. Do not perform deployment checks or send real-user notifications.

Record every check as Passed, Failed, Not run or Blocked with the actual test command/scenario and evidence. A successful build alone is not UAT acceptance. Use safe fixtures and report limitations of cross-device, scheduler or deploy-dependent checks honestly.

## 7. Final handoff and stopping point

Provide a structured report:

1. **Environment verification:** actual Supabase URL/ref, independent target verification, exact category of operations performed on UAT, and confirmation no credentials were exposed. State if remote tests/migrations were not executed.
2. **Requirement matrix:** all 12 requirements RB-071–RB-082, each with implementation status, actual files, schema/policy effects, UAT evidence and limitations. Include targeted RB-055–RB-070 integration fixes separately.
3. **Changed files:** exact repository paths and concise description; identify migration, schema, RLS/RPC, UI, routing, recurring-job and notification changes.
4. **Database operations:** migration/backfill prepared/applied/verified status, pre/post integrity checks, affected synthetic/real UAT row counts where safe, duplicate/orphan checks, recovery strategy and unresolved blockers.
5. **Verification:** actual lint/test/build commands, pass/fail results, unexecuted tests and reasons; prior-batch regression coverage. Make no unsupported claims.
6. **Risks and open decisions:** unresolved metric definitions, role/scope or recurrence data ambiguities, deployment-dependent checks, integration and UX limitations.
7. **Stage 5 combined status:** a consolidated RB-055–RB-082 matrix based on verified current behavior and prior evidence. Distinguish earlier unverified work from completed, verified work. Do not mark Stage 5 done just because both prompts exist.
8. Explicitly confirm that production database, production configuration, deployment, Git commit/push/merge, PR creation and RB-029 release actions were not performed.

Implement the code and necessary UAT-only database changes, not merely a theoretical proposal. Stop at the Stage 5 UAT verification and independent code-review handoff. A separate owner instruction and approval is required for deployment, production migration or release. If UAT access is blocked, do not bypass the restriction; complete safe local work and report which database-dependent tasks remain unverified.

**End of prompt.**
