import test from 'node:test'
import assert from 'node:assert/strict'
import { canAssignRole, canManageEmployee, validEmployee } from '../src/auth/session.js'

// P-6 in the UI: the controls mirror the database guard (app_private.account_authority); validEmployee is unchanged.
const owner = { id: 1, role: 'owner', active: true }, admin = { id: 2, role: 'administrator', active: true }
const manager = { id: 3, role: 'manager', active: true, location_id: 1 }
test('only an owner may assign the owner or administrator role', () => {
 for (const role of ['owner', 'administrator']) { assert.equal(canAssignRole(owner, role), true); assert.equal(canAssignRole(admin, role), false); assert.equal(canAssignRole(manager, role), false) }
 for (const role of ['director', 'expert', 'specialist', 'manager', 'crafter']) assert.equal(canAssignRole(admin, role), true)
})
test('administrators manage everyone below them; owners manage administrators and other owners; nobody manages self', () => {
 assert.equal(canManageEmployee(admin, { id: 9, role: 'owner' }), false)
 assert.equal(canManageEmployee(admin, { id: 9, role: 'administrator' }), false)
 assert.equal(canManageEmployee(admin, { id: 9, role: 'specialist' }), true)
 assert.equal(canManageEmployee(owner, { id: 9, role: 'administrator' }), true)
 assert.equal(canManageEmployee(owner, { id: 9, role: 'owner' }), true)
 assert.equal(canManageEmployee(owner, { id: 1, role: 'owner' }), false)
 assert.equal(canManageEmployee(manager, { id: 9, role: 'crafter', location_id: 1 }), true)
 assert.equal(canManageEmployee(manager, { id: 9, role: 'administrator', location_id: 1 }), false)
 assert.equal(canManageEmployee({ ...owner, active: false }, { id: 9, role: 'crafter' }), false)
})
test('validEmployee still requires link, activity, a known role and a location for location roles', () => {
 const uid = 'u1', base = { auth_user_id: uid, active: true, archived_at: null }
 assert.equal(validEmployee({ ...base, role: 'crafter', location_id: 1 }, uid), true, 'email-linked production account with a location')
 assert.equal(validEmployee({ ...base, role: 'crafter', location_id: null }, uid), false)
 assert.equal(validEmployee({ ...base, role: 'crafter', location_id: 1 }, 'other'), false)
 assert.equal(validEmployee({ ...base, role: 'crafter', location_id: 1, active: false }, uid), false)
 assert.equal(validEmployee({ ...base, role: 'crafter', location_id: 1, archived_at: '2026-01-01' }, uid), false)
 assert.equal(validEmployee({ ...base, role: 'owner', location_id: null }, uid), true)
 assert.equal(validEmployee({ ...base, role: 'unknown', location_id: 1 }, uid), false)
})
