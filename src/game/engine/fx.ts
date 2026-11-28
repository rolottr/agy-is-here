import { TAU, clamp, ease, seeded } from "./core";

export const RAINBOW = ["#ef4444", "#fb923c", "#facc15", "#22c55e", "#3b82f6"];

/* ------------------------------------------------------------------ particles */

export type Shape = "px" | "star" | "ring" | "heart";

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  color: string;
  gravity: number;
  drag: number;
  shape: Shape;
}

const HEART = [".#.#.", "#####", "#####", ".###.", "..#.."];

export class Particles {
  items: Particle[] = [];

  emit(p: Partial<Particle> & { x: number; y: number }) {
    this.items.push({
      vx: 0, vy: 0, age: 0, life: 0.8, size: 4, color: "#fff", gravity: 0, drag: 0, shape: "px", ...p,
    });
  }

  burst(
    x: number,
    y: number,
    count: number,
    o: {
      colors: string[];
      speed?: number;
      life?: number;
      size?: number;
      gravity?: number;
      drag?: number;
      shape?: Shape;
      /** Direction and half-width of the cone, in radians. Defaults to all around. */
      angle?: number;
      spread?: number;
    },
  ) {
    for (let i = 0; i < count; i++) {
      const a = (o.angle ?? 0) + (Math.random() - 0.5) * 2 * (o.spread ?? Math.PI);
      const speed = (o.speed ?? 200) * (0.35 + Math.random() * 0.65);
      this.emit({
        x, y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        life: (o.life ?? 0.8) * (0.6 + Math.random() * 0.4),
        size: (o.size ?? 5) * (0.6 + Math.random() * 0.8),
        color: o.colors[Math.floor(Math.random() * o.colors.length)],
        gravity: o.gravity ?? 0,
        drag: o.drag ?? 1.5,
        shape: o.shape ?? "px",
      });
    }
  }

  update(dt: number) {
    for (const p of this.items) {
      p.age += dt;
      p.vy += p.gravity * dt;
      const keep = Math.exp(-p.drag * dt);
      p.vx *= keep;
      p.vy *= keep;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.items = this.items.filter((p) => p.age < p.life);
  }

  draw(ctx: CanvasRenderingContext2D) {
    for (const p of this.items) {
      const t = p.age / p.life;
      ctx.globalAlpha = clamp((1 - t) * 2.2, 0, 1);
      ctx.fillStyle = p.color;
      const s = p.size;
      if (p.shape === "px") {
        ctx.fillRect(Math.round(p.x - s / 2), Math.round(p.y - s / 2), s, s);
      } else if (p.shape === "star") {
        const arm = s * (1 + Math.sin(p.age * 14) * 0.25);
        ctx.fillRect(p.x - arm * 1.5, p.y - arm * 0.25, arm * 3, arm * 0.5);
        ctx.fillRect(p.x - arm * 0.25, p.y - arm * 1.5, arm * 0.5, arm * 3);
      } else if (p.shape === "ring") {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, s * (1 - t));
        ctx.beginPath();
        ctx.arc(p.x, p.y, s * (1 + ease.outCubic(t) * 9), 0, TAU);
        ctx.stroke();
      } else {
        bitmap(ctx, HEART, p.x - s * 2.5, p.y - s * 2.5, s);
      }
    }
    ctx.globalAlpha = 1;
  }
}

/* ---------------------------------------------------------------- pixel glyphs */

function bitmap(ctx: CanvasRenderingContext2D, rows: string[], x: number, y: number, unit: number) {
  rows.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (row[c] !== ".") ctx.fillRect(x + c * unit, y + r * unit, unit + 0.5, unit + 0.5);
    }
  });
}

export type EmoteKind = "alert" | "ask" | "heart" | "idea" | "dots" | "note" | "paw" | "hurt" | "phone";

const GLYPHS: Record<EmoteKind, { rows: string[]; color: string }> = {
  alert: { rows: [".###.", ".###.", ".###.", "..#..", "..#..", ".....", "..#.."], color: "#ef4444" },
  ask: { rows: [".###.", "#...#", "....#", "..##.", "..#..", ".....", "..#.."], color: "#2563eb" },
  heart: { rows: [".#.#.", "#####", "#####", "#####", ".###.", "..#..", "....."], color: "#f43f5e" },
  idea: { rows: [".###.", "#####", "#####", "#####", ".###.", ".#.#.", ".###."], color: "#f59e0b" },
  dots: { rows: [".....", ".....", ".....", "#.#.#", ".....", ".....", "....."], color: "#475569" },
  note: { rows: ["..###", "..#.#", "..#..", "..#..", "###..", "###..", "....."], color: "#7c3aed" },
  paw: { rows: [".#.#.", ".#.#.", "#...#", ".###.", "#####", ".###.", "....."], color: "#b45309" },
  hurt: { rows: ["#...#", ".#.#.", "..#..", ".#.#.", "#...#", ".....", "....."], color: "#dc2626" },
  phone: { rows: ["##...", "###..", ".#...", "..#..", "..###", "...##", "....."], color: "#0284c7" },
};

