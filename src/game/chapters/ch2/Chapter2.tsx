"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Dialogue, type DialogueHandle } from "../../chapter1/Dialogue";
import { i18n, UI_COPY } from "../../engine/i18n";
import { ChapterCompleteModal } from "../../shared/ChapterCompleteModal";
import {
  InteractiveTerminal,
  isTerminalConsumingKeys,
  type InteractiveStepResult,
  type InteractiveTerminalEvent,
  type InteractiveTerminalStep,
  type TerminalLogEntry,
} from "../../shared/terminal";
import type { ChapterComponentProps } from "../types";
import "./ch2.css";
import { CH2_COPY } from "./copy";
import ch2Lines from "./lines.json";
import { MatchmakerPreview } from "./MatchmakerPreview";
import { Chapter2Scene, type Ch2AggyLine, type Ch2HeroLine, type Ch2Line, type Ch2UI } from "./scene";

export function Chapter2({
  hero,
  checkpoint,
  paused = false,
  onSaveCheckpoint,
  onComplete,
  onNextChapter,
  onOpenMap,
  onExitToTitle,
  onReplay,
}: ChapterComponentProps) {
  const back = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const previewEl = useRef<HTMLDivElement>(null);
  const dialogue = useRef<DialogueHandle>(null);
  const startBtnRef = useRef<HTMLButtonElement>(null);
  const scene = useRef<Chapter2Scene | null>(null);
  const onCompleteRef = useRef(onComplete);
  const onSaveCheckpointRef = useRef(onSaveCheckpoint);
  const pausedRef = useRef(paused);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    onSaveCheckpointRef.current = onSaveCheckpoint;
  }, [onSaveCheckpoint]);

  useEffect(() => {
    pausedRef.current = paused;
    scene.current?.setPaused(paused);
  }, [paused]);

  const startAt: "world" | "desk" = checkpoint === "desk" ? "desk" : "world";

  const [line, setLine] = useState<Ch2Line | null>(null);
  const [captionOn, setCaptionOn] = useState(false);
  const [cardOn, setCardOn] = useState(false);
  const [bars, setBars] = useState(false);
  const [view, setView] = useState<"world" | "desk">(startAt);
  const [laptopOpen, setLaptopOpen] = useState(false);
  const [termStep, setTermStep] = useState<InteractiveTerminalStep | null>(null);
  const [history, setHistory] = useState<TerminalLogEntry[]>([]);
  const [modelLabel, setModelLabel] = useState("Gemini 4 Neon · medium");
  const [specStyle, setSpecStyle] = useState("quick-cards");
  const [preview, setPreview] = useState(false);
  const [previewInteractive, setPreviewInteractive] = useState(false);
  const [complete, setComplete] = useState(false);

  const { uiLang } = useSyncExternalStore(i18n.subscribe, i18n.getSnapshot, () => ({
    uiLang: "en" as const,
    speechLang: "en" as const,
    speechPending: false,
  }));
  const globalCopy = UI_COPY[uiLang];
  const copy = CH2_COPY[uiLang];

  useEffect(() => {
    let disposed = false;
    const ui: Ch2UI = {
      line: setLine,
      caption: setCaptionOn,
      card: setCardOn,
      bars: setBars,
      view: setView,
      laptop: setLaptopOpen,
      termStep: setTermStep,
      history: setHistory,
      modelLabel: setModelLabel,
      specStyle: setSpecStyle,
      preview: setPreview,
      previewInteractive: setPreviewInteractive,
      saveDeskCheckpoint: () => onSaveCheckpointRef.current("desk"),
      complete: () => {
        setComplete(true);
        onCompleteRef.current();
      },
      screenRect: () => screen.current?.getBoundingClientRect() ?? null,
      previewRect: () => previewEl.current?.getBoundingClientRect() ?? null,
    };
    const created = new Chapter2Scene(back.current!, front.current!, hero, ui);
    scene.current = created;
    created.setPaused(pausedRef.current);
    void created.load().then(() => {
      if (!disposed) created.begin(startAt);
    });
    return () => {
      disposed = true;
      created.dispose();
    };
  }, [hero, startAt]);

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
    if (!cardOn || paused || complete) return;
    if (document.querySelector(".chapter-map-overlay, .reset-popover")) return;
    const raf = window.requestAnimationFrame(() => {
      if (!document.querySelector(".chapter-map-overlay, .reset-popover")) {
        startBtnRef.current?.focus({ preventScroll: true });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [cardOn, paused, complete]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (paused || complete || document.querySelector(".chapter-map-overlay, .reset-popover")) return;
      if (isTerminalConsumingKeys()) return;

      const target = event.target as HTMLElement | null;
      const isStartBtn = Boolean(target?.closest(".chapter-card-start"));
      const onOtherControl = Boolean(
        target &&
          target !== document.body &&
          !isStartBtn &&
          target.closest(".hud-bar, .hud-button, [role='dialog'], button, a, input, textarea, select, [role='tab'], [contenteditable='true']"),
      );
      if (cardOn && !onOtherControl && (event.key === "Enter" || event.key === " ") && !event.repeat) {
        event.preventDefault();
        scene.current?.startFromCard();
        return;
      }

      const isTermCapture = target instanceof HTMLInputElement && target.classList.contains("term-capture");
      if (
        target &&
        target !== document.body &&
        !isTermCapture &&
        !isStartBtn &&
        target.closest("button, a, input, textarea, select, [contenteditable='true']")
      ) {
        return;
      }

      if (view === "world" && event.key.toLowerCase() === "s") {
        event.preventDefault();
        scene.current?.skip();
        return;
      }

      if (previewInteractive && event.key === "Enter" && !event.repeat) {
        event.preventDefault();
        scene.current?.finishPreview();
        return;
      }

      if ((event.key === " " || event.key === "Enter") && !event.repeat && line && !line.sticky) {
        event.preventDefault();
        advance();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [line, advance, view, complete, paused, previewInteractive, cardOn]);

  const handleStepComplete = useCallback((result: InteractiveStepResult) => {
    scene.current?.completeTerminalStep(result);
  }, []);

  const handleTermEvent = useCallback((event: InteractiveTerminalEvent) => {
    scene.current?.handleTerminalEvent(event);
  }, []);

  // The subtitle follows the UI language at once: switching EN/ES re-renders the current line in the
  // new language (the voice clip that is already playing finishes in the language it started in).
  const resolvedLine =
    line && line.lineKey
      ? {
          speaker: line.speaker,
          color: line.color,
          sticky: line.sticky,
          lineKey: line.lineKey,
          text:
            (line.lineKey.who === "hero"
              ? ch2Lines[uiLang].hero[line.lineKey.id as Ch2HeroLine]
              : ch2Lines[uiLang].aggy[line.lineKey.id as Ch2AggyLine]) ?? line.text,
        }
      : line
        ? {
            speaker: line.speaker,
            color: line.color,
            sticky: line.sticky,
            text: line.text,
          }
        : null;

  return (
    <div className={`game chapter view-${view}`} onClick={advance}>
      <canvas ref={back} className={`layer-back ${view === "desk" ? "defocus" : ""}`} />
      <canvas ref={front} className="layer-front" />
      <div className={`letterbox top ${bars ? "on" : ""}`} />
      <div className={`letterbox bottom ${bars ? "on" : ""}`} />

      {captionOn && (
        <p key={`ch2-cap-${uiLang}`} className="caption">
          {copy.caption}
        </p>
      )}

      {cardOn && (
        <div className="chapter-card">
          <span>{copy.card.kicker}</span>
          <h2>{copy.card.title}</h2>
          <p>{copy.card.sub}</p>
          <button
            ref={startBtnRef}
            type="button"
            className="chapter-card-start"
            aria-keyshortcuts="Enter"
            onClick={(event) => {
              event.stopPropagation();
              scene.current?.startFromCard();
            }}
          >
            {globalCopy.chapterStart.label}
            <kbd className="chapter-card-start-key" aria-hidden="true">
              {globalCopy.chapterStart.keycap}
            </kbd>
          </button>
        </div>
      )}

      {view === "desk" && (
        <div
          className={`laptop ${laptopOpen ? "open" : ""}`}
          onClick={(event) => {
            if (line && !line.sticky) {
              advance();
              return;
            }
            event.stopPropagation();
          }}
        >
          <div className="laptop-lid">
            <div className="laptop-screen" ref={screen}>
              {termStep ? (
                <InteractiveTerminal
                  step={termStep}
                  hero={hero}
                  lang={uiLang}
                  chapter={2}
                  history={history}
                  modelLabel={
                    uiLang === "es"
                      ? modelLabel
                          .replace(/\blow\b/, "bajo")
                          .replace(/\bmedium\b/, "medio")
                          .replace(/\bhigh\b/, "alto")
                      : modelLabel
                  }
                  disabled={paused || complete}
                  onComplete={handleStepComplete}
                  onEvent={handleTermEvent}
                />
              ) : (
                <div className="term">
                  <div className="term-bar">
                    <i /> <i /> <i />
                    <span>
                      ~/{globalCopy.folderName} — agy · {uiLang === "es" ? "Cap. 2" : "Ch. 2"}
                    </span>
                  </div>
                  <div className="term-body">
                    {history.map((entry, idx) => (
                      <p key={entry.id ?? idx} className={`iterm-log-row ${entry.kind ?? ""}`}>
                        {typeof entry.text === "string" ? entry.text : entry.text[uiLang]}
                      </p>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
          <div className="laptop-deck" />
        </div>
      )}

      {preview && (
        <MatchmakerPreview
          ref={previewEl}
          lang={uiLang}
          modelLabel={modelLabel}
          specStyle={specStyle}
          interactive={previewInteractive}
          onContinue={() => scene.current?.finishPreview()}
        />
      )}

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
          <span className="skip-full">{globalCopy.skipToLaptop}</span>
          <span className="skip-short">{globalCopy.skipShort}</span>
        </button>
      )}

      {complete && (
        <ChapterCompleteModal
          chapter={2}
          hero={hero}
          kicker={copy.complete.kicker}
          title={copy.complete.title}
          subtitle={copy.complete.sub}
          learned={copy.complete.learned}
          nextUp={copy.complete.nextUp}
          onNextChapter={onNextChapter}
          onOpenMap={onOpenMap}
          onReplay={() => onReplay(hero)}
          onExitToTitle={onExitToTitle}
        />
      )}
    </div>
  );
}
