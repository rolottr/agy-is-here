"use client";

import dynamic from "next/dynamic";
import { createElement } from "react";
import { Chapter1 } from "../chapter1/Chapter1";
import {
  type BilingualText,
  CHAPTER_IDS,
  type ChapterEntry,
  type ChapterId,
  type ChapterMeta,
} from "./types";

/**
 * A label whose desktop text names a key ("Shift+Tab Plan") and whose touch text names the feature
 * ("Plan mode"): read at render time, so the chapter map shows the right one on each device.
 */
function touchAware(desktop: BilingualText, touch: BilingualText): BilingualText {
  const onTouch = () =>
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;
  return {
    get en() {
      return onTouch() ? touch.en : desktop.en;
    },
    get es() {
      return onTouch() ? touch.es : desktop.es;
    },
  };
}

const chapterLoading = () => createElement("div", { className: "game" });

const Chapter2 = dynamic(() => import("./ch2/Chapter2").then((m) => m.Chapter2), {
  ssr: false,
  loading: chapterLoading,
});
const Chapter3 = dynamic(() => import("./ch3/Chapter3").then((m) => m.Chapter3), {
  ssr: false,
  loading: chapterLoading,
});
const Chapter4 = dynamic(() => import("./ch4/Chapter4").then((m) => m.Chapter4), {
  ssr: false,
  loading: chapterLoading,
});
const Chapter5 = dynamic(() => import("./ch5/Chapter5").then((m) => m.Chapter5), {
  ssr: false,
  loading: chapterLoading,
});
const Chapter6 = dynamic(() => import("./ch6/Chapter6").then((m) => m.Chapter6), {
  ssr: false,
  loading: chapterLoading,
});
const Chapter7 = dynamic(() => import("./ch7/Chapter7").then((m) => m.Chapter7), {
  ssr: false,
  loading: chapterLoading,
});
const Chapter8 = dynamic(() => import("./ch8/Chapter8").then((m) => m.Chapter8), {
  ssr: false,
  loading: chapterLoading,
});
const Chapter9 = dynamic(() => import("./ch9/Chapter9").then((m) => m.Chapter9), {
  ssr: false,
  loading: chapterLoading,
});
const Chapter10 = dynamic(() => import("./ch10/Chapter10").then((m) => m.Chapter10), {
  ssr: false,
  loading: chapterLoading,
});

const CHAPTER_PREFETCHERS: Partial<Record<ChapterId, () => Promise<unknown>>> = {
  2: () => import("./ch2/Chapter2"),
  3: () => import("./ch3/Chapter3"),
  4: () => import("./ch4/Chapter4"),
  5: () => import("./ch5/Chapter5"),
  6: () => import("./ch6/Chapter6"),
  7: () => import("./ch7/Chapter7"),
  8: () => import("./ch8/Chapter8"),
  9: () => import("./ch9/Chapter9"),
  10: () => import("./ch10/Chapter10"),
};

const prefetchedChapters = new Set<ChapterId>([1]);

/** Triggers a background dynamic import for a code-split chapter chunk so transitions are instant. */
export function prefetchChapter(id: ChapterId): void {
  if (typeof window === "undefined" || prefetchedChapters.has(id)) return;
  const loader = CHAPTER_PREFETCHERS[id];
  if (!loader) return;
  prefetchedChapters.add(id);
  void loader().catch(() => {
    prefetchedChapters.delete(id);
  });
}

