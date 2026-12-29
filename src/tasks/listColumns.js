// РБ-071: one registry of the optional columns of the task lists («Активний спринт», «Планування завдань»). «Назва» is
// not in it: it is always visible and always first. The choice (visible columns + their order) is kept per user and per
// page (РБ-076, server preferences) as { order: [ids], hidden: [ids] } — ids unknown to this version are ignored, new
// ids of a later version join at their standard place (so a saved order never hides a new column by accident).
export const COLUMNS = [
  ["status", "Статус"],
  ["priority", "Пріоритет"],
  ["assignee", "Виконавець"],
  ["participants", "Учасники"],
  ["departments", "Відділи"],
  ["category", "Категорія"],
  ["tags", "Теги"],
  ["sprint", "Спринт"],
  ["progress", "Прогрес"],
  ["deadline", "Дедлайн"],
  ["planned", "Заплановано на"],
  ["estimate", "Орієнтовний час"],
  ["actual", "Фактичний час"],
  ["author", "Автор"],
  ["created", "Створено"],
];
export const COLUMN_IDS = COLUMNS.map(([id]) => id);
export const columnLabel = (id) => COLUMNS.find(([x]) => x === id)?.[1] || id;
// the standard set: the columns of the Stage 4 table (mock-up) — status, priority, assignee, progress, deadline
export const DEFAULT_VISIBLE = ["status", "priority", "assignee", "progress", "deadline"];
export const DEFAULT_COLUMNS = { order: [...COLUMN_IDS], hidden: COLUMN_IDS.filter((id) => !DEFAULT_VISIBLE.includes(id)) };
// a saved value (any shape) → a complete, valid choice
export function normalizeColumns(saved) {
  const order = Array.isArray(saved?.order) ? saved.order.filter((id, i, a) => COLUMN_IDS.includes(id) && a.indexOf(id) === i) : [];
  for (const id of COLUMN_IDS) {
    if (order.includes(id)) continue;
    // a column missing from the saved order goes after its standard predecessor
    const before = COLUMN_IDS.slice(0, COLUMN_IDS.indexOf(id)).reverse().find((x) => order.includes(x));
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, id);
  }
  const hidden = Array.isArray(saved?.hidden)
    ? saved.hidden.filter((id, i, a) => COLUMN_IDS.includes(id) && a.indexOf(id) === i)
    : [...DEFAULT_COLUMNS.hidden];
  // a column a later version adds (unknown to the saved value) follows the standard visibility
  if (Array.isArray(saved?.known)) for (const id of COLUMN_IDS) if (!saved.known.includes(id) && DEFAULT_COLUMNS.hidden.includes(id) && !hidden.includes(id)) hidden.push(id);
  return { order, hidden };
}
export const visibleColumns = (choice) => {
  const c = normalizeColumns(choice);
  return c.order.filter((id) => !c.hidden.includes(id));
};
export const isDefaultColumns = (choice) => {
  const c = normalizeColumns(choice);
  return JSON.stringify(c.order) === JSON.stringify(DEFAULT_COLUMNS.order) && [...c.hidden].sort().join() === [...DEFAULT_COLUMNS.hidden].sort().join();
};
// the value to save (with the ids this version knows, see normalizeColumns)
export const columnsPref = (choice) => ({ ...normalizeColumns(choice), known: [...COLUMN_IDS] });
export function toggleColumn(choice, id, visible) {
  const c = normalizeColumns(choice);
  return columnsPref({ ...c, hidden: visible ? c.hidden.filter((x) => x !== id) : [...new Set([...c.hidden, id])] });
}
// move `id` to the place of `target` (drag and drop) or by `delta` (keyboard / buttons)
export function moveColumn(choice, id, { target, delta } = {}) {
  const c = normalizeColumns(choice);
  const from = c.order.indexOf(id);
  if (from < 0) return columnsPref(c);
  const order = c.order.filter((x) => x !== id);
  let to = target != null ? c.order.indexOf(target) : from + (delta || 0);
  to = Math.max(0, Math.min(order.length, to));
  order.splice(to, 0, id);
  return columnsPref({ ...c, order });
}
// the former Stage 4 «Вид» switches (Категорія / Відділи / Заплановано на) as the initial choice of a page without a
// saved column choice, so nobody loses the columns they switched on before РБ-071
export function columnsFromLegacy(density = {}) {
  const hidden = DEFAULT_COLUMNS.hidden.filter((id) => !((id === "category" && density.category) || (id === "departments" && density.department) || (id === "planned" && density.planned)));
  return columnsPref({ order: [...COLUMN_IDS], hidden });
}
