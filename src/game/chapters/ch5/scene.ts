import { Actor } from "../../engine/actor";
import { HEROES, NPCS, SCENE_BACKGROUNDS, loadImage, loadSprite, type HeroName } from "../../engine/assets";
import { audio } from "../../engine/audio";
import { Director, TAU, approach, clamp, ease, type Gate } from "../../engine/core";
import { clampToSafe, clearAggySpot, clearDialogueForDog, columnDogHeight, deskEmoteSpot, drawColumnHero, drawOutsideUi, drawPortraitSpeaker, fitAggyGutter, inLeftGutter, inRightGutter, landscapeColumn, MIN_PHONE_AGGY, phoneAggySpot, transitRate } from "../deskPocket";
import { Particles, RAINBOW, Trail, drawEmote, glow, vignette, type EmoteKind } from "../../engine/fx";
import { i18n, type Lang } from "../../engine/i18n";
import { Stage } from "../../engine/stage";
import { MiaDeskAnimator, isDeskTerminalTyping } from "../../shared/miaDeskBehavior";
import ch5Lines from "./lines.json";

export type Ch5Speaker = "hero" | "aggy" | "carmen";
export type Ch5Phase = "off" | "slash" | "inspector" | "prompt" | "done";

export interface Ch5LineState {
  speaker: string;
  color: string;
  text: string;
  sticky: boolean;
  scriptRef?: { who: Ch5Speaker; id: string; isCh1Oops?: boolean };
}

export interface Ch5SceneUI {
  line(line: Ch5LineState | null): void;
  caption(show: boolean): void;
  card(show: boolean): void;
  bars(show: boolean): void;
  view(view: "world" | "desk"): void;
  laptop(open: boolean): void;
  phase(phase: Ch5Phase): void;
  preview(show: boolean): void;
  saveDeskCheckpoint(): void;
  complete(): void;
  screenRect(): DOMRect | null;
  previewRect(): DOMRect | null;
}

const FLOOR = 842;

export function lookupCh5Line(who: Ch5Speaker, id: string, lang: Lang): string {
  const bucket = ch5Lines[lang];
  if (who === "hero") return bucket.hero[id as keyof typeof bucket.hero] ?? "";
  if (who === "carmen") return bucket.carmen[id as keyof typeof bucket.carmen] ?? "";
  return bucket.aggy[id as keyof typeof bucket.aggy] ?? "";
}

export function speakerLabel(who: Ch5Speaker, heroName: HeroName, lang: Lang): { name: string; color: string } {
  if (who === "hero") return { name: HEROES[heroName].name, color: HEROES[heroName].color };
  if (who === "carmen") {
    return { name: lang === "es" ? NPCS.carmen.nameEs : NPCS.carmen.nameEn, color: NPCS.carmen.color };
  }
  return { name: NPCS.aggy.name, color: NPCS.aggy.color };
}

export class Chapter5Scene {
  private stage: Stage;
  private director = new Director();
  private ready = false;
  private view: "world" | "desk" = "world";
  private bgClinic!: HTMLImageElement;
  private hero!: Actor;
  private carmen!: Actor;
  private dog!: Actor;
  private aggy!: Actor;
  private miaDesk!: MiaDeskAnimator;
  private particles = new Particles();
  private trail = new Trail(0.55, 6);
  private emotes: { kind: EmoteKind; actor: Actor; age: number; life: number }[] = [];
  private fx = { fade: 1, flash: 0 };
  private lastStep = 0;
  private turn = 0;
  private paused = false;
  private happy = false;
  private working = false;

  private desk = { hero: 0, carmen: 0, dog: 0 };
  private flight = {
    visible: false,
    x: 0,
    y: 0,
    scale: 1,
    spin: 0,
    anchor: { x: 0.89, y: 0.19 },
  };

  private startCardGate: Gate<void> | null = null;
  private advanceGate: Gate<void> | null = null;
  private stepGates = new Map<string, Gate<void>>();
  private stepFired = new Set<string>();

