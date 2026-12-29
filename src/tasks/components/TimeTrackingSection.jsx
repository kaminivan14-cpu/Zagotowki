import { useState } from "react";
import { tr } from "../../i18n/runtime";
import TasksButton from "./ui/TasksButton";
import TasksConfirmationDialog from "./ui/TasksConfirmationDialog";
import TasksDateTimePicker from "./ui/TasksDateTimePicker";
import PersonAvatar from "../employees/PersonAvatar";
import { errorText } from "../client";
import { formatMinutes, formatSeconds, parseDuration } from "../duration";
import { useDraft } from "../drafts";
// «Облік часу» of the card (РБ-070 / У-060): estimate, actual time of the task itself (sum of its timer and manual
// entries), the subtasks' time separately («Разом з підзавданнями»), and the entries (who, date, duration, source,
// comment). «+ Додати час»: «1h 30m» / «1 год 30 хв» / minutes, date (today by default), optional comment. Own entries
// are edited / deleted by their author; somebody else's only by an administrator (the server decides: `can_edit`).
const dmy = (d) => String(d || "").split("-").reverse().join(".");
function EntryForm({ initial, today, zone, busy, onSave, onCancel, scope }) {
  const [text, setText] = useState(initial ? formatMinutes(Math.round(initial.seconds / 60)) : ""),
    [day, setDay] = useState(initial?.work_date || today),
    [note, setNote] = useState(initial?.comment || ""),
    [problem, setProblem] = useState("");
  useDraft(scope, initial ? text !== formatMinutes(Math.round(initial.seconds / 60)) || note !== (initial.comment || "") || day !== initial.work_date : Boolean(text.trim() || note.trim()));
  const submit = async (e) => {
    e.preventDefault();
    const minutes = parseDuration(text);
    if (!minutes || minutes < 1 || minutes > 1440) {
      setProblem(tr("Вкажіть тривалість від 1 хв до 24 год, наприклад «1h 30m» або «1 год 30 хв»."));
      return;
    }
    setProblem("");
    const failure = await onSave({ minutes, work_date: day, comment: note.trim() || null });
    if (failure) setProblem(errorText(failure));
  };
  return (
    <form className="tk-form task-time-form" onSubmit={submit} onKeyDown={(e) => e.key === "Escape" && (e.preventDefault(), e.stopPropagation(), onCancel())}>
      <label className="tk-field">
        <span className="tk-field-label">{tr("Тривалість")}</span>
        <input value={text} autoFocus placeholder={tr("1h 30m або 1 год 30 хв")} aria-label={tr("Тривалість")} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="tk-field">
        <span className="tk-field-label">{tr("Дата")}</span>
        <TasksDateTimePicker mode="date" value={day} zone={zone} today={today} clearable={false} label={tr("Дата запису часу")} onChange={(d) => setDay(d && d > today ? today : d)} />
      </div>
      <label className="tk-field task-time-note">
        <span className="tk-field-label">{tr("Коментар (необов’язково)")}</span>
        <input value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
      </label>
      {problem && (
        <p className="tk-field-message" role="alert">
          {problem}
        </p>
      )}
      <div className="tk-row">
        <TasksButton type="submit" size="sm" variant="primary" disabled={busy}>
          {initial ? tr("Зберегти запис") : tr("Додати")}
        </TasksButton>
        <TasksButton size="sm" variant="ghost" onClick={onCancel}>
          {tr("Скасувати")}
        </TasksButton>
      </div>
    </form>
  );
}
export default function TimeTrackingSection({ task, time, run, busy, zone, today, scope }) {
  const [adding, setAdding] = useState(false),
    [editing, setEditing] = useState(null),
    [deleting, setDeleting] = useState(null);
  if (!time) return null;
  const call = async (action, args) => {
    let failure = null;
    const ok = await run(action, args, { onError: (e) => (failure = e) });
    return ok ? null : failure || new Error("PENDING_OPERATION");
  };
  const source = (s) => (s === "timer" ? tr("таймер") : s === "manual" ? tr("вручну") : tr("раніше записано"));
  return (
    <div className="task-time">
      <dl className="task-time-summary">
        <div>
          <dt>{tr("Орієнтовний час")}</dt>
          <dd>{formatMinutes(time.estimate_minutes)}</dd>
        </div>
        <div>
          <dt>{tr("Фактичний час")}</dt>
          <dd>{formatSeconds(time.actual_seconds)}</dd>
        </div>
        {time.subtasks_seconds > 0 && (
          <div className="task-time-total">
            <dt>{tr("Разом з підзавданнями")}</dt>
            <dd>{formatSeconds(time.total_seconds)}</dd>
          </div>
        )}
      </dl>
      {time.entries.length > 0 && (
        <ul className="task-time-list">
          {time.entries.map((e) =>
            editing?.id === e.id ? (
              <li key={e.id} className="task-time-entry is-editing">
                <EntryForm
                  initial={e}
                  today={today}
                  zone={zone}
                  busy={busy}
                  scope={scope}
                  onCancel={() => setEditing(null)}
                  onSave={async (v) => {
                    const failure = await call("time_edit", { entry_id: e.id, minutes: v.minutes, work_date: v.work_date, comment: v.comment });
                    if (!failure) setEditing(null);
                    return failure;
                  }}
                />
              </li>
            ) : (
              <li key={e.id} className="task-time-entry">
                <PersonAvatar person={e.employee || { name: "?" }} size={24} />
                <span className="task-time-who">{e.employee?.name || "—"}</span>
                <span className="task-time-date">{dmy(e.work_date)}</span>
                <strong className="task-time-duration">{formatSeconds(e.seconds)}</strong>
                <span className={`tk-badge task-time-source task-time-source-${e.source}`}>{source(e.source)}</span>
                {e.comment && <span className="task-time-comment">{e.comment}</span>}
                {e.can_edit && (
                  <span className="task-time-actions">
                    <TasksButton size="sm" variant="ghost" icon="edit" iconOnly disabled={busy} onClick={() => setEditing(e)}>
                      {tr("Змінити запис часу")}
                    </TasksButton>
                    <TasksButton size="sm" variant="ghost" icon="trash" iconOnly disabled={busy} onClick={() => setDeleting(e)}>
                      {tr("Видалити запис часу")}
                    </TasksButton>
                  </span>
                )}
              </li>
            ),
          )}
        </ul>
      )}
      {!time.entries.length && !adding && <p className="tk-muted">{tr("Часу ще не записано.")}</p>}
      {time.can_add &&
        !task.deleted_at &&
        (adding ? (
          <EntryForm
            today={today}
            zone={zone}
            busy={busy}
            scope={scope}
            onCancel={() => setAdding(false)}
            onSave={async (v) => {
              const failure = await call("time_add", { task_id: task.id, minutes: v.minutes, work_date: v.work_date, ...(v.comment ? { comment: v.comment } : {}) });
              if (!failure) setAdding(false);
              return failure;
            }}
          />
        ) : (
          <TasksButton size="sm" variant="link" icon="plus" disabled={busy} onClick={() => setAdding(true)}>
            {tr("Додати час")}
          </TasksButton>
        ))}
      {deleting && (
        <TasksConfirmationDialog
          danger
          title={tr("Видалити запис часу?")}
          text={tr("{d} за {date} буде видалено з обліку часу; запис збережеться в історії.", { d: formatSeconds(deleting.seconds), date: dmy(deleting.work_date) })}
          confirmLabel={tr("Видалити")}
          busy={busy}
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            if (!(await call("time_delete", { entry_id: deleting.id }))) setDeleting(null);
          }}
        />
      )}
    </div>
  );
}
