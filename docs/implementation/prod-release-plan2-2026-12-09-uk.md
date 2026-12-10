# Production: реліз бази даних і backend Plan 2 + РБ-021 — звіт (2026-12-09)

Ціль: Production `ssheqxdgsmndiutthxvd` («First Zagotowki»). Еталон: TEST/UAT `meuzkduxttjcuiynsnaa` («Zagotowki - UAT»).
Інструкцію Gmail SMTP винесено в окремий документ: `docs/operations/PRODUCTION_GMAIL_SMTP_UK.md`.

## A. Підсумок

| Пункт | Значення |
|---|---|
| Production (ціль) | `ssheqxdgsmndiutthxvd`, «First Zagotowki», хост `db.ssheqxdgsmndiutthxvd.supabase.co`, PostgreSQL 17.6 |
| UAT (джерело) | `meuzkduxttjcuiynsnaa`, «Zagotowki - UAT» |
| Резервна копія | 2026-12-09 20:24:17 UTC, перевірене відновлення |
| Зміни БД на Production | 2026-12-09 21:06:37 – 21:08:40 UTC (14 кроків), журнал релізу 21:09:55 UTC |
| Edge Functions на Production | 2026-12-09 ~21:10 UTC: `tasks-maintenance` v1, `employee-access` v1 |
| Загальний результат | **База даних: УСПІШНО.** Backend: **ЧАСТКОВО** — планувальник `tasks-maintenance` (секрет + cron) і SMTP для `employee-access` ще не налаштовані (розділ I) |
| Чи відповідає Production схвальному стану UAT | **Так для бази даних**: усі 13 міграцій + конвертація застосовані в тому самому порядку, що й на UAT; 400 з 419 створених/змінених об’єктів ідентичні UAT побайтно, решта 19 — пояснені відмінності середовища (нижче) |
| Frontend | **НЕ розгортався** (live UI — старий `main` 9ded213) |

Застосовано в порядку UAT (006/007 перед 005, як на TEST):
`202611190001 → 002 → 003 → 004 → 006 → 007 → конвертація legacy-повторення → 005 → 008 → 202611210001 → 210002 → 210003 → 202611280001 → 202611290001`.

Обидва рішення власника (2026-12-09, у цій сесії): **«Apply now»** для `202611210001` (РБ-028) і **«Convert + apply 005 now»** для повторюваних задач.

Навмисні відмінності Production від UAT (середовище, не реліз):
1. Default privileges Production автоматично дають `service_role` права на нові таблиці / послідовності / функції в `public` (на UAT — ні). Тому 17 нових об’єктів на Production мають додатковий грант `service_role` (серверна роль; `anon` / `authenticated` не отримали нічого).
2. `public.complete_production_plan` мав інше тіло на Production ще до релізу (PROD-патч); зміна «owner = administrator» застосована поверх нього.
3. `public.auth_invite_command` існує лише на Production (`upgrades/production/08`); отримав той самий захист P-6.
4. Право `owner:orders.delete` — бо на Production адміністратор має `orders.delete` (PROD-реліз `orders_delete_v1`).
5. Матриця дозволів Production (`upgrades/production/06, 10, 11`) фільтрує `tasks.*` для ролей, крім administrator / manager (виняток — `tasks.access` для owner, director, expert, specialist). Тому нові права `tasks.comments.moderate` і `tasks.delete.any` **фактично діють лише для administrator**; рядки для director і owner записані, але відфільтровані `has_permission`. Акаунтів із роллю owner на Production немає.

## B. Міграції

Production не має `supabase_migrations.schema_migrations` (D-55); його історія — журнал `app_private.production_module_releases` + докази схеми (`supabase/upgrades/prod/prod_migration_history.sql`, H4). Записи історії CLI **не** створювались і не підроблялись. Новий рядок журналу: `work_plan2_v1` (файли + SHA-256, порядок, резервна копія, конвертація).

