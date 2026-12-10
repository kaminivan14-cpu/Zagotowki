import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import { tr } from "../i18n/runtime";
import { callAccess } from "../tasks/admin/accessApi";
// РБ-028 / У-017: the employee opens the 72-hour invitation link, sets a password and is signed in with e-mail + password.
// The link is single-use; expired, used or replaced links show a safe message (no account details are revealed).
const stateText = {
  expired: "Термін дії посилання минув (72 години). Попросіть адміністратора надіслати запрошення ще раз.",
  used: "Це посилання вже використано. Увійдіть за своєю поштою та паролем.",
  revoked: "Посилання більше не діє: адміністратор надіслав нове запрошення або доступ скасовано.",
  invalid: "Посилання недійсне.",
};
export default function InviteAcceptScreen({ token, onDone }) {
  const [check, setCheck] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [password, setPassword] = useState(""),
    [repeat, setRepeat] = useState("");
  useEffect(() => {
    let alive = true;
    callAccess({ action: "accept_check", token })
      .then((c) => alive && setCheck(c))
      .catch(() => alive && setCheck({ state: "invalid" }));
    return () => {
      alive = false;
    };
  }, [token]);
  const weak = password.length > 0 && (password.length < 10 || !/\d/.test(password) || !/[^\d\W_]/u.test(password));
  // Same layout as the login screen (LoginScreen): dark header bar, white card form, full-width primary button.
  return (
    <div className="app auth-screen invite-screen">
      <header>
        <h1>Zagotowki</h1>
        <h2>{tr("Встановлення пароля")}</h2>
      </header>
      <main>
        {!check ? (
          <div className="produkt auth-form">
            <p role="status">{tr("Перевіряємо посилання…")}</p>
          </div>
        ) : check.state !== "valid" ? (
          <div className="produkt auth-form">
            <p role="alert">{tr(stateText[check.state] || stateText.invalid)}</p>
            <button type="button" className="zatwierdz" onClick={() => onDone()}>
              {tr("Перейти до входу")}
            </button>
          </div>
        ) : (
          <form
            className="produkt auth-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (weak || password !== repeat) return;
              setBusy(true);
              setError("");
              try {
                await callAccess({ action: "accept", token, password });
                const { error: signInError } = await supabase.auth.signInWithPassword({ email: check.email, password });
                if (signInError) throw signInError;
                onDone();
              } catch (err) {
                setError(err?.code === "WEAK_PASSWORD" ? tr("Пароль занадто простий.") : err?.code?.startsWith?.("INVITATION_") ? tr(stateText[err.code.slice(11).toLowerCase()] || stateText.invalid) : tr("Не вдалося встановити пароль. Спробуйте ще раз."));
              } finally {
                setBusy(false);
              }
            }}
          >
            <p className="invite-account">{tr("Обліковий запис: {email}", { email: check.email })}</p>
            <label>
              {tr("Новий пароль")}
              <input type="password" autoComplete="new-password" required minLength={10} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <label>
              {tr("Повторіть пароль")}
              <input type="password" autoComplete="new-password" required value={repeat} onChange={(e) => setRepeat(e.target.value)} />
            </label>
            <p className="invite-hint">{tr("Щонайменше 10 символів, літери та цифри.")}</p>
            {weak && <p role="alert">{tr("Пароль занадто простий.")}</p>}
            {repeat && password !== repeat && <p role="alert">{tr("Паролі не збігаються.")}</p>}
            {error && <p role="alert">{error}</p>}
            <button type="submit" className="zatwierdz" disabled={busy || weak || password !== repeat}>
              {tr("Зберегти пароль і увійти")}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
