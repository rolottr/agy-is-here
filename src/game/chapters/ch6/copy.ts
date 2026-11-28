import type { Lang } from "../../engine/i18n";
import type { PlanStepItem, SkillBatchItem, TerminalLogEntry } from "../../shared/terminal/types";
import type { LearnedMove } from "../types";

export interface TuriaPuppyCard {
  id: string;
  name: string;
  sprite: string;
  frameBg: string;
  breed: string;
  age: string;
  neighborhood: string;
  trait: string;
  accent: string;
  fosterNote: string;
}

export interface Ch6Copy {
  card: { kicker: string; title: string; sub: string };
  caption: string;
  promptSuggestion: string;
  planTitle: string;
  hints: {
    slash: string;
    runner: string;
    prompt: string;
  };
  logs: {
    skillsOpened: string;
    skillExpanded: string;
    batchDone: string;
    cardsPublished: string;
  };
  preview: {
    url: string;
    batchBadge: string;
    tagline: string;
    fosterCta: string;
    fosterSent: string;
    fosterCount: (count: number) => string;
    skillFooter: string;
    puppies: TuriaPuppyCard[];
  };
  complete: {
    kicker: string;
    title: string;
    subtitle: string;
    learned: LearnedMove[];
    nextUp: string;
  };
}

export const CH6_SKILL_BATCH: SkillBatchItem[] = [
  {
    id: "bruno",
    puppyName: "Bruno",
    breed: { en: "Podenco pup · Turia Gardens", es: "Cachorro podenco · Jardín del Turia" },
    outputFile: "data/dogs/bruno-card.tsx",
  },
  {
    id: "chispa",
    puppyName: "Chispa",
    breed: { en: "Bodeguero mix · Ruzafa", es: "Cruce bodeguero · Ruzafa" },
    outputFile: "data/dogs/chispa-card.tsx",
  },
  {
    id: "naranjito",
    puppyName: "Naranjito",
    breed: { en: "Golden spaniel · El Carmen", es: "Spaniel dorado · El Carmen" },
    outputFile: "data/dogs/naranjito-card.tsx",
  },
];

export const CH6_PLAN_STEPS: PlanStepItem[] = [
  {
    step: {
      en: "Save reusable rescue-card playbook with YAML frontmatter",
      es: "Guardar la guía reutilizable rescue-card con cabecera YAML",
    },
    file: ".agents/skills/rescue-card/SKILL.md",
  },
  {
    step: {
      en: "Generate Bruno, Chispa & Naranjito bilingual profiles in one batch",
      es: "Generar en lote las fichas bilingües de Bruno, Chispa y Naranjito",
    },
    file: "data/turia-batch.ts",
  },
  {
    step: {
      en: "Attach one-click interactive Foster Application cards on Paws",
      es: "Añadir tarjetas interactivas de solicitud de acogida en Huellas",
    },
    file: "components/FosterCard.tsx",
  },
];

export const CH6_INITIAL_HISTORY: TerminalLogEntry[] = [
  {
    id: "ch6-init-1",
    kind: "dim",
    text: {
      en: "Discovered 1 skill header in .agents/skills/ (rescue-card · 42 tok metadata)",
      es: "Detectada 1 cabecera de skill en .agents/skills/ (rescue-card · 42 tok metadatos)",
    },
  },
];

