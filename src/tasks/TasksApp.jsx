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
import { resolveScreen, viewFromSearch, writeView, HOME } from "./shell/navigation";
import { taskIdFromSearch, writeTaskLink } from "./taskLink";
import { clearSessionListState } from "./taskFilters";
import { supabase } from "../supabase";
import TasksSelectEnhancer from "./components/ui/TasksSelectEnhancer";
import TasksButton from "./components/ui/TasksButton";
import TasksStateMessage from "./components/ui/TasksStateMessage";
import TrashToast from "./components/TrashToast";
import "./tasks.css";
// shared list / tree / trash table styles (formerly loaded only with the «Завдання» list screen, retired by Stage 4)
import "./screens/task-list.css";
// TODO: The shared primitives stylesheet is no longer loaded by Tasks; the Tasks UI library owns its styles.
// import "../ui/ui.css";
import "./components/ui/tasks-ui.css";
import "./shell/shell.css";
export default function TasksApp({ employee, onSignOut: signOutApp, onModules }) {
  useLocale();
  // РБ-017: «Показати закриті» resets on the next login, whichever way this session ends.
  const onSignOut = useCallback(() => {
    clearSessionListState();
    signOutApp?.();
  }, [signOutApp]);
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
    [screen, setScreen] = useState(() =>
      typeof window === "undefined" ? HOME : viewFromSearch(window.location.search) || HOME,
    ),
    [creating, setCreating] = useState(false),
    // РБ-023 / РБ-027: the open recurring template and a process draft handed over from the create dialog
    [recurringOpen, setRecurringOpen] = useState(null),
    [processDraft, setProcessDraft] = useState(null),
    // A `?task=<id>` link opens that task directly; tasks_details still enforces read access.
    [detail, setDetail] = useState(() => {
      const id =
        typeof window === "undefined"
          ? null
          : taskIdFromSearch(window.location.search);
      return id ? { id, title: `#${id}`, deepLink: true } : null;
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    // РБ-031: «Повторити дію» only for technical failures (network / unknown), never for a refused business rule
    [retryable, setRetryable] = useState(false),
    // РБ-036: «Завдання переміщено в кошик» with «Скасувати» / «Відкрити кошик»
    [trashNotice, setTrashNotice] = useState(null),
    [revision, setRevision] = useState(0);
  const [textSettings, setTextSettings] = useState(false);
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
  useEffect(() => {
    writeTaskLink(detail?.id ?? null);
  }, [detail?.id]);
  // the open section is mirrored in `?view=` (retired / unknown views are rewritten to the section actually shown)
  const capabilityList = context?.capabilities;
  useEffect(() => {
    if (capabilityList) writeView(resolveScreen(screen, capabilityList));
  }, [screen, capabilityList]);
  const refresh = useCallback(async () => {
    const id = ++generation.current;
    try {
      const [c, p, w, n] = await Promise.all([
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
      ]);
      if (alive.current && generation.current === id) {
        setContext(c);
        setPeople(p);
        setState(w);
        setUnreadStale(n === null);
        if (n !== null) setUnread(Number(n) || 0);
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
  const run = async (action, args, opts = {}) => {
    if (pending.current) return null;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await mutate(employee.id, action, args);
      if (alive.current) {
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
  const current = resolveScreen(screen, capabilities);
  // РБ-027: «Створити» preselects the type of the section it was pressed in.
  const createHere = () =>
    setCreating({ type: current === "recurring" ? "recurring" : current === "processes" ? "process" : "ordinary" });
  const sprintScreens = ["active_sprint", "tasks", "sprint_history"];
  const canCreate =
    capabilities.includes("tasks.create.self") ||
    capabilities.includes("tasks.assign");
  const onDeleted = (result) =>
    result?.deletion_id && setTrashNotice({ id: result.deletion_id, title: result.title, key: Date.now() });
  const props = { context, run, busy, onDetails: setDetail, revision, people, onDeleted };
  // a dialog shows the module message itself: the page never repeats it underneath (РБ-031)
  const dialogOpen = Boolean(detail || creating);
  // Back to modules never depends on browser history and drops the task link so the next visit starts clean.
  const toModules = onModules
    ? () => {
        writeTaskLink(null);
        onModules();
      }
    : undefined;
  const critical =
    worktime?.current &&
    state?.critical.find((t) => !t.acknowledged && t.ready);
  return (
    <TaskFeedback.Provider value={{ error, retry, retryable, busy, clearError: () => setError("") }}>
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
          onNavigate={setScreen}
          onSettings={() => setTextSettings(true)}
          onModules={toModules}
          onSignOut={onSignOut}
          onOpenTask={setDetail}
          onCreate={createHere}
          canCreate={canCreate}
        />
        {/* Styled option list for every native <select> of the module (the selects stay the real controls). */}
        <TasksSelectEnhancer />
        <WorkSidebar
          screen={current}
          capabilities={capabilities}
          onNavigate={setScreen}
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
          {current === "tasks" ? (
            <SprintPlanningScreen
              {...props}
              onNavigate={setScreen}
              onCreate={(initial) => setCreating(initial || true)}
            />
          ) : current === "active_sprint" ? (
            <ActiveSprintScreen
              {...props}
              onNavigate={setScreen}
              onCreate={(initial) => setCreating(initial || true)}
            />
          ) : current === "sprint_history" ? (
            <SprintHistoryScreen {...props} onNavigate={setScreen} />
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
              if (!creating.planned_date && !sprintScreens.includes(current)) setScreen("tasks");
            }}
            onRecurringCreated={(template) => {
              setScreen("recurring");
              setRecurringOpen(template.id);
            }}
            onProcessDraft={(draft) => {
              setScreen("processes");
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
            onClose={() => setDetail(null)}
            onOpenTemplate={(id) => {
              setDetail(null);
              setScreen("recurring");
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
              setScreen("trash");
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
      </div>
    </TaskFeedback.Provider>
  );
}
