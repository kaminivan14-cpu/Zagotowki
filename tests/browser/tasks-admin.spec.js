import { test, expect } from "@playwright/test";
import { readFile, mkdir } from "node:fs/promises";
import { layoutIssues } from "./layout-audit.js";
import { isStage4, stage4Data } from './stage4-mock.js'
const sample = JSON.parse(
  await readFile("tests/fixtures/new-menu-process.json", "utf8"),
);
async function setup(
  page,
  {
    admin = true,
    processRead = false,
    accessError = false,
    accessMissing = false,
    productionDepartment = false,
    diagramDoc = sample,
  } = {},
) {
  let invited = false;
  const calls = [],
    user = {
      id: "20000000-0000-4000-8000-000000000001",
      email: "admin@example.invalid",
      aud: "authenticated",
      role: "authenticated",
    },
    caps = [
      "tasks.access",
      "tasks.create.self",
      "worktime.self",
      ...(processRead ? ["processes.read"] : []),
      ...(admin
        ? [
            "tasks.admin",
            "employees.manage",
            "employees.read",
            "dictionaries.manage",
            "dictionaries.read",
            "processes.read",
            "processes.manage",
            "processes.launch",
          ]
        : []),
    ];
  const exp = Math.floor(Date.now() / 1000) + 3600,
    b = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  await page.addInitScript(
    (s) => localStorage.setItem("sb-auth-tests-auth-token", JSON.stringify(s)),
    {
      access_token: `${b({ alg: "HS256" })}.${b({ sub: user.id, exp, role: "authenticated" })}.test`,
      refresh_token: "test",
      expires_at: exp,
      expires_in: 3600,
      token_type: "bearer",
      user,
    },
  );
  let employees = [
      {
        id: 1,
        name: "Іван",
        position: "Керівник",
        role: "owner",
        active: true,
        linked: true,
        department_id: 1,
        location_id: 1,
        capabilities: caps,
      },
      {
        id: 6,
        name: "Олена",
        position: "Кухар",
        role: "manager",
        active: true,
        linked: true,
        department_id: productionDepartment ? 2 : 1,
        location_id: 1,
        capabilities: ["tasks.access"],
      },
    ],
    categories = [
      {
        id: 1,
        name: "Операційні",
        sort_order: 1,
        active: true,
        parent_id: null,
      },
    ],
    versions = [
      {
        id: 1,
        template_id: 1,
        number: 1,
        status: "draft",
        revision: 1,
        definition: structuredClone(diagramDoc),
      },
    ],
    templates = [{ id: 1, name: diagramDoc.name }],
    instances = [];
  const departments = [
      { id: 1, code: "marketing", name: "Маркетинг", active: true },
      { id: 2, code: "production", name: "Виробничий", active: true },
    ],
    locations = [{ id: 1, name: "Локал A" }];
  await page.routeWebSocket(/.*/, (s) => s.close());
  await page.route("**/*", async (r) => {
    const req = r.request(),
      url = new URL(req.url());
    if (url.origin === "http://127.0.0.1:5173") return r.continue();
    if (url.hostname !== "auth-tests.supabase.co") return r.abort();
    const name = url.pathname.split("/").at(-1),
      args = req.postDataJSON() || {};
    calls.push({ name, args });
    let data;
    // РБ-028 (202611190006) is absent on this mocked server: answer like PostgREST for a missing function, so the legacy invite flow is used
    if (name === "tasks_employee_access")
      return r.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ code: "PGRST202", message: "Could not find the function public.tasks_employee_access", details: null, hint: null }) });
    if (name === "user") data = user;
    else if (name === "auth_employee_profile")
      data = [{ ...employees[0], auth_user_id: user.id }];
    else if (name === "auth_capabilities") data = caps;
    // a transient lookup failure (the invitation form must stay available; the backend remains the gate)
    else if (name === "auth_email_access" && accessError)
      return r.fulfill({
        status: 503,
        json: { code: "PGRST000", message: "temporarily unavailable" },
      });
    // a server with neither access backend (UAT before 202611190006): PostgREST reports the function missing
    else if (name === "auth_email_access" && accessMissing)
      return r.fulfill({
        status: 404,
        json: { code: "PGRST202", message: "Could not find the function public.auth_email_access" },
      });
    else if (name === "auth_email_access")
      data = [
        {
          employee_id: 6,
          access_state: invited ? "invited" : "none",
          can_invite: !invited,
        },
      ];
    else if (name === "invite-employee") {
      invited = true;
      data = { success: true };
    } else if (name === "worktime_current") data = null;
    else if (name === "tasks_context")
      data = {
        employee_id: 1,
        today: "2026-10-04",
        capabilities: caps,
        categories: categories.filter((c) => c.active),
        category_history: categories,
        departments,
        settings: {
          company_timezone: "Europe/Warsaw",
          default_daily_task_capacity_minutes: 360,
        },
      };
    else if (name === "tasks_assignable_people") data = employees;
    else if (name === "tasks_execution_state")
      data = {
        current: null,
        next: null,
        critical: [],
        locations,
        task_count: 0,
        planned_minutes: 0,
        capacity_minutes: 360,
      };
    else if (name === "tasks_result_inbox") data = [];
    else if (name === "organization_structure")
      data = {
        can_manage: true,
        assignments: employees.map((e) => ({
          employee_id: e.id,
          department_id: e.department_id,
          manager_employee_id: null,
        })),
      };
    else if (name === "tasks_admin_directory")
      data = {
        employees,
        categories,
        departments,
        locations,
        reporting_lines: [],
        scope_grants: [],
        audit: [],
      };
    else if (name === "tasks_processes")
      data = {
        templates,
        versions,
        instances,
        roles: ["owner", "manager"],
        positions: ["Керівник", "Кухар"],
      };
    else if (name === "tasks_command") {
      const p = args.p_args,
        a = args.p_action;
      data = {};
      if (a === "admin_employee_save") {
        const id = p.id || employees.length + 10;
        employees = [
          ...employees.filter((e) => e.id !== id),
          { ...p, id, linked: false, capabilities: [] },
        ];
        data = { id };
      }
      if (a === "category_save") {
        const id = p.id || categories.length + 1;
        categories = [
          ...categories.filter((c) => c.id !== id),
          { ...p, id, active: p.active ?? true },
        ];
        data = { id };
      }
      if (a === "process_create") {
        const id = versions.length + 1;
        templates.push({ id, name: p.definition.name });
        versions.push({
          id,
          template_id: id,
          number: 1,
          revision: 1,
          status: "draft",
          definition: p.definition,
        });
        data = { version_id: id, template_id: id };
      }
      if (a === "process_save") {
        const v = versions.find((v) => v.id === p.version_id);
        v.definition = p.definition;
        v.revision++;
        data = { version_id: v.id, template_id: v.template_id };
      }
      if (a === "process_publish") {
        versions.find((v) => v.id === p.version_id).status = "published";
        data = { version_id: p.version_id };
      }
      if (a === "process_version" || a === "process_duplicate") {
        const old = versions.find((v) => v.id === p.version_id),
          v = {
            ...structuredClone(old),
            id: versions.length + 1,
            number: old.number + 1,
            revision: 1,
            status: "draft",
          };
        versions.push(v);
        data = { version_id: v.id, template_id: v.template_id };
      }
      if (a === "process_archive") {
        templates.find((t) => t.id === p.template_id).active = false;
      }
      if (a === "process_launch") {
        const v = versions.find((v) => v.id === p.version_id);
        instances.push({
          id: instances.length + 1,
          version_id: v.id,
          number: v.number,
          name: p.name || v.definition.name,
          execution_snapshot: structuredClone(v.definition),
          owner_employee_id: 1,
          starts_on: p.starts_on,
          deadline: p.deadline,
          tasks: v.definition.stages.flatMap((s) =>
            s.tasks.map((t, i) => ({
              id: i + 10,
              title: t.title,
              status: "planned",
              stage: s.name,
            })),
          ),
        });
        data = { instance_id: instances.length };
      }
    } else if (name === "tasks_notifications_unread") data = 0;
    else if (name === "tasks_notifications")
      data = { items: [], unread: 0, latest_id: null };
    else if (name === "tasks_parent_candidates") data = [];
    // Stage 3 (РБ-041): «Завдання» is the landing section, so the list loads first
    else if (name === "tasks_list") data = {items:[],total:0,matching:0,page:1,page_size:10,counts:{all:0,active:0,completed:0,overdue:0},views:{my:0,team:0,relevant:0,all:0},show_closed:false,team_available:false,assignees:[],departments:[]};
    else if (isStage4(name)) data = stage4Data(name, args);
    else throw Error("Unexpected request " + name);
    await r.fulfill({
      contentType: "application/json",
      body: JSON.stringify(data),
    });
  });
  await page.goto("/");
  return calls;
}
async function shot(page, name) {
  await mkdir("tmp/tasks-admin.local", { recursive: true });
  await page.screenshot({
    path: `tmp/tasks-admin.local/${name}.png`,
    fullPage: true,
  });
}
for (const width of [375, 768, 1024, 1440])
  test(`admin employees dictionaries and process editor ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const calls = await setup(page, { productionDepartment: true });
    await page.getByRole("button", { name: "Обліковий запис", exact: true }).click();
    await page
      .getByRole("button", { name: "Адмін панель", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Працівники", exact: true }),
    ).toBeVisible();
    await shot(page, `employees-${width}`);
    await page
      .getByRole("button", { name: "Редагувати", exact: true })
      .last()
      .click();
    const d = page.getByRole("dialog");
    await expect(d.getByLabel("Відділ", { exact: true })).toBeDisabled();
    await d
      .getByLabel("Виробнича роль", { exact: true })
      .selectOption("su-chef");
    await expect(d.getByLabel("Роль у системі")).toHaveValue("manager");
    await d.getByRole("button", { name: "Зберегти", exact: true }).click();
    await expect(d).toHaveCount(0);
    expect(
      calls.find((c) => c.args.p_action === "admin_employee_save").args.p_args,
    ).toMatchObject({ role: "manager", production_role: "su-chef" });
    await page.getByRole("button", { name: "Довідники", exact: true }).click();
    // Stage 5: the dictionaries also list departments (РБ-057); a deactivated category is hidden until «Показати
    // неактивні» (РБ-056)
    const categoryRow = page.locator(".dictionary-row").filter({ hasText: "Операційні" });
    await categoryRow.getByRole("button", { name: "Деактивувати", exact: true }).click();
    await page.locator(".admin-toolbar").filter({ hasText: "Категорії завдань" }).getByLabel("Показати неактивні").check();
    await expect(categoryRow.getByRole("button", { name: "Відновити", exact: true })).toBeVisible();
    await categoryRow.getByRole("button", { name: "Відновити", exact: true }).click();
    await openProcesses(page);
    await createWizard(page, "Тестовий процес");
    await shot(page, `editor-${width}`);
    await d
      .getByRole("button", { name: "Створити шаблон процесу", exact: true })
      .click();
    await expect(d).toHaveCount(0);
    const card = page
      .locator(".process-summary")
      .filter({ hasText: "Тестовий процес" });
    await card.getByRole("button", { name: /Запустити/ }).click();
    await d.getByLabel("Назва запуску").fill("Філадельфія Mango");
    await expect(d.getByLabel("Дедлайн", { exact: true })).toHaveValue(
      "04.10.2026",
    );
    await expect(d.getByLabel("Версія", { exact: true })).toHaveCount(0);
    await d.getByLabel("Дедлайн", { exact: true }).fill("30.11.2026");
    await d.getByLabel("Запустити за днів до дедлайну").fill("7");
    await expect(d.getByText("Запланований старт: 23.11.2026")).toBeVisible();
    await d.getByLabel("Відповідальний за процес · Керівник").selectOption("1");
    await d.getByLabel("Підтверджую створення реальних завдань").check();
    await d
      .getByRole("button", { name: "Запустити процес", exact: true })
      .click();
    await expect(d).toHaveCount(0);
    await expect(
      page.getByRole("columnheader", { name: "Прогрес", exact: true }),
    ).toBeVisible();
    expect(
      calls.find((c) => c.args.p_action === "process_launch").args.p_args
        .position_assignments,
    ).toEqual({ Керівник: 1 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });
test("specialist cannot enter the admin panel", async ({ page }) => {
  await setup(page, { admin: false });
  await expect(page.getByRole("button", { name: "Адмін панель" })).toHaveCount(
    0,
  );
});
test("existing template stages can reorder by keyboard; draft remains same template", async ({
  page,
}) => {
  const calls = await setup(page);
  await openProcesses(page);
  await page.getByLabel(`Дії: ${sample.name}`).click();
  await page.getByRole("menuitem", { name: "Редагувати", exact: true }).click();
  const d = page.getByRole("dialog");
  await d.getByRole("button", { name: /Етапи та завдання/ }).click();
  await d
    .getByRole("button", { name: "Етап вгору", exact: true })
    .nth(1)
    .focus();
  await page.keyboard.press("Enter");
  await expect(d.getByLabel("Назва етапу 1", { exact: true })).toHaveValue(
    "Калькуляції та документація",
  );
  await d.getByRole("button", { name: "Зберегти як чернетку" }).click();
  expect(
    calls.find((c) => c.args.p_action === "process_save").args.p_args
      .version_id,
  ).toBe(1);
});
// Retired by Stage 3 (РБ-041): this scenario runs on the «Робота» page (current task, «Закінчити завдання»), which is
// no longer routed. The process result block of the task card (TaskResult) is unchanged.
test.skip("required photo upload uses private storage and existing result command (retired «Робота» page)", async ({
  page,
}) => {
  await setup(page);
  let saved = null,
    file = null,
    finished = false,
    version = 1;
  const calls = [],
    task = () => ({
      id: 70,
      title: "Фото результату",
      source_type: "process",
      assigned_to_employee_id: 1,
      status: "in_progress",
      version,
      priority: "medium",
      urgency: "normal",
      estimated_minutes: 15,
    });
  await page.route("**/storage/v1/object/tasks-private/**", (r) =>
    r.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ Key: "tasks-private/test" }),
    }),
  );
  await page.route("**/rest/v1/rpc/*", async (r) => {
    const name = new URL(r.request().url()).pathname.split("/").at(-1),
      p = r.request().postDataJSON();
    let data;
    if (name === "worktime_current")
      data = { id: 1, started_at: new Date().toISOString() };
    else if (name === "tasks_execution_state")
      data = {
        current: finished ? null : task(),
        next: null,
        critical: [],
        locations: [{ id: 1, name: "Локал" }],
        completed_today: finished ? 1 : 0,
      };
    else if (name === "tasks_details")
      data = { task: task(), checklist: [], events: [] };
    else if (name === "tasks_process_task")
      data = {
        step: { result_type: "photo", required_file: true },
        attachments: [],
        result: saved ? { value: saved } : null,
      };
    else if (name === "tasks_file") data = file;
    else if (name === "tasks_command") {
      calls.push(p);
      if (p.p_action === "file_register") {
        file = p.p_args;
        data = file;
      } else if (p.p_action === "result_save") {
        saved = p.p_args.value;
        version++;
        data = {};
      } else if (p.p_action === "complete") {
        finished = true;
        data = {};
      } else return r.fallback();
    } else return r.fallback();
    await r.fulfill({
      contentType: "application/json",
      body: JSON.stringify(data),
    });
  });
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Фото результату", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Файл для завантаження").setInputFiles({
    name: "photo.png",
    mimeType: "image/png",
    buffer: Buffer.from("synthetic-test-image"),
  });
  await expect(
    page.getByRole("button", { name: "photo.png", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Зберегти результат", exact: true })
    .click();
  await expect(
    page.getByText("Результат збережено", { exact: true }),
  ).toBeVisible();
  expect(
    calls.find((c) => c.p_action === "file_register").p_args.object_key,
  ).toMatch(/^20000000-0000-4000-8000-000000000001\//);
  expect(saved.file_id).toBe(file.id);
  await page
    .getByRole("button", { name: "Закінчити завдання", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "На сьогодні доступних завдань немає" }),
  ).toBeVisible();
});
test("designated reviewer sees Ukrainian result confirmation action", async ({
  page,
}) => {
  await setup(page);
  let approved = false;
  await page.route("**/rest/v1/rpc/tasks_result_inbox", (r) =>
    r.fulfill({
      contentType: "application/json",
      body: JSON.stringify(
        approved
          ? []
          : [
              {
                id: 77,
                title: "Підтвердити ціну",
                version: 4,
                value: { number: 42 },
              },
            ],
      ),
    }),
  );
  await page.route("**/rest/v1/rpc/tasks_command", async (r) => {
    const p = r.request().postDataJSON();
    expect(p).toMatchObject({
      p_action: "result_approve",
      p_args: { task_id: 77, version: 4 },
    });
    approved = true;
    await r.fulfill({ contentType: "application/json", body: "{}" });
  });
  await page.reload();
  await page
    .getByText("Підтвердження результатів (1)", { exact: true })
    .click();
  await page
    .getByRole("button", { name: "Підтвердити результат", exact: true })
    .click();
  await expect(
    page.getByText("Підтвердження результатів (1)", { exact: true }),
  ).toHaveCount(0);
});

for (const width of [375, 768, 1440])
  test(`email invite for manager in Admin ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    const calls = await setup(page, { productionDepartment: true });
    await page.getByRole("button", { name: "Обліковий запис", exact: true }).click();
    await page
      .getByRole("button", { name: "Адмін панель", exact: true })
      .click();
    const row = page.getByRole("row").filter({ hasText: "Олена" });
    await expect(row.getByText("Немає доступу", { exact: true })).toBeVisible();
    await row.getByRole("button", { name: "Запросити", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog
      .getByLabel("Email", { exact: true })
      .fill("manager@example.invalid");
    await dialog.getByRole("button", { name: "Надіслати запрошення" }).click();
    await expect(row.getByText("Запрошено", { exact: true })).toBeVisible();
    await expect(
      row.getByRole("button", { name: "Запросити", exact: true }),
    ).toHaveCount(0);
    expect(calls.filter((c) => c.name === "invite-employee")).toHaveLength(1);
  });

test("invitation remains available in Actions on access RPC failure and success survives failed refresh", async ({
  page,
}) => {
  const calls = await setup(page, { accessError: true });
  await page.getByRole("button", { name: "Обліковий запис", exact: true }).click();
  await page
    .getByRole("button", {
      name: "\u0410\u0434\u043c\u0456\u043d \u043f\u0430\u043d\u0435\u043b\u044c",
      exact: true,
    })
    .click();
  const row = page
    .getByRole("row")
    .filter({ hasText: "\u041e\u043b\u0435\u043d\u0430" });
  const actions = row.getByRole("cell").last();
  await actions
    .getByRole("button", {
      name: "\u0417\u0430\u043f\u0440\u043e\u0441\u0438\u0442\u0438",
      exact: true,
    })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Email", { exact: true })
    .fill("controlled@example.invalid");
  await dialog
    .getByRole("button", {
      name: "\u041d\u0430\u0434\u0456\u0441\u043b\u0430\u0442\u0438 \u0437\u0430\u043f\u0440\u043e\u0448\u0435\u043d\u043d\u044f",
    })
    .click();
  await expect(
    actions.getByText(
      "\u0417\u0430\u043f\u0440\u043e\u0448\u0435\u043d\u043e",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    actions.getByRole("button", {
      name: "\u0417\u0430\u043f\u0440\u043e\u0441\u0438\u0442\u0438",
      exact: true,
    }),
  ).toHaveCount(0);
  expect(calls.filter((c) => c.name === "invite-employee")).toHaveLength(1);
});

test("server without any access backend: no invitation controls and no repeated PGRST202 requests", async ({
  page,
}) => {
  const calls = await setup(page, { accessMissing: true });
  await page.getByRole("button", { name: "Обліковий запис", exact: true }).click();
  await page.getByRole("button", { name: "Адмін панель", exact: true }).click();
  const row = page.getByRole("row").filter({ hasText: "Олена" });
  await expect(row.getByRole("button", { name: "Редагувати" })).toBeVisible();
  await expect(row.getByRole("button", { name: "Запросити", exact: true })).toHaveCount(0);
  await expect(row.getByText("Не вдалося перевірити доступ")).toHaveCount(0);
  // the missing feature is explained, not silently dropped
  await expect(page.getByRole("status").filter({ hasText: "ще не встановлені на цьому сервері" })).toBeVisible();
  // switching admin tabs and back does not probe the missing functions again
  await page.getByRole("button", { name: "Довідники", exact: true }).click();
  await page.getByRole("button", { name: "Працівники", exact: true }).click();
  await expect(row.getByRole("button", { name: "Редагувати" })).toBeVisible();
  expect(calls.filter((c) => c.name === "tasks_employee_access")).toHaveLength(1);
  expect(calls.filter((c) => c.name === "auth_email_access")).toHaveLength(1);
});

for (const width of [375, 768, 1280, 1920])
  test(`responsive audit ${width}: Admin employees table with legacy invitations and without any access backend`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await setup(page);
    await page.getByRole("button", { name: "Обліковий запис", exact: true }).click();
    await page.getByRole("button", { name: "Адмін панель", exact: true }).click();
    await expect(page.getByRole("row").filter({ hasText: "Олена" })).toBeVisible();
    expect(await layoutIssues(page)).toEqual([]);
    await page.getByRole("row").filter({ hasText: "Олена" }).getByRole("button", { name: "Редагувати" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(await layoutIssues(page)).toEqual([]);
  });

async function openProcesses(page) {
  await page.getByRole("button", { name: "Обліковий запис", exact: true }).click();
  await page.getByRole("button", { name: "Адмін панель", exact: true }).click();
  await page.getByRole("button", { name: "Процеси", exact: true }).click();
}
async function selectRole(scope, label, name = "Керівник") {
  const summary = scope.getByLabel(label, { exact: true });
  await summary.click();
  const panel = summary.locator("..");
  await panel.getByRole("radio", { name, exact: true }).check();
  await summary.click();
}
async function createWizard(page, name) {
  await page
    .getByRole("button", { name: "Створити процес", exact: true })
    .click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Назва процесу *", { exact: true }).fill(name);
  await d.getByLabel("Мета *", { exact: true }).fill("Мета");
  await d
    .getByLabel("Результат очікуваний *", { exact: true })
    .fill("Результат");
  await selectRole(d, "Відповідальна посада");
  const involved = d.getByLabel("Залучені посади", { exact: true });
  await involved.click();
  await involved
    .locator("..")
    .getByRole("checkbox", { name: "Керівник", exact: true })
    .check();
  await involved.click();
  await d.getByRole("button", { name: "Далі →" }).click();
  await d.getByRole("button", { name: "＋ Додати етап", exact: true }).click();
  await d.getByLabel("Назва етапу 1", { exact: true }).fill("Підготовка");
  await d
    .getByRole("button", { name: "＋ Додати завдання", exact: true })
    .click();
  await d.getByLabel("Назва завдання 1.1", { exact: true }).fill("Перевірити");
  await selectRole(d, "Посада 1.1");
  await d.getByRole("button", { name: "Далі →" }).click();
  await expect(d.locator(".process-graph-node")).toHaveCount(1);
}
for (const width of [375, 768, 1440])
  test(`process wizard shared stages dependencies diagram ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const calls = await setup(page);
    await openProcesses(page);
    await page.getByLabel("Пошук за назвою та описом").fill("does-not-exist");
    await expect(page.getByText("Процесів не знайдено")).toBeVisible();
    await page.getByLabel("Пошук за назвою та описом").fill("");
    await page
      .getByRole("button", { name: "Переглянути", exact: true })
      .click();
    await expect(page.locator(".process-operational-stage")).toHaveCount(7);
    // the view is sized by its content: it must not collapse to a strip (Safari 18, 2026-11-30)
    expect(await layoutIssues(page)).toEqual([]);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Закрити", exact: true })
      .last()
      .click();
    await createWizard(page, "DAG test");
    const d = page.getByRole("dialog");
    await d.getByRole("button", { name: "Назад", exact: true }).click();
    await d
      .getByRole("button", { name: "＋ Додати завдання", exact: true })
      .click();
    await d.getByLabel("Назва завдання 1.2").fill("Наступне");
    await selectRole(d, "Посада 1.2");
    const deps = d.getByLabel("Залежності: Наступне");
    await deps.click();
    await deps
      .locator("..")
      .getByRole("checkbox", { name: "1.1 Перевірити" })
      .check();
    await deps.click();
    await d.getByRole("button", { name: "Далі →" }).click();
    await expect(d.locator(".process-graph-node")).toHaveCount(2);
    const nodes = await d.locator(".process-graph-node").evaluateAll((ns) =>
      ns.map((n) => ({
        id: n.dataset.taskKey,
        level: Number(n.dataset.level),
      })),
    );
    expect(nodes.map((n) => n.level)).toEqual([0, 1]);
    await d.locator(".process-graph-node").last().click();
    await d.getByRole("button", { name: "Додатково", exact: true }).click();
    await d.getByLabel("Чек-лист", { exact: true }).fill("Перевірити");
    await d
      .getByRole("button", { name: "Зберегти як чернетку", exact: true })
      .click();
    await expect
      .poll(() => calls.some((c) => c.args.p_action === "process_create"))
      .toBe(true);
    const saved = calls.find((c) => c.args.p_action === "process_create").args
      .p_args.definition;
    expect(saved.stages[0].tasks[1].depends_on).toEqual([
      saved.stages[0].tasks[0].key,
    ]);
    expect(saved.stages[0].tasks[1].checklist).toEqual(["Перевірити"]);
    expect(saved.schema_version).toBe(3);
    await shot(page, `wizard-${width}`);
  });

test("process defaults dropdown dismiss and editable edges share one model", async ({
  page,
}) => {
  const calls = await setup(page);
  await openProcesses(page);
  await createWizard(page, "Shared graph");
  const d = page.getByRole("dialog");
  await d.getByRole("button", { name: "Основні дані", exact: false }).click();
  await expect(d.getByLabel("Інструкція", { exact: true })).toHaveCount(0);
  await expect(d.getByLabel("Умова запуску", { exact: true })).toHaveCount(0);
  await d.getByRole("button", { name: /Етапи та завдання/ }).click();
  await expect(d.getByLabel("Тривалість у хвилинах")).toHaveValue("30");
  await d.getByLabel("Посада 1.1", { exact: true }).click();
  await expect(d.getByPlaceholder("Пошук посади…")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(d.getByPlaceholder("Пошук посади…")).not.toBeVisible();
  await d.getByLabel("Посада 1.1", { exact: true }).click();
  await d.getByRole("heading", { name: "Етапи процесу" }).click();
  await expect(d.getByPlaceholder("Пошук посади…")).not.toBeVisible();
  await d
    .getByRole("button", { name: "＋ Додати завдання", exact: true })
    .click();
  await d.getByLabel("Назва завдання 1.2").fill("Second");
  await d
    .getByRole("button", { name: "＋ Додати завдання", exact: true })
    .click();
  await d.getByLabel("Назва завдання 1.3").fill("Third");
  await d.getByRole("button", { name: "Далі →" }).click();
  const edges = d.locator("svg path[role=button]");
  await expect(edges).toHaveCount(2);
  // Each wizard step now opens at its top; bring the edge into view before using screen coordinates.
  await edges.first().scrollIntoViewIfNeeded();
  const point = await edges.first().evaluate((p) => {
    const q = p.getPointAtLength(p.getTotalLength() / 2),
      m = p.getScreenCTM();
    return { x: q.x * m.a + q.y * m.c + m.e, y: q.x * m.b + q.y * m.d + m.f };
  });
  await page.mouse.click(point.x, point.y);
  await expect(
    d.getByRole("heading", { name: "Залежність", exact: true }),
  ).toBeVisible();
  await edges.first().focus();
  await page.keyboard.press("Enter");
  const successor = d.getByRole("combobox", {
    name: "Наступне завдання",
    exact: true,
  });
  await successor.selectOption({ label: "1.3 Third" });
  await d.getByRole("button", { name: "Застосувати", exact: true }).click();
  await d.getByRole("button", { name: "Назад", exact: true }).click();
  await d.getByLabel("Залежності: Third").click();
  await expect(
    d.getByRole("checkbox", { name: "1.1 Перевірити" }),
  ).toBeChecked();
  await expect(d.getByRole("checkbox", { name: "1.2 Second" })).toBeChecked();
  await page.keyboard.press("Escape");
  await d
    .getByRole("button", { name: "Зберегти як чернетку", exact: true })
    .click();
  await expect
    .poll(() => calls.some((c) => c.args.p_action === "process_create"))
    .toBe(true);
  const saved = calls.find((c) => c.args.p_action === "process_create").args
    .p_args.definition;
  expect(saved.stages[0].tasks[2].depends_on).toHaveLength(2);
  expect(saved.stages[0].tasks[1].depends_on).toEqual([]);
});

test("process language changes without replacing business data or draft", async ({
  page,
}) => {
  await setup(page);
  await openProcesses(page);
  await createWizard(page, "Keep original title");
  const d = page.getByRole("dialog");
  await expect(d.getByLabel("Мова", { exact: true })).toHaveCount(0);
  await page
    .locator(".work-header .tk-language select")
    .selectOption("pl", { force: true });
  await expect(
    d.getByRole("button", { name: "Dodaj etap", exact: false }),
  ).toBeVisible();
  await expect(
    d.getByRole("button", { name: /Diagram procesu/ }),
  ).toBeVisible();
  await d.getByRole("button", { name: /Dane podstawowe/ }).click();
  await expect(d.getByLabel("Nazwa procesu *", { exact: true })).toHaveValue(
    "Keep original title",
  );
  await expect(
    d.getByRole("combobox", { name: "Powtarzaj proces", exact: true }),
  ).toHaveValue("none");
  await page
    .locator(".work-header .tk-language select")
    .selectOption("uk", { force: true });
  await expect(d.getByLabel("Назва процесу *", { exact: true })).toHaveValue(
    "Keep original title",
  );
});

for (const width of [375, 768, 1440])
  test(`diagram target drag validates and synchronizes form ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const calls = await setup(page);
    await openProcesses(page);
    await createWizard(page, "Rewire");
    const d = page.getByRole("dialog");
    await d.getByRole("button", { name: "Назад", exact: true }).click();
    for (const [number, name] of [
      ["1.2", "Second"],
      ["1.3", "Third"],
    ]) {
      await d
        .getByRole("button", { name: "＋ Додати завдання", exact: true })
        .click();
      await d.getByLabel(`Назва завдання ${number}`).fill(name);
    }
    await d.getByRole("button", { name: "Далі →" }).click();
    await d.getByRole("button", { name: "Вмістити", exact: true }).click();
    const edges = d.locator(".process-connector-hit"),
      nodes = d.locator(".process-graph-node");
    await expect(edges).toHaveCount(2);
    // The large pointer hit area must never have a marker. The visible marker has fixed SVG units.
    expect(
      await edges.evaluateAll((ns) =>
        ns.every((n) => !n.hasAttribute("marker-end")),
      ),
    ).toBe(true);
    await expect(d.locator("marker")).toHaveAttribute(
      "markerUnits",
      "userSpaceOnUse",
    );
    await edges.last().focus();
    await page.keyboard.press("Enter");
    const handle = d.getByRole("button", {
      name: "Змінити наступне завдання",
      exact: true,
    });
    async function dropOn(target) {
      // Raw mouse input does not scroll. At 375 px the fitted diagram continues below the wizard's
      // sticky footer inside the scrolling wizard body, so bring the handle into view first, as a user would.
      await handle.evaluate((h) => h.scrollIntoView({ block: "center" }));
      const a = await handle.boundingBox(),
        b = await target.boundingBox();
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, {
        steps: 12,
      });
      await page.mouse.up();
    }
    await dropOn(nodes.first());
    await expect(
      d.getByText("Залежності не можуть утворювати коло.", { exact: true }),
    ).toBeVisible();
    await expect(edges).toHaveCount(2);
    await page.keyboard.press("Escape");
    await expect(handle).toHaveCount(0);
    await expect(d).toBeVisible();
    await expect(
      d
        .locator(".process-diagram")
        .getByRole("button", { name: "＋ Додати завдання", exact: true }),
    ).toHaveCount(0);
    // Drag the black arrow itself, with no prior selection or handle click.
    const arrow = await edges.first().evaluate((p) => {
      const q = p.getPointAtLength(p.getTotalLength() - 6),
        m = p.getScreenCTM();
      return { x: q.x * m.a + q.y * m.c + m.e, y: q.x * m.b + q.y * m.d + m.f };
    });
    await page.mouse.move(arrow.x, arrow.y);
    await page.mouse.down();
    await expect(handle).toBeVisible();
    const target = await nodes.last().boundingBox();
    await page.mouse.move(
      target.x + target.width / 2,
      target.y + target.height / 2,
      { steps: 12 },
    );
    await page.mouse.up();
    await expect(handle).toHaveCount(0);
    await d.getByRole("button", { name: "Назад", exact: true }).click();
    await d.getByLabel("Залежності: Third").click();
    await expect(
      d.getByRole("checkbox", { name: "1.1 Перевірити" }),
    ).toBeChecked();
    await expect(d.getByRole("checkbox", { name: "1.2 Second" })).toBeChecked();
    await page.keyboard.press("Escape");
    await d
      .getByRole("button", { name: "Зберегти як чернетку", exact: true })
      .click();
    await expect
      .poll(() => calls.some((c) => c.args.p_action === "process_create"))
      .toBe(true);
    const saved = calls.find((c) => c.args.p_action === "process_create").args
      .p_args.definition;
    expect(saved.stages[0].tasks[1].depends_on).toEqual([]);
    expect(saved.stages[0].tasks[2].depends_on).toEqual([
      saved.stages[0].tasks[1].key,
      saved.stages[0].tasks[0].key,
    ]);
    await d.getByRole("button", { name: "Далі →" }).click();
    await page.screenshot({
      path: `tmp/tasks-admin.local/rewire-${width}.png`,
      fullPage: true,
    });
  });

// Safari 18 sends the click that ends a drag to the common ancestor of the press and the release, not to the handle
// that captured the pointer. Chromium is made to do the same here: that click must not cancel the selection, so the
// next Escape only leaves the change mode and the wizard stays open (owner report 2026-11-30).
test("diagram: the click that ends a handle drag (Safari click target) keeps the selection; Escape keeps the wizard", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await setup(page);
  await openProcesses(page);
  await createWizard(page, "Safari");
  const d = page.getByRole("dialog");
  await d.getByRole("button", { name: "Назад", exact: true }).click();
  for (const [number, name] of [
    ["1.2", "Second"],
    ["1.3", "Third"],
  ]) {
    await d.getByRole("button", { name: "＋ Додати завдання", exact: true }).click();
    await d.getByLabel(`Назва завдання ${number}`).fill(name);
  }
  await d.getByRole("button", { name: "Далі →" }).click();
  await d.getByRole("button", { name: "Вмістити", exact: true }).click();
  const edges = d.locator(".process-connector-hit"),
    nodes = d.locator(".process-graph-node"),
    handle = d.getByRole("button", { name: "Змінити наступне завдання", exact: true });
  await expect(edges).toHaveCount(2);
  await edges.last().focus();
  await page.keyboard.press("Enter");
  await expect(handle).toBeVisible();
  // one trusted click inside the diagram is redirected to the canvas, as Safari 18 does
  await page.evaluate(() => {
    window.__retargeted = false;
    window.addEventListener(
      "click",
      function retarget(e) {
        const canvas = e.target instanceof Element && e.target.closest(".process-graph-canvas");
        if (!e.isTrusted || !canvas) return;
        window.removeEventListener("click", retarget, true);
        e.stopImmediatePropagation();
        window.__retargeted = true;
        canvas.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      },
      true,
    );
  });
  await handle.evaluate((h) => h.scrollIntoView({ block: "center" }));
  const a = await handle.boundingBox(),
    b = await nodes.first().boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
  expect(await page.evaluate(() => window.__retargeted)).toBe(true);
  await expect(d.getByText("Залежності не можуть утворювати коло.", { exact: true })).toBeVisible();
  await expect(handle).toBeVisible(); // the edge stays selected for another try
  await page.keyboard.press("Escape");
  await expect(handle).toHaveCount(0);
  await expect(d).toBeVisible();
  await expect(d.getByRole("button", { name: "Зберегти як чернетку", exact: true })).toBeVisible();
});

