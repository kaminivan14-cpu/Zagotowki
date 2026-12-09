TASK: Deploy All Verified UAT Backend and Database Changes to Production, Verify Production, and Prepare a Gmail SMTP Setup Guide

1. Objective

Transfer all completed, tested, and production-ready backend and database changes from the Supabase TEST/UAT environment to the Production Supabase project.

This includes all database migrations and associated backend changes implemented during the Zagotowki / Work module development.

The objective is to bring Production to the same approved database and backend state as UAT, while preserving all existing Production data and ensuring compatibility with the currently deployed frontend.

Frontend deployment is explicitly excluded. Frontend changes will be deployed separately through Git and the existing frontend deployment workflow.

After the database and backend deployment, prepare a detailed, step-by-step guide explaining how to configure Gmail SMTP for Production in Supabase Auth, following the same approach currently used in UAT.

2. Supabase environments

Use the following exact project references.

Production — deployment target

Project URL: https://ssheqxdgsmndiutthxvd.supabase.co

Project reference: ssheqxdgsmndiutthxvd

Environment: PRODUCTION

TEST/UAT — source environment

Project URL: https://meuzkduxttjcuiynsnaa.supabase.co

Project reference: meuzkduxttjcuiynsnaa

Environment: TEST/UAT

Before executing any command that can modify a remote environment:

Verify the currently linked Supabase project.

Independently confirm the project reference using the Supabase CLI and, where available, Supabase MCP.

Confirm that the target is exactly ssheqxdgsmndiutthxvd.

Confirm that UAT is exactly meuzkduxttjcuiynsnaa.

Print the resolved target environment before executing a write operation.

Never assume that the currently linked project is Production or UAT.

Production deployment is authorized for the exact Production project above. This authorization does not extend to any other Supabase project.

3. Strict deployment boundaries

The following permissions apply throughout this task:

Operation

Authorization

Read Production database and configuration

Authorized

Compare Production with UAT

Authorized

Apply verified database migrations to Production

Authorized

Update Production database functions, triggers, policies and other required DB objects

Authorized

Deploy required backend-only Supabase components

Authorized, provided they are part of the verified UAT release and required for backend parity

Verify Production database and API behavior

Authorized, subject to the production testing safeguards below

Configure Gmail SMTP on Production

Prepare a detailed guide; do not configure it automatically

Deploy frontend

NOT AUTHORIZED

Deploy to Vercel or another frontend hosting provider

NOT AUTHORIZED

Change Git branches

NOT AUTHORIZED

Git commit, push or create a pull request

NOT AUTHORIZED

Modify any other Supabase project

NOT AUTHORIZED

Do not deploy the frontend, modify frontend hosting configuration, or trigger a frontend deployment.

Do not commit, push, merge, or otherwise change the Git state.

Preserve all existing uncommitted changes, including unrelated changes and generated files.

4. Phase 1 — Repository and UAT release inventory

Before touching Production, inspect the complete local repository and identify all work that has been implemented and applied to UAT.

Inspect at least:

supabase/migrations/

supabase/upgrades/prod/

supabase/functions/

supabase/config.toml

Database schemas and generated schema definitions.

Database functions, triggers and views.

RLS policies and grants.

pg_cron jobs and scheduled maintenance.

Storage policies and related database objects.

Auth-related database objects and configuration.

Migration manifests and migration safety scripts.

task2.md, plan2.md, previous audit reports and relevant implementation documentation.

work-module-decisions.md.

Tests covering the implemented functionality.

Existing UAT deployment and verification records.

Inspect the working tree before changing anything. Do not discard, overwrite or reset existing changes.

Identify all relevant UAT functionality

At minimum, investigate the following areas and identify their actual implementation status:

A. Plan 2 / Work module changes

The approved Plan 2 database architecture.

Task-related database structures, functions, RLS and permissions.

Task events, comments, attachments and activity history.

Recurring task templates, instances and generation.

Task maintenance and retention/purge behavior.

Scheduled maintenance through pg_cron.

Employee access and role-related authorization.

Invitation and authentication-related backend changes.

All associated migrations and dependent objects.

B. RB-021 — Comments and replies

