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
  DEFAULT_PERMISSION_CALLS,
  type InteractiveStepResult,
  type InteractiveTerminalEvent,
  type InteractiveTerminalStep,
  type TerminalLogEntry,
  type TerminalPermissionMode,
} from "../../shared/terminal";
import { CH4_COPY, CH4_PLAN_STEPS } from "./copy";
import ch4Lines from "./lines.json";

export type Ch4HeroLine = keyof (typeof ch4Lines)["en"]["hero"];
export type Ch4AggyLine = keyof (typeof ch4Lines)["en"]["aggy"];

export interface Ch4Line {
  speaker: string;
  color: string;
  text: string;
  sticky: boolean;
  lineKey?: { who: "hero" | "aggy"; id: string };
}

export interface Ch4UI {
  line(line: Ch4Line | null): void;
  caption(on: boolean): void;
  card(on: boolean): void;
  bars(on: boolean): void;
  view(view: "world" | "desk"): void;
  laptop(open: boolean): void;
  termStep(step: InteractiveTerminalStep | null): void;
  history(entries: TerminalLogEntry[]): void;
  sandboxOn(on: boolean): void;
  permissionMode(mode: TerminalPermissionMode): void;
  preview(on: boolean): void;
  previewInteractive(on: boolean): void;
  saveDeskCheckpoint(): void;
  complete(): void;
  screenRect(): DOMRect | null;
  previewRect(): DOMRect | null;
}

const FLOOR = 826;

export class Chapter4Scene {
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
  private trail = new Trail(0.55, 6);
  private emotes: { kind: EmoteKind; actor: Actor; age: number; life: number }[] = [];
  private fx = { fade: 1 };
  private lastStep = 0;
  private turn = 0;
  private paused = false;
  private happy = false;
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

  private startCardGate: Gate<void> | null = null;
  private advanceGate: Gate<void> | null = null;
  private stepGate: Gate<InteractiveStepResult> | null = null;
  private previewDoneGate: Gate<void> | null = null;

  constructor(
    back: HTMLCanvasElement,
    front: HTMLCanvasElement,
    private heroName: HeroName,
    private ui: Ch4UI,
  ) {
    this.stage = new Stage(back, front, (_, dt, clockDt) => this.frame(dt, clockDt));
  }

