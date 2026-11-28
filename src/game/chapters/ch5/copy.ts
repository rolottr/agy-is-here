import type { Lang } from "../../engine/i18n";
import type { McpToolDef, PlanStepItem, TerminalLogEntry } from "../../shared/terminal/types";
import type { LearnedMove } from "../types";

export interface VetDogRecord {
  id: string;
  name: string;
  sprite: string;
  frameBg: string;
  breed: string;
  age: string;
  location: string;
  chipId: string;
  rabiesLabel: string;
  sealLabel: string;
  accent: string;
  isMia?: boolean;
}

export interface Ch5Copy {
  card: { kicker: string; title: string; sub: string };
  caption: string;
  promptSuggestion: string;
  planTitle: string;
  hints: {
    slash: string;
    inspector: string;
    prompt: string;
  };
  logs: {
    sessionReady: string;
    mcpOpened: string;
    toolsVerified: string;
    badgesShipped: string;
  };
  preview: {
    url: string;
    tagline: string;
    badgeLive: string;
    passportHeading: string;
    rabiesOk: string;
    chipLabel: string;
    clinicSeal: string;
    clinicName: string;
    vetName: string;
    registryNote: string;
    selectHint: string;
    dogs: VetDogRecord[];
  };
  complete: {
    kicker: string;
    title: string;
    subtitle: string;
    learned: LearnedMove[];
    nextUp: string;
  };
}

export const CH5_MCP_TOOLS: McpToolDef[] = [
  {
    name: "get_vaccine_status",
    args: { dogId: "mia-001", includeShelterBatch: "true" },
    summary: {
      en: "Fetch verified rabies & parvovirus record from Dr. Carmen's clinic",
      es: "Consulta vacunas verificadas de rabia y parvo en la clínica",
    },
    response: {
      dogId: "mia-001",
      name: "Mia",
      clinic: "Clínica Veterinaria Ruzafa",
      vet: "Dr. Carmen Morales",
      rabies: "VALID_2027",
      parvo: "VALID_2027",
      clinicSeal: "VLC-VET-0924",
      passportVerified: true,
    },
  },
  {
    name: "lookup_microchip",
    args: { chipId: "ES-941000028471" },
    summary: {
      en: "Verify RIVIA Valencia municipal microchip registration",
      es: "Comprueba el microchip en el registro municipal RIVIA Valencia",
    },
    response: {
      chipId: "ES-941000028471",
      registry: "RIVIA Valencia",
      status: "HOME_REGISTERED",
      adoptable: false,
      batchVerified: 40,
      shelterCode: "VLC-PAWS-040",
    },
  },
];

export const CH5_PLAN_STEPS: PlanStepItem[] = [
  {
    step: {
      en: "Register valencia-vet-mcp server in mcp_config.json",
      es: "Registrar el servidor valencia-vet-mcp en mcp_config.json",
    },
    file: ".agy/mcp_config.json",
  },
  {
    step: {
      en: "Wire get_vaccine_status & lookup_microchip into Paws data loader",
      es: "Conectar get_vaccine_status y lookup_microchip al cargador de Huellas",
    },
    file: "lib/mcp/vetClient.ts",
  },
  {
    step: {
      en: "Render live Verified Vet Passport badges & Dr. Carmen's clinic seal",
      es: "Mostrar insignias de Pasaporte Veterinario y el sello de la Dra. Carmen",
    },
    file: "components/VetPassportBadge.tsx",
  },
];

export const CH5_INITIAL_HISTORY: TerminalLogEntry[] = [
  {
    id: "ch5-init-1",
    kind: "dim",
    text: {
      en: "Detected .agy/mcp_config.json · 1 external server ready (valencia-vet-mcp)",
      es: "Detectado .agy/mcp_config.json · 1 servidor externo listo (valencia-vet-mcp)",
    },
  },
];

