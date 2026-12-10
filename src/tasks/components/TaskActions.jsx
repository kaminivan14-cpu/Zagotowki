import { useState } from "react";
import { tr } from "../../i18n/runtime";
import { useLocale } from "../../i18n/useLocale";
import TasksButton from "./ui/TasksButton";
// Primary execution actions of a task (start / mark completed / done), shown as one horizontal button row in the
// task workspace header. `blockedChildren` (number of unfinished direct subtasks) explains why completion will be
// refused (У-003). The «mark completed» confirmation opens as a compact card under the buttons.
export default function TaskActions({
  task,
  context,
  run,
  busy,
  onCompleted,
  blockedChildren = 0,
}) {
  useLocale();
  const [confirm, setConfirm] = useState(false);
  if (
    task.assigned_to_employee_id !== context.employee_id ||
    !["planned", "unplanned", "paused", "in_progress"].includes(task.status)
  )
    return null;
  return (
    <div className="task-manual-actions">
      <div className="task-actions" role="group" aria-label={tr("Дії виконання")}>
        {task.status === "in_progress" ? (
          <TasksButton
            type="submit"
            variant="primary"
            icon="check"
            disabled={busy}
            onClick={async () => {
              if (
                await run("complete", {
                  task_id: task.id,
                  version: task.version,
                })
              )
                onCompleted?.();
            }}
          >
            {tr("Зроблено")}
          </TasksButton>
        ) : (
          <>
            <TasksButton
              type="submit"
              disabled={busy}
              icon="check"
              aria-expanded={confirm}
              onClick={() => setConfirm(!confirm)}
            >
              {tr("Позначити виконаним")}
            </TasksButton>
            <TasksButton
              type="submit"
              variant="primary"
              disabled={busy}
              onClick={async () => {
                if (
                  await run("start_task", {
                    task_id: task.id,
                    version: task.version,
                  })
                )
                  onCompleted?.();
              }}
            >
              {tr("Розпочати завдання")}
            </TasksButton>
          </>
        )}
      </div>
      {blockedChildren > 0 && (
        <p className="task-actions-hint" role="note">
          {tr(
            "Завершити завдання можна лише після виконання всіх безпосередніх підзавдань (незавершених: {n}).",
            { n: blockedChildren },
          )}
        </p>
      )}
      {confirm && (
        <form
          className="task-complete-confirm"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await run("mark_completed", {
                task_id: task.id,
                version: task.version,
                confirmed: true,
              })
            ) {
              setConfirm(false);
              onCompleted?.();
            }
          }}
        >
          <p>
            {tr(
              "Завершити задачу без запуску таймера? Додатковий час не буде записано. Чек-лист і залежності мають бути виконані.",
            )}
          </p>
          <label className="tk-check">
            <input type="checkbox" required disabled={busy} />
            {tr("Підтверджую, що завдання виконано")}
          </label>
          <div className="task-actions">
            <TasksButton
              size="sm"
              disabled={busy}
              type="button"
              onClick={() => setConfirm(false)}
            >
              {tr("Скасувати")}
            </TasksButton>
            <TasksButton
              size="sm"
              variant="primary"
              disabled={busy}
              type="submit"
            >
              {tr("Підтвердити виконання")}
            </TasksButton>
          </div>
        </form>
      )}
    </div>
  );
}
