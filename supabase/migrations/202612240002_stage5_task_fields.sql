-- Stage 5, part 2 — task data (РБ-058 server side, РБ-059, РБ-062, РБ-063, РБ-064, РБ-065; У-056 … У-059; П-27).
--  * РБ-062 (changes РБ-034 / У-025): public."Task_departments" (unique task × department, ordered) replaces the single
--    task department. Every existing Tasks.task_department_id becomes one link (null = no department; archived ones are
--    kept). Tasks.task_department_id stays as the compatibility mirror of the first link, so the Stage 3 writers
--    (recurring instances, process launch, set_department) keep working: a write of the column by them replaces the
--    links with that one department (trigger), while the new commands maintain both (app.dept_sync).
--    public."Task_participants" (unique task × employee): involved people, separate from the assignee. A participant
--    may READ the task (task_can_read) and sees it in «Релевантні мені»; participants are recipients of the task
--    notifications like the author and commenters, and get «Вас додано учасником» when added (РБ-081 modes: later).
--    Commands: set_departments, set_participants (edit right; only active records may be newly linked, existing
--    inactive links may stay; ids are deduplicated); create takes department_ids / participant_ids.
--  * РБ-063 (У-058): a new subtask copies the parent's active departments and category unless the request names them;
--    later changes of the parent never cascade.
--  * РБ-064 (У-059, П-27): Tasks.planned_for_date (+ optional planned_for_time, company time zone) — «Заплановано на».
--    Separate from the scheduler's planned_date (process / capacity planning) and from the deadline; it never changes the
--    sprint or the overdue rule. Command set_planned_for (edit right or the assignee).
--  * РБ-059: new tasks default to 30 minutes on every create path (column default + create argument).
--  * РБ-065: Tasks.description_format ('plain' for every existing description: shown as is; 'markdown' for text saved
--    by the rich editor), comment format in the event metadata / Task_comment_states.format. Markdown text is sanitised
--    on the server (app_private.rich_text_clean): HTML tags / comments / script blocks removed, links only http(s) /
--    mailto / attachment:<uuid> (a screenshot pasted into the text = a reference to the task's own attachment). The client renders through its own escaping renderer (no HTML from the database is ever injected).
--  * Reads: tasks_people (choice list of participants), tasks_details (departments, participants, comment formats), tasks_sprint_data (departments, participants,
--    «relevant» incl. participation, department colours), tasks_list «relevant» incl. participation.
-- Rollback: supabase/rollback/stage5/202612240002_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240001_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612240001'; END IF;
 IF to_regclass('app_private.migration_202612240002_prior') IS NOT NULL OR to_regclass('public."Task_participants"') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612240002 already applied'; END IF;
END $$;
CREATE TABLE app_private.migration_202612240002_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612240002_prior FROM PUBLIC,anon,authenticated,service_role;

-- 1. tables and columns ------------------------------------------------------------------------------------------------
CREATE TABLE public."Task_departments"(
 task_id bigint NOT NULL REFERENCES public."Tasks"(id) ON DELETE CASCADE,
 department_id bigint NOT NULL REFERENCES public."Departments"(id),
 position integer NOT NULL DEFAULT 0,
 added_by_employee_id bigint REFERENCES public."Employees"(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(task_id,department_id)
);
CREATE INDEX task_departments_department ON public."Task_departments"(department_id);
CREATE TABLE public."Task_participants"(
 task_id bigint NOT NULL REFERENCES public."Tasks"(id) ON DELETE CASCADE,
 employee_id bigint NOT NULL REFERENCES public."Employees"(id),
 added_by_employee_id bigint REFERENCES public."Employees"(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(task_id,employee_id)
);
CREATE INDEX task_participants_employee ON public."Task_participants"(employee_id);
ALTER TABLE public."Task_departments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Task_participants" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."Task_departments",public."Task_participants" FROM PUBLIC,anon,authenticated,service_role;
-- links of a purged task go with it (ON DELETE CASCADE inside the RB-020 purge)
INSERT INTO public."Task_departments"(task_id,department_id,position) SELECT id,task_department_id,0 FROM public."Tasks" WHERE task_department_id IS NOT NULL;

ALTER TABLE public."Tasks" ADD COLUMN planned_for_date date, ADD COLUMN planned_for_time time without time zone,
 ADD COLUMN description_format text NOT NULL DEFAULT 'plain',
 ADD CONSTRAINT tasks_planned_for_time CHECK (planned_for_time IS NULL OR planned_for_date IS NOT NULL),
 ADD CONSTRAINT tasks_planned_for_range CHECK (planned_for_date IS NULL OR planned_for_date BETWEEN DATE '2000-01-01' AND DATE '2100-12-31'),
 ADD CONSTRAINT tasks_description_format CHECK (description_format IN ('plain','markdown'));
ALTER TABLE public."Tasks" ALTER COLUMN estimated_minutes SET DEFAULT 30;
ALTER TABLE public."Task_comment_states" ADD COLUMN format text CONSTRAINT task_comment_states_format CHECK (format IN ('plain','markdown'));

-- 2. helpers ----------------------------------------------------------------------------------------------------------------
CREATE FUNCTION app_private.rich_text_clean(p_text text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
  coalesce(p_text,''),
  '[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]','','g'),                                     -- control characters
  '<!--.*?-->','','g'),                                                            -- HTML comments
  '<(script|style|iframe|object|embed|svg|math|template)\M[^>]*>.*?</\1\s*>','','gi'), -- dangerous blocks with content
  '</?[a-zA-Z][a-zA-Z0-9-]*(\s[^>]*)?/?>','','g'),                                -- any remaining tag
  '\[([^\]]*)\]\((?!(https?://|mailto:|attachment:[0-9a-f-]{36}\)))([^()]|\([^()]*\))*\)','\1','gi') -- links: http(s), mailto, attachment:<id>
