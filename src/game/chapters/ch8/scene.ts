import { Actor } from "../../engine/actor";
import { HEROES, NPCS, SCENE_BACKGROUNDS, loadImage, loadSprite, type HeroName } from "../../engine/assets";
import { audio } from "../../engine/audio";
import { Director, TAU, approach, clamp, ease, type Gate } from "../../engine/core";
import { clampToSafe, clearAggySpot, clearDialogueForDog, columnDogHeight, deskEmoteSpot, drawColumnHero, drawOutsideUi, drawPortraitSpeaker, fitAggyGutter, inLeftGutter, inRightGutter, keepInWorldView, landscapeColumn, MIN_PHONE_AGGY, phoneAggySpot, transitRate, uncutFraming } from "../deskPocket";
import { Particles, RAINBOW, Trail, drawEmote, glow, makeStars, vignette, type EmoteKind } from "../../engine/fx";
import { i18n, type Lang } from "../../engine/i18n";
import { Stage } from "../../engine/stage";
import { MiaDeskAnimator, isDeskTerminalTyping } from "../../shared/miaDeskBehavior";
import type { Line } from "../../chapter1/scene";
import linesData from "./lines.json";

export type Ch8LineId = keyof typeof linesData.en.hero | keyof typeof linesData.en.aggy;

export interface Ch8SceneUI {
  line(line: Line | null): void;
  caption(on: boolean): void;
  card(on: boolean): void;
  bars(on: boolean): void;
  view(view: "world" | "desk"): void;
  laptop(open: boolean): void;
  stepIndex(idx: number): void;
  terminalLocked(locked: boolean): void;
  preview(on: boolean): void;
  saveDeskCheckpoint(): void;
  complete(): void;
  screenRect(): DOMRect | null;
  previewRect(): DOMRect | null;
}

const FLOOR = 826;

export class Chapter8Scene {
  private stage: Stage;
  private director = new Director();
  private ready = false;
  private view: "world" | "desk" = "world";
  private bgStudio!: HTMLImageElement;
  private hero!: Actor;
  private dog!: Actor;
  private aggy!: Actor;
  private miaDesk!: MiaDeskAnimator;
  private particles = new Particles();
  private dustMotes = makeStars(36, 808);
  private trail = new Trail(0.5, 5);
  private emotes: { kind: EmoteKind; actor: Actor; age: number; life: number }[] = [];
  private fx = { fade: 1, flash: 0 };
  private turn = 0;
  private paused = false;
  private working = false;
  private happy = false;
  private desk = { hero: 0, dog: 0 };
  private flight = { visible: false, x: 0, y: 0, spin: 0, anchor: { x: 0.9, y: 0.2 } };

  private startCardGate: Gate<void> | null = null;
  private advanceGate: Gate<void> | null = null;
  private stepGate: Gate<void> | null = null;
  private stepDoneEarly = false;
  private previewDoneGate: Gate<void> | null = null;
  private previewContinueRequested = false;

  constructor(
    back: HTMLCanvasElement,
    front: HTMLCanvasElement,
    private heroName: HeroName,
    private ui: Ch8SceneUI,
  ) {
    this.stage = new Stage(back, front, (_, dt, clockDt) => this.frame(dt, clockDt));
  }

