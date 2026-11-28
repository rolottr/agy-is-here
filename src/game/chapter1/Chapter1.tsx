"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ChapterComponentProps } from "../chapters/types";
import { HEROES, type HeroName } from "../engine/assets";
import { audio } from "../engine/audio";
import { i18n, UI_COPY } from "../engine/i18n";
import type { DeskCheckpoint } from "../engine/progress";
import { ChapterCompleteModal } from "../shared/ChapterCompleteModal";
import { useIsTouchMobile } from "../shared/useIsTouchMobile";
import { AppPreview } from "./AppPreview";
import { Dialogue, type DialogueHandle } from "./Dialogue";
import {
  ChapterScene,
  type CaptionKey,
  type ChapterStart,
  type ChapterUI,
  type HintKey,
  type HotspotId,
  type Line,
  type TermEvent,
  type TermStep,
} from "./scene";
import { TERM_WAITING, Terminal } from "./Terminal";

export type { ChapterStart };

interface Props extends Partial<ChapterComponentProps> {
  hero: HeroName;
  startAt?: ChapterStart;
  deskCheckpoint?: DeskCheckpoint;
  startRefined?: boolean;
  onExit?: () => void;
  onReplay: (hero?: HeroName) => void;
}

const LABEL_GAP = 36;
const LABEL_EDGE = 8;
/** The label's usual offset above the ring's centre (globals.css --label-y default). */
const LABEL_TOP = -19;

/**
 * Puts a hotspot's label on the side of its ring that has room (right first, then left),
 * and clamps it inside the viewport, horizontally and vertically.
 */
function placeHotspotLabel(spot: HTMLElement, x: number, y: number) {
  const label = spot.querySelector<HTMLElement>(".label");
  if (!label) return;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = label.offsetWidth;
  const h = label.offsetHeight;
  const top = Math.max(Math.min(LABEL_TOP, vh - LABEL_EDGE - h - y), LABEL_EDGE - y);
  const nextTop = `${Math.round(top)}px`;
  if (label.style.getPropertyValue("--label-y") !== nextTop) label.style.setProperty("--label-y", nextTop);
  const roomRight = vw - LABEL_EDGE - (x + LABEL_GAP);
  const roomLeft = x - LABEL_GAP - LABEL_EDGE;
  const preferRight = w <= roomRight || (w > roomLeft && roomRight >= roomLeft);
  const minLeft = LABEL_EDGE - x;
  const maxLeft = Math.max(minLeft, vw - LABEL_EDGE - x - w);
  const left = Math.min(Math.max(preferRight ? LABEL_GAP : -LABEL_GAP - w, minLeft), maxLeft);
  const next = `${Math.round(left)}px`;
  if (label.style.getPropertyValue("--label-x") !== next) label.style.setProperty("--label-x", next);
}

