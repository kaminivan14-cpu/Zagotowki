-- Plan 2, Stage 4 (task2.md РБ-028; У-017, У-018; П-5): employee e-mail (unique after trim + lower-case), 72-hour
-- single-use invitations stored only as SHA-256 hashes, employee access status, deactivation with counts / optional
-- reassignment / audit, and the data-quality report. Sign-in stays Supabase Auth e-mail + password (no Google, П-5);
-- password recovery stays the existing Supabase Auth recovery flow. The raw invitation token never reaches the
-- database: the employee-access Edge Function generates it, stores the hash and mails the link.
-- Existing employees are NOT modified by this migration (the e-mail column starts empty; filling it from Auth is an
-- explicit, owner-approved admin command after the quality report). Rollback: supabase/rollback/plan2/202611190006_rollback.sql.
BEGIN;

ALTER TABLE public."Employees" ADD COLUMN email text CHECK(email IS NULL OR (length(email)<=254 AND btrim(email) ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'));
ALTER TABLE public."Employees" ADD COLUMN email_normalized text GENERATED ALWAYS AS (lower(btrim(email))) STORED;
-- РБ-028: two employees with the same address (any case / surrounding spaces) are impossible, also under races.
CREATE UNIQUE INDEX employees_email_normalized ON public."Employees"(email_normalized) WHERE email_normalized IS NOT NULL;
ALTER TABLE public."Employees" ADD COLUMN deactivated_at timestamptz;
ALTER TABLE public."Employees" ADD COLUMN deactivated_by_employee_id bigint REFERENCES public."Employees";

CREATE TABLE app_private.employee_invitation_tokens(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 employee_id bigint NOT NULL REFERENCES public."Employees",
 email_normalized text NOT NULL,
 token_hash text NOT NULL UNIQUE CHECK(token_hash ~ '^[0-9a-f]{64}$'),   -- sha-256 hex of the emailed token
 created_by_employee_id bigint NOT NULL REFERENCES public."Employees",
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 consumed_at timestamptz,
 revoked_at timestamptz,
 revoke_reason text CHECK(revoke_reason IN ('resent','deactivated','email_changed')),
 CHECK(expires_at>created_at),
 CHECK(consumed_at IS NULL OR revoked_at IS NULL));
-- at most one usable invitation per employee
CREATE UNIQUE INDEX employee_invitation_open ON app_private.employee_invitation_tokens(employee_id) WHERE consumed_at IS NULL AND revoked_at IS NULL;
CREATE TABLE app_private.employee_access_events(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 employee_id bigint NOT NULL REFERENCES public."Employees",
 event_type text NOT NULL,
 actor_employee_id bigint REFERENCES public."Employees",
 metadata jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT clock_timestamp());
-- TEST mail sink (MAIL_TRANSPORT=sink): what would have been e-mailed, readable only with the service role.
CREATE TABLE app_private.mail_outbox(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 recipient text NOT NULL,
 subject text NOT NULL,
 body text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp());
REVOKE ALL ON app_private.employee_invitation_tokens,app_private.employee_access_events,app_private.mail_outbox FROM PUBLIC,anon,authenticated;
CREATE TRIGGER employee_access_events_immutable BEFORE UPDATE OR DELETE ON app_private.employee_access_events FOR EACH ROW EXECUTE FUNCTION app_private.task_append_only();

-- Who may manage an employee's access: the existing employee-management rule (tasks.admin + employees.manage, as in
-- admin_employee_save). No new rights are introduced.
CREATE FUNCTION app_private.ea_manager(p_actor uuid) RETURNS public."Employees" LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 SELECT * INTO a FROM public."Employees" WHERE auth_user_id=p_actor AND active IS TRUE AND archived_at IS NULL;
 IF NOT FOUND OR NOT app_private.role_has_permission(a.role,'tasks.admin') OR NOT app_private.role_has_permission(a.role,'employees.manage') THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 RETURN a;
END $$;
CREATE FUNCTION app_private.ea_event(p_employee bigint,p_type text,p_actor bigint,p_meta jsonb) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 INSERT INTO app_private.employee_access_events(employee_id,event_type,actor_employee_id,metadata) VALUES(p_employee,p_type,p_actor,coalesce(p_meta,'{}'))
$$;
-- Invited / Active / Deactivated (РБ-028), derived from the employee row, its Auth link and its invitations.
CREATE FUNCTION app_private.ea_status(e public."Employees") RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN e.active IS NOT TRUE OR e.archived_at IS NOT NULL THEN 'deactivated'
  WHEN e.auth_user_id IS NOT NULL THEN 'active'
  WHEN EXISTS(SELECT FROM app_private.employee_invitation_tokens i WHERE i.employee_id=e.id AND i.consumed_at IS NULL AND i.revoked_at IS NULL) THEN 'invited'
  ELSE 'no_access' END
$$;

-- Step 1 of an invitation (service role, called by the employee-access Edge Function after it verified the caller's
-- session): checks rights, stores the normalized e-mail, revokes the previous open invitation (resend) and stores the
-- hash of the new token, valid for 72 hours.
CREATE FUNCTION public.employee_access_invite(p_actor uuid,p_employee bigint,p_email text,p_token_hash text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; e public."Employees"; norm text:=lower(btrim(coalesce(p_email,''))); i app_private.employee_invitation_tokens; resent integer; BEGIN
 a:=app_private.ea_manager(p_actor);
 SELECT * INTO e FROM public."Employees" WHERE id=p_employee FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_EMPLOYEE'; END IF;
 IF e.active IS NOT TRUE OR e.archived_at IS NOT NULL THEN RAISE EXCEPTION 'EMPLOYEE_DEACTIVATED'; END IF;
 IF e.auth_user_id IS NOT NULL THEN RAISE EXCEPTION 'EMPLOYEE_ALREADY_ACTIVE'; END IF;
 IF norm !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' OR length(norm)>254 THEN RAISE EXCEPTION 'INVALID_EMAIL'; END IF;
 IF coalesce(p_token_hash,'') !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
 IF EXISTS(SELECT FROM public."Employees" x WHERE x.email_normalized=norm AND x.id<>e.id) THEN RAISE EXCEPTION 'EMAIL_TAKEN'; END IF;
 -- an Auth account with this address that belongs to someone else is never taken over
 IF EXISTS(SELECT FROM auth.users u WHERE lower(u.email)=norm AND EXISTS(SELECT FROM public."Employees" x WHERE x.auth_user_id=u.id AND x.id<>e.id)) THEN RAISE EXCEPTION 'EMAIL_TAKEN'; END IF;
 IF e.email_normalized IS DISTINCT FROM norm THEN
  UPDATE app_private.employee_invitation_tokens SET revoked_at=clock_timestamp(),revoke_reason='email_changed' WHERE employee_id=e.id AND consumed_at IS NULL AND revoked_at IS NULL;
  UPDATE public."Employees" SET email=btrim(p_email) WHERE id=e.id;
 END IF;
 UPDATE app_private.employee_invitation_tokens SET revoked_at=clock_timestamp(),revoke_reason='resent' WHERE employee_id=e.id AND consumed_at IS NULL AND revoked_at IS NULL;
 GET DIAGNOSTICS resent=ROW_COUNT;
 INSERT INTO app_private.employee_invitation_tokens(employee_id,email_normalized,token_hash,created_by_employee_id,expires_at)
 VALUES(e.id,norm,p_token_hash,a.id,clock_timestamp()+interval '72 hours') RETURNING * INTO i;
 PERFORM app_private.ea_event(e.id,CASE WHEN resent>0 THEN 'INVITATION_RESENT' ELSE 'INVITATION_CREATED' END,a.id,jsonb_build_object('invitation_id',i.id,'expires_at',i.expires_at));
 PERFORM app_private.task_admin_audit_as('employee',e.id::text,CASE WHEN resent>0 THEN 'invitation_resent' ELSE 'invitation_created' END,NULL,jsonb_build_object('expires_at',i.expires_at),a.id);
 RETURN jsonb_build_object('invitation_id',i.id,'employee_id',e.id,'name',e.name,'email',btrim(p_email),'expires_at',i.expires_at,'resent',resent>0);
END $$;

-- Acceptance (public link → Edge Function, service role). check: is this token usable and for whom; finish: atomically
-- consume it and link the Auth account (single use — a second finish with the same token fails).
CREATE FUNCTION public.employee_access_accept_check(p_token_hash text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i app_private.employee_invitation_tokens; e public."Employees"; BEGIN
 SELECT * INTO i FROM app_private.employee_invitation_tokens WHERE token_hash=p_token_hash;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','invalid'); END IF;
 SELECT * INTO e FROM public."Employees" WHERE id=i.employee_id;
 RETURN jsonb_build_object('state',CASE WHEN i.consumed_at IS NOT NULL THEN 'used' WHEN i.revoked_at IS NOT NULL THEN 'revoked' WHEN i.expires_at<=clock_timestamp() THEN 'expired'
   WHEN e.active IS NOT TRUE OR e.archived_at IS NOT NULL THEN 'revoked' WHEN e.auth_user_id IS NOT NULL THEN 'used' ELSE 'valid' END,
  'email',CASE WHEN i.consumed_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>clock_timestamp() THEN i.email_normalized END,'employee_id',i.employee_id,
  -- an existing Auth account with the invited address that no other employee uses: its password is set instead of
  -- creating a second account
  'auth_user_id',(SELECT u.id FROM auth.users u WHERE lower(u.email)=i.email_normalized AND NOT EXISTS(SELECT FROM public."Employees" x WHERE x.auth_user_id=u.id AND x.id<>i.employee_id) LIMIT 1));
END $$;
CREATE FUNCTION public.employee_access_accept_finish(p_token_hash text,p_auth_user uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i app_private.employee_invitation_tokens; e public."Employees"; BEGIN
 SELECT * INTO i FROM app_private.employee_invitation_tokens WHERE token_hash=p_token_hash FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVITATION_INVALID'; END IF;
 IF i.consumed_at IS NOT NULL THEN RAISE EXCEPTION 'INVITATION_USED'; END IF;
 IF i.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'INVITATION_REVOKED'; END IF;
 IF i.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'INVITATION_EXPIRED'; END IF;
 SELECT * INTO e FROM public."Employees" WHERE id=i.employee_id FOR UPDATE;
 IF e.active IS NOT TRUE OR e.archived_at IS NOT NULL THEN RAISE EXCEPTION 'INVITATION_REVOKED'; END IF;
 IF e.auth_user_id IS NOT NULL AND e.auth_user_id<>p_auth_user THEN RAISE EXCEPTION 'INVITATION_USED'; END IF;
 IF NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p_auth_user AND lower(u.email)=i.email_normalized) THEN RAISE EXCEPTION 'INVITATION_EMAIL_MISMATCH'; END IF;
 IF EXISTS(SELECT FROM public."Employees" x WHERE x.auth_user_id=p_auth_user AND x.id<>e.id) THEN RAISE EXCEPTION 'EMAIL_TAKEN'; END IF;
 UPDATE public."Employees" SET auth_user_id=p_auth_user WHERE id=e.id;
 UPDATE app_private.employee_invitation_tokens SET consumed_at=clock_timestamp() WHERE id=i.id;
 PERFORM app_private.ea_event(e.id,'INVITATION_ACCEPTED',NULL,jsonb_build_object('invitation_id',i.id));
 RETURN jsonb_build_object('employee_id',e.id,'email',i.email_normalized);
END $$;
CREATE FUNCTION public.employee_access_outbox_put(p_recipient text,p_subject text,p_body text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 INSERT INTO app_private.mail_outbox(recipient,subject,body) VALUES(p_recipient,p_subject,p_body)
$$;
-- Which Auth user the Edge Function bans (deactivated employee) or unbans (reactivated employee).
CREATE FUNCTION public.employee_access_session_target(p_actor uuid,p_employee bigint) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; e public."Employees"; BEGIN
 a:=app_private.ea_manager(p_actor);
 SELECT * INTO e FROM public."Employees" WHERE id=p_employee;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_EMPLOYEE'; END IF;
 RETURN jsonb_build_object('employee_id',e.id,'auth_user_id',e.auth_user_id,'active',e.active IS TRUE AND e.archived_at IS NULL);
END $$;
-- Ban / unban bookkeeping after the Edge Function changed the Auth user (deactivation revokes sessions, U-018).
CREATE FUNCTION public.employee_access_sessions_revoked(p_actor uuid,p_employee bigint,p_revoked boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.ea_manager(p_actor);
 PERFORM app_private.ea_event(p_employee,CASE WHEN p_revoked THEN 'SESSIONS_REVOKED' ELSE 'SIGN_IN_RESTORED' END,a.id,'{}');
END $$;

-- Admin audit helper with an explicit actor (service-role paths have no auth.uid()).
CREATE FUNCTION app_private.task_admin_audit_as(p_entity text,p_id text,p_action text,p_old jsonb,p_new jsonb,p_actor bigint) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 INSERT INTO public."Task_admin_events"(actor_employee_id,entity,entity_id,action,old_value,new_value,operation_id) VALUES(p_actor,p_entity,p_id,p_action,p_old,p_new,gen_random_uuid())
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Deactivation instead of deletion (У-018), through tasks_command (authenticated administrator). Preview shows the
-- active tasks and recurring templates of the employee; reassignment is explicit and optional. The employee row,
-- tasks, comments and history stay; has_permission() already refuses every request of an inactive employee at once,
-- and the Edge Function then bans the Auth user so no new session / refresh is possible.
-- ---------------------------------------------------------------------------------------------------------------
CREATE FUNCTION public.tasks_employee_deactivation_preview(p_employee bigint) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 IF NOT app_private.has_permission('tasks.admin') OR NOT app_private.has_permission('employees.manage') THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('employee_id',p_employee,
  'active_tasks',(SELECT count(*) FROM public."Tasks" WHERE assigned_to_employee_id=p_employee AND deleted_at IS NULL AND status NOT IN ('completed','cancelled')),
  'blocked_tasks',(SELECT count(*) FROM public."Tasks" WHERE assigned_to_employee_id=p_employee AND deleted_at IS NULL AND status IN ('in_progress','paused','pending_approval')),
  'recurring_templates',(SELECT count(*) FROM public."Recurring_templates" WHERE assigned_to_employee_id=p_employee AND deleted_at IS NULL),
  'reports',(SELECT count(*) FROM app_private.org_assignments(app_private.task_today()) WHERE manager_employee_id=p_employee));
END $$;
CREATE FUNCTION app_private.ea_command(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; e public."Employees"; dest bigint; tdest bigint; x public."Tasks"; b jsonb; moved integer:=0; moved_t integer:=0; BEGIN
 a:=app_private.task_actor();
 IF NOT app_private.has_permission('tasks.admin') OR NOT app_private.has_permission('employees.manage') THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 SELECT * INTO e FROM public."Employees" WHERE id=(p_args->>'employee_id')::bigint FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_EMPLOYEE'; END IF;
 IF e.id=a.id THEN RAISE EXCEPTION 'SELF_DEACTIVATION'; END IF;
 IF p_action='employee_deactivate' THEN
  IF e.active IS NOT TRUE THEN RETURN jsonb_build_object('employee_id',e.id,'status','deactivated','already',true); END IF;
  dest:=(p_args->>'reassign_tasks_to')::bigint; tdest:=(p_args->>'reassign_templates_to')::bigint;
  IF dest=e.id OR tdest=e.id THEN RAISE EXCEPTION 'INVALID_ASSIGNEE'; END IF;
  IF dest IS NOT NULL THEN
   PERFORM app_private.task_assignee_check(dest);
   -- work in progress cannot move silently: it must be paused/resolved first (existing assign rule)
   IF EXISTS(SELECT FROM public."Tasks" WHERE assigned_to_employee_id=e.id AND deleted_at IS NULL AND status IN ('in_progress','paused','pending_approval')) THEN RAISE EXCEPTION 'TASK_STATE_CONFLICT'; END IF;
   FOR x IN SELECT * FROM public."Tasks" WHERE assigned_to_employee_id=e.id AND deleted_at IS NULL AND status NOT IN ('completed','cancelled') FOR UPDATE LOOP
    b:=to_jsonb(x);
    UPDATE public."Tasks" SET assigned_to_employee_id=dest,department_id=(SELECT department_id FROM app_private.org_assignments(app_private.task_today()) WHERE employee_id=dest),
     planned_date=NULL,planned_start_at=NULL,status=CASE WHEN status='backlog' THEN 'backlog' ELSE 'unplanned' END,version=version+1,updated_at=clock_timestamp() WHERE id=x.id;
    PERFORM app_private.task_event(x.id,'TASK_ASSIGNED',p_op,b,jsonb_build_object('reason','employee_deactivated','previous_assignee',e.id));
    moved:=moved+1;
   END LOOP;
  END IF;
  IF tdest IS NOT NULL THEN
   PERFORM app_private.task_assignee_check(tdest);
   UPDATE public."Recurring_templates" SET assigned_to_employee_id=tdest,version=version+1,updated_at=clock_timestamp() WHERE assigned_to_employee_id=e.id AND deleted_at IS NULL;
   GET DIAGNOSTICS moved_t=ROW_COUNT;
   PERFORM app_private.rt_propagate(r.id,p_op,false) FROM public."Recurring_templates" r WHERE r.assigned_to_employee_id=tdest AND r.deleted_at IS NULL;
  END IF;
  UPDATE public."Employees" SET active=false,deactivated_at=clock_timestamp(),deactivated_by_employee_id=a.id WHERE id=e.id;
  UPDATE app_private.employee_invitation_tokens SET revoked_at=clock_timestamp(),revoke_reason='deactivated' WHERE employee_id=e.id AND consumed_at IS NULL AND revoked_at IS NULL;
  PERFORM app_private.ea_event(e.id,'DEACTIVATED',a.id,jsonb_build_object('reassigned_tasks',moved,'reassigned_templates',moved_t,'tasks_to',dest,'templates_to',tdest));
  PERFORM app_private.task_admin_audit('employee',e.id::text,'deactivated',jsonb_build_object('active',true),jsonb_build_object('active',false,'reassigned_tasks',moved,'reassigned_templates',moved_t,'tasks_to',dest,'templates_to',tdest),p_op);
  RETURN jsonb_build_object('employee_id',e.id,'status','deactivated','reassigned_tasks',moved,'reassigned_templates',moved_t,'auth_user',e.auth_user_id IS NOT NULL);
 ELSIF p_action='employee_reactivate' THEN
  IF e.active IS TRUE THEN RETURN jsonb_build_object('employee_id',e.id,'status',app_private.ea_status(e),'already',true); END IF;
  IF e.archived_at IS NOT NULL THEN RAISE EXCEPTION 'EMPLOYEE_ARCHIVED'; END IF;
  UPDATE public."Employees" SET active=true,deactivated_at=NULL,deactivated_by_employee_id=NULL WHERE id=e.id RETURNING * INTO e;
  PERFORM app_private.ea_event(e.id,'REACTIVATED',a.id,'{}');
  PERFORM app_private.task_admin_audit('employee',e.id::text,'reactivated',jsonb_build_object('active',false),jsonb_build_object('active',true),p_op);
  RETURN jsonb_build_object('employee_id',e.id,'status',app_private.ea_status(e),'auth_user',e.auth_user_id IS NOT NULL);
 END IF;
 RAISE EXCEPTION 'INVALID_ACTION';
END $$;

-- Directory of access states for the admin panel (status, e-mail, open invitation expiry) — no tokens, no hashes.
CREATE FUNCTION public.tasks_employee_access() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 IF NOT app_private.has_permission('tasks.admin') OR NOT app_private.has_permission('employees.manage') THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'email',e.email,'status',app_private.ea_status(e),'deactivated_at',e.deactivated_at,
   'invitation_expires_at',(SELECT max(i.expires_at) FROM app_private.employee_invitation_tokens i WHERE i.employee_id=e.id AND i.consumed_at IS NULL AND i.revoked_at IS NULL),
   'last_event',(SELECT jsonb_build_object('type',v.event_type,'at',v.created_at) FROM app_private.employee_access_events v WHERE v.employee_id=e.id ORDER BY v.id DESC LIMIT 1)) ORDER BY e.name),'[]')
  FROM public."Employees" e);
END $$;

-- РБ-028 «перевірити наявних користувачів»: read-only discrepancy report for the owner (no data is changed).
CREATE FUNCTION public.tasks_employee_quality_report() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 IF NOT app_private.has_permission('tasks.admin') OR NOT app_private.has_permission('employees.manage') THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 RETURN (WITH base AS (
   SELECT e.*,u.email AS auth_email,lower(btrim(u.email)) AS auth_norm,
    (SELECT manager_employee_id FROM app_private.org_assignments(app_private.task_today()) o WHERE o.employee_id=e.id) AS manager_id
   FROM public."Employees" e LEFT JOIN auth.users u ON u.id=e.auth_user_id)
  SELECT jsonb_build_object('employees',count(*),'issues',coalesce(jsonb_agg(jsonb_build_object('employee_id',b.id,'name',b.name,'role',b.role,'active',b.active AND b.archived_at IS NULL,'problems',b.problems)) FILTER (WHERE cardinality(b.problems)>0),'[]'))
  FROM (SELECT base.*,array_remove(ARRAY[
    CASE WHEN active IS TRUE AND archived_at IS NULL AND auth_user_id IS NULL AND email IS NULL THEN 'NO_EMAIL_NO_LOGIN' END,
    CASE WHEN auth_user_id IS NOT NULL AND auth_email IS NULL THEN 'AUTH_USER_MISSING' END,
    CASE WHEN auth_email IS NOT NULL AND auth_norm !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN 'AUTH_EMAIL_INVALID' END,
    CASE WHEN auth_norm LIKE '%@pin.%.invalid' OR auth_norm LIKE '%.invalid' THEN 'PIN_OR_SYNTHETIC_LOGIN' END,
    CASE WHEN email IS NOT NULL AND auth_norm IS NOT NULL AND email_normalized<>auth_norm THEN 'EMAIL_DIFFERS_FROM_AUTH' END,
    CASE WHEN email IS NULL AND auth_email IS NOT NULL THEN 'EMAIL_ONLY_IN_AUTH' END,
    CASE WHEN EXISTS(SELECT FROM base x WHERE x.id<>base.id AND coalesce(x.email_normalized,x.auth_norm)=coalesce(base.email_normalized,base.auth_norm)) THEN 'DUPLICATE_EMAIL' END,
    CASE WHEN active IS TRUE AND archived_at IS NULL AND manager_id IS NULL AND role NOT IN ('owner') THEN 'NO_MANAGER' END,
    CASE WHEN NOT EXISTS(SELECT FROM app_private.role_permissions p WHERE p.role=base.role) THEN 'ROLE_WITHOUT_PERMISSIONS' END,
    CASE WHEN (active IS NOT TRUE OR archived_at IS NOT NULL) AND auth_user_id IS NOT NULL THEN 'INACTIVE_WITH_LOGIN' END
   ],NULL) AS problems FROM base) b);
END $$;
-- Fills Employees.email from the linked Auth account — only after the owner reviewed the report; dry run first.
CREATE FUNCTION app_private.ea_email_sync(p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; rows jsonb; BEGIN
 a:=app_private.task_actor();
 IF NOT app_private.has_permission('tasks.admin') OR NOT app_private.has_permission('employees.manage') THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 IF p_args-ARRAY['execute']<>'{}' OR jsonb_typeof(p_args->'execute') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('employee_id',e.id,'email',u.email) ORDER BY e.id),'[]') INTO rows
 FROM public."Employees" e JOIN auth.users u ON u.id=e.auth_user_id
 WHERE e.email IS NULL AND u.email IS NOT NULL AND lower(u.email) !~ '\.invalid$' AND lower(btrim(u.email)) ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'
  AND NOT EXISTS(SELECT FROM public."Employees" x WHERE x.email_normalized=lower(btrim(u.email)));
 IF (p_args->>'execute')::boolean THEN
  UPDATE public."Employees" e SET email=x->>'email' FROM jsonb_array_elements(rows) x WHERE e.id=(x->>'employee_id')::bigint;
  PERFORM app_private.task_admin_audit('employee','*','email_synced',NULL,jsonb_build_object('count',jsonb_array_length(rows)),p_op);
 END IF;
 RETURN jsonb_build_object('execute',(p_args->>'execute')::boolean,'employees',rows);
END $$;

ALTER FUNCTION app_private.task_validate_args(text,jsonb) RENAME TO task_validate_args_20261119s5;
CREATE FUNCTION app_private.task_validate_args(p_action text,p_args jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF p_action IN ('employee_deactivate','employee_reactivate') THEN
  IF p_args-ARRAY['employee_id','reassign_tasks_to','reassign_templates_to']<>'{}' OR (p_action='employee_reactivate' AND p_args-'employee_id'<>'{}') THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF; RETURN;
 ELSIF p_action='employee_email_sync' THEN RETURN;
 ELSIF p_action='admin_employee_save' THEN
  IF p_args ? 'email' AND p_args->'email'<>'null'::jsonb AND jsonb_typeof(p_args->'email')<>'string' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  PERFORM app_private.task_validate_args_20261119s5(p_action,p_args-'email'); RETURN;
 END IF;
 PERFORM app_private.task_validate_args_20261119s5(p_action,p_args);
END $$;
ALTER FUNCTION app_private.task_dispatch(text,jsonb,uuid) RENAME TO task_dispatch_20261119s5;
CREATE FUNCTION app_private.task_dispatch(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_action IN ('employee_deactivate','employee_reactivate') THEN RETURN app_private.ea_command(p_action,p_args,p_op); END IF;
 IF p_action='employee_email_sync' THEN RETURN app_private.ea_email_sync(p_args,p_op); END IF;
 -- unified employee form (РБ-028): e-mail + organisation structure (D-56)
 IF p_action='admin_employee_save' THEN
  IF p_args ? 'email' AND p_args->>'email' IS NOT NULL AND EXISTS(SELECT FROM public."Employees" x WHERE x.email_normalized=lower(btrim(p_args->>'email')) AND x.id IS DISTINCT FROM (p_args->>'id')::bigint) THEN RAISE EXCEPTION 'EMAIL_TAKEN'; END IF;
  RETURN app_private.ea_employee_save(p_args,p_op);
 END IF;
 RETURN app_private.task_dispatch_20261119s5(p_action,p_args,p_op);
END $$;
-- D-56: once organisation-structure versions exist, Employees.department_id and Employee_reporting_lines are guarded
-- (ORG_USE_VERSION). The employee row is then saved with its legacy structure values unchanged, and a requested
-- department / direct manager that differs from the effective structure is written the way organization_move_department
-- already does it: a same-day revision of the current version (validated, previous one archived), requiring the existing
-- organization.manage right. A new employee is also added to scheduled future versions that do not know them yet.
CREATE FUNCTION app_private.ea_structure_assign(p_employee bigint,p_dep bigint,p_manager bigint,p_op uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; eff record; created jsonb; vid bigint; BEGIN
 a:=app_private.task_actor();
 PERFORM pg_advisory_xact_lock(20261008,1);
 PERFORM app_private.org_activate_due();
 SELECT department_id,manager_employee_id INTO eff FROM app_private.org_assignments(app_private.task_today()) WHERE employee_id=p_employee;
 IF eff.department_id IS NOT DISTINCT FROM p_dep AND eff.manager_employee_id IS NOT DISTINCT FROM p_manager THEN RETURN false; END IF;
 IF NOT app_private.has_permission('organization.manage') THEN RAISE EXCEPTION 'ORG_USE_VERSION'; END IF;
 IF p_dep IS NOT NULL AND NOT EXISTS(SELECT FROM public."Departments" WHERE id=p_dep AND active) THEN RAISE EXCEPTION 'INVALID_DEPARTMENT'; END IF;
 IF p_manager=p_employee THEN RAISE EXCEPTION 'REPORTING_CYCLE'; END IF;
 IF p_manager IS NOT NULL AND NOT EXISTS(SELECT FROM public."Employees" WHERE id=p_manager AND active AND archived_at IS NULL) THEN RAISE EXCEPTION 'INVALID_MANAGER'; END IF;
 created:=public.organization_command('create',jsonb_build_object('name','Працівник · '||app_private.task_today(),'reason','admin_employee_save'),gen_random_uuid());
 vid:=(created->>'id')::bigint;
 INSERT INTO public.organization_structure_assignments(structure_version_id,employee_id,department_id,manager_employee_id) VALUES(vid,p_employee,p_dep,p_manager)
 ON CONFLICT(structure_version_id,employee_id) DO UPDATE SET department_id=EXCLUDED.department_id,manager_employee_id=EXCLUDED.manager_employee_id;
 DELETE FROM public.organization_structure_directors WHERE structure_version_id=vid AND employee_id=p_employee AND department_id IS DISTINCT FROM p_dep;
 PERFORM app_private.org_validate(vid);
 UPDATE public.organization_structure_versions SET status='archived',effective_to=CASE WHEN effective_from<app_private.task_today() THEN app_private.task_today() ELSE NULL END WHERE status='active';
 UPDATE public.organization_structure_versions SET status='active',effective_from=app_private.task_today(),activated_at=clock_timestamp() WHERE id=vid;
 INSERT INTO public.organization_structure_assignments(structure_version_id,employee_id,department_id,manager_employee_id)
 SELECT v.id,p_employee,p_dep,p_manager FROM public.organization_structure_versions v WHERE v.status='scheduled' AND v.effective_from>app_private.task_today()
 ON CONFLICT(structure_version_id,employee_id) DO NOTHING;
 INSERT INTO app_private.organization_structure_events(structure_version_id,actor_employee_id,action,before_value,after_value,reason)
 VALUES(vid,a.id,'employee_assignment',jsonb_build_object('department_id',eff.department_id,'manager_employee_id',eff.manager_employee_id),jsonb_build_object('employee_id',p_employee,'department_id',p_dep,'manager_employee_id',p_manager),'admin_employee_save');
 RETURN true;
END $$;
CREATE FUNCTION app_private.ea_employee_save(p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r jsonb; norm text:=lower(btrim(p_args->>'email')); old text; versions boolean; e public."Employees"; eid bigint; args jsonb:=p_args-'email'; legacy_manager bigint; dep bigint; BEGIN
 versions:=EXISTS(SELECT FROM public.organization_structure_versions WHERE status IN ('active','scheduled','archived'));
 IF versions THEN
  SELECT * INTO e FROM public."Employees" WHERE id=(p_args->>'id')::bigint;
  SELECT manager_employee_id INTO legacy_manager FROM public."Employee_reporting_lines" WHERE employee_id=e.id AND effective_from<=app_private.task_today() AND (effective_to IS NULL OR effective_to>app_private.task_today()) ORDER BY effective_from DESC LIMIT 1;
  -- the guarded legacy values pass through unchanged; the structure is handled below
  args:=args||jsonb_build_object('department_id',e.department_id,'manager_id',legacy_manager);
 END IF;
 r:=app_private.task_dispatch_20261119s5('admin_employee_save',args,p_op);
 eid:=(r->>'id')::bigint;
 IF versions AND (p_args ? 'department_id' OR p_args ? 'manager_id') THEN
  dep:=CASE WHEN p_args ? 'department_id' THEN (p_args->>'department_id')::bigint ELSE (SELECT department_id FROM app_private.org_assignments(app_private.task_today()) WHERE employee_id=eid) END;
  IF app_private.ea_structure_assign(eid,dep,
    CASE WHEN p_args ? 'manager_id' THEN (p_args->>'manager_id')::bigint ELSE (SELECT manager_employee_id FROM app_private.org_assignments(app_private.task_today()) WHERE employee_id=eid) END,p_op) THEN
   -- production role follows the department, as tasks_employee_save does for the legacy column
   UPDATE public."Employees" SET production_role=CASE WHEN EXISTS(SELECT FROM public."Departments" WHERE id=dep AND code='production') THEN p_args->>'production_role' END WHERE id=eid;
   PERFORM app_private.task_admin_audit('employee',eid::text,'structure_assignment',NULL,jsonb_build_object('department_id',dep,'manager_id',p_args->'manager_id'),p_op);
  END IF;
 END IF;
 IF NOT (p_args ? 'email') THEN RETURN r; END IF;
 SELECT email_normalized INTO old FROM public."Employees" WHERE id=eid;
 IF norm IS NOT NULL AND norm !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN RAISE EXCEPTION 'INVALID_EMAIL'; END IF;
 -- a linked Auth login keeps its address; changing it is an Auth operation, not a form field
 IF EXISTS(SELECT FROM public."Employees" x JOIN auth.users u ON u.id=x.auth_user_id WHERE x.id=eid AND lower(u.email)<>coalesce(norm,'')) THEN RAISE EXCEPTION 'EMAIL_LINKED_LOGIN'; END IF;
 UPDATE public."Employees" SET email=nullif(btrim(p_args->>'email'),'') WHERE id=eid;
 IF old IS DISTINCT FROM norm THEN
  UPDATE app_private.employee_invitation_tokens SET revoked_at=clock_timestamp(),revoke_reason='email_changed' WHERE employee_id=eid AND consumed_at IS NULL AND revoked_at IS NULL;
  PERFORM app_private.task_admin_audit('employee',eid::text,'email_changed',jsonb_build_object('email',old),jsonb_build_object('email',norm),p_op);
 END IF;
 RETURN r;
END $$;

DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid::regprocedure sig,p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE (n.nspname='app_private' AND (p.proname LIKE 'ea\_%' OR p.proname IN ('task_admin_audit_as','task_dispatch','task_validate_args')))
     OR (n.nspname='public' AND (p.proname LIKE 'employee\_access\_%' OR p.proname IN ('tasks_employee_deactivation_preview','tasks_employee_access','tasks_employee_quality_report')))
 LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',f.sig);
  IF f.proname IN ('tasks_employee_deactivation_preview','tasks_employee_access','tasks_employee_quality_report') THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',f.sig); END IF;
  IF f.proname LIKE 'employee\_access\_%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',f.sig); END IF;
 END LOOP;
END $$;
COMMIT;
