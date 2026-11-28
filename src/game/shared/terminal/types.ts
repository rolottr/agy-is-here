import type { HeroName } from "../../engine/assets";
import type { Lang } from "../../engine/i18n";

/** Bilingual string or plain string resolved for the active language. */
export type BiText = string | { en: string; es: string };

export function resolveBiText(value: BiText | undefined, lang: Lang, fallback = ""): string {
  if (value === undefined) return fallback;
  return typeof value === "string" ? value : value[lang];
}

export type TerminalPermissionMode = "default" | "accept-edits" | "auto" | "plan";

export const ALL_PERMISSION_MODES: TerminalPermissionMode[] = ["default", "accept-edits", "auto", "plan"];

export type ModelId =
  | "Orchestrator"
  | "Gemini 4 Hydrogen"
  | "Gemini 4 Neon"
  | "Gemini 4 Carbon";

export type EffortLevel = "low" | "medium" | "high";

export const EFFORT_LEVELS: EffortLevel[] = ["low", "medium", "high"];

export type BrainVibe = "turbo" | "deep" | "balanced";

export function classifyBrainVibe(model: ModelId, effort: EffortLevel): BrainVibe {
  if (model === "Gemini 4 Hydrogen" || effort === "low") {
    return "turbo";
  }
  if (model === "Gemini 4 Carbon" || effort === "high") {
    return "deep";
  }
  return "balanced";
}

export type SlashCommandName =
  | "/model"
  | "/effort"
  | "/grill-me"
  | "/learn"
  | "/mcp"
  | "/skills"
  | "/compact"
  | "/btw"
  | "/diff"
  | "/goal"
  | "/schedule"
  | "/swarm"
  | "/usage";

export interface SlashCommandItem {
  command: SlashCommandName;
  args?: string;
  desc: { en: string; es: string };
  category: { en: string; es: string };
}

export const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    command: "/model",
    desc: { en: "Switch Agy's reasoning model", es: "Cambia el modelo de razonamiento de Agy" },
    category: { en: "Brain", es: "Cerebro" },
  },
  {
    command: "/effort",
    args: "low|medium|high",
    desc: { en: "Tune thinking depth vs. speed", es: "Ajusta profundidad frente a velocidad" },
    category: { en: "Brain", es: "Cerebro" },
  },
  {
    command: "/grill-me",
    desc: { en: "Interview you to sharpen the spec", es: "Te entrevista para afinar el diseño" },
    category: { en: "Plan", es: "Plan" },
  },
  {
    command: "/learn",
    desc: { en: "Save house rules into AGENTS.md", es: "Guarda reglas del proyecto en AGENTS.md" },
    category: { en: "Memory", es: "Memoria" },
  },
  {
    command: "/mcp",
    desc: { en: "Inspect & call external MCP tools", es: "Inspecciona y llama herramientas MCP" },
    category: { en: "Tools", es: "Herramientas" },
  },
  {
    command: "/skills",
    desc: { en: "Browse & run reusable SKILL.md playbooks", es: "Explora y ejecuta guías SKILL.md" },
    category: { en: "Tools", es: "Herramientas" },
  },
  {
    command: "/compact",
    desc: { en: "Compress session memory to reclaim context", es: "Compacta la memoria y libera contexto" },
    category: { en: "Memory", es: "Memoria" },
  },
  {
    command: "/btw",
    desc: { en: "Ask a side question without growing context", es: "Pregunta rápida sin llenar el contexto" },
    category: { en: "Memory", es: "Memoria" },
  },
  {
    command: "/diff",
    desc: { en: "Review staged code changes before applying", es: "Revisa el diff antes de aplicar cambios" },
    category: { en: "Review", es: "Revisión" },
  },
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
    command: "/swarm",
    desc: { en: "Launch parallel multi-agent specialists", es: "Lanza un enjambre de agentes en paralelo" },
    category: { en: "Agents", es: "Agentes" },
  },
  {
    command: "/usage",
    desc: { en: "Inspect session quota & model budget", es: "Consulta cuota de sesión y consumo" },
    category: { en: "System", es: "Sistema" },
  },
];

export interface ModelSpec {
  id: ModelId;
  badge: { en: string; es: string };
  tagline: { en: string; es: string };
  /** Base speed score 1..100 (higher = faster). */
  baseSpeed: number;
  /** Base reasoning depth score 1..100 (higher = deeper). */
  baseDepth: number;
  tokensPerSec: number;
  accent: string;
}

