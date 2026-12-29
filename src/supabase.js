import { createClient } from "@supabase/supabase-js";
import { passwordRedirect } from "./auth/passwordRecovery";

export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
// Prefer the deployment variable; retain the previous name for existing environments.
export const supabaseKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const initialPasswordRedirect = passwordRedirect(window.location.href);

// QA fix D2 (РБ-076): a list preference save must complete even when the page is reloaded / closed right after
// the change — those requests are sent with fetch keepalive (everything else unchanged).
const KEEPALIVE_RPC = /\/rest\/v1\/rpc\/tasks_view_preferences_save(?:\?|$)/;
const keepaliveFetch = (input, init) => {
  const url = typeof input === "string" ? input : input?.url || String(input);
  return fetch(input, KEEPALIVE_RPC.test(url) ? { ...init, keepalive: true } : init);
};

export const supabase = createClient(supabaseUrl, supabaseKey, {
  global: { fetch: keepaliveFetch },
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
