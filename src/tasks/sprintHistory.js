import { rowFilter, sprintTitle, completionPercent } from "./sprints.js";
import { tr } from "../i18n/runtime.js";
// РБ-053: snapshot items of tasks_sprint_history in the row shape of the shared filters, and their visible summary.
// snapshot item → the row shape the shared filters understand (assignee = the one at close)
export const asRow = (i) => ({
  ...i,
  id: i.task_id,
  status: i.current_status,
  assigned_to_employee_id: i.assignee_id ?? null,
  in_scope: true,
});
export function historyItems(sprint, { view, query, types, zone }) {
  const pass = rowFilter({ view, query, types, zone });
  return (sprint.items || []).map(asRow).filter(pass);
}
// the close-time summary of the visible snapshot items; the same rule as the stored snapshot (У-032): Cancelled tasks
// are planned, but neither done nor in the denominator — «виконано done з counted (percent %)»
export function historySummary(items) {
  const by = (g) => items.filter((i) => i.group === g).length;
  const done = by("done"), moved = by("moved"), cancelled = by("cancelled");
  return { planned: done + moved + cancelled, done, moved, cancelled, removed: by("removed"), counted: done + moved, percent: completionPercent(done, done + moved) };
}

export const sprintName = (s) => (s ? sprintTitle({ year: Number(s.month_start.slice(0, 4)), month: Number(s.month_start.slice(5, 7)) }) : tr("Беклог"));
// Stage 4 (РБ-053): «Грудень 2026 → Січень 2027 → Лютий 2027» from the membership history; Backlog shown as a step
export function sprintPathLabel(path = []) {
  const steps = [];
  for (const m of path) {
    const name = sprintName(m.to);
    if (steps.at(-1) !== name) steps.push(name);
  }
  return steps.join(" → ");
}
