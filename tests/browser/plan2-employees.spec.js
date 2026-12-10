import { test, expect } from "@playwright/test";
import { setup, person } from "./plan2-mock.js";
import { layoutIssues } from "./layout-audit.js";
// Plan 2 Stage 4 UI (task2.md РБ-028). Server rules: tests/plan2-employees.test.mjs, tests/employee-access-handler.test.mjs.

async function invitePage(page, check, onAccept) {
  const calls = [];
  await page.routeWebSocket(/.*/, (s) => s.close());
  await page.route("**/*", async (r) => {
    const url = new URL(r.request().url());
    if (url.origin === "http://127.0.0.1:5173") return r.continue();
    if (url.hostname !== "auth-tests.supabase.co") return r.abort();
    const name = url.pathname.split("/").at(-1),
      body = r.request().postDataJSON() || {};
    calls.push({ name, body });
    if (name === "employee-access") {
      if (body.action === "accept_check") return r.fulfill({ json: check });
      if (body.action === "accept")
        return onAccept
          ? onAccept(r, body)
          : r.fulfill({ json: { ok: true, email: check.email } });
    }
    if (name === "token")
      return r.fulfill({
        status: 400,
        json: { error: "invalid_grant", error_description: "test stops here" },
      });
    return r.fulfill({ json: null });
  });
  await page.goto("/?invite=" + "A".repeat(43));
  return calls;
}

test("РБ-028 invitation link: the employee sets a password and is signed in with e-mail + password", async ({
  page,
}) => {
  const calls = await invitePage(page, {
    state: "valid",
    email: "marta@example.com",
  });
  await expect(
    page.getByRole("heading", { name: "Встановлення пароля" }),
  ).toBeVisible();
  await expect(page.getByText("marta@example.com")).toBeVisible();
  await page.getByLabel("Новий пароль").fill("short1");
  await expect(page.getByText("Пароль занадто простий.")).toBeVisible();
  await page.getByLabel("Новий пароль").fill("Secret-pass-123");
  await page.getByLabel("Повторіть пароль").fill("Secret-pass-124");
  await expect(
    page.getByRole("button", { name: "Зберегти пароль і увійти" }),
  ).toBeDisabled();
  await page.getByLabel("Повторіть пароль").fill("Secret-pass-123");
  await page.getByRole("button", { name: "Зберегти пароль і увійти" }).click();
  await expect
    .poll(() => calls.find((c) => c.body.action === "accept")?.body)
    .toEqual({
      action: "accept",
      token: "A".repeat(43),
      password: "Secret-pass-123",
    });
  await expect.poll(() => calls.some((c) => c.name === "token")).toBe(true); // e-mail + password sign-in follows
});

