// Makes the app window's icons from the screen's own icon (src/web/public/favicon.svg).
// Run it again after that drawing changes: node scripts/make-icons.mjs
//
// It writes assets/icon.png (512 px), assets/tray.png (32 px) and assets/icon.ico,
// which holds the sizes Windows asks for. For a phone that installs Cerberus as an
// app it writes app-192.png, app-512.png and app-cut.png beside the drawing. An .ico file is a small list of
// pictures; each one here is stored as a PNG, which Windows has read since Vista.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const svg = readFileSync(join(root, "src", "web", "public", "favicon.svg"), "utf8");
const out = join(root, "assets");
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage();

async function png(size, drawing = svg) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${drawing}`,
  );
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}

function ico(pictures) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2); // an icon
  header.writeUInt16LE(pictures.length, 4);
  const entries = [];
  let at = 6 + 16 * pictures.length;
  for (const { size, data } of pictures) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0); // 0 means 256
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt16LE(1, 4); // colour planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(at, 12);
    at += data.length;
    entries.push(entry);
  }
  return Buffer.concat([header, ...entries, ...pictures.map((p) => p.data)]);
}

writeFileSync(join(out, "icon.png"), await png(512));
writeFileSync(join(out, "tray.png"), await png(32));
const sizes = [16, 24, 32, 48, 64, 128, 256];
const pictures = [];
for (const size of sizes) pictures.push({ size, data: await png(size) });
writeFileSync(join(out, "icon.ico"), ico(pictures));

// A phone may cut an app's icon to a circle or any other shape, and promises to keep
// only the middle four fifths. So this one has no corners of its own and a smaller drawing.
const cut = svg.replace(/ rx="[^"]*"/, "").replace(/(<circle[\s\S]*)(<\/svg>)/, '<g transform="translate(16 16) scale(0.8) translate(-16 -16)">$1</g>$2');
const web = join(root, "src", "web", "public");
writeFileSync(join(web, "app-192.png"), await png(192));
writeFileSync(join(web, "app-512.png"), await png(512));
writeFileSync(join(web, "app-cut.png"), await png(512, cut));
await browser.close();
console.log(`  Wrote icon.png, tray.png and icon.ico (${sizes.join(", ")} px) to ${out}, and a phone's three to ${web}`);