test("large saved diagram remains readable and supports zoom pan and keyboard cancellation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const definition = {
    ...structuredClone(sample),
    stages: [
      {
        key: "large-stage",
        name: "Large graph",
        tasks: Array.from({ length: 40 }, (_, i) => ({
          key: `task-${i}`,
          title: `Task ${i + 1} with a long descriptive title`,
          responsible_role: "owner",
          duration_minutes: 30,
          depends_on: i === 0 ? [] : [`task-${Math.floor((i - 1) / 3)}`],
        })),
      },
    ],
  };
  await setup(page, { diagramDoc: definition });
  await openProcesses(page);
  // Row actions «⋯» menu (Редагувати / Дублювати / Архівувати) is a TasksDropdownMenu.
  await page.locator(".process-summary").getByRole("button", { name: /^Дії: / }).click();
  await page.getByRole("menuitem", { name: "Редагувати", exact: true }).click();
  const d = page.getByRole("dialog");
  await d.getByRole("button", { name: /3 Діаграма процесу/ }).click();
  await expect(d.locator(".process-graph-node")).toHaveCount(40);
  await d.getByRole("button", { name: "Вмістити", exact: true }).click();
  await shot(page, "large-diagram-fit");
  await d
    .getByRole("button", { name: "Автовирівнювання", exact: true })
    .click();
  await expect(d.locator(".process-graph-tools output")).toHaveText("100%");
  const scroller = d.locator(".process-graph-scroll");
  await d.getByRole("button", { name: "Переміщення", exact: true }).click();
  const box = await scroller.boundingBox();
  await page.mouse.move(box.x + 600, box.y + 120);
  await page.mouse.down();
  await page.mouse.move(box.x + 100, box.y + 120, { steps: 10 });
  await page.mouse.up();
  expect(await scroller.evaluate((e) => e.scrollLeft)).toBeGreaterThan(0);
  await d.getByRole("button", { name: "Вибір", exact: true }).click();
  await d.getByRole("button", { name: "Вмістити", exact: true }).click();
  const edges = d.locator(".process-connector-hit");
  await edges.first().focus();
  await page.keyboard.press("Enter");
  const handle = d.getByRole("button", {
    name: "Змінити наступне завдання",
    exact: true,
  });
  await handle.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(handle).toHaveCount(0);
  await expect(edges).toHaveCount(39);
  await edges.first().focus();
  await page.keyboard.press("Enter");
  await d.locator(".process-terminal.start").click();
  await expect(handle).toHaveCount(0);
  await expect(d).toBeVisible();
});

