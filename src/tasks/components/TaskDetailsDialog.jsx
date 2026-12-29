import TaskResult from "../admin/TaskResult";
// TODO: Replaced by TaskStatusControl (Stage 3, РБ-030 / РБ-032): start / «Позначити виконаним» became status steps.
// import TaskActions from "./TaskActions";
import TaskStatusControl from "./TaskStatusControl";
import { useEffect, useRef, useState } from "react";
import TasksDialog from "./ui/TasksDialog";
import { read, errorText } from "../client";
import { priorities, categoryName } from "../labels.uk";
import { instantLabel } from "../dateTime";
import { tr } from "../../i18n/runtime";
import { useLocale } from "../../i18n/useLocale";
import TasksButton from "./ui/TasksButton";
import TasksIcon from "./ui/TasksIcon";
import TasksDropdownMenu from "./ui/TasksDropdownMenu";
import TasksConfirmationDialog from "./ui/TasksConfirmationDialog";
import TasksStateMessage from "./ui/TasksStateMessage";
import TasksDateTimePicker from "./ui/TasksDateTimePicker";
import PersonAvatar from "../employees/PersonAvatar";
import TasksRecurrenceControl from "./ui/TasksRecurrenceControl";
import { StatusBadge, PriorityBadge, CategoryBadge } from "./TaskBadges";
import DescriptionEditor from "./DescriptionEditor";
import SubtasksSection from "./SubtasksSection";
import TaskAttachments from "./TaskAttachments";
import { openTaskFile } from "../attachments";
import CommentsSection from "./CommentsSection";
import ActivityTimeline from "./ActivityTimeline";
import ChecklistSection from "./ChecklistSection";
import TimeTrackingSection from "./TimeTrackingSection";
import DuplicateTaskDialog from "./DuplicateTaskDialog";
import TagPicker from "./TagPicker";
import CopyLinkFeedback from "./CopyLinkFeedback";
import { useCopyLink } from "./useCopyLink";
import EstimatePicker from "./EstimatePicker";
import MultiPicker from "./MultiPicker";
import { DepartmentChip } from "./DepartmentChips";
import { FieldSaveState } from "./FieldSave";
import { useFieldSave } from "./useFieldSave";
// TODO: Replaced by the status selector (Stage 3): Backlog ↔ До виконання is an ordinary status step now.
// import BacklogControl from "./BacklogControl";
import DeleteTaskDialog from "./DeleteTaskDialog";
import TaskSearchSelect from "./TaskSearchSelect";
import "./task-workspace.css";
import { useSprintMove } from "./useSprintMove";
import { sprintTitle, sprintShort, localDay, deadlineOutsideSprint, isOverdue, plannedPast } from "../sprints";
import { useDraft, useHasDrafts, discardDrafts } from "../drafts";
import { TimerSwitchDialog } from "../timer";
import { useTimer, elapsedNow, useTick, LONG_RUN_SECONDS } from "../timerState";
import { clock, formatMinutes } from "../duration";
// One workspace for viewing and editing a task (РБ-012): header with breadcrumb/title/status/actions, main column
// (description, subtasks, checklist, attachments, result, time, comments, activity) and a properties column.
// Stage 5: every right-column field saves itself after a completed change (РБ-058 / У-056) — «Збережено» after the
// server confirmed it, the reason next to the field after a refusal (the field shows the confirmed value again); the
// card's own queue sends one field after the other with the newest task version. Text drafts (title, description,
// comments, time form) are protected when the card is closed (РБ-068). The duplicate status on the right of the header
// is gone (РБ-060): the chip under the title and the «Статус» field change the status.
function Section({ icon, title, count, children, id, className = "" }) {
  return (
    <section className={`task-section ${className}`.trim()} aria-labelledby={id}>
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
function Property({ label, children, icon, id, save }) {
  return (
    <div className="task-prop" id={id}>
      <dt>
        {icon && <TasksIcon name={icon} size={14} />}
        {label}
        <FieldSaveState save={save} />
      </dt>
      <dd>{children}</dd>
    </div>
  );
}
// the card header timer (РБ-069): the same plate as in the app header, with pause / resume / stop; «Запустити таймер»
// when no session of mine runs here (another task → «Зупинити його і запустити тут?»)
function CardTimer({ t, d, context, run, busy, onError }) {
  const { timer, received } = useTimer();
  const mine = timer && timer.task_id === t.id ? timer : null;
  const now = useTick(mine?.state === "running");
  const [switching, setSwitching] = useState(false);
  const final = ["completed", "cancelled"].includes(t.status) || t.deleted_at;
  const assignee = t.assigned_to_employee_id === context.employee_id;
  const act = async (action, args) => {
    let failure = null;
    const ok = await run(action, args, { onError: (e) => (failure = e) });
    if (!ok && failure) onError(Object.assign(failure, { retry: () => act(action, args) }));
    return ok;
  };
  if (mine) {
    const elapsed = elapsedNow(mine, received, now),
      long = mine.state === "running" && elapsed >= LONG_RUN_SECONDS;
    return (
      <span className={`task-timer-plate ${mine.state === "paused" ? "is-paused" : ""} ${long ? "is-long" : ""}`.trim()} role="group" aria-label={tr("Таймер")}>
        <TasksIcon name={mine.state === "paused" ? "pause" : "clock"} size={15} />
        <span className="task-timer-time" title={long ? tr("Таймер працює понад 10 годин. Перевірте, чи не забули його зупинити.") : undefined}>
          {clock(elapsed)}
        </span>
        {mine.state === "paused" ? (
          <TasksButton size="sm" variant="ghost" icon="play" disabled={busy} onClick={() => act("timer_resume", { task_id: t.id })}>
            {tr("Продовжити")}
          </TasksButton>
        ) : (
          <TasksButton size="sm" variant="ghost" icon="pause" disabled={busy} onClick={() => act("timer_pause", { task_id: t.id })}>
            {tr("Пауза")}
          </TasksButton>
        )}
        <TasksButton size="sm" variant="ghost" icon="stop" disabled={busy} onClick={() => act("timer_stop", { task_id: t.id })}>
          {tr("Стоп")}
        </TasksButton>
      </span>
    );
  }
  if (!assignee || final || !d.timer) return d.timer?.running ? <small className="tk-muted">{tr("Таймер запущено")}</small> : null;
  return (
    <>
      <TasksButton
        size="sm"
        variant="ghost"
        icon="clock"
        disabled={busy}
        title={tr("Таймер обліку часу; статус він не змінює.")}
        onClick={() => (timer ? setSwitching(true) : act("timer_start", { task_id: t.id }))}
      >
        {tr("Запустити таймер")}
      </TasksButton>
      {switching && timer && (
        <TimerSwitchDialog
          timer={timer}
          received={received}
          busy={busy}
          onCancel={() => setSwitching(false)}
          onConfirm={async () => {
            setSwitching(false);
            await act("timer_start", { task_id: t.id, switch: true });
          }}
        />
      )}
    </>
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
  const scope = `card:${task.id}`;
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    // РБ-075 / РБ-082: a link to a task the person may not read (or that does not exist) — a clear state, never its data
    [denied, setDenied] = useState(false),
    [titleEdit, setTitleEdit] = useState(null),
    [confirm, setConfirm] = useState(null),
    [parentPicker, setParentPicker] = useState(false),
    [dependencyPicker, setDependencyPicker] = useState(false),
    // a refused / failed header action (timer, …): shown once, floating under the actions (no layout shift)
    [actionError, setActionError] = useState(null),
    // Stage 4: the sprint list (Спринт field, РБ-046) and the «Перенести в спринт …?» prompt after a deadline change (П-21)
    [sprints, setSprints] = useState(null),
    [sprintPrompt, setSprintPrompt] = useState(null),
    // Stage 5: the participants' choice list, a pending close / switch to another task (РБ-068), drag-and-drop (РБ-066)
    [directory, setDirectory] = useState(null),
    [leaving, setLeaving] = useState(null),
    [dragging, setDragging] = useState(false),
    [duplicating, setDuplicating] = useState(false),
    link = useCopyLink(),
    [now] = useState(() => Date.now());
  const attachments = useRef(null),
    dragDepth = useRef(0);
  const fs = {
    priority: useFieldSave(),
    assignee: useFieldSave(),
    deadline: useFieldSave(),
    planned: useFieldSave(),
    estimate: useFieldSave(),
    category: useFieldSave(),
    departments: useFieldSave(),
    participants: useFieldSave(),
    // Stage 5 (РБ-077)
    tags: useFieldSave(),
    sprint: useFieldSave(),
    parent: useFieldSave(),
    status: useFieldSave(),
  };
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
    read("tasks_people")
      .then((r) => alive && setDirectory(Array.isArray(r) ? r : null))
      .catch(() => alive && setDirectory(null)); // a server without Stage 5: the assignable people are offered instead
    return () => {
      alive = false;
    };
  }, []);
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
        if (alive) {
          setError(errorText(e));
          setDenied(e?.code === "42501" || /TASKS_DENIED|TASK_NOT_FOUND/.test(String(e?.message || "")));
        }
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
    departments: null,
    participants: null,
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
  // ---- the card's save queue: one field after the other, always with the newest version of the task (РБ-058) ----------
  const version = useRef(0),
    chain = useRef(Promise.resolve());
  useEffect(() => {
    if (t && t.version > version.current) version.current = t.version;
  }, [t]);
  const persist = (action, build, opts) => {
    const next = chain.current.then(async () => {
      const result = await run(action, build(version.current), opts);
      if (result && typeof result === "object" && Number(result.version) > version.current && Number(result.id) === Number(t.id)) version.current = Number(result.version);
      return result;
    });
    chain.current = next.catch(() => null);
    return next;
  };
  // `optimistic` / `server`: the field shows the chosen value while it is saved (and the confirmed one after a refusal)
  const saveField = (field, action, fields, optimistic, server) =>
    fs[field].track((opts) => persist(action, (v) => ({ task_id: t.id, version: v, ...fields }), opts), optimistic, server);
  // ---- close / leave with drafts (РБ-068) ---------------------------------------------------------------------------------
  const dirty = useHasDrafts(scope);
  const leave = (action) => (dirty ? setLeaving(() => action) : action());
  const requestClose = () => leave(onClose);
  useDraft(scope, titleEdit !== null && t && titleEdit.trim() !== t.title);
  // Secondary / destructive task actions of the «⋯» menu (closing is the dialog's × only). Cancelling is a status now
  // (selector, П-9); deleting is refused by the server only while a timer runs on the task.
  const menuItems = t
    ? [
        !t.deleted_at && (context.capabilities.includes("tasks.create.self") || context.capabilities.includes("tasks.assign"))
          ? { label: tr("Дублювати"), icon: "copy", onSelect: () => setDuplicating(true) }
          : null,
        // РБ-075: the task's own address (the server checks access when it is opened)
        !t.deleted_at ? { label: tr("Копіювати посилання"), icon: "link", onSelect: () => void link.copy(t) } : null,
        perms.delete && !t.deleted_at && !d.timer?.running
          ? { label: tr("Видалити завдання"), icon: "trash", danger: true, onSelect: () => setConfirm("delete") }
          : null,
      ].filter(Boolean)
    : [];
  const checklistOpen = d ? d.checklist.filter((c) => !c.completed).length : 0;
  // «Додатковий час не буде записано» only when no time was ever recorded on the task (no timer session, no entry)
  const timeRecorded = Boolean(d?.time ? d.time.actual_seconds > 0 : d?.timer ? d.timer.sessions > 0 : Number(t?.actual_minutes) > 0);
  // РБ-050 / У-031: the shared overdue rule — never Done, Cancelled, On hold or Backlog
  const overdue = Boolean(t && !t.deleted_at && isOverdue(t, now));
  const sprintList = sprints?.sprints || [],
    sprintsById = new Map(sprintList.map((s) => [s.id, s])),
    currentSprint = d?.sprint || (t?.sprint_id ? sprintsById.get(t.sprint_id) : null);
  const move = useSprintMove({ run, sprints: sprintList, today: sprints?.today, zone: context.settings.company_timezone, rowsById: t ? new Map([[t.id, t]]) : new Map() });
  // РБ-061: the same move flow for each subtask (by its own id and version)
  const childMove = useSprintMove({ run, sprints: sprintList, today: sprints?.today, zone: context.settings.company_timezone, rowsById: new Map((d?.children || []).map((c) => [c.id, c])) });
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
    const build = (v) => ({ task_id: target.id, version: target.id === t.id ? v : target.version, status, ...(reason ? { reason } : {}), ...(opts?.confirm ? { confirm: true } : {}) });
    const ok = await persist("status", build, { onError: (e) => (failure = e) });
    return ok ? null : failure || new Error("PENDING_OPERATION");
  };
  const update = (fields) => persist("update", (v) => ({ task_id: t.id, version: v, ...fields }));
  const open = (child) => leave(() => onDetails?.({ id: child.id, title: child.title }));
  // pasted / dropped files: attachments of this task; a reference for the text they were pasted into
  const uploadFiles = async (files) => (attachments.current ? attachments.current.upload(files) : []);
  const openAttachment = (id) => openTaskFile({ id }).catch(() => setError(tr("Файл недоступний")));
  const saveDeadline = async (deadline) => {
    const result = await saveField("deadline", "update", { deadline_at: deadline }, deadline, t.deadline_at);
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
  // ---- drag-and-drop anywhere on the card, screenshot paste outside the text editors (РБ-066) ------------------------
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
  const dropProps = perms.attach
    ? {
        onDragEnter: (e) => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          dragDepth.current++;
          setDragging(true);
        },
        onDragOver: (e) => hasFiles(e) && e.preventDefault(),
        onDragLeave: (e) => {
          if (!hasFiles(e)) return;
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (!dragDepth.current) setDragging(false);
        },
        onDrop: (e) => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          dragDepth.current = 0;
          setDragging(false);
          const files = [...e.dataTransfer.files];
          if (files.length) {
            goTo("task-section-attachments");
            void uploadFiles(files);
          }
        },
        onPaste: (e) => {
          if (e.target.closest?.("input, textarea, [contenteditable='true']")) return;
          const files = [...(e.clipboardData?.files || [])];
          if (!files.length) return;
          e.preventDefault();
          goTo("task-section-attachments");
          void uploadFiles(files);
        },
      }
    : {};
  const peopleOptions = (directory || people).map((p) => ({ id: p.id, label: p.name }));
  const departmentOptions = (context.departments || []).filter((x) => x.active !== false).map((x) => ({ id: x.id, label: x.name }));
  const departments = d?.departments ?? (d?.task_department ? [d.task_department] : []);
  const participants = d?.participants || [];
  const plannedValue = t?.planned_for_date ? { date: t.planned_for_date, time: t.planned_for_time ? String(t.planned_for_time).slice(0, 5) : null } : null;
  const plannedLate = Boolean(t && plannedPast(t, zone, now));
  const canPlan = Boolean(perms.planned_for ?? editable) && !final;
  const generated = t && (t.recurring_template_id || ["recurring", "process"].includes(t.source_type));
  return (
    <TasksDialog
      plain
      size="wide"
      title={t?.title || task.title}
      onClose={requestClose}
      busy={busy}
      className="task-workspace-dialog"
    >
      {error && !(denied && !data) && (
        <p role="alert" className="tk-inline-error">
          {error}
        </p>
      )}
      <CopyLinkFeedback state={link.state} onClose={link.clear} />
      {denied && !data ? (
        <TasksStateMessage
          kind="empty"
          title={tr("Завдання недоступне")}
          text={tr("Завдання #{id} не знайдено або у вас немає до нього доступу. Якщо воно потрібне, зверніться до автора або свого керівника.", { id: task.id })}
          onAction={requestClose}
          actionLabel={tr("До списку")}
        />
      ) : d?.deleted ? (
        // РБ-020: a notification about a deleted task opens this state instead of an error.
        <TasksStateMessage
          kind="empty"
          title={tr("Завдання видалено")}
          text={tr("«{name}» видалено. Його може відновити автор видалення, директор або адміністратор протягом 30 днів.", { name: d.task?.title || task.title })}
        />
      ) : !t ? (
        !error && <TasksStateMessage kind="loading" />
      ) : (
        <div className={`task-workspace ${dragging ? "is-dragging" : ""}`.trim()} {...dropProps}>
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
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        e.preventDefault();
                        e.stopPropagation();
                        setTitleEdit(null);
                      }
                    }}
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
                {/* РБ-060: no status here any more — the chip under the title and the «Статус» field change it */}
                <CardTimer t={t} d={d} context={context} run={run} busy={busy} onError={setActionError} />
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
                  format={t.description_format || "plain"}
                  canEdit={editable}
                  busy={busy}
                  scope={scope}
                  onPasteFiles={perms.attach ? uploadFiles : undefined}
                  onOpenAttachment={openAttachment}
                  onSave={(description) => update({ description, description_format: "markdown" })}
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
                  sprintTargets={childMove.targets.map((s) => ({ id: s.id, label: sprintTitle(s) }))}
                  onMoveSprint={sprints && !t.deleted_at ? (child, target) => void childMove.request([child.id], target) : undefined}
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
                className={dragging ? "is-drop-target" : ""}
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
                  ref={attachments}
                  task={t}
                  attachments={d.attachments}
                  canAttach={Boolean(perms.attach)}
                  run={run}
                  busy={busy}
                  zone={zone}
                  dragging={dragging}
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
              {d.time && (
                <Section icon="clock" title={tr("Облік часу")} id="task-section-time">
                  <TimeTrackingSection task={t} time={d.time} run={run} busy={busy} zone={zone} today={context.today} scope={scope} />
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
                  scope={scope}
                  onPasteFiles={perms.attach ? uploadFiles : undefined}
                  onOpenAttachment={openAttachment}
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
                      className="task-prop-status"
                    />
                  )}
                </Property>
                <Property label={tr("Пріоритет")} icon="arrowUp" save={fs.priority}>
                  {editable ? (
                    <select
                      aria-label={tr("Пріоритет")}
                      value={fs.priority.shown(t.priority)}
                      onChange={(e) => void saveField("priority", "update", { priority: e.target.value }, e.target.value, t.priority)}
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
                <Property label={tr("Виконавець")} icon="user" id="task-prop-assignee" save={fs.assignee}>
                  {/* РБ-038: same rule as any task (process steps included); the server refuses only while a timer runs */}
                  {perms.assign && !final && !d.timer?.running ? (
                    <select
                      aria-label={tr("Новий виконавець")}
                      value={fs.assignee.shown(t.assigned_to_employee_id) ?? ""}
                      onChange={(e) => void saveField("assignee", "assign", { assigned_to_employee_id: Number(e.target.value) }, Number(e.target.value), t.assigned_to_employee_id)}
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
                            {d.assignee.name} {tr("(неактивний)")}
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
                {d.participants && (
                  <Property label={tr("Учасники")} icon="users" id="task-prop-participants" save={fs.participants}>
                    <MultiPicker
                      label={tr("Учасники")}
                      value={fs.participants.shown(participants.map((p) => Number(p.id)))}
                      selected={(() => {
                        const ids = fs.participants.shown(participants.map((p) => Number(p.id))), all = [...participants, ...(directory || people)];
                        return ids.map((id) => all.find((p) => Number(p.id) === Number(id))).filter(Boolean);
                      })()}
                      options={peopleOptions}
                      disabled={!editable}
                      emptyText={tr("Немає")}
                      addLabel={tr("Змінити учасників")}
                      renderChip={(p, remove) => (
                        <span className={`tk-person-chip ${p.active === false ? "is-inactive" : ""}`.trim()}>
                          <PersonAvatar person={p} size={20} />
                          <span>{p.name}</span>
                          {p.active === false && <small>{tr("(неактивний)")}</small>}
                          {remove && (
                            <button type="button" className="tk-dept-chip-remove" aria-label={tr("Прибрати учасника {name}", { name: p.name })} onClick={remove}>
                              ×
                            </button>
                          )}
                        </span>
                      )}
                      onChange={(ids) => void saveField("participants", "set_participants", { participant_ids: ids }, ids, participants.map((p) => Number(p.id)))}
                    />
                  </Property>
                )}
                <Property label={tr("Автор")} icon="user">
                  <span className="tk-person">
                    <PersonAvatar
                      person={d.creator || { name: "?" }}
                      size={24}
                    />
                    <span>{d.creator?.name || "—"}</span>
                  </span>
                </Property>
                <Property label={tr("Дедлайн")} icon="calendar" save={fs.deadline}>
                  {editable && !backlog ? (
                    <span className={`task-deadline-field ${overdue ? "task-deadline-overdue" : ""}`.trim()}>
                      {overdue && (
                        <span className="task-deadline-overdue" title={tr("Дедлайн минув; статус не змінюється")}>
                          <TasksIcon name="clock" size={14} />
                          <span className="sr-only">{tr("прострочено")}</span>
                        </span>
                      )}
                      {/* Stage 4: a sprint task may have no deadline; Backlog has none (У-039) */}
                      <TasksDateTimePicker
                        mode="instant"
                        label={tr("Дедлайн")}
                        value={fs.deadline.shown(t.deadline_at)}
                        zone={zone}
                        today={context.today}
                        tone={overdue ? "danger" : ""}
                        placeholder={tr("Без дедлайну")}
                        onChange={(v) => void saveDeadline(v)}
                      />
                    </span>
                  ) : (
                    <span className={overdue ? "task-deadline-overdue" : undefined}>
                      {overdue && <TasksIcon name="clock" size={14} />} {t.deadline_at ? instantLabel(t.deadline_at, zone) : backlog ? tr("Без дедлайну (беклог)") : "—"}
                      {overdue && <span className="sr-only">{tr("прострочено")}</span>}
                    </span>
                  )}
                </Property>
                {"planned_for_date" in t && (
                  <Property label={tr("Заплановано на")} icon="calendar" id="task-prop-planned" save={fs.planned}>
                    {/* РБ-064 / У-059: when the work is planned; the week view follows it, sprint and overdue the deadline */}
                    {canPlan ? (
                      <TasksDateTimePicker
                        mode="date-time"
                        label={tr("Заплановано на")}
                        value={fs.planned.shown(plannedValue)}
                        zone={zone}
                        today={context.today}
                        tone={plannedLate ? "warning" : ""}
                        placeholder={tr("Не заплановано")}
                        onChange={(v) => void saveField("planned", "set_planned_for", { date: v?.date || null, time: v?.time || null }, v?.date ? v : null, plannedValue)}
                      />
                    ) : (
                      <span className={plannedLate ? "task-planned-late" : undefined}>
                        {plannedValue ? `${plannedValue.date.split("-").reverse().join(".")}${plannedValue.time ? ` ${plannedValue.time}` : ""}` : tr("Не заплановано")}
                      </span>
                    )}
                    {plannedLate && <small className="task-planned-late-note">{tr("Запланована дата минула")}</small>}
                  </Property>
                )}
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
                          {!backlog && !generated && <option value="backlog">{tr("Беклог")}</option>}
                        </select>
                      )}
                    </span>
                  </Property>
                )}
                <Property label={tr("Орієнтовний час")} icon="clock" save={fs.estimate}>
                  {editable ? (
                    <EstimatePicker value={fs.estimate.shown(t.estimated_minutes)} onChange={(m) => void saveField("estimate", "update", { estimated_minutes: m }, m, t.estimated_minutes)} />
                  ) : (
                    <span>{t.estimated_minutes == null ? tr("Не вказано") : formatMinutes(t.estimated_minutes)}</span>
                  )}
                </Property>
                <Property label={tr("Категорія")} icon="category" save={fs.category}>
                  {editable ? (
                    <select
                      aria-label={tr("Категорія")}
                      value={fs.category.shown(t.category_id) || ""}
                      onChange={(e) =>
                        void saveField("category", "update", {
                          category_id: e.target.value ? Number(e.target.value) : null,
                        }, e.target.value ? Number(e.target.value) : null, t.category_id)
                      }
                    >
                      <option value="">{tr("Без категорії")}</option>
                      {/* У-055: an inactive category already on the task stays visible, but is not offered again */}
                      {t.category_id && !context.categories.some((c) => c.id === t.category_id) && (
                        <option value={t.category_id} disabled>
                          {categoryName(t.category_id, categories)} {tr("(неактивний)")}
                        </option>
                      )}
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
                <Property label={tr("Відділи")} icon="category" id="task-prop-department" save={fs.departments}>
                  {/* РБ-062 / РБ-057: several departments, palette chips; inactive ones stay «(неактивний)» but are not offered */}
                  {d.departments ? (
                    <MultiPicker
                      label={tr("Відділи")}
                      value={fs.departments.shown(departments.map((x) => Number(x.id)))}
                      selected={(() => {
                        const ids = fs.departments.shown(departments.map((x) => Number(x.id))), all = [...departments, ...(context.department_directory || context.departments || [])];
                        return ids.map((id) => all.find((x) => Number(x.id) === Number(id))).filter(Boolean);
                      })()}
                      options={departmentOptions}
                      disabled={!editable}
                      addLabel={tr("Змінити відділи")}
                      renderChip={(x, remove) => <DepartmentChip department={x} onRemove={remove} />}
                      onChange={(ids) => void saveField("departments", "set_departments", { department_ids: ids }, ids, departments.map((x) => Number(x.id)))}
                    />
                  ) : d.task_department ? (
                    <DepartmentChip department={d.task_department} />
                  ) : (
                    <span className="tk-muted">{tr("Не вказано")}</span>
                  )}
                </Property>
                {/* РБ-077 «Теги»: several, chosen from the active ones or created by name + Enter (tags.create); not inherited by subtasks */}
                {Array.isArray(d.tags) && (
                  <Property label={tr("Теги")} icon="category" id="task-prop-tags" save={fs.tags}>
                    <TagPicker
                      value={fs.tags.shown(d.tags.map((x) => Number(x.id)))}
                      tags={context.tags || []}
                      directory={[...(context.tag_directory || []), ...d.tags]}
                      disabled={!(perms.tags ?? editable) || final}
                      canCreate={Boolean(perms.tag_create)}
                      onCreate={async (name) => {
                        let failure = null;
                        const tag = await run("tag_create", { name }, { onError: (e) => (failure = e) });
                        if (!tag) throw new Error(errorText(failure || new Error("PENDING_OPERATION")));
                        return tag;
                      }}
                      onChange={(ids) => void saveField("tags", "set_tags", { tag_ids: ids }, ids, d.tags.map((x) => Number(x.id)))}
                    />
                  </Property>
                )}
                <Property label={tr("Батьківське завдання")} icon="subtask" save={fs.parent}>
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
                          onClick={() => void saveField("parent", "set_parent", { parent_task_id: null })}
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
                          if (await saveField("parent", "set_parent", { parent_task_id: p.id })) setParentPicker(false);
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
                      <TasksButton size="sm" variant="link" icon="open" onClick={() => leave(() => onOpenTemplate(t.recurring_template_id))}>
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
                            await persist("dependency", (v) => ({
                              task_id: t.id,
                              version: v,
                              depends_on_task_id: d.id,
                            }))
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
                {/* TODO: Retired by Stage 5 (РБ-058 / РБ-064): the scheduler's «Планування» form (planned_date with a
                    reason and a Save button) is no longer part of the card; «Заплановано на» is the person's planned
                    date. The `plan` command and the stored planned_date stay unchanged (D-125). */}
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
      {childMove.dialog}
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
            if (p.sprint) void persist("sprint_move", (v) => ({ task_id: p.task.id, version: v, sprint: p.sprint.id }));
          }}
          onCancel={() => setSprintPrompt(null)}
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
            discardDrafts(scope);
            onDeleted?.(result);
            onClose();
          }}
        />
      )}
      {duplicating && t && (
        <DuplicateTaskDialog
          task={t}
          run={run}
          busy={busy}
          onClose={() => setDuplicating(false)}
          onDone={(copy) => {
            setDuplicating(false);
            open(copy);
          }}
        />
      )}
      {leaving && (
        <TasksConfirmationDialog
          title={tr("Є незбережені зміни. Закрити без збереження?")}
          text={tr("Незбережений текст (опис, коментар, назва, запис часу) буде втрачено.")}
          confirmLabel={tr("Закрити")}
          cancelLabel={tr("Залишитися")}
          onConfirm={() => {
            const action = leaving;
            setLeaving(null);
            discardDrafts(scope);
            action();
          }}
          onCancel={() => setLeaving(null)}
        />
      )}
    </TasksDialog>
  );
}
