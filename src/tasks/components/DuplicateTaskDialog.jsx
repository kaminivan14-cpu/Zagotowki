import { useState } from "react";
import { tr } from "../../i18n/runtime";
import TasksDialog from "./ui/TasksDialog";
import TasksButton from "./ui/TasksButton";
import { errorText } from "../client";
import { copyAttachment } from "../attachments";
import { useDraft } from "../drafts";
import { DUPLICATE_OPTIONS, copyTitle } from "../duplicate";
// «Дублювати» (РБ-067 / У-066 / П-29): what to copy (all options on; attachments and subtasks included by default), the
// copy's name «<назва> (копія)» editable right here. The server creates the copy (same sprint or Backlog, To do / Backlog,
// new ids, «Створено як копію #id»); the attachments are copied afterwards one by one — a failed file can be retried
// and never undoes the copy. Comments, activity, time and timer sessions are never copied. Tags arrive with РБ-077.
export default function DuplicateTaskDialog({ task, run, busy, onClose, onDone }) {
  const initial = copyTitle(task.title);
  const [title, setTitle] = useState(initial),
    [options, setOptions] = useState(() => Object.fromEntries(DUPLICATE_OPTIONS.map(([k]) => [k, true]))),
    [error, setError] = useState(""),
    [created, setCreated] = useState(null), // { id, title, files: [{ ...file, state }] }
    [working, setWorking] = useState(false);
  useDraft("duplicate", !created && title !== initial);
  const copyFiles = async (result, files) => {
    setWorking(true);
    for (const f of files) {
      if (f.state === "done") continue;
      setCreated((c) => ({ ...c, files: c.files.map((x) => (x.source_file_id === f.source_file_id ? { ...x, state: "copying" } : x)) }));
      let state = "done";
      try {
        await copyAttachment({ sourceFileId: f.source_file_id, taskId: f.task_id, run });
      } catch {
        state = "failed";
      }
      setCreated((c) => ({ ...c, files: c.files.map((x) => (x.source_file_id === f.source_file_id ? { ...x, state } : x)) }));
    }
    setWorking(false);
    return result;
  };
  const submit = async (e) => {
    e.preventDefault();
    const name = title.trim();
    if (!name) return setError(tr("Вкажіть назву копії."));
    setError("");
    let failure = null;
    const result = await run("duplicate", { task_id: task.id, title: name, options }, { onError: (x) => (failure = x) });
    if (!result) return setError(failure ? errorText(failure) : tr("Не вдалося створити копію."));
    const files = (result.files || []).map((f) => ({ ...f, state: "waiting" }));
    setCreated({ id: result.id, title: result.title, files });
    if (!files.length) return onDone?.(result);
    await copyFiles(result, files);
  };
  const failedFiles = created?.files.filter((f) => f.state === "failed") || [];
  return (
    <TasksDialog title={tr("Дублювати завдання")} busy={busy || working} onClose={onClose} className="task-duplicate-dialog">
      {!created ? (
        <form className="tk-form task-duplicate-form" onSubmit={submit}>
          <label className="tk-field">
            <span className="tk-field-label">{tr("Назва копії")}</span>
            <input value={title} maxLength={300} required autoFocus onChange={(e) => setTitle(e.target.value)} />
          </label>
          <fieldset className="task-duplicate-options">
            <legend>{tr("Що копіювати")}</legend>
            {DUPLICATE_OPTIONS.map(([key, label]) => (
              <label key={key} className="tk-check">
                <input type="checkbox" checked={options[key]} onChange={(e) => setOptions({ ...options, [key]: e.target.checked })} />
                {tr(label)}
              </label>
            ))}
          </fieldset>
          <p className="tk-muted">
            {tr("Копія з’явиться в тому самому спринті (або беклозі) зі статусом «До виконання» («Беклог» у беклозі). Коментарі, історія і витрачений час не копіюються.")}
          </p>
          {error && (
            <p className="tk-inline-error" role="alert">
              {error}
            </p>
          )}
          <div className="tk-row tk-dialog-foot">
            <TasksButton type="submit" variant="primary" icon="copy" disabled={busy}>
              {tr("Дублювати")}
            </TasksButton>
            <TasksButton variant="ghost" onClick={onClose}>
              {tr("Скасувати")}
            </TasksButton>
          </div>
        </form>
      ) : (
        <div className="task-duplicate-result">
          <p role="status">{tr("Створено копію #{id} «{name}».", { id: created.id, name: created.title })}</p>
          {created.files.length > 0 && (
            <ul className="task-duplicate-files">
              {created.files.map((f) => (
                <li key={f.source_file_id} data-state={f.state}>
                  {f.name} —{" "}
                  {f.state === "done" ? tr("скопійовано") : f.state === "failed" ? tr("не вдалося скопіювати") : f.state === "copying" ? tr("копіювання…") : tr("очікує")}
                </li>
              ))}
            </ul>
          )}
          <div className="tk-row tk-dialog-foot">
            {failedFiles.length > 0 && !working && (
              <TasksButton onClick={() => copyFiles(created, failedFiles)}>{tr("Повторити копіювання файлів")}</TasksButton>
            )}
            <TasksButton variant="primary" disabled={working} onClick={() => onDone?.({ id: created.id, title: created.title })}>
              {tr("Відкрити копію")}
            </TasksButton>
            <TasksButton variant="ghost" disabled={working} onClick={onClose}>
              {tr("Закрити")}
            </TasksButton>
          </div>
        </div>
      )}
    </TasksDialog>
  );
}
