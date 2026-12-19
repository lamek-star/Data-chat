/**
 * Shrinks a phone photo before QR decoding. Full-size camera photos (12+ MP)
 * often fail to decode, and are slow on low-end phones; ~1600 px is plenty.
 * Returns the original file when it is already small or can't be drawn.
 */
export async function downscaleImage(file, maxSide = 1600) {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    if (scale === 1) {
      bitmap.close?.();
      return file;
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    return blob ? new File([blob], "scan.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

// ---------------------------------------------------------- chat photos --

/**
 * Largest photo a chat message may carry, as a data URL. A message travels
 * as one JSON payload and the server refuses anything over 1.5 MB
 * (shared/data.js MAX_MESSAGE_BYTES), so this leaves room for the rest.
 */
export const MAX_CHAT_IMAGE_CHARS = 900_000;

// Bigger first; each step is smaller and softer until the photo fits.
const CHAT_IMAGE_STEPS = [
  [1600, 0.82],
  [1600, 0.68],
  [1280, 0.68],
  [1024, 0.62],
  [800, 0.6],
];

/**
 * Turns a picked or camera photo into a JPEG data URL small enough to send
 * in a chat message. Throws a readable Error when the file isn't a picture
 * this device can open.
 */
export async function photoForChat(file) {
  if (!file || !/^image\//.test(file.type || "")) throw new Error("Choose a photo or picture.");
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This picture can't be opened on this device.");
  }
  try {
    for (const [maxSide, quality] of CHAT_IMAGE_STEPS) {
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d");
      // JPEG has no transparency: put see-through PNGs on white, not black.
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL("image/jpeg", quality);
      if (url.length <= MAX_CHAT_IMAGE_CHARS) return { url, width: canvas.width, height: canvas.height };
    }
  } finally {
    bitmap.close?.();
  }
  throw new Error("This picture is too large to send.");
}

const CHAT_IMAGE_URL = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

/**
 * The only picture a chat bubble will show: an inline JPEG/PNG/WebP data URL
 * within the size limit. A message comes from another member's device, so a
 * web address (a tracking pixel) or any other scheme is never loaded.
 */
export function safeChatImage(url) {
  return typeof url === "string" && url.length <= MAX_CHAT_IMAGE_CHARS && CHAT_IMAGE_URL.test(url) ? url : null;
}
