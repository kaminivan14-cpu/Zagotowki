-- Stage 5 QA fix D2 (РБ-076, QA_Stage5_Протокол_тестування.pdf): ordered writes of the list preferences.
-- The client now sends every change at once (one request per page at a time) and, when the page is hidden / reloaded /
-- closed, the rest with fetch keepalive — so two requests of the same browser tab can reach the server in either order.
-- Every write may name its writer (a random id per page load, p_writer) and a sequence number (p_seq, growing within
-- the writer). Per saved key the server keeps who wrote it last (Task_view_preferences.write_order {key: {w, s}}):
-- a write of the SAME writer with a smaller sequence than the stored one is ignored for that key (it was overtaken);
-- a different writer (another tab / device) simply writes (last arrival wins, as before). A reset by a writer leaves an
-- empty row with a reset mark, so an overtaken older write of that writer cannot bring old values back.
-- Calls without p_writer (older clients, tests) behave exactly as before. The reads return write_order so a reloaded
-- page can tell whether its unconfirmed change has already been stored or was replaced by somebody else.
-- Ownership is unchanged: the actor's own rows only, no table grants.
-- Rollback: supabase/rollback/stage5/202612280002_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612280001_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612280001'; END IF;
 IF to_regclass('app_private.migration_202612280002_prior') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612280002 already applied'; END IF;
 IF to_regprocedure('public.tasks_view_preferences_save(text,jsonb,boolean)') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: tasks_view_preferences_save of 202612240007 missing'; END IF;
END $$;
CREATE TABLE app_private.migration_202612280002_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612280002_prior FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO app_private.migration_202612280002_prior SELECT s,pg_get_functiondef(to_regprocedure(s)) FROM unnest(ARRAY[
 'public.tasks_view_preferences()','public.tasks_view_preferences_save(text,jsonb,boolean)']) s;

ALTER TABLE public."Task_view_preferences" ADD COLUMN write_order jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public.tasks_view_preferences() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 RETURN jsonb_build_object('schema_version',1,'pages',(SELECT coalesce(jsonb_object_agg(p.page,jsonb_build_object('data',p.data,'revision',p.revision,'schema_version',p.schema_version,'updated_at',p.updated_at,'write_order',p.write_order)),'{}')
  FROM public."Task_view_preferences" p WHERE p.employee_id=a.id));
END $$;

