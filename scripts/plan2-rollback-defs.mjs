// Prints the exact definitions that a Plan 2 migration replaces, taken from an offline PGlite replay of every
// migration BEFORE it (no network, no remote database). Used to write supabase/rollback/plan2/<id>_rollback.sql.
//   node scripts/plan2-rollback-defs.mjs <migration-id> '<schema.function(identity args)>' ...
// Example: node scripts/plan2-rollback-defs.mjs 202611190001 'public.tasks_list(p_query jsonb)'
import { auditDatabase } from '../tests/helpers/audit-db.mjs'
const [id, ...sigs] = process.argv.slice(2)
if (!id || !sigs.length) { console.error('usage: <migration-id> <signature>...'); process.exit(2) }
const db = await auditDatabase({ migrations: f => f < id })
for (const sig of sigs) {
 const r = await db.query(`SELECT pg_get_functiondef(p.oid) d FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')'=$1`, [sig])
 if (r.rows.length !== 1) { console.error(`not found before ${id}: ${sig}`); process.exit(1) }
 console.log(`-- ${sig} as defined before ${id}\n${r.rows[0].d};\n`)
}
await db.close()
