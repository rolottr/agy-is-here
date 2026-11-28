"use client";

import {
  ArrowRight,
  Award,
  BookOpen,
  Brain,
  ClipboardList,
  Cpu,
  House,
  Map as MapIcon,
  MessageSquareText,
  Network,
  PawPrint,
  Plug,
  Rocket,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Target,
  Terminal as TerminalIcon,
} from "lucide-react";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import type { ChapterId, LearnedMove } from "../chapters/types";
import { HEROES, type HeroName } from "../engine/assets";
import { audio } from "../engine/audio";
import { i18n, UI_COPY } from "../engine/i18n";
import { AttributionBadge } from "./AttributionBadge";
import { useBackDismiss } from "./useBackDismiss";
import { useIsTouchMobile } from "./useIsTouchMobile";

/**
 * "Replay (R)" → "Replay" + " (R)". Touch screens have no key to press, so they drop the hint; the
 * compact one-row card on short laptops hides it too (the shortcut line under it lists the keys).
 */
function ActionLabel({ label, isTouch }: { label: string; isTouch: boolean }) {
  const match = /^(.*?)(\s*\((?:[a-z]|esc)\))\s*$/i.exec(label);
  if (!match) return <span className="action-label">{label}</span>;
  return (
    <span className="action-label">
      {match[1]}
      {!isTouch && <span className="key-hint">{match[2]}</span>}
    </span>
  );
}

/** "Replay (R)" → "Replay": the accessible name of a button whose label phones hide behind its icon. */
const plainLabel = (label: string) => label.replace(/\s*\((?:[a-z]|esc)\)\s*$/i, "");

/** "Grand Finale Complete · 10 / 10": a score like "10 / 10" never breaks across lines. */
function KickerText({ text }: { text: string }) {
  const parts = text.split(/(\d+\s*\/\s*\d+)/);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} className="kicker-nowrap">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

export interface ChapterCompleteModalProps {
  chapter: ChapterId;
  hero: HeroName;
  kicker?: string;
  title: string;
  subtitle: string;
  learned: LearnedMove[];
  nextUp?: string;
  extraContent?: ReactNode;
  onNextChapter?: () => void;
  onOpenMap: () => void;
  onReplay: () => void;
  onExitToTitle: () => void;
}

function renderMoveIcon(move: LearnedMove) {
  const key = move.icon ?? move.id;
  switch (key) {
    case "agy":
    case "terminal":
      return <TerminalIcon size={14} />;
    case "plan":
      return <ClipboardList size={14} />;
    case "prompt":
      return <MessageSquareText size={14} />;
    case "brain":
      return <Brain size={14} />;
    case "rules":
      return <BookOpen size={14} />;
    case "shield":
      return <ShieldCheck size={14} />;
    case "plug":
      return <Plug size={14} />;
    case "memory":
      return <Cpu size={14} />;
    case "target":
      return <Target size={14} />;
    case "swarm":
      return <Network size={14} />;
    case "rocket":
      return <Rocket size={14} />;
    default:
      return <Sparkles size={14} />;
  }
}

/** How long after opening the card ignores Enter, Space and clicks. */
const ACTIVATION_GRACE_MS = 650;

const SERVER_SNAPSHOT = {
  uiLang: "en" as const,
  speechLang: "en" as const,
  speechPending: false,
};

