import React, { useState } from "react";
import { RefreshCw } from "lucide-react";
import { tx } from "./i18n/index.js";
import { applyUpdate, useAppUpdate } from "./appUpdate.js";

/** "A new version is ready" bar, shown on every screen (sign-in included). */
export function UpdatePrompt() {
  const { available, later } = useAppUpdate();
  const [busy, setBusy] = useState(false);
  if (!available) return null;
  return (
    <div className="update-prompt" role="status" aria-live="polite">
      <RefreshCw size={20} aria-hidden="true" />
      <span>
        <b>{tx("A new version of DataChat is ready")}</b>
        <small>{tx("Update to get the latest fixes.")}</small>
      </span>
      <button type="button" className="update-later" onClick={later} disabled={busy}>
        {tx("Later")}
      </button>
      <button
        type="button"
        className="update-now"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          applyUpdate();
        }}
      >
        {busy ? tx("Updating…") : tx("Update now")}
      </button>
    </div>
  );
}
