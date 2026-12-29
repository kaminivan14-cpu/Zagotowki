import { useCallback, useState } from "react";
import { taskUrl, copyText } from "../taskUrl";
// РБ-075 «Копіювати посилання»: copy(task) writes the task's address; `state` feeds <CopyLinkFeedback> («Посилання
// скопійовано» only after the clipboard accepted it, otherwise the address for a manual copy).
export function useCopyLink() {
  const [state, setState] = useState(null);
  const copy = async (task) => {
    const url = taskUrl(task.id);
    const ok = await copyText(url);
    setState((old) => ({ ok, url, id: task.id, key: (old?.key || 0) + 1 }));
  };
  const clear = useCallback(() => setState(null), []);
  return { copy, state, clear };
}
