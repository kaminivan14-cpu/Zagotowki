import { useEffect, useMemo, useState } from "react";
import { tr } from "../../i18n/runtime";
import { useLocale } from "../../i18n/useLocale";
import { read, errorText } from "../client";
import TasksButton from "../components/ui/TasksButton";
import TasksIcon from "../components/ui/TasksIcon";
import TasksPopover from "../components/ui/TasksPopover";
import TasksStateMessage from "../components/ui/TasksStateMessage";
import TasksConfirmationDialog from "../components/ui/TasksConfirmationDialog";
import TaskTreeTable from "../components/TaskTreeTable";
import DeleteTaskDialog from "../components/DeleteTaskDialog";
import { ViewModeTitle, MoveTargetDialog } from "../components/SprintParts";
import { SprintSection, QuarterDivider, SprintPager } from "../components/SprintSection";
import { useCollapsed, useSprintDrag, useTreeExpansion } from "../components/useSprintLayout";
import { sprintTableProps } from "../components/sprintTableProps";
import { useSprintData } from "../components/useSprintData";
import { useSprintMove } from "../components/useSprintMove";
import { tasksCount } from "../components/sprintConfig";
import SprintToolbar from "../components/SprintToolbar";
import { useSprintPage } from "../components/useSprintPage";
import { SprintHistoryCard } from "./SprintHistoryScreen";
import { historySummary, historyItems } from "../sprintHistory";
import {
  openSprints, groupOf, rowFilter, visibleByTab, buildGroupRows, groupSummary, tabCounts, typeCounts, peopleCounts, sprintTitle,
  quarterLabel, sprintRange, sprintToneOf, daysLeftLabel, readPref, writePref, prefKey, pageTree,
} from "../sprints";
const session = () => {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
};
import { isFiltered } from "../taskFilters";
import { parentIds } from "../taskTree";
import "../components/sprints.css";
// РБ-043 «Планування завдань» (the former «Завдання», РБ-048): active sprint on top, the future sprints in order (with the
// deadline-driven months, П-25), quarter dividers, Backlog at the bottom on neutral grey; «До спринтів» (closed tasks
// from before the sprints, РБ-049) with «Показати закриті»; the latest three completed sprints on request (П-20).
export default function SprintPlanningScreen({ context, revision, onDetails, onCreate, run, busy, onDeleted, onNavigate }) {
  useLocale();
  const me = context.employee_id,
    zone = context.settings.company_timezone;
  const page = useSprintPage("planning", me, { defaultView: "my" });
  const { view, setView, query, types, showClosed, setShowClosed, tab, filtersOpen, setFiltersOpen } = page;
  const [retry, setRetry] = useState(0),
    [selectedIds, setSelected] = useState([]),
    [deleting, setDeleting] = useState(null),
    [bulkDeleting, setBulkDeleting] = useState(false),
    [bulkRunning, setBulkRunning] = useState(false),
    [bulkResult, setBulkResult] = useState(null),
    // «Компактні рядки» / «Стовпець «Відділ»» / «Стовпець «Категорія»» are kept for the browser session, as on the
    // former list; the category column is off by default (the mock-up's columns), the Active Sprint table follows them
    [compact, setCompact] = useState(() => readPref(prefKey(me, "planning:density"), {}, session())?.compact === true),
    [showDepartment, setShowDepartment] = useState(() => readPref(prefKey(me, "planning:density"), {}, session())?.department === true),
    [showCategory, setShowCategory] = useState(() => readPref(prefKey(me, "planning:density"), {}, session())?.category === true),
    [showCompleted, setShowCompleted] = useState(false),
    [history, setHistory] = useState(null);
  useEffect(() => {
    writePref(prefKey(me, "planning:density"), { compact, department: showDepartment, category: showCategory }, session());
  }, [me, compact, showDepartment, showCategory]);
  const { sprintData: sd, error, loading } = useSprintData({ revision, showClosed, retry });
  const collapsed = useCollapsed(me, "planning");
  const canCreate = context.capabilities.includes("tasks.create.self") || context.capabilities.includes("tasks.assign");
  const move = useSprintMove({ run, sprints: sd?.sprints, today: sd?.today, zone, rowsById: sd?.byId });
  const dnd = useSprintDrag((id, target) => void move.request([id], target));
  useEffect(() => {
    if (!showCompleted) return undefined;
    let live = true;
    read("tasks_sprint_history", { p_query: { limit: 3 } })
      .then((h) => live && setHistory(h))
      .catch((e) => live && setHistory({ error: errorText(e) }));
    return () => {
      live = false;
    };
  }, [showCompleted, revision]);

  const model = useMemo(() => {
    if (!sd) return null;
    const open = openSprints(sd.sprints);
    const keys = new Set([...open.map((s) => s.id), "backlog", "unassigned", ...(showClosed ? ["before"] : [])]);
    const population = sd.scope.filter((r) => keys.has(groupOf(r)));
    const opts = { view, query, types, zone },
      pass = rowFilter(opts),
      tabOpts = { showClosed, tab };
    const members = new Map();
    for (const r of population) if (pass(r)) members.set(groupOf(r), [...(members.get(groupOf(r)) || []), r]);
    const groups = [
      ...open.map((s) => ({ key: s.id, sprint: s, tone: sprintToneOf(s) })),
      { key: "backlog", sprint: null, tone: "tone-backlog" },
      ...(members.has("unassigned") ? [{ key: "unassigned", sprint: null, tone: "tone-backlog" }] : []),
      ...(showClosed ? [{ key: "before", sprint: null, tone: "tone-before" }] : []),
    ].map((g, i, list) => {
      const all = members.get(g.key) || [];
      const q = g.sprint ? quarterLabel(g.sprint) : null,
        prev = list.slice(0, i).reverse().find((x) => x.sprint)?.sprint;
      g.divider = q && prev && quarterLabel(prev) !== q ? q : null; // quarter boundary between sprints
      const shown = all.filter((r) => visibleByTab(r, tabOpts));
      return { ...g, members: all, rows: buildGroupRows(shown, sd.byId, { showClosed, sort: query.sort, dir: query.dir, groupKey: g.key }), summary: groupSummary(all) };
    });
    const viewCounts = Object.fromEntries(["my", "team", "relevant", "all"].map((v) => [v, population.filter((r) => rowFilter({ ...opts, view: v })(r) && visibleByTab(r, tabOpts)).length]));
    return {
      open, groups, viewCounts,
      counts: tabCounts(population, opts),
      types: typeCounts(population, { ...opts, ...tabOpts }),
      people: peopleCounts(population, { ...opts, ...tabOpts }),
    };
  }, [sd, view, query, types, zone, showClosed, tab]);

  const [expanded, setExpanded] = useTreeExpansion(model ? model.groups.flatMap((g) => g.rows.filter((r) => !r.match).map((r) => r.id)) : []);
  const selected = selectedIds.filter((id) => sd?.byId.has(id)); // tasks gone after a reload are no longer selected
  const allParents = model ? [...new Set(model.groups.flatMap((g) => parentIds(g.rows)))] : [];

  const changeStatus = async (t, status, reason, opts) => {
    let failure = null;
    const ok = await run("status", { task_id: t.id, version: t.version, status, ...(reason ? { reason } : {}), ...(opts?.confirm ? { confirm: true } : {}) }, { onError: (e) => (failure = e) });
    return ok ? null : failure || new Error("PENDING_OPERATION");
  };
  const canDelete = (t) => t.created_by_employee_id === me || context.capabilities.includes("tasks.delete.any");
  const selectedRows = (sd?.rows || []).filter((t) => selected.includes(t.id));
  // as on the former list: a row whose ancestor is selected too goes with that ancestor (cascade), so it is not sent
  // separately; rows without the delete right are skipped and named
  const underSelected = (t) => {
    for (let p = sd?.byId.get(t.parent_task_id), guard = 0; p && guard < 200; p = sd.byId.get(p.parent_task_id), guard++) if (selected.includes(p.id)) return true;
    return false;
  };
  const bulkBlocked = selectedRows.filter((t) => !canDelete(t)),
    bulkDeletable = selectedRows.filter((t) => canDelete(t) && !underSelected(t));
  async function confirmBulkDelete() {
    if (bulkRunning) return;
    setBulkRunning(true);
    const failed = [],
      skipped = bulkBlocked;
    let deleted = 0;
    try {
      for (const t of bulkDeletable) {
        if (await run("delete", { task_id: t.id, version: t.version })) deleted++;
        else failed.push(t.title);
      }
    } finally {
      setBulkRunning(false);
    }
    setBulkResult({ deleted, failed, skipped: skipped.map((t) => t.title) });
    setBulkDeleting(false);
    setSelected([]);
  }
  const activeSprint = model?.open.find((s) => s.state === "active");
  // pages of 20 top-level rows per block (a parent keeps its subtasks); back to page 1 whenever the result changes
  const resultKey = JSON.stringify([view, query, types, showClosed, tab]);
  const [paging, setPaging] = useState({ key: resultKey, pages: {} });
  const pageOf = (k) => (paging.key === resultKey ? paging.pages[k] : 1) || 1;
  const setPage = (k, n) => setPaging((p) => ({ key: resultKey, pages: { ...(p.key === resultKey ? p.pages : {}), [k]: n } }));
  const groupName = (g) => (g.sprint ? sprintTitle(g.sprint) : g.key === "backlog" ? tr("Беклог") : g.key === "unassigned" ? tr("Без спринту") : tr("До спринтів"));
  const tableFor = (g) => {
    const paged = pageTree(g.rows, pageOf(g.key), 20);
    return (
      <>
        {tableOf(g, paged.rows)}
        <SprintPager paged={paged} onPage={(n) => setPage(g.key, n)} label={tr("Сторінки: {name}", { name: groupName(g) })} />
      </>
    );
  };
  const tableOf = (g, rows) => (
    <TaskTreeTable
      label={tr("Завдання: {name}", { name: g.sprint ? sprintTitle(g.sprint) : tr("Беклог") })}
      rows={rows}
      expanded={expanded}
      onExpandedChange={setExpanded}
      zone={zone}
      onOpen={onDetails}
      onDelete={(t) => setDeleting(t)}
      run={run}
      busy={busy}
      selected={selected}
      onSelectedChange={(ids) => setSelected((old) => [...new Set([...old.filter((id) => !rows.some((r) => r.id === id)), ...ids.filter((id) => rows.some((r) => r.id === id))])])}
      compact={compact}
      canCreate={canCreate}
      canDelete={canDelete}
      showDepartment={showDepartment}
      onStatus={changeStatus}
      {...sprintTableProps({
        groupKey: g.key,
        sprint: g.sprint,
        sprintsById: sd.sprintsById,
        zone,
        onMoveMenu: g.key === "before" ? null : (t) => move.choose([t.id]),
        dragSource: g.key === "before" ? null : dnd.source,
      })}
    />
  );
  const header = (g) => {
    if (g.sprint)
      return {
        title: sprintTitle(g.sprint),
        subtitle: quarterLabel(g.sprint),
        badge: g.sprint.state === "active" ? <span className="sprint-active-badge">{tr("Активний")}</span> : g.sprint.state === "closing" ? <span className="sprint-closing-badge">{tr("Закривається")}</span> : null,
        meta: [sprintRange(g.sprint), g.sprint.state === "active" ? daysLeftLabel(g.sprint, sd.today) : null, tasksCount(g.summary.total)].filter(Boolean).join(" · "),
        summary: g.summary,
      };
    if (g.key === "backlog") return { title: tr("Беклог"), meta: `${tr("Завдання без спринту")} · ${tasksCount(g.summary.total)}`, hint: tr("Перетягніть завдання в будь-який спринт вище") };
    if (g.key === "unassigned") return { title: tr("Без спринту"), meta: tasksCount(g.summary.total), note: tr("Відкриті завдання, ще не розподілені по спринтах (міграція РБ-049).") };
    return { title: tr("До спринтів"), meta: tr("Закриті завдання до запуску спринтів · {n}", { n: g.members.length }) };
  };
  return (
    <section className={`task-list-screen tk-list-screen sprint-page sprint-planning-page ${compact ? "compact" : ""} ${showCategory ? "show-category" : ""}`.trim()}>
      <header className="tk-page-head sprint-page-head">
        <div className="tk-page-title">
          <ViewModeTitle page={tr("Планування завдань")} view={view} onView={setView} counts={model?.viewCounts} teamAvailable={sd?.team_available !== false} />
          <p className="tk-page-description">{tr("Активний спринт, 3 наступні та беклог. Перетягуйте завдання між ними.")}</p>
        </div>
        {/* РБ-043 / mock-up: [☐ Показати закриті] [Завершені спринти ›] (П-20: the last three) [Фільтри] [+ Створити завдання];
            «Вид» (table density / columns) closes the toolbar row */}
        <div className="tk-page-actions">
          <label className="tk-check sprint-closed-toggle">
            <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} />
            {tr("Показати закриті")}
          </label>
          <TasksButton icon={showCompleted ? "chevronDown" : "chevronRight"} className="sprint-completed-button" aria-expanded={showCompleted} aria-controls="sprint-completed" onClick={() => setShowCompleted(!showCompleted)}>
            {tr("Завершені спринти")}
          </TasksButton>
          <TasksButton icon="filter" aria-expanded={filtersOpen} aria-pressed={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
            {tr("Фільтри")}
          </TasksButton>
          <TasksButton variant="primary" icon="plus" disabled={!canCreate} onClick={() => onCreate({ type: "ordinary" })}>
            {tr("Створити завдання")}
          </TasksButton>
        </div>
      </header>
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
        >
          <TasksPopover align="end" label={tr("Вид")} triggerClassName="tk-btn tk-btn-secondary tk-btn-icon sprint-view-button" trigger={<TasksIcon name="menu" size={16} />}>
            <label className="tk-check">
              <input type="checkbox" checked={compact} onChange={(e) => setCompact(e.target.checked)} />
              {tr("Компактні рядки")}
            </label>
            <label className="tk-check">
              <input type="checkbox" checked={showCategory} onChange={(e) => setShowCategory(e.target.checked)} />
              {tr("Стовпець «Категорія»")}
            </label>
            <label className="tk-check">
              <input type="checkbox" checked={showDepartment} onChange={(e) => setShowDepartment(e.target.checked)} />
              {tr("Стовпець «Відділ»")}
            </label>
            <div className="tk-divider" />
            <div className="tk-stack">
              <TasksButton size="sm" icon="expand" disabled={!allParents.length} onClick={() => setExpanded(new Set(allParents))}>
                {tr("Розгорнути всі підзавдання")}
              </TasksButton>
              <TasksButton size="sm" icon="collapse" disabled={!expanded.size} onClick={() => setExpanded(new Set())}>
                {tr("Згорнути всі підзавдання")}
              </TasksButton>
            </div>
          </TasksPopover>
        </SprintToolbar>
        {selected.length > 0 && (
          <div className="tk-bulkbar" role="region" aria-label={tr("Дії з вибраними завданнями")}>
            <strong>{tr("Вибрано: {n}", { n: selected.length })}</strong>
            <TasksButton size="sm" variant="ghost" icon="close" onClick={() => setSelected([])}>
              {tr("Зняти вибір")}
            </TasksButton>
            <TasksButton size="sm" icon="calendar" disabled={busy} onClick={() => move.choose(selected)}>
              {tr("Перемістити вибрані…")}
            </TasksButton>
            <TasksButton size="sm" variant="danger" icon="trash" disabled={busy} onClick={() => { setBulkResult(null); setBulkDeleting(true); }}>
              {tr("Видалити вибрані")}
            </TasksButton>
          </div>
        )}
        {bulkResult && (
          <div className={`tk-bulk-result ${bulkResult.failed.length ? "has-failures" : ""}`.trim()} role="status">
            <div>
              <strong>{tr("Видалено завдань: {n}", { n: bulkResult.deleted })}</strong>
              {bulkResult.failed.length > 0 && <p>{tr("Не вдалося видалити: {names}", { names: bulkResult.failed.join(", ") })}</p>}
              {bulkResult.skipped.length > 0 && <p>{tr("Пропущено (немає права на видалення): {names}", { names: bulkResult.skipped.join(", ") })}</p>}
            </div>
            <TasksButton size="sm" variant="ghost" icon="close" iconOnly onClick={() => setBulkResult(null)}>
              {tr("Закрити повідомлення")}
            </TasksButton>
          </div>
        )}
        {error ? (
          <TasksStateMessage kind="error" title={tr("Не вдалося завантажити завдання")} text={error} onAction={() => setRetry((n) => n + 1)} />
        ) : !model ? (
          <TasksStateMessage kind="loading" />
        ) : (
          <div className={`sprint-stack ${loading ? "task-list-refreshing" : ""}`.trim()} aria-busy={loading || undefined}>
            {/* П-20: «Завершені спринти» opens the latest three on top of the sprints, collapsed; the rest is the history */}
            {showCompleted && (
              <div className="sprint-completed" id="sprint-completed" role="region" aria-label={tr("Завершені спринти")}>
                <div className="sprint-completed-head">
                  <strong>{tr("Завершені спринти")}</strong>
                  <span className="tk-muted">{tr("останні три")}</span>
                  <TasksButton size="sm" variant="link" onClick={() => onNavigate?.("sprint_history")}>
                    {tr("Уся історія спринтів")} <TasksIcon name="chevronRight" size={14} />
                  </TasksButton>
                </div>
                {history?.error && <p role="alert">{history.error}</p>}
                {(history?.sprints || []).map((s) => {
                  const items = historyItems(s, { view, query, types, zone });
                  return <SprintHistoryCard key={s.id} sprint={s} items={items} summary={historySummary(items)} compact onOpen={onDetails} zone={zone} />;
                })}
                {history && !history.error && !(history.sprints || []).length && <p className="tk-muted sprint-empty">{tr("Завершених спринтів ще немає.")}</p>}
              </div>
            )}
            {model.groups.map((g) => {
              const h = header(g),
                divider = g.divider ? <QuarterDivider label={g.divider} /> : null;
              const open = g.sprint?.state === "active" || g.key === "backlog";
              const isCollapsed = collapsed.isCollapsed(g.key, open);
              const accepts = g.key !== "before" && g.key !== "unassigned" && g.sprint?.state !== "closing";
              return (
                <div key={g.key}>
                  {divider}
                  <SprintSection
                    id={`sprint-${g.key}`}
                    tone={g.tone}
                    title={h.title}
                    subtitle={h.subtitle}
                    badge={h.badge}
                    meta={h.meta}
                    summary={h.summary}
                    hint={h.hint}
                    collapsed={isCollapsed}
                    onToggle={() => collapsed.toggle(g.key, open)}
                    drop={dnd.target(g.key, g.key === "backlog" ? "backlog" : g.key, accepts)}
                    actions={
                      canCreate && (g.sprint ? g.sprint.state !== "closing" : g.key === "backlog") ? (
                        <TasksButton size="sm" variant="secondary" icon="plus" onClick={() => onCreate({ type: "ordinary", sprint: g.sprint ? g.sprint.id : "backlog" })}>
                          {tr("Завдання")}
                        </TasksButton>
                      ) : null
                    }
                  >
                    {h.note && <p className="sprint-hint tk-muted">{h.note}</p>}
                    {g.rows.length ? tableFor(g) : <p className="sprint-empty tk-muted">{isFiltered(query) || tab === "overdue" ? tr("Немає завдань за цими фільтрами.") : tr("Немає завдань.")}</p>}
                  </SprintSection>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <MoveTargetDialog
        move={move}
        current={move.choosing?.ids.length === 1 ? groupOf(sd?.byId.get(move.choosing.ids[0]) || {}) : null}
        onPick={(ids, target) => {
          move.close();
          void move.request(ids, target);
        }}
      />
      {move.dialog}
      {activeSprint == null && model && <p className="tk-muted sprint-empty">{tr("Активний спринт ще не створено: його створить планувальник протягом кількох хвилин.")}</p>}
      {deleting && (
        <DeleteTaskDialog task={deleting} run={run} busy={busy} onCancel={() => setDeleting(null)} onDone={(result) => { setDeleting(null); onDeleted?.(result); }} />
      )}
      {bulkDeleting && (
        <TasksConfirmationDialog
          danger={bulkDeletable.length > 0}
          title={tr("Видалити вибрані завдання?")}
          text={
            bulkDeletable.length
              ? tr("Буде видалено завдань: {n} разом з усіма їхніми підзавданнями. Їх можна відновити з кошика протягом 30 днів.", { n: bulkDeletable.length })
              : tr("Серед вибраних немає завдань, які можна видалити.")
          }
          details={
            bulkBlocked.length > 0 ? (
              <div className="tk-bulk-blocked">
                <p>{tr("Не будуть видалені (немає права на видалення):")}</p>
                <ul>
                  {bulkBlocked.map((t) => (
                    <li key={t.id}>
                      #{t.id} {t.title}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null
          }
          confirmLabel={bulkDeletable.length ? tr("Видалити") : tr("Зрозуміло")}
          informational={!bulkDeletable.length}
          busy={busy || bulkRunning}
          onConfirm={bulkDeletable.length ? confirmBulkDelete : () => setBulkDeleting(false)}
          onCancel={() => setBulkDeleting(false)}
        />
      )}
    </section>
  );
}
