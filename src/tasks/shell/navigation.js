// Primary sections of the Work module (РБ-002). Reports and Schedule are intentionally absent:
// their code stays in src/tasks/screens and is re-enabled by adding entries here (see У-006).
export const sections = [
  { id: "work", label: "Робота", icon: "work" },
  { id: "planning", label: "Планування", icon: "planning" },
  { id: "processes", label: "Процеси", icon: "processes", capability: "processes.read" },
  { id: "tasks", label: "Завдання", icon: "tasks" },
  // РБ-023: recurring templates live in their own section next to Processes and Tasks.
  { id: "recurring", label: "Періодичні завдання", icon: "repeat" },
];
// Screens that are reachable only through the header (admin) or no longer reachable (reports, schedule).
export const disabledScreens = ["reports", "schedule"];
export const canOpenAdminPanel = (capabilities) =>
  capabilities.includes("tasks.admin") || capabilities.includes("employees.manage");
export const availableSections = (capabilities) =>
  sections.filter((s) => !s.capability || capabilities.includes(s.capability));
export function resolveScreen(screen, capabilities) {
  if (disabledScreens.includes(screen)) return "work";
  // РБ-028: the admin panel is the one employee-creation workflow; managers (employees.manage without tasks.admin) see
  // only «Додати працівника» there (server: production roles in the own location only).
  if (screen === "settings") return canOpenAdminPanel(capabilities) ? "settings" : "work";
  // РБ-020: «Видалені завдання» is opened from the account menu; every Work user may see their own deletions.
  if (screen === "trash") return "trash";
  return availableSections(capabilities).some((s) => s.id === screen) ? screen : "work";
}
