import { useEffect, useState } from "react";
import { tr } from "../../i18n/runtime";
import { read, errorText } from "../client";
import { instantLabel } from "../dateTime";
import TasksButton from "../components/ui/TasksButton";
import TasksStateMessage from "../components/ui/TasksStateMessage";
import TasksConfirmationDialog from "../components/ui/TasksConfirmationDialog";
// РБ-020 / У-011: «Видалені завдання». The server (tasks_trash) returns only what the viewer may see: their own
// deletions, or every deletion for Director / Administrator. Restore returns the whole deleted hierarchy of one
// operation; if its parent is no longer active the task comes back as a root task.
export default function TrashScreen({ context, run, busy, revision, onDetails }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [restoring, setRestoring] = useState(null);
  const zone = context.settings.company_timezone;
  useEffect(() => {
    let alive = true;
    read("tasks_trash")
      .then((d) => alive && (setData(d), setError("")))
      .catch((e) => alive && setError(errorText(e)));
    return () => {
      alive = false;
    };
  }, [revision]);
  const items = data?.items || [];
  return (
    <section className="tk-list-screen task-trash-screen">
      <header className="tk-page-head">
        <div className="tk-page-title">
          <h2>{tr("Видалені завдання")}</h2>
          <p className="tk-page-description">
            {data?.all
              ? tr("Усі видалені завдання. Через 30 днів після видалення завдання та їхні файли видаляються остаточно.")
              : tr("Завдання, які видалили ви. Через 30 днів після видалення завдання та їхні файли видаляються остаточно.")}
          </p>
        </div>
      </header>
      <div className="tk-list-card">
        {error ? (
          <TasksStateMessage kind="error" title={tr("Не вдалося завантажити кошик")} text={error} />
        ) : !data ? (
          <TasksStateMessage kind="loading" />
        ) : !items.length ? (
          <TasksStateMessage kind="empty" title={tr("Кошик порожній")} text={tr("Видалених завдань немає.")} />
        ) : (
          // like the task tree and the recurring list: the table scrolls inside its own region, never the page
          <div className="tk-table-wrap" role="region" aria-label={tr("Видалені завдання")} tabIndex={0}>
          <table className="tk-table task-trash-table">
            {/* fixed layout (owner request 2026-11-24): long titles truncate with «…» instead of widening the table */}
            <colgroup>
              <col />
              <col className="trash-col-by" />
              <col className="trash-col-when" />
              <col className="trash-col-left" />
              <col className="trash-col-actions" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">{tr("Завдання")}</th>
                <th scope="col">{tr("Хто видалив")}</th>
                <th scope="col">{tr("Коли")}</th>
                <th scope="col">{tr("До остаточного видалення")}</th>
                <th scope="col">
                  <span className="sr-only">{tr("Дії")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((o) => (
                <tr key={o.id}>
                  <td>
                    <TasksButton variant="link" size="sm" className="task-trash-title" title={`#${o.root_task_id} ${o.title}`} onClick={() => onDetails?.({ id: o.root_task_id, title: o.title })}>
                      <span className="task-tree-id">#{o.root_task_id}</span> <span className="task-crumb-text">{o.title}</span>
                    </TasksButton>
                    {o.subtasks > 0 && <small className="tk-muted"> · {tr("підзавдань: {n}", { n: o.subtasks })}</small>}
                    {o.parent && (() => {
                      const parentText = o.parent.active ? tr("у «{name}»", { name: o.parent.title }) : tr("батьківське «{name}» теж видалене — відновиться як кореневе", { name: o.parent.title });
                      return (
                        <small className="tk-muted task-trash-parent" title={parentText}>
                          {parentText}
                        </small>
                      );
                    })()}
                  </td>
                  <td>{o.deleted_by?.name || "—"}</td>
                  <td>{instantLabel(o.deleted_at, zone)}</td>
                  <td>{tr("{n} дн.", { n: o.days_left })}</td>
                  <td>
                    {o.can_restore && (
                      <TasksButton size="sm" icon="history" disabled={busy} onClick={() => setRestoring(o)}>
                        {tr("Відновити")}
                      </TasksButton>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>
      {restoring && (
        <TasksConfirmationDialog
          title={tr("Відновити завдання?")}
          text={
            restoring.subtasks
              ? tr("«{name}» буде відновлено разом із {n} підзавданнями, видаленими в тій самій операції.", { name: restoring.title, n: restoring.subtasks })
              : tr("«{name}» буде відновлено.", { name: restoring.title })
          }
          confirmLabel={tr("Відновити")}
          busy={busy}
          onCancel={() => setRestoring(null)}
          onConfirm={async () => {
            if (await run("trash_restore", { deletion_id: restoring.id })) setRestoring(null);
          }}
        />
      )}
    </section>
  );
}
