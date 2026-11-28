import type { Lang } from "../../engine/i18n";
import { CANONICAL_DOGS } from "../../shared/shelterDogs";
import type { LearnedMove } from "../types";
import type { PlanStepItem } from "../../shared/terminal/types";

export interface MatchDog {
  id: "mia" | "canela" | "toby";
  name: string;
  portrait: string;
  frameBg: string;
  breed: { en: string; es: string };
  neighborhood: string;
  matchPct: number;
  vibeTags: { en: string[]; es: string[] };
  blurb: { en: string; es: string };
  badgeColor: string;
}

export const MATCH_DOG_ORDER: MatchDog["id"][] = ["mia", "canela", "toby"];

export const MATCH_DOGS: Record<MatchDog["id"], MatchDog> = {
  mia: {
    id: "mia",
    name: CANONICAL_DOGS.mia.name,
    portrait: "/game/dog-bandaged.webp",
    frameBg: "linear-gradient(155deg, #fef3c7, #fed7aa)",
    breed: {
      en: `${CANONICAL_DOGS.mia.breed.en} · ${CANONICAL_DOGS.mia.age.en}`,
      es: `${CANONICAL_DOGS.mia.breed.es} · ${CANONICAL_DOGS.mia.age.es}`,
    },
    neighborhood: CANONICAL_DOGS.mia.barrio.en,
    matchPct: 98,
    vibeTags: {
      en: ["Apartment friendly", "Café cuddle pro", "Gentle walks"],
      es: ["Ideal para piso", "Fan de terrazas", "Paseos suaves"],
    },
    blurb: {
      en: "Fluffy white rescue with a bandaged paw and a big heart who loves sunny morning cafés and curling up beside your laptop.",
      es: "Perrita blanca con su patita vendada y un gran corazón que adora los cafés al sol en Ruzafa y acurrucarse junto al portátil.",
    },
    badgeColor: "#c2410c",
  },
  canela: {
    id: "canela",
    name: CANONICAL_DOGS.canela.name,
    portrait: CANONICAL_DOGS.canela.sprite,
    frameBg: "linear-gradient(155deg, #ccfbf1, #99f6e4)",
    breed: {
      en: `${CANONICAL_DOGS.canela.breed.en} · ${CANONICAL_DOGS.canela.age.en}`,
      es: `${CANONICAL_DOGS.canela.breed.es} · ${CANONICAL_DOGS.canela.age.es}`,
    },
    neighborhood: CANONICAL_DOGS.canela.barrio.en,
    matchPct: 96,
    vibeTags: {
      en: ["El Carmen buddy", "Bright & social", "Quick learner"],
      es: ["Compañera de El Carmen", "Alegre y sociable", "Aprende rápido"],
    },
    blurb: {
      en: "Cinnamon-coated rescue from Elena's morning photos who brightens every plaza stroll in El Carmen.",
      es: "Podenca de pelaje canela de las fotos que nos envió Elena, feliz saludando en cada plaza de El Carmen.",
    },
    badgeColor: "#0f766e",
  },
  toby: {
    id: "toby",
    name: CANONICAL_DOGS.toby.name,
    portrait: CANONICAL_DOGS.toby.sprite,
    frameBg: "linear-gradient(155deg, #ede9fe, #ddd6fe)",
    breed: {
      en: `${CANONICAL_DOGS.toby.breed.en} · ${CANONICAL_DOGS.toby.age.en}`,
      es: `${CANONICAL_DOGS.toby.breed.es} · ${CANONICAL_DOGS.toby.age.es}`,
    },
    neighborhood: CANONICAL_DOGS.toby.barrio.en,
    matchPct: 97,
    vibeTags: {
      en: ["Turia trail buddy", "Great with kids", "Calm & loyal"],
      es: ["Compañero del Turia", "Genial con peques", "Noble y sereno"],
    },
    blurb: {
      en: "Warm-hearted gentle buddy from Elena's shelter photos who loves morning jogs along Jardín del Turia.",
      es: "Compañero bonachón de las fotos del refugio de Elena que adora trotar cada mañana por el Jardín del Turia.",
    },
    badgeColor: "#6d28d9",
  },
};

