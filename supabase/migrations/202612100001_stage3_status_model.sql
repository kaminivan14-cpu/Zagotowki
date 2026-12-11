-- Stage 3 — РБ-032 canonical task statuses (У-021 … У-023, У-031, У-032; П-8, П-9, П-11, П-13) and the server part of
-- РБ-031 (completion = the move to «Виконано»; an incomplete checklist never blocks, U-003 still does).
--  * Stored codes (stable, never localised): backlog, todo, in_progress, review, completed (= Done; the existing code and
--    its completed_at invariant are kept), on_hold, cancelled. Legacy codes are migrated: planned / unplanned → todo
--    (task-by-task record in app_private.migration_202612100001_status for the rollback). Other legacy codes
--    (paused, draft, pending_approval, blocked) are not covered by the approved mapping: the migration refuses while any
--    row uses them (UAT: none).
--  * One transition rule for every writer (trigger a_task_status_rules): forward exactly one step, backward to any earlier
--    primary status, On hold only from To do / In progress / Review and back only to the status it was paused from,
--    Cancelled from anything but Done, a cancelled task reopens only into To do, Backlog unavailable for tasks generated
--    by recurring templates and processes. Older code paths that still write planned / unplanned / paused are
--    normalised (planned / unplanned → todo; paused → the status stays: pausing a timer never changes the status) and
--    are not graph-checked (their own state checks apply); moves into or out of the trash keep their own rules.
--  * The `status` command (any status change from the list or the card): task edit right or the assignee (the assignee's
--    former start / complete right is kept); Cancelled only author, director, administrator, owner (П-9); dependencies
--    must be done before In progress / Done; U-003 (trigger task_completion_guard) before Done; optional reason for On
--    hold / Cancelled; activity TASK_STATUS_CHANGED {from, to, reason} + notifications; the timer is never touched (У-023).
--  * `timer_start` / `timer_stop`: the assignee's work sessions only, never the status. «One running timer per person»
--    stays on Task_work_sessions (one_task_session); tasks_one_running (one In progress task per person) is dropped.
--  * The legacy `cancel` action gets the same П-9 rule.
--  * Readers of the old codes that stay in use are patched by exact anchors (SCHEMA_DRIFT if a body differs); "busy"
--    checks (reassign, set parent, dependencies, delete, employee deactivation) now mean «a timer is running».
-- Rollback: supabase/rollback/stage3/202612100001_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regprocedure('app_private.task_dispatch_20261128(text,jsonb,uuid)') IS NULL OR to_regprocedure('app_private.task_validate_args_20261128(text,jsonb)') IS NULL
  THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202611280001'; END IF;
 IF to_regclass('app_private.migration_202612100001_status') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612100001 already applied'; END IF;
 IF EXISTS(SELECT FROM public."Tasks" WHERE status NOT IN ('backlog','planned','unplanned','in_progress','completed','cancelled')) THEN
  RAISE EXCEPTION 'STATUS_UNKNOWN_VALUES: %', (SELECT string_agg(DISTINCT status,',') FROM public."Tasks" WHERE status NOT IN ('backlog','planned','unplanned','in_progress','completed','cancelled'));
 END IF;
END $$;

CREATE TABLE app_private.migration_202612100001_prior(signature text PRIMARY KEY, definition text NOT NULL);
CREATE TABLE app_private.migration_202612100001_status(task_id bigint PRIMARY KEY, old_status text NOT NULL, new_status text NOT NULL, migrated_at timestamptz NOT NULL DEFAULT clock_timestamp());
REVOKE ALL ON app_private.migration_202612100001_prior, app_private.migration_202612100001_status FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO app_private.migration_202612100001_prior VALUES
 ('constraint Tasks_status_check',(SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid='public."Tasks"'::regclass AND conname='Tasks_status_check')),
 ('index tasks_one_running',(SELECT pg_get_indexdef('public.tasks_one_running'::regclass))),
 ('default Tasks.status',(SELECT pg_get_expr(d.adbin,d.adrelid) FROM pg_attrdef d JOIN pg_attribute a ON a.attrelid=d.adrelid AND a.attnum=d.adnum WHERE d.adrelid='public."Tasks"'::regclass AND a.attname='status'));

