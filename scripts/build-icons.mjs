// Builds every DataChat icon from one vector design: the Android launcher
// icons (legacy, round, adaptive foreground), the web app icons (manifest,
// maskable, Apple touch, favicon) and the master SVGs in branding/.
//
//   node scripts/build-icons.mjs <path to playwright's index.mjs>
//
// The mark: two speech bubbles (a conversation) and a shield with a check
// (secure, confirmed), in the app's smoked-glass palette with the peach accent.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");

// The glyph is drawn in a 600 x 600 box; `s` scales it, centred on 1024 x 1024.
function glyph(s) {
  const t = 512 - 300 * s;
  // Small nudge up and right: the big peach bubble weighs the mark to the lower left.
  const dx = 14 * s, dy = -14 * s;
  return `
  <g transform="translate(${t + dx} ${t + dy}) scale(${s})">
    <mask id="gap" maskUnits="userSpaceOnUse" x="-50" y="-50" width="700" height="700">
      <rect x="-50" y="-50" width="700" height="700" fill="#fff"/>
      <g fill="#000" stroke="#000" stroke-width="30" stroke-linejoin="round">
        <circle cx="250" cy="330" r="230"/><path d="M118 505 L58 592 L205 540 Z"/>
      </g>
    </mask>
    <g mask="url(#gap)" fill="url(#cream)">
      <circle cx="372" cy="232" r="198"/>
      <path d="M478 372 L566 470 L420 418 Z" stroke="url(#cream)" stroke-width="10" stroke-linejoin="round"/>
    </g>
    <g fill="url(#peach)">
      <circle cx="250" cy="330" r="230"/>
      <path d="M118 505 L58 592 L205 540 Z" stroke="url(#peach)" stroke-width="10" stroke-linejoin="round"/>
    </g>
    <path d="M250 214 L346 250 L346 330 C346 398 304 444 250 466 C196 444 154 398 154 330 L154 250 Z" fill="#1c1512"/>
    <path d="M250 214 L346 250 L346 330 C346 398 304 444 250 466 C196 444 154 398 154 330 L154 250 Z" fill="none" stroke="rgba(255,236,220,.14)" stroke-width="5"/>
    <polyline points="202,338 238,374 302,298" fill="none" stroke="#f7c19c" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>
  </g>`;
}

const defs = `
  <defs>
    <linearGradient id="peach" x1="0" y1="0" x2="0.35" y2="1">
      <stop offset="0" stop-color="#f9caa8"/><stop offset="1" stop-color="#e58b5c"/>
    </linearGradient>
    <linearGradient id="cream" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f6f0ea"/><stop offset="1" stop-color="#d9cfc5"/>
    </linearGradient>
    <linearGradient id="bg" x1="0.2" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#2d221c"/><stop offset="1" stop-color="#0c0a09"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.22" cy="0.12" r="0.75">
      <stop offset="0" stop-color="#f2a679" stop-opacity=".30"/><stop offset="1" stop-color="#f2a679" stop-opacity="0"/>
    </radialGradient>
  </defs>`;

// Background shape painted twice: the dark gradient, then the peach glow.
const background = (shape) => shape.replace("FILL", "url(#bg)") + shape.replace("FILL", "url(#glow)");
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">${defs}${body}</svg>`;

const VARIANTS = {
  // Rounded square: web icons, favicon, legacy Android launcher, store listing.
  full: svg(background(`<rect width="1024" height="1024" rx="230" fill="FILL"/>`) + glyph(1.08)),
  // Full-bleed square, mark inside the 80% safe circle: "maskable" web icon.
  maskable: svg(background(`<rect width="1024" height="1024" fill="FILL"/>`) + glyph(0.98)),
  // Circle: Android's round launcher icon.
  round: svg(background(`<circle cx="512" cy="512" r="512" fill="FILL"/>`) + glyph(1.16)),
  // Transparent, inside the adaptive icon's safe zone (its background is a color resource).
  foreground: svg(glyph(0.82)),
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
