// Older Android phones (many Huawei models) keep an old web engine that never
// updates. These fill in the few newer functions DataChat and its libraries
// call. The build already lowers newer syntax and CSS (vite.config.js).
if (typeof crypto !== "undefined" && !crypto.randomUUID)
  crypto.randomUUID = () => {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  };

const define = (target, name, value) => {
  if (!target[name]) Object.defineProperty(target, name, { value, writable: true, configurable: true });
};
define(Object, "hasOwn", (object, key) => Object.prototype.hasOwnProperty.call(object, key));
for (const type of [Array, String])
  define(type.prototype, "at", function at(index) {
    const i = Math.trunc(index) || 0;
    return this[i < 0 ? this.length + i : i];
  });
define(String.prototype, "replaceAll", function replaceAll(search, replacement) {
  if (search instanceof RegExp) return this.replace(search, replacement);
  return this.replace(new RegExp(String(search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"), replacement);
});

// The visible screen height, for engines without the CSS "dvh" unit
// (theme.css uses --dvh). Kept right when the keyboard or address bar moves.
if (typeof window !== "undefined" && !window.CSS?.supports?.("height", "1dvh")) {
  const measure = () => document.documentElement.style.setProperty("--dvh", `${window.innerHeight / 100}px`);
  measure();
  window.addEventListener("resize", measure);
}
