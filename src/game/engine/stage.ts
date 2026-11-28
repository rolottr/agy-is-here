import { clamp } from "./core";

/** Safe-area insets, in CSS px: the screen strips a notch, the Dynamic Island or the home bar may cover. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * The part of each stage canvas that no notch or Dynamic Island covers, in canvas (device) pixels.
 * Actor.draw reads it to keep characters out of the safe-area strips while the background still
 * fills the whole screen under them.
 */
const safeZones = new WeakMap<HTMLCanvasElement, { left: number; top: number; right: number; bottom: number }>();

export function safeZoneOf(canvas: HTMLCanvasElement) {
  return safeZones.get(canvas) ?? null;
}

let liveInsets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** The safe-area insets the running stage last measured (zero before any stage has measured them). */
export function screenInsets(): Insets {
  return liveInsets;
}

/**
 * The CSS that measures the insets. Each side reads a --stage-safe-* variable first, so a test can
 * simulate a notched phone by setting it on :root.
 */
const PROBE_PADDING = (["top", "right", "bottom", "left"] as const)
  .map((side) => `var(--stage-safe-${side}, env(safe-area-inset-${side}, 0px))`)
  .join(" ");

/** Most pixels one stage canvas may hold: half WebKit's 16.7M canvas area limit, as there are two. */
const MAX_CANVAS_PIXELS = 8_388_608;

/** Most device pixels a CSS-filtered layer may cover before WebKit stops compositing it. */
const MAX_LAYER_PIXELS = 12_000_000;

/**
 * The two full-viewport canvases the game draws on, and the camera that maps
 * the 1672x941 painted world onto whatever shape the browser window is.
 *
 * `back` sits under the DOM (terminal, app preview); `front` sits over it, so
 * Aggy can fly out of the screen and in front of the interface.
 */
export class Stage {
  readonly world = { w: 1672, h: 941 };
  /** World point at the centre of the view, and zoom relative to "cover the viewport". */
  cam = { x: 836, y: 470.5, zoom: 1 };
  vw = 1;
  vh = 1;
  dpr = 1;
  time = 0;
  /**
   * Real seconds since the previous frame (up to 1s). The render step (`dt`) is clamped to 50ms so
   * physics never jumps, which makes it run slower than the wall clock when frames are slow; drive
   * cutscene timing (the Director) with this instead, so an intro finishes on time at any frame rate.
   */
  clockDt = 0;
  /**
   * Safe-area insets (env(safe-area-inset-*)), refreshed on every resize. The canvases still fill the
   * whole screen; scenes keep characters, Aggy and canvas text inside `safeRect`.
   */
  safe: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  readonly back: CanvasRenderingContext2D;
  readonly front: CanvasRenderingContext2D;
  private shakeAmount = 0;
  private shakeX = 0;
  private shakeY = 0;
  private raf = 0;
  private last = 0;
  private observer: ResizeObserver;
  private probe: HTMLDivElement | null = null;
  private healthTimer = 0;
  /** The defocus blur is drawn into the back canvas instead of by CSS (see syncDefocus). */
  private canvasBlur = false;
  private healthTries = 0;
  private readonly onRestored = () => {
    this.applySize(true);
    this.applyCanvasBlur();
  };

  constructor(
    private backCanvas: HTMLCanvasElement,
    private frontCanvas: HTMLCanvasElement,
    private frame: (stage: Stage, dt: number, clockDt: number) => void,
  ) {
    this.back = backCanvas.getContext("2d")!;
    this.front = frontCanvas.getContext("2d")!;
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(backCanvas);
    for (const canvas of [backCanvas, frontCanvas]) canvas.addEventListener("contextrestored", this.onRestored);
    if (typeof document !== "undefined") {
      // A hidden box padded by the insets: its size changes whenever they do (rotation), which
      // the observer reports even when the canvas keeps its size.
      const probe = document.createElement("div");
      probe.setAttribute("aria-hidden", "true");
      probe.style.cssText = `position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:${PROBE_PADDING}`;
      document.body.appendChild(probe);
      this.probe = probe;
      this.observer.observe(probe, { box: "border-box" });
    }
    this.resize();
  }

