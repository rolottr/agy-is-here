#!/usr/bin/env node
/**
 * Optional maintainer asset pipeline: converts local full-resolution source art
 * under `assets-src/valencia/` (gitignored; not required to run or build the app)
 * into chroma-keyed, zero-jitter runtime WebP sprites under `public/game/`.
 *
 * Pre-built WebPs are already committed in `public/game/`. Only run this script
 * if you have modified raw source art in `assets-src/valencia/`:
 *
 *   node scripts/build-game-assets.mjs
 */
import sharp from "sharp";
import { access, mkdir } from "node:fs/promises";
import path from "node:path";

const SRC = path.resolve("assets-src/valencia");
const NEW = path.resolve("assets-src/valencia/new");
const OUT = path.resolve("public/game");

const hasSrcDir = await access(SRC).then(() => true, () => false);
if (!hasSrcDir) {
  console.error(
    "Missing local source art directory: assets-src/valencia/\n" +
      "Pre-built runtime WebP sprites are already committed in public/game/.\n" +
      "This script is only needed when regenerating sprites from raw source files.",
  );
  process.exit(1);
}

async function loadRaw(filePath) {
  const { data, info } = await sharp(filePath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: Buffer.from(data), w: info.width, h: info.height };
}

/**
 * Removes solid magenta (#FF00FF) chroma background (including interior loops
 * between legs/arms/paws) and cleans JPEG chroma halo fringes on outlines.
 */
function stripMagenta(img) {
  const { data, w, h } = img;
  const isMagenta = (r, g, b) => r > 140 && b > 140 && g < 120 && r - g > 50 && b - g > 50;

  // 1. Direct chroma pass for clear magenta pixels (safe: zero magenta in Alex/Lu/Mia palettes)
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    if (isMagenta(data[o], data[o + 1], data[o + 2])) {
      data[o + 3] = 0;
    }
  }

  // 2. Flood-fill softer pink/magenta halo pixels touching transparent areas
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const isSoftMagenta = (o) => {
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    const a = data[o + 3];
    if (a === 0) return true;
    const chroma = Math.min(r, b) - g;
    return chroma > 28 && r > 90 && b > 90;
  };

  for (let i = 0; i < w * h; i++) {
    if (data[i * 4 + 3] === 0) {
      visited[i] = 1;
      queue[tail++] = i;
    }
  }

  const push = (idx) => {
    if (!visited[idx] && isSoftMagenta(idx * 4)) {
      visited[idx] = 1;
      data[idx * 4 + 3] = 0;
      queue[tail++] = idx;
    }
  };

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) push(idx - 1);
    if (x < w - 1) push(idx + 1);
    if (y > 0) push(idx - w);
    if (y < h - 1) push(idx + w);
  }

  // 3. Edge despill: neutralize subtle magenta tint on dark outline pixels adjacent to transparency
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const o = idx * 4;
      if (data[o + 3] === 0) continue;
      const hasTransNeighbor =
        data[(idx - 1) * 4 + 3] === 0 ||
        data[(idx + 1) * 4 + 3] === 0 ||
        data[(idx - w) * 4 + 3] === 0 ||
        data[(idx + w) * 4 + 3] === 0;
      if (!hasTransNeighbor) continue;
      const r = data[o];
      const g = data[o + 1];
      const b = data[o + 2];
      const magentaBias = Math.min(r, b) - g;
      if (magentaBias > 12) {
        // Dark pixel-art outline contaminated with pink fringe -> clean dark outline
        if (g < 80) {
          data[o] = Math.min(r, g + 8);
          data[o + 2] = Math.min(b, g + 12);
        } else {
          // Light edge pixel -> drop outer JPEG artifact
          data[o + 3] = 0;
        }
      }
    }
  }

  return img;
}

/**
 * Flood-fill magenta stripper for new shelter dogs (protects interior violet/lavender
 * palettes like Luna's scarf while removing pure #FF00FF exterior & interior loops
 * plus JPEG magenta fringes).
 */