Verify the full comment reply implementation, including:

Replies linked to their parent comments.

Replies displayed and stored in the correct thread.

Replies to replies remain in the same one-level thread.

Deleting a parent comment does not delete its replies.

The deleted parent is replaced with exactly Коментар видалено.

The original deleted comment content is no longer exposed.

Activity history and notifications remain correct.

Critical permission requirement:

Any authenticated user who has access to a task must be allowed to reply to any comment in that task, regardless of who wrote the original comment or whether the replying user has comment editing or deletion permissions.

Do not require comment ownership, tasks.admin, Director or Administrator permissions merely to create a reply.

Task visibility and authentication restrictions must remain enforced.

This requirement was previously identified as an implementation defect. Verify whether the correction has actually been implemented, tested and applied to UAT. Do not assume it has been fixed simply because the original reply implementation exists.

If this requirement is not satisfied on UAT, do not deploy an incomplete implementation to Production. Report the exact missing work and stop the affected release.

C. RB-028 — Employee creation and permissions

Verify the approved role and employee creation behavior:

One canonical employee creation workflow through Work → Admin Panel → Add Employee.

Owner and Administrator capabilities.

Managers can create only permitted production-role employees for their own location through the canonical workflow.

Managers must not receive tasks.admin simply to create employees.

Role and location must be validated server-side.

The old employee screen must not provide a separate independent employee creation workflow.

Existing editing, PIN reset and deactivation permissions must remain intact.

D. Other approved UAT database changes

Identify every additional database or backend change implemented and applied to UAT, including any subsequent fixes or migrations not explicitly listed above.

Do not limit the inventory to the examples in this prompt.

Produce an inventory

Create a table with:

Feature / requirement

Migration or object

Applied on UAT

Current Production state

Production action required

Verification status

Clearly separate:

Completed and verified changes.

Changes applied to UAT but not yet verified.

Local changes not applied to UAT.

Deprecated or intentionally superseded migrations.

Test-only or UAT-only configuration and data.

Only verified, production-ready changes are eligible for deployment.

Do not transfer test records, test employee accounts, test invitations, UAT notifications, or other test data into Production.

5. Phase 2 — Compare the actual UAT and Production databases

Use read-only operations to inspect both environments.

Retrieve and compare:

Applied migration histories.

Actual database schemas.

Tables and columns.

Database functions and their definitions.

Triggers.

Views and materialized views.

RLS policies.

Table and function grants.

Indexes and constraints.

Storage-related database policies.

Cron jobs and schedules.

Extensions and required database configuration.

Any backend-dependent database objects.

Do not compare migration history alone. A migration can be missing from the history while its objects already exist, or its schema changes can have been replaced by a later migration.

Compare actual database object fingerprints and migration effects.

Investigate every difference before deciding what must be applied.

Migration history exceptions

The project has previously had intentional migration history differences and superseded migrations.

Do not assume that every migration file missing from Production should be applied directly.

For each missing migration:

Inspect its SQL.

Determine whether its effects are already present.

Identify dependencies.

Check whether a later migration replaces it.

Check whether the project documentation explicitly excludes it.

Verify its behavior against the actual Production schema.

Determine whether it is safe to apply to existing Production data.

Do not insert artificial migration history records to make environments appear synchronized.

Do not execute an already-applied migration again.

Do not silently skip a migration that is required for the final schema.

6. Phase 3 — Production safety and backup verification

Before the first Production database write:

Confirm that a recent, usable Production backup or valid point-in-time recovery option exists.

Verify its timestamp and recovery availability.

Review the documented recovery procedure.

Preserve a pre-deployment record of the Production schema and migration history.

Record baseline row counts for critical business tables without exporting unnecessary personal data.

Identify migrations that modify or transform existing Production data.

Identify any changes that could affect running application sessions or existing users.

If a usable recovery point or approved recovery procedure cannot be verified, stop before applying any migration and report the exact blocker.

Do not assume that UAT data or backups are suitable for Production recovery.

Do not expose or copy production credentials, personal data or secrets into reports.

7. Phase 4 — Review the production migration strategy

Use the repository's existing approved migration workflow and migration safety guards.

Important requirements:

