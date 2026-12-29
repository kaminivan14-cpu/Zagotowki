-- Rollback of 202612280002_stage5_view_preference_writes (run first, before 202612280001_rollback.sql): the preference
-- save is the three-argument merge of 202612240007 again; the write order per key is dropped (the saved views stay).
-- Clients that send p_writer / p_seq must be rolled back with it (an older client never sends them).
BEGIN;
DROP FUNCTION public.tasks_view_preferences_save(text,jsonb,boolean,text,bigint);
ALTER TABLE public."Task_view_preferences" DROP COLUMN write_order;
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT definition FROM app_private.migration_202612280002_prior LOOP EXECUTE r.definition; END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.tasks_view_preferences(),public.tasks_view_preferences_save(text,jsonb,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.tasks_view_preferences(),public.tasks_view_preferences_save(text,jsonb,boolean) TO authenticated;
DROP TABLE app_private.migration_202612280002_prior;
COMMIT;
