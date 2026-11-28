export type SpriteName =
  | "alex"
  | "lu"
  | "dog"
  | "aggy"
  | "elena"
  | "carmen"
  | "drone-architect"
  | "drone-builder"
  | "drone-i18n"
  | "drone-auditor"
  | "drone-verifier";
export type HeroName = "alex" | "lu";

export const SCENE_BACKGROUNDS = {
  night: "/game/bg-night.webp",
  studio: "/game/bg-studio.webp",
  studioDay: "/game/bg-studio-day.webp",
  cafeRuzafa: "/game/bg-cafe-ruzafa.webp",
  shelter: "/game/bg-shelter.webp",
  vetClinic: "/game/bg-vet-clinic.webp",
  turiaFestival: "/game/bg-turia-festival.webp",
} as const;

export type SceneBackgroundKey = keyof typeof SCENE_BACKGROUNDS;

export const SHELTER_DOG_PORTRAITS = {
  canela: "/game/dog-canela.webp",
  toby: "/game/dog-toby.webp",
  bruno: "/game/dog-bruno.webp",
  chispa: "/game/dog-chispa.webp",
  naranjito: "/game/dog-naranjito.webp",
  luna: "/game/dog-luna.webp",
} as const;

export type ShelterDogKey = keyof typeof SHELTER_DOG_PORTRAITS;

export interface Sprite {
  name: SpriteName;
  idle: HTMLImageElement;
  talk: HTMLImageElement;
  talkMid: HTMLImageElement;
  blink: HTMLImageElement;
  walk?: HTMLImageElement[];
  kneel?: HTMLImageElement;
  kneelTalk?: HTMLImageElement;
  bandage?: HTMLImageElement;
  carry?: HTMLImageElement[];
  phone?: HTMLImageElement;
  limp?: HTMLImageElement;
  bandaged?: HTMLImageElement;
  bandagedTalk?: HTMLImageElement;
  excited?: HTMLImageElement;
  happy?: HTMLImageElement;
  curious?: HTMLImageElement;
  sleepy?: HTMLImageElement;
  bandagedHappy?: HTMLImageElement;
  bandagedCurious?: HTMLImageElement;
  bandagedSleepy?: HTMLImageElement;
  /** Default idle dimensions in source pixels. */
  w: number;
  h: number;
  /** Relative drawn height of special poses compared to standing idle so head sizes stay identical. */
  poseScale: {
    walk: number;
    kneel: number;
    bandage: number;
    carry: number;
    phone: number;
    limp: number;
    bandaged: number;
    excited: number;
    happy: number;
    curious: number;
    sleepy: number;
  };
  /** A flat-colour copy of a frame's outline, for glows, dimming and hit flashes. */
  silhouette(color: string, frame?: HTMLImageElement): HTMLCanvasElement;
}

const POSE_SCALES: Record<SpriteName, Sprite["poseScale"]> = {
  alex: { walk: 1.0, kneel: 0.76, bandage: 0.76, carry: 1.0, phone: 1.0, limp: 1, bandaged: 1, excited: 1, happy: 1, curious: 1, sleepy: 1 },
  lu: { walk: 1.0, kneel: 0.76, bandage: 0.76, carry: 1.0, phone: 1.0, limp: 1, bandaged: 1, excited: 1, happy: 1, curious: 1, sleepy: 1 },
  dog: { walk: 0.88, kneel: 1, bandage: 1, carry: 1, phone: 1, limp: 0.96, bandaged: 1.0, excited: 1, happy: 1, curious: 1, sleepy: 1 },
  aggy: { walk: 1, kneel: 1, bandage: 1, carry: 1, phone: 1, limp: 1, bandaged: 1, excited: 1.08, happy: 1, curious: 1, sleepy: 1 },
  elena: { walk: 1.0, kneel: 0.76, bandage: 0.76, carry: 1.0, phone: 1.0, limp: 1, bandaged: 1, excited: 1, happy: 1, curious: 1, sleepy: 1 },
  carmen: { walk: 1.0, kneel: 0.76, bandage: 0.76, carry: 1.0, phone: 1.0, limp: 1, bandaged: 1, excited: 1, happy: 1, curious: 1, sleepy: 1 },
  "drone-architect": { walk: 1, kneel: 1, bandage: 1, carry: 1, phone: 1, limp: 1, bandaged: 1, excited: 1, happy: 1, curious: 1, sleepy: 1 },
  "drone-builder": { walk: 1, kneel: 1, bandage: 1, carry: 1, phone: 1, limp: 1, bandaged: 1, excited: 1, happy: 1, curious: 1, sleepy: 1 },
  "drone-i18n": { walk: 1, kneel: 1, bandage: 1, carry: 1, phone: 1, limp: 1, bandaged: 1, excited: 1, happy: 1, curious: 1, sleepy: 1 },
  "drone-auditor": { walk: 1, kneel: 1, bandage: 1, carry: 1, phone: 1, limp: 1, bandaged: 1, excited: 1, happy: 1, curious: 1, sleepy: 1 },
  "drone-verifier": { walk: 1, kneel: 1, bandage: 1, carry: 1, phone: 1, limp: 1, bandaged: 1, excited: 1, happy: 1, curious: 1, sleepy: 1 },
};

