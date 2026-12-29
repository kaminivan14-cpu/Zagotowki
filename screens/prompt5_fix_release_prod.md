# Stage 5 — Fix QA Defects, Release to PROD, and Run Final PROD QA

Act as a senior full-stack engineer, release engineer and QA lead. Complete Stage 5 of the existing Work module (RB-055–RB-082). The module has already been implemented on UAT and tested. Fix the reported defects, release the complete corrected Stage 5 to production, then perform the full acceptance test on PROD.

The project owner authorizes the Stage 5 production release in this instruction, subject to the existing RB-029 release procedure and the safety gates below.

## 1. Read the source documents and inspect the repository

Read:

- `/Users/nazarii/Desktop/Zagotowki/task5.pdf` — full specification, including Sections 10–12 and references to RB-029.
- `/Users/nazarii/Desktop/Zagotowki/plan5.md` — implementation plan.
- `/Users/nazarii/Desktop/Zagotowki/QA_Stage5_Протокол_тестування.pdf` — previous UAT QA protocol.
- `/Users/nazarii/Desktop/Zagotowki/QA_Stage5_Приймання.pdf` — previous UAT acceptance report.
- `/Users/nazarii/Desktop/Zagotowki/prompt5_qa.md` — mandatory T01–T23 test scenarios and acceptance/reporting requirements. If the file is stored elsewhere, locate the actual file.
- AGENTS.md, README, applicable RB-029 instructions, `docs/implementation/stage5-batch1-report.md`, `docs/implementation/stage5-batch2-report.md`, `docs/work-module-decisions.md`, existing migration/release/rollback documentation, and the actual working tree.

Use the current repository as the source of truth for file paths and commands. Preserve all unrelated changes, including the owner's six staged files mentioned in the QA report. Do not reset, discard, overwrite or silently publish unrelated staged/uncommitted work. Include the existing Stage 5 RichTextEditor/richText/CSS/localization corrections from the tested code, after verifying their scope.

Previous QA baseline: 26/28 requirements passed, RB-074 and RB-076 failed; T01 was blocked on live UAT but its dangerous concurrency case passed on an isolated UAT copy. D1–D3 are the concrete defects to fix. Previous test evidence is not proof of the new release.

## 2. Environment boundaries

Development and existing test database:

```dotenv
VITE_SUPABASE_URL=https://meuzkduxttjcuiynsnaa.supabase.co
```

UAT project ref: `meuzkduxttjcuiynsnaa`.

Approved production target:

```dotenv
VITE_SUPABASE_URL=https://ssheqxdgsmndiutthxvd.supabase.co
```

PROD project ref: `ssheqxdgsmndiutthxvd`.
Expected direct database host: `db.ssheqxdgsmndiutthxvd.supabase.co` (or an independently verified authorized connection for this exact project).

- Keep UAT and PROD credentials, CLI links, frontend build modes, backend, database connections, migration operations, Storage and jobs strictly separated.
- Independently verify the effective target before each remote operation or release command. A correct VITE_SUPABASE_URL alone is insufficient. Verify the actual project and credentials used by frontend, backend, CLI, direct database connection, migrations, Storage, Edge Functions, background jobs and test tools.
- Use only existing authorized credentials through the project's secure configuration. Never print secrets or include them in logs/PDFs. If authorization or target identity is uncertain, stop the affected operation and request the missing access.
- Do not copy the UAT database, users, roles, tasks, files, notifications, test fixtures or settings into PROD. Transfer reviewed code and schema migrations, and transform PROD's own data using the appropriate migration/backfill. Production data remains production data.
- Do not change production while defects are being corrected or prerequisites are unverified. PROD writes are allowed only after the release gate in Section 4.
- Do not repeat the complete Stage 5 QA on UAT. The owner explicitly requests the full repeat test only on PROD. Local automated checks, focused defect verification, dry-runs and migration rehearsals are mandatory engineering safeguards, not an additional full UAT acceptance run.

## 3. Phase A — Fix D1, D2 and D3