  start() {
    this.last = performance.now();
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      // Clamp the step so a backgrounded tab resumes without a jump cut.
      const elapsed = Math.max(0, (now - this.last) / 1000);
      const dt = Math.min(0.05, elapsed);
      this.clockDt = Math.min(1, elapsed);
      this.last = now;
      this.time += dt;
      // A missed resize notification (WebKit can drop one in a quick rotate-and-back) must never
      // leave the stage laid out for the old screen shape.
      const canvas = this.backCanvas;
      if (canvas.clientWidth > 0 && (Math.abs(canvas.clientWidth - this.vw) > 1 || Math.abs(canvas.clientHeight - this.vh) > 1)) this.resize();
      this.shakeAmount = Math.max(0, this.shakeAmount - dt * 38);
      this.shakeX = (Math.random() - 0.5) * 2 * this.shakeAmount;
      this.shakeY = (Math.random() - 0.5) * 2 * this.shakeAmount;
      this.syncDefocus();
      this.frame(this, dt, this.clockDt);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (typeof window !== "undefined") window.clearTimeout(this.healthTimer);
    for (const canvas of [this.backCanvas, this.frontCanvas]) canvas.removeEventListener("contextrestored", this.onRestored);
    this.observer.disconnect();
    this.probe?.remove();
    this.probe = null;
  }

  /** Stage time of the last real change of the screen size (rotation, window resize). */
  private resizedAt = -Infinity;

  /**
   * True for a moment after the screen changed size: the desk layout has just moved, so whatever
   * glides toward its spot (Aggy, the drones) jumps there instead of drifting across the laptop.
   */
  get justResized() {
    return this.time - this.resizedAt < 0.35;
  }

  /** A follow rate for approach(): `rate`, or a snap right after a resize. */
  followRate(rate: number) {
    return this.justResized ? 1000 : rate;
  }

  resize() {
    // The layout size, not getBoundingClientRect: the desk view scales the back canvas up 4%
    // (.layer-back.defocus), and the transformed rect would make every layout read a screen 4%
    // bigger than it is after a rotation or a window resize (a phone in landscape then gets the
    // wide desk, the hero drawn over the laptop).
    const canvas = this.backCanvas;
    let width = canvas.clientWidth;
    let height = canvas.clientHeight;
    if (!(width > 0 && height > 0)) {
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
    }
    const changed = Math.abs(width - this.vw) > 0.5 || Math.abs(height - this.vh) > 0.5;
    this.vw = Math.max(1, width);
    this.vh = Math.max(1, height);
    if (changed) this.resizedAt = this.time;
    // Chunky pixel art gains nothing from a retina buffer; cap it so 4K screens stay at 60fps,
    // and keep each backing store well under WebKit's canvas area limit (16.7M px), past which
    // it silently stops drawing (a black scene on an ultrawide screen).
    const areaCap = Math.sqrt(MAX_CANVAS_PIXELS / (this.vw * this.vh));
    this.dpr = Math.max(0.25, Math.min(window.devicePixelRatio || 1, 2, 2400 / this.vw, areaCap));
    this.applySize();
    // Resizing a canvas resets its context state, the blur filter included.
    this.applyCanvasBlur();
    this.readInsets();
    this.scheduleHealthCheck();
  }

  private applySize(force = false) {
    const w = Math.max(1, Math.round(this.vw * this.dpr));
    const h = Math.max(1, Math.round(this.vh * this.dpr));
    for (const canvas of [this.backCanvas, this.frontCanvas]) {
      // A zero-size pass drops the old buffer, so the browser allocates a fresh one.
      if (force) canvas.width = canvas.height = 0;
      // Assigning the size clears the canvas; only do it when the size really changed.
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
    }
  }

  /**
   * After a burst of resizes, checks that the back canvas really draws (every scene paints it
   * opaque). WebKit can fail to allocate a backing store mid-burst and then draws nothing on
   * it: the whole scene turns black. A lost context is reallocated, up to twice per resize.
   */
  private scheduleHealthCheck() {
    if (typeof window === "undefined") return;
    window.clearTimeout(this.healthTimer);
    this.healthTries = 0;
    const check = () => {
      if (!this.raf) return;
      if (this.backDraws()) return;
      if (this.healthTries++ >= 2) return;
      this.applySize(true);
      this.applyCanvasBlur();
      this.healthTimer = window.setTimeout(check, 400);
    };
    this.healthTimer = window.setTimeout(check, 400);
  }

