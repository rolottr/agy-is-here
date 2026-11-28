import type { Lang } from "../../engine/i18n";
import type { LearnedMove } from "../types";
import type { InteractiveTerminalStep, PreflightCheck, TerminalLogEntry } from "../../shared/terminal/types";

export const CH10_PREFLIGHT_CHECKS: PreflightCheck[] = [
  { id: "tsc", cmd: "npx tsc --noEmit", detail: { en: "0 type errors", es: "0 errores de tipos" } },
  { id: "lint", cmd: "npm run lint", detail: { en: "0 warnings", es: "0 avisos" } },
  { id: "i18n", cmd: "check:bilingual", detail: { en: "EN/ES/VAL parity 100%", es: "Paridad EN/ES/VAL 100%" } },
  { id: "mcp", cmd: "check:vet-mcp", detail: { en: "43/43 vet passports ok", es: "43/43 pasaportes vet. ok" } },
  { id: "bundle", cmd: "next build", detail: { en: "Ready-to-publish folder", es: "Carpeta lista para publicar" } },
];

export function buildCh10Steps(lang: Lang): readonly InteractiveTerminalStep[] {
  const outDir = lang === "es" ? "huellas-valencia" : "paws-valencia";
  return [
    {
      id: "ch10-preflight-usage",
      mode: "preflight-usage",
      quotaPct: 34,
      outputDir: outDir,
      headlessCommand: {
        en: 'agy -p "Run final checks & prepare paws-valencia folder for Vercel Drop"',
        es: 'agy -p "Ejecuta las pruebas finales y prepara huellas-valencia para Vercel Drop"',
      },
      checks: CH10_PREFLIGHT_CHECKS,
      hint: {
        en: "Inspect /usage and press Enter to run headless agy -p checks, then Enter to open Vercel Drop",
        es: "Revisa /usage y pulsa Enter para ejecutar agy -p, luego Enter para abrir Vercel Drop",
      },
    },
    {
      id: "ch10-launch-prompt",
      mode: "prompt",
      stage: "prompt",
      suggestion: {
        en: "Add the Valencia Launch Night banner and get paws-valencia ready to publish on Vercel Drop.",
        es: "Añade el banner de Noche de Estreno en Valencia y deja huellas-valencia lista para Vercel Drop.",
      },
      hint: {
        en: "Press Tab to fill the final launch prompt (or type your own), then Enter",
        es: "Pulsa Tab para usar la sugerencia final (o escribe tu idea) y luego Enter",
      },
      planTitle: {
        en: "Plan · Final Launch Folder",
        es: "Plan · Carpeta Final de Estreno",
      },
      requirePlanApproval: false,
      planSteps: [
        {
          step: { en: "Attach Sunset Festival launch banner & live adoption counter", es: "Añadir banner del Festival al Atardecer y contador en vivo" },
          file: "app/launch-banner.tsx",
        },
        {
          step: { en: "Pack finished pages & dog portraits into the website folder", es: "Empaquetar páginas terminadas y retratos en la carpeta web" },
          file: `${outDir}/index.html`,
        },
        {
          step: { en: "Verify folder is ready to drag onto vercel.com/drop", es: "Verificar carpeta lista para soltar en vercel.com/drop" },
          file: `${outDir}/vercel.json`,
        },
      ],
    },
  ];
}

export const CH10_INITIAL_HISTORY: TerminalLogEntry[] = [
  {
    id: "ch10-boot",
    kind: "dim",
    text: {
      en: "Ciutat de les Arts · 20:30 CET · Launch Night · 43/43 shelter dogs ready to meet Valencia",
      es: "Ciudad de las Artes · 20:30 CET · Noche de Estreno · 43/43 perros listos para conocer Valencia",
    },
  },
];

export interface LiveAdoptedDog {
  id: string;
  name: string;
  img: string;
  featured?: boolean;
  barrio: { en: string; es: string };
}

