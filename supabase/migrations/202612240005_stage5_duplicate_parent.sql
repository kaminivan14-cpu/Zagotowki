-- Stage 5, part 5 — РБ-067 follow-up: a copy of a subtask whose parent is completed, cancelled or in the Trash is created
-- as a top-level task (the ordinary create path refuses a closed parent: PARENT_FINAL). The original stays untouched.
-- Rollback: supabase/rollback/stage5/202612240005_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240004_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612240004'; END IF;
 IF to_regclass('app_private.migration_202612240005_prior') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612240005 already applied'; END IF;
END $$;
CREATE TABLE app_private.migration_202612240005_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612240005_prior FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE r record; d text; BEGIN
 FOR r IN SELECT * FROM (VALUES
  ('app_private.task_duplicate(jsonb,uuid)',$a$ root:=app_private.task_copy_node(src,src.parent_task_id,title,o,p_op);$a$,
   $b$ -- 202612240005: under the same parent only while that parent is open
 root:=app_private.task_copy_node(src,(SELECT x.id FROM public."Tasks" x WHERE x.id=src.parent_task_id AND x.deleted_at IS NULL AND x.status NOT IN ('completed','cancelled')),title,o,p_op);$b$)
 ) v(sig,anchor,replacement) LOOP
  IF to_regprocedure(r.sig) IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT % missing',r.sig; END IF;
  d:=pg_get_functiondef(to_regprocedure(r.sig));
  IF (length(d)-length(replace(d,r.anchor,'')))/length(r.anchor)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT % anchor',r.sig; END IF;
  INSERT INTO app_private.migration_202612240005_prior VALUES(r.sig,d);
  EXECUTE replace(d,r.anchor,r.replacement);
 END LOOP;
END $$;
COMMIT;
