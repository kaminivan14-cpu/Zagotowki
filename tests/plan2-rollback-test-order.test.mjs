import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { hasLocalPostgres, startCluster, PLATFORM_SQL } from './helpers/local-pg.mjs'

// Final acceptance audit 2026-11-23. TEST applied the Plan 2 migrations in this order (supabase_migrations history):
// 001, 002, 003, 004, 006, 007, 005, 008, 210001, 210002, 210003 — 006 and 007 before 005. The task_validate_args
// wrappers are therefore nested differently than in a file-order replay. Before the fix, the documented rollback
// (newest first) silently dropped 005's RECURRENCE_MOVED guard when 007 / 006 were rolled back and left a validator that
// called a missing function after 005's rollback. Rolling back on a TEST-ordered database must give, at every step, the
// same catalog as a fresh replay of the remaining migrations in TEST order, and keep the validator working.
const SKIP = ['202610070001', '202610100001', '202610100002'] // not on TEST (D-68)
const TEST_ORDER = ['202611190001', '202611190002', '202611190003', '202611190004', '202611190006', '202611190007', '202611190005', '202611190008', '202611210001', '202611210002', '202611210003']
const PG = '/opt/homebrew/opt/postgresql@18/bin'
const files = readdirSync('supabase/migrations').filter(f => f.endsWith('.sql') && !SKIP.some(s => f.startsWith(s))).sort()
const byId = Object.fromEntries(files.map(f => [f.slice(0, 12), f]))
const replay = (c, ids) => {
 c.sql(PLATFORM_SQL)
 for (const f of files.filter(f => f < '202611190001')) c.sql(null, { file: join('supabase/migrations', f) })
 for (const id of ids) c.sql(null, { file: join('supabase/migrations', byId[id]) })
 c.sql(readFileSync('supabase/storage/audit-photo-policies.sql', 'utf8'))
}
const schemaDump = c => execFileSync(join(PG, 'pg_dump'), ['--schema-only', '--schema=public', '--schema=app_private', c.url], { env: { ...process.env, LC_ALL: 'C' }, maxBuffer: 1 << 28 }).toString()
 .split('\n').filter(l => !/^-- Dumped (from|by)|^\\(un)?restrict /.test(l)).join('\n')
const dropArchives = c => {
 const t = c.value(`SELECT coalesce(string_agg(format('DROP TABLE app_private.%I;',relname),' '),'') FROM pg_class WHERE relnamespace='app_private'::regnamespace AND relname LIKE 'rollback\\_%' AND relkind='r'`)
 if (t) c.sql(t)
}
const validator = (c, action, args) => { try { c.value(`SELECT app_private.task_validate_args('${action}','${args}'::jsonb)`); return 'ok' } catch (e) { return (String(e.stderr || e.message).match(/ERROR:\s+([A-Z_]+|function [^\n]+)/) || [])[1] || 'error' } }

test('TEST application order: every Plan 2 rollback (newest first) keeps the validator chain intact and equals a fresh TEST-order replay', { skip: !hasLocalPostgres }, t => {
 const db = startCluster(); t.after(() => db.stop())
 replay(db, TEST_ORDER)
 assert.equal(validator(db, 'recurring_generate', '{}'), 'RECURRENCE_MOVED')
 const checkpoints = { '202611190007': true, '202611190006': true, '202611190005': true, '202611190004': true }
 let remaining = [...TEST_ORDER]
 for (const id of [...TEST_ORDER].sort().reverse()) {
  db.sql(null, { file: join('supabase/rollback/plan2', `${id}_rollback.sql`) })
  remaining = remaining.filter(x => x !== id)
  // 005's guard stays until 005 itself is rolled back; the chain never calls a missing function
  assert.equal(validator(db, 'create', '{"title":"x"}'), 'ok', `create after rolling back ${id}`)
  assert.equal(validator(db, 'recurring_generate', '{}'), remaining.includes('202611190005') ? 'RECURRENCE_MOVED' : 'ok', `legacy guard after rolling back ${id}`)
  if (!checkpoints[id]) continue
  const fresh = startCluster()
  try {
   replay(fresh, remaining)
   dropArchives(db)
   assert.equal(schemaDump(db), schemaDump(fresh), `catalog after rolling back ${id} = fresh replay of ${remaining.join(', ')}`)
  } finally { fresh.stop() }
 }
})

// 202611280001 (comment replies, not yet on TEST) applied on top of TEST's real order: the validator chain keeps every
// guard, a reply passes validation, and its rollback returns exactly the TEST-order catalog.
test('202611280001 on the TEST-ordered chain: applies, keeps the validator chain, rollback restores the exact catalog', { skip: !hasLocalPostgres }, t => {
 const db = startCluster(); t.after(() => db.stop())
 replay(db, TEST_ORDER)
 const before = schemaDump(db)
 db.sql(null, { file: join('supabase/migrations', byId['202611280001']) })
 assert.equal(validator(db, 'comment', '{"task_id":1,"version":1,"text":"x","reply_to":5}'), 'ok')
 assert.equal(validator(db, 'comment', '{"task_id":1,"version":1,"text":"x","reply_to":"5"}'), 'INVALID_ARGUMENTS')
 assert.equal(validator(db, 'comment', '{"task_id":1,"version":1,"text":"x","metadata":{}}'), 'INVALID_ARGUMENTS')
 assert.equal(validator(db, 'recurring_generate', '{}'), 'RECURRENCE_MOVED')
 assert.equal(validator(db, 'create', '{"title":"x"}'), 'ok')
 db.sql(null, { file: join('supabase/rollback/plan2', '202611280001_rollback.sql') })
 assert.equal(schemaDump(db), before)
})

// 202611290001 (the answered reply) on top of TEST's real order + 202611280001: rollback returns exactly that catalog.
test('202611290001 on the TEST-ordered chain with 202611280001: applies, keeps the validator chain, rollback restores the exact catalog', { skip: !hasLocalPostgres }, t => {
 const db = startCluster(); t.after(() => db.stop())
 replay(db, [...TEST_ORDER, '202611280001'])
 const before = schemaDump(db)
 db.sql(null, { file: join('supabase/migrations', byId['202611290001']) })
 assert.equal(validator(db, 'comment', '{"task_id":1,"version":1,"text":"x","reply_to":5}'), 'ok')
 assert.equal(validator(db, 'comment', '{"task_id":1,"version":1,"text":"x","reply_to":5,"reply_to_comment":6}'), 'INVALID_ARGUMENTS')
 assert.equal(validator(db, 'recurring_generate', '{}'), 'RECURRENCE_MOVED')
 db.sql(null, { file: join('supabase/rollback/plan2', '202611290001_rollback.sql') })
 assert.equal(schemaDump(db), before)
})
