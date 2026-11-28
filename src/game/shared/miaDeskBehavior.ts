import type { Actor } from "../engine/actor";
import { approach, clamp } from "../engine/core";
import type { EmoteKind, Particles } from "../engine/fx";

export interface MiaDeskCallbacks {
  emote?: (actor: Actor, kind: EmoteKind, life: number) => void;
  particles?: Particles;
}

export interface MiaDeskUpdateState {
  /** True while Mia is seated at the desk and free for autonomous companion animations. */
  active: boolean;
  /** Resting sprite mode between expressions ("bandaged" in Ch 1-4, "idle" in Ch 5-10). */
  restMode?: "idle" | "bandaged";
  /** True while the player is actively typing or focused on a prompt input. */
  typing?: boolean;
  /** True while AGY or a terminal workflow is actively thinking/building. */
  busy?: boolean;
}

let lastDeskKeystrokeAt = -Infinity;

/** Call from terminal key handlers so Mia knows the player is actively typing vs. pausing to read. */
export function notifyDeskKeystroke() {
  if (typeof performance !== "undefined") {
    lastDeskKeystrokeAt = performance.now();
  }
}

/** True when the player typed inside the desk terminal within the last 4 seconds. */
export function isDeskTerminalTyping(): boolean {
  if (typeof performance === "undefined") return false;
  return performance.now() - lastDeskKeystrokeAt < 4000;
}

type BeatKind = "idle" | "curious" | "happy" | "sleepy" | "celebrate" | "oops";

const EXPRESSIVE_MODES = new Set(["idle", "happy", "curious", "sleepy"]);

/**
 * Autonomous companion expression & micro-animation controller for Mia while
 * the player works at the terminal. Drop into any chapter's desk scene:
 *
 *   this.miaDesk = new MiaDeskAnimator(this.dog, {
 *     emote: (a, k, l) => this.emote(a, k, l),
 *     particles: this.particles,
 *   });
 *   // Inside animate(dt):
 *   this.miaDesk.update(dt, { active: this.view === "desk" && !this.happy && this.desk.dog > 0.75, typing, busy: this.working });
 *   // On step completion / typo:
 *   this.miaDesk.onStepSuccess();
 *   this.miaDesk.onOops();
 */
export class MiaDeskAnimator {
  private beat: BeatKind = "idle";
  private lastAutoBeat: "curious" | "happy" | "sleepy" | null = null;
  private beatAge = 0;
  private beatDur = 0;
  private cooldown = 2.4 + Math.random() * 1.8;
  private tiltDir = 1;
  private wasActive = false;
  private restMode: "idle" | "bandaged" = "idle";
  private appliedMode: "idle" | "bandaged" | "happy" | "curious" | "sleepy" | null = null;

  constructor(
    private dog: Actor,
    private callbacks: MiaDeskCallbacks = {},
  ) {}

  private isOwnedMode(restMode: "idle" | "bandaged"): boolean {
    return this.dog.mode === restMode || EXPRESSIVE_MODES.has(this.dog.mode);
  }

  private setMode(mode: "idle" | "bandaged" | "happy" | "curious" | "sleepy") {
    this.dog.mode = mode;
    this.appliedMode = mode;
  }

  /** Trigger an excited perk-up + happy face + heart & sparkle burst when a terminal step completes. */
  onStepSuccess(force = false) {
    if ((!this.wasActive && !force) || this.dog.talking) return;
    this.dog.bandagedPaw = this.restMode === "bandaged";
    this.beat = "celebrate";
    this.beatAge = 0;
    this.beatDur = 1.65;
    this.cooldown = this.nextCooldown();
    this.setMode("happy");
    this.dog.grin = Math.max(this.dog.grin, 0.45);
    this.callbacks.emote?.(this.dog, "heart", 1.3);

    const p = this.callbacks.particles;
    if (p && this.dog.visible) {
      const topY = this.dog.top + this.dog.drawnHeight * 0.24;
      p.burst(this.dog.x, topY, 9, {
        colors: ["#fde047", "#38bdf8", "#f472b6", "#ffffff"],
        speed: Math.max(95, this.dog.drawnHeight * 0.7),
        life: 0.68,
        size: 5,
        shape: "star",
      });
      p.burst(this.dog.x, topY - 8, 4, {
        colors: ["#f43f5e", "#fda4af"],
        speed: Math.max(75, this.dog.drawnHeight * 0.55),
        life: 0.75,
        size: 5,
        shape: "heart",
      });
    }
  }

