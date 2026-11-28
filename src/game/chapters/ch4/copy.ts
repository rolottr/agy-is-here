import type { Lang } from "../../engine/i18n";
import { CANONICAL_DOGS } from "../../shared/shelterDogs";
import type { PlanStepItem } from "../../shared/terminal/types";
import type { LearnedMove } from "../types";

export type ValenciaBarrio = "Ruzafa" | "Turia" | "El Carmen" | "Benimaclet" | "Malvarrosa";

export interface ShelterRosterDog {
  id: number;
  name: string;
  sprite: string;
  frameBg: string;
  breed: { en: string; es: string };
  ageYrs: number;
  size: "S" | "M" | "L";
  barrio: ValenciaBarrio;
  status: { en: string; es: string };
}

const NAMES: string[] = [
  "Mia", "Canela", "Toby", "Tango", "Pepa",
  "Samba", "Luna", "Mora", "Nala", "Boby",
  "Kora", "Thor", "Coco", "Lola", "Lula",
  "Rocky", "Kira", "Max", "Bimba", "Zeus",
  "Bella", "Leo", "Noa", "Lucas", "Gala",
  "Simba", "Duna", "Milo", "Chloe", "Kiko",
  "Trufa", "Rocco", "Perla", "Otto", "Nube",
  "Bongo", "Sol", "Golfo", "Moka", "Estrella",
];

const ROSTER_PORTRAITS: readonly { sprite: string; frameBg: string }[] = [
  { sprite: "/game/dog-bandaged.webp", frameBg: "linear-gradient(160deg, #e0f2fe, #bae6fd)" },
  { sprite: "/game/dog-canela.webp", frameBg: "linear-gradient(160deg, #fff7ed, #fed7aa)" },
  { sprite: "/game/dog-toby.webp", frameBg: "linear-gradient(160deg, #fefce8, #fde68a)" },
  { sprite: "/game/dog-luna.webp", frameBg: "linear-gradient(160deg, #f1f5f9, #cbd5e1)" },
  { sprite: "/game/dog-canela.webp", frameBg: "linear-gradient(160deg, #fdf2f8, #fbcfe8)" },
  { sprite: "/game/dog-toby.webp", frameBg: "linear-gradient(160deg, #fffbeb, #fde68a)" },
  { sprite: "/game/dog-luna.webp", frameBg: "linear-gradient(160deg, #f1f5f9, #cbd5e1)" },
];

const BREEDS: { en: string; es: string }[] = [
  CANONICAL_DOGS.mia.breed,
  CANONICAL_DOGS.canela.breed,
  CANONICAL_DOGS.toby.breed,
  { en: "Chocolate Lab Mix", es: "Mestizo Labrador" },
  { en: "Scruffy Terrier", es: "Mestizo Terrier" },
  { en: "Ginger Spitz", es: "Spitz naranja" },
  CANONICAL_DOGS.luna.breed,
  { en: "Spanish Water Dog", es: "Perro de agua" },
];

export const BARRIOS: ValenciaBarrio[] = ["Ruzafa", "Turia", "El Carmen", "Benimaclet", "Malvarrosa"];
const SIZES: ("S" | "M" | "L")[] = ["S", "M", "L", "S", "M"];

export const VALENCIA_40_DOGS: ShelterRosterDog[] = NAMES.map((name, idx) => {
  const portrait = ROSTER_PORTRAITS[idx % ROSTER_PORTRAITS.length];
  const canonicalBarrio: ValenciaBarrio | null =
    idx === 0 ? "Ruzafa" : idx === 1 ? "El Carmen" : idx === 2 ? "Turia" : idx === 6 ? "Ruzafa" : null;
  const canonicalAge =
    idx === 0
      ? CANONICAL_DOGS.mia.age.yrs
      : idx === 1
        ? CANONICAL_DOGS.canela.age.yrs
        : idx === 2
          ? CANONICAL_DOGS.toby.age.yrs
          : idx === 6
            ? CANONICAL_DOGS.luna.age.yrs
            : (idx % 7) + 1;
  return {
    id: idx + 1,
    name,
    sprite: portrait.sprite,
    frameBg: portrait.frameBg,
    breed: BREEDS[idx % BREEDS.length],
    ageYrs: canonicalAge,
    size: idx === 0 ? "S" : SIZES[idx % SIZES.length],
    barrio: canonicalBarrio ?? BARRIOS[idx % BARRIOS.length],
    status:
      idx % 4 === 0
        ? { en: "Foster Ready", es: "Acogida lista" }
        : { en: "Adoptable", es: "En adopción" },
  };
});

