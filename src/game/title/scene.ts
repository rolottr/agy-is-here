import { Actor } from "../engine/actor";
import { HEROES, loadImage, loadSprite, type HeroName, type Sprite } from "../engine/assets";
import { audio } from "../engine/audio";
import { Director, approach, clamp, ease, lerp } from "../engine/core";
import { Particles, RAINBOW, Trail, drawStars, drawWater, glow, makeStars, vignette } from "../engine/fx";
import { i18n } from "../engine/i18n";
import { Stage } from "../engine/stage";

const HERO_NAMES: HeroName[] = ["alex", "lu"];

/** Bottom of the HUD row (globals.css .hud-bar): 14px from the top, 44px touch buttons. */
const HUD_ROW_BOTTOM = 58;

interface Fighter {
  actor: Actor;
  /** 0 offstage, 1 in position. */
  entered: number;
  /** Eased 0..1 highlight. */
  hover: number;
  hopSpeed: number;
  /** 0..1 slide off once the other fighter is chosen. */
  leave: number;
  /** 0..1 step to centre stage once chosen. */
  chosen: number;
}

interface SkyComet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  trail: Trail;
}

/**
 * The character-select screen: two fighters, each filling their half of the
 * screen, under a logo that arrives as a majestic slow shooting star and hangs
 * in the night sky with its rainbow tail still burning.
 */
export class TitleScene {
  private stage: Stage;
  private director = new Director();
  private bg!: HTMLImageElement;
  private logo!: HTMLImageElement;
  private aggy!: Sprite;
  private fighters!: Record<HeroName, Fighter>;
  private particles = new Particles();
  private stars = makeStars(90, 7);
  private glints = makeStars(46, 21);
  private comets: SkyComet[] = [];
  private nextComet = 2.8;
  private pointer = { x: 0, y: 0 };
  private look = { x: 0, y: 0 };
  private hovered: HeroName | null = null;
  private picked: HeroName | null = null;
  private loaded = false;
  private hoverSpeakTurn = 0;
  private fx = { fade: 1, flash: 0, cometAt: 0, tail: 0, logoScale: 0, logoOut: 0 };

  constructor(
    back: HTMLCanvasElement,
    front: HTMLCanvasElement,
    private events: { onReady(): void; onPicked(hero: HeroName): void },
  ) {
    this.stage = new Stage(back, front, (_, dt, clockDt) => this.frame(dt, clockDt));
  }

  async load() {
    const [bg, logo, alex, lu, aggy] = await Promise.all([
      loadImage("/game/bg-night.webp"),
      loadImage("/game/logo.webp"),
      loadSprite("alex"),
      loadSprite("lu"),
      loadSprite("aggy"),
    ]);
    this.bg = bg;
    this.logo = logo;
    this.aggy = aggy;
    const fighter = (sprite: Sprite, facing: 1 | -1): Fighter => {
      const actor = new Actor(sprite);
      actor.facing = facing;
      actor.glow = HEROES[sprite.name as HeroName].color;
      return { actor, entered: 0, hover: 0, hopSpeed: 0, leave: 0, chosen: 0 };
    };
    // Both sprites are painted facing right; Lu is mirrored so the two face off.
    this.fighters = { alex: fighter(alex, 1), lu: fighter(lu, -1) };
    this.loaded = true;
  }

  begin() {
    this.stage.start();
    this.director.run(() => this.intro());
  }

  dispose() {
    this.director.cancel();
    this.stage.stop();
    audio.stopVoice();
  }

  setPointer(x: number, y: number) {
    this.pointer.x = clamp((x / this.stage.vw) * 2 - 1, -1, 1);
    this.pointer.y = clamp((y / this.stage.vh) * 2 - 1, -1, 1);
  }

  setHover(hero: HeroName | null) {
    if (this.picked || hero === this.hovered) return;
    this.hovered = hero;
    if (!hero) return;
    const fighter = this.fighters[hero];
    fighter.hopSpeed = fighter.actor.height * 0.42;
    fighter.actor.grin = 0.28;
  }

