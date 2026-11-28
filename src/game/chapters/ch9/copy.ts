import type { Lang } from "../../engine/i18n";
import type { LearnedMove } from "../types";
import type {
  InteractiveTerminalStep,
  SlashCommandItem,
  SwarmMember,
  SwarmPost,
  TerminalLogEntry,
} from "../../shared/terminal/types";

export const CH9_SLASH_COMMANDS: SlashCommandItem[] = [
  {
    command: "/swarm",
    desc: { en: "Launch parallel multi-agent specialists", es: "Lanza un enjambre de agentes en paralelo" },
    category: { en: "Agents", es: "Agentes" },
  },
  {
    command: "/model",
    desc: { en: "Switch Agy's reasoning model", es: "Cambia el modelo de razonamiento de Agy" },
    category: { en: "Brain", es: "Cerebro" },
  },
  {
    command: "/goal",
    desc: { en: "Autonomous verify-until-pass loop", es: "Bucle autónomo hasta pasar todas las pruebas" },
    category: { en: "Auto", es: "Auto" },
  },
  {
    command: "/diff",
    desc: { en: "Review staged code changes before applying", es: "Revisa el diff antes de aplicar cambios" },
    category: { en: "Review", es: "Revisión" },
  },
  {
    command: "/usage",
    desc: { en: "Inspect session quota & model budget", es: "Consulta cuota de sesión y consumo" },
    category: { en: "System", es: "Sistema" },
  },
];

export const CH9_SWARM_MEMBERS: SwarmMember[] = [
  { handle: "@coordinator", role: { en: "Lead", es: "Coord." }, model: "Orchestrator", accent: "#38bdf8" },
  { handle: "@architect", role: { en: "Rescue Map", es: "Mapa" }, model: "Neon", accent: "#22d3ee" },
  { handle: "@builder", role: { en: "Donations", es: "Donaciones" }, model: "Hydrogen", accent: "#fb923c" },
  { handle: "@i18n", role: { en: "EN/ES/VAL", es: "EN/ES/VAL" }, model: "Neon", accent: "#34d399" },
  { handle: "@auditor", role: { en: "Security", es: "Seguridad" }, model: "Gemini 4 Carbon", accent: "#c084fc" },
  { handle: "@verifier", role: { en: "Fresh QA", es: "QA Fresco" }, model: "Neon", accent: "#f43f5e" },
];

export const CH9_SWARM_POSTS: SwarmPost[] = [
  {
    seq: 1,
    from: "@coordinator",
    to: "@all",
    kind: "assign",
    text: {
      en: "Sharding pre-launch features: @architect Valencia Map, @builder Micro-Donations, @i18n EN/ES/Valencià, @auditor Gemini 4 Carbon audit.",
      es: "Reparto pre-estreno: @architect Mapa Valencia, @builder Microdonaciones, @i18n EN/ES/Valencià, @auditor auditoría Gemini 4 Carbon.",
    },
  },
  {
    seq: 2,
    from: "@architect",
    to: "@builder",
    kind: "update",
    text: {
      en: "Interactive Valencia rescue map landed: Ruzafa, Turia, El Carmen & Ciutat de les Arts pins with live counts.",
      es: "Mapa interactivo de Valencia listo: pines en Ruzafa, Turia, El Carmen y Ciudad de las Artes con conteo vivo.",
    },
  },
  {
    seq: 3,
    from: "@i18n",
    to: "@coordinator",
    kind: "update",
    text: {
      en: "Added Valencià switcher alongside EN & ES (Benvinguts a Huellas · Adopta a València).",
      es: "Añadido selector Valencià junto a EN y ES (Benvinguts a Huellas · Adopta a València).",
    },
  },
  {
    seq: 4,
    from: "@auditor",
    to: "@builder",
    kind: "update",
    text: {
      en: "Gemini 4 Carbon security check: micro-donation webhook HMAC verified, zero client secrets leaked.",
      es: "Auditoría Gemini 4 Carbon: firma HMAC de microdonaciones verificada, cero secretos expuestos.",
    },
  },
  {
    seq: 5,
    from: "@verifier",
    to: "@builder",
    kind: "bug",
    text: {
      en: "[BUG CAUGHT] Neighborhood filter stays stuck on Ruzafa after switching to Valencià + missing val.donateBtn key!",
      es: "[FALLO CAZADO] El filtro de barrio se queda atascado en Ruzafa al cambiar a Valencià y falta la clave val.donateBtn.",
    },
  },
  {
    seq: 6,
    from: "@builder",
    to: "@verifier",
    kind: "fix",
    text: {
      en: "Normalized filter IDs independent of locale + @i18n landed val.donateBtn. Ready for re-check!",
      es: "IDs de filtro normalizados independientes del idioma y @i18n añadió val.donateBtn. ¡Listo para re-verificar!",
    },
  },
  {
    seq: 7,
    from: "@verifier",
    to: "@coordinator",
    kind: "done",
    text: {
      en: "[PASS] Neighborhood filter bug fixed! Map, Micro-Donations & EN/ES/Valencià verified cleanly.",
      es: "[OK] ¡Fallo del filtro de barrios resuelto! Mapa, Microdonaciones y EN/ES/Valencià verificados.",
    },
  },
];