export function Chapter1({
  hero,
  startAt = "paseo",
  deskCheckpoint,
  startRefined = false,
  paused = false,
  onComplete,
  onNextChapter,
  onOpenMap,
  onExit,
  onExitToTitle,
  onReplay,
}: Props) {
  const back = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const previewEl = useRef<HTMLDivElement>(null);
  const spotEls = useRef(new Map<string, HTMLButtonElement>());
  const dialogue = useRef<DialogueHandle>(null);
  const scene = useRef<ChapterScene | null>(null);
  const onCompleteRef = useRef(onComplete);
  const pausedRef = useRef(paused);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    pausedRef.current = paused;
    scene.current?.setPaused(paused);
  }, [paused]);

  const [line, setLine] = useState<Line | null>(null);
  const [captionKey, setCaptionKey] = useState<CaptionKey>(null);
  const [cardOn, setCardOn] = useState(false);
  const [bars, setBars] = useState(false);
  const [spots, setSpots] = useState<HotspotId[]>([]);
  const [spotFocus, setSpotFocus] = useState(0);
  const [view, setView] = useState<"world" | "desk">(() => (startAt === "desk" ? "desk" : "world"));
  const [laptopOpen, setLaptopOpen] = useState(false);
  const [term, setTerm] = useState<TermStep>("off");
  const [refined, setRefined] = useState(startRefined);
  const [hintKey, setHintKey] = useState<HintKey>(null);
  const [preview, setPreview] = useState(false);
  const [complete, setComplete] = useState(false);

  const { uiLang } = useSyncExternalStore(i18n.subscribe, i18n.getSnapshot, () => ({
    uiLang: "en" as const,
    speechLang: "en" as const,
    speechPending: false,
  }));
  const copy = UI_COPY[uiLang];
  const isTouch = useIsTouchMobile();

  useEffect(() => {
    let disposed = false;
    const ui: ChapterUI = {
      line: setLine,
      caption: setCaptionKey,
      card: setCardOn,
      bars: setBars,
      hotspots: (list) => {
        setSpots(list);
        setSpotFocus(0);
      },
      placeHotspot: (id, x, y) => {
        const el = spotEls.current.get(id);
        if (!el) return;
        el.style.transform = `translate(${x}px, ${y}px)`;
        placeHotspotLabel(el, x, y);
      },
      view: setView,
      laptop: setLaptopOpen,
      term: setTerm,
      refined: setRefined,
      hint: setHintKey,
      preview: setPreview,
      complete: () => {
        setComplete(true);
        onCompleteRef.current?.();
      },
      screenRect: () => screen.current?.getBoundingClientRect() ?? null,
      previewRect: () => previewEl.current?.getBoundingClientRect() ?? null,
    };
    const created = new ChapterScene(back.current!, front.current!, hero, ui);
    scene.current = created;
    created.setPaused(pausedRef.current);
    void created.load().then(() => {
      if (!disposed) created.begin(startAt, deskCheckpoint, startRefined);
    });
    return () => {
      disposed = true;
      created.dispose();
    };
  }, [hero, startAt, deskCheckpoint, startRefined]);

  const advance = useCallback(
    (event?: React.MouseEvent<HTMLDivElement>) => {
      if (pausedRef.current) return;
      if (event && scene.current?.petDogAt(event.clientX, event.clientY)) return;
      if (dialogue.current?.finish()) return;
      if (line?.sticky) return;
      scene.current?.advance();
    },
    [line],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (paused || document.querySelector(".chapter-map-overlay, .reset-popover")) return;
      if (complete) return;

      const target = event.target as HTMLElement | null;
      const isTermCapture = target instanceof HTMLInputElement && target.classList.contains("term-capture");
      const onInteractiveControl =
        Boolean(target && target !== document.body && !isTermCapture && !target.classList.contains("hotspot")) &&
        Boolean(target?.closest("button, a, input, textarea, select, [contenteditable='true'], .hud-bar, [role='dialog']"));
      if (onInteractiveControl) return;

      // Hotspot keyboard shortcuts (1 / 2 or arrows + Enter/Space) — zero mouse needed!
      if (spots.length > 0) {
        if (event.key === "1" && spots[0]) {
          event.preventDefault();
          scene.current?.pickHotspot(spots[0]);
          return;
        }
        if (event.key === "2" && spots[1]) {
          event.preventDefault();
          scene.current?.pickHotspot(spots[1]);
          return;
        }
        if (event.key === "ArrowRight" || event.key === "ArrowDown" || event.key === "ArrowLeft" || event.key === "ArrowUp") {
          event.preventDefault();
          audio.sfx.tick();
          setSpotFocus((idx) => (idx + 1) % spots.length);
          return;
        }
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          scene.current?.pickHotspot(spots[spotFocus] ?? spots[0]);
          return;
        }
      }

      // Skip to laptop shortcut in world view
      if (view === "world" && event.key.toLowerCase() === "s") {
        event.preventDefault();
        scene.current?.skip();
        return;
      }

      if (view === "desk" && TERM_WAITING.includes(term)) return;
      if ((event.key === " " || event.key === "Enter") && line && !line.sticky) {
        event.preventDefault();
        advance();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [line, advance, view, term, spots, spotFocus, complete, paused]);

  const onTermEvent = useCallback((event: TermEvent, payload?: string) => scene.current?.termEvent(event, payload), []);
  const handleExit = useCallback(() => {
    if (onExitToTitle) onExitToTitle();
    else onExit?.();
  }, [onExitToTitle, onExit]);

  const caption =
    captionKey === "paseo" ? copy.paseoCaption : captionKey === "home" ? copy.homeCaption(HEROES[hero].displayName) : null;
  const hint = hintKey ? copy.hints[hintKey] : null;
  // The subtitle follows the UI language at once: switching EN/ES re-renders the current line in the
  // new language (the voice clip that is already playing finishes in the language it started in).
  const lineScript = i18n.script(uiLang);
  const resolvedLine: Line | null =
    line && line.lineKey
      ? {
          ...line,
          text:
            (line.lineKey.who === "hero"
              ? lineScript.hero[line.lineKey.id as keyof typeof lineScript.hero]
              : lineScript.aggy[line.lineKey.id as keyof typeof lineScript.aggy]) ?? line.text,
        }
      : line;

  return (
    <div className={`game chapter view-${view}`} onClick={advance}>
      <canvas ref={back} className={`layer-back ${view === "desk" ? "defocus" : ""}`} />
      <canvas ref={front} className="layer-front" />
      <div className={`letterbox top ${bars ? "on" : ""}`} />
      <div className={`letterbox bottom ${bars ? "on" : ""}`} />

      {caption && (
        <p key={`${captionKey}-${uiLang}`} className="caption">
          {caption}
        </p>
      )}

      {cardOn && (
        <div className="chapter-card">
          <span>{copy.chapterCard.kicker}</span>
          <h2>{copy.chapterCard.title}</h2>
          <p>{copy.chapterCard.sub}</p>
        </div>
      )}

      {view === "desk" && (
        <div className={`laptop ${laptopOpen ? "open" : ""}`} onClick={(event) => event.stopPropagation()}>
          <div className="laptop-lid">
            <div className="laptop-screen" ref={screen}>
              <Terminal
                step={term}
                hero={hero}
                hint={hint}
                lang={uiLang}
                refined={refined}
                paused={paused || complete}
                resumeAt={startAt === "desk" ? deskCheckpoint : undefined}
                onEvent={onTermEvent}
              />
            </div>
          </div>
          <div className="laptop-deck" />
        </div>
      )}

      {preview && <AppPreview ref={previewEl} lang={uiLang} polished={refined} />}

      {spots.map((spotId, idx) => (
        <button
          key={spotId}
          type="button"
          className={`hotspot ${idx === spotFocus ? "active" : ""}`}
          ref={(el) => {
            if (el) spotEls.current.set(spotId, el);
            else spotEls.current.delete(spotId);
          }}
          onMouseEnter={() => setSpotFocus(idx)}
          onClick={(event) => {
            event.stopPropagation();
            scene.current?.pickHotspot(spotId);
          }}
        >
          <span className="ring" />
          <span className="label">
            <kbd className="spot-key">{idx + 1}</kbd> {copy.hotspots[spotId]}
          </span>
        </button>
      ))}

      <Dialogue line={resolvedLine} ref={dialogue} />

      {view === "world" && !complete && (
        <button
          type="button"
          className="hud-button skip"
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            scene.current?.skip();
          }}
        >
          <span className="skip-full">{copy.skipToLaptop}</span>
          <span className="skip-short">{copy.skipShort}</span>
        </button>
      )}

      {complete && (
        <ChapterCompleteModal
          chapter={1}
          hero={hero}
          kicker={copy.complete.kicker}
          title={copy.complete.title}
          subtitle={copy.complete.sub}
          learned={isTouch ? copy.complete.learnedTouch : copy.complete.learned}
          nextUp={copy.complete.nextUp}
          onNextChapter={onNextChapter}
          onOpenMap={onOpenMap ?? handleExit}
          onReplay={() => onReplay(hero)}
          onExitToTitle={handleExit}
        />
      )}
    </div>
  );
}
