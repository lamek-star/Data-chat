/**
 * This phone's signing key for in-person receipt answers (shared/receiptOffline.js).
 * An ECDSA P-256 key pair made on the phone; the private key is created
 * non-extractable and kept in IndexedDB, so it can sign but never be read or
 * copied off the phone. Only the public half is sent to the server.
 */
const DB = "datachat-keys";
const STORE = "keys";

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function withStore(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** The key for this account on this phone, made on first use. */
export async function getDeviceKey(userId) {
  const id = `receipt-${userId}`;
  const found = await withStore("readonly", (s) => s.get(id));
  if (found?.privateKey) return found;
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const record = {
    id,
    keyId: `k${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`,
    privateKey: pair.privateKey,
    publicJwk: { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y },
  };
  await withStore("readwrite", (s) => s.put(record));
  return record;
}

export async function signWithDeviceKey(userId, text) {
  const key = await getDeviceKey(userId);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key.privateKey, new TextEncoder().encode(text));
  return { keyId: key.keyId, signature: sig };
}
