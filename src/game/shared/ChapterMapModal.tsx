"use client";

import { CheckCircle2, Lock, LockOpen, MapPin, PawPrint, Play, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CHAPTER_LIST, prefetchChapter } from "../chapters/registry";
import type { ChapterId } from "../chapters/types";
import { HEROES, type HeroName } from "../engine/assets";
import { audio } from "../engine/audio";
import { i18n, UI_COPY } from "../engine/i18n";
import { isChapterUnlocked } from "../engine/progress";
import { useIsTouchMobile } from "./useIsTouchMobile";

export interface ChapterMapModalProps {
  open: boolean;
  currentChapter: ChapterId;
  highestReachedChapter?: ChapterId;
  completedChapters: ChapterId[];
  unlockedAll: boolean;
  hero: HeroName;
  onSelectChapter(chapter: ChapterId): void;
  onToggleUnlockAll(): void;
  onClose(): void;
}

export function ChapterMapModal({
  open,
  currentChapter,
  highestReachedChapter,
  completedChapters,
  unlockedAll,
  hero,
  onSelectChapter,
  onToggleUnlockAll,
  onClose,
}: ChapterMapModalProps) {
  const effectiveHighest = highestReachedChapter ?? currentChapter;
  const [focusedIdx, setFocusedIdx] = useState(() => currentChapter - 1);
  const [lockedNotice, setLockedNotice] = useState(false);
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const unlockBtnRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const { uiLang } = useSyncExternalStore(i18n.subscribe, i18n.getSnapshot, () => ({
    uiLang: "en" as const,
    speechLang: "en" as const,
    speechPending: false,
  }));
  const copy = UI_COPY[uiLang].chapterMap;
  const isTouch = useIsTouchMobile();
  // Once progress alone opens every chapter (all completed or reached), Unlock All has nothing left
  // to do, so the map drops it. While the switch is on it stays, so it can be turned off again.
  const everythingOpen = CHAPTER_LIST.every(({ meta }) =>
    isChapterUnlocked(meta.id, completedChapters, false, effectiveHighest),
  );
  const showUnlockToggle = unlockedAll || !everythingOpen;

  const focusCard = useCallback((index: number) => {
    const safe = ((index % CHAPTER_LIST.length) + CHAPTER_LIST.length) % CHAPTER_LIST.length;
    setFocusedIdx(safe);
    const el = cardRefs.current[safe];
    if (el) {
      el.focus();
      el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, []);

  const flashLockedHint = useCallback(() => {
    setLockedNotice(true);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setLockedNotice(false), 3400);
  }, []);

  const tryActivate = useCallback(
    (chapterId: ChapterId) => {
      const unlocked = isChapterUnlocked(chapterId, completedChapters, unlockedAll, effectiveHighest);
      if (!unlocked) {
        audio.sfx.deny();
        flashLockedHint();
        return;
      }
      audio.sfx.enter();
      onSelectChapter(chapterId);
    },
    [completedChapters, unlockedAll, effectiveHighest, onSelectChapter, flashLockedHint],
  );

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const startIdx = currentChapter - 1;
    const timer = window.setTimeout(() => {
      setLockedNotice(false);
      focusCard(startIdx);
    }, 30);
    return () => {
      window.clearTimeout(timer);
      if (previousFocus && document.contains(previousFocus)) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [open, currentChapter, focusCard]);

  useEffect(() => {
    if (!open) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key;
      const lower = key.toLowerCase();

      // Handle L (Language) and M (Mute) directly in capture phase so hidden terminals never steal them
      if (lower === "l") {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) {
          audio.sfx.tick();
          i18n.toggle();
        }
        return;
      }
      if (lower === "m") {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) {
          audio.setMuted(!audio.isMuted());
        }
        return;
      }

      if (key === "Escape" || lower === "c") {
        event.preventDefault();
        event.stopImmediatePropagation();
        audio.sfx.tick();
        onClose();
        return;
      }

      if (lower === "u") {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!showUnlockToggle) return;
        audio.sfx.tick();
        setLockedNotice(false);
        onToggleUnlockAll();
        return;
      }

      const cols = window.innerWidth >= 720 ? 2 : 1;

      if (key === "ArrowRight") {
        event.preventDefault();
        event.stopImmediatePropagation();
        audio.sfx.tick();
        focusCard(focusedIdx + 1);
        return;
      }
      if (key === "ArrowLeft") {
        event.preventDefault();
        event.stopImmediatePropagation();
        audio.sfx.tick();
        focusCard(focusedIdx - 1);
        return;
      }
      if (key === "ArrowDown") {
        event.preventDefault();
        event.stopImmediatePropagation();
        audio.sfx.tick();
        focusCard(focusedIdx + cols);
        return;
      }
      if (key === "ArrowUp") {
        event.preventDefault();
        event.stopImmediatePropagation();
        audio.sfx.tick();
        focusCard(focusedIdx - cols);
        return;
      }
      if (key === "Home") {
        event.preventDefault();
        event.stopImmediatePropagation();
        audio.sfx.tick();
        focusCard(0);
        return;
      }
      if (key === "End") {
        event.preventDefault();
        event.stopImmediatePropagation();
        audio.sfx.tick();
        focusCard(CHAPTER_LIST.length - 1);
        return;
      }

      if (key === "Tab") {
        event.preventDefault();
        event.stopImmediatePropagation();
        const focusables = [
          unlockBtnRef.current,
          closeBtnRef.current,
          cardRefs.current[focusedIdx] ?? cardRefs.current[0],
        ].filter((el): el is HTMLButtonElement => Boolean(el));
        const activeIdx = focusables.indexOf(document.activeElement as HTMLButtonElement);
        const step = event.shiftKey ? -1 : 1;
        const next = activeIdx < 0 ? 0 : (activeIdx + step + focusables.length) % focusables.length;
        focusables[next]?.focus();
        return;
      }

      if (key === "Enter" || key === " ") {
        const active = document.activeElement;
        if (active === unlockBtnRef.current || active === closeBtnRef.current) {
          event.stopImmediatePropagation();
          return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        const activeCardIdx = cardRefs.current.indexOf(active as HTMLButtonElement);
        const targetIdx = activeCardIdx >= 0 ? activeCardIdx : focusedIdx;
        const entry = CHAPTER_LIST[targetIdx];
        if (entry) tryActivate(entry.meta.id);
        return;
      }

      // Prevent stray single-key shortcuts (A/D/S/1/2/R) from bleeding into underlying scenes
      if (key.length === 1) {
        event.stopImmediatePropagation();
      }
    };

    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, focusedIdx, focusCard, onClose, onToggleUnlockAll, tryActivate, showUnlockToggle]);

  if (!open) return null;

  return (
    <div
      className="chapter-map-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={copy.title}
      onClick={() => {
        audio.sfx.tick();
        onClose();
      }}
    >
      <div
        className="chapter-map-dialog"
        style={{ "--tone": HEROES[hero].color } as React.CSSProperties}
        onClick={(event) => event.stopPropagation()}
      >
        {/* The close button sits in the dialog's top-right corner; Unlock All rides on the progress
            row, right of "4 / 10 completed". */}
        <div className="chapter-map-header">
          <div className="chapter-map-heading">
            <span className="chapter-map-kicker">{copy.kicker}</span>
            <div className="chapter-map-title-row">
              <span className="paws-logo-badge small" aria-hidden>
                <PawPrint size={20} />
              </span>
              <h2>{copy.title}</h2>
            </div>
            <div className="chapter-map-progress-row">
              <span className="chapter-map-count">
                {copy.countLabel(completedChapters.length, CHAPTER_LIST.length)}
              </span>
              {showUnlockToggle && (
                <button
                  ref={unlockBtnRef}
                  type="button"
                  className={`chapter-map-toggle ${unlockedAll ? "active" : ""}`}
                  aria-pressed={unlockedAll}
                  onClick={() => {
                    audio.sfx.tick();
                    setLockedNotice(false);
                    onToggleUnlockAll();
                  }}
                >
                  {unlockedAll ? <LockOpen size={14} aria-hidden /> : <Lock size={14} aria-hidden />}
                  <span className="label-full">{unlockedAll ? copy.unlockAllActive : copy.unlockAll}</span>
                  <span className="label-short">{unlockedAll ? copy.unlockAllActiveShort : copy.unlockAllShort}</span>
                  <kbd>U</kbd>
                </button>
              )}
            </div>
            <p className="chapter-map-sub">{copy.subtitle}</p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="chapter-map-close"
            aria-label={copy.close}
            title={copy.close}
            onClick={() => {
              audio.sfx.tick();
              onClose();
            }}
          >
            <X size={16} />
          </button>
        </div>

        {lockedNotice && (
          <div className="chapter-map-notice" role="status">
            <Sparkles size={14} aria-hidden />
            <span>{isTouch ? copy.unlockHintTouch : copy.unlockHint}</span>
          </div>
        )}

        <div className="chapter-map-grid">
          {CHAPTER_LIST.map((entry, idx) => {
            const { meta, implemented } = entry;
            const completed = completedChapters.includes(meta.id);
            const unlocked = isChapterUnlocked(meta.id, completedChapters, unlockedAll, effectiveHighest);
            const isCurrent = meta.id === currentChapter;
            const isFocused = idx === focusedIdx;
            const numLabel = String(meta.id).padStart(2, "0");

            return (
              <button
                key={meta.id}
                ref={(el) => {
                  cardRefs.current[idx] = el;
                }}
                type="button"
                aria-disabled={!unlocked}
                className={`chapter-map-card ${unlocked ? "unlocked" : "locked"} ${completed ? "completed" : ""} ${
                  isCurrent ? "current" : ""
                } ${isFocused ? "focused" : ""}`}
                style={{ "--ch-accent": meta.accent } as React.CSSProperties}
                onPointerEnter={() => {
                  if (unlocked) prefetchChapter(meta.id);
                }}
                onFocus={() => {
                  setFocusedIdx(idx);
                  if (unlocked) prefetchChapter(meta.id);
                }}
                onClick={() => tryActivate(meta.id)}
              >
                <div className="chapter-map-card-top">
                  <span className="chapter-map-num">{numLabel}</span>
                  <div className="chapter-map-badges">
                    {!implemented && <span className="chapter-map-badge preview">{copy.comingSoon}</span>}
                    {completed ? (
                      <span className="chapter-map-badge done">
                        <CheckCircle2 size={12} aria-hidden />
                        <span>{copy.completed}</span>
                      </span>
                    ) : isCurrent ? (
                      <span className="chapter-map-badge playing">
                        <Play size={11} aria-hidden />
                        <span>{copy.current}</span>
                      </span>
                    ) : unlocked ? (
                      <span className="chapter-map-badge ready">{copy.unlocked}</span>
                    ) : (
                      <span className="chapter-map-badge locked">
                        <Lock size={11} aria-hidden />
                        <span>{copy.locked}</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="chapter-map-card-body">
                  <h3>{meta.title[uiLang]}</h3>
                  <p className="chapter-map-setting">
                    <MapPin size={12} aria-hidden />
                    <span>
                      {meta.setting[uiLang]} · {meta.timeLabel[uiLang]}
                    </span>
                  </p>
                </div>

                <div className="chapter-map-concepts">
                  {meta.concepts.map((concept, cIdx) => {
                    const label = typeof concept === "string" ? concept : concept[uiLang];
                    return (
                      <span key={cIdx} className="chapter-map-pill">
                        {label}
                      </span>
                    );
                  })}
                </div>
              </button>
            );
          })}
        </div>

        <p className="chapter-map-footer">
          {showUnlockToggle ? copy.shortcuts : copy.shortcuts.replace(/ · U [^·]+(?= ·)/, "")}
        </p>
      </div>
    </div>
  );
}
