"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Dialogue, type DialogueHandle } from "../../chapter1/Dialogue";
import type { Line } from "../../chapter1/scene";
import { i18n, UI_COPY } from "../../engine/i18n";
import { ChapterCompleteModal } from "../../shared/ChapterCompleteModal";
import {
  InteractiveTerminal,
  isTerminalConsumingKeys,
  type InteractiveStepResult,
  type InteractiveTerminalEvent,
  type TerminalLogEntry,
} from "../../shared/terminal";
import type { ChapterComponentProps } from "../types";
import "./ch9.css";
import { Ch9Preview } from "./Ch9Preview";
import { CH9_COPY, CH9_INITIAL_HISTORY, CH9_STEPS } from "./copy";
import linesData from "./lines.json";
import { Chapter9Scene, type Ch9SceneUI } from "./scene";

/**
 * The current line in the UI language: switching EN/ES re-renders it at once (the voice clip that
 * is already playing finishes in the language it started in).
 */
function resolveLineForLang(line: Line | null, lang: "en" | "es"): Line | null {
  if (!line || !line.lineKey) return line;
  const bucket = linesData[lang];
  const id = line.lineKey.id;
  if (id in bucket.hero) {
    return { ...line, text: bucket.hero[id as keyof typeof bucket.hero] };
  }
  if (id in bucket.elena) {
    return { ...line, text: bucket.elena[id as keyof typeof bucket.elena] };
  }
  if (id in bucket.aggy) {
    return { ...line, text: bucket.aggy[id as keyof typeof bucket.aggy] };
  }
  return line;
}

