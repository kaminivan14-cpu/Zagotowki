import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { read, sendKeepalive, trackSession, environmentScope } from "./client";
import { readPref, writePref, prefKey } from "./sprints";
import { createPrefsSync } from "./prefsSync";
// РБ-076 (У-062): the personal list preferences of the signed-in employee, kept on the server per page
// (tasks_view_preferences / tasks_view_preferences_save). TasksApp loads them once before the list pages render, so a page
// starts from the saved view instead of the defaults (no list query with startup values first). Saves are patches of the
// changed top-level keys (the server merges keys, so two devices that change different things never overwrite each
// other). QA fix D2: a change is sent at once and in order, survives a reload / close (keepalive + pending outbox,
// prefsSync.js) and a write overtaken by a newer one of the same tab is ignored by the server (202612280002). A failed
// save keeps the view on screen and says that it is not saved (status 'error', retry).
// A server without these functions (before 202612240007) falls back to this browser (localStorage), as before.
const ViewPrefsContext = createContext(null);
export const ViewPrefsProvider = ViewPrefsContext.Provider;
const localKey = (employeeId, page) => prefKey(employeeId, `prefs:${page}`);
const missingFunction = (e) => e?.code === "PGRST202" || /tasks_view_preferences/.test(String(e?.message || "")) && /not find|does not exist/i.test(String(e?.message || ""));
const browserStorage = () => {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
};
export function useViewPrefsStore(employeeId) {
  const [state, setState] = useState({ status: "loading", mode: "server", pages: {} }),
    [saving, setSaving] = useState({});
  const mode = useRef("server"),
    sync = useRef(null);
  useEffect(() => {
    let alive = true;
    trackSession();
    // the server answers of 202612280002 carry the write order; an older server (no p_writer) gets the plain call
    let legacy = false;
    const args = (a) => (legacy ? { p_page: a.page, p_patch: a.patch, p_reset: a.reset } : { p_page: a.page, p_patch: a.patch, p_reset: a.reset, p_writer: a.writer, p_seq: a.seq });
    const s = createPrefsSync({
      employeeId,
      scope: environmentScope(),
      storage: browserStorage(),
      send: async (a) => {
        try {
          return await read("tasks_view_preferences_save", args(a));
        } catch (e) {
          if (!legacy && e?.code === "PGRST202") {
            legacy = true;
            return read("tasks_view_preferences_save", args(a));
          }
          throw e;
        }
      },
      sendKeepalive: (a) => sendKeepalive("tasks_view_preferences_save", args(a)),
      onStatus: (page, status) => alive && setSaving((x) => ({ ...x, [page]: status })),
      onData: (page, data) => alive && setState((st) => ({ ...st, pages: { ...st.pages, [page]: data } })),
    });
    sync.current = s;
    read("tasks_view_preferences")
      .then((r) => {
        if (!alive) return;
        if (!r || typeof r !== "object" || !r.pages) {
          // no answer to work with (an older server or a test double): this browser keeps the view
          mode.current = "local";
          setState({ status: "ready", mode: "local", pages: {} });
          return;
        }
        mode.current = "server";
        setState({ status: "ready", mode: "server", pages: s.load(r.pages) });
      })
      .catch((e) => {
        if (!alive) return;
        mode.current = missingFunction(e) ? "local" : "server";
        // a failed read never blocks the pages: they start from the defaults; later saves still go to the server
        setState({ status: "ready", mode: mode.current, pages: {}, loadError: mode.current === "server" });
      });
    // reload / close / tab hidden: whatever is not confirmed goes out with keepalive now
    const flush = () => mode.current === "server" && s.flushAll();
    const hidden = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      alive = false;
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hidden);
      flush();
      s.dispose();
    };
  }, [employeeId]);
  const save = useCallback(
    (page, patch) => {
      if (!patch || !Object.keys(patch).length) return;
      if (mode.current === "local") {
        const next = { ...(readPref(localKey(employeeId, page), {}) || {}), ...patch };
        writePref(localKey(employeeId, page), next);
        setState((st) => ({ ...st, pages: { ...st.pages, [page]: next } }));
        return;
      }
      sync.current?.save(page, patch);
    },
    [employeeId],
  );
  const reset = useCallback(
    async (page) => {
      if (mode.current === "local") {
        writePref(localKey(employeeId, page), {});
        setState((st) => ({ ...st, pages: { ...st.pages, [page]: {} } }));
        return true;
      }
      const ok = Boolean(await sync.current?.reset(page));
      if (ok) setState((st) => ({ ...st, pages: { ...st.pages, [page]: {} } }));
      return ok;
    },
    [employeeId],
  );
  const retry = useCallback((page) => sync.current?.retry(page), []);
  // sign-out: wait briefly until every change is confirmed (the session is still valid)
  const whenIdle = useCallback((ms) => (mode.current === "server" && sync.current ? sync.current.whenIdle(ms) : Promise.resolve()), []);
  const localData = (page) => (mode.current === "local" ? readPref(localKey(employeeId, page), {}) || {} : null);
  return { ...state, saving, save, reset, retry, whenIdle, localData };
}
// one page: the saved data at the time the page opens, save(patch), reset(), the save state
export function usePagePrefs(page) {
  const store = useContext(ViewPrefsContext);
  const [initial] = useState(() => (store ? store.localData(page) || store.pages[page] || {} : {}));
  if (!store) return { ready: true, initial, save: () => {}, reset: async () => true, status: undefined, retry: () => {}, mode: "none" };
  return {
    ready: store.status !== "loading",
    initial,
    save: (patch) => store.save(page, patch),
    reset: () => store.reset(page),
    status: store.saving[page],
    retry: () => store.retry(page),
    mode: store.mode,
  };
}
