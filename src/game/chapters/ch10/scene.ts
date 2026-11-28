import confetti from "canvas-confetti";
import { Actor } from "../../engine/actor";
import { HEROES, NPCS, SCENE_BACKGROUNDS, loadImage, loadSprite, type HeroName } from "../../engine/assets";
import { audio } from "../../engine/audio";
import { Director, TAU, approach, clamp, ease, type Gate } from "../../engine/core";
import { clampToSafe, clearAggySpot, clearDialogueForDog, columnDogHeight, deskEmoteSpot, drawColumnHero, drawOutsideUi, drawPortraitSpeaker, fitAggyGutter, inLeftGutter, inRightGutter, keepInWorldView, landscapeColumn, MIN_PHONE_AGGY, phoneAggySpot, transitRate, uncutFraming } from "../deskPocket";
import { Particles, RAINBOW, drawEmote, drawStars, glow, makeStars, vignette, type EmoteKind } from "../../engine/fx";
import { i18n, type Lang } from "../../engine/i18n";
import { Stage } from "../../engine/stage";
import { MiaDeskAnimator, isDeskTerminalTyping } from "../../shared/miaDeskBehavior";
import type { Line } from "../../chapter1/scene";
import linesData from "./lines.json";

export type Ch10Speaker = "hero" | "elena" | "carmen" | "aggy" | "announcer";
export type Ch10LineId =
  | keyof typeof linesData.en.hero
  | keyof typeof linesData.en.elena
  | keyof typeof linesData.en.carmen
  | keyof typeof linesData.en.aggy
  | keyof typeof linesData.en.announcer;

/** Where a resumed Chapter 10 picks up: the festival intro, or a step of the desk finale. */
export type Ch10Checkpoint = "desk" | "desk-prompt" | "desk-drop";
export type Ch10StartAt = "world" | Ch10Checkpoint;

export function ch10StartAt(checkpoint: string | undefined): Ch10StartAt {
  return checkpoint === "desk" || checkpoint === "desk-prompt" || checkpoint === "desk-drop" ? checkpoint : "world";
}

export interface Ch10SceneUI {
  line(line: Line | null): void;
  caption(on: boolean): void;
  card(on: boolean): void;
  bars(on: boolean): void;
  view(view: "world" | "desk"): void;
  laptop(open: boolean): void;
  stepIndex(idx: number): void;
  terminalLocked(locked: boolean): void;
  vercelDrop(on: boolean): void;
  diplomaReady(on: boolean): void;
  /** "desk" when the desk opens, then "desk-prompt" and "desk-drop" as each step is reached. */
  saveCheckpoint(checkpoint: Ch10Checkpoint): void;
  complete(): void;
  screenRect(): DOMRect | null;
  previewRect(): DOMRect | null;
}

const FLOOR = 838;

/**
 * The launch confetti's own canvas, just above the back canvas and under the laptop and the
 * preview (which sit above it in .game's stacking context), so it never rains over the
 * preview's text; canvas-confetti's default canvas covers the whole page instead.
 */
let launchCanvas: HTMLCanvasElement | null = null;
let launchFire: confetti.CreateTypes | null = null;

function confettiBehindUi(backCanvas: HTMLCanvasElement | null): confetti.CreateTypes | typeof confetti {
  if (!backCanvas?.parentElement) return confetti;
  if (!launchFire || !launchCanvas || launchCanvas.previousElementSibling !== backCanvas) {
    disposeLaunchConfetti();
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:5;pointer-events:none";
    backCanvas.after(canvas);
    launchCanvas = canvas;
    launchFire = confetti.create(canvas, { resize: true, disableForReducedMotion: true });
  }
  return launchFire;
}

function disposeLaunchConfetti() {
  launchFire?.reset();
  launchFire = null;
  launchCanvas?.remove();
  launchCanvas = null;
}

