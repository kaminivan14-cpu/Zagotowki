-- UAT / TEST ONLY (meuzkduxttjcuiynsnaa). Operator procedure — never exposed as an RPC, never run on production.
-- Creates employees through the real admin_employee_save command (as the single active owner, on the owner's written
-- instruction) and links each one to an EXISTING, confirmed e-mail Auth account through the audited Plan 2 invitation
-- path: employee_access_invite (reservation, 72 h token hash) → employee_access_accept_finish (single use, e-mail must
-- match, no second link). The Edge Function step that sets a password is skipped: the account already has one.
--
-- Usage, in ONE transaction (the request table holds the personal data only for that transaction):
--   BEGIN;
--   CREATE TEMP TABLE link_requests(name text NOT NULL, email text NOT NULL, role text NOT NULL, location_id bigint) ON COMMIT DROP;
--   INSERT INTO link_requests VALUES ('Test1','<e-mail>','employee',1), ...;
--   <this file>
--   COMMIT;
-- Idempotent: an employee already linked to the same account is reported as unchanged; nothing is created twice.
-- Refuses (and changes nothing): production marker, missing Plan 2 access functions, no / several active owners,
-- unknown, unconfirmed, banned, deleted or technical PIN Auth accounts, an account linked to another employee,
-- several employees with the requested name, an open invitation of that employee to another address.
-- Note: the role 'employee' is stored as 'crafter' by the employees_role_alias trigger (same permissions).
DO $$
DECLARE r record; owner_uid uuid; n int; u jsonb; uid uuid; emp public."Employees"; created boolean; tok text; res jsonb; BEGIN
 IF to_regclass('app_private.production_module_releases') IS NOT NULL THEN RAISE EXCEPTION 'REFUSED: production marker present'; END IF;
 IF to_regprocedure('public.employee_access_accept_finish(text,uuid)') IS NULL OR to_regprocedure('public.employee_access_invite(uuid,bigint,text,text)') IS NULL THEN
  RAISE EXCEPTION 'REFUSED: Plan 2 employee access (202611190006) is not installed'; END IF;
 SELECT count(*),min(auth_user_id::text)::uuid INTO n,owner_uid FROM public."Employees" WHERE role='owner' AND active IS TRUE AND archived_at IS NULL AND auth_user_id IS NOT NULL;
 IF n<>1 THEN RAISE EXCEPTION 'REFUSED: expected exactly one active owner, found %',n; END IF;
 FOR r IN SELECT * FROM link_requests ORDER BY name LOOP
  SELECT to_jsonb(x) INTO u FROM auth.users x WHERE lower(x.email)=lower(btrim(r.email));
  IF u IS NULL THEN RAISE EXCEPTION 'REFUSED %: Auth account not found',r.name; END IF;
  uid:=(u->>'id')::uuid;
  IF nullif(u->>'email_confirmed_at','') IS NULL THEN RAISE EXCEPTION 'REFUSED %: Auth account not confirmed',r.name; END IF;
  IF coalesce((u->>'banned_until')::timestamptz,'-infinity')>now() THEN RAISE EXCEPTION 'REFUSED %: Auth account banned',r.name; END IF;
  IF nullif(u->>'deleted_at','') IS NOT NULL THEN RAISE EXCEPTION 'REFUSED %: Auth account deleted',r.name; END IF;
  IF u->>'email' LIKE '%@pin.%.invalid' OR coalesce(u->'raw_app_meta_data','{}') ? 'pin_employee_id' THEN RAISE EXCEPTION 'REFUSED %: technical PIN account',r.name; END IF;
  SELECT count(*) INTO n FROM public."Employees" WHERE name=r.name AND archived_at IS NULL;
  IF n>1 THEN RAISE EXCEPTION 'REFUSED %: several employees with this name',r.name; END IF;
  SELECT * INTO emp FROM public."Employees" WHERE auth_user_id=uid;
  IF FOUND THEN
   IF emp.name=r.name THEN RAISE NOTICE '% unchanged: employee % already linked',r.name,emp.id; CONTINUE; END IF;
   RAISE EXCEPTION 'REFUSED %: Auth account already linked to employee %',r.name,emp.id;
  END IF;
  SELECT * INTO emp FROM public."Employees" WHERE name=r.name AND archived_at IS NULL;
  created:=NOT FOUND;
  IF NOT created AND emp.auth_user_id IS NOT NULL THEN RAISE EXCEPTION 'REFUSED %: employee % is linked to another account',r.name,emp.id; END IF;
  IF NOT created AND EXISTS(SELECT FROM app_private.employee_invitation_tokens i WHERE i.employee_id=emp.id AND i.consumed_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>clock_timestamp() AND i.email_normalized<>lower(btrim(r.email))) THEN
   RAISE EXCEPTION 'REFUSED %: open invitation to another address',r.name; END IF;
  -- 1. create through the real command, with the owner's identity (audited as the owner)
  PERFORM set_config('request.jwt.claim.sub',owner_uid::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',owner_uid,'role','authenticated')::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF created THEN
   res:=public.tasks_command('admin_employee_save',jsonb_build_object('name',r.name,'role',r.role,'active',true,'location_id',r.location_id,'email',lower(btrim(r.email))),gen_random_uuid());
  END IF;
  EXECUTE 'RESET ROLE';
  IF created THEN SELECT * INTO emp FROM public."Employees" WHERE id=(res->>'id')::bigint; END IF;
  -- 2. link through the audited invitation path (service role; the token is never stored, only its hash)
  tok:=md5(gen_random_uuid()::text)||md5(gen_random_uuid()::text); -- 64 hex chars; consumed below, never sent
  EXECUTE 'SET LOCAL ROLE service_role';
  PERFORM public.employee_access_invite(owner_uid,emp.id,lower(btrim(r.email)),tok);
  PERFORM public.employee_access_accept_finish(tok,uid);
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub','',true); PERFORM set_config('request.jwt.claims','',true);
  RAISE NOTICE '% %: employee % linked',r.name,CASE WHEN created THEN 'created' ELSE 'existing' END,emp.id;
 END LOOP;
END $$;
