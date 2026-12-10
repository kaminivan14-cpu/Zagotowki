# Production: налаштування Gmail SMTP (покрокова інструкція)

Проєкт: **Production `ssheqxdgsmndiutthxvd` («First Zagotowki»)**. Не плутати з UAT `meuzkduxttjcuiynsnaa` («Zagotowki - UAT»).
Інструкцію підготовлено 2026-12-09 за офіційною документацією (посилання в кінці). Автоматично нічого не налаштовано.

## 0. Де в Zagotowki використовується пошта (два окремі місця)

| Лист | Хто надсилає | Де налаштовується SMTP |
|---|---|---|
| Скидання пароля («Забули пароль?»), підтвердження e-mail, старі запрошення `invite-employee` | **Supabase Auth** | Dashboard → Authentication → SMTP (крок 5А) |
| Запрошення працівника з нової форми «Додати працівника» (72 год, одноразове посилання), повторне запрошення | Edge Function **`employee-access`** (розгорнута на Production 2026-12-09) | Edge Functions → Secrets: `MAIL_TRANSPORT`, `SMTP_*` (крок 5Б) |

Як на UAT (встановлено без читання значень — звірянням SHA-256 дайджестів із публічними значеннями): `employee-access` на UAT використовує `MAIL_TRANSPORT=smtp`, `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, а також задані `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`. Налаштування Auth SMTP на UAT з цього комп’ютера прочитати не вдалося (потрібне підтвердження доступу до Keychain) — перевірте їх візуально: UAT → Authentication → SMTP. На Production зараз **немає** жодного з `MAIL_TRANSPORT` / `SMTP_*`, тому `employee-access` свідомо не стартує (захист від тестової «пісочниці» в production).

## Крок 1. Поштова скринька відправника

- Використовуйте **окрему** скриньку Gmail лише для системних листів застосунку (наприклад, створену спеціально для Zagotowki), а не особисту чи робочу скриньку для листування: її пароль і App Password будуть у Supabase, а відмови та відповіді на системні листи не змішуватимуться з особистою поштою.
- Адресу оберіть самі; тут вона не вигадується. Якщо хочете ту саму скриньку, що на UAT: на UAT адреса записана в секреті `SMTP_USER` / `SMTP_FROM` (значення в Dashboard не видно). Можна надати мені вашу нову адресу — я порівняю її SHA-256 з дайджестом UAT і скажу «та сама / інша», не розкриваючи значень.
- Рекомендація: для Production — окрема скринька від UAT (розділення середовищ, крок 9).

## Крок 2. Двоетапна перевірка Google

1. Увійдіть у скриньку відправника → **https://myaccount.google.com** → **Безпека** (Security).
2. Розділ «Як ви входите в Google» → **Двоетапна перевірка** (2-Step Verification) → **Увімкнути** і пройдіть майстер (телефон / Google Authenticator / ключ).
3. Звичайний пароль Google-акаунта **ніколи** не вводиться як пароль SMTP. Для SMTP — лише App Password (крок 3).

## Крок 3. Окремий App Password для Production

1. Відкрийте **https://myaccount.google.com/apppasswords** (може попросити увійти знову).
2. Назва застосунку: наприклад `Supabase PROD Auth`. Натисніть **Створити**. Google покаже 16-символьний пароль **один раз**.
3. Рекомендовано створити **другий** App Password `Supabase PROD employee-access` для кроку 5Б — тоді кожен можна відкликати незалежно.
4. Збережіть пароль одразу в менеджері паролів. **Не** вставляйте його в чат, термінал, `.env`, файли репозиторію, листи чи нотатки. Вводьте лише в захищене поле Supabase (крок 5А) або в Secrets Edge Functions (крок 5Б).
5. **Не** копіюйте App Password з UAT — для Production створіть новий.
6. Якщо пункту App Passwords немає, перевірте (за довідкою Google): двоетапна перевірка не ввімкнена; двоетапна перевірка налаштована **лише** з ключами безпеки; акаунт робочий / навчальний / організації (адміністратор Workspace міг вимкнути); увімкнено **Advanced Protection**. Зміна пароля Google-акаунта **відкликає всі App Passwords** — після неї створіть нові й оновіть Supabase.

## Крок 4. Правильний проєкт Supabase (Production)

1. **https://supabase.com/dashboard** → оберіть проєкт **First Zagotowki**.
2. Перевірте адресу в браузері: вона має містити **`ssheqxdgsmndiutthxvd`** (`…/dashboard/project/ssheqxdgsmndiutthxvd/…`). Якщо бачите `meuzkduxttjcuiynsnaa` або назву «Zagotowki - UAT» — ви в UAT, зупиніться.
3. Прямі посилання Production:
   - SMTP Auth: https://supabase.com/dashboard/project/ssheqxdgsmndiutthxvd/auth/smtp
   - Ліміти Auth: https://supabase.com/dashboard/project/ssheqxdgsmndiutthxvd/auth/rate-limits
   - URL Auth: https://supabase.com/dashboard/project/ssheqxdgsmndiutthxvd/auth/url-configuration
   - Секрети Edge Functions: https://supabase.com/dashboard/project/ssheqxdgsmndiutthxvd/functions/secrets

## Крок 5А. Supabase Auth → Custom SMTP

Authentication → SMTP (посилання вище) → увімкніть **Enable custom SMTP** і заповніть (назви полів у Dashboard можуть трохи відрізнятися; документація Supabase перелічує host, port, user, password і адресу From):

| Поле | Значення |
|---|---|
| SMTP Host | `smtp.gmail.com` |
| SMTP Port | **`465`** (implicit SSL/TLS, як на UAT) — або `587` (STARTTLS); див. нижче |
| SMTP Username | повна адреса Gmail відправника (крок 1) |
| SMTP Password | App Password `Supabase PROD Auth` (крок 3) |
| Sender email | та сама адреса Gmail (або перевірений у Gmail псевдонім «Надсилати як»; не вигадуйте домен) |
| Sender name | `Zagotowki` (або затверджена назва; зауважте: тема запрошення `employee-access` зараз «… ALKI») |
| Minimum interval between emails (якщо є) | залиште типове значення |

Порти Gmail (офіційна сторінка Google): **465 — implicit SSL/TLS** (шифрування від першого байта), **587 — STARTTLS** (з’єднання починається відкрито і переходить на TLS командою STARTTLS). Обидва шифровані; приклад Supabase використовує 587, UAT для `employee-access` — 465. Для Auth підходить будь-який; рекомендовано 465 для однаковості.

Збережіть (**Save**).

## Крок 5Б. `employee-access` → Secrets (запрошення з нової форми)

Edge Functions → **Secrets** (посилання вище) → додайте (значення вводите лише ви):

| Secret | Значення |
|---|---|
| `MAIL_TRANSPORT` | `smtp` |
| `SMTP_HOST` | `smtp.gmail.com` |
| `SMTP_PORT` | **`465`** — обов’язково: функція підключається з TLS одразу (implicit TLS); 587 / STARTTLS **не працюватиме** |
| `SMTP_USER` | повна адреса Gmail |
| `SMTP_PASSWORD` | App Password `Supabase PROD employee-access` |
| `SMTP_FROM` | адреса Gmail (або перевірений псевдонім) |
| `SMTP_FROM_NAME` (необов’язково) | типово `Zagotowki` |

Уже є на Production і **не** змінюються: `APP_ENV=production`, `INVITATION_APP_URL=https://zagotowki.vercel.app`, `APP_URL=https://zagotowki.vercel.app`. **Не** додавайте `ADDITIONAL_APP_ORIGINS` (лише для TEST) і **ніколи** `MAIL_TRANSPORT=sink`.
Повторне розгортання не потрібне; після збереження нові секрети підхоплюються новими запусками функції. Перевірка: функція перестає відповідати `WORKER_ERROR`.

