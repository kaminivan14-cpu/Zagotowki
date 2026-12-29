import TextSettings from "../preferences/TextSettings";
import { tr, getLocale } from "../i18n/runtime";
import { useLocale } from "../i18n/useLocale";
import { useCallback, useEffect, useRef, useState } from "react";
import { read, mutate, errorText, operationKey } from "./client";
import { useWorktime } from "../worktime/context";
import { TaskFeedback } from "./feedback";
// Stage 4 (РБ-048): «Завдання» became «Планування завдань» (grouped by sprints); the former list screen stays in the
// code base (not routed), like the retired Stage 3 pages.
// import TaskListScreen from "./screens/TaskListScreen";
import SprintPlanningScreen from "./screens/SprintPlanningScreen";
import ActiveSprintScreen from "./screens/ActiveSprintScreen";
import SprintHistoryScreen from "./screens/SprintHistoryScreen";
// TODO: Retired by РБ-041 (Stage 3): the «Робота» and «Планування» pages are no longer routed (their URLs resolve to
// «Завдання»). Files, RPCs and data are kept (dependency report: docs/implementation/stage3-audit.md §4).
// import WorkScreen from "./screens/WorkScreen";
// import PlanningScreen from "./screens/PlanningScreen";
// TODO: Temporarily disabled (РБ-002 / У-006): Reports and Schedule are hidden from navigation and
// their screens are not reachable. The files, RPCs and tables are preserved for a separate review.
// import ReportsScreen from "./screens/ReportsScreen";
// import ScheduleScreen from "./screens/ScheduleScreen";
import AdminScreen from "./admin/AdminScreen";
import ProcessesScreen from "./screens/ProcessesScreen";
import TrashScreen from "./screens/TrashScreen";
import RecurringScreen from "./screens/RecurringScreen";
import { ResultInbox } from "./admin/TaskResult";
import "./admin/admin.css";
import TaskCreateDialog from "./components/TaskCreateDialog";
import TaskDetailsDialog from "./components/TaskDetailsDialog";
import CriticalTaskDialog from "./components/CriticalTaskDialog";
import WorkHeader from "./shell/WorkHeader";
import WorkSidebar from "./shell/WorkSidebar";
import { resolveScreen, HOME } from "./shell/navigation";
import { readLocation, initEntry, push, replace, entryIndex, enteredInApp, saveScroll } from "./shell/history";
import { useViewPrefsStore, ViewPrefsProvider } from "./viewPrefs";
import TeamScreen from "./screens/TeamScreen";
import NotificationToasts from "./notifications/NotificationToasts";
import NotificationSettings from "./notifications/NotificationSettings";
import { clearSessionListState } from "./taskFilters";
import { supabase } from "../supabase";
import TasksSelectEnhancer from "./components/ui/TasksSelectEnhancer";
import TasksButton from "./components/ui/TasksButton";
import TasksStateMessage from "./components/ui/TasksStateMessage";
import TrashToast from "./components/TrashToast";
import TasksConfirmationDialog from "./components/ui/TasksConfirmationDialog";
import { TimerProvider } from "./timerState";
import { hasDrafts, discardDrafts, useUnloadGuard } from "./drafts";
import { setRoleDirectory } from "./admin/roleRegistry";
import "./tasks.css";
// shared list / tree / trash table styles (formerly loaded only with the «Завдання» list screen, retired by Stage 4)
import "./screens/task-list.css";
// TODO: The shared primitives stylesheet is no longer loaded by Tasks; the Tasks UI library owns its styles.
// import "../ui/ui.css";
import "./components/ui/tasks-ui.css";
import "./components/stage5.css";
import "./shell/shell.css";
export default function TasksApp({ employee, onSignOut: signOutApp, onModules }) {
  useLocale();
  // РБ-017: «Показати закриті» resets on the next login, whichever way this session ends.
  useEffect(() => {
    const sub = supabase?.auth?.onAuthStateChange?.((event) => {
      if (event === "SIGNED_OUT") clearSessionListState();
    });
    return () => sub?.data?.subscription?.unsubscribe?.();
  }, []);
  const [context, setContext] = useState(null),
    [people, setPeople] = useState([]),
    [state, setState] = useState(null),
    [unread, setUnread] = useState(0),
    // The database lacks the Work-module functions (migrations 202611110001+ not applied): shown as a notice.
    [backendOutdated, setBackendOutdated] = useState(false),
    // The unread counter could not be refreshed (not "zero notifications"): the bell says so (D-52).
    [unreadStale, setUnreadStale] = useState(false),
    // РБ-048 / У-053: «Активний спринт» is the landing section; `?view=` reopens another one (?view=tasks = «Планування
    // завдань»; retired / unknown views → their successor / the start page)
    // РБ-082: the address is the source of truth for the page and the open task (Back / Forward, F5, links)
    [screen, setScreen] = useState(() => readLocation().screen || HOME),
    // «Команда» → «Планування завдань» of one person (РБ-079): one-shot parameters of the address
    [drill, setDrill] = useState(() => readLocation().drill),
    [creating, setCreating] = useState(false),
    // РБ-023 / РБ-027: the open recurring template and a process draft handed over from the create dialog
    [recurringOpen, setRecurringOpen] = useState(null),
    [processDraft, setProcessDraft] = useState(null),
    // A `?task=<id>` link opens that task directly; tasks_details still enforces read access.
    [detail, setDetail] = useState(() => {
      const id = readLocation().task;
      return id ? { id, title: `#${id}`, deepLink: true } : null;
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    // РБ-031: «Повторити дію» only for technical failures (network / unknown), never for a refused business rule
    [retryable, setRetryable] = useState(false),
    // РБ-036: «Завдання переміщено в кошик» with «Скасувати» / «Відкрити кошик»
    [trashNotice, setTrashNotice] = useState(null),
    [revision, setRevision] = useState(0),
    // Stage 5: the person's open timer (РБ-069) and a navigation that waits for «Закрити без збереження?» (РБ-068)
    [timer, setTimer] = useState({ timer: null, received: 0 }),
    [leaving, setLeaving] = useState(null),
    // РБ-081: the personal notification modes (account menu → «Сповіщення»)
    [notificationSettings, setNotificationSettings] = useState(false);
  const [textSettings, setTextSettings] = useState(false);
  // РБ-076: the personal list preferences, loaded before the list pages render
  const prefsStore = useViewPrefsStore(employee.id);
  // QA fix D2: list preferences still waiting for the server are confirmed before the session ends (≤ 2.5 s)
  const prefsIdle = prefsStore.whenIdle;
  const onSignOut = useCallback(async () => {
    clearSessionListState();
    await prefsIdle(2500);
    signOutApp?.();
  }, [signOutApp, prefsIdle]);
  useUnloadGuard();
  const worktime = useWorktime();
  const pending = useRef(false),
    alive = useRef(true),
    generation = useRef(0);
  useEffect(() => {
    const mounted = alive,
      requests = generation;
    mounted.current = true;
    document.body.classList.add("work-module-active");
    return () => {
      mounted.current = false;
      requests.current++;
      document.body.classList.remove("work-module-active");
    };
  }, []);
  // РБ-082: Back / Forward. The entry index tells the direction; with unsaved text (РБ-068) the step is undone at once and
  // «Є незбережені зміни…» decides: «Залишитися» stays exactly where the person was, «Закрити» repeats the step once.
  const index = useRef(entryIndex()),
    skipGuard = useRef(false),
    reverting = useRef(false);
  useEffect(() => {
    initEntry();
    index.current = entryIndex();
    const onPop = () => {
      const target = entryIndex(),
        delta = target - index.current;
      if (reverting.current) {
        reverting.current = false;
        return;
      }
      if (!skipGuard.current && hasDrafts() && delta !== 0) {
        reverting.current = true;
        window.history.go(-delta);
        setLeaving(() => () => {
          skipGuard.current = true;
          window.history.go(delta);
        });
        return;
      }
      skipGuard.current = false;
      index.current = target;
      const loc = readLocation();
      setScreen(loc.screen || HOME);
      setDrill(loc.drill);
      setDetail(loc.task ? (d) => (d?.id === loc.task ? d : { id: loc.task, title: `#${loc.task}` }) : null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  // a retired / unknown / not allowed `?view=` is rewritten to the section actually shown (no new history step)
  const capabilityList = context?.capabilities,
    teamAccess = context?.team_access || null;
  useEffect(() => {
    if (!capabilityList) return;
    const shown = resolveScreen(screen, capabilityList, { team: teamAccess });
    if (shown !== (readLocation().screen || HOME)) replace({ screen: shown, task: readLocation().task, drill: readLocation().drill });
  }, [screen, capabilityList, teamAccess]);
  const refresh = useCallback(async () => {
    const id = ++generation.current;
    try {
      const [c, p, w, n, tm] = await Promise.all([
        read("tasks_context"),
        read("tasks_assignable_people"),
        read("tasks_execution_state"),
        read("tasks_notifications_unread").catch((e) => {
          if (e?.code === "PGRST202") {
            setBackendOutdated(true);
            return 0;
          }
          // Any other failure keeps the last known count instead of silently showing zero.
          return null;
        }),
        // РБ-069: a server without Stage 5 has no timer read (the card keeps its own Start / Stop)
        read("tasks_timer_current").catch(() => undefined),
      ]);
      if (alive.current && generation.current === id) {
        setRoleDirectory(c?.roles);
        setContext(c);
        setPeople(p);
        setState(w);
        setUnreadStale(n === null);
        if (n !== null) setUnread(Number(n) || 0);
        if (tm !== undefined) setTimer({ timer: tm || null, received: Date.now() });
      }
    } catch (e) {
      if (alive.current && generation.current === id) {
        setError(errorText(e));
        if (e.code === "42501") {
          setContext(null);
          setState(null);
        }
      }
    }
  }, []);
  useEffect(() => {
    const initial = setTimeout(refresh, 0);
    const timer = setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);
  // `opts.onError`: the caller shows the failure itself, next to the action (РБ-031: once, near the action); without it the
  // module-level message is used.
  // Commands run one after another (the card saves fields while another one is still answering, РБ-058): a new command
  // waits for the previous one instead of being dropped; the same command with the same arguments while it is pending
  // (a double click) is not sent twice.
  const queue = useRef(Promise.resolve()),
    inFlight = useRef(new Map());
  const run = (action, args, opts = {}) => {
    const sig = JSON.stringify([action, args]);
    if (inFlight.current.has(sig)) return inFlight.current.get(sig);
    const next = queue.current.then(() => runNow(action, args, opts));
    inFlight.current.set(sig, next);
    queue.current = next.catch(() => null).finally(() => inFlight.current.delete(sig));
    return next;
  };
  const runNow = async (action, args, opts = {}) => {
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await mutate(employee.id, action, args);
      // РБ-074: a bulk action sends every task's own command quietly and reloads once at the end (reload())
      if (alive.current && !opts.quiet) {
        await refresh();
        setRevision((n) => n + 1);
      }
      return result ?? true;
    } catch (e) {
      if (alive.current) {
        if (opts.onError) opts.onError(e);
        else {
          setError(errorText(e));
          setRetryable(!/^(P0001|42501|23\d{3}|22\w{3})$/.test(e?.code || ""));
        }
      }
      return null;
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  };
  const retry = () => {
    try {
      const op = JSON.parse(sessionStorage.getItem(operationKey(employee.id)));
      if (op) void run(op.action, op.args);
      else void refresh();
    } catch {
      setError(
        tr("Не вдалося прочитати попередню дію. Зверніться до адміністратора."),
      );
    }
  };
  if (!context)
    return (
      <div className="app tasks-app work-shell work-loading" lang={getLocale()}>
        <div className="work-loading-card">
          {error ? (
            <TasksStateMessage kind="error" compact text={error} />
          ) : (
            <TasksStateMessage
              kind="loading"
              compact
              text={tr("Завантаження модуля…")}
            />
          )}
          <div className="tk-row">
            <TasksButton onClick={refresh}>{tr("Повторити")}</TasksButton>
            <TasksButton variant="ghost" onClick={onSignOut}>
              {tr("Вийти")}
            </TasksButton>
          </div>
        </div>
      </div>
    );
  const capabilities = context.capabilities || [];
  const current = resolveScreen(screen, capabilities, { team: teamAccess });
  // РБ-068: leaving the page (another section, «Модулі», sign-out) with an unsaved text asks first
  const guarded = (fn) => (...a) => (hasDrafts() ? setLeaving(() => () => fn(...a)) : fn(...a));
  // РБ-082: a page is a step of the browser history (its scroll position stays with the entry being left)
  const go = (next, nextDrill = null) => {
    saveScroll();
    push({ screen: next, task: null, drill: nextDrill });
    index.current = entryIndex();
    setScreen(next);
    setDrill(nextDrill);
    setDetail(null);
    window.scrollTo?.(0, 0);
  };
  function navigate(next, nextDrill) {
    if (hasDrafts()) setLeaving(() => () => go(next, nextDrill || null));
    else go(next, nextDrill || null);
  }
  // every way of opening a task (lists, subtasks of a card, timer, notifications, «Команда», links) is one step
  const openTask = (task) => {
    if (!task) return closeTask();
    push({ screen: current, task: task.id, drill });
    index.current = entryIndex();
    setDetail(task);
  };
  // × of the card: Back when the card was opened inside the module, otherwise (a direct link) the list of the same page
  function closeTask() {
    if (enteredInApp() && readLocation().task) {
      skipGuard.current = true;
      window.history.back();
      return;
    }
    replace({ screen: current, task: null, drill });
    setDetail(null);
  }
  const reload = async () => {
    await refresh();
    setRevision((n) => n + 1);
  };
  // РБ-027: «Створити» preselects the type of the section it was pressed in.
  const createHere = () =>
    setCreating({ type: current === "recurring" ? "recurring" : current === "processes" ? "process" : "ordinary" });
  const sprintScreens = ["active_sprint", "tasks", "sprint_history"];
  const canCreate =
    capabilities.includes("tasks.create.self") ||
    capabilities.includes("tasks.assign");
  function onDeleted(result) {
    // a new key per deletion (the toast restarts its timer); counted in the updater, never during render
    if (result?.deletion_id) setTrashNotice((old) => ({ id: result.deletion_id, title: result.title, key: (Number(old?.key) || 0) + 1 }));
  }
  const props = { context, run, busy, onDetails: openTask, revision, people, onDeleted, reload };
  // a dialog shows the module message itself: the page never repeats it underneath (РБ-031)
  const dialogOpen = Boolean(detail || creating);
  // Back to modules never depends on browser history and drops the task link so the next visit starts clean.
  const toModules = onModules
    ? guarded(() => {
        replace({ screen: current, task: null });
        onModules();
      })
    : undefined;
  const critical =
    worktime?.current &&
    state?.critical.find((t) => !t.acknowledged && t.ready);
  return (
    <TaskFeedback.Provider value={{ error, retry, retryable, busy, clearError: () => setError("") }}>
     <ViewPrefsProvider value={prefsStore}>
     <TimerProvider value={timer}>
      <div
        className="app tasks-app work-shell"
        lang={getLocale()}
        onInvalidCapture={(e) => {
          if (!e.target.validity.customError)
            e.target.setCustomValidity(
              tr(
                "Перевірте значення цього поля. Заповніть обов’язкові дані у вказаному форматі.",
              ),
            );
        }}
        onInputCapture={(e) => {
          if (e.target.setCustomValidity) e.target.setCustomValidity("");
        }}
      >
        <WorkHeader
          employee={employee}
          capabilities={capabilities}
          screen={current}
          unread={unread}
          unreadStale={unreadStale}
          run={run}
          onNavigate={navigate}
          onSettings={() => setTextSettings(true)}
          onNotificationSettings={() => setNotificationSettings(true)}
          onModules={toModules}
          onSignOut={guarded(onSignOut)}
          onOpenTask={openTask}
          onCreate={createHere}
          canCreate={canCreate}
        />
        {/* Styled option list for every native <select> of the module (the selects stay the real controls). */}
        <TasksSelectEnhancer />
        <WorkSidebar
          screen={current}
          capabilities={capabilities}
          teamAccess={teamAccess}
          onNavigate={navigate}
          onCreate={createHere}
          canCreate={canCreate}
        />
        {/* TODO: Temporarily disabled (РБ-001/РБ-003): the previous horizontal header and tab bar were
            replaced by WorkHeader + WorkSidebar. The old markup is kept in git history and in
            docs/work-module-audit.md §2 for reference; no functionality was removed. */}
        <main
          className={`work-main ${
            sprintScreens.includes(current)
              ? "task-list-main"
              : current === "processes"
                ? "processes-main"
                : current === "planning"
                  ? "planning-main"
                  : current === "work"
                    ? "work-main-narrow"
                    : ""
          }`}
        >
          <div className="work-notices">
            {backendOutdated && (
              <p role="alert" className="work-backend-outdated">
                {tr(
                  "Сервер ще не оновлено до цієї версії модуля «Робота»: ієрархія підзавдань, сповіщення та нові дії працюють обмежено.",
                )}{" "}
                {capabilities.includes("tasks.admin") &&
                  tr(
                    "Застосуйте міграції 202611110001, 202611120001, 202611120002 і 202611140001 (docs/work-module-rollout.md).",
                  )}
              </p>
            )}
            <ResultInbox run={run} busy={busy} revision={revision} />
            <p role="alert">
              {!dialogOpen && error}
              {!dialogOpen && error && retryable && (
                <TasksButton size="sm" disabled={busy} onClick={retry}>
                  {tr("Повторити дію")}
                </TasksButton>
              )}
            </p>
          </div>
          {prefsStore.status === "loading" && ["tasks", "active_sprint", "team"].includes(current) ? (
            <TasksStateMessage kind="loading" />
          ) : current === "tasks" ? (
            <SprintPlanningScreen
              key={`planning:${drill?.assignee || ""}:${drill?.sprint || ""}`}
              {...props}
              drill={drill}
              onNavigate={navigate}
              onCreate={(initial) => setCreating(initial || true)}
            />
          ) : current === "active_sprint" ? (
            <ActiveSprintScreen
              {...props}
              onNavigate={navigate}
              onCreate={(initial) => setCreating(initial || true)}
            />
          ) : current === "team" ? (
            <TeamScreen {...props} onDrill={(assignee, sprint) => navigate("tasks", { assignee, sprint })} />
          ) : current === "sprint_history" ? (
            <SprintHistoryScreen {...props} onNavigate={navigate} />
          ) : current === "processes" ? (
            <ProcessesScreen
              {...props}
              locations={state?.locations || []}
              draft={processDraft}
              onDraftUsed={() => setProcessDraft(null)}
            />
          ) : current === "trash" ? (
            <TrashScreen {...props} focusId={trashNotice?.id} />
          ) : current === "recurring" ? (
            <RecurringScreen
              {...props}
              onCreate={(type) => setCreating({ type })}
              openTemplate={recurringOpen}
              onOpenTemplate={setRecurringOpen}
            />
          ) : (
            /* TODO: Temporarily disabled (У-006):
               ) : current === "reports" ? (<ReportsScreen {...props} />
               ) : current === "schedule" ? (<ScheduleScreen {...props} /> */
            <AdminScreen {...props} employee={employee} />
          )}
        </main>
        {notificationSettings && <NotificationSettings onClose={() => setNotificationSettings(false)} />}
        {/* РБ-081 «Звичайне»: new notifications pop up (Фонове / Вимкнено never do) */}
        <NotificationToasts revision={unread} onOpenTask={openTask} />
        {textSettings && (
          <TextSettings
            employee={employee}
            onClose={() => setTextSettings(false)}
          />
        )}
        {creating && (
          <TaskCreateDialog
            initialPlannedDate={creating.planned_date}
            initialEmployeeId={creating.employee_id}
            initialParent={creating.parent}
            initialType={creating.type || "ordinary"}
            initialSprint={creating.sprint}
            onTaskCreated={() => {
              // РБ-027: land in the object's section (Stage 4: both sprint pages are task sections)
              if (!creating.planned_date && !sprintScreens.includes(current)) go("tasks");
            }}
            onRecurringCreated={(template) => {
              go("recurring");
              setRecurringOpen(template.id);
            }}
            onProcessDraft={(draft) => {
              go("processes");
              setProcessDraft(draft);
            }}
            context={context}
            people={people}
            run={run}
            busy={busy}
            onClose={() => setCreating(false)}
          />
        )}
        {detail && (
          <TaskDetailsDialog
            key={detail.id}
            {...props}
            task={detail}
            onClose={closeTask}
            onOpenTemplate={(id) => {
              go("recurring");
              setRecurringOpen(id);
            }}
          />
        )}
        {trashNotice && (
          <TrashToast
            key={trashNotice.key}
            notice={trashNotice}
            run={run}
            busy={busy}
            onOpenTrash={() => {
              setTrashNotice(null);
              go("trash");
            }}
            onClose={() => setTrashNotice(null)}
          />
        )}
        {critical && (
          <CriticalTaskDialog
            key={critical.id}
            task={critical}
            run={run}
            busy={busy}
          />
        )}
        {leaving && (
          <TasksConfirmationDialog
            title={tr("Є незбережені зміни. Закрити без збереження?")}
            text={tr("Незбережений текст буде втрачено.")}
            confirmLabel={tr("Закрити")}
            cancelLabel={tr("Залишитися")}
            onConfirm={() => {
              const action = leaving;
              setLeaving(null);
              discardDrafts();
              action();
            }}
            onCancel={() => setLeaving(null)}
          />
        )}
      </div>
     </TimerProvider>
     </ViewPrefsProvider>
    </TaskFeedback.Provider>
  );
}
