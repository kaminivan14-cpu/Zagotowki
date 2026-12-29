import { useEffect, useState } from "react";
import { read, errorText } from "../client";
import { inlineCommand } from "../inlineEdit";
// РБ-072 / РБ-074 / РБ-077: what the editable cells, the bulk bar and the tag picker of a list page need — the choice
// lists (active records only, У-055; every record for the chips of historical references), the save of one field through
// the card's command, tag creation (tags.create) and the page's message for a refused change.
export function useListEditing({ context, people, run, zone }) {
  const [directory, setDirectory] = useState(null),
    [message, setMessage] = useState("");
  useEffect(() => {
    let alive = true;
    read("tasks_people")
      .then((list) => alive && setDirectory(Array.isArray(list) ? list : null))
      .catch(() => alive && setDirectory(null));
    return () => {
      alive = false;
    };
  }, []);
  const caps = context.capabilities || [];
  const canCreateTag = caps.includes("tags.create") || caps.includes("dictionaries.manage");
  const save = async (row, field, value) => {
    let failure = null;
    const [action, args] = inlineCommand(row, field, value);
    const ok = await run(action, args, { onError: (e) => (failure = e) });
    if (ok) {
      setMessage("");
      return null;
    }
    const err = failure || new Error("PENDING_OPERATION");
    setMessage(`#${row.id} ${row.title}: ${errorText(err)}`);
    return err;
  };
  const createTag = async (name) => {
    let failure = null;
    const tag = await run("tag_create", { name }, { onError: (e) => (failure = e) });
    if (!tag) throw new Error(errorText(failure || new Error("PENDING_OPERATION")));
    return tag;
  };
  return {
    inline: {
      save,
      zone,
      people: people || [],
      directory: directory || null,
      categories: context.categories || [],
      categoryHistory: context.category_history || context.categories || [],
      departments: context.departments || [],
      departmentDirectory: context.department_directory || context.departments || [],
      tags: context.tags || [],
      tagDirectory: context.tag_directory || context.tags || [],
      canCreateTag,
      createTag,
    },
    message,
    clearMessage: () => setMessage(""),
  };
}
