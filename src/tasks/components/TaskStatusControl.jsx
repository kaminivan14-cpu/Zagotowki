import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { tr } from "../../i18n/runtime";
import { useLocale } from "../../i18n/useLocale";
import { statuses } from "../labels.uk";
import { errorText } from "../client";
import { canonicalStatus, needsReason, nextStatus, statusOptions, statusReasons } from "../statusModel";
import { StatusBadge } from "./TaskBadges";
import TasksButton from "./ui/TasksButton";
import TasksIcon from "./ui/TasksIcon";
import useTasksDismissable from "./ui/useTasksDismissable";
// РБ-032 / РБ-031: one control for every status change, in the task list (row status) and in the task card (status chip
// and the «→ next status» button). The choices mirror the server rules (statusModel.js); the server still decides.
//  * menu      — five primary statuses, a divider, «Призупинено» / «Скасовано»; refused choices are disabled with the
//                reason as tooltip and as visible text for keyboard / screen-reader users.
//  * reason    — optional comment for «Призупинено» / «Скасовано» (saved with the status event).
//  * confirm   — completion: «У чек-листі N невиконаних пунктів. Все одно завершити?» and, when no time was recorded,
//                the single line «Додатковий час не буде записано». The checklist never blocks (П-7).
//  * backlog   — Stage 4 (У-039): moving a task with a deadline to Backlog clears the deadline only after confirmation
//                («Дедлайн 20.12.2026 буде очищено…»); the change is then sent with `confirm: true`.
//  * error     — a refused change is explained once, here, next to the control; a link leads to the section to fix
//                (`errorAction`), «Повторити» only for technical failures.
// The panel floats (portal, fixed position): opening it never moves the surrounding layout (РБ-030).
const GAP = 6,
  EDGE = 8;