function stripMagentaSafe(img) {
  const { data, w, h } = img;
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const isPureMagenta = (o) => {
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    return r > 200 && b > 200 && g < 68 && Math.abs(r - b) < 48;
  };

  const isSoftMagenta = (o) => {
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    const a = data[o + 3];
    if (a === 0) return true;
    const chroma = Math.min(r, b) - g;
    // Reject cool lavender/violet (where b >> r) so Luna's scarf stays 100% intact
    return chroma > 40 && r > 120 && b > 120 && g < 115 && b - r < 28;
  };

  const seed = (idx) => {
    if (!visited[idx]) {
      visited[idx] = 1;
      data[idx * 4 + 3] = 0;
      queue[tail++] = idx;
    }
  };

  // Seed pure #FF00FF everywhere (catches outer background + interior tail/leg gaps without touching lavender)
  for (let i = 0; i < w * h; i++) {
    if (isPureMagenta(i * 4)) seed(i);
  }

  // Flood-fill soft magenta JPEG halo pixels touching transparent regions
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    const tryNeighbor = (nIdx) => {
      if (!visited[nIdx] && isSoftMagenta(nIdx * 4)) seed(nIdx);
    };
    if (x > 0) tryNeighbor(idx - 1);
    if (x < w - 1) tryNeighbor(idx + 1);
    if (y > 0) tryNeighbor(idx - w);
    if (y < h - 1) tryNeighbor(idx + w);
  }

  // Two-pass edge despill on outline pixels touching transparency
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        const o = idx * 4;
        if (data[o + 3] === 0) continue;
        const hasTransNeighbor =
          data[(idx - 1) * 4 + 3] === 0 ||
          data[(idx + 1) * 4 + 3] === 0 ||
          data[(idx - w) * 4 + 3] === 0 ||
          data[(idx + w) * 4 + 3] === 0;
        if (!hasTransNeighbor) continue;
        const r = data[o];
        const g = data[o + 1];
        const b = data[o + 2];
        const magentaBias = Math.min(r, b) - g;
        if (magentaBias > 10) {
          if (g < 80) {
            data[o] = Math.min(r, g + 8);
            data[o + 2] = Math.min(b, g + 12);
          } else {
            data[o + 3] = 0;
          }
        }
      }
    }
  }

  return img;
}

/**
 * Retains ONLY the single largest 4-connected opaque silhouette, wiping 100% of
 * detached floating sparkles, dust dots, or JPEG speckle artifacts outside the body.
 */
function keepLargestComponent(img, alphaThreshold = 24) {
  const { data, w, h } = img;
  const labels = new Int32Array(w * h);
  const queue = new Int32Array(w * h);
  let nextLabel = 0;
  let bestLabel = 0;
  let bestArea = 0;

  for (let i = 0; i < w * h; i++) {
    if (data[i * 4 + 3] <= alphaThreshold || labels[i] !== 0) continue;
    const label = ++nextLabel;
    let head = 0;
    let tail = 0;
    labels[i] = label;
    queue[tail++] = i;

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0 && data[(idx - 1) * 4 + 3] > alphaThreshold && labels[idx - 1] === 0) {
        labels[idx - 1] = label;
        queue[tail++] = idx - 1;
      }
      if (x < w - 1 && data[(idx + 1) * 4 + 3] > alphaThreshold && labels[idx + 1] === 0) {
        labels[idx + 1] = label;
        queue[tail++] = idx + 1;
      }
      if (y > 0 && data[(idx - w) * 4 + 3] > alphaThreshold && labels[idx - w] === 0) {
        labels[idx - w] = label;
        queue[tail++] = idx - w;
      }
      if (y < h - 1 && data[(idx + w) * 4 + 3] > alphaThreshold && labels[idx + w] === 0) {
        labels[idx + w] = label;
        queue[tail++] = idx + w;
      }
    }

    if (tail > bestArea) {
      bestArea = tail;
      bestLabel = label;
    }
  }

  let removed = 0;
  for (let i = 0; i < w * h; i++) {
    if (labels[i] !== bestLabel) {
      if (data[i * 4 + 3] > 0) removed++;
      data[i * 4 + 3] = 0;
    }
  }
  if (removed > 0) {
    console.log(`    [lcc] stripped ${removed} detached artifact px (kept ${bestArea} px)`);
  }
  return img;
}

