// Catalog snapshot used to prove that a Plan 2 rollback returns the schema to its exact pre-migration state.
// Covers functions (bodies + ACL), tables/columns, constraints, indexes, triggers, RLS flags, policies, table ACLs
// and the role → permission matrix. Archive tables created by a rollback (app_private.rollback_*) are excluded.
export async function catalog(db) {
 await db.exec('RESET ROLE')
 const q = async sql => (await db.query(sql)).rows
 const ns = `n.nspname IN ('public','app_private')`
 return {
  functions: await q(`SELECT n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' sig,pg_get_functiondef(p.oid) def,coalesce(p.proacl::text,'') acl FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE ${ns} AND p.prokind='f' ORDER BY 1`),
  columns: await q(`SELECT table_schema||'.'||table_name||'.'||column_name c,data_type,is_nullable,coalesce(column_default,'') d FROM information_schema.columns WHERE table_schema IN ('public','app_private') AND table_name NOT LIKE 'rollback\\_%' ORDER BY 1`),
  constraints: await q(`SELECT conrelid::regclass::text t,conname,pg_get_constraintdef(c.oid) d FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE ${ns} AND conrelid::regclass::text NOT LIKE '%rollback\\_%' ORDER BY 1,2`),
  indexes: await q(`SELECT schemaname,tablename,indexname,indexdef FROM pg_indexes WHERE schemaname IN ('public','app_private') AND tablename NOT LIKE 'rollback\\_%' ORDER BY 1,2,3`),
  triggers: await q(`SELECT tgrelid::regclass::text t,tgname,pg_get_triggerdef(oid) d FROM pg_trigger WHERE NOT tgisinternal ORDER BY 1,2`),
  tables: await q(`SELECT n.nspname||'.'||c.relname r,c.relkind,c.relrowsecurity,coalesce(c.relacl::text,'') acl FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE ${ns} AND c.relkind IN ('r','v','S') AND c.relname NOT LIKE 'rollback\\_%' ORDER BY 1`),
  policies: await q(`SELECT schemaname,tablename,policyname,cmd,coalesce(qual,'') q,coalesce(with_check,'') w FROM pg_policies ORDER BY 1,2,3`),
  permissions: await q(`SELECT role,permission FROM app_private.role_permissions ORDER BY 1,2`),
 }
}
