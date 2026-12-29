-- Stage 5, part 8 — РБ-077 tags, plus the list row data of РБ-071 / РБ-072 (columns «Теги», «Автор», inline editing).
--  * public."Task_tags": stable id, name (1–50 characters, spaces collapsed), colour (the department palette, РБ-057),
--    active state (РБ-056 / У-055), `merged_into_id` for a tag merged into another. Names are unique case-insensitively
--    among ALL tags: a deactivated tag is restored by the administrator, never silently recreated.
--  * public."Task_tag_links": unique task × tag (ordered). RLS on, no table grants.
--  * New permission `tags.create` (create a tag from a task field: name → Enter), granted to every role that may create
--    tasks (owner, administrator, director, manager, expert, specialist; editable in the RB-055 matrix). It does not
--    grant the directory: rename, colour, merge, deactivate and restore need `dictionaries.manage` (as departments, П-26).
--  * Commands: tag_create {name, color?} (an existing active tag of that name is returned, an inactive one is refused
--    with TAG_INACTIVE), tag_update {id, name?, color?}, tag_set_active {id, active}, tag_merge {source_id, target_id}
--    (transactional: links move to the active target, duplicate pairs collapse, the source stays as an inactive record
--    with merged_into_id so history keeps its name; saved filters of РБ-076 are rewritten to the target), set_tags
--    {task_id, version, tag_ids} (edit right; new ids must be active, existing inactive links may stay; event
--    TASK_TAGS_CHANGED, no notification). create takes tag_ids; duplicate copies the active tags (option `tags`, on by
--    default); subtasks never inherit tags (РБ-063). Every directory change is audited (Task_admin_events, entity 'tag').
--  * Reads: tasks_tags() (directory; usage counts for dictionaries.manage), tasks_context (+tags, tag_directory),
--    tasks_details (+tags, permission `tags`), tasks_sprint_data rows (+tags, author, can_assign, can_planned).
-- Rollback: supabase/rollback/stage5/202612240008_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240007_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612240007'; END IF;
 IF to_regclass('app_private.migration_202612240008_prior') IS NOT NULL OR to_regclass('public."Task_tags"') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612240008 already applied'; END IF;
END $$;
CREATE TABLE app_private.migration_202612240008_prior(signature text PRIMARY KEY, definition text NOT NULL);
CREATE TABLE app_private.migration_202612240008_permissions(role text NOT NULL, permission text NOT NULL, PRIMARY KEY(role,permission));
REVOKE ALL ON app_private.migration_202612240008_prior,app_private.migration_202612240008_permissions FROM PUBLIC,anon,authenticated,service_role;

