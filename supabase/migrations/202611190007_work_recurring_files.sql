-- Plan 2, Stage 3 addition (task2.md РБ-024: «вкладення копіюються з шаблону»; D-63). Files attached to a recurring
-- template are offered read-only in every new instance through source_metadata.attachments — the same mechanism
-- process-step files already use (task_file_read) — so no bytes are copied and instances never share mutable rows:
-- each instance can still get its own files. Additive. Rollback: supabase/rollback/plan2/202611190007_rollback.sql.
BEGIN;
ALTER TABLE public."Task_files" ADD COLUMN template_id bigint REFERENCES public."Recurring_templates";
ALTER TABLE public."Task_files" DROP CONSTRAINT "Task_files_check";
ALTER TABLE public."Task_files" ADD CONSTRAINT "Task_files_check" CHECK (num_nonnulls(task_id,version_id,template_id)=1);
CREATE INDEX task_files_template ON public."Task_files"(template_id) WHERE template_id IS NOT NULL;

-- Template files are readable by whoever may read the template; everything else is the previous rule unchanged.
CREATE OR REPLACE FUNCTION app_private.task_file_read(p_id uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees";f public."Task_files";BEGIN a:=app_private.task_actor();SELECT * INTO f FROM public."Task_files" WHERE id=p_id;
 RETURN FOUND AND f.removed_at IS NULL AND (f.uploaded_by=a.id OR (f.version_id IS NOT NULL AND app_private.has_permission('processes.read'))
  OR (f.template_id IS NOT NULL AND EXISTS(SELECT FROM public."Recurring_templates" r WHERE r.id=f.template_id AND r.deleted_at IS NULL AND app_private.rt_can_read(r)))
  OR EXISTS(SELECT FROM public."Tasks"t WHERE (t.id=f.task_id OR t.source_metadata->'attachments' ? p_id::text) AND (app_private.task_can_read(t) OR t.source_metadata->'step'->>'approver_id'=a.id::text)));END $$;

CREATE FUNCTION app_private.rt_template_files(p_template bigint) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce(jsonb_agg(id::text ORDER BY created_at,id),'[]') FROM public."Task_files" WHERE template_id=p_template AND removed_at IS NULL
$$;
-- Future, incomplete, unedited instances follow the template's file list (У-013); others keep theirs.
CREATE FUNCTION app_private.rt_sync_files(p_template bigint) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE k integer; BEGIN
 UPDATE public."Tasks" SET source_metadata=jsonb_set(source_metadata,'{attachments}',app_private.rt_template_files(p_template))
 WHERE recurring_template_id=p_template AND deleted_at IS NULL AND status='unplanned' AND NOT recurring_edited AND recurring_occurrence>=app_private.task_today();
 GET DIAGNOSTICS k=ROW_COUNT; RETURN k;
END $$;
-- New instances carry the template files from the start.
CREATE FUNCTION app_private.rt_instance_files() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$ BEGIN
 IF NEW.recurring_template_id IS NOT NULL AND NOT (NEW.source_metadata ? 'attachments') THEN
  NEW.source_metadata:=NEW.source_metadata||jsonb_build_object('attachments',app_private.rt_template_files(NEW.recurring_template_id));
 END IF; RETURN NEW;
END $$;
CREATE TRIGGER tasks_recurring_files BEFORE INSERT ON public."Tasks" FOR EACH ROW WHEN (NEW.recurring_template_id IS NOT NULL) EXECUTE FUNCTION app_private.rt_instance_files();

CREATE FUNCTION app_private.rt_file_command(p_action text,p jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; r public."Recurring_templates"; f public."Task_files"; meta jsonb; ok boolean; k integer; BEGIN
 a:=app_private.task_actor();
 SELECT * INTO r FROM public."Recurring_templates" WHERE id=(p->>'template_id')::bigint FOR UPDATE;
 IF NOT FOUND OR r.deleted_at IS NOT NULL OR NOT app_private.rt_can_read(r) OR NOT app_private.rt_can_edit(r) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 IF p_action='recurring_file_register' THEN
  IF p-ARRAY['template_id','id','object_key','name','mime','size_bytes']<>'{}' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  -- same checks as file_register (owner prefix, object exists, bucket type/size, extension matches the type)
  IF split_part(p->>'object_key','/',1)<>a.auth_user_id::text THEN RAISE EXCEPTION 'INVALID_ATTACHMENT'; END IF;
  IF to_regclass('storage.objects') IS NULL THEN RAISE EXCEPTION 'STORAGE_UNAVAILABLE'; END IF;
  EXECUTE 'SELECT EXISTS(SELECT FROM storage.objects WHERE bucket_id=''tasks-private'' AND name=$1)' INTO ok USING p->>'object_key';
  IF NOT ok THEN RAISE EXCEPTION 'INVALID_ATTACHMENT'; END IF;
  IF to_regclass('storage.buckets') IS NOT NULL THEN
   EXECUTE 'SELECT jsonb_build_object(''types'',to_jsonb(allowed_mime_types),''limit'',file_size_limit) FROM storage.buckets WHERE id=''tasks-private''' INTO meta;
   IF jsonb_typeof(meta->'types')='array' AND NOT (meta->'types') ? coalesce(p->>'mime','') THEN RAISE EXCEPTION 'ATTACHMENT_TYPE'; END IF;
   IF coalesce((p->>'size_bytes')::bigint,0)<1 OR (p->>'size_bytes')::bigint>coalesce((meta->>'limit')::bigint,20971520) THEN RAISE EXCEPTION 'ATTACHMENT_TOO_LARGE'; END IF;
  END IF;
  IF lower(coalesce(p->>'name','')) !~ (CASE p->>'mime' WHEN 'application/pdf' THEN '\.pdf$' WHEN 'image/jpeg' THEN '\.(jpg|jpeg)$' WHEN 'image/png' THEN '\.png$' WHEN 'image/webp' THEN '\.webp$'
     WHEN 'text/plain' THEN '\.(txt|csv)$' WHEN 'text/csv' THEN '\.csv$' WHEN 'application/msword' THEN '\.doc$' WHEN 'application/vnd.ms-excel' THEN '\.(xls|csv)$'
     WHEN 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' THEN '\.docx$' WHEN 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' THEN '\.xlsx$'
     ELSE '\.never-matches$' END) THEN RAISE EXCEPTION 'ATTACHMENT_TYPE'; END IF;
  INSERT INTO public."Task_files"(id,object_key,name,mime,size_bytes,uploaded_by,template_id) VALUES((p->>'id')::uuid,p->>'object_key',p->>'name',p->>'mime',(p->>'size_bytes')::bigint,a.id,r.id) RETURNING * INTO f;
  k:=app_private.rt_sync_files(r.id);
  PERFORM app_private.rt_event(r.id,'TEMPLATE_FILE_ADDED',p_op,jsonb_build_object('file',jsonb_build_object('id',f.id,'name',f.name),'instances',k),a.id);
  RETURN jsonb_build_object('id',f.id,'template_id',r.id,'name',f.name,'instances',k);
 ELSIF p_action='recurring_file_remove' THEN
  IF p-ARRAY['template_id','file_id']<>'{}' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  UPDATE public."Task_files" SET removed_at=clock_timestamp(),removed_by_employee_id=a.id WHERE id=(p->>'file_id')::uuid AND template_id=r.id AND removed_at IS NULL RETURNING * INTO f;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_ATTACHMENT'; END IF;
  k:=app_private.rt_sync_files(r.id);
  PERFORM app_private.rt_event(r.id,'TEMPLATE_FILE_REMOVED',p_op,jsonb_build_object('file',jsonb_build_object('id',f.id,'name',f.name),'instances',k),a.id);
  RETURN jsonb_build_object('id',f.id,'template_id',r.id,'removed',true,'instances',k);
 END IF;
 RAISE EXCEPTION 'INVALID_ACTION';
END $$;

-- Read side: template card lists its files; an instance lists the template files it received (read-only).
CREATE FUNCTION public.tasks_recurring_files(p_template bigint) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r public."Recurring_templates"; BEGIN
 PERFORM app_private.task_actor(); SELECT * INTO r FROM public."Recurring_templates" WHERE id=p_template;
 IF NOT FOUND OR r.deleted_at IS NOT NULL OR NOT app_private.rt_can_read(r) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'mime',f.mime,'size_bytes',f.size_bytes,'created_at',f.created_at,'uploaded_by',jsonb_build_object('id',e.id,'name',e.name),'can_remove',app_private.rt_can_edit(r)) ORDER BY f.created_at),'[]')
  FROM public."Task_files" f JOIN public."Employees" e ON e.id=f.uploaded_by WHERE f.template_id=r.id AND f.removed_at IS NULL);