  /** Trigger a sympathetic curious head-tilt + `?` emote when the player hits a typo or oops. */
  onOops() {
    if (!this.wasActive || this.dog.talking) return;
    this.beat = "oops";
    this.beatAge = 0;
    this.beatDur = 1.35;
    this.tiltDir = -1;
    this.cooldown = this.nextCooldown();
    this.setMode("curious");
    this.callbacks.emote?.(this.dog, "ask", 1.1);
  }

  /** Optional sync when the player pets Mia so her happy reaction holds smoothly. */
  onPet() {
    if (!this.wasActive || this.dog.talking) return;
    this.beat = "happy";
    this.beatAge = 0;
    this.beatDur = 1.7;
    this.cooldown = this.nextCooldown();
    this.setMode("happy");
  }

  /** Reset Mia back to neutral idle transforms (e.g. on skip or scene leave). */
  reset(restMode?: "idle" | "bandaged") {
    if (restMode) this.restMode = restMode;
    this.beat = "idle";
    this.beatAge = 0;
    this.beatDur = 0;
    this.cooldown = 2.6 + Math.random() * 1.8;
    this.wasActive = false;
    if (this.appliedMode && this.dog.mode === this.appliedMode) {
      this.dog.mode = this.restMode;
    }
    this.appliedMode = null;
    this.dog.tilt = 0;
    this.dog.lift = 0;
    this.dog.squash = 1;
  }

  update(dt: number, state: MiaDeskUpdateState) {
    this.updateBeat(dt, state);
    this.clampHopUnderPreview();
  }

  private ceilingCheckedAt = -Infinity;
  private ceiling: number | null = null;

  /**
   * On portrait phones Mia sits just under the Paws preview; keep her hops from poking over its
   * bottom edge. The preview rect is re-read at most 4x a second.
   */
  private clampHopUnderPreview() {
    if (typeof document === "undefined" || this.dog.lift <= 0) return;
    const now = typeof performance !== "undefined" ? performance.now() : 0;
    if (now - this.ceilingCheckedAt > 250) {
      this.ceilingCheckedAt = now;
      const r = document.querySelector(".preview")?.getBoundingClientRect();
      const halfW = this.dog.drawnHeight * 0.5;
      const overlapsX = !!r && r.width > 0 && this.dog.x + halfW > r.left && this.dog.x - halfW < r.right;
      this.ceiling = overlapsX && r ? r.bottom + 4 : null;
    }
    if (this.ceiling === null) return;
    const restingTop = this.dog.y - this.dog.drawnHeight * this.dog.squash;
    this.dog.lift = Math.min(this.dog.lift, Math.max(0, restingTop - this.ceiling));
  }

