// Stage 4 — monthly sprints (РБ-042 … РБ-054): pure helpers shared by «Активний спринт», «Планування завдань» and
// «Історія спринтів». The server (tasks_sprint_data / tasks_sprint_history) returns only rows the caller may read, with
// the view flags (mine / team / relevant), `overdue`, `type`, the per-sprint distribution of the direct subtasks and the
// transfer path. Everything here only groups, filters and counts those rows — a count never includes a hidden task.
import { tr, getLocale, countLabel } from "../i18n/runtime.js";
import { transitionProblem, canonicalStatus } from "./statusModel.js";

// ---- labels (stable month data from the server, localised here) ---------------------------------------------------
const MONTHS = {
  uk: ["Січень", "Лютий", "Березень", "Квітень", "Травень", "Червень", "Липень", "Серпень", "Вересень", "Жовтень", "Листопад", "Грудень"],
  pl: ["Styczeń", "Luty", "Marzec", "Kwiecień", "Maj", "Czerwiec", "Lipiec", "Sierpień", "Wrzesień", "Październik", "Listopad", "Grudzień"],
};
export const monthName = (month, lang = getLocale()) => (MONTHS[lang] || MONTHS.uk)[month - 1] || "";
export const sprintTitle = (s, lang = getLocale()) => (s ? `${monthName(s.month, lang)} ${s.year}` : tr("Беклог"));
export const sprintShort = (s, lang = getLocale()) => (s ? monthName(s.month, lang) : tr("Беклог"));
export const quarterLabel = (s) => (s ? `Q${s.quarter} ${s.year}` : "");
const dm = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
export const dmy = (iso) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : "");
export const sprintRange = (s) => (s ? `${dm(s.month_start)} – ${dm(s.month_end)}` : "");
// four light tones in turn (РБ-043), Backlog neutral grey
export const sprintTone = (index) => `tone-${(((index % 4) + 4) % 4) + 1}`;
// a sprint keeps its tone on every page and in the history: four tones by calendar month (Грудень 2026 = №1, as in the
// mock-ups: Грудень blue, Січень green, Лютий purple, Березень orange)
export const sprintToneOf = (sprint) => (sprint ? sprintTone(Number(sprint.year) * 12 + Number(sprint.month)) : "tone-backlog");

// ---- dates in the company time zone --------------------------------------------------------------------------------
const dayFormatters = new Map();
export function localDay(value, zone) {
  if (!value) return null;
  let f = dayFormatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone: zone || "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" });
    dayFormatters.set(zone, f);
  }
  return f.format(new Date(value));
}
const toUtc = (iso) => new Date(`${iso}T00:00:00Z`);
const fromUtc = (d) => d.toISOString().slice(0, 10);
export const addDays = (iso, n) => {
  const d = toUtc(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUtc(d);
};
export const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000);
// Monday of the week (РБ-051: weeks run Monday – Sunday)
export const weekStart = (iso) => addDays(iso, -((toUtc(iso).getUTCDay() + 6) % 7));
export const weekEnd = (iso) => addDays(weekStart(iso), 6);
export const daysLeft = (sprint, today) => (sprint ? Math.max(0, daysBetween(today, sprint.month_end) + 1) : 0);
const DAY_FORMS = { uk: { one: "день", few: "дні", many: "днів", other: "дня" }, pl: { one: "dzień", few: "dni", many: "dni", other: "dnia" } };
// «залишилось 16 днів» (РБ-044 «Залишилось N днів»)
export const daysLeftLabel = (sprint, today) => tr("залишилось {days}", { days: countLabel(daysLeft(sprint, today), DAY_FORMS) });

