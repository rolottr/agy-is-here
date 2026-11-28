import { Actor } from "../engine/actor";
import { HEROES, loadImage, loadSprite, type HeroName } from "../engine/assets";
import { audio } from "../engine/audio";
import { Director, TAU, approach, clamp, ease, type Gate } from "../engine/core";
import { Particles, RAINBOW, Trail, drawEmote, drawStars, drawWater, glow, makeStars, vignette, type EmoteKind } from "../engine/fx";
import { i18n } from "../engine/i18n";
import { clearProgress, saveProgress, type DeskCheckpoint } from "../engine/progress";
import { buildQuay, drawFirstAidKit, drawLamp } from "../engine/props";
import { Stage } from "../engine/stage";
import { clampToSafe, deskEmoteSpot, drawColumnHero, drawOutsideUi, fitAggyGutter, inLeftGutter, inRightGutter, landscapeColumn, phoneAggySpot, safeBox, uncutFraming, visibleRect } from "../chapters/deskPocket";
import { MiaDeskAnimator, isDeskTerminalTyping } from "../shared/miaDeskBehavior";
import scriptData from "../script/lines.json";

export type ChapterStart = "paseo" | "home" | "desk";
export type TermStep = "off" | "shell" | "trust" | "idle" | "mode" | "prompt" | "thinking" | "plan" | "refine" | "building" | "done";
export type TermEvent = "launched" | "trusted" | "plan" | "prompt" | "oops" | "keep-planning" | "refined" | "approved" | "built";
export type CaptionKey = "paseo" | "home" | null;
export type HintKey = "folder" | "trust" | "plan" | "prompt" | "review" | "refine" | "approve" | null;
export type HotspotId = "paw" | "tag";

/** Minimum vertical distance between the two hotspot rings, in CSS px (ring 44px, pulses to 55px). */
const SPOT_MIN_GAP = 56;
/** Room a ring keeps from the bottom edge, in CSS px (half its pulsed size, plus a margin). */
const SPOT_EDGE_ROOM = 32;

export interface Line {
  speaker: string;
  color: string;
  text: string;
  /** Stays up while the player acts, instead of waiting for a click to continue. */
  sticky: boolean;
  /** Semantic script key so sticky subtitles can refresh cleanly once speechLang switches on a pause. */
  lineKey?: { who: "hero" | "aggy"; id: string };
}

/** Everything the scene asks of the DOM layer above the canvases. */
export interface ChapterUI {
  line(line: Line | null): void;
  caption(key: CaptionKey): void;
  card(on: boolean): void;
  bars(on: boolean): void;
  hotspots(list: HotspotId[]): void;
  placeHotspot(id: HotspotId, x: number, y: number): void;
  view(view: "world" | "desk"): void;
  laptop(open: boolean): void;
  term(step: TermStep): void;
  refined(on: boolean): void;
  hint(key: HintKey): void;
  preview(on: boolean): void;
  complete(): void;
  screenRect(): DOMRect | null;
  previewRect(): DOMRect | null;
}

type HeroLine = keyof (typeof scriptData)["en"]["hero"];
type AggyLine = keyof (typeof scriptData)["en"]["aggy"];
interface Point {
  x: number;
  y: number;
}

const QUAY_TOP = 716;
const GROUND = 842;
const FLOOR = 826;
const AGGY_COLOR = "#fbbf24";

function spline(points: Point[], u: number): Point {
  const n = points.length - 1;
  const f = clamp(u, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(f));
  const t = f - i;
  const [p0, p1, p2, p3] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(n, i + 2)]];
  const at = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  return { x: at(p0.x, p1.x, p2.x, p3.x), y: at(p0.y, p1.y, p2.y, p3.y) };
}

export class ChapterScene {
  private stage: Stage;
  private director = new Director();
  private ready = false;
  private view: ChapterStart = "paseo";
  private bgNight!: HTMLImageElement;
  private bgStudio!: HTMLImageElement;
  private quay!: HTMLCanvasElement;
  private hero!: Actor;
  private dog!: Actor;
  private aggy!: Actor;
  private miaDesk!: MiaDeskAnimator;
  private particles = new Particles();
  private stars = makeStars(80, 5);
  private glints = makeStars(40, 9);
  private trail = new Trail(0.55, 6);
  private emotes: { kind: EmoteKind; actor: Actor; age: number; life: number }[] = [];
  private fx = { fade: 1, flash: 0, kit: 0 };
  private lastStep = 0;
  private turn = 0;
  private paused = false;

  /* dog business */
  private dogRun: { rate: number; limp: boolean; phase: number; index: number } | null = null;
  private trembling = false;
  private hurt = false;
  private happy = false;
  private carrying = false;

  /* desk scene */
  private desk = { hero: 0, dog: 0 };
  private flight = {
    visible: false,
    x: 0,
    y: 0,
    scale: 1,
    spin: 0,
    u: 0,
    path: null as Point[] | null,
    anchor: { x: 0.885, y: 0.2 },
  };
  private working = false;

  /* waiting on player */
  private advanceGate: Gate<void> | null = null;
  private hotspotGate: Gate<HotspotId> | null = null;
  private activeSpots: HotspotId[] = [];
  private termGates = new Map<TermEvent, Gate<string>>();
  private termFired = new Map<TermEvent, string>();

  constructor(
    back: HTMLCanvasElement,
    front: HTMLCanvasElement,
    private heroName: HeroName,
    private ui: ChapterUI,
  ) {
    this.stage = new Stage(back, front, (_, dt, clockDt) => this.frame(dt, clockDt));
  }

  async load() {
    const [bgNight, bgStudio, hero, dog, aggy] = await Promise.all([
      loadImage("/game/bg-night.webp"),
      loadImage("/game/bg-studio.webp"),
      loadSprite(this.heroName),
      loadSprite("dog"),
      loadSprite("aggy"),
    ]);
    this.bgNight = bgNight;
    this.bgStudio = bgStudio;
    this.quay = buildQuay();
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

  begin(start: ChapterStart, deskCheckpoint?: DeskCheckpoint, startRefined = false) {
    this.stage.start();
    this.play(start, deskCheckpoint, startRefined);
  }

  private play(start: ChapterStart, deskCheckpoint?: DeskCheckpoint, startRefined = false) {
    this.director.run(async () => {
      if (start === "paseo") await this.paseo();
      if (start !== "desk") await this.home();
      await this.atTheDesk(deskCheckpoint, startRefined);
    });
  }

  dispose() {
    this.director.cancel();
    this.stage.stop();
    audio.stopVoice();
  }

  skip() {
    if (!this.ready) return;
    this.director.cancel();
    this.director = new Director();
    audio.stopVoice();
    this.dogRun = null;
    this.trembling = this.hurt = this.happy = this.carrying = false;
    this.fx.kit = 0;
    this.emotes = [];
    this.particles.items = [];
    this.activeSpots = [];
    this.hero.talking = false;
    this.hero.mode = "idle";
    this.hero.busy = 0;
    this.miaDesk?.reset("bandaged");
    this.ui.line(null);
    this.ui.card(false);
    this.ui.caption(null);
    this.ui.hotspots([]);
    this.play("desk");
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) audio.pauseVoice();
    else audio.resumeVoice();
  }

