import type { ChapterId } from "../chapters/types";

export type GrillQuizStyle = "quick-cards" | "sliders" | "chat-wizard";
export type GrillMatchPriority = "why-match" | "vet-ready" | "meet-now";
export type MatchedDogId = "mia" | "canela" | "toby";
export type SavedBarrioId = "all" | "carmen" | "turia" | "ruzafa" | "ciutat";
export type SavedAppLocale = "en" | "es" | "val";

export interface PlayerChoices {
  model?: string;
  effort?: string;
  quizStyle?: GrillQuizStyle;
  matchPriority?: GrillMatchPriority;
  matchedDog?: MatchedDogId;
  prompts?: Partial<Record<ChapterId, string>>;
  barrio?: SavedBarrioId;
  donationTotal?: number;
  appLocale?: SavedAppLocale;
}

const CHOICES_KEY = "agy-is-here:choices:v1";

export const SERVER_CHOICES_SNAPSHOT: Readonly<PlayerChoices> = Object.freeze({});

let cachedSnapshot: PlayerChoices = SERVER_CHOICES_SNAPSHOT;
let hydrated = false;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((fn) => fn());
}

function readFromStorage(): PlayerChoices {
  if (typeof window === "undefined") return SERVER_CHOICES_SNAPSHOT;
  try {
    const raw = window.localStorage.getItem(CHOICES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as PlayerChoices;
  } catch {
    return {};
  }
}

export function loadChoices(): PlayerChoices {
  if (typeof window === "undefined") return SERVER_CHOICES_SNAPSHOT;
  const loaded = readFromStorage();
  cachedSnapshot = loaded;
  hydrated = true;
  return loaded;
}

export function getChoicesSnapshot(): PlayerChoices {
  if (typeof window === "undefined") return SERVER_CHOICES_SNAPSHOT;
  if (!hydrated) {
    cachedSnapshot = readFromStorage();
    hydrated = true;
  }
  return cachedSnapshot;
}

export function subscribeChoices(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function saveChoices(patch: Partial<PlayerChoices>): PlayerChoices {
  const prev = getChoicesSnapshot();
  const next: PlayerChoices = {
    ...prev,
    ...patch,
    ...(patch.prompts || prev.prompts
      ? {
          prompts: {
            ...(prev.prompts ?? {}),
            ...(patch.prompts ?? {}),
          },
        }
      : {}),
  };
  cachedSnapshot = next;
  hydrated = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CHOICES_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota/private mode errors
    }
  }
  notify();
  return next;
}

export function recordPromptChoice(chapter: ChapterId, prompt: string): PlayerChoices {
  const trimmed = prompt.trim();
  if (!trimmed) return getChoicesSnapshot();
  return saveChoices({ prompts: { [chapter]: trimmed.slice(0, 240) } });
}

export function clearChoices() {
  cachedSnapshot = {};
  hydrated = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(CHOICES_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  notify();
}

export function hasAnyPlayerChoices(choices: PlayerChoices): boolean {
  return Boolean(
    choices.model ||
      choices.quizStyle ||
      choices.matchPriority ||
      choices.matchedDog ||
      choices.barrio ||
      (choices.donationTotal && choices.donationTotal > 0) ||
      choices.appLocale ||
      (choices.prompts && Object.keys(choices.prompts).length > 0),
  );
}

export function getPriorityHighlightLabel(
  priority: GrillMatchPriority | undefined,
  locale: SavedAppLocale,
): string | null {
  if (!priority) return null;
  if (priority === "why-match") {
    if (locale === "val") return "★ 98% Per què encaixeu";
    return locale === "es" ? "★ 98% Por qué encajáis" : "★ 98% Why You Match";
  }
  if (priority === "vet-ready") {
    if (locale === "val") return "✓ Vet llest primer";
    return locale === "es" ? "✓ Vet listo primero" : "✓ Vet Ready First";
  }
  if (locale === "val") return "⚡ Cita hui mateix";
  return locale === "es" ? "⚡ Cita hoy mismo" : "⚡ Meet Today";
}

export function getQuizStyleShortLabel(
  style: GrillQuizStyle | undefined,
  locale: SavedAppLocale,
): string | null {
  if (!style) return null;
  if (style === "sliders") {
    return locale === "val" ? "Controls" : locale === "es" ? "Controles" : "Sliders";
  }
  if (style === "chat-wizard") {
    return locale === "val" ? "Entrevista" : locale === "es" ? "Entrevista" : "Wizard";
  }
  return locale === "val" ? "Targetes" : locale === "es" ? "Tarjetas" : "Quick Cards";
}
