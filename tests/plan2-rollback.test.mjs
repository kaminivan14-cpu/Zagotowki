import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { auditDatabase } from './helpers/audit-db.mjs'
import { catalog } from './helpers/catalog.mjs'
import { workDatabase } from './helpers/work-db.mjs'

// Every Plan 2 migration has a rollback (supabase/rollback/plan2/<id>_rollback.sql). Verified on disposable PGlite
// copies of the full migration chain: (chain up to M) + rollback(M) must equal (chain before M), catalog-wide.
const dir = 'supabase/rollback/plan2'
const rollbacks = (await readdir(dir)).filter(f => /^\d{12}_rollback\.sql$/.test(f)).sort()
const migrations = (await readdir('supabase/migrations')).filter(f => f.endsWith('.sql'))

test('every Plan 2 migration has exactly one rollback file and vice versa', () => {
 const plan2 = migrations.filter(f => f >= '202611190001').map(f => f.slice(0, 12)).sort()
 assert.deepEqual(rollbacks.map(f => f.slice(0, 12)), plan2)
})

for (const file of rollbacks) {
 const id = file.slice(0, 12)
 test(`rollback ${id} restores the exact previous catalog`, async t => {
  const before = await auditDatabase({ migrations: f => f < id }); t.after(() => before.close())
  const expected = await catalog(before)
  // later Plan 2 migrations are rolled back first, newest first, exactly as the README prescribes
  const after = await auditDatabase(); t.after(() => after.close())
  for (const r of [...rollbacks].reverse().filter(r => r.slice(0, 12) >= id)) await after.exec(await readFile(`${dir}/${r}`, 'utf8'))
  const actual = await catalog(after)
  for (const key of Object.keys(expected)) assert.deepEqual(actual[key], expected[key], `${id}: ${key} differs after rollback`)
 })
}

test('rollback 202611190001 refuses while Backlog tasks exist and changes nothing', async t => {
 const { db, as, cmd } = await workDatabase(); t.after(() => db.close())
 const sql = await readFile(`${dir}/202611190001_rollback.sql`, 'utf8')
 for (const r of [...rollbacks].reverse().filter(r => r.slice(0, 12) > '202611190001')) await db.exec(await readFile(`${dir}/${r}`, 'utf8'))
 await as(2); await cmd('create', { title: 'Idea', status: 'backlog' }); await db.exec('RESET ROLE')
 const snapshot = await catalog(db)
 await assert.rejects(db.exec(sql), /ROLLBACK_BLOCKED/)
 await db.exec('ROLLBACK').catch(() => {})
 assert.deepEqual(await catalog(db), snapshot)
 assert.equal((await db.query(`SELECT count(*)::int c FROM public."Tasks" WHERE status='backlog'`)).rows[0].c, 1)
})

test('rollback 202611190001 archives comment edits/tombstones before dropping the overlay table', async t => {
 const { db, as, cmd, details } = await workDatabase(); t.after(() => db.close())
 for (const r of [...rollbacks].reverse().filter(r => r.slice(0, 12) > '202611190001')) await db.exec(await readFile(`${dir}/${r}`, 'utf8'))
 await as(2); const task = await cmd('create', { title: 'Talk' }); const c = await cmd('comment', { task_id: task.id, version: task.version, text: 'Hello' })
 const ev = (await details(task.id)).events.find(e => e.event_type === 'COMMENT_ADDED')
 await cmd('comment_edit', { task_id: task.id, version: c.version, comment_id: ev.id, text: 'Hello, edited' })
 await db.exec('RESET ROLE'); await db.exec(await readFile(`${dir}/202611190001_rollback.sql`, 'utf8'))
 const archived = (await db.query('SELECT event_id,body FROM app_private.rollback_202611190001_comment_states')).rows
 assert.deepEqual(archived, [{ event_id: ev.id, body: 'Hello, edited' }])
 // the previous read path works again on the same data
 await as(2); assert.equal((await details(task.id)).events.find(e => e.id === ev.id).metadata.text, 'Hello')
})
