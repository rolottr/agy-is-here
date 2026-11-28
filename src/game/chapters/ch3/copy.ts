import type { Lang } from "../../engine/i18n";
import { CANONICAL_DOGS } from "../../shared/shelterDogs";
import type { PlanStepItem } from "../../shared/terminal/types";
import type { LearnedMove } from "../types";

export interface ShelterDogCard {
  id: string;
  name: string;
  sprite: string;
  frameBg: string;
  age: { en: string; es: string };
  neighborhood: string;
  bio: { en: string; es: string };
  brokenBio: { en: string; es: string };
  tag: { en: string; es: string };
}

export const SHELTER_GALLERY_DOGS: ShelterDogCard[] = [
  {
    id: "mia",
    name: "Mia",
    sprite: "/game/dog-bandaged.webp",
    frameBg: "linear-gradient(160deg, #e0f2fe 0%, #bae6fd 58%, #7dd3fc 100%)",
    age: { en: "1 yr · Bichon", es: "1 año · Bichón" },
    neighborhood: "Ciutat de les Arts",
    bio: {
      en: "Sweet, gentle pup who loves calm mornings and warm laps.",
      es: "Perrita dulce y tranquila que adora los abrazos y el sol.",
    },
    brokenBio: {
      en: "SUPER MEGA FLUFFY DOGGO!!! CLICK NOW 100% FREE!!!",
      es: "¡¡¡PERRITA SUPER MEGA ESPONJOSA!!! ¡¡¡PULSA YA 100% GRATIS!!!",
    },
    tag: { en: "EN / ES Ready", es: "EN / ES Listo" },
  },
  {
    id: "canela",
    name: CANONICAL_DOGS.canela.name,
    sprite: CANONICAL_DOGS.canela.sprite,
    frameBg: "linear-gradient(160deg, #fff7ed 0%, #ffedd5 55%, #fed7aa 100%)",
    age: {
      en: `${CANONICAL_DOGS.canela.age.en} · ${CANONICAL_DOGS.canela.breed.en}`,
      es: `${CANONICAL_DOGS.canela.age.es} · ${CANONICAL_DOGS.canela.breed.es}`,
    },
    neighborhood: CANONICAL_DOGS.canela.barrio.en,
    bio: {
      en: "Cinnamon coat, bright amber eyes, friendly with kids.",
      es: "Pelaje canela, ojos ámbar y muy cariñosa con peques.",
    },
    brokenBio: {
      en: "FAST DOG #02 NO SPANISH TRANSLATION NEEDED LOL!!",
      es: "¡¡PERRO RÁPIDO #02 SIN REGLAS NI MARCA JAJA!!",
    },
    tag: { en: "Shelter Star", es: "Estrella" },
  },
  {
    id: "toby",
    name: CANONICAL_DOGS.toby.name,
    sprite: CANONICAL_DOGS.toby.sprite,
    frameBg: "linear-gradient(160deg, #fefce8 0%, #fef3c7 58%, #fde68a 100%)",
    age: {
      en: `${CANONICAL_DOGS.toby.age.en} · ${CANONICAL_DOGS.toby.breed.en}`,
      es: `${CANONICAL_DOGS.toby.age.es} · ${CANONICAL_DOGS.toby.breed.es}`,
    },
    neighborhood: CANONICAL_DOGS.toby.barrio.en,
    bio: {
      en: "Warm-hearted companion who loves morning jogs along Jardín del Turia.",
      es: "Compañero bonachón que adora trotar cada mañana por el Jardín del Turia.",
    },
    brokenBio: {
      en: "WOOF WOOF EXTREME NEON EDITION BUY ADOPT NOW!!!",
      es: "¡¡¡GUAU GUAU EDICIÓN NEÓN EXTREMA ADOPTA YA!!!",
    },
    tag: { en: "House Trained", es: "Educado" },
  },
];

