/**
 * Where the desk-view characters go on narrow screens, shared by the chapter scenes.
 *
 * Under 900px wide the scenes draw no hero beside the laptop. In portrait Aggy floats in the
 * strip above the laptop, left of the HUD buttons. In short landscape the laptop takes the left
 * column and the dialogue card the top of the right one (desk-layout.css), so the dog and Aggy
 * use the free part of that right column instead of shrinking to a few pixels.
 */

import type { Actor } from "../engine/actor";
import { clamp } from "../engine/core";
import { screenInsets, type Stage } from "../engine/stage";

export interface ScreenBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface AggySpot {
  x: number;
  y: number;
  size: number;
}

/** Gap kept between a character's painted body and a safe-area edge (notch, Dynamic Island), in px. */
const SAFE_PAD = 4;

/**
 * Wide desk, left gutter: the x at which the actor stands with its painted body clear of the
 * left safe-area inset, from the x the scene wants. When the gutter between the inset and
 * `rightEdge` (as far right as the painted body may reach) is too narrow, the actor shrinks to
 * fit it first. Without a left inset, x comes back unchanged.
 */
export function inLeftGutter(actor: Actor, x: number, rightEdge: number): number {
  const inset = screenInsets().left;
  if (inset <= 0) return x;
  const edge = inset + SAFE_PAD;
  let span = actor.bodySpan;
  if (x + span.left >= edge) return x;
  const need = span.right - span.left;
  const room = rightEdge - edge;
  if (need > room && room > 0) {
    actor.height *= Math.max(0.6, room / need);
    span = actor.bodySpan;
  }
  return edge - span.left;
}

/** The mirror of inLeftGutter: right gutter, `leftEdge` as far left as the painted body may reach. */
export function inRightGutter(actor: Actor, x: number, leftEdge: number, vw: number): number {
  const inset = screenInsets().right;
  if (inset <= 0) return x;
  const edge = vw - inset - SAFE_PAD;
  let span = actor.bodySpan;
  if (x + span.right <= edge) return x;
  const need = span.right - span.left;
  const room = edge - leftEdge;
  if (need > room && room > 0) {
    actor.height *= Math.max(0.6, room / need);
    span = actor.bodySpan;
  }
  return edge - span.right;
}

/**
 * Keeps a box centred on (x, y), `halfW` by `halfH` (Aggy, a drone, a label), out of the
 * safe-area insets. Sides without an inset are left to the scene's own screen-edge margins.
 */
export function clampToSafe(x: number, y: number, halfW: number, halfH: number, vw: number, vh: number) {
  const s = screenInsets();
  if (s.left > 0) x = Math.max(x, s.left + halfW + SAFE_PAD);
  if (s.right > 0) x = Math.min(x, vw - s.right - halfW - SAFE_PAD);
  if (s.top > 0) y = Math.max(y, s.top + halfH + SAFE_PAD);
  if (s.bottom > 0) y = Math.min(y, vh - s.bottom - halfH - SAFE_PAD);
  return { x, y };
}

/**
 * Wide desk on a notched phone: caps Aggy's size (his box is about 1.12x it) so he fits the gutter
 * between the UI's right edge (`uiRight`: laptop or preview) and the right safe-area inset,
 * instead of being pushed out of the inset onto the UI. Unchanged without a right inset.
 */
export function fitAggyGutter(size: number, uiRight: number, vw: number): number {
  const inset = screenInsets().right;
  if (inset <= 0 || !(uiRight > 0)) return size;
  const room = vw - inset - SAFE_PAD - (uiRight + 10);
  return size * 1.12 > room ? Math.max(size * 0.7, room / 1.12) : size;
}

