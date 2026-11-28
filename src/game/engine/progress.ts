import { isChapterId, type ChapterId } from "../chapters/types";
import type { HeroName } from "./assets";
import { clearChoices } from "./choices";

export type SavedScene = "paseo" | "home" | "desk";
export type DeskCheckpoint = "shell" | "mode" | "prompt" | "plan";

export interface SavedProgress {
  screen: "title" | "chapter";
  hero?: HeroName;
  currentChapter: ChapterId;
  highestReachedChapter: ChapterId;
  completedChapters: ChapterId[];
  unlockedAll?: boolean;
  checkpoints?: Partial<Record<ChapterId, string>>;
  scene?: SavedScene;
  deskCheckpoint?: DeskCheckpoint;
  refined?: boolean;
}

export type SavedProgressInput = Omit<
  SavedProgress,
  "currentChapter" | "highestReachedChapter" | "completedChapters"
> & {
  currentChapter?: ChapterId;
  highestReachedChapter?: ChapterId;
  completedChapters?: ChapterId[];
};

const PROGRESS_KEY_V1 = "agy-is-here:progress:v1";
const PROGRESS_KEY = "agy-is-here:progress:v2";

function normalizeHero(raw?: string): HeroName | undefined {
  const lower = raw?.toLowerCase();
  if (lower === "nick" || lower === "alex") return "alex";
  if (lower === "lu" || lower === "lucy" || lower === "maya") return "lu";
  return undefined;
}

function normalizeScene(raw?: string): SavedScene | undefined {
  return raw === "paseo" || raw === "home" || raw === "desk" ? raw : undefined;
}

function normalizeDeskCheckpoint(raw?: string): DeskCheckpoint | undefined {
  return raw === "shell" || raw === "mode" || raw === "prompt" || raw === "plan" ? raw : undefined;
}

function normalizeChapterList(raw: unknown): ChapterId[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<ChapterId>();
  for (const item of raw) {
    const n = Number(item);
    if (isChapterId(n)) unique.add(n);
  }
  return [...unique].sort((a, b) => a - b);
}

function normalizeCheckpoints(raw: unknown): Partial<Record<ChapterId, string>> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: Partial<Record<ChapterId, string>> = {};
  let hasAny = false;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const id = Number(k);
    if (isChapterId(id) && typeof v === "string" && v.length > 0) {
      out[id] = v;
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

function maxChapterId(...candidates: (number | undefined)[]): ChapterId {
  let max: ChapterId = 1;
  for (const c of candidates) {
    if (typeof c === "number" && isChapterId(c) && c > max) {
      max = c;
    }
  }
  return max;
}

function writeRaw(progress: SavedProgress): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
    return true;
  } catch {
    // ignore quota/private mode errors
    return false;
  }
}

function parseV2(raw: string): SavedProgress | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return null;

    const hero = normalizeHero(typeof parsed.hero === "string" ? parsed.hero : undefined);
    const screen: "title" | "chapter" = parsed.screen === "chapter" && hero ? "chapter" : "title";
    const rawChapter = Number(parsed.currentChapter);
    const currentChapter: ChapterId = isChapterId(rawChapter) ? rawChapter : 1;
    const rawHighest = Number(parsed.highestReachedChapter);
    const completedChapters = normalizeChapterList(parsed.completedChapters);
    const maxCompletedNext = completedChapters.length
      ? Math.min(10, completedChapters[completedChapters.length - 1] + 1)
      : 1;
    const highestReachedChapter = maxChapterId(
      currentChapter,
      isChapterId(rawHighest) ? rawHighest : 1,
      maxCompletedNext,
    );
    const unlockedAll = parsed.unlockedAll ? true : undefined;
    const checkpoints = normalizeCheckpoints(parsed.checkpoints);
    const scene = normalizeScene(typeof parsed.scene === "string" ? parsed.scene : undefined);
    const deskCheckpoint = normalizeDeskCheckpoint(
      typeof parsed.deskCheckpoint === "string" ? parsed.deskCheckpoint : undefined,
    );
    const refined = parsed.refined ? true : undefined;

    return {
      screen,
      ...(hero ? { hero } : {}),
      currentChapter,
      highestReachedChapter,
      completedChapters,
      ...(unlockedAll ? { unlockedAll } : {}),
      ...(checkpoints ? { checkpoints } : {}),
      ...(scene ? { scene } : {}),
      ...(deskCheckpoint ? { deskCheckpoint } : {}),
      ...(refined ? { refined } : {}),
    };
  } catch {
    return null;
  }
}

