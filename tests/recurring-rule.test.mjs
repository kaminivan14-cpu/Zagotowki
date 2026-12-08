import test from 'node:test'
import assert from 'node:assert/strict'
import { auditDatabase } from './helpers/audit-db.mjs'
import { occurrences, ruleSummary, applyPreset, presetOf, nextDates, ruleProblem } from '../src/shared/recurringRule.js'

// The editor preview (src/shared/recurringRule.js) and the server engine (app_private.rt_occurrences) must agree.
const rules = []
for (const starts_on of ['2026-01-31', '2026-11-19', '2024-02-29', '2026-12-30'])
 for (const r of [
  { frequency: 'daily' }, { frequency: 'daily', interval: 5 }, { frequency: 'weekly', days_of_week: [1, 2, 3, 4, 5] }, { frequency: 'weekly', interval: 2, days_of_week: [3, 7] },
  { frequency: 'monthly', monthly_mode: 'day', day_of_month: 31 }, { frequency: 'monthly', interval: 3, monthly_mode: 'day', day_of_month: 15 },
  { frequency: 'monthly', monthly_mode: 'weekday', week_of_month: 1, weekday: 1 }, { frequency: 'monthly', monthly_mode: 'weekday', week_of_month: 5, weekday: 2 },
  { frequency: 'monthly', monthly_mode: 'weekday', week_of_month: -1, weekday: 5 }, { frequency: 'yearly', month: 2, day_of_month: 29 }, { frequency: 'yearly', interval: 2, month: 12, day_of_month: 31 },
  { frequency: 'daily', end_type: 'count', count: 4 }, { frequency: 'weekly', days_of_week: [5], end_type: 'until', until: '2027-03-01' }])
  rules.push({ time: '11:00', starts_on, end_type: 'never', interval: 1, ...r })

test('JS preview and SQL engine produce identical occurrence dates', async t => {
 const db = await auditDatabase(); t.after(() => db.close())
 for (const r of rules) {
  const sql = (await db.query(`SELECT d::text FROM app_private.rt_occurrences(app_private.rt_rule_check($1::jsonb),'2029-12-31') ORDER BY d`, [JSON.stringify(r)])).rows.map(x => x.d)
  assert.deepEqual(occurrences(r, '2029-12-31'), sql, JSON.stringify(r))
 }
})

test('summaries, presets and client validation', () => {
 const base = { time: '11:00', starts_on: '2026-11-02', end_type: 'never' }
 assert.equal(ruleSummary(applyPreset(base, 'weekdays')), 'Щодня пн–пт о 11:00')
 assert.equal(ruleSummary({ ...base, frequency: 'monthly', interval: 1, monthly_mode: 'weekday', week_of_month: 1, weekday: 1 }), 'Перший понеділок кожного місяця о 11:00')
 assert.equal(ruleSummary(applyPreset(base, 'quarterly')), 'Щокварталу, 2-го числа о 11:00')
 assert.equal(presetOf(applyPreset(base, 'quarterly')), 'quarterly'); assert.equal(presetOf(applyPreset(base, 'weekdays')), 'weekdays')
 assert.equal(applyPreset(base, 'monthly_weekday').week_of_month, 1)
 assert.deepEqual(nextDates(applyPreset(base, 'weekdays'), '2026-11-06', 3), ['2026-11-06', '2026-11-09', '2026-11-10'])
 assert.equal(ruleProblem({ ...base, frequency: 'weekly', days_of_week: [] }), 'Оберіть хоча б один день тижня.')
 assert.equal(ruleProblem({ ...base, frequency: 'daily', time: '25:00' }), 'Вкажіть час виконання у форматі ГГ:ХХ.')
 assert.equal(ruleProblem({ ...base, frequency: 'daily' }), '')
})
