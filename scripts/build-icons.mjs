#!/usr/bin/env node
/**
 * Builds the full device icon suite (favicon.ico, PNG icons, Apple Touch Icon,
 * Android/PWA manifest icons including maskable, and in-app WebP icon) from
 * assets-src/valencia/new/app-icon.jpg.
 */
import sharp from "sharp";
import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const SRC = path.resolve("assets-src/valencia/new/app-icon.jpg");
const APP_DIR = path.resolve("src/app");
const PUB_ICONS = path.resolve("public/icons");

const hasSrc = await access(SRC).then(() => true, () => false);
if (!hasSrc) {
  console.error(
    "Missing local source icon: assets-src/valencia/new/app-icon.jpg\n" +
      "Pre-built favicon and PWA icons are already committed in src/app/ and public/icons/.\n" +
      "This script is only needed when regenerating icons from raw source files.",
  );
  process.exit(1);
}

/** Builds a valid multi-size ICO file from an array of PNG buffers. */
function packIco(entries) {
  const count = entries.length;
  const headerSize = 6 + count * 16;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(count, 4);

  let offset = headerSize;
  for (let i = 0; i < count; i++) {
    const { size, png } = entries[i];
    const o = 6 + i * 16;
    header[o] = size >= 256 ? 0 : size;
    header[o + 1] = size >= 256 ? 0 : size;
    header[o + 2] = 0; // palette
    header[o + 3] = 0; // reserved
    header.writeUInt16LE(1, o + 4); // color planes
    header.writeUInt16LE(32, o + 6); // bpp
    header.writeUInt32LE(png.length, o + 8);
    header.writeUInt32LE(offset, o + 12);
    offset += png.length;
  }
  return Buffer.concat([header, ...entries.map((e) => e.png)]);
}

/** Finds the inner dark cosmic square (cropping any outer white frame). */
async function cropFullBleedSquare(srcPath) {
  const { data, info } = await sharp(srcPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const isBorderWhite = (x, y) => {
    const o = (y * w + x) * 4;
    return data[o] > 210 && data[o + 1] > 210 && data[o + 2] > 210;
  };

  let top = 0;
  while (top < h / 4 && isBorderWhite(Math.floor(w / 2), top)) top++;
  let bottom = h - 1;
  while (bottom > (h * 3) / 4 && isBorderWhite(Math.floor(w / 2), bottom)) bottom--;
  let left = 0;
  while (left < w / 4 && isBorderWhite(left, Math.floor(h / 2))) left++;
  let right = w - 1;
  while (right > (w * 3) / 4 && isBorderWhite(right, Math.floor(h / 2))) right--;

  // Trim 3 extra px past any white anti-alias seam and keep exact 1:1 square
  const inset = 4;
  left = Math.min(w - 1, left + inset);
  top = Math.min(h - 1, top + inset);
  right = Math.max(left + 1, right - inset);
  bottom = Math.max(top + 1, bottom - inset);
  const side = Math.min(right - left + 1, bottom - top + 1);
  const cx = Math.floor((left + right - side) / 2);
  const cy = Math.floor((top + bottom - side) / 2);

  console.log(`Cropped master icon: ${w}x${h} -> ${side}x${side} at (${cx}, ${cy})`);
  return sharp(srcPath).ensureAlpha().extract({ left: cx, top: cy, width: side, height: side }).png().toBuffer();
}

await mkdir(PUB_ICONS, { recursive: true });
const master = await cropFullBleedSquare(SRC);

// Multi-size favicon.ico (16, 32, 48) — RGBA PNGs required by Turbopack/browsers
const icoSizes = [16, 32, 48];
const icoEntries = await Promise.all(
  icoSizes.map(async (size) => ({
    size,
    png: await sharp(master).ensureAlpha().resize(size, size, { kernel: "lanczos3" }).png({ compressionLevel: 9, palette: false }).toBuffer(),
  })),
);
await writeFile(path.join(APP_DIR, "favicon.ico"), packIco(icoEntries));

// Next.js App Router metadata convention icons
await sharp(master).resize(512, 512, { kernel: "lanczos3" }).png({ compressionLevel: 9 }).toFile(path.join(APP_DIR, "icon.png"));
await sharp(master).resize(180, 180, { kernel: "lanczos3" }).png({ compressionLevel: 9 }).toFile(path.join(APP_DIR, "apple-icon.png"));

// PWA / Android icons
await sharp(master).resize(192, 192, { kernel: "lanczos3" }).png({ compressionLevel: 9 }).toFile(path.join(PUB_ICONS, "icon-192.png"));
await sharp(master).resize(512, 512, { kernel: "lanczos3" }).png({ compressionLevel: 9 }).toFile(path.join(PUB_ICONS, "icon-512.png"));

// Android adaptive maskable icon (512x512 with generous dark cosmic safe padding)
const inner = await sharp(master).resize(400, 400, { kernel: "lanczos3" }).png().toBuffer();
await sharp({
  create: { width: 512, height: 512, channels: 4, background: { r: 7, g: 11, b: 30, alpha: 1 } },
})
  .composite([{ input: inner, top: 56, left: 56 }])
  .png({ compressionLevel: 9 })
  .toFile(path.join(PUB_ICONS, "icon-maskable-512.png"));

// In-app crisp WebP icon (for resume card, modals, etc.)
await sharp(master).resize(256, 256, { kernel: "lanczos3" }).webp({ quality: 94, effort: 6 }).toFile(path.join(PUB_ICONS, "app-icon.webp"));

console.log("Generated favicon.ico, icon.png, apple-icon.png, icon-192.png, icon-512.png, icon-maskable-512.png, app-icon.webp!");