export const AGENTS_MD_RULES: Record<Lang, string[]> = {
  en: [
    "# Valencia Shelter House Rules (AGENTS.md)",
    "- Brand palette: Warm Cream (#FFFAF3), Terracotta (#EA580C), Cocoa Ink (#3B2A1D).",
    "- Typography: Crisp Inter headings & high-contrast readable cards (never neon/comic).",
    "- Bilingual: Every dog card & CTA must ship in both English (Paws) and Spanish (Huellas).",
    "- Tone: Warm, respectful, Valencia neighborhood-rooted shelter voice.",
  ],
  es: [
    "# Reglas del Refugio de Valencia (AGENTS.md)",
    "- Paleta de marca: Crema cálido (#FFFAF3), Terracota (#EA580C), Cacao (#3B2A1D).",
    "- Tipografía: Títulos claros y tarjetas de alto contraste (nunca neón ni cómic).",
    "- Bilingüe: Cada ficha y botón debe salir en español (Huellas) e inglés (Paws).",
    "- Tono: Cercano, respetuoso y arraigado en los barrios de Valencia.",
  ],
};

export const CH3_PLAN_STEPS: PlanStepItem[] = [
  {
    step: {
      en: "Write Valencia shelter palette, typography & EN/ES rules to AGENTS.md",
      es: "Escribir paleta del refugio, tipografía y reglas EN/ES en AGENTS.md",
    },
    file: "AGENTS.md",
  },
  {
    step: {
      en: "Sync project convention pointer for Gemini sessions",
      es: "Sincronizar guía de convenciones del proyecto para sesiones Gemini",
    },
    file: "GEMINI.md",
  },
  {
    step: {
      en: "Auto-heal Shelter Gallery cards to Paws/Huellas brand tokens",
      es: "Sanar la Galería del Refugio con los tokens de marca Huellas/Paws",
    },
    file: "components/ShelterGallery.tsx",
  },
];

export interface Ch3Copy {
  card: { kicker: string; title: string; sub: string };
  caption: string;
  correctSuggestion: string;
  learnCommandSuggestion: string;
  planTitle: string;
  preview: {
    url: string;
    brokenBanner: string;
    brokenHeadline: string;
    healedBadge: string;
    healedHeadline: string;
    showBroken: string;
    showHealed: string;
    toggleRules: string;
    hideRules: string;
    /** Short visible labels for the two footer toggles on phones. */
    showBrokenShort: string;
    showHealedShort: string;
    rulesShort: string;
    adoptBtn: string;
    brokenAdoptBtn: string;
    continueBtn: string;
    tryHint: string;
    tryHintTouch: string;
  };
  complete: {
    kicker: string;
    title: string;
    sub: string;
    learned: LearnedMove[];
    nextUp: string;
  };
}