  /**
   * The desk view blurs the back canvas with a CSS filter (.layer-back.defocus). WebKit cannot
   * composite a blurred layer past its texture limit (an ultrawide window on a retina screen):
   * the whole scene turns black. There the blur moves into the canvas itself (a small backing
   * store), and the CSS keeps only the cheap brightness filter.
   */
  private syncDefocus() {
    const canvas = this.backCanvas;
    const ratio = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    const big = canvas.classList.contains("defocus") && this.vw * this.vh * ratio * ratio > MAX_LAYER_PIXELS;
    if (big === this.canvasBlur) return;
    this.canvasBlur = big;
    canvas.style.filter = big ? "brightness(0.5) saturate(0.9)" : "";
    this.applyCanvasBlur();
  }

  private applyCanvasBlur() {
    const ctx = this.back as CanvasRenderingContext2D & { filter?: string };
    if ("filter" in ctx) ctx.filter = this.canvasBlur ? `blur(${(7 * this.dpr).toFixed(1)}px)` : "none";
  }

  private backDraws(): boolean {
    const ctx = this.back as CanvasRenderingContext2D & { isContextLost?: () => boolean };
    if (ctx.isContextLost?.()) return false;
    const { width, height } = ctx.canvas;
    if (!(width > 0 && height > 0)) return true;
    try {
      return ctx.getImageData(width >> 1, height >> 1, 1, 1).data[3] > 0;
    } catch {
      return true;
    }
  }

  private readInsets() {
    const probe = this.probe;
    let next: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
    if (probe) {
      const s = getComputedStyle(probe);
      const px = (v: string) => Math.max(0, parseFloat(v) || 0);
      next = { top: px(s.paddingTop), right: px(s.paddingRight), bottom: px(s.paddingBottom), left: px(s.paddingLeft) };
    }
    this.safe = next;
    liveInsets = next;
    const { dpr } = this;
    const zone = {
      left: next.left * dpr,
      top: next.top * dpr,
      right: (this.vw - next.right) * dpr,
      bottom: (this.vh - next.bottom) * dpr,
    };
    safeZones.set(this.backCanvas, zone);
    safeZones.set(this.frontCanvas, zone);
  }

  /** The part of the screen no notch, Dynamic Island or home bar covers, in CSS px. */
  get safeRect() {
    const { safe, vw, vh } = this;
    return { left: safe.left, top: safe.top, right: vw - safe.right, bottom: vh - safe.bottom };
  }

  shake(amount: number) {
    this.shakeAmount = Math.max(this.shakeAmount, amount);
  }

  get cover() {
    return Math.max(this.vw / this.world.w, this.vh / this.world.h);
  }

  /** Screen pixels per world unit. */
  get scale() {
    return this.cover * this.cam.zoom;
  }

  /** The camera centre after clamping, so the view never leaves the painted area. */
  private centre() {
    const halfW = this.vw / (2 * this.scale);
    const halfH = this.vh / (2 * this.scale);
    const { w, h } = this.world;
    return {
      x: halfW >= w / 2 ? w / 2 : clamp(this.cam.x + this.shakeX / this.scale, halfW, w - halfW),
      y: halfH >= h / 2 ? h / 2 : clamp(this.cam.y + this.shakeY / this.scale, halfH, h - halfH),
    };
  }

  toScreen(wx: number, wy: number) {
    const c = this.centre();
    return { x: (wx - c.x) * this.scale + this.vw / 2, y: (wy - c.y) * this.scale + this.vh / 2 };
  }

  /** Draw in world units. `parallax` above 1 slides a layer faster than the scene (foreground). */
  useWorld(ctx: CanvasRenderingContext2D, parallax = 1) {
    const c = this.centre();
    const s = this.scale * this.dpr;
    const cx = this.world.w / 2 + (c.x - this.world.w / 2) * parallax;
    ctx.setTransform(s, 0, 0, s, (this.vw * this.dpr) / 2 - cx * s, (this.vh * this.dpr) / 2 - c.y * s);
  }

  /** Draw in CSS pixels. */
  useScreen(ctx: CanvasRenderingContext2D) {
    ctx.setTransform(this.dpr, 0, 0, this.dpr, this.shakeX * this.dpr, this.shakeY * this.dpr);
  }

  clear(ctx: CanvasRenderingContext2D) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }

  /** The camera that fits a world rectangle in view on any aspect ratio. */
  framing(x0: number, y0: number, x1: number, y1: number, maxZoom = 3) {
    const zoom = Math.min(this.vw / ((x1 - x0) * this.cover), this.vh / ((y1 - y0) * this.cover));
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, zoom: clamp(zoom, 1.03, maxZoom) };
  }
}
