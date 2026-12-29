-- Rollback of 202612240008_stage5_tags (after 202612240009_rollback.sql). Archived, never destroyed: the tag directory and
-- every task × tag link (app_private.rollback_202612240008_tags / _links) and the role rows of tags.create
-- (…_permissions). Restores the eleven patched bodies (validator, dispatcher, field command, create, links, duplicate,
-- notify, details, context, sprint data). TASK_TAGS_CHANGED events stay in the immutable history.
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240009_prior') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612240009 first'; END IF;
END $$;
CREATE TABLE app_private.rollback_202612240008_tags AS SELECT * FROM public."Task_tags";
CREATE TABLE app_private.rollback_202612240008_links AS SELECT * FROM public."Task_tag_links";
CREATE TABLE app_private.rollback_202612240008_permissions AS SELECT role,permission FROM app_private.role_permissions WHERE permission='tags.create';
REVOKE ALL ON app_private.rollback_202612240008_tags,app_private.rollback_202612240008_links,app_private.rollback_202612240008_permissions FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT definition FROM app_private.migration_202612240008_prior LOOP EXECUTE r.definition; END LOOP;
END $$;
DROP FUNCTION public.tasks_tags();
DROP FUNCTION app_private.tag_command(text,jsonb,uuid);
DROP FUNCTION app_private.task_tags_set(bigint,bigint[],bigint);
DROP FUNCTION app_private.task_tags_json(bigint);
DROP FUNCTION app_private.tag_json(public."Task_tags");
DROP FUNCTION app_private.tag_name_clean(text);
DROP TABLE public."Task_tag_links";
DROP TABLE public."Task_tags";
DELETE FROM app_private.role_permissions WHERE permission='tags.create';
DELETE FROM app_private.permission_catalog WHERE permission='tags.create';
DROP TABLE app_private.migration_202612240008_permissions;
DROP TABLE app_private.migration_202612240008_prior;
DO $$ DECLARE r record; n bigint; BEGIN
 FOR r IN SELECT relname FROM pg_class WHERE relnamespace='app_private'::regnamespace AND relkind='r' AND relname LIKE 'rollback\_202612240008\_%' LOOP
  EXECUTE format('SELECT count(*) FROM app_private.%I',r.relname) INTO n;
  IF n=0 THEN EXECUTE format('DROP TABLE app_private.%I',r.relname); END IF;
 END LOOP;
END $$;
COMMIT;
