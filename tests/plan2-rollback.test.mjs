import test, { afterEach } from 'node:test'
import v8 from 'node:v8'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { auditDatabase } from './helpers/audit-db.mjs'
import { catalog } from './helpers/catalog.mjs'
import { workDatabase } from './helpers/work-db.mjs'
import { STAGE3_FIRST, STAGE4_FIRST, STAGE5_FIRST, stage3Rollbacks, rollbackSql, rollbackStage3, stage4Rollbacks, rollbackStage4, rollbackStage4Sql, stage5Rollbacks, rollbackStage5, rollbackStage5Sql } from './helpers/stage3.mjs'

// Memory (CI exit code 143): every test builds two full migration chains in PGlite (~450 MB each). A closed database is
// released only when V8 collects it, which happens late, so one process held dozens of closed chains (peak ~3.4 GB);
// with three test files in parallel the 16 GB CI runner ran out of memory. Collect after every test.
const gc = (() => { try { v8.setFlagsFromString('--expose_gc'); return vm.runInNewContext('gc') } catch { return () => {} } })()
afterEach(() => { gc(); gc() })

// Every Plan 2 migration has a rollback (supabase/rollback/plan2/<id>_rollback.sql). Verified on disposable PGlite
// copies of the full migration chain: (chain up to M) + rollback(M) must equal (chain before M), catalog-wide.
const dir = 'supabase/rollback/plan2'
const rollbacks = (await readdir(dir)).filter(f => /^\d{12}_rollback\.sql$/.test(f)).sort()
const migrations = (await readdir('supabase/migrations')).filter(f => f.endsWith('.sql'))

test('every Plan 2 migration has exactly one rollback file and vice versa', () => {
 const plan2 = migrations.filter(f => f >= '202611190001' && f < STAGE3_FIRST).map(f => f.slice(0, 12)).sort()
 assert.deepEqual(rollbacks.map(f => f.slice(0, 12)), plan2)
})

for (const file of rollbacks) {
 const id = file.slice(0, 12)
 test(`rollback ${id} restores the exact previous catalog`, async t => {
  // the «before» chain is closed as soon as its catalog is read, so only one PGlite database is alive at a time (two
  // full chains per test peaked at ~3.4 GB per process; with parallel test files the CI runner ran out of memory and
  // the step was killed with exit code 143)
  const before = await auditDatabase({ migrations: f => f < id })
  const expected = await catalog(before)
  await before.close()
  // later Plan 2 migrations are rolled back first, newest first, exactly as the README prescribes
  const after = await auditDatabase(); t.after(() => after.close())
  await rollbackStage3(after) // Stage 3 sits on top of Plan 2: undone first
  for (const r of [...rollbacks].reverse().filter(r => r.slice(0, 12) >= id)) await after.exec(await readFile(`${dir}/${r}`, 'utf8'))
  const actual = await catalog(after)
  for (const key of Object.keys(expected)) assert.deepEqual(actual[key], expected[key], `${id}: ${key} differs after rollback`)
 })
}

test('rollback 202611190001 refuses while Backlog tasks exist and changes nothing', async t => {
 const { db, as, cmd } = await workDatabase(); t.after(() => db.close())
 const sql = await readFile(`${dir}/202611190001_rollback.sql`, 'utf8')
 await rollbackStage3(db)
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
 await rollbackStage3(db)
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

// Stage 3 (supabase/rollback/stage3): every migration has exactly one rollback; (chain up to M) + rollbacks newest first
// down to M = (chain before M), catalog-wide.
test('every Stage 3 migration has exactly one rollback file and vice versa', () => {
 assert.deepEqual(stage3Rollbacks().map(f => f.slice(0, 12)).sort(), migrations.filter(f => f >= STAGE3_FIRST && f < STAGE4_FIRST).map(f => f.slice(0, 12)).sort())
})
for (const file of stage3Rollbacks()) {
 const id = file.slice(0, 12)
 test(`Stage 3 rollback ${id} restores the exact previous catalog`, async t => {
  // the «before» chain is closed as soon as its catalog is read, so only one PGlite database is alive at a time (two
  // full chains per test peaked at ~3.4 GB per process; with parallel test files the CI runner ran out of memory and
  // the step was killed with exit code 143)
  const before = await auditDatabase({ migrations: f => f < id })
  const expected = await catalog(before)
  await before.close()
  const after = await auditDatabase(); t.after(() => after.close())
  await rollbackStage4(after) // Stage 4 sits on top of Stage 3: undone first
  for (const r of stage3Rollbacks().filter(r => r.slice(0, 12) >= id)) await after.exec(rollbackSql(r))
  const actual = await catalog(after)
  for (const key of Object.keys(expected)) assert.deepEqual(actual[key], expected[key], `${id}: ${key} differs after rollback`)
 })
}

// Stage 4 (supabase/rollback/stage4): every migration has exactly one rollback; (chain up to M) + rollbacks newest first
// down to M = (chain before M), catalog-wide.
test('every Stage 4 migration has exactly one rollback file and vice versa', () => {
 assert.deepEqual(stage4Rollbacks().map(f => f.slice(0, 12)).sort(), migrations.filter(f => f >= STAGE4_FIRST && f < STAGE5_FIRST).map(f => f.slice(0, 12)).sort())
})
for (const file of stage4Rollbacks()) {
 const id = file.slice(0, 12)
 test(`Stage 4 rollback ${id} restores the exact previous catalog`, async t => {
  // the «before» chain is closed as soon as its catalog is read, so only one PGlite database is alive at a time (two
  // full chains per test peaked at ~3.4 GB per process; with parallel test files the CI runner ran out of memory and
  // the step was killed with exit code 143)
  const before = await auditDatabase({ migrations: f => f < id })
  const expected = await catalog(before)
  await before.close()
  const after = await auditDatabase(); t.after(() => after.close())
  await rollbackStage5(after) // Stage 5 sits on top of Stage 4: undone first
  for (const r of stage4Rollbacks().filter(r => r.slice(0, 12) >= id)) await after.exec(rollbackStage4Sql(r))
  const actual = await catalog(after)
  for (const key of Object.keys(expected)) assert.deepEqual(actual[key], expected[key], `${id}: ${key} differs after rollback`)
 })
}

// Stage 5 (supabase/rollback/stage5): every migration has exactly one rollback; (chain up to M) + rollbacks newest first
// down to M = (chain before M), catalog-wide.
test('every Stage 5 migration has exactly one rollback file and vice versa', () => {
 assert.deepEqual(stage5Rollbacks().map(f => f.slice(0, 12)).sort(), migrations.filter(f => f >= STAGE5_FIRST).map(f => f.slice(0, 12)).sort())
})
for (const file of stage5Rollbacks()) {
 const id = file.slice(0, 12)
 test(`Stage 5 rollback ${id} restores the exact previous catalog`, async t => {
  // the «before» chain is closed as soon as its catalog is read, so only one PGlite database is alive at a time (two
  // full chains per test peaked at ~3.4 GB per process; with parallel test files the CI runner ran out of memory and
  // the step was killed with exit code 143)
  const before = await auditDatabase({ migrations: f => f < id })
  const expected = await catalog(before)
  await before.close()
  const after = await auditDatabase(); t.after(() => after.close())
  for (const r of stage5Rollbacks().filter(r => r.slice(0, 12) >= id)) await after.exec(rollbackStage5Sql(r))
  const actual = await catalog(after)
  for (const key of Object.keys(expected)) assert.deepEqual(actual[key], expected[key], `${id}: ${key} differs after rollback`)
 })
}
