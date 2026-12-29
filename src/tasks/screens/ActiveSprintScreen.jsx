import { useMemo, useState } from "react";
import { tr } from "../../i18n/runtime";
import { useLocale } from "../../i18n/useLocale";
import TasksButton from "../components/ui/TasksButton";
import TasksIcon from "../components/ui/TasksIcon";
import TasksStateMessage from "../components/ui/TasksStateMessage";
import TaskTreeTable from "../components/TaskTreeTable";
import DeleteTaskDialog from "../components/DeleteTaskDialog";
import DuplicateTaskDialog from "../components/DuplicateTaskDialog";
import { ViewModeTitle, MoveTargetDialog, Segmented, SprintMeter } from "../components/SprintParts";
import { SprintSection, SprintPager } from "../components/SprintSection";
import { useTreeExpansion } from "../components/useSprintLayout";
import { sprintTableProps, participantsOf } from "../components/sprintTableProps";
import { useSprintData } from "../components/useSprintData";
import { useSprintMove } from "../components/useSprintMove";
import { tasksCount } from "../components/sprintConfig";
import SprintToolbar from "../components/SprintToolbar";
import SprintBoard from "../components/SprintBoard";
import { useSprintPage } from "../components/useSprintPage";
import TasksPopover from "../components/ui/TasksPopover";
import ColumnsMenu from "../components/ColumnsMenu";
import SprintSummary from "../components/SprintSummary";
import QuickTaskRow from "../components/QuickTaskRow";
import BulkBar, { BulkResult } from "../components/BulkBar";
import CopyLinkFeedback from "../components/CopyLinkFeedback";
import { useCopyLink } from "../components/useCopyLink";
import { useListEditing } from "../components/useListEditing";
import { visibleColumns } from "../listColumns";
import { useRestoreScroll } from "../shell/history";
import {
  openSprints, rowFilter, visibleByTab, buildGroupRows, groupSummary, tabCounts, typeCounts, peopleCounts, sprintTitle, sprintShort,
  sprintRange, sprintToneOf, daysLeftLabel, weekView, weekStart, addDays, weekBounds, dmy, groupOf, quarterLabel, pageTree, listSummary,
} from "../sprints";
import "../components/sprints.css";
// РБ-044 «Активний спринт» (the module's start page, РБ-048 / У-053: «Релевантні мені» + «Місяць»): only the current
// sprint, as the same task table as the planning page (List) or a Kanban board (Board, У-041); Month / Week (РБ-051 /
// У-044 / У-046) with week navigation forward to the last created sprint and back to the start of the active sprint.
// List/Board and Month/Week are remembered for the user; Week always reopens at the current week.
export default function ActiveSprintScreen({ context, revision, onDetails, onCreate, run, busy, onDeleted, onNavigate, people, reload }) {
  useLocale();
  const me = context.employee_id,
    zone = context.settings.company_timezone;
  const page = useSprintPage("active", me, { defaultView: "relevant" });
  const { view, setView, query, types, showClosed, tab, filtersOpen, setFiltersOpen } = page;
  // List / Board and Month / Week are saved for the person and page (РБ-076); Week always reopens at the current week
  const { layout, period, compact } = page;
  const [week, setWeek] = useState(null),
    [retry, setRetry] = useState(0),
    [selected, setSelected] = useState([]),
    [bulkOutcome, setBulkOutcome] = useState(null),
    [deleting, setDeleting] = useState(null),
    [duplicating, setDuplicating] = useState(null),
    [openNoDeadline, setOpenNoDeadline] = useState(() => new Set(["all"]));
  const setLayout = (v) => page.setLayout(v);
  const setPeriod = (v) => {
    page.setPeriod(v);
    if (v === "week") setWeek(null); // Week always starts at the current week (РБ-051)
  };
  const columns = visibleColumns(page.columns);
  const editing = useListEditing({ context, people, run, zone });
  const link = useCopyLink();
  const { sprintData: sd, error, loading } = useSprintData({ revision, showClosed, retry });
  const move = useSprintMove({ run, sprints: sd?.sprints, today: sd?.today, zone, rowsById: sd?.byId });
  const canCreate = context.capabilities.includes("tasks.create.self") || context.capabilities.includes("tasks.assign");
  const model = useMemo(() => {
    if (!sd) return null;
    const open = openSprints(sd.sprints);
    const current = open.find((s) => s.id === sd.current_sprint_id) || open.find((s) => s.state === "active");
    if (!current) return { current: null };
    const tones = new Map(open.map((s) => [s.id, sprintToneOf(s)]));
    const opts = { view, query, types, zone },
      // the board always has its «Виконано» column filled (Cancelled is never on it); the list follows «Показати закриті»
      tabOpts = { showClosed: showClosed || layout === "board", tab },
      pass = rowFilter(opts);
    const bounds = weekBounds(sd.sprints, current.id);
    const today = sd.today,
      thisWeek = weekStart(today),
      w = week && bounds ? (week < bounds.min ? bounds.min : week > bounds.max ? bounds.max : week) : thisWeek;
    const withParent = (r) => ({ ...r, parent_ref: r.parent_task_id && sd.byId.has(r.parent_task_id) ? { id: r.parent_task_id, title: sd.byId.get(r.parent_task_id).title, status: sd.byId.get(r.parent_task_id).status } : null });
    // population = what the period shows; counts, chips and people are computed on it
    let population, groups, noDeadline = [], summary;
    if (period === "month") {
      population = sd.scope.filter((r) => r.sprint_id === current.id);
      const members = population.filter(pass);
      groups = [{ key: current.id, sprint: current, tone: tones.get(current.id), members, shown: members.filter((r) => visibleByTab(r, tabOpts)) }];
      summary = groupSummary(members);
    } else {
      const wv = weekView(sd.scope.filter((r) => groupOf(r) !== "backlog"), { sprints: sd.sprints, currentSprintId: current.id, week: w, today, zone });
      population = [...wv.groups.flatMap((g) => g.rows), ...wv.noDeadline.flatMap((g) => g.rows)];
      groups = wv.groups.map((g) => {
        const members = g.rows.filter(pass);
        return { key: g.sprint.id, sprint: g.sprint, tone: tones.get(g.sprint.id), members, shown: members.filter((r) => visibleByTab(r, tabOpts)) };
      });
      noDeadline = wv.noDeadline.map((g) => {
        const members = g.rows.filter(pass);
        return { key: `nd-${g.sprint.id}`, sprintKey: g.sprint.id, sprint: g.sprint, tone: tones.get(g.sprint.id), members, shown: members.filter((r) => visibleByTab(r, tabOpts)) };
      });
      // week progress: the dated tasks only (the no-deadline blocks do not count, РБ-051)
      summary = groupSummary(groups.flatMap((g) => g.members));
    }
    for (const g of [...groups, ...noDeadline])
      g.rows = buildGroupRows(g.shown, sd.byId, { showClosed, sort: query.sort, dir: query.dir, groupKey: g.sprintKey ?? g.key });
    // РБ-078: the rows of the period after the filters (before the tab and paging); completion as in the sprint bar
    const totals = listSummary([...groups, ...noDeadline].flatMap((g) => g.members));
    totals.completion = summary;
    return {
      current, groups, noDeadline, summary, totals, bounds, week: w, thisWeek, withParent, tone: tones.get(current.id),
      sprintSummary: groupSummary(sd.scope.filter((r) => r.sprint_id === current.id).filter(pass)),
      counts: tabCounts(population, opts),
      types: typeCounts(population, { ...opts, ...tabOpts }),
      people: peopleCounts(population, { ...opts, ...tabOpts }),
      viewCounts: Object.fromEntries(["my", "team", "relevant", "all"].map((v) => [v, population.filter((r) => rowFilter({ ...opts, view: v })(r) && visibleByTab(r, tabOpts)).length])),
    };
  }, [sd, view, query, types, zone, showClosed, tab, period, week, layout]);
  const [expanded, setExpanded] = useTreeExpansion(model?.groups ? [...model.groups, ...model.noDeadline].flatMap((g) => g.rows.filter((r) => !r.match).map((r) => r.id)) : []);
  // only tasks the list shows now stay selected (РБ-074)
  const shownIds = new Set(model?.groups ? [...model.groups, ...model.noDeadline].flatMap((g) => g.rows.filter((r) => r.match !== false).map((r) => r.id)) : []);
  const chosen = selected.filter((id) => shownIds.has(id));
  useRestoreScroll(Boolean(model?.groups));
  const changeStatus = async (t, status, reason, opts) => {
    let failure = null;
    const ok = await run("status", { task_id: t.id, version: t.version, status, ...(reason ? { reason } : {}), ...(opts?.confirm ? { confirm: true } : {}) }, { onError: (e) => (failure = e) });
    return ok ? null : failure || new Error("PENDING_OPERATION");
  };
  const canDelete = (t) => t.created_by_employee_id === me || context.capabilities.includes("tasks.delete.any");
  // pages of 20 top-level rows per block (a parent keeps its subtasks); back to page 1 whenever the result changes
  const resultKey = JSON.stringify([view, query, types, showClosed, tab, period, model?.week]);
  const [paging, setPaging] = useState({ key: resultKey, pages: {} });
  const pageOf = (k) => (paging.key === resultKey ? paging.pages[k] : 1) || 1;
  const setPage = (k, n) => setPaging((p) => ({ key: resultKey, pages: { ...(p.key === resultKey ? p.pages : {}), [k]: n } }));
  const table = (g) => {
    const paged = pageTree(g.rows, pageOf(g.key), 20);
    return (
      <>
        <TaskTreeTable
          label={tr("Завдання: {name}", { name: sprintTitle(g.sprint) })}
          rows={paged.rows}
          expanded={expanded}
          onExpandedChange={setExpanded}
          zone={zone}
          onOpen={onDetails}
          onDelete={(t) => setDeleting(t)}
          run={run}
          busy={busy}
          selected={selected}
          onSelectedChange={(ids) => setSelected((old) => [...new Set([...old.filter((id) => !paged.rows.some((r) => r.id === id)), ...ids.filter((id) => paged.rows.some((r) => r.id === id))])])}
          canCreate={canCreate}
          canDelete={canDelete}
          compact={compact}
          columns={columns}
          sprintsById={sd.sprintsById}
          inline={{ ...editing.inline, onSprint: (t) => move.choose([t.id]) }}
          onStatus={changeStatus}
          {...sprintTableProps({ groupKey: g.sprintKey ?? g.key, sprint: g.sprint, sprintsById: sd.sprintsById, zone, onMoveMenu: (t) => move.choose([t.id]), onDuplicate: canCreate ? (t) => setDuplicating(t) : null, onCopyLink: (t) => void link.copy(t) })}
        />
        {canCreate && g.sprint?.state !== "closing" && (
          <QuickTaskRow target={g.sprint.id} run={run} people={people} canAssign={context.capabilities.includes("tasks.assign")} zone={zone} label={sprintTitle(g.sprint)} />
        )}
        <SprintPager paged={paged} onPage={(n) => setPage(g.key, n)} label={tr("Сторінки: {name}", { name: sprintTitle(g.sprint) })} />
      </>
    );
  };
  const current = model?.current;
  const weekLabel = model?.week ? `${dmy(model.week).slice(0, 5)} – ${dmy(addDays(model.week, 6)).slice(0, 5)}` : "";
  const crossMonth = period === "week" && model?.groups?.length > 1;
  const atStart = Boolean(model?.bounds) && model.week <= model.bounds.min;
  return (
    <section className={`task-list-screen tk-list-screen sprint-page sprint-active-page show-category ${compact ? "compact" : ""}`.trim()}>
      <header className="tk-page-head sprint-page-head">
        <div className="tk-page-title">
          <ViewModeTitle page={tr("Активний спринт")} view={view} onView={setView} counts={model?.viewCounts} teamAvailable={sd?.team_available !== false} />
        </div>
        <div className="tk-page-actions">
          <Segmented label={tr("Період")} value={period} onChange={setPeriod} items={[{ id: "month", label: tr("Місяць") }, { id: "week", label: tr("Тиждень") }]} />
          <Segmented label={tr("Вигляд")} value={layout} onChange={setLayout} items={[{ id: "list", label: tr("Список") }, { id: "board", label: tr("Дошка") }]} />
          <TasksButton icon="filter" aria-expanded={filtersOpen} aria-pressed={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
            {tr("Фільтри")}
          </TasksButton>
          <TasksButton variant="primary" icon="plus" disabled={!canCreate} onClick={() => onCreate({ type: "ordinary", sprint: current?.id })}>
            {tr("Створити завдання")}
          </TasksButton>
        </div>
      </header>
      {current && (
        // РБ-044: name, dates, days left, done / total and the bar; in Week (РБ-051) the week's dates and its progress
        <section className={`sprint-bar ${model.tone || "tone-1"}`} aria-label={tr("Поточний спринт")}>
          <h3 className="sprint-name">{sprintTitle(current)}</h3>
          {period === "month" ? (
            <>
              <span className="sprint-quarter">{quarterLabel(current)}</span>
              <span className="sprint-active-badge">{tr("Активний")}</span>
              <span className="sprint-meta">
                {sprintRange(current)} · {daysLeftLabel(current, sd.today)}
              </span>
            </>
          ) : (
            <div className="sprint-week" role="group" aria-label={tr("Навігація по тижнях")}>
              <TasksButton size="sm" variant="secondary" icon="chevronLeft" iconOnly disabled={!model.bounds || atStart} onClick={() => setWeek(addDays(model.week, -7))}>
                {tr("Попередній тиждень")}
              </TasksButton>
              <strong className="sprint-week-range" aria-live="polite">{weekLabel}</strong>
              <TasksButton size="sm" variant="secondary" icon="chevronRight" iconOnly disabled={!model.bounds || model.week >= model.bounds.max} onClick={() => setWeek(addDays(model.week, 7))}>
                {tr("Наступний тиждень")}
              </TasksButton>
              <TasksButton size="sm" variant="link" disabled={model.week === model.thisWeek} onClick={() => setWeek(null)}>
                {tr("Цей тиждень")}
              </TasksButton>
              {crossMonth && <span className="sprint-week-sprints">{model.groups.map((g) => sprintShort(g.sprint)).join(" / ")}</span>}
              {atStart && (
                // У-046: earlier weeks belong to closed sprints — they are in the history
                <TasksButton size="sm" variant="link" onClick={() => onNavigate?.("sprint_history")}>
                  {tr("Минулі спринти — в «Історії спринтів»")}
                </TasksButton>
              )}
            </div>
          )}
          {period === "month" ? (
            <SprintMeter done={model.sprintSummary.done} total={model.sprintSummary.total} label={tr("Прогрес спринту {name}", { name: sprintTitle(current) })} />
          ) : (
            <SprintMeter done={model.summary.done} total={model.summary.total} suffix={tr("за тиждень")} label={tr("Прогрес тижня")} />
          )}
        </section>
      )}
      <div className="sprint-content">
        <SprintToolbar
          page={page}
          me={me}
          counts={model?.counts}
          typeCounts={model?.types}
          people={model?.people || []}
          assignees={sd?.assignees || []}
          categories={context.category_history || context.categories || []}
          departments={sd?.departments || []}
          participants={participantsOf(sd?.rows)}
          tags={context.tag_directory || []}
          showSort={layout === "list"}
          showClosedToggle={layout === "list"}
        >
          {layout === "list" && (
            <TasksPopover align="end" label={tr("Вид")} triggerClassName="tk-btn tk-btn-secondary tk-btn-icon sprint-view-button" trigger={<TasksIcon name="menu" size={16} />}>
              <label className="tk-check">
                <input type="checkbox" checked={compact} onChange={(e) => page.setCompact(e.target.checked)} />
                {tr("Компактні рядки")}
              </label>
              <div className="tk-divider" />
              <ColumnsMenu value={page.columns} onChange={page.setColumns} />
            </TasksPopover>
          )}
        </SprintToolbar>
        {chosen.length > 0 && layout === "list" && (
          <BulkBar
            rows={(sd?.rows || []).filter((t) => chosen.includes(t.id))}
            byId={sd.byId}
            run={run}
            reload={reload}
            people={people}
            directory={editing.inline.directory}
            departments={editing.inline.departments}
            departmentDirectory={editing.inline.departmentDirectory}
            tags={editing.inline.tags}
            tagDirectory={editing.inline.tagDirectory}
            canCreateTag={editing.inline.canCreateTag}
            createTag={editing.inline.createTag}
            zone={zone}
            onMove={(ids) => move.choose(ids)}
            onClear={() => setSelected([])}
            onResult={setBulkOutcome}
            canDuplicate={canCreate}
          />
        )}
        <BulkResult result={bulkOutcome} onClose={() => setBulkOutcome(null)} />
        {model?.totals && (
          <SprintSummary
            summary={model.totals}
            open={page.summary}
            onToggle={() => page.setSummary(!page.summary)}
            onStatus={(st) => {
              page.set("statuses", [st]);
              if (["completed", "cancelled"].includes(st)) page.setShowClosed(true);
              page.setTab("active");
            }}
            onOverdue={() => page.setTab("overdue")}
            onUnassigned={() => page.set("assignees", ["none"])}
            completionLabel={period === "week" ? tr("Виконання тижня") : tr("Виконання спринту")}
          />
        )}
        {editing.message && (
          <p role="alert" className="tk-inline-error sprint-inline-error">
            {editing.message}
            <TasksButton size="sm" variant="ghost" icon="close" iconOnly onClick={editing.clearMessage}>
              {tr("Закрити повідомлення")}
            </TasksButton>
          </p>
        )}
        {error ? (
          <TasksStateMessage kind="error" title={tr("Не вдалося завантажити завдання")} text={error} onAction={() => setRetry((n) => n + 1)} />
        ) : !model ? (
          <TasksStateMessage kind="loading" />
        ) : !current ? (
          <TasksStateMessage kind="empty" title={tr("Активний спринт ще не створено")} text={tr("Спринт поточного місяця створить планувальник протягом кількох хвилин.")} onAction={() => setRetry((n) => n + 1)} actionLabel={tr("Оновити")} />
        ) : layout === "board" ? (
          <div className={`sprint-card-body ${loading ? "task-list-refreshing" : ""}`.trim()} aria-busy={loading || undefined}>
            <SprintBoard
              lanes={[
                ...model.groups.map((g) => ({
                  key: g.key, sprintId: g.sprint.id, tone: g.tone, kind: "dated", rows: g.shown.map(model.withParent),
                  title: crossMonth ? `${sprintTitle(g.sprint)} · ${sprintRange(g.sprint)}` : null,
                })),
                ...model.noDeadline.map((g) => ({
                  key: g.key, sprintId: g.sprint.id, tone: g.tone, kind: "nodeadline", rows: g.shown.map(model.withParent),
                  title: tr("Без дедлайну · спринт {name} · {n}", { name: sprintShort(g.sprint), n: g.shown.length }),
                  note: tr("видно в будь-якому тижні, у прогрес тижня не входять"),
                })),
              ]}
              sprintsById={sd.sprintsById}
              zone={zone}
              onOpen={onDetails}
              onStatus={changeStatus}
            />
            <p className="tk-muted sprint-board-note">
              <TasksIcon name="info" size={14} /> {tr("Прострочений дедлайн — червоний, статус не змінюється. Картку можна перетягнути вперед лише на сусідню колонку, назад — на будь-яку.")}
            </p>
          </div>
        ) : (
          <div className={`sprint-stack ${loading ? "task-list-refreshing" : ""}`.trim()} aria-busy={loading || undefined}>
            {model.groups.map((g) => (
              <SprintSection
                key={g.key}
                id={`active-${g.key}`}
                tone={g.tone}
                title={sprintTitle(g.sprint)}
                meta={period === "week" ? `${sprintRange(g.sprint)} · ${tasksCount(g.members.length)}` : tasksCount(groupSummary(g.members).total)}
                summary={period === "week" && crossMonth ? groupSummary(g.members) : null}
              >
                {g.rows.length ? table(g) : <p className="sprint-empty tk-muted">{period === "week" ? tr("На цьому тижні немає завдань з дедлайном.") : tr("Немає завдань.")}</p>}
              </SprintSection>
            ))}
            {model.noDeadline.map((g) => {
              const isOpen = openNoDeadline.has("all") || openNoDeadline.has(g.key);
              return (
                <SprintSection
                  key={g.key}
                  id={`active-${g.key}`}
                  tone={`${g.tone} is-nodeadline`}
                  title={tr("Без дедлайну · спринт {name} · {n}", { name: sprintShort(g.sprint), n: g.shown.length })}
                  meta={tr("видно в будь-якому тижні, у прогрес тижня не входять")}
                  collapsed={!isOpen}
                  onToggle={() =>
                    setOpenNoDeadline((s) => {
                      const next = new Set(s);
                      if (next.has("all")) {
                        next.delete("all");
                        for (const x of model.noDeadline) if (x.key !== g.key) next.add(x.key);
                      } else if (next.has(g.key)) next.delete(g.key);
                      else next.add(g.key);
                      return next;
                    })
                  }
                >
                  {g.rows.length ? table(g) : <p className="sprint-empty tk-muted">{tr("Немає завдань.")}</p>}
                </SprintSection>
              );
            })}
          </div>
        )}
      </div>
      <MoveTargetDialog move={move} current={move.choosing?.ids.length === 1 ? groupOf(sd?.byId.get(move.choosing.ids[0]) || {}) : null} onPick={(ids, target) => { move.close(); void move.request(ids, target); }} />
      {move.dialog}
      <CopyLinkFeedback state={link.state} onClose={link.clear} />
      {deleting && <DeleteTaskDialog task={deleting} run={run} busy={busy} onCancel={() => setDeleting(null)} onDone={(result) => { setDeleting(null); onDeleted?.(result); }} />}
      {duplicating && (
        <DuplicateTaskDialog task={duplicating} run={run} busy={busy} onClose={() => setDuplicating(null)} onDone={(copy) => { setDuplicating(null); onDetails?.({ id: copy.id, title: copy.title }); }} />
      )}
    </section>
  );
}
