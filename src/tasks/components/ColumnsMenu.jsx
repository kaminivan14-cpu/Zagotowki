import { useState } from "react";
import { tr } from "../../i18n/runtime";
import TasksIcon from "./ui/TasksIcon";
import TasksButton from "./ui/TasksButton";
import { COLUMN_IDS, columnLabel, normalizeColumns, toggleColumn, moveColumn, isDefaultColumns, DEFAULT_COLUMNS, columnsPref } from "../listColumns";
// РБ-071 «Колонки»: every optional column with a check box, reordered by dragging (or the ↑ / ↓ buttons — the keyboard
// alternative); «Назва» is always visible and first. «Стандартний набір» restores the standard columns only (filters and
// the rest of the view stay). Every change is saved for this person and page (РБ-076).
export default function ColumnsMenu({ value, onChange }) {
  const choice = normalizeColumns(value);
  const [drag, setDrag] = useState(null);
  return (
    <div className="tk-columns-menu" role="group" aria-label={tr("Колонки")}>
      <strong className="tk-columns-title">{tr("Колонки")}</strong>
      <p className="tk-muted tk-columns-fixed">
        <TasksIcon name="info" size={13} /> {tr("«Назва» видно завжди")}
      </p>
      <ol className="tk-columns-list">
        {choice.order.map((id, index) => (
          <li
            key={id}
            className={`tk-columns-item ${drag === id ? "is-dragging" : ""}`.trim()}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", id);
              setDrag(id);
            }}
            onDragEnd={() => setDrag(null)}
            onDragOver={(e) => {
              if (drag && drag !== id) e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (drag && drag !== id) onChange(moveColumn(choice, drag, { target: id }));
              setDrag(null);
            }}
          >
            <span className="tk-columns-handle" aria-hidden="true">
              ⋮⋮
            </span>
            <label className="tk-check">
              <input type="checkbox" checked={!choice.hidden.includes(id)} onChange={(e) => onChange(toggleColumn(choice, id, e.target.checked))} />
              {tr(columnLabel(id))}
            </label>
            <span className="tk-columns-move">
              <button type="button" className="tk-btn tk-btn-ghost tk-btn-sm tk-btn-icon" disabled={index === 0} aria-label={tr("Вище: {name}", { name: tr(columnLabel(id)) })} onClick={() => onChange(moveColumn(choice, id, { delta: -1 }))}>
                <TasksIcon name="arrowUp" size={13} />
              </button>
              <button type="button" className="tk-btn tk-btn-ghost tk-btn-sm tk-btn-icon" disabled={index === COLUMN_IDS.length - 1} aria-label={tr("Нижче: {name}", { name: tr(columnLabel(id)) })} onClick={() => onChange(moveColumn(choice, id, { delta: 1 }))}>
                <TasksIcon name="arrowDown" size={13} />
              </button>
            </span>
          </li>
        ))}
      </ol>
      <TasksButton size="sm" variant="secondary" disabled={isDefaultColumns(choice)} onClick={() => onChange(columnsPref(DEFAULT_COLUMNS))}>
        {tr("Стандартний набір")}
      </TasksButton>
    </div>
  );
}
