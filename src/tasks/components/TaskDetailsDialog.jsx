import TaskResult from "../admin/TaskResult";
// TODO: Replaced by TaskStatusControl (Stage 3, РБ-030 / РБ-032): start / «Позначити виконаним» became status steps.
// import TaskActions from "./TaskActions";
import TaskStatusControl from "./TaskStatusControl";
import DateTimeInput from "./DateTimeInput";
import { useEffect, useState } from "react";
import TasksDialog from "./ui/TasksDialog";
import { read, errorText } from "../client";
import { duration, priorities, categoryName } from "../labels.uk";
import { instantLabel, localToInstant } from "../dateTime";
import { tr } from "../../i18n/runtime";
import { useLocale } from "../../i18n/useLocale";
import TasksButton from "./ui/TasksButton";
import TasksIcon from "./ui/TasksIcon";
import TasksDropdownMenu from "./ui/TasksDropdownMenu";
import TasksConfirmationDialog from "./ui/TasksConfirmationDialog";
import TasksStateMessage from "./ui/TasksStateMessage";
import PersonAvatar from "../employees/PersonAvatar";
import TasksRecurrenceControl from "./ui/TasksRecurrenceControl";
import { StatusBadge, PriorityBadge, CategoryBadge } from "./TaskBadges";
import DescriptionEditor from "./DescriptionEditor";
import SubtasksSection from "./SubtasksSection";
import TaskAttachments from "./TaskAttachments";
import CommentsSection from "./CommentsSection";
import ActivityTimeline from "./ActivityTimeline";
import ChecklistSection from "./ChecklistSection";
// TODO: Replaced by the status selector (Stage 3): Backlog ↔ До виконання is an ordinary status step now.
// import BacklogControl from "./BacklogControl";
import DeleteTaskDialog from "./DeleteTaskDialog";
import TaskSearchSelect from "./TaskSearchSelect";
import "./task-workspace.css";
import { useSprintMove } from "./useSprintMove";
import { sprintTitle, sprintShort, localDay, deadlineOutsideSprint, isOverdue } from "../sprints";
// One workspace for viewing and editing a task (РБ-012): header with breadcrumb/title/status/actions,
// main column (description, subtasks, checklist, attachments, result, comments, activity) and a
// properties column. Every previous action (start/done, plan, pause, assign, checklist, dependency,
// cancel, comment, history paging) is still available here; saves stay explicit.
function Section({ icon, title, count, children, id }) {
  return (
    <section className="task-section" aria-labelledby={id}>
      <h3 id={id} className="task-section-title">
        <TasksIcon name={icon} size={17} className="tk-muted" />
        {title}
        {count != null && <span className="tk-tab-count">{count}</span>}
      </h3>
      {children}
    </section>
  );
}
// РБ-016 / У-008: Activity starts collapsed on every opening (state is not persisted) and shows the number of
// recorded events; the panel height animates (grid rows) instead of jumping. Comments live outside this block.
function CollapsibleSection({ icon, title, count, children, id }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="task-section task-section-collapsible" aria-labelledby={id}>
      <h3 className="task-section-title">
        <button
          type="button"
          id={id}
          className="task-section-toggle"
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          onClick={() => setOpen((o) => !o)}
        >
          <TasksIcon name={icon} size={17} className="tk-muted" />
          <span>{title}</span>
          {count != null && <span className="tk-tab-count">{count}</span>}
          <TasksIcon name={open ? "chevronUp" : "chevronDown"} size={16} className="task-section-chevron" />
        </button>
      </h3>
      <div id={`${id}-panel`} className={`task-collapse ${open ? "is-open" : ""}`.trim()} inert={open ? undefined : true} aria-hidden={!open}>
        <div className="task-collapse-inner">{open && children}</div>
      </div>
    </section>
  );
}
function Property({ label, children, icon, id }) {
  return (
    <div className="task-prop" id={id}>
      <dt>
        {icon && <TasksIcon name={icon} size={14} />}
        {label}
      </dt>
      <dd>{children}</dd>
    </div>
  );
}
export default function TaskDetailsDialog({
  task,
  context,
  run,
  busy,
  onClose,
  revision,
  people,
  onDetails,
  onOpenTemplate,
  onDeleted,
}) {
  useLocale();
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [titleEdit, setTitleEdit] = useState(null),
    [confirm, setConfirm] = useState(null),
    [parentPicker, setParentPicker] = useState(false),
    [dependencyPicker, setDependencyPicker] = useState(false),
    // Unplanned tasks open with the plan form ready (the planning screen relies on this); planned tasks collapse it.
    [planning, setPlanning] = useState(!task.deepLink && !task.planned_date),
    // a refused / failed header action (timer, …): shown once, floating under the actions (no layout shift)
    [actionError, setActionError] = useState(null),
    // Stage 4: the sprint list (Спринт field, РБ-046) and the «Перенести в спринт …?» prompt after a deadline change (П-21)
    [sprints, setSprints] = useState(null),
    [sprintPrompt, setSprintPrompt] = useState(null),
    [now] = useState(() => Date.now());
  useEffect(() => {
    let alive = true;
    read("tasks_sprints")
      .then((r) => alive && setSprints(r))
      .catch(() => alive && setSprints(null));
    return () => {
      alive = false;
    };
  }, [revision]);
  useEffect(() => {
    let alive = true;
    read("tasks_details", { p_task: task.id })
      .then((d) => {
        if (alive) {
          setData(d);
          setError("");
        }
      })
      .catch((e) => {
        if (alive) setError(errorText(e));
      });
    return () => {
      alive = false;
    };
  }, [task.id, revision]);
  // Older mocks/consumers may return only task/checklist/events; default the rest so the workspace renders.
  const d = data && {
    ancestors: [],
    children: [],
    children_hidden: 0,
    incomplete_children: 0,
    attachments: [],
    dependencies: [],
    permissions: {},
    checklist: [],
    events: [],
    progress: null,
    parent: null,
    ...data,
  };
  const t = d?.task,
    zone = context.settings.company_timezone,
    perms = d?.permissions || {},
    categories = context.category_history || context.categories || [],
    final =
      t && (["completed", "cancelled"].includes(t.status) || t.deleted_at),
    editable = Boolean(perms.edit) && !final,
    backlog = t?.status === "backlog",
    // tasks_details before 202611190001 has no separate checklist rights: the edit right applied.
    canChecklist = perms.checklist ?? editable,
    canToggle = perms.checklist_toggle ?? !t?.deleted_at;
  // Secondary / destructive task actions of the «⋯» menu (closing is the dialog's × only). Cancelling is a status now
  // (selector, П-9); deleting is refused by the server only while a timer runs on the task.
  const menuItems = t
    ? [
        perms.delete && !t.deleted_at && !d.timer?.running
          ? { label: tr("Видалити завдання"), icon: "trash", danger: true, onSelect: () => setConfirm("delete") }
          : null,
      ].filter(Boolean)
    : [];
  const checklistOpen = d ? d.checklist.filter((c) => !c.completed).length : 0;
  // «Додатковий час не буде записано» only when no time was ever recorded on the task (no timer session)
  const timeRecorded = Boolean(d?.timer ? d.timer.sessions > 0 : Number(t?.actual_minutes) > 0);
  // РБ-050 / У-031: the shared overdue rule — never Done, Cancelled, On hold or Backlog
  const overdue = Boolean(t && !t.deleted_at && isOverdue(t, now));
  const sprintList = sprints?.sprints || [],
    sprintsById = new Map(sprintList.map((s) => [s.id, s])),
    currentSprint = d?.sprint || (t?.sprint_id ? sprintsById.get(t.sprint_id) : null);
  const move = useSprintMove({ run, sprints: sprintList, today: sprints?.today, zone: context.settings.company_timezone, rowsById: t ? new Map([[t.id, t]]) : new Map() });
  // the assignee starts / stops the timer; a timer still running on a closed task can always be stopped (status changes
  // never stop it, У-023)
  const timerAllowed = Boolean(t && t.assigned_to_employee_id === context.employee_id && d.timer && (!final || d.timer.mine));
  const goTo = (id) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
    el?.closest("section")?.querySelector("button, a, input")?.focus({ preventScroll: true });
  };
  // a business refusal names the place to fix it (РБ-031)
  const errorAction = (code) =>
    code === "SUBTASKS_INCOMPLETE"
      ? { label: tr("Перейти до підзавдань"), onClick: () => goTo("task-section-subtasks") }
      : code === "DEPENDENCY_INCOMPLETE"
        ? { label: tr("Перейти до залежностей"), onClick: () => goTo("task-prop-dependencies") }
        : code === "ASSIGNEE_REQUIRED"
          ? { label: tr("Обрати виконавця"), onClick: () => goTo("task-prop-assignee") }
          : null;
  // the open task and (D-106) each of its subtasks: same command, the subtask's own id / version
  // opts.confirm: Stage 4 (У-039) — the deadline is cleared on the way to Backlog only after confirmation
  const changeStatus = async (status, reason, opts, target = t) => {
    let failure = null;
    const ok = await run("status", { task_id: target.id, version: target.version, status, ...(reason ? { reason } : {}), ...(opts?.confirm ? { confirm: true } : {}) }, { onError: (e) => (failure = e) });
    return ok ? null : failure || new Error("PENDING_OPERATION");
  };
  const runInline = async (action, args) => {
    setActionError(null);
    let failure = null;
    const ok = await run(action, args, { onError: (e) => (failure = e) });
    if (!ok && failure) setActionError(Object.assign(failure, { retry: () => runInline(action, args) }));
    return ok;
  };
  const update = (fields) =>
    run("update", { task_id: t.id, version: t.version, ...fields });
  const open = (child) => onDetails?.({ id: child.id, title: child.title });
  const deadlineForm = async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    let deadline;
    try {
      deadline = f.get("deadline") ? localToInstant(f.get("deadline"), zone) : null; // Stage 4: a sprint task may have none
    } catch (err) {
      setError(errorText(err));
      return;
    }
    const result = await update({ deadline_at: deadline });
    // П-21: a deadline in another month offers the move («Так» / «Залишити»); the task never moves by itself
    if (result && deadline && currentSprint && result.status !== "backlog" && !["completed", "cancelled"].includes(result.status)) {
      const day = localDay(deadline, zone);
      if (day < currentSprint.month_start || day > currentSprint.month_end) {
        // the server creates a missing month together with the new deadline (У-036): read the list again for it
        const fresh = await read("tasks_sprints").catch(() => null),
          list = fresh?.sprints || sprintList;
        if (fresh) setSprints(fresh);
        const month = `${day.slice(0, 7)}-01`,
          target = list.find((s) => s.month_start === month && s.state !== "completed"),
          activeOne = list.find((s) => s.state === "active");
        const dest = target || (activeOne && month < activeOne.month_start ? activeOne : null);
        if (!dest || dest.id !== currentSprint.id)
          setSprintPrompt({ task: result, sprint: dest, month: { year: Number(day.slice(0, 4)), month: Number(day.slice(5, 7)) } });
      }
    }
  };
  return (
    <TasksDialog
      plain
      size="wide"
      title={t?.title || task.title}
      onClose={onClose}
      busy={busy}
      className="task-workspace-dialog"
    >
      {error && (
        <p role="alert" className="tk-inline-error">
          {error}
        </p>
      )}
      {d?.deleted ? (
        // РБ-020: a notification about a deleted task opens this state instead of an error.
        <TasksStateMessage
          kind="empty"
          title={tr("Завдання видалено")}
          text={tr("«{name}» видалено. Його може відновити автор видалення, директор або адміністратор протягом 30 днів.", { name: d.task?.title || task.title })}
        />
      ) : !t ? (
        !error && <TasksStateMessage kind="loading" />
      ) : (
        <div className="task-workspace">
          <header className="task-workspace-head">
            {/* РБ-030 row 1: number + title on the left, the actions on the right in the same row */}
            <div className="task-workspace-titlebar">
              {d.ancestors.length > 0 && (
                <nav className="task-crumbs" aria-label={tr("Батьківські завдання")}>
                  {d.ancestors.map((a) => (
                    <span key={a.id}>
                      <TasksButton type="button" className="task-crumb" title={a.title} onClick={() => open(a)}>
                        <span className="task-crumb-text">{a.title}</span>
                      </TasksButton>
                      <TasksIcon name="chevronRight" size={14} />
                    </span>
                  ))}
                </nav>
              )}
              {titleEdit !== null ? (
                <form
                  className="tk-form task-title-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (titleEdit.trim() && (await update({ title: titleEdit.trim() }))) setTitleEdit(null);
                  }}
                >
                  <input
                    aria-label={tr("Назва")}
                    value={titleEdit}
                    maxLength={300}
                    required
                    autoFocus
                    onChange={(e) => setTitleEdit(e.target.value)}
                    onKeyDown={(e) => e.key === "Escape" && setTitleEdit(null)}
                  />
                  <TasksButton size="sm" variant="primary" type="submit" disabled={busy}>
                    {tr("Зберегти")}
                  </TasksButton>
                  <TasksButton size="sm" variant="ghost" onClick={() => setTitleEdit(null)}>
                    {tr("Скасувати")}
                  </TasksButton>
                </form>
              ) : (
                <h2 className="task-workspace-title">
                  <span className="task-tree-id task-title-id">#{t.id}</span>
                  <span className="task-title-text">{t.title}</span>
                  {editable && (
                    <TasksButton size="sm" variant="ghost" icon="edit" iconOnly onClick={() => setTitleEdit(t.title)} disabled={busy}>
                      {tr("Редагувати назву")}
                    </TasksButton>
                  )}
                </h2>
              )}
              <div className="task-workspace-actions" role="group" aria-label={tr("Дії із завданням")}>
                {!t.deleted_at && (
                  <TaskStatusControl
                    mode="next"
                    task={t}
                    perms={perms}
                    busy={busy}
                    checklistOpen={checklistOpen}
                    timeRecorded={timeRecorded}
                    onSubmit={changeStatus}
                    errorAction={errorAction}
                  />
                )}
                {timerAllowed && (
                  <TasksButton
                    size="sm"
                    variant={d.timer?.mine ? "primary" : "ghost"}
                    icon="clock"
                    disabled={busy}
                    aria-pressed={Boolean(d.timer?.mine)}
                    title={tr("Таймер обліку часу; статус він не змінює.")}
                    onClick={() => runInline(d.timer?.mine ? "timer_stop" : "timer_start", { task_id: t.id, version: t.version })}
                  >
                    {d.timer?.mine ? tr("Зупинити таймер") : tr("Запустити таймер")}
                  </TasksButton>
                )}
                {menuItems.length > 0 && <TasksDropdownMenu label={tr("Дії із завданням")} items={menuItems} />}
                {actionError && (
                  <div className="task-header-error" role="alert">
                    <TasksIcon name="alert" size={16} />
                    <span>{errorText(actionError)}</span>
                    {!/^(P0001|42501|23\d{3}|22\w{3})$/.test(actionError.code || "") && actionError.retry && (
                      <TasksButton size="sm" onClick={actionError.retry} disabled={busy}>
                        {tr("Повторити")}
                      </TasksButton>
                    )}
                    <TasksButton size="sm" variant="ghost" icon="close" iconOnly onClick={() => setActionError(null)}>
                      {tr("Закрити")}
                    </TasksButton>
                  </div>
                )}
              </div>
            </div>
            {/* РБ-030 row 2: status (with its selector), priority, category, the subtasks warning */}
            <div className="task-workspace-badges">
              {t.deleted_at ? (
                <StatusBadge status={t.status} deleted />
              ) : (
                <TaskStatusControl
                  task={t}
                  perms={perms}
                  busy={busy}
                  overdue={overdue}
                  checklistOpen={checklistOpen}
                  timeRecorded={timeRecorded}
                  onSubmit={changeStatus}
                  errorAction={errorAction}
                />
              )}
              <PriorityBadge priority={t.priority} />
              <CategoryBadge category={t.category_id ? { id: t.category_id, name: categoryName(t.category_id, categories) } : null} />
              {t.urgency !== "normal" && <span className="tk-badge tk-badge-red">{tr("Терміново")}</span>}
              {d.process_root && (
                <span className="tk-badge tk-badge-blue task-process-root-badge" title={tr("Запуск процесу: кроки — підзавдання цього завдання.")}>
                  <TasksIcon name="processes" size={13} />
                  {tr("Процес")}
                </span>
              )}
              {d.incomplete_children > 0 && !final && (
                <TasksButton
                  variant="ghost"
                  size="sm"
                  className="task-subtasks-warning"
                  title={tr("Завершення батьківського завдання заблоковано, доки є незавершені підзавдання.")}
                  onClick={() => goTo("task-section-subtasks")}
                >
                  <span className="tk-badge tk-badge-amber">
                    <TasksIcon name="alert" size={13} />
                    {tr("Незавершених підзавдань: {n}", { n: d.incomplete_children })}
                  </span>
                </TasksButton>
              )}
            </div>
            {t.deleted_at && <p className="tk-inline-error">{tr("Завдання видалено. Дані доступні лише для перегляду.")}</p>}
          </header>
          <div className="task-workspace-body">
            <div className="task-workspace-main">
              <Section
                icon="file"
                title={tr("Опис")}
                id="task-section-description"
              >
                <DescriptionEditor
                  value={t.description}
                  canEdit={editable}
                  busy={busy}
                  onSave={(description) => update({ description })}
                />
              </Section>
              <Section
                icon="subtask"
                title={tr("Підзавдання")}
                id="task-section-subtasks"
                count={
                  d.progress ? `${d.progress.done}/${d.progress.total}` : null
                }
              >
                <SubtasksSection
                  task={t}
                  items={d.children}
                  hidden={d.children_hidden}
                  progress={d.progress}
                  canCreate={
                    !t.deleted_at &&
                    (context.capabilities.includes("tasks.create.self") ||
                      context.capabilities.includes("tasks.assign"))
                  }
                  run={run}
                  busy={busy}
                  onOpen={open}
                  onStatus={t.deleted_at ? undefined : (child, status, reason, opts) => changeStatus(status, reason, opts, child)}
                  zone={zone}
                  sprintOf={sprints ? (child) => (child.sprint_id ? sprintShort(sprintsById.get(child.sprint_id)) : child.status === "backlog" ? tr("Беклог") : null) : undefined}
                />
              </Section>
              {(d.checklist.length > 0 || (canChecklist && !final)) && (
                <Section
                  icon="check"
                  title={tr("Чек-лист")}
                  id="task-section-checklist"
                  count={
                    d.checklist.length
                      ? `${d.checklist.filter((c) => c.completed).length}/${d.checklist.length}`
                      : null
                  }
                >
                  <ChecklistSection
                    task={t}
                    items={d.checklist}
                    canEdit={canChecklist && !final}
                    canToggle={canToggle && !final}
                    run={run}
                    busy={busy}
                  />
                </Section>
              )}
              <Section
                icon="paperclip"
                title={tr("Вкладення")}
                id="task-section-attachments"
                count={d.attachments.length + (d.template_attachments?.length || 0) || null}
              >
                {d.template_attachments?.length > 0 && (
                  // D-63: files of the recurring template, read-only in this instance
                  <div className="task-template-files">
                    <small className="tk-muted">{tr("З шаблону періодичного завдання")}</small>
                    <TaskAttachments task={t} attachments={d.template_attachments.map((f) => ({ ...f, can_remove: false }))} canAttach={false} run={run} busy={busy} zone={zone} />
                  </div>
                )}
                <TaskAttachments
                  task={t}
                  attachments={d.attachments}
                  canAttach={Boolean(perms.attach)}
                  run={run}
                  busy={busy}
                  zone={zone}
                />
              </Section>
              {/* a process root has no step definition, hence no step result (РБ-039) */}
              {t.source_type === "process" && !d.process_root && (
                <Section
                  icon="flag"
                  title={tr("Результат процесу")}
                  id="task-section-result"
                >
                  <TaskResult
                    task={t}
                    run={run}
                    busy={busy}
                    revision={revision}
                  />
                </Section>
              )}
              <Section
                icon="comment"
                title={tr("Коментарі")}
                id="task-section-comments"
                count={
                  d.events.filter((e) => e.event_type === "COMMENT_ADDED")
                    .length || null
                }
              >
                <CommentsSection
                  task={t}
                  events={d.events}
                  run={run}
                  busy={busy}
                  zone={zone}
                />
              </Section>
              <CollapsibleSection
                icon="history"
                title={tr("Активність")}
                count={d.events_total ?? d.events.length}
                id="task-section-activity"
              >
                <ActivityTimeline
                  sprintPath={d.sprint_path}
                  events={d.events}
                  zone={zone}
                  people={people}
                  categories={categories}
                  busy={busy}
                  hasMore={d.events.length >= 100}
                  onMore={async () => {
                    try {
                      const more = await read("tasks_events", {
                        p_task: t.id,
                        p_before: Math.min(...d.events.map((e) => e.id)),
                      });
                      setData((old) => ({
                        ...old,
                        events: [...more.events, ...old.events],
                      }));
                    } catch (e) {
                      setError(errorText(e));
                    }
                  }}
                />
              </CollapsibleSection>
            </div>
            <aside className="task-workspace-props">
              <dl className="task-props">
                <Property label={tr("Статус")} icon="flag">
                  <StatusBadge
                    status={t.status}
                    deleted={Boolean(t.deleted_at)}
                  />
                  {d.timer?.running && <small className="tk-muted">{tr("Таймер запущено")}</small>}
                </Property>
                <Property label={tr("Пріоритет")} icon="arrowUp">
                  {editable ? (
                    <select
                      aria-label={tr("Пріоритет")}
                      value={t.priority}
                      disabled={busy}
                      onChange={(e) => update({ priority: e.target.value })}
                    >
                      {Object.entries(priorities).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <PriorityBadge priority={t.priority} />
                  )}
                </Property>
                <Property label={tr("Виконавець")} icon="user" id="task-prop-assignee">
                  {/* РБ-038: same rule as any task (process steps included); the server refuses only while a timer runs */}
                  {perms.assign && !final && !d.timer?.running ? (
                    <select
                      aria-label={tr("Новий виконавець")}
                      value={t.assigned_to_employee_id ?? ""}
                      disabled={busy}
                      onChange={(e) =>
                        run("assign", {
                          task_id: t.id,
                          version: t.version,
                          assigned_to_employee_id: Number(e.target.value),
                        })
                      }
                    >
                      {t.assigned_to_employee_id == null && (
                        <option value="" disabled>
                          {tr("Не призначено")}
                        </option>
                      )}
                      {!people.some(
                        (p) => p.id === t.assigned_to_employee_id,
                      ) &&
                        d.assignee && (
                          <option value={t.assigned_to_employee_id}>
                            {d.assignee.name}
                          </option>
                        )}
                      {people.map((p) => (
                        <option value={p.id} key={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="tk-person">
                      <PersonAvatar
                        person={d.assignee || { name: "?" }}
                        size={24}
                      />
                      <span>{d.assignee?.name || tr("Не призначено")}</span>
                    </span>
                  )}
                </Property>
                <Property label={tr("Автор")} icon="user">
                  <span className="tk-person">
                    <PersonAvatar
                      person={d.creator || { name: "?" }}
                      size={24}
                    />
                    <span>{d.creator?.name || "—"}</span>
                  </span>
                </Property>
                <Property label={tr("Дедлайн")} icon="calendar">
                  {editable ? (
                    <form
                      className="tk-form task-inline-form"
                      onSubmit={deadlineForm}
                    >
                      {overdue && (
                        <span className="task-deadline-overdue" title={tr("Дедлайн минув; статус не змінюється")}>
                          <TasksIcon name="clock" size={14} />
                          <span className="sr-only">{tr("прострочено")}</span>
                        </span>
                      )}
                      <DateTimeInput
                        key={t.deadline_at}
                        aria-label={tr("Дедлайн")}
                        name="deadline"
                        type="datetime-local"
                        defaultValue={
                          t.deadline_at ? toLocalInput(t.deadline_at, zone) : ""
                        }
                      />
                      <TasksButton type="submit" size="sm" disabled={busy}>
                        {tr("Зберегти")}
                      </TasksButton>
                    </form>
                  ) : (
                    <span className={overdue ? "task-deadline-overdue" : undefined}>
                      {overdue && <TasksIcon name="clock" size={14} />} {instantLabel(t.deadline_at, zone)}
                      {overdue && <span className="sr-only">{tr("прострочено")}</span>}
                    </span>
                  )}
                </Property>
                {sprints && (
                  <Property label={tr("Спринт")} icon="flag" id="task-prop-sprint">
                    <span className="task-sprint-prop">
                      <strong>{currentSprint ? sprintTitle(currentSprint) : backlog ? tr("Беклог") : final ? tr("До спринтів") : "—"}</strong>
                      {d.sprint_transfer_count > 0 && <span className="sprint-transfer">↪ {d.sprint_transfer_count}</span>}
                      {currentSprint && deadlineOutsideSprint({ ...t, overdue }, currentSprint, zone) && (
                        <span className="sprint-deadline-warning" title={tr("Дедлайн поза місяцем спринту «{name}»", { name: sprintTitle(currentSprint) })}>
                          <TasksIcon name="alert" size={13} /> {tr("дедлайн поза місяцем спринту")}
                        </span>
                      )}
                      {editable && !t.deleted_at && (
                        <select
                          aria-label={tr("Перемістити в спринт")}
                          value=""
                          onChange={(e) => {
                            const v = e.target.value;
                            if (v) void move.request([t.id], v === "backlog" ? "backlog" : Number(v));
                          }}
                        >
                          <option value="">{tr("Перемістити в спринт…")}</option>
                          {move.targets.filter((s) => s.id !== currentSprint?.id).map((s) => (
                            <option key={s.id} value={s.id}>
                              {sprintTitle(s)}
                            </option>
                          ))}
                          {!backlog && !(t.recurring_template_id || ["recurring", "process"].includes(t.source_type)) && <option value="backlog">{tr("Беклог")}</option>}
                        </select>
                      )}
                    </span>
                  </Property>
                )}
                <Property label={tr("Орієнтовний час")} icon="clock">
                  {editable ? (
                    <form
                      className="tk-form task-inline-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const v = new FormData(e.currentTarget).get("minutes");
                        void update({
                          estimated_minutes: v ? Number(v) : null,
                        });
                      }}
                    >
                      <input
                        name="minutes"
                        type="number"
                        min="1"
                        max="525600"
                        aria-label={tr("Орієнтовний час, хв")}
                        defaultValue={t.estimated_minutes || ""}
                        key={t.estimated_minutes}
                      />
                      <TasksButton type="submit" size="sm" disabled={busy}>
                        {tr("Зберегти")}
                      </TasksButton>
                    </form>
                  ) : (
                    duration(t.estimated_minutes)
                  )}
                  <small className="tk-muted">
                    {tr("Фактично")}: {duration(t.actual_minutes)}
                  </small>
                </Property>
                <Property label={tr("Категорія")} icon="category">
                  {editable ? (
                    <select
                      aria-label={tr("Категорія")}
                      value={t.category_id || ""}
                      disabled={busy}
                      onChange={(e) =>
                        update({
                          category_id: e.target.value
                            ? Number(e.target.value)
                            : null,
                        })
                      }
                    >
                      <option value="">{tr("Без категорії")}</option>
                      {context.categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {categoryName(c.id, context.categories)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    categoryName(t.category_id, categories)
                  )}
                </Property>
                <Property label={tr("Відділ")} icon="category" id="task-prop-department">
                  {/* РБ-034: optional; archived departments stay visible «(архів)» but cannot be newly chosen */}
                  {editable ? (
                    <select
                      aria-label={tr("Відділ")}
                      value={t.task_department_id ?? ""}
                      disabled={busy}
                      onChange={(e) =>
                        void runInline("set_department", {
                          task_id: t.id,
                          version: t.version,
                          department_id: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                    >
                      <option value="">{tr("Не вказано")}</option>
                      {d.task_department?.archived && (
                        <option value={d.task_department.id} disabled>
                          {d.task_department.name} {tr("(архів)")}
                        </option>
                      )}
                      {(context.departments || [])
                        .filter((dep) => dep.active !== false)
                        .map((dep) => (
                          <option key={dep.id} value={dep.id}>
                            {dep.name}
                          </option>
                        ))}
                    </select>
                  ) : d.task_department ? (
                    <span>
                      {d.task_department.name}
                      {d.task_department.archived && ` ${tr("(архів)")}`}
                    </span>
                  ) : (
                    <span className="tk-muted">{tr("Не вказано")}</span>
                  )}
                </Property>
                <Property label={tr("Батьківське завдання")} icon="subtask">
                  {d.parent ? (
                    <span className="task-parent-value">
                      <TasksButton
                        type="button"
                        className="task-crumb"
                        title={`#${d.parent.id} ${d.parent.title}`}
                        onClick={() => open(d.parent)}
                      >
                        <span className="task-tree-id">#{d.parent.id}</span>{" "}
                        <span className="task-crumb-text">{d.parent.title}</span>
                      </TasksButton>
                      {editable && (
                        <TasksButton
                          size="sm"
                          variant="ghost"
                          icon="close"
                          iconOnly
                          disabled={busy}
                          onClick={() =>
                            run("set_parent", {
                              task_id: t.id,
                              version: t.version,
                              parent_task_id: null,
                            })
                          }
                        >
                          {tr("Очистити батьківське завдання")}
                        </TasksButton>
                      )}
                    </span>
                  ) : t.parent_task_id ? (
                    <span className="tk-muted">
                      {tr("Батьківське завдання недоступне")}
                    </span>
                  ) : (
                    <span className="tk-muted">{tr("Кореневе завдання")}</span>
                  )}
                  {editable &&
                    (parentPicker ? (
                      <TaskSearchSelect
                        excludeTaskId={t.id}
                        autoFocus
                        placeholder={tr("Пошук батьківського завдання...")}
                        onSelect={async (p) => {
                          if (
                            await run("set_parent", {
                              task_id: t.id,
                              version: t.version,
                              parent_task_id: p.id,
                            })
                          )
                            setParentPicker(false);
                        }}
                      />
                    ) : (
                      <TasksButton
                        size="sm"
                        variant="link"
                        icon="edit"
                        disabled={busy}
                        onClick={() => setParentPicker(true)}
                      >
                        {d.parent
                          ? tr("Змінити батьківське завдання")
                          : tr("Обрати батьківське завдання")}
                      </TasksButton>
                    ))}
                </Property>
                {t.recurring_template_id ? (
                  // РБ-022 / РБ-024: an instance links to its recurring template instead of carrying a rule itself
                  <Property label={tr("Періодичне завдання")} icon="repeat">
                    <span>
                      {tr("Екземпляр на {date}", { date: String(t.recurring_occurrence || "").split("-").reverse().join(".") })}
                      {t.source_metadata?.recurring?.group && <small className="tk-muted"> · ↑ {t.source_metadata.recurring.group.title}</small>}
                    </span>
                    {onOpenTemplate && (
                      <TasksButton size="sm" variant="link" icon="open" onClick={() => onOpenTemplate(t.recurring_template_id)}>
                        {tr("Відкрити шаблон")}
                      </TasksButton>
                    )}
                    {t.recurring_edited && <small className="tk-muted">{tr("Змінено вручну: зміни шаблону цей екземпляр не оновлюють.")}</small>}
                  </Property>
                ) : t.source_metadata?.recurrence?.frequency && t.source_metadata.recurrence.frequency !== "none" ? (
                  // legacy rule kept read-only on old tasks until the РБ-022 migration links them to a template
                  <Property label={tr("Циклічність")} icon="repeat">
                    <TasksRecurrenceControl readOnly value={t.source_metadata.recurrence} />
                  </Property>
                ) : null}
                <Property label={tr("Залежності")} icon="link" id="task-prop-dependencies">
                  {d.dependencies.length ? (
                    <ul className="task-dependency-list">
                      {d.dependencies.map((d) => (
                        <li key={d.id}>
                          <TasksButton
                            type="button"
                            className="task-crumb"
                            title={`#${d.id} ${d.title}`}
                            onClick={() => open(d)}
                          >
                            <span className="task-tree-id">#{d.id}</span>{" "}
                            <span className="task-crumb-text">{d.title}</span>
                          </TasksButton>
                          <StatusBadge status={d.status} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="tk-muted">{tr("Немає")}</span>
                  )}
                  {editable &&
                    !d.timer?.running &&
                    (dependencyPicker ? (
                      <TaskSearchSelect
                        excludeTaskId={t.id}
                        exclude={d.dependencies.map((d) => d.id)}
                        autoFocus
                        onSelect={async (d) => {
                          if (
                            await run("dependency", {
                              task_id: t.id,
                              version: t.version,
                              depends_on_task_id: d.id,
                            })
                          )
                            setDependencyPicker(false);
                        }}
                      />
                    ) : (
                      <TasksButton
                        size="sm"
                        variant="link"
                        icon="plus"
                        disabled={busy}
                        onClick={() => setDependencyPicker(true)}
                      >
                        {tr("Додати залежність")}
                      </TasksButton>
                    ))}
                </Property>
                {![
                  "completed",
                  "cancelled",
                  "in_progress",
                  "pending_approval",
                ].includes(t.status) &&
                  !t.deleted_at && (
                    <Property label={tr("Планування")} icon="planning">
                      <span>
                        {t.planned_date
                          ? t.planned_date.split("-").reverse().join(".")
                          : tr("Не заплановано")}
                        {t.planned_start_at &&
                          ` · ${instantLabel(t.planned_start_at, zone)}`}
                      </span>
                      {planning ? (
                        <form
                          className="tk-form task-plan-form"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const f = new FormData(e.currentTarget);
                            try {
                              const start = localToInstant(
                                f.get("start"),
                                zone,
                              );
                              run("plan", {
                                task_id: t.id,
                                version: t.version,
                                planned_date: f.get("date"),
                                planned_start_at: start,
                                reason: f.get("reason"),
                              }).then((ok) => ok && setPlanning(false));
                            } catch (err) {
                              setError(errorText(err));
                            }
                          }}
                        >
                          <label className="tk-field">
                            <span className="tk-field-label">{tr("Дата")}</span>
                            <DateTimeInput
                              aria-label={tr("Дата")}
                              name="date"
                              type="date"
                              min={context.today}
                              defaultValue={t.planned_date || context.today}
                              required
                            />
                          </label>
                          <label className="tk-field">
                            <span className="tk-field-label">
                              {tr("Фіксований початок")}
                            </span>
                            <DateTimeInput
                              aria-label={tr("Фіксований початок")}
                              name="start"
                              type="datetime-local"
                            />
                          </label>
                          <label className="tk-field">
                            <span className="tk-field-label">
                              {tr("Причина")}
                            </span>
                            <input
                              name="reason"
                              required
                              defaultValue={tr("Планування роботи")}
                            />
                          </label>
                          <small className="tk-muted">
                            {tr("Часовий пояс")}: {zone}
                          </small>
                          <div className="tk-row">
                            <TasksButton
                              type="submit"
                              size="sm"
                              variant="primary"
                              disabled={busy}
                            >
                              {tr("Зберегти дату")}
                            </TasksButton>
                            <TasksButton
                              size="sm"
                              variant="ghost"
                              onClick={() => setPlanning(false)}
                            >
                              {tr("Скасувати")}
                            </TasksButton>
                          </div>
                        </form>
                      ) : (
                        <TasksButton
                          size="sm"
                          variant="link"
                          icon="calendar"
                          disabled={busy}
                          onClick={() => setPlanning(true)}
                        >
                          {t.planned_date ? tr("Перенести") : tr("Запланувати")}
                        </TasksButton>
                      )}
                    </Property>
                  )}
                <Property label={tr("Створено")} icon="clock">
                  {instantLabel(t.created_at, zone)}
                  {t.completed_at && (
                    <small className="tk-muted">
                      {tr("Виконано")}: {instantLabel(t.completed_at, zone)}
                    </small>
                  )}
                </Property>
              </dl>
            </aside>
          </div>
        </div>
      )}
      {move.dialog}
      {sprintPrompt && (
        <TasksConfirmationDialog
          title={tr("Перенести в спринт {name}?", { name: sprintTitle(sprintPrompt.sprint || sprintPrompt.month) })}
          text={
            sprintPrompt.sprint
              ? tr("Новий дедлайн в іншому місяці, ніж спринт «{current}». Статус і дедлайн не зміняться.", { current: currentSprint ? sprintTitle(currentSprint) : "—" })
              : tr("Спринт цього місяця ще створюється планувальником (кілька хвилин). Перенесіть завдання пізніше з поля «Спринт».")
          }
          confirmLabel={sprintPrompt.sprint ? tr("Так") : tr("Зрозуміло")}
          cancelLabel={tr("Залишити")}
          informational={!sprintPrompt.sprint}
          onConfirm={() => {
            const p = sprintPrompt;
            setSprintPrompt(null);
            if (p.sprint) void run("sprint_move", { task_id: p.task.id, version: p.task.version, sprint: p.sprint.id });
          }}
          onCancel={() => setSprintPrompt(null)}
        />
      )}
      {confirm === "cancel" && t && (
        <TasksConfirmationDialog
          title={tr("Скасувати завдання?")}
          text={tr("«{name}» буде скасовано зі збереженням історії.", {
            name: t.title,
          })}
          confirmLabel={tr("Скасувати завдання")}
          cancelLabel={tr("Назад")}
          busy={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={async () => {
            if (await run("cancel", { task_id: t.id, version: t.version })) {
              setConfirm(null);
              onClose();
            }
          }}
        />
      )}
      {confirm === "delete" && t && (
        <DeleteTaskDialog
          task={t}
          run={run}
          busy={busy}
          onCancel={() => setConfirm(null)}
          onDone={(result) => {
            setConfirm(null);
            onDeleted?.(result);
            onClose();
          }}
        />
      )}
    </TasksDialog>
  );
}
function toLocalInput(iso, zone) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