## Крок 6. Ліміт листів Supabase Auth

1. Authentication → **Rate Limits** (посилання вище) → «Rate limit for sending emails».
2. За документацією Supabase: вбудована пошта — 2 листи / год і лише на адреси команди проєкту; після ввімкнення custom SMTP через Dashboard ліміт стає **30 листів / год**.
3. Рекомендація для старту: **залишити 30 / год** (у компанії ~20 працівників; скидання паролів і запрошення поодинокі). Не ставте максимум.
4. Це ліміт **Supabase**, окремий від лімітів **Google**: особистий Gmail — орієнтовно до **500 листів на добу** (офіційні сторінки Google; щодо кількості отримувачів в одному листі сторінки Google розходяться). Перевищення блокує відправку на 1–24 год. Ліміти інших Auth-дій (наприклад, 30 запитів / 5 хв на IP для sign-in / recover) не змінюйте.
5. Ризики особистого Gmail для транзакційної пошти: добовий ліміт, можливе блокування за «підозрілу» автоматичну відправку, листи в «Спам» (немає власного домену з SPF / DKIM / DMARC), залежність від одного акаунта.

## Крок 7. Безпечна перевірка доставки

Використовуйте **тестову скриньку** (не реальних працівників чи клієнтів) і, за потреби, окремого тестового працівника, якого потім деактивують у застосунку.
1. **Скидання пароля:** на https://zagotowki.vercel.app → «Забули пароль?» → e-mail тестового акаунта. Лист має прийти від вашої Gmail-адреси, посилання — на `https://ssheqxdgsmndiutthxvd.supabase.co/auth/v1/verify…` з поверненням на `https://zagotowki.vercel.app/?auth=password`.
2. **Запрошення** (після деплою нового frontend і кроку 5Б): Робота → Адмін-панель → «Додати працівника» з тестовою адресою → лист «Запрошення…» з посиланням `https://zagotowki.vercel.app/?invite=…`; відкрийте, встановіть пароль, увійдіть; повторне відкриття посилання має бути відхилене.
3. **Підтвердження e-mail / signup:** застосунок не використовує публічну реєстрацію; не вмикайте її і **не вимикайте** підтвердження e-mail для тесту.
4. **URL:** Authentication → URL Configuration: Site URL `https://zagotowki.vercel.app`; Redirect URLs містять `https://zagotowki.vercel.app/?auth=password` (як задокументовано в `docs/manager-email-auth.md`). Жодних адрес UAT / Vercel Preview / localhost на Production.
5. **Логи:** Dashboard → Logs → Auth (події `mail.send`, помилки SMTP); Edge Functions → `employee-access` → Logs (`delivered: true / false`, `MAIL_FAILED`).

