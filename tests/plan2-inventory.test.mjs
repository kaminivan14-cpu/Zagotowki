import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { auditDatabase } from './helpers/audit-db.mjs'
import { catalog } from './helpers/catalog.mjs'

// The Stage 0 inventory runs read-only on today's TEST schema (no Plan 2 migration) and on the complete chain.
const sql = await readFile('supabase/upgrades/uat/plan2_stage0_inventory.sql', 'utf8')
for (const [label, filter] of [['before Plan 2', f => f < '202611190001'], ['complete chain', () => true]])
 test(`Stage 0 inventory is read-only and runs ${label}`, async t => {
  const db = await auditDatabase({ migrations: filter }); t.after(() => db.close())
  const before = await catalog(db), rows = await db.query('SELECT count(*)::int n FROM public."Employees"')
  const results = await db.exec(sql)
  const markers = results.find(r => r.fields.some(f => f.name === 'migration')).rows
  assert.equal(markers.find(m => m.migration === '202611190001_work_stage1').present, label === 'complete chain')
  assert.ok(results.some(r => r.fields.some(f => f.name === 'problems')))
  assert.deepEqual(await catalog(db), before); assert.deepEqual((await db.query('SELECT count(*)::int n FROM public."Employees"')).rows, rows.rows)
  await assert.rejects(db.exec(sql.replace('-- 1. Target and version', 'CREATE TABLE public.x(i int);')), /read-only/)
 })
