import { audio } from "./audio";
import { TAU } from "./core";
import type { Sprite } from "./assets";
import { safeZoneOf } from "./stage";

/** Where a frame's painted (non-transparent) pixels are, as fractions of its size. */
interface Opaque {
  left: number;
  right: number;
  top: number;
}

const opaqueCache = new WeakMap<HTMLImageElement, Opaque>();

/** The painted part of a sprite frame: its transparent margins are not the character's body. */
function opaqueOf(img: HTMLImageElement): Opaque {
  const cached = opaqueCache.get(img);
  if (cached) return cached;
  const full = { left: 0, right: 1, top: 0 };
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h || typeof document === "undefined") return full;
  let found = full;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = Math.min(w, 160);
    canvas.height = Math.max(1, Math.round((h * canvas.width) / w));
    const c = canvas.getContext("2d", { willReadFrequently: true });
    if (c) {
      c.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = c.getImageData(0, 0, canvas.width, canvas.height).data;
      let left = canvas.width;
      let right = -1;
      let top = canvas.height;
      for (let y = 0; y < canvas.height; y++) {
        for (let x = 0; x < canvas.width; x++) {
          if (data[(y * canvas.width + x) * 4 + 3] < 48) continue;
          if (x < left) left = x;
          if (x > right) right = x;
          if (y < top) top = y;
        }
      }
      if (right >= 0) found = { left: left / canvas.width, right: (right + 1) / canvas.width, top: top / canvas.height };
    }
  } catch {
    // A tainted or unreadable image: treat the whole frame as body.
  }
  opaqueCache.set(img, found);
  return found;
}

export type ActorMode =
  | "idle"
  | "walk"
  | "kneel"
  | "bandage"
  | "carry"
  | "phone"
  | "limp"
  | "bandaged"
  | "excited"
  | "happy"
  | "curious"
  | "sleepy";

/**
 * Multi-frame pixel-art character actor with real-time audio-driven 4-state
 * lip-sync (closed / half-open / wide-open + natural eye blinks) and dedicated
 * pose frames (walk cycle, kneeling, bandaging, carrying Mia, limping, excited).
 */
export class Actor {
  /** Where the feet touch the ground, in the units of the active transform. */
  x = 0;
  y = 0;
  /** Drawn standing height in the same units. */
  height = 500;
  /** 1 as painted (facing right), -1 mirrored. */
  facing: 1 | -1 = 1;
  alpha = 1;
  /** Distance off the ground (hops, jumps). */
  lift = 0;
  /** Vertical squash; width compensates subtly to keep volume. */
  squash = 1;
  /** Lean, in radians, about the feet. */
  tilt = 0;
  /** Current semantic pose mode. */
  mode: ActorMode = "idle";
  /** Monotonic walk token so an older unfinished walk can never clobber a newer one. */
  walkId = 0;
  /** Walk intensity, 0 to 1 (drives walk/carry frame stepping). */
  stride = 0;
  phase = 0;
  /** Steps per second while walking. */
  cadence = 2.4;
  breathe = 1;
  talking = false;
  /** Holds the open-mouth frame for this many seconds (a grin, a bark). */
  grin = 0;
  /** Subtle excited/bandaging motion speed when active. */
  busy = 0;
  dim = 0;
  flash = 0;
  glow: string | null = null;
  glowAmount = 0;
  shadow = 1;
  visible = true;
  /** True in Ch 1-4 so Mia's happy/curious/sleepy faces keep her paw bandage visible. */
  bandagedPaw = false;
  /**
   * On a stage canvas, nudges the actor out of the safe-area strips (notch, Dynamic Island) before
   * drawing; see keepInSafeZone. Off for actors whose position must match something else exactly.
   */
  keepSafe = true;
  /** Optional custom overlay drawn in sprite pixels with origin at bottom centre. */
  overlay: ((ctx: CanvasRenderingContext2D, sprite: Sprite) => void) | null = null;

