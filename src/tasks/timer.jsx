import { tr } from "../i18n/runtime";
import TasksIcon from "./components/ui/TasksIcon";
import TasksConfirmationDialog from "./components/ui/TasksConfirmationDialog";
import { clock } from "./duration";
import { useTimer, elapsedNow, useTick, LONG_RUN_SECONDS } from "./timerState";
// The person's timer (РБ-069 / У-060). The server is the source of truth (tasks_timer_current: state + elapsed seconds
// computed from its own timestamps, pauses excluded); the client only adds the seconds since that answer to the display,
// once a second. The value is re-read with the module refresh (every 15 s, on focus, after every command), so a reload,
// another tab or another device shows the same timer.
// header: «⏱ 00:12:34 · #226 Назва» on every page; a click opens the task (title only when the task is readable)
export function HeaderTimer({ onOpenTask }) {
  const { timer, received } = useTimer();
  const now = useTick(timer?.state === "running");
  if (!timer) return null;
  const elapsed = elapsedNow(timer, received, now),
    long = timer.state === "running" && elapsed >= LONG_RUN_SECONDS;
  const name = timer.readable && timer.title ? `#${timer.task_id} ${timer.title}` : `#${timer.task_id}`;
  return (
    <button
      type="button"
      className={`work-timer ${timer.state === "paused" ? "is-paused" : ""} ${long ? "is-long" : ""}`.trim()}
      title={long ? tr("Таймер працює понад 10 годин. Перевірте, чи не забули його зупинити.") : timer.state === "paused" ? tr("Таймер на паузі") : tr("Відкрити завдання таймера")}
      onClick={() => timer.readable && onOpenTask?.({ id: timer.task_id, title: timer.title || `#${timer.task_id}` })}
    >
      <TasksIcon name={timer.state === "paused" ? "pause" : "clock"} size={15} />
      <span className="work-timer-time" aria-label={tr("Минуло {t}", { t: clock(elapsed) })}>
        {clock(elapsed)}
      </span>
      <span className="work-timer-sep" aria-hidden="true">
        ·
      </span>
      <span className="work-timer-task">{name}</span>
      {long && <TasksIcon name="alert" size={14} className="work-timer-alert" />}
      {timer.state === "paused" && <span className="sr-only">{tr("пауза")}</span>}
    </button>
  );
}
// «Таймер працює на #226 (00:42:10). Зупинити його і запустити тут?» — «Зупинити і запустити» / «Скасувати»
export function TimerSwitchDialog({ timer, received, busy, onConfirm, onCancel }) {
  const now = useTick(timer?.state === "running");
  return (
    <TasksConfirmationDialog
      title={tr("Таймер уже працює")}
      text={tr("Таймер працює на #{id} ({time}). Зупинити його і запустити тут?", { id: timer.task_id, time: clock(elapsedNow(timer, received, now)) })}
      details={<p className="tk-muted">{tr("Час першої сесії буде записано в облік часу того завдання.")}</p>}
      confirmLabel={tr("Зупинити і запустити")}
      cancelLabel={tr("Скасувати")}
      busy={busy}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
