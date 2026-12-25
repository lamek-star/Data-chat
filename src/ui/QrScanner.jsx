/**
 * Full-screen camera QR scanner in DataChat's look. Calls onResult(text)
 * with the first code it reads, then closes. Works offline.
 */
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Html5Qrcode } from "html5-qrcode";
import { X } from "lucide-react";
import { useBack } from "../backStack";

import { tx } from "../i18n/index.js";
let counter = 0;

export function QrScanner({ title = "Scan a QR code", hint, onResult, close }) {
  useBack(true, close);
  const [id] = useState(() => `qr-scanner-${++counter}`);
  const [error, setError] = useState("");
  const scannerRef = useRef(null);
  const doneRef = useRef(false);

  useEffect(() => {
    let alive = true;
    const scanner = new Html5Qrcode(id);
    scannerRef.current = scanner;
    scanner
      .start(
        { facingMode: "environment" },
        { fps: 10, qrbox: (w, h) => ({ width: Math.floor(Math.min(w, h) * 0.75), height: Math.floor(Math.min(w, h) * 0.75) }) },
        async (text) => {
          if (doneRef.current) return;
          doneRef.current = true;
          await scanner.stop().catch(() => {});
          onResult(text);
        },
        () => {},
      )
      .catch((e) => {
        if (!alive) return;
        const refused = /NotAllowed|Permission/i.test(`${e?.name} ${e?.message || e}`);
        setError(refused ? tx("Camera access was refused. Allow the camera for DataChat in your phone's settings.") : tx("The camera could not start on this device."));
      });
    return () => {
      alive = false;
      scanner.isScanning && scanner.stop().catch(() => {});
    };
  }, [id]);

  return createPortal(
    <div className="qr-scanner" role="dialog" aria-modal="true" aria-label={title}>
      <div className="qr-scanner-head">
        <b>{title}</b>
        <button className="icon-btn" onClick={close} aria-label={tx("Close scanner")}>
          <X size={18} />
        </button>
      </div>
      <div id={id} className="qr-scanner-camera" />
      {hint && !error && <p className="qr-scanner-hint">{hint}</p>}
      {error && <p className="qr-scanner-error">{error}</p>}
    </div>,
    document.body,
  );
}
