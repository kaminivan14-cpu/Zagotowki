import { tr } from "../i18n/runtime.js";
// РБ-074: bulk actions apply the card's own command to every selected task separately (its own version, rights and
// status / backlog rules on the server) and report every task: «Змінено 4 з 5. 1 пропущено: #111 — …». Pure helpers.
export const BULK_MODES = [
  ["add", "Додати"],
  ["remove", "Прибрати"],
  ["replace", "Замінити"],
];
// the new list of a multi-value field: add / remove the chosen ids, or replace the whole list (stated explicitly in the UI)
export function mergeIds(current = [], chosen = [], mode = "add") {
  const cur = current.map(Number),
    pick = chosen.map(Number);
  if (mode === "replace") return [...new Set(pick)];
  if (mode === "remove") return cur.filter((id) => !pick.includes(id));
  return [...new Set([...cur, ...pick])];
}
// a selected task whose ancestor is selected too goes with that ancestor (duplicate / delete copy or remove the subtree)
export function withoutSelectedDescendants(rows, byId) {
  const ids = new Set(rows.map((r) => r.id));
  return rows.filter((r) => {
    for (let p = byId.get(r.parent_task_id), guard = 0; p && guard < 200; p = byId.get(p.parent_task_id), guard++) if (ids.has(p.id)) return false;
    return true;
  });
}
// results: [{ task, ok, unchanged?, reason? }] (the reason text comes from the caller: the server's refusal; `unchanged`
// is the server's answer for a value the task already had, QA fix D3) → { changed, unchanged, total, skipped, same, text }.
// total = changed + unchanged + skipped, every count from the actual answers.
export function bulkSummary(results) {
  const changed = results.filter((r) => r.ok && !r.unchanged).length;
  const same = results.filter((r) => r.ok && r.unchanged).map((r) => ({ id: r.task.id, title: r.task.title }));
  const skipped = results.filter((r) => !r.ok).map((r) => ({ id: r.task.id, title: r.task.title, reason: r.reason || tr("не змінено") }));
  const text =
    tr("Змінено {n} з {total}.", { n: changed, total: results.length }) +
    (same.length ? ` ${tr("Без змін: {n}.", { n: same.length })}` : "") +
    (skipped.length ? ` ${tr("Пропущено: {n}.", { n: skipped.length })}` : "");
  return { changed, unchanged: same.length, total: results.length, skipped, same, text };
}
