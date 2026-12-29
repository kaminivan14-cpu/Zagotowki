import { useEffect, useState } from "react";
import { tr } from "../../i18n/runtime";
import { read, errorText } from "../client";
import TasksButton from "../components/ui/TasksButton";
import TasksConfirmationDialog from "../components/ui/TasksConfirmationDialog";
import TasksStateMessage from "../components/ui/TasksStateMessage";
import { capabilityName, roleName } from "../admin/labels";
import { setRoleDirectory } from "../admin/roleRegistry";
import { capabilityGroup } from "./model";
import { instantLabel } from "../dateTime";
// РБ-055 / У-054: the editable «роль × дозвіл» matrix. Only a holder of «Керування ролями» (roles.manage) changes it;
// owner-only keys and the owner role need access.owner.manage. Every switch is one server command; the server keeps the
// last role / the last active employee with «Керування ролями» (LAST_ROLE_MANAGER…), refuses to deactivate a role that
// still has active holders (ROLE_IN_USE), applies the change at once (no new login) and writes the administrator log.
// РБ-056: deactivated roles are hidden until «Показати неактивні».
const errors = {
  LAST_ROLE_MANAGER_ROLE: "Це остання роль із дозволом «Керування ролями» — його не можна зняти.",
  LAST_ROLE_MANAGER: "Ви єдиний активний працівник із «Керуванням ролями» — зміна заблокувала б керування ролями.",
  // 202612280003: the owner level (access.owner.manage + roles.manage) always stays with somebody
  LAST_OWNER_MANAGER:
    "Це останній власник із «Керуванням власниками» та «Керуванням ролями». Без них ніхто не зможе змінити роль «Власник» — спершу надайте ці права іншому власнику.",
  ROLE_IN_USE: "Роль призначена активним працівникам. Спершу перепризначте їх, потім деактивуйте роль.",
  ROLE_NAME_TAKEN: "Роль із такою назвою вже існує.",
  INVALID_ROLE_NAME: "Вкажіть назву ролі (1–80 символів).",
  OWNER_ONLY: "Лише власник змінює роль «Власник» і дозволи керування власниками / адміністраторами.",
  INVALID_PERMISSION: "Невідомий дозвіл. Оновіть сторінку.",
};
const message = (e) => {
  const code = Object.keys(errors).find((k) => String(e?.message || "").includes(k));
  return code ? tr(errors[code]) : errorText(e);
};
const permissionLabel = (code) =>
  code === "roles.manage" ? tr("Керування ролями") : code === "organization.manage" ? tr("Керування структурою організації") : capabilityName(code);
const journalAction = (a) =>
  ({
    created: "створено",
    renamed: "перейменовано",
    deactivated: "деактивовано",
    reactivated: "відновлено",
    permission_granted: "надано дозвіл",
    permission_revoked: "знято дозвіл",
    updated: "змінено",
  })[a] || a;