/** The screen minus the safe-area insets, plus `pad` px (at least) from every edge. */
export function safeBox(vw: number, vh: number, pad = 0): ScreenBox {
  const s = screenInsets();
  return {
    left: Math.max(pad, s.left + (s.left > 0 ? SAFE_PAD : 0)),
    top: Math.max(pad, s.top + (s.top > 0 ? SAFE_PAD : 0)),
    right: vw - Math.max(pad, s.right + (s.right > 0 ? SAFE_PAD : 0)),
    bottom: vh - Math.max(pad, s.bottom + (s.bottom > 0 ? SAFE_PAD : 0)),
  };
}

/** HUD row height plus the 14px inset, when the HUD is not in the DOM. */
const HUD_BOTTOM_FALLBACK = 62;

const RECT_CACHE_TTL_MS = 200;
const rectCache = new Map<string, { rect: DOMRect | null; at: number }>();
let resizeListenerBound = false;

function invalidateRectCache() {
  rectCache.clear();
}

export function visibleRect(selector: string): DOMRect | null {
  if (typeof document === "undefined") return null;
  if (!resizeListenerBound && typeof window !== "undefined") {
    resizeListenerBound = true;
    window.addEventListener("resize", invalidateRectCache, { passive: true });
    window.addEventListener("orientationchange", invalidateRectCache, { passive: true });
  }
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  const cached = rectCache.get(selector);
  if (cached && now - cached.at < RECT_CACHE_TTL_MS) {
    return cached.rect;
  }
  const el = document.querySelector(selector);
  let rect: DOMRect | null = null;
  if (el) {
    const measured = el.getBoundingClientRect();
    if (measured.width > 0 && measured.height > 0 && getComputedStyle(el).visibility !== "hidden") {
      rect = measured;
    }
  }
  rectCache.set(selector, { rect, at: now });
  return rect;
}

let lastCard = { key: "", bottom: 0 };

/**
 * Short landscape phones: the free column right of the laptop, below the HUD and below the
 * dialogue card when one is showing. Null on every other layout.
 */
export function landscapeColumn(vw: number, vh: number, laptopRight: number | undefined): ScreenBox | null {
  if (vw >= 900 || vh > 500 || vw <= vh || laptopRight === undefined) return null;
  const left = laptopRight + 10;
  const right = safeBox(vw, vh, 8).right;
  if (right - left < 120) return null;
  const hud = visibleRect(".hud-bar");
  let top = (hud ? hud.bottom : HUD_BOTTOM_FALLBACK) + 8;
  // The card comes and goes between lines: its last bottom on this screen size holds the column's
  // top, so Aggy does not rise into its place and get covered when the next line pops up.
  const dialogue = visibleRect(".dialogue");
  const key = `${Math.round(vw)}x${Math.round(vh)}`;
  if (lastCard.key !== key) lastCard = { key, bottom: 0 };
  if (dialogue && dialogue.left >= left - 24 && dialogue.bottom < vh - 20) lastCard.bottom = Math.max(lastCard.bottom, dialogue.bottom);
  if (lastCard.bottom > 0) top = Math.max(top, lastCard.bottom + 8);
  return { left, top, right, bottom: vh - 4 };
}

/** The dog's height in the landscape column: big, but leaving room above it for Aggy. */
export function columnDogHeight(column: ScreenBox): number {
  return Math.min((column.bottom - column.top) * 0.62, (column.right - column.left) * 0.62);
}

/** Smallest Aggy drawn on a phone: under it there is no room for him, and he is not drawn. */
export const MIN_PHONE_AGGY = 30;

/**
 * Aggy's spot on narrow screens. Portrait: the strip above the laptop (topBand), clear of the
 * HUD buttons and of the laptop, bob included. Landscape: the column above the dog
 * (reserveBottom px). Null when there is no clean room, and Aggy is not drawn.
 */
