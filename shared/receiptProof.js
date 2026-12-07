// In-person receipt confirmation codes, shared by the app (src/Receipts.jsx)
// and the server (shared/receipts.js) so both build exactly the same signed text.
//
//  DCR1:<base64url JSON>  the sender's question: reference, amount, currency,
//                         a one-time code (nonce), sender id and name.
//  DCR2:<base64url JSON>  the receiver's answer: the same values, received or
//                         not, receiver id/name, key id, time and an ECDSA
//                         P-256 signature made on the receiver's phone.

const b64url = (text) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (text) => {
  const s = String(text).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s.padEnd(Math.ceil(s.length / 4) * 4, "="));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

export function encodeCode(prefix, data) {
  return `${prefix}:${b64url(JSON.stringify(data))}`;
}

/** Returns the parsed object, or null if the text isn't a code with this prefix. */
export function decodeCode(prefix, text) {
  const raw = String(text ?? "").trim();
  if (!raw.toUpperCase().startsWith(`${prefix}:`)) return null;
  try {
    const data = JSON.parse(unb64url(raw.slice(prefix.length + 1)));
    return data && typeof data === "object" ? data : null;
  } catch {
    return null;
  }
}

/** The exact text the receiver's phone signs (and the server verifies). */
export function answerMessage({ r, a, c, n, ok, u, t }) {
  return ["DCR2", r, String(a), c, n, ok ? "1" : "0", u, String(t)].join("|");
}

// Raw bytes straight to base64url (not through UTF-8: bytes above 127 would grow).
export const signatureToB64 = (buffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const signatureFromB64 = (text) => Uint8Array.from(atob(String(text).replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(String(text).length / 4) * 4, "=")), (c) => c.charCodeAt(0));
