-- Stage 5, part 4 — attachments and duplication (РБ-066, РБ-067; У-061, У-066; П-29).
--  * РБ-066 (changes РБ-014: 20 MB): new files are limited to 5 MB (5 242 880 bytes) at both boundaries — the private
--    bucket refuses larger uploads (storage.buckets.file_size_limit) and file_register / recurring_file_register refuse a
--    larger declared or actual size (ATTACHMENT_TOO_LARGE) whatever the bucket says. Files already stored stay as they
--    are (Task_files keeps its 20 MB CHECK for the existing rows) and remain downloadable.
--  * РБ-067 command duplicate {task_id, title, options}: the copy is created through the ordinary create path (same rights,
--    sprint / Backlog and deadline rules), in the same sprint as the source (Backlog → Backlog; a closed sprint → the
--    default sprint rule), status To do (Backlog in Backlog). Options (all true by default in the UI, П-29): description,
--    checklist (every item unchecked), deadline, planned_for, assignee, participants, priority, category, departments,
--    estimate, attachments, subtasks (every live, not cancelled descendant, same options, new ids, original order).
--    Never copied: comments, activity, time entries, timer sessions, recurring / process identity. Inactive categories,
--    departments and participants of the source are skipped (У-055). TASK_CREATED of the copy carries copied_from
--    («Створено як копію #226»). Attachments are copied by the client (storage copy into its own folder) and registered
--    with file_copy, which checks the source file is readable and the stored object is byte-identical in size / type;
--    the 5 MB limit does not apply to such internal copies (legacy files keep their size).
-- Rollback: supabase/rollback/stage5/202612240004_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240003_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612240003'; END IF;
 IF to_regclass('app_private.migration_202612240004_prior') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612240004 already applied'; END IF;
END $$;
CREATE TABLE app_private.migration_202612240004_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612240004_prior FROM PUBLIC,anon,authenticated,service_role;

-- 1. the storage boundary (previous limit kept for the rollback) ---------------------------------------------------------------
INSERT INTO app_private.migration_202612240004_prior SELECT 'bucket:tasks-private',coalesce(file_size_limit::text,'') FROM storage.buckets WHERE id='tasks-private';
UPDATE storage.buckets SET file_size_limit=5242880 WHERE id='tasks-private' AND (file_size_limit IS NULL OR file_size_limit>5242880);

-- 2. duplication ---------------------------------------------------------------------------------------------------------------
CREATE FUNCTION app_private.task_copy_node(p_src public."Tasks",p_parent bigint,p_title text,p_opt jsonb,p_op uuid) RETURNS public."Tasks" LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE o jsonb:=coalesce(p_opt,'{}'); args jsonb; r jsonb; t public."Tasks"; backlog boolean:=p_src.status='backlog'; open_sprint boolean; BEGIN
 -- an absent option means «copy» (П-29 defaults), false means «do not copy»
 args:=jsonb_build_object('title',p_title);
 IF coalesce((o->>'description')::boolean,true) THEN args:=args||jsonb_build_object('description',p_src.description,'description_format',p_src.description_format); END IF;
 IF coalesce((o->>'priority')::boolean,true) THEN args:=args||jsonb_build_object('priority',p_src.priority); END IF;
 IF coalesce((o->>'estimate')::boolean,true) AND p_src.estimated_minutes IS NOT NULL THEN args:=args||jsonb_build_object('estimated_minutes',p_src.estimated_minutes); END IF;
 IF coalesce((o->>'category')::boolean,true) THEN
  args:=args||jsonb_build_object('category_id',(SELECT c.id FROM public."Task_categories" c WHERE c.id=p_src.category_id AND c.active));
 ELSE args:=args||jsonb_build_object('category_id',NULL); END IF;
 args:=args||jsonb_build_object('department_ids',CASE WHEN coalesce((o->>'departments')::boolean,true) THEN
  (SELECT coalesce(jsonb_agg(l.department_id ORDER BY l.position,l.created_at,l.department_id),'[]') FROM public."Task_departments" l JOIN public."Departments" d ON d.id=l.department_id AND d.active WHERE l.task_id=p_src.id)
  ELSE '[]'::jsonb END);
 IF coalesce((o->>'participants')::boolean,true) THEN
  args:=args||jsonb_build_object('participant_ids',(SELECT coalesce(jsonb_agg(l.employee_id ORDER BY l.created_at,l.employee_id),'[]') FROM public."Task_participants" l
   JOIN public."Employees" e ON e.id=l.employee_id AND e.active IS TRUE AND e.archived_at IS NULL AND e.auth_user_id IS NOT NULL AND app_private.role_has_permission(e.role,'tasks.access') WHERE l.task_id=p_src.id));
 END IF;
 IF coalesce((o->>'planned_for')::boolean,true) AND p_src.planned_for_date IS NOT NULL THEN
  args:=args||jsonb_build_object('planned_for_date',p_src.planned_for_date,'planned_for_time',to_char(p_src.planned_for_time,'HH24:MI'));
 END IF;
 IF coalesce((o->>'assignee')::boolean,true) AND p_src.assigned_to_employee_id IS NOT NULL
  AND EXISTS(SELECT FROM public."Employees" e WHERE e.id=p_src.assigned_to_employee_id AND e.active IS TRUE AND e.archived_at IS NULL) THEN
  args:=args||jsonb_build_object('assigned_to_employee_id',p_src.assigned_to_employee_id);
 END IF;
 IF p_parent IS NOT NULL THEN args:=args||jsonb_build_object('parent_task_id',p_parent); END IF;
 IF backlog THEN
  args:=args||jsonb_build_object('sprint','backlog');
 ELSE
  open_sprint:=EXISTS(SELECT FROM public."Task_sprints" s WHERE s.id=p_src.sprint_id AND s.closed_at IS NULL AND s.month_end>=app_private.task_today());
  IF open_sprint THEN args:=args||jsonb_build_object('sprint',p_src.sprint_id); END IF;
  args:=args||jsonb_build_object('deadline_at',CASE WHEN coalesce((o->>'deadline')::boolean,true) THEN to_jsonb(p_src.deadline_at) ELSE 'null'::jsonb END);
 END IF;
 PERFORM set_config('app.s5_copied_from',p_src.id::text,true);
 PERFORM app_private.task_validate_args('create',args);
 r:=app_private.task_dispatch('create',args,p_op);
 PERFORM set_config('app.s5_copied_from','',true);
 SELECT * INTO t FROM public."Tasks" WHERE id=(r->>'id')::bigint;
 IF coalesce((o->>'checklist')::boolean,true) THEN
  INSERT INTO public."Task_checklist_items"(task_id,text,sort_order) SELECT t.id,i.text,i.sort_order FROM public."Task_checklist_items" i WHERE i.task_id=p_src.id ORDER BY i.sort_order,i.id;
 END IF;
 RETURN t;
END $$;
CREATE FUNCTION app_private.task_duplicate(p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; src public."Tasks"; root public."Tasks"; c public."Tasks"; o jsonb:=coalesce(p_args->'options','{}'); title text; map jsonb:='{}'; files jsonb:='[]';
 n integer; cid bigint; BEGIN
 a:=app_private.task_actor();
 SELECT * INTO src FROM public."Tasks" WHERE id=(p_args->>'task_id')::bigint;
 IF NOT FOUND OR src.deleted_at IS NOT NULL OR NOT app_private.task_can_read(src) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 title:=btrim(coalesce(p_args->>'title',''));
 IF length(title) NOT BETWEEN 1 AND 300 THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
 IF coalesce((o->>'subtasks')::boolean,true) THEN
  WITH RECURSIVE d AS (SELECT id FROM public."Tasks" WHERE parent_task_id=src.id AND deleted_at IS NULL AND status<>'cancelled'
   UNION ALL SELECT x.id FROM public."Tasks" x JOIN d ON x.parent_task_id=d.id WHERE x.deleted_at IS NULL AND x.status<>'cancelled') SELECT count(*) INTO n FROM d;
  IF n>200 THEN RAISE EXCEPTION 'DUPLICATE_TOO_LARGE'; END IF;
 END IF;
 root:=app_private.task_copy_node(src,src.parent_task_id,title,o,p_op);
 map:=jsonb_build_object(src.id::text,root.id);
 IF coalesce((o->>'subtasks')::boolean,true) THEN
  -- breadth first: every parent exists before its children; siblings keep the original order (id)
  FOR cid IN WITH RECURSIVE d AS (SELECT x.id,1 AS lvl FROM public."Tasks" x WHERE x.parent_task_id=src.id AND x.deleted_at IS NULL AND x.status<>'cancelled'
    UNION ALL SELECT x.id,d.lvl+1 FROM public."Tasks" x JOIN d ON x.parent_task_id=d.id WHERE x.deleted_at IS NULL AND x.status<>'cancelled')
   SELECT d.id FROM d ORDER BY d.lvl,d.id LOOP
   SELECT * INTO c FROM public."Tasks" WHERE id=cid;
   IF app_private.task_can_read(c) AND map ? c.parent_task_id::text THEN
    map:=map||jsonb_build_object(c.id::text,(app_private.task_copy_node(c,(map->>c.parent_task_id::text)::bigint,c.title,o,p_op)).id);
   END IF;
  END LOOP;
 END IF;
 IF coalesce((o->>'attachments')::boolean,true) THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('source_file_id',f.id,'task_id',(map->>f.task_id::text)::bigint,'name',f.name,'size_bytes',f.size_bytes) ORDER BY f.task_id,f.created_at),'[]') INTO files
  FROM public."Task_files" f WHERE f.removed_at IS NULL AND map ? f.task_id::text;
 END IF;
 SELECT * INTO root FROM public."Tasks" WHERE id=root.id;
 RETURN to_jsonb(root)||jsonb_build_object('copied_from',src.id,'map',map,'files',files);