export function phoneAggySpot(
  vw: number,
  vh: number,
  topBand: number,
  maxFrac: number,
  column: ScreenBox | null,
  reserveBottom: number,
): AggySpot | null {
  const bob = vh * 0.016;
  // The whole laptop (bezel and title bar too) and the preview stay below him, whatever rect the
  // scene measured its band from.
  const laptop = visibleRect(".game.view-desk .laptop");
  const preview = visibleRect(".preview");
  if (!column) topBand = Math.min(topBand, laptop?.top ?? topBand, preview?.top ?? topBand);
  const hud = visibleRect(".hud-bar");
  const hudLeft = hud && hud.top < topBand ? hud.left : vw;
  // Below the notch / status bar on a phone with a top inset, right of a left one.
  const safe = safeBox(vw, vh);
  const portraitSize = Math.min(vh * maxFrac, topBand - safe.top - 14 - bob, (hudLeft - safe.left - 18) / 1.12);
  if (!column && portraitSize >= MIN_PHONE_AGGY) {
    const half = portraitSize * 0.56;
    return { x: safe.left + half + 10, y: Math.max(safe.top + half + 4, (safe.top + topBand - 4 - bob) / 2), size: portraitSize };
  }
  if (!column) return null;
  const freeBottom = column.bottom - reserveBottom - 6;
  const size = Math.min(vh * 0.24, freeBottom - column.top - bob - 8, (column.right - column.left) * 0.5);
  if (size < MIN_PHONE_AGGY) return null;
  return { x: column.left + (column.right - column.left) * 0.38, y: column.top + 4 + size * 0.56, size };
}

/**
 * Portrait desk: the dog sits in the bottom-right corner, under the subtitle band. Sets
 * --desk-dog-clear on the scene host so the subtitle column stops short of her (read by
 * .game.view-desk .dialogue-inner in globals.css, as in Chapter 1); 0 on every other layout.
 * Measured on the idle frame, so pose changes never re-wrap the subtitle.
 *
 * Also sets --desk-dlg-clear, the height the subtitle takes from the bottom of the screen (plus
 * `reserve` px for a band of the scene's own above it), so the laptop and the preview end above a
 * long (wrapped) subtitle (paws-app-shell.css).
 */
export function clearDialogueForDog(stage: Stage, wide: boolean, dog: Actor, reserve = 0): void {
  const host = stage.back.canvas.parentElement;
  if (!host) return;
  const { vw, vh } = stage;
  let px = 0;
  if (!wide && vh > vw && dog.visible) {
    const halfW = ((dog.height * dog.sprite.w) / Math.max(1, dog.sprite.h)) * 0.44;
    const inner = visibleRect(".game.view-desk .dialogue-inner");
    const right = inner ? inner.right : vw * 0.95;
    px = right - (dog.x - halfW) + 8;
  }
  const next = `${Math.max(0, Math.round(px))}px`;
  if (host.style.getPropertyValue("--desk-dog-clear") !== next) host.style.setProperty("--desk-dog-clear", next);
  const text = !wide && vh > vw ? visibleRect(".game.view-desk .dialogue-inner") : null;
  const portrait = !wide && vh > vw;
  const band = portrait ? `${Math.max(0, Math.round((text ? vh - text.top + 8 : 0) + reserve))}px` : "0px";
  if (host.style.getPropertyValue("--desk-dlg-clear") !== band) host.style.setProperty("--desk-dlg-clear", band);
}

/**
 * World view: nudges a flying actor (Aggy) down until all of him is below the top of what the
 * camera shows, the cinematic bar and the HUD included. Very wide windows (21:9) crop the
 * painted world's top, and a fixed hover height would cut his head off there.
 */
export function keepInWorldView(stage: Stage, actor: Actor): void {
  const scale = stage.scale;
  if (!(scale > 0)) return;
  const halfH = stage.vh / (2 * scale);
  const centreY = Math.min(Math.max(stage.cam.y, halfH), stage.world.h - halfH);
  const topBarPx = Math.max(stage.vh * 0.085, 70, stage.safe.top) + 8;
  const minTop = centreY - halfH + topBarPx / scale;
  const top = actor.y - actor.lift - actor.drawnHeight * actor.squash;
  if (top < minTop) actor.y += minTop - top;
}

