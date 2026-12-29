# Stage 5 — Final UAT Testing and Acceptance Prompt
## Work Module | RB-055–RB-082 | QA only

Act as a senior QA engineer. Test the actual implementation of Stage 5 in the existing UI project, after both implementation batches. Follow Sections 10–12 of the technical specification and verify the full scope of 28 requirements, RB-055–RB-082, including integration and regression of RB-001–RB-054.

## 1. Sources and restrictions

Read:

- `/Users/nazarii/Desktop/Zagotowki/task5.pdf` — authoritative specification, especially Sections 10, 11 and 12.
- `/Users/nazarii/Desktop/Zagotowki/plan5.md` — implementation plan.
- Applicable AGENTS.md, README, test instructions, migrations and both implementation handoff reports, if present.

**UAT ONLY:**

```dotenv
VITE_SUPABASE_URL=https://meuzkduxttjcuiynsnaa.supabase.co
```

Authorized Supabase project ref: `meuzkduxttjcuiynsnaa`.

- Verify the effective target for the frontend, backend, CLI, direct database connection, migrations, tests, Storage and jobs before any remote operation. Do not rely only on VITE_SUPABASE_URL. If the target cannot be proven to be UAT, stop the affected test.
- Use only authorized UAT credentials and isolated synthetic fixtures. Do not expose credentials, tokens, private data or connection strings containing secrets.
- Do not use production, change production data/configuration, deploy, execute RB-029 release actions, or commit/push/merge.
- Do not modify production or UAT business logic, change real users' permissions, or apply missing schema migrations merely to make a test pass. This is a QA/acceptance task, not a bug-fixing task. Report defects and blockers. Test-only fixtures and non-destructive test tooling are allowed. Validate migration replay/rollback on an authorized local test copy, where available.
- Do not trigger real-user notifications or external integrations. Restore test permissions/settings and clean up only your own synthetic records after testing. Preserve evidence and existing data.
- Do not assume both implementation batches are complete. Verify actual behavior and record failures, missing features and unverified items.

## 2. Test accounts and authorization

Discover actual roles and permission keys from the application. Use separate authorized UAT sessions/accounts for the following profiles, where available:

| Profile | Required coverage |
|---|---|
| Owner / administrator | Role administration, directories, global Team access and privileged time-entry actions |
| Director | Authorized organization-wide Team access; actual assigned permissions |
| Department manager | Team access limited to real subordinates; authorized task operations |
| Ordinary employee A | Own/assigned tasks, participants, comments, timer, own time entries |
| Ordinary employee B | Isolation, unauthorized edits/reads, cross-user time entries and settings |
| Unauthenticated user | Direct task link, login redirection and access denial |

If login or role-specific testing is blocked by missing accounts, passwords, MFA or permissions, **ask the user for the necessary authorized session/login or isolated test account**. State which profile and test are blocked. Never invent or bypass credentials or use a service-role key as proof of ordinary-user permissions. Use the existing secure login flow; never include passwords in evidence or reports.

For changes to role permissions, use isolated test roles and test users. Verify the last-administrator protection without actually locking out UAT. If a safe live test is impossible, test the invariant in an authorized isolated database copy and mark the UAT scenario blocked or partially verified.

Use multiple independent browser sessions/contexts for cross-user, live permission, timer, cross-device and authorization tests. Test both UI restrictions and direct API/RLS/RPC behavior with the relevant ordinary-user session. A hidden button is not proof of server-side security.

## 3. Execution

1. Confirm UAT, actual app URL, test tooling, available profiles, and current implementation/migration state.
2. Build an internal traceability matrix mapping all 28 IDs, agreed decisions U-054–U-066 and question defaults P-26–P-33 to actual code, authorized operations and test cases.
3. Run available lint, type-check, unit/integration/UI tests and local build. Use actual repository commands; record results.
4. Execute the following mandatory end-to-end scenarios using realistic synthetic fixtures. Verify both visible results and persisted server/database state where meaningful. Use screenshots only when they materially prove a result or defect.
5. Check security, negative cases, data integrity and regression. Record the actual result of each test before moving on.
6. Generate exactly two concise Ukrainian-language PDF reports, as specified below. Do not label unexecuted tests as passed.

