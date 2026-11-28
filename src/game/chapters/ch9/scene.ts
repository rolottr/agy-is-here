import { Actor } from "../../engine/actor";
import { HEROES, NPCS, SCENE_BACKGROUNDS, loadImage, loadSprite, type HeroName, type SpriteName } from "../../engine/assets";
import { audio } from "../../engine/audio";
import { Director, TAU, approach, clamp, ease, type Gate } from "../../engine/core";
import { clampToSafe, clearAggySpot, clearDialogueForDog, columnDogHeight, coversDeskUi, deskEmoteSpot, drawColumnHero, drawOutsideUi, drawPortraitSpeaker, fitAggyGutter, inLeftGutter, inRightGutter, keepInWorldView, landscapeColumn, MIN_PHONE_AGGY, phoneAggySpot, safeBox, transitRate, uncutFraming, visibleRect } from "../deskPocket";
import { planDroneFormation, type DroneFormation, type FormationBox } from "./droneFormation";
import { Particles, RAINBOW, drawEmote, glow, vignette, type EmoteKind } from "../../engine/fx";
import { i18n, type Lang } from "../../engine/i18n";
import { Stage } from "../../engine/stage";
import { MiaDeskAnimator, isDeskTerminalTyping } from "../../shared/miaDeskBehavior";
import type { Line } from "../../chapter1/scene";
import linesData from "./lines.json";

export type Ch9Speaker = "hero" | "elena" | "aggy";
export type Ch9LineId =
  | keyof typeof linesData.en.hero
  | keyof typeof linesData.en.elena
  | keyof typeof linesData.en.aggy;

export interface Ch9SceneUI {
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

const DRONE_SPECS: readonly {
  sprite: SpriteName;
  color: string;
  label: string;
  symbol: string;
}[] = [
  { sprite: "drone-architect", color: "#22d3ee", label: "@architect", symbol: "<Map/>" },
  { sprite: "drone-builder", color: "#fb923c", label: "@builder", symbol: "€" },
  { sprite: "drone-i18n", color: "#34d399", label: "@i18n", symbol: "ES·VAL" },
  { sprite: "drone-auditor", color: "#c084fc", label: "@auditor", symbol: "Audit" },
  { sprite: "drone-verifier", color: "#f43f5e", label: "@verifier", symbol: "QA" },
];

interface DroneState {
  actor: Actor;
  color: string;
  label: string;
  symbol: string;
  x: number;
  y: number;
  scale: number;
  spin: number;
  alertTimer: number;
  ackPop: number;
  sparkCooldown: number;
  symbolCooldown: number;
}

interface RadarRing {
  x: number;
  y: number;
  color: string;
  age: number;
  life: number;
  maxRadius: number;
}

interface TaskPacket {
  fromX: number;
  fromY: number;
  targetIdx: number;
  color: string;
  symbol: string;
  age: number;
  dur: number;
  arrived: boolean;
  silent?: boolean;
}

interface FloatingSymbol {
  x: number;
  y: number;
  vx: number;
  vy: number;
  text: string;
  color: string;
  age: number;
  life: number;
}

interface BugShowdownState {
  age: number;
  dispatched: boolean;
  zapped: boolean;
  fixedAge: number;
  fixedX: number;
  fixedY: number;
}

interface SafeBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function unionRects(a: DOMRect | null, b: DOMRect | null, pad: number): SafeBox | null {
  if (!a && !b) return null;
  const left = Math.min(a?.left ?? Infinity, b?.left ?? Infinity) - pad;
  const top = Math.min(a?.top ?? Infinity, b?.top ?? Infinity) - pad;
  const right = Math.max(a?.right ?? -Infinity, b?.right ?? -Infinity) + pad;
  const bottom = Math.max(a?.bottom ?? -Infinity, b?.bottom ?? -Infinity) + pad;
  return { left, top, right, bottom };
}

/** Pushes a sprite center outside the forbidden UI box if any overlap would occur. */
function pushOutsideBox(x: number, y: number, halfW: number, halfH: number, box: SafeBox | null, vw: number, vh: number) {
  let rx = clamp(x, halfW + 6, vw - halfW - 6);
  let ry = clamp(y, halfH + 6, vh - halfH - 6);
  if (!box) return { x: rx, y: ry };

  const overlapX = rx + halfW > box.left && rx - halfW < box.right;
  const overlapY = ry + halfH > box.top && ry - halfH < box.bottom;
  if (!overlapX || !overlapY) return { x: rx, y: ry };

  const candidates: { x: number; y: number; dist: number }[] = [];
  const topY = box.top - halfH - 4;
  if (topY >= halfH + 4) candidates.push({ x: rx, y: topY, dist: Math.abs(ry - topY) });
  const rightX = box.right + halfW + 4;
  if (rightX <= vw - halfW - 4) candidates.push({ x: rightX, y: ry, dist: Math.abs(rx - rightX) });
  const leftX = box.left - halfW - 4;
  if (leftX >= halfW + 4) candidates.push({ x: leftX, y: ry, dist: Math.abs(rx - leftX) });
  const bottomY = box.bottom + halfH + 4;
  if (bottomY <= vh - halfH - 4) candidates.push({ x: rx, y: bottomY, dist: Math.abs(ry - bottomY) });

  if (candidates.length > 0) {
    candidates.sort((c1, c2) => c1.dist - c2.dist);
    rx = candidates[0].x;
    ry = candidates[0].y;
  } else {
    ry = Math.max(halfH + 4, Math.min(ry, box.top - halfH - 2));
  }
  return { x: rx, y: ry };
}

/** Clamp that centres the value when the range is inverted (a box narrower than the item). */
function clampInto(v: number, lo: number, hi: number) {
  return lo <= hi ? clamp(v, lo, hi) : (lo + hi) / 2;
}

/**
 * Where a drone's scan beam touches the laptop: the edge facing the drone, `sweep` px along it,
 * kept off the rounded corners.
 */
/** Where a drone's scan beam meets the laptop: on the bezel just outside the screen, so a beam never
 *  crosses the terminal's text or its hint row. */
function laptopContact(lap: DOMRect, x: number, y: number, sweep: number) {
  if (y < lap.top) return { x: clampInto(x + sweep, lap.left + 26, lap.right - 26), y: lap.top - 3 };
  if (y > lap.bottom) return { x: clampInto(x + sweep, lap.left + 26, lap.right - 26), y: lap.bottom + 3 };
  if (x < lap.left) return { x: lap.left - 3, y: clampInto(y + sweep, lap.top + 26, lap.bottom - 26) };
  return { x: lap.right + 3, y: clampInto(y + sweep, lap.top + 26, lap.bottom - 26) };
}

function drawRoundedPill(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string,
  opts: {
    bg: string;
    border: string;
    textColor: string;
    font?: string;
    padX?: number;
    height?: number;
    dotColor?: string;
    alpha?: number;
  },
) {
  ctx.save();
  ctx.globalAlpha *= opts.alpha ?? 1;
  ctx.font = opts.font ?? "700 10.5px ui-monospace, SFMono-Regular, Menlo, monospace";
  const padX = opts.padX ?? 7;
  const h = opts.height ?? 18;
  const dotW = opts.dotColor ? 8 : 0;
  const textW = ctx.measureText(text).width;
  const w = textW + padX * 2 + dotW;
  const x = Math.round(cx - w / 2);
  const y = Math.round(cy - h / 2);
  const r = h / 2;

  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = opts.bg;
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = opts.border;
  ctx.stroke();

  if (opts.dotColor) {
    ctx.fillStyle = opts.dotColor;
    ctx.beginPath();
    ctx.arc(x + padX + 2.5, cy, 2.6, 0, TAU);
    ctx.fill();
  }

  ctx.fillStyle = opts.textColor;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(text, x + padX + dotW, cy + 0.5);
  ctx.restore();
}

function drawPixelCrown(ctx: CanvasRenderingContext2D, cx: number, cy: number, unit: number, pulse: number) {
  ctx.save();
  ctx.translate(cx, cy);
  const s = 1 + Math.sin(pulse * 5) * 0.06;
  ctx.scale(s, s);

  // Soft golden halo ring behind crown
  ctx.strokeStyle = "rgba(250, 204, 21, 0.72)";
  ctx.lineWidth = Math.max(1.5, unit * 0.65);
  ctx.beginPath();
  ctx.ellipse(0, unit * 1.1, unit * 4.4, unit * 1.4, 0, 0, TAU);
  ctx.stroke();

  // Crisp pixel crown silhouette
  const rows = [
    "#..#..#",
    "##.#.##",
    "#######",
    ".#####.",
  ];
  const rw = rows[0].length * unit;
  const rh = rows.length * unit;
  const ox = -rw / 2;
  const oy = -rh + unit * 0.8;

  // Dark outline
  ctx.fillStyle = "#422006";
  ctx.fillRect(ox - unit * 0.5, oy - unit * 0.4, rw + unit, rh + unit * 0.8);

  // Gold fill + bright highlight tips
  rows.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (row[c] === ".") continue;
      ctx.fillStyle = r === 0 ? "#fef08a" : r === 2 && c === 3 ? "#38bdf8" : "#facc15";
      ctx.fillRect(ox + c * unit, oy + r * unit, unit + 0.4, unit + 0.4);
    }
  });
  ctx.restore();
}

