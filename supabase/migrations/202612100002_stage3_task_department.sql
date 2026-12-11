-- Stage 3 — РБ-034 / У-025: optional task department from the employee department directory (public."Departments", the
-- one used by employee creation, РБ-028).
--  * New nullable Tasks.task_department_id and Recurring_templates.task_department_id → Departments(id); empty by default,
--    no backfill. The existing Tasks.department_id stays what it is: the automatic snapshot of the assignee's department
--    used by approval routing — it is not the user-chosen «Департамент».
--  * `set_department` {task_id, version, department_id|null}: task edit right; an archived department (active=false)
--    can be kept but never newly chosen; activity TASK_DEPARTMENT_CHANGED {from, to} (no notification).
--  * `create` accepts task_department_id; subtasks never inherit the parent's department.
--  * Recurring templates (`recurring_create` template.task_department_id, `recurring_update` task_department_id): the
--    template value is copied into its instances when they are generated and into future unedited «До виконання»
--    instances when it changes (like the other template fields).
-- Rollback: supabase/rollback/stage3/202612100002_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regprocedure('app_private.task_status_command(jsonb,uuid)') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612100001'; END IF;
 IF EXISTS(SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name='Tasks' AND column_name='task_department_id') THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612100002 already applied'; END IF;
END $$;
ALTER TABLE public."Tasks" ADD COLUMN task_department_id bigint REFERENCES public."Departments"(id);
ALTER TABLE public."Recurring_templates" ADD COLUMN task_department_id bigint REFERENCES public."Departments"(id);

CREATE FUNCTION app_private.task_department_check(p_department bigint,p_current bigint DEFAULT NULL) RETURNS void LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
BEGIN
 IF p_department IS NULL OR p_department IS NOT DISTINCT FROM p_current THEN RETURN; END IF;
 IF NOT EXISTS(SELECT FROM public."Departments" WHERE id=p_department AND active) THEN RAISE EXCEPTION 'INVALID_DEPARTMENT'; END IF;
END $$;
CREATE FUNCTION app_private.task_department_json(p_department bigint) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',d.id,'name',d.name,'archived',NOT d.active) FROM public."Departments" d WHERE d.id=p_department $$;

-- instances inherit the department of their own template (never of a parent task)
CREATE FUNCTION app_private.rt_instance_department() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.task_department_id IS NULL THEN SELECT task_department_id INTO NEW.task_department_id FROM public."Recurring_templates" WHERE id=NEW.recurring_template_id; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER tasks_recurring_department BEFORE INSERT ON public."Tasks" FOR EACH ROW WHEN (NEW.recurring_template_id IS NOT NULL) EXECUTE FUNCTION app_private.rt_instance_department();