const images = new Map<string, Promise<HTMLImageElement>>();

export function loadImage(src: string): Promise<HTMLImageElement> {
  let pending = images.get(src);
  if (!pending) {
    pending = new Promise((resolve, reject) => {
      const image = new Image();
      image.decoding = "async";
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`could not load ${src}`));
      image.src = src;
    });
    images.set(src, pending);
  }
  return pending;
}

function loadOptional(src: string): Promise<HTMLImageElement | undefined> {
  return loadImage(src).catch(() => undefined);
}

const sprites = new Map<SpriteName, Promise<Sprite>>();

const SPRITES_WITHOUT_MID_BLINK = new Set<SpriteName>([
  "drone-architect",
  "drone-builder",
  "drone-i18n",
  "drone-auditor",
  "drone-verifier",
]);

export function loadSprite(name: SpriteName): Promise<Sprite> {
  let pending = sprites.get(name);
  if (!pending) {
    pending = (async () => {
      const hasMidAndBlink = !SPRITES_WITHOUT_MID_BLINK.has(name);
      const hasTalkMid = hasMidAndBlink && name !== "dog";
      const [idle, talk, talkMidOpt, blinkOpt] = await Promise.all([
        loadImage(`/game/${name}-idle.webp`),
        loadImage(`/game/${name}-talk.webp`),
        hasTalkMid ? loadOptional(`/game/${name}-talk-mid.webp`) : Promise.resolve(undefined),
        hasMidAndBlink ? loadOptional(`/game/${name}-blink.webp`) : Promise.resolve(undefined),
      ]);

      let walk: HTMLImageElement[] | undefined;
      let kneel: HTMLImageElement | undefined;
      let kneelTalk: HTMLImageElement | undefined;
      let bandage: HTMLImageElement | undefined;
      let carry: HTMLImageElement[] | undefined;
      let phone: HTMLImageElement | undefined;
      let limp: HTMLImageElement | undefined;
      let bandaged: HTMLImageElement | undefined;
      let bandagedTalk: HTMLImageElement | undefined;
      let excited: HTMLImageElement | undefined;
      let happy: HTMLImageElement | undefined;
      let curious: HTMLImageElement | undefined;
      let sleepy: HTMLImageElement | undefined;
      let bandagedHappy: HTMLImageElement | undefined;
      let bandagedCurious: HTMLImageElement | undefined;
      let bandagedSleepy: HTMLImageElement | undefined;

      if (name === "alex" || name === "lu") {
        const [w1, w2, w3, w4, kn, knt, bd, c1, c2, c3, c4, ph] = await Promise.all([
          loadOptional(`/game/${name}-walk1.webp`),
          loadOptional(`/game/${name}-walk2.webp`),
          loadOptional(`/game/${name}-walk3.webp`),
          loadOptional(`/game/${name}-walk4.webp`),
          loadOptional(`/game/${name}-kneel.webp`),
          loadOptional(`/game/${name}-kneel-talk.webp`),
          loadOptional(`/game/${name}-bandage.webp`),
          loadOptional(`/game/${name}-carry1.webp`),
          loadOptional(`/game/${name}-carry2.webp`),
          loadOptional(`/game/${name}-carry3.webp`),
          loadOptional(`/game/${name}-carry4.webp`),
          loadOptional(`/game/${name}-phone.webp`),
        ]);
        const wf = [w1, w2, w3, w4].filter((x): x is HTMLImageElement => Boolean(x));
        if (wf.length) walk = wf;
        kneel = kn;
        kneelTalk = knt ?? kn;
        bandage = bd ?? kn;
        const cf = [c1, c2, c3, c4].filter((x): x is HTMLImageElement => Boolean(x));
        if (cf.length) carry = cf;
        phone = ph;
      } else if (name === "dog") {
        const [w1, w2, lp, bg, bgt, hp, ct, sl, bhp, bct, bsl] = await Promise.all([
          loadOptional(`/game/dog-walk1.webp`),
          loadOptional(`/game/dog-walk2.webp`),
          loadOptional(`/game/dog-limp.webp`),
          loadOptional(`/game/dog-bandaged.webp`),
          loadOptional(`/game/dog-bandaged-talk.webp`),
          loadOptional(`/game/dog-happy.webp`),
          loadOptional(`/game/dog-tilt.webp`),
          loadOptional(`/game/dog-sleepy.webp`),
          loadOptional(`/game/dog-bandaged-happy.webp`),
          loadOptional(`/game/dog-bandaged-tilt.webp`),
          loadOptional(`/game/dog-bandaged-sleepy.webp`),
        ]);
        const wf = [w1, w2].filter((x): x is HTMLImageElement => Boolean(x));
        if (wf.length) walk = wf;
        limp = lp;
        bandaged = bg;
        bandagedTalk = bgt ?? bg;
        happy = hp;
        curious = ct;
        sleepy = sl;
        bandagedHappy = bhp;
        bandagedCurious = bct;
        bandagedSleepy = bsl;
      } else if (name === "aggy") {
        excited = await loadOptional(`/game/aggy-excited.webp`);
      }

      const tints = new Map<string, HTMLCanvasElement>();
      return {
        name,
        idle,
        talk,
        talkMid: talkMidOpt ?? talk,
        blink: blinkOpt ?? idle,
        walk,
        kneel,
        kneelTalk,
        bandage,
        carry,
        phone,
        limp,
        bandaged,
        bandagedTalk,
        excited,
        happy,
        curious,
        sleepy,
        bandagedHappy,
        bandagedCurious,
        bandagedSleepy,
        w: idle.naturalWidth,
        h: idle.naturalHeight,
        poseScale: POSE_SCALES[name],
        silhouette(color: string, frame: HTMLImageElement = idle) {
          const key = `${color}|${frame.src}`;
          let canvas = tints.get(key);
          if (!canvas) {
            canvas = document.createElement("canvas");
            canvas.width = frame.naturalWidth;
            canvas.height = frame.naturalHeight;
            const ctx = canvas.getContext("2d")!;
            ctx.drawImage(frame, 0, 0);
            ctx.globalCompositeOperation = "source-in";
            ctx.fillStyle = color;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            tints.set(key, canvas);
          }
          return canvas;
        },
      };
    })();
    sprites.set(name, pending);
  }
  return pending;
}

export const HEROES: Record<HeroName, { name: string; displayName: string; handle: string; color: string; deep: string }> = {
  alex: { name: "NICK", displayName: "Nick", handle: "nick", color: "#38bdf8", deep: "#0b4a7a" },
  lu: { name: "LU", displayName: "Lu", handle: "lu", color: "#f472b6", deep: "#831843" },
};

export const NPCS = {
  aggy: { name: "AGY", color: "#fbbf24" },
  elena: { name: "ELENA", color: "#fb923c" },
  carmen: { name: "DRA. CARMEN", color: "#2dd4bf", nameEn: "DR. CARMEN", nameEs: "DRA. CARMEN" },
  "drone-architect": { name: "@architect", color: "#22d3ee" },
  "drone-builder": { name: "@builder", color: "#fb923c" },
  "drone-i18n": { name: "@i18n", color: "#34d399" },
  "drone-auditor": { name: "@auditor", color: "#c084fc" },
  "drone-verifier": { name: "@verifier", color: "#f43f5e" },
} as const;