export const CH4_PLAN_STEPS: PlanStepItem[] = [
  {
    step: {
      en: "Save PreToolUse security rule blocking destructive shell & ~/.ssh reads",
      es: "Guardar regla PreToolUse bloqueando borrados y lectura de ~/.ssh",
    },
    file: ".antigravity/hooks.json",
  },
  {
    step: {
      en: "Import sanitized 40-dog Valencia CSV inside --sandbox workspace",
      es: "Importar CSV limpio de 40 perros de Valencia dentro de --sandbox",
    },
    file: "data/valencia-40-dogs.json",
  },
  {
    step: {
      en: "Load filterable & searchable 40-dog Shelter Roster into local Paws",
      es: "Cargar listado filtrable y buscable de 40 perros en Huellas local",
    },
    file: "components/ShelterRoster.tsx",
  },
];

export interface Ch4Copy {
  card: { kicker: string; title: string; sub: string };
  caption: string;
  sandboxSuggestion: string;
  rosterPromptSuggestion: string;
  planTitle: string;
  preview: {
    url: string;
    onlineBadge: string;
    blockedBadge: string;
    heading: string;
    searchPlaceholder: string;
    allFilter: string;
    showingCount: (shown: number, total: number) => string;
    ageLabel: (yrs: number) => string;
    noMatches: string;
    continueBtn: string;
    tryHint: string;
    tryHintTouch: string;
  };
  complete: {
    kicker: string;
    title: string;
    sub: string;
    learned: LearnedMove[];
    /** The same moves worded for touch screens (no keyboard shortcuts). */
    learnedTouch: LearnedMove[];
    nextUp: string;
  };
}

