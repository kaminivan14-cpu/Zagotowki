import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import LanguageSwitcher from "./i18n";
import AuthGate from "./auth/AuthGate.jsx";
import { trackFocusModality } from "./ui/focusModality.js";
import { isWorkEntry, normalizeWorkPath } from "./workEntry.js";

trackFocusModality();
// РБ-040: /robota/<anything> is the Work application only — normalised before sign-in as well
if (isWorkEntry()) {
  normalizeWorkPath();
  document.title = "Робота";
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <LanguageSwitcher />
    <AuthGate />
  </StrictMode>,
);
