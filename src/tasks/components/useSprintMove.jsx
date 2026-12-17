import { useState } from "react";
import { countLabel, tr } from "../../i18n/runtime";
import { read, errorText } from "../client";
import TasksConfirmationDialog from "./ui/TasksConfirmationDialog";
import { moveTargets, sprintTitle, dmy, localDay } from "../sprints";
import { SUBTASK_FORMS, tasksCount } from "./sprintConfig";
// Move flow shared by drag-and-drop, «Перемістити в спринт…» and the bulk action (РБ-043 / РБ-046): the server preview
// says what would move; refusals are explained (П-22 …), Backlog asks before clearing deadlines (У-039 / У-052); the
// command re-checks everything (edit right, closed sprint, status rules).
export function useSprintMove({ run, sprints, today, zone, rowsById }) {
  const [state, setState] = useState(null);
  const targets = moveTargets(sprints || [], today);
  const title = (target) => (target === "backlog" ? tr("Беклог") : sprintTitle(targets.find((s) => s.id === target)));
  async function perform(ids, target, confirm) {
    let failure = null;
    const opts = { onError: (e) => (failure = e) };
    const root = ids.length === 1 ? rowsById?.get(ids[0]) : null;
    const ok = root
      ? await run("sprint_move", { task_id: root.id, version: root.version, sprint: target, ...(confirm ? { confirm: true } : {}) }, opts)
      : await run("sprint_move_bulk", { task_ids: ids, sprint: target, ...(confirm ? { confirm: true } : {}) }, opts);
    if (ok) setState(null);
    else setState((s) => ({ ...(s || { ids, target }), kind: "error", error: failure ? errorText(failure) : tr("Дію ще не завершено.") }));
  }
  async function request(ids, target) {
    if (!ids?.length) return;
    let preview;
    try {
      preview = await read("tasks_sprint_move_preview", { p_query: { task_ids: ids, sprint: target } });
    } catch (e) {
      setState({ ids, target, kind: "error", error: errorText(e) });
      return;
    }
    const toBacklog = target === "backlog";
    const refusal = !preview.target_open
      ? tr("Цей спринт уже завершено: у нього не можна переносити завдання.")
      : preview.closed.length
        ? tr("Виконані та скасовані завдання лишаються у спринті, де їх завершили.")
        : preview.denied.length
          ? tr("Немає права редагувати частину завдань: {ids}.", { ids: preview.denied.map((x) => `#${x}`).join(", ") })
          : toBacklog && preview.active_state.length
            ? tr("Спочатку поверніть завдання у «До виконання»: {ids}.", { ids: preview.active_state.map((x) => `#${x}`).join(", ") })
            : toBacklog && preview.generated.length
              ? tr("Беклог недоступний для періодичних завдань і кроків процесів.")
              : !toBacklog && preview.unassigned.length
                ? tr("Щоб перенести завдання з беклогу у спринт, оберіть виконавця: {ids}.", { ids: preview.unassigned.map((x) => `#${x}`).join(", ") })
                : null;
    if (refusal) {
      setState({ ids, target, kind: "refuse", error: refusal });
      return;
    }
    if (!preview.task_ids.length) return; // already there
    if (toBacklog && (preview.with_deadline > 0 || preview.subtasks > 0)) {
      setState({ ids, target, kind: "confirm", preview });
      return;
    }
    await perform(ids, target, false);
  }
  const dialog =
    state && state.kind !== "choose" ? (
      <TasksConfirmationDialog
        title={state.kind === "confirm" ? tr("Перенести в беклог?") : tr("Перенесення в «{name}»", { name: title(state.target) })}
        text={
          state.kind === "confirm"
            ? backlogText(state.preview, zone)
            : state.error
        }
        details={
          state.kind === "confirm" && state.preview.subtasks > 0 ? (
            <p>
              {tr("Разом із завданням у беклог перейдуть {n}; дедлайни буде очищено.", { n: countLabel(state.preview.subtasks, SUBTASK_FORMS) })}
            </p>
          ) : null
        }
        confirmLabel={state.kind === "confirm" ? tr("Перенести") : tr("Зрозуміло")}
        informational={state.kind !== "confirm"}
        onConfirm={state.kind === "confirm" ? () => void perform(state.ids, state.target, true) : () => setState(null)}
        onCancel={() => setState(null)}
      />
    ) : null;
  return { request, dialog, targets, title, choose: (ids) => setState({ ids, kind: "choose" }), choosing: state?.kind === "choose" ? state : null, close: () => setState(null) };
}
function backlogText(preview, zone) {
  const own = preview.roots.length === 1 ? preview.roots[0] : null;
  if (own?.deadline_at)
    return tr("Дедлайн {date} буде очищено, бо в беклозі завдання не мають дедлайну. Перенести?", { date: dmy(localDay(own.deadline_at, zone)) });
  if (preview.with_deadline > 0)
    return tr("Дедлайни {n} буде очищено, бо в беклозі завдання не мають дедлайну. Перенести?", { n: tasksCount(preview.with_deadline) });
  return tr("Завдання перейдуть у беклог. Перенести?");
}