export const CH6_COPY: Record<Lang, Ch6Copy> = {
  en: {
    card: {
      kicker: "Chapter 6",
      title: "Reusable Rescue Skills",
      sub: "Turia Park Adoption Fair. One SKILL.md. Three new puppies.",
    },
    caption: "Valencia · Turia Park Adoption Fair · 18:10",
    promptSuggestion:
      "Add Bruno, Chispa, and Naranjito together to our local Paws build using our rescue-card skill with interactive bilingual Foster Application cards.",
    planTitle: "Plan · Turia Fair Batch via rescue-card SKILL.md",
    hints: {
      slash: "Pick /skills in the slash menu and press Enter",
      runner: "Press Space to expand SKILL.md body, then Enter to batch-generate all 3 puppies",
      prompt: "Press Tab to fill the Foster Cards prompt (or write your own), then Enter",
    },
    logs: {
      skillsOpened: "→ Opened /skills · progressive disclosure loaded rescue-card header (42 tok)",
      skillExpanded: "→ Expanded .agents/skills/rescue-card/SKILL.md Layer 2 instructions",
      batchDone: "✓ rescue-card skill generated 3 bilingual cards (Bruno, Chispa, Naranjito)",
      cardsPublished: "✓ 3 Turia Fair puppies + Foster cards staged locally at http://localhost:3000/paws",
    },
    preview: {
      url: "localhost:3000/paws",
      batchBadge: "SKILL.md · 3-Pup Batch",
      tagline: "3 fair puppies drafted with SKILL.md — staged locally for launch night!",
      fosterCta: "Offer Foster",
      fosterSent: "Sample Form Tested ✓",
      fosterCount: (count) =>
        count === 0
          ? "Pick any card to test a one-click local Foster Application"
          : `${count}/3 sample foster forms tested in local build!`,
      skillFooter: "Generated in 1 shot by .agents/skills/rescue-card/SKILL.md",
      puppies: [
        {
          id: "bruno",
          name: "Bruno",
          sprite: "/game/dog-bruno.webp",
          frameBg: "linear-gradient(160deg, #fff7ed 0%, #ffedd5 58%, #fed7aa 100%)",
          breed: "Podenco pup",
          age: "4 mo",
          neighborhood: "Turia Park",
          trait: "Playful zoomies",
          accent: "#f97316",
          fosterNote: "Needs 2-week cozy foster",
        },
        {
          id: "chispa",
          name: "Chispa",
          sprite: "/game/dog-chispa.webp",
          frameBg: "linear-gradient(160deg, #fdf2f8 0%, #fce7f3 58%, #fbcfe8 100%)",
          breed: "Bodeguero mix",
          age: "5 mo",
          neighborhood: "Ruzafa",
          trait: "Loves belly rubs",
          accent: "#ec4899",
          fosterNote: "Great with kids & cats",
        },
        {
          id: "naranjito",
          name: "Naranjito",
          sprite: "/game/dog-naranjito.webp",
          frameBg: "linear-gradient(160deg, #fefce8 0%, #fef3c7 58%, #fde68a 100%)",
          breed: "Golden spaniel",
          age: "3 mo",
          neighborhood: "El Carmen",
          trait: "Sunset napper",
          accent: "#eab308",
          fosterNote: "First vaccines done",
        },
      ],
    },
    complete: {
      kicker: "Chapter 6 complete",
      title: "Rescue Skill Ready",
      subtitle: "Bruno, Chispa, and Naranjito were drafted together in one repeatable batch — zero copy-pasting.",
      learned: [
        {
          id: "skill-md",
          keys: "SKILL.md",
          what: "Package repeatable multi-step workflows inside .agents/skills/<name>/SKILL.md.",
          icon: "sparkles",
        },
        {
          id: "progressive",
          keys: "YAML Header",
          what: "Progressive disclosure keeps context lean: Agy reads metadata first, full steps only on demand.",
          icon: "rules",
        },
        {
          id: "skills-cmd",
          keys: "/skills",
          what: "Browse and invoke reusable team playbooks to batch-generate consistent features in one shot.",
          icon: "terminal",
        },
      ],
      nextUp: "Next: Chapter 7. Keep Agy's memory razor-sharp late at night with /btw, /compact, and /diff.",
    },
  },
  es: {
    card: {
      kicker: "Capítulo 6",
      title: "Skills reutilizables",
      sub: "Feria de Adopción del Turia. Un SKILL.md. Tres cachorros nuevos.",
    },
    caption: "Valencia · Feria de Adopción · Parque del Turia · 18:10",
    promptSuggestion:
      "Añade a Bruno, Chispa y Naranjito juntos a nuestra copia local de Huellas usando nuestra skill rescue-card con tarjetas interactivas de acogida bilingües.",
    planTitle: "Plan · Lote Feria del Turia con rescue-card SKILL.md",
    hints: {
      slash: "Elige /skills en el menú slash y pulsa Enter",
      runner: "Pulsa Espacio para desplegar SKILL.md y Enter para generar los 3 cachorros en lote",
      prompt: "Pulsa Tab para usar la sugerencia de acogida (o escribe la tuya) y pulsa Enter",
    },
    logs: {
      skillsOpened: "→ /skills abierto · carga progresiva leyó la cabecera rescue-card (42 tok)",
      skillExpanded: "→ Desplegadas las instrucciones Capa 2 de .agents/skills/rescue-card/SKILL.md",
      batchDone: "✓ La skill rescue-card generó 3 fichas bilingües (Bruno, Chispa, Naranjito)",
      cardsPublished: "✓ 3 cachorros de la Feria del Turia + tarjetas de acogida en http://localhost:3000/huellas",
    },
    preview: {
      url: "localhost:3000/huellas",
      batchBadge: "SKILL.md · Lote x3",
      tagline: "3 cachorros de la feria redactados con SKILL.md — ¡listos en local para el estreno!",
      fosterCta: "Acoger",
      fosterSent: "Prueba lista ✓",
      fosterCount: (count) =>
        count === 0
          ? "Elige cualquier ficha para probar el formulario local de acogida"
          : `¡${count}/3 formularios de acogida probados en nuestra copia local!`,
      skillFooter: "Generado de una vez con .agents/skills/rescue-card/SKILL.md",
      puppies: [
        {
          id: "bruno",
          name: "Bruno",
          sprite: "/game/dog-bruno.webp",
          frameBg: "linear-gradient(160deg, #fff7ed 0%, #ffedd5 58%, #fed7aa 100%)",
          breed: "Cachorro podenco",
          age: "4 meses",
          neighborhood: "Parque del Turia",
          trait: "Carreritas alegres",
          accent: "#f97316",
          fosterNote: "Busca acogida de 2 semanas",
        },
        {
          id: "chispa",
          name: "Chispa",
          sprite: "/game/dog-chispa.webp",
          frameBg: "linear-gradient(160deg, #fdf2f8 0%, #fce7f3 58%, #fbcfe8 100%)",
          breed: "Cruce bodeguero",
          age: "5 meses",
          neighborhood: "Ruzafa",
          trait: "Adora las caricias",
          accent: "#ec4899",
          fosterNote: "Genial con peques y gatos",
        },
        {
          id: "naranjito",
          name: "Naranjito",
          sprite: "/game/dog-naranjito.webp",
          frameBg: "linear-gradient(160deg, #fefce8 0%, #fef3c7 58%, #fde68a 100%)",
          breed: "Spaniel dorado",
          age: "3 meses",
          neighborhood: "El Carmen",
          trait: "Siestas al sol",
          accent: "#eab308",
          fosterNote: "Primeras vacunas al día",
        },
      ],
    },
    complete: {
      kicker: "Capítulo 6 completado",
      title: "Skill de rescate lista",
      subtitle: "Bruno, Chispa y Naranjito aparecieron juntos en un solo lote — sin repetir prompts.",
      learned: [
        {
          id: "skill-md",
          keys: "SKILL.md",
          what: "Empaqueta flujos repetibles en .agents/skills/<nombre>/SKILL.md para todo el equipo.",
          icon: "sparkles",
        },
        {
          id: "progressive",
          keys: "Cabecera YAML",
          what: "La carga progresiva ahorra contexto: Agy lee el resumen primero y el cuerpo solo al usarla.",
          icon: "rules",
        },
        {
          id: "skills-cmd",
          keys: "/skills",
          what: "Explora e invoca guías reutilizables para generar lotes coherentes de una sola vez.",
          icon: "terminal",
        },
      ],
      nextUp: "Siguiente: Capítulo 7. Mantén la memoria de Agy impecable de madrugada con /btw, /compact y /diff.",
    },
  },
};