function drawPixelBug(ctx: CanvasRenderingContext2D, cx: number, cy: number, unit: number, time: number) {
  const jitterX = Math.sin(time * 38) * unit * 0.7;
  const jitterY = Math.cos(time * 29) * unit * 0.5;
  ctx.save();
  ctx.translate(cx + jitterX, cy + jitterY);
  const rows = [
    ".#...#.",
    "..###..",
    "#.###.#",
    ".#####.",
    "#.###.#",
    "..###..",
  ];
  const ox = -(rows[0].length * unit) / 2;
  const oy = -(rows.length * unit) / 2;
  rows.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (row[c] === ".") continue;
      ctx.fillStyle = r === 1 ? "#fef08a" : r % 2 === 0 ? "#f43f5e" : "#be123c";
      ctx.fillRect(ox + c * unit, oy + r * unit, unit + 0.4, unit + 0.4);
    }
  });
  ctx.restore();
}

const FLOOR = 834;

export class Chapter9Scene {
  private stage: Stage;
  private director = new Director();
  private ready = false;
  private view: "world" | "desk" = "world";
  private bgShelter!: HTMLImageElement;
  private hero!: Actor;
  private elena!: Actor;
  private dog!: Actor;
  private aggy!: Actor;
  private miaDesk!: MiaDeskAnimator;
  private drones: DroneState[] = [];
  private dronesDeployed = false;
  private swarmActive = false;

  private radarRings: RadarRing[] = [];
  private taskPackets: TaskPacket[] = [];
  private floatingSymbols: FloatingSymbol[] = [];
  private bugShowdown: BugShowdownState | null = null;
  private aggyOrderBarkTimer = 0;
  private orderCycleTimer = 0;
  private workBlipTimer = 0;
  private orderCursor = 0;