/** A pixel speech bubble with a pictogram, popping in above a point. */
export function drawEmote(ctx: CanvasRenderingContext2D, kind: EmoteKind, x: number, y: number, unit: number, age: number) {
  const glyph = GLYPHS[kind];
  const pop = ease.outBack(clamp(age / 0.2, 0, 1));
  const w = 9 * unit;
  const h = 11 * unit;
  ctx.save();
  ctx.translate(x, y + Math.sin(age * 5) * unit * 0.5);
  ctx.scale(pop, pop);
  ctx.fillStyle = "#0b1020";
  ctx.fillRect(-w / 2 - unit, -h - unit * 3, w + unit * 2, h + unit * 2);
  ctx.fillRect(-unit * 1.5, -unit * 2, unit * 3, unit * 2);
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(-w / 2, -h - unit * 2, w, h);
  ctx.fillRect(-unit * 0.5, -unit * 2, unit, unit);
  ctx.fillStyle = glyph.color;
  bitmap(ctx, glyph.rows, -2.5 * unit, -h, unit);
  ctx.restore();
}

/* -------------------------------------------------------------------- rainbow */

/** A chunky rainbow ribbon left behind by something that flies. */
export class Trail {
  private points: { x: number; y: number; age: number }[] = [];

  constructor(
    public life = 0.7,
    public band = 5,
  ) {}

  add(x: number, y: number) {
    const last = this.points[this.points.length - 1];
    if (last && Math.hypot(x - last.x, y - last.y) < this.band * 0.6) return;
    this.points.push({ x, y, age: 0 });
  }

  clear() {
    this.points = [];
  }

  update(dt: number) {
    for (const p of this.points) p.age += dt;
    while (this.points.length && this.points[0].age > this.life) this.points.shift();
  }

  draw(ctx: CanvasRenderingContext2D, colors = RAINBOW) {
    const { points, band } = this;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const nx = -(b.y - a.y) / len;
      const ny = (b.x - a.x) / len;
      ctx.globalAlpha = clamp(1 - b.age / this.life, 0, 1);
      const steps = Math.ceil(len / (band * 0.75));
      for (let s = 0; s < steps; s++) {
        const px = a.x + ((b.x - a.x) * s) / steps;
        const py = a.y + ((b.y - a.y) * s) / steps;
        colors.forEach((color, c) => {
          const off = (c - (colors.length - 1) / 2) * band;
          ctx.fillStyle = color;
          // Snapping to a grid is what makes the ribbon read as pixel art.
          ctx.fillRect(
            Math.round((px + nx * off) / band) * band - band / 2,
            Math.round((py + ny * off) / band) * band - band / 2,
            band,
            band,
          );
        });
      }
    }
    ctx.globalAlpha = 1;
  }
}

/* ------------------------------------------------------------------------ sky */

export interface Star {
  x: number;
  y: number;
  size: number;
  speed: number;
  phase: number;
}

/** Twinkle points in normalised coordinates, the same on every load. */
export function makeStars(count: number, seed: number): Star[] {
  const random = seeded(seed);
  return Array.from({ length: count }, () => ({
    x: random(),
    y: random(),
    size: random() < 0.18 ? 2 : 1,
    speed: 0.6 + random() * 2.2,
    phase: random() * TAU,
  }));
}

export function drawStars(ctx: CanvasRenderingContext2D, stars: Star[], time: number, x: number, y: number, w: number, h: number, unit: number, color = "#e0f2fe") {
  ctx.fillStyle = color;
  for (const star of stars) {
    const twinkle = Math.sin(time * star.speed + star.phase);
    if (twinkle < 0.1) continue;
    ctx.globalAlpha = twinkle * 0.9;
    const sx = x + star.x * w;
    const sy = y + star.y * h;
    const u = unit * star.size;
    ctx.fillRect(sx - u / 2, sy - u / 2, u, u);
    if (twinkle > 0.8 && star.size > 1) {
      ctx.fillRect(sx - u * 1.5, sy - u / 4, u * 3, u / 2);
      ctx.fillRect(sx - u / 4, sy - u * 1.5, u / 2, u * 3);
    }
  }
  ctx.globalAlpha = 1;
}

/**
 * Redraws the reflecting pool in thin rows, each nudged sideways on a sine, so
 * the still painting ripples. The wobble fades to nothing at the far shore so
 * the buildings standing in the water do not shear.
 */
export function drawWater(ctx: CanvasRenderingContext2D, bg: HTMLImageElement, time: number, top: number) {
  const w = bg.naturalWidth;
  const h = bg.naturalHeight;
  const y0 = Math.round(h * top);
  const step = 3;
  for (let y = y0; y < h; y += step) {
    const depth = (y - y0) / (h - y0);
    const amp = Math.min(1, depth * 3.2) * (1.1 + depth * 3.4);
    const dx = Math.sin(time * 1.9 + y * 0.085) * amp + Math.sin(time * 1.15 + y * 0.21) * amp * 0.45;
    ctx.drawImage(bg, 0, y, w, step, dx, y, w, step);
  }
}

export function glow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string, alpha = 1) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = g;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

export function vignette(ctx: CanvasRenderingContext2D, w: number, h: number, strength = 0.6) {
  const g = ctx.createRadialGradient(w / 2, h * 0.48, Math.min(w, h) * 0.32, w / 2, h / 2, Math.hypot(w, h) * 0.62);
  g.addColorStop(0, "rgba(2,4,14,0)");
  g.addColorStop(1, `rgba(2,4,14,${strength})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}
