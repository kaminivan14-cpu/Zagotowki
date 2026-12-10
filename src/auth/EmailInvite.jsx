import { useRef, useState } from "react";
import { supabase } from "../supabase";
import { emailRoles, emailAccessLabels } from "./loginRoles";
import { invitationFailure } from "./inviteResult";
import Dialog from "../tasks/components/Dialog";
import { tr } from "../i18n/runtime";
import { useLocale } from "../i18n/useLocale";

// Legacy e-mail invitation (auth_email_access + invite-employee). The access row comes from the screen's single
// loadEmployeeAccess() lookup (src/auth/accessSource.js) — this component no longer queries per employee card.
// lookup: "loading" | "loaded" | "failed"; onChanged() asks the screen to reload the lookup after an invitation.
export default function EmailInvite({
  employee,
  access: loaded,
  lookup = "loaded",
  onChanged,
}) {
  // an invitation confirmed by invite-employee in this view; it survives a failed or not-yet-updated refresh
  const [confirmed, setConfirmed] = useState(null);
  const [opened, setOpened] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const pending = useRef(false);
  useLocale();
  const eligible = emailRoles.includes(employee.role);
  const access =
    confirmed &&
    (!loaded || lookup === "failed" || loaded.access_state === "none")
      ? confirmed
      : (loaded ?? confirmed);
  const loading = lookup === "loading" && !access;
  const lookupFailed = lookup === "failed";
  if (!eligible) return null;
  // The backend remains the permission/identity/idempotency gate. A failed read
  // must not hide the form, or erase a previously confirmed invitation.
  const canInvite =
    employee.active === true &&
    !employee.archived &&
    !employee.archived_at &&
    !["active", "invited", "pending"].includes(access?.access_state);
  return (
    <div className="email-access">
      <small>
        {access
          ? tr(emailAccessLabels[access.access_state] || access.access_state)
          : loading
            ? tr("Перевірка доступу…")
            : tr("Не вдалося перевірити доступ")}
      </small>
      {lookupFailed && access && <small>{tr("Не вдалося оновити стан доступу")}</small>}
      {canInvite && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setMessage("");
            setOpened(true);
          }}
        >
          {tr("Запросити")}
        </button>
      )}
      {message && <p role="status">{message}</p>}
      {opened && (
        <Dialog
          title={tr("Запросити: {name}", { name: employee.name })}
          busy={busy}
          onClose={() => setOpened(false)}
        >
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              if (pending.current) return;
              pending.current = true;
              setBusy(true);
              setMessage("");
              try {
                const response = await supabase.functions.invoke(
                  "invite-employee",
                  { body: { employee_id: employee.id, email: email.trim() } },
                );
                const failure = await invitationFailure(response);
                if (failure) setMessage(failure.message);
                else {
                  setConfirmed({
                    employee_id: employee.id,
                    access_state: "invited",
                    can_invite: false,
                  });
                  setMessage(tr("Запрошення надіслано"));
                  setOpened(false);
                  setEmail("");
                }
              } catch {
                setMessage(
                  tr("Не вдалося підтвердити запрошення. Перевірте стан доступу перед повторенням."),
                );
              } finally {
                pending.current = false;
                setBusy(false);
                onChanged?.();
              }
            }}
          >
            <p>
              {employee.name} · {employee.role}
            </p>
            <label>
              Email
              <input
                type="email"
                required
                autoComplete="off"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <p>{tr("Перевірте адресу: її власник отримає доступ як цей працівник.")}</p>
            <button disabled={busy || !canInvite}>{tr("Надіслати запрошення")}</button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setOpened(false)}
            >
              {tr("Скасувати")}
            </button>
            {message && <p role="alert">{message}</p>}
          </form>
        </Dialog>
      )}
    </div>
  );
}