END $$;
ALTER FUNCTION public.tasks_details(bigint) RENAME TO tasks_details_20261119s6;
ALTER FUNCTION public.tasks_details_20261119s6(bigint) SET SCHEMA app_private;
REVOKE EXECUTE ON FUNCTION app_private.tasks_details_20261119s6(bigint) FROM authenticated;
CREATE FUNCTION public.tasks_details(p_task bigint) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r jsonb; BEGIN
 r:=app_private.tasks_details_20261119s6(p_task);
 IF r ? 'deleted' OR jsonb_typeof(r->'task'->'source_metadata'->'attachments') IS DISTINCT FROM 'array' OR r->'task'->>'recurring_template_id' IS NULL THEN RETURN r; END IF;
 RETURN r||jsonb_build_object('template_attachments',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'mime',f.mime,'size_bytes',f.size_bytes,'created_at',f.created_at) ORDER BY f.created_at),'[]')
  FROM public."Task_files" f WHERE f.removed_at IS NULL AND (r->'task'->'source_metadata'->'attachments') ? f.id::text));
END $$;

ALTER FUNCTION app_private.task_dispatch(text,jsonb,uuid) RENAME TO task_dispatch_20261119s6;
CREATE FUNCTION app_private.task_dispatch(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_action IN ('recurring_file_register','recurring_file_remove') THEN RETURN app_private.rt_file_command(p_action,p_args,p_op); END IF;
 RETURN app_private.task_dispatch_20261119s6(p_action,p_args,p_op);
END $$;
ALTER FUNCTION app_private.task_validate_args(text,jsonb) RENAME TO task_validate_args_20261119s6;
CREATE FUNCTION app_private.task_validate_args(p_action text,p_args jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN IF p_action IN ('recurring_file_register','recurring_file_remove') THEN RETURN; END IF; PERFORM app_private.task_validate_args_20261119s6(p_action,p_args); END $$;

DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid::regprocedure sig,p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE (n.nspname='app_private' AND p.proname IN ('rt_template_files','rt_sync_files','rt_instance_files','rt_file_command','task_dispatch','task_validate_args'))
     OR (n.nspname='public' AND p.proname IN ('tasks_recurring_files','tasks_details'))
 LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',f.sig);
  IF f.proname IN ('tasks_recurring_files','tasks_details') THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',f.sig); END IF;
 END LOOP;
END $$;
COMMIT;
