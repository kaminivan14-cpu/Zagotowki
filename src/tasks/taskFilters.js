import { tr } from "../i18n/runtime.js";
import { statuses, priorities } from "./labels.uk.js";
// Query helpers for the task list filters (plain module so screens and tests can share them).
// РБ-018: `statuses` and `priorities` are arrays (OR inside one filter, AND between filters); empty = no restriction.
// РБ-033 (Stage 3): `assignees`, `categories` and `departments` are arrays too: ids plus "none" («Не вказано»).
// Stage 5 (РБ-062): `participants` — ids plus "none", OR inside.
// Stage 5 (РБ-077): `tags` — tag ids, OR inside (`tags_all` = every selected tag).
export const filterKeys = ["statuses", "priorities", "assignees", "categories", "departments", "participants", "tags", "deadline_from", "deadline_to"];
export const multiFilterKeys = ["statuses", "priorities", "assignees", "categories", "departments", "participants", "tags"];
// The status filter offers the Stage 3 statuses only (old values are mapped by the server).
export const statusFilterIds = ["backlog", "todo", "in_progress", "review", "completed", "on_hold", "cancelled"];
export const NONE = "none";
const hasValue = (v) => (Array.isArray(v) ? v.length > 0 : Boolean(v));
export const isFiltered = (query) => Boolean(query.search) || filterKeys.some((k) => hasValue(query[k]));
export const emptyFilterValue = (key) => (multiFilterKeys.includes(key) ? [] : "");
export function activeFilters(query, { assignees = [], categories = [], departments = [], participants = [], tags = [] } = {}) {
  const list = (values, labels) => values.map((v) => labels[v] || v).join(", ");
  const named = (values, rows) =>
    values.map((v) => (v === NONE ? tr("Не вказано") : rows.find((r) => String(r.id) === String(v))?.name || `#${v}`)).join(", ");
  const names = {
    statuses: (v) => `${tr("Статус")}: ${list(v, statuses)}`,
    priorities: (v) => `${tr("Пріоритет")}: ${list(v, priorities)}`,
    assignees: (v) => `${tr("Виконавець")}: ${named(v, assignees)}`,
    categories: (v) => `${tr("Категорія")}: ${named(v, categories)}`,
    departments: (v) => `${tr("Відділ")}: ${named(v, departments)}`,
    participants: (v) => `${tr("Учасник")}: ${named(v, participants)}`,
    tags: (v) => `${tr("Теги")}${query.tags_all && v.length > 1 ? ` (${tr("усі")})` : ""}: ${named(v, tags)}`,
    deadline_from: (v) => `${tr("Дедлайн від")}: ${v.split("-").reverse().join(".")}`,
    deadline_to: (v) => `${tr("Дедлайн до")}: ${v.split("-").reverse().join(".")}`,
  };
  return filterKeys.filter((k) => hasValue(query[k])).map((k) => ({ key: k, label: names[k](query[k]) }));
}
// Keys introduced with migration 202611190001 (РБ-017 / РБ-018). An older tasks_list rejects them (INVALID_QUERY).
export const stage1ListKeys = ["show_closed", "statuses", "priorities", "assignees", "categories", "departments"];
// The same request for a server without 202611190001: one status/priority can still be sent as the old single value;
// «Показати закриті» maps to the old `all` tab. `lossy` tells the screen that a multi-select could not be applied.
export function v1ListQuery(query) {
  const q = { ...query };
  for (const key of stage1ListKeys) delete q[key];
  const st = query.statuses || [],
    pr = query.priorities || [];
  q.status = st.length === 1 ? st[0] : "";
  q.priority = pr.length === 1 ? pr[0] : "";
  // one assignee / category id can still go as the old single value; several, «Не вказано» or a department cannot
  const one = (values) => (values?.length === 1 && values[0] !== NONE ? String(values[0]) : "");
  q.assignee = one(query.assignees);
  q.category = one(query.categories);
  const many = (values) => (values?.length || 0) > (one(values) ? 1 : 0);
  if (query.show_closed && q.tab !== "overdue") q.tab = "all";
  return {
    query: q,
    lossy: st.length > 1 || pr.length > 1 || many(query.assignees) || many(query.categories) || (query.departments?.length || 0) > 0,
  };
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