// ---- sprints -------------------------------------------------------------------------------------------------------
export const openSprints = (sprints = []) => sprints.filter((s) => s.state !== "completed").sort((a, b) => a.month_start.localeCompare(b.month_start));
export const completedSprints = (sprints = []) => sprints.filter((s) => s.state === "completed").sort((a, b) => b.month_start.localeCompare(a.month_start));
// destinations of a manual move: open sprints of the current month or later (never a completed / closing one), Backlog
export const moveTargets = (sprints = [], today) => {
  const month = today ? `${today.slice(0, 7)}-01` : "";
  return openSprints(sprints).filter((s) => s.state !== "closing" && s.month_start >= month);
};
export function weekBounds(sprints, currentSprintId) {
  const open = openSprints(sprints),
    current = open.find((s) => s.id === currentSprintId) || open.find((s) => s.state === "active");
  if (!current) return null;
  const last = open.at(-1);
  return { min: weekStart(current.month_start), max: weekStart(last.month_end) };
}

// ---- RB-050 one overdue predicate (the server sends the same flag) --------------------------------------------------
export const isOverdue = (row, now = Date.now()) =>
  !["completed", "cancelled", "backlog", "on_hold"].includes(canonicalStatus(row.status)) && Boolean(row.deadline_at) && new Date(row.deadline_at).getTime() < now;
// РБ-064: a planned date in the past on a task that is not closed is shown yellow (never «overdue»: that is the deadline).
// A date without time is past after its calendar day (company time zone), a date with time after that moment.
export function plannedPast(row, zone, now = Date.now()) {
  if (!row?.planned_for_date || ["completed", "cancelled"].includes(canonicalStatus(row.status))) return false;
  const today = localDay(new Date(now).toISOString(), zone);
  if (!row.planned_for_time) return row.planned_for_date < today;
  const [h, m] = String(row.planned_for_time).split(":");
  const wall = `${row.planned_for_date}T${h.padStart(2, "0")}:${m}`;
  const nowWall = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(now)).replace(" ", "T");
  return wall < nowWall;
}
// У-043: deadline outside the month of the sprint (not shown for overdue tasks: their red date already says it)
export const deadlineOutsideSprint = (row, sprint, zone) => {
  if (!row.deadline_at || !sprint || row.overdue) return false;
  const day = localDay(row.deadline_at, zone);
  return day < sprint.month_start || day > sprint.month_end;
};

// ---- RB-052 type, RB-033 / RB-054 filters ----------------------------------------------------------------------------
export const TYPES = ["regular", "recurring", "process"];
export const rowType = (row) =>
  row.type ||
  (row.recurring_template_id || row.source_type === "recurring" ? "recurring" : row.source_type === "process" || row.process_root ? "process" : "regular");
export function sanitizeTypes(value) {
  const list = Array.isArray(value) ? value.filter((t) => TYPES.includes(t)) : [];
  return list.length ? [...new Set(list)] : [...TYPES]; // at least one chip stays on
}
export function toggleType(types, type) {
  const next = types.includes(type) ? types.filter((t) => t !== type) : [...types, type];
  return next.length ? TYPES.filter((t) => next.includes(t)) : types; // the last chip cannot be switched off
}
const ids = (values) => (values || []).map((v) => (v === "none" ? "none" : Number(v)));
export const rowDepartmentIds = (row) =>
  Array.isArray(row.departments) ? row.departments.map((d) => Number(d.id)) : row.task_department_id != null ? [Number(row.task_department_id)] : [];
