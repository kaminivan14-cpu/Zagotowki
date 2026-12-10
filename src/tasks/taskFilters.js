import { tr } from "../i18n/runtime.js";
import { statuses, priorities } from "./labels.uk.js";
// Query helpers for the task list filters (plain module so screens and tests can share them).
// РБ-018: `statuses` and `priorities` are arrays (OR inside one filter, AND between filters); empty = no restriction.
export const filterKeys = ["statuses", "priorities", "assignee", "category", "deadline_from", "deadline_to"];
export const multiFilterKeys = ["statuses", "priorities"];
const hasValue = (v) => (Array.isArray(v) ? v.length > 0 : Boolean(v));
export const isFiltered = (query) => Boolean(query.search) || filterKeys.some((k) => hasValue(query[k]));
export const emptyFilterValue = (key) => (multiFilterKeys.includes(key) ? [] : "");
export function activeFilters(query, { assignees = [], categories = [] } = {}) {
  const list = (values, labels) => values.map((v) => labels[v] || v).join(", ");
  const names = {
    statuses: (v) => `${tr("Статус")}: ${list(v, statuses)}`,
    priorities: (v) => `${tr("Пріоритет")}: ${list(v, priorities)}`,
    assignee: (v) => `${tr("Виконавець")}: ${assignees.find((p) => String(p.id) === String(v))?.name || v}`,
    category: (v) => `${tr("Категорія")}: ${categories.find((c) => String(c.id) === String(v))?.name || v}`,
    deadline_from: (v) => `${tr("Дедлайн від")}: ${v.split("-").reverse().join(".")}`,
    deadline_to: (v) => `${tr("Дедлайн до")}: ${v.split("-").reverse().join(".")}`,
  };
  return filterKeys.filter((k) => hasValue(query[k])).map((k) => ({ key: k, label: names[k](query[k]) }));
}
// Keys introduced with migration 202611190001 (РБ-017 / РБ-018). An older tasks_list rejects them (INVALID_QUERY).
export const stage1ListKeys = ["show_closed", "statuses", "priorities"];
// The same request for a server without 202611190001: one status/priority can still be sent as the old single value;
// «Показати закриті» maps to the old `all` tab. `lossy` tells the screen that a multi-select could not be applied.
export function v1ListQuery(query) {
  const q = { ...query };
  for (const key of stage1ListKeys) delete q[key];
  const st = query.statuses || [],
    pr = query.priorities || [];
  q.status = st.length === 1 ? st[0] : "";
  q.priority = pr.length === 1 ? pr[0] : "";
  if (query.show_closed && q.tab !== "overdue") q.tab = "all";
  return { query: q, lossy: st.length > 1 || pr.length > 1 };
}
// Query keys introduced with the hierarchy-aware tasks_list (migration 202611110001). The 2026-10-26 version
// rejects a query containing any of them (INVALID_QUERY), even with an empty value.
export const hierarchyListKeys = ["view", "page_size", "dir"];
export function legacyListQuery(query) {
  const legacy = { ...query };
  for (const key of hierarchyListKeys) delete legacy[key];
  return legacy;
}
// Only the hierarchy-aware tasks_list returns per-view counters; the legacy response never has `views`.
export const isLegacyListResponse = (result) =>
  Boolean(result) && typeof result === "object" && !("views" in result);
// A 202611190001 response echoes `show_closed`; an older hierarchy-aware one does not.
export const isV1ListResponse = (result) =>
  Boolean(result) && typeof result === "object" && "views" in result && !("show_closed" in result);
// РБ-017: «Показати закриті» session state lives in src/auth/listState.js (AuthGate clears it on sign-out from any
// module and on an account change); re-exported here for the Work screens and tests.
export { readShowClosed, writeShowClosed, clearSessionListState } from "../auth/listState.js";
