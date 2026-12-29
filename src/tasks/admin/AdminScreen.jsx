import { tr } from "../../i18n/runtime";
import { orgLabels as orgText } from "../organization/labels";
import { withCurrentStructure } from "./currentStructure";
import EmployeePhoto from "../employees/EmployeePhoto";
import AccessScreen from "../access/AccessScreen";
import EmailInvite from "../../auth/EmailInvite";
import { loadEmployeeAccess, legacyInvitationsPossible } from "../../auth/accessSource";
import { supabase } from "../../supabase";
import { EmployeeAccessCell, EmployeeAccessStatus } from "./EmployeeAccess";
import { useContext, useEffect, useState } from "react";
import { TaskFeedback } from "../feedback";
import { read, errorText } from "../client";
import TasksDialog from "../components/ui/TasksDialog";
import { adminTabs, systemRoles, productionRoles, roleName } from "./labels";
import { activeCustomRoles } from "./roleRegistry";
import DepartmentDirectory from "./DepartmentDirectory";
import TagDirectory from "./TagDirectory";
import TaskSettingsScreen from "../screens/TaskSettingsScreen";
import OrganizationScreen from "../organization/OrganizationScreen";
import TasksButton from "../components/ui/TasksButton";
import TasksStateMessage from "../components/ui/TasksStateMessage";
import { canAssignRole } from "../../auth/session";
import EmployeeCreateForm from "../../auth/EmployeeCreateForm";
import { emailErrorMessages } from "../../auth/employeeCreate";
// РБ-028 (owner decision «Managers in canonical form»): a manager has employees.manage but not tasks.admin. The admin
// panel then offers only the canonical creation form — production roles, own location, no organisation structure.
function ManagerEmployeeCreation({ context, run, busy, employee }) {
  const feedback = useContext(TaskFeedback);
  const [open, setOpen] = useState(false),
    [locations, setLocations] = useState([]),
    [saved, setSaved] = useState(""),
    actor = { ...employee, id: context.employee_id };
  useEffect(() => {
    let live = true;
    supabase
      .from("Locations")
      .select("id,name")
      .eq("active", true)
      .then(({ data }) => live && setLocations(data || []));
    return () => {
      live = false;
    };
  }, []);
  const own = locations.filter((l) => String(l.id) === String(actor.location_id));
  return (
    <section className="task-admin">
      <h2>{tr("Адмін панель")}</h2>
      <div className="admin-toolbar">
        <h3>{tr("Працівники")}</h3>
        <TasksButton
          type="button"
          variant="primary"
          className="primary"
          onClick={() => {
            setSaved("");
            setOpen(true);
          }}
        >
          {tr("Додати працівника")}
        </TasksButton>
      </div>
      <p className="tk-muted">
        {tr("Менеджер додає працівників виробництва лише у своїй локації. Редагування, PIN і деактивація — у розділі «Працівники» модуля виробництва.")}
      </p>
      <p role="status">{saved}</p>
      {open && (
        <TasksDialog title={tr("Додати працівника")} busy={busy} hideClose onClose={() => setOpen(false)}>
          <EmployeeCreateForm
            className="tk-form employee-create-tk"
            onCancel={() => setOpen(false)}
            actor={actor}
            error={feedback.error}
            locations={own.length ? own : [{ id: actor.location_id, name: `#${actor.location_id}` }]}
            defaultRole="crafter"
            busy={busy}
            Button={TasksButton}
            onSubmit={async (payload) => {
              const result = await run("admin_employee_save", payload);
              if (!result) return;
              setOpen(false);
              setSaved(tr("Працівника «{name}» додано.", { name: payload.name }));
            }}
          />
        </TasksDialog>
      )}
    </section>
  );
}
// Full panel for tasks.admin; manager mode for employees.manage alone (no admin directory / access requests at all).
export default function AdminScreen(props) {
  if (props.context.capabilities.includes("tasks.admin")) return <FullAdminScreen {...props} />;
  return props.context.capabilities.includes("employees.manage") ? (
    <ManagerEmployeeCreation {...props} />
  ) : null;
}
function FullAdminScreen(props) {
  const feedback = useContext(TaskFeedback);
  const { context, run, busy, revision } = props,
    [structureEmployee, setStructureEmployee] = useState(null),
    [editDirty, setEditDirty] = useState(false),
    [photoBusy, setPhotoBusy] = useState(false),
    [tab, setTab] = useState("employees"),
    [data, setData] = useState(null),
    [error, setError] = useState(""),
    [edit, setEdit] = useState(null),
    // РБ-028: new employees only through the shared canonical form (EmployeeCreateForm); `edit` edits existing ones
    [creating, setCreating] = useState(false),
    [category, setCategory] = useState(null),
    // РБ-056: inactive records are hidden by default in every directory list
    [showInactiveCategories, setShowInactiveCategories] = useState(false),
    [showInactiveEmployees, setShowInactiveEmployees] = useState(false),
    [filters, setFilters] = useState({ department: "", role: "", active: "" }),
    // РБ-028: one access lookup per load — Plan 2 rows, legacy invitation rows, or none (src/auth/accessSource.js)
    [accessInfo, setAccessInfo] = useState(null),
    [accessRevision, setAccessRevision] = useState(0);
  // the legacy lookup is only possible for owner / administrator viewers on a server that can have it (D-68); depend
  // on that boolean, not on the role itself, so the lookup runs once per load (on TEST it is always false)
  const legacyLookup =
    ["owner", "administrator"].includes(
      data?.employees.find((e) => e.id === context.employee_id)?.role,
    ) && legacyInvitationsPossible(import.meta.env.VITE_SUPABASE_URL);
  useEffect(() => {
    let live = true;
    loadEmployeeAccess(supabase, { legacy: legacyLookup })
      .then((info) => live && setAccessInfo(info))
      // a transient failure keeps the legacy invitation form available (the backend stays the gate)
      .catch(() => live && setAccessInfo({ source: "failed" }));
    return () => {
      live = false;
    };
  }, [revision, accessRevision, legacyLookup]);
  // Plan 2 access rows (null while loading or when the server has no 202611190006)
  const access = accessInfo?.source === "plan2" ? accessInfo.rows : null;
  useEffect(() => {
    let live = true;
    Promise.all([read("tasks_admin_directory"), read("organization_structure")])
      .then(([d, org]) => {
        if (live) {
          setData(withCurrentStructure(d, org, context.today));
          setError("");
        }
      })
      .catch((e) => {
        if (live) {
          setData(null);
          setError(errorText(e));
        }
      });
    return () => {
      live = false;
    };
  }, [revision, tab, context.today]);
  const canEditPhotos =
    context.capabilities.includes("employees.manage") &&
    ["owner", "administrator"].includes(
      data?.employees.find((e) => e.id === context.employee_id)?.role,
    );
  const employee = (id) =>
      data?.employees.find((e) => e.id === id)?.name || tr("Не призначено"),
    manager = (id) =>
      data?.employees.find((e) => e.id === id)?.current_manager_id,
    actor = data?.employees.find((e) => e.id === context.employee_id);
  return (
    <section className="task-admin">
      <h2>{tr("Адмін панель")}</h2>
      <nav aria-label={tr("Адміністрування")}>
        {Object.entries(adminTabs).map(([key, label]) => (
          <TasksButton
            type="submit"
            key={key}
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            {label}
          </TasksButton>
        ))}
      </nav>
      <p role="alert">{error}</p>
      {!data ? (
        <TasksStateMessage kind="loading" />
      ) : (
        <>
          {tab === "employees" && (
            <>
              <div className="admin-toolbar">
                <h3>{tr("Працівники")}</h3>
                <TasksButton
                  type="submit"
                  variant="primary"
                  className="primary"
                  onClick={() => {
                    setEdit(null);
                    setCreating(true);
                  }}
                >
                  {tr("Додати працівника")}
                </TasksButton>
              </div>
              {accessInfo?.source === "none" &&
                accessInfo.reason === "NOT_INSTALLED" && (
                  <p className="tk-muted admin-access-unavailable" role="status">
                    {tr("Запрошення та керування входом працівників ще не встановлені на цьому сервері.")}
                  </p>
                )}
              <div className="admin-filters">
                <label>
                  {tr("Відділ")}
                  <select
                    aria-label={tr("Відділ")}
                    value={filters.department}
                    onChange={(e) =>
                      setFilters({ ...filters, department: e.target.value })
                    }
                  >
                    <option value="">{tr("Усі відділи")}</option>
                    {data.departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {tr("Роль у системі")}
                  <select
                    aria-label={tr("Роль у системі")}
                    value={filters.role}
                    onChange={(e) =>
                      setFilters({ ...filters, role: e.target.value })
                    }
                  >
                    <option value="">{tr("Усі ролі")}</option>
                    {[...Object.keys(systemRoles), ...activeCustomRoles(), ...Object.keys(productionRoles)].map((k) => (
                      <option key={k} value={k}>
                        {roleName(k)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="tk-check admin-show-inactive">
                  <input type="checkbox" checked={showInactiveEmployees} onChange={(e) => setShowInactiveEmployees(e.target.checked)} />
                  {tr("Показати неактивні")}
                </label>
                <label>
                  {tr("Статус")}
                  <select
                    aria-label={tr("Статус")}
                    value={filters.active}
                    onChange={(e) =>
                      setFilters({ ...filters, active: e.target.value })
                    }
                  >
                    <option value="">{tr("Усі")}</option>
                    <option value="true">{tr("Активні")}</option>
                    <option value="false">{tr("Неактивні")}</option>
                  </select>
                </label>
              </div>
              <div className="admin-table-wrap admin-employees-wrap" role="region" aria-label={tr("Працівники")} tabIndex={0}>
                <table className="admin-employees">
                  <thead>
                    <tr>
                      {[
                        tr("Ім’я"),
                        tr("Статус"),
                        tr("Відділ"),
                        tr("Виробнича роль"),
                        tr("Роль у системі"),
                        tr("Керівник"),
                        tr("Локація"),
                        ...(access ? [tr("Доступ")] : []),
                      ].map((x) => (
                        <th key={x}>{x}</th>
                      ))}
                      <th className="admin-employees-actions">
                        <span className="sr-only">{tr("Дії")}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.employees
                      .filter(
                        (e) =>
                          (!filters.department ||
                            String(e.department_id) === filters.department) &&
                          (!filters.role || e.role === filters.role) &&
                          (showInactiveEmployees || filters.active === "false" || (e.active && !e.archived)) &&
                          (!filters.active ||
                            String(e.active) === filters.active),
                      )
                      .map((e) => (
                        <tr key={e.id} className={e.active && !e.archived ? "" : "is-inactive"}>
                          <td className="admin-employee-name">{e.name}</td>
                          <td>
                            <span className={`tk-badge ${e.archived || !e.active ? "tk-badge-gray" : "tk-badge-green"}`}>
                              {e.archived
                                ? tr("Архівний")
                                : e.active
                                  ? tr("Активний")
                                  : tr("Неактивний")}
                            </span>
                          </td>
                          <td>
                            {data.departments.find(
                              (d) => d.id === e.department_id,
                            )?.name || tr("Не призначено")}
                          </td>
                          <td>
                            {productionRoles[e.production_role] ||
                              tr("Не призначено")}
                          </td>
                          <td>{roleName(e.role)}</td>
                          <td>{employee(manager(e.id))}</td>
                          <td>
                            {data.locations.find((l) => l.id === e.location_id)
                              ?.name || tr("Не призначено")}
                          </td>
                          {access && (
                            <td>
                              <EmployeeAccessStatus access={access.get(e.id)} />
                            </td>
                          )}
                          <td className="admin-employees-actions">
                            <div className="admin-row-actions">
                            <TasksButton
                              type="submit"
                              size="sm"
                              icon="edit"
                              disabled={
                                e.id === context.employee_id ||
                                e.archived ||
                                !canAssignRole(actor, e.role)
                              }
                              onClick={() => {
                                setEditDirty(false);
                                setEdit({ ...e, manager_id: manager(e.id) });
                              }}
                            >
                              {tr("Редагувати")}
                            </TasksButton>
                            {!e.active && !e.archived && !access && e.id !== context.employee_id && canAssignRole(actor, e.role) && (
                              <TasksButton size="sm" icon="repeat" disabled={busy} onClick={() => run("employee_reactivate", { employee_id: e.id })}>
                                {tr("Відновити")}
                              </TasksButton>
                            )}
                            {access ? (
                              e.id !== context.employee_id &&
                              canAssignRole(actor, e.role) && (
                                <EmployeeAccessCell
                                  employee={e}
                                  access={access.get(e.id)}
                                  showStatus={false}
                                  people={data.employees.filter((p) => p.active && !p.archived)}
                                  run={run}
                                  busy={busy}
                                  onChanged={() => setAccessRevision((n) => n + 1)}
                                />
                              )
                            ) : (
                              accessInfo?.source !== "none" &&
                              ["owner", "administrator"].includes(actor?.role) &&
                              canAssignRole(actor, e.role) && (
                                <EmailInvite
                                  employee={e}
                                  access={accessInfo?.rows?.get(e.id)}
                                  lookup={!accessInfo ? "loading" : accessInfo.source === "failed" ? "failed" : "loaded"}
                                  onChanged={() => setAccessRevision((n) => n + 1)}
                                />
                              )
                            )}
                            </div>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {tab === "structure" && (
            <>
              <OrganizationScreen
                context={context}
                initialEmployeeId={structureEmployee}
                onInitialEmployeeOpened={() => setStructureEmployee(null)}
              />
              <details>
                <summary>{tr("Налаштування роботи та доступів")}</summary>
                <TaskSettingsScreen {...props} />
              </details>
            </>
          )}
          {tab === "access" && (
            <AccessScreen directory={data} revision={revision} run={run} busy={busy} />
          )}
          {tab === "dictionaries" && (
            <>
              {/* РБ-057 / П-26: departments with palette colours (dictionaries.manage) */}
              <DepartmentDirectory
                departments={data.departments}
                canManage={context.capabilities.includes("dictionaries.manage")}
                run={run}
                busy={busy}
              />
              {/* РБ-077: the tag directory (dictionaries.manage) */}
              <TagDirectory run={run} busy={busy} revision={revision} />
              <div className="admin-toolbar admin-toolbar-dictionary">
                <h3>{tr("Категорії завдань")}</h3>
                <label className="tk-check">
                  <input type="checkbox" checked={showInactiveCategories} onChange={(e) => setShowInactiveCategories(e.target.checked)} />
                  {tr("Показати неактивні")}
                </label>
                <TasksButton
                  type="button"
                  size="sm"
                  variant="primary"
                  icon="plus"
                  onClick={() =>
                    setCategory({ name: "", sort_order: 0, active: true })
                  }
                >
                  {tr("Додати категорію")}
                </TasksButton>
              </div>
              {data.categories.filter((c) => showInactiveCategories || c.active).map((c) => (
                <article className={`dictionary-row ${c.active ? "" : "is-inactive"}`.trim()} key={c.id}>
                  <div>
                    {c.parent_id && (
                      <small>
                        {
                          data.categories.find((p) => p.id === c.parent_id)
                            ?.name
                        }{" "}
                        →{" "}
                      </small>
                    )}
                    <strong>{c.name}</strong>
                    <small>
                      {c.active ? tr("Активна") : tr("Неактивна")} · {tr("Порядок")}:{" "}
                      {c.sort_order}
                    </small>
                  </div>
                  <TasksButton type="submit" onClick={() => setCategory(c)}>
                    {tr("Редагувати")}
                  </TasksButton>
                  <TasksButton
                    type="submit"
                    disabled={busy}
                    onClick={() =>
                      run("category_save", {
                        id: c.id,
                        name: c.name,
                        parent_id: c.parent_id,
                        sort_order: c.sort_order,
                        active: !c.active,
                      })
                    }
                  >
                    {c.active ? tr("Деактивувати") : tr("Відновити")}
                  </TasksButton>
                </article>
              ))}
              <p>{tr("Неактивні категорії залишаються в історичних завданнях.")}</p>
            </>
          )}
          {creating && (
            <TasksDialog
              title={tr("Додати працівника")}
              busy={busy}
              hideClose
              onClose={() => setCreating(false)}
            >
              <EmployeeCreateForm
                className="tk-form employee-create-tk"
                onCancel={() => setCreating(false)}
                actor={actor}
                error={feedback.error}
                locations={data.locations}
                structure={{
                  departments: data.departments,
                  employees: data.employees,
                }}
                defaultRole="specialist"
                busy={busy}
                canAddPhoto={canEditPhotos}
                Button={TasksButton}
                onSubmit={async (payload, { withPhoto }) => {
                  const result = await run("admin_employee_save", payload);
                  if (!result) return;
                  setCreating(false);
                  // «Зберегти й додати фото»: continue in the edit dialog of the new employee
                  if (withPhoto && result.id)
                    setEdit({
                      ...payload,
                      id: result.id,
                      stored_department_id: payload.department_id ?? null,
                      stored_manager_id: payload.manager_id ?? null,
                    });
                }}
              />
            </TasksDialog>
          )}
          {edit?.id && (
            <TasksDialog
              title={tr("Редагувати працівника")}
              busy={busy || photoBusy}
              onClose={() => setEdit(null)}
            >
              <form
                onChange={() => setEditDirty(true)}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const result = await run("admin_employee_save", {
                    id: edit.id,
                    name: edit.name,
                    // РБ-028: one form — e-mail is required for new employees and unique after trim + lower-case
                    ...(access ? { email: (edit.email ?? access.get(edit.id)?.email ?? "").trim() || null } : {}),
                    position: edit.position || null,
                    role: edit.role,
                    active: edit.active,
                    location_id: edit.location_id || null,
                    // D-56 / audit 2026-11-21: the edit dialog cannot change structure (fields read-only), so it sends
                    // today's effective department and manager; the legacy columns would undo a versioned move
                    department_id: edit.department_id ?? null,
                    production_role: edit.production_role || null,
                    manager_id: edit.manager_id ?? null,
                  });
                  if (result) setEdit(null);
                }}
              >
                {canEditPhotos && (
                  <EmployeePhoto
                    employee={edit}
                    actorId={context.employee_id}
                    onBusy={setPhotoBusy}
                    onSaved={(path) => {
                      setEdit((e) =>
                        e?.id === edit.id ? { ...e, avatar_path: path } : e,
                      );
                      setData((d) => ({
                        ...d,
                        employees: d.employees.map((e) =>
                          e.id === edit.id ? { ...e, avatar_path: path } : e,
                        ),
                      }));
                    }}
                  />
                )}
                <label>
                  {tr("Ім’я")}
                  <input
                    required
                    value={edit.name}
                    onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                  />
                </label>
                {access && (
                  <label>
                    {tr("Електронна пошта")}
                    <input
                      type="email"
                      // a recorded e-mail cannot be removed (202611210001); older employees may still have none
                      required={Boolean(access.get(edit.id)?.email)}
                      autoComplete="off"
                      maxLength={254}
                      value={edit.email ?? access.get(edit.id)?.email ?? ""}
                      disabled={access.get(edit.id)?.status === "active"}
                      aria-invalid={emailErrorMessages().includes(feedback.error) ? true : undefined}
                      onChange={(e) => setEdit({ ...edit, email: e.target.value })}
                    />
                  </label>
                )}
                {access && emailErrorMessages().includes(feedback.error) && (
                  <small className="tk-field-message employee-field-error" role="alert">
                    {feedback.error}
                  </small>
                )}
                <label>
                  {tr("Відділ")}
                  <select
                    aria-label={tr("Відділ")}
                    disabled
                    value={edit.department_id || ""}
                    onChange={(e) =>
                      setEdit({
                        ...edit,
                        department_id: Number(e.target.value) || null,
                        production_role: null,
                      })
                    }
                  >
                    <option value="">{tr("Не призначено")}</option>
                    {data.departments
                      .filter((d) => d.active)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                  </select>
                </label>
                <p>{orgText.profileStructureNote}</p>
                    {data.can_manage_structure && (
                      <TasksButton
                        type="button"
                        disabled={busy || photoBusy || editDirty}
                        onClick={() => {
                          setStructureEmployee(edit.id);
                          setEdit(null);
                          setTab("structure");
                        }}
                      >
                        {orgText.move_department}
                      </TasksButton>
                    )}
                    {editDirty && <small>{orgText.saveProfileFirst}</small>}
                {data.departments.find(
                  (d) => d.id === edit.stored_department_id,
                )?.code === "production" && (
                  <label>
                    {tr("Виробнича роль")}
                    <select
                      aria-label={tr("Виробнича роль")}
                      value={edit.production_role || ""}
                      onChange={(e) =>
                        setEdit({
                          ...edit,
                          production_role: e.target.value || null,
                        })
                      }
                    >
                      <option value="">{tr("Не призначено")}</option>
                      {Object.entries(productionRoles)
                        .filter(([k]) => k !== "employee")
                        .map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                <label>
                  {tr("Посада")}
                  <input
                    maxLength={160}
                    value={edit.position || ""}
                    onChange={(e) =>
                      setEdit({ ...edit, position: e.target.value })
                    }
                  />
                </label>
                <label>
                  {tr("Роль у системі")}
                  <select
                    aria-label={tr("Роль у системі")}
                    value={edit.role}
                    onChange={(e) => setEdit({ ...edit, role: e.target.value })}
                  >
                    {!systemRoles[edit.role] && !activeCustomRoles().includes(edit.role) && (
                      <option value={edit.role}>
                        {roleName(edit.role)} — {tr("чинна успадкована роль")}
                      </option>
                    )}
                    {[...Object.keys(systemRoles), ...activeCustomRoles()]
                      .filter((k) => canAssignRole(actor, k))
                      .map((k) => (
                      <option key={k} value={k}>
                        {roleName(k)}
                      </option>
                    ))}
                  </select>
                </label>
                <small>
                  {tr("Це поле визначає дозволи. Зміна застосовується лише після збереження.")}
                </small>
                <label>
                  {tr("Керівник")}
                  <select
                    aria-label={tr("Керівник")}
                    disabled
                    value={edit.manager_id || ""}
                    onChange={(e) =>
                      setEdit({
                        ...edit,
                        manager_id: Number(e.target.value) || null,
                      })
                    }
                  >
                    <option value="">{tr("Не призначено")}</option>
                    {data.employees
                      .filter(
                        (e) => e.active && !e.archived && e.id !== edit.id,
                      )
                      .map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  {tr("Локація / приміщення")}
                  <select
                    aria-label={tr("Локація / приміщення")}
                    value={edit.location_id || ""}
                    onChange={(e) =>
                      setEdit({
                        ...edit,
                        location_id: Number(e.target.value) || null,
                      })
                    }
                  >
                    <option value="">{tr("Не призначено")}</option>
                    {data.locations.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={edit.active}
                    onChange={(e) =>
                      setEdit({ ...edit, active: e.target.checked })
                    }
                  />
                  {tr("Активний працівник")}
                </label>
                <TasksButton
                  type="submit"
                  variant="primary"
                  className="primary"
                  disabled={busy || photoBusy}
                >
                  {tr("Зберегти")}
                </TasksButton>
              </form>
            </TasksDialog>
          )}
          {category && (
            <TasksDialog
              title={tr("Категорія завдань")}
              onClose={() => setCategory(null)}
              busy={busy}
            >
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (
                    await run("category_save", {
                      ...category,
                      parent_id: category.parent_id || null,
                    })
                  )
                    setCategory(null);
                }}
              >
                <label>
                  {tr("Назва")}
                  <input
                    required
                    value={category.name}
                    onChange={(e) =>
                      setCategory({ ...category, name: e.target.value })
                    }
                  />
                </label>
                <label>
                  {tr("Батьківська категорія")}
                  <select
                    aria-label={tr("Батьківська категорія")}
                    value={category.parent_id || ""}
                    onChange={(e) =>
                      setCategory({
                        ...category,
                        parent_id: Number(e.target.value) || null,
                      })
                    }
                  >
                    <option value="">{tr("Без батьківської категорії")}</option>
                    {/* РБ-056 / У-055: deactivated categories are never offered; a current inactive parent stays marked */}
                    {category.parent_id && !data.categories.some((c) => c.id === category.parent_id && c.active) && (
                      <option value={category.parent_id} disabled>
                        {data.categories.find((c) => c.id === category.parent_id)?.name || `#${category.parent_id}`} {tr("(неактивний)")}
                      </option>
                    )}
                    {data.categories
                      .filter((c) => c.id !== category.id && c.active)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  {tr("Порядок")}
                  <input
                    type="number"
                    value={category.sort_order}
                    onChange={(e) =>
                      setCategory({
                        ...category,
                        sort_order: Number(e.target.value),
                      })
                    }
                  />
                </label>
                <TasksButton type="submit" disabled={busy}>
                  {tr("Зберегти")}
                </TasksButton>
              </form>
            </TasksDialog>
          )}
        </>
      )}
    </section>
  );
}