  /** Plays the hovered hero's line with real-time audio lip-sync. */
  speakHover(hero: HeroName) {
    if (this.picked) return;
    const turn = ++this.hoverSpeakTurn;
    audio.stopVoice();
    const lang = i18n.getSpeechLang();
    const text = i18n.script(lang).heroOnly[hero].hover;
    for (const name of HERO_NAMES) this.fighters[name].actor.talking = false;
    this.fighters[hero].actor.talking = true;
    void audio.speakLine(hero, "hover", text, lang).then(() => {
      if (this.hoverSpeakTurn === turn && !this.picked) {
        this.fighters[hero].actor.talking = false;
      }
    });
  }

  pick(hero: HeroName) {
    if (this.picked) return;
    this.picked = hero;
    this.hovered = hero;
    this.director.run(() => this.lockIn(hero));
  }

  /* ------------------------------------------------------------------ scripts */

  private async intro() {
    const d = this.director;
    const { fx } = this;
    void d.tween(fx, { fade: 0 }, 1.15, ease.out);
    await d.wait(0.5);

    // Slower, dramatic, majestic Aggy meteor streaking across the Valencia night sky!
    audio.sfx.comet(2.45);
    await d.tween(fx, { cometAt: 1 }, 2.45, ease.inOut);

    // The star lands and becomes the logo.
    const { logoX, logoY, logoW } = this.layout();
    fx.flash = 0.78;
    fx.tail = 1;
    this.stage.shake(12);
    audio.sfx.impact();
    audio.sfx.sparkle();
    const titleLang = i18n.getSpeechLang();
    void audio.speakLine("announcer", "title", i18n.script(titleLang).announcer.title, titleLang);
    this.particles.burst(logoX, logoY, 76, { colors: RAINBOW, speed: logoW * 0.92, life: 1.2, size: 7, shape: "star", drag: 2.1 });
    this.particles.burst(logoX, logoY, 3, { colors: ["#ffffff", "#7dd3fc"], speed: 0, life: 0.75, size: logoW * 0.048, shape: "ring" });
    void d.tween(fx, { flash: 0 }, 0.42, ease.out);
    void d.tween(fx, { logoScale: 1 }, 0.65, ease.outBack);
    await d.wait(0.35);

    for (const name of HERO_NAMES) {
      void d.tween(this.fighters[name], { entered: 1 }, 0.64, ease.outCubic).then(
        () => {
          this.stage.shake(5);
          const fighter = this.fighters[name].actor;
          this.particles.burst(fighter.x, this.stage.vh, 16, {
            colors: ["#cbd5e1", "#94a3b8"],
            speed: 260,
            life: 0.6,
            size: 6,
            angle: -Math.PI / 2,
            spread: 1.2,
            gravity: 300,
          });
          audio.sfx.bonk();
        },
        () => {},
      );
      await d.wait(0.16);
    }
    await d.wait(0.55);
    this.events.onReady();
  }

  private async lockIn(hero: HeroName) {
    const d = this.director;
    const fighter = this.fighters[hero];
    const other = this.fighters[hero === "alex" ? "lu" : "alex"];
    const { color } = HEROES[hero];
    other.actor.talking = false;
    fighter.actor.talking = false;
    audio.sfx.pick();
    audio.stopVoice();
    const annLang = i18n.getSpeechLang();
    void audio.speakLine("announcer", hero, i18n.script(annLang).announcer[hero], annLang);
    this.fx.flash = 0.85;
    this.stage.shake(16);
    fighter.actor.flash = 1;
    fighter.actor.grin = 0.9;
    fighter.hopSpeed = fighter.actor.height * 0.5;
    const cx = fighter.actor.x;
    const cy = this.stage.vh * 0.45;
    this.particles.burst(cx, cy, 80, {
      colors: [color, "#ffffff", "#fde047"],
      speed: this.stage.vh * 1.3,
      life: 1,
      size: 8,
      shape: "star",
      drag: 2,
    });
    this.particles.burst(cx, cy, 3, { colors: [color, "#ffffff"], speed: 0, life: 0.8, size: this.stage.vh * 0.05, shape: "ring" });
    void d.tween(this.fx, { flash: 0 }, 0.45, ease.out);
    void d.tween(fighter.actor, { flash: 0 }, 0.5, ease.out);
    void d.tween(other, { leave: 1 }, 0.5, ease.inCubic);
    void d.tween(this.fx, { logoOut: 1 }, 0.55, ease.inCubic);
    void d.tween(fighter, { chosen: 1 }, 0.9, ease.inOutCubic);
    // Let the announcer finish the name before the fighter answers.
    await d.wait(1.15);
    audio.stopVoice();
    const pickLang = i18n.getSpeechLang();
    fighter.actor.grin = 0;
    fighter.actor.talking = true;
    await audio.speakLine(hero, "pick", i18n.script(pickLang).heroOnly[hero].pick, pickLang);
    fighter.actor.talking = false;
    await d.wait(0.25);
    this.events.onPicked(hero);
  }