  private mouthLevel = 0;
  private blinkWait = 1.6 + Math.random() * 2.8;
  private blinkLeft = 0;
  private offset = Math.random() * TAU;

  constructor(public sprite: Sprite) {}

  private currentFrame(): { img: HTMLImageElement; scale: number } {
    const sp = this.sprite;
    const s = sp.poseScale;
    const wide = this.grin > 0 || (this.talking && this.mouthLevel > 0.52);
    const mid = this.talking && this.mouthLevel > 0.16;
    const blinking = !this.talking && this.grin <= 0 && this.blinkLeft > 0;

    if (this.mode === "kneel" && sp.kneel) {
      return { img: (wide || mid) && sp.kneelTalk ? sp.kneelTalk : sp.kneel, scale: s.kneel };
    }
    if (this.mode === "bandage" && sp.bandage) {
      return { img: sp.bandage, scale: s.bandage };
    }
    if (this.mode === "carry" && sp.carry?.length) {
      if (this.stride > 0.08) {
        const idx = Math.floor((this.phase / Math.PI) * 2) % sp.carry.length;
        return { img: sp.carry[idx], scale: s.carry };
      }
      return { img: sp.carry[1] ?? sp.carry[0], scale: s.carry };
    }
    if (this.mode === "phone" && sp.phone) {
      return { img: sp.phone, scale: s.phone };
    }
    if (this.mode === "limp" && sp.limp) {
      return { img: sp.limp, scale: s.limp };
    }
    if (this.mode === "bandaged" && sp.bandaged) {
      if (wide || mid) return { img: sp.bandagedTalk ?? sp.bandaged, scale: s.bandaged };
      return { img: sp.bandaged, scale: s.bandaged };
    }
    if (this.mode === "excited" && sp.excited) {
      // ALWAYS move Aggy's mouth when talking — using scale 1 so she doesn't jump 8% larger!
      if (this.talking) {
        if (wide) return { img: sp.talk, scale: 1 };
        if (mid) return { img: sp.talkMid, scale: 1 };
        return { img: sp.idle, scale: 1 };
      }
      return { img: sp.excited, scale: s.excited };
    }
    if (this.mode === "happy") {
      const frame = this.bandagedPaw ? (sp.bandagedHappy ?? sp.happy) : sp.happy;
      if (frame) return { img: frame, scale: s.happy };
      if (wide) return { img: this.bandagedPaw ? (sp.bandagedTalk ?? sp.talk) : sp.talk, scale: 1 };
      return { img: this.bandagedPaw ? (sp.bandaged ?? sp.idle) : sp.idle, scale: 1 };
    }
    if (this.mode === "curious") {
      if (wide) return { img: this.bandagedPaw ? (sp.bandagedTalk ?? sp.talk) : sp.talk, scale: 1 };
      const frame = this.bandagedPaw ? (sp.bandagedCurious ?? sp.curious) : sp.curious;
      if (frame) return { img: frame, scale: s.curious };
      return { img: this.bandagedPaw ? (sp.bandaged ?? sp.idle) : sp.idle, scale: 1 };
    }
    if (this.mode === "sleepy") {
      if (wide) return { img: this.bandagedPaw ? (sp.bandagedTalk ?? sp.talk) : sp.talk, scale: 1 };
      const frame = this.bandagedPaw ? (sp.bandagedSleepy ?? sp.sleepy) : sp.sleepy;
      if (frame) return { img: frame, scale: s.sleepy };
      return { img: this.bandagedPaw ? (sp.bandaged ?? sp.idle) : sp.idle, scale: 1 };
    }
    if ((this.mode === "walk" || this.stride > 0.12) && sp.walk?.length) {
      const idx = Math.floor((this.phase / Math.PI) * 2) % sp.walk.length;
      return { img: sp.walk[idx], scale: s.walk };
    }

    if (wide) return { img: sp.talk, scale: 1 };
    if (mid) return { img: sp.talkMid, scale: 1 };
    if (blinking) return { img: sp.blink, scale: 1 };
    return { img: sp.idle, scale: 1 };
  }