/** White stripper + extra outer light-fringe scrub + largest-component filter for crisp drones. */
function stripWhiteDrone(img) {
  stripWhite(img);
  const { data, w, h } = img;
  // Second pass: scrub subtle near-white JPEG fringes clinging to dark-navy outline
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        const o = idx * 4;
        if (data[o + 3] === 0) continue;
        const adj =
          data[(idx - 1) * 4 + 3] === 0 ||
          data[(idx + 1) * 4 + 3] === 0 ||
          data[(idx - w) * 4 + 3] === 0 ||
          data[(idx + w) * 4 + 3] === 0;
        if (!adj) continue;
        const r = data[o];
        const g = data[o + 1];
        const b = data[o + 2];
        const spread = Math.max(r, g, b) - Math.min(r, g, b);
        if (r > 155 && g > 155 && b > 155 && spread < 36) {
          data[o + 3] = 0;
        }
      }
    }
  }
  return keepLargestComponent(img);
}
function stripWhite(img) {
  const { data, w, h } = img;
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const isWhite = (o) => {
    if (data[o + 3] < 20) return true;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    return r > 224 && g > 224 && b > 224 && Math.max(r, g, b) - Math.min(r, g, b) < 28;
  };

  const push = (x, y) => {
    const idx = y * w + x;
    if (!visited[idx] && isWhite(idx * 4)) {
      visited[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    push(0, y);
    push(w - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    data[idx * 4 + 3] = 0;
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) push(x - 1, y);
    if (x < w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < h - 1) push(x, y + 1);
  }

  // Clean stray light-gray halo pixels adjacent to transparency
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const o = idx * 4;
      if (data[o + 3] === 0) continue;
      const adj =
        data[(idx - 1) * 4 + 3] === 0 ||
        data[(idx + 1) * 4 + 3] === 0 ||
        data[(idx - w) * 4 + 3] === 0 ||
        data[(idx + w) * 4 + 3] === 0;
      if (adj && data[o] > 185 && data[o + 1] > 185 && data[o + 2] > 185) {
        data[o + 3] = 0;
      }
    }
  }

  return img;
}

function bounds({ data, w, h }) {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 24) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return { x0, y0, x1, y1 };
}

/**
 * Crops a single sprite tightly to its opaque bounds with a small transparent
 * margin on left/right/top and ZERO margin on bottom so feet sit flush on ground.
 */
async function saveSingle(img, outName) {
  const b = bounds(img);
  const padX = 4;
  const padTop = 4;
  const left = Math.max(0, b.x0 - padX);
  const top = Math.max(0, b.y0 - padTop);
  const right = Math.min(img.w - 1, b.x1 + padX);
  const bottom = b.y1;
  const width = right - left + 1;
  const height = bottom - top + 1;

  const info = await sharp(img.data, { raw: { width: img.w, height: img.h, channels: 4 } })
    .extract({ left, top, width, height })
    .webp({ quality: 92, alphaQuality: 100, effort: 6 })
    .toFile(path.join(OUT, outName));
  console.log(`  ${outName.padEnd(26)} ${info.width}x${info.height}  ${(info.size / 1024).toFixed(1)}KB`);
}

/**
 * Saves an aligned group of sprites (e.g., idle / talk / talk-mid / blink)
 * normalized to the exact same canvas & bottom-centre anchor so swapping
 * frames during lip-sync or blinking has 0.0px jitter.
 */
