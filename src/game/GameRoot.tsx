"use client";

import { Map as MapIcon, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Chapter1, type ChapterStart } from "./chapter1/Chapter1";
import { CHAPTER_LIST, getChapter, getChapterMeta, prefetchChapter } from "./chapters/registry";
import { isChapterId, nextChapterId, type ChapterId } from "./chapters/types";
import type { HeroName } from "./engine/assets";
import { audio } from "./engine/audio";
import { i18n, UI_COPY } from "./engine/i18n";
import {
  loadProgress,
  markChapterCompleted,
  resetAllProgress,
  saveChapterCheckpoint,
  saveProgress,
  setUnlockedAll as persistUnlockedAll,
  type DeskCheckpoint,
} from "./engine/progress";
import { AttributionBadge } from "./shared/AttributionBadge";
import { ChapterErrorBoundary } from "./shared/ChapterErrorBoundary";
import { ChapterMapModal } from "./shared/ChapterMapModal";
import "./shared/chapters-ui.css";
import { armBackDismiss, useBackDismiss } from "./shared/useBackDismiss";
import { useIsTouchMobile } from "./shared/useIsTouchMobile";
import { TitleScreen } from "./title/TitleScreen";

type Phase =
  | { screen: "title" }
  | {
      screen: "chapter";
      chapter: ChapterId;
      hero: HeroName;
      scene?: ChapterStart;
      deskCheckpoint?: DeskCheckpoint;
      refined?: boolean;
      checkpoint?: string;
      resumed?: boolean;
    };

interface BootstrapState {
  phase: Phase;
  completedChapters: ChapterId[];
  highestReachedChapter: ChapterId;
  unlockedAll: boolean;
  lastHero: HeroName;
}

interface BootstrapSideEffects {
  stripParams: boolean;
  langParam?: "en" | "es";
  unlockAll?: boolean;
  persistChapter?: {
    hero: HeroName;
    currentChapter: ChapterId;
    unlockedAll: boolean;
    scene?: ChapterStart;
  };
}

interface BootstrapResult {
  state: BootstrapState;
  sideEffects: BootstrapSideEffects;
}

function bgmForPhase(phase: Phase): string {
  if (phase.screen === "title") return "/audio/bgm-valencia-chiptune.mp3";
  switch (phase.chapter) {
    case 1:
      return "/audio/bgm-valencia-chiptune.mp3";
    case 2:
      return "/audio/bgm-ruzafa-cafe.mp3";
    case 3:
    case 5:
    case 9:
      return "/audio/bgm-shelter-lofi.mp3";
    case 4:
    case 7:
    case 8:
      return "/audio/bgm-studio-lofi.mp3";
    case 6:
    case 10:
      return "/audio/bgm-turia-sunset.mp3";
  }
}