export const CH4_COPY: Record<Lang, Ch4Copy> = {
  en: {
    card: {
      kicker: "Chapter 4",
      title: "Safe Permissions",
      sub: "Four permission modes, isolated sandboxes, and hooks that say NO for you.",
    },
    caption: "Valencia · Ruzafa Studio · 14:20",
    sandboxSuggestion: "agy --sandbox",
    rosterPromptSuggestion:
      "Load the safely imported 40 Valencia shelter dogs roster into our local Paws build with neighborhood filters and instant search.",
    planTitle: "Plan · Safe 40-Dog Import & Local Shelter Roster",
    preview: {
      url: "localhost:3000/paws/roster",
      onlineBadge: "40 dogs imported (local)",
      blockedBadge: "1 threat blocked (hooks.json)",
      heading: "Valencia Shelter Roster · Verified Import",
      searchPlaceholder: "Search 40 dogs by name or breed…",
      allFilter: "All (40)",
      showingCount: (shown, total) => `Showing ${shown} of ${total} shelter dogs`,
      ageLabel: (yrs) => (yrs === 1 ? "1 yr" : `${yrs} yrs`),
      noMatches: "No shelter dogs match that filter yet.",
      continueBtn: "Finish Chapter 4",
      tryHint: "Filter or scroll all 40 dogs, then press Enter to finish Chapter 4",
      tryHintTouch: "Filter or scroll all 40 dogs",
    },
    complete: {
      kicker: "Chapter 4 complete",
      title: "40 Shelter Dogs Imported — Safely",
      sub: "hooks.json stopped a destructive script cold while --sandbox and permission modes let you import all 40 dogs into your local build.",
      learned: [
        {
          id: "perm-modes",
          keys: "Shift + Tab",
          what: "Cycle all 4 permission modes: default, accept-edits, auto, and plan.",
          icon: "shield",
        },
        {
          id: "sandbox",
          keys: "agy --sandbox",
          what: "Run untrusted scripts inside an isolated filesystem & network boundary.",
          icon: "shield",
        },
        {
          id: "hooks-json",
          keys: "hooks.json",
          what: "PreToolUse guards automatically block destructive rm -rf or ~/.ssh reads before execution.",
          icon: "shield",
        },
      ],
      learnedTouch: [
        {
          id: "perm-modes",
          keys: "Tap the mode",
          what: "Cycle all 4 permission modes: default, accept-edits, auto, and plan.",
          icon: "shield",
        },
        {
          id: "sandbox",
          keys: "agy --sandbox",
          what: "Run untrusted scripts inside an isolated filesystem & network boundary.",
          icon: "shield",
        },
        {
          id: "hooks-json",
          keys: "hooks.json",
          what: "PreToolUse guards automatically block destructive rm -rf or ~/.ssh reads before execution.",
          icon: "shield",
        },
      ],
      nextUp: "Next: Chapter 5. Visit Dr. Carmen's vet clinic to connect verified vaccine records with /mcp.",
    },
  },
  es: {
    card: {
      kicker: "Capítulo 4",
      title: "Permisos seguros",
      sub: "Cuatro modos de permiso, sandbox aislado y hooks que bloquean peligros antes de ejecutarse.",
    },
    caption: "Valencia · Estudio en Ruzafa · 14:20",
    sandboxSuggestion: "agy --sandbox",
    rosterPromptSuggestion:
      "Carga en nuestra copia local de Huellas el listado seguro de los 40 perros del refugio de Valencia con filtros por barrio y buscador.",
    planTitle: "Plan · Importación segura de 40 perros y listado local",
    preview: {
      url: "localhost:3000/huellas/listado",
      onlineBadge: "40 perros importados (local)",
      blockedBadge: "1 amenaza bloqueada (hooks.json)",
      heading: "Listado del Refugio de Valencia · Importación segura",
      searchPlaceholder: "Buscar entre 40 perros por nombre o raza…",
      allFilter: "Todos (40)",
      showingCount: (shown, total) => `Mostrando ${shown} de ${total} perros del refugio`,
      ageLabel: (yrs) => (yrs === 1 ? "1 año" : `${yrs} años`),
      noMatches: "Ningún perro coincide con ese filtro.",
      continueBtn: "Terminar Capítulo 4",
      tryHint: "Filtra o recorre los 40 perros y pulsa Enter para terminar el Capítulo 4",
      tryHintTouch: "Filtra o recorre los 40 perros",
    },
    complete: {
      kicker: "Capítulo 4 completado",
      title: "40 perros importados — con seguridad",
      sub: "hooks.json frenó en seco un script peligroso mientras --sandbox y los modos de permiso importaron los 40 perros en tu copia local.",
      learned: [
        {
          id: "perm-modes",
          keys: "Shift + Tab",
          what: "Alterna los 4 modos de permiso: default, accept-edits, auto y plan.",
          icon: "shield",
        },
        {
          id: "sandbox",
          keys: "agy --sandbox",
          what: "Ejecuta scripts externos dentro de un entorno aislado de archivos y red.",
          icon: "shield",
        },
        {
          id: "hooks-json",
          keys: "hooks.json",
          what: "Reglas PreToolUse bloquean comandos destructivos rm -rf o lecturas de ~/.ssh automáticamente.",
          icon: "shield",
        },
      ],
      learnedTouch: [
        {
          id: "perm-modes",
          keys: "Toca el modo",
          what: "Alterna los 4 modos de permiso: default, accept-edits, auto y plan.",
          icon: "shield",
        },
        {
          id: "sandbox",
          keys: "agy --sandbox",
          what: "Ejecuta scripts externos dentro de un entorno aislado de archivos y red.",
          icon: "shield",
        },
        {
          id: "hooks-json",
          keys: "hooks.json",
          what: "Reglas PreToolUse bloquean comandos destructivos rm -rf o lecturas de ~/.ssh automáticamente.",
          icon: "shield",
        },
      ],
      nextUp: "Siguiente: Capítulo 5. Visita la clínica de la Dra. Carmen para conectar vacunas verificadas con /mcp.",
    },
  },
};
