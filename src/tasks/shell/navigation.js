// Primary sections of the Work module. Stage 4 РБ-048 / У-042 (changes РБ-041 / У-035): the sidebar is «Створити
// завдання» (button), «Активний спринт», «Планування завдань» (the former «Завдання»), «Періодичні завдання», «Процеси».
// «Кошик» stays in the account menu only (owner decision 2026-12-10, confirmed for Stage 4 on 2026-12-16). The start page
// is «Активний спринт» (У-053).
// «Історія спринтів» is a view reached from the planning page (and ?view=sprint_history), not a sidebar item.
// Old addresses keep working: ?view=tasks is «Планування завдань»; the retired «Планування» page resolves there too,
// the retired «Робота» page to «Активний спринт». Reports and Schedule stay hidden (У-006).
export const sections = [
  { id: "active_sprint", label: "Активний спринт", icon: "flag" },
  { id: "tasks", label: "Планування завдань", icon: "tasks" },
  // РБ-023: recurring templates live in their own section next to Processes and Tasks.
  { id: "recurring", label: "Періодичні завдання", icon: "repeat" },
  { id: "processes", label: "Процеси", icon: "processes", capability: "processes.read" },
  // Stage 5 (РБ-079 / П-33): «Команда» only for whom the server grants it (tasks_context.team_access: all / subordinates)
  { id: "team", label: "Команда", icon: "users", team: true },
];
export const HOME = "active_sprint";
// retired screens and where their old links lead now
export const screenAliases = { planning: "tasks", work: "active_sprint" };
export const retiredScreens = Object.keys(screenAliases);
export const disabledScreens = ["reports", "schedule"];
export const canOpenAdminPanel = (capabilities) =>
  capabilities.includes("tasks.admin") || capabilities.includes("employees.manage");
export const availableSections = (capabilities, { team = null } = {}) =>
  sections.filter((s) => (!s.capability || capabilities.includes(s.capability)) && (!s.team || Boolean(team)));
export function resolveScreen(screen, capabilities, opts = {}) {
  if (screenAliases[screen]) return screenAliases[screen];
  if (disabledScreens.includes(screen)) return HOME;
  // РБ-028: the admin panel is the one employee-creation workflow; managers (employees.manage without tasks.admin) see
  // only «Додати працівника» there (server: production roles in the own location only).
  if (screen === "settings") return canOpenAdminPanel(capabilities) ? "settings" : HOME;
  if (screen === "trash") return "trash";
  if (screen === "sprint_history") return "sprint_history";
  return availableSections(capabilities, opts).some((s) => s.id === screen) ? screen : HOME;
}
// `?view=<screen>` keeps the open section in the address (bookmarks, reloads, the standalone Work entry). Unknown
// values (e.g. ?view=orders) are read as the start page; retired ones as their successor.
export function viewFromSearch(search) {
  const raw = new URLSearchParams(search || "").get("view");
  return raw && /^[a-z_]{1,32}$/.test(raw) ? raw : null;
}
export function searchWithView(search, screen) {
  const params = new URLSearchParams(search || "");
  if (screen && screen !== HOME) params.set("view", screen);
  else params.delete("view");
  const text = params.toString();
  return text ? `?${text}` : "";
}
export function writeView(screen) {
  if (typeof window === "undefined") return;
  const { pathname, search, hash } = window.location;
  const next = searchWithView(search, screen);
  if (next !== search) window.history.replaceState(window.history.state, "", `${pathname}${next}${hash}`);
}
// РБ-082: an address that names a Work page (refresh / bookmark on the main entry) opens the Work module directly
export const workViews = ["active_sprint", "tasks", "recurring", "processes", "team", "trash", "settings", "sprint_history", ...Object.keys(screenAliases)];
export const isWorkView = (search) => workViews.includes(viewFromSearch(search));