## Крок 8. Усунення проблем

| Симптом | Причина / рішення | Де вирішується |
|---|---|---|
| `535 5.7.8 Username and Password not accepted` | неправильний App Password або введено звичайний пароль; пробіли в паролі; App Password відкликано зміною пароля Google | Gmail (новий App Password) → Supabase |
| Немає пункту App Passwords / Google відхиляє вхід | не ввімкнена двоетапна перевірка; лише ключі безпеки; Advanced Protection; акаунт Workspace з забороною | Gmail / адміністратор Workspace |
| Таймаут / connection refused | неправильний порт / хост; для `employee-access` порт не 465 | Supabase (поля / Secrets) |
| `employee-access` → 500 `WORKER_ERROR` | не задано `MAIL_TRANSPORT=smtp` або одного з `SMTP_*` | Supabase Secrets |
| «Email rate limit exceeded» | ліміт Supabase Auth | Supabase → Rate Limits (помірно) |
| «You have reached a limit for sending mail» | добовий ліміт Gmail | чекати 1–24 год; надалі — окремий провайдер |
| Листи в «Спамі» | Gmail-відправник без власного домену; позначте «Не спам» у тестовій скриньці | надалі — провайдер із доменом (SPF / DKIM / DMARC) |
| Адреса відправника підмінена / відмова | `Sender email` / `SMTP_FROM` ≠ `SMTP_USER` і не налаштовано псевдонім «Надсилати як» | Gmail (псевдонім) або Supabase (та сама адреса) |
| Посилання веде на UAT / localhost / помилка redirect | Site URL / Redirect URLs Production | Supabase → URL Configuration |

## Крок 9. Експлуатація

- **Ротація App Password:** створіть новий → оновіть у Supabase (5А і / або 5Б) → перевірте один лист → видаліть старий на https://myaccount.google.com/apppasswords.
- **Якщо пароль розкрито:** негайно видаліть його на сторінці App Passwords, створіть новий, оновіть Supabase, перегляньте вхідні / надіслані листи скриньки та журнал безпеки Google.
- **Production і UAT — окремі облікові дані:** витік або ротація в UAT не зачіпає Production; різні ліміти; логи не змішуються.
- **Ніколи** не зберігайте SMTP-паролі в `.env` / файлах Git: `.env` ігнорується Git, але легко потрапляє в архіви, скріншоти, Vercel-змінні `VITE_*` (публічні в браузері!) і бекапи.
- Gmail достатній для старту з невеликим обсягом (десятки листів на день). Для довгострокової транзакційної пошти Supabase рекомендує окремого провайдера з власним доменом (наприклад Resend, Amazon SES, Postmark, SendGrid, Brevo) з SPF / DKIM / DMARC і окремим піддоменом для Auth.

## Офіційні джерела (прочитано 2026-12-09)

- Supabase — Custom SMTP: https://supabase.com/docs/guides/auth/auth-smtp (30 / год після ввімкнення в Dashboard; вбудована пошта 2 / год, лише адреси команди)
- Supabase — Rate limits: https://supabase.com/docs/guides/auth/rate-limits (Authentication → Rate Limits; `rate_limit_email_sent`)
- Google — IMAP / SMTP: https://developers.google.com/workspace/gmail/imap/imap-smtp (`smtp.gmail.com`, 465 implicit SSL/TLS, 587 STARTTLS)
- Google — App Passwords: https://support.google.com/mail/answer/185833 (вимагає двоетапну перевірку; недоступно лише з ключами безпеки / для робочих акаунтів / з Advanced Protection; зміна пароля відкликає App Passwords)
- Google — ліміти відправки: https://support.google.com/mail/answer/22839

Відмінності від старішої документації: сторінка Supabase не перелічує назви полів і підтримувані порти (лише приклад з 587) і пропонує альтернативу — Send Email Auth Hook.
