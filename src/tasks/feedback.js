import { createContext } from "react";
export const TaskFeedback = createContext({
  error: "",
  retry: () => {},
  // Clears the module-level command error (used by dialogs whose own session produced it, when they close).
  clearError: () => {},
  busy: false,
});