/** The head of a standing character, on screen: the part Aggy must never cover. */
export function faceBox(actor: Actor): ScreenBox | null {
  if (!actor.visible || !(actor.height > 0) || actor.alpha < 0.3) return null;
  const halfW = actor.width * 0.32;
  const top = actor.top;
  return { left: actor.x - halfW, right: actor.x + halfW, top, bottom: top + actor.drawnHeight * 0.3 };
}

/**
 * Wide desk layouts: moves Aggy's resting spot (his centre, `half` his half size) off the HUD, the
 * laptop, the preview and the given characters' faces, to the nearest spot that is clear of all
 * of them. Keeps the spot when it is already clear, or when no clear spot is found.
 *
 * When the gutters are too narrow for any spot to fit Aggy at full size (short landscape, notched
 * phones), `scale` (below 1) says how much smaller he must be drawn to fit one. It eases toward its
 * target from frame to frame (one desk scene runs at a time).
 */
let aggyFit = 1;

export function clearAggySpot(
  x: number,
  y: number,
  half: number,
  vw: number,
  vh: number,
  actors: Actor[],
): { x: number; y: number; scale: number } {
  const pad = 6;
  const ui: ScreenBox[] = [];
  for (const selector of [".hud-bar", ".laptop", ".preview"]) {
    const r = visibleRect(selector);
    if (r) ui.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  }
  const dialogue = dialogueBox(vw);
  if (dialogue) ui.push(dialogue);
  const faces: ScreenBox[] = [];
  const bodies: ScreenBox[] = [];
  for (const actor of actors) {
    const face = faceBox(actor);
    if (!face) continue;
    faces.push(face);
    const span = actor.bodySpan;
    bodies.push({ left: actor.x + span.left, right: actor.x + span.right, top: face.top, bottom: Math.min(vh, actor.y) });
  }
  const safe = safeBox(vw, vh);
  // Clear of the characters entirely when there is room; else of their faces at least.
  let blockers = [...ui, ...bodies];
  const search = (h: number): { x: number; y: number } | null => {
    const hits = (b: ScreenBox, cx: number, cy: number) =>
      cx + h > b.left - pad && cx - h < b.right + pad && cy + h > b.top - pad && cy - h < b.bottom + pad;
    const minX = safe.left + h + 4;
    const maxX = safe.right - h - 4;
    const minY = safe.top + h + 4;
    const maxY = safe.bottom - h - 4;
    const inBounds = (cx: number, cy: number) => cx >= minX && cx <= maxX && cy >= minY && cy <= maxY;
    const clear = (cx: number, cy: number) => inBounds(cx, cy) && !blockers.some((b) => hits(b, cx, cy));
    if (clear(x, y)) return { x, y };
    // Breadth-first over "step just past an obstacle's edge" moves, two moves deep.
    let frontier = [{ x, y }];
    let best: { x: number; y: number; d: number } | null = null;
    for (let depth = 0; depth < 2 && !best; depth++) {
      const next: { x: number; y: number }[] = [];
      for (const p of frontier) {
        for (const b of blockers) {
          if (!hits(b, p.x, p.y)) continue;
          const moves = [
            { x: p.x, y: b.bottom + pad + h + 1 },
            { x: p.x, y: b.top - pad - h - 1 },
            { x: b.left - pad - h - 1, y: p.y },
            { x: b.right + pad + h + 1, y: p.y },
          ];
          for (const m of moves) {
            const c = { x: Math.min(Math.max(m.x, minX), maxX), y: Math.min(Math.max(m.y, minY), maxY) };
            if (clear(c.x, c.y)) {
              const d = Math.hypot(c.x - x, c.y - y);
              if (!best || d < best.d) best = { ...c, d };
            } else next.push(c);
          }
        }
      }
      frontier = next.slice(0, 24);
    }
    return best ? { x: best.x, y: best.y } : null;
  };
  // Short landscape and notched phones narrow the gutters: when no spot fits Aggy at full size,
  // he shrinks until one does.
  // Off the characters altogether, a little smaller if that is what it takes; else off their faces.
  let spot: { x: number; y: number } | null = null;
  let target = 1;
  const passes = bodies.length ? [[...ui, ...bodies], [...ui, ...faces]] : [ui];
  for (const [i, pass] of passes.entries()) {
    blockers = pass;
    const sizes = i === 0 && passes.length > 1 ? [1, 0.85, 0.72] : [1, 0.85, 0.72, 0.6, 0.5];
    for (const k of sizes) {
      spot = search(half * k);
      target = k;
      if (spot) break;
    }
    if (spot) break;
  }
  if (!spot) {
    // Nothing clear even at half size: still never inside a safe-area inset.
    target = 1;
    spot = {
      x: Math.min(Math.max(x, safe.left + half + 4), Math.max(safe.left + half + 4, safe.right - half - 4)),
      y: Math.min(Math.max(y, safe.top + half + 4), Math.max(safe.top + half + 4, safe.bottom - half - 4)),
    };
  }
  aggyFit += (target - aggyFit) * 0.2;
  if (Math.abs(target - aggyFit) < 0.005) aggyFit = target;
  return { ...spot, scale: aggyFit };
}