export function fireLaunchConfetti(backCanvas: HTMLCanvasElement | null = null) {
  if (typeof window === "undefined") return;
  try {
    const fire = confettiBehindUi(backCanvas);
    void fire({
      particleCount: 90,
      spread: 85,
      origin: { x: 0.25, y: 0.6 },
      colors: ["#fb923c", "#facc15", "#38bdf8", "#f472b6", "#4ade80"],
      disableForReducedMotion: true,
    });
    void fire({
      particleCount: 90,
      spread: 85,
      origin: { x: 0.75, y: 0.6 },
      colors: ["#fb923c", "#facc15", "#38bdf8", "#c084fc", "#4ade80"],
      disableForReducedMotion: true,
    });
  } catch {
    // ignore in headless/reduced environments
  }
}

export class Chapter10Scene {
  private stage: Stage;
  private director = new Director();
  private ready = false;
  private view: "world" | "desk" = "world";
  private bgFestival!: HTMLImageElement;
  private hero!: Actor;
  private elena!: Actor;
  private carmen!: Actor;
  private dog!: Actor;
  private aggy!: Actor;
  private miaDesk!: MiaDeskAnimator;

  private particles = new Particles();
  private stars = makeStars(55, 1010);
  private emotes: { kind: EmoteKind; actor: Actor; age: number; life: number }[] = [];
  private fx = { fade: 1 };
  private turn = 0;
  private paused = false;
  private celebrating = false;
  private fireworkTimer = 0;
  private desk = { hero: 0, crew: 0, dog: 0 };
  private aggyPos = { x: 0, y: 0, spin: 0 };

  private startCardGate: Gate<void> | null = null;
  private advanceGate: Gate<void> | null = null;
  private stepGate: Gate<void> | null = null;
  private stepDoneEarly = false;
  private deployedGate: Gate<void> | null = null;
  private diplomaGate: Gate<void> | null = null;

  constructor(
    back: HTMLCanvasElement,
    front: HTMLCanvasElement,
    private heroName: HeroName,
    private ui: Ch10SceneUI,
  ) {
    this.stage = new Stage(back, front, (_, dt, clockDt) => this.frame(dt, clockDt));
  }

  async load() {
    const [bgFestival, heroSp, elenaSp, carmenSp, dogSp, aggySp] = await Promise.all([
      loadImage(SCENE_BACKGROUNDS.turiaFestival),
      loadSprite(this.heroName),
      loadSprite("elena"),
      loadSprite("carmen"),
      loadSprite("dog"),
      loadSprite("aggy"),
    ]);

    this.bgFestival = bgFestival;
    this.hero = new Actor(heroSp);
    this.elena = new Actor(elenaSp);
    this.carmen = new Actor(carmenSp);
    this.dog = new Actor(dogSp);
    this.aggy = new Actor(aggySp);
    this.aggy.shadow = 0;
    this.miaDesk = new MiaDeskAnimator(this.dog, {
      emote: (actor, kind, life) => this.emote(actor, kind, life),
      particles: this.particles,
    });
    this.ready = true;
  }

  begin(startAt: Ch10StartAt) {
    this.stage.start();
    this.play(startAt);
  }

  private play(startAt: Ch10StartAt) {
    this.director.run(async () => {
      if (startAt === "world") await this.festivalIntro();
      await this.deskAndDropFinale(startAt === "world" ? "desk" : startAt);
    });
  }

  private deferred: (() => void)[] = [];

  private whenRunning(fn: () => void) {
    if (this.paused) this.deferred.push(fn);
    else fn();
  }