const CHAPTER_METAS: Record<ChapterId, ChapterMeta> = {
  1: {
    id: 1,
    slug: "paws",
    accent: "#38bdf8",
    title: { en: "Paws", es: "Huellas" },
    subtitle: {
      en: "A late walk. A lost puppy. One command.",
      es: "Un paseo nocturno. Una perrita perdida. Un comando.",
    },
    setting: {
      en: "Ciutat de les Arts → Ruzafa Studio",
      es: "Ciudad de las Artes → Estudio en Ruzafa",
    },
    timeLabel: { en: "22:47 · Night", es: "22:47 · Noche" },
    concepts: [
      "agy",
      { en: "Folder Trust", es: "Confianza de carpeta" },
      touchAware({ en: "Shift+Tab Plan", es: "Shift+Tab Plan" }, { en: "Plan mode", es: "Modo plan" }),
      { en: "Plain Prompt", es: "Prompt natural" },
      { en: "Keep Planning", es: "Seguir planificando" },
    ],
  },
  2: {
    id: 2,
    slug: "pick-agys-brain",
    accent: "#a78bfa",
    title: { en: "Pick Agy's Brain", es: "Elige el cerebro de Agy" },
    subtitle: {
      en: "Compare models, tune effort, and run /grill-me to launch the Adoption Matchmaker Quiz.",
      es: "Compara modelos, ajusta el esfuerzo y usa /grill-me para crear el Test de Adopción.",
    },
    setting: { en: "Ruzafa Morning Café", es: "Cafetería de Ruzafa" },
    timeLabel: { en: "09:15 · Morning", es: "09:15 · Mañana" },
    concepts: ["/model", "/effort", "/grill-me"],
  },
  3: {
    id: 3,
    slug: "shelter-house-rules",
    accent: "#f97316",
    title: { en: "Shelter House Rules", es: "Reglas del refugio" },
    subtitle: {
      en: "Teach Agy Valencia shelter brand & bilingual conventions with AGENTS.md and /learn.",
      es: "Enseña a Agy el estilo de marca y las reglas bilingües del refugio con AGENTS.md y /learn.",
    },
    setting: { en: "Valencia Dog Shelter HQ", es: "Sede del Refugio de Valencia" },
    timeLabel: { en: "11:30 · Midday", es: "11:30 · Mediodía" },
    concepts: ["AGENTS.md", "GEMINI.md", "/learn"],
  },
  4: {
    id: 4,
    slug: "safe-permissions",
    accent: "#22c55e",
    title: { en: "Safe Permissions", es: "Permisos seguros" },
    subtitle: {
      en: "Block rogue commands with sandboxing and hooks.json while safely importing 40 shelter dogs.",
      es: "Bloquea comandos peligrosos con sandbox y hooks.json al importar 40 perros del refugio.",
    },
    setting: { en: "Ruzafa Studio", es: "Estudio en Ruzafa" },
    timeLabel: { en: "14:20 · Afternoon", es: "14:20 · Tarde" },
    concepts: ["default / auto / plan", "--sandbox", "hooks.json"],
  },
  5: {
    id: 5,
    slug: "vet-records-mcp",
    accent: "#14b8a6",
    title: { en: "Vet Records via MCP", es: "Historial vet con MCP" },
    subtitle: {
      en: "Connect Dr. Carmen's clinic MCP server to add Verified Vet Passport badges to every dog.",
      es: "Conecta el servidor MCP de la Dra. Carmen para verificar las vacunas de cada perro.",
    },
    setting: { en: "Dr. Carmen's Vet Clinic", es: "Clínica Vet. Dra. Carmen" },
    timeLabel: { en: "16:45 · Afternoon", es: "16:45 · Tarde" },
    concepts: ["/mcp", "mcp_config.json", { en: "External Tools", es: "Herramientas externas" }],
  },
  6: {
    id: 6,
    slug: "reusable-rescue-skills",
    accent: "#ec4899",
    title: { en: "Reusable Rescue Skills", es: "Skills reutilizables" },
    subtitle: {
      en: "Create a rescue-card SKILL.md and batch-onboard three new rescued puppies in one shot.",
      es: "Crea una skill rescue-card y genera las fichas de tres cachorros rescatados de una vez.",
    },
    setting: { en: "Turia Park Adoption Fair", es: "Feria de Adopción del Turia" },
    timeLabel: { en: "18:10 · Golden Hour", es: "18:10 · Atardecer" },
    concepts: ["SKILL.md", "/skills", { en: "Progressive Disclosure", es: "Carga progresiva" }],
  },
  7: {
    id: 7,
    slug: "keep-memory-sharp",
    accent: "#eab308",
    title: { en: "Keep Memory Sharp", es: "Memoria al día" },
    subtitle: {
      en: "Ask side questions with /btw, free up context with /compact, and review clean git /diff.",
      es: "Haz preguntas rápidas con /btw, libera contexto con /compact y revisa el /diff.",
    },
    setting: { en: "Late-Night Sprint Studio", es: "Estudio · Sprint Nocturno" },
    timeLabel: { en: "23:40 · Late Night", es: "23:40 · Madrugada" },
    concepts: [{ en: "Context Meter", es: "Medidor de contexto" }, "/btw", "/compact", "/diff"],
  },
  8: {
    id: 8,
    slug: "overnight-polish",
    accent: "#6366f1",
    title: { en: "Overnight Polish", es: "Pulido nocturno" },
    subtitle: {
      en: "Run autonomous /goal loops until 6/6 tests pass and schedule nightly broken-link checks.",
      es: "Lanza /goal hasta pasar 6/6 pruebas en verde y programa chequeos nocturnos con /schedule.",
    },
    setting: { en: "Ruzafa Studio at Dawn", es: "Estudio en Ruzafa al Alba" },
    timeLabel: { en: "06:15 · Dawn", es: "06:15 · Amanecer" },
    concepts: ["/goal", "/schedule", { en: "Verify Loop", es: "Bucle de verificación" }],
  },
  9: {
    id: 9,
    slug: "multi-agent-swarm",
    accent: "#d946ef",
    title: { en: "Multi-Agent Swarm", es: "Enjambre multi-agente" },
    subtitle: {
      en: "Coordinate specialist models on a shared board while a fresh verifier catches a live bug.",
      es: "Coordina modelos especialistas en tablón compartido mientras un verificador caza un bug.",
    },
    setting: { en: "Shelter HQ War Room", es: "Sala de Mando del Refugio" },
    timeLabel: { en: "15:00 · Launch Prep", es: "15:00 · Pre-estreno" },
    concepts: [
      "/swarm",
      { en: "Shared Board", es: "Tablón compartido" },
      { en: "Fresh Verifier", es: "Verificador fresco" },
    ],
  },
  10: {
    id: 10,
    slug: "valencia-launch-night",
    accent: "#fb923c",
    title: { en: "Valencia Launch Night", es: "Noche de estreno" },
    subtitle: {
      en: "Run headless agy -p checks, verify /usage, and launch Paws live with Vercel Drop.",
      es: "Ejecuta agy -p sin interfaz, revisa /usage y publica Huellas al instante con Vercel Drop.",
    },
    setting: {
      en: "Ciutat de les Arts Sunset Festival",
      es: "Festival al Atardecer · Ciudad de las Artes",
    },
    timeLabel: { en: "20:30 · Sunset Finale", es: "20:30 · Final al Atardecer" },
    concepts: ["agy -p", "/usage", "Vercel Drop"],
    deployUrl: "https://vercel.com/drop",
  },
};