  get drawnHeight() {
    return this.height * this.currentFrame().scale;
  }

  get width() {
    const { img, scale } = this.currentFrame();
    return ((this.height * scale) * img.naturalWidth) / Math.max(1, img.naturalHeight);
  }

  /**
   * The painted body's horizontal extent around x, in the units of the active transform (the
   * frame's transparent margins left out, mirroring included): left is negative, right positive.
   */
  get bodySpan() {
    const { img } = this.currentFrame();
    const o = opaqueOf(img);
    // A squash below 1 widens the drawn sprite a little (see draw).
    const w = this.width * (1 + Math.max(0, 1 - this.squash) * 0.45);
    const l = (o.left - 0.5) * w;
    const r = (o.right - 0.5) * w;
    return this.facing === 1 ? { left: l, right: r } : { left: -r, right: -l };
  }

  /** Top of the head. */
  get top() {
    return this.y - this.lift - this.drawnHeight * this.squash;
  }

  /** Where a spot on the painted sprite (fractions from its top-left) currently is on stage. */
  point(fx: number, fy: number) {
    return {
      x: this.x + this.facing * (fx - 0.5) * this.width,
      y: this.y - this.lift - (1 - fy) * this.drawnHeight * this.squash,
    };
  }

  update(dt: number) {
    if (this.stride > 0.01) {
      this.phase += dt * this.cadence * Math.PI;
    }
    this.grin = Math.max(0, this.grin - dt);

    // Live audio-driven mouth amplitude
    if (this.talking) {
      this.mouthLevel = audio.getSpeechLevel();
    } else {
      this.mouthLevel = 0;
    }

    // Natural eye blink timer
    if (this.blinkLeft > 0) {
      this.blinkLeft = Math.max(0, this.blinkLeft - dt);
    } else {
      this.blinkWait -= dt;
      if (this.blinkWait <= 0) {
        this.blinkLeft = 0.13;
        this.blinkWait = 2.4 + Math.random() * 3.4;
      }
    }
  }

  /**
   * Safety net for notched phones: when the painted body reaches into a safe-area strip of the
   * stage canvas (left, right or top), moves the actor just clear of it. The scenes already place
   * everyone inside the safe rect; this catches what they do not. The push never exceeds how far
   * the body is on screen, so an actor walking or sliding in from off-screen glides in instead of
   * popping to the edge.
   */
  private keepInSafeZone(ctx: CanvasRenderingContext2D) {
    const zone = safeZoneOf(ctx.canvas);
    const W = ctx.canvas.width;
    if (!zone || (zone.left <= 0 && zone.top <= 0 && zone.right >= W)) return;
    const m = ctx.getTransform();
    if (Math.abs(m.b) > 1e-6 || Math.abs(m.c) > 1e-6 || m.a <= 0 || m.d <= 0) return;
    const span = this.bodySpan;
    // A lean about the feet swings the head sideways by about sin(tilt) x height (spins excluded).
    const lean = Math.abs(this.tilt) < 0.6 ? Math.abs(Math.sin(this.tilt)) * this.drawnHeight * this.squash : 0;
    const L = m.a * (this.x + span.left - lean) + m.e;
    const R = m.a * (this.x + span.right + lean) + m.e;
    const needL = zone.left > 0 ? zone.left - L : 0;
    const needR = zone.right < W ? R - zone.right : 0;
    let dx = 0;
    if (needL > 0 && needR > 0) dx = (zone.left + zone.right - L - R) / 2;
    else if (needL > 0 && R > 0) dx = Math.min(needL, R);
    else if (needR > 0 && L < W) dx = -Math.min(needR, W - L);
    if (dx) this.x += dx / m.a;
    if (zone.top > 0) {
      const { img } = this.currentFrame();
      const T = m.d * (this.top + this.drawnHeight * this.squash * opaqueOf(img).top) + m.f;
      const B = m.d * (this.y - this.lift) + m.f;
      if (T < zone.top && B > 0) this.y += Math.min(zone.top - T, B) / m.d;
    }
  }

