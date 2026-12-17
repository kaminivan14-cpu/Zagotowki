import { useEffect, useState } from "react";
import { readShowClosed, writeShowClosed } from "../taskFilters";
import { TYPES, sanitizeTypes, readPref, writePref, prefKey, defaultDir } from "../sprints";
// State of one Stage 4 page. Kept where the specification says:
//  * view mode (Мої / Команди / Релевантні / Всі), tab, sort — browser session, per page (as the former task list);
//  * the people / «Виконавець» selection (РБ-054) — browser session, per page: it survives List/Board and Month/Week
//    switches and reloads, not the next login (sign-out clears the session);
//  * type chips (РБ-052) — per user and per page (localStorage, survives logins);
//  * «Показати закриті» — the existing session flag of РБ-017 (shared with the other task pages).
// Other filters and the search start fresh, like on the former task list.
export const EMPTY_QUERY = {
  search: "",
  statuses: [],
  priorities: [],
  assignees: [],
  categories: [],
  departments: [],
  deadline_from: "",
  deadline_to: "",
  sort: "deadline",
  dir: "",
};
const VIEW_IDS = ["my", "team", "relevant", "all"];
const SORT_IDS = ["deadline", "priority", "created", "updated", "status", "title"];
const session = () => {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
};
export function useSprintPage(page, employeeId, { defaultView = "my" } = {}) {
  const sessKey = prefKey(employeeId, `${page}:session`),
    typeKey = prefKey(employeeId, `${page}:types`);
  const [saved] = useState(() => readPref(sessKey, {}, session()) || {});
  const [view, setView] = useState(VIEW_IDS.includes(saved.view) ? saved.view : defaultView),
    [tab, setTab] = useState(saved.tab === "overdue" ? "overdue" : "active"),
    [query, setQuery] = useState(() => ({
      ...EMPTY_QUERY,
      assignees: Array.isArray(saved.assignees) ? saved.assignees.filter((v) => v === "none" || Number.isFinite(Number(v))) : [],
      sort: SORT_IDS.includes(saved.sort) ? saved.sort : "deadline",
      dir: ["asc", "desc"].includes(saved.dir) ? saved.dir : "",
    })),
    [types, setTypesState] = useState(() => sanitizeTypes(readPref(typeKey, TYPES))),
    [showClosed, setShowClosed] = useState(() => readShowClosed(employeeId)),
    [filtersOpen, setFiltersOpen] = useState(false);
  useEffect(() => {
    writePref(sessKey, { view, tab, assignees: query.assignees, sort: query.sort, dir: query.dir }, session());
  }, [sessKey, view, tab, query.assignees, query.sort, query.dir]);
  useEffect(() => {
    writeShowClosed(employeeId, showClosed);
  }, [employeeId, showClosed]);
  const setTypes = (next) => {
    const clean = sanitizeTypes(next);
    setTypesState(clean);
    writePref(typeKey, clean);
  };
  const set = (key, value) => setQuery((q) => ({ ...q, [key]: value }));
  const reset = () => setQuery((q) => ({ ...EMPTY_QUERY, sort: q.sort, dir: q.dir }));
  const descending = (query.dir || defaultDir(query.sort)) === "desc";
  return { view, setView, tab, setTab, query, setQuery, set, reset, types, setTypes, showClosed, setShowClosed, filtersOpen, setFiltersOpen, descending };
}