$$;
CREATE FUNCTION app_private.task_departments_json(p_task bigint) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',d.id,'name',d.name,'color',d.color,'archived',NOT d.active) ORDER BY l.position,l.created_at,d.id),'[]')
 FROM public."Task_departments" l JOIN public."Departments" d ON d.id=l.department_id WHERE l.task_id=p_task $$;
CREATE FUNCTION app_private.task_participants_json(p_task bigint) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'avatar_path',e.avatar_path,'active',e.active IS TRUE AND e.archived_at IS NULL) ORDER BY l.created_at,e.id),'[]')
 FROM public."Task_participants" l JOIN public."Employees" e ON e.id=l.employee_id WHERE l.task_id=p_task $$;
-- ids of a JSON array (numbers), deduplicated in their first order
CREATE FUNCTION app_private.json_id_list(p jsonb) RETURNS bigint[] LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT coalesce(array_agg(v ORDER BY o),'{}') FROM (SELECT v,min(o) o FROM jsonb_array_elements_text(coalesce(p,'[]')) WITH ORDINALITY x(v0,o) CROSS JOIN LATERAL (SELECT v0::bigint v) y GROUP BY v) z $$;
-- departments of a task: new ids must be active, linked ones may stay even when archived (У-055)
CREATE FUNCTION app_private.task_departments_set(p_task bigint,p_ids bigint[],p_actor bigint) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i integer; BEGIN
 IF coalesce(array_length(p_ids,1),0)>20 THEN RAISE EXCEPTION 'INVALID_DEPARTMENT'; END IF;
 IF EXISTS(SELECT FROM unnest(p_ids) x(id) WHERE NOT EXISTS(SELECT FROM public."Task_departments" l WHERE l.task_id=p_task AND l.department_id=x.id)
   AND NOT EXISTS(SELECT FROM public."Departments" d WHERE d.id=x.id AND d.active)) THEN RAISE EXCEPTION 'INVALID_DEPARTMENT'; END IF;
 PERFORM set_config('app.dept_sync','on',true);
 DELETE FROM public."Task_departments" WHERE task_id=p_task AND NOT (department_id = ANY (p_ids));
 FOR i IN 1..coalesce(array_length(p_ids,1),0) LOOP
  INSERT INTO public."Task_departments"(task_id,department_id,position,added_by_employee_id) VALUES(p_task,p_ids[i],i-1,p_actor)
  ON CONFLICT(task_id,department_id) DO UPDATE SET position=EXCLUDED.position;
 END LOOP;
 UPDATE public."Tasks" SET task_department_id=p_ids[1] WHERE id=p_task AND task_department_id IS DISTINCT FROM p_ids[1];
 PERFORM set_config('app.dept_sync','',true);
END $$;
-- participants: new ids must be active, linked employees with access to Work; existing (now inactive) ones may stay
CREATE FUNCTION app_private.task_participants_set(p_task bigint,p_ids bigint[],p_actor bigint) RETURNS bigint[] LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE added bigint[]; BEGIN
 IF coalesce(array_length(p_ids,1),0)>50 THEN RAISE EXCEPTION 'INVALID_PARTICIPANT'; END IF;
 SELECT coalesce(array_agg(x.id),'{}') INTO added FROM unnest(p_ids) x(id) WHERE NOT EXISTS(SELECT FROM public."Task_participants" l WHERE l.task_id=p_task AND l.employee_id=x.id);
 IF EXISTS(SELECT FROM unnest(added) x(id) WHERE NOT EXISTS(SELECT FROM public."Employees" e WHERE e.id=x.id AND e.active IS TRUE AND e.archived_at IS NULL
   AND e.auth_user_id IS NOT NULL AND app_private.role_has_permission(e.role,'tasks.access'))) THEN RAISE EXCEPTION 'INVALID_PARTICIPANT'; END IF;
 DELETE FROM public."Task_participants" WHERE task_id=p_task AND NOT (employee_id = ANY (p_ids));
 INSERT INTO public."Task_participants"(task_id,employee_id,added_by_employee_id) SELECT p_task,x.id,p_actor FROM unnest(added) x(id) ON CONFLICT DO NOTHING;
 RETURN added;