| Міграція | Файл | UAT | Production до | Production після | Результат |
|---|---|---|---|---|---|
| 202609220001…202609300001 (5) | base, auth, auth_production, employee_pin, employee_archive | застосовано | замінено legacy-шляхом `upgrades/production/01–03` | без змін | **не запускалось** (PROD: do not run) |
| 202610010001 | roles_modules | застосовано | замінено `upgrades/production/05` | без змін | не запускалось |
| 202610010002 | crafter | застосовано | заборонено на PROD | без змін | не запускалось |
| 202610010003…202610060001, 202610080001–0004, 202610090001, 202610110001, 202610130001, 202610150001 | orders, task_*, worktime, admin_processes, organization, process_*, audit, schedules | застосовано | застосовано (журнал: `orders_tasks_v1`, `organization_processes_uat_v2`, `full_uat_*`) | без змін | раніше застосовано |
| 202610030002 | orders_uat_generator | застосовано | лише UAT | без змін | виключено |
| 202610060002 | new_menu_process | застосовано | приклад-шаблон, один раз | без змін | не запускалось |
| 202610070001 | manager_email_auth | **виключено** (D-68) | замінено `upgrades/production/08` | без змін | виключено |
| 202610100001 / 0002 | order_ingest / order_location_routing | виключено (лише PROD) | застосовано | без змін | раніше застосовано |
| 202610260001 / 0002 | employee_positions / tasks_list_view | 0001 застосовано; 0002 superseded, не записано (D-74) | застосовано (`pr14_positions_tasks_v1`) | без змін | раніше застосовано |
| 202610280001 | shift_functions | застосовано (`20261121013106`) | застосовано (`shift_functions_v1`) | без змін | раніше застосовано |
| 202611110001, 202611120001, 202611120002, 202611140001 | work_hierarchy, work_finalize, attachment_name_type, attachment_storage_read | застосовано | застосовано (докази схеми) | без змін | раніше застосовано |
| 202611190001 | work_stage1 | застосовано (`20261121013325`) | не застосовано | застосовано 21:06:37 | OK, гейт до/після ✓ |
| 202611190002 | work_trash | `20261121131518` | не застосовано | 21:06:46 | OK ✓ |
| 202611190003 | work_recurring | `20261121131530` | не застосовано | 21:06:54 | OK ✓ |
| 202611190004 | work_recurring_legacy | `20261121131535` | не застосовано | 21:07:03 | OK ✓ |
| 202611190006 | employee_access | `20261121131545` | не застосовано | 21:07:10 | OK ✓ |
| 202611190007 | work_recurring_files | `20261121131550` | не застосовано | 21:07:19 | OK ✓ |
| дані | `upgrades/production/12_plan2_legacy_recurring_conversion.sql` | конвертація #2, #3 (21.11) | 1 legacy-шаблон | 21:07:38 | OK: legacy #2 → шаблон #1; задачу #68 прив’язано; створено екземпляри #69 (21.12), #70 (28.12), #71 (04.01) |
| 202611190005 | work_recurring_legacy_off | `20261121131648` | не застосовано | 21:07:55 | OK ✓ |
| 202611190008 | owner_hierarchy | `20261121131652` | не застосовано | 21:08:02 | OK ✓ (усі якорі PROD-тіл збіглися) |
| 202611210001 | plan2_remediation | `20261121182913` | не застосовано | 21:08:09 | OK ✓ |
| 202611210002 | tasks_maintenance_schedule | `20261121182925` | не застосовано | 21:08:16 | OK ✓ (cron-задачу ще не створено — розділ I) |
| 202611210003 | recurring_propagate_version | `20261121205234` | не застосовано | 21:08:23 | OK ✓ |
| 202611280001 | comment_replies | `20261128135519` | не застосовано | 21:08:30 | OK ✓ |
| 202611290001 | comment_reply_target | `20261129152400` | не застосовано | 21:08:37 | OK ✓ |
| Storage | `storage/tasks-private-policies*.sql` | застосовано (точні назви) | політики з назвами Dashboard (`… 1iuorb8_0`), **старе правило** | без змін | **не застосовано** — потрібне окреме рішення (розділ I.4) |

Спосіб застосування: тимчасовий вхід CLI `cli_login_postgres` → `SET ROLE postgres`, по одному файлу, кожен — окрема транзакція (`BEGIN…COMMIT` у файлі), `lock_timeout=8s`. Перед **кожним** записом: перевірка хоста `db.ssheqxdgsmndiutthxvd.supabase.co` і маркерів Production (журнал релізів є, історії CLI немає); відбиток каталогу Production мав дорівнювати відбитку репетиції на відновленій копії до кроку і після кроку (дозволено лише 32 відомі артефакти відновлення). Усі 14 гейтів «до» і 14 «після» — пройдено. `supabase db push`, `--include-all`, `migration repair` — не використовувались. Guard `scripts/migration-push-guard.mjs` не змінювався і не обходився (він стосується TEST).

