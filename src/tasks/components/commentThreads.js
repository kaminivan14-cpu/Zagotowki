// РБ-021 replies (202611280001): groups COMMENT_ADDED events into one-level threads in creation order. A reply carries
// `metadata.reply_to` (the thread's top-level comment). When that comment is outside the loaded activity window, the
// thread starts with the server's `reply_to` summary (`stub`: id, author, time, deleted flag, text unless deleted).
// A deleted top-level comment stays in its thread (rendered as «Коментар видалено») and keeps its replies.
export function commentThreads(events) {
  const all = events.filter((e) => e.event_type === "COMMENT_ADDED").sort((a, b) => a.id - b.id),
    byId = new Map(all.map((c) => [c.id, c])),
    threads = new Map();
  for (const c of all) {
    const root = c.metadata?.reply_to;
    if (root == null) {
      if (!threads.has(c.id)) threads.set(c.id, { id: c.id, comment: c, replies: [] });
      else threads.get(c.id).comment = c;
      continue;
    }
    if (!threads.has(root)) threads.set(root, { id: root, comment: byId.get(root) || null, stub: byId.has(root) ? null : c.reply_to || { id: root }, replies: [] });
    threads.get(root).replies.push(c);
  }
  return [...threads.values()].sort((a, b) => a.id - b.id);
}
