import { useEffect, useState } from "react";
import { read, errorText } from "../client";
import { tr } from "../../i18n/runtime";
import TasksButton from "../components/ui/TasksButton";
import TasksConfirmationDialog from "../components/ui/TasksConfirmationDialog";
import { accessLabels, callAccess, accessErrorText } from "./accessApi";
// РБ-028 / У-017 / У-018 in the admin panel: access status (Запрошено / Активний / Деактивований), invitation and
// resend (72-hour single-use link sent by the employee-access Edge Function), deactivation with the number of active
// tasks and recurring templates and an optional reassignment, then the login is blocked (sessions revoked).
// Access status badge (own table column in the admin panel).
export function EmployeeAccessStatus({ access }) {
  if (!access) return <span className="tk-muted">—</span>;
  return <span className={`tk-badge employee-access-${access.status}`}>{tr(accessLabels[access.status] || access.status)}</span>;
}
export function EmployeeAccessCell({ employee, access, people, run, busy, onChanged, showStatus = true }) {
  const [message, setMessage] = useState(""),
    [working, setWorking] = useState(false),
    [deactivating, setDeactivating] = useState(false);
  if (!access) return null;
  const invite = async () => {
    if (!access.email) return setMessage(tr("Спочатку вкажіть e-mail у формі працівника."));
    setWorking(true);
    setMessage("");
    try {
      await callAccess({ action: access.status === "invited" ? "resend" : "invite", employee_id: employee.id, email: access.email });
      setMessage(tr("Запрошення надіслано. Посилання діє 72 години."));
      onChanged();
    } catch (e) {
      setMessage(accessErrorText(e));
    } finally {
      setWorking(false);
    }
  };
  return (
    <span className="employee-access">
      <span className="employee-access-actions">
      {showStatus && <EmployeeAccessStatus access={access} />}
      {["invited", "no_access"].includes(access.status) && (
        <TasksButton size="sm" icon="send" disabled={busy || working} loading={working} onClick={invite}>
          {access.status === "invited" ? tr("Надіслати повторно") : tr("Надіслати запрошення")}
        </TasksButton>
      )}
      {access.status !== "deactivated" ? (
        <TasksButton size="sm" variant="ghost" className="employee-access-deactivate" disabled={busy || working} onClick={() => setDeactivating(true)}>
          {tr("Деактивувати")}
        </TasksButton>
      ) : (
        <TasksButton
          size="sm"
          variant="ghost"
          icon="repeat"
          disabled={busy || working}
          onClick={async () => {
            if (!(await run("employee_reactivate", { employee_id: employee.id }))) return;
            try {
              await callAccess({ action: "restore", employee_id: employee.id });
            } catch (e) {
              setMessage(accessErrorText(e));
            }
            onChanged();
          }}
        >
          {tr("Відновити доступ")}
        </TasksButton>
      )}
      </span>
      {message && (
        <small role="status" className="tk-muted employee-access-message">
          {message}
        </small>
      )}
      {deactivating && (
        <DeactivateDialog
          employee={employee}
          people={people.filter((p) => p.id !== employee.id)}
          run={run}
          busy={busy}
          onDone={(text) => {
            setDeactivating(false);
            setMessage(text);
            onChanged();
          }}
          onCancel={() => setDeactivating(false)}
        />
      )}
    </span>
  );
}

function DeactivateDialog({ employee, people, run, busy, onDone, onCancel }) {
  const [preview, setPreview] = useState(null),
    [error, setError] = useState(""),
    [tasksTo, setTasksTo] = useState(""),
    [templatesTo, setTemplatesTo] = useState("");
  useEffect(() => {
    let alive = true;
    read("tasks_employee_deactivation_preview", { p_employee: employee.id })
      .then((p) => alive && setPreview(p))
      .catch((e) => alive && setError(errorText(e)));
    return () => {
      alive = false;
    };
  }, [employee.id]);
  return (
    <TasksConfirmationDialog
      danger
      title={tr("Деактивувати працівника?")}
      text={tr("«{name}» більше не зможе увійти; активні сеанси буде завершено. Завдання, коментарі та історія залишаться.", { name: employee.name })}
      details={
        preview && (
          <div className="employee-deactivate">
            <p>
              {tr("Активних завдань: {n}", { n: preview.active_tasks })} · {tr("Періодичних шаблонів: {n}", { n: preview.recurring_templates })}
              {preview.reports > 0 && ` · ${tr("Підлеглих: {n}", { n: preview.reports })}`}
            </p>
            {preview.active_tasks > 0 && (
              <label className="tk-field">
                <span className="tk-field-label">{tr("Перепризначити завдання")}</span>
                <select value={tasksTo} onChange={(e) => setTasksTo(e.target.value)}>
                  <option value="">{tr("Не перепризначати")}</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {preview.recurring_templates > 0 && (
              <label className="tk-field">
                <span className="tk-field-label">{tr("Перепризначити періодичні шаблони")}</span>
                <select value={templatesTo} onChange={(e) => setTemplatesTo(e.target.value)}>
                  <option value="">{tr("Не перепризначати")}</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )
      }
      confirmLabel={tr("Деактивувати")}
      busy={busy || !preview}
      error={error}
      onCancel={onCancel}
      onConfirm={async () => {
        const result = await run("employee_deactivate", {
          employee_id: employee.id,
          ...(tasksTo ? { reassign_tasks_to: Number(tasksTo) } : {}),
          ...(templatesTo ? { reassign_templates_to: Number(templatesTo) } : {}),
        });
        if (!result) return;
        try {
          await callAccess({ action: "revoke", employee_id: employee.id });
          onDone(tr("Працівника деактивовано, вхід заблоковано."));
        } catch (e) {
          // the database already refuses every request of the deactivated employee; the ban can be retried
          onDone(`${tr("Працівника деактивовано, але блокування входу не підтверджено.")} ${accessErrorText(e)}`);
        }
      }}
    />
  );
}
