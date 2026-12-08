-- P-6 — OWNER > ADMINISTRATOR > every other role (owner decision 2026-11-21).
--
-- 1. Effective permissions: owner ⊇ administrator (owner lacked worktime.access/.correct/.export/.read.all/.read.scope)
--    plus two owner-exclusive permissions that are enforced below:
--      access.owner.manage — create, promote to, edit, deactivate, archive, restore, link or invite an OWNER account;
--      access.admin.manage — the same for ADMINISTRATOR accounts (assigning and revoking administrator privileges).
-- 2. One guard, app_private.account_authority(actor, target, new_role, new_active), is called by every account path:
--    auth_save_employee (all create/edit/role/active changes incl. the Work admin form and Plan 2 ea_employee_save),
--    auth_employee_lifecycle, auth_link_employee (operator linking), auth_invite_command (legacy invitations, only if
--    installed), ea_command (Plan 2 deactivate/reactivate), employee_access_invite and employee_access_session_target
--    (Plan 2 invitations and session revoke/restore). It also refuses a self role change and removing the last active
--    linked owner (LAST_OWNER) under the existing account lock (pg_advisory_xact_lock(20260923,1)).
-- 3. Owner parity in legacy production-plan functions that exempted only 'administrator' from the location check.
-- The permission matrix stays editable only by migrations (no client grant, no function writes role_permissions).
-- Existing accounts keep their roles: nobody is promoted or demoted. Rollback: supabase/rollback/plan2/202611190008_rollback.sql
BEGIN;
-- exact previous definitions, so the rollback restores them in any environment
CREATE TABLE app_private.migration_202611190008_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202611190008_prior FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE app_private.migration_202611190008_permissions(role text NOT NULL, permission text NOT NULL, PRIMARY KEY(role,permission));
REVOKE ALL ON app_private.migration_202611190008_permissions FROM PUBLIC,anon,authenticated,service_role;

-- 1. permissions (only additions; the inserted rows are recorded for the rollback)
WITH added AS (
 INSERT INTO app_private.role_permissions(role,permission)
 SELECT 'owner',permission FROM app_private.role_permissions WHERE role='administrator'
 UNION SELECT 'owner','access.owner.manage' UNION SELECT 'owner','access.admin.manage'
 ON CONFLICT DO NOTHING RETURNING role,permission)
INSERT INTO app_private.migration_202611190008_permissions SELECT role,permission FROM added;

-- 2. the guard
CREATE FUNCTION app_private.account_authority(p_actor public."Employees",p_target public."Employees",p_new_role text,p_new_active boolean)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_actor.id IS NULL THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 IF p_target.id IS NOT NULL AND p_target.id=p_actor.id AND p_new_role IS DISTINCT FROM p_actor.role THEN
  RAISE EXCEPTION 'SELF_ROLE_CHANGE' USING ERRCODE='42501'; END IF;
 IF (p_target.role='owner' OR p_new_role='owner') AND NOT app_private.role_has_permission(p_actor.role,'access.owner.manage') THEN
  RAISE EXCEPTION 'OWNER_ONLY' USING ERRCODE='42501'; END IF;
 IF (p_target.role='administrator' OR p_new_role='administrator') AND NOT app_private.role_has_permission(p_actor.role,'access.admin.manage') THEN
  RAISE EXCEPTION 'OWNER_ONLY' USING ERRCODE='42501'; END IF;
 IF p_target.role='owner' AND p_target.active IS TRUE AND p_target.archived_at IS NULL
  AND (p_new_role IS DISTINCT FROM 'owner' OR p_new_active IS NOT TRUE)
  AND NOT EXISTS(SELECT FROM public."Employees" x WHERE x.role='owner' AND x.active IS TRUE AND x.archived_at IS NULL
   AND x.auth_user_id IS NOT NULL AND x.id<>p_target.id) THEN
  RAISE EXCEPTION 'LAST_OWNER' USING ERRCODE='42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION app_private.account_authority(public."Employees",public."Employees",text,boolean) FROM PUBLIC,anon,authenticated,service_role;

