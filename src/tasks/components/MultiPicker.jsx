import { useEffect, useRef, useState } from "react";
import { tr } from "../../i18n/runtime";
import TasksPopover from "./ui/TasksPopover";
import TasksIcon from "./ui/TasksIcon";
import TasksSearchInput from "./ui/TasksSearchInput";
// Multi-value field (РБ-062: departments, participants): the chosen values as chips, «+» opens a searchable list of the
// ACTIVE records only (У-055). A value already linked but inactive stays visible as «(неактивний)» and can only be removed.
// Every toggle is a completed change: onChange(ids).
function Search(props) {
  const input = useRef(null);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, []);
  return <TasksSearchInput ref={input} {...props} />;
}
export default function MultiPicker({ label, value = [], options = [], selected = [], onChange, renderChip, disabled = false, addLabel, emptyText }) {
  const [search, setSearch] = useState("");
  const ids = value.map(Number);
  const q = search.trim().toLowerCase();
  const list = options.filter((o) => !q || String(o.label).toLowerCase().includes(q));
  const toggle = (id, on) => onChange(on ? [...ids, Number(id)] : ids.filter((v) => v !== Number(id)));
  return (
    <div className="tk-multi-picker">
      {selected.length ? (
        <span className="tk-multi-picker-chips">
          {selected.map((s) => (
            <span key={s.id} className="tk-multi-picker-item">
              {renderChip(s, disabled ? undefined : () => toggle(s.id, false))}
            </span>
          ))}
        </span>
      ) : (
        <span className="tk-muted tk-multi-picker-empty">{emptyText || tr("Не вказано")}</span>
      )}
      {!disabled && (
        <TasksPopover
          label={addLabel || tr("Змінити: {name}", { name: label })}
          triggerClassName="tk-btn tk-btn-ghost tk-btn-sm tk-btn-icon tk-multi-picker-add"
          panelClassName="task-multi-panel tk-multi-picker-panel"
          onClose={() => setSearch("")}
          trigger={<TasksIcon name="plus" size={14} />}
        >
          {options.length > 6 && <Search className="task-multi-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr("Пошук…")} label={tr("Пошук: {name}", { name: label })} />}
          <fieldset className="task-multi-options">
            <legend className="sr-only">{label}</legend>
            {list.map((o) => (
              <label key={o.id} className="tk-check">
                <input type="checkbox" checked={ids.includes(Number(o.id))} onChange={(e) => toggle(o.id, e.target.checked)} />
                <span className="task-multi-label">{o.label}</span>
                {o.note && <small className="tk-muted">{o.note}</small>}
              </label>
            ))}
            {!list.length && <p className="tk-muted task-multi-empty">{tr("Нічого не знайдено")}</p>}
          </fieldset>
          <div className="task-multi-actions">
            <button type="button" className="tk-btn tk-btn-link tk-btn-sm" disabled={!ids.length} onClick={() => onChange([])}>
              {tr("Очистити")}
            </button>
            <button type="button" className="tk-btn tk-btn-primary tk-btn-sm" data-popover-close>
              {tr("Готово")}
            </button>
          </div>
        </TasksPopover>
      )}
    </div>
  );
}