  private particles = new Particles();
  private emotes: { kind: EmoteKind; actor: Actor; age: number; life: number }[] = [];
  private fx = { fade: 1 };
  private turn = 0;
  private paused = false;
  private happy = false;
  private desk = { hero: 0, elena: 0, dog: 0, drones: 0 };
  private aggyPos = { x: 0, y: 0, spin: 0 };
  /** Where the swarm drones hover this frame (recomputed every desk frame from the free screen boxes). */
  private droneFormation: DroneFormation | null = null;
  /** Highest the subtitle box reached at this viewport size before the drones deployed (their strip under the laptop ends there). */
  private dialogueTopMin = { key: "", top: Infinity };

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
    private ui: Ch9SceneUI,
  ) {
    this.stage = new Stage(back, front, (_, dt, clockDt) => this.frame(dt, clockDt));
  }

  async load() {
    const [bgShelter, heroSp, elenaSp, dogSp, aggySp, ...droneSprites] = await Promise.all([
      loadImage(SCENE_BACKGROUNDS.shelter),
      loadSprite(this.heroName),
      loadSprite("elena"),
      loadSprite("dog"),
      loadSprite("aggy"),
      ...DRONE_SPECS.map((spec) => loadSprite(spec.sprite)),
    ]);

    this.bgShelter = bgShelter;
    this.hero = new Actor(heroSp);
    this.elena = new Actor(elenaSp);
    this.dog = new Actor(dogSp);
    this.aggy = new Actor(aggySp);
    this.aggy.shadow = 0;
    this.miaDesk = new MiaDeskAnimator(this.dog, {
      emote: (actor, kind, life) => this.emote(actor, kind, life),
      particles: this.particles,
    });

    this.drones = droneSprites.map((sp, i) => {
      const actor = new Actor(sp);
      actor.shadow = 0;
      return {
        actor,
        color: DRONE_SPECS[i].color,
        label: DRONE_SPECS[i].label,
        symbol: DRONE_SPECS[i].symbol,
        x: 0,
        y: 0,
        scale: 1,
        spin: 0,
        alertTimer: 0,
        ackPop: 0,
        sparkCooldown: 0.25 + i * 0.14,
        symbolCooldown: 0.5 + i * 0.28,
      };
    });

    this.ready = true;
  }

  begin(startAtDesk: boolean) {
    this.stage.start();
    this.play(startAtDesk);
  }

  private play(startAtDesk: boolean) {
    this.director.run(async () => {
      if (!startAtDesk) await this.warRoomIntro();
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
    this.radarRings = [];
    this.taskPackets = [];
    this.floatingSymbols = [];
    this.bugShowdown = null;
    this.hero.talking = this.elena.talking = this.aggy.talking = false;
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

  private emitRadarRing(x: number, y: number, color: string, maxRadius = 120, life = 0.72) {
    this.radarRings.push({ x, y, color, age: 0, life, maxRadius });
  }

  private dispatchOrderToDrone(idx: number, opts?: { silentOrder?: boolean; silentAck?: boolean; dur?: number }) {
    const dr = this.drones[idx];
    if (!dr) return;
    const fromX = this.aggyPos.x || this.stage.vw * 0.9;
    const fromY = this.aggyPos.y || this.stage.vh * 0.18;
    this.aggy.facing = dr.x < fromX ? -1 : 1;
    this.aggyOrderBarkTimer = 0.52;
    this.emitRadarRing(fromX, fromY, "#facc15", 92, 0.68);
    this.emitRadarRing(fromX, fromY, dr.color, 134, 0.88);
    if (!opts?.silentOrder) {
      audio.sfx.swarmOrder();
    }
    this.taskPackets.push({
      fromX,
      fromY,
      targetIdx: idx,
      color: dr.color,
      symbol: dr.symbol,
      age: 0,
      dur: opts?.dur ?? 0.46,
      arrived: false,
      silent: opts?.silentAck,
    });
  }

  private fireInitialSalvo() {
    const d = this.director;
    const fromX = this.aggyPos.x || this.stage.vw * 0.9;
    const fromY = this.aggyPos.y || this.stage.vh * 0.18;
    this.aggyOrderBarkTimer = 0.95;
    this.emitRadarRing(fromX, fromY, "#facc15", 130, 0.75);
    this.emitRadarRing(fromX, fromY, "#38bdf8", 175, 0.95);
    audio.sfx.swarmOrder();

    for (let i = 0; i < this.drones.length; i++) {
      void d.wait(0.1 + i * 0.12).then(
        () => {
          if (!this.dronesDeployed) return;
          this.dispatchOrderToDrone(i, { silentOrder: true, silentAck: i % 2 === 1, dur: 0.42 });
        },
        () => {},
      );
    }
  }

  notifyBugCaught() {
    this.whenRunning(() => {
      this.miaDesk?.onOops();
      audio.sfx.bugSiren();

      const verifier = this.drones[4];
      if (verifier) {
        verifier.alertTimer = 2.6;
        verifier.actor.flash = 0.9;
        void this.director.tween(verifier.actor, { flash: 0 }, 0.45, ease.out);
        this.emote(verifier.actor, "alert", 1.7);
        this.emitRadarRing(verifier.x, verifier.y, "#f43f5e", 110, 0.7);
        this.emitRadarRing(verifier.x, verifier.y, "#fde047", 75, 0.52);
        this.particles.burst(verifier.x, verifier.y, 16, {
          colors: ["#f43f5e", "#fde047", "#ffffff"],
          speed: 175,
          life: 0.7,
          size: 5,
          shape: "star",
        });
      }

      this.bugShowdown = {
        age: 0,
        dispatched: false,
        zapped: false,
        fixedAge: 0,
        fixedX: verifier?.x ?? this.stage.vw * 0.72,
        fixedY: (verifier?.y ?? this.stage.vh * 0.12) + 18,
      };

      this.director.run(() => this.say("aggy", "ch9_bug", true));
    });
  }

  notifyOops() {
    this.whenRunning(() => {
      if (this.hero.visible) this.emote(this.hero, "alert", 1.2);
      this.miaDesk?.onOops();
      // Subtitle only (no clip is recorded for it): the terminal keeps the player's text and lights up Tab (on touch, the double-tap fills it).
      this.director.run(() => this.say("hero", "ch9_oops_fill", true));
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

  private async warRoomIntro() {
    const d = this.director;
    const { hero, elena, dog, aggy, stage, ui } = this;
    this.view = "world";
    ui.view("world");
    ui.bars(true);
    ui.laptop(false);
    ui.preview(false);
    this.dronesDeployed = false;

    Object.assign(hero, { height: 505, x: 240, y: FLOOR, facing: 1, dim: 0, squash: 1, tilt: 0, stride: 0, mode: "idle", visible: true });
    Object.assign(dog, { height: 165, x: 540, y: FLOOR - 4, facing: 1, dim: 0, squash: 1, tilt: 0, lift: 0, mode: "idle", visible: true });
    Object.assign(elena, { height: 510, x: 1180, y: FLOOR, facing: -1, dim: 0, squash: 1, tilt: 0, stride: 0, mode: "idle", visible: true });
    Object.assign(aggy, { height: 145, x: 860, y: 360, facing: 1, dim: 0, mode: "idle", visible: true });

    Object.assign(stage.cam, uncutFraming(stage, stage.framing(100, 120, 1580, 941), [hero, dog, elena, aggy]));
    this.fx.fade = 1;

    ui.card(true);
    await d.wait(0.35);
    void d.tween(this.fx, { fade: 0 }, 1.1, ease.out);
    void d.tween(stage.cam, uncutFraming(stage, stage.framing(180, 170, 1490, 941), [hero, dog, elena, aggy]), 3.6, ease.inOut);
    const startGate = d.gate<void>();
    this.startCardGate = startGate;
    await startGate.promise;
    if (this.startCardGate === startGate) this.startCardGate = null;
    ui.card(false);
    ui.caption(true);

    await this.walk(hero, 595, 240);
    this.dogBark(true);
    this.emote(dog, "heart", 1.3);
    await this.say("hero", "ch9_arrive");
    ui.caption(false);

    this.emote(elena, "idea", 1.5);
    await this.say("elena", "ch9_pitch");

    this.emote(hero, "idea", 1.4);
    audio.sfx.sparkle();
    aggy.mode = "excited";
    await this.say("hero", "ch9_plan");
    aggy.mode = "idle";

    audio.sfx.whoosh();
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
    Object.assign(this.elena, { dim: 0, squash: 1, tilt: 0, stride: 0, lift: 0, facing: -1, mode: "idle", visible: true });
    Object.assign(this.dog, { dim: 0, squash: 1, tilt: 0, lift: 0, facing: -1, mode: "idle", visible: true });
    this.miaDesk?.reset("idle");
    this.aggy.mode = "idle";
    this.desk = { hero: 0, elena: 0, dog: 0, drones: 0 };
    this.dronesDeployed = false;
    this.swarmActive = false;
    this.radarRings = [];
    this.taskPackets = [];
    this.floatingSymbols = [];
    this.bugShowdown = null;
    this.orderCycleTimer = 1.6;
    this.workBlipTimer = 0.85;
    this.orderCursor = 0;

    const { vw, vh } = stage;
    this.aggyPos = { x: vw * 0.9, y: vh * 0.18, spin: 0 };
    for (let i = 0; i < this.drones.length; i++) {
      this.drones[i].x = vw * (0.2 + i * 0.15);
      this.drones[i].y = -60;
      this.drones[i].spin = 0;
      this.drones[i].alertTimer = 0;
      this.drones[i].ackPop = 0;
    }

    Object.assign(stage.cam, { x: 836, y: 450, zoom: 1.24 });
    this.fx.fade = 1;
    void d.tween(this.fx, { fade: 0 }, 0.75, ease.out);
    await d.wait(0.2);

    ui.laptop(true);
    audio.sfx.whoosh();
    void d.tween(this.desk, { hero: 1, elena: 1 }, 0.7, ease.outCubic);
    await d.wait(0.35);
    void d.tween(this.desk, { dog: 1 }, 0.55, ease.outBack);
    await d.wait(0.3);

    // Step 0: Slash menu -> /swarm
    ui.stepIndex(0);
    ui.terminalLocked(false);
    await this.waitTerminalStep("hero", "ch9_slash");

    // Deploy all 5 animated pixel Swarm Drones into commander-led perimeter formation!
    this.dronesDeployed = true;
    this.swarmActive = true;
    this.orderCycleTimer = 1.9;
    this.workBlipTimer = 0.7;
    void d.tween(this.desk, { drones: 1 }, 0.78, ease.outBack);
    this.drones.forEach((dr, i) => {
      const spot = this.droneFormation?.spots[i];
      this.particles.burst(spot?.x ?? vw * (0.24 + i * 0.12), spot?.y ?? vh * 0.08, 10, {
        colors: [dr.color, "#ffffff"],
        speed: 170,
        life: 0.7,
        size: 5,
        shape: "star",
      });
    });
    this.fireInitialSalvo();

    // Step 1: /swarm Message Board (catches real neighborhood filter bug!)
    ui.stepIndex(1);
    await this.waitTerminalStep("aggy", "ch9_launch");

    // Synchronized celebratory formation spin when all swarm tasks finish!
    this.swarmActive = false;
    audio.sfx.chime();
    audio.sfx.droneAck();
    void d.tween(this.aggyPos, { spin: TAU }, 0.55, ease.inOut).then(
      () => {
        this.aggyPos.spin = 0;
      },
      () => {},
    );
    for (let i = 0; i < this.drones.length; i++) {
      const dr = this.drones[i];
      void d
        .wait(i * 0.06)
        .then(() => {
          this.particles.burst(dr.x, dr.y, 12, {
            colors: [dr.color, "#fde047", "#ffffff"],
            speed: 140,
            life: 0.65,
            size: 5,
            shape: "star",
          });
          return d.tween(dr, { spin: TAU }, 0.55, ease.inOut);
        })
        .then(
          () => {
            dr.spin = 0;
          },
          () => {},
        );
    }
    ui.terminalLocked(true);
    await this.say("aggy", "ch9_fixed");

    // Step 2: Merge prompt (validated via /api/validate-prompt chapter 9)
    ui.stepIndex(2);
    ui.terminalLocked(false);
    await this.waitTerminalStep("hero", "ch9_prompt");

    // Live Preview Payoff: Valencia Rescue Map + Donations + EN/ES/Valencià!
    ui.terminalLocked(true);
    audio.sfx.fanfare();
    this.confetti();
    void d.tween(this.aggyPos, { spin: TAU }, 0.55, ease.inOut).then(
      () => {
        this.aggyPos.spin = 0;
      },
      () => {},
    );
    this.previewContinueRequested = false;
    ui.preview(true);
    audio.sfx.whoosh();

    this.emote(this.elena, "heart", 2.0);
    await this.say("elena", "ch9_wow");

    if (!this.previewContinueRequested) {
      this.previewDoneGate = d.gate<void>();
      await this.previewDoneGate.promise;
      this.previewDoneGate = null;
    }

    this.happy = true;
    this.dogBark(true);
    this.emote(this.dog, "heart", 1.8);
    await this.say("aggy", "ch9_next");
    await d.wait(0.3);
    audio.sfx.fanfare();
    this.confetti();
    ui.complete();
  }

  private async waitTerminalStep(who: Ch9Speaker, id: Ch9LineId) {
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
    this.hero.talking = this.elena.talking = this.aggy.talking = false;
    this.ui.line(null);
  }

  private getLineText(who: Ch9Speaker, id: Ch9LineId, lang: Lang): string {
    const bucket = linesData[lang];
    if (who === "hero") return bucket.hero[id as keyof typeof bucket.hero];
    if (who === "elena") return bucket.elena[id as keyof typeof bucket.elena];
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

  private async say(who: Ch9Speaker, id: Ch9LineId, sticky = false) {
    audio.stopVoice();
    const lang = i18n.getSpeechLang();
    const text = this.getLineText(who, id, lang);
    const actor = who === "hero" ? this.hero : who === "elena" ? this.elena : this.aggy;
    const speaker =
      who === "hero" ? HEROES[this.heroName].name : who === "elena" ? NPCS.elena.name : NPCS.aggy.name;
    const color =
      who === "hero" ? HEROES[this.heroName].color : who === "elena" ? NPCS.elena.color : NPCS.aggy.color;

    this.ui.line({
      speaker,
      color,
      text,
      sticky,
      lineKey: { who: who === "hero" ? "hero" : "aggy", id },
    });

    const turn = ++this.turn;
    const hush = () => {
      if (this.turn === turn) actor.talking = false;
    };
    this.hero.talking = this.elena.talking = this.aggy.talking = false;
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

  private confetti() {
    const { vw, vh } = this.stage;
    for (let i = 0; i < 4; i++) {
      this.particles.burst(vw * (0.18 + i * 0.21), -10, 28, {
        colors: [...RAINBOW, "#d946ef", "#22d3ee"],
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
    const { hero, elena, dog, aggy, stage } = this;
    hero.update(dt);
    elena.update(dt);
    dog.update(dt);
    aggy.update(dt);

    if (this.aggyOrderBarkTimer > 0) {
      this.aggyOrderBarkTimer = Math.max(0, this.aggyOrderBarkTimer - dt);
    }

    for (let di = 0; di < this.drones.length; di++) {
      const dr = this.drones[di];
      const spotBox = this.droneFormation?.spots[di]?.box;
      dr.actor.update(dt);
      if (dr.alertTimer > 0) dr.alertTimer = Math.max(0, dr.alertTimer - dt);
      if (dr.ackPop > 0) dr.ackPop = Math.max(0, dr.ackPop - dt * 3.2);
      if (this.swarmActive) {
        dr.sparkCooldown -= dt;
        dr.symbolCooldown -= dt;
        if (dr.symbolCooldown <= 0 && dr.x > 0 && (!spotBox || dr.y - 52 >= spotBox.top)) {
          dr.symbolCooldown = 1.45 + Math.random() * 1.1;
          // Labelled squads: the symbol pops out beside the drone so it never covers its own label.
          const side = this.droneFormation?.labels ? (di % 2 === 0 ? 1 : -1) * (this.droneFormation.size * 0.75) : 0;
          this.floatingSymbols.push({
            x: clampToSafe(dr.x + side + (Math.random() - 0.5) * 18, dr.y, 30, 10, stage.vw, stage.vh).x,
            y: dr.y - (side ? 0 : 12),
            vx: (Math.random() - 0.5) * 14,
            vy: -18 - Math.random() * 10,
            text: dr.symbol,
            color: dr.color,
            age: 0,
            life: 1.35,
          });
        }
      }
    }

    // Commander periodic orders & rhythmic drone work blips while /swarm is active
    if (this.view === "desk" && this.dronesDeployed && this.swarmActive) {
      this.orderCycleTimer -= dt;
      if (this.orderCycleTimer <= 0 && !this.bugShowdown) {
        this.orderCycleTimer = 2.25;
        this.dispatchOrderToDrone(this.orderCursor % this.drones.length);
        this.orderCursor += 1;
      }

      this.workBlipTimer -= dt;
      if (this.workBlipTimer <= 0 && !this.bugShowdown) {
        this.workBlipTimer = 0.92;
        audio.sfx.droneWork();
      }
    }

    // Update radar command rings
    for (const ring of this.radarRings) ring.age += dt;
    this.radarRings = this.radarRings.filter((r) => r.age < r.life);

    // Update task-packet arcs from Agy -> specialist drones
    for (const pkt of this.taskPackets) {
      pkt.age += dt;
      if (pkt.age >= pkt.dur && !pkt.arrived) {
        pkt.arrived = true;
        const dr = this.drones[pkt.targetIdx];
        if (dr) {
          dr.ackPop = 1;
          dr.actor.flash = 0.65;
          void this.director.tween(dr.actor, { flash: 0 }, 0.3, ease.out);
          if (!pkt.silent) {
            audio.sfx.droneAck();
          }
          this.particles.burst(dr.x, dr.y, 8, {
            colors: [pkt.color, "#ffffff", "#fde047"],
            speed: 120,
            life: 0.5,
            size: 4,
            shape: "star",
          });
        }
      }
    }
    this.taskPackets = this.taskPackets.filter((p) => !p.arrived);

    // Update floating work symbols
    for (const sym of this.floatingSymbols) {
      sym.age += dt;
      sym.x += sym.vx * dt;
      sym.y += sym.vy * dt;
    }
    this.floatingSymbols = this.floatingSymbols.filter((s) => s.age < s.life);

    // Update @verifier Bug-Catch & Zap Showdown state machine
    if (this.bugShowdown) {
      const bs = this.bugShowdown;
      bs.age += dt;
      if (!bs.dispatched && bs.age >= 0.45) {
        bs.dispatched = true;
        // @coordinator Agy dispatches @builder to assist @verifier!
        this.dispatchOrderToDrone(1, { dur: 0.42 });
      }
      if (!bs.zapped && bs.age >= 1.75) {
        bs.zapped = true;
        bs.fixedAge = 0;
        audio.sfx.bugZap();
        this.emitRadarRing(bs.fixedX, bs.fixedY, "#fde047", 110, 0.6);
        this.emitRadarRing(bs.fixedX, bs.fixedY, "#22d3ee", 145, 0.78);
        this.particles.burst(bs.fixedX, bs.fixedY, 30, {
          colors: [...RAINBOW, "#ffffff", "#fde047"],
          speed: 230,
          life: 0.95,
          size: 7,
          shape: "star",
        });
        const verifier = this.drones[4];
        const builder = this.drones[1];
        if (verifier) {
          verifier.alertTimer = 0;
          verifier.ackPop = 1;
        }
        if (builder) builder.ackPop = 1;
      }
      if (bs.zapped) {
        bs.fixedAge += dt;
        if (bs.fixedAge > 1.9) {
          this.bugShowdown = null;
        }
      }
    }

    this.particles.update(dt);
    for (const emote of this.emotes) emote.age += dt;
    this.emotes = this.emotes.filter((e) => e.age < e.life);

    this.miaDesk.update(dt, {
      active: this.view === "desk" && !this.happy && !this.dog.talking && this.desk.dog > 0.75,
      restMode: "idle",
      typing: isDeskTerminalTyping(),
      busy: this.swarmActive,
    });

    if (this.happy) {
      if (this.view === "desk") dog.mode = "happy";
      const bounce = this.view === "desk" ? stage.vh * 0.022 : 12;
      dog.lift = Math.abs(Math.sin(stage.time * 8.2)) * bounce;
      dog.tilt = Math.sin(stage.time * 16.4) * 0.04;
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
    ctx.drawImage(this.bgShelter, 0, 0);
    glow(ctx, 840, 320, 380, "rgba(217, 70, 239, 0.16)");
    glow(ctx, 1160, 420, 260, "rgba(251, 146, 60, 0.18)");
    this.hero.draw(ctx, time);
    this.dog.draw(ctx, time);
    this.elena.draw(ctx, time);
    this.aggy.y = 350 + Math.sin(time * 2.8) * 14;
    glow(ctx, this.aggy.x, this.aggy.y - 60, 110, "rgba(250, 204, 21, 0.28)");
    keepInWorldView(this.stage, this.aggy);
    this.aggy.draw(ctx, time);
    this.particles.draw(ctx);
    this.drawEmotes(ctx, 5);
    stage.useScreen(ctx);
    vignette(ctx, stage.vw, stage.vh, 0.44);
  }

  private drawDesk(dt: number) {
    const { stage, hero, elena, dog, aggy } = this;
    const { vw, vh, time } = stage;
    const back = stage.back;
    stage.useWorld(back);
    back.imageSmoothingEnabled = true;
    back.drawImage(this.bgShelter, 0, 0);

    const ctx = stage.front;
    stage.useScreen(ctx);
    const wide = vw >= 900 && vw > vh * 1.15;

    const rect = this.ui.screenRect();
    const pRect = this.ui.previewRect();
    const deckPad = wide && rect ? vw * 0.022 + 14 : 0;
    const expandedRect = rect
      ? ({
          left: rect.left - deckPad,
          right: rect.right + deckPad,
          top: rect.top - 10,
          bottom: rect.bottom + (wide ? 72 : 24),
        } as DOMRect)
      : null;
    const avoid = unionRects(expandedRect, pRect, 10);
    const hudRect =
      typeof document !== "undefined" ? (document.querySelector(".hud-bar")?.getBoundingClientRect() ?? null) : null;
    const hudBottom = hudRect ? hudRect.bottom + 8 : 54;

    // Hero stays cleanly in the left margin outside avoid.left
    const leftSpace = avoid ? avoid.left : vw * 0.21;
    hero.visible = wide && leftSpace >= 120;
    if (hero.visible) {
      hero.height = Math.min(vh * 0.94, leftSpace * 2.1);
      const heroMaxX = Math.max(vw * 0.055, leftSpace - hero.width * 0.5 - 6);
      hero.x = inLeftGutter(hero, Math.min(vw * 0.1, heroMaxX), leftSpace - 6) - (1 - this.desk.hero) * vw * 0.3;
      hero.y = vh * 1.12;
      hero.shadow = 0;
      hero.draw(ctx, time);
    }

    // Elena stands cleanly in the right margin above Mia ONLY when rightSpace fits her without overlapping preview/terminal!
    const rightSpace = avoid ? Math.max(0, vw - avoid.right) : vw * 0.21;
    elena.visible = wide && rightSpace >= 140;
    if (elena.visible) {
      elena.height = Math.min(vh * 0.7, rightSpace * 2.0);
      const minElenaX = (avoid?.right ?? vw * 0.8) + elena.width * 0.5 + 6;
      elena.x =
        inRightGutter(elena, Math.min(vw - elena.width * 0.38, Math.max(vw * 0.91, minElenaX)), (avoid?.right ?? vw * 0.8) + 6, vw) +
        (1 - this.desk.elena) * vw * 0.28;
      elena.y = vh * 0.88;
      elena.shadow = 0;
      elena.draw(ctx, time);
    }

    // Portrait tablets: no gutters beside the laptop, so the speaker stands big in the band under it,
    // with the subtitle wrapping beside them (deskPocket.drawPortraitSpeaker).
    const band = drawPortraitSpeaker(stage, ctx, time, dt, wide, hero, [elena], -(1 - this.desk.hero) * vw * 0.5);
    // Mia nestled in the bottom-right margin strictly outside avoid.right on wide or below preview on narrow
    const belowPreviewH = !wide && pRect ? Math.max(vh * 0.11, vh - pRect.bottom - 14) : vh * 0.18;
    const maxDogH = wide ? Math.min(vh * 0.28, Math.max(84, rightSpace * 0.84)) : Math.min(vh * 0.17, belowPreviewH);
    dog.height = maxDogH;
    const phoneColumn = wide ? null : landscapeColumn(vw, vh, rect?.right);
    if (phoneColumn) dog.height = Math.max(dog.height, columnDogHeight(phoneColumn));
    const minDogX = wide && avoid ? avoid.right + 8 + dog.width * 0.5 : vw * 0.84;
    const maxDogX = vw - dog.width * 0.5 - 6;
    dog.visible = !wide || rightSpace >= dog.width * 0.85;
    if (dog.visible) {
      dog.x = inRightGutter(
        dog,
        wide ? Math.max(minDogX, Math.min(maxDogX, vw * 0.895)) : maxDogX,
        wide && avoid ? avoid.right + 8 : (phoneColumn?.left ?? 0),
        vw,
      );
      dog.y = vh * 1.0 + (1 - this.desk.dog) * vh * 0.5;
      dog.shadow = 0;
      dog.draw(ctx, time);
    }
    // Portrait: the drones hover in a band between the laptop and the subtitle, kept free for them.
    const droneBand = !wide && vh > vw && this.dronesDeployed && this.desk.drones > 0.02 ? clamp(vh * 0.06, 34, 52) * 1.12 + 8 : 0;
    clearDialogueForDog(stage, wide, dog, droneBand);
    // Short landscape: the hero stands waist-up in the free column, under Aggy and left of the dog.
    if (phoneColumn) drawColumnHero(stage, ctx, time, hero, phoneColumn, dog, this.desk.hero);

    // Draw expanding radar command rings behind Agy & drones
    for (const ring of this.radarRings) {
      const t = clamp(ring.age / ring.life, 0, 1);
      ctx.save();
      ctx.strokeStyle = ring.color;
      ctx.globalAlpha = (1 - t) * 0.72;
      ctx.lineWidth = Math.max(1.5, 4 * (1 - t));
      ctx.beginPath();
      // Phones have no free margin around the laptop: the rings stay a small burst there.
      const reach = wide ? ring.maxRadius : Math.min(ring.maxRadius, 34);
      ctx.arc(ring.x, ring.y, 14 + ease.outCubic(t) * reach, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    // Agy as @coordinator Commander in the safe top-right pocket (strictly below HUD & outside avoid!)
    const topBand = Math.min(rect?.top ?? vh, pRect?.top ?? vh);
    const phoneSpot = wide
      ? null
      : phoneAggySpot(vw, vh, topBand, 0.1, phoneColumn, phoneColumn && dog.visible ? dog.drawnHeight : 0);
    const aggySize = wide ? fitAggyGutter(vh * 0.145, avoid?.right ?? 0, vw) : (phoneSpot?.size ?? 0);
    /** Aggy's footprint (bob, crown and @coordinator badge included), which the drones keep clear of. */
    let aggyBox: FormationBox | null = null;
    if (wide || aggySize >= MIN_PHONE_AGGY) {
      const aggyHalf = aggySize * 0.56;
      const minCommanderY = Math.max(aggyHalf + 24, hudBottom + aggyHalf + 18);
      const aggyTargetRaw = wide
        ? {
            x: Math.max((avoid?.right ?? vw * 0.82) + aggyHalf + 8, vw * 0.9),
            y: clamp(vh * 0.19, minCommanderY, vh * 0.36),
          }
        : {
            x: phoneSpot?.x ?? aggyHalf + 10,
            y: phoneSpot?.y ?? aggyHalf + 4,
          };
      const aggyPushed = wide
        ? pushOutsideBox(aggyTargetRaw.x, aggyTargetRaw.y, aggyHalf, aggyHalf, avoid, vw, vh)
        : aggyTargetRaw;
      // Never on the HUD, the UI or anyone's face (Elena stands in the right gutter).
      const aggySafe = wide
        ? clearAggySpot(aggyPushed.x, aggyPushed.y, aggyHalf, vw, vh, [hero, elena, dog])
        : { ...aggyPushed, scale: 1 };
      if (this.aggyPos.x === 0 && this.aggyPos.y === 0) {
        this.aggyPos.x = aggySafe.x;
        this.aggyPos.y = aggySafe.y;
      } else {
        const rate = wide ? transitRate(this.aggyPos.x, this.aggyPos.y, aggySafe.x, aggySafe.y, aggyHalf, 6) : 6;
        this.aggyPos.x = approach(this.aggyPos.x, aggySafe.x, stage.followRate(rate), dt);
        this.aggyPos.y = approach(this.aggyPos.y, aggySafe.y, stage.followRate(rate), dt);
      }
      ({ x: this.aggyPos.x, y: this.aggyPos.y } = clampToSafe(this.aggyPos.x, this.aggyPos.y, aggyHalf, aggyHalf, vw, vh));
      const aggyBob = vh * 0.016 + 10;
      // Both where Aggy is now and where he is gliding to, so the squad never crosses his path.
      const ax0 = Math.min(aggySafe.x, this.aggyPos.x);
      const ax1 = Math.max(aggySafe.x, this.aggyPos.x);
      const ay0 = Math.min(aggySafe.y, this.aggyPos.y);
      const ay1 = Math.max(aggySafe.y, this.aggyPos.y);
      aggyBox = {
        left: ax0 - aggyHalf - 4,
        right: ax1 + aggyHalf + 4,
        top: ay0 - aggySize * 0.5 - aggyBob - (wide ? 18 : 0),
        bottom: ay1 + aggySize * 0.5 + aggyBob + (wide ? 30 : 0),
      };

      const barkHop = this.aggyOrderBarkTimer > 0 ? Math.sin((this.aggyOrderBarkTimer / 0.52) * Math.PI) * 9 : 0;
      const bobY = Math.sin(time * 2.8) * vh * 0.007 - barkHop;
      aggy.height = aggySize * aggySafe.scale;
      aggy.x = this.aggyPos.x;
      aggy.y = this.aggyPos.y + aggySize / 2 + bobY;
      aggy.tilt = this.aggyPos.spin + (this.aggyOrderBarkTimer > 0 ? aggy.facing * 0.08 : 0);
      if (this.aggyOrderBarkTimer > 0) {
        aggy.talking = true;
      }

      const auraColor = this.dronesDeployed
        ? this.aggyOrderBarkTimer > 0
          ? "rgba(250, 204, 21, 0.55)"
          : "rgba(56, 189, 248, 0.36)"
        : "rgba(250, 204, 21, 0.3)";
      glow(ctx, this.aggyPos.x, this.aggyPos.y + bobY, aggySize * 1.18, auraColor);
      aggy.draw(ctx, time);

      // Glowing commander crown + "👑 @coordinator" badge once /swarm is active/deployed
      if (this.dronesDeployed && wide) {
        const crownY = aggy.top + 2;
        if (crownY > hudBottom - 4) {
          drawPixelCrown(ctx, aggy.x, crownY, Math.max(2.6, aggySize * 0.032), time);
        }
        // The pill is ~94px wide: its right end stays out of a right safe-area inset too.
        const badgeX = clamp(aggy.x, (avoid?.right ?? 0) + 56, Math.min(vw - 58, safeBox(vw, vh).right - 51));
        // Under Aggy, or over his head when that would cover the preview (its CTA) or the subtitle.
        const badgeY = [clamp(aggy.y + 12, hudBottom + 12, vh - 18), aggy.top - 14].find(
          (y) => y > hudBottom + 2 && !coversDeskUi({ left: badgeX - 50, right: badgeX + 50, top: y - 11, bottom: y + 11 }, vw),
        );
        if (badgeY !== undefined) drawRoundedPill(ctx, badgeX, badgeY, "👑 @coordinator", {
          bg: "rgba(10, 14, 28, 0.9)",
          border: this.aggyOrderBarkTimer > 0 ? "#fde047" : "#38bdf8",
          textColor: "#fef08a",
          font: "800 10px ui-monospace, SFMono-Regular, Menlo, monospace",
          height: 19,
          padX: 7,
        });
      }
    }

    // The 5 specialist swarm drones hover in the biggest free pocket of the screen: never over the
    // laptop, the preview, the HUD, Aggy, the characters or the subtitles (droneFormation.ts).
    const sizeKey = `${Math.round(vw)}x${Math.round(vh)}`;
    if (this.dialogueTopMin.key !== sizeKey) this.dialogueTopMin = { key: sizeKey, top: Infinity };
    // Frozen once the squad is out, so a taller subtitle later on never makes the drones jump.
    if (!this.dronesDeployed || this.dialogueTopMin.top === Infinity) {
      const dialogueRect = visibleRect(".dialogue");
      if (dialogueRect && dialogueRect.top < vh) {
        this.dialogueTopMin.top = Math.min(this.dialogueTopMin.top, dialogueRect.top);
      }
    }

    const dronesVisible = this.dronesDeployed && this.desk.drones > 0.02;
    let formation: DroneFormation | null = null;
    // Below a top safe-area inset (notch / status bar) as well as level with the HUD.
    const topSafe = Math.max(hudRect ? Math.max(8, hudRect.top) : 14, safeBox(vw, vh).top);
    const sideSafe = safeBox(vw, vh, 10);
    const hudLeftEdge = hudRect ? hudRect.left - 8 : vw - 8;

    if (dronesVisible) {
      const subtitleTop = Math.min(vh, this.dialogueTopMin.top);
      const dogBox = dog.visible
        ? { left: dog.x - dog.width * 0.5 - 6, top: dog.top - 6 }
        : { left: vw - 8, top: vh };
      const droneBoxes: FormationBox[] = [];
      if (wide) {
        if (avoid) {
          // Above the laptop, left of the HUD.
          droneBoxes.push({ left: avoid.left, right: Math.min(avoid.right, hudLeftEdge), top: topSafe, bottom: avoid.top - 4 });
          // Left gutter, over the hero's head.
          droneBoxes.push({
            left: sideSafe.left,
            right: avoid.left - 6,
            top: topSafe,
            bottom: Math.min(hero.visible ? hero.top - 8 : vh - 10, subtitleTop - 8),
          });
          // Right gutter, between Aggy's badge and Elena / Mia.
          droneBoxes.push({
            left: avoid.right + 6,
            right: sideSafe.right,
            top: Math.max(aggyBox ? aggyBox.bottom + 6 : topSafe, hudRect ? hudRect.bottom + 8 : topSafe),
            bottom: Math.min(elena.visible ? elena.top - 8 : vh, dog.visible ? dogBox.top : vh, subtitleTop - 8),
          });
        } else {
          droneBoxes.push({ left: vw * 0.2, right: hudLeftEdge, top: topSafe, bottom: vh * 0.24 });
        }
      } else if (phoneColumn) {
        // Short landscape: the right-hand column, around Aggy and above / beside Mia.
        const col = phoneColumn;
        const bottomAboveDog = dog.visible ? Math.min(col.bottom, dogBox.top) : col.bottom;
        // The hero stands waist-up under Aggy, left of Mia (drawColumnHero): the squad stays above him.
        const aboveHero = hero.visible ? Math.min(bottomAboveDog, hero.top - 6) : bottomAboveDog;
        if (aggyBox) {
          droneBoxes.push({ left: col.left, right: aggyBox.left - 2, top: col.top, bottom: aboveHero });
          droneBoxes.push({ left: aggyBox.right + 2, right: col.right, top: col.top, bottom: bottomAboveDog });
          if (!hero.visible) {
            droneBoxes.push({
              left: col.left,
              right: dog.visible ? dogBox.left : col.right,
              top: aggyBox.bottom + 2,
              bottom: col.bottom,
            });
          }
        } else {
          droneBoxes.push({ left: col.left, right: col.right, top: col.top, bottom: aboveHero });
        }
      } else {
        // Portrait: the strip above the laptop right of Aggy, and the one between the laptop and the subtitles.
        droneBoxes.push({ left: aggyBox ? aggyBox.right + 2 : 8, right: hudLeftEdge, top: topSafe, bottom: topBand - 4 });
        // The laptop element includes its base slab, which the screen rect leaves out.
        const laptopBottom = visibleRect(".laptop")?.bottom;
        const stackBottom = Math.max(rect?.bottom ?? -Infinity, pRect?.bottom ?? -Infinity, laptopBottom ?? -Infinity);
        // Tablet portrait: the speaker's portrait stands at the band's left (drawPortraitSpeaker); the squad
        // hovers right of it.
        if (Number.isFinite(stackBottom)) {
          droneBoxes.push({
            left: band ? band.right + 8 : 8,
            right: dog.visible ? dogBox.left : vw - 8,
            top: stackBottom + 3,
            // The subtitle box's top 16px fade in from transparent: the drones may hover just behind it.
            // The live top: the laptop above follows the subtitle's height (paws-app-shell.css).
            bottom: (visibleRect(".dialogue")?.top ?? subtitleTop) + 8,
          });
        }
      }
      formation = planDroneFormation(
        droneBoxes,
        this.drones.length,
        wide ? 58 : clamp(vh * 0.06, 34, 52),
        wide,
      );
    }
    this.droneFormation = formation;

    if (dronesVisible && formation) {
      const droneSize = formation.size;
      const half = droneSize * 0.56;

      for (let i = 0; i < this.drones.length; i++) {
        const dr = this.drones[i];
        const spot = formation.spots[i];
        const orbitFreq = this.swarmActive ? 2.8 : 1.3;
        const bobAmp = wide ? (this.swarmActive ? 14 : 7) : 3;
        const bobX = Math.sin(time * orbitFreq + i * 1.45) * Math.min(bobAmp, spot.slackX);
        const bobY = Math.cos(time * (orbitFreq * 1.3) + i * 1.1) * Math.min(5, spot.slackY);
        const targetX = spot.x + bobX;
        const targetY = spot.y + bobY + (1 - this.desk.drones) * -72;

        dr.x = approach(dr.x || targetX, targetX, stage.followRate(8.2), dt);
        dr.y = approach(dr.y || targetY, targetY, stage.followRate(8.2), dt);
      }

      // 1) Laser scan-beams from each drone to the nearest edge of the laptop
      if (this.swarmActive && rect && !pRect) {
        for (let i = 0; i < this.drones.length; i++) {
          const dr = this.drones[i];
          const scanPhase = time * (2.2 + i * 0.35) + i * 1.7;
          const sweep = Math.sin(scanPhase) * 32;
          const contact = laptopContact(rect, dr.x, dr.y, sweep);
          const scanX = contact.x;
          const bezelY = contact.y;
          const beamAlpha = 0.42 + Math.sin(time * 8 + i * 2) * 0.16;

          ctx.save();
          // Outer soft laser glow
          ctx.strokeStyle = dr.color;
          ctx.globalAlpha = beamAlpha * 0.35;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(dr.x, dr.y + half * 0.45);
          ctx.lineTo(scanX, bezelY);
          ctx.stroke();

          // Animated dotted scan beam core
          ctx.strokeStyle = dr.color;
          ctx.globalAlpha = beamAlpha + 0.32;
          ctx.lineWidth = 1.8;
          ctx.setLineDash([5, 5]);
          ctx.lineDashOffset = -time * 42;
          ctx.beginPath();
          ctx.moveTo(dr.x, dr.y + half * 0.45);
          ctx.lineTo(scanX, bezelY);
          ctx.stroke();
          ctx.setLineDash([]);

          // Laser contact node on laptop bezel
          ctx.fillStyle = "#ffffff";
          ctx.globalAlpha = 0.9;
          ctx.beginPath();
          ctx.arc(scanX, bezelY, 2.8, 0, TAU);
          ctx.fill();
          ctx.restore();

          // Occasional tiny welding/code sparks at the bezel contact point
          if (dr.sparkCooldown <= 0 && !this.paused) {
            dr.sparkCooldown = 0.42 + Math.random() * 0.55;
            this.particles.emit({
              x: scanX,
              y: bezelY,
              vx: (Math.random() - 0.5) * 90,
              vy: -35 - Math.random() * 60,
              life: 0.42,
              size: 3.2,
              color: Math.random() < 0.35 ? "#ffffff" : dr.color,
              gravity: 160,
              drag: 1.4,
              shape: "px",
            });
          }
        }
      }

      // 2) Draw glowing color-coded task-packet arcs from Agy -> specialist drones
      for (const pkt of this.taskPackets) {
        const dr = this.drones[pkt.targetIdx];
        if (!dr) continue;
        const t = clamp(pkt.age / pkt.dur, 0, 1);
        const ctrlX = (pkt.fromX + dr.x) * 0.5;
        const ctrlY = Math.min(pkt.fromY, dr.y) - 34;

        // Faint arc guide (wide screens only: on phones it would run across the terminal's text)
        ctx.save();
        if (wide) {
          ctx.strokeStyle = pkt.color;
          ctx.globalAlpha = 0.28 * (1 - t * 0.5);
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(pkt.fromX, pkt.fromY);
          ctx.quadraticCurveTo(ctrlX, ctrlY, dr.x, dr.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Packet energy orb on quadratic Bézier curve
        const inv = 1 - t;
        const px = inv * inv * pkt.fromX + 2 * inv * t * ctrlX + t * t * dr.x;
        const py = inv * inv * pkt.fromY + 2 * inv * t * ctrlY + t * t * dr.y;
        glow(ctx, px, py, 18, `${pkt.color}99`);
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(px, py, 4.2, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = pkt.color;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }

      // 3) Draw the 5 drones themselves + dark-pill role callouts
      for (let i = 0; i < this.drones.length; i++) {
        const dr = this.drones[i];
        const popScale = 1 + Math.sin(dr.ackPop * Math.PI) * 0.24;
        const glowColor = dr.alertTimer > 0 ? "rgba(244, 63, 94, 0.65)" : `${dr.color}4d`;
        glow(ctx, dr.x, dr.y, droneSize * (0.95 + dr.ackPop * 0.3), glowColor);

        dr.actor.height = droneSize * popScale;
        dr.actor.x = dr.x;
        dr.actor.y = dr.y + dr.actor.height * 0.5;
        const workTilt = this.swarmActive ? Math.sin(time * 4.5 + i * 1.3) * 0.14 : Math.sin(time * 2.4 + i) * 0.06;
        dr.actor.tilt = workTilt + dr.spin;
        dr.actor.talking = this.swarmActive && (dr.ackPop > 0.1 || Math.floor(time * 2.5 + i) % 3 === 0);
        dr.actor.draw(ctx, time);

        // Role label in the room reserved above the drone (only when the formation's cells fit it)
        if (formation.labels && this.desk.drones > 0.7) {
          const pillY = dr.y - half - 11;
          const pillX = dr.x;
          drawRoundedPill(ctx, pillX, pillY, dr.label, {
            bg: "rgba(9, 13, 26, 0.86)",
            border: dr.alertTimer > 0 ? "#f43f5e" : dr.color,
            textColor: "#f8fafc",
            dotColor: dr.alertTimer > 0 ? "#f43f5e" : dr.color,
            font: "700 11px ui-monospace, SFMono-Regular, Menlo, monospace",
            height: 17,
            padX: 6,
          });
        }
      }

      // 4) Draw floating mini work symbols (<Map/>, €, ES·VAL, Audit, QA)
      for (const sym of this.floatingSymbols) {
        const t = clamp(sym.age / sym.life, 0, 1);
        const alpha = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
        ctx.save();
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.font = "800 10.5px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(9, 13, 26, 0.78)";
        const tw = ctx.measureText(sym.text).width;
        ctx.beginPath();
        ctx.roundRect(sym.x - tw / 2 - 5, sym.y - 8, tw + 10, 16, 6);
        ctx.fill();
        ctx.fillStyle = sym.color;
        ctx.fillText(sym.text, sym.x, sym.y + 0.5);
        ctx.restore();
      }

      // 5) Draw @verifier Bug-Catch & Converging Zap Showdown!
      if (this.bugShowdown) {
        const bs = this.bugShowdown;
        const verifier = this.drones[4];
        const builder = this.drones[1];
        if (!bs.zapped && verifier) {
          const bugSpot = rect ? laptopContact(rect, verifier.x, verifier.y, -16) : { x: verifier.x - 16, y: verifier.y + 22 };
          const bugX = bugSpot.x;
          const bugY = clamp(bugSpot.y, 24, vh - 30);
          bs.fixedX = bugX;
          bs.fixedY = bugY;

          // Pulsing red alert glow & pixel bug critter
          const pulse = 0.55 + Math.sin(time * 18) * 0.35;
          glow(ctx, bugX, bugY, 34, `rgba(244, 63, 94, ${pulse.toFixed(2)})`);
          drawPixelBug(ctx, bugX, bugY, 2.8, time);

          // Pulsing red "🐛 BUG!" / "🐛 ¡FALLO!" alert beacon over @verifier
          const verifierBox = formation.spots[4]?.box ?? { left: 0, right: vw, top: topSafe, bottom: vh };
          const alertY = clamp(verifier.y - half - 12, verifierBox.top + 10, verifierBox.bottom - 10);
          const alertX = clampInto(verifier.x, verifierBox.left + 46, verifierBox.right - 46);
          const bugLabel = i18n.getUiLang() === "es" ? "🐛 ¡FALLO!" : "🐛 BUG!";
          drawRoundedPill(ctx, alertX, alertY, bugLabel, {
            bg: "rgba(136, 19, 55, 0.96)",
            border: pulse > 0.65 ? "#fde047" : "#fb7185",
            textColor: "#ffffff",
            font: "800 10.5px ui-monospace, SFMono-Regular, Menlo, monospace",
            height: 19,
            padX: 7,
          });

          // Converging golden/cyan twin zap beams from @verifier & @builder!
          if (bs.age >= 1.0 && builder) {
            const charge = clamp((bs.age - 1.0) / 0.75, 0, 1);
            const drawZapBeam = (sx: number, sy: number, coreColor: string, glowHex: string) => {
              ctx.save();
              ctx.strokeStyle = glowHex;
              ctx.lineWidth = 6 + charge * 5;
              ctx.globalAlpha = 0.45;
              ctx.beginPath();
              ctx.moveTo(sx, sy);
              ctx.lineTo(bugX, bugY);
              ctx.stroke();

              ctx.strokeStyle = coreColor;
              ctx.lineWidth = 2.4 + charge * 1.5;
              ctx.globalAlpha = 0.95;
              ctx.beginPath();
              ctx.moveTo(sx, sy);
              ctx.lineTo(bugX, bugY);
              ctx.stroke();
              ctx.restore();
            };

            drawZapBeam(verifier.x, verifier.y, "#22d3ee", "rgba(34, 211, 238, 0.7)");
            drawZapBeam(builder.x, builder.y, "#fde047", "rgba(251, 146, 60, 0.75)");
            glow(ctx, bugX, bugY, 22 + charge * 20, "rgba(253, 224, 71, 0.8)");

            if (!this.paused && Math.random() < 0.45) {
              this.particles.emit({
                x: bugX,
                y: bugY,
                vx: (Math.random() - 0.5) * 150,
                vy: (Math.random() - 0.5) * 150,
                life: 0.3,
                size: 4,
                color: Math.random() < 0.5 ? "#22d3ee" : "#fde047",
                shape: "star",
              });
            }
          }
        } else if (bs.zapped) {
          // Floating green "✓ FIXED!" / "✓ ¡LISTO!" celebration pill rising from zap spot
          const rise = ease.outCubic(clamp(bs.fixedAge / 0.5, 0, 1)) * 22;
          const fade = bs.fixedAge > 1.3 ? clamp(1 - (bs.fixedAge - 1.3) / 0.6, 0, 1) : 1;
          const fixedLabel = i18n.getUiLang() === "es" ? "✓ ¡LISTO!" : "✓ FIXED!";
          const pillX = clamp(bs.fixedX, 56, hudLeftEdge - 50);
          const pillBox = (y: number) => ({ left: pillX - 42, right: pillX + 42, top: y - 12, bottom: y + 12 });
          // It rises from the zap spot, but never onto the laptop's hint row or the subtitle (phones
          // stack them right above the drones): then it stays on the spot.
          let pillY = Math.max(topSafe + 11, bs.fixedY - rise);
          if (coversDeskUi(pillBox(pillY), vw)) pillY = bs.fixedY;
          drawRoundedPill(ctx, pillX, pillY, fixedLabel, {
            bg: "rgba(6, 78, 59, 0.96)",
            border: "#4ade80",
            textColor: "#dcfce7",
            font: "800 11px ui-monospace, SFMono-Regular, Menlo, monospace",
            height: 21,
            padX: 8,
            alpha: fade,
          });
        }
      }
    }

    drawOutsideUi(stage, ctx, () => this.particles.draw(ctx));
    this.drawEmotes(ctx, Math.max(3, vh / 190), true);
  }
}
