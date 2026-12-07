/**
 * Saves a file the member asked for (CSV export, backup, account data...).
 *
 * Browsers: the usual download. The Android app: an invisible download link
 * does nothing inside its WebView, so the file is written to the app's cache
 * and Android's share sheet opens (Save to Files, Drive, WhatsApp, email...).
 *
 * Returns "downloaded", "shared", "cancelled" or throws with a readable message.
 */
import { Capacitor } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

const safeName = (name) => String(name || "datachat-file").replace(/[^a-z0-9._-]/gi, "-").slice(0, 120);

async function blobToBase64(blob) {
  const buffer = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < buffer.length; i += 0x8000) binary += String.fromCharCode(...buffer.subarray(i, i + 0x8000));
  return btoa(binary);
}

export async function saveFile(filename, content, type = "text/plain;charset=utf-8") {
  const name = safeName(filename);
  const blob = content instanceof Blob ? content : new Blob([content], { type });

  if (Capacitor.isNativePlatform()) {
    if (!Capacitor.isPluginAvailable("Filesystem") || !Capacitor.isPluginAvailable("Share"))
      throw new Error("Update DataChat to the latest version to save files on this phone.");
    const textual = typeof content === "string";
    const written = await Filesystem.writeFile({
      path: `exports/${name}`,
      data: textual ? content : await blobToBase64(blob),
      directory: Directory.Cache,
      recursive: true,
      ...(textual ? { encoding: Encoding.UTF8 } : {}),
    });
    try {
      await Share.share({ title: name, dialogTitle: `Save ${name}`, files: [written.uri] });
      return "shared";
    } catch (error) {
      if (/cancel/i.test(String(error?.message || error))) return "cancelled";
      throw error;
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoking at once can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "downloaded";
}