for (const width of [375, 1440])
  test(`create dependency from selected task ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1100 });
    const calls = await setup(page);
    await openProcesses(page);
    await createWizard(page, "New connection");
    const d = page.getByRole("dialog");
    await d.getByRole("button", { name: "Назад", exact: true }).click();
    await d
      .getByRole("button", { name: "＋ Додати завдання", exact: true })
      .click();
    await d.getByLabel("Назва завдання 1.2").fill("Target");
    await d.getByLabel("Залежності: Target").click();
    await d.getByRole("checkbox", { name: "1.1 Перевірити" }).uncheck();
    await page.keyboard.press("Escape");
    await d.getByRole("button", { name: "Далі →" }).click();
    await d.getByRole("button", { name: "Вмістити", exact: true }).click();
    const nodes = d.locator(".process-graph-node");
    await nodes.first().click();
    const port = d.getByRole("button", {
      name: "Додати залежність",
      exact: true,
    });
    await expect(port).toBeVisible();
    const a = await port.boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    const b = await nodes.last().boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
    await expect(d.locator(".process-draft-connector")).toHaveCount(1);
    await page.mouse.up();
    await expect(d.locator(".process-connector-hit")).toHaveCount(1);
    await d.getByRole("button", { name: "Назад", exact: true }).click();
    await d.getByLabel("Залежності: Target").click();
    await expect(
      d.getByRole("checkbox", { name: "1.1 Перевірити" }),
    ).toBeChecked();
    await page.keyboard.press("Escape");
    await d
      .getByRole("button", { name: "Зберегти як чернетку", exact: true })
      .click();
    await expect
      .poll(() => calls.some((c) => c.args.p_action === "process_create"))
      .toBe(true);
    await d.getByRole("button", { name: "Далі →" }).click();
    await d
      .getByRole("button", { name: "Скасувати зміну зв’язку", exact: true })
      .click();
    await expect(d.locator(".process-connector-hit")).toHaveCount(0);
    await d
      .getByRole("button", { name: "Скасувати зміну зв’язку", exact: true })
      .click();
    await expect(d.locator(".process-connector-hit")).toHaveCount(1);
    await expect(
      d.getByRole("button", { name: "Скасувати зміну зв’язку", exact: true }),
    ).toBeDisabled();
  });

test("saved process stage headers and collapse controls stay in their own areas", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await setup(page);
  await openProcesses(page);
  // Row actions «⋯» menu (Редагувати / Дублювати / Архівувати) is a TasksDropdownMenu.
  await page.locator(".process-summary").getByRole("button", { name: /^Дії: / }).click();
  await page.getByRole("menuitem", { name: "Редагувати", exact: true }).click();
  const d = page.getByRole("dialog");
  await d.getByRole("button", { name: /3 Діаграма процесу/ }).click();
  await expect(d.locator(".process-graph-band")).toHaveCount(
    sample.stages.length,
  );
  for (const band of await d.locator(".process-graph-band").all()) {
    await expect(band.locator(".process-band-heading strong")).toHaveCount(1);
    await expect(band.getByRole("button")).toHaveCount(1);
    const delta = await band.evaluate((e) => {
      const h = e
          .querySelector(".process-band-heading strong")
          .getBoundingClientRect(),
        b = e.querySelector("button").getBoundingClientRect();
      return Math.abs(h.y + h.height / 2 - b.y - b.height / 2);
    });
    expect(delta).toBeLessThan(2);
  }
  await shot(page, "separate-stage-headers");
});

test("dependency undo is one step per click and preserves task edits", async ({
  page,
}) => {
  const calls = await setup(page);
  await openProcesses(page);
  await createWizard(page, "Undo edges");
  const d = page.getByRole("dialog");
  await d.getByRole("button", { name: "Назад", exact: true }).click();
  for (const [number, name] of [
    ["1.2", "Second"],
    ["1.3", "Third"],
  ]) {
    await d
      .getByRole("button", { name: "＋ Додати завдання", exact: true })
      .click();
    await d.getByLabel(`Назва завдання ${number}`).fill(name);
  }
  await d.getByRole("button", { name: "Далі →" }).click();
  const undo = d.getByRole("button", {
      name: "Скасувати зміну зв’язку",
      exact: true,
    }),
    edges = d.locator(".process-connector-hit");
  await expect(undo).toBeDisabled();
  await edges.first().focus();
  await page.keyboard.press("Enter");
  await d
    .getByRole("combobox", { name: "Наступне завдання", exact: true })
    .selectOption({ label: "1.3 Third" });
  await d.getByRole("button", { name: "Застосувати", exact: true }).click();
  await edges.first().focus();
  await page.keyboard.press("Enter");
  await d
    .getByRole("button", { name: "Видалити зв’язок", exact: true })
    .click();
  await expect(edges).toHaveCount(1);
  await d.getByRole("button", { name: "Назад", exact: true }).click();
  await d.getByLabel("Назва завдання 1.2").fill("Keep this title");
  await d.getByRole("button", { name: "Далі →" }).click();
  await undo.click();
  await expect(edges).toHaveCount(2);
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(undo).toBeDisabled();
  await expect(edges).toHaveCount(2);
  await d.getByRole("button", { name: "Назад", exact: true }).click();
  await expect(d.getByLabel("Назва завдання 1.2")).toHaveValue(
    "Keep this title",
  );
  await d.getByLabel("Залежності: Third").click();
  await expect(
    d.getByRole("checkbox", { name: "1.1 Перевірити" }),
  ).not.toBeChecked();
  await expect(
    d.getByRole("checkbox", { name: "1.2 Keep this title" }),
  ).toBeChecked();
  await page.keyboard.press("Escape");
  await d
    .getByRole("button", { name: "Зберегти як чернетку", exact: true })
    .click();
  await expect
    .poll(() => calls.some((c) => c.args.p_action === "process_create"))
    .toBe(true);
  const tasks = calls.find((c) => c.args.p_action === "process_create").args
    .p_args.definition.stages[0].tasks;
  expect(tasks[1].depends_on).toEqual([tasks[0].key]);
  expect(tasks[2].depends_on).toEqual([tasks[1].key]);
});

test("Processes is a permission-gated top-level view independent of Admin", async ({
  page,
}) => {
  await setup(page);
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Розділи роботи" });
  // Stage 4 (РБ-048 / У-042): Активний спринт, Планування завдань, Періодичні завдання, Процеси (Кошик: account menu)
  await expect(nav.getByRole("button")).toHaveText([
    "Активний спринт",
    "Планування завдань",
    "Періодичні завдання",
    "Процеси",
  ]);
  // Admin moved to the header (РБ-002); Reports/Schedule hidden (У-006)
  await expect(
    page.getByRole("button", { name: "Звіти", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Графік", exact: true }),
  ).toHaveCount(0);
  await nav.getByRole("button", { name: "Процеси", exact: true }).click();
  await expect(page.locator(".process-workspace")).toBeVisible();
  await expect(
    nav.getByRole("button", { name: "Процеси", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  // The admin panel entry lives in the account menu and is marked aria-current while that screen is open.
  await page.getByRole("button", { name: "Обліковий запис", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Адмін панель", exact: true }),
  ).not.toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Адмін панель", exact: true }).click();
  await page.getByRole("button", { name: "Обліковий запис", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Адмін панель", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("Escape");
  await expect(
    page
      .getByRole("navigation", { name: "Адміністрування" })
      .getByRole("button"),
  ).toHaveText(["Працівники", "Структура", "Доступи", "Довідники"]);
});
for (const width of [375, 768, 1440])
  test(`shared modal close keyboard locale and layout ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Процеси", exact: true }).click();
    const open = () =>
      page
        .getByRole("button", { name: "Створити процес", exact: true })
        .click();
    await open();
    let d = page.getByRole("dialog"),
      x = d.locator(".tk-modal-close");
    await expect(x).toHaveCount(1);
    await expect(x).toHaveAccessibleName("Закрити");
    const box = await x.boundingBox(),
      title = await d
        .getByRole("heading", { name: "Створити процес", exact: true })
        .boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(title.y);
    await x.focus();
    await expect(x).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(d).toHaveCount(0);
    await open();
    await d.locator(".tk-modal-close").focus();
    await page.keyboard.press("Space");
    await expect(d).toHaveCount(0);
    await open();
    await page.keyboard.press("Escape");
    await expect(d).toHaveCount(0);
    await open();
    // Modals no longer repeat the language switcher; the header control drives the locale.
    await expect(d.getByLabel("Мова", { exact: true })).toHaveCount(0);
    await page
      .locator(".work-header .tk-language select")
      .selectOption("pl", { force: true });
    await expect(d.locator(".tk-modal-close")).toHaveAccessibleName("Zamknij");
    await d.locator(".tk-modal-close").click();
    await expect(d).toHaveCount(0);
  });