export const CH9_STEPS: readonly InteractiveTerminalStep[] = [
  {
    id: "ch9-slash-swarm",
    mode: "slash-menu",
    targetCommand: "/swarm",
    initialFilter: "/",
    commands: CH9_SLASH_COMMANDS,
    hint: {
      en: "Pick /swarm with ↑/↓ (or type /swarm) and press Enter to spin up 5 specialist drones",
      es: "Elige /swarm con ↑/↓ (o escribe /swarm) y pulsa Enter para activar 5 drones especialistas",
    },
  },
  {
    id: "ch9-swarm-board",
    mode: "swarm-board",
    swarmTitle: {
      en: "/swarm · Shelter HQ War Room Board",
      es: "/swarm · Tablón de la Sala de Mando",
    },
    members: CH9_SWARM_MEMBERS,
    posts: CH9_SWARM_POSTS,
    hint: {
      en: "Press Enter to run the 6-agent /swarm (or Space step-by-step), then Enter to merge verified work",
      es: "Pulsa Enter para lanzar el /swarm de 6 agentes (o Espacio paso a paso) y luego Enter para integrar",
    },
  },
  {
    id: "ch9-merge-prompt",
    mode: "prompt",
    stage: "prompt",
    suggestion: {
      en: "Merge the swarm's Valencia rescue map, micro-donation jar, and EN/ES/Valencià switcher into Paws.",
      es: "Integra en Huellas el mapa de rescate de Valencia, las microdonaciones y el selector EN/ES/Valencià.",
    },
    hint: {
      en: "Press Tab to fill the swarm merge prompt (or type your own), then Enter",
      es: "Pulsa Tab para usar la sugerencia (o escribe tu idea) y luego Enter",
    },
    planTitle: {
      en: "Plan · Merge Verified Swarm Branches",
      es: "Plan · Integrar Ramas Verificadas del Enjambre",
    },
    requirePlanApproval: false,
    planSteps: [
      {
        step: { en: "Mount interactive Valencia neighborhood Rescue Map", es: "Montar Mapa de Rescate interactivo por barrios" },
        file: "components/ValenciaRescueMap.tsx",
      },
      {
        step: { en: "Enable verified micro-donations goal bar (+5 / +10 / +25 €)", es: "Activar barra de microdonaciones verificadas (+5 / +10 / +25 €)" },
        file: "components/DonationBar.tsx",
      },
      {
        step: { en: "Activate EN / ES / Valencià language switcher", es: "Activar selector EN / ES / Valencià en local" },
        file: "lib/i18n-valencia.ts",
      },
    ],
  },
];

export const CH9_INITIAL_HISTORY: TerminalLogEntry[] = [
  {
    id: "ch9-boot",
    kind: "dim",
    text: {
      en: "Shelter HQ War Room · 15:00 CET · 6 hours to Launch Night · Multi-model pool ready",
      es: "Sala de Mando del Refugio · 15:00 CET · 6h para el estreno · Pool multi-modelo listo",
    },
  },
];

export type PreviewLocale = "en" | "es" | "val";

export interface BarrioRescueDog {
  id: string;
  name: string;
  barrio: "carmen" | "turia" | "ruzafa" | "ciutat";
  img: string;
  featured?: boolean;
  breed: Record<PreviewLocale, string>;
  blurb: Record<PreviewLocale, string>;
  badge: Record<PreviewLocale, string>;
}