const business = (e) => /^(P0001|42501|23\d{3}|22\w{3})$/.test(e?.code || "");
export default function TaskStatusControl({
  task,
  perms,
  onSubmit, // async (status, reason, opts) => null | error; opts = { confirm } for Backlog
  mode = "chip", // chip | next
  checklistOpen = 0,
  timeRecorded = true,
  overdue = false,
  busy = false,
  errorAction, // (code) => { label, onClick } | null
  className = "",
  zone,
}) {
  useLocale();
  const [open, setOpen] = useState(false),
    [step, setStep] = useState("menu"),
    [target, setTarget] = useState(null),
    [reason, setReason] = useState(""),
    [failure, setFailure] = useState(null),
    [sending, setSending] = useState(false),
    [place, setPlace] = useState(null),
    [host, setHost] = useState(null);
  const panelRef = useRef(null),
    triggerRef = useRef(null);
  const close = useCallback(() => {
    setOpen(false);
    setStep("menu");
    setTarget(null);
    setReason("");
    setFailure(null);
  }, []);
  const ref = useTasksDismissable(open, close, panelRef);
  const code = canonicalStatus(task.status);
  const next = nextStatus(task);
  const options = statusOptions(task, perms);
  const nextOption = next && [...options.primary, ...options.special].find((o) => o.value === next);
  const anyActive = [...options.primary, ...options.special].some((o) => !o.disabled);
  useLayoutEffect(() => {
    if (!open) return undefined;
    const position = () => {
      const trigger = triggerRef.current,
        panel = panelRef.current;
      if (!trigger || !panel) return;
      const r = trigger.getBoundingClientRect(),
        w = panel.offsetWidth,
        h = panel.offsetHeight,
        vw = document.documentElement.clientWidth,
        vh = window.innerHeight;
      const below = r.bottom + GAP + h <= vh - EDGE || r.top - GAP - h < EDGE;
      const top = below ? r.bottom + GAP : r.top - GAP - h;
      const left = mode === "next" ? r.right - w : r.left;
      setPlace({ top: Math.max(EDGE, Math.min(top, vh - EDGE - h)), left: Math.max(EDGE, Math.min(left, vw - EDGE - w)) });
    };
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open, step, failure, mode]);
  // focus the first actionable element of the panel when it opens or changes step (keyboard users)
  useEffect(() => {
    if (!open || !place) return;
    panelRef.current?.querySelector("textarea, button:not([disabled]), [role=menuitemradio]:not([aria-disabled=true])")?.focus();
  }, [open, step, place]);
  const openPanel = (initial) => {
    setPlace(null);
    setHost(triggerRef.current?.closest("dialog") || triggerRef.current?.closest(".work-shell") || document.body);
    setStep(initial);
    setOpen(true);
  };
  const submit = async (to, why, opts) => {
    setSending(true);
    setFailure(null);
    const err = await onSubmit(to, why?.trim() ? why.trim() : undefined, opts);
    setSending(false);
    if (!err) {
      close();
      return;
    }
    setTarget(to);
    setFailure(err);
    setStep("error");
    if (!open) openPanel("error");
  };
  const choose = (to) => {
    setTarget(to);
    if (needsReason(to)) {
      setStep("reason");
      if (!open) openPanel("reason");
    } else if (to === "backlog" && (task.deadline_at || task.progress?.total > 0)) {
      setStep("backlog");
      if (!open) openPanel("backlog");
    } else if (to === "completed" && (checklistOpen > 0 || !timeRecorded)) {
      setStep("confirm");
      if (!open) openPanel("confirm");
    } else void submit(to);
  };
  const failureCode = failure?.message?.match(/[A-Z][A-Z_]{4,}/)?.[0] || "";
  const action = failure && business(failure) ? errorAction?.(failureCode) : null;
  const disabled = busy || sending;
  const trigger =
    mode === "next" ? (
      nextOption && !nextOption.disabled ? (
        <TasksButton
          ref={triggerRef}
          size="sm"
          variant={next === "completed" ? "primary" : "secondary"}
          icon={next === "completed" ? "check" : undefined}
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => choose(next)}
        >
          {code === "on_hold" ? tr("Відновити: {status}", { status: statuses[next] }) : `→ ${statuses[next]}`}
        </TasksButton>
      ) : null
    ) : (
      <TasksButton
        ref={triggerRef}
        variant="ghost"
        size="sm"
        className="task-status-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={tr("Статус: {status}. Змінити статус", { status: statuses[code] || code })}
        disabled={disabled || !anyActive}
        title={!anyActive ? tr("Немає дозволу змінювати статус цього завдання.") : undefined}
        onClick={() => (open ? close() : openPanel("menu"))}
      >
        <StatusBadge status={task.status} overdue={overdue} />
        {anyActive && <TasksIcon name="chevronDown" size={14} />}
      </TasksButton>
    );
  if (!trigger) return null;
  const option = (o) => (
    <button
      key={o.value}
      type="button"
      role="menuitemradio"
      aria-checked={o.current}
      aria-disabled={o.disabled && !o.current ? true : undefined}
      className={`task-status-option ${o.current ? "is-current" : ""} ${o.disabled && !o.current ? "is-disabled" : ""}`.trim()}
      title={o.reason ? tr(statusReasons[o.reason]) : undefined}
      onClick={() => !o.disabled && choose(o.value)}
    >
      <StatusBadge status={o.value} />
      {o.current && <TasksIcon name="check" size={14} className="task-status-check" />}
      {o.reason && <small className="task-status-why">{tr(statusReasons[o.reason])}</small>}
    </button>
  );
  return (
    <div ref={ref} className={`task-status-control task-status-${mode} ${className}`.trim()}>
      {trigger}
      {open &&
        host &&
        createPortal(
          <div
            ref={panelRef}
            className="task-status-panel tk-menu-floating"
            role={step === "menu" ? "menu" : "dialog"}
            aria-label={step === "menu" ? tr("Змінити статус") : statuses[target] || tr("Статус")}
            style={place ? { top: place.top, left: place.left } : { top: 0, left: 0, visibility: "hidden" }}
          >
            {step === "menu" && (
              <>
                {options.primary.map(option)}
                <div className="tk-menu-sep" role="separator" />
                {options.special.map(option)}
              </>
            )}
            {step === "reason" && (
              <form
                className="task-status-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit(target, reason);
                }}
              >
                <strong>{tr("Новий статус: {status}", { status: statuses[target] })}</strong>
                <label className="tk-field">
                  <span className="tk-field-label">{tr("Причина (необов’язково)")}</span>
                  <textarea rows={3} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} />
                </label>
                <div className="task-status-buttons">
                  <TasksButton size="sm" variant="ghost" onClick={close} disabled={sending}>
                    {tr("Скасувати")}
                  </TasksButton>
                  <TasksButton size="sm" variant={target === "cancelled" ? "danger" : "primary"} type="submit" disabled={sending}>
                    {target === "cancelled" ? tr("Скасувати завдання") : tr("Призупинити")}
                  </TasksButton>
                </div>
              </form>
            )}
            {step === "confirm" && (
              <div className="task-status-form">
                {checklistOpen > 0 ? (
                  <p>{tr("У чек-листі {n} невиконаних пунктів. Все одно завершити?", { n: checklistOpen })}</p>
                ) : (
                  <p>{tr("Завершити завдання?")}</p>
                )}
                {!timeRecorded && <p className="tk-muted task-status-note">{tr("Додатковий час не буде записано")}</p>}
                <div className="task-status-buttons">
                  <TasksButton size="sm" variant="ghost" onClick={close} disabled={sending}>
                    {tr("Скасувати")}
                  </TasksButton>
                  <TasksButton size="sm" variant="primary" icon="check" onClick={() => void submit("completed")} disabled={sending}>
                    {tr("Завершити")}
                  </TasksButton>
                </div>
              </div>
            )}
            {step === "backlog" && (
              <div className="task-status-form">
                {task.deadline_at && (
                  <p>
                    {tr("Дедлайн {date} буде очищено, бо в беклозі завдання не мають дедлайну. Перенести?", {
                      date: new Intl.DateTimeFormat("uk-UA", { timeZone: zone || undefined, day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(task.deadline_at)),
                    })}
                  </p>
                )}
                {task.progress?.total > 0 && (
                  <p className="tk-muted task-status-note">{tr("Підзавдання з того самого спринту перейдуть у беклог разом із ним; їхні дедлайни теж буде очищено.")}</p>
                )}
                <div className="task-status-buttons">
                  <TasksButton size="sm" variant="ghost" onClick={close} disabled={sending}>
                    {tr("Скасувати")}
                  </TasksButton>
                  <TasksButton size="sm" variant="primary" onClick={() => void submit("backlog", undefined, { confirm: true })} disabled={sending}>
                    {tr("Перенести в беклог")}
                  </TasksButton>
                </div>
              </div>
            )}
            {step === "error" && failure && (
              <div className="task-status-form" role="alert">
                <p className="task-status-error">
                  <TasksIcon name="alert" size={16} />
                  <span>{errorText(failure)}</span>
                </p>
                <div className="task-status-buttons">
                  {action && (
                    <TasksButton
                      size="sm"
                      variant="link"
                      onClick={() => {
                        close();
                        action.onClick();
                      }}
                    >
                      {action.label}
                    </TasksButton>
                  )}
                  {!business(failure) && (
                    <TasksButton size="sm" onClick={() => void submit(target, reason, target === "backlog" ? { confirm: true } : undefined)} disabled={sending}>
                      {tr("Повторити")}
                    </TasksButton>
                  )}
                  <TasksButton size="sm" variant="ghost" onClick={close}>
                    {tr("Закрити")}
                  </TasksButton>
                </div>
              </div>
            )}
          </div>,
          host,
        )}
    </div>
  );
}
