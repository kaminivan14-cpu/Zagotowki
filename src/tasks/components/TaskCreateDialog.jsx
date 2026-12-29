import { useEffect, useRef, useState } from "react";
import { errorText, read } from "../client";
import { moveTargets, sprintTitle, quarterLabel } from "../sprints";
import TasksDialog from "./ui/TasksDialog";
// TODO: Disabled — the legacy editor stylesheet (task-editor / editor-actions) broke the dialog header and footer
// layout; the create dialog is styled by components/task-workspace.css only.
// import "../workspace.css";
import { priorities, categoryName, statuses } from "../labels.uk";
import { localToInstant, addDays } from "../dateTime";
import TasksRecurrenceRuleControl from "./ui/TasksRecurrenceRuleControl";
import TasksTabs from "./ui/TasksTabs";
import { defaultRule, ruleProblem } from "../../shared/recurringRule";
import { tr } from "../../i18n/runtime";
import { useLocale } from "../../i18n/useLocale";
import TasksButton from "./ui/TasksButton";
import TasksField from "./ui/TasksField";
import TasksIcon from "./ui/TasksIcon";
import TasksSwitch from "./ui/TasksSwitch";
import TasksConfirmationDialog from "./ui/TasksConfirmationDialog";
import TaskSearchSelect from "./TaskSearchSelect";
import { StatusBadge } from "./TaskBadges";
import TasksDateTimePicker from "./ui/TasksDateTimePicker";
import EstimatePicker from "./EstimatePicker";
import MultiPicker from "./MultiPicker";
import TagPicker from "./TagPicker";
import { DepartmentChip } from "./DepartmentChips";
import RichTextEditor from "./RichTextEditor";
import PersonAvatar from "../employees/PersonAvatar";
import { markdownToPlain } from "../richText";
import { useDraft, discardDrafts } from "../drafts";
import { DEFAULT_ESTIMATE } from "../duration";
// РБ-027: one «Створити» form with a type selector — Звичайне завдання (default) · Періодичне завдання · Процес.
// Title, description and assignee are shared inputs that stay mounted, so switching the type never loses them.
// РБ-022: ordinary tasks have no recurrence any more; recurrence lives only in recurring templates.
const localDayOf = (iso, zone) => new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const createTypes = [
  ["ordinary", "Звичайне завдання"],
  ["recurring", "Періодичне завдання"],
  ["process", "Процес"],
];
// Create Task dialog (РБ-006): fixed header, one scrollable body (sections on the left, task parameters on
// the right) and a fixed footer. Every previous field, default, validation and side effect is preserved; the
// parent-task field (РБ-008) and real subtasks (РБ-004) were added. Follow-up operations (subtasks,
// checklist, dependencies, comment) run after the task is created and can be retried safely.
function CreateSection({ icon, title, optional = false, hint, children }) {
  return (
    <section className="tk-create-section">
      <header className="tk-create-section-head">
        <h3>
          <TasksIcon name={icon} size={18} />
          <span>{title}</span>
          {optional && <small>({tr("необов’язково")})</small>}
        </h3>
        {hint && <p>{hint}</p>}
      </header>
      {children}
    </section>
  );
}
export default function TaskCreateDialog({
  context,
  people,
  run,
  busy,
  onClose,
  initialPlannedDate,
  initialEmployeeId,
  initialParent,
  initialType = "ordinary",
  // Stage 4 (У-038): the sprint the dialog was opened from («+ Завдання» in a sprint header) or "backlog"
  initialSprint,
  onRecurringCreated,
  onProcessDraft,
  onTaskCreated,
}) {
  useLocale();
  const canProcess = context.capabilities.includes("processes.manage"),
    [type, setType] = useState(
      initialType === "process" && !canProcess ? "ordinary" : initialType,
    ),
    [rule, setRule] = useState(() => defaultRule(context.today));
  const [error, setError] = useState(""),
    [target, setTarget] = useState(
      String(initialEmployeeId || context.employee_id),
    ),
    [estimate, setEstimate] = useState(DEFAULT_ESTIMATE), // РБ-059: 30 minutes by default
    // Stage 5: departments + participants (РБ-062), «Заплановано на» (РБ-064), the rich description (РБ-065), the deadline
    // of the shared «calendar + time» field (РБ-058), the category (a subtask copies the parent's, РБ-063)
    [departmentIds, setDepartmentIds] = useState([]),
    [participantIds, setParticipantIds] = useState([]),
    // РБ-077: tags of the new task (never copied from the parent: subtasks do not inherit tags)
    [tagIds, setTagIds] = useState([]),
    [plannedFor, setPlannedFor] = useState(null),
    [description, setDescription] = useState(""),
    [category, setCategory] = useState(""),
    [deadline, setDeadline] = useState(() => {
      try {
        return localToInstant(`${addDays(context.today, 7)}T17:00`, context.settings.company_timezone);
      } catch {
        return null;
      }
    }),
    [directory, setDirectory] = useState(null),
    [interrupt, setInterrupt] = useState(false),
    // РБ-026: Backlog tasks may be saved without assignee and deadline. Stage 4 (У-039): Backlog = no sprint and no deadline.
    [backlog, setBacklog] = useState(initialSprint === "backlog"),
    // Stage 4 «Спринт» field: null = automatic by the server rule (deadline month, past → active, none → the sprint of
    // the context / parent, else active); a choice of the user overrides it (У-038)
    [sprints, setSprints] = useState(null),
    [sprintChoice, setSprintChoice] = useState(initialSprint != null && initialSprint !== "backlog" ? Number(initialSprint) : null),
    [deadlineDay, setDeadlineDay] = useState(addDays(context.today, 7)),
    [parent, setParent] = useState(initialParent || null),
    [parentPicker, setParentPicker] = useState(false),
    [dirty, setDirty] = useState(false),
    [confirmClose, setConfirmClose] = useState(false);
  const form = useRef(null),
    progress = useRef({ task: null, index: 0, operations: [] }),
    [saved, setSaved] = useState(false),
    [subtasks, setSubtasks] = useState([]),
    [checklist, setChecklist] = useState([]),
    [dependencies, setDependencies] = useState([]);
  useEffect(() => {
    let live = true;
    read("tasks_people")
      .then((r) => live && setDirectory(Array.isArray(r) ? r : null))
      .catch(() => live && setDirectory(null));
    return () => {
      live = false;
    };
  }, []);
  // РБ-063 / У-058: a chosen parent pre-fills its active departments and category (they can be changed before saving)
  const inheritFrom = async (p) => {
    if (!p) return;
    try {
      const d = await read("tasks_details", { p_task: p.id });
      const active = new Set((context.departments || []).map((x) => Number(x.id)));
      setDepartmentIds((d.departments || []).map((x) => Number(x.id)).filter((id) => active.has(id)));
      const cat = d.task?.category_id;
      setCategory(cat && context.categories.some((c) => c.id === cat) ? String(cat) : "");
    } catch {
      /* the parent is still linked; the server copies its values on its own */
    }
  };
  useEffect(() => {
    if (initialParent) void inheritFrom(initialParent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    let live = true;
    read("tasks_sprints")
      .then((r) => live && setSprints(r))
      .catch(() => live && setSprints(null)); // an older server without sprints: the field is simply not shown
    return () => {
      live = false;
    };
  }, []);
  const sprintToday = sprints?.today || context.today,
    targets = moveTargets(sprints?.sprints || [], sprintToday),
    activeSprint = targets.find((s) => s.state === "active") || targets[0],
    sprintForDay = (day) =>
      !day || day < (activeSprint?.month_start || "") ? activeSprint?.id : targets.find((s) => day >= s.month_start && day <= s.month_end)?.id ?? "new",
    autoSprint = backlog
      ? "backlog"
      : deadlineDay
        ? sprintForDay(deadlineDay)
        : parent
          ? parent.status === "backlog"
            ? "backlog"
            : targets.some((s) => s.id === parent.sprint_id)
              ? parent.sprint_id
              : activeSprint?.id
          : activeSprint?.id,
    sprintValue = backlog ? "backlog" : sprintChoice ?? autoSprint,
    chosenSprint = targets.find((s) => s.id === sprintValue),
    outsideSprint = Boolean(chosenSprint && deadlineDay && deadlineDay >= (activeSprint?.month_start || "") && (deadlineDay < chosenSprint.month_start || deadlineDay > chosenSprint.month_end));
  const canInterrupt = context.capabilities.includes("tasks.interrupt"),
    assignees = people.some((p) => p.id === context.employee_id)
      ? people
      : [{ id: context.employee_id, name: tr("Собі") }, ...people];
  async function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      p = progress.current;
    if (type === "process") {
      // the existing process wizard (Processes section) receives the shared fields
      onProcessDraft?.({ title: f.get("title").trim(), description: markdownToPlain(description) });
      onClose();
      return;
    }
    if (type === "recurring") {
      const problem = ruleProblem(rule);
      if (!f.get("title").trim() || !target || problem) {
        setError(problem || tr("Заповніть обов’язкові поля."));
        return;
      }
      const template = {
        title: f.get("title").trim(),
        description: markdownToPlain(description),
        priority: f.get("priority"),
        category_id: category ? Number(category) : null,
        // recurring templates keep one department (РБ-034); the first chosen one
        ...(departmentIds.length ? { task_department_id: departmentIds[0] } : {}),
        assigned_to_employee_id: Number(target),
        estimated_minutes: Number(estimate),
        checklist: checklist.map((x) => x.trim()).filter(Boolean),
        recurrence: rule,
        // non-recurring subtasks are copied into every instance (РБ-023)
        children: subtasks
          .map((x) => x.trim())
          .filter(Boolean)
          .map((title) => ({ title, assigned_to_employee_id: Number(target) })),
      };
      const result = await run("recurring_create", { template });
      if (!result) return;
      setSaved(true);
      onClose();
      onRecurringCreated?.(result);
      return;
    }
    if (!p.task) {
      const rich = description.trim() ? { description, description_format: "markdown" } : { description: "" };
      const links = {
        ...(departmentIds.length ? { department_ids: departmentIds } : parent ? { department_ids: [] } : {}),
        ...(participantIds.length ? { participant_ids: participantIds } : {}),
        ...(tagIds.length ? { tag_ids: tagIds } : {}),
        ...(plannedFor?.date ? { planned_for_date: plannedFor.date, planned_for_time: plannedFor.time || null } : {}),
      };
      const args = backlog
        ? {
            title: f.get("title").trim(),
            ...rich,
            category_id: category ? Number(category) : null,
            priority: f.get("priority"),
            estimated_minutes: Number(estimate),
            status: "backlog",
            ...links,
            ...(target ? { assigned_to_employee_id: Number(target) } : {}),
            ...(parent ? { parent_task_id: parent.id } : {}),
          }
        : {
            title: f.get("title").trim(),
            ...rich,
            category_id: category ? Number(category) : null,
            priority: f.get("priority"),
            urgency: interrupt ? "critical_now" : "normal",
            estimated_minutes: Number(estimate),
            assigned_to_employee_id: Number(target),
            deadline_at: deadline,
            deadline_is_hard: false,
            planned_date: initialPlannedDate || null,
            // Stage 4: the shown Sprint value (a month beyond the created sprints is created by the server)
            ...(typeof sprintValue === "number" ? { sprint: sprintValue } : {}),
            ...links,
            ...(parent ? { parent_task_id: parent.id } : {}),
          };
      if (
        !args.title ||
        (!backlog && !args.assigned_to_employee_id) ||
        !args.estimated_minutes
      ) {
        setError(tr("Заповніть обов’язкові поля."));
        return;
      }
      const result = await run("create", args);
      if (!result) return;
      p.task = result;
      p.operations = [
        ...subtasks
          .filter((x) => x.trim())
          .map((title) => ({
            action: "create",
            child: true,
            // no deadline: the subtask follows its parent's sprint / Backlog (У-038)
            args: { title: title.trim(), deadline_at: null },
          })),
        ...checklist
          .filter((x) => x.trim())
          .map((text, i) => ({
            action: "checklist_add",
            args: { text, sort_order: i },
          })),
        ...dependencies.map((t) => ({
          action: "dependency",
          args: { depends_on_task_id: t.id },
        })),
        ...(f.get("comment")?.trim()
          ? [{ action: "comment", args: { text: f.get("comment").trim() } }]
          : []),
      ];
      setSaved(true);
    }
    while (p.index < p.operations.length) {
      const op = p.operations[p.index];
      const result = await run(
        op.action,
        op.child
          ? { ...op.args, parent_task_id: p.task.id }
          : { ...op.args, task_id: p.task.id, version: p.task.version },
      );
      if (!result) return;
      if (!op.child) p.task = result;
      p.index++;
    }
    onClose();
    onTaskCreated?.(p.task);
  }
  useDraft("create", dirty && !saved);
  // Closing a form with typed content asks first; an untouched form closes immediately.
  const requestClose = () => {
    if (busy) return;
    if (dirty && !saved) setConfirmClose(true);
    else onClose();
  };
  const listEditor = (items, setItems, label, placeholder, addLabel) => (
    <div className="tk-create-list">
      {items.length > 0 && (
        <ol className="tk-create-items">
          {items.map((text, i) => (
            <li className="tk-create-item" key={i}>
              <span className="tk-create-item-number" aria-hidden="true">
                {i + 1}.
              </span>
              <label className="sr-only" htmlFor={`${label}-${i}`}>
                {label} {i + 1}
              </label>
              <input
                id={`${label}-${i}`}
                value={text}
                maxLength={300}
                required
                placeholder={placeholder}
                onChange={(e) =>
                  setItems((old) =>
                    old.map((x, j) => (j === i ? e.target.value : x)),
                  )
                }
              />
              <TasksButton
                size="sm"
                variant="ghost"
                icon="arrowUp"
                iconOnly
                disabled={i === 0}
                onClick={() =>
                  setItems((old) => {
                    const a = [...old];
                    [a[i - 1], a[i]] = [a[i], a[i - 1]];
                    return a;
                  })
                }
              >
                {`${tr("Перемістити вгору")} ${i + 1}`}
              </TasksButton>
              <TasksButton
                size="sm"
                variant="ghost"
                icon="close"
                iconOnly
                onClick={() => setItems((old) => old.filter((_, j) => j !== i))}
              >
                {`${tr("Видалити")} ${i + 1}`}
              </TasksButton>
            </li>
          ))}
        </ol>
      )}
      <TasksButton
        size="sm"
        variant="link"
        icon="plus"
        className="tk-create-add"
        onClick={() => setItems((old) => [...old, ""])}
      >
        {addLabel}
      </TasksButton>
    </div>
  );
  return (
    <TasksDialog
      hideClose
      plain
      size="wide"
      title={tr("Створити завдання")}
      onClose={requestClose}
      busy={busy}
      onRetry={() => form.current?.requestSubmit()}
      className="tk-create-dialog"
    >
      <form
        ref={form}
        className="tk-create tk-form"
        onInput={() => setDirty(true)}
        onSubmit={(e) => {
          void submit(e).catch((e) => setError(errorText(e)));
        }}
      >
        <header className="tk-create-head">
          <nav className="tk-create-crumbs" aria-label={tr("Шлях")}>
            <span>{tr("Завдання")}</span>
            <TasksIcon name="chevronRight" size={14} />
            <span aria-current="page">{tr("Створити")}</span>
          </nav>
          <h2>{tr("Створити завдання")}</h2>
          <TasksTabs
            variant="pills"
            label={tr("Тип")}
            className="tk-create-type"
            value={type}
            onChange={(v) => {
              setType(v);
              if (v !== "ordinary") setBacklog(false);
              setError("");
            }}
            items={createTypes.map(([id, label]) => ({
              id,
              label: tr(label),
              disabled: busy || saved || (id === "process" && !canProcess),
              title: id === "process" && !canProcess ? tr("Немає дозволу створювати процеси.") : undefined,
            }))}
          />
          <p>
            {type === "recurring"
              ? tr("Шаблон періодичного завдання: система сама створюватиме екземпляри за правилом повторення за місяць до дати.")
              : type === "process"
                ? tr("Назва й опис перейдуть у майстер створення процесу.")
                : tr("Заповніть основну інформацію, за потреби додайте підзавдання та зв’язки.")}
          </p>
        </header>
        <div className="tk-create-body">
          {error && (
            <p role="alert" className="tk-create-message tk-create-error">
              <TasksIcon name="alert" size={16} />
              {error}
            </p>
          )}
          {saved && (
            <p role="status" className="tk-create-message">
              <TasksIcon name="info" size={16} />
              {tr(
                "Завдання створено. Зберігаємо пункти та залежності; у разі помилки повторіть дію.",
              )}
            </p>
          )}
          <fieldset disabled={busy || saved} className="tk-create-grid">
            <legend className="sr-only">{tr("Створити завдання")}</legend>
            <div className="tk-create-main">
              <CreateSection icon="file" title={tr("Основна інформація")}>
                <TasksField label={tr("Назва")} required>
                  <input
                    name="title"
                    required
                    maxLength={300}
                    autoFocus
                    placeholder={tr(
                      "Наприклад: Підготувати меню на наступний тиждень",
                    )}
                  />
                </TasksField>
                <TasksField
                  label={tr("Опис")}
                  hint={tr(
                    "Додайте опис завдання, деталі, очікуваний результат.",
                  )}
                >
                  <RichTextEditor
                    value=""
                    label={tr("Опис")}
                    placeholder={tr("Опишіть завдання…")}
                    onChange={(v) => {
                      setDescription(v);
                      setDirty(true);
                    }}
                  />
                </TasksField>
              </CreateSection>
              {type !== "process" && (
              <CreateSection
                icon="subtask"
                title={tr("Підзавдання")}
                optional
                hint={
                  type === "recurring"
                    ? tr("Підзавдання без власного повторення копіюються в кожен екземпляр.")
                    : tr(
                        "Кожне підзавдання стане окремим завданням зі стандартними параметрами; редагувати його можна після створення.",
                      )
                }
              >
                {listEditor(
                  subtasks,
                  setSubtasks,
                  tr("Підзавдання"),
                  tr("Назва підзавдання"),
                  tr("Додати підзавдання"),
                )}
              </CreateSection>
              )}
              {type !== "process" && (
              <CreateSection icon="check" title={tr("Чек-лист")} optional>
                {listEditor(
                  checklist,
                  setChecklist,
                  tr("Пункт"),
                  tr("Текст пункту"),
                  tr("Додати пункт"),
                )}
              </CreateSection>
              )}
              {type === "ordinary" && (
              <CreateSection
                icon="link"
                title={tr("Залежності")}
                optional
                hint={tr(
                  "Оберіть завдання, які мають бути виконані перед цим.",
                )}
              >
                <TaskSearchSelect
                  exclude={dependencies.map((d) => d.id)}
                  onSelect={(t) => setDependencies((old) => [...old, t])}
                />
                {dependencies.length > 0 && (
                  <ul className="tk-create-dependencies">
                    {dependencies.map((t) => (
                      <li key={t.id}>
                        <span className="task-tree-id">#{t.id}</span>
                        <span className="tk-truncate">{t.title}</span>
                        <StatusBadge status={t.status} />
                        <TasksButton
                          size="sm"
                          variant="ghost"
                          icon="close"
                          iconOnly
                          onClick={() =>
                            setDependencies((old) =>
                              old.filter((d) => d.id !== t.id),
                            )
                          }
                        >
                          {`${tr("Видалити")} ${t.title}`}
                        </TasksButton>
                      </li>
                    ))}
                  </ul>
                )}
              </CreateSection>
              )}
              {type === "ordinary" && (
              <CreateSection icon="comment" title={tr("Коментар")} optional>
                <TasksField
                  label={tr("Коментар")}
                  className="tk-create-comment"
                >
                  <textarea
                    name="comment"
                    maxLength={2000}
                    rows={3}
                    placeholder={tr("Додайте коментар...")}
                  />
                </TasksField>
              </CreateSection>
              )}
            </div>
            {type !== "process" && (
            <aside
              className="tk-create-side"
              aria-labelledby="tk-create-side-title"
            >
              <h3 id="tk-create-side-title" className="tk-create-side-title">
                <TasksIcon name="settings" size={18} />
                {tr("Параметри завдання")}
              </h3>
              <TasksField label={tr("Категорія")}>
                <select name="category_id" value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="">{tr("Без категорії")}</option>
                  {context.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {categoryName(c.id, context.categories)}
                    </option>
                  ))}
                </select>
              </TasksField>
              {/* РБ-062: several departments (palette chips), optional; a subtask starts with the parent's (РБ-063) */}
              <div className="tk-field">
                <span className="tk-field-label">{tr("Відділи")}</span>
                <MultiPicker
                  label={tr("Відділи")}
                  value={departmentIds}
                  selected={(context.departments || []).filter((d) => departmentIds.includes(Number(d.id)))}
                  options={(context.departments || []).filter((d) => d.active !== false).map((d) => ({ id: d.id, label: d.name }))}
                  addLabel={tr("Обрати відділи")}
                  renderChip={(d, remove) => <DepartmentChip department={d} onRemove={remove} />}
                  onChange={(ids) => {
                    setDepartmentIds(ids.map(Number));
                    setDirty(true);
                  }}
                />
              </div>
              {type === "ordinary" && (
                <div className="tk-field">
                  <span className="tk-field-label">{tr("Теги")}</span>
                  <TagPicker
                    value={tagIds}
                    tags={context.tags || []}
                    directory={context.tag_directory || []}
                    canCreate={(context.capabilities || []).includes("tags.create") || (context.capabilities || []).includes("dictionaries.manage")}
                    onCreate={async (name) => {
                      let failure = null;
                      const tag = await run("tag_create", { name }, { onError: (e) => (failure = e) });
                      if (!tag) throw new Error(errorText(failure || new Error("PENDING_OPERATION")));
                      return tag;
                    }}
                    onChange={(ids) => {
                      setTagIds(ids.map(Number));
                      setDirty(true);
                    }}
                  />
                </div>
              )}
              {type === "ordinary" && (
                <div className="tk-field">
                  <span className="tk-field-label">{tr("Учасники")}</span>
                  <MultiPicker
                    label={tr("Учасники")}
                    value={participantIds}
                    selected={(directory || people).filter((p) => participantIds.includes(Number(p.id)))}
                    options={(directory || people).map((p) => ({ id: p.id, label: p.name }))}
                    addLabel={tr("Обрати учасників")}
                    emptyText={tr("Немає")}
                    renderChip={(p, remove) => (
                      <span className="tk-person-chip">
                        <PersonAvatar person={p} size={20} />
                        <span>{p.name}</span>
                        {remove && (
                          <button type="button" className="tk-dept-chip-remove" aria-label={tr("Прибрати учасника {name}", { name: p.name })} onClick={remove}>
                            ×
                          </button>
                        )}
                      </span>
                    )}
                    onChange={(ids) => {
                      setParticipantIds(ids.map(Number));
                      setDirty(true);
                    }}
                  />
                </div>
              )}
              {type === "ordinary" && (
              <TasksField label={tr("Статус")}>
                <select
                  name="initial_status"
                  value={backlog ? "backlog" : "new"}
                  onChange={(e) => {
                    const next = e.target.value === "backlog";
                    setBacklog(next);
                    setSprintChoice(null);
                    if (next) setInterrupt(false);
                  }}
                >
                  <option value="new">{statuses.todo}</option>
                  <option value="backlog">{statuses.backlog}</option>
                </select>
              </TasksField>
              )}
              {type === "ordinary" && sprints && (
                <TasksField
                  label={tr("Спринт")}
                  hint={outsideSprint ? tr("Дедлайн поза місяцем спринту — завдання лишиться у вибраному спринті.") : undefined}
                >
                  <select
                    name="sprint"
                    value={String(sprintValue ?? "")}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === "backlog") {
                        setBacklog(true);
                        setInterrupt(false);
                        setSprintChoice(null);
                      } else {
                        setBacklog(false);
                        setSprintChoice(v === "new" ? null : Number(v));
                      }
                    }}
                  >
                    {targets.map((s) => (
                      <option key={s.id} value={s.id}>
                        {sprintTitle(s)} · {quarterLabel(s)}
                        {s.state === "active" ? ` · ${tr("Активний")}` : ""}
                      </option>
                    ))}
                    {sprintValue === "new" && <option value="new">{tr("Місяць дедлайну (спринт буде створено)")}</option>}
                    <option value="backlog">{tr("Беклог")}</option>
                  </select>
                </TasksField>
              )}
              <TasksField label={tr("Пріоритет")} required>
                <select name="priority" required defaultValue="medium">
                  {Object.entries(priorities).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </TasksField>
              <TasksField label={tr("Виконавець")} required={!backlog}>
                <select
                  required={!backlog}
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                >
                  {backlog && <option value="">{tr("Не призначено")}</option>}
                  {assignees.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.id === context.employee_id ? tr("Собі") : p.name}
                    </option>
                  ))}
                </select>
              </TasksField>
              {type === "recurring" && (
                <div className="tk-create-group">
                  <span className="tk-create-group-title">
                    <TasksIcon name="repeat" size={16} />
                    {tr("Повторення")}
                  </span>
                  <TasksRecurrenceRuleControl value={rule} onChange={setRule} today={context.today} />
                </div>
              )}
              <div className="tk-create-pair">
                {type === "ordinary" && (
                <TasksField
                  label={tr("Дедлайн")}
                  hint={
                    backlog
                      ? tr("У беклозі завдання не мають дедлайну (У-039).")
                      : `${tr("Часовий пояс")}: ${context.settings.company_timezone}`
                  }
                >
                  {backlog ? (
                    <span className="tk-muted">{tr("Без дедлайну")}</span>
                  ) : (
                    <TasksDateTimePicker
                      mode="instant"
                      label={tr("Дедлайн")}
                      value={deadline}
                      zone={context.settings.company_timezone}
                      today={context.today}
                      placeholder={tr("Без дедлайну")}
                      onChange={(v) => {
                        setDeadline(v);
                        setDeadlineDay(v ? localDayOf(v, context.settings.company_timezone) : null);
                        setDirty(true);
                      }}
                    />
                  )}
                </TasksField>
                )}
                <TasksField label={tr("Орієнтовний час")} required>
                  <EstimatePicker
                    value={estimate}
                    onChange={(m) => {
                      setEstimate(m);
                      setDirty(true);
                    }}
                  />
                </TasksField>
              </div>
              {type === "ordinary" && (
                <TasksField label={tr("Заплановано на")} hint={tr("Коли саме ви плануєте це зробити; дедлайн і спринт від цього не змінюються.")}>
                  <TasksDateTimePicker
                    mode="date-time"
                    label={tr("Заплановано на")}
                    value={plannedFor}
                    zone={context.settings.company_timezone}
                    today={context.today}
                    placeholder={tr("Не заплановано")}
                    onChange={(v) => {
                      setPlannedFor(v);
                      setDirty(true);
                    }}
                  />
                </TasksField>
              )}
              {canInterrupt && !backlog && type === "ordinary" && (
                <div className="tk-create-group">
                  <TasksSwitch
                    checked={interrupt}
                    onChange={setInterrupt}
                    description={tr(
                      "Дозволяє тимчасово зупинити виконання поточних завдань.",
                    )}
                  >
                    {tr("Переривання роботи")}
                  </TasksSwitch>
                  {interrupt && (
                    <label className="tk-check tk-create-confirm">
                      <input type="checkbox" required />
                      {tr("Підтверджую негайне переривання поточної роботи")}
                    </label>
                  )}
                </div>
              )}
              {/* РБ-022: «Циклічність» removed from ordinary tasks; use the «Періодичне завдання» type. */}
              {type === "ordinary" && (
              <div className="tk-create-group">
                <span className="tk-create-group-title">
                  <TasksIcon name="subtask" size={16} />
                  {tr("Батьківське завдання")}
                </span>
                {parent ? (
                  <div className="task-parent-value">
                    <span className="task-tree-id">#{parent.id}</span>
                    <span className="tk-truncate">{parent.title}</span>
                    <TasksButton
                      size="sm"
                      variant="ghost"
                      icon="close"
                      iconOnly
                      onClick={() => setParent(null)}
                    >
                      {tr("Очистити батьківське завдання")}
                    </TasksButton>
                  </div>
                ) : parentPicker ? (
                  <TaskSearchSelect
                    autoFocus
                    onSelect={(t) => {
                      setParent(t);
                      setParentPicker(false);
                      void inheritFrom(t);
                    }}
                    placeholder={tr("Пошук батьківського завдання...")}
                  />
                ) : (
                  <TasksButton
                    size="sm"
                    variant="link"
                    icon="plus"
                    className="tk-create-add"
                    onClick={() => setParentPicker(true)}
                  >
                    {tr("Обрати батьківське завдання")}
                  </TasksButton>
                )}
              </div>
              )}
            </aside>
            )}
          </fieldset>
        </div>
        <footer className="tk-create-foot">
          <TasksButton disabled={busy} onClick={requestClose}>
            {tr("Скасувати")}
          </TasksButton>
          <TasksButton
            disabled={busy}
            loading={busy}
            variant="primary"
            type="submit"
          >
            {type === "process"
              ? tr("Продовжити в майстрі процесу")
              : type === "recurring"
                ? tr("Створити шаблон")
                : tr(saved ? "Продовжити збереження" : "Створити")}
          </TasksButton>
        </footer>
      </form>
      {confirmClose && (
        <TasksConfirmationDialog
          title={tr("Є незбережені зміни. Закрити без збереження?")}
          text={tr("Введені дані буде втрачено.")}
          confirmLabel={tr("Закрити")}
          cancelLabel={tr("Залишитися")}
          danger
          onConfirm={() => {
            setConfirmClose(false);
            discardDrafts("create");
            onClose();
          }}
          onCancel={() => setConfirmClose(false)}
        />
      )}
    </TasksDialog>
  );
}
