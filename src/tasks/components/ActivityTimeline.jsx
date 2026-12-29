import { tr } from "../../i18n/runtime";
import { events as eventLabels, eventReason } from "../labels.uk";
import { instantLabel } from "../dateTime";
import PersonAvatar from "../employees/PersonAvatar";
import TasksButton from "./ui/TasksButton";
import { eventChanges, groupByDay, stage5Details } from "../activity";
import { sprintName, sprintPathLabel } from "../sprintHistory";
const departmentLabel = (d) => (d?.name ? `${d.name}${d.archived ? ` ${tr("(архів)")}` : ""}` : tr("Не вказано"));
// membership changes without an event of their own (status command from Backlog, reopen, restore, …)
const membershipEvents = (path = []) =>
  path
    .filter((m) => m.reason !== "created" && !m.has_event)
    .map((m) => ({
      id: `m${m.id}`,
      event_type: "TASK_SPRINT_CHANGED",
      actor: m.actor || null,
      created_at: m.at,
      metadata: { from_sprint: m.from || null, to_sprint: m.to || null, sprint_reason: m.reason, automatic: !m.actor, membership: true },
    }));
const AUTO = { rollover: "Автоматично перенесено зі спринту {from} у {to}", partial_parent: "Перенесено в спринт {to} разом із відкритими підзавданнями (без «↪»)", bootstrap: "Початковий розподіл по спринтах: {to}" };
// Chronological, immutable activity (РБ-013): actor, action, time and old → new values where recorded.
export default function ActivityTimeline({ events, zone, people, categories, onMore, busy, hasMore, sprintPath }) {
  const all = [...events, ...membershipEvents(sprintPath)].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || String(b.id).localeCompare(String(a.id), undefined, { numeric: true }));
  const groups = groupByDay(all, zone);
  const path = sprintPathLabel(sprintPath);
  if (!all.length) return <p className="tk-muted">{tr("Подій поки немає.")}</p>;
  return (
    <div className="task-activity">
      {path && (
        <p className="task-sprint-path">
          <strong>{tr("Шлях по спринтах")}:</strong> {path}
        </p>
      )}
      {groups.map((g) => (
        <section key={g.day} className="task-activity-day">
          <h4>{g.day}</h4>
          <ol className="task-timeline">
            {g.items.map((e) => {
              const changes = e.metadata?.membership ? [] : eventChanges(e, { zone, people, categories });
              const sprintMove = e.metadata && ("from_sprint" in e.metadata || "to_sprint" in e.metadata);
              const system = e.metadata?.automatic && (e.event_type === "TASK_SPRINT_CHANGED" || e.metadata?.reason === "sprint_bootstrap");
              const autoText = system && AUTO[e.metadata.sprint_reason] ? tr(AUTO[e.metadata.sprint_reason], { from: sprintName(e.metadata.from_sprint), to: sprintName(e.metadata.to_sprint) }) : null;
              return (
                <li key={e.id} className={`task-activity-item kind-${e.event_type.toLowerCase()}`}>
                  <PersonAvatar person={system ? { name: tr("Система") } : e.actor || { name: "?" }} size={28} />
                  <div className="task-activity-body">
                    <p>
                      <strong>{system ? tr("Система") : e.actor?.name || tr("Система")}</strong> ·{" "}
                      {autoText || (e.event_type === "COMMENT_ADDED" && e.metadata?.reply_to ? tr("Відповідь на коментар") : eventLabels[e.event_type] || tr("Зміна завдання"))}
                      {e.metadata?.reason && !e.metadata?.text && e.event_type !== "TASK_STATUS_CHANGED" && <span className="tk-muted"> · {eventReason(e.metadata.reason)}</span>}
                      {e.metadata?.file?.name && <span className="tk-muted"> · {e.metadata.file.name}</span>}
                      {e.metadata?.item?.text && e.event_type !== "CHECKLIST_ITEM_EDITED" && <span className="tk-muted"> · {e.metadata.item.text}</span>}
                      <time dateTime={e.created_at}>{instantLabel(e.created_at, zone)}</time>
                    </p>
                    {e.metadata?.text && <blockquote className="task-activity-comment">{e.metadata.text}</blockquote>}
                    {/* РБ-032: optional reason of «Призупинено» / «Скасовано», kept with the status event */}
                    {e.event_type === "TASK_STATUS_CHANGED" && e.metadata?.reason && (
                      <blockquote className="task-activity-comment">
                        {tr("Причина")}: {e.metadata.reason}
                      </blockquote>
                    )}
                    {sprintMove && !autoText && (
                      <dl className="task-activity-changes">
                        <div>
                          <dt>{tr("Спринт")}</dt>
                          <dd>
                            <s>{sprintName(e.metadata.from_sprint)}</s> → <b>{sprintName(e.metadata.to_sprint)}</b>
                          </dd>
                        </div>
                        {e.metadata.deadline_cleared && (
                          <div>
                            <dt>{tr("Дедлайн очищено")}</dt>
                            <dd>
                              <s>{instantLabel(e.metadata.deadline_cleared, zone)}</s>
                            </dd>
                          </div>
                        )}
                      </dl>
                    )}
                    {e.event_type === "TASK_DEPARTMENT_CHANGED" && (
                      <dl className="task-activity-changes">
                        <div>
                          <dt>{tr("Відділ")}</dt>
                          <dd>
                            <s>{departmentLabel(e.metadata?.from)}</s> → <b>{departmentLabel(e.metadata?.to)}</b>
                          </dd>
                        </div>
                      </dl>
                    )}
                    {stage5Details(e).length > 0 && (
                      <dl className="task-activity-changes">
                        {stage5Details(e).map((c, i) => (
                          <div key={i}>
                            <dt>{c.label}</dt>
                            <dd>
                              {c.from != null && (
                                <>
                                  <s>{c.from}</s> →{" "}
                                </>
                              )}
                              <b>{c.to}</b>
                            </dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    {e.event_type === "COMMENT_ADDED" && e.metadata?.deleted && <p className="tk-muted task-activity-comment">{tr("Коментар видалено")}</p>}
                    {e.event_type === "CHECKLIST_ITEM_EDITED" && (
                      <dl className="task-activity-changes">
                        <div>
                          <dt>{tr("Пункт чек-листа")}</dt>
                          <dd>
                            <s>{e.metadata.old_text}</s> → <b>{e.metadata.new_text}</b>
                          </dd>
                        </div>
                      </dl>
                    )}
                    {changes.length > 0 && (
                      <dl className="task-activity-changes">
                        {changes.map((c) => (
                          <div key={c.key}>
                            <dt>{c.label}</dt>
                            <dd>
                              <s>{c.from}</s> → <b>{c.to}</b>
                            </dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      {hasMore && (
        <TasksButton size="sm" variant="ghost" icon="history" disabled={busy} onClick={onMore}>
          {tr("Раніші події")}
        </TasksButton>
      )}
    </div>
  );
}
