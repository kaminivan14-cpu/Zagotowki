-- Stage 5, part 3 — timer and time tracking (РБ-069, РБ-070; У-060; П-32).
--  * The timer stays Task_work_sessions (one open session per person — UNIQUE one_task_session, a paused session is still
--    open). New: paused_at / paused_seconds. Elapsed time = (end or now) − start − paused time, always from server
--    timestamps; the client only ticks the display.
--  * Commands: timer_start (assignee; `switch: true` stops the person's open session on another task first, in the same
--    transaction — without it ACTIVE_TASK_EXISTS; a failed start keeps the old session), timer_pause, timer_resume,
--    timer_stop (own session). Every real transition bumps the task version and writes TASK_TIMER_STARTED / _PAUSED /
--    _RESUMED / _STOPPED (no notification). A repeated operation id returns the stored result (tasks_command).
--  * public."Task_time_entries": the time record of a task — source timer (exactly one per closed session, UNIQUE
--    session_id, written by a trigger on every close path), manual (time_add) or legacy (backfill of an old aggregate that
--    exceeded its sessions). Seconds precision; soft delete (deleted_at) so the history keeps every value.
--    Tasks.actual_minutes becomes the cache of the live entries (trigger), so every older reader shows the same total.
--  * time_add (assignee, participant or edit right; 1 min … 24 h, date not in the future, optional comment ≤ 1000),
--    time_edit / time_delete (own entry; another person's only with tasks.admin). Each writes TIME_ENTRY_ADDED /
--    _CHANGED / _DELETED with before / after values.
--  * Reads: tasks_details.time (estimate, own actual, subtasks total separately, entries with rights), tasks_details.timer
--    (+ state, elapsed_seconds), public.tasks_timer_current() for the header (own open session; the title only when the
--    task is readable).
--  * Backfill: one timer entry per closed session with a positive duration, a legacy entry where actual_minutes exceeded
--    the closed sessions; then the cache is recomputed (previous values kept in app_private.migration_202612240003_actual).
-- Rollback: supabase/rollback/stage5/202612240003_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240002_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612240002'; END IF;
 IF to_regclass('app_private.migration_202612240003_prior') IS NOT NULL OR to_regclass('public."Task_time_entries"') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612240003 already applied'; END IF;
END $$;
CREATE TABLE app_private.migration_202612240003_prior(signature text PRIMARY KEY, definition text NOT NULL);
CREATE TABLE app_private.migration_202612240003_actual(task_id bigint PRIMARY KEY, actual_minutes numeric NOT NULL);
REVOKE ALL ON app_private.migration_202612240003_prior,app_private.migration_202612240003_actual FROM PUBLIC,anon,authenticated,service_role;

-- 1. sessions and entries --------------------------------------------------------------------------------------------------
ALTER TABLE public."Task_work_sessions" ADD COLUMN paused_at timestamptz, ADD COLUMN paused_seconds integer NOT NULL DEFAULT 0,
 ADD CONSTRAINT task_work_sessions_paused_seconds CHECK (paused_seconds>=0),
 ADD CONSTRAINT task_work_sessions_pause_open CHECK (paused_at IS NULL OR ended_at IS NULL);
CREATE TABLE public."Task_time_entries"(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 task_id bigint NOT NULL REFERENCES public."Tasks"(id) ON DELETE CASCADE,
 employee_id bigint NOT NULL REFERENCES public."Employees"(id),
 work_date date NOT NULL,
 seconds integer NOT NULL CONSTRAINT task_time_entries_seconds CHECK (seconds>0 AND seconds<=2678400),
 source text NOT NULL CONSTRAINT task_time_entries_source CHECK (source IN ('timer','manual','legacy')),
 comment text CONSTRAINT task_time_entries_comment CHECK (comment IS NULL OR length(comment) BETWEEN 1 AND 1000),
 session_id bigint UNIQUE REFERENCES public."Task_work_sessions"(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 created_by_employee_id bigint REFERENCES public."Employees"(id),
 updated_at timestamptz,
 updated_by_employee_id bigint REFERENCES public."Employees"(id),
 deleted_at timestamptz,
 deleted_by_employee_id bigint REFERENCES public."Employees"(id),
 CONSTRAINT task_time_entries_session CHECK ((source='timer')=(session_id IS NOT NULL)),
 CONSTRAINT task_time_entries_deleted CHECK ((deleted_at IS NULL)=(deleted_by_employee_id IS NULL))
);
CREATE INDEX task_time_entries_task ON public."Task_time_entries"(task_id) WHERE deleted_at IS NULL;
CREATE INDEX task_time_entries_employee ON public."Task_time_entries"(employee_id,work_date) WHERE deleted_at IS NULL;
ALTER TABLE public."Task_time_entries" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."Task_time_entries" FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.session_seconds(s public."Task_work_sessions",p_now timestamptz) RETURNS integer LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT greatest(0,floor(extract(epoch FROM coalesce(s.ended_at,p_now)-s.started_at))::integer-s.paused_seconds
  -CASE WHEN s.paused_at IS NOT NULL AND s.ended_at IS NULL THEN floor(extract(epoch FROM p_now-s.paused_at))::integer ELSE 0 END) $$;
-- a pause still running when a session is closed by any path counts as paused time
CREATE FUNCTION app_private.session_close_fold() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.ended_at IS NOT NULL AND NEW.paused_at IS NOT NULL THEN
  NEW.paused_seconds:=NEW.paused_seconds+greatest(0,floor(extract(epoch FROM NEW.ended_at-NEW.paused_at))::integer); NEW.paused_at:=NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER session_close_fold BEFORE UPDATE OF ended_at ON public."Task_work_sessions" FOR EACH ROW WHEN (OLD.ended_at IS NULL AND NEW.ended_at IS NOT NULL) EXECUTE FUNCTION app_private.session_close_fold();
-- exactly one timer entry per closed session, whatever closed it (timer_stop, switch, the older work commands)
CREATE FUNCTION app_private.session_close_entry() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE secs integer:=app_private.session_seconds(NEW,NEW.ended_at); BEGIN
 IF secs>0 THEN
  INSERT INTO public."Task_time_entries"(task_id,employee_id,work_date,seconds,source,session_id,created_by_employee_id)
  VALUES(NEW.task_id,NEW.employee_id,(NEW.started_at AT TIME ZONE app_private.sprint_zone())::date,least(secs,2678400),'timer',NEW.id,NEW.employee_id)
  ON CONFLICT(session_id) DO NOTHING;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER session_close_entry AFTER UPDATE OF ended_at ON public."Task_work_sessions" FOR EACH ROW WHEN (OLD.ended_at IS NULL AND NEW.ended_at IS NOT NULL) EXECUTE FUNCTION app_private.session_close_entry();
-- Tasks.actual_minutes = live entries (cache for every older reader); no version bump: it is derived data
CREATE FUNCTION app_private.time_entry_cache() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tid bigint:=CASE WHEN TG_OP='DELETE' THEN OLD.task_id ELSE NEW.task_id END; BEGIN
 UPDATE public."Tasks" SET actual_minutes=(SELECT coalesce(sum(seconds),0)/60.0 FROM public."Task_time_entries" WHERE task_id=tid AND deleted_at IS NULL) WHERE id=tid;
 RETURN NULL;
END $$;
CREATE TRIGGER time_entry_cache AFTER INSERT OR UPDATE OR DELETE ON public."Task_time_entries" FOR EACH ROW EXECUTE FUNCTION app_private.time_entry_cache();

-- 2. backfill (closed sessions → timer entries; an old aggregate above its sessions → one legacy entry) -------------------
INSERT INTO app_private.migration_202612240003_actual SELECT id,actual_minutes FROM public."Tasks" WHERE actual_minutes<>0;
INSERT INTO public."Task_time_entries"(task_id,employee_id,work_date,seconds,source,session_id,created_by_employee_id,created_at)
SELECT s.task_id,s.employee_id,(s.started_at AT TIME ZONE app_private.sprint_zone())::date,least(app_private.session_seconds(s,s.ended_at),2678400),'timer',s.id,s.employee_id,s.ended_at
FROM public."Task_work_sessions" s WHERE s.ended_at IS NOT NULL AND app_private.session_seconds(s,s.ended_at)>0 ORDER BY s.id;
INSERT INTO public."Task_time_entries"(task_id,employee_id,work_date,seconds,source,created_by_employee_id,created_at)
SELECT t.id,coalesce(t.assigned_to_employee_id,t.created_by_employee_id),(coalesce(t.completed_at,t.updated_at) AT TIME ZONE app_private.sprint_zone())::date,
 least(round(t.actual_minutes*60-coalesce(x.secs,0))::integer,2678400),'legacy',coalesce(t.assigned_to_employee_id,t.created_by_employee_id),t.updated_at
FROM public."Tasks" t LEFT JOIN (SELECT task_id,sum(seconds) secs FROM public."Task_time_entries" GROUP BY task_id) x ON x.task_id=t.id
WHERE round(t.actual_minutes*60-coalesce(x.secs,0))>=60;
-- the cache = live entries for every task that had a value or has entries now (a sub-minute remainder is dropped)
UPDATE public."Tasks" t SET actual_minutes=(SELECT coalesce(sum(e.seconds),0)/60.0 FROM public."Task_time_entries" e WHERE e.task_id=t.id AND e.deleted_at IS NULL)
WHERE t.actual_minutes<>0 OR EXISTS(SELECT FROM public."Task_time_entries" e WHERE e.task_id=t.id);

-- 3. older close path: the cache is the entries, not the raw sessions ---------------------------------------------------------
DO $$ DECLARE r record; d text; BEGIN
 FOR r IN SELECT * FROM (VALUES
  ('app_private.task_finish_interval(bigint,text)',
   $a$ UPDATE public."Tasks" SET actual_minutes=(SELECT coalesce(sum(extract(epoch FROM ended_at-started_at)/60),0) FROM public."Task_work_sessions" WHERE task_id=p_task AND ended_at IS NOT NULL) WHERE id=p_task;$a$,
   $b$ -- 202612240003: actual time is the sum of the time entries (the session close wrote its entry)
 UPDATE public."Tasks" SET actual_minutes=(SELECT coalesce(sum(seconds),0)/60.0 FROM public."Task_time_entries" WHERE task_id=p_task AND deleted_at IS NULL) WHERE id=p_task;$b$)
 ) v(sig,anchor,replacement) LOOP
  d:=pg_get_functiondef(to_regprocedure(r.sig));
  IF (length(d)-length(replace(d,r.anchor,'')))/length(r.anchor)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT % anchor',r.sig; END IF;
  INSERT INTO app_private.migration_202612240003_prior VALUES(r.sig,d);
  EXECUTE replace(d,r.anchor,r.replacement);
 END LOOP;
END $$;

-- 4. timer commands (replace the Stage 3 start / stop) -------------------------------------------------------------------
INSERT INTO app_private.migration_202612240003_prior SELECT s,pg_get_functiondef(to_regprocedure(s)) FROM unnest(ARRAY['app_private.task_timer_command(text,jsonb,uuid)']) s;
CREATE FUNCTION app_private.timer_close(p_session public."Task_work_sessions",p_reason text,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s public."Task_work_sessions"; t public."Tasks"; e public."Task_time_entries"; BEGIN
 UPDATE public."Task_work_sessions" SET ended_at=clock_timestamp(),reason=p_reason WHERE id=p_session.id AND ended_at IS NULL RETURNING * INTO s;
 UPDATE public."Task_work_contexts" SET current_task_id=NULL WHERE employee_id=s.employee_id AND current_task_id=s.task_id;
 SELECT * INTO e FROM public."Task_time_entries" WHERE session_id=s.id;
 UPDATE public."Tasks" SET version=version+1,updated_at=clock_timestamp() WHERE id=s.task_id RETURNING * INTO t;
 PERFORM app_private.task_event(t.id,'TASK_TIMER_STOPPED',p_op,NULL,jsonb_build_object('session_id',s.id,'seconds',coalesce(e.seconds,0),'entry_id',e.id,'reason',p_reason));
 RETURN to_jsonb(t);
END $$;
CREATE OR REPLACE FUNCTION app_private.task_timer_command(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; t public."Tasks"; s public."Task_work_sessions"; cur public."Task_work_sessions"; kind text; BEGIN
 a:=app_private.task_actor(); PERFORM app_private.task_lock(a.id);
 SELECT * INTO cur FROM public."Task_work_sessions" WHERE employee_id=a.id AND ended_at IS NULL FOR UPDATE;
 IF p_action='timer_start' THEN
  SELECT * INTO t FROM public."Tasks" WHERE id=(p_args->>'task_id')::bigint AND assigned_to_employee_id=a.id FOR UPDATE;
  IF NOT FOUND OR t.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
  IF t.status IN ('completed','cancelled') THEN RAISE EXCEPTION 'TASK_FINAL'; END IF;
  IF cur.id IS NOT NULL AND cur.task_id=t.id THEN
   -- start on the task of the open session: a paused one continues, a running one stays as it is
   IF cur.paused_at IS NULL THEN RETURN to_jsonb(t)||jsonb_build_object('timer',app_private.timer_json(cur)); END IF;
   p_action:='timer_resume';
  ELSIF cur.id IS NOT NULL THEN
   IF coalesce((p_args->>'switch')::boolean,false) IS NOT TRUE THEN RAISE EXCEPTION 'ACTIVE_TASK_EXISTS'; END IF;
   PERFORM app_private.timer_close(cur,'timer_switch',p_op); -- the time of the first session is recorded (РБ-069)
   cur:=NULL;
  END IF;
  IF p_action='timer_start' THEN
   INSERT INTO public."Task_work_sessions"(task_id,employee_id) VALUES(t.id,a.id) RETURNING * INTO s;
   INSERT INTO public."Task_work_contexts"(employee_id,current_task_id,started) VALUES(a.id,t.id,true)
    ON CONFLICT(employee_id) DO UPDATE SET current_task_id=excluded.current_task_id,started=true,updated_at=clock_timestamp();
   kind:='TASK_TIMER_STARTED';
  END IF;
 ELSE
  -- pause / resume / stop act on the person's own open session of that task (ownership, not the current assignment)
  IF cur.id IS NULL OR cur.task_id<>(p_args->>'task_id')::bigint THEN RAISE EXCEPTION 'TIMER_NOT_RUNNING'; END IF;
  IF p_action='timer_stop' THEN RETURN app_private.timer_close(cur,'timer_stop',p_op)||jsonb_build_object('timer',jsonb_build_object('running',false,'session_id',cur.id)); END IF;
 END IF;
 IF p_action='timer_pause' THEN
  IF cur.paused_at IS NOT NULL THEN SELECT * INTO t FROM public."Tasks" WHERE id=cur.task_id; RETURN to_jsonb(t)||jsonb_build_object('timer',app_private.timer_json(cur)); END IF;
  UPDATE public."Task_work_sessions" SET paused_at=clock_timestamp() WHERE id=cur.id RETURNING * INTO s; kind:='TASK_TIMER_PAUSED';
 ELSIF p_action='timer_resume' THEN
  IF cur.paused_at IS NULL THEN SELECT * INTO t FROM public."Tasks" WHERE id=cur.task_id; RETURN to_jsonb(t)||jsonb_build_object('timer',app_private.timer_json(cur)); END IF;
  UPDATE public."Task_work_sessions" SET paused_seconds=paused_seconds+greatest(0,floor(extract(epoch FROM clock_timestamp()-paused_at))::integer),paused_at=NULL WHERE id=cur.id RETURNING * INTO s;
  kind:='TASK_TIMER_RESUMED';
 END IF;
 UPDATE public."Tasks" SET version=version+1,updated_at=clock_timestamp() WHERE id=s.task_id RETURNING * INTO t; -- one event per task version
 PERFORM app_private.task_event(t.id,kind,p_op,NULL,jsonb_build_object('session_id',s.id));
 RETURN to_jsonb(t)||jsonb_build_object('timer',app_private.timer_json(s));
END $$;
CREATE FUNCTION app_private.timer_json(s public."Task_work_sessions") RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN s.id IS NULL THEN NULL ELSE jsonb_build_object('session_id',s.id,'task_id',s.task_id,'running',s.ended_at IS NULL,
  'state',CASE WHEN s.ended_at IS NOT NULL THEN 'stopped' WHEN s.paused_at IS NOT NULL THEN 'paused' ELSE 'running' END,
  'started_at',s.started_at,'paused_at',s.paused_at,'elapsed_seconds',app_private.session_seconds(s,clock_timestamp()),'server_now',clock_timestamp()) END $$;

-- 5. time entries ------------------------------------------------------------------------------------------------------------
CREATE FUNCTION app_private.time_entry_command(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; t public."Tasks"; e public."Task_time_entries"; b jsonb; secs integer; day date; note text; BEGIN
 a:=app_private.task_actor();
 IF p_action='time_add' THEN
  SELECT * INTO t FROM public."Tasks" WHERE id=(p_args->>'task_id')::bigint FOR UPDATE;
 ELSE
  SELECT * INTO e FROM public."Task_time_entries" WHERE id=(p_args->>'entry_id')::bigint AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'TIME_ENTRY_NOT_FOUND'; END IF;
  SELECT * INTO t FROM public."Tasks" WHERE id=e.task_id FOR UPDATE;
 END IF;
 IF t.id IS NULL OR t.deleted_at IS NOT NULL OR NOT app_private.task_can_read(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 IF p_action='time_add' AND NOT (t.assigned_to_employee_id=a.id OR app_private.task_can_edit(t)
   OR EXISTS(SELECT FROM public."Task_participants" tp WHERE tp.task_id=t.id AND tp.employee_id=a.id)) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 IF p_action<>'time_add' AND e.employee_id<>a.id AND NOT app_private.has_permission('tasks.admin') THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 IF p_args ? 'minutes' THEN
  secs:=(p_args->>'minutes')::integer*60;
  IF secs NOT BETWEEN 60 AND 86400 THEN RAISE EXCEPTION 'INVALID_TIME_ENTRY'; END IF;
 END IF;
 IF p_args ? 'work_date' THEN
  day:=(p_args->>'work_date')::date;
  IF day IS NULL OR day<DATE '2000-01-01' OR day>app_private.task_today() THEN RAISE EXCEPTION 'INVALID_TIME_ENTRY'; END IF;
 END IF;
 IF p_args ? 'comment' THEN
  note:=nullif(btrim(regexp_replace(coalesce(p_args->>'comment',''),'[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]','','g')),'');
  IF length(note)>1000 THEN RAISE EXCEPTION 'INVALID_TIME_ENTRY'; END IF;
 END IF;
 b:=to_jsonb(t);
 IF p_action='time_add' THEN
  IF secs IS NULL THEN RAISE EXCEPTION 'INVALID_TIME_ENTRY'; END IF;
  INSERT INTO public."Task_time_entries"(task_id,employee_id,work_date,seconds,source,comment,created_by_employee_id)
  VALUES(t.id,a.id,coalesce(day,app_private.task_today()),secs,'manual',note,a.id) RETURNING * INTO e;
  UPDATE public."Tasks" SET version=version+1,updated_at=clock_timestamp() WHERE id=t.id RETURNING * INTO t;
  PERFORM app_private.task_event(t.id,'TIME_ENTRY_ADDED',p_op,b,jsonb_build_object('entry',app_private.time_entry_json(e)));
 ELSIF p_action='time_edit' THEN
  DECLARE before_entry jsonb:=app_private.time_entry_json(e); BEGIN
   UPDATE public."Task_time_entries" SET seconds=coalesce(secs,seconds),work_date=coalesce(day,work_date),comment=CASE WHEN p_args ? 'comment' THEN note ELSE comment END,
    updated_at=clock_timestamp(),updated_by_employee_id=a.id WHERE id=e.id RETURNING * INTO e;
   IF app_private.time_entry_json(e)-ARRAY['updated_at']=before_entry-ARRAY['updated_at'] THEN RETURN to_jsonb(t); END IF;
   UPDATE public."Tasks" SET version=version+1,updated_at=clock_timestamp() WHERE id=t.id RETURNING * INTO t;
   PERFORM app_private.task_event(t.id,'TIME_ENTRY_CHANGED',p_op,b,jsonb_build_object('entry',app_private.time_entry_json(e),'entry_before',before_entry));
  END;
 ELSIF p_action='time_delete' THEN
  UPDATE public."Task_time_entries" SET deleted_at=clock_timestamp(),deleted_by_employee_id=a.id WHERE id=e.id RETURNING * INTO e;
  UPDATE public."Tasks" SET version=version+1,updated_at=clock_timestamp() WHERE id=t.id RETURNING * INTO t;
  PERFORM app_private.task_event(t.id,'TIME_ENTRY_DELETED',p_op,b,jsonb_build_object('entry',app_private.time_entry_json(e)));
 ELSE RAISE EXCEPTION 'INVALID_ACTION'; END IF;
 SELECT * INTO t FROM public."Tasks" WHERE id=t.id;
 RETURN to_jsonb(t)||jsonb_build_object('entry',app_private.time_entry_json(e));
END $$;
CREATE FUNCTION app_private.time_entry_json(e public."Task_time_entries") RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',e.id,'task_id',e.task_id,'employee_id',e.employee_id,'work_date',e.work_date,'seconds',e.seconds,'source',e.source,'comment',e.comment,
  'session_id',e.session_id,'created_at',e.created_at,'updated_at',e.updated_at,'deleted_at',e.deleted_at) $$;
-- the time block of the card: own entries, the subtasks' total separately (every live descendant, like the progress)
CREATE FUNCTION app_private.task_time_json(p_task public."Tasks") RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; admin boolean; own integer; sub integer; BEGIN
 a:=app_private.task_actor(); admin:=app_private.has_permission('tasks.admin');
 SELECT coalesce(sum(seconds),0) INTO own FROM public."Task_time_entries" WHERE task_id=p_task.id AND deleted_at IS NULL;
 WITH RECURSIVE d AS (SELECT id FROM public."Tasks" WHERE parent_task_id=p_task.id AND deleted_at IS NULL
  UNION ALL SELECT c.id FROM public."Tasks" c JOIN d ON c.parent_task_id=d.id WHERE c.deleted_at IS NULL)
 SELECT coalesce(sum(e.seconds),0) INTO sub FROM public."Task_time_entries" e WHERE e.deleted_at IS NULL AND e.task_id IN (SELECT id FROM d);
 RETURN jsonb_build_object('estimate_minutes',p_task.estimated_minutes,'actual_seconds',own,'subtasks_seconds',sub,'total_seconds',own+sub,
  'can_add',p_task.deleted_at IS NULL AND (p_task.assigned_to_employee_id=a.id OR app_private.task_can_edit(p_task)
   OR EXISTS(SELECT FROM public."Task_participants" tp WHERE tp.task_id=p_task.id AND tp.employee_id=a.id)),
  'entries',(SELECT coalesce(jsonb_agg(app_private.time_entry_json(e)||jsonb_build_object(
    'employee',(SELECT jsonb_build_object('id',x.id,'name',x.name,'avatar_path',x.avatar_path) FROM public."Employees" x WHERE x.id=e.employee_id),
    'can_edit',p_task.deleted_at IS NULL AND (e.employee_id=a.id OR admin)) ORDER BY e.work_date DESC,e.id DESC),'[]')
   FROM public."Task_time_entries" e WHERE e.task_id=p_task.id AND e.deleted_at IS NULL));
END $$;

-- 6. reads ------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION public.tasks_timer_current() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; s public."Task_work_sessions"; t public."Tasks"; BEGIN
 a:=app_private.task_actor();
 SELECT * INTO s FROM public."Task_work_sessions" WHERE employee_id=a.id AND ended_at IS NULL;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO t FROM public."Tasks" WHERE id=s.task_id;
 RETURN app_private.timer_json(s)||jsonb_build_object('readable',app_private.task_can_read(t) AND t.deleted_at IS NULL,
  'title',CASE WHEN app_private.task_can_read(t) AND t.deleted_at IS NULL THEN t.title END,'version',CASE WHEN app_private.task_can_read(t) THEN t.version END);
END $$;

DO $$ DECLARE r record; d text; BEGIN
 FOR r IN SELECT * FROM (VALUES
  -- card: timer state of the open task (own session: state + elapsed) and the time block
  ('public.tasks_details(bigint)',$a$   'timer',(SELECT jsonb_build_object('running',coalesce(bool_or(s.ended_at IS NULL),false),'mine',coalesce(bool_or(s.ended_at IS NULL AND s.employee_id=a.id),false),'sessions',count(*),
     'minutes',coalesce(round(sum(extract(epoch FROM coalesce(s.ended_at,clock_timestamp())-s.started_at))/60),0)) FROM public."Task_work_sessions" s WHERE s.task_id=t.id),$a$,
   $b$   'timer',(SELECT jsonb_build_object('running',coalesce(bool_or(s.ended_at IS NULL),false),'mine',coalesce(bool_or(s.ended_at IS NULL AND s.employee_id=a.id),false),'sessions',count(*),
     'minutes',coalesce(round(sum(app_private.session_seconds(s,clock_timestamp()))/60.0),0))
     ||coalesce((SELECT app_private.timer_json(o) FROM public."Task_work_sessions" o WHERE o.task_id=t.id AND o.employee_id=a.id AND o.ended_at IS NULL),'{}')
     FROM public."Task_work_sessions" s WHERE s.task_id=t.id),
   -- 202612240003: time tracking (РБ-070)
   'time',app_private.task_time_json(t),$b$),
  ('app_private.task_notify(bigint,public."Tasks",bigint,text,jsonb)',$a$'TASK_DEPARTMENTS_CHANGED','TASK_PARTICIPANTS_CHANGED','TASK_PLANNED_FOR_CHANGED') THEN RETURN; END IF;$a$,
   $b$'TASK_DEPARTMENTS_CHANGED','TASK_PARTICIPANTS_CHANGED','TASK_PLANNED_FOR_CHANGED','TASK_TIMER_PAUSED','TASK_TIMER_RESUMED','TIME_ENTRY_ADDED','TIME_ENTRY_CHANGED','TIME_ENTRY_DELETED') THEN RETURN; END IF;$b$),
  ('app_private.task_validate_args(text,jsonb)',$a$ -- 202612240002: task fields (РБ-062 … РБ-065)$a$,$b$ -- 202612240003: timer and time entries (РБ-069 / РБ-070)
 IF p_action IN ('timer_start','timer_pause','timer_resume','timer_stop') THEN
  IF p_args-ARRAY['task_id','version','switch']<>'{}' OR jsonb_typeof(p_args->'task_id') IS DISTINCT FROM 'number'
   OR (p_args ? 'switch' AND jsonb_typeof(p_args->'switch')<>'boolean') OR (p_action<>'timer_start' AND p_args ? 'switch') THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  RETURN;
 END IF;
 IF p_action IN ('time_add','time_edit','time_delete') THEN
  IF p_args-(CASE p_action WHEN 'time_add' THEN ARRAY['task_id','minutes','work_date','comment'] WHEN 'time_edit' THEN ARRAY['entry_id','minutes','work_date','comment'] ELSE ARRAY['entry_id'] END)<>'{}'
   OR (p_action='time_add' AND (jsonb_typeof(p_args->'task_id') IS DISTINCT FROM 'number' OR jsonb_typeof(p_args->'minutes') IS DISTINCT FROM 'number'))
   OR (p_action<>'time_add' AND jsonb_typeof(p_args->'entry_id') IS DISTINCT FROM 'number')
   OR (p_args ? 'minutes' AND (jsonb_typeof(p_args->'minutes')<>'number' OR (p_args->>'minutes') !~ '^[0-9]{1,5}$'))
   OR (p_args ? 'work_date' AND (jsonb_typeof(p_args->'work_date')<>'string' OR (p_args->>'work_date') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'))
   OR (p_args ? 'comment' AND jsonb_typeof(p_args->'comment') NOT IN ('string','null')) THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  RETURN;
 END IF;
 -- 202612240002: task fields (РБ-062 … РБ-065)$b$),
  ('app_private.task_dispatch(text,jsonb,uuid)',$a$ -- 202612240002: task fields (РБ-062 … РБ-065)$a$,$b$ -- 202612240003: timer and time entries (РБ-069 / РБ-070)
 IF p_action IN ('timer_start','timer_pause','timer_resume','timer_stop') THEN RETURN app_private.task_timer_command(p_action,p_args,p_op); END IF;
 IF p_action IN ('time_add','time_edit','time_delete') THEN RETURN app_private.time_entry_command(p_action,p_args,p_op); END IF;
 -- 202612240002: task fields (РБ-062 … РБ-065)$b$)
 ) v(sig,anchor,replacement) LOOP
  IF to_regprocedure(r.sig) IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT % missing',r.sig; END IF;
  d:=pg_get_functiondef(to_regprocedure(r.sig));
  IF (length(d)-length(replace(d,r.anchor,'')))/length(r.anchor)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT % anchor',r.sig; END IF;
  INSERT INTO app_private.migration_202612240003_prior VALUES(r.sig,d) ON CONFLICT(signature) DO NOTHING;
  EXECUTE replace(d,r.anchor,r.replacement);
 END LOOP;
END $$;

REVOKE ALL ON FUNCTION app_private.session_seconds(public."Task_work_sessions",timestamptz),app_private.session_close_fold(),app_private.session_close_entry(),
 app_private.time_entry_cache(),app_private.timer_close(public."Task_work_sessions",text,uuid),app_private.timer_json(public."Task_work_sessions"),
 app_private.time_entry_command(text,jsonb,uuid),app_private.time_entry_json(public."Task_time_entries"),app_private.task_time_json(public."Tasks"),
 public.tasks_timer_current() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.tasks_timer_current() TO authenticated;
COMMIT;