/**
 * Narrow (portrait) screens see only a slice of a wide world shot. Slides the shot's centre
 * sideways so no character is cut in half by the screen edge: each is either fully in view or
 * fully out, showing as many as possible, as close to the intended centre as possible.
 * Wide screens get the shot unchanged.
 */
export function uncutFraming<T extends { x: number; y: number; zoom: number }>(stage: Stage, shot: T, actors: Actor[]): T {
  const { vw, vh } = stage;
  if (vw >= vh * 0.9) return shot;
  const scale = stage.cover * shot.zoom;
  const halfW = vw / (2 * scale);
  const minX = halfW;
  const maxX = stage.world.w - halfW;
  if (maxX <= minX) return shot;
  const spans = actors
    .filter((a) => a.visible && a.height > 0)
    .map((a) => ({ l: a.x - a.width * 0.5 - 10, r: a.x + a.width * 0.5 + 10 }));
  let best: { x: number; shown: number; d: number } | null = null;
  for (let x = minX; x <= maxX; x += 4) {
    const l = x - halfW;
    const r = x + halfW;
    let shown = 0;
    let cut = false;
    for (const s of spans) {
      if (s.l >= l && s.r <= r) shown++;
      else if (s.r > l && s.l < r) cut = true;
    }
    if (cut) continue;
    const d = Math.abs(x - shot.x);
    if (!best || shown > best.shown || (shown === best.shown && d < best.d)) best = { x, shown, d };
  }
  return best ? { ...shot, x: best.x } : shot;
}

/** What a portrait slot shows, per stage: who stands there and how far their slide-in has got. */
const slotState = new WeakMap<Stage, { who: Actor; t: number }>();

export interface PortraitSlot {
  /** Right edge of the character standing in the slot. */
  right: number;
}

function setHeroClear(stage: Stage, px: number) {
  const host = stage.back.canvas.parentElement;
  if (!host) return;
  const next = `${Math.max(0, Math.round(px))}px`;
  if (host.style.getPropertyValue("--desk-hero-clear") !== next) host.style.setProperty("--desk-hero-clear", next);
}

/**
 * Portrait tablets (as in Chapter 1): the free band between the laptop (or the app preview) and the
 * bottom edge gets a big, waist-up portrait at its left, cropped by the bottom edge like a
 * fighting-game portrait, and the subtitle wraps between it and the dog (--desk-hero-clear, read by
 * .game.view-desk .dialogue-inner in globals.css). The portrait is the hero, or the other character
 * (Elena, Dr. Carmen) while they speak; a new speaker slides in. Phones have no room for it beside
 * a readable subtitle, so nothing is drawn there. Returns the slot, or null when none is drawn.
 */