  draw(ctx: CanvasRenderingContext2D, time: number) {
    if (!this.visible || this.alpha <= 0.004) return;
    if (this.keepSafe) this.keepInSafeZone(ctx);
    const { img: frame, scale } = this.currentFrame();
    const w = frame.naturalWidth;
    const h = frame.naturalHeight;
    const targetH = this.height * scale;
    const k = targetH / Math.max(1, h);

    const walking = (this.mode === "walk" || this.mode === "carry" || this.stride > 0.12) && this.stride > 0.05;
    const walkBob = walking ? Math.abs(Math.sin(this.phase)) * targetH * 0.018 * this.stride : 0;
    const walkTilt = walking ? Math.sin(this.phase) * 0.016 * this.stride * this.facing : 0;
    const bandageRock = this.mode === "bandage" && this.busy > 0 ? Math.sin(time * 9.5) * 0.025 * this.busy : 0;
    const breath = Math.sin(time * 1.9 + this.offset) * 0.0055 * this.breathe;
    const talkBounce = this.talking ? this.mouthLevel * 0.0022 : 0;

    ctx.save();
    ctx.globalAlpha *= this.alpha;

    if (this.shadow > 0) {
      const spread = Math.max(0.35, 1 - (this.lift + walkBob) / (targetH * 0.95));
      const shadowW = this.width * (this.mode === "kneel" || this.mode === "bandage" ? 0.44 : 0.42) * spread;
      ctx.fillStyle = `rgba(4, 6, 18, ${0.34 * this.shadow * spread})`;
      ctx.beginPath();
      ctx.ellipse(this.x, this.y, shadowW, Math.max(4, shadowW * 0.18), 0, 0, TAU);
      ctx.fill();
    }

    ctx.translate(this.x, this.y - this.lift - walkBob);
    ctx.rotate(this.tilt + walkTilt + bandageRock);
    const sx = this.facing * k * (1 + (1 - this.squash) * 0.45);
    const sy = k * this.squash * (1 + breath + talkBounce);
    ctx.scale(sx, sy);

    // Compare final device scale directly (avoid double-counting k) so pixel art stays razor crisp
    ctx.imageSmoothingEnabled = Math.abs(ctx.getTransform().d) < 0.85;

    if (this.glow && this.glowAmount > 0.01) {
      const tint = this.sprite.silhouette(this.glow, frame);
      const reach = 9 / k;
      const alpha = ctx.globalAlpha;
      for (let ring = 2; ring >= 1; ring--) {
        ctx.globalAlpha = alpha * this.glowAmount * (ring === 1 ? 0.95 : 0.3);
        for (let i = 0; i < 8; i++) {
          ctx.save();
          ctx.translate(Math.cos((i * TAU) / 8) * reach * ring, Math.sin((i * TAU) / 8) * reach * ring);
          ctx.drawImage(tint, -w / 2, -h, w, h);
          ctx.restore();
        }
      }
      ctx.globalAlpha = alpha;
    }

    ctx.drawImage(frame, -w / 2, -h, w, h);

    if (this.dim > 0.01) {
      const alpha = ctx.globalAlpha;
      ctx.globalAlpha = alpha * this.dim;
      const shade = this.sprite.silhouette("#050817", frame);
      ctx.drawImage(shade, -w / 2, -h, w, h);
      ctx.globalAlpha = alpha;
    }
    if (this.flash > 0.01) {
      const alpha = ctx.globalAlpha;
      ctx.globalAlpha = alpha * this.flash;
      const white = this.sprite.silhouette("#ffffff", frame);
      ctx.drawImage(white, -w / 2, -h, w, h);
      ctx.globalAlpha = alpha;
    }
    this.overlay?.(ctx, this.sprite);
    ctx.restore();
  }
}