export const CH10_HAPPY_DOGS: readonly LiveAdoptedDog[] = [
  { id: "mia", name: "Mia", img: "/game/dog-happy.webp", featured: true, barrio: { en: "Ruzafa", es: "Ruzafa" } },
  { id: "canela", name: "Canela", img: "/game/dog-canela.webp", barrio: { en: "El Carmen", es: "El Carmen" } },
  { id: "toby", name: "Toby", img: "/game/dog-toby.webp", barrio: { en: "Turia Park", es: "Turia" } },
  { id: "bruno", name: "Bruno", img: "/game/dog-bruno.webp", barrio: { en: "Turia Park", es: "Turia" } },
  { id: "chispa", name: "Chispa", img: "/game/dog-chispa.webp", barrio: { en: "Ruzafa", es: "Ruzafa" } },
  { id: "naranjito", name: "Naranjito", img: "/game/dog-naranjito.webp", barrio: { en: "El Carmen", es: "El Carmen" } },
  { id: "luna", name: "Luna", img: "/game/dog-luna.webp", barrio: { en: "Ruzafa", es: "Ruzafa" } },
];

export interface LiveAdoptionPost {
  id: string;
  icon: string;
  text: { en: string; es: string };
  highlight?: boolean;
}

export const CH10_LIVE_ADOPTION_FEED: readonly LiveAdoptionPost[] = [
  {
    id: "feed-mia",
    icon: "🏡",
    highlight: true,
    text: {
      en: "Mia — Adopted by Sofía & Marc in Ruzafa!",
      es: "Mia — ¡Adoptada por Sofía y Marc en Ruzafa!",
    },
  },
  {
    id: "feed-canela",
    icon: "💛",
    text: {
      en: "Canela — Matched with a family in El Carmen!",
      es: "Canela — ¡Emparejada con una familia en El Carmen!",
    },
  },
  {
    id: "feed-toby",
    icon: "🎉",
    text: {
      en: "Toby — Going home near Turia Park tonight!",
      es: "Toby — ¡Se va a casa junto al Parque del Turia esta noche!",
    },
  },
  {
    id: "feed-pack",
    icon: "🐾",
    text: {
      en: "Bruno, Chispa, Naranjito & Luna — Forever homes found!",
      es: "Bruno, Chispa, Naranjito y Luna — ¡Encontraron su hogar para siempre!",
    },
  },
];

export interface Ch10Copy {
  card: { kicker: string; title: string; sub: string };
  caption: string;
  drop: {
    barTitle: string;
    explainerTag: string;
    explainerNote: string;
    dragBanner: string;
    /** Touch screens: drag the folder chip with a finger, or tap the button. */
    dragBannerTouch: string;
    dragArrowLabel: string;
    folderName: string;
    folderPath: string;
    folderMeta: string;
    dragChipHint: string;
    dragChipHintTouch: string;
    dropzoneTitle: string;
    dropzoneSub: string;
    dropzoneSubTouch: string;
    dropBtn: string;
    downloadZipBtn: string;
    packagingZipPill: string;
    downloadedZipPill: string;
    openVercelDropBtn: string;
    stageUpload: string;
    stageSsl: string;
    stageEdge: string;
    liveUrl: string;
    liveBadge: string;
    appsCounterLabel: string;
    adoptedGridTitle: string;
    liveFeedTitle: string;
    openDiplomaBtn: string;
  };
  share: {
    title: string;
    subtitle: string;
    ogAlt: string;
    shareText: (heroName: string) => string;
    xBtn: string;
    linkedinBtn: string;
    whatsappBtn: string;
    nativeBtn: string;
    copyBtn: string;
    copiedPill: string;
    copyFailed: string;
    dropPromptLabel: string;
  };
  complete: {
    kicker: string;
    title: string;
    sub: string;
    learned: LearnedMove[];
  };
}

