-- Plan 2 remediation (audit 2026-11-21). Rollback: supabase/rollback/plan2/202611210001_rollback.sql
--
-- 1. Trashed tasks (РБ-020 / У-011, plan2 §9.3): attachments (metadata, Storage reads and therefore signed URLs) and the
--    activity of a task in the trash are readable only by whoever may see that deletion in the trash — the employee who
--    deleted it and holders of tasks.delete.any — exactly the rule tasks_details already applies. Everyone else, including
--    the uploader and the assignee, is refused until the task is restored. A purged task has no rows left to read.
-- 2. Employees (РБ-028): one creation workflow. auth_save_employee creates an employee only inside the canonical
--    admin_employee_save command; that command requires a valid e-mail for every new employee and refuses to clear an
--    existing e-mail. Existing employees without an e-mail stay as they are (no invented data) and remain editable —
--    also linked PIN / e-mail accounts, whose edit failed with EMAIL_LINKED_LOGIN when the form sent the empty field.
--    Managers (owner decision 2026-11-21) may create production-role employees in their own location through the same
--    command — without department / manager / production-role structure changes, which need organization.manage.
--    Only employee managers reach the EMAIL_TAKEN check (no address enumeration by other Work users).
-- Exact previous definitions are saved for the rollback.
BEGIN;
CREATE TABLE app_private.migration_202611210001_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202611210001_prior FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO app_private.migration_202611210001_prior
SELECT s, pg_get_functiondef(to_regprocedure(s)) FROM unnest(ARRAY[
 'app_private.task_file_read(uuid)','public.tasks_events(bigint,bigint)',
 'public.auth_save_employee(bigint,text,text,bigint,boolean)','app_private.tasks_employee_save(jsonb,uuid)',
 'app_private.task_dispatch_20261119s6(text,jsonb,uuid)']) s;
DO $$ BEGIN
 IF (SELECT count(*) FROM app_private.migration_202611210001_prior WHERE definition IS NOT NULL)<>5 THEN RAISE EXCEPTION 'SCHEMA_DRIFT prerequisites'; END IF;
 IF to_regprocedure('app_private.ea_employee_save(jsonb,uuid)') IS NULL OR to_regprocedure('app_private.task_trash_visible(public."Task_deletion_operations")') IS NULL
  THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202611190002 and 202611190006'; END IF;
END $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Trashed task data
-- ---------------------------------------------------------------------------------------------------------------
CREATE FUNCTION app_private.task_trash_readable(p_task public."Tasks") RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_task.deleted_at IS NULL THEN RETURN true; END IF;
 RETURN coalesce((SELECT app_private.task_trash_visible(o) FROM public."Task_deletion_operations" o WHERE o.id=p_task.deletion_id),false);
END $$;

