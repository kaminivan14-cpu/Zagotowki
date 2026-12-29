import { tr } from "../../i18n/runtime";
import TasksButton from "./ui/TasksButton";
import TasksIcon from "./ui/TasksIcon";
import TasksTabs from "./ui/TasksTabs";
import TasksSearchInput from "./ui/TasksSearchInput";
import TaskFilters, { FilterChips } from "./TaskFilters";
import { emptyFilterValue } from "../taskFilters";
import { TypeChips, PeopleRow } from "./SprintParts";
import { SORTS } from "./sprintConfig";
// Toolbar of the Stage 4 pages. Row 1 is the mock-up row: [Активні N | Прострочені N] (У-053) · type chips (РБ-052) │
// people (РБ-054). Row 2 always starts with the search on the left (owner 2026-12-16: it must not drop under row 1 to the
// right when space runs out), then the list controls — sort, «Показати закриті» (Активний спринт) — and `children` on
// the right (Планування: «Вид»). The same place on the list, the board and the history.
// The РБ-033 filter panel and its chips follow. The people row and «Виконавець» edit the same `query.assignees`.
export default function SprintToolbar({ page, me, counts, typeCounts, people, assignees, categories, departments, participants = [], tags = [], showTabs = true, showTypes = true, showSort = true, showClosedToggle = false, children }) {
  const { query, set, setQuery, reset, tab, setTab, types, setTypes, showClosed, setShowClosed, filtersOpen, descending } = page;
  return (
    <>
      <div className="sprint-toolbar">
        <div className="sprint-toolbar-main">
          {showTabs && (
            <TasksTabs
              label={tr("Статус завдань")}
              value={tab}
              onChange={setTab}
              className="tk-list-tabs sprint-tabs"
              items={[
                { id: "active", label: showClosed ? tr("Активні та закриті") : tr("Активні"), count: (showClosed ? counts?.all : counts?.active) ?? "—" },
                { id: "overdue", label: tr("Прострочені"), count: counts?.overdue ?? "—", countTone: counts?.overdue > 0 ? "danger" : undefined },
              ]}
            />
          )}
          <div className="sprint-toolbar-filters">
            {showTypes && <TypeChips types={types} counts={typeCounts} onChange={setTypes} />}
            <PeopleRow people={people} me={me} selected={query.assignees} onChange={(v) => set("assignees", v)} />
          </div>
        </div>
        <div className="sprint-toolbar-controls">
          <TasksSearchInput className="tk-list-search sprint-search" placeholder={tr("Пошук завдань...")} value={query.search} onChange={(e) => set("search", e.target.value)} />
          {showSort && (
            <div className="tk-sort sprint-sort">
              <label className="tk-sort-field">
                <TasksIcon name="sort" size={16} />
                <span className="sr-only">{tr("Сортування")}</span>
                <select aria-label={tr("Сортування")} value={query.sort} onChange={(e) => setQuery((q) => ({ ...q, sort: e.target.value, dir: "" }))}>
                  {SORTS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {tr(label)}
                    </option>
                  ))}
                </select>
              </label>
              <TasksButton
                className="tk-sort-direction"
                icon={descending ? "arrowDown" : "arrowUp"}
                iconOnly
                title={descending ? tr("За спаданням") : tr("За зростанням")}
                onClick={() => set("dir", descending ? "asc" : "desc")}
              >
                {tr("Напрямок сортування")}
              </TasksButton>
            </div>
          )}
          {showClosedToggle && setShowClosed && (
            <label className="tk-check sprint-closed-toggle">
              <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} />
              {tr("Показати закриті")}
            </label>
          )}
          {children && <div className="sprint-toolbar-extra">{children}</div>}
        </div>
      </div>
      {/* РБ-076: «Фільтри змінено» when the view differs from the standard one; one click back to the defaults of this page */}
      {(page.changed || page.viewChanged || page.saveStatus === "error") && (
        <div className="sprint-view-state" role="status">
          {page.changed && <span className="tk-chip sprint-view-changed">{tr("Фільтри змінено")}</span>}
          {page.saveStatus === "error" && (
            <span className="tk-inline-error sprint-view-unsaved">
              {tr("Вигляд не збережено.")}{" "}
              <TasksButton size="sm" variant="link" onClick={() => page.retrySave?.()}>
                {tr("Повторити")}
              </TasksButton>
            </span>
          )}
          {page.resetAll && (page.changed || page.viewChanged) && (
            <TasksButton size="sm" variant="link" onClick={() => void page.resetAll()}>
              {tr("Скинути до стандартних")}
            </TasksButton>
          )}
        </div>
      )}
      {filtersOpen && <TaskFilters query={query} set={set} assignees={assignees} categories={categories} departments={departments} participants={participants} tags={tags} onReset={reset} />}
      <FilterChips query={query} assignees={assignees} categories={categories} departments={departments} participants={participants} tags={tags} onClear={(key) => (key === "tags" ? setQuery((q) => ({ ...q, tags: [], tags_all: false })) : set(key, emptyFilterValue(key)))} onClearAll={reset} />
    </>
  );
}