test("Processes read access does not require or fetch Admin directory", async ({
  page,
}) => {
  const calls = await setup(page, { admin: false, processRead: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Процеси", exact: true }).click();
  await expect(page.locator(".process-summary")).toHaveCount(1);
  await page.getByRole("button", { name: "Переглянути", exact: true }).click();
  await expect(
    page.getByRole("dialog").locator(".process-operational-stage"),
  ).toHaveCount(7);
  await expect(
    page.getByRole("button", { name: "Адмін панель", exact: true }),
  ).toHaveCount(0);
  expect(calls.some((c) => c.name === "tasks_admin_directory")).toBe(false);
});

// Safari drew the keyboard focus ring on the dialog's × after opening it with the mouse, and on the process table
// after closing it (owner report 2026-11-30): no ring after a pointer press, a key brings it back.
test("focus ring: none after opening and closing a dialog with the mouse; a key shows it again", async ({ page }) => {
  await setup(page, { admin: false, processRead: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Процеси", exact: true }).click();
  await page.getByRole("button", { name: "Переглянути", exact: true }).click();
  const d = page.getByRole("dialog");
  await expect(d.locator(".tk-modal-close")).toBeFocused();
  const active = () =>
    page.evaluate(() => ({
      modality: document.documentElement.dataset.inputModality,
      visible: document.activeElement.matches(":focus-visible"),
      outline: getComputedStyle(document.activeElement).outlineStyle,
    }));
  expect(await active()).toMatchObject({ modality: "pointer", outline: "none" });
  await page.keyboard.press("Tab");
  expect(await active()).toEqual({ modality: "keyboard", visible: true, outline: "solid" });
  // Safari keeps :focus-visible on a script-moved focus after a pointer press; Chromium does not. A synthetic press
  // switches only our modality, so the element still matches :focus-visible here, as in Safari: no ring.
  await page.evaluate(() => document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  expect(await active()).toEqual({ modality: "pointer", visible: true, outline: "none" });
  await d.locator(".tk-modal-close").click();
  await expect(d).toHaveCount(0);
  expect((await active()).outline).toBe("none");
  // text fields keep their focus look after a pointer press (it shows where typing goes): same as after a key
  const search = page.getByLabel("Пошук за назвою та описом");
  await search.click();
  const look = () =>
    search.evaluate((e) => {
      const s = getComputedStyle(e);
      return [document.documentElement.dataset.inputModality, s.outlineStyle, s.outlineColor, s.boxShadow, s.borderColor];
    });
  const [pointerModality, ...afterPointer] = await look();
  await page.evaluate(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "a" })));
  const [keyboardModality, ...afterKey] = await look();
  expect([pointerModality, keyboardModality]).toEqual(["pointer", "keyboard"]);
  expect(afterPointer).toEqual(afterKey);
});

for (const width of [375, 768, 1440])
  test(`top-level Processes table stays readable ${width}`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 1000 });
    await setup(page);
    await page.route("**/rest/v1/rpc/tasks_processes", (route) =>
      route.fulfill({
        json: {
          templates: [{ id: 1, name: sample.name }],
          versions: [
            {
              id: 1,
              template_id: 1,
              number: 1,
              status: "draft",
              updated_at: "2026-10-26T12:00:00Z",
              definition: {
                ...sample,
                goal: "Перевірка процесу та підготовка нового меню",
              },
            },
          ],
          instances: [],
          roles: ["owner", "manager"],
          positions: ["Керівник", "Кухар"],
        },
      }),
    );
    await page.getByRole("button", { name: "Процеси", exact: true }).click();
    const table = page.locator("table.process-list");
    await expect(table.locator("tbody tr")).toHaveCount(1);
    const metrics = await table.evaluate((t) => ({
      font: getComputedStyle(t).fontSize,
      layout: getComputedStyle(t).tableLayout,
      headers: [...t.querySelectorAll("th")].map((h) => ({
        whiteSpace: getComputedStyle(h).whiteSpace,
        height: h.getBoundingClientRect().height,
      })),
      cells: [...t.querySelectorAll("td")].map(
        (c) => getComputedStyle(c).overflowWrap,
      ),
      rowHeight: t.querySelector("tbody tr").getBoundingClientRect().height,
      pageWidth: document.documentElement.scrollWidth,
      viewport: innerWidth,
      scrollable: t.parentElement.scrollWidth > t.parentElement.clientWidth,
    }));
    expect(metrics.font).toBe("13px");
    expect(metrics.layout).toBe("auto");
    expect(
      metrics.headers.every((h) => h.whiteSpace === "nowrap" && h.height < 65),
    ).toBe(true);
    expect(metrics.cells.every((w) => w === "normal")).toBe(true);
    expect(metrics.rowHeight).toBeLessThan(150);
    expect(metrics.pageWidth).toBeLessThanOrEqual(metrics.viewport);
    if (width < 1100) expect(metrics.scrollable).toBe(true);
    else expect(metrics.scrollable).toBe(false);
    await page.screenshot({
      path: info.outputPath("processes-table.png"),
      fullPage: true,
    });
    await page.getByRole("button", { name: "Картки", exact: true }).click();
    await expect(page.locator(".process-grid-view")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });

