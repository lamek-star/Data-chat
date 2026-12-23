import "./polyfills.js"; // first: older phones need these before anything runs
import React from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "framer-motion";
import App from "./App.jsx";
import { UpdatePrompt } from "./UpdatePrompt.jsx";
import "./styles.css";
import "./theme.css";
// Ge'ez script (Amharic, Tigrinya). Loaded only when such letters are on screen.
import "@fontsource/noto-sans-ethiopic/ethiopic-400.css";
import "@fontsource/noto-sans-ethiopic/ethiopic-600.css";
import "@fontsource/noto-sans-ethiopic/ethiopic-700.css";
// Arabic script. Loaded only when Arabic letters are on screen.
import "@fontsource/noto-sans-arabic/arabic-400.css";
import "@fontsource/noto-sans-arabic/arabic-600.css";
import "@fontsource/noto-sans-arabic/arabic-700.css";
import { applyDocumentLanguage } from "./i18n/index.js";
applyDocumentLanguage();
createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <MotionConfig
      reducedMotion="user"
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
    >
      <App />
      <UpdatePrompt />
    </MotionConfig>
  </React.StrictMode>,
);
if ("serviceWorker" in navigator && import.meta.env.PROD)
  // updateViaCache "none": always fetch sw.js fresh when checking for updates.
  navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
