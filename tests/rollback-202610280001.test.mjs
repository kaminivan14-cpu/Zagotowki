import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { auditDatabase, uid } from './helpers/audit-db.mjs'
import { catalog } from './helpers/catalog.mjs'
import { rollbackStage3 } from './helpers/stage3.mjs'

// 202610280001_shift_functions had no rollback (applied on TEST 2026-11-21 before Plan 2). Catalog-exact on PGlite.
const sql = () => readFile('supabase/rollback/202610280001_rollback.sql', 'utf8')
const compare = async (actualDb, expectedDb, label) => {
 const expected = await catalog(expectedDb), actual = await catalog(actualDb)
 for (const key of Object.keys(expected)) assert.deepEqual(actual[key], expected[key], `${label}: ${key} differs`)
}

test('rollback 202610280001 restores the exact previous catalog', async t => {
 const before = await auditDatabase({ migrations: f => f < '202610280001' }); t.after(() => before.close())
 const after = await auditDatabase({ migrations: f => f < '202610280002' }); t.after(() => after.close())
 await after.exec(await sql())
 await compare(after, before, 'alone')
})

test('TEST order: every Plan 2 rollback newest first, then 202610280001 = the pre-Plan-2 state without it', async t => {
 const expected = await auditDatabase({ migrations: f => f < '202611190001' && !f.startsWith('202610280001') }); t.after(() => expected.close())
 const db = await auditDatabase(); t.after(() => db.close())
 await rollbackStage3(db)
 const dir = 'supabase/rollback/plan2'
 for (const f of (await readdir(dir)).filter(f => /^\d{12}_rollback\.sql$/.test(f)).sort().reverse()) await db.exec(await readFile(`${dir}/${f}`, 'utf8'))
 await db.exec(await sql())
 await compare(db, expected, 'full sequence')
})

test('rollback 202610280001 refuses when shift-function history exists, and archives recorded functions otherwise', async t => {
 const db = await auditDatabase({ migrations: f => f < '202610280002' }); t.after(() => db.close())
 // the shift audit trigger needs an acting employee
 await db.exec(`SET request.jwt.claim.sub='${uid(1)}'`)
 await db.exec(`INSERT INTO public."Work_shifts"(employee_id,employee_name_snapshot,location_id,started_from_module,current_shift_function) VALUES(1,'Synthetic one',1,'orders','sushi')`)
 await db.exec(await sql())
 assert.deepEqual((await db.query('SELECT current_shift_function f FROM app_private.rollback_202610280001_shift_functions')).rows, [{ f: 'sushi' }])
 const blocked = await auditDatabase({ migrations: f => f < '202610280002' }); t.after(() => blocked.close())
 await blocked.exec(`SET request.jwt.claim.sub='${uid(1)}'`)
 const shift = (await blocked.query(`INSERT INTO public."Work_shifts"(employee_id,employee_name_snapshot,location_id,started_from_module) VALUES(1,'Synthetic one',1,'orders') RETURNING id`)).rows[0].id
 await blocked.exec(`INSERT INTO public."Work_shift_events"(work_shift_id,event_type,actor_employee_id,old_values,new_values) VALUES(${shift},'WORK_SHIFT_FUNCTION_CHANGED',1,'{}','{}')`)
 await assert.rejects(blocked.exec(await sql()), /ROLLBACK_BLOCKED/)
})
