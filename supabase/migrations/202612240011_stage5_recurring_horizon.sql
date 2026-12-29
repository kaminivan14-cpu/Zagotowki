-- Stage 5, part 11 — РБ-080 (У-063, П-31; changes РБ-024 / У-012 and П-3).
--  * Horizon: instances are created for every occurrence from today to the end of the last sprint of the planning
--    horizon — the current monthly sprint and the three after it (РБ-042), i.e. the last day of the third month after the
--    current one (sprint calendar), not a fixed number of days. An instance in a month without a sprint row yet gets it
--    from the existing deadline-month rule (П-25).
--  * П-31: the «at most one unfinished instance» rule of monthly and yearly rules is removed — every rule generates every
--    occurrence in the horizon (a monthly task is in each of the 4 sprints, a quarterly one in the sprint of its month).
--    Daily / weekday / weekly rules, intervals, «Ніколи» / «Дата» / «Кількість» endings counted from the rule's own
--    start (rt_occurrences) are unchanged.
--  * Identity: one instance per template × occurrence date — the existing unique index tasks_recurring_occurrence and
--    `INSERT … ON CONFLICT DO NOTHING` under the per-template advisory lock: a repeated or concurrent run, the backfill
--    and a deadline edited by hand never create a second instance; a deliberately removed (deleted / hidden) instance
--    keeps its key, so it is never regenerated.
--  * When the scheduler creates a sprint (1st of the month, sprint_maintain), generation runs at once up to the new
--    horizon (idempotent; a failure never stops the rollover). The daily maintenance job keeps running as before.
--  * Unchanged: deactivation (РБ-025) hides every future unfinished instance in every sprint, a template change (У-013)
--    updates every future unchanged instance (both already worked on all future instances, not on a window).
--  * rt_next (the «next instance» date on the template) is the next occurrence from today for every rule.
-- Backfill of existing active templates: supabase/upgrades/uat/stage5_rb080_recurring_backfill.sql (idempotent).
-- Rollback: supabase/rollback/stage5/202612240011_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240010_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612240010'; END IF;
 IF to_regclass('app_private.migration_202612240011_prior') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612240011 already applied'; END IF;
 IF to_regclass('public.tasks_recurring_occurrence') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: tasks_recurring_occurrence index missing'; END IF;
END $$;
CREATE TABLE app_private.migration_202612240011_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612240011_prior FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO app_private.migration_202612240011_prior SELECT s,pg_get_functiondef(to_regprocedure(s)) FROM unnest(ARRAY[
 'app_private.rt_horizon()','app_private.rt_generate(bigint,integer)','app_private.rt_next(bigint)','app_private.sprint_maintain(timestamp with time zone)']) s;

-- the last day of the fourth monthly sprint of the horizon (current + 3, РБ-042) from the sprint calendar: the same month
-- boundaries as Task_sprints, but independent of which sprint rows a scheduler run has created already (a missing row
-- neither shrinks generation nor lets the instances' own deadline months creep it forward run after run)
CREATE OR REPLACE FUNCTION app_private.rt_horizon() RETURNS date LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT (date_trunc('month',app_private.task_today())+interval '4 months'-interval '1 day')::date $$;

CREATE OR REPLACE FUNCTION app_private.rt_generate(p_template bigint DEFAULT NULL::bigint, p_limit integer DEFAULT 1000) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n public."Recurring_templates"; r jsonb; today date:=app_private.task_today(); horizon date:=app_private.rt_horizon(); floor_day date; nd date; created integer:=0; nodes integer:=0; skipped jsonb:='[]'; root bigint; BEGIN
 IF p_template IS NOT NULL THEN root:=app_private.rt_root(p_template); END IF;
 FOR n IN SELECT t.* FROM public."Recurring_templates" t WHERE t.recurrence IS NOT NULL AND t.deleted_at IS NULL AND t.active
   AND (root IS NULL OR t.id IN (SELECT id FROM app_private.rt_subtree(root))) ORDER BY t.id LIMIT greatest(1,coalesce(p_limit,1000)) LOOP
  IF NOT app_private.rt_effective(n.id) THEN CONTINUE; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('recurring-template:'||n.id,77));
  nodes:=nodes+1; r:=n.recurrence; floor_day:=greatest(today,n.generate_from);
  IF n.assigned_to_employee_id IS NULL OR NOT EXISTS(SELECT FROM public."Employees" WHERE id=n.assigned_to_employee_id AND active AND archived_at IS NULL AND auth_user_id IS NOT NULL) THEN
   skipped:=skipped||jsonb_build_array(jsonb_build_object('template_id',n.id,'reason','INVALID_ASSIGNEE')); CONTINUE;
  END IF;
  -- 202612240011 (РБ-080 / П-31): every occurrence of every rule up to the end of the sprint horizon, only the missing ones
  FOR nd IN SELECT o.d FROM app_private.rt_occurrences(r,horizon) o WHERE o.d>=floor_day
    AND NOT EXISTS(SELECT FROM public."Tasks" x WHERE x.recurring_template_id=n.id AND x.recurring_occurrence=o.d) ORDER BY o.d LOOP
   IF app_private.rt_create_instance(n.id,nd,NULL,r) IS NOT NULL THEN created:=created+1; END IF;
  END LOOP;
 END LOOP;
 RETURN jsonb_build_object('created',created,'templates',nodes,'skipped',skipped,'window',jsonb_build_object('from',today,'to',horizon));
END $$;

CREATE OR REPLACE FUNCTION app_private.rt_next(p_node bigint) RETURNS date LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n public."Recurring_templates"; today date:=app_private.task_today(); BEGIN
 SELECT * INTO n FROM public."Recurring_templates" WHERE id=p_node;
 IF n.recurrence IS NULL OR NOT app_private.rt_effective(n.id) THEN RETURN NULL; END IF;
 RETURN (SELECT min(o.d) FROM app_private.rt_occurrences(n.recurrence,(today+make_interval(years=>2+CASE WHEN n.recurrence->>'frequency'='yearly' THEN (n.recurrence->>'interval')::integer ELSE 0 END,months=>CASE WHEN n.recurrence->>'frequency'='monthly' THEN 2*(n.recurrence->>'interval')::integer ELSE 0 END))::date) o
  WHERE o.d>=greatest(today,n.generate_from));
END $$;

-- a new sprint extends the instances at once (the rollover never fails because of it)
DO $$ DECLARE d text; anchor text:=$a$ result:=jsonb_build_object('local_date',today,'closed',closes,'created',(SELECT count(*) FROM public."Task_sprints")-before,$a$; BEGIN
 d:=pg_get_functiondef('app_private.sprint_maintain(timestamp with time zone)'::regprocedure);
 IF (length(d)-length(replace(d,anchor,'')))/length(anchor)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT sprint_maintain anchor'; END IF;
 EXECUTE replace(d,anchor,$b$ -- 202612240011 (РБ-080): new sprints → recurring instances up to the end of the new horizon
 IF (SELECT count(*) FROM public."Task_sprints")>before THEN
  BEGIN PERFORM app_private.rt_generate(NULL,100000); EXCEPTION WHEN OTHERS THEN RAISE LOG 'tasks_sprint_recurring_failed %',SQLSTATE; END;
 END IF;
$b$||anchor);
END $$;
COMMIT;
