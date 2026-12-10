-- ROLLBACK of supabase/migrations/202611190006_employee_access.sql  —  TEST PROJECT ONLY (meuzkduxttjcuiynsnaa).
-- NEVER run against production. See supabase/rollback/plan2/README.md for target verification and the procedure.
--
-- Reverses: Employees.email / email_normalized / deactivated_at / deactivated_by_employee_id, invitation tokens,
-- access events, the TEST mail outbox, all ea_* / employee_access_* functions and the deactivation / quality RPCs, and
-- restores task_dispatch / task_validate_args.
-- Archived first (app_private.rollback_202611190006_*): employee e-mails and deactivation stamps, access events and
-- the outbox. Invitation token hashes are NOT archived: every open invitation link stops working after the rollback
-- (send a new invitation with the previous invite flow if needed).
-- Not reversed (data): Auth accounts created by accepted invitations and their Employees.auth_user_id links stay;
-- deactivated employees stay inactive (Employees.active=false is the pre-existing column); tasks/templates reassigned
-- during a deactivation keep their new assignee (their TASK_ASSIGNED events document the previous one).
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.employee_access_events') IS NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: 202611190006 is not applied'; END IF;
 IF EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='app_private' AND p.proname='rt_file_command') THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202611190007 first'; END IF;
END $$;
CREATE TABLE app_private.rollback_202611190006_employees AS SELECT id,email,deactivated_at,deactivated_by_employee_id,clock_timestamp() AS archived_at FROM public."Employees" WHERE email IS NOT NULL OR deactivated_at IS NOT NULL;
CREATE TABLE app_private.rollback_202611190006_access_events AS SELECT * FROM app_private.employee_access_events;
CREATE TABLE app_private.rollback_202611190006_outbox AS SELECT * FROM app_private.mail_outbox;
REVOKE ALL ON app_private.rollback_202611190006_employees,app_private.rollback_202611190006_access_events,app_private.rollback_202611190006_outbox FROM PUBLIC,anon,authenticated;

DROP FUNCTION app_private.task_dispatch(text,jsonb,uuid);
ALTER FUNCTION app_private.task_dispatch_20261119s5(text,jsonb,uuid) RENAME TO task_dispatch;
-- Validator chain, order-independent (final acceptance audit 2026-11-23): TEST applied 202611190006 and 007 before
-- 005, so its task_validate_args wrappers are nested in another order than a file-order replay. Remove the wrapper
-- this migration added (the only one that calls task_validate_args_20261119s5) wherever it sits in the chain and give
-- its name to task_validate_args_20261119s5. In file order this equals the former two statements
-- «DROP task_validate_args; RENAME task_validate_args_20261119s5 TO task_validate_args».
DO $$ DECLARE w text; n integer; BEGIN
 SELECT count(*), min(p.proname) INTO n, w FROM pg_proc p JOIN pg_namespace s ON s.oid=p.pronamespace
  WHERE s.nspname='app_private' AND (p.proname='task_validate_args' OR p.proname LIKE 'task\_validate\_args\_%')
   AND strpos(p.prosrc,'task_validate_args_20261119s5(')>0;
 IF n<>1 THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: validator chain unexpected (% wrappers call task_validate_args_20261119s5)', n; END IF;
 EXECUTE format('DROP FUNCTION app_private.%I(text,jsonb)', w);
 EXECUTE format('ALTER FUNCTION app_private.task_validate_args_20261119s5(text,jsonb) RENAME TO %I', w);
END $$;
DROP FUNCTION app_private.ea_employee_save(jsonb,uuid);
DROP FUNCTION app_private.ea_structure_assign(bigint,bigint,bigint,uuid);
DROP FUNCTION app_private.ea_email_sync(jsonb,uuid);
DROP FUNCTION public.tasks_employee_quality_report();
DROP FUNCTION public.tasks_employee_access();
DROP FUNCTION app_private.ea_command(text,jsonb,uuid);
DROP FUNCTION public.tasks_employee_deactivation_preview(bigint);
DROP FUNCTION app_private.task_admin_audit_as(text,text,text,jsonb,jsonb,bigint);
DROP FUNCTION public.employee_access_sessions_revoked(uuid,bigint,boolean);
DROP FUNCTION public.employee_access_session_target(uuid,bigint);
DROP FUNCTION public.employee_access_outbox_put(text,text,text);
DROP FUNCTION public.employee_access_accept_finish(text,uuid);
DROP FUNCTION public.employee_access_accept_check(text);
DROP FUNCTION public.employee_access_invite(uuid,bigint,text,text);
DROP FUNCTION app_private.ea_status(public."Employees");
DROP FUNCTION app_private.ea_event(bigint,text,bigint,jsonb);
DROP FUNCTION app_private.ea_manager(uuid);
DROP TABLE app_private.mail_outbox;
DROP TABLE app_private.employee_access_events;
DROP TABLE app_private.employee_invitation_tokens;
ALTER TABLE public."Employees" DROP COLUMN deactivated_by_employee_id;
ALTER TABLE public."Employees" DROP COLUMN deactivated_at;
DROP INDEX public.employees_email_normalized;
ALTER TABLE public."Employees" DROP COLUMN email_normalized;
ALTER TABLE public."Employees" DROP COLUMN email;
COMMIT;
