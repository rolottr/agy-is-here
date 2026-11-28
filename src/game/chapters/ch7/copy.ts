import type { Lang } from "../../engine/i18n";
import type { BiText, DiffLine, PlanStepItem, TerminalLogEntry } from "../../shared/terminal/types";
import type { LearnedMove } from "../types";

export interface AdoptionApplicantDog {
  id: string;
  name: string;
  sprite: string;
  frameBg: string;
  breed: string;
  chipId: string;
  samplePhone: string;
  sampleApplicant: string;
  accent: string;
  isMia?: boolean;
}

export interface Ch7Copy {
  card: { kicker: string; title: string; sub: string };
  caption: string;
  promptSuggestion: string;
  planTitle: string;
  hints: {
    contextDiff: string;
    prompt: string;
  };
  logs: {
    compacted: string;
    diffApproved: string;
    formShipped: string;
  };
  preview: {
    url: string;
    memoryBadge: string;
    diffBadge: string;
    tagline: string;
    memoryTitle: string;
    keptLabel: string;
    keptItems: string[];
    trimmedLabel: string;
    formTitle: string;
    applicantLabel: string;
    phoneLabel: string;
    phoneValid: string;
    chipLabel: string;
    submitBtn: string;
    submitDone: string;
    footerNote: string;
    dogs: AdoptionApplicantDog[];
  };
  complete: {
    kicker: string;
    title: string;
    subtitle: string;
    learned: LearnedMove[];
    nextUp: string;
  };
}

export const CH7_BTW_QUESTION: BiText = {
  en: "/btw What regex validates Spanish mobile numbers (+34 6xx/7xx) and RIVIA microchips?",
  es: "/btw ¿Qué expresión valida móviles españoles (+34 6xx/7xx) y microchips RIVIA?",
};

export const CH7_BTW_ANSWER: BiText = {
  en: "Use /^(\\+34\\s?)?[67]\\d{8}$/ for Spanish mobile numbers and /^ES-\\d{12}$/ for RIVIA microchips. (+0% context added)",
  es: "Usa /^(\\+34\\s?)?[67]\\d{8}$/ para móviles de España y /^ES-\\d{12}$/ para microchips RIVIA. (+0% contexto añadido)",
};

export const CH7_DIFF_LINES: DiffLine[] = [
  { type: "hunk", text: "@@ -18,3 +18,5 @@ export function validateApplication(phone: string, chipId: string)" },
  { type: "ctx", oldLine: 18, newLine: 18, text: "  const cleanPhone = phone.replace(/\\s+/g, '');" },
  { type: "del", oldLine: 19, text: "  return cleanPhone.length > 6;" },
  { type: "add", newLine: 19, text: "  const validEsPhone = /^(\\+34)?[67]\\d{8}$/.test(cleanPhone);" },
  { type: "add", newLine: 20, text: "  const validRiviaChip = /^ES-\\d{12}$/.test(chipId);" },
  { type: "add", newLine: 21, text: "  return { validEsPhone, validRiviaChip, ok: validEsPhone && validRiviaChip };" },
  { type: "ctx", oldLine: 20, newLine: 22, text: "}" },
];

export const CH7_PLAN_STEPS: PlanStepItem[] = [
  {
    step: {
      en: "Add Spanish +34 mobile & RIVIA microchip validator helper",
      es: "Añadir validador de móvil español +34 y microchip RIVIA",
    },
    file: "lib/validators/valencia.ts",
  },
  {
    step: {
      en: "Wire Adoption Application Form with instant validation into local Paws",
      es: "Conectar Formulario de Adopción con validación instantánea en Huellas local",
    },
    file: "components/AdoptionForm.tsx",
  },
  {
    step: {
      en: "Attach Session Memory summary (88% → 24%) & approved /diff badge",
      es: "Añadir tarjeta de Memoria de Sesión (88% → 24%) e insignia /diff aprobado",
    },
    file: "components/SessionMemoryCard.tsx",
  },
];

export const CH7_INITIAL_HISTORY: TerminalLogEntry[] = [
  {
    id: "ch7-init-1",
    kind: "warn",
    text: {
      en: "⚠ Context window at 88% (176k / 200k tokens) · Same chat thread since 09:15 (48 turns)",
      es: "⚠ Ventana de contexto al 88% (176k / 200k tokens) · Mismo hilo desde las 09:15 (48 turnos)",
    },
  },
];

