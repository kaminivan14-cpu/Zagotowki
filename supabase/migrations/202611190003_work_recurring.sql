-- Plan 2, Stage 3 (task2.md РБ-023, РБ-024, РБ-025; У-012, У-013, У-014, У-020; П-3, П-4).
-- Recurring templates are a separate concept (Recurring_templates, a tree); generated instances are ordinary Tasks
-- carrying (recurring_template_id, recurring_occurrence) — unique, so generation is idempotent. Dates are evaluated
-- in Task_module_settings.company_timezone (Europe/Warsaw today, П-4); occurrence keys are local dates, so DST never
-- creates a second logical occurrence. Legacy recurrence (Recurring_task_templates, ordinary-task `recurrence`) is
-- untouched here; its migration is a separate, owner-approved step (202611190004, РБ-022).
-- Rollback: supabase/rollback/plan2/202611190003_rollback.sql.
BEGIN;

CREATE TABLE public."Recurring_templates"(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 parent_id bigint REFERENCES public."Recurring_templates",
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 300),
 description text NOT NULL DEFAULT '' CHECK(length(description)<=20000),
 priority text NOT NULL DEFAULT 'medium' CHECK(priority IN ('low','medium','high','critical')),
 category_id bigint REFERENCES public."Task_categories",
 assigned_to_employee_id bigint REFERENCES public."Employees",
 estimated_minutes integer NOT NULL DEFAULT 30 CHECK(estimated_minutes BETWEEN 1 AND 525600),
 checklist jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(checklist)='array'),
 recurrence jsonb,                                   -- NULL: grouping node, or a subtask copied into its ancestor's instances
 rule_version integer NOT NULL DEFAULT 1,
 active boolean NOT NULL DEFAULT true,
 inactive_reason text CHECK(inactive_reason IN ('manual','parent')),
 generate_from date NOT NULL,                        -- reactivation: occurrences before this date are never created
 sort_order integer NOT NULL DEFAULT 0,
 created_by_employee_id bigint NOT NULL REFERENCES public."Employees",
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 version integer NOT NULL DEFAULT 1,
 deleted_at timestamptz,
 deleted_by_employee_id bigint REFERENCES public."Employees",
 legacy_template_id bigint UNIQUE,                   -- РБ-022 mapping (Recurring_task_templates.id)
 CHECK(id<>parent_id),
 CHECK(active=(inactive_reason IS NULL)),
 CHECK((deleted_at IS NULL)=(deleted_by_employee_id IS NULL)));
