-- Rollback of 202612240010_stage5_team (after 202612240011_rollback.sql). Drops «Команда» (tasks_team, team_access) and the
-- permissions team.view / team.view.all; every role row of them is archived in app_private.rollback_202612240010_permissions.
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240011_prior') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612240011 first'; END IF;
END $$;
CREATE TABLE app_private.rollback_202612240010_permissions AS SELECT role,permission FROM app_private.role_permissions WHERE permission IN ('team.view','team.view.all');
REVOKE ALL ON app_private.rollback_202612240010_permissions FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT definition FROM app_private.migration_202612240010_prior LOOP EXECUTE r.definition; END LOOP;
END $$;
DROP FUNCTION public.tasks_team(jsonb);
DROP FUNCTION app_private.team_access();
DELETE FROM app_private.role_permissions WHERE permission IN ('team.view','team.view.all');
DELETE FROM app_private.permission_catalog WHERE permission IN ('team.view','team.view.all');
DROP TABLE app_private.migration_202612240010_permissions;
DROP TABLE app_private.migration_202612240010_prior;
DO $$ DECLARE n bigint; BEGIN
 SELECT count(*) INTO n FROM app_private.rollback_202612240010_permissions;
 IF n=0 THEN DROP TABLE app_private.rollback_202612240010_permissions; END IF;
END $$;
COMMIT;