  /* ------------------------------------------------------------------- layout */

  private layout() {
    const { vw, vh } = this.stage;
    const wide = vw > vh * 1.05;
    // Fighting-game size, but always head to toe: the feet stand just above the bottom edge and the
    // face stays clear of the HUD row even when highlighted (6% taller), so no screen shape crops
    // them at the waist or knees.
    // On wide screens the feet also clear the attribution badge in the bottom-left corner.
    const feet = wide ? vh - Math.max(vh * 0.02, 44) : vh * 0.985;
    const charH = wide ? Math.min(vh * 0.86, (feet - Math.min(66, vh * 0.1)) / 1.06, vw * 0.6) : Math.min(vh * 0.72, (vw * 0.47) / 0.33);
    const sideX = wide ? Math.max(vw * 0.165, charH * 0.165) : vw * 0.27;
    let logoW = wide ? Math.min(vw - (sideX + charH * 0.15) * 2, vh * 0.96) : vw * 0.88;
    if (wide) {
      // The highlighted fighter grows 6% and leans in: the wordmark ends short of his painted body.
      const reach = (actor: Actor, inner: (s: { left: number; right: number }) => number) =>
        actor.height > 0 ? inner(actor.bodySpan) / actor.height : 0.2;
      const hovered = charH * 1.06;
      const lean = vw * 0.016 + vw * 0.007;
      const luInner = vw - sideX - lean - reach(this.fighters.lu.actor, (s) => -s.left) * hovered;
      const alexInner = sideX + lean + reach(this.fighters.alex.actor, (s) => s.right) * hovered;
      const half = Math.min(luInner - vw / 2, vw / 2 - alexInner) - 14;
      if (half > 0) logoW = Math.min(logoW, half * 2);
    }
    const logoH = (logoW * this.logo.naturalHeight) / this.logo.naturalWidth;
    // Short landscape screens: the wordmark's top (with its drift) stays clear of the HUD row,
    // whose pills reach 58px down (14px inset + 44px touch buttons).
    const logoY = wide ? Math.max(vh * 0.2, HUD_ROW_BOTTOM + 12 + logoH / 2) : Math.max(logoH * 1.3 + 48, (feet - charH) * 0.5);
    return { wide, charH, feet, sideX, logoW, logoH, logoX: vw / 2, logoY, unit: Math.max(3, Math.round(vh / 170)) };
  }

  /** The shooting star's path: far corner of the sky (u = 0) down to the top-right of HERE (u = 1). */
  private cometPoint(u: number, L: ReturnType<TitleScene["layout"]>) {
    const { vw, vh } = this.stage;
    const from = { x: vw * 1.12, y: -vh * 0.12 };
    const via = { x: vw * 0.88, y: vh * 0.06 };
    const to = { x: L.logoX + L.logoW * 0.42, y: L.logoY - L.logoH * 0.14 };
    const a = (1 - u) * (1 - u);
    const b = 2 * u * (1 - u);
    const c = u * u;
    return { x: a * from.x + b * via.x + c * to.x, y: a * from.y + b * via.y + c * to.y };
  }

  /* -------------------------------------------------------------------- frame */