export function ChapterCompleteModal({
  chapter,
  hero,
  kicker,
  title,
  subtitle,
  learned,
  nextUp,
  extraContent,
  onNextChapter,
  onOpenMap,
  onReplay,
  onExitToTitle,
}: ChapterCompleteModalProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const mapBtnRef = useRef<HTMLButtonElement>(null);
  const replayBtnRef = useRef<HTMLButtonElement>(null);
  const exitBtnRef = useRef<HTMLButtonElement>(null);

  const { uiLang } = useSyncExternalStore(i18n.subscribe, i18n.getSnapshot, () => SERVER_SNAPSHOT);
  const copy = UI_COPY[uiLang].chapterComplete;
  const isFinal = chapter === 10;
  const hasNext = !isFinal && Boolean(onNextChapter);
  const isTouch = useIsTouchMobile();

  // Android Back does what Escape does here: back to the title screen, still inside the game.
  useBackDismiss(true, onExitToTitle);

  // Open at the top (headline first); focusing the primary button must not scroll it into view.
  // The finale focuses the card itself: its primary action leaves the celebration for the map, so
  // it should take a deliberate Tab or click, never a stray Enter.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      (isFinal ? cardRef.current : primaryRef.current)?.focus({ preventScroll: true });
      overlayRef.current?.scrollTo({ top: 0 });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [isFinal]);

  // While the card runs on below the screen, the pinned action row fades the content scrolling
  // under it (data-more): the cue that there is more, and no hard edge across the finale's image.
  useEffect(() => {
    const overlay = overlayRef.current;
    const card = cardRef.current;
    if (!overlay || !card) return;
    const update = () => {
      const more = overlay.scrollHeight - overlay.scrollTop - overlay.clientHeight > 4;
      card.toggleAttribute("data-more", more);
    };
    update();
    overlay.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(overlay);
    observer.observe(card);
    return () => {
      overlay.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);

  // The Enter or tap that finished the last line must not also press a button in the card that
  // replaced it. For a moment after opening, ignore activation (Enter, Space, clicks), and ignore
  // Enter/Space for good until the key that was held when the card opened has been released.
  const openedAt = useRef(0);
  const freshKeys = useRef(new Set<string>());
  useEffect(() => {
    openedAt.current = performance.now();
    const isActivation = (key: string) => key === "Enter" || key === " ";
    const tooSoon = () => performance.now() - openedAt.current < ACTIVATION_GRACE_MS;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isActivation(event.key)) return;
      if (tooSoon() || (event.repeat && !freshKeys.current.has(event.key))) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      freshKeys.current.add(event.key);
    };
    // Space presses a button on keyup: only if its keydown came after the card opened.
    const onKeyUp = (event: KeyboardEvent) => {
      if (!isActivation(event.key)) return;
      if (!freshKeys.current.delete(event.key)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      if (document.querySelector(".chapter-map-overlay, .reset-popover")) return;

      const card = cardRef.current;
      const allFocusables = card
        ? Array.from(
            card.querySelectorAll<HTMLElement>(
              'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
            ),
          )
        : [];
      const actionButtons = [
        primaryRef.current,
        mapBtnRef.current,
        replayBtnRef.current,
        exitBtnRef.current,
      ].filter((btn): btn is HTMLButtonElement => Boolean(btn));

      if (event.key === "Tab" && allFocusables.length > 0) {
        event.preventDefault();
        audio.sfx.tick();
        const active = document.activeElement as HTMLElement | null;
        const idx = active ? allFocusables.indexOf(active) : -1;
        const step = event.shiftKey ? -1 : 1;
        const nextIdx = idx < 0 ? 0 : (idx + step + allFocusables.length) % allFocusables.length;
        allFocusables[nextIdx]?.focus();
      } else if (
        event.key === "ArrowRight" ||
        event.key === "ArrowDown" ||
        event.key === "ArrowLeft" ||
        event.key === "ArrowUp"
      ) {
        const active = document.activeElement as HTMLElement | null;
        const inActions =
          !active || active === card || actionButtons.includes(active as HTMLButtonElement);
        const list = inActions ? actionButtons : allFocusables;
        if (list.length === 0) return;
        event.preventDefault();
        audio.sfx.tick();
        const idx = active ? list.indexOf(active) : -1;
        const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
        const nextIdx = idx < 0 ? 0 : (idx + step + list.length) % list.length;
        list[nextIdx]?.focus();
      } else if (event.key.toLowerCase() === "r") {
        event.preventDefault();
        audio.sfx.enter();
        onReplay();
      } else if (event.key.toLowerCase() === "c") {
        event.preventDefault();
        event.stopImmediatePropagation();
        audio.sfx.tick();
        onOpenMap();
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        audio.sfx.enter();
        onExitToTitle();
      }
    };

    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onOpenMap, onReplay, onExitToTitle]);

  return (
    <div
      ref={overlayRef}
      className="complete"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(event) => event.stopPropagation()}
      onClickCapture={(event) => {
        if (performance.now() - openedAt.current < ACTIVATION_GRACE_MS) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      <div
        ref={cardRef}
        tabIndex={-1}
        className="complete-card complete-card-multi"
        style={{ "--tone": HEROES[hero].color } as React.CSSProperties}
      >
        <span className="kicker">
          <KickerText text={kicker ?? copy.chapterKicker(chapter)} />
        </span>
        <h2 className="complete-title">
          <span className="paws-logo-badge" aria-hidden>
            <PawPrint size={26} />
          </span>
          <span>{title}</span>
        </h2>
        <p className="sub">{subtitle}</p>
        <ul>
          {learned.map((item) => (
            <li key={item.id}>
              <kbd className="learn-kbd">
                {renderMoveIcon(item)}
                <span>{item.keys}</span>
              </kbd>
              <span>{item.what}</span>
            </li>
          ))}
        </ul>
        {extraContent}
        {nextUp && <p className="next-up">{nextUp}</p>}
        <div className="actions-multi">
          {/* Phones: one row pinned to the bottom edge (chapters-ui.css), Next chapter and then
              Map, Replay and Title as icons, so every action is on screen from the start. */}
          <div className="complete-primary-row">
            <button
              ref={primaryRef}
              type="button"
              className="complete-primary-btn"
              data-cta={isFinal || !hasNext ? "graduation" : "next"}
              onClick={() => {
                audio.sfx.enter();
                if (hasNext && onNextChapter) onNextChapter();
                else onOpenMap();
              }}
            >
              {isFinal ? <Award size={16} aria-hidden /> : null}
              {/* Narrow phones show the short label (chapters-ui.css): "Siguiente capítulo" would be cut. */}
              <span className="label-full">{isFinal || !hasNext ? copy.graduationCta : copy.nextChapter}</span>
              <span className="label-short">{isFinal || !hasNext ? copy.graduationCtaShort : copy.nextChapterShort}</span>
              {hasNext ? <ArrowRight size={16} aria-hidden /> : null}
            </button>
          </div>
          <div className="actions-secondary">
            {!isFinal && (
              <button
                ref={mapBtnRef}
                type="button"
                className="ghost"
                aria-label={plainLabel(copy.chapterMap)}
                title={plainLabel(copy.chapterMap)}
                onClick={() => {
                  audio.sfx.tick();
                  onOpenMap();
                }}
              >
                <MapIcon size={13} aria-hidden />
                <ActionLabel label={copy.chapterMap} isTouch={isTouch} />
              </button>
            )}
            <button
              ref={replayBtnRef}
              type="button"
              className="ghost"
              aria-label={plainLabel(copy.playAgain)}
              title={plainLabel(copy.playAgain)}
              onClick={() => {
                audio.sfx.enter();
                onReplay();
              }}
            >
              <RotateCcw size={13} aria-hidden />
              <ActionLabel label={copy.playAgain} isTouch={isTouch} />
            </button>
            <button
              ref={exitBtnRef}
              type="button"
              className="ghost"
              aria-label={plainLabel(copy.backToTitle)}
              title={plainLabel(copy.backToTitle)}
              onClick={() => {
                audio.sfx.enter();
                onExitToTitle();
              }}
            >
              <House size={13} aria-hidden />
              <ActionLabel label={copy.backToTitle} isTouch={isTouch} />
            </button>
          </div>
        </div>
        {!isTouch && <p className="modal-shortcuts">{isFinal ? copy.shortcutsFinal : copy.shortcuts}</p>}
        <AttributionBadge lang={uiLang} className="in-modal" />
      </div>
    </div>
  );
}