function initialBootstrap(): BootstrapResult {
  const saved = loadProgress();
  const params = new URLSearchParams(window.location.search);
  const heroParam = params.get("hero")?.toLowerCase();
  const sceneParam = params.get("scene")?.toLowerCase();
  const chapterRaw = params.get("chapter");
  const unlockParam = params.get("unlock")?.toLowerCase();
  const langParam = params.get("lang")?.trim().toLowerCase();

  let unlockedAll = Boolean(saved?.unlockedAll);
  const hasAnyRecognizedParam =
    params.has("chapter") ||
    params.has("hero") ||
    params.has("scene") ||
    params.has("unlock") ||
    params.has("lang");

  const sideEffects: BootstrapSideEffects = { stripParams: hasAnyRecognizedParam };

  if (langParam === "en" || langParam === "es") {
    sideEffects.langParam = langParam;
  }

  if (unlockParam === "all" || unlockParam === "1" || unlockParam === "true") {
    unlockedAll = true;
    sideEffects.unlockAll = true;
  }

  const parsedChapter = chapterRaw !== null ? Number(chapterRaw) : NaN;
  const hasValidChapter = isChapterId(parsedChapter);
  const hasValidHero =
    heroParam === "nick" || heroParam === "alex" || heroParam === "lu" || heroParam === "lucy" || heroParam === "maya";

  const completedChapters = saved?.completedChapters ?? [];

  if (hasValidChapter || hasValidHero) {
    const resolvedHero: HeroName = hasValidHero
      ? heroParam === "nick" || heroParam === "alex"
        ? "alex"
        : "lu"
      : (saved?.hero ?? "alex");
    const resolvedChapter: ChapterId = hasValidChapter ? parsedChapter : 1;
    const resolvedScene: ChapterStart =
      sceneParam === "home" || sceneParam === "desk" ? sceneParam : "paseo";

    sideEffects.persistChapter = {
      hero: resolvedHero,
      currentChapter: resolvedChapter,
      unlockedAll,
      ...(resolvedChapter === 1 ? { scene: resolvedScene } : {}),
    };

    const highestReachedChapter = Math.max(
      saved?.highestReachedChapter ?? 1,
      resolvedChapter,
    ) as ChapterId;

    return {
      state: {
        phase: {
          screen: "chapter",
          chapter: resolvedChapter,
          hero: resolvedHero,
          ...(resolvedChapter === 1 ? { scene: resolvedScene } : {}),
        },
        completedChapters,
        highestReachedChapter,
        unlockedAll,
        lastHero: resolvedHero,
      },
      sideEffects,
    };
  }

  if (saved && saved.screen === "chapter" && saved.hero) {
    return {
      state: {
        phase: {
          screen: "chapter",
          chapter: saved.currentChapter,
          hero: saved.hero,
          scene: saved.scene ?? "paseo",
          deskCheckpoint: saved.deskCheckpoint,
          refined: saved.refined,
          checkpoint: saved.checkpoints?.[saved.currentChapter],
          resumed: true,
        },
        completedChapters,
        highestReachedChapter: saved.highestReachedChapter,
        unlockedAll,
        lastHero: saved.hero,
      },
      sideEffects,
    };
  }

  return {
    state: {
      phase: { screen: "title" },
      completedChapters,
      highestReachedChapter: saved?.highestReachedChapter ?? 1,
      unlockedAll,
      lastHero: saved?.hero ?? "alex",
    },
    sideEffects,
  };
}