async function saveAlignedGroup(entries, opts = {}) {
  const anchor = opts.anchor ?? "head";
  const lockScale = opts.lockScale ?? false;
  // Normalize every frame to the first frame's dimensions first if needed
  const baseW = entries[0].img.w;
  const baseH = entries[0].img.h;
  const normed = [];
  for (const entry of entries) {
    let img = entry.img;
    if (img.w !== baseW || img.h !== baseH) {
      const resized = await sharp(img.data, { raw: { width: img.w, height: img.h, channels: 4 } })
        .resize({ width: baseW, height: baseH, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .raw()
        .toBuffer({ resolveWithObject: true });
      img = { data: Buffer.from(resized.data), w: resized.info.width, h: resized.info.height };
    }
    normed.push({ outName: entry.outName, img, box: bounds(img) });
  }

  // Helper: horizontal centroid either over top 32% (humans with swinging arms) or bottom 38% (Mia sitting paws)
  const anchorCentroid = (img, b) => {
    const span = b.y1 - b.y0 + 1;
    const yStart = anchor === "bottom" ? b.y1 - Math.round(span * 0.38) : b.y0;
    const yEnd = anchor === "bottom" ? b.y1 : b.y0 + Math.round(span * 0.32);
    let sumX = 0;
    let count = 0;
    for (let y = yStart; y <= yEnd; y++) {
      for (let x = b.x0; x <= b.x1; x++) {
        if (img.data[(y * img.w + x) * 4 + 3] > 24) {
          sumX += x;
          count++;
        }
      }
    }
    return count > 0 ? sumX / count : (b.x0 + b.x1) / 2;
  };

  // Pad canvas horizontally so wider poses (e.g. raised elbow on phone or perked ear) never clip on edges
  const padX = 160;
  const workW = baseW + padX * 2;
  const workH = baseH;

  const ref = normed[0].box;
  const refH = ref.y1 - ref.y0 + 1;
  const refAnchorCx = anchorCentroid(normed[0].img, ref);
  const targetAnchorCx = padX + refAnchorCx;
  const refBottom = ref.y1;

  const aligned = [];
  for (let i = 0; i < normed.length; i++) {
    const item = normed[i];
    const b = item.box;
    const h = b.y1 - b.y0 + 1;
    const w = b.x1 - b.x0 + 1;
    const scale = i === 0 || lockScale ? 1 : refH / h;
    // Scale only if drift > 1.5% so exact-copy frames stay pixel-crisp
    const needScale = i !== 0 && !lockScale && Math.abs(scale - 1) > 0.015;
    const cropped = sharp(item.img.data, { raw: { width: item.img.w, height: item.img.h, channels: 4 } }).extract({
      left: b.x0,
      top: b.y0,
      width: w,
      height: h,
    });
    const finalW = needScale ? Math.round(w * scale) : w;
    const finalH = needScale ? Math.round(h * scale) : h;
    const buf = needScale
      ? await cropped.resize(finalW, finalH, { kernel: "nearest" }).raw().toBuffer()
      : await cropped.raw().toBuffer();

    const relAnchorCx = (anchorCentroid(item.img, b) - b.x0) * (finalW / w);
    const dst = Buffer.alloc(workW * workH * 4);
    const ox = Math.round(targetAnchorCx - relAnchorCx);
    const oy = Math.round(refBottom - finalH + 1);
    for (let y = 0; y < finalH; y++) {
      const dy = oy + y;
      if (dy < 0 || dy >= workH) continue;
      for (let x = 0; x < finalW; x++) {
        const dx = ox + x;
        if (dx < 0 || dx >= workW) continue;
        const si = (y * finalW + x) * 4;
        const di = (dy * workW + dx) * 4;
        dst[di] = buf[si];
        dst[di + 1] = buf[si + 1];
        dst[di + 2] = buf[si + 2];
        dst[di + 3] = buf[si + 3];
      }
    }
    const img = { data: dst, w: workW, h: workH };
    aligned.push({ outName: item.outName, img, box: bounds(img) });
  }

  // Shared union bounding box across the aligned group (zero clipping, zero torso shift)
  const box = aligned.reduce(
    (u, item) => ({
      x0: Math.min(u.x0, item.box.x0),
      y0: Math.min(u.y0, item.box.y0),
      x1: Math.max(u.x1, item.box.x1),
      y1: Math.max(u.y1, item.box.y1),
    }),
    { x0: workW, y0: workH, x1: -1, y1: -1 },
  );
  const width = box.x1 - box.x0 + 1;
  const height = box.y1 - box.y0 + 1;

  for (const item of aligned) {
    const info = await sharp(item.img.data, { raw: { width: item.img.w, height: item.img.h, channels: 4 } })
      .extract({ left: box.x0, top: box.y0, width, height })
      .webp({ quality: 92, alphaQuality: 100, effort: 6 })
      .toFile(path.join(OUT, item.outName));
    console.log(`  ${item.outName.padEnd(26)} ${info.width}x${info.height}  ${(info.size / 1024).toFixed(1)}KB (aligned)`);
  }
}

/**
 * Slices a 4-frame horizontal sprite sheet into 4 individual frames using 2D
 * connected-component extraction (so a shoe or flowing hair overlapping a
 * neighbor's X-range at a different Y never causes cross-frame bleed!), then
 * normalizes each frame onto a shared canvas anchored by its HEAD/TORSO
 * horizontal centroid (top 32%) and exact floor baseline.
 */
async function sliceWalkSheet(sheetPath, outPrefix) {
  const raw = stripMagenta(await loadRaw(sheetPath));
  const { data, w, h } = raw;

  // 2D connected-component labeling over all opaque pixels (alpha > 24)
  const labels = new Int32Array(w * h);
  const queue = new Int32Array(w * h);
  const comps = [];
  let nextLabel = 0;

  for (let i = 0; i < w * h; i++) {
    if (data[i * 4 + 3] <= 24 || labels[i] !== 0) continue;
    const label = ++nextLabel;
    let head = 0;
    let tail = 0;
    labels[i] = label;
    queue[tail++] = i;
    let x0 = w;
    let x1 = -1;
    let y0 = h;
    let y1 = -1;

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % w;
      const y = (idx - x) / w;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;

      if (x > 0 && data[(idx - 1) * 4 + 3] > 24 && labels[idx - 1] === 0) {
        labels[idx - 1] = label;
        queue[tail++] = idx - 1;
      }
      if (x < w - 1 && data[(idx + 1) * 4 + 3] > 24 && labels[idx + 1] === 0) {
        labels[idx + 1] = label;
        queue[tail++] = idx + 1;
      }
      if (y > 0 && data[(idx - w) * 4 + 3] > 24 && labels[idx - w] === 0) {
        labels[idx - w] = label;
        queue[tail++] = idx - w;
      }
      if (y < h - 1 && data[(idx + w) * 4 + 3] > 24 && labels[idx + w] === 0) {
        labels[idx + w] = label;
        queue[tail++] = idx + w;
      }
    }

    if (tail > 5000) {
      comps.push({ label, area: tail, x0, x1, y0, y1 });
    }
  }

  // Pick the 4 largest character silhouettes and sort left-to-right
  const picked = comps
    .sort((a, b) => b.area - a.area)
    .slice(0, 4)
    .sort((a, b) => a.x0 - b.x0);

  if (picked.length !== 4) {
    throw new Error(`Expected 4 character components in ${sheetPath}, found ${picked.length}`);
  }

  const frames = picked.map((comp) => {
    const { label, x0, y0, x1, y1 } = comp;
    // Compute head/torso horizontal centroid from top 32% of this component only
    const headEnd = y0 + Math.round((y1 - y0 + 1) * 0.32);
    let sumX = 0;
    let count = 0;
    for (let y = y0; y <= headEnd; y++) {
      for (let x = x0; x <= x1; x++) {
        if (labels[y * w + x] === label) {
          sumX += x;
          count++;
        }
      }
    }
    const headCx = count > 0 ? sumX / count : (x0 + x1) / 2;
    return { label, x0, y0, x1, y1, headCx };
  });

  // Compute unified canvas anchored around headCx and floor baseline (y1)
  const maxLeft = Math.max(...frames.map((f) => Math.ceil(f.headCx - f.x0))) + 4;
  const maxRight = Math.max(...frames.map((f) => Math.ceil(f.x1 - f.headCx))) + 4;
  const maxH = Math.max(...frames.map((f) => f.y1 - f.y0 + 1)) + 4;
  const canvasW = maxLeft + maxRight;
  const canvasH = maxH;

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const dst = Buffer.alloc(canvasW * canvasH * 4);
    const ox = Math.round(maxLeft - (f.headCx - f.x0));
    const oy = canvasH - (f.y1 - f.y0 + 1);
    for (let y = f.y0; y <= f.y1; y++) {
      const dy = oy + (y - f.y0);
      if (dy < 0 || dy >= canvasH) continue;
      for (let x = f.x0; x <= f.x1; x++) {
        // Copy ONLY pixels belonging to this character's 2D component!
        if (labels[y * w + x] !== f.label) continue;
        const dx = ox + (x - f.x0);
        if (dx < 0 || dx >= canvasW) continue;
        const si = (y * w + x) * 4;
        const di = (dy * canvasW + dx) * 4;
        dst[di] = data[si];
        dst[di + 1] = data[si + 1];
        dst[di + 2] = data[si + 2];
        dst[di + 3] = data[si + 3];
      }
    }
    const outName = `${outPrefix}${i + 1}.webp`;
    const info = await sharp(dst, { raw: { width: canvasW, height: canvasH, channels: 4 } })
      .webp({ quality: 92, alphaQuality: 100, effort: 6 })
      .toFile(path.join(OUT, outName));
    console.log(`  ${outName.padEnd(26)} ${info.width}x${info.height}  ${(info.size / 1024).toFixed(1)}KB (2d-aligned)`);
  }
}