## 4. Mandatory scenarios — Section 10 of task5.pdf

Execute each of the 23 scenarios. A single scenario may cover multiple requirements; mark each requirement separately in the acceptance report.

| Test | Requirement | Test and expected result |
|---|---|---|
| T01 | RB-055 | Edit a test role permission. An already signed-in user immediately gains/loses access without re-login. Unauthorized UI/API mutation fails. Removing Manage Roles from the last effective administrator is blocked, including concurrent attempts. Verify audit history. |
| T02 | RB-056 | Deactivate synthetic employee and category. They disappear from default directory and all new selectors, especially Parent category. Existing references remain visible and marked inactive. Show inactive and Restore work. Direct API assignment of inactive records is rejected. |
| T03 | RB-057, RB-062, RB-063 | Create a colored department and verify the chip in card/list/filter. Assign two departments and three participants; reload and verify persistence, filters and participant relevance. A new subtask inherits parent's departments/category; later parent edits do not change it. |
| T04 | RB-058, RB-059, RB-060 | Set deadline through calendar and time picker; save automatically without a button. Test manual time, presets and clear where allowed. Estimate presets and custom duration work; new task defaults to 30 minutes. Duplicate right-header status is absent; remaining status controls work. Verify autosave error rollback. |
| T05 | RB-061 | Change a subtask sprint from its parent's card; update parent progress. Test forbidden Backlog status, confirmation, deadline clearing and cancellation. |
| T06 | RB-064 | In a deterministic January fixture, task with deadline 15 January and planned date on the relevant Thursday appears in the planned week, remains in January sprint and is not overdue if deadline has not passed. Use a controlled test clock or equivalent future/current fixture when the actual date prevents a valid January example. Past planned date alone is yellow, not overdue; clearing planned date falls back to deadline. |
| T07 | RB-065 | Save bold text, list and link in description, reload and verify formatting. Test comments, remaining supported formats, historical plain text and rejection/sanitization of unsafe direct content. |
| T08 | RB-066 | Upload 6 MB and verify clear rejection by client and server; test the exact 5 MB boundary using the project's defined byte units. Drag a valid file onto card, paste a screenshot via Ctrl+V (Cmd+V on macOS), test multiple uploads and paste in description/comment. Existing authorized large attachments remain accessible. |
| T09 | RB-067 | Duplicate task with selected description, checklist, deadline and subtasks. New name ends in “(копія)” in app locale; same sprint/backlog, reset status and checklist items, no previous comments/history/time. Verify selected attachments/tags and new child IDs; original remains intact. |
| T10 | RB-068 | Close a card with an unsaved comment; confirm warning. Stay retains draft; confirm close discards only that draft. Also test description, creation form, Esc, backdrop and navigation. Saved autosave fields alone do not trigger the warning. |
| T11 | RB-069 | Global header timer ticks every second on different pages; card shows same timer. Pause/resume/stop, reload and independent session restore. Starting another timer asks for confirmation; cancel leaves first intact; valid switch records first once. Concurrent starts/repeated stops do not duplicate time; paused interval excluded; >10h reminder. |
| T12 | RB-070 | Add manual “1h 30m” and verify total including stopped timer. Edit/delete own record; another ordinary user is denied; authorized admin permitted. Negative/invalid duration rejected; own task and subtask total displayed separately. |
| T13 | RB-071, RB-076 | Hide/reorder optional columns; Name remains visible. Change filters, sorting, view, groups and summary state. Logout/login and independent session restore same per-page preferences. Other user/page remains independent. Standard set restores columns; Reset to defaults restores current page preferences. |
| T14 | RB-072 | Edit priority, assignee, tags and deadline directly in list row; also test participants, departments, category, planned date, estimate and sprint. Verify persistence, card synchronization, disabled read-only cells, direct API denial and rollback for invalid rules. |
| T15 | RB-073 | Quick-create task in February sprint with required defaults (author assignee, Medium, 30 min, To do, no deadline). Use a valid February test sprint or document the equivalent fixture. Backlog creation has Backlog status/no deadline. Enter creates once, Esc cancels; quick subtask inherits departments/category, not tags. |
| T16 | RB-074 | Bulk status change on five synthetic tasks, at least one blocked. Verify exact successful/skipped count, skipped task ID/reason, per-task permissions and activity. Test other bulk actions, cancellation and deletion/duplication safety on synthetic records only. |
| T17 | RB-075 | Copy link from list and card; open correct task in new tab. Guest login returns to intended task; unauthorized profile receives clear denial without protected data. Clipboard failure does not falsely report success. |
| T18 | RB-077 | Use two tags; verify OR and AND filtering and deterministic alphabetic-first tag sorting with untagged tasks last. Create/search tags, admin rename/merge/color/deactivation; inactive rules; no duplicated list rows or associations. |
| T19 | RB-078, RB-079 | Summary collapsed by default; expansion persists. Counts, overdue, completion %, estimated/actual and unassigned reconcile with entire authorized filtered list. Click actionable counts to filter. Owner/director/admin access Team as authorized; department manager sees only subordinates; ordinary employee denied UI/API/direct route. Verify inactive employee hidden, metrics/sort/filter/period/drill-down. |
| T20 | RB-080 | Generate daily weekday recurrence across current + 3 upcoming sprints. Validate monthly/quarterly occurrences, never/date/count ending modes, extension on new sprint, edited/completed occurrence protection and deactivation of future unfinished instances. Repeated/concurrent generation and UAT-safe backfill do not create duplicates. |
| T21 | RB-081 | Normal mode shows center item, bell and toast; Off suppresses chosen event; Background appears in center without increasing counter or toast. Verify all 11 types, defaults/reset, participants, own-action suppression and retry deduplication using synthetic accounts only. |
| T22 | RB-082 | Navigate Active Sprint → task → subtask → Task Planning. Back/Forward works one step at a time; it does not exit app prematurely. F5 restores opened task. Restore prior filters/scroll; filter/sort changes do not create history entries; guest redirect and unsaved draft guard work. |
| T23 | RB-001–RB-054 | Run available regression tests for Stages 1–4. Preserve behavior except explicitly replaced requirements. Record old requirement coverage, failed and unavailable checks; do not silently alter expectations or disable tests. |

