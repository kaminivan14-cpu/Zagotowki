import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'

// Production 2026-12-12 (owner's DevTools + edge logs): every ~59 min, with two tabs of the app open (e.g. «/» and
// «/robota/»), both tabs refreshed the access token at the same moment. The tab whose refresh finished last saw the other
// tab's rotated session in storage, discarded its own result (auth-js commit guard) and — in @supabase/auth-js 2.116 —
// `getSession()` then answered `session: null`. Every RPC in flight went out with the publishable key as the bearer
// (role anon → 401 / 42501 «permission denied for function worktime_current») and the page showed
// «Не вдалося підтвердити дію». Fixed upstream (2.120: a discarded refresh falls back to the valid stored session).
// Two clients sharing one storage = two tabs of one browser profile.

const URL = 'https://race.supabase.test', KEY = 'sb_publishable_race_test_key'
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
const now = () => Math.floor(Date.now() / 1000)
const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'race@example.test', app_metadata: {}, user_metadata: {} }
const session = (n, ttl) => ({
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, role: 'authenticated', aud: 'authenticated', exp: now() + ttl, session_id: 's1', n })}.sig`,
  refresh_token: `rt-${n}`, token_type: 'bearer', expires_in: ttl, expires_at: now() + ttl, user,
})

function harness() {
  const store = new Map(), calls = { token: 0, bearers: [] }
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v), removeItem: k => void store.delete(k) }
  const fetch = async (input, init = {}) => {
    const url = new globalThis.URL(typeof input === 'string' ? input : input.url)
    const headers = new Headers(init.headers || (typeof input === 'string' ? undefined : input.headers))
    if (url.pathname === '/auth/v1/token') {
      const n = ++calls.token
      // the first tab's refresh is slower, so the second tab commits its rotated session first
      await new Promise(r => setTimeout(r, n === 1 ? 80 : 10))
      return new Response(JSON.stringify(session(100 + n, 3600)), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      calls.bearers.push(headers.get('authorization'))
      return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })
    }
    return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } })
  }
  const tab = () => createClient(URL, KEY, { auth: { storage, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch } })
  return { store, storage, calls, tab }
}

test('two tabs refreshing at once never send an RPC without the user session (no anon bearer)', async () => {
  const h = harness()
  const a = h.tab(), b = h.tab()
  h.storage.setItem('sb-race-auth-token', JSON.stringify(session(1, 3600)))
  await Promise.all([a.auth.getSession(), b.auth.getSession()]) // both tabs initialised with a valid session
  // the access token is now inside the 90 s refresh margin (still valid) — both tabs refresh on their next request
  h.storage.setItem('sb-race-auth-token', JSON.stringify(session(1, 30)))
  const results = await Promise.all([a.rpc('worktime_current'), b.rpc('worktime_current')])
  assert.equal(h.calls.token, 2, 'both tabs refreshed concurrently (the race from the Production logs)')
  for (const r of results) assert.equal(r.error, null)
  assert.equal(h.calls.bearers.length, 2)
  for (const bearer of h.calls.bearers) {
    assert.notEqual(bearer, `Bearer ${KEY}`, 'an RPC went out with the publishable key (role anon) instead of the user token')
    assert.match(bearer, /^Bearer [\w-]+\.[\w-]+\.sig$/)
  }
  // both tabs end on the session that is in storage
  const stored = JSON.parse(h.storage.getItem('sb-race-auth-token'))
  assert.ok(stored.refresh_token.startsWith('rt-10'))
})
