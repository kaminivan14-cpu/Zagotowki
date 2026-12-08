import { useState } from "react";
import { tr } from "../../i18n/runtime";
import TasksButton from "./ui/TasksButton";
import DateTimeInput from "./DateTimeInput";
import { localToInstant } from "../dateTime";
import { errorText } from "../client";
// РБ-026 / У-016: move an unplanned/planned task into Backlog, or out of it to «Не заплановано». Leaving Backlog needs
// an assignee and a deadline; the server (set_backlog) enforces this and the assignment scope.
export default function BacklogControl({ task, people, zone, run, busy }) {
  const [open, setOpen] = useState(false),
    [error, setError] = useState("");
  const base = { task_id: task.id, version: task.version };
  if (task.status !== "backlog")
    return (
      <TasksButton size="sm" variant="link" icon="collapse" disabled={busy} onClick={() => run("set_backlog", { ...base, backlog: true })}>
        {tr("Перенести в Backlog")}
      </TasksButton>
    );
  if (!open)
    return (
      <TasksButton size="sm" variant="link" icon="flag" disabled={busy} onClick={() => setOpen(true)}>
        {tr("Перевести в роботу")}
      </TasksButton>
    );
  return (
    <form
      className="tk-form task-backlog-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        const f = new FormData(e.currentTarget),
          args = { ...base, backlog: false };
        try {
          if (f.get("assignee") && Number(f.get("assignee")) !== task.assigned_to_employee_id) args.assigned_to_employee_id = Number(f.get("assignee"));
          if (f.get("deadline")) args.deadline_at = localToInstant(f.get("deadline"), zone);
        } catch (err) {
          setError(errorText(err));
          return;
        }
        if (await run("set_backlog", args)) setOpen(false);
      }}
    >
      <label className="tk-field">
        <span className="tk-field-label">{tr("Виконавець")}</span>
        <select name="assignee" required defaultValue={task.assigned_to_employee_id ?? ""} aria-label={tr("Виконавець")}>
          <option value="" disabled>
            {tr("Оберіть виконавця")}
          </option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {!task.deadline_at && (
        <label className="tk-field">
          <span className="tk-field-label">{tr("Дедлайн")}</span>
          <DateTimeInput name="deadline" type="datetime-local" required aria-label={tr("Дедлайн")} />
        </label>
      )}
      {error && (
        <p role="alert" className="tk-inline-error">
          {error}
        </p>
      )}
      <div className="tk-row">
        <TasksButton type="submit" size="sm" variant="primary" disabled={busy}>
          {tr("Перевести в роботу")}
        </TasksButton>
        <TasksButton size="sm" variant="ghost" onClick={() => setOpen(false)}>
          {tr("Скасувати")}
        </TasksButton>
      </div>
    </form>
  );
}