// Card view (owner request 2026-11-30 «make better design for cards»): real cards with a status, chips, the goal
// (two lines), labelled facts and the actions at the bottom, lined up across a row; nothing overflows.
for (const width of [375, 768, 1440])
  test(`process cards: labelled facts, status, goal and aligned actions ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await setup(page);
    const version = (id, status, definition) => ({
      id,
      template_id: id,
      number: 1,
      status,
      updated_at: "2026-10-26T12:00:00Z",
      definition: { ...sample, ...definition },
    });
    await page.route("**/rest/v1/rpc/tasks_processes", (route) =>
      route.fulfill({
        json: {
          templates: [
            { id: 1, name: "Введення нового меню" },
            { id: 2, name: "Новий процес" },
            { id: 3, name: "Щотижнева інвентаризація" },
          ],
          versions: [
            version(1, "draft", {
              goal: "Підготовка, запуск і контроль нового меню. ".repeat(6),
            }),
            version(2, "published", { goal: "", description: "" }),
            version(3, "published", { goal: "Порахувати залишки", launch_type: "automatic" }),
          ],
          instances: [
            {
              id: 9,
              name: "Меню осінь",
              version_id: 2,
              owner_employee_id: 1,
              starts_on: "2026-10-01",
              deadline: "2099-12-31",
              created_at: "2026-10-01T08:00:00Z",
              tasks: [
                { id: 1, status: "completed" },
                { id: 2, status: "planned" },
                { id: 3, status: "planned" },
                { id: 4, status: "planned" },
              ],
            },
          ],
          roles: ["owner", "manager"],
          positions: ["Керівник", "Кухар"],
        },
      }),
    );
    await page.getByRole("button", { name: "Процеси", exact: true }).click();
    await page.getByRole("button", { name: "Картки", exact: true }).click();
    const grid = page.locator(".process-grid-view"),
      cards = grid.locator(".process-card");
    await expect(cards).toHaveCount(3);
    await expect(grid.locator("table")).toHaveCount(0);
    const card = (name) => cards.filter({ has: page.getByRole("heading", { name, exact: true }) });
    const facts = (c) =>
      c.locator(".process-card-facts > div").evaluateAll((ds) =>
        ds.map((d) => [d.querySelector("dt").textContent, d.querySelector("dd").textContent]),
      );
    // every value has a label (the old cards showed bare «7», «32» and dates)
    const draft = card("Введення нового меню");
    await expect(draft.locator(".process-card-head .process-badge")).toHaveText("Чернетка");
    await expect(draft.locator(".process-card-chips")).toContainText("▷ Вручну");
    const draftFacts = await facts(draft);
    expect(draftFacts.map(([label]) => label)).toEqual(["Відповідальний", "Етапи", "Завдання", "Оновлено"]);
    expect(draftFacts.slice(1)).toEqual([["Етапи", "7"], ["Завдання", "32"], ["Оновлено", "26.10.2026"]]);
    await expect(card("Новий процес").locator(".process-card-goal")).toHaveText("Без опису");
    await expect(card("Новий процес").locator(".process-card-head .process-badge")).toHaveText("Активний");
    await expect(card("Щотижнева інвентаризація").locator(".process-card-chips")).toContainText("⚙ Автоматично");
    await expect(card("Новий процес").getByRole("button", { name: "Запустити" })).toBeEnabled();
    // the long goal is cut to two lines; cards in one row have the same height and their actions line up
    const m = await cards.evaluateAll((cs) =>
      cs.map((c) => {
        const r = c.getBoundingClientRect(),
          goal = c.querySelector(".process-card-goal"),
          [view, start] = c.querySelectorAll(".process-card-foot .tk-btn");
        return {
          top: Math.round(r.top),
          left: Math.round(r.left),
          right: Math.round(r.right),
          height: Math.round(r.height),
          foot: Math.round(c.querySelector(".process-card-foot").getBoundingClientRect().top),
          goalLines: goal.clientHeight / parseFloat(getComputedStyle(goal).lineHeight),
          clamped: goal.scrollHeight > goal.clientHeight + 1,
          buttons: [view.getBoundingClientRect().width, start.getBoundingClientRect().width],
          // App.css paints every <header> as the old dark top bar: the card head must stay plain
          head: getComputedStyle(c.querySelector(".process-card-head")).backgroundColor,
          title: getComputedStyle(c.querySelector("h4")).color,
        };
      }),
    );
    expect(m[0].goalLines).toBeLessThanOrEqual(2.05);
    expect(m[0].clamped).toBe(true);
    const rows = Map.groupBy(m, (c) => c.top);
    for (const row of rows.values()) {
      expect(new Set(row.map((c) => c.height)).size).toBe(1);
      expect(new Set(row.map((c) => c.foot)).size).toBe(1);
    }
    if (width === 375) expect(rows.size).toBe(3); // one column on a phone
    if (width === 1440) expect(rows.size).toBe(1);
    for (const c of m) {
      expect(Math.abs(c.buttons[0] - c.buttons[1])).toBeLessThan(2); // «Переглянути» and «Запустити» share the width
      expect(c.right).toBeLessThanOrEqual(width);
      expect([c.head, c.title]).toEqual(["rgba(0, 0, 0, 0)", "rgb(15, 23, 42)"]);
    }
    expect(await layoutIssues(page)).toEqual([]);
    // an active process: progress with its percentage, start date and deadline
    await page
      .getByRole("navigation", { name: "Перегляд процесів" })
      .getByRole("button", { name: /^Активні процеси/ })
      .click();
    const active = grid.locator(".process-card");
    await expect(active).toHaveCount(1);
    await expect(active.locator(".process-card-head .process-badge")).toHaveText("Виконується");
    await expect(active.locator(".process-card-progress")).toContainText("25%");
    await expect(active.locator("progress")).toHaveAttribute("value", "25");
    expect((await facts(active)).slice(1)).toEqual([
      ["Дата початку", "01.10.2026"],
      ["Дедлайн", "31.12.2099"],
    ]);
    await expect(active.getByRole("button", { name: "Відкрити", exact: true })).toBeVisible();
    expect(await layoutIssues(page)).toEqual([]);
  });

for (const width of [375, 768, 1440])
  // Stage 4 (РБ-043): this smoke walks the paged «Завдання» list (row ranges, «Наступна сторінка», tasks_list queries); the
  // planning page shows whole sprint groups and filters in the browser — covered by tests/browser/stage4.spec.js.
  test.skip(`PR14 tasks list and global text settings ${width}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    await setup(page);
    const requests = [],
      rows = Array.from({ length: 13 }, (_, n) => ({
        id: n + 1,
        title: `Smoke Task ${String(n + 1).padStart(2, "0")}`,
        status: n === 1 ? "completed" : "planned",
        priority: n % 2 ? "high" : "low",
        assignee: { id: 1, name: "Іван" },
        category: { id: 1, name: "Операційні" },
        deadline_at: "2026-10-30T23:00:00Z",
        overdue: n === 0,
        tree_parent_id: null,
        depth: 0,
        match: true,
        progress: n === 0 ? { done: 1, total: 2, percent: 50 } : null,
        checklist: [],
      })),
      child = {
        id: 101,
        title: "Child real subtask",
        status: "planned",
        priority: "low",
        assignee: { id: 1, name: "Іван" },
        category: null,
        deadline_at: null,
        overdue: false,
        tree_parent_id: 1,
        depth: 1,
        match: true,
        progress: null,
        checklist: [],
      };
    await page.route("**/rest/v1/rpc/tasks_list", async (r) => {
      const q = r.request().postDataJSON().p_query;
      requests.push(q);
      let roots = rows.filter(
        (t) =>
          (!q.search || t.title.includes(q.search)) &&
          (!q.priority || t.priority === q.priority) &&
          (!q.priorities?.length || q.priorities.includes(t.priority)),
      );
      const counts = {
        all: roots.length,
        active: roots.filter((t) => t.status !== "completed").length,
        completed: roots.filter((t) => t.status === "completed").length,
        overdue: roots.filter((t) => t.overdue).length,
      };
      // РБ-017 contract (202611190001): closed rows only with show_closed; tab is "active" or "overdue".
      roots = roots.filter((t) =>
        "show_closed" in q
          ? (q.show_closed || t.status !== "completed") &&
            (q.tab !== "overdue" || t.overdue)
          : q.tab === "completed"
            ? t.status === "completed"
            : q.tab === "overdue"
              ? t.overdue
              : q.tab === "active"
                ? t.status !== "completed"
                : true,
      );
      const size = q.page_size || 10,
        page = roots.slice((q.page - 1) * size, q.page * size),
        items = page.flatMap((t) => (t.id === 1 ? [t, child] : [t]));
      await r.fulfill({
        json: {
          items,
          total: roots.length,
          page: q.page,
          page_size: size,
          counts,
          views: { my: 12, team: 0, relevant: 12, all: 12 },
          show_closed: q.show_closed ?? null,
          team_available: false,
          assignees: [{ id: 1, name: "Іван" }],
        },
      });
    });
    const nav = page.getByRole("navigation", { name: "Розділи роботи" });
    await expect(nav).toBeVisible();
    const names = await nav.getByRole("button").allTextContents();
    expect(names).toEqual(["Активний спринт", "Планування завдань", "Періодичні завдання", "Процеси"]); // Stage 4 (РБ-048)
    await nav.getByRole("button", { name: "Планування завдань", exact: true }).click();
    // Default view «Мої завдання» (D-46, working-tree change of 2026-11-14; previously «Всі завдання», D-33).
    await expect(
      page.getByRole("heading", { name: "Мої завдання" }),
    ).toBeVisible();
    await expect
      .poll(() => requests.at(-1))
      .toMatchObject({ view: "my", page_size: 10, show_closed: false });
    await expect(page.locator(".task-tree th")).toHaveCount(9);
    await expect(page.getByText("Показано рядки 1–10 з 12")).toBeVisible();
    await expect(page.getByText("1/2", { exact: true })).toBeVisible();
    await expect(page.getByText("Child real subtask")).toHaveCount(0);
    await page.getByLabel("Розгорнути: Smoke Task 01", { exact: true }).click();
    await expect(
      page.getByText("Child real subtask", { exact: true }),
    ).toBeVisible();
    await page.getByLabel("Вибрати сторінку", { exact: true }).check();
    expect(await page.locator(".task-tree input:checked").count()).toBe(12);
    await page.getByLabel("Згорнути: Smoke Task 01", { exact: true }).click();
    await expect(page.getByText("Child real subtask")).toHaveCount(0);
    await page.getByLabel("Наступна сторінка", { exact: true }).click();
    await expect(page.getByText("Показано рядки 11–12 з 12")).toBeVisible();
    // РБ-017 / П-1: no «Завершені» view; «Показати закриті» adds the closed task to the same list.
    await expect(page.getByRole("button", { name: /^Завершені/ })).toHaveCount(0);
    await page.getByLabel("Показати закриті", { exact: true }).check();
    await expect(page.getByRole("button", { name: /Активні та закриті 13/ })).toBeVisible();
    await expect(page.getByText("Показано рядки 1–10 з 13")).toBeVisible();
    await page.getByPlaceholder("Пошук завдань...").fill("13");
    await expect(page.getByText("Показано рядки 1–1 з 1")).toBeVisible();
    await page.getByPlaceholder("Пошук завдань...").fill("");
    await page.getByRole("button", { name: "Фільтри", exact: true }).click();
    await page
      .locator(".task-list-filters")
      .getByRole("button", { name: "Пріоритет", exact: true })
      .click();
    await page.getByLabel("Високий", { exact: true }).check();
    await page.keyboard.press("Escape");
    await expect(page.getByText("Показано рядки 1–6 з 6")).toBeVisible();
    await page
      .getByLabel("Сортування", { exact: true })
      .selectOption("priority");
    await expect.poll(() => requests.at(-1)?.sort).toBe("priority");
    await expect(page.getByText("Пріоритет: Високий")).toBeVisible();
    await page
      .locator(".task-list-filters")
      .getByRole("button", { name: "Скинути фільтри" })
      .click();
    await expect(page.getByText("Пріоритет: Високий")).toHaveCount(0);
    const heading = page.getByRole("heading", { name: "Мої завдання" }),
      original = await heading.evaluate((e) =>
        parseFloat(getComputedStyle(e).fontSize),
      );
    // Personal settings live in the account menu (the header shows each destination once).
    await page.getByRole("button", { name: "Обліковий запис", exact: true }).click();
    const gear = page.getByRole("button", {
      name: "Налаштування",
      exact: true,
    });
    await gear.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("radio")).toHaveCount(4);
    await expect(
      dialog.getByRole("radio", { name: "Звичайний", exact: true }),
    ).toBeChecked();
    await dialog
      .getByRole("radio", { name: "Дуже великий", exact: true })
      .check();
    expect(
      await heading.evaluate((e) => parseFloat(getComputedStyle(e).fontSize)),
    ).toBeCloseTo(original * 1.2, 1);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await page.screenshot({
      path: testInfo.outputPath("layout-debug.png"),
      fullPage: true,
    });
    const overflow = await page.evaluate(() =>
      [...document.querySelectorAll("body *")]
        .filter(
          (e) =>
            e.getBoundingClientRect().right > innerWidth + 1 &&
            !e.closest(".task-list-scroll"),
        )
        .map((e) => [e.tagName, e.className, e.getBoundingClientRect().right]),
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      JSON.stringify(overflow),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath("tasks-xlarge.png"),
      fullPage: true,
    });
    await page.reload();
    await page.getByRole("button", { name: "Обліковий запис", exact: true }).click();
    await page
      .getByRole("button", { name: "Налаштування", exact: true })
      .click();
    await expect(
      page.getByRole("radio", { name: "Дуже великий", exact: true }),
    ).toBeChecked();
    await expect(
      page.getByRole("dialog").getByLabel("Мова", { exact: true }),
    ).toHaveCount(0);
    await page
      .locator(".work-header .tk-language select")
      .selectOption("pl", { force: true });
    await expect(
      page.getByRole("radio", { name: "Bardzo duży", exact: true }),
    ).toBeChecked();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Zamknij", exact: true })
      .first()
      .click();
    await page
      .getByRole("navigation", { name: "Sekcje pracy" })
      .getByRole("button", { name: "Zadania", exact: true })
      .click();
    // Default view «Мої завдання» = «Moje zadania» (D-46).
    await expect(
      page.getByRole("heading", { name: "Moje zadania" }),
    ).toBeVisible();
    await expect(page.getByPlaceholder("Szukaj zadań...")).toBeVisible();
  });