CREATE OR REPLACE FUNCTION app_private.task_file_read(p_id uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees";f public."Task_files";BEGIN a:=app_private.task_actor();SELECT * INTO f FROM public."Task_files" WHERE id=p_id;
 IF NOT FOUND OR f.removed_at IS NOT NULL THEN RETURN false; END IF;
 -- a file of a trashed task: only through the trash rule (also for its uploader); restore brings the normal rules back
 IF f.task_id IS NOT NULL AND NOT EXISTS(SELECT FROM public."Tasks" t WHERE t.id=f.task_id AND app_private.task_trash_readable(t)) THEN RETURN false; END IF;
 RETURN f.uploaded_by=a.id OR (f.version_id IS NOT NULL AND app_private.has_permission('processes.read'))
  OR (f.template_id IS NOT NULL AND EXISTS(SELECT FROM public."Recurring_templates" r WHERE r.id=f.template_id AND r.deleted_at IS NULL AND app_private.rt_can_read(r)))
  OR EXISTS(SELECT FROM public."Tasks"t WHERE (t.id=f.task_id OR t.source_metadata->'attachments' ? p_id::text) AND app_private.task_trash_readable(t)
   AND (app_private.task_can_read(t) OR t.source_metadata->'step'->>'approver_id'=a.id::text));
END $$;

CREATE OR REPLACE FUNCTION public.tasks_events(p_task bigint,p_before bigint DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t public."Tasks"; result jsonb; BEGIN
 PERFORM app_private.task_actor(); SELECT * INTO t FROM public."Tasks" WHERE id=p_task;
 IF NOT FOUND OR NOT app_private.task_can_read(t) OR NOT app_private.task_trash_readable(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('events',coalesce(jsonb_agg(app_private.task_event_json(x,t) ORDER BY x.id),'[]'),'next_cursor',CASE WHEN count(*)=100 THEN min(x.id) END) INTO result
 FROM (SELECT e.* FROM public."Task_events" e WHERE e.task_id=p_task AND (p_before IS NULL OR e.id<p_before) ORDER BY e.id DESC LIMIT 100) x;
 RETURN result;
END $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Employees: one creation workflow, mandatory e-mail, managers in the canonical command
-- ---------------------------------------------------------------------------------------------------------------
DO $$ DECLARE r record; d text; BEGIN
 FOR r IN SELECT * FROM (VALUES
  ('public.auth_save_employee(bigint,text,text,bigint,boolean)',
   E'  a:=app_private.actor();',
   E'  a:=app_private.actor();\n  -- РБ-028: a new employee is created only by the canonical admin_employee_save command (one form, mandatory e-mail)\n  IF p_employee_id IS NULL AND coalesce(current_setting(''app.employee_create'',true),'''')<>''canonical'' THEN RAISE EXCEPTION ''EMPLOYEE_CREATE_CANONICAL'' USING ERRCODE=''42501''; END IF;'),
  ('app_private.tasks_employee_save(jsonb,uuid)',
   E'IF NOT app_private.has_permission(''tasks.admin'') OR NOT app_private.has_permission(''employees.manage'') THEN RAISE EXCEPTION ''TASKS_DENIED'' USING ERRCODE=''42501'';END IF;',
   E'IF NOT app_private.has_permission(''employees.manage'') OR (NOT app_private.has_permission(''tasks.admin'') AND NOT (a.role=''manager'' AND p->>''id'' IS NULL AND p->>''department_id'' IS NULL AND p->>''manager_id'' IS NULL AND p->>''production_role'' IS NULL)) THEN RAISE EXCEPTION ''TASKS_DENIED'' USING ERRCODE=''42501'';END IF;'),
  ('app_private.task_dispatch_20261119s6(text,jsonb,uuid)',
   E'  IF p_args ? ''email'' AND p_args->>''email'' IS NOT NULL AND EXISTS(',
   E'  IF NOT app_private.has_permission(''employees.manage'') THEN RAISE EXCEPTION ''TASKS_DENIED'' USING ERRCODE=''42501''; END IF;\n  IF p_args ? ''email'' AND p_args->>''email'' IS NOT NULL AND EXISTS(')
 ) v(sig,anchor,replacement) LOOP
  d:=(SELECT definition FROM app_private.migration_202611210001_prior WHERE signature=r.sig);
  IF (length(d)-length(replace(d,r.anchor,'')))/length(r.anchor)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT %',r.sig; END IF;
  EXECUTE replace(d,r.anchor,r.replacement);
 END LOOP;
END $$;

ALTER FUNCTION app_private.ea_employee_save(jsonb,uuid) RENAME TO ea_employee_save_20261121;
CREATE FUNCTION app_private.ea_employee_save(p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE creating boolean:=(p_args->>'id') IS NULL; mail text:=regexp_replace(coalesce(p_args->>'email',''),'^\s+|\s+$','','g'); cur text; args jsonb:=p_args; r jsonb; BEGIN
 -- missing, null, empty and whitespace-only are all «no e-mail»
 IF creating AND mail='' THEN RAISE EXCEPTION 'EMAIL_REQUIRED'; END IF;
 IF mail<>'' AND (mail !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' OR length(mail)>254) THEN RAISE EXCEPTION 'INVALID_EMAIL'; END IF;
 IF mail<>'' AND EXISTS(SELECT FROM public."Employees" x WHERE x.email_normalized=lower(mail) AND x.id IS DISTINCT FROM (p_args->>'id')::bigint) THEN RAISE EXCEPTION 'EMAIL_TAKEN'; END IF;
 IF NOT creating AND p_args ? 'email' AND mail='' THEN
  SELECT email_normalized INTO cur FROM public."Employees" WHERE id=(p_args->>'id')::bigint;
  -- a recorded e-mail cannot be removed
  IF cur IS NOT NULL THEN RAISE EXCEPTION 'EMAIL_REQUIRED'; END IF;
  -- none before, none now (an employee from before РБ-028, e.g. a PIN account): the e-mail is not part of this edit
  args:=p_args-'email';
 ELSIF p_args ? 'email' THEN args:=p_args||jsonb_build_object('email',mail);
 END IF;
 IF creating THEN PERFORM set_config('app.employee_create','canonical',true); END IF;
 r:=app_private.ea_employee_save_20261121(args,p_op);
 PERFORM set_config('app.employee_create','',true);
 RETURN r;
END $$;

REVOKE ALL ON FUNCTION app_private.task_trash_readable(public."Tasks"),app_private.ea_employee_save(jsonb,uuid),app_private.ea_employee_save_20261121(jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