Work on the existing implementation; do not rebuild unrelated features. Inspect actual code and reproduce each defect. Apply fixes to the same Stage 5 code intended for release. If a database change is genuinely needed, create a new forward migration with recovery instructions; apply it to UAT after a safe rehearsal, then include it in the reviewed production migration sequence. Do not rewrite already-applied migrations.

### D1 — RB-074 / T16: Missing summary after fully successful bulk action

Reported location:
- `src/tasks/components/BulkBar.jsx:67–69`
- `src/tasks/screens/SprintPlanningScreen.jsx:273`

Actual defect: after every selected task is changed successfully, clearing selection unmounts BulkBar and its result before the user sees the summary.

Required correction:
- Keep the result visible independently of selection or use an existing persistent result/notification mechanism. Clearing the selection must not erase the summary.
- Show a clear summary after every completed bulk operation: full success, partial success, failure and unchanged items.
- For N genuinely changed tasks out of N selected, show “Змінено N з N” (using the application's locale).
- Retain per-task skipped/failed reasons and IDs where the user is authorized to see them. Do not count unauthorized/failed tasks as successful.
- Preserve cancellation, selection clearing, duplicate/delete behavior, activity history and permission checks.

Add regression tests: 2/2 and 5/5 success; 4/5 partial with reason; all failed; selection cleared; repeat action; result survives component unmount and remains visible for the established notification duration.

### D2 — RB-076 / T13: Lost view preferences during immediate refresh

Reported location: `src/tasks/viewPrefs.js:47–75`.

Actual defect: a 400 ms debounce can lose the latest view change when the browser reloads or closes before the pending server save.

Required correction:
- Ensure discrete changes are sent promptly; use a reliable mechanism for outstanding preference updates on page lifecycle events. Reuse the current authenticated API and preserve ownership constraints.
- Ensure pending changes are not silently discarded during immediate refresh, navigation, logout or tab close. Use appropriate browser lifecycle/keepalive mechanisms and a secure per-user/per-page pending recovery strategy where needed. Do not rely solely on an asynchronous beforeunload handler or falsely claim a request succeeded.
- Serialize or version writes so delayed responses cannot overwrite a newer choice. Prevent startup defaults or an older second-session write from silently resetting unrelated preferences.
- Persist the latest intended value to the server and verify it independently. Do not treat restored local history state or local storage alone as server persistence.
- Preserve reset-to-default behavior, per-page/per-user isolation, existing error indicators, all columns/filters/sort/view/group settings and RB-082 history semantics.
- Do not store credentials or personal data in unsafe client storage. If recovery is required, scope it to the correct environment, user and page; handle save failures honestly.

Add deterministic regression tests: Week → Month → F5 within 400 ms (include an immediate refresh); reopen in an independent session and verify the backend value; rapid consecutive changes; slow/out-of-order responses; failed network request; navigation; logout/login; reset and independent user/page settings.

### D3 — RB-074 / T16: No-op bulk updates counted as changes

Reported location: `src/tasks/components/BulkBar.jsx:71–75` and the underlying server update command.

Actual defect: assigning an identical existing value produces a new task version, TASK_UPDATED with equal before/after, and an inflated Changed count.

Required correction:
- Detect no-op changes using the current authoritative server state after authorization and validation. Client-side comparison is an optimization, not the sole safeguard.
- A genuinely unchanged value must not increment the version, create a TASK_UPDATED event, dispatch change notifications or count as Changed. Preserve permissions, concurrency/version-conflict handling, validation and normal audit behavior for real changes.
- For sets such as departments, participants and tags, compare normalized semantic equality, not merely array order. Preserve existing behavior of add/remove/replace.
- Return a distinguishable unchanged outcome and present it clearly in the bulk summary. For example, selected N = changed + unchanged + skipped/failed, with each count accurate. An unauthorized no-op must still be denied rather than used as an access bypass.
- Do not remove historical events generated before this fix.

Add regression tests: all unchanged; mixed changed/unchanged/blocked; repeat identical action; equivalent unordered multi-links; unchanged task version and event count; no duplicate notification; real change still records activity; unauthorized request rejected.

### Minimum verification before release (not another full UAT QA)

- Run targeted unit/server/browser regression tests for D1–D3 using existing tooling; run relevant build/typecheck/lint and automated regression tests locally. Review existing 32 skipped scenarios; do not disable tests or misrepresent skips.
- Reproduce the original failing cases and demonstrate the corrected behavior; for persistence and no-op behavior verify backend state in an authorized test setup.
- Rehearse any new migration on a local copy. Apply any required reviewed fix migrations to UAT, without running the complete T01–T23 UAT suite again. Record actual verification evidence.
- Check integration with existing RB-055–RB-082, including tested rich-text corrections. Do not silently leave any documented Stage 5 feature out of the release.
- If D1, D2 or D3 is still reproducible, a focused regression fails, or the release build is invalid, stop before production. Correct and re-verify the affected work. No full UAT QA report is requested.

## 4. Phase B — Controlled release to Production under RB-029

### B1. Establish release readiness

- Read and follow the actual RB-029 release procedure and all applicable project instructions. Do not invent a deployment mechanism, migration order or release process. The owner has authorized this Stage 5 release, but if RB-029 explicitly requires an additional approval, service window or unresolved decision, request it before the affected step.
- Verify that Phase A fixed D1–D3 and relevant regression/build tests pass. Document the release scope, migration list, expected impact and recovery path.
- T01 concurrent last-admin test must never risk live access. Use an isolated copy with equivalent reviewed schema for the dangerous concurrency test and document its result. Do not claim a live test passed. If a formal acceptance of copy evidence is required by RB-029, ask the owner; do not presume an approved exception.
- Review D-125, D-126, D-127 and D-141/D-142/D-143/D-145 against the implemented and specified behavior. Preserve existing documented defaults, but surface any material business/security discrepancy requiring an owner decision. Do not silently broaden access, alter metrics or invent a new policy for release.
- Confirm reminder behavior. Do not enable “Deadline tomorrow” / “Overdue” globally as part of testing or accidentally send a backlog of reminders. Follow the established production notification policy; if Stage 5 requires a configuration choice not already approved, ask the owner. Never copy UAT's disabled flag blindly onto PROD.

### B2. Inspect and back up the actual PROD state

- Independently verify the target ref `ssheqxdgsmndiutthxvd`, actual PROD endpoint, build/backend targets and authorized connection. Begin with read-only checks.
- Inspect actual production migration history, schema, current application version, permissions, Storage, active jobs, timer/time data, departments, recurrence state and previously applied changes. Compare against the reviewed release artifacts; do not assume production is identical to UAT.
- Create a secure production backup according to the project's existing RB-029 process, including the data/schema and any relevant Storage/configuration recovery information necessary for the release. Verify backup completeness, restore rehearsal in an isolated authorized copy, and actual pre-release row counts/integrity checks. Never expose PROD personal data or copy it to shared UAT.
- Rehearse the full upgrade on the isolated PROD copy, from its actual pre-release state, including existing migrations and any new defect migration. Check migration order, existing migration IDs/hashes and safe recovery. If data or migration drift exists, stop and resolve before applying.
- Identify locks, downtime, potential breaking schema/client compatibility, background job effects and rollback/forward-recovery constraints. Use the RB-029 release window and approved sequence. Never perform speculative destructive operations.

### B3. Transfer complete Stage 5 and fixed code

- Transfer all reviewed Stage 5 functionality RB-055–RB-082, both implementation batches and D1–D3 corrections. Include all existing relevant frontend, RPC/RLS, migrations, Storage policies, recurring-task logic, notification/preference logic, routing, timer/time tracking and tested localization/rich-text changes.
- Inspect the actual migration files in `supabase/migrations/`: Stage 5 migrations 001–012, their documented rollback files and any new forward migration. Apply only migrations missing from actual PROD in the verified dependency order established by RB-029. Record exact migration IDs, checksums/results and production migration history. Do not apply a migration twice or change history to conceal drift.
- Perform the RB-080 backfill on PROD's own active templates via the reviewed production-compatible script. Adapt `supabase/upgrades/uat/stage5_rb080_recurring_backfill.sql` only if necessary to the verified PROD procedure; do not run a UAT-targeted script blindly. Create only missing valid occurrences for current + 3 upcoming sprints. Re-run safely to verify 0 duplicate new instances. Preserve completed/manual occurrences and existing history. The UAT count of 25 is not a target for PROD.
- Bring database policies, role permission catalog, department/participant/tag associations, legacy time records, user view preferences and notification schema into the corrected version without overwriting existing PROD data or role assignments. Preserve historical attachments; apply the 5 MB limit to new uploads as specified.
- Build and deploy the reviewed application and any required backend/Edge Functions according to RB-029, targeting only `ssheqxdgsmndiutthxvd` for the production bundle. Verify the real deployed URL, actual artifact version and runtime connectivity. No UAT endpoint in the PROD build and no PROD credential in UAT. A local build or database migration alone is not a completed release.
- If the established release requires Git actions, use only those authorized by RB-029; preserve the owner's staged/working-tree changes, and stop if unrelated changes would be included or approval is missing. Do not force-push, reset or overwrite unrelated work.
- Validate after each material release step. If migration, deployment or integrity checks fail, stop further rollout, record the failure, and execute only the documented safe recovery procedure. Do not automatically restore an entire production backup over concurrent legitimate business activity.

### B4. Production release verification before full QA

Confirm the actual PROD schema and deployed artifact match the reviewed release:
- all expected migrations applied once; RPC/RLS and permissions functional;
- existing users, role assignments, task IDs, statuses, departments, comments, histories, attachments and completed time preserved (except explicit approved transformations);
- no orphan/duplicate links, recurring duplicates or invalid related records;
- legacy time migration totals reconciled, including documented rounding;
- recurring horizon correct, backfill idempotent, reminder/notification safety;
- production frontend uses only approved production endpoint; basic authenticated access and critical existing workflows work.

Record backup path, migration/application release status, checks, row counts, approved deviations and any recovery actions. If production is inconsistent or basic safety is not verified, stop and report rather than proceed blindly.

## 5. Phase C — Run the complete QA on PROD using prompt5_qa.md

After the release succeeds, execute the entire test/acceptance methodology of `prompt5_qa.md`, including all 23 T01–T23 scenarios, all 28 RB requirements, decisions U-054–U-066, defaults P-26–P-33 and earlier-stage regression.

**Explicit override of the old QA prompt:** its UAT-only environment, prohibition of the already-authorized release, UAT-only PDF names and environment labels are superseded for this Phase C. The test target is now **PROD `ssheqxdgsmndiutthxvd`**. Keep the test cases, status semantics, evidence rules, security requirements and report structures. Do not run the full QA on UAT, and do not overwrite the original UAT QA prompt or reports.

### Production-safe testing rules

- Treat production as a live business system. Use read-only verification by default. For functional write tests, use dedicated, authorized synthetic accounts/tasks/roles/tags/recurrence templates and files clearly marked `[QA5-PROD-<run-id>]`, scoped so real users, genuine business tasks and operational reports are not affected. Use transactions with rollback where possible. Record and safely clean up only your own artifacts.
- Browser scenarios require committed test fixtures in an expressly isolated, authorized test scope; do not use or alter genuine employees' records, permissions, tasks, timers, preferences, files or reporting lines just to exercise a case. Ask the owner for authorized accounts with the required profiles or approval to provision dedicated production QA accounts in accordance with the project policy. Never reuse UAT user IDs as PROD identities without verification.
- Test actual UI on the deployed PROD application, not only mocked browser tests or a dev build. Use independent authenticated sessions for owner/admin, director, manager with subordinates and ordinary employees A/B where authorized. If an account is unavailable, request login assistance; do not bypass authentication. Distinguish real-browser, server-with-auth, mocked and clone-based evidence.
- Validate access through real authorized application sessions/RPC/RLS, not a privileged service key. Test role revocation on synthetic roles only. Never remove the last administrator's rights or perform a live lockout/concurrency attempt on actual admin accounts. For hazardous tests (last-admin concurrency, destructive rollback/recovery, global date/scheduler manipulation, recurrence changes affecting all employees, unsafe Storage cleanup), execute on a secure isolated copy of the exact PROD release. State the actual evidence scope.
- Do not trigger notifications to real employees or external services. Use isolated synthetic recipients, a safe test delivery mechanism and query/event verification or a clone when necessary. Do not enable global reminders on production just for QA.
- Do not modify real deadlines, tasks, employee roles, historical records, settings, active timers or data to force a test result. Do not reset live global time. Use correct synthetic calendar fixtures or a controlled test clock only on an isolated copy. No unapproved destructive tests on production.
- Repeat D1–D3 explicitly on the deployed production version: full success and mixed bulk summary, no-op version/history/notification change, immediate F5 and independent-session persisted preference. Validate actual backend results on authorized isolated fixtures.
- Capture actual commands, observations, sanitized evidence and limitations. Reconcile pre/post fixture and data-integrity checks; remove only known QA artifacts under existing lifecycle rules, report remnants and do not delete legitimate records.
- If safe execution of a required scenario is impossible on PROD, mark the relevant live test as blocked and identify clone/automated evidence separately. A risk-control decision is not a pass and not an implicitly approved exception. No fabricated acceptance or bypass of safeguards.

## 6. Final deliverables — two concise PDFs in Ukrainian

Create two new PDF files without overwriting the old UAT documents:

1. `QA_Stage5_PROD_Протокол_тестування.pdf`
   - Tested PROD environment/ref, deployment version/date, account roles (anonymized).
   - T01–T23 results, actual vs expected, status and evidence.
   - D1–D3 retest outcomes, new defects, severity, steps and actual location where verified.
   - Actual test commands, skipped/blocked tests and evidence scope (live PROD, local/clone, mock).
   - Fixture cleanup, remaining artifacts and data integrity.

2. `QA_Stage5_PROD_Приймання.pdf`
   - Final decision: Прийнято / Не прийнято / Приймання заблоковано.
   - All 28 requirements: status, evidence, remaining defect or approved exception; counts reconcile.
   - U-054–U-066 and P-26–P-33 checklist, Section 12 acceptance criteria, earlier-stage regression.
   - Short release record: backup, exact migrations and backfill results, actual deployed artifact, production target, recovery readiness, known limitations.
   - Critical blockers and next steps, if any.

All headings, descriptions and conclusions in Ukrainian, except technical identifiers, commands, literal UI strings and file paths where needed. Use exactly the status semantics from prompt5_qa.md: Пройдено, Не пройдено, Заблоковано, Не перевірено, and Погоджений виняток only with explicit owner approval. Do not label all requirements accepted if mandatory evidence is missing without a formally approved exception. Make the reports concise, with readable Cyrillic, clear tables and no clipping. Render and verify both completed files open.

Save the PDFs in `/Users/nazarii/Desktop/Zagotowki/` or the available agreed output location, and provide exact verified paths.

## 7. Final response and stop conditions

Return a concise Ukrainian status update with:
- D1/D2/D3: fixed and verified, or remaining defects;
- production release: actual deployed version, migration/backfill outcome, backup/recovery status;
- T01–T23 and RB-055–RB-082 counts (pass/fail/blocked/unverified/approved exception as applicable);
- final acceptance decision and the two PDF paths;
- any material unresolved issue, including unavailable profiles, non-live evidence and remaining QA artifacts.

Do not report production migration/deployment or QA as complete unless it actually occurred. If a release gate fails or access is missing, stop the affected step and state exactly what is needed. If a new material production defect is found, do not silently make additional live changes or label acceptance successful; report it and follow the documented recovery/approval process.

**Required order: fix D1–D3 → targeted/local verification (no full repeat UAT QA) → controlled PROD release under RB-029 → full PROD QA using prompt5_qa.md → two Ukrainian PDF reports.**

**End of prompt.**
