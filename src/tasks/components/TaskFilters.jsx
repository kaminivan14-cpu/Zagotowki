import { useEffect, useRef, useState } from "react";
import { tr } from "../../i18n/runtime";
import TasksButton from "./ui/TasksButton";
import TasksField from "./ui/TasksField";
import TasksIcon from "./ui/TasksIcon";
import TasksPopover from "./ui/TasksPopover";
import TasksSearchInput from "./ui/TasksSearchInput";
import { statuses, priorities } from "../labels.uk";
import { activeFilters, NONE, statusFilterIds } from "../taskFilters";
import TasksDateTimePicker from "./ui/TasksDateTimePicker";
// Search field of an open filter: focused after the panel has been placed inside the viewport and without scrolling
// (an autoFocus on a field still outside the screen scrolled the page sideways on small screens).
function FilterSearch(props) {
  const input = useRef(null);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, []);
  return <TasksSearchInput ref={input} {...props} />;
}
// РБ-018: checkbox dropdown for one filter group. The field label sits above the control (like the other filters),
// so the trigger shows the current value — «Всі», the one selected option, or «Обрано: N» — while its accessible
// name stays «Статус» / «Статус (2)».
// РБ-033: `searchable` adds a name search; options may be { id, label, hidden } where hidden ones (inactive employees)
// appear only when they match the search or are already selected; `none` adds «Не вказано» (value "none").
export function MultiSelectFilter({ label, options, value = [], onChange, searchable = false, none = false }) {
  const [search, setSearch] = useState("");
  const n = value.length,
    name = n ? `${label} (${n})` : label;
  const rows = [
    ...(none ? [{ id: NONE, label: tr("Не вказано") }] : []),
    ...options.map((o) => (Array.isArray(o) ? { id: o[0], label: o[1] } : o)),
  ];
  const q = search.trim().toLowerCase();
  const shown = rows.filter(
    (o) => (q ? String(o.label).toLowerCase().includes(q) : !o.hidden) || value.includes(o.id),
  );
  const summary = !n
    ? tr("Всі")
    : n === 1
      ? rows.find((o) => o.id === value[0])?.label ?? tr("Обрано: {n}", { n })
      : tr("Обрано: {n}", { n });
  const toggle = (id, on) => onChange(on ? [...value, id] : value.filter((v) => v !== id));
  return (
    <TasksPopover
      label={name}
      triggerClassName={`tk-btn tk-btn-secondary tk-btn-sm task-multi-trigger ${n ? "is-active" : ""}`.trim()}
      panelClassName="task-multi-panel"
      onClose={() => setSearch("")}
      trigger={
        <>
          <span className="task-multi-value">{summary}</span>
          {n > 1 && <span className="tk-tab-count">{n}</span>}
          <TasksIcon name="chevronDown" size={14} />
        </>
      }
    >
      {searchable && (
        <FilterSearch
          className="task-multi-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={tr("Пошук за іменем…")}
          label={tr("Пошук: {name}", { name: label })}
        />
      )}
      <fieldset className="task-multi-options">
        <legend className="sr-only">{label}</legend>
        {shown.map((o) => (
          <label key={o.id} className="tk-check">
            <input type="checkbox" checked={value.includes(o.id)} onChange={(e) => toggle(o.id, e.target.checked)} />
            {/* РБ-057: a department carries its palette colour in the filter too */}
            {o.color && <span className={`tk-dept-dot tk-dept-${o.color}`} aria-hidden="true" />}
            <span className="task-multi-label">{o.label}</span>
            {o.note && <small className="tk-muted">{o.note}</small>}
          </label>
        ))}
        {!shown.length && <p className="tk-muted task-multi-empty">{tr("Нічого не знайдено")}</p>}
      </fieldset>
      {searchable && !q && rows.some((o) => o.hidden) && (
        <p className="tk-muted task-multi-hint">{tr("Неактивних працівників знайдете через пошук.")}</p>
      )}
      <div className="task-multi-actions">
        <TasksButton size="sm" variant="link" disabled={!n} onClick={() => onChange([])}>
          {tr("Скинути")}
        </TasksButton>
      </div>
    </TasksPopover>
  );
}
// Filter panel + active-filter chips (РБ-009 / У-007). `query` keys mirror tasks_list(p_query).
export function FilterChips({
  query,
  onClear,
  onClearAll,
  assignees,
  categories,
  departments,
  participants = [],
  tags = [],
}) {
  const chips = activeFilters(query, { assignees, categories, departments, participants, tags });
  if (!chips.length) return null;
  return (
    <div className="task-filter-chips" aria-label={tr("Активні фільтри")}>
      {chips.map((c) => (
        <span key={c.key} className="tk-chip">
          {c.label}
          <TasksButton
            type="button"
            aria-label={tr("Прибрати фільтр: {name}", { name: c.label })}
            onClick={() => onClear(c.key)}
          >
            <TasksIcon name="close" size={12} />
          </TasksButton>
        </span>
      ))}
      <TasksButton size="sm" variant="link" onClick={onClearAll}>
        {tr("Скинути фільтри")}
      </TasksButton>
    </div>
  );
}
export default function TaskFilters({
  query,
  set,
  assignees,
  categories,
  departments = [],
  participants = [],
  tags = [],
  onReset,
}) {
  // the selected count is part of each filter's label: «Виконавець (2)» (РБ-033)
  const multi = (key, label, options, extra = {}) => (
    <div className="tk-field task-multi-field" key={key}>
      <span className="tk-field-label">
        {tr(label)}
        {query[key]?.length > 0 && <span className="task-multi-count"> ({query[key].length})</span>}
      </span>
      <MultiSelectFilter label={tr(label)} options={options} value={query[key] || []} onChange={(v) => set(key, v)} {...extra} />
    </div>
  );
  return (
    <div className="task-list-filters tk-form">
      {multi("statuses", "Статус", statusFilterIds.map((id) => [id, statuses[id]]))}
      {multi("priorities", "Пріоритет", Object.entries(priorities))}
      {multi(
        "assignees",
        "Виконавець",
        assignees.map((p) => ({
          id: p.id,
          label: p.name,
          hidden: p.active === false,
          note: p.active === false ? tr("неактивний") : undefined,
        })),
        { searchable: true, none: true },
      )}
      {multi("categories", "Категорія", categories.map((c) => [c.id, c.name]), { none: true })}
      {multi(
        "departments",
        "Відділ",
        departments.map((d) => ({ id: d.id, label: d.archived ? `${d.name} ${tr("(неактивний)")}` : d.name, hidden: d.archived, color: d.color })),
        { searchable: true, none: true },
      )}
      {/* РБ-062: «Учасник» — several values, OR inside like the other filters */}
      {multi(
        "participants",
        "Учасник",
        participants.map((p) => ({ id: p.id, label: p.name, hidden: p.active === false, note: p.active === false ? tr("неактивний") : undefined })),
        { searchable: true, none: true },
      )}
      {/* РБ-077: «Теги» — OR inside by default, «усі вибрані» = every selected tag (AND); inactive tags only by search */}
      {multi(
        "tags",
        "Теги",
        tags.map((g) => ({ id: g.id, label: g.active === false ? `${g.name} ${tr("(неактивний)")}` : g.name, hidden: g.active === false, color: g.color })),
        { searchable: true },
      )}
      {query.tags?.length > 1 && (
        <label className="tk-check task-tags-all">
          <input type="checkbox" checked={Boolean(query.tags_all)} onChange={(e) => set("tags_all", e.target.checked)} />
          {tr("Усі вибрані теги")}
        </label>
      )}
      {/* РБ-058: the shared calendar field (date only) */}
      <TasksField label={tr("Дедлайн від")}>
        <TasksDateTimePicker mode="date" label={tr("Дедлайн від")} value={query.deadline_from || ""} placeholder={tr("Будь-коли")} onChange={(v) => set("deadline_from", v || "")} />
      </TasksField>
      <TasksField label={tr("Дедлайн до")}>
        <TasksDateTimePicker mode="date" label={tr("Дедлайн до")} value={query.deadline_to || ""} min={query.deadline_from || undefined} placeholder={tr("Будь-коли")} onChange={(v) => set("deadline_to", v || "")} />
      </TasksField>
      <div className="task-list-filters-actions">
        <TasksButton onClick={onReset}>{tr("Скинути фільтри")}</TasksButton>
      </div>
    </div>
  );
}