export function drawPortraitSpeaker(
  stage: Stage,
  ctx: CanvasRenderingContext2D,
  time: number,
  dt: number,
  wide: boolean,
  hero: Actor,
  others: Actor[],
  heroOffset = 0,
): PortraitSlot | null {
  const { vw, vh } = stage;
  const laptop = !wide && vh > vw ? visibleRect(".game.view-desk .laptop") : null;
  const preview = laptop ? visibleRect(".preview") : null;
  const top = laptop ? Math.max(laptop.bottom, preview?.bottom ?? 0) + 8 : vh;
  const band = vh - top;
  const height = band * 1.8;
  const halfOf = (a: Actor) => ((height * a.sprite.w) / Math.max(1, a.sprite.h)) * 0.36;
  const widest = Math.max(halfOf(hero), ...others.map(halfOf));
  const x = Math.max(widest + vw * 0.02, vw * 0.04 + widest * 0.9);
  const room = vw - (x + widest) - vw * 0.27;
  if (!laptop || band < vh * 0.14 || room < 300) {
    setHeroClear(stage, 0);
    slotState.delete(stage);
    return null;
  }
  const state = slotState.get(stage) ?? { who: hero, t: 1 };
  const speaking = others.find((a) => a.talking) ?? (hero.talking ? hero : null);
  if (speaking && speaking !== state.who) {
    state.who = speaking;
    state.t = 0;
  }
  state.t = Math.min(1, state.t + dt * 3.2);
  slotState.set(stage, state);
  for (const a of [hero, ...others]) if (a !== state.who) a.visible = false;
  const who = state.who;
  const slide = 1 - (1 - state.t) * (1 - state.t);
  who.visible = true;
  who.height = height;
  who.facing = 1;
  // Fully on screen (and inside a left safe-area inset): the painted body, hair and arms included.
  const restX = Math.max(x, safeBox(vw, vh).left + 4 - who.bodySpan.left);
  who.x = restX - (1 - slide) * (widest * 2 + vw * 0.05) + (who === hero ? heroOffset : 0);
  who.y = top + height;
  who.shadow = 0;
  who.draw(ctx, time);
  const inner = visibleRect(".game.view-desk .dialogue-inner");
  const innerLeft = inner ? inner.left : vw * 0.05;
  setHeroClear(stage, x + widest + 12 - innerLeft);
  return { right: x + widest };
}

/**
 * How fast Aggy closes in on his target: on short landscape screens the laptop leaves no route
 * around it, so when the straight line to his next spot crosses the laptop or the preview he
 * swoops across in a blink instead of drifting over the UI.
 */
export function transitRate(x0: number, y0: number, x1: number, y1: number, half: number, base: number): number {
  const boxes = [visibleRect(".laptop"), visibleRect(".preview")].filter((r): r is DOMRect => r !== null);
  if (!boxes.length || Math.hypot(x1 - x0, y1 - y0) < half) return base;
  for (let i = 1; i < 8; i++) {
    const t = i / 8;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    if (boxes.some((b) => x + half > b.left && x - half < b.right && y + half > b.top && y - half < b.bottom)) return base * 4;
  }
  return base;
}

/** The subtitle's text column (the dialogue box minus the room padded out for the dog and the hero),
 * or the whole card when the subtitle is a floating card (short landscape). */
