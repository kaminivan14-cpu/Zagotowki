import { useEffect, useState } from "react";
import { tr } from "../../i18n/runtime";
import { read, errorText } from "../client";
import { priorities, statuses, categoryName } from "../labels.uk";
import { instantLabel } from "../dateTime";
import { ruleSummary, ruleProblem } from "../../shared/recurringRule";
import TasksDialog from "./ui/TasksDialog";
import TasksButton from "./ui/TasksButton";
import TasksField from "./ui/TasksField";
import TasksIcon from "./ui/TasksIcon";
import TasksSwitch from "./ui/TasksSwitch";
import TasksStateMessage from "./ui/TasksStateMessage";
import TasksConfirmationDialog from "./ui/TasksConfirmationDialog";
import TasksRecurrenceRuleControl from "./ui/TasksRecurrenceRuleControl";
import TaskAttachments from "./TaskAttachments";
// Recurring template card (РБ-023 / РБ-025): the ordinary task fields + «Повторення», template checklist, sub-templates
// (unlimited depth; a sub-template may have its own rule or none — then it is copied into its parent's instances),
// Active / Inactive, deletion (РБ-020) and the template history. Every save is checked again by the server (У-020,
// rights, Backlog is not a template status).
const kindText = {
  recurring: "Має власне правило: створює свої екземпляри.",
  group: "Група без власного повторення: сама екземплярів не створює, її підшаблони з’являються з підписом «↑ назва групи».",
  copied: "Без власного повторення під періодичним шаблоном: копіюється в кожен екземпляр батьківського шаблону.",
};
const eventText = {
  TEMPLATE_CREATED: "Створено",
  TEMPLATE_UPDATED: "Змінено",
  TEMPLATE_ACTIVATED: "Активовано",
  TEMPLATE_DEACTIVATED: "Деактивовано",
  TEMPLATE_PARENT_CHANGED: "Змінено батьківський шаблон",
  TEMPLATE_DELETED: "Видалено",
  TEMPLATE_MIGRATED: "Перенесено зі старого повторення",
};
export default function RecurringTemplateDialog({ id, context, people, run, busy, revision, onOpen, onClose }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [draft, setDraft] = useState(null),
    [child, setChild] = useState(null),
    [confirmDelete, setConfirmDelete] = useState(false),
    [files, setFiles] = useState([]);
  useEffect(() => {
    let alive = true;
    // D-63: template files (older servers without 202611190007 simply show none)
    read("tasks_recurring_files", { p_template: id })
      .then((f) => alive && setFiles(f || []))
      .catch(() => alive && setFiles([]));
    return () => {
      alive = false;
    };
  }, [id, revision]);
  useEffect(() => {
    let alive = true;
    read("tasks_recurring_details", { p_template: id })
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError("");
        setDraft({ ...d.template, checklistText: (d.template.checklist || []).join("\n") });
      })
      .catch((e) => alive && setError(errorText(e)));
    return () => {
      alive = false;
    };
  }, [id, revision]);
  const t = data?.template,
    canEdit = Boolean(data?.permissions?.edit),
    zone = context.settings.company_timezone;
  async function save(e) {
    e.preventDefault();
    const problem = draft.recurrence ? ruleProblem(draft.recurrence) : "";
    if (problem) return setError(problem);
    const args = {
      template_id: t.id,
      version: t.version,
      title: draft.title.trim(),
      description: draft.description || "",
      priority: draft.priority,
      category_id: draft.category_id || null,
      estimated_minutes: Number(draft.estimated_minutes) || 30,
      checklist: draft.checklistText.split("\n").map((x) => x.trim()).filter(Boolean),
      recurrence: draft.recurrence || null,
    };
    if ((draft.assigned_to_employee_id ?? null) !== (t.assigned_to_employee_id ?? null)) args.assigned_to_employee_id = draft.assigned_to_employee_id ?? null;
    // РБ-034: the template department reaches future unedited «До виконання» instances (server rule)
    if ((draft.task_department_id ?? null) !== (t.task_department_id ?? null)) args.task_department_id = draft.task_department_id ?? null;
    await run("recurring_update", args);
  }
  return (
    <TasksDialog size="wide" title={t?.title || tr("Періодичне завдання")} onClose={onClose} busy={busy} className="recurring-dialog">
      {error && (
        <p role="alert" className="tk-inline-error">
          {error}
        </p>
      )}
      {!data || !draft ? (
        !error && <TasksStateMessage kind="loading" />
      ) : (
        <div className="recurring-card">
          {data.parent && (
            <nav className="task-crumbs" aria-label={tr("Батьківський шаблон")}>
              <TasksButton className="task-crumb" title={data.parent.title} onClick={() => onOpen(data.parent.id)}>
                ↑ <span className="task-crumb-text">{data.parent.title}</span>
              </TasksButton>
            </nav>
          )}
          <p className="tk-muted">{tr(kindText[data.kind])}</p>
          <TasksSwitch
            checked={t.active}
            disabled={busy || !canEdit}
            onChange={(active) => run("recurring_set_active", { template_id: t.id, version: t.version, active })}
            description={
              !data.effective_active && t.active
                ? tr("Батьківський шаблон неактивний: екземпляри не створюються.")
                : tr("Неактивний шаблон не створює екземплярів; майбутні незавершені екземпляри прибираються зі списків, завершені залишаються.")
            }
          >
            {t.active ? tr("Активне") : tr("Неактивне")}
          </TasksSwitch>
          <form className="tk-form recurring-form" onSubmit={(e) => void save(e).catch((err) => setError(errorText(err)))}>
            <fieldset disabled={!canEdit || busy}>
              <legend className="sr-only">{tr("Шаблон")}</legend>
              <TasksField label={tr("Назва")} required>
                <input value={draft.title} maxLength={300} required onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
              </TasksField>
              <TasksField label={tr("Опис")}>
                <textarea rows={3} value={draft.description} maxLength={20000} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
              </TasksField>
              <div className="recurring-form-grid">
                <TasksField label={tr("Виконавець")}>
                  <select
                    value={draft.assigned_to_employee_id ?? ""}
                    onChange={(e) => setDraft({ ...draft, assigned_to_employee_id: e.target.value ? Number(e.target.value) : null })}
                  >
                    <option value="">{tr("Не призначено (лише для групи)")}</option>
                    {!people.some((p) => p.id === draft.assigned_to_employee_id) && data.assignee && <option value={data.assignee.id}>{data.assignee.name}</option>}
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </TasksField>
                <TasksField label={tr("Пріоритет")}>
                  <select value={draft.priority} onChange={(e) => setDraft({ ...draft, priority: e.target.value })}>
                    {Object.entries(priorities).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </TasksField>
                <TasksField label={tr("Категорія")}>
                  <select value={draft.category_id || ""} onChange={(e) => setDraft({ ...draft, category_id: e.target.value ? Number(e.target.value) : null })}>
                    <option value="">{tr("Без категорії")}</option>
                    {context.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {categoryName(c.id, context.categories)}
                      </option>
                    ))}
                  </select>
                </TasksField>
                <TasksField label={tr("Відділ")}>
                  <select
                    value={draft.task_department_id ?? ""}
                    disabled={!canEdit}
                    onChange={(e) => setDraft({ ...draft, task_department_id: e.target.value ? Number(e.target.value) : null })}
                  >
                    <option value="">{tr("Не вказано")}</option>
                    {(context.departments || [])
                      .filter((dep) => dep.active !== false || dep.id === t.task_department_id)
                      .map((dep) => (
                        <option key={dep.id} value={dep.id} disabled={dep.active === false}>
                          {dep.name}
                          {dep.active === false ? ` ${tr("(архів)")}` : ""}
                        </option>
                      ))}
                  </select>
                </TasksField>
                <TasksField label={tr("Орієнтовний час, хв")}>
                  <input type="number" min="1" max="525600" value={draft.estimated_minutes} onChange={(e) => setDraft({ ...draft, estimated_minutes: e.target.value })} />
                </TasksField>
              </div>
              <TasksField label={tr("Повторення")}>
                <TasksRecurrenceRuleControl value={draft.recurrence} onChange={(r) => setDraft({ ...draft, recurrence: r })} today={context.today} allowNone disabled={!canEdit} />
              </TasksField>
              <TasksField label={tr("Чек-лист")} hint={tr("Один пункт на рядок; копіюється в кожен новий екземпляр.")}>
                <textarea rows={3} value={draft.checklistText} onChange={(e) => setDraft({ ...draft, checklistText: e.target.value })} />
              </TasksField>
              <p className="tk-muted">{tr("Зміни застосовуються лише до майбутніх незавершених екземплярів, які не редагувалися вручну.")}</p>
              {canEdit && (
                <div className="tk-row">
                  <TasksButton type="submit" variant="primary" disabled={busy}>
                    {tr("Зберегти шаблон")}
                  </TasksButton>
                  {data.permissions.delete && (
                    <TasksButton variant="danger" icon="trash" disabled={busy} onClick={() => setConfirmDelete(true)}>
                      {tr("Видалити шаблон")}
                    </TasksButton>
                  )}
                </div>
              )}
            </fieldset>
          </form>
          <section className="task-section">
            <h3 className="task-section-title">
              <TasksIcon name="paperclip" size={17} className="tk-muted" />
              {tr("Вкладення шаблону")}
            </h3>
            <p className="tk-muted">{tr("Файли шаблону доступні в кожному новому екземплярі (лише для перегляду).")}</p>
            <TaskAttachments
              task={{ id: t.id, version: t.version }}
              attachments={files}
              canAttach={canEdit}
              run={run}
              busy={busy}
              zone={zone}
              registerFile={(payload) => run("recurring_file_register", { ...payload, template_id: t.id })}
              removeFile={(file) => run("recurring_file_remove", { template_id: t.id, file_id: file.id })}
            />
          </section>
          <section className="task-section">
            <h3 className="task-section-title">
              <TasksIcon name="subtask" size={17} className="tk-muted" />
              {tr("Підшаблони")}
            </h3>
            <ul className="recurring-children">
              {data.children.map((c) => (
                <li key={c.id}>
                  <TasksButton variant="link" size="sm" onClick={() => onOpen(c.id)}>
                    {c.recurrence && <TasksIcon name="repeat" size={14} />} {c.title}
                  </TasksButton>
                  <small className="tk-muted"> · {c.recurrence ? ruleSummary(c.recurrence) : tr("копіюється / група")}</small>
                </li>
              ))}
            </ul>
            {canEdit &&
              (child ? (
                <form
                  className="tk-form recurring-child-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (child.recurrence && ruleProblem(child.recurrence)) return setError(ruleProblem(child.recurrence));
                    const ok = await run("recurring_create", {
                      parent_id: t.id,
                      template: { title: child.title.trim(), assigned_to_employee_id: child.assigned_to_employee_id || null, recurrence: child.recurrence || null },
                    });
                    if (ok) setChild(null);
                  }}
                >
                  <TasksField label={tr("Назва підшаблону")} required>
                    <input value={child.title} required maxLength={300} onChange={(e) => setChild({ ...child, title: e.target.value })} />
                  </TasksField>
                  <TasksField label={tr("Виконавець")}>
                    <select value={child.assigned_to_employee_id || ""} onChange={(e) => setChild({ ...child, assigned_to_employee_id: e.target.value ? Number(e.target.value) : null })}>
                      <option value="">{tr("Не призначено (лише для групи)")}</option>
                      {people.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </TasksField>
                  <TasksRecurrenceRuleControl value={child.recurrence} onChange={(r) => setChild({ ...child, recurrence: r })} today={context.today} allowNone />
                  <div className="tk-row">
                    <TasksButton type="submit" size="sm" variant="primary" disabled={busy}>
                      {tr("Додати підшаблон")}
                    </TasksButton>
                    <TasksButton size="sm" variant="ghost" onClick={() => setChild(null)}>
                      {tr("Скасувати")}
                    </TasksButton>
                  </div>
                </form>
              ) : (
                <TasksButton size="sm" variant="link" icon="plus" onClick={() => setChild({ title: "", assigned_to_employee_id: t.assigned_to_employee_id, recurrence: null })}>
                  {tr("Додати підшаблон")}
                </TasksButton>
              ))}
          </section>
          <section className="task-section">
            <h3 className="task-section-title">
              <TasksIcon name="calendar" size={17} className="tk-muted" />
              {tr("Екземпляри")}
              {data.next_occurrence && <small className="tk-muted"> · {tr("наступне: {date}", { date: data.next_occurrence.split("-").reverse().join(".") })}</small>}
            </h3>
            {!data.instances.length ? (
              <p className="tk-muted">{tr("Екземплярів ще немає.")}</p>
            ) : (
              <ul className="recurring-instances">
                {data.instances.map((x) => (
                  <li key={x.id}>
                    <span className="task-tree-id">#{x.id}</span> {x.occurrence_date.split("-").reverse().join(".")} · {statuses[x.status] || x.status}
                    {x.edited && <small className="tk-muted"> · {tr("змінено вручну")}</small>}
                    {x.hidden && <small className="tk-muted"> · {tr("прибрано зі списків")}</small>}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="task-section">
            <h3 className="task-section-title">
              <TasksIcon name="history" size={17} className="tk-muted" />
              {tr("Історія шаблону")}
            </h3>
            <ol className="recurring-history">
              {data.events.map((e) => (
                <li key={e.id}>
                  <strong>{e.actor?.name || tr("Система")}</strong> · {tr(eventText[e.event_type] || e.event_type)} · <time dateTime={e.created_at}>{instantLabel(e.created_at, zone)}</time>
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
      {confirmDelete && t && (
        <TasksConfirmationDialog
          danger
          title={tr("Видалити шаблон?")}
          text={tr("Шаблон «{name}» і його підшаблони буде видалено. Майбутні незавершені екземпляри зникнуть зі списків завдань; завершені залишаться.", { name: t.title })}
          confirmLabel={tr("Видалити")}
          busy={busy}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            if (await run("recurring_delete", { template_id: t.id, version: t.version })) {
              setConfirmDelete(false);
              onClose();
            }
          }}
        />
      )}
    </TasksDialog>
  );
}