export interface QuizQuestion {
  id: "space" | "energy";
  prompt: { en: string; es: string };
  choices: {
    id: string;
    label: { en: string; es: string };
    favors: MatchDog["id"];
  }[];
}

export const LIVE_QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: "space",
    prompt: {
      en: "1. What is your Valencia home like?",
      es: "1. ¿Cómo es tu hogar en Valencia?",
    },
    choices: [
      {
        id: "flat",
        label: { en: "Cozy Ruzafa flat", es: "Piso acogedor en Ruzafa" },
        favors: "mia",
      },
      {
        id: "park",
        label: { en: "Near Turia trails", es: "Cerca del Jardín del Turia" },
        favors: "canela",
      },
      {
        id: "family",
        label: { en: "Family home with patio", es: "Casa familiar con patio" },
        favors: "toby",
      },
    ],
  },
  {
    id: "energy",
    prompt: {
      en: "2. Pick your ideal weekend vibe:",
      es: "2. Elige tu plan ideal de fin de semana:",
    },
    choices: [
      {
        id: "cafe",
        label: { en: "Morning café & naps", es: "Café mañanero y siesta" },
        favors: "mia",
      },
      {
        id: "run",
        label: { en: "Long run & beach fetch", es: "Correr y jugar en la playa" },
        favors: "canela",
      },
      {
        id: "stroll",
        label: { en: "Relaxed market strolls", es: "Paseos tranquilos al mercado" },
        favors: "toby",
      },
    ],
  },
];

export const CH2_PLAN_STEPS: PlanStepItem[] = [
  {
    step: {
      en: "Create 2-step Valencia lifestyle quiz state & scoring engine",
      es: "Crear motor de afinidad y test de estilo de vida en 2 pasos",
    },
    file: "lib/matchmaker.ts",
  },
  {
    step: {
      en: "Build interactive MatchmakerQuiz cards with keyboard 1-3 shortcuts",
      es: "Construir tarjetas interactivas del test con atajos 1-3",
    },
    file: "components/MatchmakerQuiz.tsx",
  },
  {
    step: {
      en: 'Wire interactive "Why you match" tags and meet-and-greet booking into Paws',
      es: 'Conectar etiquetas "Por qué encajáis" y reserva de cita en Huellas',
    },
    file: "app/matchmaker/page.tsx",
  },
];

export interface Ch2Copy {
  card: { kicker: string; title: string; sub: string };
  caption: string;
  promptSuggestion: string;
  planTitle: string;
  preview: {
    url: string;
    badge: string;
    heading: string;
    sub: string;
    subTouch: string;
    rosterLabel: string;
    stepOf: (step: number, total: number) => string;
    yourMatch: string;
    meetBtn: string;
    meetBooked: string;
    retake: string;
    continueBtn: string;
    tryHint: string;
    tryHintTouch: string;
    specTag: (style: string) => string;
  };
  complete: {
    kicker: string;
    title: string;
    sub: string;
    learned: LearnedMove[];
    nextUp: string;
  };
}