export function GameRoot() {
  const [bootstrapResult] = useState<BootstrapResult>(initialBootstrap);
  const bootstrap = bootstrapResult.state;
  const [phase, setPhase] = useState<Phase>(bootstrap.phase);
  const [completedChapters, setCompletedChapters] = useState<ChapterId[]>(bootstrap.completedChapters);
  const [highestReachedChapter, setHighestReachedChapter] = useState<ChapterId>(bootstrap.highestReachedChapter);
  const [unlockedAll, setUnlockedAll] = useState<boolean>(bootstrap.unlockedAll);
  const [lastHero, setLastHero] = useState<HeroName>(bootstrap.lastHero);
  const [mapOpen, setMapOpen] = useState(false);
  const [needsResumeTap, setNeedsResumeTap] = useState(
    () => bootstrap.phase.screen === "chapter" && Boolean(bootstrap.phase.resumed),
  );
  const [wipe, setWipe] = useState<"idle" | "cover" | "reveal">("idle");
  const [run, setRun] = useState(0);
  const [resetAsk, setResetAsk] = useState(false);
  const didBootstrapRef = useRef(false);

  useEffect(() => {
    if (didBootstrapRef.current) return;
    didBootstrapRef.current = true;
    const { stripParams, langParam, unlockAll: shouldUnlockAll, persistChapter } = bootstrapResult.sideEffects;
    if (langParam) {
      i18n.setLang(langParam);
    }
    if (shouldUnlockAll) {
      persistUnlockedAll(true);
    }
    if (persistChapter) {
      saveProgress({
        screen: "chapter",
        hero: persistChapter.hero,
        currentChapter: persistChapter.currentChapter,
        unlockedAll: persistChapter.unlockedAll,
        checkpoints: { [persistChapter.currentChapter]: "" },
        ...(persistChapter.scene ? { scene: persistChapter.scene } : {}),
      });
    }
    if (stripParams) {
      const clean = new URL(window.location.href);
      clean.searchParams.delete("chapter");
      clean.searchParams.delete("hero");
      clean.searchParams.delete("scene");
      clean.searchParams.delete("unlock");
      clean.searchParams.delete("lang");
      window.history.replaceState(window.history.state, "", clean.toString());
    }
  }, [bootstrapResult]);
  const timers = useRef<number[]>([]);
  const transitioning = useRef(false);
  const mapOpenRef = useRef(false);
  const needsResumeRef = useRef(needsResumeTap);
  const resetWrapRef = useRef<HTMLDivElement>(null);
  const cancelResetRef = useRef<HTMLButtonElement>(null);
  const muted = useSyncExternalStore(audio.subscribe, audio.isMuted, () => false);
  const langState = useSyncExternalStore(i18n.subscribe, i18n.getSnapshot, () => ({
    uiLang: "en" as const,
    speechLang: "en" as const,
    speechPending: false,
  }));
  const copy = UI_COPY[langState.uiLang];
  const isTouch = useIsTouchMobile();

  useEffect(() => {
    mapOpenRef.current = mapOpen;
  }, [mapOpen]);

  // Android Back (or browser Back) closes the open layer instead of leaving the game.
  useBackDismiss(mapOpen, () => setMapOpen(false));
  useBackDismiss(resetAsk, () => setResetAsk(false));

  useEffect(() => {
    needsResumeRef.current = needsResumeTap;
  }, [needsResumeTap]);

  const activeChapter: ChapterId = phase.screen === "chapter" ? phase.chapter : 1;
  const activeMeta = getChapterMeta(activeChapter);
  const bgmSrc = bgmForPhase(phase);
  const bgmSrcRef = useRef(bgmSrc);

  useEffect(() => {
    bgmSrcRef.current = bgmSrc;
    audio.playMusic(bgmSrc);
  }, [bgmSrc]);

  const currentChapterId: ChapterId | null = phase.screen === "chapter" ? phase.chapter : null;

  useEffect(() => {
    if (!currentChapterId) return;
    prefetchChapter(currentChapterId);
    const upcoming = nextChapterId(currentChapterId);
    if (!upcoming) return;
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(() => prefetchChapter(upcoming), { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(() => prefetchChapter(upcoming), 1200);
    return () => window.clearTimeout(timer);
  }, [currentChapterId]);

  useEffect(() => {
    document.documentElement.lang = langState.uiLang;
    document.title =
      phase.screen === "chapter"
        ? `AGY IS HERE · ${activeMeta.title[langState.uiLang]}`
        : "AGY IS HERE";
  }, [langState.uiLang, phase.screen, activeMeta]);

  useEffect(() => {
    const unlock = () => {
      audio.unlock();
      audio.playMusic(bgmSrcRef.current);
    };
    const onGlobalKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      if (!mapOpenRef.current && document.querySelector(".term[data-typing='true']")) return;
      // Letters typed into any field, including the terminal's hidden capture input, are text, not shortcuts.
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const lower = event.key.toLowerCase();
      if (lower === "l") {
        event.preventDefault();
        audio.sfx.tick();
        i18n.toggle();
      } else if (lower === "m") {
        event.preventDefault();
        audio.setMuted(!audio.isMuted());
      } else if (lower === "c" && !mapOpenRef.current && !needsResumeRef.current) {
        event.preventDefault();
        audio.sfx.tick();
        armBackDismiss();
        setResetAsk(false);
        setMapOpen(true);
      }
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    window.addEventListener("keydown", onGlobalKey);
    const pending = timers.current;
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("keydown", onGlobalKey);
      pending.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  // Close Reset confirmation popover on outside pointerdown or Escape, and focus Cancel safely
  useEffect(() => {
    if (!resetAsk) return;
    cancelResetRef.current?.focus();
    const onOutside = (event: PointerEvent) => {
      if (resetWrapRef.current && !resetWrapRef.current.contains(event.target as Node)) {
        setResetAsk(false);
      }
    };
    const onEsc = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        setResetAsk(false);
      }
    };
    window.addEventListener("pointerdown", onOutside, true);
    window.addEventListener("keydown", onEsc, true);
    return () => {
      window.removeEventListener("pointerdown", onOutside, true);
      window.removeEventListener("keydown", onEsc, true);
    };
  }, [resetAsk]);

  // Dismiss resume-audio gate on any key press
  useEffect(() => {
    if (!needsResumeTap) return;
    const onResumeKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (mapOpenRef.current) return;
      event.preventDefault();
      audio.unlock();
      audio.playMusic(bgmSrcRef.current);
      audio.sfx.pop();
      setNeedsResumeTap(false);
    };
    window.addEventListener("keydown", onResumeKey, true);
    return () => window.removeEventListener("keydown", onResumeKey, true);
  }, [needsResumeTap]);

  const go = useCallback((next: Phase, afterCut?: () => void): boolean => {
    if (transitioning.current) return false;
    transitioning.current = true;
    setResetAsk(false);
    setMapOpen(false);
    setNeedsResumeTap(false);
    setWipe("cover");
    audio.sfx.whoosh();
    timers.current.push(
      window.setTimeout(() => {
        setPhase(next);
        setRun((n) => n + 1);
        afterCut?.();
        setWipe("reveal");
      }, 520),
      window.setTimeout(() => {
        setWipe("idle");
        transitioning.current = false;
      }, 1250),
    );
    return true;
  }, []);

  const launchChapter = useCallback(
    (chapter: ChapterId, heroOverride?: HeroName) => {
      prefetchChapter(chapter);
      const hero = heroOverride ?? (phase.screen === "chapter" ? phase.hero : lastHero);
      go(
        {
          screen: "chapter",
          chapter,
          hero,
          ...(chapter === 1 ? { scene: "paseo" } : {}),
        },
        () => {
          setLastHero(hero);
          const persisted = saveProgress({
            screen: "chapter",
            hero,
            currentChapter: chapter,
            checkpoints: { [chapter]: "" },
            ...(chapter === 1 ? { scene: "paseo", deskCheckpoint: undefined, refined: false } : {}),
          });
          setHighestReachedChapter(persisted.highestReachedChapter);
        },
      );
    },
    [go, phase, lastHero],
  );

  const startFromTitle = useCallback(
    (hero: HeroName) => {
      launchChapter(1, hero);
    },
    [launchChapter],
  );

  const handleSaveCheckpoint = useCallback(
    (chapter: ChapterId, checkpoint: string) => {
      const hero = phase.screen === "chapter" ? phase.hero : lastHero;
      saveChapterCheckpoint(chapter, checkpoint, hero);
    },
    [phase, lastHero],
  );

  const handleChapterComplete = useCallback(
    (chapter: ChapterId) => {
      const hero = phase.screen === "chapter" ? phase.hero : lastHero;
      const updated = markChapterCompleted(chapter, hero);
      setCompletedChapters(updated.completedChapters);
      setHighestReachedChapter(updated.highestReachedChapter);
    },
    [phase, lastHero],
  );

  const handleNextChapter = useCallback(
    (chapter: ChapterId) => {
      handleChapterComplete(chapter);
      const next = nextChapterId(chapter);
      if (next) {
        launchChapter(next);
      } else {
        setMapOpen(true);
      }
    },
    [handleChapterComplete, launchChapter],
  );

  const handleToggleUnlockAll = useCallback(() => {
    const next = !unlockedAll;
    setUnlockedAll(next);
    persistUnlockedAll(next);
  }, [unlockedAll]);

  const openChapterMap = useCallback(() => {
    setResetAsk(false);
    setMapOpen(true);
  }, []);

  const toTitle = useCallback(
    () =>
      go({ screen: "title" }, () => {
        saveProgress({ screen: "title" });
      }),
    [go],
  );

  const phaseRef = useRef(phase);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // Android Back (or browser Back) during a chapter returns to the title screen. The chapter shares
  // the game's one Back entry (useBackDismiss) with the map, reset and completion layers above it;
  // it is kept across chapter-to-chapter moves. On the title there is no entry, so Back leaves.
  const backToTitle = useCallback(() => {
    const attempt = () => {
      if (phaseRef.current.screen !== "chapter") return;
      // Mid-transition (a wipe is running): try again once it has finished.
      if (!toTitle()) timers.current.push(window.setTimeout(attempt, 250));
    };
    attempt();
  }, [toTitle]);
  useBackDismiss(phase.screen === "chapter", backToTitle);

  // The title starts a chapter seconds after the pick (the announcer calls the name first), too late
  // for a history entry Back would honour. So the pick itself (a tap on a fighter, Enter or Space)
  // arms Back; if it only highlighted, the Back that pops this entry on the title still leaves.
  const onTitle = phase.screen === "title";
  useEffect(() => {
    if (!onTitle) return;
    const onClick = (event: MouseEvent) => {
      if ((event.target as Element | null)?.closest?.(".pick")) armBackDismiss();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      if (document.querySelector(".chapter-map-overlay, .reset-popover")) return;
      armBackDismiss();
    };
    window.addEventListener("click", onClick, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [onTitle]);

  const restartFromScratch = useCallback(() => {
    audio.sfx.enter();
    go({ screen: "title" }, () => {
      resetAllProgress();
      setCompletedChapters([]);
      setHighestReachedChapter(1);
      setUnlockedAll(false);
    });
  }, [go]);

  const activeEntry = phase.screen === "chapter" ? getChapter(phase.chapter) : null;
  const ActiveChapterComponent = activeEntry?.Component ?? null;
  const activeHero: HeroName = phase.screen === "chapter" ? phase.hero : lastHero;

  return (
    <>
      {phase.screen === "title" ? (
        <TitleScreen key={run} onPick={startFromTitle} />
      ) : needsResumeTap ? (
        <div
          className="resume-gate"
          onClick={() => {
            audio.unlock();
            audio.playMusic(bgmSrcRef.current);
            audio.sfx.pop();
            setNeedsResumeTap(false);
          }}
        >
          <div className="resume-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="resume-icon" src="/icons/app-icon.webp" alt="AGY IS HERE" width={76} height={76} />
            <span className="kicker">{copy.chapterMap.chapterPrefix(phase.chapter)}</span>
            <h2>{activeMeta.title[langState.uiLang]}</h2>
            <p>{isTouch ? copy.resume.bodyTouch : copy.resume.body}</p>
            <button type="button" autoFocus>
              {isTouch ? copy.resume.ctaTouch : copy.resume.cta}
            </button>
          </div>
        </div>
      ) : phase.chapter === 1 ? (
        <Chapter1
          key={run}
          hero={phase.hero}
          startAt={phase.scene ?? "paseo"}
          deskCheckpoint={phase.deskCheckpoint}
          startRefined={phase.refined}
          paused={mapOpen}
          onSaveCheckpoint={(cp) => handleSaveCheckpoint(1, cp)}
          onComplete={() => handleChapterComplete(1)}
          onNextChapter={() => handleNextChapter(1)}
          onOpenMap={openChapterMap}
          onExit={toTitle}
          onExitToTitle={toTitle}
          onReplay={(heroOverride) => launchChapter(1, heroOverride ?? phase.hero)}
        />
      ) : ActiveChapterComponent ? (
        <ChapterErrorBoundary resetKey={`${phase.chapter}:${run}`} lang={langState.uiLang} onExitToTitle={toTitle}>
          <ActiveChapterComponent
            key={run}
            hero={phase.hero}
            checkpoint={phase.checkpoint}
            paused={mapOpen}
            onSaveCheckpoint={(cp) => handleSaveCheckpoint(phase.chapter, cp)}
            onComplete={() => handleChapterComplete(phase.chapter)}
            onNextChapter={() => handleNextChapter(phase.chapter)}
            onOpenMap={openChapterMap}
            onExitToTitle={toTitle}
            onReplay={(heroOverride) => launchChapter(phase.chapter, heroOverride ?? phase.hero)}
          />
        </ChapterErrorBoundary>
      ) : null}

      <ChapterMapModal
        open={mapOpen}
        currentChapter={activeChapter}
        highestReachedChapter={highestReachedChapter}
        completedChapters={completedChapters}
        unlockedAll={unlockedAll}
        hero={activeHero}
        onSelectChapter={(chapter) => launchChapter(chapter)}
        onToggleUnlockAll={handleToggleUnlockAll}
        onClose={() => setMapOpen(false)}
      />

      <div className="hud-bar">
        <button
          type="button"
          className={`hud-button chapters ${mapOpen ? "open" : ""}`}
          aria-label={copy.hud.chaptersTitle}
          aria-expanded={mapOpen}
          title={copy.hud.chaptersTitle}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            audio.sfx.tick();
            // Inside the tap itself: a history entry added later would be skipped by Safari's Back.
            if (!mapOpen) armBackDismiss();
            setResetAsk(false);
            setMapOpen((v) => !v);
          }}
        >
          <MapIcon size={14} aria-hidden />
          <span className="hud-chapters-label">{copy.hud.chapters}</span>
          <span className="hud-chapters-badge">
            {phase.screen === "chapter"
              ? copy.hud.chapterShort(phase.chapter)
              : copy.hud.progressCount(completedChapters.length, CHAPTER_LIST.length)}
          </span>
        </button>

        <button
          type="button"
          className={`hud-button lang ${langState.speechPending ? "pending" : ""}`}
          aria-label={copy.switchLangLabel}
          title={langState.speechPending ? copy.audioPendingHint : copy.switchLangLabel}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            audio.sfx.tick();
            i18n.toggle();
          }}
        >
          <span className={langState.uiLang === "en" ? "active" : ""}>EN</span>
          <span className="sep">/</span>
          <span className={langState.uiLang === "es" ? "active" : ""}>ES</span>
          {langState.speechPending && <i className="pending-dot" aria-hidden />}
        </button>

        <button
          type="button"
          className="hud-button sound"
          aria-label={muted ? copy.soundOn : copy.soundOff}
          title={muted ? copy.soundOn : copy.soundOff}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            audio.setMuted(!muted);
          }}
        >
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>

        {phase.screen === "chapter" && (
          <div className="reset-wrap" ref={resetWrapRef} onClick={(event) => event.stopPropagation()}>
            <button
              type="button"
              className={`hud-button reset ${resetAsk ? "open" : ""}`}
              aria-label={copy.restartLabel}
              aria-expanded={resetAsk}
              aria-controls="reset-confirm-popover"
              title={copy.restartLabel}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                audio.sfx.tick();
                setResetAsk((v) => !v);
              }}
            >
              <RotateCcw size={13} />
            </button>
            {resetAsk && (
              <div id="reset-confirm-popover" className="reset-popover" role="dialog" aria-label={copy.restartLabel}>
                <p>{copy.restartConfirmTitle}</p>
                <div className="reset-actions">
                  <button type="button" className="danger" onClick={restartFromScratch}>
                    {copy.restartConfirmYes}
                  </button>
                  <button
                    ref={cancelResetRef}
                    type="button"
                    onClick={() => {
                      audio.sfx.tick();
                      setResetAsk(false);
                    }}
                  >
                    {copy.restartConfirmCancel}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <AttributionBadge lang={langState.uiLang} />

      <div className={`wipe ${wipe}`} aria-hidden />
    </>
  );
}
