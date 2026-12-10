import { useRef, useState } from "react";
import { tr } from "../../i18n/runtime";
import TasksButton from "./ui/TasksButton";
// Editable checklist of an existing task (РБ-015). Every change is a server command (checklist_add / _edit /
// _delete / _reorder / _toggle) that checks the edit right and is written to the activity log; the list re-reads
// the task after each command, so a failed command simply leaves the previous state on screen.
// Reordering uses accessible up/down buttons (keyboard and pointer); checklist progress never affects task progress.
export default function ChecklistSection({ task, items, canEdit, canToggle, run, busy }) {
  const [editing, setEditing] = useState(null), // { id, text }
    committing = useRef(false);
  const base = { task_id: task.id, version: task.version };
  async function commit() {
    // Enter and the following blur must not send the same edit twice.
    if (!editing || committing.current) return;
    const item = items.find((c) => c.id === editing.id),
      text = editing.text.trim();
    if (!item || !text || text === item.text) {
      setEditing(null);
      return;
    }
    committing.current = true;
    try {
      if (await run("checklist_edit", { ...base, item_id: item.id, text })) setEditing(null);
    } finally {
      committing.current = false;
    }
  }
  const move = (index, delta) => {
    const ids = items.map((c) => c.id),
      target = index + delta;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    return run("checklist_reorder", { ...base, item_ids: ids });
  };
  return (
    <>
      <ul className="task-checklist">
        {items.map((c, i) => (
          <li key={c.id} className={canEdit ? "task-checklist-item is-editable" : "task-checklist-item"}>
            <input
              type="checkbox"
              className="task-checklist-box"
              aria-label={tr("Виконано: {name}", { name: c.text })}
              checked={c.completed}
              disabled={busy || !canToggle}
              onChange={(e) => run("checklist_toggle", { ...base, item_id: c.id, completed: e.target.checked })}
            />
            {editing?.id === c.id ? (
              <input
                className="task-checklist-input"
                aria-label={tr("Текст пункту")}
                value={editing.text}
                maxLength={2000}
                autoFocus
                disabled={busy}
                onChange={(e) => setEditing({ id: c.id, text: e.target.value })}
                onBlur={() => void commit()}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void commit();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    setEditing(null);
                  }
                }}
              />
            ) : canEdit ? (
              <button
                type="button"
                className={`task-checklist-text ${c.completed ? "is-done" : ""}`.trim()}
                title={tr("Натисніть, щоб змінити текст")}
                disabled={busy}
                onClick={() => setEditing({ id: c.id, text: c.text })}
              >
                {c.text}
              </button>
            ) : (
              <span className={`task-checklist-text ${c.completed ? "is-done" : ""}`.trim()}>{c.text}</span>
            )}
            {canEdit && editing?.id !== c.id && (
              <span className="task-checklist-tools">
                <TasksButton size="sm" variant="ghost" icon="arrowUp" iconOnly disabled={busy || i === 0} onClick={() => move(i, -1)}>
                  {tr("Перемістити вгору: {name}", { name: c.text })}
                </TasksButton>
                <TasksButton size="sm" variant="ghost" icon="arrowDown" iconOnly disabled={busy || i === items.length - 1} onClick={() => move(i, 1)}>
                  {tr("Перемістити вниз: {name}", { name: c.text })}
                </TasksButton>
                <TasksButton size="sm" variant="ghost" icon="trash" iconOnly disabled={busy} onClick={() => run("checklist_delete", { ...base, item_id: c.id })}>
                  {tr("Видалити пункт: {name}", { name: c.text })}
                </TasksButton>
              </span>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <form
          className="tk-form task-inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget,
              text = String(new FormData(f).get("text") || "").trim();
            if (text) run("checklist_add", { ...base, text }).then((ok) => ok && f.reset());
          }}
        >
          <input name="text" required maxLength={2000} aria-label={tr("Новий пункт переліку")} placeholder={tr("Новий пункт переліку")} />
          <TasksButton type="submit" size="sm" disabled={busy}>
            {tr("Додати пункт")}
          </TasksButton>
        </form>
      )}
    </>
  );
}
