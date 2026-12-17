import { useEffect, useState } from "react";
import { tr } from "../../i18n/runtime";
import { read, errorText } from "../client";
import TasksButton from "../components/ui/TasksButton";
import TasksIcon from "../components/ui/TasksIcon";
import TasksTabs from "../components/ui/TasksTabs";
import TasksPopover from "../components/ui/TasksPopover";
import TasksSearchInput from "../components/ui/TasksSearchInput";
import TasksStateMessage from "../components/ui/TasksStateMessage";
import TasksSwitch from "../components/ui/TasksSwitch";
import PersonAvatar from "../employees/PersonAvatar";
import { ruleSummary } from "../../shared/recurringRule";
import RecurringTemplateDialog from "../components/RecurringTemplateDialog";
import { MultiSelectFilter, FilterChips } from "../components/TaskFilters";
import { priorities } from "../labels.uk";
import { emptyFilterValue } from "../taskFilters";
import { PeopleRow } from "../components/SprintParts";
import { readPref, writePref, prefKey } from "../sprints";
// «Періодичні завдання» (РБ-023): hierarchical template list (expand / collapse like the task list, РБ-007) with
// title, rule, assignee, next run and Active / Inactive (РБ-025), filtered Active / Inactive / All. Instances appear in
// the ordinary task lists a calendar month before their date; later ones are visible only here.
const kinds = { recurring: "", group: "Група", copied: "Копіюється в екземпляр" };
// РБ-037: view modes (Мої / Команди / Релевантні мені / Всі); «Мої» by default in a new session, the choice is kept for
// the browser session. Chosen from the page title like the view of «Завдання» (owner request 2026-12-10). A template
// matches a view through itself or any of its subtasks (D-107, server rule).
const recurringViews = [
  ["my", "Мої періодичні завдання", "Шаблони, де ви виконавець (або виконавець одного з підзавдань)."],
  ["team", "Періодичні завдання команди", "Виконавець шаблону або одного з підзавдань — ваш безпосередній підлеглий."],
  ["relevant", "Релевантні мені", "Ви виконавець, автор або учасник шаблону чи його підзавдання."],
  ["all", "Всі періодичні завдання", "Усі шаблони, доступні вам за правами."],
];
const viewKey = (employee) => `tasks-recurring-view:${employee}`;
function readView(employee) {
  try {
    const v = sessionStorage.getItem(viewKey(employee));
    return recurringViews.some(([id]) => id === v) ? v : "my";
  } catch {
    return "my";
  }
}
const emptyFilters = { priorities: [], assignees: [], categories: [], departments: [] };
// Stage 4 РБ-054: the quick people row edits the same «Виконавець» filter (filters.assignees); the selection is kept for
// the browser session. Counts come from the list without the people selection (all other filters applied), so the row
// shows everyone of the current result — only people of templates the caller can read (server visibility).
const peopleKey = (employee) => prefKey(employee, "recurring:people");
const session = () => {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
};
const countPeople = (items) => {
  const m = new Map();
  for (const r of items || []) {
    if (r.match === false || !r.assignee) continue;
    const cur = m.get(r.assignee.id) || { ...r.assignee, count: 0 };
    cur.count++;
    m.set(r.assignee.id, cur);
  }
  return [...m.values()].sort((a, b) => b.count - a.count || String(a.name).localeCompare(String(b.name)));
};
export default function RecurringScreen({ context, run, busy, revision, people, onCreate, openTemplate, onOpenTemplate }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [status, setStatus] = useState("all"),
    [search, setSearch] = useState(""),
    [collapsed, setCollapsed] = useState(() => new Set()),
    [view, setView] = useState(() => readView(context.employee_id)),
    [filters, setFilters] = useState(() => {
      const saved = readPref(peopleKey(context.employee_id), [], session());
      return { ...emptyFilters, assignees: Array.isArray(saved) ? saved : [] };
    }),
    [basis, setBasis] = useState(null),
    [showFilters, setShowFilters] = useState(false);
  useEffect(() => {
    writePref(peopleKey(context.employee_id), filters.assignees, session());
  }, [context.employee_id, filters.assignees]);
  useEffect(() => {
    try {
      sessionStorage.setItem(viewKey(context.employee_id), view);
    } catch {
      /* storage unavailable: the view is simply not kept */
    }
  }, [context.employee_id, view]);
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      const q = { status, search, view };
      for (const [k, v] of Object.entries(filters)) if (v.length) q[k] = v;
      read("tasks_recurring_list", { p_query: q })
        .then((d) => alive && (setData(d), setError("")))
        .catch((e) => alive && setError(errorText(e)));
      // people row: the same query without the people selection
      if (q.assignees) {
        const rest = { ...q };
        delete rest.assignees;
        read("tasks_recurring_list", { p_query: rest })
          .then((d) => alive && setBasis(d))
          .catch(() => alive && setBasis(null));
      } else if (alive) setBasis(null);
    }, search ? 200 : 0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [status, search, revision, view, filters]);
  const items = data?.items || [],
    counts = data?.counts || {},
    hasChildren = (id) => items.some((x) => x.tree_parent_id === id),
    hidden = (row) => {
      for (let p = items.find((x) => x.id === row.tree_parent_id); p; p = items.find((x) => x.id === p.tree_parent_id)) if (collapsed.has(p.id)) return true;
      return false;
    },
    canCreate = context.capabilities.includes("tasks.create.self") || context.capabilities.includes("tasks.assign"),
    viewCounts = data?.views || {},
    currentView = recurringViews.find(([id]) => id === view) || recurringViews[0],
    categories = context.category_history || context.categories || [],
    filterCount = Object.values(filters).reduce((n, v) => n + v.length, 0),
    setFilter = (key, value) => setFilters((f) => ({ ...f, [key]: value }));
  return (
    <section className="tk-list-screen recurring-screen">
      <header className="tk-page-head">
        <div className="tk-page-title">
          <TasksPopover
            align="start"
            label={tr("Режим перегляду")}
            triggerClassName="task-list-view-trigger"
            trigger={
              <>
                <h2>{tr(currentView[1])}</h2>
                <TasksIcon name="chevronDown" size={18} />
              </>
            }
            panelClassName="task-list-view-panel"
          >
            <ul className="task-list-view-options" role="listbox" aria-label={tr("Режим перегляду")}>
              {recurringViews
                .filter(([id]) => id !== "team" || data?.team_available !== false || view === "team")
                .map(([id, label, hint]) => (
                  <li key={id}>
                    <button type="button" role="option" aria-selected={view === id} data-popover-close onClick={() => setView(id)}>
                      <span>
                        <strong>{tr(label)}</strong>
                        <small>{tr(hint)}</small>
                      </span>
                      <span className="tk-tab-count">{viewCounts[id] ?? "—"}</span>
                    </button>
                  </li>
                ))}
            </ul>
          </TasksPopover>
          <p className="tk-page-description">{tr(currentView[2])}</p>
        </div>
        <div className="tk-page-actions">
          <TasksButton variant="primary" icon="plus" disabled={!canCreate} onClick={() => onCreate("recurring")}>
            {tr("Створити періодичне завдання")}
          </TasksButton>
        </div>
      </header>
      <div className="tk-list-card">
        <div className="tk-list-toolbar">
          <TasksTabs
            label={tr("Статус шаблонів")}
            value={status}
            onChange={setStatus}
            className="tk-list-tabs"
            items={[
              { id: "active", label: tr("Активні"), count: counts.active ?? "—" },
              { id: "inactive", label: tr("Неактивні"), count: counts.inactive ?? "—" },
              { id: "all", label: tr("Всі"), count: counts.all ?? "—" },
            ]}
          />
          <div className="tk-list-controls tk-form">
            <TasksSearchInput className="tk-list-search" placeholder={tr("Пошук шаблонів...")} value={search} onChange={(e) => setSearch(e.target.value)} />
            <TasksButton icon="filter" aria-expanded={showFilters} aria-pressed={showFilters} onClick={() => setShowFilters(!showFilters)}>
              {tr("Фільтри")}
              {filterCount > 0 && <span className="tk-tab-count">{filterCount}</span>}
            </TasksButton>
          </div>
        </div>
        <div className="tk-list-toolbar sprint-toolbar recurring-people">
          <PeopleRow people={countPeople((filters.assignees.length ? basis : data)?.items)} me={context.employee_id} selected={filters.assignees} onChange={(v) => setFilter("assignees", v)} />
        </div>
        {showFilters && (
          // РБ-033: the same multi-select filters as the task list (OR inside, AND between)
          <div className="task-list-filters tk-form">
            {[
              ["priorities", "Пріоритет", Object.entries(priorities), {}],
              ["assignees", "Виконавець", (data?.assignees || []).map((p) => ({ id: p.id, label: p.name, hidden: p.active === false, note: p.active === false ? tr("неактивний") : undefined })), { searchable: true, none: true }],
              ["categories", "Категорія", categories.map((c) => [c.id, c.name]), { none: true }],
              ["departments", "Відділ", (data?.departments || []).map((d) => ({ id: d.id, label: d.archived ? `${d.name} ${tr("(архів)")}` : d.name })), { searchable: true, none: true }],
            ].map(([key, label, options, extra]) => (
              <div className="tk-field task-multi-field" key={key}>
                <span className="tk-field-label">
                  {tr(label)}
                  {filters[key].length > 0 && <span className="task-multi-count"> ({filters[key].length})</span>}
                </span>
                <MultiSelectFilter label={tr(label)} options={options} value={filters[key]} onChange={(v) => setFilter(key, v)} {...extra} />
              </div>
            ))}
            <div className="task-list-filters-actions">
              <TasksButton onClick={() => setFilters(emptyFilters)}>{tr("Скинути фільтри")}</TasksButton>
            </div>
          </div>
        )}
        <FilterChips
          query={filters}
          assignees={data?.assignees || []}
          categories={categories}
          departments={data?.departments || []}
          onClear={(key) => setFilter(key, emptyFilterValue(key))}
          onClearAll={() => setFilters(emptyFilters)}
        />
        {error ? (
          <TasksStateMessage kind="error" title={tr("Не вдалося завантажити періодичні завдання")} text={error} />
        ) : !data ? (
          <TasksStateMessage kind="loading" />
        ) : !items.length ? (
          <TasksStateMessage
            kind="empty"
            title={tr("Шаблонів немає")}
            text={view !== "all" || filterCount ? tr("У цьому режимі та з цими фільтрами шаблонів немає.") : tr("Створіть перше періодичне завдання.")}
          />
        ) : (
          <div className="tk-table-wrap">
            <table className="tk-table recurring-table">
              {/* Fixed column proportions: long titles and names are truncated instead of widening the table. */}
              <colgroup>
                <col className="recurring-col-title" />
                <col className="recurring-col-rule" />
                <col className="recurring-col-assignee" />
                <col className="recurring-col-next" />
                <col className="recurring-col-status" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">{tr("Назва")}</th>
                  <th scope="col">{tr("Повторення")}</th>
                  <th scope="col">{tr("Виконавець")}</th>
                  <th scope="col">{tr("Наступне виконання")}</th>
                  <th scope="col">{tr("Статус")}</th>
                </tr>
              </thead>
              <tbody>
                {items
                  .filter((row) => !hidden(row))
                  .map((row) => (
                    <tr key={row.id} className={`recurring-row depth-${Math.min(row.depth, 6)} ${row.match ? "" : "is-context"} ${row.effective_active ? "" : "is-inactive"}`.trim()}>
                      <td>
                        <span className="recurring-title" style={{ paddingInlineStart: `${row.depth * 20}px` }}>
                          {hasChildren(row.id) ? (
                            <TasksButton
                              size="sm"
                              variant="ghost"
                              iconOnly
                              icon={collapsed.has(row.id) ? "chevronRight" : "chevronDown"}
                              aria-expanded={!collapsed.has(row.id)}
                              onClick={() =>
                                setCollapsed((old) => {
                                  const next = new Set(old);
                                  if (next.has(row.id)) next.delete(row.id);
                                  else next.add(row.id);
                                  return next;
                                })
                              }
                            >
                              {collapsed.has(row.id) ? tr("Розгорнути: {name}", { name: row.title }) : tr("Згорнути: {name}", { name: row.title })}
                            </TasksButton>
                          ) : (
                            <span className="recurring-indent" aria-hidden="true" />
                          )}
                          <TasksButton variant="link" size="sm" className="recurring-open" title={row.title} onClick={() => onOpenTemplate(row.id)}>
                            {row.kind === "recurring" && <TasksIcon name="repeat" size={14} />}
                            <span className="tk-truncate">{row.title}</span>
                          </TasksButton>
                          {kinds[row.kind] && <small className="tk-muted recurring-kind"> · {tr(kinds[row.kind])}</small>}
                        </span>
                      </td>
                      <td>{row.recurrence ? ruleSummary(row.recurrence) : <span className="tk-muted">—</span>}</td>
                      <td>
                        {row.assignee ? (
                          <span className="tk-person" title={row.assignee.name}>
                            <PersonAvatar person={row.assignee} size={22} />
                            <span className="tk-truncate">{row.assignee.name}</span>
                          </span>
                        ) : (
                          <span className="tk-muted">—</span>
                        )}
                      </td>
                      <td>{row.next_occurrence ? row.next_occurrence.split("-").reverse().join(".") : <span className="tk-muted">—</span>}</td>
                      <td>
                        <TasksSwitch
                          checked={row.active}
                          disabled={busy || !row.can_edit}
                          onChange={(active) => run("recurring_set_active", { template_id: row.id, version: row.version, active })}
                          description={!row.active && row.inactive_reason === "parent" ? tr("Неактивне разом із батьківським шаблоном") : undefined}
                        >
                          {row.active ? tr("Активне") : tr("Неактивне")}
                        </TasksSwitch>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {openTemplate && (
        <RecurringTemplateDialog
          key={openTemplate}
          id={openTemplate}
          context={context}
          people={people}
          run={run}
          busy={busy}
          revision={revision}
          onOpen={onOpenTemplate}
          onClose={() => onOpenTemplate(null)}
        />
      )}
    </section>
  );
}