// 2026-11-23 owner request: the invitation screen uses the login-screen layout and the brand «Zagotowki» (no «ALKI»).
for (const width of [375, 1440])
  test(`РБ-028 invitation screen: «Zagotowki» header, card form, full-width button, no overflow (${width})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await invitePage(page, { state: "valid", email: "marta@example.com" });
    await expect(
      page.getByRole("heading", { level: 1, name: "Zagotowki" }),
    ).toBeVisible();
    // the old brand must not appear (built from two parts, so a project-wide «ALKI → Zagotowki» replace cannot turn
    // this check into a contradiction of the heading check above)
    await expect(page.getByText(["AL", "KI"].join(""))).toHaveCount(0);
    const form = page.locator("form.produkt.auth-form"),
      button = page.getByRole("button", { name: "Зберегти пароль і увійти" });
    await expect(form).toBeVisible();
    const [f, b, i1, i2] = await Promise.all([
      form.boundingBox(),
      button.boundingBox(),
      page.getByLabel("Новий пароль").boundingBox(),
      page.getByLabel("Повторіть пароль").boundingBox(),
    ]);
    const inner = await form.evaluate((el) => {
      const s = getComputedStyle(el);
      return (
        el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)
      );
    });
    expect(Math.abs(b.width - inner)).toBeLessThanOrEqual(1); // button spans the card's content width
    expect(f.width).toBeLessThanOrEqual(width);
    expect(i2.y).toBeGreaterThan(i1.y + i1.height); // fields stacked, not side by side
    expect(
      await page
        .locator(".invite-screen header")
        .evaluate((h) => getComputedStyle(h).backgroundColor),
    ).toBe("rgb(17, 24, 39)");
    expect(await layoutIssues(page)).toEqual([]);
  });

for (const [state, text] of [
  ["expired", "Термін дії посилання минув"],
  ["used", "вже використано"],
  ["revoked", "Посилання більше не діє"],
])
  test(`РБ-028 ${state} invitation link fails safely`, async ({ page }) => {
    const calls = await invitePage(page, { state, email: null });
    await expect(page.getByRole("alert")).toContainText(text);
    await expect(page.getByLabel("Новий пароль")).toHaveCount(0);
    expect(calls.some((c) => c.body.action === "accept")).toBe(false);
  });

test("РБ-028 / У-018 admin: e-mail in the employee form, status, invitation, deactivation with counts and reassignment", async ({
  page,
}) => {
  const fnCalls = [];
  const employees = [
    {
      id: 6,
      name: "Олена Коваль",
      role: "administrator",
      active: true,
      archived: false,
      department_id: null,
      location_id: 1,
    },
    {
      id: 8,
      name: "Іван",
      role: "specialist",
      active: true,
      archived: false,
      department_id: null,
      location_id: 1,
    },
    {
      id: 9,
      name: "Марта",
      role: "specialist",
      active: true,
      archived: false,
      department_id: null,
      location_id: 1,
    },
  ];
  const { commands } = await setup(page, {
    caps: ["tasks.admin", "employees.manage"],
    path: "/",
    overrides: {
      tasks_admin_directory: () => ({
        employees,
        categories: [],
        departments: [],
        locations: [{ id: 1, name: "Локал" }],
        reporting_lines: [],
        scope_grants: [],
        audit: [],
        positions: [],
      }),
      organization_structure: () => ({
        version_id: null,
        today: "2030-10-02",
        can_manage: true,
        versions: [],
        employees: [],
        departments: [],
        assignments: [],
        directors: [],
        events: [],
      }),
      tasks_employee_access: () => [
        { id: 6, status: "active", email: "olena@example.com" },
        { id: 8, status: "active", email: "ivan@example.com" },
        { id: 9, status: "no_access", email: "marta@example.com" },
      ],
      tasks_employee_deactivation_preview: () => ({
        employee_id: 8,
        active_tasks: 4,
        blocked_tasks: 0,
        recurring_templates: 2,
        reports: 0,
      }),
      "employee-access": (a) => {
        fnCalls.push(a);
        return { ok: true, expires_at: "2030-10-05T10:00:00Z" };
      },
      tasks_command: (a) => ({
        id: a.p_args.employee_id || 9,
        status: "deactivated",
      }),
    },
  });
  await page
    .getByRole("button", { name: "Обліковий запис", exact: true })
    .click();
  await page.getByRole("button", { name: "Адмін панель" }).first().click();
  const marta = page.locator("tr", { hasText: "Марта" });
  await expect(marta).toContainText("Без доступу");
  await marta.getByRole("button", { name: "Надіслати запрошення" }).click();
  await expect
    .poll(() => fnCalls[0])
    .toEqual({ action: "invite", employee_id: 9, email: "marta@example.com" });
  await expect(marta).toContainText("Посилання діє 72 години");
  const ivan = page.locator("tr", { hasText: "Іван" });
  await ivan.getByRole("button", { name: "Деактивувати" }).click();
  const dlg = page
    .getByRole("dialog")
    .filter({ hasText: "Деактивувати працівника?" });
  await expect(dlg).toContainText("Активних завдань: 4");
  await expect(dlg).toContainText("Періодичних шаблонів: 2");
  await dlg.getByLabel("Перепризначити завдання").selectOption("9");
  await dlg.getByLabel("Перепризначити періодичні шаблони").selectOption("6");
  await dlg.getByRole("button", { name: "Деактивувати", exact: true }).click();
  await expect
    .poll(
      () =>
        commands().find((c) => c.p_action === "employee_deactivate")?.p_args,
    )
    .toEqual({
      employee_id: 8,
      reassign_tasks_to: 9,
      reassign_templates_to: 6,
    });
  await expect
    .poll(() => fnCalls.find((c) => c.action === "revoke"))
    .toEqual({ action: "revoke", employee_id: 8 });
  // the employee form carries the e-mail field
  await page
    .locator("tr", { hasText: "Марта" })
    .getByRole("button", { name: "Редагувати" })
    .click();
  await expect(
    page.getByRole("dialog").getByLabel("Електронна пошта"),
  ).toHaveValue("marta@example.com");
  void person;
});
