import { useEffect, useRef, useState } from "react";
import { tr } from "../i18n/runtime";
import { productionRoles, roleName } from "../tasks/admin/labels";
import {
  PRODUCTION_ROLES,
  creatableRoles,
  isManagerMode,
  newEmployeePayload,
  newEmployeeValues,
  roleNeedsLocation,
  emailErrorMessages,
  validateNewEmployee,
} from "./employeeCreate";

const PlainButton = ({ variant: _variant, ...props }) => <button {...props} />;

// РБ-028: the single employee-creation form (Work admin panel and production «Pracownicy» screen). It only creates;
// editing stays in each screen. `structure` (departments + employees) adds the organisation fields of the Work admin
// panel; a manager never gets them and only chooses production roles in the own location.
export default function EmployeeCreateForm({
  actor,
  locations = [],
  structure = null,
  defaultRole = "crafter",
  busy = false,
  canAddPhoto = false,
  error = "",
  className = "",
  Button = PlainButton,
  onSubmit,
  onCancel,
}) {
  const [values, setValues] = useState(() =>
    newEmployeeValues(actor, defaultRole),
  );
  const [problem, setProblem] = useState("");
  // a server refusal (e.g. EMAIL_TAKEN) is shown until the user edits the form; a new submit shows the next one
  const [dismissed, setDismissed] = useState(null);
  const serverError = error && error !== dismissed ? error : "";
  const emailRef = useRef(null);
  const set = (patch) => {
    setProblem("");
    setDismissed(error);
    setValues((v) => ({ ...v, ...patch }));
  };
  const message = problem || serverError;
  // e-mail problems are shown under the e-mail field (the dialog's own alert is at the top, often out of view)
  const emailError = emailErrorMessages().includes(message) ? message : "";
  useEffect(() => {
    if (emailError) emailRef.current?.focus();
  }, [emailError]);
  const manager = isManagerMode(actor);
  const roles = creatableRoles(actor);
  const withStructure = Boolean(structure) && !manager;
  const productionDepartment =
    withStructure &&
    structure.departments.find((d) => d.id === values.department_id)?.code ===
      "production";
  return (
    <form
      className={`employee-create-form ${className}`.trim()}
      aria-label={tr("Додати працівника")}
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        const message = validateNewEmployee(values, actor);
        setProblem(message);
        setDismissed(null);
        if (!message)
          onSubmit(
            newEmployeePayload(values, actor, { structure: withStructure }),
            {
              withPhoto: e.nativeEvent.submitter?.value === "photo",
            },
          );
      }}
    >
      <div className="employee-create-grid">
        <label className="tk-field">
          <span className="tk-field-label">{tr("Ім’я")}</span>
          <input
            required
            value={values.name}
            onChange={(e) => set({ name: e.target.value })}
          />
        </label>
        <div className="employee-create-field">
          <label className="tk-field">
            <span className="tk-field-label">{tr("Електронна пошта")}</span>
            <input
              ref={emailRef}
              type="email"
              required
              maxLength={254}
              autoComplete="off"
              aria-invalid={emailError ? true : undefined}
              aria-describedby={
                emailError
                  ? "employee-create-email-error employee-create-email-hint"
                  : "employee-create-email-hint"
              }
              value={values.email}
              onChange={(e) => set({ email: e.target.value })}
            />
          </label>
          {emailError && (
            <small
              id="employee-create-email-error"
              className="tk-field-message employee-field-error"
              role="alert"
            >
              {emailError}
            </small>
          )}
          <small id="employee-create-email-hint" className="tk-field-hint">
            {tr(
              "Обов’язкова для кожного нового працівника; на неї надсилається запрошення до входу.",
            )}
          </small>
        </div>
        {withStructure && (
          <label className="tk-field">
            <span className="tk-field-label">{tr("Відділ")}</span>
            <select
              aria-label={tr("Відділ")}
              value={values.department_id || ""}
              onChange={(e) =>
                set({
                  department_id: Number(e.target.value) || null,
                  production_role: null,
                })
              }
            >
              <option value="">{tr("Не призначено")}</option>
              {structure.departments
                .filter((d) => d.active)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
            </select>
          </label>
        )}
        {productionDepartment && (
          <label className="tk-field">
            <span className="tk-field-label">{tr("Виробнича роль")}</span>
            <select
              aria-label={tr("Виробнича роль")}
              value={values.production_role || ""}
              onChange={(e) => set({ production_role: e.target.value || null })}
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
        <label className="tk-field">
          <span className="tk-field-label">{tr("Посада")}</span>
          <input
            maxLength={160}
            value={values.position}
            onChange={(e) => set({ position: e.target.value })}
          />
        </label>
        <label className="tk-field">
          <span className="tk-field-label">{tr("Роль у системі")}</span>
          <select
            aria-label={tr("Роль у системі")}
            value={values.role}
            onChange={(e) => set({ role: e.target.value })}
          >
            {roles.map((role) => (
              <option key={role} value={role}>
                {roleName(role)}
                {PRODUCTION_ROLES.includes(role) && !manager
                  ? ` · ${tr("виробництво")}`
                  : ""}
              </option>
            ))}
          </select>
        </label>
        {withStructure && (
          <label className="tk-field">
            <span className="tk-field-label">{tr("Керівник")}</span>
            <select
              aria-label={tr("Керівник")}
              value={values.manager_id || ""}
              onChange={(e) =>
                set({ manager_id: Number(e.target.value) || null })
              }
            >
              <option value="">{tr("Не призначено")}</option>
              {structure.employees
                .filter((e) => e.active && !e.archived)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
            </select>
          </label>
        )}
        <div className="employee-create-field">
          <label className="tk-field">
            <span className="tk-field-label">{tr("Локація / приміщення")}</span>
            <select
              aria-label={tr("Локація / приміщення")}
              required={roleNeedsLocation(values.role)}
              disabled={manager}
              value={values.location_id ?? ""}
              onChange={(e) => set({ location_id: e.target.value })}
            >
              <option value="">{tr("Не призначено")}</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
          {manager && (
            <small className="tk-field-hint">
              {tr("Менеджер додає працівників виробництва лише у своїй локації.")}
            </small>
          )}
        </div>
      </div>
      <label className="tk-check employee-create-active">
        <input
          type="checkbox"
          checked={values.active}
          onChange={(e) => set({ active: e.target.checked })}
        />
        {tr("Активний працівник")}
      </label>
      <p role="alert">{emailError ? "" : message}</p>
      {/* Primary action last on screen (right); in DOM first, so Enter submits «Зберегти» (row-reverse). */}
      <div className="employee-create-actions">
        <Button
          type="submit"
          variant="primary"
          className="primary"
          disabled={busy}
        >
          {tr("Зберегти")}
        </Button>
        {canAddPhoto && (
          <Button type="submit" value="photo" disabled={busy}>
            {tr("Зберегти й додати фото")}
          </Button>
        )}
        {onCancel && (
          <Button type="button" disabled={busy} onClick={onCancel}>
            {tr("Скасувати")}
          </Button>
        )}
      </div>
    </form>
  );
}
