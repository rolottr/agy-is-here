import type { Lang } from "../../engine/i18n";
import type { LearnedMove } from "../types";
import type { GoalCheckItem, InteractiveTerminalStep, SlashCommandItem, TerminalLogEntry } from "../../shared/terminal/types";

export const CH8_SLASH_COMMANDS: SlashCommandItem[] = [
  {
    command: "/goal",
    desc: { en: "Autonomous verify-until-pass loop", es: "Bucle autónomo hasta pasar todas las pruebas" },
    category: { en: "Auto", es: "Auto" },
  },
  {
    command: "/schedule",
    desc: { en: "Set a recurring cron check", es: "Programa una revisión periódica con cron" },
    category: { en: "Auto", es: "Auto" },
  },
  {
    command: "/diff",
    desc: { en: "Review staged code changes before applying", es: "Revisa el diff antes de aplicar cambios" },
    category: { en: "Review", es: "Revisión" },
  },
  {
    command: "/compact",
    desc: { en: "Compress session memory to reclaim context", es: "Compacta la memoria y libera contexto" },
    category: { en: "Memory", es: "Memoria" },
  },
  {
    command: "/usage",
    desc: { en: "Inspect session quota & model budget", es: "Consulta cuota de sesión y consumo" },
    category: { en: "System", es: "Sistema" },
  },
];

export const CH8_GOAL_CHECKS: GoalCheckItem[] = [
  { id: "alt", label: { en: "All puppy photos have EN/ES alt text", es: "Todas las fotos tienen texto alt EN/ES" } },
  { id: "kbd", label: { en: "Keyboard focus ring on Adopt buttons", es: "Anillo de foco por teclado en Adoptar" } },
  {
    id: "touch",
    label: { en: "Mobile touch targets >= 48×48px", es: "Botones táctiles móviles >= 48×48px" },
    initiallyFailing: true,
    patchFile: "components/DogCard.css",
  },
  {
    id: "contrast",
    label: { en: "WCAG AA contrast >= 4.5:1 on tags", es: "Contraste WCAG AA >= 4.5:1 en etiquetas" },
    initiallyFailing: true,
    patchFile: "components/AdoptionForm.tsx",
  },
  { id: "overflow", label: { en: "Zero horizontal overflow at 375px", es: "Sin desborde horizontal en 375px" } },
  { id: "i18n", label: { en: "Zero untranslated keys in ES mode", es: "Cero claves sin traducir en modo ES" } },
];

export const CH8_STEPS: readonly InteractiveTerminalStep[] = [
  {
    id: "ch8-slash-goal",
    mode: "slash-menu",
    targetCommand: "/goal",
    initialFilter: "/",
    commands: CH8_SLASH_COMMANDS,
    hint: {
      en: "Select /goal with ↑/↓ (or type /goal) and press Enter",
      es: "Elige /goal con ↑/↓ (o escribe /goal) y pulsa Enter",
    },
  },
  {
    id: "ch8-goal-loop",
    mode: "goal-loop",
    goalTitle: {
      en: "/goal · Overnight Pre-Launch Accessibility & Mobile Suite",
      es: "/goal · Suite Nocturna Pre-Estreno de Accesibilidad y Móvil",
    },
    checks: CH8_GOAL_CHECKS,
    cronExpression: "0 3 * * *",
    scheduleLabel: {
      en: "Every night at 03:00 CET: verify broken links, shelter feed & mobile tap targets.",
      es: "Cada noche a las 03:00 CET: revisar enlaces rotos, feed del refugio y botones móviles.",
    },
    hint: {
      en: "Press Enter to launch /goal (4/6 → auto-patch → 6/6 PASS), then press Enter to arm /schedule",
      es: "Pulsa Enter para lanzar /goal (4/6 → parcheo auto → 6/6 VERDE) y luego Enter para activar /schedule",
    },
  },
  {
    id: "ch8-polish-prompt",
    mode: "prompt",
    stage: "prompt",
    suggestion: {
      en: "Add a mobile viewport toggle, 6/6 accessibility badge, and nightly health monitor pill to our local Paws build.",
      es: "Añade un selector de vista móvil, insignia 6/6 de accesibilidad y monitor nocturno a nuestra copia local de Huellas.",
    },
    hint: {
      en: "Press Tab to fill the polish prompt (or type your own), then Enter",
      es: "Pulsa Tab para usar la sugerencia (o escribe tu idea) y luego Enter",
    },
    planTitle: {
      en: "Plan · Overnight Polish & Nightly Monitor",
      es: "Plan · Pulido Nocturno y Monitor Cron",
    },
    requirePlanApproval: false,
    planSteps: [
      {
        step: { en: "Enforce 48×48px touch targets & WCAG AA tag tokens", es: "Aplicar botones 48×48px y contraste WCAG AA" },
        file: "components/DogCard.css",
      },
      {
        step: { en: "Add interactive 375px Mobile / Desktop preview switch", es: "Añadir selector interactivo Móvil 375px / Escritorio" },
        file: "components/ViewportBar.tsx",
      },
      {
        step: { en: "Wire nightly 03:00 CET broken-link status pill", es: "Conectar estado del monitor nocturno 03:00 CET" },
        file: "app/health/cron.ts",
      },
    ],
  },
];

