import test from 'node:test'
import assert from 'node:assert/strict'
import { createPrefsSync, pendingKey, keepUnconfirmed } from '../src/tasks/prefsSync.js'
import { bulkSummary } from '../src/tasks/bulk.js'

// Stage 5 QA fixes, client logic: D2 (prefsSync — prompt, ordered, reload-proof preference writes) and D1 / D3 (bulk
// summary with changed / unchanged / skipped). The server rule of 202612280002 is modelled in `server()` (the SQL itself is
// tested in stage5-qa-fixes-server.test.mjs).
function server() {
 const rows = {}
 return {
  rows,
  pages: () => Object.fromEntries(Object.entries(rows).map(([p, r]) => [p, { data: { ...r.data }, write_order: { ...r.write_order } }])),
  apply({ page, patch, reset, writer, seq }) {
   const row = (rows[page] ||= { data: {}, write_order: {} })
   const r = row.write_order._reset
   if (reset) {
    if (r && r.w === writer && r.s > seq) return { data: { ...row.data }, write_order: { ...row.write_order }, ignored: ['_reset'] }
    row.data = {}; row.write_order = { _reset: { w: writer, s: seq } }
    return { data: {}, write_order: { ...row.write_order }, reset: true }
   }
   const ignored = []
   for (const [k, v] of Object.entries(patch)) {
    const o = row.write_order[k]
    if ((o && o.w === writer && o.s > seq) || (r && r.w === writer && r.s > seq)) { ignored.push(k); continue }
    row.data[k] = v; row.write_order[k] = { w: writer, s: seq }
   }
   return { data: { ...row.data }, write_order: { ...row.write_order }, ignored }
  },
 }
}
function memory() {
 const m = new Map()
 return { m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}
// a transport whose answers the test releases one by one (requests stay open like on a slow network)
function transport(srv) {
 const calls = []
 const send = a => new Promise((resolve, reject) => calls.push({ a, resolve: () => resolve(srv.apply(a)), reject }))
 return { calls, send, answer: async (i = 0) => { calls[i].resolve(); await new Promise(r => setTimeout(r, 0)) } }
}
const tick = () => new Promise(r => setTimeout(r, 0))
const W1 = 'wAAAAAAAAAAAAAAAA', W2 = 'wBBBBBBBBBBBBBBBB'

test('D2: Week → Month → reload before any answer — the keepalive carries «Місяць» with a newer number; the server keeps «Місяць» in either order', async () => {
 for (const order of ['keepalive first', 'open request first']) {
  const srv = server(), net = transport(srv), storage = memory(), beacons = []
  const a = createPrefsSync({ employeeId: 14, scope: 'ssheqxdgsmndiutthxvd', writer: W1, storage, send: net.send, sendKeepalive: x => (beacons.push(x), true) })
  a.load({})
  a.save('active_sprint', { period: 'week' }); await tick()
  a.save('active_sprint', { period: 'month' }); await tick()
  assert.equal(net.calls.length, 1, 'one request at a time')
  a.flushAll() // pagehide (F5 within 400 ms)
  assert.deepEqual(beacons, [{ page: 'active_sprint', patch: { period: 'month' }, reset: false, writer: W1, seq: 2 }], 'the older value is left out')
  if (order === 'keepalive first') { srv.apply(beacons[0]); await net.answer(0) } else { await net.answer(0); srv.apply(beacons[0]) }
  assert.equal(srv.rows.active_sprint.data.period, 'month', order)
  // an independent session (new page load, other writer) starts from the server value and re-sends nothing
  const net2 = transport(srv)
  const b = createPrefsSync({ employeeId: 14, scope: 'ssheqxdgsmndiutthxvd', writer: W2, storage, send: net2.send })
  assert.equal(b.load(srv.pages()).active_sprint.period, 'month')
  await tick()
  assert.equal(net2.calls.length, 0, `${order}: already stored, nothing to re-send`)
  assert.equal(storage.getItem(pendingKey('ssheqxdgsmndiutthxvd', 14, 'active_sprint')), null, 'the pending record is cleared')
 }
})

test('D2: the keepalive was lost — the next page load starts with the unconfirmed change and re-sends it under its original number', async () => {
 const srv = server(), net = transport(srv), storage = memory()
 const a = createPrefsSync({ employeeId: 14, scope: 'uat', writer: W1, storage, send: net.send, sendKeepalive: () => false })
 a.load({})
 a.save('active_sprint', { period: 'week' }); a.save('active_sprint', { period: 'month', layout: 'board' }); await tick()
 a.flushAll(); a.dispose() // the page is gone; neither request reached the server
 const net2 = transport(srv)
 const b = createPrefsSync({ employeeId: 14, scope: 'uat', writer: W2, storage, send: net2.send })
 assert.deepEqual(b.load({}).active_sprint, { period: 'month', layout: 'board' })
 await tick()
 assert.equal(net2.calls.length, 1)
 assert.deepEqual([net2.calls[0].a.writer, net2.calls[0].a.patch], [W1, { period: 'month', layout: 'board' }])
 await net2.answer(0)
 assert.deepEqual(srv.rows.active_sprint.data, { period: 'month', layout: 'board' })
 assert.equal(storage.getItem(pendingKey('uat', 14, 'active_sprint')), null)
})

test('D2: somebody else changed the key after the unconfirmed change — the newer choice wins, nothing is re-sent', async () => {
 const srv = server(), net = transport(srv), storage = memory()
 const a = createPrefsSync({ employeeId: 14, scope: 'uat', writer: W1, storage, send: net.send })
 a.load({})
 a.save('planning', { sort: 'title' }); await tick(); a.dispose() // never answered
 srv.apply({ page: 'planning', patch: { sort: 'priority' }, writer: 'wOTHERDEVICE0000', seq: 1 })
 assert.equal(keepUnconfirmed({ writer: W1, seq: 1, base: { sort: null } }, 'sort', { w: 'wOTHERDEVICE0000', s: 1 }), false)
 const net2 = transport(srv)
 const b = createPrefsSync({ employeeId: 14, scope: 'uat', writer: W2, storage, send: net2.send })
 assert.equal(b.load(srv.pages()).planning.sort, 'priority'); await tick()
 assert.equal(net2.calls.length, 0)
})

test('D2: only an older write of the same page load reached the server — the newer unconfirmed one is sent again', async () => {
 const srv = server(), net = transport(srv), storage = memory()
 const a = createPrefsSync({ employeeId: 14, scope: 'uat', writer: W1, storage, send: net.send, sendKeepalive: () => false })
 a.load({})
 a.save('active_sprint', { period: 'week' }); await tick(); a.save('active_sprint', { period: 'month' })
 srv.apply(net.calls[0].a); a.dispose() // «week» (seq 1) arrived, the page was reloaded before its answer and before «month»
 const net2 = transport(srv)
 const b = createPrefsSync({ employeeId: 14, scope: 'uat', writer: W2, storage, send: net2.send })
 assert.equal(b.load(srv.pages()).active_sprint.period, 'month'); await tick()
 assert.deepEqual([net2.calls.length, net2.calls[0].a.patch, net2.calls[0].a.seq], [1, { period: 'month' }, 2])
 await net2.answer(0)
 assert.equal(srv.rows.active_sprint.data.period, 'month')
})

test('D2: rapid changes — one request at a time, later changes go next merged, a slow answer never overtakes a newer choice', async () => {
 const srv = server(), net = transport(srv), statuses = []
 const a = createPrefsSync({ employeeId: 9, writer: W1, send: net.send, onStatus: (p, s) => statuses.push(s) })
 a.load({})
 for (const v of ['week', 'month', 'week', 'month']) a.save('active_sprint', { period: v })
 a.save('active_sprint', { summary: true }); await tick()
 assert.equal(net.calls.length, 1)
 await net.answer(0)
 assert.equal(net.calls.length, 2, 'the rest goes after the answer, as one request')
 assert.deepEqual(net.calls[1].a.patch, { period: 'month', summary: true })
 assert.ok(net.calls[1].a.seq > net.calls[0].a.seq)
 await net.answer(1)
 assert.deepEqual(srv.rows.active_sprint.data, { period: 'month', summary: true })
 assert.equal(statuses.at(-1), undefined, 'saved')
 assert.deepEqual(a.pending('active_sprint'), [])
})

test('D2: a failed request says so, stays pending (also across a reload) and is sent by the retry', async () => {
 const srv = server(), storage = memory(), statuses = []
 let fail = true
 const send = async x => { if (fail) throw Object.assign(new Error('Failed to fetch'), { code: '' }); return srv.apply(x) }
 const a = createPrefsSync({ employeeId: 9, scope: 'uat', writer: W1, storage, send, onStatus: (p, s) => statuses.push(s) })
 a.load({})
 a.save('team', { sort: 'overdue' }); await tick(); await tick()
 assert.equal(statuses.at(-1), 'error')
 assert.ok(storage.getItem(pendingKey('uat', 9, 'team')), 'kept for the next attempt')
 assert.equal(srv.rows.team, undefined)
 fail = false; a.retry('team'); await tick(); await tick()
 assert.equal(statuses.at(-1), undefined)
 assert.deepEqual(srv.rows.team.data, { sort: 'overdue' })
 assert.equal(storage.getItem(pendingKey('uat', 9, 'team')), null)
})

test('D2: reset drops what is waiting and goes in order; pages, people and environments are independent; sign-out waits', async () => {
 const srv = server(), net = transport(srv), storage = memory()
 const a = createPrefsSync({ employeeId: 9, scope: 'uat', writer: W1, storage, send: net.send })
 a.load({})
 a.save('planning', { sort: 'title' }); a.save('team', { sort: 'name' }); await tick()
 a.save('planning', { summary: true })
 const done = a.reset('planning')
 assert.deepEqual(a.pending('planning').map(e => e.reset ? 'reset' : Object.keys(e.patch).join()), ['sort', 'reset'], 'the waiting summary is dropped')
 const idle = a.whenIdle(1000)
 await net.answer(0) // planning sort
 const reset = net.calls.find(c => c.a.reset)
 assert.ok(reset, 'the reset follows the open request'); reset.resolve(); assert.equal(await done, true)
 assert.deepEqual(srv.rows.planning.data, {})
 assert.deepEqual(net.calls.find(c => c.a.page === 'team').a.patch, { sort: 'name' }, 'the other page is untouched')
 net.calls.find(c => c.a.page === 'team').resolve()
 await idle
 assert.deepEqual(srv.rows.team.data, { sort: 'name' })
 assert.notEqual(pendingKey('uat', 9, 'planning'), pendingKey('uat', 10, 'planning'))
 assert.notEqual(pendingKey('uat', 9, 'planning'), pendingKey('ssheqxdgsmndiutthxvd', 9, 'planning'))
 // a record of another person or environment is never loaded
 storage.setItem(pendingKey('uat', 10, 'planning'), JSON.stringify({ at: Date.now(), entries: [{ writer: W1, seq: 9, patch: { sort: 'title' }, base: {} }] }))
 const other = createPrefsSync({ employeeId: 9, scope: 'ssheqxdgsmndiutthxvd', writer: W2, storage, send: net.send })
 assert.deepEqual(other.load({}), {})
})

// ---- D1 / D3 ------------------------------------------------------------------------------------------------------
const task = (id, title = `Завдання ${id}`) => ({ id, title })
test('D1 / D3: the bulk summary counts changed, unchanged and skipped separately and always adds up to the selection', () => {
 const ok = (id, unchanged = false) => ({ task: task(id), ok: true, unchanged })
 const no = (id, reason) => ({ task: task(id), ok: false, reason })
 assert.equal(bulkSummary([ok(1), ok(2)]).text, 'Змінено 2 з 2.')
 assert.equal(bulkSummary([1, 2, 3, 4, 5].map(i => ok(i))).text, 'Змінено 5 з 5.')
 const partial = bulkSummary([ok(1), ok(2), ok(3), ok(4), no(111, 'є незавершені підзавдання')])
 assert.equal(partial.text, 'Змінено 4 з 5. Пропущено: 1.')
 assert.deepEqual(partial.skipped, [{ id: 111, title: 'Завдання 111', reason: 'є незавершені підзавдання' }])
 assert.equal(bulkSummary([no(1, 'Немає дозволу'), no(2, 'Немає дозволу')]).text, 'Змінено 0 з 2. Пропущено: 2.')
 const mixed = bulkSummary([ok(1), ok(2, true), no(3, 'Немає дозволу')])
 assert.equal(mixed.text, 'Змінено 1 з 3. Без змін: 1. Пропущено: 1.')
 assert.equal(mixed.changed + mixed.unchanged + mixed.skipped.length, mixed.total)
 assert.deepEqual(mixed.same, [{ id: 2, title: 'Завдання 2' }])
 assert.equal(bulkSummary([ok(1, true), ok(2, true)]).text, 'Змінено 0 з 2. Без змін: 2.')
})