export const CH10_COPY: Record<Lang, Ch10Copy> = {
  en: {
    card: {
      kicker: "Chapter 10 · Grand Finale",
      title: "Valencia Launch Night",
      sub: "Final checks, instant Vercel Drop, and 43 forever homes.",
    },
    caption: "Valencia · Ciutat de les Arts Sunset Festival · 20:30",
    drop: {
      barTitle: "vercel.com/drop",
      explainerTag: "Your laptop → The whole internet",
      explainerNote:
        "Until now, Paws only ran on our laptop. Drag your finished website folder into Vercel Drop to publish a public link in seconds — zero server setup!",
      dragBanner: "👉 Drag the paws-valencia/ folder into the Vercel Drop box below (or press Enter ⏎)!",
      dragBannerTouch: "👉 Drag the paws-valencia/ folder into the Vercel Drop box below, or tap Drop & Publish!",
      dragArrowLabel: "Drag here",
      folderName: "paws-valencia/",
      folderPath: "paws-valencia",
      folderMeta: "Complete Paws web app · 43 dogs · 9 portraits · EN / ES / VAL",
      dragChipHint: "Grab & drag paws-valencia/ into the box →",
      dragChipHintTouch: "Hold & drag paws-valencia/ into the box ↓",
      dropzoneTitle: "Drop paws-valencia/ right here to go live",
      dropzoneSub: "Release the folder inside this box — or click / press Enter ⏎ to publish in seconds!",
      dropzoneSubTouch: "Drop the folder inside this box — or tap the button to publish in seconds!",
      dropBtn: "Drop & Publish paws-valencia/ ⏎",
      downloadZipBtn: "Download paws-valencia.zip",
      packagingZipPill: "Packaging paws-valencia.zip…",
      downloadedZipPill: "✓ paws-valencia.zip downloaded!",
      openVercelDropBtn: "Open vercel.com/drop ↗",
      stageUpload: "Uploading paws-valencia/ to Vercel Drop…",
      stageSsl: "Creating a public web link for all of Valencia…",
      stageEdge: "Zero server setup — opening our live website for everyone!",
      liveUrl: "https://paws-valencia.vercel.app",
      liveBadge: "🌍 Live on the Web for All of Valencia!",
      appsCounterLabel: "Shelter dogs receiving adoption applications tonight",
      adoptedGridTitle: "Happy Dogs Finding Forever Homes Tonight",
      liveFeedTitle: "Live Valencia Adoptions",
      openDiplomaBtn: "Share Your Launch! ⏎",
    },
    share: {
      title: "Share AGY IS HERE",
      subtitle: "Learn Antigravity by rescuing Valencia's lost dogs",
      ogAlt: "AGY IS HERE social banner featuring Nick, Lu, Mia, and Agy in Valencia",
      shareText: (heroName) =>
        `I just completed AGY IS HERE as ${heroName} — rescued Mia and matched 43/43 Valencia shelter dogs with Antigravity! 🐾✨`,
      xBtn: "Share on 𝕏",
      linkedinBtn: "LinkedIn",
      whatsappBtn: "WhatsApp",
      nativeBtn: "Share…",
      copyBtn: "Copy Link",
      copiedPill: "Copied!",
      copyFailed: "Copy failed",
      dropPromptLabel: "Publish your custom Paws Valencia site:",
    },
    complete: {
      kicker: "Grand Finale Complete · 10 / 10",
      title: "Paws Valencia is LIVE!",
      sub: "43/43 shelter dogs have adoption applications, Mia found her forever home, and you mastered every Antigravity superpower.",
      learned: [
        {
          id: "usage",
          icon: "memory",
          keys: "/usage",
          what: "Check your session budget across Neon, Hydrogen, and Gemini 4 Carbon before launch.",
        },
        {
          id: "headless",
          icon: "terminal",
          keys: 'agy -p "..."',
          what: "Run one-shot automated checks and prepare your finished app folder from the command line.",
        },
        {
          id: "drop",
          icon: "rocket",
          keys: "Vercel Drop",
          what: "Drag your finished folder onto vercel.com/drop to publish a public website link in seconds — zero server setup.",
        },
      ],
    },
  },
  es: {
    card: {
      kicker: "Capítulo 10 · Gran Final",
      title: "Noche de estreno",
      sub: "Pruebas finales, publicación instantánea en Vercel Drop y 43 hogares.",
    },
    caption: "Valencia · Festival al Atardecer · Ciudad de las Artes · 20:30",
    drop: {
      barTitle: "vercel.com/drop",
      explainerTag: "Tu portátil → Todo internet",
      explainerNote:
        "Hasta ahora Huellas solo vivía en nuestro portátil. Arrastra la carpeta de tu web a Vercel Drop para publicarla con un enlace público en segundos — ¡sin configurar servidores!",
      dragBanner: "👉 ¡Arrastra la carpeta huellas-valencia/ a la caja de Vercel Drop de abajo (o pulsa Enter ⏎)!",
      dragBannerTouch: "👉 ¡Arrastra la carpeta huellas-valencia/ a la caja de Vercel Drop de abajo, o toca Soltar y publicar!",
      dragArrowLabel: "Arrastra aquí",
      folderName: "huellas-valencia/",
      folderPath: "huellas-valencia",
      folderMeta: "Web completa de Huellas · 43 perros · 9 retratos · EN / ES / VAL",
      dragChipHint: "Agarra y arrastra huellas-valencia/ a la caja →",
      dragChipHintTouch: "Mantén pulsado y arrastra huellas-valencia/ a la caja ↓",
      dropzoneTitle: "Suelta huellas-valencia/ aquí para salir en vivo",
      dropzoneSub: "Suelta la carpeta en esta caja — ¡o haz clic / pulsa Enter ⏎ para publicar en segundos!",
      dropzoneSubTouch: "Suelta la carpeta en esta caja — ¡o toca el botón para publicar en segundos!",
      dropBtn: "Soltar y publicar huellas-valencia/ ⏎",
      downloadZipBtn: "Descargar huellas-valencia.zip",
      packagingZipPill: "Empaquetando huellas-valencia.zip…",
      downloadedZipPill: "✓ ¡huellas-valencia.zip descargado!",
      openVercelDropBtn: "Abrir vercel.com/drop ↗",
      stageUpload: "Subiendo huellas-valencia/ a Vercel Drop…",
      stageSsl: "Creando un enlace público para toda Valencia…",
      stageEdge: "Sin configurar servidores — ¡abriendo nuestra web en vivo para todos!",
      liveUrl: "https://huellas-valencia.vercel.app",
      liveBadge: "🌍 ¡Ya disponible en internet para toda Valencia!",
      appsCounterLabel: "Perros del refugio recibiendo solicitudes de adopción esta noche",
      adoptedGridTitle: "Perros Felices Encontrando Hogar Esta Noche",
      liveFeedTitle: "Adopciones en Vivo en Valencia",
      openDiplomaBtn: "¡Comparte tu estreno! ⏎",
    },
    share: {
      title: "Comparte AGY IS HERE",
      subtitle: "Aprende Antigravity rescatando a los perros perdidos de Valencia",
      ogAlt: "Banner oficial de AGY IS HERE con Nick, Lu, Mia y Agy en Valencia",
      shareText: (heroName) =>
        `¡Acabo de completar AGY IS HERE con ${heroName}: rescatamos a Mia y encontramos hogar a 43/43 perros del refugio de Valencia con Antigravity! 🐾✨`,
      xBtn: "Compartir en 𝕏",
      linkedinBtn: "LinkedIn",
      whatsappBtn: "WhatsApp",
      nativeBtn: "Compartir…",
      copyBtn: "Copiar enlace",
      copiedPill: "¡Copiado!",
      copyFailed: "Error al copiar",
      dropPromptLabel: "Publica tu web personalizada de Huellas Valencia:",
    },
    complete: {
      kicker: "Gran Final Completado · 10 / 10",
      title: "¡Huellas Valencia está EN VIVO!",
      sub: "43/43 perros tienen solicitudes de adopción, Mia encontró su hogar para siempre y has dominado todos los superpoderes de Antigravity.",
      learned: [
        {
          id: "usage",
          icon: "memory",
          keys: "/usage",
          what: "Consulta tu cuota de sesión en Neon, Hydrogen y Gemini 4 Carbon antes de publicar.",
        },
        {
          id: "headless",
          icon: "terminal",
          keys: 'agy -p "..."',
          what: "Ejecuta comprobaciones automáticas y prepara tu carpeta terminada desde la terminal.",
        },
        {
          id: "drop",
          icon: "rocket",
          keys: "Vercel Drop",
          what: "Suelta tu carpeta terminada en vercel.com/drop para crear un enlace web público en segundos, sin servidores.",
        },
      ],
    },
  },
};
