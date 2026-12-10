import { tr } from "../../i18n/runtime";
import DateTimeInput from "../components/DateTimeInput";
import { dateLabel } from "../dateTime";
import { useEffect, useState } from "react";
import { read, errorText } from "../client";
import TasksButton from "../components/ui/TasksButton";
export default function TaskSettingsScreen({
  context,
  people,
  run,
  busy,
  revision,
}) {
  const [admin, setAdmin] = useState(null),
    [error, setError] = useState(""),
    [scopeType, setScopeType] = useState("employee");
  useEffect(() => {
    let alive = true;
    read("tasks_admin_state")
      .then((d) => {
        if (alive) setAdmin(d);
      })
      .catch((e) => {
        if (alive) setError(errorText(e));
      });
    return () => {
      alive = false;
    };
  }, [revision]);
  const personName = (id) => people.find((p) => p.id === id)?.name || `№ ${id}`;
  const submit = (action) => (e) => {
    e.preventDefault();
    run(
      action,
      Object.fromEntries(
        [...new FormData(e.currentTarget)].map(([k, v]) => [
          k,
          v === "" ? null : v,
        ]),
      ),
    );
  };
  const person = (name) => (
    <select name={name} required>
      {people.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );
  return (
    <section>
      <h2>{tr("Налаштування роботи")}</h2>
      <p role="alert">{error}</p>
      <form onSubmit={submit("settings_save")}>
        <label>
          {tr("Часовий пояс")}
          <input
            name="company_timezone"
            defaultValue={context.settings.company_timezone}
            required
          />
        </label>
        <label>
          {tr("Типова денна місткість, хв")}
          <input
            name="default_daily_task_capacity_minutes"
            type="number"
            min="1"
            max="1440"
            defaultValue={context.settings.default_daily_task_capacity_minutes}
            required
          />
        </label>
        <label>
          {tr("Горизонт планування, днів")}
          <input
            name="planning_horizon_days"
            type="number"
            min="7"
            max="366"
            defaultValue={context.settings.planning_horizon_days}
            required
          />
        </label>
        <label>
          {tr("Автоматичний перенос")}
          <select
            name="load_balancer_enabled"
            defaultValue={String(context.settings.load_balancer_enabled)}
          >
            <option value="false">{tr("Вимкнено — лише рекомендації")}</option>
            <option value="true">{tr("Увімкнено")}</option>
          </select>
        </label>
        <TasksButton type="submit" disabled={busy}>
          {tr("Зберегти налаштування")}
        </TasksButton>
      </form>
      <form onSubmit={submit("department_save")}>
        <h3>{tr("Відділ")}</h3>
        <label>
          {tr("Назва")}
          <input name="name" required />
        </label>
        <TasksButton type="submit" disabled={busy}>
          {tr("Додати відділ")}
        </TasksButton>
      </form>
      <form onSubmit={submit("employee_department")}>
        <h3>{tr("Відділ співробітника")}</h3>
        <label>{tr("Співробітник")}{person("employee_id")}</label>
        <label>
          {tr("Відділ")}
          <select name="department_id">
            {context.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <TasksButton type="submit" disabled={busy}>
          {tr("Призначити відділ")}
        </TasksButton>
      </form>
      <form onSubmit={submit("reporting_save")}>
        <h3>{tr("Підпорядкування")}</h3>
        <label>{tr("Співробітник")}{person("employee_id")}</label>
        <label>{tr("Керівник")}{person("manager_employee_id")}</label>
        <label>
          {tr("Діє з")}
          <DateTimeInput
            aria-label={tr("Діє з")}
            name="effective_from"
            type="date"
            required
            defaultValue={context.today}
          />
        </label>
        <TasksButton type="submit" disabled={busy}>
          {tr("Призначити керівника")}
        </TasksButton>
      </form>
      <form onSubmit={submit("scope_grant")}>
        <h3>{tr("Доступ до співробітника або підлеглих")}</h3>
        <label>{tr("Кому надати")}{person("grantee_employee_id")}</label>
        <label>
          {tr("Область")}
          <select
            name="scope_type"
            value={scopeType}
            onChange={(e) => setScopeType(e.target.value)}
          >
            <option value="employee">{tr("Співробітник")}</option>
            <option value="hierarchy">{tr("Співробітник та його підлеглі")}</option>
            <option value="department">{tr("Відділ")}</option>
            <option value="location">{tr("Локал")}</option>
          </select>
        </label>
        {scopeType === "department" ? (
          <label>
            {tr("Відділ")}
            <select name="department_id" required>
              {context.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        ) : scopeType === "location" ? (
          <label>
            {tr("Номер локалу")}
            <input name="location_id" type="number" min="1" required />
          </label>
        ) : (
          <label>{tr("Ціль")}{person("target_employee_id")}</label>
        )}
        <label>
          {tr("Дія")}
          <select name="permission">
            {[
              ["tasks.assign", "Призначення"],
              ["tasks.read.scope", "Перегляд"],
              ["tasks.plan.scope", "Планування"],
              ["tasks.approve", "Погодження"],
              ["tasks.report.scope", "Рапорти"],
              ["tasks.schedule.manage", "Графік"],
            ].map(([k, v]) => (
              <option key={k} value={k}>
                {tr(v)}
              </option>
            ))}
          </select>
        </label>
        <TasksButton type="submit" disabled={busy}>
          {tr("Надати доступ")}
        </TasksButton>
      </form>
      <form onSubmit={submit("capacity_save")}>
        <h3>{tr("Особиста місткість")}</h3>
        <label>{tr("Співробітник")}{person("employee_id")}</label>
        <label>
          {tr("Діє з")}
          <DateTimeInput
            aria-label={tr("Діє з")}
            name="effective_from"
            type="date"
            required
            defaultValue={context.today}
          />
        </label>
        <label>
          {tr("Хвилин на день")}
          <input
            name="daily_task_capacity_minutes"
            type="number"
            min="1"
            max="1440"
            required
          />
        </label>
        <TasksButton type="submit" disabled={busy}>
          {tr("Зберегти місткість")}
        </TasksButton>
      </form>
      <form onSubmit={submit("category_save")}>
        <h3>{tr("Категорія")}</h3>
        <label>
          {tr("Назва")}
          <input name="name" required />
        </label>
        <label>
          {tr("Батьківська категорія")}
          <select name="parent_id">
            <option value="">{tr("Без батьківської категорії")}</option>
            {context.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <TasksButton type="submit" disabled={busy}>
          {tr("Додати категорію")}
        </TasksButton>
      </form>
      <h3>{tr("Надані дозволи")}</h3>
      {admin?.scope_grants.map((g) => (
        <article key={g.id}>
          <p>
            {personName(g.grantee_employee_id)} →{" "}
            {g.department_id
              ? context.departments.find((d) => d.id === g.department_id)?.name
              : g.location_id
                ? tr("Локал № {n}", { n: g.location_id })
                : personName(g.employee_id)}{" "}
            ·{" "}
            {tr(
              {
                "tasks.assign": "Призначення",
                "tasks.read.scope": "Перегляд",
                "tasks.plan.scope": "Планування",
                "tasks.approve": "Погодження",
                "tasks.report.scope": "Рапорти",
                "tasks.schedule.manage": "Графік",
              }[g.permission] || g.permission,
            )}
          </p>
          <TasksButton
            type="submit"
            disabled={busy}
            onClick={() => run("scope_revoke", { id: g.id })}
          >
            {tr("Відкликати доступ")}
          </TasksButton>
        </article>
      ))}
      <h3>{tr("Підпорядкування")}</h3>
      {admin?.reporting_lines.map((r) => (
        <div key={r.id}>
          <p>
            {personName(r.employee_id)} → {personName(r.manager_employee_id)} ·{" "}
            {dateLabel(r.effective_from)} —{" "}
            {r.effective_to ? dateLabel(r.effective_to) : tr("без кінцевої дати")}
          </p>
          {!r.effective_to && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run("reporting_end", {
                  id: r.id,
                  effective_to: new FormData(e.currentTarget).get("date"),
                });
              }}
            >
              <label>
                {tr("Припинити з")}
                <DateTimeInput
                  aria-label={tr("Припинити з")}
                  name="date"
                  type="date"
                  required
                />
              </label>
              <TasksButton type="submit" disabled={busy}>
                {tr("Припинити підпорядкування")}
              </TasksButton>
            </form>
          )}
        </div>
      ))}
    </section>
  );
}