Preserve the existing migration guard.

Do not disable or modify the guard.

Do not bypass blocked migration history rows.

Do not run supabase db push blindly.

Do not use --include-all.

Do not use supabase migration repair to fabricate migration history.

Do not delete migration history records.

Do not change timestamps of existing migrations.

Do not rewrite migrations that have already been applied to UAT.

Do not apply UAT data or test fixtures to Production.

Use the repository-pinned Supabase CLI version. Do not allow an unpinned npx supabase command to download an unexpected CLI version or change the execution path.

The previous UAT migration workflow encountered a CLI version mismatch: the guard attempted to use an unpinned CLI, while the repository's pinned CLI version was used for classification. Inspect the current guard and its documented workaround, and use the supported procedure without altering the guard itself.

Review the generated SQL in supabase/upgrades/prod/.

Determine whether the generated Production SQL inventory is part of the approved Production deployment workflow. Do not assume that generating these files means they can be executed without further review.

Migration execution plan

Prepare a precise ordered list of Production migration operations.

For every migration, document:

Migration identifier and filename.

Purpose.

Dependencies.

Whether it has already been applied to Production.

Expected database objects changed.

Expected data impact.

Whether it requires special sequencing.

Rollback or recovery considerations.

Review all SQL before execution, especially:

Data transformations.

Task recurrence conversion.

Maintenance and purge logic.

Function replacements.

Security and authorization changes.

Trigger creation or replacement.

Cron scheduling.

Changes affecting employee or task data.

Test the complete migration sequence against a suitable local database or isolated environment before applying it to Production.

Do not use Production business data as a test fixture.

If any migration is destructive, ambiguous, incompatible with existing Production data, or has an unverified side effect, stop and report it rather than improvising a fix.

8. Phase 5 — Deploy database changes to Production

Once the inventory, migration ordering, compatibility review and recovery requirements are satisfied, apply the approved changes to the exact Production project:

ssheqxdgsmndiutthxvd

The deployment should bring Production to the same verified database state as UAT for the approved release.

Include all required production-safe objects:

Tables and columns.

Indexes and constraints.

Functions and RPCs.

Triggers.

RLS policies.

Grants and permissions.

Storage policies.

Required extensions.

pg_cron jobs and scheduled maintenance.

Other database objects required by the verified UAT implementation.

Apply migrations in the correct dependency order.

Prefer applying and verifying migrations in controlled batches or individually rather than executing an opaque collection of SQL changes.

After each migration or logical batch:

Verify successful execution.

Confirm expected objects exist.

Check function definitions and object fingerprints.

Confirm migration history is accurate.

Check for unintended data changes.

Verify that existing permissions and application behavior have not been weakened.

If a migration fails, stop and investigate. Do not continue with dependent migrations or attempt an improvised rollback on Production.

Backend-only components

If UAT functionality depends on Supabase Edge Functions or other backend-only components changed during this release:

Identify the exact source version deployed to UAT.

Confirm that it is the intended production-ready version.

Inspect environment variables and required secrets.

Confirm compatibility with the existing Production database.

Deploy only the required backend-only components.

Do not copy UAT-specific URLs, keys, credentials, test configuration or MAIL_TRANSPORT=sink settings into Production.

Do not deploy frontend code or modify frontend hosting.

For secrets, identify required variable names and their purpose, but never display their values. If a necessary Production secret is missing, report the exact requirement rather than inventing or copying a UAT value.

9. Phase 6 — Production verification and testing

After applying the changes, perform a comprehensive Production verification.

Important: Production testing must never damage or contaminate real business data.

Do not create fake employees, tasks, comments, invitations or notifications in Production merely to make automated tests pass.

Do not delete or modify real employee, task, order, comment, attachment or organizational records as part of testing.

Do not trigger real email notifications to employees as a test.

A. Database verification

Verify:

All expected migrations are correctly recorded.

All required objects exist.

Function definitions match the approved expected state.

Triggers are enabled.

RLS is enabled where required.

Policies and grants match the intended permission model.

Security-definer functions retain the required ownership and fixed search paths.

No unintended client grants have been introduced.

Cron jobs have the correct schedules and configuration.