export function dialogueBox(vw: number): ScreenBox | null {
  return cachedBox("dialogue-box", () => {
    // Measured fresh (not through visibleRect's cache): a new line mounts the subtitle, and a
    // stale "no subtitle" would let a bubble pop up over it for a few frames.
    if (typeof document === "undefined") return null;
    const cardEl = document.querySelector(".game.view-desk .dialogue");
    const card = cardEl?.getBoundingClientRect();
    if (card && card.width > 0 && card.height > 0 && card.width < vw * 0.8) return { left: card.left, top: card.top, right: card.right, bottom: card.bottom };
    const el = document.querySelector(".game.view-desk .dialogue-inner");
    const inner = el?.getBoundingClientRect();
    if (!el || !inner || !(inner.width > 0 && inner.height > 0)) return null;
    const s = getComputedStyle(el);
    const px = (v: string) => parseFloat(v) || 0;
    return {
      left: inner.left + px(s.paddingLeft),
      top: inner.top + px(s.paddingTop),
      right: inner.right - px(s.paddingRight),
      bottom: inner.bottom - px(s.paddingBottom),
    };
  });
}

const boxCache = new Map<string, { box: ScreenBox | null; at: number }>();

/** Measures a box at most once a frame (several bubbles and the particle clip ask for it). */
function cachedBox(key: string, measure: () => ScreenBox | null): ScreenBox | null {
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  const hit = boxCache.get(key);
  if (hit && now - hit.at < 8) return hit.box;
  const box = measure();
  boxCache.set(key, { box, at: now });
  return box;
}

/** The interface on a desk screen that nothing drawn on the front canvas may cover. */
function deskUiBoxes(vw: number): ScreenBox[] {
  const boxes: ScreenBox[] = [];
  // Measured fresh each frame: the preview slides and grows in, and a cached rect lags behind it.
  for (const selector of [".hud-bar", ".laptop", ".preview", ".attribution-badge"]) {
    const el = typeof document !== "undefined" ? document.querySelector(selector) : null;
    const r = el?.getBoundingClientRect();
    if (r && r.width > 0 && r.height > 0) boxes.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  }
  const dialogue = dialogueBox(vw);
  if (dialogue) boxes.push(dialogue);
  return boxes;
}

/**
 * Desk view: where an emote bubble anchored at (x, y) (drawEmote's anchor: the bubble's bottom
 * centre, `unit` its pixel size) can pop up without covering the laptop, the preview, the HUD or
 * the subtitle, as the characters themselves never do. Tries beside the head on either side,
 * then above it, then lower beside the face; the bubble prefers not to cover the emoting
 * character's own face either. Null when no spot is clear: the bubble is not drawn.
 */
export function deskEmoteSpot(stage: Stage, actor: Actor, x: number, y: number, unit: number): { x: number; y: number } | null {
  const { vw, vh } = stage;
  const ui = deskUiBoxes(vw);
  // The bubble's box around its anchor, pop overshoot and bob included.
  const halfW = unit * 6.2;
  const up = unit * 15.6;
  const down = unit * 1.2;
  const safe = safeBox(vw, vh, 4);
  const face = faceBox(actor);
  const dx = x - actor.x;
  const headTop = actor.top;
  const candidates = [
    { x, y },
    { x: actor.x - dx, y },
    { x: actor.x + dx * 0.55, y: headTop - unit },
    { x: actor.x - dx * 0.55, y: headTop - unit },
    { x: actor.x, y: headTop - unit },
    { x, y: y + unit * 9 },
    { x: actor.x - dx, y: y + unit * 9 },
  ].map((c) => ({
    x: clamp(c.x, safe.left + halfW, safe.right - halfW),
    y: clamp(c.y, safe.top + up, safe.bottom - down),
  }));
  const hits = (b: ScreenBox, c: { x: number; y: number }) =>
    c.x + halfW > b.left && c.x - halfW < b.right && c.y + down > b.top && c.y - up < b.bottom;
  const clearOf = (boxes: ScreenBox[]) => candidates.find((c) => !boxes.some((b) => hits(b, c))) ?? null;
  return (face ? clearOf([...ui, face]) : null) ?? clearOf(ui);
}

