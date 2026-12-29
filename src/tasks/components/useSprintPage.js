import { useEffect, useRef, useState } from "react";
import { readShowClosed, writeShowClosed } from "../taskFilters";
import { defaultDir, readPref, prefKey, TYPES, sanitizeTypes } from "../sprints";
import { usePagePrefs } from "../viewPrefs";
import { viewFromPrefs, prefsFromView, filtersChanged, viewChanged, PAGE_DEFAULTS, EMPTY_FILTERS } from "../viewState";
import { columnsFromLegacy } from "../listColumns";
import { entryContext, saveContext } from "../shell/history";
// State of one Stage 4 list page (Stage 5: РБ-076 / РБ-082).
//  * Kept on the server per user and page (РБ-076, changes the session rules of РБ-017 / РБ-037 / РБ-052 / РБ-054): view
//    mode (Мої / Команди / Релевантні / Всі), tab, filters (incl. people, РБ-054), sort, type chips (РБ-052), «Показати
//    закриті» (РБ-017), columns (РБ-071), compact rows, List/Board, Month/Week, collapsed groups, the summary panel
//    (РБ-078). Only the keys that changed are sent (two devices never overwrite each other's other choices).
//  * The history entry of the tab keeps the same state (replaced, never a new step): Back / Forward restore it first.
//  * The search text is a lookup, not a preference (kept only in the history entry).
//  * A server without the preference functions: this browser keeps the view (localStorage), «Показати закриті» stays the
//    session flag of РБ-017 as before.
export const EMPTY_QUERY = { search: "", ...EMPTY_FILTERS, sort: "deadline", dir: "" };
const PERSISTED = ["view", "tab", "sort", "dir", "filters", "types", "show_closed", "columns", "compact", "summary", "layout", "period", "collapsed"];
export function useSprintPage(page, employeeId, { defaultView = "my", drill = null } = {}) {
  const prefPage = page === "active" ? "active_sprint" : "planning";
  const prefs = usePagePrefs(prefPage);
  const local = prefs.mode !== "server";
  const [initial] = useState(() => {
    const ctx = entryContext(prefPage);
    const saved = prefs.initial || {};
    let s = viewFromPrefs(prefPage, ctx || saved);
    if (!ctx && !saved.view && defaultView) s.view = defaultView;
    // the columns somebody switched on in the Stage 4 «Вид» menu before РБ-071 become the first saved choice
    if (!s.columns) {
      let density = {};
      try {
        density = readPref(prefKey(employeeId, "planning:density"), {}, globalThis.sessionStorage) || {};
      } catch {
        density = {};
      }
      s.columns = columnsFromLegacy(density);
      if (density.compact === true && !ctx && saved.compact == null) s.compact = true;
    }
    // Stage 4 browser choices (List / Board, Month / Week, collapsed groups) as the first state of a page never saved
    if (!ctx && saved.layout == null) s.layout = readPref(prefKey(employeeId, "active:layout"), "list") === "board" ? "board" : s.layout;
    if (!ctx && saved.period == null) s.period = readPref(prefKey(employeeId, "active:period"), "month") === "week" ? "week" : s.period;
    if (!ctx && saved.collapsed == null) s.collapsed = readPref(prefKey(employeeId, `${page}:collapsed`), {}) || {};
    if (!ctx && saved.types == null) s.types = sanitizeTypes(readPref(prefKey(employeeId, `${page}:types`), TYPES));
    if (local) s.show_closed = readShowClosed(employeeId);
    // «Команда» → planning of one person (explicit address): the person's tasks in every view the reader may see
    if (!ctx && drill?.assignee) s = { ...s, view: "all", tab: "active", filters: { ...EMPTY_FILTERS, assignees: [drill.assignee] } };
    return { ...s, search: typeof ctx?.search === "string" ? ctx.search : "" };
  });
  const [view, setView] = useState(initial.view),
    [tab, setTab] = useState(initial.tab),
    [query, setQuery] = useState(() => ({ search: initial.search, ...initial.filters, sort: initial.sort, dir: initial.dir })),
    [types, setTypesState] = useState(initial.types),
    [showClosed, setShowClosed] = useState(initial.show_closed),
    [columns, setColumns] = useState(initial.columns),
    [compact, setCompact] = useState(initial.compact),
    [summary, setSummary] = useState(initial.summary),
    [layout, setLayout] = useState(initial.layout),
    [period, setPeriod] = useState(initial.period),
    [collapsed, setCollapsed] = useState(initial.collapsed),
    [filtersOpen, setFiltersOpen] = useState(false);
  const filters = Object.fromEntries(Object.keys(EMPTY_FILTERS).map((k) => [k, query[k]]));
  const state = { view, tab, sort: query.sort, dir: query.dir, filters, types, show_closed: showClosed, columns, compact, summary, layout, period, collapsed };
  const persisted = prefsFromView(state);
  // the last value of every key that is on the server (or this browser) — only changed keys are sent
  const last = useRef(null);
  if (last.current === null) last.current = Object.fromEntries(PERSISTED.map((k) => [k, JSON.stringify(persisted[k] ?? null)]));
  const snapshot = JSON.stringify(persisted);
  useEffect(() => {
    const current = JSON.parse(snapshot);
    saveContext(prefPage, { ...current, search: query.search });
    const patch = {};
    for (const k of PERSISTED) {
      const v = JSON.stringify(current[k] ?? null);
      if (v !== last.current[k]) {
        patch[k] = current[k] ?? null;
        last.current[k] = v;
      }
    }
    if (local && "show_closed" in patch) writeShowClosed(employeeId, Boolean(patch.show_closed));
    if (Object.keys(patch).length) prefs.save(patch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, query.search]);
  const setTypes = (next) => setTypesState(sanitizeTypes(next));
  const set = (key, value) => setQuery((q) => ({ ...q, [key]: value }));
  // the filter chips' «Скинути фільтри»: the filters only (sort / view stay)
  const reset = () => setQuery((q) => ({ ...EMPTY_QUERY, sort: q.sort, dir: q.dir }));
  // «Скинути до стандартних» (РБ-076): everything of this page, one click, one server call; other pages untouched
  const resetAll = async () => {
    const d = viewFromPrefs(prefPage, {});
    const def = PAGE_DEFAULTS[prefPage];
    setView(defaultView || def.view);
    setTab("active");
    setQuery({ ...EMPTY_QUERY });
    setTypesState([...TYPES]);
    setShowClosed(false);
    setColumns(columnsFromLegacy({}));
    setCompact(false);
    setSummary(false);
    setLayout(d.layout);
    setPeriod(d.period);
    setCollapsed({});
    const ok = await prefs.reset();
    // the defaults are now what is saved: nothing to send for them
    last.current = Object.fromEntries(PERSISTED.map((k) => [k, JSON.stringify(prefsFromView({ ...viewFromPrefs(prefPage, {}), view: defaultView || def.view, columns: columnsFromLegacy({}), collapsed: {} })[k] ?? null)]));
    if (local) writeShowClosed(employeeId, false);
    return ok;
  };
  const isCollapsed = (groupKey, defaultOpen) => (groupKey in collapsed ? collapsed[groupKey] : !defaultOpen);
  const toggleCollapsed = (groupKey, defaultOpen) => setCollapsed((c) => ({ ...c, [groupKey]: !(groupKey in c ? c[groupKey] : !defaultOpen) }));
  const descending = (query.dir || defaultDir(query.sort)) === "desc";
  const current = { ...state, view };
  return {
    view, setView, tab, setTab, query, setQuery, set, reset, resetAll, types, setTypes, showClosed, setShowClosed, filtersOpen, setFiltersOpen, descending,
    columns, setColumns, compact, setCompact, summary, setSummary, layout, setLayout, period, setPeriod, collapsed, isCollapsed, toggleCollapsed,
    changed: filtersChanged(prefPage, current),
    viewChanged: viewChanged(prefPage, current),
    saveStatus: prefs.status,
    retrySave: prefs.retry,
    pageKey: prefPage,
  };
}
