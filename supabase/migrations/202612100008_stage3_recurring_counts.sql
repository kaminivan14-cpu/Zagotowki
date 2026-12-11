-- Stage 3 follow-up (D-105, owner review 2026-12-10 «filters — count doesn't change»): on «Періодичні завдання» the
-- counters of the status tabs (Активні / Неактивні / Всі) counted every readable template, whatever view (Мої / Команди /
-- Релевантні мені / Всі), search and filters were chosen. They now count the templates that match the chosen view,
-- search and filters — like the tabs of «Завдання». The view counters keep counting within the chosen status tab.
-- Three exact anchors of public.tasks_recurring_list(jsonb) (prior body kept). No data change.
-- Rollback: supabase/rollback/stage3/202612100008_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612100007_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612100007'; END IF;
 IF to_regclass('app_private.migration_202612100008_prior') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612100008 already applied'; END IF;
END $$;
CREATE TABLE app_private.migration_202612100008_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612100008_prior FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE d text:=pg_get_functiondef('public.tasks_recurring_list(jsonb)'::regprocedure); x text; i integer;
 a text[]:=ARRAY[
  -- search + filters, without the status tab
  $a1$  ), base AS MATERIALIZED (
   SELECT v.* FROM visible v WHERE (st='all' OR (st='active')=v.effective) AND (q='' OR strpos(lower(v.title),q)>0)$a1$,
  -- then: the status tab (list, view counters) and the view (status-tab counters)
  $a2$AND app_private.task_filter_match(fd,v.task_department_id)
  ), matching AS ($a2$,
  $a3$count(*) FILTER(WHERE NOT effective)) FROM visible),$a3$];
 b text[]:=ARRAY[
  $b1$  ), searched AS MATERIALIZED (
   SELECT v.* FROM visible v WHERE (q='' OR strpos(lower(v.title),q)>0)$b1$,
  $b2$AND app_private.task_filter_match(fd,v.task_department_id)
  ), base AS MATERIALIZED (
   SELECT s.* FROM searched s WHERE st='all' OR (st='active')=s.effective
  ), viewed AS MATERIALIZED (
   SELECT s.* FROM searched s WHERE CASE view WHEN 'my' THEN s.mine WHEN 'team' THEN s.team WHEN 'relevant' THEN s.relevant ELSE true END
  ), matching AS ($b2$,
  $b3$count(*) FILTER(WHERE NOT effective)) FROM viewed),$b3$]; BEGIN
 x:=d;
 FOR i IN 1..3 LOOP
  IF (length(x)-length(replace(x,a[i],'')))/length(a[i])<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: tasks_recurring_list anchor %',i; END IF;
  x:=replace(x,a[i],b[i]);
 END LOOP;
 INSERT INTO app_private.migration_202612100008_prior VALUES('public.tasks_recurring_list(jsonb)',d);
 EXECUTE x;
END $$;
COMMIT;