DROP FUNCTION public.tasks_view_preferences_save(text,jsonb,boolean);
CREATE FUNCTION public.tasks_view_preferences_save(p_page text,p_patch jsonb DEFAULT '{}'::jsonb,p_reset boolean DEFAULT false,p_writer text DEFAULT NULL,p_seq bigint DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; pref public."Task_view_preferences"; merged jsonb; ord jsonb; applied jsonb:='{}'; ignored text[]:='{}'; k text; v jsonb; mark jsonb; BEGIN
 a:=app_private.task_actor();
 IF p_page IS NULL OR p_page NOT IN ('active_sprint','planning','recurring','team','sprint_history','trash') THEN RAISE EXCEPTION 'INVALID_PREFERENCES'; END IF;
 IF p_writer IS NOT NULL AND (p_writer !~ '^[A-Za-z0-9_-]{8,64}$' OR p_seq IS NULL OR p_seq<0) THEN RAISE EXCEPTION 'INVALID_PREFERENCES'; END IF;
 IF p_writer IS NULL AND p_seq IS NOT NULL THEN RAISE EXCEPTION 'INVALID_PREFERENCES'; END IF;
 IF NOT coalesce(p_reset,false) AND (jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR EXISTS(SELECT FROM jsonb_object_keys(p_patch) x WHERE x !~ '^[a-z][a-z0-9_]{0,31}$')) THEN RAISE EXCEPTION 'INVALID_PREFERENCES'; END IF;
 -- one writer per employee and page at a time (two tabs / devices): the merge reads the latest row
 SELECT * INTO pref FROM public."Task_view_preferences" WHERE employee_id=a.id AND page=p_page FOR UPDATE;
 ord:=coalesce(pref.write_order,'{}'::jsonb);
 IF coalesce(p_reset,false) THEN
  IF p_writer IS NULL THEN
   DELETE FROM public."Task_view_preferences" WHERE employee_id=a.id AND page=p_page;
   RETURN jsonb_build_object('page',p_page,'data','{}'::jsonb,'revision',0,'reset',true);
  END IF;
  IF ord->'_reset'->>'w'=p_writer AND (ord->'_reset'->>'s')::bigint>p_seq THEN
   RETURN jsonb_build_object('page',p_page,'data',coalesce(pref.data,'{}'::jsonb),'revision',coalesce(pref.revision,0),'updated_at',pref.updated_at,'write_order',ord,'ignored',to_jsonb(ARRAY['_reset']));
  END IF;
  mark:=jsonb_build_object('_reset',jsonb_build_object('w',p_writer,'s',p_seq));
  IF pref.employee_id IS NULL THEN
   INSERT INTO public."Task_view_preferences"(employee_id,page,data,write_order) VALUES(a.id,p_page,'{}'::jsonb,mark) RETURNING * INTO pref;
  ELSE
   UPDATE public."Task_view_preferences" SET data='{}'::jsonb,write_order=mark,revision=revision+1,updated_at=clock_timestamp() WHERE employee_id=a.id AND page=p_page RETURNING * INTO pref;
  END IF;
  RETURN jsonb_build_object('page',p_page,'data','{}'::jsonb,'revision',pref.revision,'updated_at',pref.updated_at,'write_order',pref.write_order,'reset',true);
 END IF;
 FOR k,v IN SELECT x.key,x.value FROM jsonb_each(p_patch) x LOOP
  -- overtaken: the same writer already stored a newer value of this key (or reset the page later)
  IF p_writer IS NOT NULL AND ((ord->k->>'w'=p_writer AND (ord->k->>'s')::bigint>p_seq) OR (ord->'_reset'->>'w'=p_writer AND (ord->'_reset'->>'s')::bigint>p_seq)) THEN
   ignored:=ignored||k;
  ELSE
   applied:=applied||jsonb_build_object(k,v);
   ord:=CASE WHEN p_writer IS NULL THEN ord-k ELSE ord||jsonb_build_object(k,jsonb_build_object('w',p_writer,'s',p_seq)) END;
  END IF;
 END LOOP;
 merged:=coalesce(pref.data,'{}'::jsonb)||(SELECT coalesce(jsonb_object_agg(x.key,x.value),'{}') FROM jsonb_each(applied) x WHERE jsonb_typeof(x.value)<>'null');
 merged:=merged-(SELECT coalesce(array_agg(x.key),'{}') FROM jsonb_each(applied) x WHERE jsonb_typeof(x.value)='null');
 IF (SELECT count(*) FROM jsonb_object_keys(merged))>40 OR octet_length(merged::text)>16384 OR octet_length(ord::text)>16384 THEN RAISE EXCEPTION 'INVALID_PREFERENCES'; END IF;
 IF pref.employee_id IS NULL THEN
  INSERT INTO public."Task_view_preferences"(employee_id,page,data,write_order) VALUES(a.id,p_page,merged,ord) RETURNING * INTO pref;
 ELSIF merged IS DISTINCT FROM pref.data OR ord IS DISTINCT FROM pref.write_order THEN
  UPDATE public."Task_view_preferences" SET data=merged,write_order=ord,revision=revision+CASE WHEN merged IS DISTINCT FROM pref.data THEN 1 ELSE 0 END,
   updated_at=CASE WHEN merged IS DISTINCT FROM pref.data THEN clock_timestamp() ELSE updated_at END WHERE employee_id=a.id AND page=p_page RETURNING * INTO pref;
 END IF;
 RETURN jsonb_build_object('page',p_page,'data',pref.data,'revision',pref.revision,'updated_at',pref.updated_at,'write_order',pref.write_order,'ignored',to_jsonb(ignored));
END $$;
REVOKE ALL ON FUNCTION public.tasks_view_preferences(),public.tasks_view_preferences_save(text,jsonb,boolean,text,bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.tasks_view_preferences(),public.tasks_view_preferences_save(text,jsonb,boolean,text,bigint) TO authenticated;
COMMIT;