export const CH7_COPY: Record<Lang, Ch7Copy> = {
  en: {
    card: {
      kicker: "Chapter 7",
      title: "Keep Memory Sharp",
      sub: "Same thread all day. 88% context. One /btw. One /compact. Clean /diff.",
    },
    caption: "Valencia · Ruzafa Late-Night Sprint Studio · 23:40",
    promptSuggestion:
      "Wire the Adoption Application Form into our local Paws build with Spanish +34 phone and RIVIA microchip validation using our compacted 24% context and approved /diff.",
    planTitle: "Plan · Adoption Application Form & Session Memory (24% context)",
    hints: {
      contextDiff: "Press Enter (or 1 → 2 → 3) to ask /btw, run /compact to 24%, and approve /diff",
      prompt: "Press Tab to fill the Adoption Form prompt (or write your own), then Enter",
    },
    logs: {
      compacted: "✓ /compact distilled full-day thread (88% → 24% · all decisions preserved)",
      diffApproved: "✓ /diff approved for components/AdoptionForm.tsx (+3 -1)",
      formShipped: "✓ Adoption Application Form & Session Memory ready at http://localhost:3000/paws",
    },
    preview: {
      url: "localhost:3000/paws",
      memoryBadge: "Memory 88% → 24%",
      diffBadge: "/diff Approved ✓",
      tagline: "Same-day thread compacted cleanly — Adoption Application Form ready for local testing.",
      memoryTitle: "Compacted Session Memory",
      keptLabel: "Preserved decisions",
      keptItems: ["AGENTS.md brand", "43 shelter dogs", "Vet MCP seals", "SKILL.md cards"],
      trimmedLabel: "Trimmed: 48 raw file reads & old terminal logs (-128k tokens)",
      formTitle: "Adoption Application Form · Local Test",
      applicantLabel: "Sample family",
      phoneLabel: "Spain mobile (+34)",
      phoneValid: "Valid +34 ✓",
      chipLabel: "RIVIA Chip",
      submitBtn: "Test Local Validation",
      submitDone: "✓ Form Validated Locally (Ready for Launch)",
      footerNote: "Long thread compacted 88% → 24% · /btw side check added 0% clutter",
      dogs: [
        {
          id: "mia",
          name: "Mia",
          sprite: "/game/dog-idle.webp",
          frameBg: "linear-gradient(160deg, #e0f2fe 0%, #bae6fd 58%, #7dd3fc 100%)",
          breed: "Bichon Maltese · Ruzafa",
          chipId: "ES-941000028471",
          samplePhone: "+34 612 345 678",
          sampleApplicant: "Familia Navarro · Ruzafa",
          accent: "#0369a1",
          isMia: true,
        },
        {
          id: "canela",
          name: "Canela",
          sprite: "/game/dog-canela.webp",
          frameBg: "linear-gradient(160deg, #fff7ed 0%, #ffedd5 58%, #fed7aa 100%)",
          breed: "Valencian Podenco · El Carmen",
          chipId: "ES-941000034882",
          samplePhone: "+34 644 892 110",
          sampleApplicant: "Laura & Marc · Benimaclet",
          accent: "#c2410c",
        },
        {
          id: "chispa",
          name: "Chispa",
          sprite: "/game/dog-chispa.webp",
          frameBg: "linear-gradient(160deg, #fefce8 0%, #fef3c7 58%, #fde68a 100%)",
          breed: "Bodeguero mix · Ruzafa",
          chipId: "ES-941000039218",
          samplePhone: "+34 677 204 519",
          sampleApplicant: "Carlos Ferrer · El Carmen",
          accent: "#a16207",
        },
      ],
    },
    complete: {
      kicker: "Chapter 7 complete",
      title: "Memory Sharp, Form Validated",
      subtitle: "You distilled a full-day thread from 88% to 24% context and wired a validated Adoption Application Form locally.",
      learned: [
        {
          id: "btw",
          keys: "/btw",
          what: "Ask quick side questions (like Spanish phone regex) without bloating your active thread.",
          icon: "memory",
        },
        {
          id: "compact",
          keys: "/compact",
          what: "Distill a marathon conversation (88% → 24%) while keeping every key decision intact.",
          icon: "sparkles",
        },
        {
          id: "diff",
          keys: "/diff",
          what: "Inspect exact line-by-line git diffs before approving changes into your local build.",
          icon: "shield",
        },
      ],
      nextUp: "Next: Chapter 8. Launch an overnight pre-launch /goal test suite and /schedule monitor at dawn.",
    },
  },
  es: {
    card: {
      kicker: "Capítulo 7",
      title: "Memoria al día",
      sub: "Mismo hilo todo el día. 88% contexto. Un /btw. Un /compact. Un /diff limpio.",
    },
    caption: "Valencia · Estudio Sprint Nocturno · Ruzafa · 23:40",
    promptSuggestion:
      "Conecta el Formulario de Adopción en nuestra copia local de Huellas con validación de teléfono español +34 y microchip RIVIA usando el contexto compactado al 24% y el /diff aprobado.",
    planTitle: "Plan · Formulario de Adopción y Memoria de Sesión (24% contexto)",
    hints: {
      contextDiff: "Pulsa Enter (o 1 → 2 → 3) para usar /btw, /compact al 24% y aprobar /diff",
      prompt: "Pulsa Tab para usar la sugerencia del Formulario de Adopción (o escribe la tuya) y pulsa Enter",
    },
    logs: {
      compacted: "✓ /compact resumió el hilo de todo el día (88% → 24% · decisiones clave preservadas)",
      diffApproved: "✓ /diff aprobado en components/AdoptionForm.tsx (+3 -1)",
      formShipped: "✓ Formulario de Adopción y Memoria de Sesión listos en http://localhost:3000/huellas",
    },
    preview: {
      url: "localhost:3000/huellas",
      memoryBadge: "Memoria 88% → 24%",
      diffBadge: "/diff Aprobado ✓",
      tagline: "Hilo maratoniano compactado sin pérdidas — Formulario de Adopción listo para probar en local.",
      memoryTitle: "Memoria de sesión compactada",
      keptLabel: "Decisiones intactas",
      keptItems: ["Marca AGENTS.md", "43 perros refugio", "Sellos MCP vet.", "Fichas SKILL.md"],
      trimmedLabel: "Eliminado: 48 lecturas de archivos y logs antiguos (-128k tokens)",
      formTitle: "Formulario de Adopción · Prueba local",
      applicantLabel: "Familia de prueba",
      phoneLabel: "Móvil España (+34)",
      phoneValid: "+34 Válido ✓",
      chipLabel: "Chip RIVIA",
      submitBtn: "Probar validación local",
      submitDone: "✓ Formulario validado en local (Listo para estreno)",
      footerNote: "Hilo largo compactado 88% → 24% · consulta /btw sumó 0% de ruido",
      dogs: [
        {
          id: "mia",
          name: "Mia",
          sprite: "/game/dog-idle.webp",
          frameBg: "linear-gradient(160deg, #e0f2fe 0%, #bae6fd 58%, #7dd3fc 100%)",
          breed: "Bichón maltés · Ruzafa",
          chipId: "ES-941000028471",
          samplePhone: "+34 612 345 678",
          sampleApplicant: "Familia Navarro · Ruzafa",
          accent: "#0369a1",
          isMia: true,
        },
        {
          id: "canela",
          name: "Canela",
          sprite: "/game/dog-canela.webp",
          frameBg: "linear-gradient(160deg, #fff7ed 0%, #ffedd5 58%, #fed7aa 100%)",
          breed: "Podenco valenciano · El Carmen",
          chipId: "ES-941000034882",
          samplePhone: "+34 644 892 110",
          sampleApplicant: "Laura y Marc · Benimaclet",
          accent: "#c2410c",
        },
        {
          id: "chispa",
          name: "Chispa",
          sprite: "/game/dog-chispa.webp",
          frameBg: "linear-gradient(160deg, #fefce8 0%, #fef3c7 58%, #fde68a 100%)",
          breed: "Cruce bodeguero · Ruzafa",
          chipId: "ES-941000039218",
          samplePhone: "+34 677 204 519",
          sampleApplicant: "Carlos Ferrer · El Carmen",
          accent: "#a16207",
        },
      ],
    },
    complete: {
      kicker: "Capítulo 7 completado",
      title: "Memoria nítida, formulario listo",
      subtitle: "Resumiste un hilo de todo el día del 88% al 24% de contexto y conectaste el Formulario de Adopción validado en local.",
      learned: [
        {
          id: "btw",
          keys: "/btw",
          what: "Haz preguntas rápidas al margen (como el formato de teléfono) sin inflar el hilo activo.",
          icon: "memory",
        },
        {
          id: "compact",
          keys: "/compact",
          what: "Compacta una conversación maratoniana (88% → 24%) conservando todas las decisiones clave.",
          icon: "sparkles",
        },
        {
          id: "diff",
          keys: "/diff",
          what: "Revisa los cambios línea por línea en git antes de aprobar el código en tu copia local.",
          icon: "shield",
        },
      ],
      nextUp: "Siguiente: Capítulo 8. Lanza una suite nocturna pre-estreno /goal hasta pasar 6/6 pruebas y programa /schedule.",
    },
  },
};
