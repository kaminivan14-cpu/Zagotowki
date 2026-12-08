import { useEffect, useState } from "react";
import { tr } from "../../i18n/runtime";
import { read, errorText } from "../client";
import TasksConfirmationDialog from "./ui/TasksConfirmationDialog";
// РБ-020: the confirmation shows the server-side number of subtasks that will be deleted with the task (every
// depth). The delete request carries that number; if the hierarchy changed meanwhile the server answers
// DELETE_COUNT_CHANGED and the dialog shows the new count for a second confirmation.
export default function DeleteTaskDialog({ task, run, busy, onDone, onCancel }) {
  const [preview, setPreview] = useState(null),
    [error, setError] = useState(""),
    [reload, setReload] = useState(0);
  useEffect(() => {
    let alive = true;
    read("tasks_delete_preview", { p_task: task.id })
      .then((p) => alive && (setPreview(p), setError("")))
      .catch((e) => alive && setError(errorText(e)));
    return () => {
      alive = false;
    };
  }, [task.id, reload]);
  const n = preview?.subtasks ?? 0;
  return (
    <TasksConfirmationDialog
      danger={!preview?.blocked}
      title={tr("Видалити завдання?")}
      text={
        !preview
          ? tr("Підраховуємо підзавдання…")
          : preview.blocked
            ? tr("У цій ієрархії є завдання в роботі, на паузі або на погодженні ({n}). Спочатку завершіть або призупиніть їх.", { n: preview.blocked })
            : n
              ? tr("Буде видалено завдання та {n} підзавдань. Їх можна відновити протягом 30 днів.", { n })
              : tr("Буде видалено завдання «{name}». Його можна відновити протягом 30 днів.", { name: task.title })
      }
      confirmLabel={preview?.blocked ? tr("Зрозуміло") : tr("Видалити")}
      informational={Boolean(preview?.blocked)}
      busy={busy || !preview}
      error={error}
      onCancel={onCancel}
      onConfirm={async () => {
        if (!preview || preview.blocked) return onCancel();
        setError("");
        const result = await run("delete", { task_id: task.id, version: preview.version, expected_subtasks: n });
        if (result) onDone?.(result);
        else setReload((x) => x + 1); // re-read the count (DELETE_COUNT_CHANGED / version conflict)
      }}
    />
  );
}