  private frame(dt: number, clockDt: number) {
    const { stage } = this;
    const ctx = stage.back;
    stage.clear(ctx);
    if (!this.loaded) return;
    // The intro runs on the wall clock: on a slow machine it drops frames instead of slowing down.
    this.director.update(clockDt);
    const { vw, vh, time } = stage;
    const L = this.layout();
    this.look.x = approach(this.look.x, this.pointer.x, 4, dt);
    this.look.y = approach(this.look.y, this.pointer.y, 4, dt);

    this.drawSky(ctx, dt, L);
    this.drawLogo(ctx, L);

    const focus = Math.max(this.fighters.alex.hover, this.fighters.lu.hover);
    stage.useScreen(ctx);
    ctx.fillStyle = `rgba(3, 5, 18, ${0.34 * focus})`;
    ctx.fillRect(-40, -40, vw + 80, vh + 80);
    for (const name of HERO_NAMES) this.drawWedge(ctx, name);

    for (const name of HERO_NAMES) this.updateFighter(name, dt, L);
    const order = [...HERO_NAMES].sort((a, b) => this.fighters[a].hover - this.fighters[b].hover);
    for (const name of order) this.fighters[name].actor.draw(ctx, time);

    this.particles.update(dt);
    this.particles.draw(ctx);
    vignette(ctx, vw, vh, 0.62);

    const { fade, flash } = this.fx;
    if (flash > 0.01) {
      ctx.fillStyle = `rgba(255,255,255,${flash})`;
      ctx.fillRect(-40, -40, vw + 80, vh + 80);
    }
    if (fade > 0.01) {
      ctx.fillStyle = `rgba(2,3,10,${fade})`;
      ctx.fillRect(-40, -40, vw + 80, vh + 80);
    }
  }

  private drawSky(ctx: CanvasRenderingContext2D, dt: number, L: ReturnType<TitleScene["layout"]>) {
    const { stage, bg } = this;
    const { vw, vh, time, dpr } = stage;
    const s = Math.max(vw / bg.naturalWidth, vh / bg.naturalHeight) * 1.05;
    const ox = (vw - bg.naturalWidth * s) / 2 - this.look.x * vw * 0.011;
    const oy = (vh - bg.naturalHeight * s) / 2 - this.look.y * vh * 0.008;
    ctx.setTransform(s * dpr, 0, 0, s * dpr, ox * dpr, oy * dpr);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(bg, 0, 0);
    drawWater(ctx, bg, time, 0.705);
    drawStars(ctx, this.stars, time, 0, 0, bg.naturalWidth, bg.naturalHeight * 0.27, 2.2);
    drawStars(ctx, this.glints, time * 1.6, 0, bg.naturalHeight * 0.76, bg.naturalWidth, bg.naturalHeight * 0.22, 2, "#ecfeff");

    // Little Aggy-coloured shooting stars keep crossing the sky behind everything.
    stage.useScreen(ctx);
    this.nextComet -= dt;
    if (this.nextComet <= 0 && this.fx.logoScale > 0.9) {
      this.nextComet = 3.6 + Math.random() * 4.5;
      const leftward = Math.random() < 0.6;
      const speed = vw * (0.24 + Math.random() * 0.14);
      this.comets.push({
        x: leftward ? vw * (0.45 + Math.random() * 0.6) : vw * (Math.random() * 0.5 - 0.05),
        y: -vh * 0.03 + Math.random() * vh * 0.05,
        vx: (leftward ? -1 : 1) * speed,
        vy: speed * (0.2 + Math.random() * 0.16),
        age: 0,
        life: 1.65 + Math.random() * 0.55,
        trail: new Trail(0.65, Math.max(2, L.unit * 0.6)),
      });
    }
    for (const comet of this.comets) {
      comet.age += dt;
      comet.x += comet.vx * dt;
      comet.y += comet.vy * dt;
      comet.trail.update(dt);
      const alpha = clamp(Math.min(comet.age * 6, (comet.life - comet.age) * 3), 0, 1);
      if (comet.age < comet.life) comet.trail.add(comet.x, comet.y);
      ctx.globalAlpha = alpha;
      comet.trail.draw(ctx);
      ctx.globalAlpha = alpha;
      glow(ctx, comet.x, comet.y, L.unit * 9, "rgba(190,230,255,0.9)", alpha);
      const size = L.unit * 6.5;
      ctx.save();
      ctx.translate(comet.x, comet.y);
      ctx.rotate(Math.atan2(comet.vy, comet.vx) + Math.PI / 2);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.aggy.idle, -size / 2, -size / 2, size, (size * this.aggy.h) / this.aggy.w);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    this.comets = this.comets.filter((comet) => comet.age < comet.life + 0.6);
  }