  private updateBeat(dt: number, state: MiaDeskUpdateState) {
    const { active, restMode = "idle", typing = false, busy = false } = state;
    this.restMode = restMode;
    if (this.dog) {
      this.dog.bandagedPaw = restMode === "bandaged";
    }

    if (!active || this.dog.talking) {
      if (this.wasActive) {
        this.wasActive = false;
        this.beat = "idle";
        this.beatAge = 0;
        this.beatDur = 0;
        if (this.appliedMode && this.dog.mode === this.appliedMode) {
          this.dog.mode = restMode;
        }
        this.appliedMode = null;
      }
      return;
    }

    this.wasActive = true;
    const h = Math.max(80, this.dog.height);

    // If a non-desk mode (e.g. walk/limp) is explicitly set externally, don't fight it
    if (!this.isOwnedMode(restMode)) {
      return;
    }

    if (this.beat === "idle") {
      // Gently return transforms to resting posture
      this.setMode(restMode);
      this.dog.tilt = approach(this.dog.tilt, 0, 8, dt);
      this.dog.lift = approach(this.dog.lift, 0, 12, dt);
      this.dog.squash = approach(this.dog.squash, 1, 10, dt);

      const pace = typing || busy ? 1.25 : 1;
      this.cooldown -= dt * pace;
      if (this.cooldown <= 0) {
        this.startAutonomousBeat(typing, busy);
      }
      return;
    }

    this.beatAge += dt;
    const t = this.beatAge;
    const progress = clamp(t / Math.max(0.01, this.beatDur), 0, 1);
    const env = Math.sin(progress * Math.PI); // smooth 0 -> 1 -> 0 envelope

    if (this.beat === "curious") {
      this.setMode("curious");
      const targetTilt = this.tiltDir * (0.048 + Math.sin(t * 2.4) * 0.01) * env;
      const perkHop = t < 0.24 ? Math.sin((t / 0.24) * Math.PI) * h * 0.022 : 0;
      this.dog.tilt = approach(this.dog.tilt, targetTilt, 10, dt);
      this.dog.lift = approach(this.dog.lift, perkHop, 18, dt);
      this.dog.squash = approach(this.dog.squash, 1 + (t < 0.22 ? 0.025 : 0), 12, dt);
    } else if (this.beat === "happy") {
      this.setMode("happy");
      const hop = Math.abs(Math.sin(t * 7.0)) * h * 0.028 * env;
      const pantSquash = 1 + Math.sin(t * 14.0) * 0.016 * env;
      const sway = Math.sin(t * 7.0) * 0.024 * env;
      this.dog.lift = approach(this.dog.lift, hop, 18, dt);
      this.dog.squash = approach(this.dog.squash, pantSquash, 16, dt);
      this.dog.tilt = approach(this.dog.tilt, sway, 12, dt);
    } else if (this.beat === "sleepy") {
      this.setMode("sleepy");
      const nodTilt = Math.sin(t * 1.9) * 0.026 * env;
      const cozySquash = 1 - 0.02 * env + Math.sin(t * 2.1) * 0.008 * env;
      this.dog.tilt = approach(this.dog.tilt, nodTilt, 6, dt);
      this.dog.lift = approach(this.dog.lift, 0, 10, dt);
      this.dog.squash = approach(this.dog.squash, cozySquash, 8, dt);
    } else if (this.beat === "celebrate") {
      this.setMode("happy");
      const bounce = Math.abs(Math.sin(t * 9.5)) * h * 0.055 * (1 - progress * 0.55);
      const cheerTilt = Math.sin(t * 9.5) * 0.042 * (1 - progress * 0.45);
      const cheerSquash = 1 + Math.sin(t * 19.0) * 0.024 * (1 - progress * 0.5);
      this.dog.lift = approach(this.dog.lift, bounce, 22, dt);
      this.dog.tilt = approach(this.dog.tilt, cheerTilt, 16, dt);
      this.dog.squash = approach(this.dog.squash, cheerSquash, 16, dt);
    } else if (this.beat === "oops") {
      this.setMode("curious");
      const hop = t < 0.22 ? Math.sin((t / 0.22) * Math.PI) * h * 0.032 : 0;
      const tilt = -0.062 * env;
      this.dog.lift = approach(this.dog.lift, hop, 20, dt);
      this.dog.tilt = approach(this.dog.tilt, tilt, 12, dt);
      this.dog.squash = approach(this.dog.squash, 1, 10, dt);
    }

    if (this.beatAge >= this.beatDur) {
      this.beat = "idle";
      this.beatAge = 0;
      this.beatDur = 0;
      this.setMode(restMode);
      this.cooldown = this.nextCooldown();
    }
  }

  private nextCooldown(): number {
    return 3.5 + Math.random() * 2.5;
  }

  private startAutonomousBeat(typing: boolean, busy: boolean) {
    // Weighted pool: curious head-tilt is favored when watching you type or while AGY builds;
    // sleepy cozy blink/nod appears when pausing to read!
    const pool: ("curious" | "happy" | "sleepy")[] =
      typing || busy
        ? ["curious", "curious", "happy", "curious", "happy"]
        : ["curious", "happy", "sleepy", "curious", "happy", "sleepy"];

    const candidates = pool.filter((b) => b !== this.lastAutoBeat);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)] ?? "curious";
    this.lastAutoBeat = chosen;
    this.beat = chosen;
    this.beatAge = 0;

    if (chosen === "curious") {
      this.beatDur = 2.1 + Math.random() * 0.85;
      this.tiltDir = Math.random() < 0.65 ? -1 : 1; // usually leans gently toward the terminal on the left
      this.setMode("curious");
      if (Math.random() < 0.58) {
        const kind: EmoteKind = Math.random() < 0.6 ? "ask" : "note";
        this.callbacks.emote?.(this.dog, kind, 1.15);
      }
    } else if (chosen === "happy") {
      this.beatDur = 1.9 + Math.random() * 0.75;
      this.setMode("happy");
      if (Math.random() < 0.42) {
        const kind: EmoteKind = Math.random() < 0.55 ? "note" : "paw";
        this.callbacks.emote?.(this.dog, kind, 1.1);
      }
    } else {
      this.beatDur = 2.3 + Math.random() * 0.9;
      this.setMode("sleepy");
    }
  }
}