export const MODEL_SPECS: ModelSpec[] = [
  {
    id: "Orchestrator",
    badge: { en: "Adaptive", es: "Adaptativo" },
    tagline: { en: "Auto-routes speed vs. depth", es: "Enruta velocidad frente a profundidad" },
    baseSpeed: 84,
    baseDepth: 88,
    tokensPerSec: 140,
    accent: "#38bdf8",
  },
  {
    id: "Gemini 4 Hydrogen",
    badge: { en: "Turbo Speed", es: "Velocidad Turbo" },
    tagline: { en: "Ultra-fast sprinter for quick edits", es: "Velocista ultrarrápido para ediciones ágiles" },
    baseSpeed: 98,
    baseDepth: 72,
    tokensPerSec: 320,
    accent: "#facc15",
  },
  {
    id: "Gemini 4 Neon",
    badge: { en: "Balanced", es: "Equilibrado" },
    tagline: { en: "Balanced frontier coding & UI", es: "Equilibrio puntero en código y diseño UI" },
    baseSpeed: 84,
    baseDepth: 88,
    tokensPerSec: 148,
    accent: "#2dd4bf",
  },
  {
    id: "Gemini 4 Carbon",
    badge: { en: "Deep Architect", es: "Arquitecto" },
    tagline: { en: "Deepest architectural reasoning", es: "Razonamiento arquitectónico profundo" },
    baseSpeed: 58,
    baseDepth: 99,
    tokensPerSec: 76,
    accent: "#c084fc",
  },
];

export interface TerminalLogEntry {
  id?: string;
  kind?: "plain" | "cmd" | "prompt" | "ok" | "warn" | "bad" | "dim" | "info";
  text: BiText;
  prefix?: string;
}

export interface PlanStepItem {
  step: BiText;
  file: string;
}

export interface GrillQuestion {
  id: string;
  question: BiText;
  options: {
    id: string;
    label: BiText;
    impact?: BiText;
  }[];
}

export interface PermissionToolCall {
  id: string;
  tool: BiText;
  command: BiText;
  verdict: "blocked-by-hook" | "needs-approval";
  hookRule?: BiText;
  reason: BiText;
}

export interface McpToolDef {
  name: string;
  args: Record<string, string>;
  summary: BiText;
  response: Record<string, unknown>;
  responseEs?: Record<string, unknown>;
}

export interface SkillBatchItem {
  id: string;
  puppyName: string;
  breed: BiText;
  outputFile: string;
}

export interface DiffLine {
  type: "hunk" | "ctx" | "add" | "del";
  oldLine?: number;
  newLine?: number;
  text: BiText;
}

export interface GoalCheckItem {
  id: string;
  label: BiText;
  initiallyFailing?: boolean;
  patchFile?: string;
}

export interface SwarmMember {
  handle: string;
  role: BiText;
  model: string;
  accent: string;
}

export interface SwarmPost {
  seq: number;
  from: string;
  to: string;
  text: BiText;
  kind?: "assign" | "update" | "bug" | "fix" | "done";
}

export interface PreflightCheck {
  id: string;
  cmd: string;
  detail: BiText;
}

