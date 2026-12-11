import { useEffect, useMemo, useState } from "react";
import { tr } from "../../i18n/runtime";
import { useLocale } from "../../i18n/useLocale";
import { read, errorText } from "../client";
import { instantLabel } from "../dateTime";
import TasksButton from "../components/ui/TasksButton";
import TasksIcon from "../components/ui/TasksIcon";
import TasksStateMessage from "../components/ui/TasksStateMessage";
import TasksConfirmationDialog from "../components/ui/TasksConfirmationDialog";
import TasksSearchInput from "../components/ui/TasksSearchInput";
// РБ-020 / У-011: «Видалені завдання». The server (tasks_trash) returns only what the viewer may see: their own
// deletions, or every deletion for Director / Administrator. Restore returns the whole deleted hierarchy of one
// operation; if its parent is no longer active the task comes back as a root task.
// РБ-036 (Stage 3): «Кошик» opens from the account menu (owner decision D-100). Search by name, task number or
// deletion date (as shown, e.g. «03.10.2030»); sort by deletion date (newest first by default) or by name
// (А → Я / Я → А) with the same sort control as «Завдання» (field + direction) next to the search, or by clicking
// the «Завдання» / «Коли» column headers — both stay in sync. `focusId` highlights the deletion just made (toast
// «Відкрити кошик»).
const SORT_DEFAULT_DIR = { deleted: "desc", title: "asc" };
export default function TrashScreen({ context, run, busy, revision, onDetails, focusId }) {
  const locale = useLocale();
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [restoring, setRestoring] = useState(null),
    [search, setSearch] = useState(""),
    [sort, setSort] = useState({ key: "deleted", dir: "desc" });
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
  const all = data?.items;
  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    const collator = new Intl.Collator(locale === "pl" ? "pl" : "uk", { sensitivity: "base", numeric: true });
    const byDate = (a, b) => Date.parse(a.deleted_at) - Date.parse(b.deleted_at);
    const sign = sort.dir === "asc" ? 1 : -1;
    return (all || [])
      .filter(
        (o) =>
          !q ||
          String(o.title || "").toLowerCase().includes(q) ||
          `#${o.root_task_id}` === q ||
          String(o.root_task_id) === q ||
          instantLabel(o.deleted_at, zone).includes(q),
      )
      .slice()
      .sort(
        (a, b) =>
          sign * (sort.key === "title" ? collator.compare(String(a.title || ""), String(b.title || "")) : byDate(a, b)) ||
          // ties: newest deletion first, then the newer operation
          -byDate(a, b) ||
          b.id - a.id,
      );
  }, [all, search, sort, locale, zone]);
  const hints = {
    title: { asc: tr("За назвою: А → Я"), desc: tr("За назвою: Я → А"), idle: tr("Сортувати за назвою") },
    deleted: { desc: tr("Спочатку новіші"), asc: tr("Спочатку старіші"), idle: tr("Сортувати за датою видалення") },
  };
  // a click on the active column flips its direction; another column starts with its natural order
  const sortBy = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: SORT_DEFAULT_DIR[key] }));
  const sortHeader = (key, label) => {
    const active = sort.key === key;
    return (
      <th scope="col" aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
        <button
          type="button"
          className={`task-trash-sort ${active ? "is-active" : ""}`.trim()}
          onClick={() => sortBy(key)}
          title={active ? hints[key][sort.dir] : hints[key].idle}
        >
          <span>{label}</span>
          <TasksIcon name={active ? (sort.dir === "asc" ? "arrowUp" : "arrowDown") : "sort"} size={14} className="task-trash-sort-icon" />
        </button>
      </th>
    );
  };
  return (
    <section className="tk-list-screen task-trash-screen">
      <header className="tk-page-head">
        <div className="tk-page-title">
          <h2>{tr("Кошик")}</h2>
          <p className="tk-page-description">
            {data?.all
              ? tr("Усі видалені завдання. Через 30 днів після видалення завдання та їхні файли видаляються остаточно.")
              : tr("Завдання, які видалили ви. Через 30 днів після видалення завдання та їхні файли видаляються остаточно.")}
          </p>
        </div>
      </header>
      <div className="tk-list-card">
        {data?.items?.length > 0 && (
          <div className="task-trash-toolbar tk-form">
            <TasksSearchInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr("Пошук за назвою або датою…")} />
            {/* the same joined control as on «Завдання»: field + direction */}
            <div className="tk-sort">
              <label className="tk-sort-field">
                <TasksIcon name="sort" size={16} />
                <span className="sr-only">{tr("Сортування")}</span>
                <select aria-label={tr("Сортування")} value={sort.key} onChange={(e) => setSort({ key: e.target.value, dir: SORT_DEFAULT_DIR[e.target.value] })}>
                  <option value="deleted">{tr("Дата видалення")}</option>
                  <option value="title">{tr("Назва")}</option>
                </select>
              </label>
              <TasksButton
                className="tk-sort-direction"
                icon={sort.dir === "asc" ? "arrowUp" : "arrowDown"}
                iconOnly
                title={hints[sort.key][sort.dir]}
                onClick={() => setSort((s) => ({ ...s, dir: s.dir === "asc" ? "desc" : "asc" }))}
              >
                {tr("Напрямок сортування")}
              </TasksButton>
            </div>
          </div>
        )}
        {error ? (
          <TasksStateMessage kind="error" title={tr("Не вдалося завантажити кошик")} text={error} />
        ) : !data ? (
          <TasksStateMessage kind="loading" />
        ) : !all.length ? (
          <TasksStateMessage kind="empty" title={tr("Кошик порожній")} text={tr("Видалених завдань немає.")} />
        ) : !items.length ? (
          <TasksStateMessage kind="empty" title={tr("Нічого не знайдено")} text={tr("Змініть пошуковий запит.")} />
        ) : (
          // like the task tree and the recurring list: the table scrolls inside its own region, never the page
          <div className="tk-table-wrap" role="region" aria-label={tr("Видалені завдання")} tabIndex={0}>
          <table className="tk-table task-trash-table">
            {/* fixed layout (owner request 2026-11-24): long titles truncate with «…» instead of widening the table */}
            <colgroup>
              <col />
              <col className="trash-col-subtasks" />
              <col className="trash-col-by" />
              <col className="trash-col-when" />
              <col className="trash-col-left" />
              <col className="trash-col-actions" />
            </colgroup>
            <thead>
              <tr>
                {sortHeader("title", tr("Завдання"))}
                <th scope="col">{tr("Підзавдань")}</th>
                <th scope="col">{tr("Хто видалив")}</th>
                {sortHeader("deleted", tr("Коли"))}
                <th scope="col">{tr("До остаточного видалення")}</th>
                <th scope="col">
                  <span className="sr-only">{tr("Дії")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((o) => (
                <tr key={o.id} className={o.id === focusId ? "is-focused" : undefined}>
                  <td>
                    <TasksButton variant="link" size="sm" className="task-trash-title" title={`#${o.root_task_id} ${o.title}`} onClick={() => onDetails?.({ id: o.root_task_id, title: o.title })}>
                      <span className="task-tree-id">#{o.root_task_id}</span> <span className="task-crumb-text">{o.title}</span>
                    </TasksButton>
                    {o.parent && (() => {
                      const parentText = o.parent.active ? tr("у «{name}»", { name: o.parent.title }) : tr("батьківське «{name}» теж видалене — відновиться як кореневе", { name: o.parent.title });
                      return (
                        <small className="tk-muted task-trash-parent" title={parentText}>
                          {parentText}
                        </small>
                      );
                    })()}
                  </td>
                  <td>{o.subtasks || 0}</td>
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
