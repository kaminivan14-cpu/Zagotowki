-- Stage 5, part 7 — РБ-076 (У-062): the last filters, sort, mode, columns (РБ-071), list / board, month / week, collapsed
-- groups and the summary panel (РБ-078) of every list page are kept on the server for each employee and page — across
-- sessions and devices. Changes the «within the browser session» rules of РБ-017, РБ-037, РБ-052 and РБ-054.
--  * public."Task_view_preferences": one row per employee × page, a versioned JSON object (schema_version 1). RLS on and
--    no table grants: the rows are reachable only through the two RPCs below, always for the signed-in employee (the
--    client never sends an employee id, so nobody can read or change another person's preferences).
--  * tasks_view_preferences() — every page of the caller.
--  * tasks_view_preferences_save(page, patch, reset) — a shallow merge of top-level keys (a key set to null is removed),
--    so two devices that change different keys never overwrite each other; `reset` deletes the page row (the defaults).
--    Limits: page from the list below, keys ^[a-z][a-z0-9_]{0,31}$, at most 40 keys and 16 KB per page.
-- The values are presentation state only: saved filter ids never grant anything (every list is computed by the server's
-- read rules; unknown or inactive ids simply match nothing). Personal notification modes are separate (РБ-081, 202612240009).
-- Rollback: supabase/rollback/stage5/202612240007_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240006_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612240006'; END IF;
 IF to_regclass('app_private.migration_202612240007_prior') IS NOT NULL OR to_regclass('public."Task_view_preferences"') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612240007 already applied'; END IF;
END $$;
-- marker of the chain (this part patches no existing function)
CREATE TABLE app_private.migration_202612240007_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612240007_prior FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE public."Task_view_preferences"(
 employee_id bigint NOT NULL REFERENCES public."Employees"(id) ON DELETE CASCADE,
 page text NOT NULL CONSTRAINT task_view_preferences_page CHECK (page IN ('active_sprint','planning','recurring','team','sprint_history','trash')),
 schema_version integer NOT NULL DEFAULT 1 CONSTRAINT task_view_preferences_schema CHECK (schema_version BETWEEN 1 AND 100),
 data jsonb NOT NULL DEFAULT '{}'::jsonb CONSTRAINT task_view_preferences_data CHECK (jsonb_typeof(data)='object' AND octet_length(data::text)<=16384),
 revision integer NOT NULL DEFAULT 1,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(employee_id,page)
);
ALTER TABLE public."Task_view_preferences" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."Task_view_preferences" FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.tasks_view_preferences() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 RETURN jsonb_build_object('schema_version',1,'pages',(SELECT coalesce(jsonb_object_agg(p.page,jsonb_build_object('data',p.data,'revision',p.revision,'schema_version',p.schema_version,'updated_at',p.updated_at)),'{}')
  FROM public."Task_view_preferences" p WHERE p.employee_id=a.id));
END $$;

CREATE FUNCTION public.tasks_view_preferences_save(p_page text, p_patch jsonb DEFAULT '{}'::jsonb, p_reset boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; pref public."Task_view_preferences"; merged jsonb; BEGIN
 a:=app_private.task_actor();
 IF p_page IS NULL OR p_page NOT IN ('active_sprint','planning','recurring','team','sprint_history','trash') THEN RAISE EXCEPTION 'INVALID_PREFERENCES'; END IF;
 IF coalesce(p_reset,false) THEN
  DELETE FROM public."Task_view_preferences" WHERE employee_id=a.id AND page=p_page;
  RETURN jsonb_build_object('page',p_page,'data','{}'::jsonb,'revision',0,'reset',true);
 END IF;
 IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR EXISTS(SELECT FROM jsonb_object_keys(p_patch) k WHERE k !~ '^[a-z][a-z0-9_]{0,31}$') THEN RAISE EXCEPTION 'INVALID_PREFERENCES'; END IF;
 -- one writer per employee and page at a time (two tabs / devices): the merge reads the latest row
 SELECT * INTO pref FROM public."Task_view_preferences" WHERE employee_id=a.id AND page=p_page FOR UPDATE;
 merged:=coalesce(pref.data,'{}'::jsonb)||(SELECT coalesce(jsonb_object_agg(k,v),'{}') FROM jsonb_each(p_patch) x(k,v) WHERE jsonb_typeof(v)<>'null');
 merged:=merged-(SELECT coalesce(array_agg(k),'{}') FROM jsonb_each(p_patch) x(k,v) WHERE jsonb_typeof(v)='null');
 IF (SELECT count(*) FROM jsonb_object_keys(merged))>40 OR octet_length(merged::text)>16384 THEN RAISE EXCEPTION 'INVALID_PREFERENCES'; END IF;
 IF pref.employee_id IS NULL THEN
  INSERT INTO public."Task_view_preferences"(employee_id,page,data) VALUES(a.id,p_page,merged) RETURNING * INTO pref;
 ELSIF merged IS DISTINCT FROM pref.data THEN
  UPDATE public."Task_view_preferences" SET data=merged,revision=revision+1,updated_at=clock_timestamp() WHERE employee_id=a.id AND page=p_page RETURNING * INTO pref;
 END IF;
 RETURN jsonb_build_object('page',p_page,'data',pref.data,'revision',pref.revision,'updated_at',pref.updated_at);
END $$;

REVOKE ALL ON FUNCTION public.tasks_view_preferences(),public.tasks_view_preferences_save(text,jsonb,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.tasks_view_preferences(),public.tasks_view_preferences_save(text,jsonb,boolean) TO authenticated;
COMMIT;