/** Discriminated union for all 11 pluggable InteractiveTerminal modes. */
export type InteractiveTerminalStep =
  | {
      id: string;
      mode: "command";
      hint?: BiText;
      promptStyle?: "zsh" | "agy";
      expectedCommands?: string[];
      suggestion: BiText;
      planTitle?: BiText;
      planSteps?: PlanStepItem[];
      requirePlanApproval?: boolean;
    }
  | {
      id: string;
      mode: "prompt";
      hint?: BiText;
      suggestion: BiText;
      stage?: "prompt" | "refine";
      skipValidation?: boolean;
      validateLocally?: (value: string) => boolean;
      planTitle?: BiText;
      planSteps?: PlanStepItem[];
      requirePlanApproval?: boolean;
    }
  | {
      id: string;
      mode: "slash-menu";
      hint?: BiText;
      targetCommand?: SlashCommandName;
      initialFilter?: string;
      commands?: SlashCommandItem[];
    }
  | {
      id: string;
      mode: "model-picker";
      hint?: BiText;
      initialModel?: ModelId;
      initialEffort?: EffortLevel;
      recommendedModel?: ModelId;
      recommendedEffort?: EffortLevel;
    }
  | {
      id: string;
      mode: "grill-me";
      hint?: BiText;
      title?: BiText;
      questions?: GrillQuestion[];
    }
  | {
      id: string;
      mode: "permission-hook";
      hint?: BiText;
      initialMode?: TerminalPermissionMode;
      targetMode?: TerminalPermissionMode;
      sandboxEnabled?: boolean;
      calls?: PermissionToolCall[];
    }
  | {
      id: string;
      mode: "mcp-inspector";
      hint?: BiText;
      serverName?: string;
      tools?: McpToolDef[];
    }
  | {
      id: string;
      mode: "skill-runner";
      hint?: BiText;
      skillPath?: string;
      skillName?: string;
      batchItems?: SkillBatchItem[];
    }
  | {
      id: string;
      mode: "context-diff";
      hint?: BiText;
      initialContextPct?: number;
      compactedContextPct?: number;
      btwQuestion?: BiText;
      btwAnswer?: BiText;
      diffFile?: string;
      diffLines?: DiffLine[];
    }
  | {
      id: string;
      mode: "goal-loop";
      hint?: BiText;
      goalTitle?: BiText;
      checks?: GoalCheckItem[];
      cronExpression?: string;
      scheduleLabel?: BiText;
    }
  | {
      id: string;
      mode: "swarm-board";
      hint?: BiText;
      swarmTitle?: BiText;
      members?: SwarmMember[];
      posts?: SwarmPost[];
    }
  | {
      id: string;
      mode: "preflight-usage";
      hint?: BiText;
      quotaPct?: number;
      outputDir?: string;
      headlessCommand?: BiText;
      checks?: PreflightCheck[];
    };

export type InteractiveStepResult =
  | { mode: "command"; command: string; builtFiles?: string[] }
  | { mode: "prompt"; prompt: string; builtFiles?: string[] }
  | { mode: "slash-menu"; command: SlashCommandName }
  | { mode: "model-picker"; model: ModelId; effort: EffortLevel; speedScore: number; depthScore: number }
  | { mode: "grill-me"; answers: Record<string, string> }
  | { mode: "permission-hook"; permissionMode: TerminalPermissionMode; sandbox: boolean; blockedCount: number; approvedId: string }
  | { mode: "mcp-inspector"; server: string; callsRun: string[] }
  | { mode: "skill-runner"; skill: string; itemsGenerated: number }
  | { mode: "context-diff"; usedBtw: boolean; compactedPct: number; diffApproved: boolean }
  | { mode: "goal-loop"; testsPassed: number; iterations: number; cron: string }
  | { mode: "swarm-board"; agentsCount: number; bugCaughtAndFixed: boolean }
  | { mode: "preflight-usage"; outputDir: string; quotaPct: number; checksPassed: number };

export type InteractiveTerminalEvent =
  | { type: "oops"; prompt: string }
  | { type: "mode-change"; permissionMode: TerminalPermissionMode }
  | { type: "model-preview"; model: ModelId; effort: EffortLevel }
  | { type: "grill-question"; questionIndex: number; questionId: string }
  | { type: "grill-answer"; questionId: string; optionId: string }
  | { type: "hook-blocked"; callId: string }
  | { type: "mcp-call"; toolName: string }
  | { type: "skill-expanded" }
  | { type: "context-compacted"; pct: number }
  | { type: "goal-passed"; passed: number }
  | { type: "swarm-bug-caught" }
  | { type: "preflight-ready"; outputDir: string };

/**
 * Keyboard ownership contract for Wave 2 chapters:
 * While `InteractiveTerminal` is mounted and not `disabled`, it marks its root
 * `.term` element with `data-widget-active="true"` (and `data-typing="true"` during
 * text-entry steps). Chapter-level window keydown handlers should call
 * `isTerminalConsumingKeys()` and return early so Space/Enter/Esc/digits never
 * collide with terminal widgets.
 */
export interface InteractiveTerminalProps {
  step: InteractiveTerminalStep;
  hero: HeroName;
  lang: Lang;
  chapter: number;
  history?: TerminalLogEntry[];
  hint?: BiText | null;
  /**
   * What the hint row says once the step is done. Default: "✓ Done! Tap anywhere to continue" on
   * touch, "✓ Done! Press Enter to continue" with a keyboard. Set it when something else moves the
   * story on (e.g. a "Share your launch!" button).
   */
  doneHint?: BiText;
  showBanner?: boolean;
  permissionMode?: TerminalPermissionMode;
  sandbox?: boolean;
  modelLabel?: string;
  disabled?: boolean;
  onComplete: (result: InteractiveStepResult) => void;
  onEvent?: (event: InteractiveTerminalEvent) => void;
}