No unexpected changes occurred in critical business-table row counts.

Check the final schema and object fingerprints against the verified UAT state, accounting for intentional environment-specific differences.

B. Authorization and security verification

Verify the permission model without exposing or modifying existing user data.

Include checks for:

Anonymous access restrictions.

Authenticated task access.

Owner permissions.

Administrator permissions.

Director permissions.

Manager permissions.

Production-role employee permissions.

Employee access restrictions.

Comment reply permissions.

Comment edit and deletion restrictions.

For RB-021, specifically verify the rule that any authenticated user with access to a task can reply to any comment in that task, regardless of comment ownership or comment-management permissions.

Users without access to the task must remain denied.

C. Task and recurring functionality

Verify:

Task retrieval.

Task event retrieval.

Comments and replies.

Comment deletion behavior.

Preservation of replies.

Activity history.

Permission enforcement.

Recurring task configuration.

Recurrence templates and instances.

Duplicate prevention.

Scheduler configuration.

Maintenance and retention rules.

Inspect scheduled jobs and historical execution records. Do not manually trigger destructive maintenance or purge jobs in Production just to simulate a scheduled run.

D. Safe API and HTTP checks

Perform safe read-only HTTP/API checks wherever possible.

Verify:

Anonymous requests are rejected where required.

Existing authorized read endpoints remain functional.

Production database/API functions are accessible through the intended authorization paths.

Existing live frontend operations remain compatible with the new database schema.

No unintended HTTP 401, 403, 404 or 500 regressions appear in the reviewed endpoints.

For authenticated checks, use only legitimate test credentials already available through approved secure local mechanisms. Do not request or print passwords, service-role keys, JWTs or access tokens in reports.

E. Tests that require data mutation

Some test scenarios, particularly creating comments and replies, require database writes.

Only run such scenarios in Production if they can be executed safely in a rollback-only transaction and you have established that they cannot trigger non-transactional external side effects such as emails, webhooks or external notifications.

If a scenario requires a committed write, use an existing explicitly designated Production QA account and isolated QA task only when such resources and an approved cleanup procedure already exist.

Otherwise, do not execute the mutation. Mark it as not run due to Production data-safety restrictions and explain what remains unverified.

Never modify or delete ordinary user data as a test.

F. Regression tests

Run the complete relevant local test suites against the current repository state.

At minimum, inspect and execute the available:

Unit tests.

Browser tests.

Database tests.

Task authorization tests.

Comment and reply tests.

Recurrence tests.

Lint.

UAT/Production build validation.

Use the current repository scripts; do not rely on outdated test counts from previous reports.

Clearly separate:

Tests executed locally.

Tests executed against UAT.

Read-only checks executed against Production.

Production tests performed in rollback-only transactions.

Scenarios not executed because they would mutate Production business data.

Do not claim that all tests passed if some scenarios could not safely be executed.

10. Phase 7 — Compatibility with the currently deployed frontend

The frontend must remain unchanged during this task.

Before and after database deployment, verify that the existing Production frontend continues to work with the updated backend.

Pay particular attention to backward compatibility:

Existing task loading.

Existing task editing.

Existing comment display.

Existing employee workflows.

Existing authentication behavior.

Existing notification and activity queries.

Existing API/RPC calls.

New features that require a future frontend deployment must not be presented as already visible to Production users.

For example, comment replies may exist in the Production backend after migration, while the currently deployed frontend may not yet expose the reply interface.

Clearly document such differences.

Do not deploy frontend code, even if a local change appears necessary to make a new backend feature visible.

If a database migration would break the currently deployed frontend, stop and report the incompatibility. Prefer a backward-compatible migration strategy rather than silently accepting a Production outage.

11. Phase 8 — Gmail SMTP setup guide for Production

After completing the database/backend deployment, prepare a detailed, practical, step-by-step guide in Ukrainian explaining how to configure Gmail SMTP for the Production Supabase project.

The desired setup should follow the same approach currently used by UAT.

First, inspect the current UAT SMTP configuration to identify the actual settings and workflow. You may inspect configuration values only in a masked/redacted form.

Never print, log, save in reports, or expose:

Gmail passwords.