CREATE INDEX recurring_templates_parent ON public."Recurring_templates"(parent_id);
CREATE TABLE public."Recurring_template_events"(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 template_id bigint NOT NULL REFERENCES public."Recurring_templates",
 event_type text NOT NULL,
 actor_employee_id bigint REFERENCES public."Employees",  -- NULL: system (scheduled job)
 operation_id uuid NOT NULL,
 metadata jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE INDEX recurring_template_events_template ON public."Recurring_template_events"(template_id,id);
CREATE TRIGGER recurring_template_events_immutable BEFORE UPDATE OR DELETE ON public."Recurring_template_events" FOR EACH ROW EXECUTE FUNCTION app_private.task_append_only();
ALTER TABLE public."Tasks" ADD COLUMN recurring_template_id bigint REFERENCES public."Recurring_templates";
ALTER TABLE public."Tasks" ADD COLUMN recurring_occurrence date;
ALTER TABLE public."Tasks" ADD COLUMN recurring_edited boolean NOT NULL DEFAULT false;
ALTER TABLE public."Tasks" ADD CONSTRAINT tasks_recurring_pair CHECK((recurring_template_id IS NULL)=(recurring_occurrence IS NULL));
-- РБ-024: (template node, occurrence date) is unique — the database refuses a duplicate even under concurrent workers.
CREATE UNIQUE INDEX tasks_recurring_occurrence ON public."Tasks"(recurring_template_id,recurring_occurrence) WHERE recurring_template_id IS NOT NULL;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['Recurring_templates','Recurring_template_events'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t); EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',t);
 END LOOP;
END $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Recurrence rule (version 2). Google-Calendar-like options (РБ-005 / РБ-023):
--   daily | weekly (days_of_week 1=Mon…7=Sun; Mon–Fri = [1,2,3,4,5]) | monthly by date (monthly_mode 'day',
--   day_of_month) or by Nth weekday (monthly_mode 'weekday', week_of_month 1…5 or -1 = last, weekday) |
--   yearly (month, day_of_month); quarterly = monthly with interval 3; any interval; execution time HH:MM;
--   start date; end: never / until date / count of occurrences (counted from the start, like RFC 5545 COUNT).
-- Calendar convention (RFC 5545 / Google Calendar): a date that does not exist in a period (the 31st in a 30-day
-- month, 29 February in a common year, a fifth Monday) is skipped, never moved to another day.
-- ---------------------------------------------------------------------------------------------------------------
CREATE FUNCTION app_private.rt_rule_check(r jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE s date; f text; n jsonb; d jsonb; BEGIN
 IF r IS NULL OR jsonb_typeof(r)<>'object' OR r-ARRAY['version','frequency','interval','time','starts_on','days_of_week','monthly_mode','day_of_month','week_of_month','weekday','month','end_type','until','count']<>'{}' THEN RAISE EXCEPTION 'INVALID_RECURRENCE' USING DETAIL='keys'; END IF;
 f:=r->>'frequency';
 IF f IS NULL OR f NOT IN ('daily','weekly','monthly','yearly') THEN RAISE EXCEPTION 'INVALID_RECURRENCE' USING DETAIL='frequency'; END IF;
 BEGIN s:=(r->>'starts_on')::date; EXCEPTION WHEN others THEN RAISE EXCEPTION 'INVALID_RECURRENCE' USING DETAIL='starts_on'; END;
 IF s IS NULL THEN RAISE EXCEPTION 'INVALID_RECURRENCE' USING DETAIL='starts_on'; END IF;
 IF jsonb_typeof(coalesce(r->'interval','1'))<>'number' OR coalesce((r->>'interval')::numeric,1) NOT BETWEEN 1 AND 999 OR coalesce((r->>'interval')::numeric,1)<>trunc(coalesce((r->>'interval')::numeric,1)) THEN RAISE EXCEPTION 'INVALID_RECURRENCE' USING DETAIL='interval'; END IF;
 IF coalesce(r->>'time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN RAISE EXCEPTION 'INVALID_RECURRENCE' USING DETAIL='time'; END IF;
 n:=jsonb_build_object('version',2,'frequency',f,'interval',coalesce((r->>'interval')::integer,1),'time',r->>'time','starts_on',s,'end_type',coalesce(r->>'end_type','never'));
 IF f='weekly' THEN
  IF jsonb_typeof(coalesce(r->'days_of_week','[]'))<>'array' THEN RAISE EXCEPTION 'INVALID_RECURRENCE' USING DETAIL='days_of_week'; END IF;
  FOR d IN SELECT value FROM jsonb_array_elements(coalesce(r->'days_of_week','[]')) LOOP
   IF jsonb_typeof(d)<>'number' OR (d#>>'{}')::numeric NOT IN (1,2,3,4,5,6,7) THEN RAISE EXCEPTION 'INVALID_RECURRENCE' USING DETAIL='days_of_week'; END IF;
  END LOOP;
  n:=n||jsonb_build_object('days_of_week',coalesce((SELECT jsonb_agg(DISTINCT (v#>>'{}')::integer ORDER BY (v#>>'{}')::integer) FROM jsonb_array_elements(r->'days_of_week') v),jsonb_build_array(extract(isodow FROM s)::integer)));
  IF n->'days_of_week'='[]' THEN n:=jsonb_set(n,'{days_of_week}',jsonb_build_array(extract(isodow FROM s)::integer)); END IF;
 ELSIF f='monthly' THEN
  IF coalesce(r->>'monthly_mode','day') NOT IN ('day','weekday') THEN RAISE EXCEPTION 'INVALID_RECURRENCE' USING DETAIL='monthly_mode'; END IF;
  IF coalesce(r->>'monthly_mode','day')='day' THEN
   IF coalesce((r->>'day_of_month')::numeric,extract(day FROM s)) NOT BETWEEN 1 AND 31 THEN RAISE EXCEPTION 'INVALID_RECURRENCE' USING DETAIL='day_of_month'; END IF;
   n:=n||jsonb_build_object('monthly_mode','day','day_of_month',coalesce((r->>'day_of_month')::integer,extract(day FROM s)::integer));
  ELSE
   IF coalesce((r->>'week_of_month')::integer,0) NOT IN (1,2,3,4,5,-1) OR coalesce((r->>'weekday')::integer,0) NOT BETWEEN 1 AND 7 THEN RAISE EXCEPTION 'INVALID_RECURRENCE' USING DETAIL='weekday'; END IF;
   n:=n||jsonb_build_object('monthly_mode','weekday','week_of_month',(r->>'week_of_month')::integer,'weekday',(r->>'weekday')::integer);
  END IF;
 ELSIF f='yearly' THEN
  IF coalesce((r->>'month')::integer,extract(month FROM s)::integer) NOT BETWEEN 1 AND 12 OR coalesce((r->>'day_of_month')::integer,extract(day FROM s)::integer) NOT BETWEEN 1 AND 31 THEN RAISE EXCEPTION 'INVALID_RECURRENCE' USING DETAIL='yearly'; END IF;
  n:=n||jsonb_build_object('month',coalesce((r->>'month')::integer,extract(month FROM s)::integer),'day_of_month',coalesce((r->>'day_of_month')::integer,extract(day FROM s)::integer));
 END IF;
 IF n->>'end_type' NOT IN ('never','until','count') THEN RAISE EXCEPTION 'INVALID_RECURRENCE' USING DETAIL='end_type'; END IF;
 IF n->>'end_type'='until' THEN
  IF (r->>'until') IS NULL OR (r->>'until')::date<s THEN RAISE EXCEPTION 'INVALID_RECURRENCE' USING DETAIL='until'; END IF;
  n:=n||jsonb_build_object('until',(r->>'until')::date);
 ELSIF n->>'end_type'='count' THEN
  IF coalesce((r->>'count')::integer,0) NOT BETWEEN 1 AND 10000 THEN RAISE EXCEPTION 'INVALID_RECURRENCE' USING DETAIL='count'; END IF;
  n:=n||jsonb_build_object('count',(r->>'count')::integer);
 END IF;
 RETURN n;
END $$;

-- Every occurrence date of a (normalized) rule from its start up to p_to, with its ordinal (for COUNT).
CREATE FUNCTION app_private.rt_occurrences(r jsonb,p_to date) RETURNS TABLE(n bigint,d date) LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 WITH p AS (SELECT (r->>'starts_on')::date AS s,(r->>'interval')::integer AS i,r->>'frequency' AS f,(r->>'until')::date AS u,(r->>'count')::integer AS c,
   coalesce(r->>'monthly_mode','day') AS mm,(r->>'day_of_month')::integer AS dom,(r->>'week_of_month')::integer AS wom,(r->>'weekday')::integer AS wd,(r->>'month')::integer AS mon),
 lim AS (SELECT p.*,least(p_to,coalesce(p.u,p_to)) AS e FROM p),
 months AS (SELECT lim.*,(date_trunc('month',lim.s)::date+make_interval(months=>k*lim.i))::date AS m FROM lim,
   generate_series(0,CASE WHEN lim.f='monthly' AND lim.e>=lim.s THEN ((extract(year FROM lim.e)::integer-extract(year FROM lim.s)::integer)*12+extract(month FROM lim.e)::integer-extract(month FROM lim.s)::integer)/lim.i ELSE -1 END) k),
 cand AS (
  SELECT lim.s+k*lim.i AS d FROM lim,generate_series(0,CASE WHEN lim.f='daily' AND lim.e>=lim.s THEN (lim.e-lim.s)/lim.i ELSE -1 END) k
  UNION ALL
  SELECT date_trunc('week',lim.s)::date+k*7*lim.i+(w::integer-1) FROM lim,generate_series(0,CASE WHEN lim.f='weekly' AND lim.e>=lim.s THEN (lim.e-date_trunc('week',lim.s)::date)/(7*lim.i) ELSE -1 END) k,
   jsonb_array_elements_text(CASE WHEN lim.f='weekly' THEN r->'days_of_week' ELSE '[]' END) w
  UNION ALL
  SELECT CASE WHEN m.mm='day' THEN CASE WHEN m.dom<=extract(day FROM (m.m+interval '1 month'-interval '1 day'))::integer THEN m.m+(m.dom-1) END
   WHEN m.wom>0 THEN CASE WHEN m.m+((m.wd-extract(isodow FROM m.m)::integer+7)%7)+(m.wom-1)*7<(m.m+interval '1 month')::date THEN m.m+((m.wd-extract(isodow FROM m.m)::integer+7)%7)+(m.wom-1)*7 END
   ELSE (m.m+interval '1 month'-interval '1 day')::date-((extract(isodow FROM (m.m+interval '1 month'-interval '1 day'))::integer-m.wd+7)%7) END
  FROM months m
  UNION ALL
  SELECT CASE WHEN lim.dom<=extract(day FROM (make_date(extract(year FROM lim.s)::integer+k*lim.i,lim.mon,1)+interval '1 month'-interval '1 day'))::integer
   THEN make_date(extract(year FROM lim.s)::integer+k*lim.i,lim.mon,lim.dom) END
  FROM lim,generate_series(0,CASE WHEN lim.f='yearly' AND lim.e>=lim.s THEN (extract(year FROM lim.e)::integer-extract(year FROM lim.s)::integer)/lim.i ELSE -1 END) k
 ), numbered AS (SELECT row_number() OVER (ORDER BY c.d) AS n,c.d FROM cand c,lim WHERE c.d IS NOT NULL AND c.d>=lim.s AND c.d<=lim.e)
 SELECT x.n,x.d FROM numbered x,lim WHERE lim.c IS NULL OR x.n<=lim.c ORDER BY x.d
$$;
-- П-3 / У-012: monthly and yearly rules keep at most one incomplete instance; daily and weekly fill the window.
CREATE FUNCTION app_private.rt_long(r jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$ SELECT r->>'frequency' IN ('monthly','yearly') $$;
-- Rolling window «today + 1 calendar month», inclusive on both ends, in the company time zone.
CREATE FUNCTION app_private.rt_horizon() RETURNS date LANGUAGE sql STABLE SET search_path=pg_catalog AS $$ SELECT (app_private.task_today()+interval '1 month')::date $$;

CREATE FUNCTION app_private.rt_tree_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$ DECLARE found_cycle boolean; BEGIN
 PERFORM pg_advisory_xact_lock(20261119,3);
 WITH RECURSIVE up(id,parent_id) AS (SELECT id,parent_id FROM public."Recurring_templates" WHERE id=NEW.parent_id UNION SELECT t.id,t.parent_id FROM public."Recurring_templates" t JOIN up ON t.id=up.parent_id)
 SELECT EXISTS(SELECT FROM up WHERE id=NEW.id) INTO found_cycle;
 IF found_cycle THEN RAISE EXCEPTION 'PARENT_CYCLE'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER recurring_template_parent_guard BEFORE INSERT OR UPDATE OF parent_id ON public."Recurring_templates" FOR EACH ROW EXECUTE FUNCTION app_private.rt_tree_guard();
CREATE TRIGGER recurring_template_category BEFORE INSERT OR UPDATE OF category_id ON public."Recurring_templates" FOR EACH ROW EXECUTE FUNCTION app_private.task_active_category();

CREATE FUNCTION app_private.rt_root(p_id bigint) RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH RECURSIVE up(id,parent_id,depth) AS (SELECT id,parent_id,0 FROM public."Recurring_templates" WHERE id=p_id
  UNION ALL SELECT t.id,t.parent_id,up.depth+1 FROM public."Recurring_templates" t JOIN up ON t.id=up.parent_id WHERE up.depth<1000)
 SELECT id FROM up WHERE parent_id IS NULL
$$;
CREATE FUNCTION app_private.rt_subtree(p_id bigint) RETURNS TABLE(id bigint,depth integer) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH RECURSIVE s(id,depth,path) AS (SELECT p_id,0,ARRAY[p_id] UNION ALL SELECT t.id,s.depth+1,s.path||t.id FROM s JOIN public."Recurring_templates" t ON t.parent_id=s.id WHERE t.deleted_at IS NULL AND t.id<>ALL(s.path))
 SELECT id,depth FROM s
$$;
-- A node generates only while it and every ancestor are active and not deleted.
CREATE FUNCTION app_private.rt_effective(p_id bigint) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH RECURSIVE up(id,parent_id,ok,depth) AS (SELECT id,parent_id,active AND deleted_at IS NULL,0 FROM public."Recurring_templates" WHERE id=p_id
  UNION ALL SELECT t.id,t.parent_id,t.active AND t.deleted_at IS NULL,up.depth+1 FROM public."Recurring_templates" t JOIN up ON t.id=up.parent_id WHERE up.depth<1000)
 SELECT coalesce(bool_and(ok),false) FROM up
$$;
CREATE FUNCTION app_private.rt_recurring_ancestor(p_id bigint) RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH RECURSIVE up(id,parent_id,rec,depth) AS (SELECT t.id,t.parent_id,NULL::jsonb,0 FROM public."Recurring_templates" t WHERE t.id=p_id
  UNION ALL SELECT t.id,t.parent_id,t.recurrence,up.depth+1 FROM public."Recurring_templates" t JOIN up ON t.id=up.parent_id WHERE up.depth<1000)
 SELECT id FROM up WHERE depth>0 AND rec IS NOT NULL ORDER BY depth LIMIT 1
$$;
-- У-020: at least one node of every template tree has a recurrence rule.
CREATE FUNCTION app_private.rt_tree_check(p_root bigint) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$ BEGIN
 IF p_root IS NOT NULL AND EXISTS(SELECT FROM public."Recurring_templates" WHERE id=p_root AND deleted_at IS NULL)
  AND NOT EXISTS(SELECT FROM app_private.rt_subtree(p_root) s JOIN public."Recurring_templates" t ON t.id=s.id WHERE t.recurrence IS NOT NULL) THEN
  RAISE EXCEPTION 'RECURRING_TREE_WITHOUT_RULE';
 END IF;
END $$;
-- Rights follow the task rules (no broader rights): read like a task of the assignee (the author for grouping nodes),
-- edit like task editing, delete like task deletion (author, Director, Administrator — У-010).
CREATE FUNCTION app_private.rt_can_read(t public."Recurring_templates") RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN a:=app_private.task_actor();
 RETURN coalesce(t.created_by_employee_id=a.id OR t.assigned_to_employee_id=a.id OR app_private.task_scope('tasks.read.scope',coalesce(t.assigned_to_employee_id,t.created_by_employee_id)),false);
END $$;
CREATE FUNCTION app_private.rt_can_edit(t public."Recurring_templates") RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN a:=app_private.task_actor();
 RETURN coalesce(t.deleted_at IS NULL AND (t.created_by_employee_id=a.id OR app_private.task_scope('tasks.plan.scope',coalesce(t.assigned_to_employee_id,t.created_by_employee_id))),false);
END $$;
CREATE FUNCTION app_private.rt_can_delete(t public."Recurring_templates") RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN a:=app_private.task_actor();
 RETURN coalesce(t.deleted_at IS NULL AND app_private.rt_can_read(t) AND (t.created_by_employee_id=a.id OR app_private.has_permission('tasks.delete.any')),false);
END $$;
CREATE FUNCTION app_private.rt_event(p_template bigint,p_type text,p_op uuid,p_meta jsonb,p_actor bigint) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 INSERT INTO public."Recurring_template_events"(template_id,event_type,actor_employee_id,operation_id,metadata) VALUES(p_template,p_type,p_actor,p_op,coalesce(p_meta,'{}'))
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Generation (РБ-024). Instances are ordinary tasks; no assignment notification is sent (events are written directly,
-- not through task_event/task_notify), and the activity says «created automatically from a recurring task».
-- ---------------------------------------------------------------------------------------------------------------
CREATE FUNCTION app_private.rt_group_label(p_node bigint) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',p.id,'title',p.title) FROM public."Recurring_templates" n JOIN public."Recurring_templates" p ON p.id=n.parent_id WHERE n.id=p_node AND p.deleted_at IS NULL
$$;
CREATE FUNCTION app_private.rt_create_instance(p_node bigint,p_day date,p_parent_task bigint,p_rule jsonb) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n public."Recurring_templates"; t public."Tasks"; zone text; c public."Recurring_templates"; BEGIN
 SELECT * INTO n FROM public."Recurring_templates" WHERE id=p_node;
 SELECT company_timezone INTO zone FROM public."Task_module_settings";
 INSERT INTO public."Tasks"(title,description,category_id,priority,urgency,status,created_by_employee_id,assigned_to_employee_id,department_id,source_type,source_metadata,
  estimated_minutes,deadline_at,parent_task_id,can_auto_reschedule,requires_reschedule_approval,recurring_template_id,recurring_occurrence)
 VALUES(n.title,n.description,n.category_id,n.priority,'normal','unplanned',n.created_by_employee_id,n.assigned_to_employee_id,
  (SELECT department_id FROM app_private.org_assignments(app_private.task_today()) WHERE employee_id=n.assigned_to_employee_id),'recurring',
  jsonb_build_object('recurring',jsonb_build_object('template_id',n.id,'occurrence_date',p_day,'rule_version',n.rule_version,'group',CASE WHEN p_parent_task IS NULL THEN app_private.rt_group_label(n.id) END)),
  n.estimated_minutes,((p_day+(p_rule->>'time')::time) AT TIME ZONE zone),p_parent_task,n.assigned_to_employee_id=n.created_by_employee_id,n.assigned_to_employee_id<>n.created_by_employee_id,n.id,p_day)
 ON CONFLICT (recurring_template_id,recurring_occurrence) WHERE recurring_template_id IS NOT NULL DO NOTHING
 RETURNING * INTO t;
 IF t.id IS NULL THEN RETURN NULL; END IF;
 INSERT INTO public."Task_checklist_items"(task_id,text,sort_order) SELECT t.id,x.v,x.o-1 FROM jsonb_array_elements_text(n.checklist) WITH ORDINALITY x(v,o);
 INSERT INTO public."Task_events"(task_id,event_type,actor_employee_id,task_version,operation_id,metadata)
 VALUES(t.id,'TASK_CREATED',n.created_by_employee_id,t.version,gen_random_uuid(),jsonb_build_object('schema_version',1,'before',NULL,'after',to_jsonb(t),'automatic',true,'reason','recurring_generated','recurring_template_id',n.id,'occurrence_date',p_day));
 -- non-recurring active descendants are copied into this instance as ordinary subtasks (their structure kept);
 -- descendants with their own rule generate independently.
 FOR c IN SELECT * FROM public."Recurring_templates" WHERE parent_id=n.id AND deleted_at IS NULL AND active AND recurrence IS NULL AND assigned_to_employee_id IS NOT NULL ORDER BY sort_order,id LOOP
  PERFORM app_private.rt_create_instance(c.id,p_day,t.id,p_rule);
 END LOOP;
 RETURN t.id;
END $$;

-- Generates every due instance of the given template tree (or of all trees). Idempotent and safe to run concurrently:
-- per-node advisory lock + the unique (template, date) index. Returns counts and skipped nodes with a reason.
CREATE FUNCTION app_private.rt_generate(p_template bigint DEFAULT NULL,p_limit integer DEFAULT 1000) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n public."Recurring_templates"; r jsonb; today date:=app_private.task_today(); horizon date:=app_private.rt_horizon(); floor_day date; last_day date; nd date; created integer:=0; nodes integer:=0; skipped jsonb:='[]'; root bigint; BEGIN
 IF p_template IS NOT NULL THEN root:=app_private.rt_root(p_template); END IF;
 FOR n IN SELECT t.* FROM public."Recurring_templates" t WHERE t.recurrence IS NOT NULL AND t.deleted_at IS NULL AND t.active
   AND (root IS NULL OR t.id IN (SELECT id FROM app_private.rt_subtree(root))) ORDER BY t.id LIMIT greatest(1,coalesce(p_limit,1000)) LOOP
  IF NOT app_private.rt_effective(n.id) THEN CONTINUE; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('recurring-template:'||n.id,77));
  nodes:=nodes+1; r:=n.recurrence; floor_day:=greatest(today,n.generate_from);
  IF n.assigned_to_employee_id IS NULL OR NOT EXISTS(SELECT FROM public."Employees" WHERE id=n.assigned_to_employee_id AND active AND archived_at IS NULL AND auth_user_id IS NOT NULL) THEN
   skipped:=skipped||jsonb_build_array(jsonb_build_object('template_id',n.id,'reason','INVALID_ASSIGNEE')); CONTINUE;
  END IF;
  IF NOT app_private.rt_long(r) THEN
   FOR nd IN SELECT o.d FROM app_private.rt_occurrences(r,horizon) o WHERE o.d>=floor_day
     AND NOT EXISTS(SELECT FROM public."Tasks" x WHERE x.recurring_template_id=n.id AND x.recurring_occurrence=o.d) ORDER BY o.d LOOP
    IF app_private.rt_create_instance(n.id,nd,NULL,r) IS NOT NULL THEN created:=created+1; END IF;
   END LOOP;
  ELSE
   -- П-3: while a visible incomplete instance exists (overdue included), the next one is not created.
   IF EXISTS(SELECT FROM public."Tasks" x WHERE x.recurring_template_id=n.id AND x.deleted_at IS NULL AND x.status NOT IN ('completed','cancelled')) THEN CONTINUE; END IF;
   SELECT max(recurring_occurrence) INTO last_day FROM public."Tasks" WHERE recurring_template_id=n.id;
   SELECT min(o.d) INTO nd FROM app_private.rt_occurrences(r,horizon) o WHERE o.d>=floor_day AND (last_day IS NULL OR o.d>last_day);
   IF nd IS NOT NULL AND app_private.rt_create_instance(n.id,nd,NULL,r) IS NOT NULL THEN created:=created+1; END IF;
  END IF;
 END LOOP;
 RETURN jsonb_build_object('created',created,'templates',nodes,'skipped',skipped,'window',jsonb_build_object('from',today,'to',horizon));
END $$;

-- Next scheduled date shown in the Recurring tasks list (NULL when inactive, ended or deleted).
CREATE FUNCTION app_private.rt_next(p_node bigint) RETURNS date LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n public."Recurring_templates"; pending date; last_day date; today date:=app_private.task_today(); BEGIN
 SELECT * INTO n FROM public."Recurring_templates" WHERE id=p_node;
 IF n.recurrence IS NULL OR NOT app_private.rt_effective(n.id) THEN RETURN NULL; END IF;
 IF app_private.rt_long(n.recurrence) THEN
  SELECT min(recurring_occurrence) INTO pending FROM public."Tasks" WHERE recurring_template_id=n.id AND deleted_at IS NULL AND status NOT IN ('completed','cancelled');
  IF pending IS NOT NULL THEN RETURN pending; END IF;
  SELECT max(recurring_occurrence) INTO last_day FROM public."Tasks" WHERE recurring_template_id=n.id;
 END IF;
 RETURN (SELECT min(o.d) FROM app_private.rt_occurrences(n.recurrence,(today+make_interval(years=>2+CASE WHEN n.recurrence->>'frequency'='yearly' THEN (n.recurrence->>'interval')::integer ELSE 0 END,months=>CASE WHEN n.recurrence->>'frequency'='monthly' THEN 2*(n.recurrence->>'interval')::integer ELSE 0 END))::date) o
  WHERE o.d>=greatest(today,n.generate_from) AND (last_day IS NULL OR o.d>last_day));
END $$;

-- Hide (from every task list) / bring back future incomplete instances of the given nodes. Hidden instances keep
-- their row, history, comments and files; completed instances and overdue ones (before today) are never touched.
CREATE FUNCTION app_private.rt_hide_future(p_nodes bigint[],p_reason text,p_actor bigint,p_op uuid,p_dates date[] DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE x public."Tasks"; k integer:=0; b jsonb; BEGIN
 FOR x IN SELECT * FROM public."Tasks" WHERE recurring_template_id=ANY(p_nodes) AND deleted_at IS NULL AND status NOT IN ('completed','cancelled','in_progress','paused')
   AND recurring_occurrence>=app_private.task_today() AND (p_dates IS NULL OR recurring_occurrence<>ALL(p_dates))
   AND (p_reason<>'rule_changed' OR NOT recurring_edited) -- У-013: a rule change never removes a hand-edited instance
   FOR UPDATE LOOP
  b:=to_jsonb(x);
  UPDATE public."Tasks" SET deleted_at=clock_timestamp(),deleted_by_employee_id=p_actor,status='cancelled',version=version+1,updated_at=clock_timestamp(),
   source_metadata=jsonb_set(source_metadata,'{recurring}',coalesce(source_metadata->'recurring','{}')||jsonb_build_object('hidden',p_reason,'hidden_status',x.status))
  WHERE id=x.id RETURNING * INTO x;
  INSERT INTO public."Task_events"(task_id,event_type,actor_employee_id,task_version,operation_id,metadata)
  VALUES(x.id,'TASK_RECURRING_HIDDEN',p_actor,x.version,p_op,jsonb_build_object('schema_version',1,'before',b,'after',to_jsonb(x),'automatic',true,'reason',p_reason));
  k:=k+1;
 END LOOP;
 RETURN k;
END $$;
CREATE FUNCTION app_private.rt_restore_future(p_nodes bigint[],p_actor bigint,p_op uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE x public."Tasks"; k integer:=0; b jsonb; BEGIN
 FOR x IN SELECT * FROM public."Tasks" WHERE recurring_template_id=ANY(p_nodes) AND deleted_at IS NOT NULL AND deletion_id IS NULL
   AND source_metadata->'recurring'->>'hidden'='inactive' AND recurring_occurrence>=app_private.task_today() FOR UPDATE LOOP
  b:=to_jsonb(x);
  UPDATE public."Tasks" SET deleted_at=NULL,deleted_by_employee_id=NULL,status=coalesce(x.source_metadata->'recurring'->>'hidden_status','unplanned'),version=version+1,updated_at=clock_timestamp(),
   source_metadata=jsonb_set(source_metadata,'{recurring}',(source_metadata->'recurring')-ARRAY['hidden','hidden_status'])
  WHERE id=x.id RETURNING * INTO x;
  INSERT INTO public."Task_events"(task_id,event_type,actor_employee_id,task_version,operation_id,metadata)
  VALUES(x.id,'TASK_RECURRING_SHOWN',p_actor,x.version,p_op,jsonb_build_object('schema_version',1,'before',b,'after',to_jsonb(x),'automatic',true,'reason','template_reactivated'));
  k:=k+1;
 END LOOP;
 RETURN k;
END $$;

-- У-013: template changes reach only future, incomplete instances that nobody edited by hand. A rule change hides the
-- dates the new rule no longer contains; the generator then creates the new ones.
CREATE FUNCTION app_private.rt_propagate(p_node bigint,p_op uuid,p_rule_changed boolean) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n public."Recurring_templates"; x public."Tasks"; b jsonb; k integer:=0; zone text; keep date[]; a public."Employees"; BEGIN
 a:=app_private.task_actor();
 SELECT * INTO n FROM public."Recurring_templates" WHERE id=p_node; SELECT company_timezone INTO zone FROM public."Task_module_settings";
 IF p_rule_changed AND n.recurrence IS NOT NULL THEN
  SELECT array_agg(d) INTO keep FROM app_private.rt_occurrences(n.recurrence,(app_private.rt_horizon()+interval '5 years')::date);
  PERFORM app_private.rt_hide_future(ARRAY[n.id],'rule_changed',a.id,p_op,coalesce(keep,'{}'::date[]));
 END IF;
 FOR x IN SELECT * FROM public."Tasks" WHERE recurring_template_id=n.id AND deleted_at IS NULL AND status='unplanned' AND NOT recurring_edited AND recurring_occurrence>=app_private.task_today() FOR UPDATE LOOP
  b:=to_jsonb(x);
  UPDATE public."Tasks" SET title=n.title,description=n.description,priority=n.priority,category_id=n.category_id,estimated_minutes=n.estimated_minutes,
   assigned_to_employee_id=n.assigned_to_employee_id,
   department_id=CASE WHEN n.assigned_to_employee_id IS DISTINCT FROM x.assigned_to_employee_id THEN (SELECT department_id FROM app_private.org_assignments(app_private.task_today()) WHERE employee_id=n.assigned_to_employee_id) ELSE department_id END,
   deadline_at=CASE WHEN coalesce(n.recurrence,app_private.rt_rule_ancestor_rule(n.id)) IS NOT NULL THEN ((x.recurring_occurrence+(coalesce(n.recurrence,app_private.rt_rule_ancestor_rule(n.id))->>'time')::time) AT TIME ZONE zone) ELSE deadline_at END,
   source_metadata=jsonb_set(source_metadata,'{recurring,rule_version}',to_jsonb(n.rule_version)),
   version=version+1,updated_at=clock_timestamp()
  WHERE id=x.id RETURNING * INTO x;
  IF to_jsonb(x)-ARRAY['version','updated_at','source_metadata']<>b-ARRAY['version','updated_at','source_metadata'] OR p_rule_changed THEN
   -- the TASK_UPDATED event carries `recurrence`, so task_notify sends no notification for this automatic change
   PERFORM app_private.task_event(x.id,'TASK_UPDATED',p_op,b,jsonb_build_object('recurrence',n.recurrence,'automatic',true,'reason','recurring_template_changed','recurring_template_id',n.id));
   k:=k+1;
  END IF;
  -- checklist follows the template only while no item of this instance was completed
  IF NOT EXISTS(SELECT FROM public."Task_checklist_items" WHERE task_id=x.id AND completed) AND (SELECT coalesce(jsonb_agg(text ORDER BY sort_order,id),'[]') FROM public."Task_checklist_items" WHERE task_id=x.id)<>n.checklist THEN
   DELETE FROM public."Task_checklist_items" WHERE task_id=x.id;
   INSERT INTO public."Task_checklist_items"(task_id,text,sort_order) SELECT x.id,v,o-1 FROM jsonb_array_elements_text(n.checklist) WITH ORDINALITY y(v,o);
  END IF;
 END LOOP;
 RETURN k;
END $$;
CREATE FUNCTION app_private.rt_rule_ancestor_rule(p_id bigint) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT recurrence FROM public."Recurring_templates" WHERE id=app_private.rt_recurring_ancestor(p_id)
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Commands (through tasks_command: idempotent operation ids, the global graph lock and the active-employee check).
-- ---------------------------------------------------------------------------------------------------------------
CREATE FUNCTION app_private.rt_insert_node(p_node jsonb,p_parent bigint,p_op uuid,p_sort integer) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; dest bigint; r jsonb; new_id bigint; c jsonb; i integer:=0; under_rule boolean; BEGIN
 a:=app_private.task_actor();
 IF jsonb_typeof(p_node) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
 IF p_node->>'status'='backlog' THEN RAISE EXCEPTION 'RECURRING_BACKLOG'; ELSIF p_node ? 'status' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
 IF p_node-ARRAY['title','description','priority','category_id','assigned_to_employee_id','estimated_minutes','checklist','recurrence','children']<>'{}' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
 IF p_node ? 'checklist' AND (jsonb_typeof(p_node->'checklist')<>'array' OR EXISTS(SELECT FROM jsonb_array_elements(p_node->'checklist') v WHERE jsonb_typeof(v)<>'string' OR length(trim(v#>>'{}')) NOT BETWEEN 1 AND 2000)) THEN RAISE EXCEPTION 'INVALID_CHECKLIST'; END IF;
 r:=CASE WHEN jsonb_typeof(p_node->'recurrence')='object' THEN app_private.rt_rule_check(p_node->'recurrence') END;
 under_rule:=p_parent IS NOT NULL AND (EXISTS(SELECT FROM public."Recurring_templates" WHERE id=p_parent AND recurrence IS NOT NULL) OR app_private.rt_recurring_ancestor(p_parent) IS NOT NULL);
 dest:=(p_node->>'assigned_to_employee_id')::bigint;
 IF dest IS NOT NULL THEN PERFORM app_private.task_assignee_check(dest);
 ELSIF r IS NOT NULL OR under_rule THEN RAISE EXCEPTION 'RECURRING_ASSIGNEE_REQUIRED'; -- only a grouping node may stay unassigned
 ELSIF NOT app_private.has_permission('tasks.create.self') THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 INSERT INTO public."Recurring_templates"(parent_id,title,description,priority,category_id,assigned_to_employee_id,estimated_minutes,checklist,recurrence,generate_from,sort_order,created_by_employee_id)
 VALUES(p_parent,trim(p_node->>'title'),coalesce(p_node->>'description',''),coalesce(p_node->>'priority','medium'),(p_node->>'category_id')::bigint,dest,coalesce((p_node->>'estimated_minutes')::integer,30),
  coalesce((SELECT jsonb_agg(trim(v#>>'{}')) FROM jsonb_array_elements(p_node->'checklist') v),'[]'),r,app_private.task_today(),p_sort,a.id)
 RETURNING id INTO new_id;
 PERFORM app_private.rt_event(new_id,'TEMPLATE_CREATED',p_op,jsonb_build_object('recurrence',r,'parent_id',p_parent),a.id);
 FOR c IN SELECT value FROM jsonb_array_elements(coalesce(p_node->'children','[]')) LOOP
  PERFORM app_private.rt_insert_node(c,new_id,p_op,i); i:=i+1;
 END LOOP;
 RETURN new_id;
END $$;

CREATE FUNCTION app_private.rt_command(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; t public."Recurring_templates"; p public."Recurring_templates"; b jsonb; nid bigint; r jsonb; old_root bigint; ids bigint[]; k integer; rule_changed boolean; g jsonb; BEGIN
 a:=app_private.task_actor();
 IF p_action='recurring_create' THEN
  IF p_args-ARRAY['parent_id','template']<>'{}' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  IF p_args->>'parent_id' IS NOT NULL THEN
   SELECT * INTO p FROM public."Recurring_templates" WHERE id=(p_args->>'parent_id')::bigint;
   IF NOT FOUND OR NOT app_private.rt_can_read(p) OR NOT app_private.rt_can_edit(p) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
  END IF;
  nid:=app_private.rt_insert_node(p_args->'template',p.id,p_op,coalesce((SELECT max(sort_order)+1 FROM public."Recurring_templates" WHERE parent_id IS NOT DISTINCT FROM p.id),0));
  PERFORM app_private.rt_tree_check(app_private.rt_root(nid));
  g:=app_private.rt_generate(nid);
  SELECT * INTO t FROM public."Recurring_templates" WHERE "Recurring_templates".id=nid;
  RETURN to_jsonb(t)||jsonb_build_object('generated',g->'created');
 END IF;
 SELECT * INTO t FROM public."Recurring_templates" WHERE id=(p_args->>'template_id')::bigint FOR UPDATE;
 IF NOT FOUND OR t.deleted_at IS NOT NULL OR NOT app_private.rt_can_read(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 IF (p_args->>'version')::integer IS DISTINCT FROM t.version THEN RAISE EXCEPTION 'TASK_VERSION_CONFLICT'; END IF;
 b:=to_jsonb(t);
 IF p_action='recurring_delete' THEN
  IF NOT app_private.rt_can_delete(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
  SELECT array_agg(s.id) INTO ids FROM app_private.rt_subtree(t.id) s;
  -- РБ-020: future incomplete instances leave every list; completed ones and their history stay.
  k:=app_private.rt_hide_future(ids,'template_deleted',a.id,p_op);
  UPDATE public."Recurring_templates" SET deleted_at=clock_timestamp(),deleted_by_employee_id=a.id,version=version+1,updated_at=clock_timestamp() WHERE id=ANY(ids);
  PERFORM app_private.rt_event(x,'TEMPLATE_DELETED',p_op,jsonb_build_object('root',t.id,'hidden_instances',k),a.id) FROM unnest(ids) x;
  IF t.parent_id IS NOT NULL THEN PERFORM app_private.rt_tree_check(app_private.rt_root(t.parent_id)); END IF;
  RETURN jsonb_build_object('id',t.id,'deleted_templates',cardinality(ids),'hidden_instances',k);
 END IF;
 IF NOT app_private.rt_can_edit(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 IF p_action='recurring_update' THEN
  IF p_args->>'status'='backlog' THEN RAISE EXCEPTION 'RECURRING_BACKLOG'; ELSIF p_args ? 'status' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  IF p_args-ARRAY['template_id','version','title','description','priority','category_id','assigned_to_employee_id','estimated_minutes','checklist','recurrence']<>'{}' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  IF p_args ? 'checklist' AND (jsonb_typeof(p_args->'checklist')<>'array' OR EXISTS(SELECT FROM jsonb_array_elements(p_args->'checklist') v WHERE jsonb_typeof(v)<>'string' OR length(trim(v#>>'{}')) NOT BETWEEN 1 AND 2000)) THEN RAISE EXCEPTION 'INVALID_CHECKLIST'; END IF;
  r:=CASE WHEN p_args ? 'recurrence' THEN CASE WHEN jsonb_typeof(p_args->'recurrence')='object' THEN app_private.rt_rule_check(p_args->'recurrence') END ELSE t.recurrence END;
  rule_changed:=r IS DISTINCT FROM t.recurrence;
  IF p_args ? 'assigned_to_employee_id' AND (p_args->>'assigned_to_employee_id')::bigint IS DISTINCT FROM t.assigned_to_employee_id THEN
   IF p_args->>'assigned_to_employee_id' IS NULL THEN
    IF r IS NOT NULL OR app_private.rt_recurring_ancestor(t.id) IS NOT NULL THEN RAISE EXCEPTION 'RECURRING_ASSIGNEE_REQUIRED'; END IF;
   ELSE PERFORM app_private.task_assignee_check((p_args->>'assigned_to_employee_id')::bigint); END IF;
  ELSIF r IS NOT NULL AND t.assigned_to_employee_id IS NULL THEN RAISE EXCEPTION 'RECURRING_ASSIGNEE_REQUIRED'; END IF;
  UPDATE public."Recurring_templates" SET title=coalesce(trim(p_args->>'title'),title),description=coalesce(p_args->>'description',description),priority=coalesce(p_args->>'priority',priority),
   category_id=CASE WHEN p_args ? 'category_id' THEN (p_args->>'category_id')::bigint ELSE category_id END,
   assigned_to_employee_id=CASE WHEN p_args ? 'assigned_to_employee_id' THEN (p_args->>'assigned_to_employee_id')::bigint ELSE assigned_to_employee_id END,
   estimated_minutes=coalesce((p_args->>'estimated_minutes')::integer,estimated_minutes),
   checklist=CASE WHEN p_args ? 'checklist' THEN (SELECT coalesce(jsonb_agg(trim(v#>>'{}')),'[]') FROM jsonb_array_elements(p_args->'checklist') v) ELSE checklist END,
   recurrence=r,rule_version=rule_version+CASE WHEN rule_changed THEN 1 ELSE 0 END,version=version+1,updated_at=clock_timestamp()
  WHERE id=t.id RETURNING * INTO t;
  PERFORM app_private.rt_tree_check(app_private.rt_root(t.id));
  -- the node itself and the non-recurring subtasks copied with it
  k:=0;
  FOR nid IN SELECT s.id FROM app_private.rt_subtree(t.id) s JOIN public."Recurring_templates" x ON x.id=s.id WHERE s.id=t.id OR (x.recurrence IS NULL AND app_private.rt_recurring_ancestor(x.id) IS NOT NULL) LOOP
   k:=k+app_private.rt_propagate(nid,p_op,rule_changed);
  END LOOP;
  -- group labels of independent child instances follow a renamed parent
  UPDATE public."Tasks" x SET source_metadata=jsonb_set(x.source_metadata,'{recurring,group}',app_private.rt_group_label(x.recurring_template_id))
   WHERE x.recurring_template_id IN (SELECT id FROM public."Recurring_templates" WHERE parent_id=t.id) AND x.parent_task_id IS NULL AND x.deleted_at IS NULL AND x.status NOT IN ('completed','cancelled');
  PERFORM app_private.rt_event(t.id,'TEMPLATE_UPDATED',p_op,jsonb_build_object('before',b,'after',to_jsonb(t),'updated_instances',k,'rule_changed',rule_changed),a.id);
  g:=app_private.rt_generate(t.id);
  RETURN to_jsonb(t)||jsonb_build_object('updated_instances',k,'generated',g->'created');
 ELSIF p_action='recurring_set_parent' THEN
  IF p_args-ARRAY['template_id','version','parent_id']<>'{}' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  IF (p_args->>'parent_id')::bigint IS NOT DISTINCT FROM t.parent_id THEN RETURN to_jsonb(t); END IF;
  IF (p_args->>'parent_id')::bigint=t.id THEN RAISE EXCEPTION 'SELF_PARENT'; END IF;
  IF p_args->>'parent_id' IS NOT NULL THEN
   SELECT * INTO p FROM public."Recurring_templates" WHERE id=(p_args->>'parent_id')::bigint;
   IF NOT FOUND OR p.deleted_at IS NOT NULL OR NOT app_private.rt_can_edit(p) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
  END IF;
  old_root:=app_private.rt_root(t.id);
  UPDATE public."Recurring_templates" SET parent_id=(p_args->>'parent_id')::bigint,version=version+1,updated_at=clock_timestamp() WHERE id=t.id RETURNING * INTO t;
  IF t.recurrence IS NULL AND t.assigned_to_employee_id IS NULL AND app_private.rt_recurring_ancestor(t.id) IS NOT NULL THEN RAISE EXCEPTION 'RECURRING_ASSIGNEE_REQUIRED'; END IF;
  PERFORM app_private.rt_tree_check(old_root); PERFORM app_private.rt_tree_check(app_private.rt_root(t.id));
  PERFORM app_private.rt_event(t.id,'TEMPLATE_PARENT_CHANGED',p_op,jsonb_build_object('previous_parent_id',b->'parent_id','parent_id',t.parent_id),a.id);
  g:=app_private.rt_generate(t.id);
  RETURN to_jsonb(t);
 ELSIF p_action='recurring_set_active' THEN
  -- РБ-025 / У-014. Deactivation cascades to descendants (reason 'parent'); a child switched off by itself keeps
  -- reason 'manual' and stays inactive when the parent is switched on again. Reactivation generates from today on.
  IF p_args-ARRAY['template_id','version','active']<>'{}' OR jsonb_typeof(p_args->'active') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  IF (p_args->>'active')::boolean=t.active THEN RETURN to_jsonb(t); END IF;
  SELECT array_agg(s.id) INTO ids FROM app_private.rt_subtree(t.id) s;
  IF NOT (p_args->>'active')::boolean THEN
   UPDATE public."Recurring_templates" SET active=false,inactive_reason='manual',version=version+1,updated_at=clock_timestamp() WHERE id=t.id;
   UPDATE public."Recurring_templates" SET active=false,inactive_reason='parent',version=version+1,updated_at=clock_timestamp() WHERE id=ANY(ids) AND id<>t.id AND active;
   k:=app_private.rt_hide_future(ids,'inactive',a.id,p_op);
   PERFORM app_private.rt_event(t.id,'TEMPLATE_DEACTIVATED',p_op,jsonb_build_object('cascade',cardinality(ids)-1,'hidden_instances',k),a.id);
  ELSE
   IF t.parent_id IS NOT NULL AND NOT app_private.rt_effective(t.parent_id) THEN RAISE EXCEPTION 'RECURRING_PARENT_INACTIVE'; END IF;
   UPDATE public."Recurring_templates" SET active=true,inactive_reason=NULL,generate_from=app_private.task_today(),version=version+1,updated_at=clock_timestamp() WHERE id=t.id;
   UPDATE public."Recurring_templates" SET active=true,inactive_reason=NULL,generate_from=app_private.task_today(),version=version+1,updated_at=clock_timestamp()
    WHERE id=ANY(ids) AND id<>t.id AND inactive_reason='parent'
     AND NOT EXISTS(SELECT FROM app_private.rt_subtree(t.id) s JOIN public."Recurring_templates" m ON m.id=s.id WHERE m.inactive_reason='manual' AND m.id<>t.id AND "Recurring_templates".id IN (SELECT id FROM app_private.rt_subtree(m.id)));
   SELECT array_agg(s.id) INTO ids FROM app_private.rt_subtree(t.id) s JOIN public."Recurring_templates" x ON x.id=s.id WHERE x.active;
   k:=app_private.rt_restore_future(ids,a.id,p_op);
   PERFORM app_private.rt_event(t.id,'TEMPLATE_ACTIVATED',p_op,jsonb_build_object('reactivated',cardinality(ids),'restored_instances',k,'generate_from',app_private.task_today()),a.id);
   g:=app_private.rt_generate(t.id);
  END IF;
  SELECT * INTO t FROM public."Recurring_templates" WHERE "Recurring_templates".id=t.id;
  RETURN to_jsonb(t)||jsonb_build_object('affected_instances',k);
 END IF;
 RAISE EXCEPTION 'INVALID_ACTION';
END $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Read RPCs for the «Періодичні завдання» section (РБ-023): hierarchical list with the minimum ancestor chain,
-- Active / Inactive / All filter (РБ-025) and template details with history.
-- ---------------------------------------------------------------------------------------------------------------
CREATE FUNCTION public.tasks_recurring_list(p_query jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; st text:=coalesce(nullif(p_query->>'status',''),'all'); q text:=lower(coalesce(p_query->>'search','')); BEGIN
 a:=app_private.task_actor();
 IF jsonb_typeof(p_query) IS DISTINCT FROM 'object' OR p_query-ARRAY['status','search']<>'{}' OR st NOT IN ('active','inactive','all') THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 RETURN (WITH RECURSIVE visible AS MATERIALIZED (
   SELECT t.*,app_private.rt_effective(t.id) AS effective,app_private.rt_can_edit(t) AS can_edit,app_private.rt_can_delete(t) AS can_delete FROM public."Recurring_templates" t WHERE t.deleted_at IS NULL AND app_private.rt_can_read(t)
  ), matching AS (
   SELECT v.id FROM visible v WHERE (st='all' OR (st='active')=v.effective) AND (q='' OR strpos(lower(v.title),q)>0)
  ), chain AS (
   SELECT m.id FROM matching m UNION SELECT v.parent_id FROM chain c JOIN visible v ON v.id=c.id WHERE v.parent_id IS NOT NULL
  ), nodes AS (
   SELECT v.*,EXISTS(SELECT FROM matching m WHERE m.id=v.id) AS match,CASE WHEN EXISTS(SELECT FROM chain c WHERE c.id=v.parent_id) THEN v.parent_id END AS tree_parent FROM visible v WHERE v.id IN (SELECT id FROM chain)
  ), tree AS (
   SELECT n.id,0 AS depth,ARRAY[n.sort_order::bigint,n.id] AS path FROM nodes n WHERE n.tree_parent IS NULL
   UNION ALL SELECT n.id,w.depth+1,w.path||n.sort_order::bigint||n.id FROM tree w JOIN nodes n ON n.tree_parent=w.id WHERE w.depth<1000
  )
  SELECT jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object(
    'id',n.id,'parent_id',n.parent_id,'tree_parent_id',n.tree_parent,'depth',w.depth,'match',n.match,'title',n.title,'priority',n.priority,'recurrence',n.recurrence,
    'kind',CASE WHEN n.recurrence IS NOT NULL THEN 'recurring' WHEN app_private.rt_recurring_ancestor(n.id) IS NOT NULL THEN 'copied' ELSE 'group' END,
    'assignee',(SELECT jsonb_build_object('id',e.id,'name',e.name,'avatar_path',e.avatar_path) FROM public."Employees" e WHERE e.id=n.assigned_to_employee_id),
    'active',n.active,'effective_active',n.effective,'inactive_reason',n.inactive_reason,'next_occurrence',app_private.rt_next(n.id),'version',n.version,
    'can_edit',n.can_edit,'can_delete',n.can_delete) ORDER BY w.path),'[]'),
   'counts',(SELECT jsonb_build_object('all',count(*),'active',count(*) FILTER(WHERE effective),'inactive',count(*) FILTER(WHERE NOT effective)) FROM visible))
  FROM nodes n JOIN tree w ON w.id=n.id);
END $$;

CREATE FUNCTION public.tasks_recurring_details(p_template bigint) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; t public."Recurring_templates"; BEGIN
 a:=app_private.task_actor(); SELECT * INTO t FROM public."Recurring_templates" WHERE id=p_template;
 IF NOT FOUND OR t.deleted_at IS NOT NULL OR NOT app_private.rt_can_read(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('template',to_jsonb(t),
  'kind',CASE WHEN t.recurrence IS NOT NULL THEN 'recurring' WHEN app_private.rt_recurring_ancestor(t.id) IS NOT NULL THEN 'copied' ELSE 'group' END,
  'effective_active',app_private.rt_effective(t.id),'next_occurrence',app_private.rt_next(t.id),
  'assignee',(SELECT jsonb_build_object('id',e.id,'name',e.name,'avatar_path',e.avatar_path) FROM public."Employees" e WHERE e.id=t.assigned_to_employee_id),
  'creator',(SELECT jsonb_build_object('id',e.id,'name',e.name) FROM public."Employees" e WHERE e.id=t.created_by_employee_id),
  'parent',(SELECT jsonb_build_object('id',p.id,'title',p.title) FROM public."Recurring_templates" p WHERE p.id=t.parent_id AND p.deleted_at IS NULL),
  'children',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'recurrence',c.recurrence,'active',c.active,'version',c.version) ORDER BY c.sort_order,c.id),'[]') FROM public."Recurring_templates" c WHERE c.parent_id=t.id AND c.deleted_at IS NULL AND app_private.rt_can_read(c)),
  'instances',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'status',x.status,'occurrence_date',x.recurring_occurrence,'deadline_at',x.deadline_at,'edited',x.recurring_edited,'hidden',x.source_metadata->'recurring'->>'hidden','deleted',x.deleted_at IS NOT NULL) ORDER BY x.recurring_occurrence DESC),'[]')
   FROM (SELECT * FROM public."Tasks" WHERE recurring_template_id=t.id ORDER BY recurring_occurrence DESC LIMIT 30) x),
  'events',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',e.id,'event_type',e.event_type,'created_at',e.created_at,'metadata',e.metadata-ARRAY['before','after'],
    'actor',(SELECT jsonb_build_object('id',p.id,'name',p.name) FROM public."Employees" p WHERE p.id=e.actor_employee_id)) ORDER BY e.id DESC),'[]') FROM public."Recurring_template_events" e WHERE e.template_id=t.id),
  'permissions',jsonb_build_object('edit',app_private.rt_can_edit(t),'delete',app_private.rt_can_delete(t)));
END $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Routing (previous dispatcher/validator kept as *_20261119s2): template commands; instances keep ordinary-task
-- behaviour, but a hand edit marks them «edited» (У-013), Backlog is refused for them (РБ-026) and finishing one
-- generates the next due instance at once (РБ-024).
-- ---------------------------------------------------------------------------------------------------------------
ALTER FUNCTION app_private.task_validate_args(text,jsonb) RENAME TO task_validate_args_20261119s2;
CREATE FUNCTION app_private.task_validate_args(p_action text,p_args jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF p_action IN ('recurring_create','recurring_update','recurring_set_parent','recurring_set_active','recurring_delete') THEN RETURN; END IF; -- validated in rt_command
 PERFORM app_private.task_validate_args_20261119s2(p_action,p_args);
END $$;
ALTER FUNCTION app_private.task_dispatch(text,jsonb,uuid) RENAME TO task_dispatch_20261119s2;
CREATE FUNCTION app_private.task_dispatch(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t public."Tasks"; result jsonb; BEGIN
 IF p_action LIKE 'recurring\_%' AND p_action NOT IN ('recurring_save','recurring_generate') THEN RETURN app_private.rt_command(p_action,p_args,p_op); END IF;
 IF p_args ? 'task_id' THEN SELECT * INTO t FROM public."Tasks" WHERE id=(p_args->>'task_id')::bigint; END IF;
 IF t.recurring_template_id IS NOT NULL AND p_action='set_backlog' THEN RAISE EXCEPTION 'RECURRING_BACKLOG'; END IF;
 result:=app_private.task_dispatch_20261119s2(p_action,p_args,p_op);
 IF t.recurring_template_id IS NOT NULL THEN
  IF p_action IN ('update','assign','plan','set_parent','checklist_add','checklist_edit','checklist_delete','checklist_reorder','dependency') THEN
   UPDATE public."Tasks" SET recurring_edited=true WHERE id=t.id AND NOT recurring_edited;
  ELSIF p_action IN ('mark_completed','complete','cancel') THEN
   PERFORM app_private.rt_generate(t.recurring_template_id);
  END IF;
 END IF;
 RETURN result;
END $$;

-- Daily job (tasks-maintenance Edge Function, service role only).
CREATE FUNCTION public.tasks_maintenance_recurring_generate(p_limit integer DEFAULT 1000) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r jsonb; BEGIN
 r:=app_private.rt_generate(NULL,p_limit);
 RAISE LOG 'tasks_recurring_generate %',r-'skipped'||jsonb_build_object('skipped',jsonb_array_length(r->'skipped'));
 RETURN r;
END $$;

DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid::regprocedure sig,n.nspname,p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE (n.nspname='app_private' AND (p.proname LIKE 'rt\_%' OR p.proname IN ('task_dispatch','task_validate_args')))
     OR (n.nspname='public' AND p.proname IN ('tasks_recurring_list','tasks_recurring_details','tasks_maintenance_recurring_generate'))
 LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',f.sig);
  IF f.proname IN ('tasks_recurring_list','tasks_recurring_details') THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',f.sig); END IF;
  IF f.proname='tasks_maintenance_recurring_generate' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',f.sig); END IF;
 END LOOP;
END $$;
COMMIT;
