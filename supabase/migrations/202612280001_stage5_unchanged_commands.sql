-- Stage 5 QA fix D3 (РБ-074 / РБ-072, QA_Stage5_Протокол_тестування.pdf): a command that changes nothing is not a change.
-- Before: `update` and `assign` with the value the task already has raised the version, wrote TASK_UPDATED /
-- TASK_ASSIGNED with equal before / after and could notify; the bulk summary counted the task as «Змінено».
-- Now the field commands of the card, the list cell and the bulk bar (update, assign, set_participants, set_departments,
-- set_tags, set_planned_for) run as before — same actor, rights, validation, version check — inside a subtransaction;
-- when the task's authoritative state afterwards equals the state before (the row without version / updated_at /
-- recurring_edited / the first-department mirror, plus the SETS of departments, participants and tags — order is not
-- a change), the subtransaction is rolled back: no new version, no event, no notification, no recurring «edited» mark.
-- The answer is the current task row with "unchanged": true. Refusals (TASKS_DENIED, TASK_VERSION_CONFLICT, validation)
-- are raised exactly as before, so an unauthorised no-op is still refused. `status` already ignores the same status
-- (no version, no event): its answer now carries "unchanged": true as well (same version → flag, no subtransaction).
-- Historical events written before this migration stay as they are.
-- Rollback: supabase/rollback/stage5/202612280001_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240012_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612240012'; END IF;
 IF to_regclass('app_private.migration_202612280001_prior') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612280001 already applied'; END IF;
END $$;
CREATE TABLE app_private.migration_202612280001_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612280001_prior FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO app_private.migration_202612280001_prior SELECT s,pg_get_functiondef(to_regprocedure(s)) FROM unnest(ARRAY['public.tasks_command(text,jsonb,uuid)']) s;

-- what a field command may change (compared before / after; sets are sorted)
CREATE FUNCTION app_private.task_change_state(p_task bigint) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT (to_jsonb(t)-ARRAY['version','updated_at','recurring_edited','task_department_id'])||jsonb_build_object(
  'department_set',(SELECT coalesce(jsonb_agg(d.department_id ORDER BY d.department_id),'[]') FROM public."Task_departments" d WHERE d.task_id=t.id),
  'participant_set',(SELECT coalesce(jsonb_agg(p.employee_id ORDER BY p.employee_id),'[]') FROM public."Task_participants" p WHERE p.task_id=t.id),
  'tag_set',(SELECT coalesce(jsonb_agg(l.tag_id ORDER BY l.tag_id),'[]') FROM public."Task_tag_links" l WHERE l.task_id=t.id))
 FROM public."Tasks" t WHERE t.id=p_task
$$;

CREATE FUNCTION app_private.task_dispatch_unchanged(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tid bigint; before jsonb; v integer; r jsonb; cur public."Tasks"; BEGIN
 tid:=CASE WHEN p_args->>'task_id' ~ '^[0-9]{1,18}$' THEN (p_args->>'task_id')::bigint END;
 SELECT t.version INTO v FROM public."Tasks" t WHERE t.id=tid;
 IF p_action='status' OR v IS NULL THEN
  -- the command itself refuses a missing task; a same-status request already changes nothing
  r:=app_private.task_dispatch(p_action,p_args,p_op);
  RETURN CASE WHEN v IS NOT NULL AND jsonb_typeof(r)='object' AND r->>'id'=tid::text AND (r->>'version')::integer=v THEN r||'{"unchanged":true}'::jsonb ELSE r END;
 END IF;
 before:=app_private.task_change_state(tid);
 BEGIN
  r:=app_private.task_dispatch(p_action,p_args,p_op);
  IF app_private.task_change_state(tid) IS NOT DISTINCT FROM before THEN RAISE EXCEPTION 'TASK_UNCHANGED' USING ERRCODE='S5N01'; END IF;
 EXCEPTION WHEN SQLSTATE 'S5N01' THEN
  SELECT * INTO cur FROM public."Tasks" t WHERE t.id=tid;
  RETURN to_jsonb(cur)||'{"unchanged":true}'::jsonb;
 END;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION app_private.task_change_state(bigint),app_private.task_dispatch_unchanged(text,jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- the dispatcher sends the field commands through the comparison (other commands: unchanged call, no extra frame)
DO $$ DECLARE d text; a text:='result:=app_private.task_dispatch(p_action,p_args,p_operation);'; b text; BEGIN
 d:=pg_get_functiondef('public.tasks_command(text,jsonb,uuid)'::regprocedure);
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT tasks_command dispatch anchor'; END IF;
 b:=$x$result:=CASE WHEN p_action IN ('update','assign','set_participants','set_departments','set_tags','set_planned_for','status') THEN app_private.task_dispatch_unchanged(p_action,p_args,p_operation) ELSE app_private.task_dispatch(p_action,p_args,p_operation) END;$x$;
 EXECUTE replace(d,a,b);
END $$;
COMMIT;