END $$;
-- «Вас додано учасником» for the newly added people (never the actor, active only); РБ-081 modes come later
CREATE FUNCTION app_private.task_participants_notify(p_task bigint,p_event bigint,p_added bigint[],p_actor bigint) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 INSERT INTO public."Task_notifications"(recipient_employee_id,task_id,event_id,kind)
 SELECT e.id,p_task,p_event,'TASK_PARTICIPANT_ADDED' FROM unnest(p_added) x(id) JOIN public."Employees" e ON e.id=x.id AND e.active IS TRUE AND e.archived_at IS NULL
 WHERE x.id<>p_actor ON CONFLICT DO NOTHING $$;

-- 3. compatibility mirror: Stage 3 writers of Tasks.task_department_id (recurring instances, process launch) ------------
CREATE FUNCTION app_private.task_department_mirror() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF coalesce(current_setting('app.dept_sync',true),'')='on' THEN RETURN NULL; END IF;
 IF TG_OP='UPDATE' THEN DELETE FROM public."Task_departments" WHERE task_id=NEW.id AND department_id IS DISTINCT FROM NEW.task_department_id; END IF;
 IF NEW.task_department_id IS NOT NULL THEN
  INSERT INTO public."Task_departments"(task_id,department_id,position) VALUES(NEW.id,NEW.task_department_id,0) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER task_department_mirror_insert AFTER INSERT ON public."Tasks" FOR EACH ROW WHEN (NEW.task_department_id IS NOT NULL) EXECUTE FUNCTION app_private.task_department_mirror();
CREATE TRIGGER task_department_mirror_update AFTER UPDATE OF task_department_id ON public."Tasks" FOR EACH ROW WHEN (OLD.task_department_id IS DISTINCT FROM NEW.task_department_id) EXECUTE FUNCTION app_private.task_department_mirror();

-- Values of the current command that the Stage 3 code paths do not know are passed through transaction-local settings and
-- consumed by triggers on the first matching row (no extra dispatcher call frame, D-98):
--  app.s5_create (create: planned_for_*, description_format, task_department_id), app.s5_links (create: department and
--  participant ids), app.s5_event_meta (TASK_CREATED metadata: departments, participants, copied_from), app.s5_notify
--  (participants to notify once TASK_CREATED exists), app.s5_description_format (update: '<task id>:<format>'),
--  app.s5_comment_format (comment / comment_edit).
CREATE FUNCTION app_private.s5_take(p_name text) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE v text:=coalesce(current_setting(p_name,true),''); BEGIN
 IF v='' THEN RETURN NULL; END IF;
 PERFORM set_config(p_name,'',true);
 RETURN v::jsonb;
END $$;
CREATE FUNCTION app_private.task_create_fields() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE f jsonb; BEGIN
 f:=app_private.s5_take('app.s5_create');
 IF f IS NULL THEN RETURN NEW; END IF;
 IF f ? 'planned_for_date' THEN NEW.planned_for_date:=(f->>'planned_for_date')::date; NEW.planned_for_time:=(f->>'planned_for_time')::time; END IF;
 IF f ? 'description_format' THEN NEW.description_format:=f->>'description_format'; END IF;
 IF f ? 'task_department_id' THEN NEW.task_department_id:=(f->>'task_department_id')::bigint; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER task_create_fields BEFORE INSERT ON public."Tasks" FOR EACH ROW EXECUTE FUNCTION app_private.task_create_fields();
CREATE FUNCTION app_private.task_create_links() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE f jsonb; actor bigint; added bigint[]; BEGIN
 f:=app_private.s5_take('app.s5_links');
 IF f IS NULL THEN RETURN NULL; END IF;
 actor:=(app_private.task_actor()).id;
 IF jsonb_typeof(f->'departments')='array' THEN PERFORM app_private.task_departments_set(NEW.id,app_private.json_id_list(f->'departments'),actor); END IF;
 IF jsonb_typeof(f->'participants')='array' THEN
  added:=app_private.task_participants_set(NEW.id,app_private.json_id_list(f->'participants'),actor);
  IF coalesce(array_length(added,1),0)>0 THEN PERFORM set_config('app.s5_notify',jsonb_build_object('task',NEW.id,'ids',to_jsonb(added))::text,true); END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER task_create_links AFTER INSERT ON public."Tasks" FOR EACH ROW EXECUTE FUNCTION app_private.task_create_links();
CREATE FUNCTION app_private.task_description_format() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v text:=coalesce(current_setting('app.s5_description_format',true),''); BEGIN
 IF v<>'' AND split_part(v,':',1)=NEW.id::text THEN
  PERFORM set_config('app.s5_description_format','',true);
  NEW.description_format:=split_part(v,':',2);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER task_description_format BEFORE UPDATE ON public."Tasks" FOR EACH ROW EXECUTE FUNCTION app_private.task_description_format();
