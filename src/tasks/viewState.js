import { TYPES, sanitizeTypes } from "./sprints.js";
import { normalizeColumns, isDefaultColumns, columnsPref } from "./listColumns.js";
// РБ-076 (У-062): the persistent view of a list page — what is kept on the server per user and page, its defaults and the
// «Фільтри змінено» test. Pure functions (unit-tested); the hooks live in viewPrefs.jsx / useSprintPage.js.
// Restoration order (РБ-082): explicit address (e.g. «Команда» → planning of one person) → the history entry of the tab
// (Back / Forward) → these saved preferences → the defaults below. The search text is not kept (it is a lookup).
export const FILTER_KEYS = ["statuses", "priorities", "assignees", "categories", "departments", "participants", "tags", "deadline_from", "deadline_to"];
const ARRAY_KEYS = ["statuses", "priorities", "assignees", "categories", "departments", "participants", "tags"];
export const VIEW_IDS = ["my", "team", "relevant", "all"];
export const SORT_IDS = ["deadline", "planned", "priority", "created", "updated", "status", "title", "tag"];
export const PAGE_DEFAULTS = {
  active_sprint: { view: "relevant", tab: "active", sort: "deadline", dir: "", show_closed: false, layout: "list", period: "month", summary: false, compact: false },
  planning: { view: "my", tab: "active", sort: "deadline", dir: "", show_closed: false, summary: false, compact: false },
};
export const EMPTY_FILTERS = { statuses: [], priorities: [], assignees: [], categories: [], departments: [], participants: [], tags: [], tags_all: false, deadline_from: "", deadline_to: "" };
const day = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
const idList = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => x === "none" || (Number.isSafeInteger(Number(x)) && Number(x) > 0)).map((x) => (x === "none" ? x : Number(x))))] : []);
const strList = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === "string" && /^[a-z_]{1,32}$/.test(x)))] : []);
export function cleanFilters(f = {}) {
  return {
    statuses: strList(f.statuses),
    priorities: strList(f.priorities),
    assignees: idList(f.assignees),
    categories: idList(f.categories),
    departments: idList(f.departments),
    participants: idList(f.participants),
    tags: idList(f.tags).filter((x) => x !== "none"),
    tags_all: f.tags_all === true,
    deadline_from: day(f.deadline_from),
    deadline_to: day(f.deadline_to),
  };
}
// saved data (any shape, any version) → the complete state of the page
export function viewFromPrefs(page, data = {}) {
  const d = PAGE_DEFAULTS[page] || PAGE_DEFAULTS.planning,
    p = data && typeof data === "object" ? data : {};
  return {
    view: VIEW_IDS.includes(p.view) ? p.view : d.view,
    tab: p.tab === "overdue" ? "overdue" : "active",
    sort: SORT_IDS.includes(p.sort) ? p.sort : d.sort,
    dir: ["asc", "desc"].includes(p.dir) ? p.dir : "",
    filters: cleanFilters(p.filters),
    types: sanitizeTypes(p.types ?? TYPES),
    show_closed: p.show_closed === true,
    columns: p.columns ? normalizeColumns(p.columns) : null,
    compact: p.compact === true,
    summary: p.summary === true,
    collapsed: p.collapsed && typeof p.collapsed === "object" && !Array.isArray(p.collapsed) ? Object.fromEntries(Object.entries(p.collapsed).filter(([, v]) => typeof v === "boolean")) : {},
    layout: p.layout === "board" ? "board" : d.layout || "list",
    period: p.period === "week" ? "week" : d.period || "month",
  };
}
// the state → the keys that are saved (columns only once chosen; collapsed groups as they are)
export function prefsFromView(state) {
  const out = {
    view: state.view,
    tab: state.tab,
    sort: state.sort,
    dir: state.dir || null,
    filters: cleanFilters(state.filters),
    types: sanitizeTypes(state.types),
    show_closed: Boolean(state.show_closed),
    compact: Boolean(state.compact),
    summary: Boolean(state.summary),
  };
  if (state.columns) out.columns = columnsPref(state.columns);
  if (state.layout) out.layout = state.layout;
  if (state.period) out.period = state.period;
  if (state.collapsed) out.collapsed = state.collapsed;
  return out;
}
const sameList = (a = [], b = []) => [...a].map(String).sort().join() === [...b].map(String).sort().join();
// «Фільтри змінено»: the normalised view differs from the standard one (filters, view mode, tab, sort, types, closed tasks)
export function filtersChanged(page, state) {
  const d = PAGE_DEFAULTS[page] || PAGE_DEFAULTS.planning;
  const f = cleanFilters(state.filters);
  return (
    state.view !== d.view ||
    state.tab !== "active" ||
    state.sort !== d.sort ||
    Boolean(state.dir) ||
    Boolean(state.show_closed) ||
    !sameList(sanitizeTypes(state.types), TYPES) ||
    ARRAY_KEYS.some((k) => f[k].length > 0) ||
    Boolean(f.deadline_from || f.deadline_to)
  );
}
// anything of the page differs from the defaults (the «Скинути до стандартних» button is offered)
export function viewChanged(page, state) {
  const d = PAGE_DEFAULTS[page] || PAGE_DEFAULTS.planning;
  return (
    filtersChanged(page, state) ||
    Boolean(state.compact) ||
    Boolean(state.summary) ||
    (state.columns != null && !isDefaultColumns(state.columns)) ||
    (d.layout != null && state.layout !== d.layout) ||
    (d.period != null && state.period !== d.period) ||
    Object.keys(state.collapsed || {}).length > 0
  );
}