  async load() {
    const [bgStudio, hero, dog, aggy] = await Promise.all([
      loadImage(SCENE_BACKGROUNDS.studio),
      loadSprite(this.heroName),
      loadSprite("dog"),
      loadSprite("aggy"),
    ]);
    this.bgStudio = bgStudio;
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

  begin(startAtDesk: boolean) {
    this.stage.start();
    this.play(startAtDesk);
  }

  private play(startAtDesk: boolean) {
    this.director.run(async () => {
      if (!startAtDesk) await this.dawnIntro();
      await this.deskMission();
    });
  }

  dispose() {
    this.director.cancel();
    this.stage.stop();
    audio.stopVoice();
  }

  private deferred: (() => void)[] = [];

  private whenRunning(fn: () => void) {
    if (this.paused) this.deferred.push(fn);
    else fn();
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
    this.hero.talking = false;
    this.aggy.talking = false;
    this.miaDesk?.reset("idle");
    this.ui.line(null);
    this.ui.card(false);
    this.ui.caption(false);
    this.play(true);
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

  notifyGoalPassed() {
    this.whenRunning(() => {
      this.working = false;
      this.aggy.mode = "excited";
      this.happy = true;
      this.dog.mode = "happy";
      this.dogBark(true);
      this.emote(this.dog, "heart", 1.8);
      this.director.run(() => this.cheer());
    });
  }

  notifyOops() {
    this.whenRunning(() => {
      if (this.hero.visible) this.emote(this.hero, "alert", 1.2);
      this.miaDesk?.onOops();
      // Subtitle only (no clip is recorded for it): the terminal keeps the player's text and lights up Tab (on touch, the double-tap fills it).
      this.director.run(() => this.say("hero", "ch8_oops_fill", true));
    });
  }

  notifyPreviewContinue() {
    this.whenRunning(() => {
      this.previewContinueRequested = true;
      this.previewDoneGate?.open();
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

  private dogBark(happy = false) {
    this.dog.grin = happy ? 0.56 : 0.36;
    if (happy) audio.sfx.happyBark();
    else audio.sfx.bark();
  }

  private emote(actor: Actor, kind: EmoteKind, life: number) {
    this.emotes.push({ kind, actor, age: 0, life });
  }

  private async dawnIntro() {
    const d = this.director;
    const { hero, dog, aggy, stage, ui } = this;
    this.view = "world";
    ui.view("world");
    ui.bars(true);
    ui.laptop(false);
    ui.preview(false);
    this.flight.visible = false;

    Object.assign(hero, { height: 505, x: 520, y: FLOOR, facing: 1, dim: 0, squash: 1, tilt: 0, stride: 0, mode: "idle", visible: true });
    Object.assign(dog, { height: 168, x: 870, y: FLOOR - 4, facing: -1, dim: 0, squash: 1, tilt: 0, lift: 0, mode: "idle", visible: true });
    Object.assign(aggy, { height: 150, x: 1120, y: 420, facing: -1, dim: 0, mode: "idle", visible: true });
    Object.assign(stage.cam, uncutFraming(stage, stage.framing(180, 120, 1520, 941), [hero, dog, aggy]));
    this.fx.fade = 1;

    ui.card(true);
    await d.wait(0.35);
    void d.tween(this.fx, { fade: 0 }, 1.2, ease.out);
    void d.tween(stage.cam, uncutFraming(stage, stage.framing(260, 180, 1460, 941), [hero, dog, aggy]), 4.0, ease.inOut);
    const startGate = d.gate<void>();
    this.startCardGate = startGate;
    await startGate.promise;
    if (this.startCardGate === startGate) this.startCardGate = null;
    ui.card(false);
    ui.caption(true);

    // Hero steps toward the glowing morning desk
    await this.walk(hero, 675, 220);
    this.emote(hero, "note", 1.5);
    await this.say("hero", "ch8_dawn");
    ui.caption(false);

    this.dogBark(true);
    this.emote(dog, "heart", 1.5);
    audio.sfx.sparkle();
    aggy.mode = "excited";
    await d.tween(aggy, { x: 960, y: 380 }, 0.65, ease.outBack);
    aggy.mode = "idle";
    await this.say("aggy", "ch8_goal_intro");

    void d.tween(stage.cam, { x: 510, y: 445, zoom: stage.cam.zoom * 2.2 }, 0.95, ease.inCubic);
    audio.sfx.whoosh();
    await d.wait(0.45);
    await d.tween(this.fx, { fade: 1 }, 0.45, ease.in);
  }

  private async deskMission() {
    const d = this.director;
    const { stage, ui } = this;
    this.view = "desk";
    ui.view("desk");
    ui.saveDeskCheckpoint();
    ui.bars(false);
    ui.caption(false);
    ui.card(false);
    ui.preview(false);
    ui.terminalLocked(true);
    this.stepDoneEarly = false;

    Object.assign(this.hero, { dim: 0, squash: 1, tilt: 0, stride: 0, lift: 0, facing: 1, mode: "idle", visible: true });
    Object.assign(this.dog, { dim: 0, squash: 1, tilt: 0, lift: 0, facing: -1, mode: "idle", visible: true });
    this.miaDesk?.reset("idle");
    this.aggy.mode = "idle";
    this.desk = { hero: 0, dog: 0 };
    this.flight = {
      visible: true,
      x: stage.vw * 0.9,
      y: stage.vh * 0.22,
      spin: 0,
      anchor: { x: 0.9, y: 0.2 },
    };
    Object.assign(stage.cam, { x: 800, y: 430, zoom: 1.32 });
    this.fx.fade = 1;
    void d.tween(this.fx, { fade: 0 }, 0.75, ease.out);
    await d.wait(0.2);

    ui.laptop(true);
    audio.sfx.whoosh();
    void d.tween(this.desk, { hero: 1 }, 0.7, ease.outCubic);
    await d.wait(0.35);
    void d.tween(this.desk, { dog: 1 }, 0.55, ease.outBack);
    await d.wait(0.35);

    // Step 0: Slash menu -> pick /goal
    ui.stepIndex(0);
    ui.terminalLocked(false);
    await this.waitTerminalStep("hero", "ch8_slash_hint");

    // Step 1: /goal verify-until-pass loop + /schedule
    ui.stepIndex(1);
    this.working = true;
    d.run(() => this.zipAround());
    await this.waitTerminalStep("aggy", "ch8_loop_start");
    this.working = false;
    this.aggy.mode = "idle";
    ui.terminalLocked(true);
    await this.say("aggy", "ch8_goal_green");

    // Step 2: Polish prompt (validated via /api/validate-prompt chapter 8)
    ui.stepIndex(2);
    ui.terminalLocked(false);
    await this.waitTerminalStep("hero", "ch8_prompt_ask");

    // Live Preview Payoff!
    ui.terminalLocked(true);
    audio.sfx.fanfare();
    this.confetti();
    d.run(() => this.cheer());
    this.previewContinueRequested = false;
    ui.preview(true);
    audio.sfx.whoosh();

    await this.say("aggy", "ch8_preview_live");

    // Let player interact with Mobile/Desktop toggle & tap-target test, or press Enter/button to continue
    if (!this.previewContinueRequested) {
      this.previewDoneGate = d.gate<void>();
      await this.previewDoneGate.promise;
      this.previewDoneGate = null;
    }

    this.happy = true;
    this.dogBark(true);
    this.emote(this.dog, "heart", 2.0);
    await this.say("hero", "ch8_proud");
    await this.say("aggy", "ch8_next");
    await d.wait(0.3);
    audio.sfx.fanfare();
    this.confetti();
    ui.complete();
  }

  private async waitTerminalStep(who: "hero" | "aggy", id: Ch8LineId) {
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
    this.hero.talking = false;
    this.aggy.talking = false;
    this.ui.line(null);
  }

  private getLineText(who: "hero" | "aggy", id: Ch8LineId, lang: Lang): string {
    const bucket = linesData[lang];
    if (who === "hero") return bucket.hero[id as keyof typeof bucket.hero];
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

  private async say(who: "hero" | "aggy", id: Ch8LineId, sticky = false) {
    audio.stopVoice();
    const lang = i18n.getSpeechLang();
    const text = this.getLineText(who, id, lang);
    const isHero = who === "hero";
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

  private async cheer() {
    this.aggy.mode = "excited";
    this.particles.burst(this.flight.x, this.flight.y, 26, {
      colors: RAINBOW,
      speed: this.stage.vh * 0.42,
      life: 0.75,
      size: 6,
      shape: "star",
    });
    await this.director.tween(this.flight, { spin: TAU }, 0.55, ease.inOut);
    this.flight.spin = 0;
    this.aggy.mode = "idle";
  }

  private async zipAround() {
    // Stay strictly in the top & right safe lanes outside the terminal
    const spots = [
      { x: 0.9, y: 0.18 },
      { x: 0.92, y: 0.44 },
      { x: 0.88, y: 0.24 },
      { x: 0.93, y: 0.34 },
    ];
    for (let i = 0; this.working; i++) {
      this.flight.anchor = spots[i % spots.length];
      await this.director.wait(0.65);
    }
  }

  private confetti() {
    const { vw, vh } = this.stage;
    for (let i = 0; i < 4; i++) {
      this.particles.burst(vw * (0.18 + i * 0.21), -10, 28, {
        colors: [...RAINBOW, "#ffffff", "#fbbf24"],
        speed: vh * 0.65,
        life: 2.2,
        size: 7,
        gravity: vh * 0.88,
        drag: 0.6,
        angle: Math.PI / 2,
        spread: 1.05,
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
    const { hero, dog, aggy, stage } = this;
    hero.update(dt);
    dog.update(dt);
    aggy.update(dt);
    this.particles.update(dt);
    for (const emote of this.emotes) emote.age += dt;
    this.emotes = this.emotes.filter((e) => e.age < e.life);

    this.miaDesk.update(dt, {
      active: this.view === "desk" && !this.happy && !this.dog.talking && this.desk.dog > 0.75,
      restMode: "idle",
      typing: isDeskTerminalTyping(),
      busy: this.working,
    });

    if (this.happy) {
      if (this.view === "desk") dog.mode = "happy";
      const bounce = this.view === "desk" ? stage.vh * 0.022 : 12;
      dog.lift = Math.abs(Math.sin(stage.time * 8.2)) * bounce;
      dog.tilt = Math.sin(stage.time * 16.4) * 0.04;
    }
  }

  private drawDawnOverlay(ctx: CanvasRenderingContext2D, w: number, h: number, time: number) {
    // Warm golden Valencia dawn gradient + diagonal sunrise shafts
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "rgba(255, 196, 108, 0.24)");
    grad.addColorStop(0.45, "rgba(251, 146, 60, 0.14)");
    grad.addColorStop(1, "rgba(99, 102, 241, 0.12)");
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Diagonal sunbeams from upper-left window
    ctx.fillStyle = "rgba(254, 240, 138, 0.07)";
    for (let i = 0; i < 3; i++) {
      const shift = Math.sin(time * 0.4 + i) * 24;
      ctx.beginPath();
      ctx.moveTo(120 + i * 220 + shift, 0);
      ctx.lineTo(290 + i * 220 + shift, 0);
      ctx.lineTo(640 + i * 260 + shift, h);
      ctx.lineTo(420 + i * 260 + shift, h);
      ctx.closePath();
      ctx.fill();
    }

    // Floating warm golden dust motes
    ctx.fillStyle = "#fef08a";
    for (const m of this.dustMotes) {
      const mx = ((m.x * w + time * 14 * m.speed) % w + w) % w;
      const my = ((m.y * h - time * 9 * m.speed) % h + h) % h;
      ctx.globalAlpha = 0.25 + 0.35 * Math.sin(time * 2 + m.phase);
      ctx.fillRect(mx, my, m.size * 2.5, m.size * 2.5);
    }
    ctx.restore();
  }

  private drawEmotes(ctx: CanvasRenderingContext2D, unit: number, desk = false) {
    for (const { kind, actor, age } of this.emotes) {
      if (desk && !actor.visible) continue;
      const x = actor.x + actor.facing * actor.width * 0.52;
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
    ctx.drawImage(this.bgStudio, 0, 0);
    this.drawDawnOverlay(ctx, 1672, 941, time);
    glow(ctx, 320, 180, 380, "rgba(254, 215, 130, 0.28)");
    glow(ctx, 1140, 380, 220, "rgba(125, 211, 252, 0.22)");
    this.hero.draw(ctx, time);
    this.dog.draw(ctx, time);
    this.aggy.y = 400 + Math.sin(time * 2.8) * 14;
    glow(ctx, this.aggy.x, this.aggy.y - 70, 120, "rgba(250, 204, 21, 0.3)");
    keepInWorldView(this.stage, this.aggy);
    this.aggy.draw(ctx, time);
    this.particles.draw(ctx);
    this.drawEmotes(ctx, 5);
    stage.useScreen(ctx);
    vignette(ctx, stage.vw, stage.vh, 0.42);
  }

  private drawDesk(dt: number) {
    const { stage, hero, dog, aggy, flight } = this;
    const { vw, vh, time } = stage;
    const back = stage.back;
    stage.useWorld(back);
    back.imageSmoothingEnabled = true;
    back.drawImage(this.bgStudio, 0, 0);
    this.drawDawnOverlay(back, 1672, 941, time);

    const ctx = stage.front;
    stage.useScreen(ctx);
    const wide = vw >= 900 && vw > vh * 1.15;

    const rect = this.ui.screenRect();
    const pRect = this.ui.previewRect();
    const deckPad = wide && rect ? vw * 0.022 + 14 : 0;
    const laptopLeft = rect ? rect.left - deckPad : vw * 0.21;
    const laptopRight = rect ? rect.right + deckPad : 0;

    // Hero stands strictly in the left margin, never touching laptop deck or previewRect()
    const leftBound = wide ? Math.min(laptopLeft, pRect?.left ?? laptopLeft) : 0;
    hero.visible = wide && leftBound >= 130;
    if (hero.visible) {
      hero.height = Math.min(vh * 0.96, leftBound * 2.15);
      const heroMaxX = Math.max(vw * 0.055, leftBound - hero.width * 0.5 - 8);
      hero.x = inLeftGutter(hero, Math.min(vw * 0.102, heroMaxX), leftBound - 8) - (1 - this.desk.hero) * vw * 0.32;
      hero.y = vh * 1.13;
      hero.shadow = 0;
      hero.draw(ctx, time);
    }

    // Mia stays strictly in the bottom-right margin outside both terminal & preview
    const rightBound = wide ? Math.max(laptopRight, pRect?.right ?? 0) : 0;
    const rightGutter = wide && rightBound > 0 ? Math.max(0, vw - rightBound - 14) : vw * 0.22;
    // Portrait tablets: no gutters beside the laptop, so the speaker stands big in the band under it,
    // with the subtitle wrapping beside them (deskPocket.drawPortraitSpeaker).
    drawPortraitSpeaker(stage, ctx, time, dt, wide, hero, [], -(1 - this.desk.hero) * vw * 0.5);
    const belowPreviewH = !wide && pRect ? Math.max(vh * 0.11, vh - pRect.bottom - 14) : vh * 0.18;
    const maxDogH = wide ? Math.min(vh * 0.3, Math.max(vh * 0.14, rightGutter * 0.88)) : Math.min(vh * 0.18, belowPreviewH);
    dog.height = maxDogH;
    const phoneColumn = wide ? null : landscapeColumn(vw, vh, rect?.right);
    if (phoneColumn) dog.height = Math.max(dog.height, columnDogHeight(phoneColumn));
    const minDogX = wide && rightBound > 0 ? rightBound + 12 + dog.width * 0.5 : vw * 0.84;
    const maxDogX = vw - dog.width * 0.5 - 6;
    dog.visible = !wide || rightGutter >= dog.width * 0.85;
    if (dog.visible) {
      dog.x = inRightGutter(
        dog,
        wide ? Math.max(minDogX, Math.min(maxDogX, vw * 0.915)) : maxDogX,
        wide ? rightBound + 12 : (phoneColumn?.left ?? 0),
        vw,
      );
      dog.y = vh * 1.0 + (1 - this.desk.dog) * vh * 0.5;
      dog.shadow = 0;
      dog.draw(ctx, time);
    }
    clearDialogueForDog(stage, wide, dog);
    // Short landscape: the hero stands waist-up in the free column, under Aggy and left of the dog.
    if (phoneColumn) drawColumnHero(stage, ctx, time, hero, phoneColumn, dog, this.desk.hero);

    if (flight.visible) {
      const before = { x: flight.x, y: flight.y };
      const topBand = Math.min(rect?.top ?? vh, pRect?.top ?? vh);
      const phoneSpot = wide
        ? null
        : phoneAggySpot(vw, vh, topBand, 0.11, phoneColumn, phoneColumn && dog.visible !== false ? dog.drawnHeight : 0);
      const size = wide ? fitAggyGutter(vh * 0.17, rightBound, vw) : (phoneSpot?.size ?? 0);
      if (wide || size >= MIN_PHONE_AGGY) {
        const half = size * (Math.abs(flight.spin) > 0.01 ? 0.68 : 0.56);
        let targetX: number;
        let targetY: number;

        if (!wide) {
          targetX = phoneSpot?.x ?? half + 10;
          targetY = phoneSpot?.y ?? half + 4;
        } else if (pRect) {
          const rightSpace = vw - pRect.right;
          // Side picked on Aggy's resting size, so a spin never flips him across the preview.
          targetX =
            rightSpace >= size * 1.12 + 12
              ? clamp(pRect.right + half + 12, half + 8, vw - half - 8)
              : clamp(pRect.left - half - 12, half + 8, vw - half - 8);
          targetY = clamp(pRect.top + half + 8, Math.max(half + 12, 74), vh * 0.42);
        } else if (rect) {
          const rightSpace = vw - laptopRight;
          targetX =
            rightSpace >= half * 2 + 12
              ? clamp(laptopRight + half + 12, half + 8, vw - half - 8)
              : vw * flight.anchor.x;
          targetY = clamp(vh * flight.anchor.y, Math.max(half + 12, 74), vh * 0.46);
        } else {
          targetX = vw * clamp(flight.anchor.x, 0.14, 0.86);
          targetY = vh * 0.14;
        }

        // Never on the HUD, the laptop, the preview or anyone's face (short landscape is tight).
        let fit = 1;
        if (wide) ({ x: targetX, y: targetY, scale: fit } = clearAggySpot(targetX, targetY, half, vw, vh, [hero, dog]));
        const rate = wide ? transitRate(flight.x, flight.y, targetX, targetY, half, 5.5) : 5.5;
        flight.x = approach(flight.x, targetX, stage.followRate(rate), dt);
        flight.y = approach(flight.y, targetY, stage.followRate(rate), dt);
        ({ x: flight.x, y: flight.y } = clampToSafe(flight.x, flight.y, half, half, vw, vh));
        const vx = (flight.x - before.x) / Math.max(dt, 0.001);
        const vy = (flight.y - before.y) / Math.max(dt, 0.001);
        const speed = Math.hypot(vx, vy);
        this.trail.band = Math.max(4, Math.round(vh / 160));
        if (speed > vh * 0.22) this.trail.add(flight.x, flight.y);
        if (stage.justResized) this.trail.clear();
        this.trail.update(dt);
        this.trail.draw(ctx);

        aggy.height = size * fit;
        aggy.x = flight.x;
        aggy.y = flight.y + size / 2 + Math.sin(time * 2.6) * vh * 0.008;
        aggy.tilt = clamp(vx / (vh * 4), -0.45, 0.45) + flight.spin;
        glow(ctx, flight.x, flight.y, size * 1.2, "rgba(250, 204, 21, 0.34)");
        aggy.draw(ctx, time);
      }
    }

    drawOutsideUi(stage, ctx, () => this.particles.draw(ctx));
    this.drawEmotes(ctx, Math.max(3, vh / 190), true);
  }
}
