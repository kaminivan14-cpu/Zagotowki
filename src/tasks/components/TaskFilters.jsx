import { tr } from "../../i18n/runtime";
import TasksButton from "./ui/TasksButton";
import TasksField from "./ui/TasksField";
import TasksIcon from "./ui/TasksIcon";
import TasksPopover from "./ui/TasksPopover";
import { statuses, priorities } from "../labels.uk";
import { activeFilters } from "../taskFilters";
// РБ-018: checkbox dropdown for one filter group. The field label sits above the control (like the other filters),
// so the trigger shows the current value — «Всі», the one selected option, or «Обрано: N» — while its accessible
// name stays «Статус» / «Статус (2)».
export function MultiSelectFilter({ label, options, value = [], onChange }) {
  const n = value.length,
    name = n ? `${label} (${n})` : label,
    summary = !n
      ? tr("Всі")
      : n === 1
        ? options.find(([id]) => id === value[0])?.[1] ?? tr("Обрано: {n}", { n })
        : tr("Обрано: {n}", { n });
  const toggle = (id, on) => onChange(on ? [...value, id] : value.filter((v) => v !== id));
  return (
    <TasksPopover
      label={name}
      triggerClassName={`tk-btn tk-btn-secondary tk-btn-sm task-multi-trigger ${n ? "is-active" : ""}`.trim()}
      panelClassName="task-multi-panel"
      trigger={
        <>
          <span className="task-multi-value">{summary}</span>
          {n > 1 && <span className="tk-tab-count">{n}</span>}
          <TasksIcon name="chevronDown" size={14} />
        </>
      }
    >
      <fieldset className="task-multi-options">
        <legend className="sr-only">{label}</legend>
        {options.map(([id, text]) => (
          <label key={id} className="tk-check">
            <input type="checkbox" checked={value.includes(id)} onChange={(e) => toggle(id, e.target.checked)} />
            {text}
          </label>
        ))}
      </fieldset>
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
}) {
  const chips = activeFilters(query, { assignees, categories });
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
  onReset,
}) {
  const selects = [
    ["assignee", "Виконавець", assignees.map((p) => [p.id, p.name])],
    ["category", "Категорія", categories.map((c) => [c.id, c.name])],
  ];
  return (
    <div className="task-list-filters tk-form">
      <div className="tk-field task-multi-field">
        <span className="tk-field-label">{tr("Статус")}</span>
        <MultiSelectFilter label={tr("Статус")} options={Object.entries(statuses)} value={query.statuses} onChange={(v) => set("statuses", v)} />
      </div>
      <div className="tk-field task-multi-field">
        <span className="tk-field-label">{tr("Пріоритет")}</span>
        <MultiSelectFilter label={tr("Пріоритет")} options={Object.entries(priorities)} value={query.priorities} onChange={(v) => set("priorities", v)} />
      </div>
      {selects.map(([key, label, options]) => (
        <TasksField key={key} label={tr(label)}>
          <select
            aria-label={tr(label)}
            value={query[key]}
            onChange={(e) => set(key, e.target.value)}
          >
            <option value="">{tr("Всі")}</option>
            {options.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </TasksField>
      ))}
      <TasksField label={tr("Дедлайн від")}>
        <input
          type="date"
          aria-label={tr("Дедлайн від")}
          value={query.deadline_from}
          onChange={(e) => set("deadline_from", e.target.value)}
        />
      </TasksField>
      <TasksField label={tr("Дедлайн до")}>
        <input
          type="date"
          aria-label={tr("Дедлайн до")}
          value={query.deadline_to}
          onChange={(e) => set("deadline_to", e.target.value)}
        />
      </TasksField>
      <div className="task-list-filters-actions">
        <TasksButton onClick={onReset}>{tr("Скинути фільтри")}</TasksButton>
      </div>
    </div>
  );
}
