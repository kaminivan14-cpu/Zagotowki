import { supabase } from "../../supabase";
import { tr } from "../../i18n/runtime";
import { isWorkEntry } from "../../workEntry";
// РБ-028 helpers shared by the admin access UI and the invitation page.
export const accessLabels = {
  invited: "Запрошено",
  active: "Активний",
  deactivated: "Деактивований",
  no_access: "Без доступу",
};
export const accessErrors = {
  EMAIL_TAKEN: "Ця адреса вже використовується іншим працівником.",
  INVALID_EMAIL: "Перевірте адресу електронної пошти.",
  EMPLOYEE_ALREADY_ACTIVE: "Працівник уже має доступ.",
  EMPLOYEE_DEACTIVATED: "Працівник деактивований.",
  MAIL_FAILED: "Запрошення створено, але лист не надіслано. Перевірте налаштування пошти (SMTP) і надішліть повторно.",
  NOT_CONFIGURED: "Запрошення не налаштовані (INVITATION_APP_URL).",
  TASKS_DENIED: "Немає дозволу на цю дію.",
  OWNER_ONLY: "Лише власник керує доступом власників і адміністраторів.",
};
export async function callAccess(body) {
  // РБ-040: invitations sent from the standalone Work entry link back to /robota/ (fixed path chosen by the server)
  const payload = isWorkEntry() && ["invite", "resend"].includes(body?.action) ? { ...body, entry: "work" } : body;
  const { data, error } = await supabase.functions.invoke("employee-access", { body: payload });
  if (!error) return data;
  let code = "FAILED";
  try {
    code = (await error.context?.json?.())?.code || code;
  } catch {
    /* body not JSON */
  }
  throw Object.assign(new Error(code), { code });
}
export const accessErrorText = (e) => tr(accessErrors[e?.code] || "Не вдалося виконати дію. Спробуйте ще раз.");