export const CH8_INITIAL_HISTORY: TerminalLogEntry[] = [
  {
    id: "ch8-boot",
    kind: "dim",
    text: {
      en: "Ruzafa Studio · 06:15 CET · Context healthy (24%) · Ready for overnight quality pass",
      es: "Estudio Ruzafa · 06:15 CET · Contexto sano (24%) · Listo para el pulido nocturno",
    },
  },
];

export interface Ch8DogCard {
  id: string;
  name: string;
  sprite: string;
  frameBg: string;
  breed: string;
  age: string;
  neighborhood: string;
  note: string;
  adoptBtn: string;
}

export interface Ch8AuditMetric {
  id: string;
  label: string;
  value: string;
}

export interface Ch8Copy {
  card: { kicker: string; title: string; sub: string };
  caption: string;
  preview: {
    url: string;
    a11yBadge: string;
    cronBadge: string;
    desktopBtn: string;
    mobileBtn: string;
    viewportHint: string;
    headline: string;
    tagContrast: string;
    tagTouch: string;
    miaNote: string;
    adoptBtn: string;
    tapTested: string;
    tapPrompt: string;
    auditTitle: string;
    auditPassPill: string;
    auditMetrics: Ch8AuditMetric[];
    desktopPill: string;
    mobileNav: {
      dogs: string;
      matchmaker: string;
      vet: string;
      foster: string;
      apply: string;
    };
    mobileTabNotes: {
      dogs: string;
      matchmaker: string;
      vet: string;
      foster: string;
      apply: string;
    };
    dogs: Ch8DogCard[];
    cronDetail: string;
    continueBtn: string;
  };
  complete: {
    kicker: string;
    title: string;
    sub: string;
    learned: LearnedMove[];
    nextUp: string;
  };
}

