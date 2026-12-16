import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { creatableRoles, newEmployeePayload, newEmployeeValues, validateNewEmployee, PRODUCTION_ROLES } from '../src/auth/employeeCreate.js'
import { clearSessionListState, endsListSession, readShowClosed, writeShowClosed } from '../src/auth/listState.js'
import * as filters from '../src/tasks/taskFilters.js'

// РБ-028 shared creation form (src/auth/employeeCreate.js) and РБ-017 session state (src/auth/listState.js).
const owner = { id: 1, role: 'owner' }, admin = { id: 2, role: 'administrator' }, manager = { id: 3, role: 'manager', location_id: 7 }
const ok = { name: 'Ola', email: ' ola@example.com ', role: 'crafter', location_id: '7', active: true, position: '' }

test('roles a new employee can get: owner all, administrator no owner/administrator, manager production roles only', () => {
 assert.deepEqual(creatableRoles(owner), ['owner', 'administrator', 'director', 'manager', 'expert', 'specialist', ...PRODUCTION_ROLES])
 assert.deepEqual(creatableRoles(admin), ['director', 'manager', 'expert', 'specialist', ...PRODUCTION_ROLES])
 assert.deepEqual(creatableRoles(manager), ['crafter', 'sushi-master', 'shift-manager', 'su-chef'])
 for (const role of ['specialist', 'director', 'crafter', undefined]) assert.deepEqual(creatableRoles({ role }), [])
 assert.equal(newEmployeeValues(manager, 'crafter').location_id, 7)
 assert.equal(newEmployeeValues(admin, 'specialist').role, 'specialist')
 assert.equal(newEmployeeValues(manager, 'specialist').role, 'crafter', 'a role the actor cannot give falls back to an allowed one')
})

test('client check mirrors the server: e-mail required (not whitespace), valid, location for production roles, own location for managers', () => {
 assert.equal(validateNewEmployee(ok, manager), '')
 for (const email of ['', '   ', '\t', undefined, null]) assert.match(validateNewEmployee({ ...ok, email }, manager), /обов’язкова/)
 for (const email of ['x', 'a@b', 'two words@example.com', `${'x'.repeat(250)}@example.com`]) assert.match(validateNewEmployee({ ...ok, email }, manager), /Перевірте адресу/)
 assert.match(validateNewEmployee({ ...ok, name: '  ' }, manager), /ім’я/)
 assert.match(validateNewEmployee({ ...ok, location_id: '8' }, manager), /своїй локації/)
 assert.match(validateNewEmployee({ ...ok, role: 'specialist' }, manager), /Немає дозволу/)
 assert.match(validateNewEmployee({ ...ok, location_id: '' }, admin), /Оберіть локацію/)
 assert.equal(validateNewEmployee({ ...ok, role: 'specialist', location_id: '' }, admin), '', 'office roles need no location')
})

test('payload: trimmed values; managers never send structure keys and always their own location', () => {
 assert.deepEqual(newEmployeePayload({ ...ok, location_id: '99', department_id: 4, manager_id: 9, production_role: 'cook' }, manager, { structure: true }),
  { id: null, name: 'Ola', email: 'ola@example.com', role: 'crafter', active: true, location_id: 7, position: null })
 assert.deepEqual(newEmployeePayload({ ...ok, position: ' Chef ', department_id: 4, manager_id: 9 }, admin, { structure: true }),
  { id: null, name: 'Ola', email: 'ola@example.com', role: 'crafter', active: true, location_id: 7, position: 'Chef', department_id: 4, production_role: null, manager_id: 9 })
 assert.ok(!('department_id' in newEmployeePayload(ok, admin)), 'the production screen sends no structure keys')
})

test('one creation workflow in the code: only the Work admin panel creates; «Pracownicy» edits only', async () => {
 const screen = await readFile('src/auth/EmployeesScreen.jsx', 'utf8')
 assert.match(screen, /p_employee_id: form\.id,/)
 assert.ok(!/EmployeeCreateForm|admin_employee_save|Dodaj pracownika<|p_employee_id: form\.id \|\| null/.test(screen), 'no creation entry in the production screen')
 const admin = await readFile('src/tasks/admin/AdminScreen.jsx', 'utf8')
 assert.equal((admin.match(/<EmployeeCreateForm/g) || []).length, 2, 'full form + manager mode, both in the admin panel')
 assert.ok(!/id: edit\.id \|\| null/.test(admin), 'the Work edit dialog no longer creates')
 const grep = async pattern => (await import('node:child_process')).execFileSync('grep', ['-rlE', pattern, 'src']).toString().trim().split('\n').sort()
 assert.deepEqual(await grep('<EmployeeCreateForm'), ['src/tasks/admin/AdminScreen.jsx'], 'the form is rendered only by the Work admin panel')
 assert.deepEqual(await grep('run\\("admin_employee_save"|p_action: "admin_employee_save"'), ['src/tasks/admin/AdminScreen.jsx'], 'only the admin panel sends the command')
 const nav = await import('../src/tasks/shell/navigation.js')
 assert.equal(nav.resolveScreen('settings', ['tasks.access', 'employees.manage']), 'settings', 'manager reaches the admin panel')
 assert.equal(nav.resolveScreen('settings', ['tasks.access']), 'active_sprint', 'other Work users do not (Stage 4: they land on «Активний спринт»)')
})

test('РБ-017 session list state: cleared on sign-out and account change, kept on reload / refresh of the same account', () => {
 assert.equal(endsListSession('u1', null), true, 'sign-out')
 assert.equal(endsListSession(undefined, undefined), true, 'no session at all')
 assert.equal(endsListSession('u1', 'u2'), true, 'another account')
 assert.equal(endsListSession(undefined, 'u1'), false, 'initial session after a reload')
 assert.equal(endsListSession('u1', 'u1'), false, 'token refresh / same account')
 const store = new Map(), storage = { get length() { return store.size }, key: i => [...store.keys()][i], getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) }
 writeShowClosed(5, true, storage); writeShowClosed(6, true, storage); storage.setItem('tasks-list-prefs:5', '{}'); storage.setItem('other', 'x')
 assert.equal(readShowClosed(5, storage), true)
 clearSessionListState(storage)
 assert.equal(readShowClosed(5, storage), false); assert.equal(readShowClosed(6, storage), false)
 assert.deepEqual([...store.keys()].sort(), ['other', 'tasks-list-prefs:5'])
 // the Work screens keep importing the same functions from taskFilters
 assert.equal(filters.readShowClosed, readShowClosed); assert.equal(filters.clearSessionListState, clearSessionListState)
})
