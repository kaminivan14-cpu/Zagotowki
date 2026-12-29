import { useRef, useState } from "react";
import { tr } from "../../i18n/runtime";
import { errorText } from "../client";
import TasksIcon from "./ui/TasksIcon";
import TasksDateTimePicker from "./ui/TasksDateTimePicker";
import { priorities } from "../labels.uk";
// РБ-073 «+ Додати завдання» under a sprint / the Backlog (orientation: ClickUp «+ Add task»). A click turns the row into
// a title field; Enter creates ONE task and leaves a clean field for the next one, Esc cancels (nothing is sent). The
// defaults are the server's (П-28): this group's sprint (Backlog: status «Беклог»), «До виконання», the author as the
// assignee, «Середній», 30 min, no deadline. Assignee, deadline (not in Backlog) and priority may be chosen beside the
// title. A failed request keeps the typed title; a second Enter while one is being sent does nothing.
export default function QuickTaskRow({ target, run, people = [], canAssign = false, zone, label }) {
  const [open, setOpen] = useState(false),
    [title, setTitle] = useState(""),
    [assignee, setAssignee] = useState(""),
    [deadline, setDeadline] = useState(null),
    [priority, setPriority] = useState(""),
    [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const input = useRef(null);
  const backlog = target === "backlog";
  const close = () => {
    setOpen(false);
    setTitle("");
    setAssignee("");
    setDeadline(null);
    setPriority("");
    setError("");
  };
  const submit = async () => {
    const text = title.trim();
    if (!text || saving) return;
    setSaving(true);
    setError("");
    let failure = null;
    const args = {
      title: text,
      sprint: target,
      ...(backlog ? {} : { deadline_at: deadline || null }),
      ...(priority ? { priority } : {}),
      ...(assignee ? { assigned_to_employee_id: Number(assignee) } : {}),
    };
    const created = await run("create", args, { onError: (e) => (failure = e) });
    setSaving(false);
    if (created) {
      setTitle("");
      requestAnimationFrame(() => input.current?.focus());
    } else setError(errorText(failure));
  };
  if (!open)
    return (
      <button type="button" className="sprint-quick-add" onClick={() => setOpen(true)} aria-label={tr("Додати завдання: {name}", { name: label })}>
        <TasksIcon name="plus" size={14} /> {tr("Додати завдання")}
      </button>
    );
  return (
    <div className="sprint-quick-row" role="group" aria-label={tr("Швидке створення: {name}", { name: label })}>
      <input
        ref={input}
        autoFocus
        className="sprint-quick-title"
        value={title}
        maxLength={300}
        placeholder={tr("Назва завдання…")}
        aria-label={tr("Назва нового завдання")}
        disabled={saving}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void submit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            close();
          }
        }}
      />
      {canAssign && (
        <select aria-label={tr("Виконавець нового завдання")} value={assignee} onChange={(e) => setAssignee(e.target.value)} className="sprint-quick-assignee">
          <option value="">{tr("Я (автор)")}</option>
          {people
            .filter((p) => p.active !== false)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
        </select>
      )}
      {!backlog && <TasksDateTimePicker mode="instant" value={deadline} zone={zone} onChange={(v) => setDeadline(v || null)} label={tr("Дедлайн нового завдання")} placeholder={tr("Без дедлайну")} className="sprint-quick-deadline" />}
      <select aria-label={tr("Пріоритет нового завдання")} value={priority} onChange={(e) => setPriority(e.target.value)} className="sprint-quick-priority">
        <option value="">{tr("Середній")}</option>
        {Object.entries(priorities)
          .filter(([k]) => k !== "medium")
          .map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
      </select>
      <button type="button" className="tk-btn tk-btn-primary tk-btn-sm" disabled={saving || !title.trim()} onClick={() => void submit()}>
        {tr("Додати")}
      </button>
      <button type="button" className="tk-btn tk-btn-ghost tk-btn-sm" onClick={close} disabled={saving}>
        {tr("Скасувати")}
      </button>
      {error && (
        <p role="alert" className="tk-inline-error sprint-quick-error">
          {error}
        </p>
      )}
    </div>
  );
}
