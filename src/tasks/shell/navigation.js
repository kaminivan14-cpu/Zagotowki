// Primary sections of the Work module. РБ-041 (Stage 3): the sidebar is «Створити завдання» (button), «Завдання»,
// «Періодичні завдання», «Процеси»; the trash stays in the account menu (РБ-036, owner decision 2026-12-10). The former
// «Робота» and «Планування» pages are retired: their routes resolve to «Завдання»; WorkScreen / PlanningScreen, their
// RPCs and data stay in the code base (dependency report: docs/implementation/stage3-audit.md §4). Reports and Schedule
// stay hidden (У-006).
export const sections = [
  { id: "tasks", label: "Завдання", icon: "tasks" },
  // РБ-023: recurring templates live in their own section next to Processes and Tasks.
  { id: "recurring", label: "Періодичні завдання", icon: "repeat" },
  { id: "processes", label: "Процеси", icon: "processes", capability: "processes.read" },
];
export const HOME = "tasks";
// Screens that are no longer reachable from navigation or by URL (they resolve to «Завдання»).
export const retiredScreens = ["work", "planning"];
export const disabledScreens = ["reports", "schedule", ...retiredScreens];
export const canOpenAdminPanel = (capabilities) =>
  capabilities.includes("tasks.admin") || capabilities.includes("employees.manage");
export const availableSections = (capabilities) =>
  sections.filter((s) => !s.capability || capabilities.includes(s.capability));
export function resolveScreen(screen, capabilities) {
  if (disabledScreens.includes(screen)) return HOME;
  // РБ-028: the admin panel is the one employee-creation workflow; managers (employees.manage without tasks.admin) see
  // only «Додати працівника» there (server: production roles in the own location only).
  if (screen === "settings") return canOpenAdminPanel(capabilities) ? "settings" : HOME;
  if (screen === "trash") return "trash";
  return availableSections(capabilities).some((s) => s.id === screen) ? screen : HOME;
}
// `?view=<screen>` keeps the open section in the address (bookmarks, reloads, the standalone Work entry). Unknown and
// retired values (e.g. ?view=work, ?view=planning, ?view=orders) are read as «Завдання».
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
