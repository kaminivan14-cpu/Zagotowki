// Which employee-access backend this server has (РБ-028, D-68):
//   plan2  — tasks_employee_access + the employee-access Edge Function (migration 202611190006)
//   legacy — auth_email_access + the invite-employee Edge Function (202610070001; Production employee_invitation_v1)
//   none   — neither is installed (e.g. UAT before 202611190006), or there is no signed-in session
// One request per screen load (not one per employee card). A function the server reports as missing (PGRST202) is not
// requested again until the page reloads — the schema only changes with a deployment. Any other error is thrown, so
// the caller can keep the invitation form available after a transient failure (the backend stays the gate).
const missing = new Set();
// D-68: the legacy invitation backend (202610070001 / Production release employee_invitation_v1) is intentionally
// never installed on the UAT / TEST project — it would end PIN sign-in of TEST's manager and Plan 2 (202611190006)
// replaces it. auth_email_access is therefore never requested there, not even once.
const LEGACY_ABSENT_PROJECTS = ["https://meuzkduxttjcuiynsnaa.supabase.co"];
export const legacyInvitationsPossible = (supabaseUrl) =>
  !LEGACY_ABSENT_PROJECTS.includes(
    String(supabaseUrl || "").replace(/\/+$/, ""),
  );
// concurrent identical lookups (two screens, React StrictMode's double mount) share one request
const inflight = new Map();

async function request(client, name) {
  const { data, error } = await client.rpc(name);
  if (error?.code === "PGRST202") {
    missing.add(name);
    return { missing: true };
  }
  if (error) throw error;
  return { data: Array.isArray(data) ? data : [] };
}
function call(client, name) {
  if (missing.has(name)) return Promise.resolve({ missing: true });
  if (!inflight.has(name))
    inflight.set(
      name,
      request(client, name).finally(() => inflight.delete(name)),
    );
  return inflight.get(name);
}

// legacy: whether the caller may show the legacy invitation UI (owner / administrator); otherwise the legacy function
// is not requested at all.
export async function loadEmployeeAccess(client, { legacy = true } = {}) {
  // Both functions are granted to authenticated users only: never call them without a user session.
  const { data } = await client.auth.getSession();
  if (!data?.session?.access_token)
    return { source: "none", reason: "NO_SESSION" };
  const plan2 = await call(client, "tasks_employee_access");
  if (!plan2.missing)
    return { source: "plan2", rows: new Map(plan2.data.map((r) => [r.id, r])) };
  if (!legacy) return { source: "none", reason: "NOT_INSTALLED" };
  const old = await call(client, "auth_email_access");
  if (!old.missing)
    return {
      source: "legacy",
      rows: new Map(old.data.map((r) => [r.employee_id, r])),
    };
  return { source: "none", reason: "NOT_INSTALLED" };
}

// Test hook: forget which functions were reported missing.
export const resetEmployeeAccessProbe = () => {
  missing.clear();
  inflight.clear();
};
