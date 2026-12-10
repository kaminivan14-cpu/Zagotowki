import test from 'node:test'
import assert from 'node:assert/strict'
import { blankProcess } from '../src/tasks/admin/labels.js'
import { positionDraft, removeTask, processSteps } from '../src/tasks/processes/model.js'

// Process builder fixes (2026-11-22): a new template is in the current assignment format, and deleting a task from a
// stage removes every reference to it without touching unrelated tasks or stages.
test('a new process template uses the position format (schema 3) and is not converted as legacy', () => {
 const blank = blankProcess()
 assert.equal(blank.schema_version, 3)
 assert.equal(blank.responsible_position, '')
 assert.deepEqual(blank.involved_positions, [])
 assert.equal('responsible_role' in blank, false)
 assert.equal('involved_roles' in blank, false)
 assert.deepEqual(positionDraft(blank), blank, 'positionDraft leaves a schema 3 definition unchanged')
})

test('removing a task cleans dependencies and relative dates across stages and keeps everything else', () => {
 const task = (key, extra = {}) => ({ key, title: key, depends_on: [], relative_to: null, responsible_position: 'Кухар', ...extra })
 const doc = {
  ...blankProcess(),
  stages: [
   { key: 's1', name: 'A', tasks: [task('a1'), task('a2', { depends_on: ['a1'] })] },
   { key: 's2', name: 'B', tasks: [task('b1', { depends_on: ['a1', 'a2'], relative_to: 'a2' }), task('b2', { relative_to: 'a1' })] },
   { key: 's3', name: 'C', tasks: [] },
  ],
 }
 const next = removeTask(doc, 'a2')
 assert.deepEqual(next.stages.map((s) => s.tasks.length), [1, 2, 0])
 assert.deepEqual(processSteps(next).map((t) => t.key), ['a1', 'b1', 'b2'])
 const b1 = next.stages[1].tasks[0], b2 = next.stages[1].tasks[1]
 assert.deepEqual(b1.depends_on, ['a1'])
 assert.equal(b1.relative_to, null)
 assert.equal(b2.relative_to, 'a1', 'references to other tasks stay')
 assert.deepEqual(next.stages.map((s) => s.key), ['s1', 's2', 's3'])
 assert.equal(doc.stages[0].tasks.length, 2, 'the previous definition is not mutated')
 // emptying a stage leaves an empty stage that the editor may then delete
 const empty = removeTask(next, 'a1')
 assert.deepEqual(empty.stages.map((s) => s.tasks.length), [0, 2, 0])
 assert.deepEqual(empty.stages[1].tasks[0].depends_on, [])
})