  private drawLogo(ctx: CanvasRenderingContext2D, L: ReturnType<TitleScene["layout"]>) {
    const { stage, logo, fx } = this;
    const { time, vh } = stage;
    const band = Math.max(4, L.unit * 1.5);
    const driftX = -this.look.x * stage.vw * 0.006;
    const driftY = -this.look.y * vh * 0.006 + Math.sin(time * 0.9) * vh * 0.006 - fx.logoOut * vh * 0.6;
    ctx.save();
    ctx.translate(driftX, driftY);
    ctx.globalAlpha = 1 - fx.logoOut;

    const flying = fx.cometAt < 1;
    const head = fx.cometAt;
    const steps = 160;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      if (u > head) break;
      const fromHead = head - u;
      const strength = flying
        ? clamp(1 - fromHead / 0.58, 0, 1)
        : Math.pow(u, 1.7) * fx.tail * (0.72 + 0.28 * Math.sin(time * 5 - u * 22));
      if (strength < 0.02) continue;
      const p = this.cometPoint(u, L);
      const q = this.cometPoint(Math.min(1, u + 0.01), L);
      const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const nx = -(q.y - p.y) / len;
      const ny = (q.x - p.x) / len;
      ctx.globalAlpha = strength * (1 - fx.logoOut);
      RAINBOW.forEach((color, c) => {
        const off = (c - 2) * band * (0.5 + 0.5 * u);
        ctx.fillStyle = color;
        ctx.fillRect(Math.round((p.x + nx * off) / band) * band, Math.round((p.y + ny * off) / band) * band, band, band);
      });
    }
    ctx.globalAlpha = 1 - fx.logoOut;

