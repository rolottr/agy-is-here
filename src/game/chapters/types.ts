import type { ComponentType } from "react";
import type { HeroName } from "../engine/assets";
import type { Lang } from "../engine/i18n";

export type ChapterId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export const CHAPTER_IDS: readonly ChapterId[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export function isChapterId(value: number): value is ChapterId {
  return Number.isInteger(value) && value >= 1 && value <= 10;
}

export function nextChapterId(id: ChapterId): ChapterId | null {
  return id < 10 ? ((id + 1) as ChapterId) : null;
}

export interface BilingualText {
  en: string;
  es: string;
}

export type LearnedMoveIcon =
  | "terminal"
  | "plan"
  | "prompt"
  | "brain"
  | "rules"
  | "shield"
  | "plug"
  | "sparkles"
  | "memory"
  | "target"
  | "swarm"
  | "rocket";

export interface LearnedMove {
  id: string;
  keys: string;
  what: string;
  icon?: LearnedMoveIcon;
}

export interface ChapterMeta {
  id: ChapterId;
  slug: string;
  accent: string;
  title: BilingualText;
  subtitle: BilingualText;
  setting: BilingualText;
  timeLabel: BilingualText;
  concepts: readonly (string | BilingualText)[];
  deployUrl?: string;
}

export interface ChapterComponentProps {
  hero: HeroName;
  checkpoint?: string;
  /** True while a global overlay (such as ChapterMapModal) pauses chapter playback. */
  paused?: boolean;
  onSaveCheckpoint(checkpoint: string): void;
  onComplete(): void;
  onNextChapter(): void;
  onOpenMap(): void;
  onExitToTitle(): void;
  onReplay(hero?: HeroName): void;
}

export interface ChapterEntry {
  meta: ChapterMeta;
  Component: ComponentType<ChapterComponentProps>;
  /** True when the full playable chapter is wired; false for Wave 0 placeholders. */
  implemented: boolean;
}

export function pickText(text: BilingualText, lang: Lang): string {
  return text[lang];
}
