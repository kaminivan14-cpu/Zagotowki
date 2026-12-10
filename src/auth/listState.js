// РБ-017: «Показати закриті» is remembered for the browser session of one login only (sessionStorage, per employee).
// It survives navigation, re-renders, a page reload and a language change; it is cleared when the session ends — a
// sign-out from any module or another account signing in (AuthGate) — so the next login always starts with it off.
// Plain module without UI imports: AuthGate (all modules) and the Work list share it.
const PREFIX = "tasks-show-closed:";
const showClosedKey = (employeeId) => `${PREFIX}${employeeId}`;
export function readShowClosed(
  employeeId,
  storage = globalThis.sessionStorage,
) {
  try {
    return storage?.getItem(showClosedKey(employeeId)) === "1";
  } catch {
    return false;
  }
}
export function writeShowClosed(
  employeeId,
  value,
  storage = globalThis.sessionStorage,
) {
  try {
    if (value) storage?.setItem(showClosedKey(employeeId), "1");
    else storage?.removeItem(showClosedKey(employeeId));
  } catch {
    /* storage unavailable: the switch simply resets */
  }
}
export function clearSessionListState(storage = globalThis.sessionStorage) {
  try {
    for (let i = storage.length - 1; i >= 0; i--) {
      const key = storage.key(i);
      if (key?.startsWith(PREFIX)) storage.removeItem(key);
    }
  } catch {
    /* nothing to clear */
  }
}
// Auth event → must the session list state be cleared? Sign-out (no session any more) or a different account; never
// on the initial session of a reload or on a token refresh of the same account.
export const endsListSession = (previousUserId, nextUserId) =>
  !nextUserId || (Boolean(previousUserId) && previousUserId !== nextUserId);