-- 1. data: planned / unplanned → todo (no version bump: a relabelling, not a user change; history is not rewritten)
ALTER TABLE public."Tasks" DROP CONSTRAINT "Tasks_status_check";
INSERT INTO app_private.migration_202612100001_status(task_id,old_status,new_status)
 SELECT id,status,'todo' FROM public."Tasks" WHERE status IN ('planned','unplanned');
UPDATE public."Tasks" t SET status='todo' FROM app_private.migration_202612100001_status m WHERE m.task_id=t.id;

ALTER TABLE public."Tasks" ADD COLUMN paused_from_status text;
ALTER TABLE public."Tasks" ADD CONSTRAINT "Tasks_status_check" CHECK (status IN ('backlog','todo','in_progress','review','completed','on_hold','cancelled'));
ALTER TABLE public."Tasks" ADD CONSTRAINT tasks_paused_from_check CHECK ((status<>'on_hold' OR paused_from_status IS NOT NULL) AND (paused_from_status IS NULL OR paused_from_status IN ('todo','in_progress','review')));
ALTER TABLE public."Tasks" ALTER COLUMN status SET DEFAULT 'todo';
DROP INDEX public.tasks_one_running;

-- 2. the transition rule
CREATE FUNCTION app_private.task_status_rank(p_status text) RETURNS integer LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE p_status WHEN 'backlog' THEN 1 WHEN 'todo' THEN 2 WHEN 'in_progress' THEN 3 WHEN 'review' THEN 4 WHEN 'completed' THEN 5 END $$;
CREATE FUNCTION app_private.task_status_generated(p_task public."Tasks") RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT p_task.recurring_template_id IS NOT NULL OR p_task.source_type IN ('recurring','process') $$;
-- NULL = allowed; otherwise the stable error code of the refused transition
CREATE FUNCTION app_private.task_status_transition(p_from text,p_to text,p_paused_from text,p_generated boolean) RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
BEGIN
 IF p_to IS NOT DISTINCT FROM p_from THEN RETURN NULL; END IF;
 IF p_to IS NULL OR p_to NOT IN ('backlog','todo','in_progress','review','completed','on_hold','cancelled') THEN RETURN 'STATUS_INVALID'; END IF;
 IF p_to='backlog' AND p_generated THEN RETURN 'STATUS_BACKLOG_GENERATED'; END IF;
 IF p_to='cancelled' THEN RETURN CASE WHEN p_from='completed' THEN 'STATUS_DONE_CANCEL' END; END IF;
 IF p_from='cancelled' THEN RETURN CASE WHEN p_to='todo' THEN NULL ELSE 'STATUS_REOPEN_TODO' END; END IF;
 IF p_to='on_hold' THEN RETURN CASE WHEN p_from IN ('todo','in_progress','review') THEN NULL ELSE 'STATUS_HOLD_SOURCE' END; END IF;
 IF p_from='on_hold' THEN RETURN CASE WHEN p_to=p_paused_from THEN NULL ELSE 'STATUS_RESUME_PREVIOUS' END; END IF;
 IF app_private.task_status_rank(p_to)<app_private.task_status_rank(p_from) THEN RETURN NULL; END IF;
 IF app_private.task_status_rank(p_to)=app_private.task_status_rank(p_from)+1 THEN RETURN NULL; END IF;
 RETURN 'STATUS_SKIP';
END $$;

