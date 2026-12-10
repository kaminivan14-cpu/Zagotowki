import { applyTextSize, readTextSize } from "../preferences/textSize";
import { useLocale } from "../i18n/useLocale";
import { useEffect, useRef, useState } from "react";
import ModuleShell from "../orders/ModuleShell";
import LoginScreen from "./LoginScreen";
import InviteAcceptScreen from "./InviteAcceptScreen";
import { initialPasswordRedirect, supabase } from "../supabase";
import { invalidPasswordLink } from "./passwordRecovery";
import { clearProductCatalog } from "../productCatalog";
import { clearSessionListState, endsListSession } from "./listState";
import { employeeContext, validEmployee } from "./session";
import "./auth.css";

export default function AuthGate() {
  useLocale();
  const [session, setSession] = useState(null);
  const [employee, setEmployee] = useState(null);
  const [loading, setLoading] = useState(true);
  // РБ-028: invitation link (?invite=<token>) — read once; the token never leaves this screen and the Edge Function
  const [inviteToken, setInviteToken] = useState(() =>
    typeof location === "undefined" ? null : new URLSearchParams(location.search).get("invite"),
  );
  const [error, setError] = useState("");
  const [passwordMode, setPasswordMode] = useState(
    initialPasswordRedirect.requested,
  );
  const [passwordLinkError, setPasswordLinkError] = useState(
    initialPasswordRedirect.hasError ? invalidPasswordLink : "",
  );
  const preferenceId = employee?.auth_user_id || employee?.id;
  useEffect(() => {
    applyTextSize(readTextSize(preferenceId));
    return () => applyTextSize("normal");
  }, [preferenceId]);
  const generation = useRef(0);
  const refresh = useRef(() => {});
  useEffect(() => {
    const onHashChange = () => {
      const hash = new URLSearchParams(location.hash.slice(1));
      if (
        hash.get("type") === "recovery" ||
        ["error", "error_code", "error_description"].some((key) =>
          hash.has(key),
        )
      ) {
        // A fragment-only navigation does not reinitialize Supabase. Reload with
        // the callback intact so the SDK validates it using its normal flow.
        // The SDK's subsequent empty hash does not trigger another reload.
        location.reload();
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  useEffect(() => {
    if (!passwordMode) return;
    // Keep only a routing marker across reloads; leave the hash for the SDK to consume.
    const url = new URL(location.href);
    url.searchParams.set("auth", "password");
    history.replaceState(null, "", url);
  }, [passwordMode]);
  useEffect(() => {
    const requests = generation;
    let alive = true;
    let currentSession = null;
    let timer;
    sessionStorage.removeItem("pracownik");
    const loadProfile = async (nextSession) => {
      const request = ++generation.current;
      currentSession = nextSession;
      setSession(nextSession);
      if (!nextSession) {
        setEmployee(null);
        setLoading(false);
        return;
      }
      try {
        const { data, error: profileError } = await supabase.rpc(
          "auth_employee_profile",
        );
        if (!alive || request !== generation.current) return;
        if (profileError || !validEmployee(data?.[0], nextSession.user.id)) {
          setEmployee(null);
          clearProductCatalog();
          setError(
            "Brak dostępu. Konto musi być połączone z aktywnym pracownikiem. Skontaktuj się z managerem.",
          );
        } else {
          setError("");
          setEmployee(data[0]);
        }
      } catch {
        if (alive && request === generation.current) {
          setEmployee(null);
          setError("Nie udało się sprawdzić dostępu. Spróbuj ponownie.");
        }
      } finally {
        if (alive && request === generation.current) setLoading(false);
      }
    };
    // Defer API calls outside the auth callback (Supabase holds its session lock).
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === "PASSWORD_RECOVERY") setPasswordMode(true);
      const changed = currentSession?.user?.id !== nextSession?.user?.id;
      // РБ-017: «Показати закриті» ends with the login — sign-out from any module or another account in this tab
      if (endsListSession(currentSession?.user?.id, nextSession?.user?.id))
        clearSessionListState();
      ++generation.current;
      currentSession = nextSession;
      if (changed || !nextSession) {
        setEmployee(null);
        clearProductCatalog();
        setLoading(Boolean(nextSession));
      }
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (alive) void loadProfile(nextSession);
      }, 0);
    });
    // A rejected callback can coexist with an older stored session. Do not let that
    // session turn an invalid recovery link into a password change for the wrong account.
    void supabase.auth
      .initialize()
      .then(({ error: linkError }) => {
        if (alive && initialPasswordRedirect.requested && linkError)
          setPasswordLinkError(invalidPasswordLink);
      })
      .catch(() => {
        if (alive && initialPasswordRedirect.requested)
          setPasswordLinkError(invalidPasswordLink);
      });
    refresh.current = () => {
      if (alive) void loadProfile(currentSession);
    };
    const interval = setInterval(() => refresh.current(), 60000);
    const onFocus = () => refresh.current();
    window.addEventListener("focus", onFocus);
    return () => {
      alive = false;
      ++requests.current;
      clearTimeout(timer);
      clearInterval(interval);
      subscription.unsubscribe();
      window.removeEventListener("focus", onFocus);
    };
  }, []);
  const signOut = async () => {
    ++generation.current;
    clearSessionListState();
    setEmployee(null);
    clearProductCatalog();
    setLoading(true);
    const { error: signOutError } = await supabase.auth.signOut({
      scope: "local",
    });
    setLoading(false);
    if (signOutError)
      setError(
        "Wylogowanie nie powiodło się. Ponów próbę przed przekazaniem urządzenia.",
      );
    else {
      setSession(null);
      setError("");
    }
    return !signOutError;
  };
  const finishPassword = () => {
    const url = new URL(location.href);
    for (const key of [
      "auth",
      "type",
      "code",
      "error",
      "error_code",
      "error_description",
    ])
      url.searchParams.delete(key);
    url.hash = "";
    history.replaceState(null, "", url);
    setPasswordMode(false);
    setPasswordLinkError("");
    refresh.current();
  };
  if (inviteToken)
    return (
      <InviteAcceptScreen
        token={inviteToken}
        onDone={() => {
          const url = new URL(location.href);
          url.searchParams.delete("invite");
          history.replaceState(null, "", url);
          setInviteToken(null);
          refresh.current();
        }}
      />
    );
  if (passwordMode)
    return (
      <LoginScreen
        key="password"
        passwordMode
        session={session}
        loading={loading}
        linkError={passwordLinkError}
        onPasswordSaved={finishPassword}
        onCancel={async () => {
          const success = await signOut();
          if (success) finishPassword();
          return success;
        }}
      />
    );
  if (loading)
    return (
      <div className="app auth-screen" role="status">
        Sprawdzanie sesji…
      </div>
    );
  if (!session) return <LoginScreen key="login" />;
  if (!employee)
    return (
      <div className="app auth-screen">
        <h1>ZAGOTÓWKI</h1>
        <p role="alert">{error}</p>
        <button onClick={() => refresh.current()}>Sprawdź ponownie</button>
        <button onClick={signOut}>Wyloguj / zmień użytkownika</button>
      </div>
    );
  return (
    <ModuleShell
      key={employeeContext(employee)}
      pracownik={employee}
      onSignOut={signOut}
    />
  );
}