CREATE FUNCTION app_private.task_department_command(p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t public."Tasks"; b jsonb; target bigint:=(p_args->>'department_id')::bigint; BEGIN
 PERFORM app_private.task_actor();
 SELECT * INTO t FROM public."Tasks" WHERE id=(p_args->>'task_id')::bigint FOR UPDATE;
 IF NOT FOUND OR t.deleted_at IS NOT NULL OR NOT app_private.task_can_read(t) OR NOT app_private.task_can_edit(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 IF (p_args->>'version')::integer IS DISTINCT FROM t.version THEN RAISE EXCEPTION 'TASK_VERSION_CONFLICT'; END IF;
 IF t.status IN ('completed','cancelled') THEN RAISE EXCEPTION 'TASK_FINAL'; END IF;
 IF target IS NOT DISTINCT FROM t.task_department_id THEN RETURN to_jsonb(t); END IF;
 PERFORM app_private.task_department_check(target,t.task_department_id);
 b:=to_jsonb(t);
 UPDATE public."Tasks" SET task_department_id=target,recurring_edited=recurring_edited OR recurring_template_id IS NOT NULL,version=version+1,updated_at=clock_timestamp() WHERE id=t.id RETURNING * INTO t;
 PERFORM app_private.task_event(t.id,'TASK_DEPARTMENT_CHANGED',p_op,b,jsonb_build_object('from',app_private.task_department_json((b->>'task_department_id')::bigint),'to',app_private.task_department_json(target)));
 RETURN to_jsonb(t);
END $$;

-- the department of future unedited «До виконання» instances follows its template
CREATE FUNCTION app_private.rt_department_set(p_template bigint,p_department bigint,p_op uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t public."Recurring_templates"; n integer; BEGIN
 SELECT * INTO t FROM public."Recurring_templates" WHERE id=p_template FOR UPDATE;
 IF t.task_department_id IS NOT DISTINCT FROM p_department THEN RETURN 0; END IF;
 PERFORM app_private.task_department_check(p_department,t.task_department_id);
 UPDATE public."Recurring_templates" SET task_department_id=p_department WHERE id=t.id;
 UPDATE public."Tasks" SET task_department_id=p_department WHERE recurring_template_id=t.id AND deleted_at IS NULL AND status='todo' AND NOT recurring_edited AND recurring_occurrence>=app_private.task_today();
 GET DIAGNOSTICS n=ROW_COUNT;
 PERFORM app_private.rt_event(t.id,'TEMPLATE_UPDATED',p_op,jsonb_build_object('department',jsonb_build_object('from',app_private.task_department_json(t.task_department_id),'to',app_private.task_department_json(p_department)),'updated_instances',n),(app_private.task_actor()).id);
 RETURN n;
END $$;

ALTER FUNCTION app_private.task_validate_args(text,jsonb) RENAME TO task_validate_args_20261210b;
CREATE FUNCTION app_private.task_validate_args(p_action text,p_args jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF p_action='set_department' THEN
  IF p_args-ARRAY['task_id','version','department_id']<>'{}' OR jsonb_typeof(p_args->'task_id') IS DISTINCT FROM 'number' OR jsonb_typeof(p_args->'version') IS DISTINCT FROM 'number'
   OR NOT p_args ? 'department_id' OR jsonb_typeof(p_args->'department_id') NOT IN ('number','null') THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  RETURN;
 END IF;
 IF p_action='create' AND p_args ? 'task_department_id' THEN
  IF jsonb_typeof(p_args->'task_department_id') NOT IN ('number','null') THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  PERFORM app_private.task_validate_args_20261210b(p_action,p_args-'task_department_id'); RETURN;
 END IF;
 IF p_action='recurring_update' AND p_args ? 'task_department_id' AND jsonb_typeof(p_args->'task_department_id') NOT IN ('number','null') THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
 IF p_action='recurring_create' AND p_args->'template' ? 'task_department_id' AND jsonb_typeof(p_args->'template'->'task_department_id') NOT IN ('number','null') THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
 PERFORM app_private.task_validate_args_20261210b(p_action,p_args);
END $$;
REVOKE ALL ON FUNCTION app_private.task_validate_args(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;

-- The Stage 3 dispatcher of 202612100001 is replaced in place (its definition is kept in
-- app_private.migration_202612100002_prior for the rollback) instead of being wrapped once more: every wrapper is one more
-- call frame on all commands, and process launch validation already runs close to the stack limit of the PGlite tests.
CREATE TABLE app_private.migration_202612100002_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612100002_prior FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE d text:=pg_get_functiondef('app_private.task_dispatch(text,jsonb,uuid)'::regprocedure); BEGIN
 IF position('app_private.task_status_command(p_args,p_op)' IN d)=0 OR position('task_department' IN d)>0 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: task_dispatch is not the 202612100001 dispatcher'; END IF;
 INSERT INTO app_private.migration_202612100002_prior VALUES('app_private.task_dispatch(text,jsonb,uuid)',d);
END $$;
CREATE OR REPLACE FUNCTION app_private.task_dispatch(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t public."Tasks"; r jsonb; dep bigint; BEGIN
 -- 202612100001: status model (РБ-032)
 IF p_action='status' THEN RETURN app_private.task_status_command(p_args,p_op); END IF;
 IF p_action IN ('timer_start','timer_stop') THEN RETURN app_private.task_timer_command(p_action,p_args,p_op); END IF;
 IF p_action='cancel' THEN -- П-9 for the older cancel action as well
  PERFORM app_private.task_actor(); SELECT * INTO t FROM public."Tasks" WHERE id=(p_args->>'task_id')::bigint;
  IF FOUND AND NOT app_private.task_can_cancel(t) THEN RAISE EXCEPTION 'STATUS_CANCEL_DENIED' USING ERRCODE='42501'; END IF;
 END IF;
 -- 202612100002: task department (РБ-034)
 IF p_action='set_department' THEN RETURN app_private.task_department_command(p_args,p_op); END IF;
 IF p_action='create' AND p_args ? 'task_department_id' THEN
  dep:=(p_args->>'task_department_id')::bigint; PERFORM app_private.task_department_check(dep);
  r:=app_private.task_dispatch_20261128(p_action,p_args-'task_department_id',p_op);
  IF dep IS NOT NULL AND r ? 'id' THEN
   UPDATE public."Tasks" SET task_department_id=dep WHERE id=(r->>'id')::bigint;
   r:=r||jsonb_build_object('task_department_id',dep);
  END IF;
  RETURN r;
 END IF;
 IF p_action='recurring_create' AND p_args->'template' ? 'task_department_id' THEN
  dep:=(p_args->'template'->>'task_department_id')::bigint; PERFORM app_private.task_department_check(dep);
  r:=app_private.task_dispatch_20261128(p_action,jsonb_set(p_args,'{template}',(p_args->'template')-'task_department_id'),p_op);
  IF dep IS NOT NULL THEN PERFORM app_private.rt_department_set((r->>'id')::bigint,dep,p_op); r:=r||jsonb_build_object('task_department_id',dep); END IF;
  RETURN r;
 END IF;
 IF p_action='recurring_update' AND p_args ? 'task_department_id' THEN
  dep:=(p_args->>'task_department_id')::bigint;
  r:=app_private.task_dispatch_20261128(p_action,p_args-'task_department_id',p_op);
  PERFORM app_private.rt_department_set((r->>'id')::bigint,dep,p_op);
  RETURN r||jsonb_build_object('task_department_id',dep);
 END IF;
 -- РБ-021 reply routing keeps its own layer; every other action goes straight to the previous dispatcher chain
 IF p_action='comment' AND p_args ? 'reply_to' THEN RETURN app_private.task_dispatch_20261210(p_action,p_args,p_op); END IF;
 RETURN app_private.task_dispatch_20261128(p_action,p_args,p_op);
END $$;
REVOKE ALL ON FUNCTION app_private.task_dispatch(text,jsonb,uuid),app_private.task_department_command(jsonb,uuid),app_private.rt_department_set(bigint,bigint,uuid),
 app_private.task_department_check(bigint,bigint),app_private.task_department_json(bigint),app_private.rt_instance_department() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