END $$;
-- a copied attachment: the client copied the stored object into its own folder; the row is new, the file identical
CREATE FUNCTION app_private.task_file_copy(p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; src public."Task_files"; st public."Tasks"; t public."Tasks"; f public."Task_files"; meta jsonb; b jsonb; BEGIN
 a:=app_private.task_actor();
 SELECT * INTO src FROM public."Task_files" WHERE id=(p_args->>'source_file_id')::uuid AND removed_at IS NULL AND task_id IS NOT NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_ATTACHMENT'; END IF;
 SELECT * INTO st FROM public."Tasks" WHERE id=src.task_id;
 IF st.deleted_at IS NOT NULL OR NOT app_private.task_can_read(st) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 SELECT * INTO t FROM public."Tasks" WHERE id=(p_args->>'task_id')::bigint FOR UPDATE;
 IF NOT FOUND OR t.deleted_at IS NOT NULL OR NOT (t.assigned_to_employee_id=a.id OR t.created_by_employee_id=a.id OR app_private.task_scope('tasks.plan.scope',t.assigned_to_employee_id)) THEN
  RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 IF split_part(p_args->>'object_key','/',1)<>a.auth_user_id::text THEN RAISE EXCEPTION 'INVALID_ATTACHMENT'; END IF;
 SELECT * INTO f FROM public."Task_files" WHERE id=(p_args->>'id')::uuid;
 IF FOUND THEN IF f.uploaded_by<>a.id OR f.object_key<>p_args->>'object_key' OR f.task_id IS DISTINCT FROM t.id THEN RAISE EXCEPTION 'INVALID_ATTACHMENT'; END IF; RETURN to_jsonb(f); END IF;
 IF to_regclass('storage.objects') IS NULL THEN RAISE EXCEPTION 'STORAGE_UNAVAILABLE'; END IF;
 EXECUTE 'SELECT metadata FROM storage.objects WHERE bucket_id=''tasks-private'' AND name=$1' INTO meta USING p_args->>'object_key';
 IF meta IS NULL OR meta->>'mimetype' IS DISTINCT FROM src.mime OR (meta->>'size')::bigint IS DISTINCT FROM src.size_bytes THEN RAISE EXCEPTION 'INVALID_ATTACHMENT'; END IF;
 b:=to_jsonb(t);
 INSERT INTO public."Task_files"(id,object_key,name,mime,size_bytes,uploaded_by,task_id) VALUES((p_args->>'id')::uuid,p_args->>'object_key',src.name,src.mime,src.size_bytes,a.id,t.id) RETURNING * INTO f;
 UPDATE public."Tasks" SET version=version+1,updated_at=clock_timestamp() WHERE id=t.id RETURNING * INTO t;
 PERFORM app_private.task_event(t.id,'TASK_ATTACHMENT_ADDED',p_op,b,jsonb_build_object('file',jsonb_build_object('id',f.id,'name',f.name,'mime',f.mime,'size_bytes',f.size_bytes),'copied_from_file',src.id));
 RETURN to_jsonb(f);
END $$;

-- 3. in-place patches ----------------------------------------------------------------------------------------------------------
DO $$ DECLARE r record; d text; BEGIN
 FOR r IN SELECT * FROM (VALUES
  ('app_private.task_result_command(text,jsonb,uuid)',
   $a$   IF coalesce((p->>'size_bytes')::bigint,0)<1 OR (p->>'size_bytes')::bigint>coalesce((object_meta->>'limit')::bigint,20971520) THEN RAISE EXCEPTION 'ATTACHMENT_TOO_LARGE';END IF;
  END IF;$a$,
   $b$   IF coalesce((p->>'size_bytes')::bigint,0)<1 OR (p->>'size_bytes')::bigint>coalesce((object_meta->>'limit')::bigint,20971520) THEN RAISE EXCEPTION 'ATTACHMENT_TOO_LARGE';END IF;
  END IF;
  -- 202612240004: РБ-066 — 5 MB per new file, whatever the bucket says
  IF coalesce((p->>'size_bytes')::bigint,0)<1 OR (p->>'size_bytes')::bigint>5242880 THEN RAISE EXCEPTION 'ATTACHMENT_TOO_LARGE';END IF;$b$),
  ('app_private.rt_file_command(text,jsonb,uuid)',
   $a$   IF coalesce((p->>'size_bytes')::bigint,0)<1 OR (p->>'size_bytes')::bigint>coalesce((meta->>'limit')::bigint,20971520) THEN RAISE EXCEPTION 'ATTACHMENT_TOO_LARGE'; END IF;$a$,
   $b$   IF coalesce((p->>'size_bytes')::bigint,0)<1 OR (p->>'size_bytes')::bigint>coalesce((meta->>'limit')::bigint,20971520) THEN RAISE EXCEPTION 'ATTACHMENT_TOO_LARGE'; END IF;
   -- 202612240004: РБ-066 — 5 MB per new file
   IF (p->>'size_bytes')::bigint>5242880 THEN RAISE EXCEPTION 'ATTACHMENT_TOO_LARGE'; END IF;$b$),
  ('app_private.task_validate_args(text,jsonb)',$a$ -- 202612240003: timer and time entries (РБ-069 / РБ-070)$a$,$b$ -- 202612240004: duplication (РБ-067)
 IF p_action='duplicate' THEN
  IF p_args-ARRAY['task_id','title','options']<>'{}' OR jsonb_typeof(p_args->'task_id') IS DISTINCT FROM 'number' OR jsonb_typeof(p_args->'title') IS DISTINCT FROM 'string'
   OR (p_args ? 'options' AND (jsonb_typeof(p_args->'options')<>'object'
    OR (p_args->'options')-ARRAY['description','checklist','deadline','planned_for','assignee','participants','priority','category','departments','tags','estimate','attachments','subtasks']<>'{}'
    OR EXISTS(SELECT FROM jsonb_each(p_args->'options') x WHERE jsonb_typeof(x.value)<>'boolean'))) THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  RETURN;
 END IF;
 IF p_action='file_copy' THEN
  IF p_args-ARRAY['source_file_id','task_id','id','object_key']<>'{}' OR jsonb_typeof(p_args->'task_id') IS DISTINCT FROM 'number'
   OR coalesce(p_args->>'source_file_id','') !~ '^[0-9a-f-]{36}$' OR coalesce(p_args->>'id','') !~ '^[0-9a-f-]{36}$' OR jsonb_typeof(p_args->'object_key') IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  RETURN;
 END IF;
 -- 202612240003: timer and time entries (РБ-069 / РБ-070)$b$),
  ('app_private.task_dispatch(text,jsonb,uuid)',$a$ -- 202612240003: timer and time entries (РБ-069 / РБ-070)$a$,$b$ -- 202612240004: duplication (РБ-067)
 IF p_action='duplicate' THEN RETURN app_private.task_duplicate(p_args,p_op); END IF;
 IF p_action='file_copy' THEN RETURN app_private.task_file_copy(p_args,p_op); END IF;
 -- 202612240003: timer and time entries (РБ-069 / РБ-070)$b$)
 ) v(sig,anchor,replacement) LOOP
  IF to_regprocedure(r.sig) IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT % missing',r.sig; END IF;
  d:=pg_get_functiondef(to_regprocedure(r.sig));
  IF (length(d)-length(replace(d,r.anchor,'')))/length(r.anchor)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT % anchor',r.sig; END IF;
  INSERT INTO app_private.migration_202612240004_prior VALUES(r.sig,d) ON CONFLICT(signature) DO NOTHING;
  EXECUTE replace(d,r.anchor,r.replacement);
 END LOOP;
END $$;

REVOKE ALL ON FUNCTION app_private.task_copy_node(public."Tasks",bigint,text,jsonb,uuid),app_private.task_duplicate(jsonb,uuid),app_private.task_file_copy(jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