Gmail App Passwords.

Supabase SMTP passwords.

Supabase access tokens.

Service-role keys.

Any other secrets.

Do not automatically configure Production SMTP as part of the database deployment. Prepare the instructions so I can perform the setup separately.

The guide must include these steps:

Step 1 — Identify the Gmail mailbox

Explain which Gmail mailbox should be used as the sender.

Recommend using a dedicated mailbox for application authentication messages rather than a personal mailbox used for ordinary correspondence.

Compare the intended Production mailbox with the mailbox currently used on UAT without revealing credentials.

Do not invent an email address.

Step 2 — Enable Google 2-Step Verification

Provide the current Google Account navigation and steps for enabling 2-Step Verification.

Explain that an ordinary Google account password must not be used as an SMTP password.

Step 3 — Create a separate Google App Password

Explain how to open the Google App Passwords page and create a dedicated App Password for the Production Supabase project.

Use a separate App Password for Production rather than copying the UAT App Password.

Explain:

The App Password is shown only when created.

It must be stored securely.

It must never be committed to Git or written into a source file.

It must be entered only into the protected Supabase SMTP password field.

Google may not offer App Passwords for every account configuration; explain what to check if the option is unavailable.

Do not ask me to paste the App Password into the chat or terminal output.

Step 4 — Open the correct Production Supabase project

Give explicit navigation instructions:

Open Supabase Dashboard.

Select project ssheqxdgsmndiutthxvd.

Verify that the project is Production.

Open the current Authentication / SMTP settings page.

Enable custom SMTP.

Make it impossible to confuse the Production project with UAT.

Step 5 — Enter Gmail SMTP settings

Provide a configuration table containing:

Setting

Value

SMTP Host

smtp.gmail.com

SMTP Port

465 for implicit SSL/TLS or 587 for STARTTLS

SMTP Username

Full Gmail email address

SMTP Password

Production-specific Google App Password

Sender Email

Gmail mailbox or an appropriately verified sender alias

Sender Name

Zagotowki or the approved application sender name

Verify the currently supported Supabase dashboard fields and exact configuration requirements before finalizing the instructions.

Explain the encryption difference between ports 465 and 587.

Do not invent a custom domain or sender alias.

Step 6 — Configure the Supabase Auth email rate limit

Explain how to inspect and configure the Production email rate limits.

The guide must distinguish the Supabase Auth rate limit from Google's own sending quotas.

Do not automatically increase limits to maximum values.

Recommend a conservative initial configuration appropriate for the actual Gmail account and expected application usage.

Explain the risks of using a personal Gmail mailbox for high-volume transactional email.

Step 7 — Test email delivery safely

Describe how to test:

Signup confirmation.

Password reset.

Email verification.

User invitation, if this flow is enabled.

Use a dedicated test mailbox/account, not real employees or customers.

Verify that messages are delivered and their links point to the correct Production application/Auth URLs.

Check Supabase Auth logs for SMTP errors.

Do not disable email confirmation or weaken existing Auth security settings just to make a test pass.

Step 8 — Troubleshooting

Include solutions for:

Invalid App Password.

Gmail authentication rejection.

2-Step Verification not enabled.

App Password option unavailable.

SMTP timeout or connection failure.

Supabase Auth email rate limit exceeded.

Messages arriving in Spam.

Sender address mismatch.

Incorrect Production redirect URLs.

Gmail daily sending limits.

Explain which issues can be resolved in Gmail, which must be resolved in Supabase, and which require a separate email provider.

Step 9 — Operational recommendations

Explain:

How to rotate the Production App Password.

How to revoke the App Password if exposed.

Why Production and UAT credentials should remain separate.

Why SMTP credentials must not be included in .env files tracked by Git.

Why Gmail may be sufficient for initial low-volume operation but may not be suitable for long-term transactional production traffic.

Verify current official documentation

Use current official documentation while preparing the guide:

Supabase custom SMTP: https://supabase.com/docs/guides/auth/auth-smtp

Supabase Auth rate limits: https://supabase.com/docs/guides/auth/rate-limits

Google Gmail SMTP settings: https://developers.google.com/workspace/gmail/imap/imap-smtp