export const CH2_COPY: Record<Lang, Ch2Copy> = {
  en: {
    card: {
      kicker: "Chapter 2",
      title: "Pick Agy's Brain",
      sub: "Right model, right effort, sharp spec — before a single line of code.",
    },
    caption: "Valencia · Ruzafa Morning Café · 09:15",
    promptSuggestion:
      "Build the interactive Adoption Matchmaker Quiz for Paws using our /grill-me answers so Valencia families match with dogs like Mia.",
    planTitle: "Plan · Valencia Adoption Matchmaker Quiz",
    preview: {
      url: "localhost:3000/paws/matchmaker",
      badge: "Local Prototype",
      heading: "Find your Valencia rescue match",
      sub: "Click or press 1–3 to test the prototype quiz!",
      subTouch: "Tap an answer to test the prototype quiz!",
      rosterLabel: "Mia + Elena's shelter photos (Canela & Toby):",
      stepOf: (step, total) => `Question ${step} of ${total}`,
      yourMatch: "Top Valencia Match",
      meetBtn: "Book weekend meet-and-greet",
      meetBooked: "Sample booking tested!",
      retake: "Retake quiz",
      continueBtn: "Finish Chapter 2",
      tryHint: "Try the quiz above (keys 1-3) or press Enter to finish Chapter 2",
      tryHintTouch: "Try the quiz",
      specTag: (style) => `Spec: ${style}`,
    },
    complete: {
      kicker: "Chapter 2 complete",
      title: "Matchmaker Quiz Ready",
      sub: "You tuned Agy's reasoning brain, sharpened the design with /grill-me, and built an interactive adoption quiz locally.",
      learned: [
        {
          id: "model",
          keys: "/model",
          what: "Switch between Orchestrator, Gemini 4 Hydrogen, Gemini 4 Neon, or Gemini 4 Carbon for the job.",
          icon: "brain",
        },
        {
          id: "effort",
          keys: "/effort",
          what: "Dial reasoning depth from low (fast edits) to high (tricky architecture).",
          icon: "brain",
        },
        {
          id: "grill",
          keys: "/grill-me",
          what: "Let Agy interview you with focused questions so the first build nails the spec.",
          icon: "prompt",
        },
      ],
      nextUp: "Next: Chapter 3. Meet Elena at the Valencia Shelter and save house rules with AGENTS.md and /learn.",
    },
  },
  es: {
    card: {
      kicker: "Capítulo 2",
      title: "Elige el cerebro de Agy",
      sub: "El modelo justo, el esfuerzo ideal y un diseño claro antes de programar.",
    },
    caption: "Valencia · Cafetería de Ruzafa · 09:15",
    promptSuggestion:
      "Construye el Test de Adopción interactivo para Huellas con nuestras respuestas de /grill-me para emparejar familias de Valencia con perros como Mia.",
    planTitle: "Plan · Test de Adopción de Valencia",
    preview: {
      url: "localhost:3000/huellas/matchmaker",
      badge: "Prototipo local",
      heading: "Encuentra tu perro ideal en Valencia",
      sub: "¡Haz clic o pulsa 1–3 para probar el test local!",
      subTouch: "¡Toca una respuesta para probar el test local!",
      rosterLabel: "Mia + fotos del refugio de Elena (Canela y Toby):",
      stepOf: (step, total) => `Pregunta ${step} de ${total}`,
      yourMatch: "Mejor afinidad en Valencia",
      meetBtn: "Pedir cita para conoceros",
      meetBooked: "¡Reserva de prueba lista!",
      retake: "Repetir test",
      continueBtn: "Terminar Capítulo 2",
      tryHint: "Prueba el test arriba (teclas 1-3) o pulsa Enter para terminar el Capítulo 2",
      tryHintTouch: "Prueba el test",
      specTag: (style) => `Diseño: ${style}`,
    },
    complete: {
      kicker: "Capítulo 2 completado",
      title: "Test de Adopción listo",
      sub: "Ajustaste el cerebro de Agy, afinaste el diseño con /grill-me y construiste un test interactivo en tu copia local de Huellas.",
      learned: [
        {
          id: "model",
          keys: "/model",
          what: "Elige entre Orchestrator, Gemini 4 Hydrogen, Gemini 4 Neon o Gemini 4 Carbon según la tarea.",
          icon: "brain",
        },
        {
          id: "effort",
          keys: "/effort",
          what: "Ajusta la profundidad de pensamiento de bajo (rápido) a alto (arquitectura compleja).",
          icon: "brain",
        },
        {
          id: "grill",
          keys: "/grill-me",
          what: "Deja que Agy te entreviste con preguntas clave para acertar a la primera.",
          icon: "prompt",
        },
      ],
      nextUp: "Siguiente: Capítulo 3. Conoce a Elena en el refugio y guarda las reglas con AGENTS.md y /learn.",
    },
  },
};