CREATE FUNCTION app_private.task_status_rules() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE legacy boolean:=false; err text; BEGIN
 IF NEW.status IN ('planned','unplanned') THEN NEW.status:='todo'; legacy:=true;
 ELSIF NEW.status='paused' THEN NEW.status:=CASE WHEN TG_OP='UPDATE' THEN OLD.status ELSE 'in_progress' END; legacy:=true;
 ELSIF NEW.status IN ('draft','pending_approval','blocked') THEN RAISE EXCEPTION 'STATUS_RETIRED';
 END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status='on_hold' THEN RAISE EXCEPTION 'STATUS_HOLD_SOURCE'; END IF;
  NEW.paused_from_status:=NULL;
 ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
  IF NOT legacy AND OLD.deleted_at IS NOT DISTINCT FROM NEW.deleted_at AND coalesce(current_setting('app.task_status_system',true),'')<>'on' THEN
   err:=app_private.task_status_transition(OLD.status,NEW.status,OLD.paused_from_status,app_private.task_status_generated(NEW));
   IF err IS NOT NULL THEN RAISE EXCEPTION '%',err; END IF;
  END IF;
  IF NEW.status='on_hold' THEN NEW.paused_from_status:=CASE WHEN OLD.status IN ('todo','in_progress','review') THEN OLD.status ELSE coalesce(OLD.paused_from_status,'todo') END;
  ELSIF OLD.status='on_hold' AND NEW.deleted_at IS NULL THEN NEW.paused_from_status:=NULL;
  END IF;
 END IF;
 IF NEW.status='completed' AND NEW.completed_at IS NULL THEN NEW.completed_at:=clock_timestamp(); END IF;
 IF NEW.status<>'completed' THEN NEW.completed_at:=NULL; END IF;
 RETURN NEW;
END $$;
-- «a_» : runs before every other BEFORE trigger (task_completion_guard reads the normalised status)
CREATE TRIGGER a_task_status_rules BEFORE INSERT OR UPDATE ON public."Tasks" FOR EACH ROW EXECUTE FUNCTION app_private.task_status_rules();

-- 3. who may change the status / cancel
CREATE FUNCTION app_private.task_can_cancel(p_task public."Tasks") RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 RETURN coalesce(p_task.deleted_at IS NULL AND app_private.task_can_read(p_task) AND (p_task.created_by_employee_id=a.id OR a.role IN ('director','administrator','owner')),false);
END $$;
CREATE FUNCTION app_private.task_can_status(p_task public."Tasks") RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 RETURN coalesce(p_task.deleted_at IS NULL AND (app_private.task_can_edit(p_task) OR p_task.assigned_to_employee_id=a.id),false);
END $$;