    if (flying && head > 0.01) {
      const p = this.cometPoint(head, L);
      const prev = this.cometPoint(Math.max(0, head - 0.02), L);
      const angle = Math.atan2(p.y - prev.y, p.x - prev.x);
      glow(ctx, p.x, p.y, L.logoW * 0.24, "rgba(255,255,255,0.95)");
      glow(ctx, p.x, p.y, L.logoW * 0.45, "rgba(96,165,250,0.65)");
      const size = L.logoW * (0.11 + 0.04 * head);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle + Math.PI / 2 + Math.sin(time * 12) * 0.12);
      const aggyFrame = this.aggy.excited ?? this.aggy.idle;
      ctx.drawImage(aggyFrame, -size / 2, -size / 2, size, (size * aggyFrame.naturalHeight) / aggyFrame.naturalWidth);
      ctx.restore();
      if (Math.random() < 0.72) {
        this.particles.emit({
          x: p.x + driftX + (Math.random() - 0.5) * band * 4,
          y: p.y + driftY + (Math.random() - 0.5) * band * 4,
          vx: (prev.x - p.x) * 4 + (Math.random() - 0.5) * 60,
          vy: (prev.y - p.y) * 4 + (Math.random() - 0.5) * 60,
          life: 0.75,
          size: band * 0.9,
          color: RAINBOW[Math.floor(Math.random() * RAINBOW.length)],
          shape: Math.random() < 0.45 ? "star" : "px",
        });
      }
    } else if (fx.tail > 0 && Math.random() < 0.5) {
      const u = 0.25 + Math.random() * 0.75;
      const p = this.cometPoint(u, L);
      this.particles.emit({
        x: p.x + driftX + (Math.random() - 0.5) * band * 6,
        y: p.y + driftY + (Math.random() - 0.5) * band * 6,
        vx: stage.vw * 0.05,
        vy: -vh * 0.03,
        life: 0.9,
        size: band * 0.7,
        color: RAINBOW[Math.floor(Math.random() * RAINBOW.length)],
        shape: Math.random() < 0.3 ? "star" : "px",
      });
    }

    if (fx.logoScale > 0.01) {
      const w = L.logoW * fx.logoScale;
      const h = L.logoH * fx.logoScale;
      const x = L.logoX - w / 2;
      const y = L.logoY - h / 2;
      glow(ctx, L.logoX, L.logoY, L.logoW * 0.56, "rgba(56,189,248,0.24)", fx.logoScale);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(logo, x, y, w, h);
      const sweep = (time % 5.5) / 0.9;
      if (sweep < 1 && fx.logoScale > 0.99) {
        const bx = x + (w + h) * sweep - h * 0.5;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(bx, y);
        ctx.lineTo(bx + w * 0.09, y);
        ctx.lineTo(bx + w * 0.09 - h * 0.5, y + h);
        ctx.lineTo(bx - h * 0.5, y + h);
        ctx.closePath();
        ctx.clip();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.6;
        ctx.drawImage(logo, x, y, w, h);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  private drawWedge(ctx: CanvasRenderingContext2D, name: HeroName) {
    const fighter = this.fighters[name];
    const level = Math.max(fighter.hover, fighter.chosen);
    if (level < 0.01) return;
    const { vw, vh, time } = this.stage;
    const left = name === "alex";
    const { color } = HEROES[name];
    const reach = lerp(0.58, 1.3, fighter.chosen);
    const mirror = (x: number) => (left ? x : vw - x);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(mirror(-40), -40);
    ctx.lineTo(mirror(vw * reach), -40);
    ctx.lineTo(mirror(vw * (reach - 0.16)), vh + 40);
    ctx.lineTo(mirror(-40), vh + 40);
    ctx.closePath();
    ctx.clip();
    const g = ctx.createLinearGradient(mirror(0), 0, mirror(vw * reach), 0);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = 0.5 * level;
    ctx.fillStyle = g;
    ctx.fillRect(-40, -40, vw + 80, vh + 80);
    ctx.globalAlpha = 0.11 * level;
    ctx.fillStyle = "#ffffff";
    const gap = vh * 0.16;
    for (let i = -2; i < 12; i++) {
      const y = ((i * gap - time * vh * 0.5) % (vh * 1.6)) + vh * 1.3;
      ctx.beginPath();
      ctx.moveTo(mirror(-40), y);
      ctx.lineTo(mirror(vw * 0.7), y - vh * 0.42);
      ctx.lineTo(mirror(vw * 0.7), y - vh * 0.42 + gap * 0.22);
      ctx.lineTo(mirror(-40), y + gap * 0.22);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private updateFighter(name: HeroName, dt: number, L: ReturnType<TitleScene["layout"]>) {
    const fighter = this.fighters[name];
    const other = this.fighters[name === "alex" ? "lu" : "alex"];
    const { actor } = fighter;
    const { vw, vh } = this.stage;
    const left = name === "alex";
    const side = left ? -1 : 1;
    fighter.hover = approach(fighter.hover, this.hovered === name ? 1 : 0, 9, dt);

    const base = left ? L.sideX : vw - L.sideX;
    const offstage = side * (1 - fighter.entered + fighter.leave) * (L.sideX + actor.width);
    actor.height = L.charH * (1 + 0.06 * fighter.hover + 0.07 * fighter.chosen);
    actor.x =
      lerp(base, vw / 2, fighter.chosen * (L.wide ? 0.62 : 0.85)) +
      offstage -
      side * vw * 0.016 * fighter.hover +
      this.look.x * vw * 0.007;
    actor.y = L.feet + this.look.y * vh * 0.004;
    actor.shadow = 0.9;
    actor.dim = 0.62 * other.hover * (1 - fighter.hover);
    actor.glowAmount = Math.max(fighter.hover * 0.9, fighter.chosen);
    actor.breathe = 1 + fighter.hover * 1.4;

    if (fighter.hopSpeed !== 0 || actor.lift > 0) {
      actor.lift += fighter.hopSpeed * dt;
      fighter.hopSpeed -= actor.height * 2.6 * dt;
      if (actor.lift <= 0) {
        actor.lift = 0;
        fighter.hopSpeed = 0;
        actor.squash = 0.965;
      }
    }
    actor.squash = approach(actor.squash, 1, 12, dt);
    actor.update(dt);

    if (fighter.hover > 0.5 && Math.random() < dt * 34) {
      const { color } = HEROES[name];
      this.particles.emit({
        x: base + (Math.random() - 0.5) * actor.width * 1.6,
        y: vh + 10,
        vx: (Math.random() - 0.5) * 40,
        vy: -vh * (0.25 + Math.random() * 0.45),
        life: 1.1 + Math.random() * 0.8,
        size: L.unit * (0.8 + Math.random() * 1.2),
        color: Math.random() < 0.3 ? "#ffffff" : color,
        shape: Math.random() < 0.25 ? "star" : "px",
        drag: 0.3,
      });
    }
  }
}
