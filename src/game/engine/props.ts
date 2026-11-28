import { seeded } from "./core";
import { glow } from "./fx";

/**
 * Set dressing drawn in code. Each piece is painted with crisp pixel-art
 * rectangles so it sits in the same chunky grid as the painted backgrounds.
 */

/** A waterfront walkway with a glass railing, for the characters to stand on. 418x57, drawn at 4x. */
export function buildQuay(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 418;
  canvas.height = 57;
  const g = canvas.getContext("2d")!;
  const random = seeded(11);

  g.fillStyle = "rgba(148, 197, 255, 0.1)";
  g.fillRect(0, 2, 418, 16);
  g.fillStyle = "#c7d7f5";
  g.fillRect(0, 0, 418, 1);
  g.fillStyle = "#6b7fa8";
  g.fillRect(0, 1, 418, 1);
  for (let x = 6; x < 418; x += 22) {
    g.fillStyle = "#8fa3c8";
    g.fillRect(x, 0, 1, 18);
    g.fillStyle = "#3b4a6b";
    g.fillRect(x + 1, 1, 1, 17);
  }

  g.fillStyle = "#a9b8d8";
  g.fillRect(0, 18, 418, 1);
  g.fillStyle = "#5d6b8f";
  g.fillRect(0, 19, 418, 1);
  let y = 20;
  for (let row = 0; y < canvas.height; row++) {
    const depth = 5 + row;
    const tile = 14 + row * 4;
    g.fillStyle = row % 2 ? "#2f3858" : "#293149";
    g.fillRect(0, y, 418, depth);
    for (let i = 0; i < 46; i++) {
      g.fillStyle = random() < 0.5 ? "#3a4468" : "#232a42";
      g.fillRect(Math.floor(random() * 418), y + Math.floor(random() * (depth - 1)), 1, 1);
    }
    g.fillStyle = "#1b2136";
    g.fillRect(0, y + depth - 1, 418, 1);
    for (let x = (row % 2) * (tile / 2); x < 418; x += tile) g.fillRect(Math.round(x), y, 1, depth - 1);
    y += depth;
  }
  return canvas;
}

/** A street lamp standing on the quay at world x, lighting a pool on the ground, with warm drifting moths. */
export function drawLamp(ctx: CanvasRenderingContext2D, x: number, ground: number, time: number) {
  const top = ground - 372;
  ctx.fillStyle = "#141a2e";
  ctx.fillRect(x - 4, top, 8, 372);
  ctx.fillRect(x - 10, ground - 16, 20, 16);
  ctx.fillStyle = "#56668f";
  ctx.fillRect(x - 4, top, 2, 372);
  ctx.fillStyle = "#141a2e";
  ctx.fillRect(x - 18, top - 8, 36, 8);
  ctx.fillRect(x - 14, top - 44, 28, 6);
  ctx.fillStyle = "#ffe4a3";
  ctx.fillRect(x - 12, top - 38, 24, 30);
  ctx.fillStyle = "#fff7df";
  ctx.fillRect(x - 6, top - 32, 12, 18);
  const flicker = 0.92 + Math.sin(time * 7.3 + x) * 0.04;
  glow(ctx, x, top - 22, 210, "rgba(255, 196, 120, 0.42)", flicker);

  // Subtle pixel fireflies / lamp moths orbiting the warm glass lantern
  ctx.fillStyle = "#fef3c7";
  for (let i = 0; i < 3; i++) {
    const a = time * (1.4 + i * 0.45) + i * 2.1 + x * 0.01;
    const mx = x + Math.cos(a) * (24 + i * 11);
    const my = top - 20 + Math.sin(a * 1.7) * (14 + i * 6);
    ctx.globalAlpha = 0.45 + 0.4 * Math.sin(time * 8 + i);
    ctx.fillRect(Math.round(mx), Math.round(my), 3, 3);
  }
  ctx.globalAlpha = 1;

  ctx.save();
  ctx.translate(x, ground + 18);
  ctx.scale(1, 0.2);
  glow(ctx, 0, 0, 250, "rgba(255, 190, 120, 0.3)", flicker);
  ctx.restore();
}

/** A crisp pixel-art first-aid kit placed on the floor while bandaging Mia's paw. */
export function drawFirstAidKit(ctx: CanvasRenderingContext2D, x: number, y: number, alpha = 1) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(Math.round(x), Math.round(y));

  // Soft floor shadow
  ctx.fillStyle = "rgba(4, 6, 18, 0.35)";
  ctx.fillRect(-34, -4, 68, 10);

  // Handle
  ctx.fillStyle = "#141829";
  ctx.fillRect(-14, -52, 28, 10);
  ctx.fillStyle = "#94a3b8";
  ctx.fillRect(-10, -48, 20, 6);

  // Box outline
  ctx.fillStyle = "#141829";
  ctx.fillRect(-32, -44, 64, 44);
  // White body
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(-28, -40, 56, 36);
  // Bottom shading
  ctx.fillStyle = "#cbd5e1";
  ctx.fillRect(-28, -12, 56, 8);
  // Metal latches
  ctx.fillStyle = "#64748b";
  ctx.fillRect(-20, -40, 8, 6);
  ctx.fillRect(12, -40, 8, 6);
  // Crisp red cross
  ctx.fillStyle = "#ef4444";
  ctx.fillRect(-4, -33, 8, 20);
  ctx.fillRect(-10, -27, 20, 8);

  ctx.restore();
}
