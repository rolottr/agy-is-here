import { Actor } from "../../engine/actor";
import { HEROES, NPCS, SCENE_BACKGROUNDS, loadImage, loadSprite, type HeroName } from "../../engine/assets";
import { audio } from "../../engine/audio";
import { Director, TAU, approach, clamp, ease, type Gate } from "../../engine/core";
import { clampToSafe, clearAggySpot, clearDialogueForDog, columnDogHeight, deskEmoteSpot, drawColumnHero, drawOutsideUi, drawPortraitSpeaker, fitAggyGutter, inLeftGutter, inRightGutter, keepInWorldView, landscapeColumn, MIN_PHONE_AGGY, phoneAggySpot, transitRate } from "../deskPocket";
import { Particles, RAINBOW, Trail, drawEmote, glow, vignette, type EmoteKind } from "../../engine/fx";
import { i18n } from "../../engine/i18n";
import { Stage } from "../../engine/stage";
import { MiaDeskAnimator, isDeskTerminalTyping } from "../../shared/miaDeskBehavior";
import {
  classifyBrainVibe,
  type BrainVibe,
  type InteractiveStepResult,
  type InteractiveTerminalEvent,
  type InteractiveTerminalStep,
  type TerminalLogEntry,
} from "../../shared/terminal/types";
import { CH2_COPY, CH2_PLAN_STEPS } from "./copy";
import ch2Lines from "./lines.json";

export type Ch2HeroLine = keyof (typeof ch2Lines)["en"]["hero"];
export type Ch2AggyLine = keyof (typeof ch2Lines)["en"]["aggy"];

export interface Ch2Line {
  speaker: string;
  color: string;
  text: string;
  sticky: boolean;
  lineKey?: { who: "hero" | "aggy"; id: string };
}

export interface Ch2UI {
  line(line: Ch2Line | null): void;
  caption(on: boolean): void;
  card(on: boolean): void;
  bars(on: boolean): void;
  view(view: "world" | "desk"): void;
  laptop(open: boolean): void;
  termStep(step: InteractiveTerminalStep | null): void;
  history(entries: TerminalLogEntry[]): void;
  modelLabel(label: string): void;
  specStyle(style: string): void;
  preview(on: boolean): void;
  previewInteractive(on: boolean): void;
  saveDeskCheckpoint(): void;
  complete(): void;
  screenRect(): DOMRect | null;
  previewRect(): DOMRect | null;
}

interface SafeBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Afterimage {
  x: number;
  y: number;
  tilt: number;
  facing: 1 | -1;
  age: number;
  size: number;
}

const FLOOR = 840;
const TURBO_COLORS = ["#22d3ee", "#38bdf8", "#facc15", "#f472b6", "#a78bfa"];
const DEEP_COLORS = ["#c084fc", "#fde047", "#a855f7", "#fef08a"];

const GRILL_Q1_LINES: Record<string, Ch2HeroLine> = {
  "quick-cards": "ch2_q1_pick_quick_cards",
  sliders: "ch2_q1_pick_sliders",
  "chat-wizard": "ch2_q1_pick_chat_wizard",
};

const GRILL_Q2_LINES: Record<string, Ch2HeroLine> = {
  "why-match": "ch2_q2_pick_why_match",
  "vet-ready": "ch2_q2_pick_vet_ready",
  "meet-now": "ch2_q2_pick_meet_now",
};

function unionSafeBox(rect: DOMRect | null, pRect: DOMRect | null, wide: boolean, vw: number): SafeBox | null {
  if (!rect && !pRect) return null;
  const deckPad = wide && rect ? vw * 0.022 + 12 : 0;
  const left = Math.min(rect ? rect.left - deckPad : Infinity, pRect?.left ?? Infinity) - 8;
  const top = Math.min(rect ? rect.top - 8 : Infinity, pRect?.top ?? Infinity) - 8;
  const right = Math.max(rect ? rect.right + deckPad : -Infinity, pRect?.right ?? -Infinity) + 8;
  const bottom = Math.max(rect ? rect.bottom + (wide ? 42 : 16) : -Infinity, pRect?.bottom ?? -Infinity) + 8;
  return { left, top, right, bottom };
}

function pushOutsideBox(
  x: number,
  y: number,
  halfW: number,
  halfH: number,
  box: SafeBox | null,
  hudRect: DOMRect | null,
  vw: number,
  vh: number,
) {
  const minTopY = hudRect ? hudRect.bottom + halfH + 6 : halfH + 6;
  let rx = clamp(x, halfW + 6, vw - halfW - 6);
  let ry = clamp(y, halfH + 6, vh - halfH - 6);

  const hitsHud = (cx: number, cy: number) =>
    Boolean(
      hudRect &&
        cx + halfW > hudRect.left - 6 &&
        cx - halfW < hudRect.right + 6 &&
        cy + halfH > hudRect.top - 6 &&
        cy - halfH < hudRect.bottom + 6,
    );

  if (hitsHud(rx, ry)) {
    ry = clamp(minTopY, halfH + 6, vh - halfH - 6);
  }
  if (!box) return { x: rx, y: ry };

  const overlapX = rx + halfW > box.left && rx - halfW < box.right;
  const overlapY = ry + halfH > box.top && ry - halfH < box.bottom;
  if (!overlapX || !overlapY) return { x: rx, y: ry };

  const candidates: { x: number; y: number; dist: number }[] = [];
  const rightX = box.right + halfW + 6;
  if (rightX <= vw - halfW - 4 && !hitsHud(rightX, ry)) {
    candidates.push({ x: rightX, y: ry, dist: Math.abs(rx - rightX) });
  }
  const topY = box.top - halfH - 6;
  if (topY >= halfH + 4 && !hitsHud(rx, topY)) {
    candidates.push({ x: rx, y: topY, dist: Math.abs(ry - topY) });
  }
  const leftX = box.left - halfW - 6;
  if (leftX >= halfW + 4 && !hitsHud(leftX, ry)) {
    candidates.push({ x: leftX, y: ry, dist: Math.abs(rx - leftX) });
  }
  const bottomY = box.bottom + halfH + 6;
  if (bottomY <= vh - halfH - 4 && !hitsHud(rx, bottomY)) {
    candidates.push({ x: rx, y: bottomY, dist: Math.abs(ry - bottomY) });
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => a.dist - b.dist);
    rx = candidates[0].x;
    ry = candidates[0].y;
  } else {
    rx = clamp(box.right + halfW + 6, halfW + 6, vw - halfW - 6);
    if (hitsHud(rx, ry)) ry = clamp(minTopY, halfH + 6, vh - halfH - 6);
  }
  return { x: rx, y: ry };
}

function samplePolyline(points: { x: number; y: number }[], tNorm: number): { x: number; y: number } {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];
  let total = 0;
  const segs: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    segs.push(len);
    total += len;
  }
  if (total <= 0.001) return points[0];
  let dist = (((tNorm % 1) + 1) % 1) * total;
  for (let i = 0; i < points.length; i++) {
    const len = segs[i];
    if (dist <= len || i === points.length - 1) {
      const f = len > 0.001 ? dist / len : 0;
      const a = points[i];
      const b = points[(i + 1) % points.length];
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
    dist -= len;
  }
  return points[0];
}

function drawRoundedPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export class Chapter2Scene {
  private stage: Stage;
  private director = new Director();
  private ready = false;
  private view: "world" | "desk" = "world";
  private bgCafe!: HTMLImageElement;
  private hero!: Actor;
  private dog!: Actor;
  private aggy!: Actor;
  private miaDesk!: MiaDeskAnimator;
  private particles = new Particles();
  private trail = new Trail(0.6, 6);
  private emotes: { kind: EmoteKind; actor: Actor; age: number; life: number }[] = [];
  private fx = { fade: 1, flash: 0 };
  private lastStep = 0;
  private turn = 0;
  private paused = false;
  private happy = false;
  private working = false;
  private desk = { hero: 0, dog: 0 };
  private flight = {
    visible: false,
    x: 0,
    y: 0,
    scale: 1,
    spin: 0,
    anchor: { x: 0.89, y: 0.2 },
  };
  private log: TerminalLogEntry[] = [];

  // Interactive /model + /effort mascot test-drive state
  private brainMode: BrainVibe | null = null;
  private brainTimer = 0;
  private brainPhase = 0;
  private deepIdeaEmoted = false;
  private balancedSpinTimer = 0;
  private lastBrainSfxAt = 0;
  private turboSparkTimer = 0;
  private afterimageTimer = 0;
  private afterimages: Afterimage[] = [];
  private miaReact: { kind: "dizzy" | "impressed" | "cheer"; age: number; life: number } | null = null;
  private reducedMotion = false;
  private cachedHudRect: DOMRect | null = null;
  private cleanupListeners: (() => void) | null = null;

  private startCardGate: Gate<void> | null = null;
  private advanceGate: Gate<void> | null = null;
  private stepGate: Gate<InteractiveStepResult> | null = null;
  private previewDoneGate: Gate<void> | null = null;

  // Spoken /grill-me Q&A coordination
  private grillStepActive = false;
  private grillSeq = 0;
  private grillLastQuestionIndex: number | null = null;
  private grillReactionPromise: Promise<void> | null = null;

  constructor(
    back: HTMLCanvasElement,
    front: HTMLCanvasElement,
    private heroName: HeroName,
    private ui: Ch2UI,
  ) {
    this.stage = new Stage(back, front, (_, dt, clockDt) => this.frame(dt, clockDt));
    if (typeof window !== "undefined") {
      const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
      this.reducedMotion = mql.matches;
      const onMotionChange = (e: MediaQueryListEvent) => {
        this.reducedMotion = e.matches;
        if (this.reducedMotion) {
          this.afterimages = [];
          this.balancedSpinTimer = 0;
        }
      };
      const refreshHud = () => {
        this.cachedHudRect = document.querySelector(".hud-bar")?.getBoundingClientRect() ?? null;
      };
      refreshHud();
      mql.addEventListener("change", onMotionChange);
      window.addEventListener("resize", refreshHud);
      this.cleanupListeners = () => {
        mql.removeEventListener("change", onMotionChange);
        window.removeEventListener("resize", refreshHud);
      };
    }
  }

  async load() {
    const [bgCafe, hero, dog, aggy] = await Promise.all([
      loadImage(SCENE_BACKGROUNDS.cafeRuzafa),
      loadSprite(this.heroName),
      loadSprite("dog"),
      loadSprite("aggy"),
    ]);
    this.bgCafe = bgCafe;
    this.hero = new Actor(hero);
    this.dog = new Actor(dog);
    this.aggy = new Actor(aggy);
    this.aggy.shadow = 0;
    this.miaDesk = new MiaDeskAnimator(this.dog, {
      emote: (actor, kind, life) => this.emote(actor, kind, life),
      particles: this.particles,
    });
    this.ready = true;
  }

  begin(startAt: "world" | "desk") {
    this.stage.start();
    this.play(startAt);
  }

  private play(startAt: "world" | "desk") {
    this.director.run(async () => {
      if (startAt === "world") await this.worldIntro();
      await this.deskMission();
    });
  }

  dispose() {
    this.startCardGate = null;
    this.grillStepActive = false;
    this.grillLastQuestionIndex = null;
    this.grillReactionPromise = null;
    this.grillSeq += 1;
    this.cleanupListeners?.();
    this.cleanupListeners = null;
    this.director.cancel();
    this.stage.stop();
    audio.stopVoice();
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) audio.pauseVoice();
    else audio.resumeVoice();
  }

  private clearBrainReaction() {
    this.brainMode = null;
    this.brainTimer = 0;
    this.deepIdeaEmoted = false;
    this.balancedSpinTimer = 0;
    this.afterimages = [];
    this.miaReact = null;
    if (this.aggy) {
      this.aggy.mode = "idle";
      this.aggy.facing = -1;
    }
    if (this.dog && !this.happy) {
      this.dog.mode = "bandaged";
      this.dog.tilt = 0;
      this.dog.lift = 0;
    }
  }

  skip() {
    if (!this.ready || this.view === "desk") return;
    this.startCardGate = null;
    this.director.cancel();
    this.director = new Director();
    audio.stopVoice();
    this.emotes = [];
    this.particles.items = [];
    this.happy = false;
    this.working = false;
    this.clearBrainReaction();
    this.hero.talking = this.aggy.talking = false;
    this.hero.mode = "idle";
    this.hero.stride = 0;
    this.miaDesk?.reset("bandaged");
    this.ui.line(null);
    this.ui.card(false);
    this.ui.caption(false);
    this.play("desk");
  }

  startFromCard() {
    if (this.paused || !this.startCardGate) return;
    audio.unlock();
    audio.sfx.enter();
    const gate = this.startCardGate;
    this.startCardGate = null;
    gate.open();
  }

  advance() {
    if (this.paused) return;
    this.advanceGate?.open();
  }

  finishPreview() {
    if (this.paused) return;
    this.previewDoneGate?.open();
  }

  completeTerminalStep(result: InteractiveStepResult) {
    if (!this.stepGate) return;
    const isModelPicker = result.mode === "model-picker";
    if (isModelPicker) {
      this.clearBrainReaction();
    }
    this.miaDesk?.onStepSuccess(isModelPicker);
    const gate = this.stepGate;
    this.stepGate = null;
    gate.open(result);
  }

  handleTerminalEvent(event: InteractiveTerminalEvent) {
    if (event.type === "oops") {
      if (this.hero.visible) this.emote(this.hero, "alert", 1.2);
      this.miaDesk?.onOops();
      // Subtitle only (no clip is recorded for it): the terminal keeps the player's text and lights up Tab (on touch, the double-tap fills it).
      this.director.run(() => this.say("hero", "ch2_oops_fill", true));
    } else if (event.type === "model-preview") {
      this.triggerBrainReaction(classifyBrainVibe(event.model, event.effort));
      this.ui.modelLabel(`${event.model} · ${event.effort}`);
    } else if (event.type === "grill-question") {
      if (!this.grillStepActive) return;
      if (this.grillLastQuestionIndex === event.questionIndex) return;
      this.grillLastQuestionIndex = event.questionIndex;
      const lineId: Ch2AggyLine | null =
        event.questionIndex === 0 ? "ch2_grill_q1" : event.questionIndex === 1 ? "ch2_grill_q2" : null;
      if (!lineId) return;
      const seq = ++this.grillSeq;
      const pendingReaction = this.grillReactionPromise;
      this.director.run(async () => {
        if (event.questionIndex > 0 && pendingReaction) {
          await pendingReaction;
        }
        if (!this.grillStepActive || this.grillSeq !== seq) return;
        this.emote(this.aggy, "ask", 1.1);
        await this.say("aggy", lineId, true);
      });
    } else if (event.type === "grill-answer") {
      if (this.hero.visible) this.emote(this.hero, "idea", 1.1);
      const reactionLine =
        event.questionId === "quiz-style"
          ? GRILL_Q1_LINES[event.optionId]
          : event.questionId === "match-priority"
            ? GRILL_Q2_LINES[event.optionId]
            : undefined;
      if (reactionLine) {
        this.grillSeq += 1;
        this.grillReactionPromise = this.say("hero", reactionLine, true).catch(() => {});
      }
    }
  }

  private triggerBrainReaction(vibe: BrainVibe) {
    const prev = this.brainMode;
    this.brainMode = vibe;
    this.brainTimer = 0;
    this.deepIdeaEmoted = false;
    const now = performance.now();
    const allowSfx = now - this.lastBrainSfxAt > 150 || prev !== vibe;
    if (allowSfx) this.lastBrainSfxAt = now;

    // Clear stale Agy emotes so the new reaction reads immediately
    this.emotes = this.emotes.filter((e) => e.actor !== this.aggy);

    if (vibe === "turbo") {
      this.aggy.mode = "excited";
      this.aggy.grin = 0.45;
      this.balancedSpinTimer = 0;
      if (allowSfx) {
        audio.sfx.comet(0.5);
        audio.sfx.sparkle();
        if (prev !== "turbo") audio.sfx.yip();
      }
      this.emote(this.aggy, "alert", 0.95);
      this.particles.burst(this.flight.x, this.flight.y, 18, {
        colors: TURBO_COLORS,
        speed: Math.max(170, this.stage.vh * 0.34),
        life: 0.58,
        size: 6,
        shape: "star",
      });
      this.miaReact = { kind: "dizzy", age: 0, life: 2.3 };
      this.dog.mode = "curious";
      this.emote(this.dog, "ask", 1.25);
    } else if (vibe === "deep") {
      this.aggy.mode = "idle";
      this.aggy.grin = 0;
      this.aggy.facing = -1;
      this.balancedSpinTimer = 0;
      this.afterimages = [];
      if (allowSfx) {
        audio.sfx.chime();
      }
      this.emote(this.aggy, "ask", 0.72);
      this.particles.burst(this.flight.x, this.flight.y, 14, {
        colors: DEEP_COLORS,
        speed: Math.max(120, this.stage.vh * 0.24),
        life: 0.72,
        size: 5,
        shape: "star",
      });
      this.particles.emit({
        x: this.flight.x,
        y: this.flight.y,
        color: "#c084fc",
        size: 7,
        life: 0.65,
        shape: "ring",
      });
      this.miaReact = { kind: "impressed", age: 0, life: 2.3 };
      this.dog.mode = "happy";
      this.dog.grin = 0.45;
      this.emote(this.dog, "heart", 1.45);
      if (this.dog.visible) {
        this.particles.burst(this.dog.x, this.dog.top + this.dog.drawnHeight * 0.22, 8, {
          colors: ["#fde047", "#f472b6", "#c084fc", "#ffffff"],
          speed: 120,
          life: 0.68,
          size: 5,
          shape: "star",
        });
      }
    } else {
      this.aggy.mode = "excited";
      this.aggy.grin = 0.42;
      this.aggy.facing = -1;
      this.afterimages = [];
      this.balancedSpinTimer = this.reducedMotion ? 0 : 0.56;
      if (allowSfx) {
        audio.sfx.sparkle();
      }
      this.particles.burst(this.flight.x, this.flight.y, 22, {
        colors: [...RAINBOW, "#2dd4bf", "#ffffff"],
        speed: Math.max(180, this.stage.vh * 0.36),
        life: 0.7,
        size: 6,
        shape: "star",
      });
      this.miaReact = { kind: "cheer", age: 0, life: 1.7 };
      this.dog.mode = "happy";
      this.dog.grin = 0.36;
      this.emote(this.dog, "note", 1.2);
    }
  }

  petDogAt(clientX: number, clientY: number): boolean {
    if (this.view !== "desk" || !this.dog.visible || this.desk.dog < 0.8) return false;
    const dx = Math.abs(clientX - this.dog.x);
    const dy = this.dog.y - clientY;
    if (dx < this.dog.width * 0.55 && dy >= 0 && dy <= this.dog.drawnHeight * 1.05) {
      this.dog.grin = 0.55;
      audio.sfx.happyBark();
      this.miaDesk?.onPet();
      this.emote(this.dog, "heart", 1.3);
      this.particles.burst(this.dog.x, this.dog.top + this.dog.drawnHeight * 0.25, 10, {
        colors: ["#f43f5e", "#fde047", "#ffffff"],
        speed: 140,
        life: 0.7,
        size: 6,
        shape: "heart",
      });
      return true;
    }
    return false;
  }

  private pushLog(entry: TerminalLogEntry) {
    this.log = [...this.log, entry];
    this.ui.history(this.log);
  }

  private awaitStep(step: InteractiveTerminalStep): Promise<InteractiveStepResult> {
    this.ui.termStep(step);
    const gate = this.director.gate<InteractiveStepResult>();
    this.stepGate = gate;
    return gate.promise;
  }

  private async worldIntro() {
    const d = this.director;
    const { hero, dog, aggy, stage, ui } = this;
    this.view = "world";
    ui.view("world");
    ui.bars(true);
    ui.preview(false);
    ui.previewInteractive(false);
    this.flight.visible = false;
    this.clearBrainReaction();

    Object.assign(hero, {
      height: 515,
      x: -160,
      y: FLOOR,
      facing: 1,
      dim: 0,
      squash: 1,
      tilt: 0,
      stride: 0,
      mode: "idle",
      visible: true,
    });
    Object.assign(dog, {
      height: 170,
      x: -260,
      y: FLOOR + 4,
      facing: 1,
      dim: 0,
      squash: 1,
      tilt: 0,
      lift: 0,
      stride: 0,
      mode: "bandaged",
      visible: true,
    });
    Object.assign(aggy, {
      height: 175,
      x: 1780,
      y: 360,
      facing: -1,
      tilt: 0,
      mode: "excited",
      visible: false,
    });

    Object.assign(stage.cam, stage.framing(0, 0, 1672, 941));
    this.fx.fade = 1;
    ui.card(true);
    await d.wait(0.35);
    void d.tween(this.fx, { fade: 0 }, 1.2, ease.out);
    void d.tween(stage.cam, stage.framing(90, 140, 1520, 941), 4.2, ease.inOut);
    const startGate = d.gate<void>();
    this.startCardGate = startGate;
    await startGate.promise;
    if (this.startCardGate === startGate) this.startCardGate = null;
    ui.card(false);
    ui.caption(true);

    // Hero & Mia stroll into the sunny Ruzafa café
    dog.mode = "walk";
    dog.stride = 1;
    dog.cadence = 4.2;
    void d.tween(dog, { x: 470 }, 2.35, ease.glide);
    await this.walk(hero, 610, 260);
    dog.stride = 0;
    dog.mode = "bandaged";
    dog.facing = 1;
    this.happy = true;
    this.dog.grin = 0.45;
    audio.sfx.happyBark();
    this.emote(dog, "heart", 1.2);
    await this.say("hero", "ch2_morning");
    ui.caption(false);
    this.happy = false;
    dog.lift = 0;
    dog.tilt = 0;

    await this.say("hero", "ch2_quiz_idea");

    // Agy swoops in with rainbow sparkles!
    aggy.visible = true;
    audio.sfx.comet(1.1);
    audio.sfx.sparkle();
    void d.tween(stage.cam, stage.framing(260, 165, 1340, 941), 1.4, ease.inOut);
    await d.tween(aggy, { x: 1010, y: 470 }, 1.05, ease.outBack);
    aggy.mode = "idle";
    this.particles.burst(1010, 390, 26, { colors: RAINBOW, speed: 240, life: 0.8, size: 6, shape: "star" });
    this.emote(hero, "idea", 1.3);
    await this.say("aggy", "ch2_brain_intro");

    // Smooth zoom to the café laptop
    void d.tween(stage.cam, { x: 840, y: 500, zoom: stage.cam.zoom * 2.1 }, 0.9, ease.inCubic);
    audio.sfx.whoosh();
    await d.wait(0.45);
    await d.tween(this.fx, { fade: 1 }, 0.45, ease.in);
  }

  private async deskMission() {
    const d = this.director;
    const { stage, ui } = this;
    this.view = "desk";
    ui.view("desk");
    ui.bars(false);
    ui.caption(false);
    ui.card(false);
    ui.preview(false);
    ui.previewInteractive(false);
    ui.saveDeskCheckpoint();
    this.clearBrainReaction();

    this.log = [
      {
        id: "ch2-ready",
        kind: "dim",
        text: {
          en: "Connected to ~/paws · Ruzafa Morning Café · Matchmaker sprint",
          es: "Conectado a ~/huellas · Cafetería de Ruzafa · Sprint del test",
        },
      },
    ];
    ui.history(this.log);

    Object.assign(this.hero, { dim: 0, squash: 1, tilt: 0, stride: 0, lift: 0, facing: 1, mode: "idle", visible: true });
    Object.assign(this.dog, { dim: 0, squash: 1, tilt: 0, lift: 0, facing: -1, mode: "bandaged", stride: 0, visible: true, bandagedPaw: true });
    this.miaDesk?.reset("bandaged");
    if (typeof document !== "undefined") {
      this.cachedHudRect = document.querySelector(".hud-bar")?.getBoundingClientRect() ?? null;
    }
    this.aggy.mode = "idle";
    this.aggy.facing = -1;
    this.aggy.visible = true;
    this.desk = { hero: 0, dog: 0 };
    Object.assign(stage.cam, { x: 836, y: 470, zoom: 1.25 });
    this.fx.fade = 1;
    void d.tween(this.fx, { fade: 0 }, 0.75, ease.out);
    await d.wait(0.2);

    ui.laptop(true);
    audio.sfx.whoosh();
    void d.tween(this.desk, { hero: 1 }, 0.7, ease.outCubic);
    await d.wait(0.35);
    void d.tween(this.desk, { dog: 1 }, 0.55, ease.outBack);
    const { vw, vh } = this.stage;
    Object.assign(this.flight, {
      visible: true,
      x: vw * this.flight.anchor.x,
      y: vh * this.flight.anchor.y,
      scale: 1,
      spin: 0,
    });
    await d.wait(0.3);

    // Step 1: Slash menu -> /model
    const step1 = this.awaitStep({
      id: "ch2-slash-model",
      mode: "slash-menu",
      targetCommand: "/model",
      initialFilter: "/",
    });
    await Promise.race([this.say("aggy", "ch2_slash_pick", true), step1]);
    await step1;
    audio.stopVoice();
    this.aggy.talking = false;
    this.pushLog({
      id: "ch2-cmd-model",
      kind: "prompt",
      text: "/model",
    });

    // Step 2: Interactive 3-step Google Brain Test-Drive (/model + /effort)
    const step2 = this.awaitStep({
      id: "ch2-model-picker",
      mode: "model-picker",
      initialModel: "Gemini 4 Neon",
      initialEffort: "medium",
      recommendedModel: "Gemini 4 Carbon",
      recommendedEffort: "high",
    });
    await Promise.race([this.say("aggy", "ch2_model_pick", true), step2]);
    const modelRes = await step2;
    audio.stopVoice();
    this.aggy.talking = false;
    this.clearBrainReaction();
    const chosenModel = modelRes.mode === "model-picker" ? modelRes.model : "Gemini 4 Carbon";
    const chosenEffort = modelRes.mode === "model-picker" ? modelRes.effort : "high";
    const label = `${chosenModel} · ${chosenEffort}`;
    ui.modelLabel(label);
    d.run(() => this.cheer());
    this.pushLog({
      id: "ch2-model-ok",
      kind: "ok",
      text: {
        en: `✓ Active brain: ${chosenModel} · /effort ${chosenEffort}`,
        es: `✓ Cerebro activo: ${chosenModel} · /effort ${chosenEffort}`,
      },
    });

    // Step 3: Slash menu -> /grill-me
    const step3 = this.awaitStep({
      id: "ch2-slash-grill",
      mode: "slash-menu",
      targetCommand: "/grill-me",
      initialFilter: "/",
    });
    await Promise.race([this.say("aggy", "ch2_grill_intro", true), step3]);
    await step3;
    audio.stopVoice();
    this.aggy.talking = false;
    this.pushLog({
      id: "ch2-cmd-grill",
      kind: "prompt",
      text: "/grill-me",
    });

    // Step 4: /grill-me Q&A (Agy reads each question out loud; Hero speaks each chosen option!)
    this.grillStepActive = true;
    this.grillLastQuestionIndex = null;
    this.grillReactionPromise = null;
    this.grillSeq += 1;
    const step4 = this.awaitStep({
      id: "ch2-grill-me",
      mode: "grill-me",
    });
    const grillRes = await step4;
    this.grillStepActive = false;
    this.grillLastQuestionIndex = null;
    const styleId = grillRes.mode === "grill-me" ? (grillRes.answers["quiz-style"] ?? "quick-cards") : "quick-cards";
    ui.specStyle(styleId);
    this.pushLog({
      id: "ch2-grill-ok",
      kind: "ok",
      text: {
        en: `✓ /grill-me spec locked (${styleId})`,
        es: `✓ Diseño /grill-me cerrado (${styleId})`,
      },
    });

    // Step 5: Natural prompt with Gemini validation (chapter: 2) + plan + build
    const step5 = this.awaitStep({
      id: "ch2-build-prompt",
      mode: "prompt",
      suggestion: {
        en: CH2_COPY.en.promptSuggestion,
        es: CH2_COPY.es.promptSuggestion,
      },
      planTitle: {
        en: CH2_COPY.en.planTitle,
        es: CH2_COPY.es.planTitle,
      },
      planSteps: CH2_PLAN_STEPS,
      requirePlanApproval: true,
    });
    let step5Done = false;
    void step5.then(() => {
      step5Done = true;
    });
    const q2Reaction = this.grillReactionPromise;
    this.grillReactionPromise = null;
    if (q2Reaction) {
      await Promise.race([q2Reaction, step5]);
    }
    if (!step5Done) {
      await Promise.race([this.say("aggy", "ch2_prompt_build", true), step5]);
    }
    const buildRes = await step5;
    audio.stopVoice();
    this.aggy.talking = false;
    this.hero.talking = false;
    ui.line(null);
    ui.termStep(null);

    if (buildRes.mode === "prompt") {
      this.pushLog({ id: "ch2-user-prompt", kind: "prompt", text: buildRes.prompt });
    }
    this.pushLog({
      id: "ch2-built",
      kind: "ok",
      text: {
        en: "✓ 3/3 files created · Matchmaker Quiz running at localhost:3000/paws/matchmaker",
        es: "✓ 3/3 archivos creados · Test funcionando en localhost:3000/huellas/matchmaker",
      },
    });

    // Celebrate + reveal interactive Live Preview!
    this.working = true;
    this.aggy.mode = "excited";
    d.run(() => this.cheer());
    await d.wait(0.45);
    this.working = false;
    this.aggy.mode = "idle";
    this.flight.anchor = { x: 0.935, y: 0.22 };

    audio.sfx.fanfare();
    this.confetti();
    ui.preview(true);
    audio.sfx.whoosh();
    this.happy = true;
    this.dog.grin = 0.6;
    audio.sfx.happyBark();
    this.emote(this.dog, "heart", 2.0);
    await this.say("hero", "ch2_preview_done");

    // Let player interact with the Matchmaker Quiz until they click Continue or press Enter!
    ui.previewInteractive(true);
    this.previewDoneGate = d.gate<void>();
    await this.previewDoneGate.promise;
    this.previewDoneGate = null;
    ui.previewInteractive(false);

    await this.say("aggy", "ch2_next");
    await d.wait(0.25);
    audio.sfx.fanfare();
    this.confetti();
    ui.complete();
  }

  /**
   * Portrait phones see only ~420 of the world's 1672 units, so the speaker can be off-screen
   * or cut in half: pan the world camera to whoever is talking (desk view is unaffected).
   */
  private frameSpeakerInPortrait(actor: { x: number } | null | undefined) {
    const { stage } = this;
    if (!actor || this.view !== "world" || stage.vw >= stage.vh * 0.9) return;
    void this.director.tween(stage.cam, { x: actor.x }, 0.6, ease.inOut);
  }

  private async say(who: "hero" | "aggy", id: Ch2HeroLine | Ch2AggyLine, sticky = false) {
    audio.stopVoice();
    const lang = i18n.getSpeechLang();
    const isHero = who === "hero";
    const text = isHero
      ? ch2Lines[lang].hero[id as Ch2HeroLine]
      : ch2Lines[lang].aggy[id as Ch2AggyLine];
    const actor = isHero ? this.hero : this.aggy;
    this.ui.line({
      speaker: isHero ? HEROES[this.heroName].name : NPCS.aggy.name,
      color: isHero ? HEROES[this.heroName].color : NPCS.aggy.color,
      text,
      sticky,
      lineKey: { who, id },
    });
    const turn = ++this.turn;
    const hush = () => {
      if (this.turn === turn) actor.talking = false;
    };
    this.hero.talking = this.aggy.talking = false;
    actor.talking = true;
    this.frameSpeakerInPortrait(actor);
    const gate = this.director.gate<void>();
    if (!sticky) this.advanceGate = gate;
    const speakerId = isHero ? this.heroName : "aggy";
    const spoken = audio.speakLine(speakerId, id, text, lang).then(hush);
    try {
      if (sticky) await spoken;
      else await Promise.race([gate.promise, spoken.then(() => this.director.wait(0.8))]);
    } finally {
      hush();
      if (this.advanceGate === gate) this.advanceGate = null;
    }
    if (this.turn !== turn) return;
    if (!sticky) {
      audio.stopVoice();
      this.ui.line(null);
    }
  }

  private async walk(actor: Actor, toX: number, speed: number) {
    const d = this.director;
    const id = ++actor.walkId;
    actor.facing = toX > actor.x ? 1 : -1;
    actor.mode = "walk";
    actor.phase = 0;
    actor.cadence = Math.max(2.6, speed / 72);
    void d.tween(actor, { stride: 1 }, 0.14, ease.out);
    await d.tween(actor, { x: toX }, Math.abs(toX - actor.x) / speed, ease.glide);
    if (actor.walkId !== id) return;
    actor.stride = 0;
    actor.mode = "idle";
  }

  private emote(actor: Actor, kind: EmoteKind, life: number) {
    this.emotes.push({ kind, actor, age: 0, life });
  }

  private async cheer() {
    const { flight } = this;
    this.aggy.mode = "excited";
    this.particles.burst(flight.x, flight.y, 26, { colors: RAINBOW, speed: this.stage.vh * 0.42, life: 0.75, size: 6, shape: "star" });
    await this.director.tween(flight, { spin: TAU }, 0.55, ease.inOut);
    flight.spin = 0;
    this.aggy.mode = "idle";
  }

  private confetti() {
    const { vw, vh } = this.stage;
    for (let i = 0; i < 5; i++) {
      this.particles.burst(vw * (0.15 + i * 0.175), -10, 30, {
        colors: [...RAINBOW, "#a78bfa", "#ffffff"],
        speed: vh * 0.68,
        life: 2.2,
        size: 8,
        gravity: vh * 0.9,
        drag: 0.6,
        angle: Math.PI / 2,
        spread: 1.1,
      });
    }
  }

  private frame(dt: number, clockDt = dt) {
    const { stage } = this;
    stage.clear(stage.back);
    stage.clear(stage.front);
    if (!this.ready) return;
    if (!this.paused) {
      // Cutscene timing follows the wall clock, so slow frames never stretch the scene.
      this.director.update(clockDt);
      this.animate(dt);
    }
    if (this.view === "world") this.drawWorld();
    else this.drawDesk(this.paused ? 0 : dt);

    const { back } = stage;
    back.setTransform(1, 0, 0, 1, 0, 0);
    if (this.fx.fade > 0.004) {
      back.fillStyle = `rgba(2,3,10,${this.fx.fade})`;
      back.fillRect(0, 0, back.canvas.width, back.canvas.height);
    }
  }

  private animate(dt: number) {
    const { hero, dog, aggy, stage } = this;
    const { time } = stage;
    hero.update(dt);
    dog.update(dt);
    aggy.update(dt);
    this.particles.update(dt);
    for (const emote of this.emotes) emote.age += dt;
    this.emotes = this.emotes.filter((e) => e.age < e.life);

    for (const img of this.afterimages) img.age += dt;
    this.afterimages = this.afterimages.filter((img) => img.age < 0.24);

    if (this.brainMode !== null) {
      this.brainTimer += dt;
      if (this.brainMode === "turbo") {
        if (!this.reducedMotion) {
          this.brainPhase += dt * 0.72;
          this.turboSparkTimer += dt;
          if (this.turboSparkTimer >= 0.075 && this.flight.visible) {
            this.turboSparkTimer = 0;
            this.particles.burst(this.flight.x, this.flight.y, 2, {
              colors: TURBO_COLORS,
              speed: 95,
              life: 0.36,
              size: 4.5,
              shape: "star",
            });
          }
        }
      } else if (this.brainMode === "deep") {
        if (!this.deepIdeaEmoted && this.brainTimer >= 0.65) {
          this.deepIdeaEmoted = true;
          this.emote(this.aggy, "idea", 1.35);
          this.particles.burst(this.flight.x, this.flight.y - this.aggy.height * 0.25, 10, {
            colors: DEEP_COLORS,
            speed: 130,
            life: 0.65,
            size: 5,
            shape: "star",
          });
        }
      }
    }

    if (this.balancedSpinTimer > 0) {
      this.balancedSpinTimer = Math.max(0, this.balancedSpinTimer - dt);
    }

    const step = Math.floor(hero.phase / Math.PI);
    if (hero.stride > 0.45 && step !== this.lastStep) {
      this.lastStep = step;
      audio.sfx.step();
    }

    this.miaDesk.update(dt, {
      active: this.view === "desk" && !this.happy && !this.miaReact && !this.dog.talking && this.desk.dog > 0.75,
      restMode: "bandaged",
      typing: isDeskTerminalTyping(),
      busy: this.working,
    });

    if (this.happy) {
      if (this.view === "desk") dog.mode = "happy";
      const bounce = this.view === "desk" ? stage.vh * 0.026 : 14;
      dog.lift = Math.abs(Math.sin(time * 8.2)) * bounce;
      dog.tilt = Math.sin(time * 16.4) * 0.04;
    } else if (this.miaReact && this.view === "desk") {
      this.miaReact.age += dt;
      const p = clamp(this.miaReact.age / this.miaReact.life, 0, 1);
      const env = Math.sin(p * Math.PI);
      if (this.miaReact.kind === "dizzy") {
        dog.mode = "curious";
        dog.tilt = Math.sin(time * (this.reducedMotion ? 3.5 : 10.5)) * 0.092 * env;
        dog.lift = this.miaReact.age < 0.2 ? Math.sin((this.miaReact.age / 0.2) * Math.PI) * stage.vh * 0.014 : 0;
      } else if (this.miaReact.kind === "impressed") {
        dog.mode = "happy";
        dog.lift = Math.abs(Math.sin(time * 5.2)) * stage.vh * 0.016 * env;
        dog.tilt = Math.sin(time * 3.0) * 0.036 * env;
      } else {
        dog.mode = "happy";
        dog.lift = Math.abs(Math.sin(time * 8.4)) * stage.vh * 0.022 * env;
        dog.tilt = Math.sin(time * 8.4) * 0.032 * env;
      }
      if (this.miaReact.age >= this.miaReact.life) {
        this.miaReact = null;
        dog.mode = "bandaged";
        dog.tilt = 0;
        dog.lift = 0;
      }
    }
  }

  private drawEmotes(ctx: CanvasRenderingContext2D, unit: number, desk = false) {
    for (const { kind, actor, age } of this.emotes) {
      if (!actor.visible) continue;
      const x = actor.x + actor.facing * actor.width * 0.56;
      const y = actor.top + unit * 13;
      // At the desk the bubble keeps clear of the laptop, the preview, the HUD and the subtitle.
      const spot = desk ? deskEmoteSpot(this.stage, actor, x, y, unit) : { x, y };
      if (spot) drawEmote(ctx, kind, spot.x, spot.y, unit, age);
    }
  }

  private drawWorld() {
    const { stage } = this;
    const ctx = stage.back;
    const { time } = stage;
    stage.useWorld(ctx);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.bgCafe, 0, 0);
    // Warm Valencia morning sunbeams in the café
    glow(ctx, 290, 140, 420, "rgba(254, 215, 130, 0.28)");
    glow(ctx, 1320, 200, 360, "rgba(251, 191, 36, 0.2)");
    this.hero.draw(ctx, time);
    this.dog.draw(ctx, time);
    if (this.aggy.visible) {
      const bob = Math.sin(time * 2.8) * 14;
      const savedY = this.aggy.y;
      this.aggy.y = savedY + bob;
      glow(ctx, this.aggy.x, this.aggy.y - this.aggy.height * 0.5, 165, "rgba(167, 139, 250, 0.34)");
      keepInWorldView(this.stage, this.aggy);
      this.aggy.draw(ctx, time);
      this.aggy.y = savedY;
    }
    this.particles.draw(ctx);
    this.drawEmotes(ctx, 5);
    stage.useScreen(ctx);
    vignette(ctx, stage.vw, stage.vh, 0.38);
  }

  private drawDeepThinkingHalo(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, time: number) {
    const pulse = this.reducedMotion ? 1 : 0.88 + Math.sin(time * 4.4) * 0.14;
    glow(ctx, cx, cy, size * 1.55 * pulse, "rgba(168, 85, 247, 0.52)");
    glow(ctx, cx, cy, size * 0.95 * pulse, "rgba(250, 204, 21, 0.34)");
    if (this.reducedMotion) return;

    // Orbiting pixel stars around Agy's head
    const rx = size * 0.72;
    const ry = size * 0.26;
    const headY = cy - size * 0.28;
    for (let i = 0; i < 5; i++) {
      const angle = time * 2.6 + (i * TAU) / 5;
      const sx = cx + Math.cos(angle) * rx;
      const sy = headY + Math.sin(angle) * ry;
      const depthAlpha = 0.55 + 0.45 * Math.sin(angle);
      const arm = Math.max(3, size * 0.052) * (0.75 + 0.3 * Math.sin(time * 6 + i));
      ctx.save();
      ctx.globalAlpha = depthAlpha;
      ctx.fillStyle = i % 2 === 0 ? "#fde047" : "#e9d5ff";
      ctx.fillRect(sx - arm * 1.5, sy - arm * 0.32, arm * 3, arm * 0.64);
      ctx.fillRect(sx - arm * 0.32, sy - arm * 1.5, arm * 0.64, arm * 3);
      ctx.restore();
    }

    // Cute rising thought-bubble dots
    for (let b = 0; b < 3; b++) {
      const cycle = (time * 0.85 + b * 0.33) % 1;
      const bx = cx + size * 0.46 + Math.sin(time * 2.4 + b * 1.6) * 5;
      const by = cy - size * 0.32 - cycle * size * 0.5;
      const r = (2.6 + b * 1.6) * (1 - cycle * 0.35);
      ctx.save();
      ctx.globalAlpha = Math.sin(cycle * Math.PI) * 0.88;
      ctx.fillStyle = "#f5d0fe";
      ctx.strokeStyle = "#7c3aed";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawTurboAfterimages(ctx: CanvasRenderingContext2D) {
    if (this.afterimages.length === 0) return;
    const sp = this.aggy.sprite;
    const frame = sp.excited ?? sp.idle;
    const w = frame.naturalWidth;
    const h = frame.naturalHeight;
    if (w <= 0 || h <= 0) return;

    for (let i = 0; i < this.afterimages.length; i++) {
      const snap = this.afterimages[i];
      const lifeFrac = 1 - snap.age / 0.24;
      if (lifeFrac <= 0.02) continue;
      const color = TURBO_COLORS[i % TURBO_COLORS.length];
      const tint = sp.silhouette(color, frame);
      const k = snap.size / h;
      ctx.save();
      ctx.globalAlpha = lifeFrac * 0.42;
      ctx.translate(snap.x, snap.y);
      ctx.rotate(snap.tilt);
      ctx.scale(snap.facing * k, k);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tint, -w / 2, -h, w, h);
      ctx.restore();
    }
  }

  private drawBrainCallout(
    ctx: CanvasRenderingContext2D,
    vibe: BrainVibe,
    anchorX: number,
    anchorTopY: number,
    avoid: SafeBox | null,
    hudRect: DOMRect | null,
    vw: number,
    vh: number,
  ) {
    const lang = i18n.getUiLang();
    const label =
      vibe === "turbo"
        ? lang === "es"
          ? "⚡ ¡VELOCIDAD TURBO!"
          : "⚡ TURBO SPEED!"
        : vibe === "deep"
          ? lang === "es"
            ? "🧠 PENSANDO A FONDO…"
            : "🧠 THINKING HARD…"
          : lang === "es"
            ? "✨ ¡LISTO PARA CREAR!"
            : "✨ READY TO BUILD!";

    const style =
      vibe === "turbo"
        ? { bg: "rgba(6, 32, 54, 0.94)", border: "#22d3ee", text: "#a5f3fc", glow: "rgba(34, 211, 238, 0.45)" }
        : vibe === "deep"
          ? { bg: "rgba(30, 14, 58, 0.94)", border: "#c084fc", text: "#fef08a", glow: "rgba(192, 132, 252, 0.48)" }
          : { bg: "rgba(6, 44, 43, 0.94)", border: "#2dd4bf", text: "#ccfbf1", glow: "rgba(45, 212, 191, 0.45)" };

    ctx.save();
    const fontSize = vw < 900 ? 11 : 12.5;
    ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
    const textW = ctx.measureText(label).width;
    const padX = vw < 900 ? 9 : 11;
    const pillW = Math.ceil(textW + padX * 2);
    const pillH = vw < 900 ? 24 : 27;

    const minTop = Math.max(8, hudRect ? hudRect.bottom + 6 : 54);
    const maxY = vh - pillH - 8;
    const isClear = (x: number, y: number) => {
      if (x < 8 || x + pillW > vw - 8 || y < 8 || y + pillH > vh - 8) return false;
      const hitsHud =
        hudRect &&
        x + pillW > hudRect.left - 4 &&
        x < hudRect.right + 4 &&
        y + pillH > hudRect.top - 4 &&
        y < hudRect.bottom + 4;
      if (hitsHud) return false;
      if (avoid) {
        const hitsAvoid = x + pillW > avoid.left && x < avoid.right && y + pillH > avoid.top && y < avoid.bottom;
        if (hitsAvoid) return false;
      }
      return true;
    };

    const candidates: { x: number; y: number }[] = [
      { x: clamp(anchorX - pillW / 2, 8, vw - pillW - 8), y: clamp(anchorTopY - pillH - 10, minTop, maxY) },
    ];
    if (avoid) {
      candidates.push(
        { x: clamp(avoid.right + 8, 8, vw - pillW - 8), y: clamp(anchorTopY - pillH - 10, minTop, maxY) },
        { x: clamp(anchorX - pillW / 2, 8, vw - pillW - 8), y: clamp(avoid.top - pillH - 8, minTop, maxY) },
        { x: clamp(avoid.left - pillW - 8, 8, vw - pillW - 8), y: clamp(anchorTopY - pillH - 10, minTop, maxY) },
      );
    }

    const chosen = candidates.find((c) => isClear(c.x, c.y));
    if (!chosen) {
      ctx.restore();
      return;
    }
    const px = chosen.x;
    const py = chosen.y;

    ctx.shadowColor = style.glow;
    ctx.shadowBlur = 14;
    ctx.fillStyle = style.bg;
    drawRoundedPill(ctx, px, py, pillW, pillH, 999);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.75;
    ctx.strokeStyle = style.border;
    ctx.stroke();

    ctx.fillStyle = style.text;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, px + pillW / 2, py + pillH / 2 + 0.5);
    ctx.restore();
  }

  private drawDesk(dt: number) {
    const { stage, hero, dog, aggy, flight } = this;
    const { vw, vh, time } = stage;
    const back = stage.back;
    stage.useWorld(back);
    back.imageSmoothingEnabled = true;
    back.drawImage(this.bgCafe, 0, 0);

    const ctx = stage.front;
    stage.useScreen(ctx);
    const wide = vw >= 900 && vw > vh * 1.15;

    const rect = this.ui.screenRect();
    const pRect = this.ui.previewRect();
    const avoid = unionSafeBox(rect, pRect, wide, vw);
    const hudRect = this.cachedHudRect;

    // Hero cleanly clamped to the left gutter (never overlaps terminal, laptop deck, or preview)
    hero.visible = wide;
    if (wide) {
      const deckPad = vw * 0.022;
      const leftBound = Math.min((rect?.left ?? vw * 0.215) - deckPad, pRect?.left ?? vw);
      hero.height = Math.min(vh * 1.0, Math.max(vh * 0.54, leftBound * 2.25));
      const maxHeroX = Math.max(vw * 0.055, leftBound - hero.width * 0.48 - 8);
      hero.x = inLeftGutter(hero, Math.min(vw * 0.102, maxHeroX), leftBound - 8) - (1 - this.desk.hero) * vw * 0.32;
      hero.y = vh * 1.13;
      hero.shadow = 0;
      hero.draw(ctx, time);
    }

    // Mia cleanly nestled in the bottom-right margin (never overlaps terminal or preview)
    const deckPad = wide ? vw * 0.022 : 0;
    const rightBound = wide ? Math.max((rect?.right ?? 0) + deckPad, pRect?.right ?? 0) : 0;
    const rightGutter = wide && rightBound > 0 ? Math.max(vw * 0.12, vw - rightBound - 14) : vw * 0.22;
    // Portrait tablets: no gutters beside the laptop, so the speaker stands big in the band under it,
    // with the subtitle wrapping beside them (deskPocket.drawPortraitSpeaker).
    drawPortraitSpeaker(stage, ctx, time, dt, wide, hero, [], -(1 - this.desk.hero) * vw * 0.5);
    const belowPreviewH = !wide && pRect ? Math.max(vh * 0.1, vh - pRect.bottom - 14) : vh * 0.18;
    dog.height = wide ? Math.min(vh * 0.34, rightGutter * 0.94) : Math.min(vh * 0.18, belowPreviewH);
    const phoneColumn = wide ? null : landscapeColumn(vw, vh, rect?.right);
    if (phoneColumn) dog.height = Math.max(dog.height, columnDogHeight(phoneColumn));
    const minDogX = wide && rightBound > 0 ? rightBound + 12 + dog.width * 0.5 : vw * 0.84;
    dog.x = inRightGutter(
      dog,
      wide ? Math.min(vw - dog.width * 0.46, Math.max(vw * 0.915, minDogX)) : vw - dog.width * 0.5 - 6,
      wide ? rightBound + 12 : (phoneColumn?.left ?? 0),
      vw,
    );
    dog.y = vh * 1.0 + (1 - this.desk.dog) * vh * 0.5;
    dog.shadow = 0;
    dog.draw(ctx, time);
    clearDialogueForDog(stage, wide, dog);
    // Short landscape: the hero stands waist-up in the free column, under Aggy and left of the dog.
    if (phoneColumn) drawColumnHero(stage, ctx, time, hero, phoneColumn, dog, this.desk.hero);

    // Agy floats cleanly outside screenRect() and previewRect() on both desktop and mobile
    if (flight.visible) {
      const before = { x: flight.x, y: flight.y };
      const topBand = Math.min(rect?.top ?? vh, pRect?.top ?? vh);
      const turboScale = this.brainMode === "turbo" && wide ? 0.86 : 1;
      const phoneSpot = wide
        ? null
        : phoneAggySpot(vw, vh, topBand, 0.13, phoneColumn, phoneColumn && dog.visible !== false ? dog.drawnHeight : 0);
      const size = wide
        ? fitAggyGutter(vh * 0.19, rightBound, vw) * flight.scale * turboScale
        : (phoneSpot?.size ?? 0) * flight.scale;

      if (wide || size >= MIN_PHONE_AGGY) {
        const balancedSpin =
          !this.reducedMotion && this.balancedSpinTimer > 0
            ? ease.inOut(1 - this.balancedSpinTimer / 0.56) * TAU
            : 0;
        const activeSpin = flight.spin + balancedSpin;
        const half = size * (Math.abs(activeSpin) > 0.01 ? 0.68 : 0.56);
        const baseHalf = size * 0.56;
        const hudBottom = hudRect ? hudRect.bottom + half + 8 : Math.max(half + 12, 72);

        let targetX: number;
        let targetY: number;
        let followRate = 5.5;

        if (this.brainMode === "turbo" && !pRect && !this.reducedMotion) {
          followRate = 20;
          if (!wide) {
            // Short landscape: zip back and forth inside the free column right of the laptop;
            // portrait: along the strip above the laptop, left of the HUD.
            const leftLim = phoneColumn ? phoneColumn.left + half + 4 : half + 8;
            const rightLim = phoneColumn
              ? Math.max(leftLim + 12, phoneColumn.right - half - 4)
              : Math.max(leftLim + 12, (hudRect?.left ?? vw) - half - 10);
            const wave = 0.5 + 0.5 * Math.sin(this.brainPhase * TAU);
            targetX = leftLim + (rightLim - leftLim) * wave;
            targetY = phoneColumn && phoneSpot ? phoneSpot.y : Math.max(half + 4, topBand / 2);
          } else if (avoid) {
            const rightMinX = avoid.right + half + 8;
            const rightMaxX = vw - half - 8;
            const rightMidX = clamp((rightMinX + rightMaxX) * 0.5, half + 8, vw - half - 8);
            const rightTopY = clamp(Math.max(hudBottom, vh * 0.15), half + 10, vh * 0.42);
            const rightBotY = clamp(Math.min(vh * 0.58, dog.top - half - 16), rightTopY + 32, vh * 0.62);

            const hasTopLane = avoid.top >= half * 2 + 12;
            const hasLeftGutter = avoid.left >= half * 2 + 14;

            if (hasTopLane && hasLeftGutter) {
              // Full safe perimeter U-loop around the laptop (right gutter -> top edge -> top-left -> back)!
              const topY = clamp(avoid.top - half - 6, half + 6, avoid.top - half - 4);
              const leftX = clamp(avoid.left - half - 10, half + 8, avoid.left - half - 6);
              const leftBotY = clamp(vh * 0.44, topY + 24, vh * 0.52);
              const hudSafeTopX = hudRect ? Math.min(rightMidX, hudRect.left - half - 12) : rightMidX;
              const loopPts = [
                { x: rightMidX, y: rightBotY },
                { x: rightMidX, y: rightTopY },
                { x: hudSafeTopX, y: topY },
                { x: leftX, y: topY },
                { x: leftX, y: leftBotY },
                { x: leftX, y: topY },
                { x: hudSafeTopX, y: topY },
                { x: rightMidX, y: rightTopY },
              ];
              const pt = samplePolyline(loopPts, this.brainPhase * 0.55);
              targetX = pt.x;
              targetY = pt.y;
            } else {
              // High-speed turbo figure-8 slalom strictly inside the safe right gutter!
              const ampX = Math.max(8, Math.min(28, (rightMaxX - rightMinX) * 0.42));
              const midY = (rightTopY + rightBotY) * 0.5;
              const ampY = Math.max(24, (rightBotY - rightTopY) * 0.48);
              const a = this.brainPhase * TAU * 1.15;
              targetX = clamp(rightMidX + Math.sin(a * 2) * ampX, Math.max(half + 6, rightMinX), rightMaxX);
              targetY = clamp(midY + Math.sin(a) * ampY, rightTopY, rightBotY);
            }
          } else {
            targetX = vw * 0.88;
            targetY = vh * 0.25;
          }
        } else if ((this.brainMode === "deep" || (this.brainMode === "turbo" && this.reducedMotion)) && !pRect) {
          followRate = 9.5;
          if (!wide) {
            targetX = phoneSpot?.x ?? half + 10;
            targetY = phoneSpot?.y ?? half + 4;
          } else if (avoid) {
            targetX = clamp(avoid.right + half + 12, half + 8, vw - half - 8);
            targetY = clamp(vh * 0.28, Math.max(hudBottom + 10, 88), vh * 0.44);
          } else {
            targetX = vw * 0.89;
            targetY = vh * 0.26;
          }
        } else if (!wide) {
          // The spot deskPocket picked: above the laptop in portrait, in the free column in short landscape.
          targetX = phoneSpot?.x ?? clamp(half + 10, half + 8, vw - half - 8);
          targetY = phoneSpot?.y ?? Math.max(half + 4, topBand / 2);
        } else if (!this.working && pRect) {
          targetX = clamp(Math.max(pRect.right + baseHalf + 10, vw - baseHalf - 16), baseHalf + 8, vw - baseHalf - 8);
          targetY = clamp(pRect.top + half + 6, Math.max(half + 12, 74), vh * 0.42);
        } else if (rect) {
          const rightSpace = vw - rect.right;
          targetX =
            rightSpace >= half * 2 + 12
              ? clamp(rect.right + half + 12, half + 8, vw - half - 8)
              : vw * flight.anchor.x;
          targetY = clamp(vh * flight.anchor.y, Math.max(half + 12, 72), vh * 0.44);
        } else {
          targetX = vw * clamp(flight.anchor.x, 0.14, 0.86);
          targetY = vh * flight.anchor.y;
        }

        // Guarantee target stays strictly outside the laptop/preview UI box and HUD bar
        let safeTarget = wide
          ? pushOutsideBox(targetX, targetY, half, half, avoid, hudRect, vw, vh)
          : { x: targetX, y: targetY };
        // Resting spots never sit on the HUD, the UI or the hero's face (the turbo laps are routed already).
        let fit = 1;
        if (wide && this.brainMode !== "turbo") {
          const spot = clearAggySpot(safeTarget.x, safeTarget.y, half, vw, vh, [hero, dog]);
          safeTarget = { x: spot.x, y: spot.y };
          fit = spot.scale;
        }

        if (wide && this.brainMode !== "turbo") followRate = transitRate(flight.x, flight.y, safeTarget.x, safeTarget.y, half, followRate);
        flight.x = approach(flight.x, safeTarget.x, stage.followRate(followRate), dt);
        flight.y = approach(flight.y, safeTarget.y, stage.followRate(followRate), dt);

        // Keep Agy out of the UI box once he has arrived; while he travels to a target on the other
        // side of the laptop he may cross it (clamping then would pin him to the near side, which on
        // short landscape screens is the hero's face).
        const inTransit = Math.hypot(safeTarget.x - flight.x, safeTarget.y - flight.y) > half * 1.5;
        if (wide && avoid && !inTransit) {
          const clampedPos = pushOutsideBox(flight.x, flight.y, half, half, avoid, hudRect, vw, vh);
          flight.x = clampedPos.x;
          flight.y = clampedPos.y;
        }
        ({ x: flight.x, y: flight.y } = clampToSafe(flight.x, flight.y, half, half, vw, vh));

        const vx = (flight.x - before.x) / Math.max(dt, 0.001);
        const vy = (flight.y - before.y) / Math.max(dt, 0.001);
        const speed = Math.hypot(vx, vy);

        this.trail.band = Math.max(4, Math.round(vh / (this.brainMode === "turbo" ? 125 : 150)));
        if ((!this.reducedMotion && this.brainMode === "turbo") || (!this.reducedMotion && speed > vh * 0.25)) {
          this.trail.add(flight.x, flight.y);
        }
        if (stage.justResized) this.trail.clear();
        this.trail.update(dt);
        if (!this.reducedMotion) {
          this.trail.draw(ctx, this.brainMode === "turbo" ? TURBO_COLORS : RAINBOW);
        }

        const deepTremor =
          this.brainMode === "deep" && !this.reducedMotion ? Math.sin(time * 22) * 1.15 : 0;
        const bobAmp = this.reducedMotion ? 0 : this.brainMode === "turbo" ? 0.004 : this.brainMode === "deep" ? 0.011 : 0.008;
        const bobFreq = this.brainMode === "deep" ? 1.8 : 2.6;

        aggy.height = size * fit;
        aggy.x = flight.x + deepTremor;
        aggy.y = flight.y + size / 2 + Math.sin(time * bobFreq) * vh * bobAmp;

        if (this.brainMode === "turbo") {
          if (!this.reducedMotion && Math.abs(vx) > 25) aggy.facing = vx >= 0 ? 1 : -1;
          else if (this.reducedMotion) aggy.facing = -1;
          aggy.tilt = this.reducedMotion ? 0 : clamp(vx / (vh * 1.7), -0.52, 0.52) + activeSpin;
          if (!this.reducedMotion) {
            this.afterimageTimer += dt;
            if (this.afterimageTimer >= 0.032) {
              this.afterimageTimer = 0;
              this.afterimages.push({
                x: aggy.x,
                y: aggy.y,
                tilt: aggy.tilt,
                facing: aggy.facing,
                age: 0,
                size,
              });
              if (this.afterimages.length > 5) this.afterimages.shift();
            }
            this.drawTurboAfterimages(ctx);
          }
          glow(ctx, flight.x, flight.y, size * 1.38, "rgba(34, 211, 238, 0.46)");
        } else if (this.brainMode === "deep") {
          aggy.facing = -1;
          aggy.tilt = -0.075 + Math.sin(time * 3.1) * 0.025 + activeSpin;
          this.drawDeepThinkingHalo(ctx, flight.x, flight.y, size, time);
        } else if (this.brainMode === "balanced") {
          aggy.facing = -1;
          aggy.tilt = clamp(vx / (vh * 4), -0.4, 0.4) + activeSpin;
          glow(ctx, flight.x, flight.y, size * 1.35, "rgba(45, 212, 191, 0.44)");
        } else {
          aggy.facing = -1;
          aggy.tilt = clamp(vx / (vh * 4), -0.5, 0.5) + activeSpin;
          glow(ctx, flight.x, flight.y, size * 1.25, "rgba(167, 139, 250, 0.36)");
        }

        aggy.draw(ctx, time);

        if (this.brainMode !== null) {
          this.drawBrainCallout(ctx, this.brainMode, aggy.x, aggy.top, avoid, hudRect, vw, vh);
        }
      }
    }

    drawOutsideUi(stage, ctx, () => this.particles.draw(ctx));
    this.drawEmotes(ctx, Math.max(3, vh / 190), true);
  }
}