async function background(src, dst) {
  const info = await sharp(path.join(SRC, src)).webp({ quality: 90, effort: 6 }).toFile(path.join(OUT, dst));
  console.log(`bg ${dst}: ${info.width}x${info.height} ${(info.size / 1024).toFixed(0)}KB`);
}

async function logo() {
  const srcPath = path.join(SRC, "title-logo-press-start-1.png");
  const hasSrc = await access(srcPath).then(() => true, () => false);
  if (!hasSrc) {
    console.log("logo: keeping existing public/game/logo.webp (Logo #1 Press Start 2P)");
    return;
  }
  const img = await loadRaw(srcPath);
  const box = bounds(img);
  const pad = 12;
  const left = Math.max(0, box.x0 - pad);
  const top = Math.max(0, box.y0 - pad);
  const width = Math.min(img.w - left, box.x1 - box.x0 + 1 + pad * 2);
  const height = Math.min(img.h - top, box.y1 - box.y0 + 1 + pad * 2);
  const info = await sharp(img.data, { raw: { width: img.w, height: img.h, channels: 4 } })
    .extract({ left, top, width, height })
    .webp({ lossless: true, effort: 6 })
    .toFile(path.join(OUT, "logo.webp"));
  console.log(`logo: ${info.width}x${info.height} ${(info.size / 1024).toFixed(0)}KB`);
}