export function Chapter9({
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
  const scene = useRef<Chapter9Scene | null>(null);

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

  const [line, setLine] = useState<Line | null>(null);
  const [captionOn, setCaptionOn] = useState(false);
  const [cardOn, setCardOn] = useState(false);
  const [bars, setBars] = useState(false);
  const [view, setView] = useState<"world" | "desk">(() => (checkpoint === "desk" ? "desk" : "world"));
  const [laptopOpen, setLaptopOpen] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [terminalLocked, setTerminalLocked] = useState(false);
  const [history, setHistory] = useState<TerminalLogEntry[]>(CH9_INITIAL_HISTORY);
  const [preview, setPreview] = useState(false);
  const [complete, setComplete] = useState(false);

  const { uiLang } = useSyncExternalStore(i18n.subscribe, i18n.getSnapshot, () => ({
    uiLang: "en" as const,
    speechLang: "en" as const,
    speechPending: false,
  }));

  const globalCopy = UI_COPY[uiLang];
  const copy = CH9_COPY[uiLang];

  useEffect(() => {
    let disposed = false;
    const ui: Ch9SceneUI = {
      line: setLine,
      caption: setCaptionOn,
      card: setCardOn,
      bars: setBars,
      view: setView,
      laptop: setLaptopOpen,
      stepIndex: setStepIdx,
      terminalLocked: setTerminalLocked,
      preview: setPreview,
      saveDeskCheckpoint: () => onSaveCheckpointRef.current("desk"),
      complete: () => {
        setComplete(true);
        onCompleteRef.current();
      },
      screenRect: () => screen.current?.getBoundingClientRect() ?? null,
      previewRect: () => previewEl.current?.getBoundingClientRect() ?? null,
    };

    const created = new Chapter9Scene(back.current!, front.current!, hero, ui);
    scene.current = created;
    created.setPaused(pausedRef.current);
    void created.load().then(() => {
      if (!disposed) created.begin(checkpoint === "desk");
    });

    return () => {
      disposed = true;
      created.dispose();
    };
  }, [hero, checkpoint]);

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
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      if (paused || document.querySelector(".chapter-map-overlay, .reset-popover")) return;
      if (complete) return;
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
      const onInteractiveControl =
        Boolean(target && target !== document.body && !isTermCapture && !isStartBtn) &&
        Boolean(target?.closest("button, a, input, textarea, select, [contenteditable='true']"));

      if (view === "world" && !onInteractiveControl && event.key.toLowerCase() === "s") {
        event.preventDefault();
        scene.current?.skip();
        return;
      }

      if (preview && !line && !onInteractiveControl && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        scene.current?.notifyPreviewContinue();
        return;
      }

      if (!onInteractiveControl && (event.key === " " || event.key === "Enter") && line && !line.sticky) {
        event.preventDefault();
        advance();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [advance, cardOn, complete, line, paused, preview, view]);

  const handleStepComplete = useCallback((result: InteractiveStepResult) => {
    setHistory((prev) => {
      if (result.mode === "slash-menu") {
        return [...prev, { kind: "cmd", text: result.command }];
      }
      if (result.mode === "swarm-board") {
        return [
          ...prev,
          {
            kind: "ok",
            text: {
              en: `✓ /swarm complete (${result.agentsCount} agents) · @verifier caught & confirmed fix for neighborhood filter bug`,
              es: `✓ /swarm completado (${result.agentsCount} agentes) · @verifier cazó y confirmó el arreglo del filtro`,
            },
          },
        ];
      }
      if (result.mode === "prompt") {
        return [
          ...prev,
          { kind: "prompt", text: result.prompt },
          {
            kind: "ok",
            text: {
              en: "✓ Valencia Rescue Map, Micro-Donations & EN/ES/Valencià switcher staged on localhost:3000/paws",
              es: "✓ Mapa de Rescate, Microdonaciones y selector EN/ES/Valencià listos en localhost:3000/huellas",
            },
          },
        ];
      }
      return prev;
    });
    scene.current?.notifyStepDone();
  }, []);

  const handleTerminalEvent = useCallback((event: InteractiveTerminalEvent) => {
    if (event.type === "swarm-bug-caught") {
      scene.current?.notifyBugCaught();
    } else if (event.type === "oops") {
      scene.current?.notifyOops();
    }
  }, []);

  const resolvedLine = resolveLineForLang(line, uiLang);
  const currentStep = CH9_STEPS[Math.min(stepIdx, CH9_STEPS.length - 1)];

  return (
    <div className={`game chapter view-${view}`} onClick={advance}>
      <canvas ref={back} className={`layer-back ${view === "desk" ? "defocus" : ""}`} />
      <canvas ref={front} className="layer-front" />
      <div className={`letterbox top ${bars ? "on" : ""}`} />
      <div className={`letterbox bottom ${bars ? "on" : ""}`} />

      {captionOn && (
        <p key={`ch9-cap-${uiLang}`} className="caption">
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
          onClick={(e) => {
            if ((line && !line.sticky) || terminalLocked) {
              advance();
              return;
            }
            e.stopPropagation();
          }}
        >
          <div className="laptop-lid">
            <div className="laptop-screen" ref={screen}>
              <InteractiveTerminal
                step={currentStep}
                hero={hero}
                lang={uiLang}
                chapter={9}
                history={history}
                permissionMode="auto"
                modelLabel={uiLang === "es" ? "Orquestador · Enjambre de 6 agentes" : "Orchestrator · 6-Agent Swarm"}
                disabled={paused || terminalLocked || complete}
                onComplete={handleStepComplete}
                onEvent={handleTerminalEvent}
              />
            </div>
          </div>
          <div className="laptop-deck" />
        </div>
      )}

      {preview && (
        <Ch9Preview
          ref={previewEl}
          lang={uiLang}
          onContinue={() => scene.current?.notifyPreviewContinue()}
        />
      )}

      <Dialogue line={resolvedLine} ref={dialogue} />

      {view === "world" && !complete && (
        <button
          type="button"
          className="hud-button skip"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation();
            scene.current?.skip();
          }}
        >
          <span className="skip-full">{globalCopy.skipToLaptop}</span>
          <span className="skip-short">{globalCopy.skipShort}</span>
        </button>
      )}

      {complete && (
        <ChapterCompleteModal
          chapter={9}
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