  advance() {
    if (this.paused) return;
    this.advanceGate?.open();
  }

  pickHotspot(id: HotspotId) {
    this.hotspotGate?.open(id);
  }

  petDogAt(clientX: number, clientY: number): boolean {
    if (this.view !== "desk" || !this.dog.visible || this.desk.dog < 0.8) return false;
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

  termEvent(event: TermEvent, payload = "") {
    if (event === "oops") {
      if (this.hero.visible) this.emote(this.hero, "alert", 1.2);
      this.miaDesk?.onOops();
      this.director.run(() => this.say("hero", "oops", true));
      return;
    }
    if (event !== "keep-planning") {
      this.miaDesk?.onStepSuccess();
    }
    const gate = this.termGates.get(event);
    if (gate) {
      this.termGates.delete(event);
      gate.open(payload);
    } else {
      this.termFired.set(event, payload);
    }
  }

  private term(event: TermEvent): Promise<string> {
    const fired = this.termFired.get(event);
    if (fired !== undefined) {
      this.termFired.delete(event);
      return Promise.resolve(fired);
    }
    const gate = this.director.gate<string>();
    this.termGates.set(event, gate);
    return gate.promise;
  }

  private dogBark(happy = false) {
    this.dog.grin = happy ? 0.56 : 0.36;
    if (happy) audio.sfx.happyBark();
    else audio.sfx.bark();
  }

  /* ============================================================== scripts */

  private async paseo() {
    const d = this.director;
    const { hero, dog, stage, ui } = this;
    this.view = "paseo";
    saveProgress({ screen: "chapter", hero: this.heroName, scene: "paseo" });
    ui.view("world");
    ui.bars(true);
    Object.assign(hero, { height: 540, x: -170, y: GROUND, facing: 1, dim: 0.1, squash: 1, tilt: 0, mode: "idle", stride: 0, busy: 0 });
    Object.assign(dog, { height: 174, x: 1920, y: GROUND + 4, facing: -1, dim: 0.06, visible: true, mode: "walk", stride: 0, lift: 0, tilt: 0, squash: 1 });
    this.carrying = false;
    this.fx.kit = 0;
    Object.assign(stage.cam, this.shot(0, 0, 1672, 941));
    this.fx.fade = 1;

    ui.card(true);
    await d.wait(0.4);
    void d.tween(this.fx, { fade: 0 }, 1.6, ease.out);
    void d.tween(stage.cam, this.shot(100, 140, 1520, 941), 6.2, ease.inOut);
    await d.wait(3.2);
    ui.card(false);
    ui.caption("paseo");

    // Walk in from the left with our sheet-aligned 4-frame stride cycle.
    void d.tween(stage.cam, this.shot(40, 215, 1240, 941), 4.2, ease.inOut);
    await this.walk(hero, 550, 200);
    await d.wait(0.25);
    this.emote(hero, "note", 1.6);
    await this.say("hero", "night");
    ui.caption(null);

    // Mia comes running/limping from the right.
    audio.sfx.whimper();
    await d.wait(0.45);
    this.emote(hero, "ask", 1.1);
    void d.tween(stage.cam, this.shot(420, 215, 1500, 941), 1.0, ease.inOut);
    await d.wait(0.65);

    this.dogBark(false);
    dog.mode = "walk";
    dog.stride = 1;
    dog.cadence = 4.6;
    this.dogRun = { rate: 4.6, limp: true, phase: 0, index: 0 };
    void d.tween(stage.cam, this.shot(240, 215, 1100, 941), 1.65, ease.inOut);
    await d.tween(dog, { x: 662 }, 1.65, ease.inOut);
    this.dogRun = null;
    dog.stride = 0;
    dog.tilt = 0;

    // Gentle bump into the hero's shins.
    stage.shake(10);
    audio.sfx.bonk();
    audio.sfx.yip();
    this.particles.burst(618, GROUND - 120, 14, { colors: ["#fde047", "#ffffff"], speed: 320, life: 0.6, size: 8, shape: "star" });
    this.emote(hero, "alert", 1.3);
    d.run(async () => {
      await d.tween(hero, { tilt: -0.14, x: 522 }, 0.14, ease.out);
      await d.tween(hero, { tilt: 0 }, 0.44, ease.outBack);
    });
    void d.tween(dog, { x: 752 }, 0.48, ease.out);
    await d.tween(dog, { lift: 64, tilt: 0.35 }, 0.2, ease.out);
    await d.tween(dog, { lift: 0, tilt: 0 }, 0.24, ease.in);
    dog.mode = "limp";
    await d.tween(dog, { squash: 0.84 }, 0.08, ease.out);
    void d.tween(dog, { squash: 1 }, 0.3, ease.outBack);
    audio.sfx.whimper();
    this.trembling = true;
    this.hurt = true;
    void d.tween(stage.cam, this.shot(310, 215, 990, 941), 1.0, ease.inOut);
    await this.say("hero", "whoa");

    // Step closer and kneel properly on one knee to check on her.
    await this.walk(hero, 590, 210);
    await d.tween(hero, { squash: 0.92 }, 0.12, ease.in);
    hero.mode = "kneel";
    hero.squash = 1.06;
    await d.tween(hero, { squash: 1 }, 0.24, ease.outBack);

    ui.bars(false);
    void d.tween(stage.cam, this.shot(340, 260, 1020, 941), 0.85, ease.inOut);
    const spots: HotspotId[] = ["paw", "tag"];
    const seen = new Set<HotspotId>();
    while (seen.size < spots.length) {
      const open = spots.filter((spot) => !seen.has(spot));
      this.activeSpots = open;
      ui.hotspots(open);
      this.hotspotGate = d.gate<HotspotId>();
      const id = await this.hotspotGate.promise;
      this.hotspotGate = null;
      this.activeSpots = [];
      ui.hotspots([]);
      seen.add(id);
      audio.sfx.pop();
      if (id === "paw") audio.sfx.whimper();
      await this.say("hero", id);
    }

    // No tag — hero naturally names her Mia right here!
    ui.bars(true);
    void d.tween(stage.cam, this.shot(310, 215, 990, 941), 0.8, ease.inOut);
    this.trembling = false;
    dog.mode = "idle";
    await this.say("hero", "home");

    this.dogBark(true);
    this.emote(dog, "heart", 1.6);
    this.particles.burst(dog.x, dog.top + 20, 14, {
      colors: ["#f43f5e", "#fde047", "#38bdf8"],
      speed: 170,
      life: 0.75,
      size: 6,
      shape: "heart",
    });
    await d.tween(dog, { lift: 28 }, 0.14, ease.out);
    await d.tween(dog, { lift: 0 }, 0.16, ease.in);

    // Scoop Mia gently into hero's arms and walk home!
    this.hurt = false;
    await d.tween(hero, { x: 642 }, 0.26, ease.inOut);
    audio.sfx.pop();
    dog.visible = false;
    this.carrying = true;
    hero.mode = "carry";
    hero.squash = 0.92;
    await d.tween(hero, { squash: 1 }, 0.26, ease.outBack);
    this.emote(hero, "heart", 1.5);
    audio.sfx.yip();
    await d.wait(0.55);

    void d.tween(stage.cam, this.shot(0, 215, 1150, 941), 3, ease.inOut);
    d.run(() => this.walk(hero, -260, 210, true));
    await d.wait(2.15);
    await d.tween(this.fx, { fade: 1 }, 0.9, ease.in);
  }

  private async home() {
    const d = this.director;
    const { hero, dog, stage, ui } = this;
    this.view = "home";
    saveProgress({ screen: "chapter", hero: this.heroName, scene: "home" });
    ui.view("world");
    ui.bars(true);
    this.carrying = true;
    this.fx.kit = 0;
    // Invalidate any lingering paseo walk-off tween before resetting hero at the door
    hero.walkId += 1;
    Object.assign(hero, { height: 505, x: -190, y: FLOOR, facing: 1, dim: 0, squash: 1, tilt: 0, stride: 0, phase: 0, mode: "carry", busy: 0 });
    Object.assign(dog, { height: 168, x: 1300, y: FLOOR - 6, facing: -1, dim: 0, visible: false, mode: "limp", lift: 0, tilt: 0, squash: 1, stride: 0 });
    Object.assign(stage.cam, this.shot(0, 110, 1480, 941));
    this.fx.fade = 1;
    ui.caption("home");

    void d.tween(this.fx, { fade: 0 }, 1.2, ease.out);
    void d.tween(stage.cam, this.shot(620, 235, 1672, 941), 4.8, ease.inOut);
    await this.walk(hero, 1100, 226, true);
    ui.caption(null);

    // Kneel down and gently place Mia on the warm rug.
    await d.tween(hero, { squash: 0.92 }, 0.14, ease.in);
    hero.mode = "kneel";
    this.carrying = false;
    dog.visible = true;
    dog.x = 1286;
    dog.y = FLOOR - 6;
    dog.facing = -1;
    dog.mode = "limp";
    audio.sfx.pop();
    hero.squash = 1.04;
    await d.tween(hero, { squash: 1 }, 0.24, ease.outBack);
    await d.wait(0.2);

    // Zoom in gently and place the bandage with animated wrapping & first-aid kit.
    void d.tween(stage.cam, this.shot(860, 340, 1520, 920), 0.9, ease.inOut);
    void d.tween(this.fx, { kit: 1 }, 0.35, ease.out);
    await d.tween(hero, { x: 1148 }, 0.3, ease.inOut);
    hero.mode = "bandage";
    hero.busy = 1;

    const paw = () => dog.point(0.36, 0.82);
    for (let pass = 0; pass < 3; pass++) {
      audio.sfx.wrap();
      const p = paw();
      this.particles.burst(p.x, p.y, 7, {
        colors: ["#ffffff", "#e0f2fe", "#bae6fd"],
        speed: 95,
        life: 0.55,
        size: 5,
        shape: "star",
      });
      await d.wait(0.42);
    }

    hero.busy = 0;
    audio.sfx.sparkle();
    const pEnd = paw();
    this.particles.burst(pEnd.x, pEnd.y, 22, {
      colors: ["#ffffff", "#38bdf8", "#fde047", "#fb7185"],
      speed: 190,
      life: 0.85,
      size: 6,
      shape: "star",
    });
    dog.mode = "bandaged";
    await d.wait(0.45);

    void d.tween(stage.cam, this.shot(620, 235, 1672, 941), 0.9, ease.inOut);
    await d.tween(hero, { squash: 0.93 }, 0.12, ease.in);
    hero.mode = "idle";
    hero.squash = 1.05;
    await d.tween(hero, { squash: 1, x: 1110 }, 0.32, ease.outBack);

    this.happy = true;
    this.emote(dog, "heart", 1.9);
    this.dogBark(true);
    await this.say("hero", "bandage");
    this.happy = false;
    dog.lift = 0;
    dog.tilt = 0;

    // Quick believable phone call to the shelter (~1.2s) right before delivering the bad news.
    hero.facing = -1;
    hero.mode = "phone";
    hero.squash = 0.96;
    void d.tween(hero, { squash: 1 }, 0.16, ease.outBack);
    audio.sfx.phoneCall();
    this.emote(hero, "phone", 1.12);
    await d.wait(0.5);
    await d.tween(hero, { tilt: -0.04 }, 0.24, ease.inOut);
    await d.tween(hero, { tilt: 0 }, 0.26, ease.inOut);
    audio.sfx.phoneHangup();
    hero.mode = "idle";
    hero.facing = 1;
    hero.squash = 0.97;
    await d.tween(hero, { squash: 1 }, 0.14, ease.outBack);
    await this.say("hero", "shelter");
    await this.say("hero", "forty");
    await d.wait(0.3);
    await this.say("hero", "somebody");
    await d.wait(0.42);
    this.emote(hero, "idea", 1.9);
    audio.sfx.chime();
    await d.tween(hero, { lift: 32 }, 0.16, ease.out);
    await d.tween(hero, { lift: 0 }, 0.18, ease.in);
    await this.say("hero", "me");

    // Walk over to the desk and zoom into the laptop screen.
    void d.tween(stage.cam, this.shot(150, 235, 1180, 941), 2.5, ease.inOut);
    await this.walk(hero, 700, 245);
    await d.wait(0.25);
    void d.tween(stage.cam, { x: 470, y: 445, zoom: stage.cam.zoom * 2.8 }, 1.15, ease.inCubic);
    audio.sfx.whoosh();
    await d.wait(0.6);
    await d.tween(this.fx, { fade: 1 }, 0.5, ease.in);
  }

  private async atTheDesk(resumeAt?: DeskCheckpoint, startRefined = false) {
    const d = this.director;
    const { stage, ui } = this;
    this.view = "desk";
    ui.view("desk");
    ui.bars(false);
    ui.caption(null);
    ui.refined(startRefined);
    this.carrying = false;
    this.fx.kit = 0;
    Object.assign(this.hero, { dim: 0, squash: 1, tilt: 0, stride: 0, lift: 0, facing: 1, mode: "idle", busy: 0 });
    Object.assign(this.dog, { dim: 0, squash: 1, tilt: 0, lift: 0, facing: -1, visible: true, mode: "bandaged", stride: 0, bandagedPaw: true });
    this.miaDesk?.reset("bandaged");
    this.aggy.mode = "idle";
    this.desk = { hero: 0, dog: 0 };
    this.flight.visible = false;
    Object.assign(stage.cam, { x: 800, y: 430, zoom: 1.35 });
    this.fx.fade = 1;
    void d.tween(this.fx, { fade: 0 }, 0.9, ease.out);
    await d.wait(0.3);

    ui.laptop(true);
    audio.sfx.whoosh();
    void d.tween(this.desk, { hero: 1 }, 0.8, ease.outCubic);
    await d.wait(0.5);
    void d.tween(this.desk, { dog: 1 }, 0.6, ease.outBack);
    await d.wait(0.5);
    this.dogBark(false);
    await d.wait(0.35);

    const placeAgyBesideLaptop = () => {
      const { vw, vh } = this.stage;
      Object.assign(this.flight, {
        visible: true,
        x: vw * this.flight.anchor.x,
        y: vh * this.flight.anchor.y,
        scale: 1,
        path: null,
      });
    };

    if (!resumeAt || resumeAt === "shell") {
      saveProgress({ screen: "chapter", hero: this.heroName, scene: "desk", deskCheckpoint: "shell" });
      audio.sfx.chime();
      ui.term("shell");
      await this.teach("hero", "folder", "folder", "launched");

      ui.term("trust");
      await d.wait(0.4);
      await this.teach("hero", "trust", "trust", "trusted");
      audio.stopVoice();
      this.hero.talking = false;
      ui.line(null);
      ui.term("idle");
      await this.aggyArrives();
      await this.say("hero", "hatch");
      await this.say("aggy", "hola");
      await this.say("aggy", "words");
    } else {
      placeAgyBesideLaptop();
    }

    if (!resumeAt || resumeAt === "shell" || resumeAt === "mode") {
      saveProgress({ screen: "chapter", hero: this.heroName, scene: "desk", deskCheckpoint: "mode" });
      ui.term("mode");
      await this.teach("aggy", "plan", "plan", "plan");
      ui.term("idle");
      audio.sfx.chime();
      d.run(() => this.cheer());
    }

    if (!resumeAt || resumeAt === "shell" || resumeAt === "mode" || resumeAt === "prompt") {
      saveProgress({ screen: "chapter", hero: this.heroName, scene: "desk", deskCheckpoint: "prompt" });
      if (resumeAt !== "prompt") await this.say("hero", "idea");
      ui.term("prompt");
      await this.teach("aggy", "now", "prompt", "prompt");
      ui.term("thinking");
      await this.say("aggy", "think");
      await d.wait(0.85);
    }

    // Lesson three: Plan review — player can Approve OR Keep Planning to refine!
    saveProgress({ screen: "chapter", hero: this.heroName, scene: "desk", deskCheckpoint: "plan", refined: startRefined });
    ui.term("plan");
    audio.sfx.pop();
    this.ui.hint(startRefined ? "approve" : "review");
    const reviewDecision = Promise.race([
      this.term("approved").then(() => "approved" as const),
      this.term("keep-planning").then(() => "keep-planning" as const),
    ]);
    await Promise.race([this.say("aggy", startRefined ? "refine" : "review", true), reviewDecision]);
    const decision = await reviewDecision;
    this.ui.hint(null);

    if (decision === "keep-planning" && !startRefined) {
      audio.stopVoice();
      this.aggy.talking = false;
      ui.line(null);
      ui.term("refine");
      this.ui.hint("refine");
      await this.term("refined");
      this.ui.hint(null);

      ui.term("thinking");
      audio.sfx.chime();
      await d.wait(1.0);
      ui.refined(true);
      saveProgress({ screen: "chapter", hero: this.heroName, scene: "desk", deskCheckpoint: "plan", refined: true });
      ui.term("plan");
      audio.sfx.pop();
      d.run(() => this.cheer());
      await this.teach("aggy", "refine", "approve", "approved");
    }

    // Build!
    ui.term("building");
    this.working = true;
    this.aggy.mode = "excited";
    d.run(() => this.zipAround());
    await this.say("aggy", "go");
    // Playful tinkering / thinking-hard onomatopoeia while Agy finishes coding the files
    const buildDone = this.term("built");
    const buildLang = i18n.getSpeechLang();
    const buildText = i18n.script(buildLang).aggy.build;
    const buildTurn = ++this.turn;
    this.ui.line({ speaker: "AGY", color: AGGY_COLOR, text: buildText, sticky: true, lineKey: { who: "aggy", id: "build" } });
    this.aggy.talking = true;
    const buildSpoken = audio.speakLine("aggy", "build", buildText, buildLang).then(() => {
      if (this.turn === buildTurn) this.aggy.talking = false;
    });
    await Promise.all([buildDone, Promise.race([buildSpoken, d.wait(5.4)])]);
    await d.wait(0);
    audio.stopVoice();
    this.aggy.talking = false;
    this.ui.line(null);
    this.working = false;
    this.aggy.mode = "idle";
    this.flight.anchor = { x: 0.935, y: 0.22 };

    // Paws / Huellas is live — celebrate with confetti & Agy's "Yujuuu!" cheer!
    ui.term("done");
    audio.sfx.fanfare();
    this.confetti();
    d.run(() => this.cheer());
    const yujuLang = i18n.getSpeechLang();
    const yujuText = i18n.script(yujuLang).aggy.yuju;
    const yujuTurn = ++this.turn;
    this.ui.line({ speaker: "AGY", color: AGGY_COLOR, text: yujuText, sticky: true, lineKey: { who: "aggy", id: "yuju" } });
    this.aggy.talking = true;
    await audio.speakLine("aggy", "yuju", yujuText, yujuLang);
    await d.wait(0);
    if (this.turn === yujuTurn) this.aggy.talking = false;
    this.ui.line(null);
    ui.preview(true);
    audio.sfx.whoosh();
    await this.say("aggy", "done");
    this.happy = true;
    this.dogBark(true);
    this.emote(this.dog, "heart", 2.2);
    await this.say("hero", "built");
    await this.say("aggy", "trick");
    await this.say("hero", "famous");
    this.dogBark(true);
    this.emote(this.dog, "paw", 2);
    await this.say("aggy", "next");
    await d.wait(0.4);
    audio.sfx.fanfare();
    this.confetti();
    clearProgress();
    ui.complete();
  }

  /* ============================================================== staging */

  private async teach(who: "hero" | "aggy", id: HeroLine | AggyLine, hint: HintKey, event: TermEvent) {
    const done = this.term(event);
    this.ui.hint(hint);
    await Promise.race([this.say(who, id, true), done]);
    await done;
    this.ui.hint(null);
  }

  private async say(who: "hero" | "aggy", id: HeroLine | AggyLine, sticky = false) {
    // End any previous voice first so a pending language switch commits right on time
    audio.stopVoice();
    const lang = i18n.getSpeechLang();
    const isHero = who === "hero";
    const lines = i18n.script(lang);
    const text = isHero ? lines.hero[id as HeroLine] : lines.aggy[id as AggyLine];
    const actor = isHero ? this.hero : this.aggy;
    this.ui.line({
      speaker: isHero ? HEROES[this.heroName].name : "AGY",
      color: isHero ? HEROES[this.heroName].color : AGGY_COLOR,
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
    const gate = this.director.gate<void>();
    if (!sticky) this.advanceGate = gate;
    const speakerId = isHero ? this.heroName : "aggy";
    const spoken = audio.speakLine(speakerId, id, text, lang).then(hush);
    try {
      // Sticky lines never prematurely mute on background click — mouth keeps syncing until the clip ends!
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

  private async walk(actor: Actor, toX: number, speed: number, carrying = false) {
    const d = this.director;
    const id = ++actor.walkId;
    actor.facing = toX > actor.x ? 1 : -1;
    actor.mode = carrying ? "carry" : "walk";
    actor.phase = 0;
    actor.cadence = Math.max(2.6, speed / 72);
    void d.tween(actor, { stride: 1 }, 0.14, ease.out);
    await d.tween(actor, { x: toX }, Math.abs(toX - actor.x) / speed, ease.glide);
    // If a newer scene/walk superseded this walk, never touch stride or mode!
    if (actor.walkId !== id) return;
    actor.stride = 0;
    actor.mode = carrying ? "carry" : "idle";
  }

  private emote(actor: Actor, kind: EmoteKind, life: number) {
    this.emotes.push({ kind, actor, age: 0, life });
  }

  /**
   * stage.framing() for the walk and home scenes. On short landscape screens the camera rises a
   * little (never past the floor line) so the HUD row sits on the sky, not on the hero's face.
   */
  private shot(x0: number, y0: number, x1: number, y1: number) {
    const { stage } = this;
    const cam = stage.framing(x0, y0, x1, y1);
    if (stage.vw <= stage.vh) return this.portraitShot(cam, x0, y0, x1, y1);
    if (stage.vh >= 500) return cam;
    const scale = stage.cover * cam.zoom;
    const roomBelow = cam.y + stage.vh / (2 * scale) - (GROUND + 30);
    return { ...cam, y: cam.y - clamp(44 / scale, 0, Math.max(0, roomBelow)) };
  }

  /**
   * Portrait screens (tablets above all): fitting the shot's width leaves the whole painted height
   * on screen, half of it empty sky over small characters. The camera fits the shot's height
   * instead, cropping its sides by up to ~30%, and slides so neither the hero nor Mia is cut by
   * an edge. Phones are already narrower than any shot, so their framing does not change.
   */
  private portraitShot(cam: { x: number; y: number; zoom: number }, x0: number, y0: number, x1: number, y1: number) {
    const { stage } = this;
    const widthFit = stage.vw / ((x1 - x0) * stage.cover);
    const heightFit = stage.vh / ((y1 - y0) * stage.cover);
    const actors = [this.hero, this.dog, this.aggy].filter(
      (a) => a.visible && a.alpha > 0.3 && a.height > 0 && a.x > x0 - 200 && a.x < x1 + 200,
    );
    // Whoever already stands still in the shot sets how close the camera may come: all of them in view.
    const still = actors.filter((a) => a.stride < 0.1);
    let fit = widthFit * 1.4;
    let x = cam.x;
    if (still.length) {
      const left = Math.min(...still.map((a) => a.x - a.width * 0.5)) - 50;
      const right = Math.max(...still.map((a) => a.x + a.width * 0.5)) + 50;
      fit = Math.max(fit, stage.vw / ((right - left) * stage.cover));
      x = clamp((left + right) / 2, x0, x1);
    }
    const zoom = clamp(Math.min(heightFit, fit), cam.zoom, 3);
    // Phones: no closer, but slid so whoever stands still is not cut by an edge.
    if (zoom <= cam.zoom + 0.01) return still.length ? uncutFraming(stage, cam, still) : cam;
    return uncutFraming(stage, { ...cam, x, zoom }, actors);
  }

  /**
   * Portrait desk: Mia sits in the bottom-right corner, under the subtitle band. The subtitle
   * column stops short of her (see .game.view-desk .dialogue-inner in globals.css).
   */
  private clearDialogueForDog(px: number) {
    const host = this.stage.back.canvas.parentElement;
    if (!host) return;
    const next = `${Math.max(0, Math.round(px))}px`;
    if (host.style.getPropertyValue("--desk-dog-clear") !== next) host.style.setProperty("--desk-dog-clear", next);
  }

  /** The subtitle column starts after the hero when he stands in the portrait band (globals.css). */
  private clearDialogueForHero(px: number) {
    const host = this.stage.back.canvas.parentElement;
    if (!host) return;
    const next = `${Math.max(0, Math.round(px))}px`;
    if (host.style.getPropertyValue("--desk-hero-clear") !== next) host.style.setProperty("--desk-hero-clear", next);
  }

  /**
   * Portrait desk: the hero's spot in the band between the laptop (or the app preview) and the
   * bottom edge, left of Mia. Null where that band is too short or too narrow for him and a
   * readable subtitle beside him (phones).
   */
  private portraitHeroSlot(
    vw: number,
    vh: number,
    pRect: DOMRect | null,
  ): { x: number; feet: number; height: number; clear: number } | null {
    if (vh <= vw || typeof document === "undefined") return null;
    const laptop = document.querySelector(".game.view-desk .laptop")?.getBoundingClientRect();
    if (!laptop || laptop.height <= 0) return null;
    const top = Math.max(laptop.bottom, pRect && pRect.height > 0 ? pRect.bottom : 0) + 8;
    const band = vh - top;
    if (band < vh * 0.14) return null;
    // Waist up: the sprite is drawn about 1.8x the band so the head and shoulders fill it.
    const height = band * 1.8;
    const halfW = (height * this.hero.sprite.w) / Math.max(1, this.hero.sprite.h) * 0.36;
    const x = Math.max(halfW + vw * 0.02, vw * 0.04 + halfW * 0.9);
    const inner = document.querySelector(".game.view-desk .dialogue-inner")?.getBoundingClientRect();
    const innerLeft = inner && inner.width > 0 ? inner.left : vw * 0.05;
    const clear = x + halfW + 12 - innerLeft;
    // Room for the subtitle between the hero and Mia (bottom-right, about a quarter of the width).
    if (vw - (x + halfW) - vw * 0.27 < 300) return null;
    return { x, feet: top + height, height, clear };
  }

  /** Where Agy rests on phones (non-wide layouts), or null to use the default placement. */
  private phoneAgySlot(vw: number, vh: number, termRect: DOMRect | null): { x: number; y: number; size: number } | null {
    if (typeof document === "undefined") return null;
    const hud = document.querySelector(".hud-bar")?.getBoundingClientRect();
    if (vh > vw) {
      // Portrait: the strip above the laptop (its bezel and title bar included), left of the HUD
      // buttons, all of him inside it: smaller when the strip is short, or not drawn at all.
      const laptop = visibleRect(".game.view-desk .laptop");
      const preview = visibleRect(".preview");
      const topBand = Math.min(laptop?.top ?? termRect?.top ?? vh, preview?.top ?? vh);
      return phoneAggySpot(vw, vh, topBand, 0.13, null, 0);
    }
    // Short landscape: column right of the terminal, below the dialogue card, above the dog.
    if (!termRect) return null;
    const card = document.querySelector(".dialogue")?.getBoundingClientRect();
    const colLeft = termRect.right + 8;
    const colW = vw - colLeft - 8;
    if (colW < 56) return null;
    const top = Math.max(card && card.height > 0 ? card.bottom + 8 : vh * 0.45, hud ? hud.bottom + 8 : 0);
    const bottom = vh * 0.72;
    const size = clamp(Math.min(bottom - top, colW * 0.6), 0, vh * 0.24);
    if (size < 44) return null;
    return { x: Math.min(colLeft + size * 0.8, vw - size * 0.7), y: top + size / 2, size };
  }

  private async aggyArrives() {
    const d = this.director;
    const { stage, flight } = this;
    const { vw, vh } = stage;
    const rect = this.ui.screenRect();
    const from = rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : { x: vw / 2, y: vh * 0.4 };
    const rest = { x: vw * flight.anchor.x, y: vh * flight.anchor.y };
    audio.sfx.impact();
    audio.sfx.sparkle();
    audio.sfx.comet(1.4);
    stage.shake(13);
    this.fx.flash = 0.8;
    this.aggy.mode = "excited";
    void d.tween(this.fx, { flash: 0 }, 0.5, ease.out);
    this.particles.burst(from.x, from.y, 110, { colors: RAINBOW, speed: vh * 1.25, life: 1.2, size: 8, shape: "star", drag: 2 });
    this.particles.burst(from.x, from.y, 3, { colors: ["#ffffff", "#7dd3fc"], speed: 0, life: 0.8, size: vh * 0.04, shape: "ring" });
    Object.assign(flight, {
      visible: true,
      x: from.x,
      y: from.y,
      scale: 0.05,
      u: 0,
      path: [
        from,
        { x: vw * 0.5, y: vh * 0.14 },
        { x: vw * 0.15, y: vh * 0.26 },
        { x: vw * 0.3, y: vh * 0.7 },
        { x: vw * 0.64, y: vh * 0.62 },
        { x: vw * 0.78, y: vh * 0.4 },
        rest,
      ],
    });
    this.emote(this.hero, "alert", 1.4);
    this.emote(this.dog, "alert", 1.4);
    this.dogBark(false);
    void d.tween(flight, { scale: 1 }, 0.7, ease.outBack);
    await d.tween(flight, { u: 1 }, 2.7, ease.inOut);
    flight.path = null;
    this.aggy.mode = "idle";
    audio.sfx.sparkle();
    this.particles.burst(flight.x, flight.y, 34, { colors: RAINBOW, speed: vh * 0.5, life: 0.8, size: 6, shape: "star" });
    await d.wait(0.3);
  }

  private async cheer() {
    const { flight } = this;
    this.aggy.mode = "excited";
    this.particles.burst(flight.x, flight.y, 28, { colors: RAINBOW, speed: this.stage.vh * 0.45, life: 0.75, size: 6, shape: "star" });
    await this.director.tween(flight, { spin: TAU }, 0.55, ease.inOut);
    flight.spin = 0;
    this.aggy.mode = "idle";
  }

  private async zipAround() {
    const spots = [
      { x: 0.3, y: 0.16 },
      { x: 0.8, y: 0.58 },
      { x: 0.28, y: 0.6 },
      { x: 0.6, y: 0.1 },
      { x: 0.86, y: 0.3 },
      { x: 0.42, y: 0.68 },
    ];
    for (let i = 0; this.working; i++) {
      this.flight.anchor = spots[i % spots.length];
      audio.sfx.tick();
      await this.director.wait(0.55);
    }
  }

  private confetti() {
    const { vw, vh } = this.stage;
    for (let i = 0; i < 5; i++) {
      this.particles.burst(vw * (0.15 + i * 0.175), -10, 34, {
        colors: [...RAINBOW, "#ffffff", "#e879f9"],
        speed: vh * 0.7,
        life: 2.4,
        size: 8,
        gravity: vh * 0.9,
        drag: 0.6,
        angle: Math.PI / 2,
        spread: 1.1,
      });
    }
  }

  /* ================================================================ frame */

  private frame(dt: number, clockDt: number) {
    const { stage } = this;
    stage.clear(stage.back);
    stage.clear(stage.front);
    if (!this.ready) return;
    if (!this.paused) {
      // Cutscene timing follows the wall clock, so slow frames never stretch the scene.
      this.director.update(clockDt);
      this.animate(dt);
    }
    if (this.view === "paseo") this.drawPaseo();
    else if (this.view === "home") this.drawHome();
    else this.drawDesk(this.paused ? 0 : dt);

    const { back } = stage;
    back.setTransform(1, 0, 0, 1, 0, 0);
    if (this.fx.fade > 0.004) {
      back.fillStyle = `rgba(2,3,10,${this.fx.fade})`;
      back.fillRect(0, 0, back.canvas.width, back.canvas.height);
    }

    const placed = this.activeSpots.map((id) => {
      const p = id === "paw" ? this.dog.point(0.32, 0.84) : this.dog.point(0.54, 0.58);
      return { id, at: stage.toScreen(p.x, p.y) };
    });
    // On small screens the paw and the tag sit a few px apart: push the rings apart vertically
    // so neither the pulsing rings nor their labels overlap.
    if (placed.length === 2) {
      const [a, b] = placed;
      const gap = Math.abs(b.at.y - a.at.y);
      if (gap < SPOT_MIN_GAP) {
        const push = (SPOT_MIN_GAP - gap) / 2;
        const [upper, lower] = a.at.y <= b.at.y ? [a, b] : [b, a];
        upper.at = { x: upper.at.x, y: upper.at.y - push };
        lower.at = { x: lower.at.x, y: lower.at.y + push };
      }
    }
    // Short landscape screens: the paw sits on the bottom edge, so lift the rings (together, keeping
    // their gap) until the lowest one is fully on screen.
    const lowest = Math.max(...placed.map((spot) => spot.at.y));
    const lift = lowest - (stage.vh - SPOT_EDGE_ROOM);
    if (lift > 0) for (const spot of placed) spot.at = { x: spot.at.x, y: spot.at.y - lift };
    for (const { id, at } of placed) this.ui.placeHotspot(id, at.x, at.y);
  }

  private animate(dt: number) {
    const { hero, dog, stage } = this;
    const { time } = stage;
    hero.update(dt);
    dog.update(dt);
    this.aggy.update(dt);
    this.particles.update(dt);
    for (const emote of this.emotes) emote.age += dt;
    this.emotes = this.emotes.filter((emote) => emote.age < emote.life);

    const step = Math.floor(hero.phase / Math.PI);
    if (hero.stride > 0.45 && step !== this.lastStep) {
      this.lastStep = step;
      audio.sfx.step();
      if (this.view !== "desk") {
        this.particles.burst(hero.x - hero.facing * 20, hero.y, 2, {
          colors: ["#94a3b8", "#64748b"],
          speed: 38,
          life: 0.4,
          size: 5,
          angle: -Math.PI / 2,
          spread: 1,
        });
      }
    }

    const run = this.dogRun;
    if (run) {
      run.phase += dt * run.rate * Math.PI;
      const index = Math.floor(run.phase / Math.PI);
      const amp = run.limp && index % 2 ? 12 : 26;
      dog.lift = Math.abs(Math.sin(run.phase)) * amp;
      dog.tilt = Math.sin(run.phase * 2) * 0.055;
      if (index !== run.index) {
        run.index = index;
        audio.sfx.step();
        this.particles.burst(dog.x + 28, dog.y, 3, {
          colors: ["#94a3b8", "#cbd5e1"],
          speed: 65,
          life: 0.4,
          size: 5,
          angle: -0.6,
          spread: 0.7,
        });
      }
    }
    if (this.trembling) dog.tilt = Math.sin(time * 42) * 0.018;
    this.miaDesk.update(dt, {
      active:
        this.view === "desk" &&
        !this.happy &&
        !this.hurt &&
        !this.trembling &&
        !this.carrying &&
        !this.dogRun &&
        !this.dog.talking &&
        this.desk.dog > 0.75,
      restMode: "bandaged",
      typing: isDeskTerminalTyping(),
      busy: this.working,
    });
    if (this.happy) {
      if (this.view === "desk") dog.mode = "happy";
      const bounce = this.view === "desk" ? stage.vh * 0.028 : 14;
      dog.lift = Math.abs(Math.sin(time * 8.5)) * bounce;
      dog.tilt = Math.sin(time * 17) * 0.045;
    }
    if (this.hurt && Math.random() < dt * 2.4) {
      const paw = dog.point(0.32, 0.84);
      this.particles.emit({
        x: paw.x,
        y: paw.y,
        vx: (Math.random() - 0.5) * 60,
        vy: -70,
        life: 0.7,
        size: 5,
        color: "#f43f5e",
        shape: "star",
      });
    }

    dog.shadow = this.carrying ? 0 : 1;
  }

  private drawEmotes(ctx: CanvasRenderingContext2D, unit: number, desk = false) {
    for (const { kind, actor, age } of this.emotes) {
      if (desk && !actor.visible) continue;
      const x = actor.x + actor.facing * actor.width * 0.58;
      const y = actor.top + unit * 13;
      // At the desk the bubble keeps clear of the laptop, the preview, the HUD and the subtitle.
      const spot = desk ? deskEmoteSpot(this.stage, actor, x, y, unit) : { x, y };
      if (spot) drawEmote(ctx, kind, spot.x, spot.y, unit, age);
    }
  }

  private drawPaseo() {
    const { stage, bgNight } = this;
    const ctx = stage.back;
    const { time } = stage;
    stage.useWorld(ctx);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(bgNight, 0, 0);
    drawWater(ctx, bgNight, time, 0.705);
    drawStars(ctx, this.stars, time, 0, 0, 1672, 250, 2.2);
    drawStars(ctx, this.glints, time * 1.6, 0, 670, 1672, 60, 2, "#ecfeff");
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.quay, 0, QUAY_TOP, 1672, 228);
    drawLamp(ctx, 300, QUAY_TOP + 72, time);
    drawLamp(ctx, 1392, QUAY_TOP + 72, time);
    this.hero.draw(ctx, time);
    this.dog.draw(ctx, time);
    this.particles.draw(ctx);
    this.drawEmotes(ctx, 5);
    stage.useScreen(ctx);
    vignette(ctx, stage.vw, stage.vh, 0.55);
  }

  private drawHome() {
    const { stage } = this;
    const ctx = stage.back;
    const { time } = stage;
    stage.useWorld(ctx);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.bgStudio, 0, 0);
    const flicker = 0.9 + Math.sin(time * 9) * 0.05;
    glow(ctx, 345, 150, 300, "rgba(255, 190, 110, 0.2)");
    glow(ctx, 285, 330, 230, "rgba(255, 200, 120, 0.2)");
    glow(ctx, 480, 440, 250, "rgba(90, 200, 255, 0.2)", flicker);
    if (this.fx.kit > 0.01) {
      drawFirstAidKit(ctx, 1020, FLOOR + 12, this.fx.kit);
    }
    this.hero.draw(ctx, time);
    this.dog.draw(ctx, time);
    this.particles.draw(ctx);
    this.drawEmotes(ctx, 5);
    stage.useScreen(ctx);
    vignette(ctx, stage.vw, stage.vh, 0.5);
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

    // Portrait tablets: the hero stands big in the free band under the laptop, cropped at the
    // bottom edge like a fighting-game portrait, with the subtitle wrapping beside him.
    const heroSlot = wide ? null : this.portraitHeroSlot(vw, vh, pRect);
    hero.visible = wide || heroSlot !== null;
    // Fully on screen (and inside a left safe-area inset): the painted body, hair and arms included.
    let heroShift = 0;
    if (heroSlot) {
      hero.height = heroSlot.height;
      heroShift = Math.max(0, safeBox(vw, vh).left + 4 - hero.bodySpan.left - heroSlot.x);
      hero.x = heroSlot.x + heroShift - (1 - this.desk.hero) * vw * 0.5;
      hero.y = heroSlot.feet;
    } else {
      hero.height = vh * 1.02;
      hero.x = inLeftGutter(hero, vw * 0.108, Math.min(rect?.left ?? vw, pRect?.left ?? vw) - 6) - (1 - this.desk.hero) * vw * 0.32;
      hero.y = vh * 1.13;
    }
    hero.shadow = 0;
    hero.draw(ctx, time);
    this.clearDialogueForHero(heroSlot ? heroSlot.clear + heroShift : 0);

    // Keep Mia nestled cleanly in the bottom-right margin so she NEVER overlaps the terminal OR the preview card
    const rightBound = wide ? Math.max(rect?.right ?? 0, pRect?.right ?? 0) : 0;
    const rightGutter = wide && rightBound > 0 ? Math.max(vw * 0.13, vw - rightBound - 14) : vw * 0.22;
    const belowPreviewH = !wide && pRect ? Math.max(vh * 0.11, vh - pRect.bottom - 14) : vh * 0.2;
    const maxDogH = wide ? Math.min(vh * 0.34, rightGutter * 0.96) : Math.min(vh * 0.2, belowPreviewH);
    dog.height = maxDogH;
    const minDogX = wide && rightBound > 0 ? rightBound + 12 + dog.width * 0.5 : vw * 0.86;
    dog.x = inRightGutter(
      dog,
      wide ? Math.min(vw - dog.width * 0.44, Math.max(vw * 0.915, minDogX)) : vw * 0.88,
      wide ? rightBound + 12 : (rect?.right ?? 0) + 8,
      vw,
    );
    dog.y = vh * 1.0 + (1 - this.desk.dog) * vh * 0.5;
    dog.shadow = 0;
    dog.draw(ctx, time);
    // Short landscape: the hero stands waist-up in the free column right of the laptop, under Aggy's
    // slot and left of the dog.
    const phoneColumn = !wide && vh < vw ? landscapeColumn(vw, vh, rect?.right) : null;
    if (phoneColumn) {
      const slot = this.phoneAgySlot(vw, vh, rect);
      drawColumnHero(stage, ctx, time, hero, phoneColumn, dog, this.desk.hero, slot ? slot.y + slot.size * 0.56 + vh * 0.008 + 6 : undefined);
    }
    // Measured on the idle frame, so pose changes never re-wrap the subtitle.
    const dogHalfW = (dog.height * dog.sprite.w) / Math.max(1, dog.sprite.h) * 0.44;
    this.clearDialogueForDog(!wide && vh > vw ? vw - (dog.x - dogHalfW) - 8 : 0);

    // On phones there is no free margin beside the laptop, so Agy gets a dedicated slot instead of
    // floating over the HUD or the terminal: the empty left end of the HUD row in portrait, and the
    // empty right column between the dialogue card and the dog in short landscape. Agy hides while
    // the on-screen keyboard is up so the input stays clear.
    // While Agy builds Paws he zips around the whole screen on every layout, phones included
    // (zipAround moves his anchor): the slot only holds him while he waits.
    const phoneSlot = !wide && !flight.path && !this.working ? this.phoneAgySlot(vw, vh, rect) : null;
    const keyboardUp = !wide && typeof document !== "undefined" && document.documentElement.dataset.kb === "open";
    // Portrait phones with no clear strip above the laptop: Aggy waits off screen rather than cover it.
    const noPortraitSpot = !wide && vh > vw && !flight.path && !phoneSlot && !this.working;
    if (flight.visible && !keyboardUp && !noPortraitSpot) {
      const before = { x: flight.x, y: flight.y };
      const size = (phoneSlot ? phoneSlot.size : wide ? fitAggyGutter(vh * 0.2, rightBound, vw) : vh * 0.13) * flight.scale;
      if (flight.path) {
        Object.assign(flight, spline(flight.path, flight.u));
      } else {
        let targetX: number;
        let targetY: number;
        if (phoneSlot) {
          targetX = phoneSlot.x;
          targetY = phoneSlot.y;
        } else if (!this.working && pRect) {
          const half = size * 0.52;
          if (wide) {
            const rightSpace = vw - pRect.right;
            targetX =
              rightSpace >= size + 16
                ? clamp(pRect.right + half + 10, half + 8, vw - half - 8)
                : clamp(pRect.left - half - 10, half + 8, vw - half - 8);
            targetY = clamp(pRect.top + half + 6, Math.max(half + 12, 74), vh * 0.42);
          } else {
            targetX = clamp(pRect.left + half + 8, half + 8, vw - half - 8);
            targetY = clamp(pRect.top - half - 6, half + 10, vh * 0.24);
          }
        } else {
          const anchor =
            wide || this.working ? flight.anchor : { x: clamp(flight.anchor.x, 0.14, 0.86), y: flight.anchor.y * 0.5 };
          targetX = vw * anchor.x;
          targetY = vh * anchor.y;
        }
        flight.x = approach(flight.x, targetX, stage.followRate(5.5), dt);
        flight.y = approach(flight.y, targetY, stage.followRate(5.5), dt);
        ({ x: flight.x, y: flight.y } = clampToSafe(flight.x, flight.y, size * 0.56, size * 0.56, vw, vh));
      }
      const vx = (flight.x - before.x) / Math.max(dt, 0.001);
      const vy = (flight.y - before.y) / Math.max(dt, 0.001);
      const speed = Math.hypot(vx, vy);
      this.trail.band = Math.max(4, Math.round(vh / 150));
      if (speed > vh * 0.25) this.trail.add(flight.x, flight.y);
      if (stage.justResized) this.trail.clear();
      this.trail.update(dt);
      this.trail.draw(ctx);
      aggy.height = size;
      aggy.x = flight.x;
      aggy.y = flight.y + size / 2 + Math.sin(time * 2.6) * vh * 0.008;
      aggy.tilt = clamp(vx / (vh * 4), -0.5, 0.5) + flight.spin;
      glow(ctx, flight.x, flight.y, size * 1.25, "rgba(125, 211, 252, 0.35)");
      aggy.draw(ctx, time);
      if (speed > vh * 0.4 && Math.random() < 0.6) {
        this.particles.emit({
          x: flight.x + (Math.random() - 0.5) * size * 0.6,
          y: flight.y + (Math.random() - 0.5) * size * 0.6,
          life: 0.6,
          size: 5,
          color: RAINBOW[Math.floor(Math.random() * RAINBOW.length)],
          shape: "star",
        });
      }
    }

    drawOutsideUi(stage, ctx, () => this.particles.draw(ctx));
    this.drawEmotes(ctx, Math.max(3, vh / 190), true);
    if (this.fx.flash > 0.01) {
      ctx.fillStyle = `rgba(255,255,255,${this.fx.flash})`;
      ctx.fillRect(-40, -40, vw + 80, vh + 80);
    }
  }
}