export const CH9_RESCUE_DOGS: readonly BarrioRescueDog[] = [
  {
    id: "mia",
    name: "Mia",
    barrio: "ciutat",
    img: "/game/dog-idle.webp",
    featured: true,
    breed: {
      en: "Bichon Maltese · 1 yr",
      es: "Bichón Maltés · 1 año",
      val: "Bichon Maltés · 1 any",
    },
    blurb: {
      en: "Found at Ciutat de les Arts · Healed paw!",
      es: "Rescatada en Ciudad de las Artes · ¡Patita curada!",
      val: "Rescatada a la Ciutat de les Arts · Poteta curada!",
    },
    badge: {
      en: "★ Mia found here!",
      es: "★ ¡Aquí encontramos a Mia!",
      val: "★ Ací vam trobar la Mia!",
    },
  },
  {
    id: "canela",
    name: "Canela",
    barrio: "carmen",
    img: "/game/dog-canela.webp",
    featured: true,
    breed: {
      en: "Valencian Podenco · 2 yrs",
      es: "Podenco valenciano · 2 años",
      val: "Podenc valencià · 2 anys",
    },
    blurb: {
      en: "Cinnamon coat & bright eyes, loves El Carmen plazas.",
      es: "Pelaje canela y ojos ámbar, adora las plazas de El Carmen.",
      val: "Pelatge canyella i ulls ambre, adora les places d'El Carme.",
    },
    badge: {
      en: "Shelter Star",
      es: "Estrella",
      val: "Estrela",
    },
  },
  {
    id: "luna",
    name: "Luna",
    barrio: "ruzafa",
    img: "/game/dog-luna.webp",
    breed: {
      en: "Silver Galgo Mix · 3 yrs",
      es: "Galgo mestizo · 3 años",
      val: "Llebrer mestís · 3 anys",
    },
    blurb: {
      en: "Smart frisbee fan, already house-trained.",
      es: "Lista y juguetona, educada en casa.",
      val: "Llesta i juganera, educada a casa.",
    },
    badge: {
      en: "Ready to Adopt",
      es: "Lista para adoptar",
      val: "Llista per adoptar",
    },
  },
  {
    id: "toby",
    name: "Toby",
    barrio: "turia",
    img: "/game/dog-toby.webp",
    featured: true,
    breed: {
      en: "Golden Mix · 3 yrs",
      es: "Mestizo Golden · 3 años",
      val: "Mestís Golden · 3 anys",
    },
    blurb: {
      en: "Loves morning jogs along Jardín del Turia.",
      es: "Feliz trotando por el Jardín del Turia.",
      val: "Feliç corrent pel Jardí del Túria.",
    },
    badge: {
      en: "House Trained",
      es: "Educado",
      val: "Educat",
    },
  },
  {
    id: "bruno",
    name: "Bruno",
    barrio: "turia",
    img: "/game/dog-bruno.webp",
    breed: {
      en: "Podenco pup · 4 mo",
      es: "Cachorro podenco · 4 meses",
      val: "Cadell podenc · 4 mesos",
    },
    blurb: {
      en: "Playful Turia Fair pup with huge paws.",
      es: "Cachorro juguetón de la Feria del Turia.",
      val: "Cadell juganer de la Fira del Túria.",
    },
    badge: {
      en: "Turia Fair Pup",
      es: "Feria del Turia",
      val: "Fira del Túria",
    },
  },
  {
    id: "chispa",
    name: "Chispa",
    barrio: "ruzafa",
    img: "/game/dog-chispa.webp",
    breed: {
      en: "Bodeguero mix · 5 mo",
      es: "Cruce bodeguero · 5 meses",
      val: "Mestissa bodeguera · 5 mesos",
    },
    blurb: {
      en: "Loves belly rubs, great with kids & cats.",
      es: "Adora las caricias, genial con peques y gatos.",
      val: "Adora les carícies, genial amb xiquets i gats.",
    },
    badge: {
      en: "Turia Fair Pup",
      es: "Feria del Turia",
      val: "Fira del Túria",
    },
  },
  {
    id: "naranjito",
    name: "Naranjito",
    barrio: "carmen",
    img: "/game/dog-naranjito.webp",
    breed: {
      en: "Golden spaniel · 3 mo",
      es: "Spaniel dorado · 3 meses",
      val: "Spaniel daurat · 3 mesos",
    },
    blurb: {
      en: "Sunny orange pup who loves sunset naps.",
      es: "Bola de sol naranja, fan de las siestas al sol.",
      val: "Bola de sol taronja, fan de les migdiades al sol.",
    },
    badge: {
      en: "Turia Fair Pup",
      es: "Feria del Turia",
      val: "Fira del Túria",
    },
  },
];

export interface PreviewLocaleStrings {
  brand: string;
  headline: string;
  mapTitle: string;
  allLabel: string;
  dogsUnit: string;
  miaPin: string;
  barrioStripAll: string;
  barrioStripSelected: string;
  donateTitle: string;
  donateGoal: string;
  donateThanks: string;
  bugFixedPill: string;
}

