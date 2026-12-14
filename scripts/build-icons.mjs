// Builds every DataChat icon from one vector design: the Android launcher
// icons (legacy, round, adaptive foreground), the web app icons (manifest,
// maskable, Apple touch, favicon) and the master SVGs in branding/.
//
//   node scripts/build-icons.mjs <path to playwright's index.mjs>
//
// The mark: a "D" that is also a chat bubble, with a check cut out of it,
// in the app's smoked-glass palette with the peach accent.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");

// The mark: one bold shape, a "D" that is also a chat bubble (DataChat,
// conversation), with a check cut out of it (confirmed, trusted). Drawn in a
// 600 x 600 box; `s` scales it, centred on 1024 x 1024. The check is a real
// cut-out (mask), so it shows whatever is behind the mark.
// The left side stays a straight, short upright (so it reads as a D, not a P);
// the bubble's tail comes out from under the bowl.
const D_BUBBLE = "M150 70 H300 A190 190 0 0 1 300 450 H258 L150 530 Q130 544 134 522 L152 450 Q110 450 110 410 V110 Q110 70 150 70 Z";
const CHECK = "205,262 268,325 392,195";
function glyph(s, id = "g") {
  const t = 512 - 300 * s;
  return `
  <g transform="translate(${t} ${t}) scale(${s})">
    <mask id="cut-${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="600" height="600">
      <rect width="600" height="600" fill="#fff"/>
      <polyline points="${CHECK}" fill="none" stroke="#000" stroke-width="64" stroke-linecap="round" stroke-linejoin="round"/>
    </mask>
    <path d="${D_BUBBLE}" fill="url(#peach)" mask="url(#cut-${id})"/>
    <path d="${D_BUBBLE}" fill="url(#sheen)" mask="url(#cut-${id})"/>
  </g>`;
}

const defs = `
  <defs>
    <linearGradient id="peach" x1="0.1" y1="0" x2="0.6" y2="1">
      <stop offset="0" stop-color="#fbd0b0"/><stop offset=".55" stop-color="#f2a679"/><stop offset="1" stop-color="#df8150"/>
    </linearGradient>
    <linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="bg" x1="0.15" y1="0" x2="0.85" y2="1">
      <stop offset="0" stop-color="#2a201b"/><stop offset="1" stop-color="#0d0a09"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.42" r="0.6">
      <stop offset="0" stop-color="#f2a679" stop-opacity=".16"/><stop offset="1" stop-color="#f2a679" stop-opacity="0"/>
    </radialGradient>
  </defs>`;

// Background shape painted twice: the dark gradient, then the peach glow.
const background = (shape) => shape.replace("FILL", "url(#bg)") + shape.replace("FILL", "url(#glow)");
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">${defs}${body}</svg>`;

const VARIANTS = {
  // Rounded square: web icons, favicon, legacy Android launcher, store listing.
  full: svg(background(`<rect width="1024" height="1024" rx="230" fill="FILL"/>`) + glyph(1.12, "full")),
  // Full-bleed square, mark inside the 80% safe circle: "maskable" web icon.
  maskable: svg(background(`<rect width="1024" height="1024" fill="FILL"/>`) + glyph(1.0, "mask")),
  // Circle: Android's round launcher icon.
  round: svg(background(`<circle cx="512" cy="512" r="512" fill="FILL"/>`) + glyph(1.15, "round")),
  // Transparent, inside the adaptive icon's safe zone (its background is a color resource).
  foreground: svg(glyph(0.84, "fg")),
  // The mark alone on transparent, for light or photo backgrounds.
  mark: svg(glyph(1.6, "mark")),
};

const outputs = [];
const add = (variant, size, file) => outputs.push({ variant, size, file });
for (const [density, scale] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  const dir = `android/app/src/main/res/mipmap-${density}`;
  add("full", 48 * scale, `${dir}/ic_launcher.png`);
  add("round", 48 * scale, `${dir}/ic_launcher_round.png`);
  add("foreground", 108 * scale, `${dir}/ic_launcher_foreground.png`);
}
add("full", 512, "public/icons/icon-512.png");
add("full", 192, "public/icons/icon-192.png");
add("maskable", 512, "public/icons/maskable-512.png");
add("maskable", 180, "public/icons/apple-touch-icon.png");
add("full", 32, "public/icons/favicon-32.png");
add("full", 96, "public/assets/email-logo.png"); // notification icon and email header
add("full", 512, "public/assets/datachat-logo.png"); // in-app logo: sidebar, sign-in, admin
add("full", 1024, "branding/datachat-icon-1024.png");

const [, , playwrightPath] = process.argv;
if (!playwrightPath) throw new Error("Usage: node scripts/build-icons.mjs <path to playwright index.mjs>");

mkdirSync(path.join(root, "branding"), { recursive: true });
mkdirSync(path.join(root, "public/icons"), { recursive: true });
for (const [name, markup] of Object.entries(VARIANTS)) writeFileSync(path.join(root, `branding/datachat-icon-${name}.svg`), markup);
writeFileSync(path.join(root, "public/icons/favicon.svg"), VARIANTS.full);

const { chromium } = await import(pathToFileURL(playwrightPath).href);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
for (const { variant, size, file } of outputs) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${VARIANTS[variant].replace('width="1024" height="1024"', `width="${size}" height="${size}"`)}</body></html>`,
  );
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  await page.screenshot({ path: path.join(root, file), omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  console.log(`${file} (${size}px)`);
}
await browser.close();