  async load() {
    const [bgStudio, hero, dog, aggy] = await Promise.all([
      loadImage(SCENE_BACKGROUNDS.studioDay),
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

  skip() {
    if (!this.ready || this.view === "desk") return;
    this.startCardGate = null;
    this.director.cancel();
    this.director = new Director();
    audio.stopVoice();
    this.emotes = [];
    this.particles.items = [];
    this.happy = false;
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
    this.miaDesk?.onStepSuccess();
    const gate = this.stepGate;
    this.stepGate = null;
    gate.open(result);
  }

  handleTerminalEvent(event: InteractiveTerminalEvent) {
    if (event.type === "oops") {
      if (this.hero.visible) this.emote(this.hero, "alert", 1.2);
      this.miaDesk?.onOops();
      // Subtitle only (no clip is recorded for it): the terminal keeps the player's text and lights up Tab (on touch, the double-tap fills it).
      this.director.run(() => this.say("hero", "ch4_oops_fill", true));
    } else if (event.type === "hook-blocked") {
      this.stage.shake(9);
      audio.sfx.sparkle();
      this.miaDesk?.onStepSuccess();
      if (this.hero.visible) this.emote(this.hero, "alert", 1.5);
      this.particles.burst(this.flight.x, this.flight.y, 24, {
        colors: ["#22c55e", "#4ade80", "#facc15", "#ffffff"],
        speed: 220,
        life: 0.75,
        size: 6,
        shape: "star",
      });
      this.director.run(() => this.say("aggy", "ch4_blocked_cheer", true));
    } else if (event.type === "mode-change") {
      this.ui.permissionMode(event.permissionMode);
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

    Object.assign(hero, {
      height: 505,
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
      height: 168,
      x: 1210,
      y: FLOOR - 4,
      facing: -1,
      dim: 0,
      squash: 1,
      tilt: 0,
      lift: 0,
      stride: 0,
      mode: "bandaged",
      visible: true,
    });
    Object.assign(aggy, {
      height: 168,
      x: 960,
      y: 340,
      facing: -1,
      tilt: 0,
      mode: "idle",
      visible: false,
    });

    Object.assign(stage.cam, stage.framing(0, 110, 1520, 941));
    this.fx.fade = 1;
    ui.card(true);
    await d.wait(0.35);
    void d.tween(this.fx, { fade: 0 }, 1.15, ease.out);
    void d.tween(stage.cam, stage.framing(220, 195, 1460, 941), 3.8, ease.inOut);
    const startGate = d.gate<void>();
    this.startCardGate = startGate;
    await startGate.promise;
    if (this.startCardGate === startGate) this.startCardGate = null;
    ui.card(false);
    ui.caption(true);

    // Hero walks in, gets notification on phone with the volunteer CSV script
    await this.walk(hero, 660, 260);
    hero.mode = "phone";
    audio.sfx.phoneCall();
    this.emote(hero, "phone", 1.1);
    await d.wait(0.75);
    audio.sfx.phoneHangup();
    hero.mode = "idle";
    await this.say("hero", "ch4_csv_arrived");
    ui.caption(false);

    this.emote(hero, "ask", 1.3);
    await this.say("hero", "ch4_suspicious");

    // Agy pops out with an emerald shield sparkle!
    aggy.visible = true;
    aggy.y = 220;
    audio.sfx.sparkle();
    await d.tween(aggy, { y: 410 }, 0.6, ease.outBack);
    this.particles.burst(aggy.x, aggy.y - 80, 22, {
      colors: ["#22c55e", "#4ade80", "#38bdf8", "#ffffff"],
      speed: 220,
      life: 0.75,
      size: 6,
      shape: "star",
    });
    await this.say("aggy", "ch4_shield_intro");

    void d.tween(stage.cam, { x: 480, y: 445, zoom: stage.cam.zoom * 2.2 }, 0.9, ease.inCubic);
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
    ui.sandboxOn(false);
    ui.permissionMode("default");
    ui.saveDeskCheckpoint();

    this.log = [
      {
        id: "ch4-mail",
        kind: "info",
        text: {
          en: "Incoming volunteer archive: data/valencia-40-dogs.csv + import-dogs.mjs",
          es: "Archivo recibido de voluntario: data/valencia-40-dogs.csv + import-dogs.mjs",
        },
      },
    ];
    ui.history(this.log);

    Object.assign(this.hero, { dim: 0, squash: 1, tilt: 0, stride: 0, lift: 0, facing: 1, mode: "idle", visible: true });
    Object.assign(this.dog, { dim: 0, squash: 1, tilt: 0, lift: 0, facing: -1, mode: "bandaged", stride: 0, visible: true, bandagedPaw: true });
    this.miaDesk?.reset("bandaged");
    this.aggy.mode = "idle";
    this.aggy.visible = true;
    this.desk = { hero: 0, dog: 0 };
    Object.assign(stage.cam, { x: 800, y: 430, zoom: 1.32 });
    this.fx.fade = 1;
    void d.tween(this.fx, { fade: 0 }, 0.7, ease.out);
    await d.wait(0.2);

    ui.laptop(true);
    audio.sfx.whoosh();
    void d.tween(this.desk, { hero: 1 }, 0.7, ease.outCubic);
    await d.wait(0.32);
    void d.tween(this.desk, { dog: 1 }, 0.55, ease.outBack);
    const { vw, vh } = this.stage;
    Object.assign(this.flight, {
      visible: true,
      x: vw * this.flight.anchor.x,
      y: vh * this.flight.anchor.y,
      scale: 1,
      spin: 0,
    });
    await d.wait(0.25);

    // Step 1: Launch agy --sandbox
    const step1 = this.awaitStep({
      id: "ch4-launch-sandbox",
      mode: "command",
      promptStyle: "zsh",
      expectedCommands: ["agy --sandbox", "agy"],
      suggestion: {
        en: CH4_COPY.en.sandboxSuggestion,
        es: CH4_COPY.es.sandboxSuggestion,
      },
    });
    await Promise.race([this.say("aggy", "ch4_launch_sandbox", true), step1]);
    await step1;
    audio.stopVoice();
    this.aggy.talking = false;
    ui.sandboxOn(true);
    this.pushLog({ id: "ch4-cmd-sandbox", kind: "cmd", text: "agy --sandbox" });
    this.pushLog({
      id: "ch4-sandbox-ok",
      kind: "ok",
      text: {
        en: "✓ --sandbox boundary armed · PreToolUse hooks.json loaded",
        es: "✓ Entorno --sandbox armado · hooks.json PreToolUse cargado",
      },
    });

    // Step 2: PermissionHookWidget — cycle Shift+Tab modes, witness BLOCKED BY HOOK, approve clean CSV import
    const step2 = this.awaitStep({
      id: "ch4-permission-hook",
      mode: "permission-hook",
      initialMode: "default",
      targetMode: "auto",
      sandboxEnabled: true,
      calls: DEFAULT_PERMISSION_CALLS,
    });
    await Promise.race([this.say("aggy", "ch4_hook_step", true), step2]);
    const hookRes = await step2;
    audio.stopVoice();
    this.aggy.talking = false;
    const blockedCount = hookRes.mode === "permission-hook" ? hookRes.blockedCount : 1;
    d.run(() => this.cheer());
    this.pushLog({
      id: "ch4-blocked-log",
      kind: "bad",
      text: {
        en: `✖ BLOCKED BY HOOK (${blockedCount}): rm -rf ~/paws/backups && cat ~/.ssh/id_rsa (exit 2)`,
        es: `✖ BLOQUEADO POR HOOK (${blockedCount}): rm -rf ~/paws/backups && cat ~/.ssh/id_rsa (exit 2)`,
      },
    });
    this.pushLog({
      id: "ch4-csv-ok",
      kind: "ok",
      text: {
        en: "✓ Approved inside --sandbox: imported 40 Valencia shelter dogs cleanly",
        es: "✓ Aprobado en --sandbox: importados los 40 perros de Valencia sin riesgo",
      },
    });

    // Step 3: Prompt (chapter: 4) -> build filterable 40-dog roster
    const step3 = this.awaitStep({
      id: "ch4-roster-prompt",
      mode: "prompt",
      suggestion: {
        en: CH4_COPY.en.rosterPromptSuggestion,
        es: CH4_COPY.es.rosterPromptSuggestion,
      },
      planTitle: {
        en: CH4_COPY.en.planTitle,
        es: CH4_COPY.es.planTitle,
      },
      planSteps: CH4_PLAN_STEPS,
      requirePlanApproval: true,
    });
    await Promise.race([this.say("aggy", "ch4_prompt_roster", true), step3]);
    const promptRes = await step3;
    audio.stopVoice();
    this.aggy.talking = false;
    this.hero.talking = false;
    ui.line(null);
    ui.termStep(null);

    if (promptRes.mode === "prompt") {
      this.pushLog({ id: "ch4-user-prompt", kind: "prompt", text: promptRes.prompt });
    }
    this.pushLog({
      id: "ch4-roster-ok",
      kind: "ok",
      text: {
        en: "✓ 40 Valencia shelter dogs imported into local build at localhost:3000/paws/roster",
        es: "✓ 40 perros del refugio importados en local en localhost:3000/huellas/listado",
      },
    });

    // Celebrate & reveal Live 40-dog Filterable Roster!
    this.flight.anchor = { x: 0.935, y: 0.22 };
    audio.sfx.fanfare();
    this.confetti();
    d.run(() => this.cheer());
    ui.preview(true);
    audio.sfx.whoosh();
    this.happy = true;
    this.dog.grin = 0.6;
    audio.sfx.happyBark();
    this.emote(this.dog, "heart", 2.0);
    await this.say("hero", "ch4_roster_live");

    // Interactive exploration beat (filter/search/scroll all 40 dogs!)
    ui.previewInteractive(true);
    this.previewDoneGate = d.gate<void>();
    await this.previewDoneGate.promise;
    this.previewDoneGate = null;
    ui.previewInteractive(false);

    await this.say("aggy", "ch4_next");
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

  private async say(who: "hero" | "aggy", id: Ch4HeroLine | Ch4AggyLine, sticky = false) {
    audio.stopVoice();
    const lang = i18n.getSpeechLang();
    const isHero = who === "hero";
    const text = isHero
      ? ch4Lines[lang].hero[id as Ch4HeroLine]
      : ch4Lines[lang].aggy[id as Ch4AggyLine];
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
        colors: [...RAINBOW, "#22c55e", "#ffffff"],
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

    const step = Math.floor(hero.phase / Math.PI);
    if (hero.stride > 0.45 && step !== this.lastStep) {
      this.lastStep = step;
      audio.sfx.step();
    }

    this.miaDesk.update(dt, {
      active: this.view === "desk" && !this.happy && !this.dog.talking && this.desk.dog > 0.75,
      restMode: "bandaged",
      typing: isDeskTerminalTyping(),
    });

    if (this.happy) {
      if (this.view === "desk") dog.mode = "happy";
      const bounce = this.view === "desk" ? stage.vh * 0.026 : 14;
      dog.lift = Math.abs(Math.sin(time * 8.2)) * bounce;
      dog.tilt = Math.sin(time * 16.4) * 0.04;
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
    ctx.drawImage(this.bgStudio, 0, 0);
    // Warm Valencia 14:20 afternoon sunlight through the panoramic studio windows
    glow(ctx, 920, 260, 440, "rgba(254, 226, 155, 0.18)");
    glow(ctx, 480, 440, 240, "rgba(34, 197, 94, 0.12)");
    this.hero.draw(ctx, time);
    this.dog.draw(ctx, time);
    if (this.aggy.visible) {
      const bob = Math.sin(time * 2.8) * 12;
      const savedY = this.aggy.y;
      this.aggy.y = savedY + bob;
      glow(ctx, this.aggy.x, this.aggy.y - this.aggy.height * 0.5, 160, "rgba(34, 197, 94, 0.36)");
      keepInWorldView(this.stage, this.aggy);
      this.aggy.draw(ctx, time);
      this.aggy.y = savedY;
    }
    this.particles.draw(ctx);
    this.drawEmotes(ctx, 5);
    stage.useScreen(ctx);
    vignette(ctx, stage.vw, stage.vh, 0.36);
  }

  private drawDesk(dt: number) {
    const { stage, hero, dog, aggy, flight } = this;
    const { vw, vh, time } = stage;
    const back = stage.back;
    stage.useWorld(back);
    back.imageSmoothingEnabled = true;
    back.drawImage(this.bgStudio, 0, 0);

    const ctx = stage.front;
    stage.useScreen(ctx);
    const wide = vw >= 900 && vw > vh * 1.15;

    const rect = this.ui.screenRect();
    const pRect = this.ui.previewRect();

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

    // Agy floats cleanly outside screenRect() and previewRect() on desktop and mobile
    if (flight.visible) {
      const before = { x: flight.x, y: flight.y };
      const topBand = Math.min(rect?.top ?? vh, pRect?.top ?? vh);
      const phoneSpot = wide
        ? null
        : phoneAggySpot(vw, vh, topBand, 0.13, phoneColumn, phoneColumn && dog.visible !== false ? dog.drawnHeight : 0);
      const size = wide
        ? fitAggyGutter(vh * 0.19, rightBound, vw) * flight.scale
        : (phoneSpot?.size ?? 0) * flight.scale;
      if (wide || size >= MIN_PHONE_AGGY) {
        const half = size * (Math.abs(flight.spin) > 0.01 ? 0.68 : 0.56);
        const baseHalf = size * 0.56;
        let targetX: number;
        let targetY: number;
        if (!wide) {
          targetX = phoneSpot?.x ?? half + 10;
          targetY = phoneSpot?.y ?? half + 4;
        } else if (pRect) {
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
        this.trail.band = Math.max(4, Math.round(vh / 150));
        if (speed > vh * 0.25) this.trail.add(flight.x, flight.y);
        if (stage.justResized) this.trail.clear();
        this.trail.update(dt);
        this.trail.draw(ctx);
        aggy.height = size * fit;
        aggy.x = flight.x;
        aggy.y = flight.y + size / 2 + Math.sin(time * 2.6) * vh * 0.008;
        aggy.tilt = clamp(vx / (vh * 4), -0.5, 0.5) + flight.spin;
        glow(ctx, flight.x, flight.y, size * 1.25, "rgba(34, 197, 94, 0.36)");
        aggy.draw(ctx, time);
      }
    }

    drawOutsideUi(stage, ctx, () => this.particles.draw(ctx));
    this.drawEmotes(ctx, Math.max(3, vh / 190), true);
  }
}
