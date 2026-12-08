import { useEffect, useState } from "react";
import { tr } from "../../i18n/runtime";
import { read, errorText } from "../client";
import TasksButton from "../components/ui/TasksButton";
import TasksIcon from "../components/ui/TasksIcon";
import TasksTabs from "../components/ui/TasksTabs";
import TasksSearchInput from "../components/ui/TasksSearchInput";
import TasksStateMessage from "../components/ui/TasksStateMessage";
import TasksSwitch from "../components/ui/TasksSwitch";
import PersonAvatar from "../employees/PersonAvatar";
import { ruleSummary } from "../../shared/recurringRule";
import RecurringTemplateDialog from "../components/RecurringTemplateDialog";
// «Періодичні завдання» (РБ-023): hierarchical template list (expand / collapse like the task list, РБ-007) with
// title, rule, assignee, next run and Active / Inactive (РБ-025), filtered Active / Inactive / All. Instances appear in
// the ordinary task lists a calendar month before their date; later ones are visible only here.
const kinds = { recurring: "", group: "Група", copied: "Копіюється в екземпляр" };
export default function RecurringScreen({ context, run, busy, revision, people, onCreate, openTemplate, onOpenTemplate }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [status, setStatus] = useState("all"),
    [search, setSearch] = useState(""),
    [collapsed, setCollapsed] = useState(() => new Set());
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      read("tasks_recurring_list", { p_query: { status, search } })
        .then((d) => alive && (setData(d), setError("")))
        .catch((e) => alive && setError(errorText(e)));
    }, search ? 200 : 0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [status, search, revision]);
  const items = data?.items || [],
    counts = data?.counts || {},
    hasChildren = (id) => items.some((x) => x.tree_parent_id === id),
    hidden = (row) => {
      for (let p = items.find((x) => x.id === row.tree_parent_id); p; p = items.find((x) => x.id === p.tree_parent_id)) if (collapsed.has(p.id)) return true;
      return false;
    },
    canCreate = context.capabilities.includes("tasks.create.self") || context.capabilities.includes("tasks.assign");
  return (
    <section className="tk-list-screen recurring-screen">
      <header className="tk-page-head">
        <div className="tk-page-title">
          <h2>{tr("Періодичні завдання")}</h2>
          <p className="tk-page-description">{tr("Шаблони з правилом повторення. Екземпляри з’являються в завданнях за місяць до дати.")}</p>
        </div>
        <div className="tk-page-actions">
          <TasksButton variant="primary" icon="plus" disabled={!canCreate} onClick={() => onCreate("recurring")}>
            {tr("Створити періодичне завдання")}
          </TasksButton>
        </div>
      </header>
      <div className="tk-list-card">
        <div className="tk-list-toolbar">
          <TasksTabs
            label={tr("Статус шаблонів")}
            value={status}
            onChange={setStatus}
            className="tk-list-tabs"
            items={[
              { id: "active", label: tr("Активні"), count: counts.active ?? "—" },
              { id: "inactive", label: tr("Неактивні"), count: counts.inactive ?? "—" },
              { id: "all", label: tr("Всі"), count: counts.all ?? "—" },
            ]}
          />
          <div className="tk-list-controls tk-form">
            <TasksSearchInput className="tk-list-search" placeholder={tr("Пошук шаблонів...")} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>
        {error ? (
          <TasksStateMessage kind="error" title={tr("Не вдалося завантажити періодичні завдання")} text={error} />
        ) : !data ? (
          <TasksStateMessage kind="loading" />
        ) : !items.length ? (
          <TasksStateMessage kind="empty" title={tr("Шаблонів немає")} text={tr("Створіть перше періодичне завдання.")} />
        ) : (
          <div className="tk-table-wrap">
            <table className="tk-table recurring-table">
              {/* Fixed column proportions: long titles and names are truncated instead of widening the table. */}
              <colgroup>
                <col className="recurring-col-title" />
                <col className="recurring-col-rule" />
                <col className="recurring-col-assignee" />
                <col className="recurring-col-next" />
                <col className="recurring-col-status" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">{tr("Назва")}</th>
                  <th scope="col">{tr("Повторення")}</th>
                  <th scope="col">{tr("Виконавець")}</th>
                  <th scope="col">{tr("Наступне виконання")}</th>
                  <th scope="col">{tr("Статус")}</th>
                </tr>
              </thead>
              <tbody>
                {items
                  .filter((row) => !hidden(row))
                  .map((row) => (
                    <tr key={row.id} className={`recurring-row depth-${Math.min(row.depth, 6)} ${row.match ? "" : "is-context"} ${row.effective_active ? "" : "is-inactive"}`.trim()}>
                      <td>
                        <span className="recurring-title" style={{ paddingInlineStart: `${row.depth * 20}px` }}>
                          {hasChildren(row.id) ? (
                            <TasksButton
                              size="sm"
                              variant="ghost"
                              iconOnly
                              icon={collapsed.has(row.id) ? "chevronRight" : "chevronDown"}
                              aria-expanded={!collapsed.has(row.id)}
                              onClick={() =>
                                setCollapsed((old) => {
                                  const next = new Set(old);
                                  if (next.has(row.id)) next.delete(row.id);
                                  else next.add(row.id);
                                  return next;
                                })
                              }
                            >
                              {collapsed.has(row.id) ? tr("Розгорнути: {name}", { name: row.title }) : tr("Згорнути: {name}", { name: row.title })}
                            </TasksButton>
                          ) : (
                            <span className="recurring-indent" aria-hidden="true" />
                          )}
                          <TasksButton variant="link" size="sm" className="recurring-open" title={row.title} onClick={() => onOpenTemplate(row.id)}>
                            {row.kind === "recurring" && <TasksIcon name="repeat" size={14} />}
                            <span className="tk-truncate">{row.title}</span>
                          </TasksButton>
                          {kinds[row.kind] && <small className="tk-muted recurring-kind"> · {tr(kinds[row.kind])}</small>}
                        </span>
                      </td>
                      <td>{row.recurrence ? ruleSummary(row.recurrence) : <span className="tk-muted">—</span>}</td>
                      <td>
                        {row.assignee ? (
                          <span className="tk-person" title={row.assignee.name}>
                            <PersonAvatar person={row.assignee} size={22} />
                            <span className="tk-truncate">{row.assignee.name}</span>
                          </span>
                        ) : (
                          <span className="tk-muted">—</span>
                        )}
                      </td>
                      <td>{row.next_occurrence ? row.next_occurrence.split("-").reverse().join(".") : <span className="tk-muted">—</span>}</td>
                      <td>
                        <TasksSwitch
                          checked={row.active}
                          disabled={busy || !row.can_edit}
                          onChange={(active) => run("recurring_set_active", { template_id: row.id, version: row.version, active })}
                          description={!row.active && row.inactive_reason === "parent" ? tr("Неактивне разом із батьківським шаблоном") : undefined}
                        >
                          {row.active ? tr("Активне") : tr("Неактивне")}
                        </TasksSwitch>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {openTemplate && (
        <RecurringTemplateDialog
          key={openTemplate}
          id={openTemplate}
          context={context}
          people={people}
          run={run}
          busy={busy}
          revision={revision}
          onOpen={onOpenTemplate}
          onClose={() => onOpenTemplate(null)}
        />
      )}
    </section>
  );
}
