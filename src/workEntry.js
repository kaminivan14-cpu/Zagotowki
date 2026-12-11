// РБ-040 / П-12: the standalone Work entry is the path /robota/ on the same origin as the multi-module application
// (shared Supabase session, accounts, departments and roles; no second authentication). It is served by robota/index.html
// (a second Vite entry) and, on hosts that rewrite every path to /index.html, by the main entry too: both run this
// check on the address. The old address keeps the module selector and every module.
export const WORK_PATH = "/robota/";
export const isWorkPath = (pathname) => /^\/robota(\/|$)/.test(pathname || "");
export const isWorkEntry = () => typeof window !== "undefined" && isWorkPath(window.location.pathname);
// /robota/<anything> (e.g. an old module route) is shown as /robota/ — the Work application only; query kept.
export function normalizeWorkPath() {
  if (!isWorkEntry()) return;
  const { pathname, search, hash } = window.location;
  if (pathname !== WORK_PATH) window.history.replaceState(window.history.state, "", `${WORK_PATH}${search}${hash}`);
}
