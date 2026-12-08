import { tr } from "../../i18n/runtime";
import { useState } from "react";
import { dateLabel } from "../dateTime";
import { isFinished, processProgress } from "./model";
import { assignmentName, responsiblePosition } from "./model";
import { P } from "./labels";
import TasksButton from "../components/ui/TasksButton";
import TasksDropdownMenu from "../components/ui/TasksDropdownMenu";
function instanceStatus(i) {
  if (isFinished(i))
    return i.tasks.every((t) => t.status === "completed")
      ? "completed"
      : "cancelled";
  if (i.tasks.some((t) => t.waiting_confirmation)) return "review";
  if (
    i.deadline &&
    i.deadline <
      new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Warsaw" })
  )
    return "late";
  if (i.tasks.some((t) => t.priority === "critical" && t.blocked))
    return "risk";
  return "active";
}

export default function ProcessList({
  data,
  tab,
  directory,
  context,
  busy,
  run,
  setEditor,
  setLaunch,
  setInstance,
}) {
  const statuses = {
    completed: tr("Завершено"),
    cancelled: tr("Скасовано"),
    review: tr("На перевірці"),
    late: tr("Відстає"),
    risk: tr("Ризик"),
    active: tr("Виконується"),
  };
  const [search, setSearch] = useState(""),
    [category, setCategory] = useState(""),
    [owner, setOwner] = useState(""),
    [sort, setSort] = useState("name"),
    [launchType, setLaunchType] = useState(""),
    [status, setStatus] = useState(""),
    [rating, setRating] = useState(""),
    [grid, setGrid] = useState(false),
    [archived, setArchived] = useState(false);
  const finished = (i) =>
    i.finished_at ||
    (i.tasks || [])
      .map((t) => t.completed_at)
      .filter(Boolean)
      .sort()
      .at(-1) ||
    i.created_at;
  const all =
    tab === "templates"
      ? data.templates
          .filter((t) => archived || t.active !== false)
          .map((t) => {
            const versions = data.versions
                .filter((v) => v.template_id === t.id)
                .sort((a, b) => a.number - b.number),
              latest = versions.at(-1);
            return latest
              ? {
                  ...t,
                  versions,
                  latest,
                  published: versions
                    .filter((v) => v.status === "published")
                    .at(-1),
                  doc: latest.definition,
                }
              : null;
          })
          .filter(Boolean)
      : data.instances
          .filter((i) => isFinished(i) === (tab === "done"))
          .map((i) => ({
            ...i,
            doc: i.execution_snapshot ||
              data.versions.find((v) => v.id === i.version_id)?.definition || {
                stages: [],
              },
          }));
  const rows = all
    .filter(
      (r) =>
        `${r.name} ${r.doc.description || ""} ${r.doc.goal || ""}`
          .toLocaleLowerCase("uk")
          .includes(search.toLocaleLowerCase("uk")) &&
        (!category || String(r.doc.category_id) === category) &&
        (!owner ||
          String(
            tab === "templates"
              ? responsiblePosition(r.doc) || r.doc.owner_employee_id
              : r.owner_employee_id,
          ) === owner) &&
        (tab !== "templates" ||
          !launchType ||
          (r.doc.launch_type || "manual") === launchType) &&
        (tab !== "active" || !status || instanceStatus(r) === status) &&
        (tab !== "done" || !rating || Number(r.rating) === Number(rating)),
    )
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name, "uk")
        : String(
            tab === "done"
              ? finished(b)
              : tab === "active"
                ? b.starts_on
                : b.latest?.updated_at || b.latest?.created_at || "",
          ).localeCompare(
            String(
              tab === "done"
                ? finished(a)
                : tab === "active"
                  ? a.starts_on
                  : a.latest?.updated_at || a.latest?.created_at || "",
            ),
          ),
    );
  const canManage = context.capabilities.includes("processes.manage"),
    owners =
      tab === "templates"
        ? [
            ...new Map(
              all
                .filter((r) => responsiblePosition(r.doc))
                .map((r) => [
                  responsiblePosition(r.doc),
                  {
                    id: responsiblePosition(r.doc),
                    name: assignmentName(responsiblePosition(r.doc), r.doc),
                  },
                ]),
            ).values(),
          ]
        : directory.employees;
  const headers =
    tab === "templates"
      ? [
          "#",
          P.name,
          tr("Категорія"),
          tr("Тип запуску"),
          tr("Відповідальний"),
          P.description,
          P.stages,
          P.tasks,
          tr("Останнє оновлення"),
          P.actions,
        ]
      : tab === "active"
        ? [
            "#",
            P.name,
            tr("Категорія"),
            tr("Відповідальний"),
            tr("Дата початку"),
            tr("Дедлайн"),
            tr("Прогрес"),
            tr("Статус"),
            P.actions,
          ]
        : [
            "#",
            P.name,
            tr("Категорія"),
            tr("Відповідальний"),
            tr("Дата початку"),
            tr("Дата завершення"),
            tr("Тривалість"),
            tr("Оцінка"),
            tr("Статус"),
            P.actions,
          ];
  // Shared by the table and the cards, so both views show the same values.
  const categoryName = (r) =>
      directory.categories.find((c) => c.id === r.doc.category_id)?.name ||
      tr("Без категорії"),
    ownerName = (r) =>
      r.latest && responsiblePosition(r.doc)
        ? assignmentName(responsiblePosition(r.doc), r.doc)
        : directory.employees.find(
            (e) => e.id === (r.owner_employee_id || r.doc.owner_employee_id),
          )?.name || null,
    templateState = (r) =>
      r.active === false
        ? "archived"
        : r.latest.status === "draft"
          ? "draft"
          : "published",
    templateStates = {
      archived: tr("Архівний"),
      draft: tr("Чернетка"),
      published: tr("Активний"),
    },
    launchLabel = (r) =>
      r.doc.launch_type === "automatic" ? tr("⚙ Автоматично") : tr("▷ Вручну"),
    taskCount = (r) => r.doc.stages.reduce((n, s) => n + s.tasks.length, 0),
    updated = (r) =>
      dateLabel(
        (r.latest.updated_at || r.latest.created_at || "").slice(0, 10),
      ),
    days = (r, end) =>
      end
        ? Math.max(
            0,
            Math.ceil((new Date(end) - new Date(r.starts_on)) / 86400000),
          )
        : 0;
  const launch = (r) =>
    setLaunch({
      version_id: r.published.id,
      starts_on: context.today,
      default_employee_id: context.employee_id,
      assignments: {},
      versions: r.versions.filter((v) => v.status === "published"),
    });
  const actions = (r) => (
    <div className="process-row-actions">
      <TasksButton
        type="button"
        size="sm"
        onClick={() =>
          setInstance(
            r.latest ? { ...r, template: true, version_id: r.latest.id } : r,
          )
        }
      >
        {r.latest ? tr("Переглянути") : tr("Відкрити")}
      </TasksButton>
      {r.latest && (
        <>
          <TasksButton
            type="submit"
            size="sm"
            variant="primary"
            icon="play"
            title={!r.published ? tr("Немає опублікованої версії.") : undefined}
            disabled={
              r.active === false ||
              !r.published ||
              busy ||
              !context.capabilities.includes("processes.launch")
            }
            onClick={() => launch(r)}
          >
            {tr("Запустити")}
          </TasksButton>
          {canManage && (
            <TasksDropdownMenu
              label={tr("Дії: {name}", { name: r.name })}
              items={[
                {
                  label: tr("Редагувати"),
                  icon: "edit",
                  disabled: busy,
                  onSelect: async () => {
                    if (r.latest.status === "draft") setEditor(r.latest);
                    else {
                      const result = await run("process_version", {
                        version_id: r.latest.id,
                      });
                      if (result)
                        setEditor({
                          id: result.version_id,
                          revision: 1,
                          definition: structuredClone(r.doc),
                          status: "draft",
                        });
                    }
                  },
                },
                {
                  label: tr("Дублювати"),
                  icon: "copy",
                  disabled: busy,
                  onSelect: async () => {
                    const result = await run("process_duplicate", {
                      version_id: r.latest.id,
                    });
                    if (result)
                      setEditor({
                        id: result.version_id,
                        revision: 1,
                        definition: structuredClone(r.doc),
                        status: "draft",
                      });
                  },
                },
                {
                  label: tr("Архівувати"),
                  icon: "archive",
                  danger: true,
                  disabled: busy || r.active === false,
                  onSelect: () => {
                    if (
                      window.confirm(
                        tr(
                          "Архівувати шаблон? Історія та активні процеси залишаться.",
                        ),
                      )
                    )
                      run("process_archive", { template_id: r.id });
                  },
                },
              ]}
            />
          )}
        </>
      )}
    </div>
  );
  // Card view (owner request 2026-11-30 «make better design for cards»): a real card instead of a restyled table
  // row — title with status, category / launch chips, the goal, labelled facts and the actions pinned to the bottom.
  // Plain divs, not <header>/<footer>: App.css styles every <header> as the old dark top bar.
  const card = (r) => {
    const end = finished(r),
      owner = ownerName(r),
      state = r.latest ? templateState(r) : instanceStatus(r),
      progress = processProgress(r.tasks || []),
      titleId = `process-card-${tab}-${r.id}`,
      goal = r.latest ? r.doc.goal || r.doc.description : "";
    const facts = r.latest
      ? [
          [tr("Відповідальний"), owner],
          [P.stages, r.doc.stages.length],
          [P.tasks, taskCount(r)],
          [P.updated, updated(r)],
        ]
      : [
          [tr("Відповідальний"), owner],
          [tr("Дата початку"), dateLabel(r.starts_on)],
          ...(tab === "active"
            ? [[tr("Дедлайн"), r.deadline ? dateLabel(r.deadline) : "—"]]
            : [
                [tr("Дата завершення"), dateLabel(end?.slice(0, 10))],
                [tr("Тривалість"), `${days(r, end)} ${tr("дн.")}`],
                [
                  tr("Оцінка"),
                  r.rating == null ? (
                    "—"
                  ) : (
                    <>
                      <span className="process-rating" aria-hidden="true">
                        ★
                      </span>{" "}
                      {r.rating}
                    </>
                  ),
                ],
              ]),
        ];
    return (
      <li key={r.id}>
        <article className="process-card" aria-labelledby={titleId}>
          <div className="process-card-head">
            <span className="process-card-icon" aria-hidden="true">
              ▤
            </span>
            <div className="process-card-title">
              <h4 id={titleId}>{r.name}</h4>
              {!r.latest && r.doc.name && r.doc.name !== r.name && (
                <small>{r.doc.name}</small>
              )}
            </div>
            <span className={`process-badge status-${state}`}>
              {r.latest ? templateStates[state] : statuses[state]}
            </span>
          </div>
          <div className="process-card-chips">
            <span
              className={`process-category category-${(r.doc.category_id || 0) % 7}`}
            >
              {categoryName(r)}
            </span>
            {r.latest && (
              <span className="process-badge process-launch-type">
                {launchLabel(r)}
              </span>
            )}
          </div>
          {r.latest && (
            <p className={`process-card-goal ${goal ? "" : "is-empty"}`.trim()}>
              {goal || tr("Без опису")}
            </p>
          )}
          {tab === "active" && (
            <div className="process-card-progress">
              <span>{tr("Прогрес")}</span>
              <strong>{progress}%</strong>
              <progress max="100" value={progress} aria-label={tr("Прогрес")} />
            </div>
          )}
          <dl className="process-card-facts">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className={value == null ? "is-empty" : undefined}>
                  {value ?? P.none}
                </dd>
              </div>
            ))}
          </dl>
          <div className="process-card-foot">{actions(r)}</div>
        </article>
      </li>
    );
  };
  return (
    <>
      <div className="process-filters">
        <input
          type="search"
          aria-label={P.search}
          placeholder={tr("Пошук за назвою, описом…")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label={tr("Категорія")}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">{tr("Усі категорії")}</option>
          {directory.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          aria-label={tr("Відповідальний")}
          value={owner}
          onChange={(e) => setOwner(e.target.value)}
        >
          <option value="">{tr("Усі власники")}</option>
          {owners.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
        {tab === "templates" ? (
          <>
            <select
              aria-label={tr("Тип запуску")}
              value={launchType}
              onChange={(e) => setLaunchType(e.target.value)}
            >
              <option value="">{tr("Усі типи запуску")}</option>
              <option value="manual">{tr("Вручну")}</option>
              <option value="automatic">{tr("Автоматично")}</option>
            </select>
            <label>
              <input
                type="checkbox"
                checked={archived}
                onChange={(e) => setArchived(e.target.checked)}
              />
              {tr("Архівні")}
            </label>
          </>
        ) : tab === "active" ? (
          <select
            aria-label={tr("Статус")}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">{tr("Усі статуси")}</option>
            {["active", "late", "risk", "review"].map((s) => (
              <option key={s} value={s}>
                {statuses[s]}
              </option>
            ))}
          </select>
        ) : (
          <select
            aria-label={tr("Оцінка")}
            value={rating}
            onChange={(e) => setRating(e.target.value)}
          >
            <option value="">{tr("Усі оцінки")}</option>
            {Array.from({ length: 9 }, (_, i) => 1 + i * 0.5).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        )}
        <select
          aria-label={tr("Сортування")}
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="name">{tr("За назвою")}</option>
          <option value="date">
            {tab === "done"
              ? tr("За датою завершення")
              : tab === "active"
                ? tr("За датою початку")
                : tr("За оновленням")}
          </option>
        </select>
        <span className="process-view-toggle" role="group" aria-label={tr("Вид")}>
          <TasksButton
            type="submit"
            size="sm"
            icon="list"
            iconOnly
            aria-label={tr("Список")}
            title={tr("Список")}
            aria-pressed={!grid}
            onClick={() => setGrid(false)}
          >
            {tr("Список")}
          </TasksButton>
          <TasksButton
            type="submit"
            size="sm"
            icon="grid"
            iconOnly
            aria-label={tr("Картки")}
            title={tr("Картки")}
            aria-pressed={grid}
            onClick={() => setGrid(true)}
          >
            {tr("Картки")}
          </TasksButton>
        </span>
      </div>
      {grid ? (
        <div className="process-grid-view" role="region" aria-label={P.title}>
          {rows.length ? (
            <ul className="process-cards">{rows.map(card)}</ul>
          ) : (
            <p>{P.empty}</p>
          )}
        </div>
      ) : (
        <div
          className="admin-table-wrap"
          role="region"
          aria-label={P.title}
          tabIndex={0}
        >
          <table className="process-list" data-view={tab}>
            <thead>
              <tr>
                {headers.map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, index) => {
                const end = finished(r),
                  progress = processProgress(r.tasks || []);
                return (
                  <tr key={r.id} className="process-summary">
                    <td>{index + 1}</td>
                    <td>
                      <h4>
                        <span className="process-icon">▤</span>
                        {r.name}
                      </h4>
                      <small>
                        {r.latest
                          ? templateStates[templateState(r)]
                          : r.doc.name}
                      </small>
                    </td>
                    <td>
                      <span
                        className={`process-category category-${(r.doc.category_id || 0) % 7}`}
                      >
                        {categoryName(r)}
                      </span>
                    </td>
                    {tab === "templates" && (
                      <td>
                        <span className="process-badge status-active">
                          {launchLabel(r)}
                        </span>
                      </td>
                    )}
                    <td>{ownerName(r) || P.none}</td>
                    {tab === "templates" ? (
                      <>
                        <td>{r.doc.goal || r.doc.description || "—"}</td>
                        <td>{r.doc.stages.length}</td>
                        <td>{taskCount(r)}</td>
                        <td>{updated(r)}</td>
                      </>
                    ) : (
                      <>
                        <td>{dateLabel(r.starts_on)}</td>
                        <td>
                          {tab === "done"
                            ? dateLabel(end?.slice(0, 10))
                            : r.deadline
                              ? dateLabel(r.deadline)
                              : "—"}
                        </td>
                        {tab === "active" ? (
                          <td>
                            <span>{progress}%</span>
                            <progress max="100" value={progress} />
                          </td>
                        ) : (
                          <>
                            <td>
                              {days(r, end)} {tr("дн.")}
                            </td>
                            <td>
                              <span className="process-rating">★</span>{" "}
                              {r.rating ?? "—"}
                            </td>
                          </>
                        )}
                        <td>
                          <span
                            className={`process-badge status-${instanceStatus(r)}`}
                          >
                            {statuses[instanceStatus(r)]}
                          </span>
                        </td>
                      </>
                    )}
                    <td>{actions(r)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length && <p>{P.empty}</p>}
        </div>
      )}
      <p className="process-table-footer">
        {tr("Показано {shown} з {total} процесів", {
          shown: rows.length,
          total: all.length,
        })}
      </p>
    </>
  );
}