export const CH5_COPY: Record<Lang, Ch5Copy> = {
  en: {
    card: {
      kicker: "Chapter 5",
      title: "Vet Records via MCP",
      sub: "Dr. Carmen's clinic. Live vaccine tools. Zero guesswork.",
    },
    caption: "Valencia · Dr. Carmen's Ruzafa Vet Clinic · 16:45",
    promptSuggestion:
      "Add Verified Vet Passport badges to Mia and our shelter dogs using valencia-vet-mcp vaccine status, RIVIA microchip IDs, and Dr. Carmen's clinic seal.",
    planTitle: "Plan · Verified Vet Passports via valencia-vet-mcp",
    hints: {
      slash: "Pick /mcp in the slash menu and press Enter",
      inspector: "Connect valencia-vet-mcp and run get_vaccine_status + lookup_microchip",
      prompt: "Press Tab to fill the Vet Passport prompt (or write your own), then Enter",
    },
    logs: {
      sessionReady: "✓ Connected to Clínica Veterinaria Ruzafa workspace",
      mcpOpened: "→ Opened /mcp inspector · reading .agy/mcp_config.json",
      toolsVerified: "✓ valencia-vet-mcp: get_vaccine_status & lookup_microchip returned verified JSON",
      badgesShipped: "✓ Verified Vet Passports wired locally at http://localhost:3000/paws",
    },
    preview: {
      url: "localhost:3000/paws",
      tagline: "Clinical health records wired via local MCP (valencia-vet-mcp)",
      badgeLive: "Local MCP Synced",
      passportHeading: "Verified Vet Passport",
      rabiesOk: "Rabies · Valid",
      chipLabel: "Microchip",
      clinicSeal: "Clinic Seal",
      clinicName: "Clínica Vet. Ruzafa",
      vetName: "Dr. Carmen Morales",
      registryNote: "RIVIA Valencia · 40/40 shelter records verified",
      selectHint: "Pick any dog to inspect her live MCP passport",
      dogs: [
        {
          id: "mia",
          name: "Mia",
          sprite: "/game/dog-idle.webp",
          frameBg: "linear-gradient(160deg, #e0f2fe 0%, #ccfbf1 58%, #99f6e4 100%)",
          breed: "Bichon Maltese · Paw healed",
          age: "1 yr",
          location: "Ruzafa, Valencia",
          chipId: "ES-941000028471",
          rabiesLabel: "Rabies + Parvo ✓",
          sealLabel: "Seal VLC-VET-0924",
          accent: "#14b8a6",
          isMia: true,
        },
        {
          id: "toby",
          name: "Toby",
          sprite: "/game/dog-toby.webp",
          frameBg: "linear-gradient(160deg, #eff6ff 0%, #dbeafe 58%, #bfdbfe 100%)",
          breed: "Golden Mix",
          age: "3 yrs",
          location: "Jardín del Turia",
          chipId: "ES-941000031109",
          rabiesLabel: "Rabies + Parvo ✓",
          sealLabel: "Seal VLC-VET-0925",
          accent: "#38bdf8",
        },
        {
          id: "canela",
          name: "Canela",
          sprite: "/game/dog-canela.webp",
          frameBg: "linear-gradient(160deg, #fff7ed 0%, #ffedd5 58%, #fed7aa 100%)",
          breed: "Valencian Podenco",
          age: "2 yrs",
          location: "El Carmen",
          chipId: "ES-941000034882",
          rabiesLabel: "Rabies + Parvo ✓",
          sealLabel: "Seal VLC-VET-0926",
          accent: "#f59e0b",
        },
      ],
    },
    complete: {
      kicker: "Chapter 5 complete",
      title: "Vet Passports Verified",
      subtitle: "Mia and every Valencia shelter dog now show verified clinical vaccine & microchip proof in your local build via MCP.",
      learned: [
        {
          id: "mcp",
          keys: "/mcp",
          what: "Inspect and connect external Model Context Protocol servers right from Antigravity CLI.",
          icon: "plug",
        },
        {
          id: "mcp-config",
          keys: "mcp_config.json",
          what: "Declare trusted tool servers once so Agy discovers real schemas automatically.",
          icon: "terminal",
        },
        {
          id: "mcp-tools",
          keys: "External Tools",
          what: "Call live clinic endpoints (get_vaccine_status, lookup_microchip) instead of guessing data.",
          icon: "shield",
        },
      ],
      nextUp: "Next: Chapter 6. Build reusable rescue skills at Turia Park with /skills & SKILL.md.",
    },
  },
  es: {
    card: {
      kicker: "Capítulo 5",
      title: "Historial vet con MCP",
      sub: "Clínica de la Dra. Carmen. Herramientas reales. Cero suposiciones.",
    },
    caption: "Valencia · Clínica Veterinaria Dra. Carmen · Ruzafa · 16:45",
    promptSuggestion:
      "Añade insignias de Pasaporte Veterinario verificado a Mia y a los perros del refugio con vacunas, microchip RIVIA y sello de la Dra. Carmen desde valencia-vet-mcp.",
    planTitle: "Plan · Pasaportes Veterinarios con valencia-vet-mcp",
    hints: {
      slash: "Elige /mcp en el menú slash y pulsa Enter",
      inspector: "Conecta valencia-vet-mcp y ejecuta get_vaccine_status + lookup_microchip",
      prompt: "Pulsa Tab para usar la sugerencia de Pasaporte Vet (o escribe la tuya) y pulsa Enter",
    },
    logs: {
      sessionReady: "✓ Conectado al espacio de Clínica Veterinaria Ruzafa",
      mcpOpened: "→ Inspector /mcp abierto · leyendo .agy/mcp_config.json",
      toolsVerified: "✓ valencia-vet-mcp: get_vaccine_status y lookup_microchip devolvieron JSON verificado",
      badgesShipped: "✓ Pasaportes Veterinarios conectados en local en http://localhost:3000/huellas",
    },
    preview: {
      url: "localhost:3000/huellas",
      tagline: "Historiales clínicos conectados vía MCP local (valencia-vet-mcp)",
      badgeLive: "MCP local activo",
      passportHeading: "Pasaporte Veterinario Verificado",
      rabiesOk: "Rabia · Al día",
      chipLabel: "Microchip",
      clinicSeal: "Sello Clínico",
      clinicName: "Clínica Vet. Ruzafa",
      vetName: "Dra. Carmen Morales",
      registryNote: "RIVIA Valencia · 40/40 perros del refugio verificados",
      selectHint: "Elige un perro para revisar su pasaporte MCP",
      dogs: [
        {
          id: "mia",
          name: "Mia",
          sprite: "/game/dog-idle.webp",
          frameBg: "linear-gradient(160deg, #e0f2fe 0%, #ccfbf1 58%, #99f6e4 100%)",
          breed: "Bichón maltés · Patita curada",
          age: "1 año",
          location: "Ruzafa, Valencia",
          chipId: "ES-941000028471",
          rabiesLabel: "Rabia + Parvo ✓",
          sealLabel: "Sello VLC-VET-0924",
          accent: "#14b8a6",
          isMia: true,
        },
        {
          id: "toby",
          name: "Toby",
          sprite: "/game/dog-toby.webp",
          frameBg: "linear-gradient(160deg, #eff6ff 0%, #dbeafe 58%, #bfdbfe 100%)",
          breed: "Mestizo Golden",
          age: "3 años",
          location: "Jardín del Turia",
          chipId: "ES-941000031109",
          rabiesLabel: "Rabia + Parvo ✓",
          sealLabel: "Sello VLC-VET-0925",
          accent: "#38bdf8",
        },
        {
          id: "canela",
          name: "Canela",
          sprite: "/game/dog-canela.webp",
          frameBg: "linear-gradient(160deg, #fff7ed 0%, #ffedd5 58%, #fed7aa 100%)",
          breed: "Podenco valenciano",
          age: "2 años",
          location: "El Carmen",
          chipId: "ES-941000034882",
          rabiesLabel: "Rabia + Parvo ✓",
          sealLabel: "Sello VLC-VET-0926",
          accent: "#f59e0b",
        },
      ],
    },
    complete: {
      kicker: "Capítulo 5 completado",
      title: "Pasaportes verificados",
      subtitle: "Mia y los perros del refugio ya muestran sus vacunas y microchips verificados en tu versión local vía MCP.",
      learned: [
        {
          id: "mcp",
          keys: "/mcp",
          what: "Inspecciona y conecta servidores externos Model Context Protocol desde Antigravity CLI.",
          icon: "plug",
        },
        {
          id: "mcp-config",
          keys: "mcp_config.json",
          what: "Declara servidores de herramientas de confianza para que Agy descubra sus esquemas.",
          icon: "terminal",
        },
        {
          id: "mcp-tools",
          keys: "Herramientas MCP",
          what: "Invoca APIs reales de la clínica (get_vaccine_status, lookup_microchip) sin inventar datos.",
          icon: "shield",
        },
      ],
      nextUp: "Siguiente: Capítulo 6. Crea skills reutilizables en el Parque del Turia con /skills y SKILL.md.",
    },
  },
};
