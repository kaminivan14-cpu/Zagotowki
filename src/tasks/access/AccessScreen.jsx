import { tr } from "../../i18n/runtime";
import { useEffect, useState } from "react";
import { read } from "../client";
import {
  systemRoles,
  roleName,
  capabilityName,
  productionRoles,
} from "../admin/labels";
import TasksDialog from "../components/ui/TasksDialog";
import { PersonAvatar } from "../organization/OrganizationScreen";
import { moduleStates, capabilityGroup, roleSummary } from "./model";
import "./access.css";
import TasksButton from "../components/ui/TasksButton";
const explanation =
  "Системна роль визначає дозволи в застосунку. Виробнича роль визначає функцію працівника і сама по собі не надає системних дозволів.";
const status = (e) =>
  e.archived
    ? tr("Архівний")
    : !e.active
      ? tr("Неактивний")
      : !e.linked
        ? tr("Без облікового запису")
        : tr("Активний");
function Modules({ capabilities, compact = false }) {
  return (
    <ul className="access-modules">
      {moduleStates(capabilities)
        .filter((m) => !compact || m.allowed !== false)
        .map((m) => (
          <li key={m.id} data-allowed={m.allowed}>
            <span
              aria-label={
                m.allowed === null
                  ? tr("Невідомо")
                  : m.allowed
                    ? tr("Доступно")
                    : tr("Недоступно")
              }
            >
              {m.allowed === null ? "?" : m.allowed ? "✓" : "✕"}
            </span>{" "}
            {m.label}
          </li>
        ))}
    </ul>
  );
}
function Permissions({ capabilities }) {
  if (!Array.isArray(capabilities))
    return <p role="alert">{tr("Не вдалося завантажити дозволи")}</p>;
  if (!capabilities.length) return <p>{tr("Немає ефективних дозволів")}</p>;
  const groups = capabilities.reduce((groups, code) => {
    (groups[capabilityGroup(code)] ??= []).push(code);
    return groups;
  }, {});
  return (
    <div className="access-permissions">
      {Object.entries(groups).map(([group, codes]) => (
        <section key={group}>
          <h4>{group}</h4>
          <ul>
            {codes.map((code) => (
              <li key={code}>
                {code === "organization.manage"
                  ? tr("Керування структурою організації")
                  : capabilityName(code)}
                <small>{code}</small>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
export default function AccessScreen({ directory, revision }) {
  const [tab, setTab] = useState("roles"),
    [data, setData] = useState(null),
    [failed, setFailed] = useState(false),
    [loading, setLoading] = useState(true),
    [retry, setRetry] = useState(0),
    [detail, setDetail] = useState(null),
    [search, setSearch] = useState("");
  useEffect(() => {
    let live = true;
    read("tasks_access_directory")
      .then((d) => {
        if (!d || !Array.isArray(d.roles) || !Array.isArray(d.employees))
          throw Error("Invalid access response");
        if (live) {
          setData(d);
          setFailed(false);
        }
      })
      .catch(() => {
        if (live) setFailed(true);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [revision, retry]);
  const employees = data?.employees || directory.employees,
    departments = data?.departments || directory.departments,
    locations = data?.locations || directory.locations;
  const lookup = (list, id) =>
      list.find((x) => x.id === id)?.name || tr("Не призначено"),
    person = (id) => lookup(employees, id);
  const roles =
    data?.roles ||
    [
      ...new Set([
        ...Object.keys(systemRoles),
        ...directory.employees
          .filter((e) => e.capabilities?.length)
          .map((e) => e.role),
      ]),
    ].map((role) => ({
      role,
      user_count: employees.filter((e) => e.role === role).length,
      capabilities: null,
    }));
  const selectedRole = detail?.role
      ? roles.find((r) => r.role === detail.role)
      : null,
    selectedEmployee = detail?.id
      ? employees.find((e) => e.id === detail.id)
      : null;
  // Never reuse raw directory capabilities as effective permissions on fetch failure.
  const caps = failed
    ? null
    : (selectedRole?.capabilities ??
      (selectedEmployee && data ? selectedEmployee.capabilities : null));
  const scopes = (e) =>
    (data?.scope_grants || []).filter((g) => g.grantee_employee_id === e.id);
  const scopeLabel = (g) =>
    g.scope_type === "department"
      ? tr("Відділ: {name}", { name: lookup(departments, g.department_id) })
      : g.scope_type === "location"
        ? tr("Локація: {name}", { name: lookup(locations, g.location_id) })
        : g.scope_type === "hierarchy"
          ? tr("Працівник і підлеглі: {name}", { name: person(g.employee_id) })
          : tr("Працівник: {name}", { name: person(g.employee_id) });
  const summary = (e) =>
    failed || !data
      ? tr("Область не перевірена")
      : e.capabilities?.includes("tasks.admin")
        ? tr("Адміністрування роботи")
        : e.hierarchy_ids?.length
          ? tr("Підлеглі: {n}", { n: e.hierarchy_ids.length })
          : scopes(e).length
            ? tr("Явні області: {n}", { n: scopes(e).length })
            : tr("Власні дані; дії за дозволами");
  return (
    <section className="access-screen">
      <p className="access-explanation">{tr(explanation)}</p>
      <nav aria-label={tr("Перегляд доступів")}>
        <TasksButton
          type="submit"
          aria-pressed={tab === "roles"}
          onClick={() => setTab("roles")}
        >
          {tr("Ролі")}
        </TasksButton>
        <TasksButton
          type="submit"
          aria-pressed={tab === "employees"}
          onClick={() => setTab("employees")}
        >
          {tr("Працівники")}
        </TasksButton>
      </nav>
      {loading && <p role="status">{tr("Завантаження дозволів…")}</p>}
      {failed && (
        <div role="alert">
          {tr("Не вдалося завантажити дозволи")}{" "}
          <TasksButton type="submit" onClick={() => setRetry((x) => x + 1)}>
            {tr("Повторити")}
          </TasksButton>
        </div>
      )}
      {tab === "roles" ? (
        <div className="access-role-grid">
          {roles.map((r) => {
            const permissions = failed ? null : r.capabilities;
            return (
              <article className="access-role" key={r.role}>
                <h3>{roleName(r.role)}</h3>
                <span className="access-badge">
                  {tr("Користувачів: {n}", { n: r.user_count })}
                </span>
                <p>{roleSummary(permissions)}</p>
                <Modules compact capabilities={permissions} />
                <TasksButton
                  type="submit"
                  onClick={() => setDetail({ role: r.role })}
                  aria-label={tr("Переглянути дозволи: {name}", { name: roleName(r.role) })}
                >
                  {tr("Переглянути дозволи")}
                </TasksButton>
              </article>
            );
          })}
        </div>
      ) : (
        <>
          <label>
            {tr("Пошук працівника")}
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <div className="admin-table-wrap">
            <table>
              <thead>
                <tr>
                  {[
                    "Працівник",
                    "Системна роль",
                    "Відділ",
                    "Область доступу",
                    "Локації",
                    "Статус",
                    "Дія",
                  ].map((s) => (
                    <th key={s}>{tr(s)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {employees
                  .filter((e) =>
                    e.name
                      .toLocaleLowerCase("uk")
                      .includes(search.toLocaleLowerCase("uk")),
                  )
                  .map((e) => (
                    <tr key={e.id}>
                      <td>
                        <span className="access-person">
                          <PersonAvatar person={e} />
                          {e.name}
                        </span>
                      </td>
                      <td>{roleName(e.role)}</td>
                      <td>{lookup(departments, e.department_id)}</td>
                      <td>{summary(e)}</td>
                      <td>{lookup(locations, e.location_id)}</td>
                      <td>{status(e)}</td>
                      <td>
                        <TasksButton
                          type="submit"
                          aria-label={tr("Переглянути: {name}", { name: e.name })}
                          onClick={() => setDetail({ id: e.id })}
                        >
                          {tr("Переглянути")}
                        </TasksButton>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {detail && (
        <TasksDialog
          title={
            selectedRole
              ? roleName(selectedRole.role)
              : selectedEmployee?.name || tr("Доступи")
          }
          onClose={() => setDetail(null)}
        >
          {failed && (
            <div role="alert">
              {tr("Не вдалося завантажити дозволи")}{" "}
              <TasksButton type="submit" onClick={() => setRetry((x) => x + 1)}>
                {tr("Повторити")}
              </TasksButton>
            </div>
          )}
          {selectedEmployee && (
            <>
              <p>{tr("Системна роль")}: {roleName(selectedEmployee.role)}</p>
              <p>
                {tr("Виробнича роль:")}{" "}
                {productionRoles[selectedEmployee.production_role] ||
                  tr("Не призначено")}
              </p>
              <p>
                {tr("Відділ")}: {lookup(departments, selectedEmployee.department_id)} ·{" "}
                {status(selectedEmployee)}
              </p>
            </>
          )}
          <h3>{tr("Модулі")}</h3>
          <Modules capabilities={caps} />
          <h3>{tr("Дозволи")}</h3>
          <Permissions capabilities={caps} />
          {selectedRole && (
            <>
              <h3>{tr("Користувачі з цією роллю")}</h3>
              <ul className="access-users">
                {employees
                  .filter((e) => e.role === selectedRole.role)
                  .map((e) => (
                    <li key={e.id}>
                      <PersonAvatar person={e} />
                      <span>
                        <strong>{e.name}</strong>
                        <small>
                          {lookup(departments, e.department_id)} ·{" "}
                          {lookup(locations, e.location_id)} · {status(e)}
                        </small>
                      </span>
                      <TasksButton
                        type="submit"
                        onClick={() => setDetail({ id: e.id })}
                      >
                        {tr("Переглянути")}
                      </TasksButton>
                    </li>
                  ))}
              </ul>
              {!selectedRole.user_count && (
                <p>{tr("Користувачів із цією роллю ще немає")}</p>
              )}
            </>
          )}
          {selectedEmployee && (
            <>
              <h3>{tr("Область доступу")}</h3>
              {failed || !data ? (
                <p>{tr("Область не перевірена")}</p>
              ) : (
                <>
                  <p>{tr("Керівник")}: {person(selectedEmployee.manager_id)}</p>
                  <p>
                    {tr("Локація працівника:")}{" "}
                    {lookup(locations, selectedEmployee.location_id)}
                  </p>
                  <p>
                    {tr("Можливість дії додатково перевіряється backend для конкретного об’єкта.")}
                  </p>
                  <h4>{tr("Підлеглі за структурою")}</h4>
                  {selectedEmployee.hierarchy_ids?.length ? (
                    <ul>
                      {selectedEmployee.hierarchy_ids.map((id) => (
                        <li key={id}>{person(id)}</li>
                      ))}
                    </ul>
                  ) : (
                    <p>{tr("Підлеглих немає")}</p>
                  )}
                  <h4>{tr("Явні області та винятки")}</h4>
                  {scopes(selectedEmployee).length ? (
                    <ul>
                      {scopes(selectedEmployee).map((g) => (
                        <li key={g.id}>
                          {capabilityName(g.permission)} · {scopeLabel(g)}
                          {!caps?.includes(g.permission) &&
                            ` · ${tr("дозвіл неактивний для цього працівника")}`}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>{tr("Явних винятків немає")}</p>
                  )}
                </>
              )}
            </>
          )}
        </TasksDialog>
      )}
    </section>
  );
}