const inAny = (filter, values) => !filter?.length || (values.length ? values.some((v) => filter.includes(v)) : filter.includes("none"));
const inList = (filter, value) => !filter?.length || (value == null ? filter.includes("none") : filter.includes(Number(value)));
export function matchesView(row, view) {
  return view === "my" ? row.mine : view === "team" ? row.team : view === "relevant" ? row.relevant : true;
}
export function matchesFilters(row, query = {}, zone, { skip = [] } = {}) {
  const s = (query.search || "").trim().toLowerCase();
  if (s && !String(row.title || "").toLowerCase().includes(s) && String(row.id) !== s.replace(/^#/, "")) return false;
  if (query.statuses?.length && !query.statuses.map(canonicalStatus).includes(canonicalStatus(row.status))) return false;
  if (query.priorities?.length && !query.priorities.includes(row.priority)) return false;
  if (!skip.includes("assignees") && !inList(ids(query.assignees), row.assigned_to_employee_id ?? row.assignee_id)) return false;
  if (!inList(ids(query.categories), row.category_id)) return false;
  // РБ-062: several departments / participants per task — a row matches when any of its values is selected
  if (!inAny(ids(query.departments), rowDepartmentIds(row))) return false;
  if (!skip.includes("participants") && !inAny(ids(query.participants), (row.participants || []).map((p) => Number(p.id)))) return false;
  // РБ-077: «Теги» — any selected tag (OR, default) or every selected tag («усі вибрані», AND)
  if (query.tags?.length && !skip.includes("tags")) {
    const own = (row.tags || []).map((t) => Number(t.id)),
      wanted = query.tags.map(Number);
    if (query.tags_all ? !wanted.every((id) => own.includes(id)) : !wanted.some((id) => own.includes(id))) return false;
  }
  if (query.deadline_from || query.deadline_to) {
    const day = localDay(row.deadline_at, zone);
    if (!day || (query.deadline_from && day < query.deadline_from) || (query.deadline_to && day > query.deadline_to)) return false;
  }
  return true;
}
// every filter of the page except the one being counted: { view, query, types } ⇒ predicate
export function rowFilter({ view = "all", query = {}, types = TYPES, zone, skip = [] }) {
  return (row) =>
    matchesView(row, view) && (skip.includes("types") || types.includes(rowType(row))) && matchesFilters(row, query, zone, { skip });
}
// show_closed / tab (Активні / Прострочені) on top of the filters
export const visibleByTab = (row, { showClosed = false, tab = "active" } = {}) =>
  (showClosed || !["completed", "cancelled"].includes(canonicalStatus(row.status))) && (tab !== "overdue" || row.overdue);

// counts of the page population (РБ-052 chips, РБ-054 avatars, tabs); context rows never count
export function typeCounts(rows, opts) {
  const pass = rowFilter({ ...opts, skip: ["types"] });
  const out = Object.fromEntries(TYPES.map((t) => [t, 0]));
  for (const r of rows) if (pass(r) && visibleByTab(r, opts)) out[rowType(r)]++;
  return out;
}
export function tabCounts(rows, opts) {
  const pass = rowFilter(opts);
  let active = 0, all = 0, overdue = 0;
  for (const r of rows) {
    if (!pass(r)) continue;
    const closed = ["completed", "cancelled"].includes(canonicalStatus(r.status));
    all++;
    if (!closed) active++;
    if (r.overdue) overdue++;
  }
  return { active, all, overdue };
}
// РБ-054: people assigned within the current result (all other filters applied), most tasks first
export function peopleCounts(rows, opts) {
  const pass = rowFilter({ ...opts, skip: ["assignees"] });
  const people = new Map();
  for (const r of rows) {
    const p = r.assignee;
    if (!p || !pass(r) || !visibleByTab(r, opts)) continue;
    const cur = people.get(p.id) || { ...p, count: 0 };
    cur.count++;
    people.set(p.id, cur);
  }
  return [...people.values()].sort((a, b) => b.count - a.count || String(a.name).localeCompare(String(b.name)));
}
export function quickPeople(people, me, limit = 8) {
  const others = people.filter((p) => p.id !== me);
  return { top: others.slice(0, limit), overflow: others.slice(limit) };
}
export const togglePerson = (selected = [], id) => (selected.map(Number).includes(Number(id)) ? selected.filter((v) => Number(v) !== Number(id)) : [...selected, Number(id)]);

// ---- grouping + hierarchy (РБ-043, РБ-047 / У-040, У-004, У-027) ------------------------------------------------------
export const groupOf = (row) => (row.sprint_id != null ? row.sprint_id : row.status === "backlog" ? "backlog" : ["completed", "cancelled"].includes(row.status) ? "before" : "unassigned");
const sortValue = (row, sort) => {
  switch (sort) {
    case "deadline": return row.deadline_at ? new Date(row.deadline_at).getTime() : null;
    // РБ-064: «Заплановано на» — the calendar day, then the optional time (a day without time sorts before its timed ones)
    case "planned": return row.planned_for_date ? `${row.planned_for_date}T${row.planned_for_time ? String(row.planned_for_time).slice(0, 5) : "00:00"}` : null;
    case "created": return new Date(row.created_at).getTime();
    case "updated": return new Date(row.updated_at).getTime();
    case "priority": return { critical: 4, high: 3, medium: 2, low: 1 }[row.priority] || 1;
    case "status": return `${["backlog", "todo", "in_progress", "review", "completed"].indexOf(canonicalStatus(row.status))}${row.status}`;
    case "title": return String(row.title || "").toLowerCase();
    // РБ-077: by the alphabetically first tag of the task; tasks without tags last (nulls last), then the usual order
    case "tag": return firstTag(row);
    default: return null;
  }
};
const firstTag = (row) => {
  const names = (row.tags || []).map((t) => String(t.name || "").toLocaleLowerCase("uk"));
  return names.length ? names.sort((a, b) => a.localeCompare(b, "uk"))[0] : null;
};
export const defaultDir = (sort) => (["priority", "created", "updated"].includes(sort) ? "desc" : "asc");
// the order of tasks_list: key (nulls last), then process steps by id, then newest first
export function compareRows(sort = "deadline", dir = "") {
  const d = dir || defaultDir(sort);
  return (a, b) => {
    const x = sortValue(a, sort), y = sortValue(b, sort);
    if (x !== y) {
      if (x == null) return 1;
      if (y == null) return -1;
      return (x < y ? -1 : 1) * (d === "desc" ? -1 : 1);
    }
    const pa = String(a.source_namespace || "").startsWith("process:"), pb = String(b.source_namespace || "").startsWith("process:");
    if (pa && pb) return a.id - b.id;
    return b.id - a.id;
  };
}
// Rows of one group (sprint, Backlog, «До спринтів») in pre-order for TaskTreeTable: the members plus the minimum
// readable ancestor chain as context (match=false). A context ancestor that lives in another sprint carries
// `context_sprint_id` (label «контекст · спринт Грудень»). With closed tasks hidden the chain stops at a closed
// ancestor and the member names it through `parent_ref` (У-027). Unreadable ancestors are never in `byId`.
export function buildGroupRows(members, byId, { showClosed = false, sort, dir, groupKey } = {}) {
  const nodes = new Map();
  for (const m of members) nodes.set(m.id, { ...m, match: true });
  for (const m of members) {
    let p = byId.get(m.parent_task_id);
    while (p) {
      if (!showClosed && ["completed", "cancelled"].includes(canonicalStatus(p.status))) break;
      if (!nodes.has(p.id)) nodes.set(p.id, { ...p, match: false });
      p = byId.get(p.parent_task_id);
    }
  }
  for (const n of nodes.values()) {
    n.tree_parent_id = nodes.has(n.parent_task_id) ? n.parent_task_id : null;
    const parent = byId.get(n.parent_task_id);
    n.parent_ref = n.tree_parent_id == null && parent ? { id: parent.id, title: parent.title, status: parent.status } : null;
    n.context_sprint_id = !n.match && groupOf(n) !== groupKey ? n.sprint_id ?? null : undefined;
    n.context_other = !n.match && groupOf(n) !== groupKey;
  }
  const children = new Map();
  for (const n of nodes.values()) children.set(n.tree_parent_id, [...(children.get(n.tree_parent_id) || []), n]);
  const cmp = compareRows(sort, dir), out = [];
  const walk = (parent, depth) => {
    for (const n of (children.get(parent) || []).sort(cmp)) {
      out.push({ ...n, depth });
      if (depth < 50) walk(n.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

// ---- RB-047 sprint-local progress ------------------------------------------------------------------------------------
// `row.child_sprints` = [{ sprint_id, total, done }] over the eligible direct subtasks (Cancelled excluded, У-032)
export function sprintProgress(row, groupSprintId, sprintsById = new Map()) {
  const dist = row.child_sprints || [];
  if (!dist.length) return null;
  const local = dist.find((x) => (x.sprint_id ?? null) === (groupSprintId ?? null)) || { total: 0, done: 0 };
  const all = dist.reduce((s, x) => ({ total: s.total + x.total, done: s.done + x.done }), { total: 0, done: 0 });
  const split = local.total !== all.total;
  // У-051: every direct subtask of this sprint is done while others are open elsewhere (the parent's status is not touched)
  const doneInSprint = split && local.total > 0 && local.done === local.total && all.done < all.total && canonicalStatus(row.status) !== "completed";
  const part = (x) => `${sprintShort(x.sprint_id == null ? null : sprintsById.get(x.sprint_id))}: ${x.total}`;
  const tooltip = split
    ? tr("У цьому спринті {d} з {t} · Всього {ad} з {at} · {parts}", { d: local.done, t: local.total, ad: all.done, at: all.total, parts: dist.map(part).join(", ") })
    : tr("Підзавдання: {d} з {t}", { d: all.done, t: all.total });
  const label = split ? `${doneInSprint ? "✓ " : ""}${local.total ? `${local.done}/${local.total}` : "—"} · ${tr("з {n}", { n: all.total })}` : `${all.done}/${all.total}`;
  return { local, all, split, doneInSprint, label, tooltip, percent: split ? (local.total ? Math.round((100 * local.done) / local.total) : 0) : Math.round((100 * all.done) / all.total) };
}
// У-032 — one completion rule for every Stage 4 summary (sprint headers, week, close snapshot, history): Cancelled tasks
// count neither as done nor in the denominator. `percent` is null when nothing is counted.
export const completionPercent = (done, counted) => (counted > 0 ? Math.round((100 * done) / counted) : null);
// header of a group: tasks of the group after the filters (Show closed / tab do not change it), Cancelled outside
export function groupSummary(members) {
  const counted = members.filter((r) => canonicalStatus(r.status) !== "cancelled");
  const done = counted.filter((r) => canonicalStatus(r.status) === "completed").length;
  return { total: counted.length, done, percent: completionPercent(done, counted.length) ?? 0 };
}
// paging of a pre-ordered tree (RB-043 / RB-044 «no endless lists»): pages are made of top-level rows, so a parent never
// separates from its subtasks; `size` top-level rows per page
export function pageTree(rows, page = 1, size = 20) {
  const roots = rows.filter((r) => !r.depth).length,
    pages = Math.max(1, Math.ceil(roots / size)),
    current = Math.min(Math.max(1, page), pages);
  let index = -1;
  const out = rows.filter((r) => {
    if (!r.depth) index++;
    return index >= (current - 1) * size && index < current * size;
  });
  return { rows: out, page: current, pages, roots, from: roots ? (current - 1) * size + 1 : 0, to: Math.min(current * size, roots) };
}
// a window of `size` cards in a board column; `start` is clamped into the column
export function windowOf(list, start = 0, size = 10) {
  const max = Math.max(0, Math.floor((list.length - 1) / size) * size),
    from = Math.min(Math.max(0, start), max);
  return { items: list.slice(from, from + size), from, to: Math.min(from + size, list.length), total: list.length, prev: from > 0, next: from + size < list.length };
}

// ---- RB-051 week mode ----------------------------------------------------------------------------------------------
// one group per sprint that has tasks in the week (planned date, else deadline: Monday – Sunday); in the current week also
// the overdue tasks of the active sprint from earlier weeks (П-23, deadline-based); plus a «Без дедлайну» block per sprint
// that intersects the week (neither a planned date nor a deadline)
export function weekView(rows, { sprints, currentSprintId, week, today, zone }) {
  const start = weekStart(week), end = addDays(start, 6), isCurrent = start === weekStart(today);
  const open = openSprints(sprints), byId = new Map(open.map((s) => [s.id, s]));
  const dated = new Map(), undated = new Map();
  for (const r of rows) {
    const s = byId.get(r.sprint_id);
    if (!s) continue;
    // РБ-064 / П-27: the planned date decides the week when it is set, otherwise the deadline (sprint stays deadline-based)
    const day = r.planned_for_date || localDay(r.deadline_at, zone);
    if (!day) {
      if (s.month_start <= end && s.month_end >= start) undated.set(s.id, [...(undated.get(s.id) || []), r]);
      continue;
    }
    const inWeek = day >= start && day <= end;
    const carried = isCurrent && localDay(r.deadline_at, zone) < start && r.sprint_id === currentSprintId && r.overdue && !(r.planned_for_date && r.planned_for_date >= start);
    if (inWeek || carried) dated.set(s.id, [...(dated.get(s.id) || []), r]);
  }
  const groups = open.filter((s) => dated.has(s.id) || (s.month_start <= end && s.month_end >= start)).map((s) => ({ sprint: s, rows: dated.get(s.id) || [] }));
  const noDeadline = open.filter((s) => undated.has(s.id)).map((s) => ({ sprint: s, rows: undated.get(s.id) }));
  return { start, end, isCurrent, groups, noDeadline };
}

// ---- RB-044 board --------------------------------------------------------------------------------------------------
export const BOARD_COLUMNS = ["todo", "in_progress", "review", "completed"];
export function boardColumns(rows) {
  const cols = BOARD_COLUMNS.map((status) => ({ status, rows: [] }));
  const paused = { status: "on_hold", rows: [] };
  for (const r of rows) {
    const s = canonicalStatus(r.status);
    if (s === "on_hold") paused.rows.push(r);
    else cols.find((c) => c.status === s)?.rows.push(r); // Cancelled / Backlog: not on the board
  }
  return paused.rows.length ? [...cols, paused] : cols; // П-19: «Призупинено» only when it has tasks
}
// a column accepts the card when the status rule allows it (forward one step, backward any) and the user may change it
export function boardDropProblem(row, to) {
  if (canonicalStatus(row.status) === to) return "SAME";
  if (!row.can_status) return "STATUS_DENIED";
  if (to === "on_hold") return transitionProblem(row, to); // the column only shows when non-empty; still the rule
  return transitionProblem(row, to);
}

// ---- persistence (per user, per page; storage may be unavailable) ----------------------------------------------------
export function readPref(key, fallback, storage = globalThis.localStorage) {
  try {
    const v = JSON.parse(storage?.getItem(key) ?? "null");
    return v ?? fallback;
  } catch {
    return fallback;
  }
}
export function writePref(key, value, storage = globalThis.localStorage) {
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: the preference is simply not kept */
  }
}
export const prefKey = (employeeId, name) => `work-sprints:${employeeId}:${name}`;

// ---- RB-078 summary over the list's own rows ------------------------------------------------------------------------
// The rows the page counts (after every filter, view mode and period of the list, before Active / Closed and paging), each
// task once (parents and subtasks are rows of their own, as in the list): status counts, overdue (RB-050), completion
// (У-032: Done / not Cancelled, the same rule as the sprint bar), estimate (not Cancelled) and actual time (each task's
// own time entries, RB-070: no subtask totals, so nothing is counted twice), tasks without an assignee.
export function listSummary(rows = []) {
  const byStatus = {};
  let overdue = 0, unassigned = 0, estimate = 0, actual = 0;
  for (const r of rows) {
    const st = canonicalStatus(r.status);
    byStatus[st] = (byStatus[st] || 0) + 1;
    if (r.overdue) overdue++;
    if (r.assigned_to_employee_id == null && !r.assignee) unassigned++;
    if (st !== "cancelled") estimate += Number(r.estimated_minutes) || 0;
    actual += Number(r.actual_minutes) || 0;
  }
  const completion = groupSummary(rows);
  return { total: rows.length, byStatus, overdue, unassigned, estimate, actual, completion };
}