## C. Порівняння об’єктів бази

Після релізу на Production 1 866 об’єктів у відбитку (таблиці, колонки, обмеження, індекси, тригери, функції з ACL, політики, view, права ролей).

| Категорія | Стан |
|---|---|
| Таблиці й колонки | 5 нових таблиць у `public` (`Task_comment_states`, `Task_deletion_operations`, `Task_deletion_items`, `Recurring_templates`, `Recurring_template_events`) + 6 у `app_private` + таблиці збережених попередніх визначень; нові колонки в `Tasks` (`deletion_id`, `recurring_*`) і `Employees` (`email`, `email_normalized`, `deactivated_*`); `Tasks.assigned_to_employee_id` став nullable (Backlog). Ідентично UAT |
| Функції / RPC | ідентичні UAT за тілом, SECURITY DEFINER і `search_path`; відмінності лише ACL `service_role` (A.1) і `complete_production_plan` (A.2) |
| Тригери | `task_comment_reply_link`, `tasks_recurring_files`, `recurring_template_*` — увімкнені |
| RLS | усі таблиці `public` мають RLS; нові таблиці `public` — RLS увімкнено, жодних прав для `anon` / `authenticated` |
| Гранти | 0 функцій `public`, доступних `anon`; 9 серверних RPC (`tasks_maintenance_*`, `employee_access_*`) — лише `service_role`; 0 SECURITY DEFINER без фіксованого `search_path`; функції `app_private`, доступні `authenticated`, — ті самі 3 RLS-помічники, що й до релізу та на UAT |
| Індекси, обмеження | ідентичні UAT (`Tasks_status_check` з `backlog`, `Task_files_check` з `template_id`) |
| Політики Storage | без змін; `tasks_file_select` на Production має старе правило (I.4) |
| Cron | без змін: `orders-prepared-callback`, `organization-structure-activate`; `tasks-maintenance` **ще не заплановано** (I.1) |
| Розширення | pg_cron 1.6.4, pg_net 0.20.4, supabase_vault 0.3.1 — уже були; нічого не встановлювалось |

## D. Перевірка функцій

| Функція | База даних | API | Frontend |
|---|---|---|---|
| Plan 2 / Робота (Backlog, чек-лист, коментарі, кошик, фільтри) | застосовано, ідентично UAT | RPC існують; анонімно — 401 / 42501 | нові екрани — лише після деплою frontend |
| Повторювані задачі | шаблон #1 зі старого legacy #2, 3 екземпляри, `RECURRENCE_MOVED` для старого способу | — | у live UI «Повторювати» при створенні задачі тепер дає помилку (рішення власника) |
| Обслуговування / очищення кошика | функції є, лише `service_role` | `tasks-maintenance`: GET 405, POST 503 «not configured» | — |
| Доступ працівників і дозволи | без змін для наявних акаунтів (20 працівників — значення байт-у-байт як у копії) | — | live UI: редагування працює; **створення нового працівника у live UI неможливе** (`EMAIL_REQUIRED` / `EMPLOYEE_CREATE_CANONICAL`) — рішення власника |
| РБ-021 відповіді | правило `task_can_read` | перевірено як реальні акаунти, ROLLBACK (нижче) | нитки відповідей — лише після деплою frontend |
| РБ-028 створення працівників | один канонічний шлях `admin_employee_save`, e-mail обов’язковий, менеджер — лише виробничі ролі у своїй локації | — | спостереження: о 21:10:06 UTC адміністратор #9 створив працівника #31 (роль manager, e-mail заповнено) канонічною формою — тобто з клієнта з **новим** UI (live-сайт старий; локальний `.env` вказує на Production, I.6) |

