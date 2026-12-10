import RecurrenceFields from "../../shared/RecurrenceFields";
import EdgeInspector from "./EdgeInspector";
import { tr } from "../../i18n/runtime";
import { useLocale } from "../../i18n/useLocale";
import { useState, useEffect, useRef, useCallback, useContext } from "react";
import { TaskFeedback } from "../feedback";
import TasksDialog from "../components/ui/TasksDialog";
import { priorities } from "../labels.uk";
import Files from "../admin/Files";
import { blankTask, resultTypes } from "../admin/labels";
import {
  legacyPositionView,
  processSteps,
  patchTask,
  removeTask,
  positionDraft,
  graphLayout,
  addStageTask,
  validateDeadlines,
  editDependency,
} from "./model";
import RoleSelect from "./RoleSelect";
import DependencySelect from "./DependencySelect";
import ProcessDiagram from "./ProcessDiagram";
import TasksButton from "../components/ui/TasksButton";
import TasksConfirmationDialog from "../components/ui/TasksConfirmationDialog";

export default function ProcessWizard({
  initial,
  roles,
  context,
  directory,
  run,
  busy,
  onClose,
}) {
  const titles = [
    tr("Основні дані"),
    tr("Етапи та завдання"),
    tr("Діаграма процесу"),
  ];
  const questions = [
    tr("Що таке етап процесу?"),
    tr("Як правильно формулювати завдання?"),
    tr("Що таке залежності між завданнями?"),
    tr("Які переваги налаштування залежностей?"),
    tr("Які типи залежностей доступні?"),
    tr("Чи можна змінювати етапи після запуску?"),
    tr("Приклади етапів та завдань"),
  ];
  const answers = [
    tr("Етап об’єднує пов’язані завдання."),
    tr("Опишіть конкретну дію та перевірюваний результат."),
    tr("Наступне завдання доступне лише після завершення всіх попередніх."),
    tr("Вони забезпечують правильну черговість роботи."),
    tr(
      "Завершення → початок. Порядок рядків сам по собі не створює залежності.",
    ),
    tr("Зміна шаблону не змінює вже запущені процеси. Створіть нову версію."),
    tr(
      "Підготовка: зібрати дані. Виконання: реалізувати. Завершення: перевірити результат.",
    ),
  ];
  useLocale();
  // Server validation errors of this wizard (e.g. PROCESS_REQUIRED_FIELDS on publish) are shown through the module
  // error while the wizard is open; when the wizard closes — by ×, Скасувати, Escape or after a successful publish —
  // an error produced by this session is cleared, so it never lingers on the page or in the next dialog.
  const feedback = useContext(TaskFeedback);
  const sessionFailed = useRef(false),
    clearSessionError = useRef(feedback.clearError);
  useEffect(() => {
    clearSessionError.current = feedback.clearError;
  });
  useEffect(
    () => () => {
      if (sessionFailed.current) clearSessionError.current?.();
    },
    [],
  );
  const sessionRun = useCallback(
    async (action, args) => {
      const result = await run(action, args);
      if (!result) sessionFailed.current = true;
      return result;
    },
    [run],
  );
  const [edge, setEdge] = useState(null);
  // Task awaiting delete confirmation: { key, number, title } (Step 2 row action and the Step 3 inspector).
  const [deleting, setDeleting] = useState(null);
  const [edgeHistory, setEdgeHistory] = useState([]);
  const readonly =
    initial.status === "published" ||
    !context.capabilities.includes("processes.manage");
  const [doc, setDoc] = useState(() =>
      readonly
        ? legacyPositionView(initial.definition)
        : positionDraft(initial.definition),
    ),
    [version, setVersion] = useState(initial),
    [step, setStep] = useState(0),
    wizardRoot = useRef(null),
    [selected, setSelected] = useState(null),
    [inspector, setInspector] = useState("main"),
    [error, setError] = useState(""),
    [dirty, setDirty] = useState(!initial.id);
  const update = (d) => {
      const before = processSteps(doc),
        after = processSteps(d);
      if (
        before.length !== after.length ||
        before.some((t) => !after.some((n) => n.key === t.key))
      )
        setEdgeHistory([]);
      else {
        const changes = before
          .filter(
            (t) =>
              JSON.stringify(t.depends_on || []) !==
              JSON.stringify(
                after.find((n) => n.key === t.key).depends_on || [],
              ),
          )
          .map((t) => ({ key: t.key, depends_on: [...(t.depends_on || [])] }));
        if (changes.length) setEdgeHistory((h) => [...h, changes]);
      }
      setDoc(d);
      setDirty(true);
    },
    tasks = processSteps(doc),
    current = tasks.find((t) => t.key === selected),
    patch = (k, p) => update(patchTask(doc, k, p));
  const undoEdge = () => {
    if (readonly || busy || !edgeHistory.length) return;
    try {
      let next = doc;
      for (const change of edgeHistory.at(-1))
        next = patchTask(next, change.key, { depends_on: change.depends_on });
      graphLayout(next);
      setDoc(next);
      setDirty(true);
      setEdge(null);
      setError("");
      setEdgeHistory((h) => h.slice(0, -1));
    } catch {
      setError(tr("Неможливо скасувати зв’язок після зміни правил процесу."));
    }
  };
  const stage = (key, patch) =>
    update({
      ...doc,
      stages: doc.stages.map((s) => (s.key === key ? { ...s, ...patch } : s)),
    });
  const addStage = () =>
    update({
      ...doc,
      stages: [
        ...doc.stages,
        {
          key: crypto.randomUUID(),
          name: tr("Новий етап"),
          description: "",
          tasks: [],
        },
      ],
    });
  const addTask = (key) => {
    const t = {
      ...blankTask(),
      responsible_position: "",
      raci: { accountable: [], consulted: [], informed: [] },
    };
    update(addStageTask(doc, key, t));
    setSelected(t.key);
    setEdge(null);
  };
  // One delete path for both steps: removeTask drops the task and every dependency / relative-date reference to it.
  // Edge undo history may point at the removed task, so it is reset.
  const confirmDelete = () => {
    update(removeTask(doc, deleting.key));
    if (selected === deleting.key) setSelected(null);
    setEdge(null);
    setEdgeHistory([]);
    setDeleting(null);
  };
  const move = (items, i, offset) => {
    const copy = [...items];
    [copy[i], copy[i + offset]] = [copy[i + offset], copy[i]];
    return copy;
  };
  async function save(publish = false) {
    setError("");
    try {
      graphLayout(doc);
      validateDeadlines(doc);
    } catch (e) {
      setError(
        e.message === "TASK_STAGE_DEADLINE"
          ? tr("Дедлайн завдання не може бути пізніше дедлайну етапу.")
          : tr("Залежності містять цикл або невідоме завдання."),
      );
      return;
    }
    const r = await sessionRun(
      version.id ? "process_save" : "process_create",
      version.id
        ? {
            version_id: version.id,
            revision: version.revision,
            definition: doc,
          }
        : { definition: doc },
    );
    if (!r) return;
    const next = {
      ...version,
      id: r.version_id,
      revision: version.id ? version.revision + 1 : 1,
      status: "draft",
    };
    setVersion(next);
    setDirty(false);
    if (
      publish &&
      (await sessionRun("process_publish", {
        version_id: next.id,
        revision: next.revision,
      }))
    )
      onClose();
  }
  const field = (label, key, area = false) => (
    <label>
      {label}
      {area ? (
        <textarea
          value={doc[key] || ""}
          onChange={(e) => update({ ...doc, [key]: e.target.value })}
        />
      ) : (
        <input
          value={doc[key] || ""}
          onChange={(e) => update({ ...doc, [key]: e.target.value })}
        />
      )}
    </label>
  );
  // Each step starts at its top: the dialog body keeps its scroll position otherwise (step 2 opened scrolled).
  useEffect(() => {
    for (const el of [wizardRoot.current?.querySelector(".process-wizard-scroll"), wizardRoot.current?.closest(".tasks-app")])
      if (el && typeof el.scrollTo === "function") el.scrollTo({ top: 0 });
  }, [step]);
  return (
    <TasksDialog
      title={initial.id ? tr("Редагувати процес") : tr("Створити процес")}
      busy={busy}
      hideClose
      onClose={onClose}
    >
      <div className="process-wizard" ref={wizardRoot}>
        <div className="process-wizard-sticky">
          <header className="process-wizard-header">
            <div className="process-wizard-title-group">
              <h2>
                {initial.id ? tr("Редагувати процес") : tr("Створити процес")}
              </h2>
              <p>
                {step === 0
                  ? tr("Заповніть основні дані шаблону процесу.")
                  : step === 1
                    ? tr(
                        "Додайте етапи та завдання. Встановіть відповідальні посади, терміни та залежності.",
                      )
                    : tr(
                        "Налаштуйте діаграму процесу. Зв’язки спрямовані зверху вниз.",
                      )}
              </p>
            </div>
            <TasksButton
              type="button"
              disabled={readonly || busy}
              onClick={() => save()}
            >
              {tr("Зберегти як чернетку")}
            </TasksButton>
          </header>
          <nav className="process-stepper">
            {titles.map((title, i) => (
              <TasksButton
                type="button"
                aria-current={step === i ? "step" : undefined}
                key={title}
                onClick={() => setStep(i)}
              >
                <span>{i + 1}</span>
                {title}
              </TasksButton>
            ))}
          </nav>
        </div>
        <div className="process-wizard-scroll">
          <p role="alert">{error}</p>
          {/* Only an existing saved version in the old (system-role) format is legacy; a new template never is. */}
          {initial.id && initial.definition.schema_version !== 3 && !readonly && (
            <p className="process-notice">
              {tr(
                "Ця версія використовувала попередні правила призначення. Оберіть посади для нової версії. Запущені процеси залишаються незмінними.",
              )}
            </p>
          )}
          <div
            className={`process-wizard-layout ${step === 2 ? "diagram-layout" : ""}`}
          >
            <fieldset
              disabled={step !== 2 && (readonly || busy)}
              className="process-wizard-main"
            >
              {step === 0 && (
                <div className="process-basic">
                  {field(tr("Назва процесу *"), "name")}
                  {field(tr("Опис"), "description", true)}
                  {field(tr("Мета *"), "goal", true)}
                  {field(tr("Результат очікуваний *"), "expected_result", true)}
                  <label>
                    {tr("Відповідальний за процес *")}
                    <RoleSelect
                      {...{ roles }}
                      value={doc.responsible_position}
                      onChange={(r) =>
                        update({ ...doc, responsible_position: r })
                      }
                    />
                  </label>
                  <label>
                    {tr("Коли виконується *")}
                    <select
                      value={doc.launch_type || "manual"}
                      onChange={(e) =>
                        update({ ...doc, launch_type: e.target.value })
                      }
                    >
                      <option value="manual">{tr("Вручну")}</option>
                      <option value="automatic">
                        {tr("Автоматично — чернетка налаштувань")}
                      </option>
                    </select>
                  </label>
                  {doc.launch_type === "automatic" && (
                    <small>
                      {tr(
                        "Автоматичний запуск ще не налаштований. Доступне лише збереження чернетки.",
                      )}
                    </small>
                  )}
                  <RecurrenceFields
                    label={tr("Повторювати процес")}
                    value={doc.recurrence}
                    onChange={(recurrence) => update({ ...doc, recurrence })}
                  />
                  <details>
                    <summary>{tr("Параметри строків")}</summary>
                    <label>
                      {tr("Буфер від старту, днів")}
                      <input
                        type="number"
                        min="0"
                        max="3660"
                        value={doc.start_offset_days ?? 0}
                        onChange={(e) =>
                          update({
                            ...doc,
                            start_offset_days: Number(e.target.value),
                          })
                        }
                      />
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={!!doc.sequential_stages}
                        onChange={(e) =>
                          update({
                            ...doc,
                            sequential_stages: e.target.checked,
                          })
                        }
                      />
                      {tr("Послідовне виконання етапів")}
                    </label>
                  </details>
                  <label>
                    {tr("Залучені посади до виконання процесу *")}
                    <RoleSelect
                      {...{ roles }}
                      multiple
                      label={tr("Залучені посади")}
                      value={doc.involved_positions}
                      onChange={(r) =>
                        update({ ...doc, involved_positions: r })
                      }
                    />
                  </label>
                  <label>
                    {tr("Категорія")}
                    <select
                      value={doc.category_id || ""}
                      onChange={(e) =>
                        update({
                          ...doc,
                          category_id: Number(e.target.value) || null,
                        })
                      }
                    >
                      <option value="">{tr("Без категорії")}</option>
                      {context.categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Files
                    ids={doc.attachments}
                    versionId={version.id}
                    onChange={
                      readonly
                        ? undefined
                        : (ids) => update({ ...doc, attachments: ids })
                    }
                    run={sessionRun}
                    busy={busy}
                  />
                </div>
              )}
              {step === 1 && (
                <>
                  <div className="process-section-heading">
                    <h3>{tr("Етапи процесу")}</h3>
                    <TasksButton type="button" onClick={addStage}>
                      {tr("＋ Додати етап")}
                    </TasksButton>
                  </div>
                  {doc.stages.map((s, i) => (
                    <details className="process-stage-builder" key={s.key} open>
                      <summary>
                        <span className="stage-number">{i + 1}</span>
                        <strong>{s.name}</strong>
                        <small>{s.description}</small>
                        <span>{tr("{n} завдань", { n: s.tasks.length })}</span>
                      </summary>
                      <div className="process-stage-controls">
                        <label className="tk-field process-stage-name">
                          <span className="tk-field-label">{tr("Назва етапу")}</span>
                          <input
                            aria-label={tr("Назва етапу {n}", { n: i + 1 })}
                            value={s.name}
                            onChange={(e) =>
                              stage(s.key, { name: e.target.value })
                            }
                          />
                        </label>
                        <label className="tk-field process-stage-description">
                          <span className="tk-field-label">{tr("Опис етапу")}</span>
                          <input
                            aria-label={tr("Опис етапу {n}", { n: i + 1 })}
                            value={s.description || ""}
                            onChange={(e) =>
                              stage(s.key, { description: e.target.value })
                            }
                          />
                        </label>
                        <label className="tk-field process-stage-deadline">
                          <span className="tk-field-label">
                            {tr("Дедлайн етапу: днів від старту")}
                          </span>
                          <input
                            type="number"
                            min="0"
                            max="3660"
                            value={s.deadline_offset_days ?? ""}
                            onChange={(e) =>
                              stage(s.key, {
                                deadline_offset_days:
                                  e.target.value === ""
                                    ? null
                                    : Number(e.target.value),
                              })
                            }
                          />
                        </label>
                        <div className="process-stage-actions">
                          <TasksButton
                            type="button"
                            size="sm"
                            icon="arrowUp"
                            iconOnly
                            disabled={i === 0}
                            aria-label={tr("Етап вгору")}
                            title={tr("Етап вгору")}
                            onClick={() =>
                              update({ ...doc, stages: move(doc.stages, i, -1) })
                            }
                          >
                            {tr("Етап вгору")}
                          </TasksButton>
                          <TasksButton
                            type="button"
                            size="sm"
                            icon="arrowDown"
                            iconOnly
                            disabled={i === doc.stages.length - 1}
                            aria-label={tr("Етап вниз")}
                            title={tr("Етап вниз")}
                            onClick={() =>
                              update({ ...doc, stages: move(doc.stages, i, 1) })
                            }
                          >
                            {tr("Етап вниз")}
                          </TasksButton>
                          <TasksButton
                            type="button"
                            size="sm"
                            variant="danger"
                            icon="trash"
                            disabled={s.tasks.length > 0}
                            title={
                              s.tasks.length > 0
                                ? tr("Спочатку видаліть або перемістіть завдання")
                                : undefined
                            }
                            onClick={() =>
                              update({
                                ...doc,
                                stages: doc.stages.filter((x) => x.key !== s.key),
                              })
                            }
                          >
                            {tr("Видалити етап")}
                          </TasksButton>
                        </div>
                      </div>
                      <div className="process-stage-table">
                        <table>
                          <thead>
                            <tr>
                              {[
                                "#",
                                tr("Назва завдання"),
                                tr("Опис завдання"),
                                tr("Відповідальна посада"),
                                tr("Тривалість"),
                                tr("Залежності"),
                                tr("Дії"),
                              ].map((t) => (
                                <th key={t}>{t}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {s.tasks.map((t, j) => (
                              <tr key={t.key} data-task-key={t.key}>
                                <td>
                                  {i + 1}.{j + 1}
                                </td>
                                <td>
                                  <input
                                    aria-label={tr("Назва завдання {n}", {
                                      n: `${i + 1}.${j + 1}`,
                                    })}
                                    value={t.title}
                                    onChange={(e) =>
                                      patch(t.key, { title: e.target.value })
                                    }
                                  />
                                </td>
                                <td>
                                  <textarea
                                    aria-label={tr("Опис завдання {n}", {
                                      n: `${i + 1}.${j + 1}`,
                                    })}
                                    value={t.description || ""}
                                    onChange={(e) =>
                                      patch(t.key, {
                                        description: e.target.value,
                                      })
                                    }
                                  />
                                </td>
                                <td>
                                  <RoleSelect
                                    roles={roles}
                                    label={tr("Посада {n}", {
                                      n: `${i + 1}.${j + 1}`,
                                    })}
                                    value={t.responsible_position}
                                    onChange={(r) =>
                                      patch(t.key, { responsible_position: r })
                                    }
                                  />
                                </td>
                                <td>
                                  <Duration
                                    capacity={
                                      context.settings
                                        .default_daily_task_capacity_minutes
                                    }
                                    task={t}
                                    onChange={(p) => patch(t.key, p)}
                                  />
                                </td>
                                <td>
                                  <DependencySelect
                                    doc={doc}
                                    task={t}
                                    onChange={(depends_on) =>
                                      patch(t.key, { depends_on })
                                    }
                                  />
                                </td>
                                <td>
                                  <div className="process-task-actions">
                                    <TasksButton
                                      type="button"
                                      size="sm"
                                      icon="open"
                                      iconOnly
                                      aria-label={tr("Деталі {n}", {
                                        n: `${i + 1}.${j + 1}`,
                                      })}
                                      title={tr("Деталі {n}", {
                                        n: `${i + 1}.${j + 1}`,
                                      })}
                                      onClick={() => {
                                        setSelected(t.key);
                                        setStep(2);
                                      }}
                                    >
                                      {tr("Деталі {n}", { n: `${i + 1}.${j + 1}` })}
                                    </TasksButton>
                                    <TasksButton
                                      type="button"
                                      size="sm"
                                      icon="arrowUp"
                                      iconOnly
                                      disabled={j === 0}
                                      aria-label={tr("Завдання вгору")}
                                      title={tr("Завдання вгору")}
                                      onClick={() =>
                                        stage(s.key, {
                                          tasks: move(s.tasks, j, -1),
                                        })
                                      }
                                    >
                                      {tr("Завдання вгору")}
                                    </TasksButton>
                                    <TasksButton
                                      type="button"
                                      size="sm"
                                      icon="arrowDown"
                                      iconOnly
                                      disabled={j === s.tasks.length - 1}
                                      aria-label={tr("Завдання вниз")}
                                      title={tr("Завдання вниз")}
                                      onClick={() =>
                                        stage(s.key, {
                                          tasks: move(s.tasks, j, 1),
                                        })
                                      }
                                    >
                                      {tr("Завдання вниз")}
                                    </TasksButton>
                                    <TasksButton
                                      type="button"
                                      size="sm"
                                      variant="danger"
                                      icon="trash"
                                      iconOnly
                                      aria-label={tr("Видалити завдання {n}", {
                                        n: `${i + 1}.${j + 1}`,
                                      })}
                                      title={tr("Видалити завдання {n}", {
                                        n: `${i + 1}.${j + 1}`,
                                      })}
                                      onClick={() =>
                                        setDeleting({
                                          key: t.key,
                                          number: `${i + 1}.${j + 1}`,
                                          title: t.title,
                                        })
                                      }
                                    >
                                      {tr("Видалити завдання {n}", {
                                        n: `${i + 1}.${j + 1}`,
                                      })}
                                    </TasksButton>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <TasksButton type="button" onClick={() => addTask(s.key)}>
                        {tr("＋ Додати завдання")}
                      </TasksButton>
                    </details>
                  ))}
                </>
              )}
              {step === 2 && (
                <ProcessDiagram
                  doc={doc}
                  selected={selected}
                  onSelect={(key) => {
                    setSelected(key);
                    setEdge(null);
                  }}
                  onSelectEdge={setEdge}
                  selectedEdge={edge}
                  onRewire={(link, target) =>
                    update(editDependency(doc, link, link.from, target))
                  }
                  onConnect={(from, to) =>
                    update(editDependency(doc, null, from, to, "add"))
                  }
                  onUndoEdge={undoEdge}
                  canUndoEdge={edgeHistory.length > 0}
                  onAddStage={addStage}
                  onAddTask={addTask}
                  disabled={readonly || busy}
                />
              )}
            </fieldset>
            <aside className="process-inspector">
              {step < 2 ? (
                <>
                  <h3>{tr("ⓘ Підказки")}</h3>
                  {questions.map((q, i) => (
                    <details key={q}>
                      <summary>{q}</summary>
                      <p>{answers[i]}</p>
                    </details>
                  ))}
                </>
              ) : edge ? (
                <EdgeInspector
                  key={`${edge.from}-${edge.to}`}
                  doc={doc}
                  edge={edge}
                  disabled={readonly || busy}
                  onChange={(d) => {
                    update(d);
                    setEdge(null);
                  }}
                />
              ) : current ? (
                <>
                  <h3>{tr("Завдання {n}", { n: current.number })}</h3>
                  <nav>
                    {[
                      ["main", tr("Основні")],
                      ["dependencies", tr("Залежності")],
                      ["extra", tr("Додатково")],
                    ].map(([k, label]) => (
                      <TasksButton
                        key={k}
                        type="button"
                        aria-pressed={inspector === k}
                        onClick={() => setInspector(k)}
                      >
                        {label}
                      </TasksButton>
                    ))}
                  </nav>
                  <fieldset disabled={readonly || busy}>
                    {inspector === "main" && (
                      <>
                        <label>
                          {tr("Назва завдання")}
                          <input
                            value={current.title}
                            onChange={(e) =>
                              patch(current.key, { title: e.target.value })
                            }
                          />
                        </label>
                        <label>
                          {tr("Опис завдання")}
                          <textarea
                            value={current.description || ""}
                            onChange={(e) =>
                              patch(current.key, {
                                description: e.target.value,
                              })
                            }
                          />
                        </label>
                        <label>
                          {tr("Виконавець / Посада")}
                          <RoleSelect
                            roles={roles}
                            value={current.responsible_position}
                            onChange={(r) =>
                              patch(current.key, { responsible_position: r })
                            }
                          />
                        </label>
                        <label>
                          {tr("Тривалість")}
                          <Duration
                            capacity={
                              context.settings
                                .default_daily_task_capacity_minutes
                            }
                            task={current}
                            onChange={(p) => patch(current.key, p)}
                          />
                        </label>
                        <label>
                          {tr("Статус за замовчуванням")}
                          <input
                            readOnly
                            value={tr(
                              "Не розпочато — залежить від попередніх завдань",
                            )}
                          />
                        </label>
                        <label>
                          {tr("Іконка")}
                          <select
                            value={current.icon || "▤"}
                            onChange={(e) =>
                              patch(current.key, { icon: e.target.value })
                            }
                          >
                            {["▤", "✓", "⚙", "◷", "☆", "⚑"].map((x) => (
                              <option key={x}>{x}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          {tr("Етап")}
                          <select
                            value={current.stageKey}
                            onChange={(e) => {
                              const next = doc.stages.map((s) => ({
                                ...s,
                                tasks: s.tasks.filter(
                                  (t) => t.key !== current.key,
                                ),
                              }));
                              const original = doc.stages
                                .flatMap((s) => s.tasks)
                                .find((t) => t.key === current.key);
                              next
                                .find((s) => s.key === e.target.value)
                                .tasks.push(original);
                              update({ ...doc, stages: next });
                            }}
                          >
                            {doc.stages.map((s) => (
                              <option key={s.key} value={s.key}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      </>
                    )}
                    {inspector === "dependencies" && (
                      <>
                        <label>
                          {tr("Попередні завдання")}
                          <DependencySelect
                            doc={doc}
                            task={current}
                            onChange={(depends_on) =>
                              patch(current.key, { depends_on })
                            }
                          />
                        </label>
                        <h4>{tr("Наступні завдання")}</h4>
                        {tasks
                          .filter((t) =>
                            (t.depends_on || []).includes(current.key),
                          )
                          .map((t) => (
                            <TasksButton
                              type="button"
                              key={t.key}
                              onClick={() => setSelected(t.key)}
                            >
                              {t.number} {t.title}
                            </TasksButton>
                          ))}
                      </>
                    )}
                    {inspector === "extra" && (
                      <>
                        <label>
                          {tr("Пріоритет")}
                          <select
                            value={current.priority}
                            onChange={(e) =>
                              patch(current.key, { priority: e.target.value })
                            }
                          >
                            {Object.entries(priorities).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          {tr("Категорія")}
                          <select
                            value={current.category_id || ""}
                            onChange={(e) =>
                              patch(current.key, {
                                category_id: Number(e.target.value) || null,
                              })
                            }
                          >
                            <option value="">{tr("Без категорії")}</option>
                            {context.categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          {tr("Відділ")}
                          <select
                            value={current.department_id || ""}
                            onChange={(e) =>
                              patch(current.key, {
                                department_id: Number(e.target.value) || null,
                              })
                            }
                          >
                            <option value="">{tr("Під час запуску")}</option>
                            {directory.departments
                              .filter((d) => d.active)
                              .map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.name}
                                </option>
                              ))}
                          </select>
                        </label>
                        <label>
                          {tr("Дедлайн завдання: днів від старту")}
                          <input
                            type="number"
                            min="0"
                            max="3660"
                            value={current.deadline_offset_days ?? ""}
                            onChange={(e) =>
                              patch(current.key, {
                                deadline_offset_days:
                                  e.target.value === ""
                                    ? null
                                    : Number(e.target.value),
                              })
                            }
                          />
                        </label>
                        <label>
                          {tr("Строк від старту, днів")}
                          <input
                            type="number"
                            min="0"
                            max="3660"
                            value={current.offset_days ?? 0}
                            onChange={(e) =>
                              patch(current.key, {
                                offset_days: Number(e.target.value),
                              })
                            }
                          />
                        </label>
                        <label>
                          {tr("Рахувати строк від")}
                          <select
                            value={current.relative_to || ""}
                            onChange={(e) =>
                              patch(current.key, {
                                relative_to: e.target.value || null,
                              })
                            }
                          >
                            <option value="">
                              {tr("Дати старту процесу")}
                            </option>
                            {tasks
                              .filter((t) => t.key !== current.key)
                              .map((t) => (
                                <option key={t.key} value={t.key}>
                                  {t.number} {t.title}
                                </option>
                              ))}
                          </select>
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            checked={current.parallel !== false}
                            onChange={(e) =>
                              patch(current.key, { parallel: e.target.checked })
                            }
                          />
                          {tr("Можна виконувати паралельно")}
                        </label>
                        <label>
                          {tr("Чек-лист")}
                          <textarea
                            value={(current.checklist || []).join("\n")}
                            onChange={(e) =>
                              patch(current.key, {
                                checklist: e.target.value
                                  .split("\n")
                                  .filter(Boolean),
                              })
                            }
                          />
                        </label>
                        <label>
                          {tr("Інструкція")}
                          <textarea
                            value={current.instruction || ""}
                            onChange={(e) =>
                              patch(current.key, {
                                instruction: e.target.value,
                              })
                            }
                          />
                        </label>
                        <label>
                          {tr("Очікуваний результат")}
                          <textarea
                            value={current.expected_result || ""}
                            onChange={(e) =>
                              patch(current.key, {
                                expected_result: e.target.value,
                              })
                            }
                          />
                        </label>
                        <label>
                          {tr("Тип результату")}
                          <select
                            value={current.result_type}
                            onChange={(e) =>
                              patch(current.key, {
                                result_type: e.target.value,
                              })
                            }
                          >
                            {Object.entries(resultTypes).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            checked={!!current.requires_confirmation}
                            onChange={(e) =>
                              patch(current.key, {
                                requires_confirmation: e.target.checked,
                              })
                            }
                          />
                          {tr("Потрібне підтвердження (посада A)")}
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            checked={!!current.required_file}
                            onChange={(e) =>
                              patch(current.key, {
                                required_file: e.target.checked,
                              })
                            }
                          />
                          {tr("Обов’язковий файл")}
                        </label>
                        {[
                          ["accountable", tr("A · Відповідальний")],
                          ["consulted", tr("C · Консультований")],
                          ["informed", tr("I · Поінформований")],
                        ].map(([k, label]) => (
                          <label key={k}>
                            {label}
                            <RoleSelect
                              roles={roles}
                              label={label}
                              multiple={k !== "accountable"}
                              value={
                                k === "accountable"
                                  ? current.raci?.[k]?.[0]?.id
                                  : (current.raci?.[k] || []).map((r) => r.id)
                              }
                              onChange={(v) =>
                                patch(current.key, {
                                  raci: {
                                    ...current.raci,
                                    [k]: (Array.isArray(v) ? v : [v])
                                      .filter(Boolean)
                                      .map((id) => ({ type: "position", id })),
                                  },
                                })
                              }
                            />
                          </label>
                        ))}
                        <Files
                          ids={current.attachments}
                          versionId={version.id}
                          onChange={
                            readonly
                              ? undefined
                              : (ids) =>
                                  patch(current.key, { attachments: ids })
                          }
                          run={sessionRun}
                    busy={busy}
                        />
                      </>
                    )}
                    <TasksButton
                      variant="danger"
                      className="danger"
                      type="button"
                      onClick={() =>
                        setDeleting({
                          key: current.key,
                          number: current.number,
                          title: current.title,
                        })
                      }
                    >
                      {tr("Видалити завдання")}
                    </TasksButton>
                  </fieldset>
                </>
              ) : (
                <p>{tr("Оберіть завдання на діаграмі для редагування.")}</p>
              )}
            </aside>
          </div>
        </div>
        <footer className="process-wizard-footer">
          <TasksButton type="button" disabled={busy} onClick={onClose}>
            {tr("Скасувати")}
          </TasksButton>
          <TasksButton
            type="button"
            disabled={step === 0}
            onClick={() => setStep(step - 1)}
          >
            {tr("Назад")}
          </TasksButton>
          {step < 2 ? (
            <TasksButton
              variant="primary"
              type="button"
              className="primary"
              onClick={() => setStep(step + 1)}
            >
              {tr("Далі →")}
            </TasksButton>
          ) : (
            <TasksButton
              variant="primary"
              type="button"
              className="primary"
              disabled={busy || readonly}
              onClick={() => save(true)}
            >
              {tr("Створити шаблон процесу")}
            </TasksButton>
          )}
          <small aria-live="polite">
            {dirty ? tr("Незбережені зміни") : tr("Чернетку збережено")}
          </small>
        </footer>
      </div>
      {deleting && (
        <TasksConfirmationDialog
          danger
          title={tr("Видалити завдання {n}?", { n: deleting.number })}
          text={
            deleting.title?.trim()
              ? tr("«{name}» буде видалено з етапу разом із його зв’язками: інші завдання більше не залежатимуть від нього.", { name: deleting.title.trim() })
              : tr("Завдання буде видалено з етапу разом із його зв’язками: інші завдання більше не залежатимуть від нього.")
          }
          confirmLabel={tr("Видалити")}
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        />
      )}
    </TasksDialog>
  );
}
function Duration({ task, onChange, capacity }) {
  const day = Number(capacity),
    presets =
      day > 0
        ? [0.5, 1, 2, 5].map((n) => ({ minutes: Math.round(n * day), days: n }))
        : [],
    known = presets.find((p) => p.minutes === task.estimated_minutes);
  return (
    <div className="process-duration">
      <select
        aria-label={tr("Тривалість")}
        value={known?.minutes || "custom"}
        onChange={(e) => {
          const p = presets.find((p) => p.minutes === Number(e.target.value));
          if (p)
            onChange({ estimated_minutes: p.minutes, duration_days: p.days });
        }}
      >
        {presets.map((p) => (
          <option key={p.minutes} value={p.minutes}>
            {tr("{days} дн. ({minutes} хв)", {
              days: p.days,
              minutes: p.minutes,
            })}
          </option>
        ))}
        <option value="custom">{tr("Інша, хв")}</option>
      </select>
      {!known && (
        <input
          aria-label={tr("Тривалість у хвилинах")}
          type="number"
          min="1"
          max="525600"
          value={task.estimated_minutes || ""}
          onChange={(e) =>
            onChange({
              estimated_minutes: Number(e.target.value) || null,
              duration_days: null,
            })
          }
        />
      )}
      <small>
        {tr("День")} ={" "}
        {day > 0
          ? tr("{n} хв за налаштуваннями", { n: day })
          : tr("задайте тривалість у хвилинах")}
      </small>
    </div>
  );
}