/**
 * Desk view: runs `draw` (particles: confetti, fireworks, sparkles) clipped to the screen minus the
 * laptop, the preview, the HUD and the subtitle, so a celebration never covers what they say.
 */
export function drawOutsideUi(stage: Stage, ctx: CanvasRenderingContext2D, draw: () => void): void {
  const { vw, vh } = stage;
  const boxes = deskUiBoxes(vw);
  if (!boxes.length) {
    draw();
    return;
  }
  ctx.save();
  // The clip is built in screen space; the particles draw in whatever transform the caller set.
  const transform = ctx.getTransform();
  stage.useScreen(ctx);
  // The free area as grid cells between the boxes' edges (the boxes overlap: the laptop and the preview).
  const xs = [...new Set([-vw, vw * 2, ...boxes.flatMap((b) => [b.left, b.right])])].sort((a, b) => a - b);
  const ys = [...new Set([-vh, vh * 2, ...boxes.flatMap((b) => [b.top, b.bottom])])].sort((a, b) => a - b);
  ctx.beginPath();
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < ys.length - 1; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2;
      const cy = (ys[j] + ys[j + 1]) / 2;
      if (boxes.some((b) => cx > b.left && cx < b.right && cy > b.top && cy < b.bottom)) continue;
      ctx.rect(xs[i], ys[j], xs[i + 1] - xs[i], ys[j + 1] - ys[j]);
    }
  }
  ctx.clip();
  ctx.setTransform(transform);
  draw();
  ctx.restore();
}

/** Whether a box drawn on the desk's front canvas would cover the laptop, the preview, the HUD or the subtitle. */
export function coversDeskUi(box: ScreenBox, vw: number): boolean {
  return deskUiBoxes(vw).some((b) => box.right > b.left && box.left < b.right && box.bottom > b.top && box.top < b.bottom);
}

/**
 * Short landscape phones: the hero stands waist-up in the free column right of the laptop, in the
 * strip under Aggy's spot and left of the dog, cropped by the bottom edge like a fighting-game
 * portrait (the wide desk has a gutter for the full figure; this layout does not). Sets
 * hero.visible and draws him; false (hero hidden) when the strip is too small for a readable
 * figure. `slide` (0 to 1) is how far his slide-in has got.
 */
export function drawColumnHero(
  stage: Stage,
  ctx: CanvasRenderingContext2D,
  time: number,
  hero: Actor,
  column: ScreenBox | null,
  dog: Actor,
  slide = 1,
  /** Where the strip starts, when the scene places Aggy itself (Chapter 1); else under phoneAggySpot's spot. */
  stripTop?: number,
): boolean {
  hero.visible = false;
  if (!column) return false;
  const { vw, vh } = stage;
  const dogShown = dog.visible && dog.height > 0;
  const aggy = phoneAggySpot(vw, vh, 0, 0, column, dogShown ? dog.drawnHeight : 0);
  const top = stripTop ?? (aggy ? aggy.y + aggy.size * 0.56 + vh * 0.016 + 6 : column.top);
  const right = dogShown ? dog.x + dog.bodySpan.left - 4 : column.right;
  const band = vh - top;
  if (band < 90 || right - column.left < 70) return false;
  hero.visible = true;
  hero.facing = 1;
  hero.shadow = 0;
  // Waist up: drawn about 1.75x the strip, so head and shoulders fill it.
  hero.height = band * 1.75;
  let span = hero.bodySpan;
  const room = right - column.left;
  if (span.right - span.left > room) {
    hero.height *= Math.max(0.55, room / (span.right - span.left));
    span = hero.bodySpan;
  }
  if (hero.height < band * 1.05) {
    hero.visible = false;
    return false;
  }
  hero.x = column.left - span.left + Math.max(0, (room - (span.right - span.left)) / 2) + (1 - slide) * vw * 0.4;
  hero.y = top + hero.drawnHeight;
  hero.draw(ctx, time);
  return true;
}