export const CH8_COPY: Record<Lang, Ch8Copy> = {
  en: {
    card: {
      kicker: "Chapter 8",
      title: "Overnight Polish",
      sub: "Autonomous verify-until-pass loops and nightly health checks.",
    },
    caption: "Ruzafa Studio · Valencia · 06:15 · Dawn",
    preview: {
      url: "localhost:3000/paws",
      a11yBadge: "6/6 Accessibility & Mobile Green",
      cronBadge: "Nightly Monitor Armed · 0 3 * * *",
      desktopBtn: "Desktop",
      mobileBtn: "Mobile 375px",
      viewportHint: "Toggle view (V)",
      headline: "Every lost dog in Valencia — crisp on every screen.",
      tagContrast: "WCAG AA 7.2:1",
      tagTouch: "48×48px Tap",
      miaNote: "Paw healed, high-contrast tags, visible focus ring, 0px overflow.",
      adoptBtn: "Adopt Mia",
      tapTested: "✓ 48×48px Tap Verified!",
      tapPrompt: "Tap any 48px Adopt button in the phone to verify focus & touch.",
      auditTitle: "Live Mobile & WCAG Audit",
      auditPassPill: "6/6 PASS",
      auditMetrics: [
        { id: "contrast", label: "Contrast 7.2:1", value: "WCAG AA+" },
        { id: "tap", label: "Tap Targets 48×48px", value: "Touch OK" },
        { id: "focus", label: "Keyboard Focus Ring", value: "Visible" },
        { id: "overflow", label: "Overflow 0px", value: "375px Fit" },
        { id: "i18n", label: "ES i18n 100%", value: "EN / ES" },
        { id: "cron", label: "Cron 03:00 CET", value: "Armed" },
      ],
      desktopPill: "1280px · Responsive (V)",
      mobileNav: {
        dogs: "Dogs 43",
        matchmaker: "Match",
        vet: "Vet",
        foster: "Foster",
        apply: "Apply",
      },
      mobileTabNotes: {
        dogs: "✓ Dogs (43) · 40 shelter + 3 Turia pups",
        matchmaker: "✓ Built in Ch.2 · Matchmaker Quiz active",
        vet: "✓ Built in Ch.5 · Vet MCP seals verified",
        foster: "✓ Built in Ch.6 · Foster Fair (+3) active",
        apply: "✓ Built in Ch.7 · +34 / RIVIA Form live",
      },
      dogs: [
        {
          id: "mia",
          name: "Mia",
          sprite: "/game/dog-idle.webp",
          frameBg: "linear-gradient(160deg, #e0f2fe 0%, #bae6fd 56%, #7dd3fc 100%)",
          breed: "Bichon · Healed",
          age: "1 yr",
          neighborhood: "Ruzafa",
          note: "Paw fully healed by Dr. Carmen — verified vaccines & 7.2:1 contrast tags.",
          adoptBtn: "Adopt Mia",
        },
        {
          id: "canela",
          name: "Canela",
          sprite: "/game/dog-canela.webp",
          frameBg: "linear-gradient(160deg, #fff7ed 0%, #ffedd5 56%, #fed7aa 100%)",
          breed: "Valencian Podenco",
          age: "2 yrs",
          neighborhood: "El Carmen",
          note: "Warm cinnamon coat, RIVIA microchip verified, zero horizontal overflow.",
          adoptBtn: "Adopt Canela",
        },
      ],
      cronDetail: "Next automated broken-link & shelter feed check: 03:00 CET",
      continueBtn: "Continue to Next Beat ⏎",
    },
    complete: {
      kicker: "Chapter 8 complete",
      title: "6/6 Green at Dawn",
      sub: "Agy fixed every mobile & WCAG issue autonomously and armed a nightly guard for Valencia's dogs.",
      learned: [
        {
          id: "goal",
          icon: "target",
          keys: "/goal",
          what: "Run an autonomous verify-until-pass loop: test, patch failures, and re-run until green.",
        },
        {
          id: "schedule",
          icon: "sparkles",
          keys: "/schedule",
          what: "Set a recurring cron job (0 3 * * *) to catch broken shelter links automatically.",
        },
        {
          id: "a11y",
          icon: "shield",
          keys: "6/6 a11y",
          what: "Build accessible WCAG contrast, keyboard focus rings, and 48px mobile tap targets.",
        },
      ],
      nextUp: "Next: Chapter 9. Summon a full multi-agent /swarm at the Shelter HQ War Room.",
    },
  },
  es: {
    card: {
      kicker: "Capítulo 8",
      title: "Pulido nocturno",
      sub: "Bucles autónomos hasta pasar pruebas y chequeos nocturnos.",
    },
    caption: "Estudio Ruzafa · Valencia · 06:15 · Amanecer",
    preview: {
      url: "localhost:3000/huellas",
      a11yBadge: "6/6 Accesibilidad y Móvil en Verde",
      cronBadge: "Monitor Nocturno Activo · 0 3 * * *",
      desktopBtn: "Escritorio",
      mobileBtn: "Móvil 375px",
      viewportHint: "Cambiar vista (V)",
      headline: "Cada perro perdido en Valencia — impecable en cualquier pantalla.",
      tagContrast: "WCAG AA 7.2:1",
      tagTouch: "Botón 48×48px",
      miaNote: "Patita curada, contraste alto, foco visible y cero desborde.",
      adoptBtn: "Adoptar a Mia",
      tapTested: "✓ ¡Botón 48×48px verificado!",
      tapPrompt: "Pulsa cualquier botón Adoptar de 48px en el móvil para verificar foco y toque.",
      auditTitle: "Auditoría Móvil y WCAG en Vivo",
      auditPassPill: "6/6 VERDE",
      auditMetrics: [
        { id: "contrast", label: "Contraste 7.2:1", value: "WCAG AA+" },
        { id: "tap", label: "Botones 48×48px", value: "Táctil OK" },
        { id: "focus", label: "Anillo de foco", value: "Visible" },
        { id: "overflow", label: "Desborde 0px", value: "375px OK" },
        { id: "i18n", label: "ES i18n 100%", value: "ES / EN" },
        { id: "cron", label: "Cron 03:00 CET", value: "Activo" },
      ],
      desktopPill: "1280px · Adaptable (V)",
      mobileNav: {
        dogs: "Perros 43",
        matchmaker: "Test",
        vet: "Vet",
        foster: "Acogida",
        apply: "Solicitar",
      },
      mobileTabNotes: {
        dogs: "✓ Perros (43) · 40 refugio + 3 Turia",
        matchmaker: "✓ Cap.2 · Test de Adopción activo",
        vet: "✓ Cap.5 · Sellos Vet MCP verificados",
        foster: "✓ Cap.6 · Acogida Feria (+3) activa",
        apply: "✓ Cap.7 · Formulario +34 / RIVIA activo",
      },
      dogs: [
        {
          id: "mia",
          name: "Mia",
          sprite: "/game/dog-idle.webp",
          frameBg: "linear-gradient(160deg, #e0f2fe 0%, #bae6fd 56%, #7dd3fc 100%)",
          breed: "Bichón · Curada",
          age: "1 año",
          neighborhood: "Ruzafa",
          note: "Patita curada por la Dra. Carmen — vacunas al día y contraste 7.2:1.",
          adoptBtn: "Adoptar a Mia",
        },
        {
          id: "canela",
          name: "Canela",
          sprite: "/game/dog-canela.webp",
          frameBg: "linear-gradient(160deg, #fff7ed 0%, #ffedd5 56%, #fed7aa 100%)",
          breed: "Podenco valenciano",
          age: "2 años",
          neighborhood: "El Carmen",
          note: "Pelaje canela, chip RIVIA verificado y cero desborde horizontal.",
          adoptBtn: "Adoptar a Canela",
        },
      ],
      cronDetail: "Próxima revisión automática de enlaces y refugio: 03:00 CET",
      continueBtn: "Seguir adelante ⏎",
    },
    complete: {
      kicker: "Capítulo 8 completado",
      title: "6/6 en verde al alba",
      sub: "Agy corrigió de forma autónoma cada fallo móvil y WCAG, y dejó un vigilante nocturno para Huellas.",
      learned: [
        {
          id: "goal",
          icon: "target",
          keys: "/goal",
          what: "Bucle autónomo hasta pasar todas las pruebas: prueba, parchea fallos y vuelve a verificar.",
        },
        {
          id: "schedule",
          icon: "sparkles",
          keys: "/schedule",
          what: "Programa un cron recurrente (0 3 * * *) para detectar enlaces rotos cada madrugada.",
        },
        {
          id: "a11y",
          icon: "shield",
          keys: "6/6 a11y",
          what: "Asegura contraste WCAG AA, foco visible por teclado y botones táctiles de 48px.",
        },
      ],
      nextUp: "Siguiente: Capítulo 9. Lanza un /swarm multi-agente en la Sala de Mando del Refugio.",
    },
  },
};