export const CH3_COPY: Record<Lang, Ch3Copy> = {
  en: {
    card: {
      kicker: "Chapter 3",
      title: "Shelter House Rules",
      sub: "Teach Agy your brand and bilingual standards once — remember forever.",
    },
    caption: "Valencia · Dog Shelter HQ · 11:30",
    correctSuggestion:
      "Use warm cream and terracotta Paws colors, clean readable fonts, and bilingual EN/ES cards for every Valencia shelter dog.",
    learnCommandSuggestion: "/learn --save AGENTS.md",
    planTitle: "Plan · Persist Shelter House Rules & Heal Gallery",
    preview: {
      url: "localhost:3000/paws/shelter",
      brokenBanner: "OFF-BRAND ALERT · No AGENTS.md found",
      brokenHeadline: "EXTREME DOGZ GALAXY 9000!!!",
      healedBadge: "AGENTS.md Active · Brand Verified",
      healedHeadline: "Valencia Shelter · Ready for a Loving Home",
      showBroken: "Compare Before (Off-Brand)",
      showHealed: "Back to Healed Brand",
      toggleRules: "Inspect AGENTS.md",
      hideRules: "Hide AGENTS.md",
      showBrokenShort: "Before",
      showHealedShort: "After",
      rulesShort: "AGENTS.md",
      adoptBtn: "Meet & Adopt",
      brokenAdoptBtn: "CLICK HERE!!!",
      continueBtn: "Finish Chapter 3",
      tryHint: "Toggle Before/After or inspect AGENTS.md, then press Enter to continue",
      tryHintTouch: "Toggle Before/After or inspect AGENTS.md",
    },
    complete: {
      kicker: "Chapter 3 complete",
      title: "House Rules Locked In",
      sub: "Elena loves the healed Paws gallery — and AGENTS.md guarantees every future screen stays warm, accessible, and bilingual.",
      learned: [
        {
          id: "agents-md",
          keys: "AGENTS.md",
          what: "Project instruction file that Agy reads automatically for brand, style, and coding rules.",
          icon: "rules",
        },
        {
          id: "gemini-md",
          keys: "GEMINI.md",
          what: "Hierarchical project conventions file that keeps team guidelines consistent across folders.",
          icon: "rules",
        },
        {
          id: "learn",
          keys: "/learn",
          what: "Turn a live correction into a permanent rule so you never repeat the same feedback twice.",
          icon: "sparkles",
        },
      ],
      nextUp: "Next: Chapter 4. Back to Ruzafa Studio to guard a 40-dog CSV import with --sandbox and hooks.json.",
    },
  },
  es: {
    card: {
      kicker: "Capítulo 3",
      title: "Reglas del refugio",
      sub: "Enseña a Agy tu marca y tus normas bilingües una vez — y no las olvidará.",
    },
    caption: "Valencia · Sede del Refugio · 11:30",
    correctSuggestion:
      "Usa la paleta cálida crema y terracota de Huellas, tipografía clara y fichas bilingües EN/ES para todos los perros del refugio.",
    learnCommandSuggestion: "/learn --save AGENTS.md",
    planTitle: "Plan · Guardar reglas del refugio y sanar la galería",
    preview: {
      url: "localhost:3000/huellas/refugio",
      brokenBanner: "ALERTA DE MARCA · Falta AGENTS.md",
      brokenHeadline: "¡¡¡SUPER PERROS NEÓN 9000!!!",
      healedBadge: "AGENTS.md Activo · Marca verificada",
      healedHeadline: "Refugio de Valencia · Listos para un hogar",
      showBroken: "Ver Antes (Sin marca)",
      showHealed: "Volver a Marca Sanada",
      toggleRules: "Ver AGENTS.md",
      hideRules: "Ocultar AGENTS.md",
      showBrokenShort: "Antes",
      showHealedShort: "Después",
      rulesShort: "AGENTS.md",
      adoptBtn: "Conocer y adoptar",
      brokenAdoptBtn: "¡¡PULSA YA!!",
      continueBtn: "Terminar Capítulo 3",
      tryHint: "Compara Antes/Después o inspecciona AGENTS.md y pulsa Enter para seguir",
      tryHintTouch: "Compara Antes/Después o inspecciona AGENTS.md",
    },
    complete: {
      kicker: "Capítulo 3 completado",
      title: "Reglas de marca guardadas",
      sub: "A Elena le encanta la galería sanada de Huellas — y AGENTS.md asegura que cada pantalla respete la marca y el bilingüismo.",
      learned: [
        {
          id: "agents-md",
          keys: "AGENTS.md",
          what: "Archivo de instrucciones que Agy lee automáticamente para respetar marca, estilo y arquitectura.",
          icon: "rules",
        },
        {
          id: "gemini-md",
          keys: "GEMINI.md",
          what: "Convenciones jerárquicas de proyecto para mantener coherencia en todas las carpetas.",
          icon: "rules",
        },
        {
          id: "learn",
          keys: "/learn",
          what: "Convierte una corrección puntual en regla permanente para no repetir lo mismo dos veces.",
          icon: "sparkles",
        },
      ],
      nextUp: "Siguiente: Capítulo 4. Volvemos al estudio para blindar la importación de 40 perros con --sandbox y hooks.json.",
    },
  },
};