For time-dependent scenarios use controlled dates, seeded authorized test data, or equivalent clearly documented fixtures. Never change UAT global time or production schedulers merely to simulate dates.

## 5. Cross-cutting checks — Sections 11–12

- **Security:** actual server/RLS/RPC denials for role edits, inactive assignment, unauthorized task updates, inline/bulk operations, Team scope and drill-down, another user's preferences, time entries, direct links and attachment access. Check organization isolation where applicable.
- **Data integrity:** migration/backfill status; old single-department references preserved in links; no orphan/duplicate associations or recurring occurrences; historical descriptions, comments, attachments and time preserved. Verify historical-data checks from existing migration evidence or safe authorized copy. Do not fabricate before-migration counts if unavailable.
- **Consistency:** card/list/bulk actions use shared rules; parent progress, filters, status, deadline, planned date, time totals, activity and notifications synchronize. Multiple joins must not multiply task count or hours.
- **Resilience:** error handling, retries, concurrent actions, refresh, re-login, independent browser sessions, invalid inputs, access changes and recovery after failed mutations.
- **Decisions:** verify U-054–U-066 and defaults for P-26–P-33 against the actual behavior. A default is not an explicitly approved exception; identify the source of each exception.
- **Acceptance:** all 28 requirements implemented and verified or an explicitly approved exception; mandatory tests passed; data and authorization preserved; no unresolved blocking defects. Confirm the card has no right-field Save buttons, unsaved text protected, timer/manual time functional, lists/preferences persistent, inline/bulk operations authorized, browser navigation correct and the developer handoff available.