// РБ-055: «Кожна зміна прав пишеться в журнал адміністратора: хто, коли, яка роль, що змінено»
function Journal({ items = [], roleLabel, zone }) {
  if (!items.length) return null;
  return (
    <section className="access-journal" aria-labelledby="access-journal-title">
      <h3 id="access-journal-title">{tr("Журнал змін ролей і відділів")}</h3>
      <div className="admin-table-wrap">
        <table>
          <thead>
            <tr>
              <th>{tr("Коли")}</th>
              <th>{tr("Хто")}</th>
              <th>{tr("Роль / відділ")}</th>
              <th>{tr("Що змінено")}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((j) => (
              <tr key={j.id}>
                <td>{instantLabel(j.at, zone)}</td>
                <td>{j.actor?.name || "—"}</td>
                <td>{j.entity === "role" ? roleLabel(j.entity_id) : `${tr("Відділ")} #${j.entity_id}`}</td>
                <td>
                  {tr(journalAction(j.action))}
                  {j.permission && `: ${permissionLabel(j.permission)} (${j.permission})`}
                  {j.action === "renamed" && j.name_before && ` «${j.name_before}» → «${j.name_after}»`}
                  {j.entity === "department" && j.name_after && j.action !== "renamed" && ` «${j.name_after}»`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
export default function RoleMatrix({ run, busy, revision, onOpenRole, zone = "Europe/Warsaw" }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [showInactive, setShowInactive] = useState(false),
    [naming, setNaming] = useState(null), // { role?, name }
    [deactivating, setDeactivating] = useState(null),
    // a switched permission shows its new state while the command runs (cleared by the reload or a refusal)
    [pending, setPending] = useState({}),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    read("tasks_roles")
      .then((d) => {
        if (!live) return;
        if (!d || !Array.isArray(d.roles) || !Array.isArray(d.catalog)) throw Error("Invalid roles response");
        setData(d);
        setPending({});
        setRoleDirectory(d.roles);
        setError("");
      })
      .catch((e) => live && setError(errorText(e)));
    return () => {
      live = false;
    };
  }, [revision, retry]);
  if (error) return <TasksStateMessage kind="error" title={tr("Не вдалося завантажити ролі")} text={error} onAction={() => setRetry((n) => n + 1)} />;
  if (!data) return <TasksStateMessage kind="loading" />;
  const call = async (action, args, done) => {
    setNotice("");
    let failure = null;
    const ok = await run(action, args, { onError: (e) => (failure = e) });
    if (ok) {
      done?.(ok);
      setRetry((n) => n + 1);
    } else {
      setPending({});
      if (failure) setNotice(message(failure));
    }
    return ok;
  };
  const roles = data.roles.filter((r) => showInactive || r.active);
  const groups = data.catalog.reduce((g, p) => {
    (g[capabilityGroup(p.permission)] ??= []).push(p);
    return g;
  }, {});
  const editable = (role, perm) => data.can_manage && role.active && (role.role !== "owner" || data.can_manage_owner) && (!perm?.owner_only || data.can_manage_owner);
  return (
    <div className="access-matrix">
      <div className="access-matrix-toolbar">
        <label className="tk-check">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          {tr("Показати неактивні")}
        </label>
        {data.can_manage ? (
          <TasksButton variant="primary" size="sm" icon="plus" disabled={busy} onClick={() => setNaming({ name: "" })}>
            {tr("Створити роль")}
          </TasksButton>
        ) : (
          <p className="tk-muted">{tr("Перегляд. Змінювати ролі може лише працівник із дозволом «Керування ролями».")}</p>
        )}
      </div>
      {notice && (
        <p className="tk-inline-error" role="alert">
          {notice}
        </p>
      )}
      <div className="admin-table-wrap access-matrix-wrap" role="region" aria-label={tr("Матриця дозволів")} tabIndex={0}>
        <table className="access-matrix-table">
          <thead>
            <tr>
              <th scope="col" className="access-matrix-perm">
                {tr("Дозвіл")}
              </th>
              {roles.map((r) => (
                <th key={r.role} scope="col" className={r.active ? "" : "is-inactive"}>
                  <span className="access-matrix-role">
                    <button type="button" className="access-matrix-role-name" onClick={() => onOpenRole?.(r.role)} title={tr("Користувачі з цією роллю")}>
                      {r.name || roleName(r.role)}
                    </button>
                    {!r.active && <small>{tr("(неактивний)")}</small>}
                    <small className="tk-muted">{tr("Користувачів: {n}", { n: r.active_user_count })}</small>
                    {data.can_manage && (r.role !== "owner" || data.can_manage_owner) && (
                      // the two role actions are visible buttons (a hidden «⋮» menu was easy to miss); deactivation still asks first
                      <span className="access-matrix-role-actions">
                        <TasksButton size="sm" variant="ghost" icon="edit" iconOnly disabled={busy} title={tr("Перейменувати")} onClick={() => setNaming({ role: r.role, name: r.name || roleName(r.role) })}>
                          {tr("Перейменувати роль {name}", { name: r.name || roleName(r.role) })}
                        </TasksButton>
                        {r.active ? (
                          <TasksButton size="sm" variant="ghost" icon="archive" iconOnly disabled={busy} className="access-matrix-role-danger" title={tr("Деактивувати")} onClick={() => setDeactivating(r)}>
                            {tr("Деактивувати роль {name}", { name: r.name || roleName(r.role) })}
                          </TasksButton>
                        ) : (
                          <TasksButton size="sm" variant="ghost" icon="repeat" iconOnly disabled={busy} title={tr("Відновити")} onClick={() => void call("role_set_active", { role: r.role, active: true })}>
                            {tr("Відновити роль {name}", { name: r.name || roleName(r.role) })}
                          </TasksButton>
                        )}
                      </span>
                    )}
                    {/* a role the viewer may not edit («Власник» for an administrator) keeps the place of the buttons, so every
                        name and «Користувачів: N» stand on the same line (headers align at the bottom; long names grow upwards) */}
                    {data.can_manage && r.role === "owner" && !data.can_manage_owner && <span className="access-matrix-role-actions is-placeholder" aria-hidden="true" />}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          {Object.entries(groups).map(([group, perms]) => (
            <tbody key={group}>
              <tr className="access-matrix-group">
                <th colSpan={roles.length + 1} scope="rowgroup">
                  {tr(group)}
                </th>
              </tr>
              {perms.map((p) => (
                <tr key={p.permission}>
                  <th scope="row" className="access-matrix-perm">
                    {permissionLabel(p.permission)}
                    <small>{p.permission}</small>
                  </th>
                  {roles.map((r) => {
                    const key = `${r.role}|${p.permission}`,
                      on = key in pending ? pending[key] : r.permissions.includes(p.permission);
                    return (
                      <td key={r.role} className={r.active ? "" : "is-inactive"}>
                        <input
                          type="checkbox"
                          checked={on}
                          disabled={busy || !editable(r, p)}
                          aria-label={tr("{perm} — {role}", { perm: permissionLabel(p.permission), role: r.name || roleName(r.role) })}
                          onChange={(e) => {
                            const granted = e.target.checked;
                            setPending((x) => ({ ...x, [key]: granted }));
                            void call("role_permission_set", { role: r.role, permission: p.permission, granted });
                          }}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <Journal items={data.journal} zone={zone} roleLabel={(code) => data.roles.find((r) => r.role === code)?.name || roleName(code)} />
      {naming && (
        <TasksConfirmationDialog
          title={naming.role ? tr("Перейменувати роль") : tr("Створити роль")}
          text={naming.role ? tr("Нова назва діє одразу всюди, де показується роль.") : tr("Нова роль не має дозволів; увімкніть їх у матриці.")}
          details={
            <label className="tk-field">
              <span className="tk-field-label">{tr("Назва ролі")}</span>
              <input autoFocus maxLength={80} value={naming.name} onChange={(e) => setNaming({ ...naming, name: e.target.value })} />
            </label>
          }
          confirmLabel={naming.role ? tr("Зберегти") : tr("Створити")}
          busy={busy}
          onCancel={() => setNaming(null)}
          onConfirm={() =>
            void call(naming.role ? "role_update" : "role_create", naming.role ? { role: naming.role, name: naming.name.trim() } : { name: naming.name.trim() }, () => setNaming(null))
          }
        />
      )}
      {deactivating && (
        <TasksConfirmationDialog
          danger
          title={tr("Деактивувати роль «{name}»?", { name: deactivating.name || roleName(deactivating.role) })}
          text={
            deactivating.active_user_count
              ? tr("Роль має активних працівників ({n}). Спершу перепризначте їх у розділі «Працівники».", { n: deactivating.active_user_count })
              : tr("Роль зникне з вибору для працівників і перестане надавати дозволи. Її можна відновити.")
          }
          confirmLabel={tr("Деактивувати")}
          busy={busy}
          onCancel={() => setDeactivating(null)}
          onConfirm={() => void call("role_set_active", { role: deactivating.role, active: false }, () => setDeactivating(null)).then((ok) => !ok && setDeactivating(null))}
        />
      )}
    </div>
  );
}