-- 3. insert the guard into every account path (exact anchors; SCHEMA_DRIFT stops the migration if a body differs)
DO $$ DECLARE r record; d text; changed text; BEGIN
 FOR r IN SELECT * FROM (VALUES
  ('public.auth_save_employee(bigint,text,text,bigint,boolean)', true,
   E'  IF a.role=''manager'' AND (p_role NOT IN',
   E'  PERFORM app_private.account_authority(a,target,p_role,p_active);\n  IF a.role=''manager'' AND (p_role NOT IN'),
  ('public.auth_employee_lifecycle(bigint,text)', true,
   E'  IF p_action IN (''activate'',''deactivate'') THEN',
   E'  PERFORM app_private.account_authority(a,target,target.role,CASE p_action WHEN ''activate'' THEN true WHEN ''restore'' THEN target.active ELSE false END);\n  IF p_action IN (''activate'',''deactivate'') THEN'),
  ('public.auth_link_employee(uuid,bigint,uuid)', true,
   E'  IF a.role=''manager'' AND (target.role NOT IN',
   E'  PERFORM app_private.account_authority(a,target,target.role,true);\n  IF a.role=''manager'' AND (target.role NOT IN'),
  ('public.auth_invite_command(uuid,bigint,text,text,uuid,uuid,text)', false,
   E' IF p_action=''begin'' THEN',
   E' PERFORM app_private.account_authority(a,e,e.role,true);\n IF p_action=''begin'' THEN'),
  ('app_private.ea_command(text,jsonb,uuid)', true,
   E' IF e.id=a.id THEN RAISE EXCEPTION ''SELF_DEACTIVATION''; END IF;',
   E' IF e.id=a.id THEN RAISE EXCEPTION ''SELF_DEACTIVATION''; END IF;\n PERFORM pg_advisory_xact_lock(20260923,1);\n PERFORM app_private.account_authority(a,e,e.role,p_action=''employee_reactivate'');'),
  ('public.employee_access_invite(uuid,bigint,text,text)', true,
   E' IF e.active IS NOT TRUE OR e.archived_at IS NOT NULL THEN RAISE EXCEPTION ''EMPLOYEE_DEACTIVATED''; END IF;',
   E' PERFORM app_private.account_authority(a,e,e.role,true);\n IF e.active IS NOT TRUE OR e.archived_at IS NOT NULL THEN RAISE EXCEPTION ''EMPLOYEE_DEACTIVATED''; END IF;'),
  ('public.employee_access_session_target(uuid,bigint)', true,
   E' RETURN jsonb_build_object(''employee_id'',e.id,''auth_user_id''',
   E' PERFORM app_private.account_authority(a,e,e.role,e.active IS TRUE AND e.archived_at IS NULL);\n RETURN jsonb_build_object(''employee_id'',e.id,''auth_user_id''')
 ) v(sig,required,anchor,replacement) LOOP
  IF to_regprocedure(r.sig) IS NULL THEN
   IF r.required THEN RAISE EXCEPTION 'SCHEMA_DRIFT % missing',r.sig; END IF;
   CONTINUE;
  END IF;
  d:=pg_get_functiondef(to_regprocedure(r.sig));
  IF (length(d)-length(replace(d,r.anchor,'')))/length(r.anchor)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT %',r.sig; END IF;
  INSERT INTO app_private.migration_202611190008_prior VALUES(r.sig,d);
  changed:=replace(d,r.anchor,r.replacement);
  EXECUTE changed;
 END LOOP;
END $$;

-- 4. owner parity in legacy production-plan functions (location check exempted only 'administrator')
DO $$ DECLARE f record; d text; changed text; BEGIN
 FOR f IN SELECT p.oid FROM pg_proc p WHERE p.pronamespace='public'::regnamespace
  AND p.proname IN ('add_plan_item','update_plan_item','delete_plan_item','create_production_plan','update_production_plan','complete_production_plan')
  AND p.prosrc ~* 'v_role\s*<>\s*''administrator''' LOOP
  d:=pg_get_functiondef(f.oid);
  changed:=regexp_replace(d,'v_role\s*<>\s*''administrator''','v_role NOT IN (''owner'',''administrator'')','gi');
  IF changed=d THEN RAISE EXCEPTION 'SCHEMA_DRIFT %',f.oid::regprocedure; END IF;
  INSERT INTO app_private.migration_202611190008_prior VALUES(f.oid::regprocedure::text,d);
  EXECUTE changed;
 END LOOP;
END $$;

-- 5. invariant: owner ⊋ administrator, and nobody's role changed
DO $$ BEGIN
 IF EXISTS(SELECT permission FROM app_private.role_permissions WHERE role='administrator' EXCEPT SELECT permission FROM app_private.role_permissions WHERE role='owner')
  OR NOT EXISTS(SELECT permission FROM app_private.role_permissions WHERE role='owner' EXCEPT SELECT permission FROM app_private.role_permissions WHERE role='administrator')
 THEN RAISE EXCEPTION 'OWNER_HIERARCHY_INVARIANT'; END IF;
END $$;
COMMIT;
