// QA fix D2 (РБ-076): reliable server writes of the list preferences (pure logic, unit-tested; the React hook is
// viewPrefs.js). Before, a change waited 400 ms and was lost when the page was reloaded or closed in that time.
//  * Every change is sent at once; per page one request at a time, in order (an answer can never overtake a newer
//    choice). Changes made while a request is open wait in the page's outbox and go next, merged.
//  * Every write names this page load (`writer`) and a growing sequence number; the server ignores, per key, a write
//    of the same writer older than the one it stored (202612280002) — the keepalive request sent on pagehide may reach
//    the server before or after the open one, the newer value wins either way.
//  * Until the server confirms it, the outbox is kept in this browser per environment (project), employee and page
//    (only view settings: filters, sort, columns — never credentials). When the page is opened again, every key that is
//    still unconfirmed is sent again — unless the server shows it was already stored (same writer, same or newer
//    sequence) or somebody else wrote that key since (another tab / device wins).
//  * Failures are reported (status "error"), the change stays in the outbox until a retry or the next save succeeds.
export const PREF_PAGES = ["active_sprint", "planning", "recurring", "team", "sprint_history", "trash"];
const MAX_AGE = 7 * 24 * 3600 * 1000;
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
export const pendingKey = (scope, employeeId, page) => `zag:prefs-pending:v1:${scope}:${employeeId}:${page}`;
export function newWriter() {
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  return "w" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}
// recovery rule for one key of an unconfirmed entry, given the server's write order of that key now
export function keepUnconfirmed(entry, key, current) {
  // stored by the same page load: this change itself (or a newer one) → done; only an older one of ours → send again
  if (current && current.w === entry.writer) return Number(current.s) < entry.seq;
  return same(current, entry.base?.[key] ?? null); // nobody wrote it since the change was made
}
export function createPrefsSync({ employeeId, scope = "default", send, sendKeepalive = () => false, storage = null, writer = newWriter(), now = () => Date.now(), onStatus = () => {}, onData = () => {} }) {
  let seq = 0,
    disposed = false;
  const pages = new Map();
  const page = (p) => {
    if (!pages.has(p)) pages.set(p, { outbox: [], known: {}, running: false, idle: [] });
    return pages.get(p);
  };
  const persist = (p) => {
    if (!storage) return;
    const entries = page(p).outbox.filter((e) => !e.reset && Object.keys(e.patch).length).map(({ writer: w, seq: s, patch, base }) => ({ writer: w, seq: s, patch, base }));
    try {
      if (entries.length) storage.setItem(pendingKey(scope, employeeId, p), JSON.stringify({ at: now(), entries }));
      else storage.removeItem(pendingKey(scope, employeeId, p));
    } catch {
      // storage full / blocked: the request itself is still sent
    }
  };
  const settle = (p) => {
    const s = page(p);
    if (!s.outbox.length && !s.running) for (const resolve of s.idle.splice(0)) resolve();
  };
  async function pump(p) {
    const s = page(p);
    if (s.running || disposed) return;
    s.running = true;
    try {
      while (s.outbox.length && !disposed) {
        const e = s.outbox[0];
        e.sending = true;
        onStatus(p, "saving");
        let answer;
        try {
          answer = await send({ page: p, patch: e.reset ? {} : e.patch, reset: Boolean(e.reset), writer: e.writer, seq: e.seq });
        } catch (error) {
          e.sending = false;
          onStatus(p, "error", error);
          e.done?.(false);
          if (e.reset) s.outbox.shift();
          persist(p);
          return;
        }
        s.outbox.shift();
        if (answer && typeof answer === "object") {
          if (answer.write_order) s.known = answer.write_order;
          if (answer.data) onData(p, answer.data);
        }
        e.done?.(true);
        persist(p);
      }
      onStatus(p, undefined);
    } finally {
      s.running = false;
      settle(p);
    }
  }
  const api = {
    writer,
    // the server read → the pages to start from (with every still-unconfirmed change of this browser applied)
    load(serverPages = {}) {
      const out = {};
      for (const [p, v] of Object.entries(serverPages || {})) {
        out[p] = v?.data || {};
        page(p).known = v?.write_order || {};
      }
      if (!storage) return out;
      for (const p of PREF_PAGES) {
        let rec = null;
        try {
          rec = JSON.parse(storage.getItem(pendingKey(scope, employeeId, p)) || "null");
        } catch {
          rec = null;
        }
        if (!rec || !Array.isArray(rec.entries)) continue;
        if (!(now() - Number(rec.at) < MAX_AGE)) {
          try {
            storage.removeItem(pendingKey(scope, employeeId, p));
          } catch {
            /* ignore */
          }
          continue;
        }
        const current = serverPages?.[p]?.write_order || {};
        const reset = current._reset;
        const kept = [];
        for (const e of rec.entries) {
          if (!e || typeof e.writer !== "string" || !Number.isSafeInteger(e.seq) || !e.patch || typeof e.patch !== "object") continue;
          // a reset by somebody else after the change: the page was deliberately cleared, nothing to restore
          if (reset && !(reset.w === e.writer) && !same(reset, e.base?._reset ?? null)) continue;
          const patch = Object.fromEntries(Object.entries(e.patch).filter(([k]) => keepUnconfirmed(e, k, current[k] ?? null)));
          if (Object.keys(patch).length) kept.push({ writer: e.writer, seq: e.seq, patch, base: e.base || {} });
        }
        // a key a newer entry also carries is sent only with the newer value
        const later = new Set();
        for (let i = kept.length - 1; i >= 0; i--) {
          const keys = Object.keys(kept[i].patch);
          for (const k of keys) if (later.has(k)) delete kept[i].patch[k];
          keys.forEach((k) => later.add(k));
        }
        for (let i = kept.length - 1; i >= 0; i--) if (!Object.keys(kept[i].patch).length) kept.splice(i, 1);
        page(p).outbox.push(...kept);
        if (kept.length) {
          out[p] = Object.assign({}, out[p] || {}, ...kept.map((e) => e.patch));
          persist(p);
          void pump(p);
        } else persist(p);
      }
      return out;
    },
    save(p, patch) {
      if (disposed || !patch || !Object.keys(patch).length) return;
      const s = page(p);
      seq += 1;
      const last = s.outbox[s.outbox.length - 1];
      const base = Object.fromEntries(Object.keys(patch).map((k) => [k, s.known[k] ?? null]));
      if (s.known._reset) base._reset = s.known._reset;
      // a newer value of a key replaces the same key still waiting in an older entry (never sent twice)
      for (const e of s.outbox) if (!e.sending && !e.reset) for (const k of Object.keys(patch)) delete e.patch[k];
      if (last && !last.sending && !last.reset && last.writer === writer) {
        last.patch = { ...last.patch, ...patch };
        last.seq = seq;
        last.base = { ...base, ...last.base };
      } else s.outbox.push({ writer, seq, patch: { ...patch }, base });
      s.outbox = s.outbox.filter((e) => e.sending || e.reset || Object.keys(e.patch).length);
      persist(p);
      void pump(p);
    },
    // «Скинути до стандартних»: everything still waiting for this page is dropped, the reset goes in order
    reset(p) {
      const s = page(p);
      s.outbox = s.outbox.filter((e) => e.sending);
      seq += 1;
      const done = new Promise((resolve) => s.outbox.push({ writer, seq, reset: true, patch: {}, base: {}, done: resolve }));
      persist(p);
      void pump(p);
      return done;
    },
    retry(p) {
      void pump(p);
    },
    pending(p) {
      return page(p).outbox.map((e) => ({ writer: e.writer, seq: e.seq, patch: { ...e.patch }, reset: Boolean(e.reset), sending: Boolean(e.sending) }));
    },
    // the page is being hidden / reloaded / closed: everything not confirmed goes out now with keepalive (newer
    // entries first win per key; keys a newer entry also carries are left out of the older ones)
    flushAll() {
      for (const [p, s] of pages) {
        const later = new Set();
        const sends = [];
        for (let i = s.outbox.length - 1; i >= 0; i--) {
          const e = s.outbox[i];
          if (e.reset) {
            sends.unshift({ page: p, patch: {}, reset: true, writer: e.writer, seq: e.seq });
            break; // older changes were dropped by the reset
          }
          const patch = Object.fromEntries(Object.entries(e.patch).filter(([k]) => !later.has(k)));
          Object.keys(e.patch).forEach((k) => later.add(k));
          if (Object.keys(patch).length) sends.unshift({ page: p, patch, reset: false, writer: e.writer, seq: e.seq });
        }
        for (const a of sends) sendKeepalive(a);
      }
    },
    // sign-out: wait (at most `ms`) until every page's outbox is confirmed
    whenIdle(ms = 3000) {
      const waits = [...pages.keys()].map(
        (p) =>
          new Promise((resolve) => {
            page(p).idle.push(resolve);
            settle(p);
          }),
      );
      return Promise.race([Promise.all(waits), new Promise((resolve) => setTimeout(resolve, ms))]);
    },
    dispose() {
      disposed = true;
    },
  };
  return api;
}