await mkdir(OUT, { recursive: true });
await background("bg-valencia-welcome.png", "bg-night.webp");
await background("bg-valencia-studio.png", "bg-studio.webp");
await logo();

// --- Alex & Lu ---
for (const hero of ["alex", "lu"]) {
  console.log(`\n=== ${hero.toUpperCase()} ===`);
  const idleImg =
    hero === "alex"
      ? await loadRaw(path.join(SRC, `char-${hero}-idle.png`))
      : stripMagenta(await loadRaw(path.join(NEW, `char-${hero}-idle.jpg`)));
  const talkImg =
    hero === "alex"
      ? await loadRaw(path.join(SRC, `char-${hero}-talk.png`))
      : stripMagenta(await loadRaw(path.join(NEW, `char-${hero}-talk-clean.png`)));
  const talkMidImg =
    hero === "alex"
      ? stripMagenta(await loadRaw(path.join(NEW, `char-${hero}-talk-mid.jpg`)))
      : stripMagenta(await loadRaw(path.join(NEW, `char-${hero}-talk-mid-clean.png`)));
  await saveAlignedGroup([
    { outName: `${hero}-idle.webp`, img: idleImg },
    { outName: `${hero}-talk.webp`, img: talkImg },
    { outName: `${hero}-talk-mid.webp`, img: talkMidImg },
    { outName: `${hero}-blink.webp`, img: stripMagenta(await loadRaw(path.join(NEW, `char-${hero}-blink.jpg`))) },
    { outName: `${hero}-phone.webp`, img: stripMagenta(await loadRaw(path.join(NEW, `char-${hero}-phone.jpg`))) },
  ]);
  await saveAlignedGroup([
    { outName: `${hero}-kneel.webp`, img: stripMagenta(await loadRaw(path.join(NEW, `char-${hero}-kneel.jpg`))) },
    { outName: `${hero}-kneel-talk.webp`, img: stripMagenta(await loadRaw(path.join(NEW, `char-${hero}-kneel-talk.jpg`))) },
  ]);
  await saveSingle(stripMagenta(await loadRaw(path.join(NEW, `char-${hero}-bandage.jpg`))), `${hero}-bandage.webp`);
  await sliceWalkSheet(path.join(NEW, `sheet-${hero}-walk.jpg`), `${hero}-walk`);
  await sliceWalkSheet(path.join(NEW, `sheet-${hero}-carry.jpg`), `${hero}-carry`);
}

