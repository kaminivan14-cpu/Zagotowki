import { tr } from "../../i18n/runtime";
import TaskResult from "../admin/TaskResult";
import { useEffect, useState, useRef } from "react";
import { read, errorText } from "../client";
import { useWorktime } from "../../worktime/context";
import { duration, priorities, urgencies, categoryName } from "../labels.uk";
import { dateLabel, instantLabel } from "../dateTime";
import TasksButton from "../components/ui/TasksButton";
import TasksStateMessage from "../components/ui/TasksStateMessage";
import CommentsSection from "../components/CommentsSection";
export default function WorkScreen({
  state,
  context,
  run,
  busy,
  onDetails,
  revision,
  refresh,
}) {
  const work = useWorktime(),
    [details, setDetails] = useState(null),
    [error, setError] = useState(""),
    [location, setLocation] = useState(""),
    [working, setWorking] = useState(false),
    [now, setNow] = useState(Date.now),
    lock = useRef(false);
  const task = state?.current || state?.next,
    id = task?.id,
    version = task?.version;
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    let alive = true;
    if (id)
      read("tasks_details", { p_task: id })
        .then((d) => {
          if (alive) {
            setDetails(d);
            setError("");
          }
        })
        .catch((e) => {
          if (alive) setError(errorText(e));
        });
    return () => {
      alive = false;
    };
  }, [id, version, revision]);
  const blocked = busy || working || work?.busy || Boolean(work?.pending);
  async function startWork() {
    if (lock.current) return;
    lock.current = true;
    setWorking(true);
    setError("");
    try {
      const active = await work.refresh();
      if (!active)
        await work.start(location || state.locations?.[0]?.id, "tasks");
      await refresh();
    } catch {
      setError(
        "Не вдалося розпочати роботу. Перевірте локал і повторіть спробу.",
      );
    } finally {
      lock.current = false;
      setWorking(false);
    }
  }
  async function finishWork() {
    if (lock.current) return;
    lock.current = true;
    setWorking(true);
    setError("");
    try {
      await work.end();
      await refresh();
    } catch {
      setError(
        "Не вдалося завершити роботу. Завершіть активні операції та повторіть спробу.",
      );
    } finally {
      lock.current = false;
      setWorking(false);
    }
  }
  if (!state) return <TasksStateMessage kind="loading" text={tr("Завантаження роботи…")} />;
  const locations = state.locations || [],
    data = details?.task.id === id ? details : null,
    zone = context.settings.company_timezone;
  const elapsed = state.session_started_at
    ? Math.max(
        0,
        Math.floor((now - Date.parse(state.session_started_at)) / 1000),
      )
    : null;
  return (
    <section className="task-execution" aria-label={tr("Виконання роботи")}>
      <p className="execution-date">{dateLabel(context.today)}</p>
      <p role="alert">{error}</p>
      {!work?.current ? (
        <div className="execution-welcome">
          <h2>{tr("Готові розпочати роботу?")}</h2>
          <p>
            {tr("{n} завдань у плані · {planned} з {capacity}", {
              n: state.task_count,
              planned: duration(state.planned_minutes),
              capacity: duration(state.capacity_minutes),
            })}
          </p>
          {locations.length > 1 && (
            <label>
              {tr("Локал роботи")}
              <select
                value={location || locations[0].id}
                onChange={(e) => setLocation(e.target.value)}
              >
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!locations.length && (
            <p>
              {tr("Не призначено доступний локал роботи. Зверніться до адміністратора.")}
            </p>
          )}
          <TasksButton
            type="submit"
            variant="primary"
            size="lg"
            className="primary execution-cta"
            disabled={blocked || !work?.enabled || !locations.length}
            onClick={startWork}
          >
            {tr("Розпочати роботу")}
          </TasksButton>
        </div>
      ) : task ? (
        <article className="execution-task" key={task.id}>
          {!state.current && (
            <TasksButton
              type="submit"
              variant="primary"
              size="lg"
              className="primary execution-cta"
              disabled={blocked}
              onClick={() =>
                run("start_task", { task_id: task.id, version: task.version })
              }
            >
              {tr("Розпочати завдання")}
            </TasksButton>
          )}
          <header>
            <p className="execution-state">
              {state.current ? tr("В роботі") : tr("Наступне завдання")}
            </p>
            <h2>{task.title}</h2>
            {state.current && elapsed !== null && (
              <p role="timer" aria-live="off">
                {tr("Час роботи:")}{" "}
                {String(Math.floor(elapsed / 3600)).padStart(2, "0")}:
                {String(Math.floor(elapsed / 60) % 60).padStart(2, "0")}:
                {String(elapsed % 60).padStart(2, "0")}
              </p>
            )}
          </header>
          <dl className="execution-meta">
            <div>
              <dt>{tr("Категорія")}</dt>
              <dd>
                {categoryName(
                  task.category_id,
                  context.category_history || context.categories,
                )}
              </dd>
            </div>
            <div>
              <dt>{tr("Пріоритет")}</dt>
              <dd>{priorities[task.priority]}</dd>
            </div>
            <div>
              <dt>{tr("Терміновість")}</dt>
              <dd>{urgencies[task.urgency]}</dd>
            </div>
            <div>
              <dt>{tr("Орієнтовний час")}</dt>
              <dd>{duration(task.estimated_minutes)}</dd>
            </div>
            {task.deadline_at && (
              <div>
                <dt>{tr("Дедлайн")}</dt>
                <dd>{instantLabel(task.deadline_at, zone)}</dd>
              </div>
            )}
          </dl>
          <section>
            <h3>{tr("Опис / інструкція")}</h3>
            <p className="task-description">
              {task.description || tr("Опис не додано")}
            </p>
          </section>
          {data?.checklist.length > 0 && (
            <section className="execution-checklist">
              <h3>{tr("Чек-лист")}</h3>
              {data.checklist.map((c) => (
                <label key={c.id}>
                  <input
                    type="checkbox"
                    checked={c.completed}
                    disabled={blocked}
                    onChange={(e) =>
                      run("checklist_toggle", {
                        task_id: task.id,
                        version: task.version,
                        item_id: c.id,
                        completed: e.target.checked,
                      })
                    }
                  />
                  {c.text}
                </label>
              ))}
            </section>
          )}
          <details className="execution-comments">
            <summary>{tr("Коментарі / інструкції")}</summary>
            {/* РБ-021: the same comments as in the task card — threads, «Відповісти» on any comment for everyone
                who may read the task, edit / delete exactly as the server allows, «Коментар видалено» in place */}
            {data ? (
              <CommentsSection task={data.task} events={data.events} run={run} busy={blocked} zone={zone} />
            ) : (
              <TasksStateMessage kind="loading" />
            )}
          </details>
          {task.source_type === "process" && (
            <TaskResult
              key={task.id}
              task={task}
              run={run}
              busy={blocked}
              revision={revision}
            />
          )}
          <div className="execution-secondary">
            {state.current && (
              <TasksButton
                type="submit"
                disabled={blocked}
                onClick={() =>
                  run("end_of_day", { task_id: task.id, version: task.version })
                }
              >
                {tr("На кінець дня")}
              </TasksButton>
            )}
            <TasksButton
              type="submit"
              disabled={blocked}
              onClick={() => onDetails(task)}
            >
              {tr("Перенести / деталі")}
            </TasksButton>
          </div>
          {state.current && (
            <footer>
              <TasksButton
                type="submit"
                variant="primary"
                size="lg"
                className="primary execution-cta"
                disabled={blocked}
                onClick={() =>
                  run("complete", {
                    task_id: task.id,
                    version: task.version,
                    advance: false,
                  })
                }
              >
                {tr("Закінчити завдання")}
              </TasksButton>
            </footer>
          )}
        </article>
      ) : (
        <div className="execution-empty">
          <h2>{tr("На сьогодні доступних завдань немає")}</h2>
          <p>{tr("Виконано сьогодні: {n}", { n: state.completed_today ?? 0 })}</p>
          <p>
            {tr("Черга враховує графік, час і залежності. Нові доступні завдання з’являться автоматично.")}
          </p>
          <TasksButton
            type="submit"
            variant="primary"
            size="lg"
            className="primary execution-cta"
            disabled={blocked}
            onClick={finishWork}
          >
            {tr("Завершити роботу")}
          </TasksButton>
        </div>
      )}
    </section>
  );
}
