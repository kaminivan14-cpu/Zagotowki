-- Plan 2, Stage 0 — READ-ONLY inventory of the TEST project (meuzkduxttjcuiynsnaa). Changes nothing.
-- Run in the Supabase Dashboard SQL editor of the TEST project ONLY, before any Plan 2 migration. Before running, check
-- that the browser URL contains /project/meuzkduxttjcuiynsnaa/. Never run it on production without a separate decision.
-- It works with or without the Plan 2 migrations. Output contains personal data (names, e-mails): keep it with the owner.
-- Sections (each a separate result): 1 target/version, 2 migration markers, 3 row counts + storage (backup manifest),
-- 4 role inventory, 5 legacy recurrence inventory (РБ-022), 6 linked legacy tasks, 7 employee data quality (РБ-028).
BEGIN READ ONLY;

-- 1. Target and version
SELECT current_database() AS database, current_setting('server_version') AS postgres_version, now() AS checked_at,
 (SELECT company_timezone FROM public."Task_module_settings") AS company_timezone;

-- 2. Migration markers (schema evidence; the CLI history table may be missing or out of sync, D-54)
SELECT m.migration, m.present FROM (VALUES
 ('202611110001_work_hierarchy', to_regclass('public."Task_notifications"') IS NOT NULL),
 ('202611140001_attachment_storage_read', to_regprocedure('public.tasks_storage_select(text)') IS NOT NULL),
 ('202611190001_work_stage1', to_regclass('public."Task_comment_states"') IS NOT NULL),
 ('202611190002_work_trash', to_regclass('public."Task_deletion_operations"') IS NOT NULL),
 ('202611190003_work_recurring', to_regclass('public."Recurring_templates"') IS NOT NULL),
 ('202611190004_work_recurring_legacy', to_regclass('app_private.recurring_legacy_migrations') IS NOT NULL),
 ('202611190005_work_recurring_legacy_off', to_regprocedure('app_private.task_validate_args_20261119s4(text,jsonb)') IS NOT NULL),
 ('202611190006_employee_access', to_regclass('app_private.employee_access_events') IS NOT NULL)) AS m(migration,present);

-- 3. Row counts and storage for the backup manifest
SELECT t.table_name, (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', t.table_schema, t.table_name), false, true, '')))[1]::text::bigint AS rows
FROM information_schema.tables t WHERE t.table_schema='public' AND t.table_type='BASE TABLE' ORDER BY 1;
SELECT bucket_id, count(*) AS objects, coalesce(sum((metadata->>'size')::bigint),0) AS bytes FROM storage.objects GROUP BY 1 ORDER BY 1;

-- 4. Role inventory: roles in use, their permissions, and the Plan 2 rights (P-6: owner vs administrator)
SELECT e.role, count(*) FILTER (WHERE e.active AND e.archived_at IS NULL) AS active_employees, count(*) AS all_employees,
 bool_or(app_private.role_has_permission(e.role,'tasks.admin')) AS tasks_admin,
 bool_or(app_private.role_has_permission(e.role,'employees.manage')) AS employees_manage,
 bool_or(app_private.role_has_permission(e.role,'tasks.delete.any')) AS delete_any_plan2,
 bool_or(app_private.role_has_permission(e.role,'tasks.comments.moderate')) AS moderate_comments_plan2
FROM public."Employees" e GROUP BY e.role ORDER BY e.role;

-- 5. Legacy recurrence inventory (РБ-022): every legacy template and what the migration would preserve
SELECT l.id AS legacy_id, l.title, l.scheduler_state, l.active, l.starts_on, l.ends_on, l.every_days, l.recurrence,
 l.generated_count, l.assigned_to_employee_id, (SELECT name FROM public."Employees" WHERE id=l.assigned_to_employee_id) AS assignee,
 (SELECT active AND archived_at IS NULL AND auth_user_id IS NOT NULL FROM public."Employees" WHERE id=l.assigned_to_employee_id) AS assignee_can_work,
 (SELECT count(*) FROM public."Tasks" t WHERE t.source_namespace='recurring:'||l.id) AS linked_tasks,
 (SELECT count(*) FROM public."Tasks" t WHERE t.source_namespace='recurring:'||l.id AND t.status NOT IN ('completed','cancelled')) AS open_tasks
FROM public."Recurring_task_templates" l ORDER BY l.id;

-- 6. Linked legacy tasks with the data that must survive (comments, files, checklist, subtasks, history)
SELECT t.source_namespace, t.id, t.title, t.status, t.source_external_id AS occurrence, t.parent_task_id, t.deadline_at, t.deleted_at IS NOT NULL AS deleted,
 (SELECT count(*) FROM public."Task_events" e WHERE e.task_id=t.id AND e.event_type='COMMENT_ADDED') AS comments,
 (SELECT count(*) FROM public."Task_files" f WHERE f.task_id=t.id) AS files,
 (SELECT count(*) FROM public."Task_checklist_items" c WHERE c.task_id=t.id) AS checklist_items,
 (SELECT count(*) FROM public."Tasks" c WHERE c.parent_task_id=t.id) AS subtasks,
 (SELECT count(*) FROM public."Task_events" e WHERE e.task_id=t.id) AS events
FROM public."Tasks" t WHERE t.source_namespace LIKE 'recurring:%' ORDER BY t.source_namespace, t.source_external_id, t.id;

-- 7. Employee data quality (РБ-028): report only — corrections need the owner's decision
WITH base AS (
 SELECT e.id, e.name, e.role, e.active AND e.archived_at IS NULL AS active, e.auth_user_id, u.email AS auth_email, lower(btrim(u.email)) AS norm,
  (SELECT r.manager_employee_id FROM public."Employee_reporting_lines" r WHERE r.employee_id=e.id AND r.effective_from<=current_date AND (r.effective_to IS NULL OR r.effective_to>current_date) ORDER BY r.effective_from DESC LIMIT 1) AS manager_id
 FROM public."Employees" e LEFT JOIN auth.users u ON u.id=e.auth_user_id)
SELECT b.id, b.name, b.role, b.active, b.auth_email, array_remove(ARRAY[
  CASE WHEN b.active AND b.auth_user_id IS NULL THEN 'NO_LOGIN' END,
  CASE WHEN b.auth_user_id IS NOT NULL AND b.auth_email IS NULL THEN 'AUTH_USER_MISSING' END,
  CASE WHEN b.norm LIKE '%.invalid' THEN 'PIN_OR_SYNTHETIC_LOGIN' END,
  CASE WHEN b.norm IS NOT NULL AND b.norm !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN 'EMAIL_INVALID' END,
  CASE WHEN b.norm IS NOT NULL AND EXISTS(SELECT FROM base x WHERE x.id<>b.id AND x.norm=b.norm) THEN 'DUPLICATE_EMAIL' END,
  CASE WHEN b.active AND b.manager_id IS NULL AND b.role<>'owner' THEN 'NO_MANAGER (reporting lines; org-structure versions may also apply)' END,
  CASE WHEN NOT EXISTS(SELECT FROM app_private.role_permissions p WHERE p.role=b.role) THEN 'ROLE_WITHOUT_PERMISSIONS' END,
  CASE WHEN NOT b.active AND b.auth_user_id IS NOT NULL THEN 'INACTIVE_WITH_LOGIN' END], NULL) AS problems
FROM base b ORDER BY cardinality(array_remove(ARRAY[b.auth_user_id::text],NULL)) , b.name;

ROLLBACK;