РБ-021 (вимога «будь-хто з доступом до задачі може відповісти на будь-який коментар»): реалізовано й застосовано на UAT (D-84: правило — лише `task_can_read`, без власності коментаря чи `tasks.comments.moderate`). Перевірено 11 сценаріїв на UAT (менеджер #2 і спеціаліст #9 без права модерації), на репетиції та на Production (менеджер #2 без модерації; без доступу — #19 sushi-master, #6 employee; анонім): відповідь на чужий коментар — PASS; відповідь на відповідь — та сама нитка, записано, кому відповідь — PASS; без доступу — `TASKS_DENIED`; анонім — 42501; менеджер не може редагувати / видалити чужий коментар — PASS; після видалення батьківського коментаря відповіді лишаються, батьківський позначено видаленим, його текст відсутній у всій відповіді API — PASS; відповідь прямо на видалений — `COMMENT_DELETED`. Текст «Коментар видалено» показує frontend (нова версія).

## E. Тести

**Локально (репозиторій `53f9e1c` + новий файл `12_…sql`):**
- `npm test`: 332 / 332 pass.
- `npm run lint`: без помилок.
- Збірка: `vite build --mode production` (`.env` → PROD) — OK; `npm run build:uat` з UAT URL / ключем через змінні процесу (`.env` не змінювався) — OK; лише відоме попередження >500 kB. Звичайний `npm run build:uat` зупиняє guard, бо `.env` зараз вказує на Production.
- БД (локальний PostgreSQL 18, ізольований): `test:tasks:db` — 172 перевірки PASS; access 64 PASS; organization 58 PASS; PIN 70 PASS; production-upgrade 126 PASS; audit PASS; plan-items PASS. `orders-database`, `manager-email-database`, `production-release-database` — FAIL **однаково на `main` 9ded213** (експорт `git archive`, чистий кластер) → наявна проблема тестового середовища, не пов’язана з релізом.
- Браузер (Chromium, усі виклики Supabase замокані): результат — у розділі E.1 нижче.

**Репетиція (ізольована локальна копія з резервної копії Production):** повний ланцюг у порядку UAT — OK; dry run і виконання конвертації; відтворення 36 викликів live-frontend × 5 реальних акаунтів до / після (ROLLBACK); РБ-021 — 11 / 11.

**UAT (доказ для релізу):** докази схеми H4; РБ-021 як реальні акаунти (ROLLBACK) — 2 × 11 PASS; вихідний код Edge Functions на UAT порівняно з репозиторієм (I.8).

**Production — лише читання:** H4 після релізу (усі 13 міграцій — застосовано, той самий патерн, що й на UAT); безпека S1–S9; відбитки каталогу; хеші вмісту до / після; read-only відтворення 145 read-викликів live-frontend × 5 акаунтів — статуси й форма відповідей ідентичні репетиції (відмінності лише в живих лічильниках); анонімні HTTP: 14 RPC → 401 / 42501.

**Production — у транзакції ROLLBACK:** РБ-021 — 11 / 11 PASS. Нічого не збережено (тестових задач 0, задач 64). Незворотний побічний ефект — лише кілька спожитих значень послідовностей id (`Tasks`, `Task_events`, `Task_notifications`, `task_operations`): майбутні id матимуть невеликий пропуск. Тригерів із зовнішніми викликами (pg_net, webhooks) на цих таблицях немає — перевірено.

**Не виконано (і чому):**
- Відтворення **write**-викликів live-frontend на Production (ROLLBACK): перша спроба не стартувала через помилку підстановки змінної (нічого не виконалось), повторний запуск заблокувала перевірка дозволів автоматичного режиму. Замість нього: write-сценарії перевірено на репетиції, read-сценарії — на Production у read-only.
- Секрет планувальника і cron `tasks-maintenance` — заблоковано перевіркою дозволів (I.1).
- Реальна відправка e-mail, запрошення, скидання пароля — SMTP Production не налаштовано; тестову пошту не надсилали.
- Завантаження / відкриття файлів, очищення кошика (purge) — не запускались на Production навмисно.
- Перевірка в браузері на Production — frontend не розгорнуто.

### E.1 Браузерні тести
Повний набір Chromium (`tests/browser`, 23 специфікації; окремий порт 5174; URL і обидва ключі Supabase примусово тестові, тож `.env` з Production не використовувався): **318 passed, 6 skipped (давні пропуски), 0 failed** (2,6 хв). WebKit цього разу не запускався (код frontend після попереднього прогону WebKit не змінювався).

## F. Безпека Production

- Ціль перевірялась перед кожним записом (хост CLI + маркери Production); MCP закріплений за UAT (`get_project_url` → UAT); інші проєкти не змінювались. Репозиторій CLI-зв’язаний з UAT (`supabase/.temp/linked-project.json`, з 21.11) — не змінювали; усі команди Production мали явний `--remote=ssheqxdgsmndiutthxvd`.
- Резервна копія: на Production **немає** платформних копій і PITR (`backups: null`, `pitr_enabled: false`). Створено логічну копію `pg_dump` (усі схеми, 7,1 МБ, 1 737 записів) у `backups/prod/plan2-release/20261209-202417-UTC/` (git-ignored, 0700/0600) + маніфест, схема, контрольні суми; відновлення в одноразовий кластер: 103 таблиці, кількості рядків і каталог збігаються; вміст збігається, крім 5 таблиць Orders, які змінював живий трафік під час дампу (очікувано). SHA-256 дампу: `6c1415f9…388e3`. Байти Storage не копіювались — реліз їх не змінює (у `tasks-private` 0 об’єктів).
- Непередбачених змін даних немає: значення всіх 20 працівників і всіх задач, крім #68, ідентичні копії; #68 отримала лише прив’язку до шаблону; змінились тільки очікувані таблиці (нові, `role_permissions` +37, конвертація). Orders / Plans / Worktime не змінювались релізом.
- Реальні записи не використовувались як тестові фікстури; тестові записи на Production не створювались (усе — ROLLBACK). На локальній ізольованій копії Production проводилась репетиція (без мережі, видаляється разом із робочою текою).
- Секрети не виводились і не зберігались у звітах (паролі CLI — лише в пам’яті; секрети Edge перевірялись лише за SHA-256 дайджестами відомих публічних значень).

## G. Frontend

**Frontend НЕ розгортався** (Vercel не змінювався; live-сайт — бандл `index-C3f8DPL1.js` від 19:12 UTC = `main` 9ded213). Нові функції (відповіді на коментарі, кошик, Backlog, чек-листи, повторювані шаблони, канонічна форма працівника, запрошення) **недоступні в live UI**, доки не завершено окремий деплой через Git. Узгоджені власником тимчасові наслідки для старого UI: створення нового працівника і «Повторювати» при створенні задачі повертають помилку; видалена задача тепер іде в 30-денний кошик (очищення почне працювати лише після налаштування планувальника). Інші виклики live-UI перевірено — працюють як раніше.

## H. Gmail SMTP

Окремий документ: `docs/operations/PRODUCTION_GMAIL_SMTP_UK.md`.

## I. Невирішені питання й ризики

1. **Планувальник `tasks-maintenance` не налаштовано.** Функцію розгорнуто, але секрету `TASKS_MAINTENANCE_SECRET` / Vault і cron-задачі немає (крок заблокувала перевірка дозволів). Наслідки: автоматичне створення наступних екземплярів повторюваних задач (після 04.01) і очищення кошика не працюють; генерація все ще відбувається одразу після змін шаблону та завершення екземпляра. Як завершити (оператор, з комп’ютера з входом CLI): `node backups/prod/plan2-release/tools/prod-maint-secret.mjs` (новий випадковий секрет → Vault + Edge, звіряння за дайджестом, значення не виводиться), потім виконати `supabase/upgrades/uat/tasks_maintenance_schedule.sql` (SHA-256 `fe7992a3…0cfd`) у SQL Editor проєкту First Zagotowki; перевірка: `SELECT jobname, schedule FROM cron.job` → `tasks-maintenance */15 * * * *`; перший реальний запуск — наступного дня з 03:00 Europe/Warsaw (`app_private.maintenance_runs`).
2. **Оновлення (пізніше 2026-12-09):** власник задав на Production `MAIL_TRANSPORT=smtp`, `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_FROM_NAME` (перевірено за назвами / дайджестами); функція стартує, CORS: `https://zagotowki.vercel.app` → 204, `http://localhost:5173` → 403 (за задумом: на Production дозволено лише https-адресу застосунку, бо посилання в листі будується з адреси виклику). Реальна доставка ще не перевірена. Початковий стан: **`employee-access` не стартує без SMTP.** На Production немає `MAIL_TRANSPORT` / `SMTP_*`; при `APP_ENV=production` функція свідомо відмовляється стартувати (HTTP 500 WORKER_ERROR). Потрібно до деплою нового frontend (запрошення, відкликання сесій). Порт **лише 465** (implicit TLS). Інструкція — у документі SMTP.
3. **Auth SMTP Production** не налаштовано (інструкція). Налаштування Auth на UAT не вдалося прочитати без підтвердження доступу до Keychain на вашому Mac — тому відправника UAT не порівняно.
4. **Політика Storage `tasks_file_select 1iuorb8_0` має старе правило** (`папка автора OR tasks_storage_read(name)`), на UAT — виправлене (D-47, `tasks_storage_select(name)`). Автор файлу може читати свій файл через Storage навіть після вилучення з задачі / в кошику. Зараз у `tasks-private` 0 об’єктів — експозиції немає. Виправлення: Dashboard → Storage → Policies → `tasks_file_select 1iuorb8_0` → вираз USING `bucket_id = 'tasks-private' AND app_private.has_permission('tasks.access') AND public.tasks_storage_select(name)` (таблицю `storage.objects` має `supabase_storage_admin`, тому — через Dashboard). Зробити до деплою frontend.
5. **Деплой frontend** — до нього live UI має узгоджені обмеження (G). Рекомендовано найближчим часом.
6. **Локальний `.env` вказує на Production** (змінено сьогодні о 21:11 за місцевим часом), dev-сервер на 5173 запущено з ним: будь-які дії в цьому UI змінюють реальні дані Production (напр., працівник #31). Поверніть UAT для тестування.
7. **Відкат:** скрипти `supabase/rollback/plan2/*` позначені як TEST-only; для Production — відновлення з резервної копії (знищить зміни після 20:24 UTC) або адаптація скриптів за окремим дозволом. Конвертація створила дані (шаблон #1, задачі #69–71).
8. **Текст запрошення:** на UAT розгорнуто робочу копію з «системи ALKI» в тексті листа, якої немає в Git; на Production розгорнуто закомічену версію (`53f9e1c`) — «системи Zagotowki» в тексті, тема листа «ALKI» в обох. Поведінка ідентична. Узгодьте назву.
9. **Атрибуція конвертації:** виконана від імені адміністратора #1 (у вас немає акаунта на Production); записано в `recurring_legacy_migrations` і журналі.
10. Три локальні DB-скрипти (E) падають у цьому середовищі однаково на `main` — окреме завдання.
11. Не перевірено на Production: реальні e-mail, Storage-файли, purge, UI в браузері, write-відтворення live-frontend (лише на репетиції).

## J. Доповнення: доступи ролей як на UAT і власник (2026-12-09, 21:42 UTC)

Запит власника: «доступи ролей як на UAT; serhiivenhrynovych@gmail.com — власник». Рішення власника: **зберегти Production-only права Замовлень**.

| Що | До | Після |
|---|---|---|
| `role_has_permission`, `auth_capabilities`, `orders_actor` | фільтр Production (`upgrades/production/06, 10, 11`): `orders.*`, `tasks.*`, `processes.*`, `dictionaries.*` лише для administrator / manager + винятки | **код UAT побайтно** (md5 = UAT); єдине джерело правди — матриця `role_permissions` |
| Матриця | 163 рядки | 187: +24 рядки з UAT (director 9 і expert 7 прав задач, specialist 3; shift-manager і su-chef — `orders.dispatch`, `orders.history.local`; sushi-master — `orders.history.own`) |
| Відмінності від UAT | — | лише навмисні: UAT має тестове `orders.test.generate` (генератор тестових замовлень на Production не встановлено); Production зберігає `orders.delete` (administrator / manager / owner) і права crafter / sushi-master / shift-manager / su-chef на роботу з замовленнями |
| Працівник #9 (serhiivenhrynovych@gmail.com) | administrator | **owner** (як #10 на UAT; єдиний власник Production) — модулі Адмін панель, Процеси, Замовлення тепер ✓ |

Файли: `supabase/upgrades/production/13_roles_uat_parity.sql` (SHA-256 `827f6639…4071`) і відкат `13_roles_uat_parity_rollback.sql` (`d0f2abc9…61ea`; відновлює попередні функції, видаляє 24 рядки, повертає #9 роль administrator). Резервна копія перед зміною: `backups/prod/plan2-release/20261209-213858-UTC` (перевірене відновлення). Репетиція на копії: застосування → відкат (стан ідентичний) → повторне застосування — OK. Журнал: `roles_uat_parity_v1`. Перевірка на Production (read-only): функції = UAT; матриця = UAT ± навмисні відмінності; 29 read-викликів live-frontend для 5 акаунтів — статуси без змін; власник #9 відкриває всі розділи старого UI.