Use only these result statuses in both PDFs: **Пройдено**, **Не пройдено**, **Заблоковано**, **Не перевірено**. Use **Погоджений виняток** only if explicit owner approval exists and provide its source. A partially verified case is not a pass; state exactly which assertion remains unverified. Distinguish missing coverage from a confirmed defect.

## 6. Required deliverables — exactly TWO PDF files, Ukrainian language

Save both completed PDFs to `/Users/nazarii/Desktop/Zagotowki/` or an available output directory if that local path is inaccessible. Provide the exact resulting paths. All report headings, tables, findings, status labels and conclusions must be in **Ukrainian**, except technical identifiers, commands, literal UI labels and paths where appropriate. No unnecessary explanatory prose, duplicated checklists or decorative pages.

### PDF 1 — `QA_Stage5_Протокол_тестування.pdf`

Detailed test protocol for Section 10.

Include:

1. Date/time, tested environment (UAT), application version/build if known, test accounts by role (anonymized), and coverage totals.
2. Table for T01–T23: test ID, RB requirement ID(s), role/session, concise expected result, **actual observed result**, status and evidence reference. Include actual anchor/date and test fixture for chronological tests.
3. Concise defects list: ID, requirement, severity (критичний / високий / середній / низький), reproduction steps, expected vs actual, relevant file/location if verified, and evidence.
4. Actual test commands and results; unavailable/blocked tests and reason. Include screenshots only for material defects or key evidence, redacted for personal data and secrets.
5. Confirm test fixture cleanup, restoration of test permissions/settings and any remaining UAT test artifacts.

### PDF 2 — `QA_Stage5_Приймання.pdf`

Short final acceptance report for Section 12, suitable for the owner and developers.

Include:

1. Overall decision: **Прийнято / Не прийнято / Приймання заблоковано**. Support it with actual counts, not assertions without evidence.
2. A 28-row matrix, RB-055–RB-082: ID, short requirement label, status, linked T-test/evidence, critical finding or explicit approved exception when applicable.
3. Compact checklist of U-054–U-066 and P-26–P-33, including verified defaults and unresolved discrepancies. Confirm the Section 12 acceptance criteria individually.
4. Counts of passed/failed/blocked/unverified requirements and approved exceptions; severity counts and prioritized release blockers. Counts must reconcile to all 28 requirements. Distinguish test counts from requirement counts.
5. Regression result for RB-001–RB-054, developer handoff availability, UAT-only confirmation, migration/data integrity result, and required next corrective actions with priority.
6. Final readiness conclusion for **review only**, not permission to deploy production.

A feature is accepted only when supported by actual test evidence or an explicit approved exception. Select “Приймання заблоковано” when required evidence is unavailable or tests cannot be completed; select “Не прийнято” when confirmed failures prevent acceptance. Do not mark the entire stage accepted because code compiles or test commands were unavailable.

Render both PDFs, verify Ukrainian Cyrillic characters, readable tables, page breaks, no clipping/overflow, and confirm both files open. Do not create a third final PDF or a long narrative report.

## 7. Stop condition

Return the two PDF paths and a brief Ukrainian summary: number of passed, failed, blocked and unverified tests, critical blockers, and final acceptance decision. Clearly state whether UAT was verified and whether production was untouched.

If login/access is missing, ask for the specific authorized test accounts or login assistance, continue independent tests, and produce reports with honest blocked statuses if access cannot be obtained. Do not execute fixes, release actions or production changes after testing without a separate instruction.

**End of prompt.**