function migrateV1(raw: string): SavedProgress | null {
  try {
    const parsed = JSON.parse(raw) as {
      screen?: string;
      hero?: string;
      scene?: string;
      deskCheckpoint?: string;
      refined?: boolean;
    };
    const hero = normalizeHero(parsed.hero);
    const isChapter = parsed.screen === "chapter" && Boolean(hero);
    const scene = isChapter ? (normalizeScene(parsed.scene) ?? "paseo") : undefined;
    const deskCheckpoint = isChapter ? normalizeDeskCheckpoint(parsed.deskCheckpoint) : undefined;
    const migrated: SavedProgress = {
      screen: isChapter ? "chapter" : "title",
      ...(hero ? { hero } : {}),
      currentChapter: 1,
      highestReachedChapter: 1,
      completedChapters: [],
      ...(scene ? { scene } : {}),
      ...(deskCheckpoint ? { deskCheckpoint } : {}),
      ...(isChapter && parsed.refined ? { refined: true } : {}),
    };
    if (writeRaw(migrated)) {
      try {
        window.localStorage.removeItem(PROGRESS_KEY_V1);
      } catch {
        // ignore
      }
    }
    return migrated;
  } catch {
    return null;
  }
}

export function loadProgress(): SavedProgress | null {
  if (typeof window === "undefined") return null;
  try {
    const rawV2 = window.localStorage.getItem(PROGRESS_KEY);
    if (rawV2) return parseV2(rawV2);

    const rawV1 = window.localStorage.getItem(PROGRESS_KEY_V1);
    if (rawV1) return migrateV1(rawV1);

    return null;
  } catch {
    return null;
  }
}

export function saveProgress(progress: SavedProgressInput): SavedProgress {
  const existing = loadProgress();
  const isLegacyCh1Write = progress.currentChapter === undefined && progress.scene !== undefined;
  // Guard against stale Ch1 scene checkpoints overwriting a transition to another chapter
  if (isLegacyCh1Write && existing && existing.screen === "chapter" && existing.currentChapter !== 1) {
    return existing;
  }
  const currentChapter: ChapterId =
    progress.currentChapter ?? (isLegacyCh1Write ? 1 : (existing?.currentChapter ?? 1));
  const completedChapters =
    progress.completedChapters !== undefined
      ? normalizeChapterList(progress.completedChapters)
      : (existing?.completedChapters ?? []);
  const highestReachedChapter = maxChapterId(
    existing?.highestReachedChapter,
    progress.highestReachedChapter,
    currentChapter,
  );
  const hero = progress.hero ?? existing?.hero;
  const unlockedAll = progress.unlockedAll !== undefined ? progress.unlockedAll : existing?.unlockedAll;

  let checkpoints = existing?.checkpoints;
  if (progress.checkpoints !== undefined) {
    checkpoints = normalizeCheckpoints({ ...(existing?.checkpoints ?? {}), ...progress.checkpoints });
  }

  // When Chapter 1 writes a new scene checkpoint, let scene/deskCheckpoint/refined update cleanly.
  const updatingCh1Fields =
    currentChapter === 1 &&
    ("scene" in progress || "deskCheckpoint" in progress || "refined" in progress);
  const scene = updatingCh1Fields ? progress.scene : existing?.scene;
  const deskCheckpoint = updatingCh1Fields ? progress.deskCheckpoint : existing?.deskCheckpoint;
  const refined = updatingCh1Fields ? progress.refined : existing?.refined;

  const merged: SavedProgress = {
    screen: progress.screen,
    ...(hero ? { hero } : {}),
    currentChapter,
    highestReachedChapter,
    completedChapters,
    ...(unlockedAll ? { unlockedAll: true } : {}),
    ...(checkpoints ? { checkpoints } : {}),
    ...(scene ? { scene } : {}),
    ...(deskCheckpoint ? { deskCheckpoint } : {}),
    ...(refined ? { refined: true } : {}),
  };
  writeRaw(merged);
  return merged;
}