test("PR14 employee position is editable separately from system role and launch filters positions", async ({
  page,
}) => {
  const calls = await setup(page);
  await page.getByRole("button", { name: "Обліковий запис", exact: true }).click();
  await page.getByRole("button", { name: "Адмін панель", exact: true }).click();
  await page
    .getByRole("row")
    .filter({ hasText: "Олена" })
    .getByRole("button", { name: "Редагувати", exact: true })
    .click();
  let d = page.getByRole("dialog");
  await d.getByLabel("Посада", { exact: true }).fill("Керівник");
  await expect(d.getByLabel("Роль у системі", { exact: true })).toHaveValue(
    "manager",
  );
  await d.getByRole("button", { name: "Зберегти", exact: true }).click();
  await expect(d).toHaveCount(0);
  expect(
    calls.find((c) => c.args.p_action === "admin_employee_save").args.p_args,
  ).toMatchObject({ position: "Керівник", role: "manager" });
  await openProcesses(page);
  await createWizard(page, "Position launch");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Створити шаблон процесу", exact: true })
    .click();
  await page
    .locator(".process-summary")
    .filter({ hasText: "Position launch" })
    .getByRole("button", { name: /Запустити/ })
    .click();
  d = page.getByRole("dialog");
  const options = d
    .getByLabel("Відповідальний за процес · Керівник")
    .locator("option");
  await expect(options).toHaveText(["Оберіть працівника", "Іван", "Олена"]);
  const saved = calls.find((c) => c.args.p_action === "process_create").args
    .p_args.definition;
  expect(saved.responsible_position).toBe("Керівник");
  expect(saved.responsible_role).toBeUndefined();
});