CREATE FUNCTION app_private.task_event_stage5_meta() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m jsonb; BEGIN
 IF NEW.event_type='TASK_CREATED' THEN
  m:=app_private.s5_take('app.s5_event_meta');
  IF m IS NOT NULL THEN NEW.metadata:=NEW.metadata||m; END IF;
 ELSIF NEW.event_type='COMMENT_ADDED' THEN
  m:=to_jsonb(nullif(coalesce(current_setting('app.s5_comment_format',true),''),''));
  PERFORM set_config('app.s5_comment_format','',true);
  IF m='"markdown"'::jsonb THEN NEW.metadata:=NEW.metadata||jsonb_build_object('format','markdown'); END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER task_event_stage5_meta BEFORE INSERT ON public."Task_events" FOR EACH ROW WHEN (NEW.event_type IN ('TASK_CREATED','COMMENT_ADDED')) EXECUTE FUNCTION app_private.task_event_stage5_meta();
CREATE FUNCTION app_private.task_event_stage5_notify() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m jsonb; BEGIN
 m:=nullif(coalesce(current_setting('app.s5_notify',true),''),'')::jsonb;
 IF m IS NULL OR (m->>'task')::bigint<>NEW.task_id THEN RETURN NULL; END IF;
 PERFORM set_config('app.s5_notify','',true);
 PERFORM app_private.task_participants_notify(NEW.task_id,NEW.id,app_private.json_id_list(m->'ids'),NEW.actor_employee_id);
 RETURN NULL;
END $$;
CREATE TRIGGER task_event_stage5_notify AFTER INSERT ON public."Task_events" FOR EACH ROW WHEN (NEW.event_type='TASK_CREATED') EXECUTE FUNCTION app_private.task_event_stage5_notify();
CREATE FUNCTION app_private.comment_state_format() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v text:=coalesce(current_setting('app.s5_comment_format',true),''); BEGIN
 IF NEW.body IS NULL THEN NEW.format:=NULL; RETURN NEW; END IF;
 IF v<>'' THEN PERFORM set_config('app.s5_comment_format','',true); NEW.format:=v; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER comment_state_format BEFORE INSERT OR UPDATE ON public."Task_comment_states" FOR EACH ROW EXECUTE FUNCTION app_private.comment_state_format();