// --- Mia (White Bichon Maltese) ---
console.log("\n=== MIA (DOG) ===");
const dogBandagedImg = stripMagenta(await loadRaw(path.join(NEW, "char-dog-bandaged.jpg")));
const dogHappyImg = stripMagenta(await loadRaw(path.join(NEW, "char-dog-happy.png")));
const dogTiltImg = stripMagenta(await loadRaw(path.join(NEW, "char-dog-tilt.png")));
const dogSleepyImg = stripMagenta(await loadRaw(path.join(NEW, "char-dog-sleepy.png")));

/** Composites Mia's bandaged paw (lower body below bandana) onto expressive face frames for Ch 1-4. */
function withBandagedPaw(faceImg, bandagedImg) {
  const { w, h } = faceImg;
  const out = Buffer.from(faceImg.data);
  if (bandagedImg.w === w && bandagedImg.h === h) {
    const startY = Math.round(h * 0.66);
    for (let y = startY; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        out[i] = bandagedImg.data[i];
        out[i + 1] = bandagedImg.data[i + 1];
        out[i + 2] = bandagedImg.data[i + 2];
        out[i + 3] = bandagedImg.data[i + 3];
      }
    }
  }
  return { data: out, w, h };
}

await saveAlignedGroup(
  [
    { outName: "dog-idle.webp", img: stripMagenta(await loadRaw(path.join(NEW, "char-dog-idle.jpg"))) },
    { outName: "dog-talk.webp", img: stripMagenta(await loadRaw(path.join(NEW, "char-dog-talk.jpg"))) },
    { outName: "dog-blink.webp", img: stripMagenta(await loadRaw(path.join(NEW, "char-dog-blink.jpg"))) },
    { outName: "dog-happy.webp", img: dogHappyImg },
    { outName: "dog-tilt.webp", img: dogTiltImg },
    { outName: "dog-sleepy.webp", img: dogSleepyImg },
    { outName: "dog-bandaged.webp", img: dogBandagedImg },
    { outName: "dog-bandaged-talk.webp", img: stripMagenta(await loadRaw(path.join(NEW, "char-dog-bandaged-talk.jpg"))) },
    { outName: "dog-bandaged-happy.webp", img: withBandagedPaw(dogHappyImg, dogBandagedImg) },
    { outName: "dog-bandaged-tilt.webp", img: withBandagedPaw(dogTiltImg, dogBandagedImg) },
    { outName: "dog-bandaged-sleepy.webp", img: withBandagedPaw(dogSleepyImg, dogBandagedImg) },
  ],
  { anchor: "bottom", lockScale: true },
);
await saveAlignedGroup([
  { outName: "dog-walk1.webp", img: stripMagenta(await loadRaw(path.join(NEW, "char-dog-walk1.jpg"))) },
  { outName: "dog-walk2.webp", img: stripMagenta(await loadRaw(path.join(NEW, "char-dog-walk2.jpg"))) },
]);
await saveSingle(stripMagenta(await loadRaw(path.join(NEW, "char-dog-limp.jpg"))), "dog-limp.webp");