test("PR14 list error retry empty state and existing create dialog", async ({
  page,
}) => {
  await setup(page, { admin: false });
  let failed = true;
  // Stage 4: «Планування завдань» reads tasks_sprint_data; a failure shows the retry, an empty answer the empty sprints
  await page.route("**/rest/v1/rpc/tasks_sprint_data", (r) =>
    failed
      ? r.fulfill({ status: 500, json: { message: "Temporary failure" } })
      : r.fulfill({ json: stage4Data("tasks_sprint_data", {}, { items: [] }) }),
  );
  await page
    .getByRole("navigation", { name: "Розділи роботи" })
    .getByRole("button", { name: "Планування завдань", exact: true })
    .click();
  await expect(page.locator(".task-list-screen [role=alert]")).toBeVisible();
  failed = false;
  await page
    .locator(".task-list-screen")
    .getByRole("button", { name: "Повторити", exact: true })
    .click();
  await expect(page.locator(".sprint-section").first().getByText("Немає завдань.")).toBeVisible();
  await page
    .locator(".task-list-screen .tk-page-actions")
    .getByRole("button", { name: "Створити завдання", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(
    page
      .getByRole("dialog")
      .getByRole("heading", { name: "Створити завдання", exact: true }),
  ).toBeVisible();
});


// Process builder fixes (2026-11-22): delete a task directly in Step 2 (with confirmation, reference cleanup and a live
// stage counter), stage deletion unlocks once the stage is empty; a brand-new process shows no legacy notice.
for (const width of [375, 1440])
  test(`process builder: Step 2 task deletion cleans references and unlocks stage deletion ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const calls = await setup(page);
    await openProcesses(page);
    await createWizard(page, "Deletion");
    const d = page.getByRole("dialog");
    await expect(d.locator(".process-notice")).toHaveCount(0);
    await d.getByRole("button", { name: "Назад", exact: true }).click();
    for (const [n, title] of [["1.2", "Друге"], ["1.3", "Третє"]]) {
      await d.getByRole("button", { name: "＋ Додати завдання", exact: true }).click();
      await d.getByLabel(`Назва завдання ${n}`, { exact: true }).fill(title);
      await selectRole(d, `Посада ${n}`);
    }
    const deps = d.getByLabel("Залежності: Третє");
    await deps.click();
    await deps.locator("..").getByRole("checkbox", { name: "1.1 Перевірити" }).check();
    await deps.locator("..").getByRole("checkbox", { name: "1.2 Друге" }).check();
    await deps.click();
    const header = d.locator(".process-stage-builder > summary").first();
    const deleteStage = d.getByRole("button", { name: "Видалити етап", exact: true });
    await expect(header).toContainText("3 завдань");
    await expect(deleteStage).toBeDisabled();
    // the row action sits with the other task actions on one line
    const actionTops = await d
      .locator(".process-stage-table tbody tr")
      .nth(1)
      .locator(".process-task-actions .tk-btn")
      .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(actionTops).toHaveLength(4);
    expect(new Set(actionTops).size).toBe(1);
    // cancel keeps the task, confirm removes it
    const confirm = page.getByRole("dialog", { name: "Видалити завдання 1.2?" });
    await d.getByRole("button", { name: "Видалити завдання 1.2", exact: true }).click();
    await expect(confirm).toContainText("Друге");
    await confirm.getByRole("button", { name: "Скасувати", exact: true }).click();
    await expect(confirm).toHaveCount(0);
    await expect(header).toContainText("3 завдань");
    await d.getByRole("button", { name: "Видалити завдання 1.2", exact: true }).click();
    await confirm.getByRole("button", { name: "Видалити", exact: true }).click();
    await expect(confirm).toHaveCount(0);
    await expect(header).toContainText("2 завдань");
    await expect(d.getByLabel("Назва завдання 1.2", { exact: true })).toHaveValue("Третє");
    expect(await layoutIssues(page)).toEqual([]);
    await d.getByRole("button", { name: "Зберегти як чернетку", exact: true }).click();
    await expect
      .poll(() => calls.some((c) => c.args.p_action === "process_create"))
      .toBe(true);
    const saved = calls.find((c) => c.args.p_action === "process_create").args.p_args.definition;
    expect(saved.schema_version).toBe(3);
    expect(saved.stages[0].tasks.map((t) => t.title)).toEqual(["Перевірити", "Третє"]);
    expect(saved.stages[0].tasks[1].depends_on).toEqual([saved.stages[0].tasks[0].key]);
    // emptying the stage enables its deletion
    for (const n of ["1.2", "1.1"]) {
      await d.getByRole("button", { name: `Видалити завдання ${n}`, exact: true }).click();
      await page
        .getByRole("dialog", { name: `Видалити завдання ${n}?` })
        .getByRole("button", { name: "Видалити", exact: true })
        .click();
    }
    await expect(header).toContainText("0 завдань");
    await expect(deleteStage).toBeEnabled();
    await deleteStage.click();
    await expect(d.locator(".process-stage-builder")).toHaveCount(0);
  });

test("process builder: legacy notice only for existing old-format versions; a publish error is scoped to the wizard session", async ({
  page,
}) => {
  const calls = await setup(page);
  await openProcesses(page);
  const notice = "Ця версія використовувала попередні правила призначення";
  const message =
    "Заповніть мету, результат, відповідальних і тривалість. При запуску вкажіть назву та дедлайн.";
  // a genuinely legacy template (the fixture has no schema_version): notice and position re-selection stay
  await page.getByLabel(`Дії: ${sample.name}`).click();
  await page.getByRole("menuitem", { name: "Редагувати", exact: true }).click();
  let d = page.getByRole("dialog");
  await expect(d.locator(".process-notice")).toContainText(notice);
  await d.getByRole("button", { name: "Скасувати", exact: true }).click();
  await expect(d).toHaveCount(0);
  // the server rejects the first publish with PROCESS_REQUIRED_FIELDS
  let reject = true;
  await page.route("**/rest/v1/rpc/tasks_command", async (route) => {
    if (reject && route.request().postDataJSON().p_action === "process_publish")
      return route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({ code: "P0001", message: "PROCESS_REQUIRED_FIELDS", details: null, hint: null }),
      });
    return route.fallback();
  });
  await createWizard(page, "Validation");
  d = page.getByRole("dialog");
  await expect(d.locator(".process-notice")).toHaveCount(0);
  await d.getByRole("button", { name: "Створити шаблон процесу", exact: true }).click();
  await expect(d.getByText(message, { exact: true })).toBeVisible();
  // still shown while the user keeps working in the same session
  await d.getByRole("button", { name: "Назад", exact: true }).click();
  await expect(d.getByText(message, { exact: true })).toBeVisible();
  // closing with × clears it: not on the page, not in the next session
  await d.getByRole("button", { name: "Закрити", exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(page.getByText(message, { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Створити процес", exact: true }).click();
  await expect(page.getByRole("dialog").getByText(message, { exact: true })).toHaveCount(0);
  await expect(page.getByRole("dialog").locator(".process-notice")).toHaveCount(0);
  // Escape closes as well; the error produced there is cleared too
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await createWizard(page, "Validation 2");
  await page.getByRole("dialog").getByRole("button", { name: "Створити шаблон процесу", exact: true }).click();
  await expect(page.getByRole("dialog").getByText(message, { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(message, { exact: true })).toHaveCount(0);
  // a successful publish closes the wizard without any error
  reject = false;
  await createWizard(page, "Valid");
  await page.getByRole("dialog").getByRole("button", { name: "Створити шаблон процесу", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(message, { exact: true })).toHaveCount(0);
  expect(calls.filter((c) => c.args.p_action === "process_publish")).toHaveLength(1);
});
