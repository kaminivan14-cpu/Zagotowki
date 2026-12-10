import test from 'node:test'
import assert from 'node:assert/strict'
import { countLabel } from '../src/i18n/runtime.js'

// List footer «Показано рядки 1–10 з 44 · 45 завдань» (owner decision 2026-11-24): the task count uses the noun form of
// the current language (Intl plural categories).
const forms = {
 uk: { one: 'завдання', few: 'завдання', many: 'завдань', other: 'завдання' },
 pl: { one: 'zadanie', few: 'zadania', many: 'zadań', other: 'zadania' },
}
test('task count noun forms: Ukrainian and Polish', () => {
 const uk = n => countLabel(n, forms, 'uk'), pl = n => countLabel(n, forms, 'pl')
 assert.deepEqual([0, 1, 2, 4, 5, 11, 12, 14, 21, 22, 25, 45, 101, 111].map(uk),
  ['0 завдань', '1 завдання', '2 завдання', '4 завдання', '5 завдань', '11 завдань', '12 завдань', '14 завдань', '21 завдання', '22 завдання', '25 завдань', '45 завдань', '101 завдання', '111 завдань'])
 assert.deepEqual([0, 1, 2, 4, 5, 11, 12, 14, 21, 22, 25, 45, 101, 112].map(pl),
  ['0 zadań', '1 zadanie', '2 zadania', '4 zadania', '5 zadań', '11 zadań', '12 zadań', '14 zadań', '21 zadań', '22 zadania', '25 zadań', '45 zadań', '101 zadań', '112 zadań'])
 assert.equal(countLabel(3, { uk: forms.uk }, 'de'), '3 завдання') // unknown language falls back to Ukrainian forms
})