-- 4. commands -----------------------------------------------------------------------------------------------------------
CREATE FUNCTION app_private.task_field_command(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; t public."Tasks"; b jsonb; before_list jsonb; ids bigint[]; added bigint[]; removed jsonb; ev bigint; d date; tm time; BEGIN
 a:=app_private.task_actor();
 SELECT * INTO t FROM public."Tasks" WHERE id=(p_args->>'task_id')::bigint FOR UPDATE;
 IF NOT FOUND OR t.deleted_at IS NOT NULL OR NOT app_private.task_can_read(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 IF p_action='set_planned_for' THEN
  IF NOT (app_private.task_can_edit(t) OR t.assigned_to_employee_id=a.id) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 ELSIF NOT app_private.task_can_edit(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 IF (p_args->>'version')::integer IS DISTINCT FROM t.version THEN RAISE EXCEPTION 'TASK_VERSION_CONFLICT'; END IF;
 IF t.status IN ('completed','cancelled') THEN RAISE EXCEPTION 'TASK_FINAL'; END IF;
 b:=to_jsonb(t);
 IF p_action='set_departments' THEN
  ids:=app_private.json_id_list(p_args->'department_ids');
  before_list:=app_private.task_departments_json(t.id);
  PERFORM app_private.task_departments_set(t.id,ids,a.id);
  IF app_private.task_departments_json(t.id)=before_list THEN RETURN to_jsonb(t); END IF;
  UPDATE public."Tasks" SET recurring_edited=recurring_edited OR recurring_template_id IS NOT NULL,version=version+1,updated_at=clock_timestamp() WHERE id=t.id RETURNING * INTO t;
  PERFORM app_private.task_event(t.id,'TASK_DEPARTMENTS_CHANGED',p_op,b,jsonb_build_object('from',before_list,'to',app_private.task_departments_json(t.id)));
 ELSIF p_action='set_participants' THEN
  ids:=app_private.json_id_list(p_args->'participant_ids');
  before_list:=app_private.task_participants_json(t.id);
  removed:=(SELECT coalesce(jsonb_agg(x),'[]') FROM jsonb_array_elements(before_list) x WHERE NOT ((x->>'id')::bigint = ANY (ids)));
  added:=app_private.task_participants_set(t.id,ids,a.id);
  IF coalesce(array_length(added,1),0)=0 AND jsonb_array_length(removed)=0 THEN RETURN to_jsonb(t); END IF;
  UPDATE public."Tasks" SET version=version+1,updated_at=clock_timestamp() WHERE id=t.id RETURNING * INTO t;
  PERFORM app_private.task_event(t.id,'TASK_PARTICIPANTS_CHANGED',p_op,b,jsonb_build_object('added',
   (SELECT coalesce(jsonb_agg(x),'[]') FROM jsonb_array_elements(app_private.task_participants_json(t.id)) x WHERE (x->>'id')::bigint = ANY (added)),'removed',removed));
  SELECT id INTO ev FROM public."Task_events" WHERE task_id=t.id AND task_version=t.version;
  PERFORM app_private.task_participants_notify(t.id,ev,added,a.id);
 ELSIF p_action='set_planned_for' THEN
  d:=(p_args->>'date')::date; tm:=(p_args->>'time')::time;
  IF tm IS NOT NULL AND d IS NULL THEN RAISE EXCEPTION 'INVALID_PLANNED_FOR'; END IF;
  IF d IS NOT NULL AND d NOT BETWEEN DATE '2000-01-01' AND DATE '2100-12-31' THEN RAISE EXCEPTION 'INVALID_PLANNED_FOR'; END IF;
  IF d IS NOT DISTINCT FROM t.planned_for_date AND tm IS NOT DISTINCT FROM t.planned_for_time THEN RETURN to_jsonb(t); END IF;
  UPDATE public."Tasks" SET planned_for_date=d,planned_for_time=tm,recurring_edited=recurring_edited OR recurring_template_id IS NOT NULL,version=version+1,updated_at=clock_timestamp() WHERE id=t.id RETURNING * INTO t;
  PERFORM app_private.task_event(t.id,'TASK_PLANNED_FOR_CHANGED',p_op,b,jsonb_build_object(
   'from',jsonb_build_object('date',b->>'planned_for_date','time',b->>'planned_for_time'),'to',jsonb_build_object('date',d,'time',to_char(tm,'HH24:MI'))));
 ELSE RAISE EXCEPTION 'INVALID_ACTION'; END IF;
 RETURN to_jsonb(t);
END $$;

-- create (all paths: ordinary, Backlog, subtask, quick input): defaults, inheritance, links, rich text ------------------
CREATE FUNCTION app_private.task_create_prepare(p_args jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE parent public."Tasks"; deps bigint[]; parts bigint[]; f jsonb:='{}'; fmt text; BEGIN
 fmt:=coalesce(p_args->>'description_format','plain');
 IF fmt NOT IN ('plain','markdown') THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
 IF fmt='markdown' AND p_args ? 'description' THEN p_args:=jsonb_set(p_args,'{description}',to_jsonb(app_private.rich_text_clean(p_args->>'description'))); END IF;
 f:=f||jsonb_build_object('description_format',fmt);
 IF p_args ? 'planned_for_date' THEN
  IF p_args->>'planned_for_time' IS NOT NULL AND p_args->>'planned_for_date' IS NULL THEN RAISE EXCEPTION 'INVALID_PLANNED_FOR'; END IF;
  IF (p_args->>'planned_for_date')::date NOT BETWEEN DATE '2000-01-01' AND DATE '2100-12-31' THEN RAISE EXCEPTION 'INVALID_PLANNED_FOR'; END IF;
  f:=f||jsonb_build_object('planned_for_date',p_args->'planned_for_date','planned_for_time',p_args->'planned_for_time');
 END IF;
 -- РБ-059: 30 minutes when the request names no estimate
 IF p_args->>'estimated_minutes' IS NULL THEN p_args:=p_args||jsonb_build_object('estimated_minutes',30); END IF;
 deps:=CASE WHEN p_args ? 'department_ids' THEN app_private.json_id_list(p_args->'department_ids') END;
 parts:=CASE WHEN p_args ? 'participant_ids' THEN app_private.json_id_list(p_args->'participant_ids') END;
 -- РБ-063 / У-058: a subtask copies the parent's departments and category (active ones only) unless the request names them
 IF p_args->>'parent_task_id' IS NOT NULL THEN
  SELECT * INTO parent FROM public."Tasks" WHERE id=(p_args->>'parent_task_id')::bigint;
  IF FOUND AND parent.deleted_at IS NULL AND app_private.task_can_read(parent) THEN
   IF NOT p_args ? 'category_id' AND parent.category_id IS NOT NULL AND EXISTS(SELECT FROM public."Task_categories" c WHERE c.id=parent.category_id AND c.active) THEN
    p_args:=p_args||jsonb_build_object('category_id',parent.category_id); END IF;
   IF deps IS NULL AND NOT p_args ? 'task_department_id' THEN
    SELECT coalesce(array_agg(l.department_id ORDER BY l.position,l.created_at,l.department_id),'{}') INTO deps FROM public."Task_departments" l
     JOIN public."Departments" d ON d.id=l.department_id AND d.active WHERE l.task_id=parent.id;
   END IF;
  END IF;
 END IF;
 IF deps IS NOT NULL THEN
  IF coalesce(array_length(deps,1),0)>20 OR EXISTS(SELECT FROM unnest(deps) x(id) WHERE NOT EXISTS(SELECT FROM public."Departments" d WHERE d.id=x.id AND d.active)) THEN RAISE EXCEPTION 'INVALID_DEPARTMENT'; END IF;
  p_args:=p_args-'task_department_id';
  f:=f||jsonb_build_object('task_department_id',deps[1]);
 END IF;
 PERFORM set_config('app.s5_create',f::text,true);
 PERFORM set_config('app.s5_links',jsonb_strip_nulls(jsonb_build_object('departments',to_jsonb(deps),'participants',to_jsonb(parts)))::text,true);
 PERFORM set_config('app.s5_event_meta',jsonb_strip_nulls(jsonb_build_object('departments',CASE WHEN deps IS NOT NULL THEN to_jsonb(deps) END,
  'participants',CASE WHEN parts IS NOT NULL THEN to_jsonb(parts) END,'copied_from',nullif(coalesce(current_setting('app.s5_copied_from',true),''),'')::bigint))::text,true);
 RETURN p_args-ARRAY['department_ids','participant_ids','planned_for_date','planned_for_time','description_format'];
END $$;

-- 5. reads -------------------------------------------------------------------------------------------------------------
INSERT INTO app_private.migration_202612240002_prior SELECT s,pg_get_functiondef(to_regprocedure(s)) FROM unnest(ARRAY['public.tasks_details(bigint)']) s;
CREATE OR REPLACE FUNCTION public.tasks_details(p_task bigint) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; r jsonb; t public."Tasks"; BEGIN
 a:=app_private.task_actor();
 r:=app_private.tasks_details_20261210(p_task);
 IF NOT r ? 'task' OR coalesce((r->>'deleted')::boolean,false) THEN RETURN r; END IF;
 SELECT * INTO t FROM public."Tasks" WHERE id=p_task;
 r:=jsonb_set(r,'{permissions}',coalesce(r->'permissions','{}')||jsonb_build_object('status',app_private.task_can_status(t),'cancel',app_private.task_can_cancel(t),
   'planned_for',t.deleted_at IS NULL AND (app_private.task_can_edit(t) OR t.assigned_to_employee_id=a.id)))
  ||jsonb_build_object('task_department',app_private.task_department_json(t.task_department_id),
   -- 202612240002: departments and participants (РБ-062)
   'departments',app_private.task_departments_json(t.id),
   'participants',app_private.task_participants_json(t.id),
   'timer',(SELECT jsonb_build_object('running',coalesce(bool_or(s.ended_at IS NULL),false),'mine',coalesce(bool_or(s.ended_at IS NULL AND s.employee_id=a.id),false),'sessions',count(*),
     'minutes',coalesce(round(sum(extract(epoch FROM coalesce(s.ended_at,clock_timestamp())-s.started_at))/60),0)) FROM public."Task_work_sessions" s WHERE s.task_id=t.id),
   'process_root',CASE WHEN t.source_metadata->>'process_root'='true' THEN (t.source_metadata->>'process_instance_id')::bigint END,
   -- D-106: the subtask rows carry what the card's status selector needs
   'children',(SELECT coalesce(jsonb_agg(x.ch||jsonb_build_object('can_status',app_private.task_can_status(c),'can_cancel',app_private.task_can_cancel(c),
     'paused_from_status',c.paused_from_status,'source_type',c.source_type,'recurring_template_id',c.recurring_template_id,'actual_minutes',c.actual_minutes,
     'can_edit',app_private.task_can_edit(c),
     'checklist_open',(SELECT count(*) FROM public."Task_checklist_items" i WHERE i.task_id=c.id AND NOT i.completed)) ORDER BY x.ord),'[]')
    FROM jsonb_array_elements(coalesce(r->'children','[]')) WITH ORDINALITY x(ch,ord) JOIN public."Tasks" c ON c.id=(x.ch->>'id')::bigint));
 -- 202612160002: sprint, sprint path, subtask sprints (РБ-047 / РБ-053)
 RETURN app_private.task_sprint_details(t,r);
END $$;

-- people who may be participants (active, linked, with access to Work) — the choice list of «Учасники»
CREATE FUNCTION public.tasks_people() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM app_private.task_actor();
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'avatar_path',e.avatar_path) ORDER BY e.name,e.id),'[]') FROM public."Employees" e
  WHERE e.active IS TRUE AND e.archived_at IS NULL AND e.auth_user_id IS NOT NULL AND app_private.role_has_permission(e.role,'tasks.access'));