export const CH9_PREVIEW_LOCALES: Record<PreviewLocale, PreviewLocaleStrings> = {
  en: {
    brand: "Paws Valencia",
    headline: "Pre-launch preview: explore rescued dogs by barrio & test shelter micro-donations.",
    mapTitle: "Valencia Rescue Map",
    allLabel: "All",
    dogsUnit: "dogs waiting",
    miaPin: "Mia found here!",
    barrioStripAll: "Featured rescues across Valencia",
    barrioStripSelected: "Rescued dogs in",
    donateTitle: "Shelter Food & Vet Micro-Donations · Local Test",
    donateGoal: "Goal €500",
    donateThanks: "Sample donation verified locally!",
    bugFixedPill: "Filter bug fixed by @verifier",
  },
  es: {
    brand: "Huellas Valencia",
    headline: "Vista previa pre-estreno: explora perros por barrios y prueba las microdonaciones.",
    mapTitle: "Mapa de Rescate Valencia",
    allLabel: "Todos",
    dogsUnit: "perros esperando",
    miaPin: "¡Aquí encontramos a Mia!",
    barrioStripAll: "Rescates destacados en Valencia",
    barrioStripSelected: "Perros rescatados en",
    donateTitle: "Microdonaciones · Prueba local",
    donateGoal: "Meta 500 €",
    donateThanks: "¡Donación de prueba verificada en local!",
    bugFixedPill: "Filtro arreglado por @verifier",
  },
  val: {
    brand: "Petjades València",
    headline: "Vista prèvia pre-estrena: explora gossos per barris i prova les microdonacions.",
    mapTitle: "Mapa de Rescat València",
    allLabel: "Tots",
    dogsUnit: "gossos esperant",
    miaPin: "Ací vam trobar la Mia!",
    barrioStripAll: "Rescats destacats a València",
    barrioStripSelected: "Gossos rescatats a",
    donateTitle: "Microdonacions · Prova local",
    donateGoal: "Objectiu 500 €",
    donateThanks: "Donació de prova verificada en local!",
    bugFixedPill: "Filtre verificat per @verifier",
  },
};

export interface Ch9Copy {
  card: { kicker: string; title: string; sub: string };
  caption: string;
  previewUrl: string;
  continueBtn: string;
  complete: {
    kicker: string;
    title: string;
    sub: string;
    learned: LearnedMove[];
    nextUp: string;
  };
}

export const CH9_COPY: Record<Lang, Ch9Copy> = {
  en: {
    card: {
      kicker: "Chapter 9",
      title: "Multi-Agent Swarm",
      sub: "Specialist models, a shared board, and a fresh-context verifier.",
    },
    caption: "Valencia Dog Shelter HQ · War Room · 15:00",
    previewUrl: "localhost:3000/paws",
    continueBtn: "Continue to Finale Prep ⏎",
    complete: {
      kicker: "Chapter 9 complete",
      title: "Swarm Verified & Merged",
      sub: "Five specialist drones built the Rescue Map, Micro-Donations, and Valencià for our pre-launch build — and @verifier caught a real bug before launch.",
      learned: [
        {
          id: "swarm",
          icon: "swarm",
          keys: "/swarm",
          what: "Shard independent features across multi-model workers (Neon, Hydrogen, Gemini 4 Carbon) in parallel.",
        },
        {
          id: "board",
          icon: "prompt",
          keys: "Shared Board",
          what: "Coordinate handoffs with @mentions so every agent stays aligned without colliding on files.",
        },
        {
          id: "verifier",
          icon: "shield",
          keys: "@verifier",
          what: "Use a fresh-context verifier to catch subtle edge-case bugs and confirm every fix.",
        },
      ],
      nextUp: "Next: Chapter 10 — GRAND FINALE! Valencia Launch Night & Live Vercel Drop.",
    },
  },
  es: {
    card: {
      kicker: "Capítulo 9",
      title: "Enjambre multi-agente",
      sub: "Modelos especialistas, tablón compartido y verificador fresco.",
    },
    caption: "Sede del Refugio de Valencia · Sala de Mando · 15:00",
    previewUrl: "localhost:3000/huellas",
    continueBtn: "Seguir al Gran Final ⏎",
    complete: {
      kicker: "Capítulo 9 completado",
      title: "Enjambre verificado e integrado",
      sub: "Cinco drones especialistas crearon el Mapa de Rescate, Microdonaciones y Valencià para la versión pre-estreno — y @verifier cazó un fallo real antes del estreno.",
      learned: [
        {
          id: "swarm",
          icon: "swarm",
          keys: "/swarm",
          what: "Divide tareas independientes entre modelos especialistas (Neon, Hydrogen, Gemini 4 Carbon) en paralelo.",
        },
        {
          id: "board",
          icon: "prompt",
          keys: "Tablón",
          what: "Coordina entregas con @menciones para que cada agente trabaje sin chocar en los mismos archivos.",
        },
        {
          id: "verifier",
          icon: "shield",
          keys: "@verifier",
          what: "Usa un verificador de contexto fresco para cazar bugs reales y validar cada corrección.",
        },
      ],
      nextUp: "Siguiente: Capítulo 10 — ¡GRAN FINAL! Noche de Estreno en Valencia y Vercel Drop en vivo.",
    },
  },
};