CREATE FUNCTION app_private.task_status_command(p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; t public."Tasks"; b jsonb; target text:=p_args->>'status'; reason text:=nullif(btrim(coalesce(p_args->>'reason','')),''); err text; n integer; BEGIN
 a:=app_private.task_actor();
 SELECT * INTO t FROM public."Tasks" WHERE id=(p_args->>'task_id')::bigint FOR UPDATE;
 IF NOT FOUND OR t.deleted_at IS NOT NULL OR NOT app_private.task_can_read(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 IF (p_args->>'version')::integer IS DISTINCT FROM t.version THEN RAISE EXCEPTION 'TASK_VERSION_CONFLICT'; END IF;
 IF target=t.status THEN RETURN to_jsonb(t); END IF;
 IF target='cancelled' THEN
  IF NOT app_private.task_can_cancel(t) THEN RAISE EXCEPTION 'STATUS_CANCEL_DENIED' USING ERRCODE='42501'; END IF;
 ELSIF NOT app_private.task_can_status(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501';
 END IF;
 err:=app_private.task_status_transition(t.status,target,t.paused_from_status,app_private.task_status_generated(t));
 IF err IS NOT NULL THEN RAISE EXCEPTION '%',err; END IF;
 IF reason IS NOT NULL AND (target NOT IN ('on_hold','cancelled') OR length(reason)>2000) THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
 IF t.status='backlog' AND t.assigned_to_employee_id IS NULL AND target<>'cancelled' THEN RAISE EXCEPTION 'ASSIGNEE_REQUIRED'; END IF;
 IF target IN ('in_progress','completed') AND EXISTS(SELECT FROM public."Task_dependencies" d JOIN public."Tasks" p ON p.id=d.depends_on_task_id
    WHERE d.task_id=t.id AND p.deleted_at IS NULL AND p.status NOT IN ('completed','cancelled')) THEN RAISE EXCEPTION 'DEPENDENCY_INCOMPLETE'; END IF;
 IF target='completed' THEN
  SELECT count(*) INTO n FROM public."Tasks" c WHERE c.parent_task_id=t.id AND c.deleted_at IS NULL AND c.status NOT IN ('completed','cancelled');
  IF n>0 THEN RAISE EXCEPTION 'SUBTASKS_INCOMPLETE'; END IF;
 END IF;
 b:=to_jsonb(t);
 UPDATE public."Tasks" SET status=target,version=version+1,updated_at=clock_timestamp() WHERE id=t.id RETURNING * INTO t;
 -- a completed / cancelled recurring instance lets the template generate its next occurrence (as before with mark_completed)
 IF t.recurring_template_id IS NOT NULL AND target IN ('completed','cancelled') THEN PERFORM app_private.rt_generate(t.recurring_template_id); END IF;
 PERFORM app_private.task_event(t.id,'TASK_STATUS_CHANGED',p_op,b,jsonb_strip_nulls(jsonb_build_object('from',b->>'status','to',target,'reason',reason,
  'paused_from',CASE WHEN target='on_hold' THEN t.paused_from_status END)));
 RETURN to_jsonb(t)||jsonb_build_object('checklist_open',(SELECT count(*) FROM public."Task_checklist_items" WHERE task_id=t.id AND NOT completed));
END $$;

-- timer: the assignee's work sessions only (У-023: never the status)
CREATE FUNCTION app_private.task_timer_command(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; t public."Tasks"; s public."Task_work_sessions"; BEGIN
 a:=app_private.task_actor(); PERFORM app_private.task_lock(a.id);
 SELECT * INTO t FROM public."Tasks" WHERE id=(p_args->>'task_id')::bigint AND assigned_to_employee_id=a.id FOR UPDATE;
 IF NOT FOUND OR t.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 IF p_action='timer_start' THEN
  IF t.status IN ('completed','cancelled') THEN RAISE EXCEPTION 'TASK_FINAL'; END IF;
  IF EXISTS(SELECT FROM public."Task_work_sessions" WHERE employee_id=a.id AND ended_at IS NULL) THEN RAISE EXCEPTION 'ACTIVE_TASK_EXISTS'; END IF;
  INSERT INTO public."Task_work_sessions"(task_id,employee_id) VALUES(t.id,a.id) RETURNING * INTO s;
  INSERT INTO public."Task_work_contexts"(employee_id,current_task_id,started) VALUES(a.id,t.id,true)
   ON CONFLICT(employee_id) DO UPDATE SET current_task_id=excluded.current_task_id,started=true,updated_at=clock_timestamp();
 ELSE
  SELECT * INTO s FROM public."Task_work_sessions" WHERE task_id=t.id AND employee_id=a.id AND ended_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'TIMER_NOT_RUNNING'; END IF;
  UPDATE public."Task_work_sessions" SET ended_at=clock_timestamp(),reason='timer_stop' WHERE id=s.id RETURNING * INTO s;
  UPDATE public."Task_work_contexts" SET current_task_id=NULL WHERE employee_id=a.id AND current_task_id=t.id;
 END IF;
 UPDATE public."Tasks" SET version=version+1,updated_at=clock_timestamp() WHERE id=t.id RETURNING * INTO t; -- one event per task version
 PERFORM app_private.task_event(t.id,CASE p_action WHEN 'timer_start' THEN 'TASK_TIMER_STARTED' ELSE 'TASK_TIMER_STOPPED' END,p_op,NULL,jsonb_build_object('session_id',s.id));
 RETURN to_jsonb(t)||jsonb_build_object('timer',jsonb_build_object('running',s.ended_at IS NULL,'session_id',s.id));
END $$;

-- 4. validator and dispatcher for the new actions (the previous chain is kept and called for everything else)
ALTER FUNCTION app_private.task_validate_args(text,jsonb) RENAME TO task_validate_args_20261210;
CREATE FUNCTION app_private.task_validate_args(p_action text,p_args jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF p_action='status' THEN
  IF p_args-ARRAY['task_id','version','status','reason']<>'{}' OR jsonb_typeof(p_args->'task_id') IS DISTINCT FROM 'number' OR jsonb_typeof(p_args->'version') IS DISTINCT FROM 'number'
   OR jsonb_typeof(p_args->'status') IS DISTINCT FROM 'string' OR (p_args ? 'reason' AND jsonb_typeof(p_args->'reason') NOT IN ('string','null')) THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  RETURN;
 ELSIF p_action IN ('timer_start','timer_stop') THEN
  IF p_args-ARRAY['task_id','version']<>'{}' OR jsonb_typeof(p_args->'task_id') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  RETURN;
 END IF;
 PERFORM app_private.task_validate_args_20261210(p_action,p_args);
END $$;
REVOKE ALL ON FUNCTION app_private.task_validate_args(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;

ALTER FUNCTION app_private.task_dispatch(text,jsonb,uuid) RENAME TO task_dispatch_20261210;
CREATE FUNCTION app_private.task_dispatch(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t public."Tasks"; BEGIN
 IF p_action='status' THEN RETURN app_private.task_status_command(p_args,p_op); END IF;
 IF p_action IN ('timer_start','timer_stop') THEN RETURN app_private.task_timer_command(p_action,p_args,p_op); END IF;
 IF p_action='cancel' THEN -- П-9 for the older cancel action as well
  PERFORM app_private.task_actor(); SELECT * INTO t FROM public."Tasks" WHERE id=(p_args->>'task_id')::bigint;
  IF FOUND AND NOT app_private.task_can_cancel(t) THEN RAISE EXCEPTION 'STATUS_CANCEL_DENIED' USING ERRCODE='42501'; END IF;
 END IF;
 -- РБ-021 reply routing keeps its own layer; every other action goes straight to the previous dispatcher chain (one
 -- call frame less: deep process validation runs close to the PGlite stack limit used by the test suite)
 IF p_action='comment' AND p_args ? 'reply_to' THEN RETURN app_private.task_dispatch_20261210(p_action,p_args,p_op); END IF;
 RETURN app_private.task_dispatch_20261128(p_action,p_args,p_op);
END $$;
REVOKE ALL ON FUNCTION app_private.task_dispatch(text,jsonb,uuid),app_private.task_status_command(jsonb,uuid),app_private.task_timer_command(text,jsonb,uuid),
 app_private.task_can_cancel(public."Tasks"),app_private.task_can_status(public."Tasks"),app_private.task_status_rules(),
 app_private.task_status_transition(text,text,text,boolean),app_private.task_status_rank(text),app_private.task_status_generated(public."Tasks") FROM PUBLIC,anon,authenticated,service_role;

-- 5. notifications: a status change notifies like the former dedicated events (labels and parent progress rules reused)
ALTER FUNCTION app_private.task_notify(bigint,public."Tasks",bigint,text,jsonb) RENAME TO task_notify_20261210;
CREATE FUNCTION app_private.task_notify(p_event bigint,p_task public."Tasks",p_actor bigint,p_type text,p_extra jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_kind text; BEGIN
 IF p_type='TASK_STATUS_CHANGED' THEN
  v_kind:=CASE WHEN p_extra->>'to'='completed' THEN 'TASK_COMPLETED' WHEN p_extra->>'to'='cancelled' THEN 'TASK_CANCELLED'
   WHEN p_extra->>'from' IN ('completed','cancelled') THEN 'TASK_REOPENED' WHEN p_extra->>'to'='on_hold' THEN 'TASK_PAUSED'
   WHEN p_extra->>'from'='on_hold' THEN 'TASK_RESUMED' ELSE 'TASK_UPDATED' END;
  PERFORM app_private.task_notify_20261210(p_event,p_task,p_actor,v_kind,p_extra);
  IF v_kind='TASK_UPDATED' THEN UPDATE public."Task_notifications" SET kind='TASK_STATUS_CHANGED' WHERE event_id=p_event AND kind='TASK_UPDATED'; END IF;
  RETURN;
 END IF;
 IF p_type IN ('TASK_TIMER_STARTED','TASK_TIMER_STOPPED','TASK_DEPARTMENT_CHANGED') THEN RETURN; END IF;
 PERFORM app_private.task_notify_20261210(p_event,p_task,p_actor,p_type,p_extra);
END $$;
REVOKE ALL ON FUNCTION app_private.task_notify(bigint,public."Tasks",bigint,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;

-- 6. readers of the old codes that stay in use (exact anchors; SCHEMA_DRIFT stops the migration if a body differs)
DO $$ DECLARE r record; p record; d text; busy_t text:='EXISTS(SELECT FROM public."Task_work_sessions" ws WHERE ws.task_id=t.id AND ws.ended_at IS NULL)'; BEGIN
 FOR r IN SELECT sig, array_agg(anchor ORDER BY o) anchors, array_agg(replacement ORDER BY o) replacements FROM (VALUES
  ('app_private.rt_propagate(bigint,uuid,boolean)',1,$a$AND status='unplanned' AND NOT recurring_edited$a$,$a$AND status='todo' AND NOT recurring_edited$a$),
  ('app_private.rt_sync_files(bigint)',1,$a$AND status='unplanned' AND NOT recurring_edited$a$,$a$AND status='todo' AND NOT recurring_edited$a$),
  ('app_private.rt_hide_future(bigint[],text,bigint,uuid,date[])',1,$a$status NOT IN ('completed','cancelled','in_progress','paused')$a$,$a$status NOT IN ('completed','cancelled','in_progress','review','on_hold')$a$),
  ('app_private.process_relative_dates(uuid,text)',1,$a$AND status='unplanned' AND planned_date IS NULL$a$,$a$AND status='todo' AND planned_date IS NULL$a$),
  ('app_private.task_backlog_command(text,jsonb,uuid)',1,$a$IF t.status NOT IN ('unplanned','planned') OR t.urgency<>'normal'$a$,$a$IF t.status<>'todo' OR t.urgency<>'normal'$a$),
  ('app_private.task_core(text,jsonb,uuid)',1,$a$IF t.status IN ('in_progress','paused','pending_approval') THEN RAISE EXCEPTION 'TASK_STATE_CONFLICT'; END IF;$a$,$a$IF EXISTS(SELECT FROM public."Task_work_sessions" ws WHERE ws.task_id=t.id AND ws.ended_at IS NULL) THEN RAISE EXCEPTION 'TASK_STATE_CONFLICT'; END IF;$a$),
  ('app_private.task_core(text,jsonb,uuid)',2,$a$planned_date=NULL,planned_start_at=NULL,status='unplanned',can_auto_reschedule=false$a$,$a$planned_date=NULL,planned_start_at=NULL,status=CASE WHEN status='backlog' THEN 'todo' ELSE status END,can_auto_reschedule=false$a$),
  ('app_private.task_core(text,jsonb,uuid)',3,$a$IF t.status IN ('in_progress','paused') THEN RAISE EXCEPTION 'TASK_STATE_CONFLICT'; END IF;$a$,$a$IF EXISTS(SELECT FROM public."Task_work_sessions" ws WHERE ws.task_id=t.id AND ws.ended_at IS NULL) THEN RAISE EXCEPTION 'TASK_STATE_CONFLICT'; END IF;$a$),
  ('app_private.task_core(text,jsonb,uuid)',4,$a$OR t.status IN ('in_progress','paused') THEN RAISE EXCEPTION 'TASKS_DENIED'$a$,$a$OR EXISTS(SELECT FROM public."Task_work_sessions" ws WHERE ws.task_id=t.id AND ws.ended_at IS NULL) THEN RAISE EXCEPTION 'TASKS_DENIED'$a$),
  ('app_private.task_hierarchy_command(text,jsonb,uuid)',1,$a$IF t.status IN ('in_progress','paused','pending_approval') THEN RAISE EXCEPTION 'TASK_STATE_CONFLICT'; END IF;$a$,$a$IF EXISTS(SELECT FROM public."Task_work_sessions" ws WHERE ws.task_id=t.id AND ws.ended_at IS NULL) THEN RAISE EXCEPTION 'TASK_STATE_CONFLICT'; END IF;$a$),
  ('app_private.task_trash_command(text,jsonb,uuid)',1,$a$count(*) FILTER(WHERE x.status IN ('in_progress','paused','pending_approval'))$a$,$a$count(*) FILTER(WHERE EXISTS(SELECT FROM public."Task_work_sessions" ws WHERE ws.task_id=x.id AND ws.ended_at IS NULL))$a$),
  ('public.tasks_delete_preview(bigint)',1,$a$count(*) FILTER(WHERE x.status IN ('in_progress','paused','pending_approval'))$a$,$a$count(*) FILTER(WHERE EXISTS(SELECT FROM public."Task_work_sessions" ws WHERE ws.task_id=x.id AND ws.ended_at IS NULL))$a$),
  ('app_private.ea_command(text,jsonb,uuid)',1,$a$EXISTS(SELECT FROM public."Tasks" WHERE assigned_to_employee_id=e.id AND deleted_at IS NULL AND status IN ('in_progress','paused','pending_approval'))$a$,$a$EXISTS(SELECT FROM public."Task_work_sessions" ws WHERE ws.employee_id=e.id AND ws.ended_at IS NULL)$a$),
  ('public.tasks_employee_deactivation_preview(bigint)',1,$a$(SELECT count(*) FROM public."Tasks" WHERE assigned_to_employee_id=p_employee AND deleted_at IS NULL AND status IN ('in_progress','paused','pending_approval'))$a$,$a$(SELECT count(*) FROM public."Task_work_sessions" ws WHERE ws.employee_id=p_employee AND ws.ended_at IS NULL)$a$),
  ('app_private.task_ready(public."Tasks",timestamp with time zone)',1,$a$SELECT p_task.status IN ('unplanned','planned','paused') AND$a$,$a$SELECT p_task.status='todo' AND$a$),
  ('public.tasks_work_state()',1,$a$AND urgency='critical_now' AND status IN ('unplanned','planned','paused')$a$,$a$AND urgency='critical_now' AND status='todo'$a$),
  ('app_private.task_planning_command(text,jsonb,uuid)',1,$a$IF t.status NOT IN ('unplanned','planned','paused','blocked')$a$,$a$IF t.status<>'todo'$a$),
  ('app_private.task_work_command(text,jsonb,uuid)',1,$a$IF t.urgency<>'critical_now' OR t.status NOT IN ('unplanned','planned','paused') OR$a$,$a$IF t.urgency<>'critical_now' OR t.status<>'todo' OR$a$)
 ) v(sig,o,anchor,replacement) GROUP BY sig LOOP
  IF to_regprocedure(r.sig) IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT % missing',r.sig; END IF;
  d:=pg_get_functiondef(to_regprocedure(r.sig));
  INSERT INTO app_private.migration_202612100001_prior VALUES(r.sig,d);
  FOR i IN 1..array_length(r.anchors,1) LOOP
   IF (length(d)-length(replace(d,r.anchors[i],'')))/length(r.anchors[i])<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT % anchor %',r.sig,i; END IF;
   d:=replace(d,r.anchors[i],r.replacements[i]);
  END LOOP;
  EXECUTE d;
 END LOOP;
END $$;

-- 7. invariants
DO $$ BEGIN
 IF EXISTS(SELECT FROM public."Tasks" WHERE status NOT IN ('backlog','todo','in_progress','review','completed','on_hold','cancelled')) THEN RAISE EXCEPTION 'STATUS_MIGRATION_INCOMPLETE'; END IF;
 IF (SELECT count(*) FROM app_private.migration_202612100001_status) <> (SELECT count(*) FROM public."Tasks" t JOIN app_private.migration_202612100001_status m ON m.task_id=t.id WHERE t.status='todo') THEN RAISE EXCEPTION 'STATUS_MIGRATION_MISMATCH'; END IF;
END $$;
COMMIT;