END $$;
REVOKE ALL ON FUNCTION public.tasks_people() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.tasks_people() TO authenticated;

-- 6. in-place patches (exact anchors, prior bodies kept) -------------------------------------------------------------------
DO $$ DECLARE r record; d text; BEGIN
 FOR r IN SELECT * FROM (VALUES
  -- participants read their task (РБ-062: «Учасники бачать завдання»)
  ('app_private.task_can_read(public."Tasks")',$a$ IF app_private.task_can_read_20261210(p_task) THEN RETURN true; END IF;$a$,
   $b$ IF app_private.task_can_read_20261210(p_task) THEN RETURN true; END IF;
 -- 202612240002: a participant reads the task (РБ-062)
 IF EXISTS(SELECT FROM public."Task_participants" tp WHERE tp.task_id=p_task.id AND tp.employee_id=(app_private.task_actor()).id) THEN RETURN true; END IF;$b$),
  -- participants receive the task notifications like the author and commenters
  ('app_private.task_notify_20261210(bigint,public."Tasks",bigint,text,jsonb)',$a$  UNION SELECT (p_task.source_metadata->'step'->>'approver_id')::bigint$a$,
   $b$  UNION SELECT (p_task.source_metadata->'step'->>'approver_id')::bigint
  UNION SELECT tp.employee_id FROM public."Task_participants" tp WHERE tp.task_id=p_task.id$b$),
  ('app_private.task_notify(bigint,public."Tasks",bigint,text,jsonb)',$a$ IF p_type IN ('TASK_TIMER_STARTED','TASK_TIMER_STOPPED','TASK_DEPARTMENT_CHANGED') THEN RETURN; END IF;$a$,
   $b$ IF p_type IN ('TASK_TIMER_STARTED','TASK_TIMER_STOPPED','TASK_DEPARTMENT_CHANGED','TASK_DEPARTMENTS_CHANGED','TASK_PARTICIPANTS_CHANGED','TASK_PLANNED_FOR_CHANGED') THEN RETURN; END IF;$b$),
  -- comment format in the card
  ('app_private.task_event_json(public."Task_events",public."Tasks")',$a$  'can_reply',p_task.deleted_at IS NULL AND NOT coalesce((r->'metadata'->>'deleted')::boolean,false)));$a$,
   $b$  'can_reply',p_task.deleted_at IS NULL AND NOT coalesce((r->'metadata'->>'deleted')::boolean,false),
  'format',coalesce((SELECT cs.format FROM public."Task_comment_states" cs WHERE cs.event_id=e.id AND cs.body IS NOT NULL),e.metadata->>'format','plain')));$b$),
  -- sprint pages: departments, participants, relevance through participation, department colours
  ('public.tasks_sprint_data(jsonb)',$a$    'relevant',t.assigned_to_employee_id=a.id OR t.created_by_employee_id=a.id$a$,
   $b$    'relevant',t.assigned_to_employee_id=a.id OR t.created_by_employee_id=a.id
      OR EXISTS(SELECT FROM public."Task_participants" tp WHERE tp.task_id=t.id AND tp.employee_id=a.id)$b$),
  ('public.tasks_sprint_data(jsonb)',$a$    'task_department',app_private.task_department_json(t.task_department_id),$a$,
   $b$    'task_department',app_private.task_department_json(t.task_department_id),
    'departments',app_private.task_departments_json(t.id),
    'participants',app_private.task_participants_json(t.id),
    'participant',EXISTS(SELECT FROM public."Task_participants" tp WHERE tp.task_id=t.id AND tp.employee_id=a.id),$b$),
  ('public.tasks_sprint_data(jsonb)',$a$jsonb_build_object('id',d.id,'name',d.name,'archived',NOT d.active)$a$,
   $b$jsonb_build_object('id',d.id,'name',d.name,'color',d.color,'archived',NOT d.active)$b$),
  ('public.tasks_list(jsonb)',$a$ AS relevant$a$,
   $b$ OR EXISTS(SELECT FROM public."Task_participants" tp WHERE tp.task_id=t.id AND tp.employee_id=a.id) AS relevant$b$),
  -- validator: Stage 5 task commands and the new create / update / comment keys
  ('app_private.task_validate_args(text,jsonb)',$a$ -- 202612240001: roles and departments (РБ-055 / РБ-057)$a$,$b$ -- 202612240002: task fields (РБ-062 … РБ-065)
 IF p_action IN ('set_departments','set_participants','set_planned_for') THEN
  IF p_args-(CASE p_action WHEN 'set_departments' THEN ARRAY['task_id','version','department_ids'] WHEN 'set_participants' THEN ARRAY['task_id','version','participant_ids']
    ELSE ARRAY['task_id','version','date','time'] END)<>'{}' OR jsonb_typeof(p_args->'task_id') IS DISTINCT FROM 'number' OR jsonb_typeof(p_args->'version') IS DISTINCT FROM 'number'
   OR (p_action='set_departments' AND (jsonb_typeof(p_args->'department_ids') IS DISTINCT FROM 'array' OR EXISTS(SELECT FROM jsonb_array_elements(p_args->'department_ids') v WHERE jsonb_typeof(v)<>'number')))
   OR (p_action='set_participants' AND (jsonb_typeof(p_args->'participant_ids') IS DISTINCT FROM 'array' OR EXISTS(SELECT FROM jsonb_array_elements(p_args->'participant_ids') v WHERE jsonb_typeof(v)<>'number')))
   OR (p_action='set_planned_for' AND (NOT p_args ? 'date' OR jsonb_typeof(p_args->'date') NOT IN ('string','null') OR (p_args ? 'time' AND jsonb_typeof(p_args->'time') NOT IN ('string','null'))
    OR coalesce(p_args->>'date','2000-01-01') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR coalesce(p_args->>'time','00:00') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')) THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  RETURN;
 END IF;
 IF p_action IN ('create','update') AND (p_args ? 'department_ids' OR p_args ? 'participant_ids' OR p_args ? 'planned_for_date' OR p_args ? 'planned_for_time' OR p_args ? 'description_format') THEN
  IF (p_args ? 'description_format' AND p_args->>'description_format' NOT IN ('plain','markdown'))
   OR (p_action='update' AND (p_args ? 'department_ids' OR p_args ? 'participant_ids' OR p_args ? 'planned_for_date' OR p_args ? 'planned_for_time'))
   OR (p_args ? 'department_ids' AND (jsonb_typeof(p_args->'department_ids')<>'array' OR EXISTS(SELECT FROM jsonb_array_elements(p_args->'department_ids') v WHERE jsonb_typeof(v)<>'number')))
   OR (p_args ? 'participant_ids' AND (jsonb_typeof(p_args->'participant_ids')<>'array' OR EXISTS(SELECT FROM jsonb_array_elements(p_args->'participant_ids') v WHERE jsonb_typeof(v)<>'number')))
   OR (p_args ? 'planned_for_date' AND (jsonb_typeof(p_args->'planned_for_date') NOT IN ('string','null') OR coalesce(p_args->>'planned_for_date','2000-01-01') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'))
   OR (p_args ? 'planned_for_time' AND (jsonb_typeof(p_args->'planned_for_time') NOT IN ('string','null') OR coalesce(p_args->>'planned_for_time','00:00') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')) THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  p_args:=p_args-ARRAY['department_ids','participant_ids','planned_for_date','planned_for_time','description_format'];
 END IF;
 IF p_action IN ('comment','comment_edit') AND p_args ? 'format' THEN
  IF p_args->>'format' NOT IN ('plain','markdown') THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  p_args:=p_args-'format';
 END IF;
 -- 202612240001: roles and departments (РБ-055 / РБ-057)$b$),
  ('app_private.task_dispatch(text,jsonb,uuid)',$a$ -- 202612240001: roles and departments (РБ-055 / РБ-057)$a$,$b$ -- 202612240002: task fields (РБ-062 … РБ-065)
 IF p_action IN ('set_departments','set_participants','set_planned_for') THEN RETURN app_private.task_field_command(p_action,p_args,p_op); END IF;
 IF p_action='set_department' THEN -- Stage 3 single department: same rules on the multi-value field
  RETURN app_private.task_field_command('set_departments',jsonb_build_object('task_id',p_args->'task_id','version',p_args->'version',
   'department_ids',CASE WHEN p_args->>'department_id' IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(p_args->'department_id') END),p_op);
 END IF;
 IF p_action='create' THEN p_args:=app_private.task_create_prepare(p_args); END IF;
 IF p_action='update' THEN
  IF p_args ? 'description' THEN
   IF p_args->>'description_format'='markdown' THEN p_args:=jsonb_set(p_args,'{description}',to_jsonb(app_private.rich_text_clean(p_args->>'description'))); END IF;
   PERFORM set_config('app.s5_description_format',(p_args->>'task_id')||':'||coalesce(p_args->>'description_format','plain'),true);
  END IF;
  p_args:=p_args-'description_format';
 END IF;
 IF p_action IN ('comment','comment_edit') THEN
  IF p_args->>'format'='markdown' THEN p_args:=jsonb_set(p_args,'{text}',to_jsonb(btrim(app_private.rich_text_clean(p_args->>'text')))); END IF;
  PERFORM set_config('app.s5_comment_format',coalesce(p_args->>'format','plain'),true);
  p_args:=p_args-'format';
 END IF;
 -- 202612240001: roles and departments (РБ-055 / РБ-057)$b$)
 ) v(sig,anchor,replacement) LOOP
  IF to_regprocedure(r.sig) IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT % missing',r.sig; END IF;
  d:=pg_get_functiondef(to_regprocedure(r.sig));
  IF (length(d)-length(replace(d,r.anchor,'')))/length(r.anchor)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT % anchor',r.sig; END IF;
  INSERT INTO app_private.migration_202612240002_prior VALUES(r.sig,d) ON CONFLICT(signature) DO NOTHING;
  EXECUTE replace(d,r.anchor,r.replacement);
 END LOOP;
END $$;

REVOKE ALL ON FUNCTION app_private.rich_text_clean(text),app_private.task_departments_json(bigint),app_private.task_participants_json(bigint),app_private.json_id_list(jsonb),
 app_private.task_departments_set(bigint,bigint[],bigint),app_private.task_participants_set(bigint,bigint[],bigint),app_private.task_participants_notify(bigint,bigint,bigint[],bigint),
 app_private.task_department_mirror(),app_private.s5_take(text),app_private.task_create_fields(),app_private.task_create_links(),app_private.task_description_format(),
 app_private.task_event_stage5_meta(),app_private.task_event_stage5_notify(),app_private.comment_state_format(),app_private.task_field_command(text,jsonb,uuid),
 app_private.task_create_prepare(jsonb) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