Google App Passwords: https://support.google.com/mail/answer/185833

If the current documentation or dashboard differs from these references, follow the current official instructions and clearly explain the difference.

The guide must be specific enough that I can follow it without needing to guess which Supabase project, Gmail settings or fields to use.

12. Production configuration that must remain separate from UAT

Do not blindly copy UAT configuration to Production.

Review environment-specific settings separately, including:

Production application URL.

Auth Site URL.

Auth redirect allowlist.

Email confirmation settings.

SMTP configuration.

Edge Function secrets.

Storage configuration.

External API endpoints.

Scheduled-job configuration.

Any environment-specific flags.

Production must use Production URLs and Production-specific secrets.

Never copy UAT URLs, test callback routes, test users, development secrets or test-only configuration into Production.

Do not weaken Production security settings for compatibility.

13. Phase 9 — Final audit and deliverables

After all authorized database/backend changes have been applied and verified, produce a detailed deployment report.

The report must be written in Ukrainian.

Include the following sections:

A. Deployment summary

Production project reference.

UAT source project reference.

Deployment date and time in UTC.

Overall deployment result.

Whether the Production database now matches the approved UAT database state.

Any intentional differences between environments.

B. Migration report

Provide a table:

Migration ID

Filename

UAT status

Production before

Production after

Execution result

Include every relevant migration, including migrations that were already present in Production and therefore were not reapplied.

Clearly identify:

Applied migrations.

Previously applied migrations.

Intentionally excluded migrations.

Superseded migrations.

Blocked migrations.

Migrations not applied due to risk or missing prerequisites.

C. Database object comparison

Report the final status of:

Tables and columns.

Functions and RPCs.

Triggers.

RLS policies.

Grants.

Indexes.

Constraints.

Storage policies.

Cron jobs.

Other required database objects.

D. Feature verification

Summarize verification for:

Plan 2 / Work module.

Recurring tasks.

Maintenance and purge scheduling.

Employee access and permissions.

RB-021 comments and replies.

RB-028 employee creation and role restrictions.

Other approved UAT features transferred to Production.

Distinguish between database verification, API verification and frontend verification.

E. Test results

Provide:

Local test results.

UAT results used as deployment evidence.

Production read-only verification.

Production rollback-only test results.

Tests not executed and why.

F. Production safety

Confirm:

Production target was correct.

Backup/recovery readiness was verified.

No unintended Production data modifications occurred.

No real user records were used as test fixtures.

No secrets were exposed.

No unrelated projects were touched.

G. Frontend status

Explicitly confirm:

Frontend was NOT deployed.

Also state that any features requiring the new frontend remain unavailable in the live UI until the separate Git-based deployment is completed.

H. Gmail SMTP guide

Provide the full Ukrainian step-by-step Production Gmail SMTP setup guide as a separate document or clearly separated section.

Do not include credentials or App Password values.

I. Remaining issues

List all remaining incomplete tasks, risks, compatibility concerns and scenarios that could not be verified safely.

Do not mark untested functionality as verified.

14. Absolute restrictions

Throughout this entire task:

Only the exact Production project ssheqxdgsmndiutthxvd may receive Production changes.

UAT meuzkduxttjcuiynsnaa is the reference environment and must not be modified unnecessarily.

Do not access or modify any other Production or Supabase project.

Do not deploy the frontend.

Do not deploy to Vercel.

Do not change Git branches.

Do not commit or push.

Do not create pull requests.

Do not reset or discard the working tree.

Do not expose secrets or personal data.

Do not copy UAT test data into Production.

Do not run destructive tests against real Production records.

Do not disable migration guards.

Do not blindly run supabase db push or --include-all.

Do not fabricate migration history.

Do not silently skip failed or risky migrations.

Do not weaken existing security policies.

Do not disable email confirmation or other Auth security settings.

Do not automatically configure Gmail SMTP; provide the guide for separate manual execution.

Production database/backend changes are explicitly authorized for the target project specified in this prompt. Frontend deployment and Git changes are explicitly excluded.

Proceed carefully through the phases, verify the exact target before every remote write, and stop if a critical safety or compatibility blocker is discovered.