export const CHAPTER_REGISTRY: Record<ChapterId, ChapterEntry> = {
  1: { meta: CHAPTER_METAS[1], Component: Chapter1, implemented: true },
  2: { meta: CHAPTER_METAS[2], Component: Chapter2, implemented: true },
  3: { meta: CHAPTER_METAS[3], Component: Chapter3, implemented: true },
  4: { meta: CHAPTER_METAS[4], Component: Chapter4, implemented: true },
  5: { meta: CHAPTER_METAS[5], Component: Chapter5, implemented: true },
  6: { meta: CHAPTER_METAS[6], Component: Chapter6, implemented: true },
  7: { meta: CHAPTER_METAS[7], Component: Chapter7, implemented: true },
  8: { meta: CHAPTER_METAS[8], Component: Chapter8, implemented: true },
  9: { meta: CHAPTER_METAS[9], Component: Chapter9, implemented: true },
  10: { meta: CHAPTER_METAS[10], Component: Chapter10, implemented: true },
};

export const CHAPTER_LIST: readonly ChapterEntry[] = CHAPTER_IDS.map((id) => CHAPTER_REGISTRY[id]);

export function getChapter(id: ChapterId): ChapterEntry {
  return CHAPTER_REGISTRY[id];
}

export function getChapterMeta(id: ChapterId): ChapterMeta {
  return CHAPTER_REGISTRY[id].meta;
}