export function markChapterCompleted(chapter: ChapterId, hero?: HeroName): SavedProgress {
  const existing = loadProgress();
  const completed = normalizeChapterList([...(existing?.completedChapters ?? []), chapter]);
  const checkpoints = existing?.checkpoints ? { ...existing.checkpoints } : undefined;
  if (checkpoints) {
    delete checkpoints[chapter];
  }
  const normalizedCheckpoints = normalizeCheckpoints(checkpoints);
  const resolvedHero = hero ?? existing?.hero;
  const nextUnlocked = Math.min(10, chapter + 1);
  const highestReachedChapter = maxChapterId(
    existing?.highestReachedChapter,
    existing?.currentChapter,
    chapter,
    nextUnlocked,
  );
  const next: SavedProgress = {
    screen: existing?.screen ?? "title",
    ...(resolvedHero ? { hero: resolvedHero } : {}),
    currentChapter: existing?.currentChapter ?? chapter,
    highestReachedChapter,
    completedChapters: completed,
    ...(existing?.unlockedAll ? { unlockedAll: true } : {}),
    ...(normalizedCheckpoints ? { checkpoints: normalizedCheckpoints } : {}),
    ...(chapter !== 1 && existing?.scene ? { scene: existing.scene } : {}),
    ...(chapter !== 1 && existing?.deskCheckpoint ? { deskCheckpoint: existing.deskCheckpoint } : {}),
    ...(chapter !== 1 && existing?.refined ? { refined: true } : {}),
  };
  writeRaw(next);
  return next;
}

export function saveChapterCheckpoint(chapter: ChapterId, checkpoint: string, hero?: HeroName): SavedProgress {
  const existing = loadProgress();
  const resolvedHero = hero ?? existing?.hero;
  return saveProgress({
    screen: "chapter",
    ...(resolvedHero ? { hero: resolvedHero } : {}),
    currentChapter: chapter,
    checkpoints: { [chapter]: checkpoint },
  });
}

export function setUnlockedAll(unlockedAll: boolean): SavedProgress {
  const existing = loadProgress();
  return saveProgress({
    screen: existing?.screen ?? "title",
    ...(existing?.hero ? { hero: existing.hero } : {}),
    currentChapter: existing?.currentChapter ?? 1,
    completedChapters: existing?.completedChapters ?? [],
    unlockedAll,
  });
}

export function isChapterUnlocked(
  chapter: ChapterId,
  completedChapters: readonly ChapterId[],
  unlockedAll = false,
  highestReachedChapter: ChapterId = 1,
): boolean {
  if (chapter === 1 || unlockedAll) return true;
  if (completedChapters.includes(chapter)) return true;
  if (completedChapters.includes((chapter - 1) as ChapterId)) return true;
  if (highestReachedChapter >= chapter) return true;
  return false;
}

/**
 * Clears the in-flight Chapter 1 checkpoint (called by Chapter 1 scene upon completion)
 * while preserving v2 multi-chapter unlocks and completion history.
 */
export function clearProgress() {
  if (typeof window === "undefined") return;
  try {
    const existing = loadProgress();
    if (!existing) return;
    const hasMeta =
      existing.completedChapters.length > 0 ||
      Boolean(existing.unlockedAll) ||
      Boolean(existing.checkpoints && Object.keys(existing.checkpoints).length > 0) ||
      existing.currentChapter > 1 ||
      existing.highestReachedChapter > 1;
    if (!hasMeta) {
      window.localStorage.removeItem(PROGRESS_KEY);
      window.localStorage.removeItem(PROGRESS_KEY_V1);
      return;
    }
    const next: SavedProgress = {
      screen: "title",
      ...(existing.hero ? { hero: existing.hero } : {}),
      currentChapter: existing.currentChapter,
      highestReachedChapter: existing.highestReachedChapter,
      completedChapters: existing.completedChapters,
      ...(existing.unlockedAll ? { unlockedAll: true } : {}),
      ...(existing.checkpoints ? { checkpoints: existing.checkpoints } : {}),
    };
    writeRaw(next);
  } catch {
    // ignore
  }
}

/** Full wipe used by "Restart from scratch" in the HUD. */
export function resetAllProgress() {
  clearChoices();
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PROGRESS_KEY);
    window.localStorage.removeItem(PROGRESS_KEY_V1);
  } catch {
    // ignore
  }
}