// --- Aggy ---
console.log("\n=== AGGY ===");
await saveAlignedGroup([
  { outName: "aggy-idle.webp", img: await loadRaw(path.join(SRC, "char-aggy-idle.png")) },
  { outName: "aggy-talk.webp", img: await loadRaw(path.join(SRC, "char-aggy-talk.png")) },
  { outName: "aggy-talk-mid.webp", img: stripWhite(await loadRaw(path.join(NEW, "char-aggy-talk-mid.jpg"))) },
  { outName: "aggy-blink.webp", img: stripWhite(await loadRaw(path.join(NEW, "char-aggy-blink.jpg"))) },
]);
await saveSingle(stripWhite(await loadRaw(path.join(NEW, "char-aggy-excited.jpg"))), "aggy-excited.webp");

// --- Wave 1: New Valencia Backgrounds (1672x941 WebP) ---
async function newBackground(src, dst) {
  const info = await sharp(path.join(NEW, src))
    .resize(1672, 941, { fit: "cover", position: "center" })
    .webp({ quality: 90, effort: 6 })
    .toFile(path.join(OUT, dst));
  console.log(`bg ${dst}: ${info.width}x${info.height} ${(info.size / 1024).toFixed(0)}KB`);
}

console.log("\n=== NEW BACKGROUNDS ===");
await newBackground("bg-cafe-ruzafa.jpg", "bg-cafe-ruzafa.webp");
await newBackground("bg-shelter.jpg", "bg-shelter.webp");
await newBackground("bg-vet-clinic.jpg", "bg-vet-clinic.webp");
await newBackground("bg-turia-festival.jpg", "bg-turia-festival.webp");

// --- Wave 1: Supporting NPCs (Elena & Dr. Carmen) ---
for (const npc of ["elena", "carmen"]) {
  console.log(`\n=== ${npc.toUpperCase()} ===`);
  const talkFile = npc === "elena" ? `char-${npc}-talk-clean.png` : `char-${npc}-talk.jpg`;
  const talkMidFile = npc === "elena" ? `char-${npc}-talk-mid-clean.png` : `char-${npc}-talk-mid.jpg`;
  await saveAlignedGroup([
    { outName: `${npc}-idle.webp`, img: stripMagenta(await loadRaw(path.join(NEW, `char-${npc}-idle.jpg`))) },
    { outName: `${npc}-talk.webp`, img: stripMagenta(await loadRaw(path.join(NEW, talkFile))) },
    { outName: `${npc}-talk-mid.webp`, img: stripMagenta(await loadRaw(path.join(NEW, talkMidFile))) },
    { outName: `${npc}-blink.webp`, img: stripMagenta(await loadRaw(path.join(NEW, `char-${npc}-blink.jpg`))) },
  ]);
}

// --- Wave 1: Swarm Specialist Drones (Ch 9, artifact-free LCC-filtered v2) ---
for (const drone of ["drone-architect", "drone-builder", "drone-i18n", "drone-auditor", "drone-verifier"]) {
  console.log(`\n=== ${drone.toUpperCase()} ===`);
  await saveAlignedGroup(
    [
      { outName: `${drone}-idle.webp`, img: stripWhiteDrone(await loadRaw(path.join(NEW, `char-${drone}-v2-idle.jpg`))) },
      { outName: `${drone}-talk.webp`, img: stripWhiteDrone(await loadRaw(path.join(NEW, `char-${drone}-v2-talk.jpg`))) },
    ],
    { anchor: "head", lockScale: true },
  );
}

// --- Wave 2: 6 Distinct 16-Bit Pixel Shelter Dogs ---
console.log("\n=== SHELTER DOGS ===");
for (const dog of ["canela", "toby", "bruno", "chispa", "naranjito", "luna"]) {
  const img = keepLargestComponent(stripMagentaSafe(await loadRaw(path.join(NEW, `char-dog-${dog}.jpg`))));
  await saveSingle(img, `dog-${dog}.webp`);
}

console.log("\nAll AAA+ sprites built cleanly!");