  constructor(
    back: HTMLCanvasElement,
    front: HTMLCanvasElement,
    private heroName: HeroName,
    private ui: Ch5SceneUI,
  ) {
    this.stage = new Stage(back, front, (_, dt, clockDt) => this.frame(dt, clockDt));
  }

  async load() {
    const [bgClinic, hero, carmen, dog, aggy] = await Promise.all([
      loadImage(SCENE_BACKGROUNDS.vetClinic),
      loadSprite(this.heroName),
      loadSprite("carmen"),
      loadSprite("dog"),
      loadSprite("aggy"),
    ]);
    this.bgClinic = bgClinic;
    this.hero = new Actor(hero);
    this.carmen = new Actor(carmen);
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
      await this.atTheDesk();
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
    this.happy = false;
    this.hero.talking = this.carmen.talking = this.aggy.talking = false;
    this.hero.mode = "idle";
    this.miaDesk?.reset("idle");
    this.ui.line(null);
    this.ui.card(false);
    this.ui.caption(false);
    this.ui.bars(false);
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

  completeStep(id: string) {
    this.whenRunning(() => {
      this.miaDesk?.onStepSuccess();
      const gate = this.stepGates.get(id);
      if (gate) {
        this.stepGates.delete(id);
        gate.open();
      } else {
        this.stepFired.add(id);
      }
    });
  }

  onMcpToolCall() {
    if (!this.ready) return;
    audio.sfx.sparkle();
    this.miaDesk?.onStepSuccess();
    if (this.carmen.visible) this.emote(this.carmen, "idea", 1.3);
    this.director.run(() => this.cheer());
  }

  onPromptOops() {
    if (!this.ready) return;
    this.whenRunning(() => {
      if (this.hero.visible) this.emote(this.hero, "alert", 1.2);
      this.miaDesk?.onOops();
      // Subtitle only (no clip is recorded for it): the terminal keeps the player's text and lights up Tab (on touch, the double-tap fills it).
      this.director.run(() => this.say("hero", "ch5_oops_fill", true));
    });
  }

  petDogAt(clientX: number, clientY: number): boolean {
    if (this.view !== "desk" || !this.dog.visible || this.desk.dog < 0.8) return false;
    const dx = Math.abs(clientX - this.dog.x);
    const dy = this.dog.y - clientY;
    if (dx < this.dog.width * 0.55 && dy >= 0 && dy <= this.dog.drawnHeight * 1.05) {
      this.dog.grin = 0.52;
      audio.sfx.happyBark();
      this.miaDesk?.onPet();
      this.emote(this.dog, "heart", 1.3);
      this.particles.burst(this.dog.x, this.dog.top + this.dog.drawnHeight * 0.25, 10, {
        colors: ["#14b8a6", "#fde047", "#f43f5e"],
        speed: 140,
        life: 0.7,
        size: 6,
        shape: "heart",
      });
      return true;
    }
    return false;
  }

  private waitForStep(id: string): Promise<void> {
    if (this.stepFired.has(id)) {
      this.stepFired.delete(id);
      return Promise.resolve();
    }
    const gate = this.director.gate<void>();
    this.stepGates.set(id, gate);
    return gate.promise;
  }

  private async worldIntro() {
    const d = this.director;
    const { hero, carmen, dog, stage, ui } = this;
    this.view = "world";
    ui.view("world");
    ui.bars(true);
    ui.preview(false);
    ui.phase("off");
    this.flight.visible = false;

    Object.assign(hero, { height: 505, x: -160, y: FLOOR, facing: 1, dim: 0, squash: 1, tilt: 0, mode: "idle", stride: 0, visible: true, shadow: 1 });
    Object.assign(carmen, { height: 505, x: 1185, y: FLOOR, facing: -1, dim: 0, squash: 1, tilt: 0, mode: "idle", stride: 0, visible: true, shadow: 1 });
    Object.assign(dog, { height: 168, x: -260, y: FLOOR + 4, facing: 1, dim: 0, squash: 1, tilt: 0, lift: 0, mode: "bandaged", stride: 0, visible: true, shadow: 1 });

    Object.assign(stage.cam, stage.framing(0, 0, 1672, 941));
    this.fx.fade = 1;

    ui.card(true);
    await d.wait(0.35);
    void d.tween(this.fx, { fade: 0 }, 1.2, ease.out);
    void d.tween(stage.cam, stage.framing(110, 120, 1560, 941), 3.6, ease.inOut);
    const startGate = d.gate<void>();
    this.startCardGate = startGate;
    await startGate.promise;
    if (this.startCardGate === startGate) this.startCardGate = null;
    ui.card(false);
    ui.caption(true);

    // Hero and Mia walk into Dr. Carmen's clinic together
    dog.mode = "walk";
    dog.stride = 1;
    dog.cadence = 4.1;
    void d.tween(dog, { x: 855 }, 2.6, ease.glide);
    await this.walk(hero, 560, 260);
    dog.stride = 0;
    dog.mode = "bandaged";
    dog.facing = 1;

    this.dog.grin = 0.45;
    audio.sfx.happyBark();
    this.emote(dog, "heart", 1.4);
    await this.say("hero", "ch5_arrive");
    ui.caption(false);

    // Dr. Carmen examines Mia and clears her paw!
    void d.tween(stage.cam, stage.framing(420, 210, 1420, 941), 1.1, ease.inOut);
    await d.tween(carmen, { x: 1090 }, 0.6, ease.inOut);
    this.emote(carmen, "heart", 1.5);
    audio.sfx.sparkle();
    dog.mode = "idle";
    this.particles.burst(dog.x, dog.top + 40, 18, {
      colors: ["#2dd4bf", "#ffffff", "#fde047"],
      speed: 170,
      life: 0.75,
      size: 6,
      shape: "star",
    });
    this.happy = true;
    await this.say("carmen", "ch5_check");
    this.happy = false;
    dog.lift = 0;
    dog.tilt = 0;

    await this.say("hero", "ch5_manual");
    this.emote(carmen, "idea", 1.6);
    audio.sfx.chime();
    await this.say("carmen", "ch5_server");

    // Transition to the clinic laptop
    void d.tween(stage.cam, { x: 860, y: 455, zoom: stage.cam.zoom * 2.2 }, 1.0, ease.inCubic);
    audio.sfx.whoosh();
    await d.wait(0.45);
    await d.tween(this.fx, { fade: 1 }, 0.45, ease.in);
  }

  private async atTheDesk() {
    const d = this.director;
    const { stage, ui } = this;
    this.view = "desk";
    ui.view("desk");
    ui.bars(false);
    ui.caption(false);
    ui.card(false);
    ui.saveDeskCheckpoint();

    Object.assign(this.hero, { dim: 0, squash: 1, tilt: 0, stride: 0, lift: 0, facing: 1, mode: "idle", visible: true });
    Object.assign(this.carmen, { dim: 0, squash: 1, tilt: 0, stride: 0, lift: 0, facing: -1, mode: "idle", visible: true });
    Object.assign(this.dog, { dim: 0, squash: 1, tilt: 0, lift: 0, facing: -1, visible: true, mode: "idle", stride: 0 });
    this.miaDesk?.reset("idle");
    this.aggy.mode = "idle";
    this.desk = { hero: 0, carmen: 0, dog: 0 };
    Object.assign(stage.cam, { x: 836, y: 450, zoom: 1.25 });

    this.fx.fade = 1;
    void d.tween(this.fx, { fade: 0 }, 0.75, ease.out);
    await d.wait(0.25);

    ui.laptop(true);
    audio.sfx.whoosh();
    void d.tween(this.desk, { hero: 1, carmen: 1 }, 0.75, ease.outCubic);
    await d.wait(0.4);
    void d.tween(this.desk, { dog: 1 }, 0.55, ease.outBack);

    const { vw, vh } = this.stage;
    Object.assign(this.flight, {
      visible: true,
      x: vw * this.flight.anchor.x,
      y: vh * this.flight.anchor.y,
      scale: 0.1,
      spin: 0,
    });
    audio.sfx.sparkle();
    await d.tween(this.flight, { scale: 1 }, 0.5, ease.outBack);

    // Step 1: Slash menu -> /mcp
    ui.phase("slash");
    const slashDone = this.waitForStep("slash");
    await Promise.race([this.say("aggy", "ch5_open_mcp", true), slashDone]);
    await slashDone;
    audio.stopVoice();
    this.aggy.talking = false;
    this.ui.line(null);
    d.run(() => this.cheer());

    // Step 2: MCP Inspector -> connect valencia-vet-mcp & run both tools
    ui.phase("inspector");
    const inspectorDone = this.waitForStep("inspector");
    await Promise.race([this.say("aggy", "ch5_connect_tools", true), inspectorDone]);
    await inspectorDone;
    audio.stopVoice();
    this.aggy.talking = false;
    this.ui.line(null);
    d.run(() => this.cheer());

    // Step 3: Plain-English prompt to wire Vet Passport badges into Paws
    ui.phase("off");
    await this.say("hero", "ch5_prompt_intro");
    ui.phase("prompt");
    const promptDone = this.waitForStep("prompt");
    await Promise.race([this.say("aggy", "ch5_wire_prompt", true), promptDone]);
    await promptDone;
    audio.stopVoice();
    this.aggy.talking = false;
    this.ui.line(null);

    // Celebration + live Vet Passport preview
    ui.phase("done");
    this.working = false;
    this.flight.anchor = { x: 0.935, y: 0.18 };
    audio.sfx.fanfare();
    this.confetti();
    d.run(() => this.cheer());
    ui.preview(true);
    audio.sfx.whoosh();
    this.happy = true;
    this.dog.grin = 0.55;
    audio.sfx.happyBark();
    this.emote(this.dog, "heart", 2.0);
    await d.wait(0.45);

    await this.say("carmen", "ch5_proud");
    await this.say("hero", "ch5_celebrate");
    await this.say("aggy", "ch5_next");
    await d.wait(0.35);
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

  private async say(who: Ch5Speaker, id: string, sticky = false) {
    audio.stopVoice();
    const lang = i18n.getSpeechLang();
    const text = lookupCh5Line(who, id, lang);
    const { name, color } = speakerLabel(who, this.heroName, lang);
    const actor = who === "hero" ? this.hero : who === "carmen" ? this.carmen : this.aggy;

    this.ui.line({
      speaker: name,
      color,
      text,
      sticky,
      scriptRef: { who, id },
    });

    const turn = ++this.turn;
    const hush = () => {
      if (this.turn === turn) actor.talking = false;
    };
    this.hero.talking = this.carmen.talking = this.aggy.talking = false;
    actor.talking = true;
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

  private emote(actor: Actor, kind: EmoteKind, life: number) {
    this.emotes.push({ kind, actor, age: 0, life });
  }

  private async cheer() {
    const { flight } = this;
    this.aggy.mode = "excited";
    this.particles.burst(flight.x, flight.y, 26, {
      colors: ["#2dd4bf", ...RAINBOW],
      speed: this.stage.vh * 0.42,
      life: 0.72,
      size: 6,
      shape: "star",
    });
    await this.director.tween(flight, { spin: TAU }, 0.55, ease.inOut);
    flight.spin = 0;
    this.aggy.mode = "idle";
  }

  private confetti() {
    const { vw, vh } = this.stage;
    for (let i = 0; i < 5; i++) {
      this.particles.burst(vw * (0.15 + i * 0.175), -10, 30, {
        colors: ["#14b8a6", "#2dd4bf", ...RAINBOW, "#ffffff"],
        speed: vh * 0.68,
        life: 2.3,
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
    const { hero, carmen, dog, aggy, stage } = this;
    const { time } = stage;
    hero.update(dt);
    carmen.update(dt);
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
      restMode: "idle",
      typing: isDeskTerminalTyping(),
      busy: this.working,
    });
    if (this.happy) {
      if (this.view === "desk") dog.mode = "happy";
      const bounce = this.view === "desk" ? stage.vh * 0.025 : 13;
      dog.lift = Math.abs(Math.sin(time * 8.5)) * bounce;
      dog.tilt = Math.sin(time * 17) * 0.04;
    }
  }

  private drawEmotes(ctx: CanvasRenderingContext2D, unit: number, desk = false) {
    for (const { kind, actor, age } of this.emotes) {
      if (!actor.visible) continue;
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
    ctx.drawImage(this.bgClinic, 0, 0);
    glow(ctx, 840, 210, 420, "rgba(45, 212, 191, 0.14)");
    glow(ctx, 1180, 390, 280, "rgba(255, 240, 200, 0.14)");
    this.carmen.draw(ctx, time);
    this.hero.draw(ctx, time);
    this.dog.draw(ctx, time);
    this.particles.draw(ctx);
    this.drawEmotes(ctx, 5);
    stage.useScreen(ctx);
    vignette(ctx, stage.vw, stage.vh, 0.42);
  }

  private drawDesk(dt: number) {
    const { stage, hero, carmen, dog, aggy, flight } = this;
    const { vw, vh, time } = stage;
    const back = stage.back;
    stage.useWorld(back);
    back.imageSmoothingEnabled = true;
    back.drawImage(this.bgClinic, 0, 0);

    const ctx = stage.front;
    stage.useScreen(ctx);
    const wide = vw >= 900 && vw > vh * 1.15;

    const rect = this.ui.screenRect();
    const pRect = this.ui.previewRect();
    const deckPad = wide && rect ? vw * 0.022 + 14 : 0;
    const laptopLeft = rect ? rect.left - deckPad : vw * 0.21;
    const laptopRight = rect ? rect.right + deckPad : 0;
    const leftBound = wide ? Math.min(laptopLeft, pRect?.left ?? laptopLeft) : 0;
    const rightBound = wide ? Math.max(laptopRight, pRect?.right ?? 0) : 0;
    const rightGutter = wide && rightBound > 0 ? Math.max(0, vw - rightBound - 12) : vw * 0.22;

    // Hero stands strictly inside the left gutter (never overlaps terminal, deck, or preview)
    hero.visible = wide && leftBound >= 130;
    if (hero.visible) {
      hero.height = Math.min(vh * 0.96, leftBound * 2.1);
      hero.x =
        inLeftGutter(hero, clamp(leftBound * 0.48, hero.width * 0.36, leftBound - hero.width * 0.5 - 6), leftBound - 6) -
        (1 - this.desk.hero) * vw * 0.3;
      hero.y = vh * 1.12;
      hero.shadow = 0;
      hero.draw(ctx, time);
    }

    // Dr. Carmen stands neatly in the right gutter when wide enough, strictly to the right of terminal & preview
    carmen.visible = wide && rightGutter >= 140;
    if (carmen.visible) {
      carmen.height = Math.min(vh * 0.76, rightGutter * 1.8);
      const minCarmenX = rightBound + 10 + carmen.width * 0.5;
      carmen.x =
        inRightGutter(
          carmen,
          clamp(Math.max(minCarmenX, vw - rightGutter * 0.44), minCarmenX, vw - carmen.width * 0.38),
          rightBound + 10,
          vw,
        ) +
        (1 - this.desk.carmen) * vw * 0.3;
      carmen.y = vh * 1.06;
      carmen.shadow = 0;
      carmen.draw(ctx, time);
    }

    // Portrait tablets: no gutters beside the laptop, so the speaker stands big in the band under it,
    // with the subtitle wrapping beside them (deskPocket.drawPortraitSpeaker).
    drawPortraitSpeaker(stage, ctx, time, dt, wide, hero, [carmen], -(1 - this.desk.hero) * vw * 0.5);
    // Mia stays tucked cleanly at bottom-right (or below preview on mobile), never colliding with terminal or preview
    const belowPreviewH = !wide && pRect ? Math.max(vh * 0.1, vh - pRect.bottom - 12) : vh * 0.18;
    const maxDogH = wide ? Math.min(vh * 0.26, Math.max(vh * 0.14, rightGutter * 0.72)) : Math.min(vh * 0.18, belowPreviewH);
    dog.height = maxDogH;
    const phoneColumn = wide ? null : landscapeColumn(vw, vh, rect?.right);
    if (phoneColumn) dog.height = Math.max(dog.height, columnDogHeight(phoneColumn));
    const minDogX = wide && rightBound > 0 ? rightBound + 10 + dog.width * 0.5 : vw * 0.84;
    const maxDogX = vw - dog.width * 0.5 - 6;
    dog.visible = !wide || rightGutter >= dog.width * 0.85;
    if (dog.visible) {
      dog.x = inRightGutter(
        dog,
        wide ? Math.max(minDogX, Math.min(maxDogX, vw - rightGutter * 0.45)) : maxDogX,
        wide ? rightBound + 10 : (phoneColumn?.left ?? 0),
        vw,
      );
      dog.y = vh * 1.0 + (1 - this.desk.dog) * vh * 0.5;
      dog.shadow = 0;
      dog.draw(ctx, time);
    }
    clearDialogueForDog(stage, wide, dog);
    // Short landscape: the hero stands waist-up in the free column, under Aggy and left of the dog.
    if (phoneColumn) drawColumnHero(stage, ctx, time, hero, phoneColumn, dog, this.desk.hero);

    // Agy floats smoothly above the right margin or beside the preview without colliding on desktop or mobile
    if (flight.visible) {
      const before = { x: flight.x, y: flight.y };
      const topBand = Math.min(rect?.top ?? vh, pRect?.top ?? vh);
      const phoneSpot = wide
        ? null
        : phoneAggySpot(vw, vh, topBand, 0.12, phoneColumn, phoneColumn && dog.visible !== false ? dog.drawnHeight : 0);
      const size = wide
        ? fitAggyGutter(vh * 0.18, rightBound, vw) * flight.scale
        : (phoneSpot?.size ?? 0) * flight.scale;
      if (wide || size >= MIN_PHONE_AGGY) {
        const half = size * (Math.abs(flight.spin) > 0.01 ? 0.68 : 0.56);
        const baseHalf = size * 0.56;
        let targetX: number;
        let targetY: number;
        if (!wide) {
          targetX = phoneSpot?.x ?? half + 10;
          targetY = phoneSpot?.y ?? half + 4;
        } else if (!this.working && pRect) {
          targetX = clamp(Math.max(pRect.right + baseHalf + 10, vw - baseHalf - 16), baseHalf + 8, vw - baseHalf - 8);
          targetY = clamp(pRect.top + half + 4, Math.max(half + 12, 74), vh * 0.3);
        } else {
          targetX = clamp(Math.max(rightBound + half + 10, vw * flight.anchor.x), half + 8, vw - half - 8);
          targetY = clamp(vh * flight.anchor.y, Math.max(half + 12, 74), vh * 0.38);
        }
        // Never on the HUD, the laptop, the preview or anyone's face (short landscape is tight).
        let fit = 1;
        if (wide) ({ x: targetX, y: targetY, scale: fit } = clearAggySpot(targetX, targetY, half, vw, vh, [hero, carmen, dog]));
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
        aggy.tilt = clamp(vx / (vh * 4), -0.45, 0.45) + flight.spin;
        glow(ctx, flight.x, flight.y, size * 1.25, "rgba(45, 212, 191, 0.34)");
        aggy.draw(ctx, time);
      }
    }

    drawOutsideUi(stage, ctx, () => this.particles.draw(ctx));
    this.drawEmotes(ctx, Math.max(3, vh / 190), true);
  }
}