  dispose() {
    this.startCardGate = null;
    this.deferred = [];
    this.director.cancel();
    this.stage.stop();
    audio.stopVoice();
    confetti.reset();
    disposeLaunchConfetti();
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      audio.pauseVoice();
    } else {
      audio.resumeVoice();
      const queued = this.deferred.splice(0);
      for (const fn of queued) fn();
    }
  }

  skip() {
    if (!this.ready || this.view === "desk") return;
    this.startCardGate = null;
    this.deferred = [];
    this.director.cancel();
    this.director = new Director();
    audio.stopVoice();
    this.emotes = [];
    this.particles.items = [];
    this.hero.talking = this.elena.talking = this.carmen.talking = this.aggy.talking = false;
    this.miaDesk?.reset("idle");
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

  notifyStepDone() {
    this.whenRunning(() => {
      this.miaDesk?.onStepSuccess();
      if (this.stepGate) {
        this.stepGate.open();
      } else {
        this.stepDoneEarly = true;
      }
    });
  }

  notifyPreflightReady() {
    this.whenRunning(() => {
      audio.sfx.sparkle();
      this.miaDesk?.onStepSuccess();
      void this.director.tween(this.aggyPos, { spin: TAU }, 0.55, ease.inOut).then(() => {
        this.aggyPos.spin = 0;
      });
    });
  }

  notifyOops() {
    this.whenRunning(() => {
      if (this.hero.visible) this.emote(this.hero, "alert", 1.2);
      this.miaDesk?.onOops();
      // Subtitle only (no clip is recorded for it): the terminal keeps the player's text and lights up Tab (on touch, the double-tap fills it).
      this.director.run(() => this.say("hero", "ch10_oops_fill", true));
    });
  }

  notifyVercelLive() {
    this.whenRunning(() => {
      this.celebrating = true;
      this.fireworkTimer = 0.05;
      audio.sfx.fanfare();
      this.dogBark(true);
      this.emote(this.dog, "heart", 2.4);
      this.emote(this.elena, "heart", 2.2);
      this.emote(this.carmen, "heart", 2.2);
      this.launchFireworkBurst();
      fireLaunchConfetti(this.stage.back.canvas);
      this.deployedGate?.open();
    });
  }

  notifyClaimDiploma() {
    this.whenRunning(() => {
      this.diplomaGate?.open();
    });
  }

  petDogAt(clientX: number, clientY: number): boolean {
    if (this.view !== "desk" || !this.dog.visible || this.desk.dog < 0.75) return false;
    const dx = Math.abs(clientX - this.dog.x);
    const dy = this.dog.y - clientY;
    if (dx < this.dog.width * 0.55 && dy >= 0 && dy <= this.dog.drawnHeight * 1.05) {
      this.dogBark(true);
      this.miaDesk?.onPet();
      this.emote(this.dog, "heart", 1.35);
      this.particles.burst(this.dog.x, this.dog.top + this.dog.drawnHeight * 0.25, 12, {
        colors: ["#f43f5e", "#fde047", "#ffffff"],
        speed: 150,
        life: 0.75,
        size: 6,
        shape: "heart",
      });
      return true;
    }
    return false;
  }

  private dogBark(happy = false) {
    this.dog.grin = happy ? 0.56 : 0.36;
    if (happy) audio.sfx.happyBark();
    else audio.sfx.bark();
  }

  private emote(actor: Actor, kind: EmoteKind, life: number) {
    this.emotes.push({ kind, actor, age: 0, life });
  }

  private async festivalIntro() {
    const d = this.director;
    const { hero, elena, carmen, dog, aggy, stage, ui } = this;
    this.view = "world";
    ui.view("world");
    ui.bars(true);
    ui.laptop(false);
    ui.vercelDrop(false);

    // Full Valencia Rescue Squad gathered at Ciutat de les Arts Sunset Festival!
    Object.assign(hero, { height: 485, x: 240, y: FLOOR, facing: 1, dim: 0, squash: 1, tilt: 0, stride: 0, mode: "idle", visible: true });
    Object.assign(dog, { height: 158, x: 760, y: FLOOR - 4, facing: 1, dim: 0, squash: 1, tilt: 0, lift: 0, mode: "idle", visible: true });
    Object.assign(elena, { height: 485, x: 1030, y: FLOOR, facing: -1, dim: 0, squash: 1, tilt: 0, stride: 0, mode: "idle", visible: true });
    Object.assign(carmen, { height: 485, x: 1320, y: FLOOR, facing: -1, dim: 0, squash: 1, tilt: 0, stride: 0, mode: "idle", visible: true });
    Object.assign(aggy, { height: 148, x: 836, y: 340, facing: 1, dim: 0, mode: "excited", visible: true });

    Object.assign(stage.cam, uncutFraming(stage, stage.framing(80, 100, 1590, 941), [hero, dog, elena, carmen, aggy]));
    this.fx.fade = 1;

    ui.card(true);
    await d.wait(0.35);
    void d.tween(this.fx, { fade: 0 }, 1.2, ease.out);
    void d.tween(stage.cam, uncutFraming(stage, stage.framing(160, 160, 1520, 941), [hero, dog, elena, carmen, aggy]), 3.6, ease.inOut);
    const startGate = d.gate<void>();
    this.startCardGate = startGate;
    await startGate.promise;
    if (this.startCardGate === startGate) this.startCardGate = null;
    ui.card(false);
    ui.caption(true);

    await this.walk(hero, 540, 240);
    this.dogBark(true);
    this.emote(dog, "heart", 1.4);
    await this.say("elena", "ch10_crowd");
    ui.caption(false);

    this.emote(carmen, "heart", 1.5);
    await this.say("carmen", "ch10_ready");

    aggy.mode = "idle";
    await this.say("hero", "ch10_launch");

    audio.sfx.whoosh();
    await d.tween(this.fx, { fade: 1 }, 0.45, ease.in);
  }

  private async deskAndDropFinale(resumeAt: Ch10Checkpoint) {
    const d = this.director;
    const { stage, ui } = this;
    this.view = "desk";
    ui.view("desk");
    ui.saveCheckpoint(resumeAt);
    ui.bars(false);
    ui.caption(false);
    ui.card(false);
    ui.vercelDrop(false);
    ui.diplomaReady(false);
    ui.terminalLocked(true);
    this.stepDoneEarly = false;

    Object.assign(this.hero, { dim: 0, squash: 1, tilt: 0, stride: 0, lift: 0, facing: 1, mode: "idle", visible: true });
    Object.assign(this.elena, { dim: 0, squash: 1, tilt: 0, stride: 0, lift: 0, facing: -1, mode: "idle", visible: true });
    Object.assign(this.carmen, { dim: 0, squash: 1, tilt: 0, stride: 0, lift: 0, facing: -1, mode: "idle", visible: true });
    // Mia's paw is healed for the Grand Finale!
    Object.assign(this.dog, { dim: 0, squash: 1, tilt: 0, lift: 0, facing: -1, mode: "idle", visible: true });
    this.miaDesk?.reset("idle");
    this.aggy.mode = "idle";
    this.desk = { hero: 0, crew: 0, dog: 0 };
    this.aggyPos = { x: stage.vw * 0.9, y: stage.vh * 0.16, spin: 0 };

    Object.assign(stage.cam, { x: 836, y: 450, zoom: 1.24 });
    this.fx.fade = 1;
    void d.tween(this.fx, { fade: 0 }, 0.75, ease.out);
    await d.wait(0.2);

    ui.laptop(true);
    audio.sfx.whoosh();
    void d.tween(this.desk, { hero: 1, crew: 1 }, 0.7, ease.outCubic);
    await d.wait(0.35);
    void d.tween(this.desk, { dog: 1 }, 0.55, ease.outBack);
    await d.wait(0.3);

    // Step 0: /usage & headless agy -p pre-flight
    if (resumeAt === "desk") {
      ui.stepIndex(0);
      ui.terminalLocked(false);
      await this.waitTerminalStep("aggy", "ch10_preflight");
      ui.saveCheckpoint("desk-prompt");
    }

    // Step 1: Final launch banner & export prompt (validated via /api/validate-prompt chapter 10)
    if (resumeAt !== "desk-drop") {
      ui.stepIndex(1);
      ui.terminalLocked(false);
      await this.waitTerminalStep("hero", "ch10_prompt");
      ui.saveCheckpoint("desk-drop");
    } else {
      ui.stepIndex(1);
    }

    // Interactive Vercel Drop (https://vercel.com/drop) Experience!
    ui.terminalLocked(true);
    ui.vercelDrop(true);
    audio.sfx.whoosh();

    this.deployedGate = d.gate<void>();
    await Promise.race([this.say("aggy", "ch10_drop", true), this.deployedGate.promise]);
    await this.deployedGate.promise;
    this.deployedGate = null;
    audio.stopVoice();
    this.aggy.talking = false;
    this.ui.line(null);

    // LIVE Celebration!
    this.aggy.mode = "excited";
    void d.tween(this.aggyPos, { spin: TAU * 2 }, 0.9, ease.inOut).then(() => {
      this.aggyPos.spin = 0;
    });
    await this.say("aggy", "ch10_live");
    await this.say("elena", "ch10_forty");
    await this.say("carmen", "ch10_mia");
    await this.say("hero", "ch10_finale");

    // Wait for player to click "Claim Antigravity Field Diploma" (or press Enter)
    ui.diplomaReady(true);
    this.diplomaGate = d.gate<void>();
    await this.diplomaGate.promise;
    this.diplomaGate = null;
    ui.diplomaReady(false);

    audio.sfx.fanfare();
    fireLaunchConfetti(this.stage.back.canvas);
    this.launchFireworkBurst();
    await this.say("announcer", "ch10_grad");
    ui.complete();
  }

  private async waitTerminalStep(who: Ch10Speaker, id: Ch10LineId) {
    if (this.stepDoneEarly) {
      this.stepDoneEarly = false;
      return;
    }
    const gate = this.director.gate<void>();
    this.stepGate = gate;
    await Promise.race([this.say(who, id, true), gate.promise]);
    await gate.promise;
    this.stepGate = null;
    this.stepDoneEarly = false;
    audio.stopVoice();
    this.hero.talking = this.elena.talking = this.carmen.talking = this.aggy.talking = false;
    this.ui.line(null);
  }

  private getLineText(who: Ch10Speaker, id: Ch10LineId, lang: Lang): string {
    const bucket = linesData[lang];
    if (who === "hero") return bucket.hero[id as keyof typeof bucket.hero];
    if (who === "elena") return bucket.elena[id as keyof typeof bucket.elena];
    if (who === "carmen") return bucket.carmen[id as keyof typeof bucket.carmen];
    if (who === "announcer") return bucket.announcer[id as keyof typeof bucket.announcer];
    return bucket.aggy[id as keyof typeof bucket.aggy];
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

  private async say(who: Ch10Speaker, id: Ch10LineId, sticky = false) {
    audio.stopVoice();
    const lang = i18n.getSpeechLang();
    const text = this.getLineText(who, id, lang);
    const actor =
      who === "hero"
        ? this.hero
        : who === "elena"
          ? this.elena
          : who === "carmen"
            ? this.carmen
            : who === "aggy"
              ? this.aggy
              : null;

    const speaker =
      who === "hero"
        ? HEROES[this.heroName].name
        : who === "elena"
          ? NPCS.elena.name
          : who === "carmen"
            ? lang === "es"
              ? NPCS.carmen.nameEs
              : NPCS.carmen.nameEn
            : who === "announcer"
              ? lang === "es"
                ? "FESTIVAL VALENCIA"
                : "VALENCIA LAUNCH"
              : NPCS.aggy.name;

    const color =
      who === "hero"
        ? HEROES[this.heroName].color
        : who === "elena"
          ? NPCS.elena.color
          : who === "carmen"
            ? NPCS.carmen.color
            : who === "announcer"
              ? "#facc15"
              : NPCS.aggy.color;

    this.ui.line({
      speaker,
      color,
      text,
      sticky,
      lineKey: { who: who === "hero" ? "hero" : "aggy", id },
    });

    const turn = ++this.turn;
    const hush = () => {
      if (this.turn === turn && actor) actor.talking = false;
    };
    this.hero.talking = this.elena.talking = this.carmen.talking = this.aggy.talking = false;
    if (actor) actor.talking = true;
    this.frameSpeakerInPortrait(actor);

    const gate = this.director.gate<void>();
    if (!sticky) this.advanceGate = gate;
    const speakerId = who === "hero" ? this.heroName : who;
    const spoken = audio.speakLine(speakerId, id, text, lang).then(hush);
    try {
      if (sticky) await spoken;
      else await Promise.race([gate.promise, spoken.then(() => this.director.wait(0.75))]);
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

  private launchFireworkBurst() {
    const { vw, vh } = this.stage;
    const palettes = [
      ["#fb923c", "#fde047", "#ffffff"],
      ["#38bdf8", "#818cf8", "#e0f2fe"],
      ["#f472b6", "#c084fc", "#fef08a"],
      ["#4ade80", "#2dd4bf", "#ffffff"],
    ];
    for (let i = 0; i < 3; i++) {
      const fx = vw * (0.14 + Math.random() * 0.72);
      const fy = vh * (0.08 + Math.random() * 0.24);
      const colors = palettes[Math.floor(Math.random() * palettes.length)];
      this.particles.burst(fx, fy, 30, {
        colors,
        speed: vh * 0.36,
        life: 1.4,
        size: 6,
        gravity: vh * 0.26,
        drag: 1.2,
        shape: "star",
      });
      this.particles.burst(fx, fy, 1, {
        colors: [colors[0]],
        speed: 0,
        life: 0.7,
        size: vh * 0.025,
        shape: "ring",
      });
    }
  }

  /* ================================================================ frame */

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
    const { hero, elena, carmen, dog, aggy, stage } = this;
    hero.update(dt);
    elena.update(dt);
    carmen.update(dt);
    dog.update(dt);
    aggy.update(dt);
    this.particles.update(dt);
    for (const emote of this.emotes) emote.age += dt;
    this.emotes = this.emotes.filter((e) => e.age < e.life);

    this.miaDesk.update(dt, {
      active: this.view === "desk" && !this.celebrating && !this.dog.talking && this.desk.dog > 0.75,
      restMode: "idle",
      typing: isDeskTerminalTyping(),
    });

    if (this.celebrating) {
      if (this.view === "desk") dog.mode = "happy";
      const bounce = this.view === "desk" ? stage.vh * 0.024 : 14;
      dog.lift = Math.abs(Math.sin(stage.time * 8.6)) * bounce;
      dog.tilt = Math.sin(stage.time * 17.2) * 0.045;
      this.fireworkTimer -= dt;
      if (this.fireworkTimer <= 0) {
        this.fireworkTimer = 1.85;
        this.launchFireworkBurst();
      }
    }
  }

  private drawEmotes(ctx: CanvasRenderingContext2D, unit: number, desk = false) {
    for (const { kind, actor, age } of this.emotes) {
      if (desk && !actor.visible) continue;
      const x = actor.x + actor.facing * actor.width * 0.45;
      const y = actor.top + unit * 11;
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
    ctx.drawImage(this.bgFestival, 0, 0);
    drawStars(ctx, this.stars, time, 0, 0, 1672, 260, 2.2, "#fef08a");
    glow(ctx, 836, 280, 460, "rgba(251, 146, 60, 0.2)");
    this.hero.draw(ctx, time);
    this.dog.draw(ctx, time);
    this.elena.draw(ctx, time);
    this.carmen.draw(ctx, time);
    this.aggy.y = 335 + Math.sin(time * 3) * 14;
    glow(ctx, this.aggy.x, this.aggy.y - 60, 120, "rgba(250, 204, 21, 0.34)");
    keepInWorldView(this.stage, this.aggy);
    this.aggy.draw(ctx, time);
    this.particles.draw(ctx);
    this.drawEmotes(ctx, 5);
    stage.useScreen(ctx);
    vignette(ctx, stage.vw, stage.vh, 0.42);
  }

  private drawDesk(dt: number) {
    const { stage, hero, elena, carmen, dog, aggy } = this;
    const { vw, vh, time } = stage;
    const back = stage.back;
    stage.useWorld(back);
    back.imageSmoothingEnabled = true;
    back.drawImage(this.bgFestival, 0, 0);

    const ctx = stage.front;
    stage.useScreen(ctx);
    const wide = vw >= 900 && vw > vh * 1.15;

    const rect = this.ui.screenRect();
    const pRect = this.ui.previewRect();
    const activeBox = pRect ?? rect;
    const deckPad = wide && rect ? vw * 0.022 + 14 : 0;
    const laptopLeft = rect ? rect.left - deckPad : vw * 0.21;
    const laptopRight = rect ? rect.right + deckPad : 0;
    const leftBound = wide ? Math.min(laptopLeft, pRect?.left ?? laptopLeft) : 0;
    const rightBound = wide ? Math.max(laptopRight, pRect?.right ?? 0) : 0;
    const rightSpace = wide && rightBound > 0 ? Math.max(0, vw - rightBound - 12) : 0;

    // Hero on the left margin strictly outside leftBound
    hero.visible = wide && leftBound >= 120;
    if (hero.visible) {
      hero.height = Math.min(vh * 0.94, leftBound * 2.1);
      const heroMaxX = Math.max(vw * 0.055, leftBound - hero.width * 0.5 - 8);
      hero.x = inLeftGutter(hero, Math.min(vw * 0.1, heroMaxX), leftBound - 8) - (1 - this.desk.hero) * vw * 0.3;
      hero.y = vh * 1.12;
      hero.shadow = 0;
      hero.draw(ctx, time);
    }

    // Portrait tablets: no gutters beside the laptop, so the speaker stands big in the band under it,
    // with the subtitle wrapping beside them (deskPocket.drawPortraitSpeaker).
    drawPortraitSpeaker(stage, ctx, time, dt, wide, hero, [elena, carmen], -(1 - this.desk.hero) * vw * 0.5);
    // Mia in the bottom-right corner strictly outside rightBound (or below preview on mobile)
    const belowPreviewH = !wide && activeBox ? Math.max(vh * 0.11, vh - activeBox.bottom - 14) : vh * 0.18;
    const maxDogH = wide ? Math.min(vh * 0.25, Math.max(82, rightSpace * 0.72)) : Math.min(vh * 0.17, belowPreviewH);
    dog.height = maxDogH;
    const phoneColumn = wide ? null : landscapeColumn(vw, vh, rect?.right);
    if (phoneColumn) dog.height = Math.max(dog.height, columnDogHeight(phoneColumn));
    const minDogX = wide && rightBound > 0 ? rightBound + 8 + dog.width * 0.5 : vw * 0.84;
    const maxDogX = vw - dog.width * 0.5 - 6;
    dog.visible = !wide || rightSpace >= dog.width * 0.85;
    if (dog.visible) {
      dog.x = inRightGutter(
        dog,
        wide ? Math.max(minDogX, Math.min(maxDogX, vw - dog.width * 0.55)) : maxDogX,
        wide && rightBound > 0 ? rightBound + 8 : (phoneColumn?.left ?? 0),
        vw,
      );
      dog.y = vh * 1.0 + (1 - this.desk.dog) * vh * 0.5;
      dog.shadow = 0;
    }

    // Elena & Dr. Carmen celebrating cleanly in the right margin above/beside Mia without overlapping!
    const crewFeetY = dog.visible && wide ? Math.min(vh * 0.84, vh - dog.drawnHeight * 0.82) : vh * 0.86;
    elena.visible = wide && rightSpace >= 135;
    carmen.visible = wide && rightSpace >= 250;
    if (carmen.visible) {
      carmen.height = Math.min(vh * 0.58, rightSpace * 1.35);
      const carmenMinX = rightBound + carmen.width * 0.5 + 8;
      carmen.x =
        inRightGutter(carmen, Math.min(vw - carmen.width * 0.34, Math.max(carmenMinX, rightBound + rightSpace * 0.72)), rightBound + 8, vw) +
        (1 - this.desk.crew) * vw * 0.26;
      carmen.y = crewFeetY;
      carmen.shadow = 0;
      carmen.draw(ctx, time);
    }
    if (elena.visible) {
      elena.height = Math.min(vh * 0.6, rightSpace * 1.4);
      const elenaMinX = rightBound + elena.width * 0.5 + 8;
      const elenaTargetX = carmen.visible ? rightBound + rightSpace * 0.34 : rightBound + rightSpace * 0.5;
      elena.x =
        inRightGutter(elena, Math.min(vw - elena.width * 0.42, Math.max(elenaMinX, elenaTargetX)), rightBound + 8, vw) +
        (1 - this.desk.crew) * vw * 0.24;
      elena.y = crewFeetY + 6;
      elena.shadow = 0;
      elena.draw(ctx, time);
    }
    if (dog.visible) {
      dog.draw(ctx, time);
    }
    clearDialogueForDog(stage, wide, dog);
    // Short landscape: the hero stands waist-up in the free column, under Aggy and left of the dog.
    if (phoneColumn) drawColumnHero(stage, ctx, time, hero, phoneColumn, dog, this.desk.hero);

    // Agy hovers in the safe top-right pocket on desktop or compact top-left on mobile clear of HUD & activeBox
    const topBand = Math.min(rect?.top ?? vh, pRect?.top ?? vh);
    const phoneSpot = wide
      ? null
      : phoneAggySpot(vw, vh, topBand, 0.1, phoneColumn, phoneColumn && dog.visible ? dog.drawnHeight : 0);
    const aggySize = wide ? fitAggyGutter(vh * 0.155, rightBound, vw) : (phoneSpot?.size ?? 0);
    if (wide || aggySize >= MIN_PHONE_AGGY) {
      const half = aggySize * 0.56;
      let targetX: number;
      let targetY: number;
      if (wide && activeBox) {
        const boxRight = pRect ? pRect.right : laptopRight;
        const boxLeft = pRect ? pRect.left : laptopLeft;
        const spaceRight = vw - boxRight;
        targetX =
          spaceRight >= half * 2 + 12
            ? clamp(boxRight + half + 10, half + 8, vw - half - 8)
            : clamp(boxLeft - half - 10, half + 8, vw - half - 8);
        targetY = clamp(activeBox.top + half + 4, Math.max(half + 12, 74), vh * 0.36);
      } else {
        targetX = phoneSpot?.x ?? half + 10;
        targetY = phoneSpot?.y ?? half + 4;
      }

      // Never on the HUD, the UI or anyone's face.
      let fit = 1;
      if (wide) ({ x: targetX, y: targetY, scale: fit } = clearAggySpot(targetX, targetY, half, vw, vh, [hero, elena, carmen, dog]));
      const rate = wide ? transitRate(this.aggyPos.x || targetX, this.aggyPos.y || targetY, targetX, targetY, half, 6) : 6;
      this.aggyPos.x = approach(this.aggyPos.x || targetX, targetX, stage.followRate(rate), dt);
      this.aggyPos.y = approach(this.aggyPos.y || targetY, targetY, stage.followRate(rate), dt);
      ({ x: this.aggyPos.x, y: this.aggyPos.y } = clampToSafe(this.aggyPos.x, this.aggyPos.y, half, half, vw, vh));

      aggy.height = aggySize * fit;
      aggy.x = this.aggyPos.x;
      aggy.y = this.aggyPos.y + aggySize / 2 + Math.sin(time * 2.8) * vh * 0.008;
      aggy.tilt = this.aggyPos.spin;
      glow(ctx, this.aggyPos.x, this.aggyPos.y, aggySize * 1.2, "rgba(251, 146, 60, 0.36)");
      aggy.draw(ctx, time);
    }

    drawOutsideUi(stage, ctx, () => this.particles.draw(ctx));
    this.drawEmotes(ctx, Math.max(3, vh / 190), true);

    // Gentle celebratory sparkle accents when live
    if (this.celebrating && Math.random() < dt * 8) {
      this.particles.emit({
        x: Math.random() * vw,
        y: Math.random() * vh * 0.45,
        life: 0.9,
        size: 5,
        color: RAINBOW[Math.floor(Math.random() * RAINBOW.length)],
        shape: "star",
      });
    }
  }
}