-- 1. tables --------------------------------------------------------------------------------------------------------------
CREATE TABLE public."Task_tags"(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 name text NOT NULL CONSTRAINT task_tags_name CHECK (length(name) BETWEEN 1 AND 50 AND name=btrim(name) AND name !~ '\s{2,}'),
 name_key text GENERATED ALWAYS AS (lower(name)) STORED,
 color text NOT NULL DEFAULT 'slate',
 active boolean NOT NULL DEFAULT true,
 deactivated_at timestamptz,
 deactivated_by_employee_id bigint REFERENCES public."Employees"(id),
 merged_into_id bigint REFERENCES public."Task_tags"(id),
 created_by_employee_id bigint REFERENCES public."Employees"(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CONSTRAINT task_tags_active_state CHECK (active = (deactivated_at IS NULL)),
 CONSTRAINT task_tags_merged CHECK (merged_into_id IS NULL OR (NOT active AND merged_into_id<>id))
);
CREATE UNIQUE INDEX task_tags_name_key ON public."Task_tags"(name_key);
CREATE TABLE public."Task_tag_links"(
 task_id bigint NOT NULL REFERENCES public."Tasks"(id) ON DELETE CASCADE,
 tag_id bigint NOT NULL REFERENCES public."Task_tags"(id),
 position integer NOT NULL DEFAULT 0,
 added_by_employee_id bigint REFERENCES public."Employees"(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(task_id,tag_id)
);
CREATE INDEX task_tag_links_tag ON public."Task_tag_links"(tag_id);
ALTER TABLE public."Task_tags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Task_tag_links" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."Task_tags",public."Task_tag_links" FROM PUBLIC,anon,authenticated,service_role;

-- 2. permission ----------------------------------------------------------------------------------------------------------
INSERT INTO app_private.permission_catalog(permission) VALUES('tags.create') ON CONFLICT DO NOTHING;
WITH added AS (INSERT INTO app_private.role_permissions(role,permission)
  SELECT DISTINCT rp.role,'tags.create' FROM app_private.role_permissions rp WHERE rp.permission='tasks.create.self'
  ON CONFLICT DO NOTHING RETURNING role,permission)
INSERT INTO app_private.migration_202612240008_permissions SELECT role,permission FROM added;

-- 3. helpers -------------------------------------------------------------------------------------------------------------
CREATE FUNCTION app_private.tag_name_clean(p text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT nullif(regexp_replace(btrim(coalesce(p,'')),'\s+',' ','g'),'') $$;
CREATE FUNCTION app_private.tag_json(g public."Task_tags") RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',g.id,'name',g.name,'color',g.color,'active',g.active) $$;
CREATE FUNCTION app_private.task_tags_json(p_task bigint) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce(jsonb_agg(app_private.tag_json(g) ORDER BY g.name_key,g.id),'[]') FROM public."Task_tag_links" l JOIN public."Task_tags" g ON g.id=l.tag_id WHERE l.task_id=p_task $$;
-- set the tags of a task (ids in order, deduplicated by the caller); a new id must be an active tag, an existing link of a
-- deactivated tag may stay (У-055). Returns {added:[ids], removed:[ids]}.
CREATE FUNCTION app_private.task_tags_set(p_task bigint, p_ids bigint[], p_actor bigint) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE added bigint[]; removed bigint[]; i integer; BEGIN
 IF coalesce(array_length(p_ids,1),0)>20 THEN RAISE EXCEPTION 'INVALID_TAG'; END IF;
 SELECT coalesce(array_agg(x.id),'{}') INTO added FROM unnest(p_ids) x(id) WHERE NOT EXISTS(SELECT FROM public."Task_tag_links" l WHERE l.task_id=p_task AND l.tag_id=x.id);
 IF EXISTS(SELECT FROM unnest(added) x(id) WHERE NOT EXISTS(SELECT FROM public."Task_tags" g WHERE g.id=x.id AND g.active)) THEN RAISE EXCEPTION 'INVALID_TAG'; END IF;
 SELECT coalesce(array_agg(l.tag_id),'{}') INTO removed FROM public."Task_tag_links" l WHERE l.task_id=p_task AND NOT (l.tag_id = ANY (p_ids));
 DELETE FROM public."Task_tag_links" WHERE task_id=p_task AND tag_id = ANY (removed);
 FOR i IN 1..coalesce(array_length(p_ids,1),0) LOOP
  INSERT INTO public."Task_tag_links"(task_id,tag_id,position,added_by_employee_id) VALUES(p_task,p_ids[i],i-1,p_actor)
  ON CONFLICT(task_id,tag_id) DO UPDATE SET position=EXCLUDED.position;
 END LOOP;
 RETURN jsonb_build_object('added',to_jsonb(added),'removed',to_jsonb(removed));
END $$;

-- 4. the directory commands ----------------------------------------------------------------------------------------------
CREATE FUNCTION app_private.tag_command(p_action text, p_args jsonb, p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; g public."Task_tags"; target public."Task_tags"; b jsonb; nm text; moved integer; dropped integer; tasks jsonb; prefs integer; BEGIN
 a:=app_private.task_actor();
 IF p_action='tag_create' THEN
  IF NOT (app_private.has_permission('tags.create') OR app_private.has_permission('dictionaries.manage')) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 ELSIF NOT app_private.has_permission('dictionaries.manage') THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(20261224,8); -- one directory change at a time (names, merges)
 IF p_args ? 'color' AND NOT (p_args->>'color' = ANY (app_private.department_palette())) THEN RAISE EXCEPTION 'INVALID_COLOR'; END IF;
 IF p_args ? 'name' THEN
  nm:=app_private.tag_name_clean(p_args->>'name');
  IF nm IS NULL OR length(nm)>50 THEN RAISE EXCEPTION 'INVALID_TAG_NAME'; END IF;
 END IF;
 IF p_action='tag_create' THEN
  SELECT * INTO g FROM public."Task_tags" WHERE name_key=lower(nm);
  IF FOUND THEN
   IF NOT g.active THEN RAISE EXCEPTION 'TAG_INACTIVE'; END IF;
   RETURN app_private.tag_json(g)||jsonb_build_object('existing',true);
  END IF;
  INSERT INTO public."Task_tags"(name,color,created_by_employee_id)
  VALUES(nm,coalesce(p_args->>'color',(app_private.department_palette())[1+((SELECT count(*) FROM public."Task_tags")::integer%12)]),a.id) RETURNING * INTO g;
  PERFORM app_private.task_admin_audit('tag',g.id::text,'created',NULL,to_jsonb(g),p_op);
  RETURN app_private.tag_json(g)||jsonb_build_object('existing',false);
 END IF;
 IF p_action='tag_merge' THEN
  SELECT * INTO g FROM public."Task_tags" WHERE id=(p_args->>'source_id')::bigint FOR UPDATE;
  SELECT * INTO target FROM public."Task_tags" WHERE id=(p_args->>'target_id')::bigint FOR UPDATE;
  IF g.id IS NULL OR target.id IS NULL OR g.id=target.id OR g.merged_into_id IS NOT NULL THEN RAISE EXCEPTION 'INVALID_TAG'; END IF;
  IF NOT target.active THEN RAISE EXCEPTION 'TAG_INACTIVE'; END IF;
  SELECT coalesce(jsonb_agg(l.task_id ORDER BY l.task_id),'[]') INTO tasks FROM public."Task_tag_links" l WHERE l.tag_id=g.id;
  -- a task that has both keeps the target only; the others move to the target (same position)
  DELETE FROM public."Task_tag_links" l WHERE l.tag_id=g.id AND EXISTS(SELECT FROM public."Task_tag_links" x WHERE x.task_id=l.task_id AND x.tag_id=target.id);
  GET DIAGNOSTICS dropped=ROW_COUNT;
  UPDATE public."Task_tag_links" SET tag_id=target.id WHERE tag_id=g.id;
  GET DIAGNOSTICS moved=ROW_COUNT;
  b:=to_jsonb(g);
  UPDATE public."Task_tags" SET active=false,deactivated_at=coalesce(deactivated_at,clock_timestamp()),deactivated_by_employee_id=coalesce(deactivated_by_employee_id,a.id),
   merged_into_id=target.id,updated_at=clock_timestamp() WHERE id=g.id RETURNING * INTO g;
  -- saved «Теги» filters (РБ-076) follow the merge: the source id becomes the target id, once
  UPDATE public."Task_view_preferences" p SET data=jsonb_set(p.data,'{filters,tags}',(SELECT coalesce(jsonb_agg(DISTINCT CASE WHEN v::text=g.id::text THEN to_jsonb(target.id) ELSE v END),'[]')
    FROM jsonb_array_elements(p.data->'filters'->'tags') v)),revision=revision+1,updated_at=clock_timestamp()
  WHERE jsonb_typeof(p.data->'filters'->'tags')='array' AND p.data->'filters'->'tags' @> to_jsonb(ARRAY[g.id]);
  GET DIAGNOSTICS prefs=ROW_COUNT;
  PERFORM app_private.task_admin_audit('tag',g.id::text,'merged',b,to_jsonb(g)||jsonb_build_object('target',app_private.tag_json(target),'tasks',tasks,'moved',moved,'collapsed',dropped,'preferences',prefs),p_op);
  RETURN app_private.tag_json(target)||jsonb_build_object('merged_from',g.id,'moved',moved,'collapsed',dropped);
 END IF;
 SELECT * INTO g FROM public."Task_tags" WHERE id=(p_args->>'id')::bigint FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_TAG'; END IF;
 b:=to_jsonb(g);
 IF p_action='tag_update' THEN
  IF g.merged_into_id IS NOT NULL THEN RAISE EXCEPTION 'INVALID_TAG'; END IF;
  IF nm IS NOT NULL AND EXISTS(SELECT FROM public."Task_tags" x WHERE x.name_key=lower(nm) AND x.id<>g.id) THEN RAISE EXCEPTION 'TAG_NAME_TAKEN'; END IF;
  UPDATE public."Task_tags" SET name=coalesce(nm,name),color=coalesce(p_args->>'color',color),updated_at=clock_timestamp() WHERE id=g.id RETURNING * INTO g;
  IF to_jsonb(g)-'updated_at'<>b-'updated_at' THEN PERFORM app_private.task_admin_audit('tag',g.id::text,'updated',b,to_jsonb(g),p_op);
  ELSE UPDATE public."Task_tags" SET updated_at=(b->>'updated_at')::timestamptz WHERE id=g.id RETURNING * INTO g; END IF;
 ELSIF p_action='tag_set_active' THEN
  IF (p_args->>'active')::boolean IS NOT DISTINCT FROM g.active THEN RETURN app_private.tag_json(g); END IF;
  IF (p_args->>'active')::boolean AND g.merged_into_id IS NOT NULL THEN RAISE EXCEPTION 'TAG_MERGED'; END IF;
  UPDATE public."Task_tags" SET active=(p_args->>'active')::boolean,deactivated_at=CASE WHEN (p_args->>'active')::boolean THEN NULL ELSE clock_timestamp() END,
   deactivated_by_employee_id=CASE WHEN (p_args->>'active')::boolean THEN NULL ELSE a.id END,updated_at=clock_timestamp() WHERE id=g.id RETURNING * INTO g;
  PERFORM app_private.task_admin_audit('tag',g.id::text,CASE WHEN g.active THEN 'reactivated' ELSE 'deactivated' END,b,to_jsonb(g),p_op);
 ELSE RAISE EXCEPTION 'INVALID_ACTION'; END IF;
 RETURN app_private.tag_json(g);
END $$;

-- 5. reads ---------------------------------------------------------------------------------------------------------------
CREATE FUNCTION public.tasks_tags() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE manage boolean; BEGIN
 PERFORM app_private.task_actor();
 manage:=app_private.has_permission('dictionaries.manage');
 RETURN jsonb_build_object('can_manage',manage,
  'can_create',manage OR app_private.has_permission('tags.create'),
  'palette',to_jsonb(app_private.department_palette()),
  'tags',(SELECT coalesce(jsonb_agg(app_private.tag_json(g)||jsonb_build_object('merged_into_id',g.merged_into_id,'created_at',g.created_at,'deactivated_at',g.deactivated_at)
    ||CASE WHEN manage THEN jsonb_build_object('usage',(SELECT count(*) FROM public."Task_tag_links" l JOIN public."Tasks" t ON t.id=l.task_id AND t.deleted_at IS NULL WHERE l.tag_id=g.id)) ELSE '{}'::jsonb END
    ORDER BY NOT g.active,g.name_key),'[]') FROM public."Task_tags" g WHERE manage OR g.merged_into_id IS NULL));
END $$;

-- 6. in-place patches (exact anchors, prior bodies kept) -------------------------------------------------------------------
DO $$ DECLARE r record; d text; BEGIN
 FOR r IN SELECT * FROM (VALUES
  -- validator: directory commands, set_tags and the create key
  ('app_private.task_validate_args(text,jsonb)',$a$ -- 202612240004: duplication (РБ-067)$a$,$b$ -- 202612240008: tags (РБ-077)
 IF p_action IN ('tag_create','tag_update','tag_set_active','tag_merge','set_tags') THEN
  IF p_args-(CASE p_action WHEN 'tag_create' THEN ARRAY['name','color'] WHEN 'tag_update' THEN ARRAY['id','name','color'] WHEN 'tag_set_active' THEN ARRAY['id','active']
    WHEN 'tag_merge' THEN ARRAY['source_id','target_id'] ELSE ARRAY['task_id','version','tag_ids'] END)<>'{}'
   OR (p_action='tag_create' AND jsonb_typeof(p_args->'name') IS DISTINCT FROM 'string')
   OR (p_action IN ('tag_update','tag_set_active') AND jsonb_typeof(p_args->'id') IS DISTINCT FROM 'number')
   OR (p_action='tag_update' AND p_args ? 'name' AND jsonb_typeof(p_args->'name')<>'string')
   OR (p_args ? 'color' AND jsonb_typeof(p_args->'color')<>'string')
   OR (p_action='tag_set_active' AND jsonb_typeof(p_args->'active') IS DISTINCT FROM 'boolean')
   OR (p_action='tag_merge' AND (jsonb_typeof(p_args->'source_id') IS DISTINCT FROM 'number' OR jsonb_typeof(p_args->'target_id') IS DISTINCT FROM 'number'))
   OR (p_action='set_tags' AND (jsonb_typeof(p_args->'task_id') IS DISTINCT FROM 'number' OR jsonb_typeof(p_args->'version') IS DISTINCT FROM 'number'
    OR jsonb_typeof(p_args->'tag_ids') IS DISTINCT FROM 'array' OR EXISTS(SELECT FROM jsonb_array_elements(p_args->'tag_ids') v WHERE jsonb_typeof(v)<>'number'))) THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  RETURN;
 END IF;
 IF p_action='create' AND p_args ? 'tag_ids' THEN
  IF jsonb_typeof(p_args->'tag_ids')<>'array' OR EXISTS(SELECT FROM jsonb_array_elements(p_args->'tag_ids') v WHERE jsonb_typeof(v)<>'number') THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  p_args:=p_args-'tag_ids';
 END IF;
 -- 202612240004: duplication (РБ-067)$b$),
  ('app_private.task_dispatch(text,jsonb,uuid)',$a$ -- 202612240004: duplication (РБ-067)$a$,$b$ -- 202612240008: tags (РБ-077)
 IF p_action IN ('tag_create','tag_update','tag_set_active','tag_merge') THEN RETURN app_private.tag_command(p_action,p_args,p_op); END IF;
 IF p_action='set_tags' THEN RETURN app_private.task_field_command(p_action,p_args,p_op); END IF;
 -- 202612240004: duplication (РБ-067)$b$),
  -- set_tags on the field command (same rights / version / final-state rules as departments)
  ('app_private.task_field_command(text,jsonb,uuid)',$a$ ELSE RAISE EXCEPTION 'INVALID_ACTION'; END IF;$a$,$b$ ELSIF p_action='set_tags' THEN
  ids:=app_private.json_id_list(p_args->'tag_ids');
  before_list:=app_private.task_tags_json(t.id);
  removed:=app_private.task_tags_set(t.id,ids,a.id);
  IF jsonb_array_length(removed->'added')=0 AND jsonb_array_length(removed->'removed')=0 AND app_private.task_tags_json(t.id)=before_list THEN RETURN to_jsonb(t); END IF;
  UPDATE public."Tasks" SET version=version+1,updated_at=clock_timestamp() WHERE id=t.id RETURNING * INTO t;
  PERFORM app_private.task_event(t.id,'TASK_TAGS_CHANGED',p_op,b,jsonb_build_object('from',before_list,'to',app_private.task_tags_json(t.id),
   'added',(SELECT coalesce(jsonb_agg(app_private.tag_json(g) ORDER BY g.name_key),'[]') FROM public."Task_tags" g WHERE g.id IN (SELECT (v#>>'{}')::bigint FROM jsonb_array_elements(removed->'added') v)),
   'removed',(SELECT coalesce(jsonb_agg(app_private.tag_json(g) ORDER BY g.name_key),'[]') FROM public."Task_tags" g WHERE g.id IN (SELECT (v#>>'{}')::bigint FROM jsonb_array_elements(removed->'removed') v))));
 ELSE RAISE EXCEPTION 'INVALID_ACTION'; END IF;$b$),
  -- create: tag_ids (active tags only), kept for the link trigger and the creation event
  ('app_private.task_create_prepare(jsonb)',$a$DECLARE parent public."Tasks"; deps bigint[]; parts bigint[];$a$,$b$DECLARE parent public."Tasks"; deps bigint[]; parts bigint[]; tags bigint[];$b$),
  ('app_private.task_create_prepare(jsonb)',$a$ PERFORM set_config('app.s5_links',jsonb_strip_nulls(jsonb_build_object('departments',to_jsonb(deps),'participants',to_jsonb(parts)))::text,true);$a$,
   $b$ IF p_args ? 'tag_ids' THEN
  tags:=app_private.json_id_list(p_args->'tag_ids');
  IF coalesce(array_length(tags,1),0)>20 OR EXISTS(SELECT FROM unnest(tags) x(id) WHERE NOT EXISTS(SELECT FROM public."Task_tags" g WHERE g.id=x.id AND g.active)) THEN RAISE EXCEPTION 'INVALID_TAG'; END IF;
 END IF;
 PERFORM set_config('app.s5_links',jsonb_strip_nulls(jsonb_build_object('departments',to_jsonb(deps),'participants',to_jsonb(parts),'tags',to_jsonb(tags)))::text,true);$b$),
  ('app_private.task_create_prepare(jsonb)',$a$  'participants',CASE WHEN parts IS NOT NULL THEN to_jsonb(parts) END,$a$,$b$  'participants',CASE WHEN parts IS NOT NULL THEN to_jsonb(parts) END,'tags',CASE WHEN tags IS NOT NULL THEN to_jsonb(tags) END,$b$),
  ('app_private.task_create_prepare(jsonb)',$a$ RETURN p_args-ARRAY['department_ids','participant_ids','planned_for_date','planned_for_time','description_format'];$a$,
   $b$ RETURN p_args-ARRAY['department_ids','participant_ids','planned_for_date','planned_for_time','description_format','tag_ids'];$b$),
  ('app_private.task_create_links()',$a$ IF jsonb_typeof(f->'participants')='array' THEN$a$,$b$ IF jsonb_typeof(f->'tags')='array' THEN PERFORM app_private.task_tags_set(NEW.id,app_private.json_id_list(f->'tags'),actor); END IF;
 IF jsonb_typeof(f->'participants')='array' THEN$b$),
  -- duplicate: the active tags of the source (РБ-077 «Теги копіюються при дублюванні»)
  ('app_private.task_copy_node(public."Tasks",bigint,text,jsonb,uuid)',$a$ IF p_parent IS NOT NULL THEN args:=args||jsonb_build_object('parent_task_id',p_parent); END IF;$a$,
   $b$ IF coalesce((o->>'tags')::boolean,true) THEN
  args:=args||jsonb_build_object('tag_ids',(SELECT coalesce(jsonb_agg(l.tag_id ORDER BY l.position,l.tag_id),'[]') FROM public."Task_tag_links" l JOIN public."Task_tags" g ON g.id=l.tag_id AND g.active WHERE l.task_id=p_src.id));
 END IF;
 IF p_parent IS NOT NULL THEN args:=args||jsonb_build_object('parent_task_id',p_parent); END IF;$b$),
  -- tag changes notify nobody (not one of the РБ-081 event types)
  ('app_private.task_notify(bigint,public."Tasks",bigint,text,jsonb)',$a$'TIME_ENTRY_ADDED','TIME_ENTRY_CHANGED','TIME_ENTRY_DELETED') THEN RETURN; END IF;$a$,
   $b$'TIME_ENTRY_ADDED','TIME_ENTRY_CHANGED','TIME_ENTRY_DELETED','TASK_TAGS_CHANGED') THEN RETURN; END IF;$b$),
  -- reads
  ('public.tasks_details(bigint)',$a$   'participants',app_private.task_participants_json(t.id),$a$,$b$   'participants',app_private.task_participants_json(t.id),
   -- 202612240008: tags (РБ-077)
   'tags',app_private.task_tags_json(t.id),$b$),
  ('public.tasks_details(bigint)',$a$   'planned_for',t.deleted_at IS NULL AND (app_private.task_can_edit(t) OR t.assigned_to_employee_id=a.id)))$a$,
   $b$   'planned_for',t.deleted_at IS NULL AND (app_private.task_can_edit(t) OR t.assigned_to_employee_id=a.id),
   'tags',t.deleted_at IS NULL AND app_private.task_can_edit(t),'tag_create',app_private.has_permission('tags.create') OR app_private.has_permission('dictionaries.manage')))$b$),
  ('public.tasks_context()',$a$  'manager_id',app_private.task_approver(a.id,NULL));$a$,$b$  -- 202612240008: active tags (choice lists) and every tag (chips of historical references, «(неактивний)»)
  'tags',(SELECT coalesce(jsonb_agg(app_private.tag_json(g) ORDER BY g.name_key),'[]') FROM public."Task_tags" g WHERE g.active),
  'tag_directory',(SELECT coalesce(jsonb_agg(app_private.tag_json(g) ORDER BY g.name_key),'[]') FROM public."Task_tags" g),
  'manager_id',app_private.task_approver(a.id,NULL));$b$),
  ('public.tasks_sprint_data(jsonb)',$a$    'participant',EXISTS(SELECT FROM public."Task_participants" tp WHERE tp.task_id=t.id AND tp.employee_id=a.id),$a$,
   $b$    'participant',EXISTS(SELECT FROM public."Task_participants" tp WHERE tp.task_id=t.id AND tp.employee_id=a.id),
    -- 202612240008: РБ-077 tags, РБ-071 «Автор», РБ-072 inline rights (the same rules as the card)
    'tags',app_private.task_tags_json(t.id),
    'author',(SELECT jsonb_build_object('id',p.id,'name',p.name,'avatar_path',p.avatar_path) FROM public."Employees" p WHERE p.id=t.created_by_employee_id),
    'can_assign',app_private.task_can_edit((SELECT x FROM public."Tasks" x WHERE x.id=t.id)) AND app_private.has_permission('tasks.assign'),
    'can_planned',app_private.task_can_edit((SELECT x FROM public."Tasks" x WHERE x.id=t.id)) OR t.assigned_to_employee_id=a.id,$b$)
 ) v(sig,anchor,replacement) LOOP
  IF to_regprocedure(r.sig) IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT % missing',r.sig; END IF;
  d:=pg_get_functiondef(to_regprocedure(r.sig));
  IF (length(d)-length(replace(d,r.anchor,'')))/length(r.anchor)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT % anchor',r.sig; END IF;
  INSERT INTO app_private.migration_202612240008_prior VALUES(r.sig,d) ON CONFLICT(signature) DO NOTHING;
  EXECUTE replace(d,r.anchor,r.replacement);
 END LOOP;
END $$;

REVOKE ALL ON FUNCTION app_private.tag_name_clean(text),app_private.tag_json(public."Task_tags"),app_private.task_tags_json(bigint),app_private.task_tags_set(bigint,bigint[],bigint),
 app_private.tag_command(text,jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.tasks_tags() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.tasks_tags() TO authenticated;
COMMIT;
