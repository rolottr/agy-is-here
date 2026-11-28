"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Dialogue, type DialogueHandle } from "../../chapter1/Dialogue";
import type { Line } from "../../chapter1/scene";
import { i18n, UI_COPY } from "../../engine/i18n";
import { ChapterCompleteModal } from "../../shared/ChapterCompleteModal";
import { useIsTouchMobile } from "../../shared/useIsTouchMobile";
import {
  InteractiveTerminal,
  isTerminalConsumingKeys,
  type InteractiveStepResult,
  type InteractiveTerminalEvent,
  type TerminalLogEntry,
} from "../../shared/terminal";
import type { ChapterComponentProps } from "../types";
import "./ch10.css";
import { buildCh10Steps, CH10_COPY, CH10_INITIAL_HISTORY } from "./copy";
import { FieldDiploma } from "./FieldDiploma";
import linesData from "./lines.json";
import { Chapter10Scene, ch10StartAt, type Ch10SceneUI, type Ch10StartAt } from "./scene";
import { VercelDropCard } from "./VercelDropCard";

/**
 * The current line in the UI language: switching EN/ES re-renders it at once (the voice clip that
 * is already playing finishes in the language it started in).
 */
function resolveLineForLang(line: Line | null, lang: "en" | "es"): Line | null {
  if (!line || !line.lineKey) return line;
  const bucket = linesData[lang];
  const id = line.lineKey.id;
  if (id in bucket.hero) return { ...line, text: bucket.hero[id as keyof typeof bucket.hero] };
  if (id in bucket.elena) return { ...line, text: bucket.elena[id as keyof typeof bucket.elena] };
  if (id in bucket.carmen) return { ...line, text: bucket.carmen[id as keyof typeof bucket.carmen] };
  if (id in bucket.aggy) return { ...line, text: bucket.aggy[id as keyof typeof bucket.aggy] };
  if (id in bucket.announcer) return { ...line, text: bucket.announcer[id as keyof typeof bucket.announcer] };
  return line;
}

/** Terminal log for a chapter resumed past its first steps (Ch10 saves a checkpoint per step). */
function initialHistory(startAt: Ch10StartAt): TerminalLogEntry[] {
  const log = [...CH10_INITIAL_HISTORY];
  if (startAt === "desk-prompt" || startAt === "desk-drop") {
    log.push({
      kind: "ok",
      text: {
        en: "✓ /usage healthy · agy -p pre-flight passed · paws-valencia/ ready",
        es: "✓ /usage sano · pre-vuelo agy -p superado · huellas-valencia/ lista",
      },
    });
  }
  if (startAt === "desk-drop") {
    log.push({
      kind: "ok",
      text: {
        en: "✓ Finished app folder ready! Opening Vercel Drop (https://vercel.com/drop)…",
        es: "✓ ¡Carpeta terminada lista! Abriendo Vercel Drop (https://vercel.com/drop)…",
      },
    });
  }
  return log;
}

export function Chapter10({
  hero,
  checkpoint,
  paused = false,
  onSaveCheckpoint,
  onComplete,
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
  const scene = useRef<Chapter10Scene | null>(null);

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
  const startAt = ch10StartAt(checkpoint);
  const [view, setView] = useState<"world" | "desk">(() => (startAt === "world" ? "world" : "desk"));
  const [laptopOpen, setLaptopOpen] = useState(false);
  const [stepIdx, setStepIdx] = useState(() => (startAt === "desk-prompt" || startAt === "desk-drop" ? 1 : 0));
  const [terminalLocked, setTerminalLocked] = useState(false);
  const [history, setHistory] = useState<TerminalLogEntry[]>(() => initialHistory(startAt));
  const [showVercelDrop, setShowVercelDrop] = useState(false);
  const [diplomaReady, setDiplomaReady] = useState(false);
  const isTouch = useIsTouchMobile();
  const [complete, setComplete] = useState(false);

  const { uiLang } = useSyncExternalStore(i18n.subscribe, i18n.getSnapshot, () => ({
    uiLang: "en" as const,
    speechLang: "en" as const,
    speechPending: false,
  }));

  const globalCopy = UI_COPY[uiLang];
  const copy = CH10_COPY[uiLang];
  const steps = useMemo(() => buildCh10Steps(uiLang), [uiLang]);

  useEffect(() => {
    let disposed = false;
    const ui: Ch10SceneUI = {
      line: setLine,
      caption: setCaptionOn,
      card: setCardOn,
      bars: setBars,
      view: setView,
      laptop: setLaptopOpen,
      stepIndex: setStepIdx,
      terminalLocked: setTerminalLocked,
      vercelDrop: setShowVercelDrop,
      diplomaReady: setDiplomaReady,
      saveCheckpoint: (cp) => onSaveCheckpointRef.current(cp),
      complete: () => {
        setComplete(true);
        onCompleteRef.current();
      },
      screenRect: () => screen.current?.getBoundingClientRect() ?? null,
      previewRect: () => previewEl.current?.getBoundingClientRect() ?? null,
    };

    const created = new Chapter10Scene(back.current!, front.current!, hero, ui);
    scene.current = created;
    created.setPaused(pausedRef.current);
    void created.load().then(() => {
      if (!disposed) created.begin(ch10StartAt(checkpoint));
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
      // The "Share your launch" beat waits on its button with no line showing: a tap on the scene
      // moves on too, like every other beat.
      if (!line && diplomaReady) {
        scene.current?.notifyClaimDiploma();
        return;
      }
      scene.current?.advance();
    },
    [line, diplomaReady],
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

      if (!onInteractiveControl && (event.key === " " || event.key === "Enter") && line && !line.sticky) {
        event.preventDefault();
        advance();
        return;
      }

      // Enter / Space on the "Share your launch" beat press its button.
      if (!onInteractiveControl && (event.key === " " || event.key === "Enter") && !line && diplomaReady) {
        event.preventDefault();
        advance();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [advance, cardOn, complete, diplomaReady, line, paused, view]);

  const handleStepComplete = useCallback((result: InteractiveStepResult) => {
    setHistory((prev) => {
      if (result.mode === "preflight-usage") {
        return [
          ...prev,
          {
            kind: "ok",
            text: {
              en: `✓ /usage healthy (${100 - result.quotaPct}% free) · agy -p passed ${result.checksPassed}/${result.checksPassed} · paws-valencia/ ready`,
              es: `✓ /usage sano (${100 - result.quotaPct}% libre) · agy -p pasó ${result.checksPassed}/${result.checksPassed} · huellas-valencia/ lista`,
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
              en: "✓ Finished app folder ready! Opening Vercel Drop (https://vercel.com/drop)…",
              es: "✓ ¡Carpeta terminada lista! Abriendo Vercel Drop (https://vercel.com/drop)…",
            },
          },
        ];
      }
      return prev;
    });
    scene.current?.notifyStepDone();
  }, []);

  const handleTerminalEvent = useCallback((event: InteractiveTerminalEvent) => {
    if (event.type === "preflight-ready") {
      scene.current?.notifyPreflightReady();
    } else if (event.type === "oops") {
      scene.current?.notifyOops();
    }
  }, []);

  const resolvedLine = resolveLineForLang(line, uiLang);
  const currentStep = steps[Math.min(stepIdx, steps.length - 1)];
  // Resumed at the Drop step: the launch prompt was sent in an earlier session, so the terminal
  // shows its done state instead of asking for the prompt again.
  const resumedPastPrompt = startAt === "desk-drop" && stepIdx >= 1 && terminalLocked;
  const resumedStep = useMemo(() => {
    if (!resumedPastPrompt) return currentStep;
    const hint = diplomaReady
      ? isTouch
        ? { en: "Tap Share Your Launch! to continue", es: "Toca ¡Comparte tu estreno! para seguir" }
        : { en: "Press Enter or click Share Your Launch!", es: "Pulsa Enter o haz clic en ¡Comparte tu estreno!" }
      : isTouch
        ? { en: "✓ Done! Tap Drop & Publish to go live", es: "✓ ¡Hecho! Toca Soltar y publicar para salir en directo" }
        : {
            en: "✓ Done! Press Enter or click Drop & Publish to go live",
            es: "✓ ¡Hecho! Pulsa Enter o haz clic en Soltar y publicar",
          };
    return { ...currentStep, hint };
  }, [resumedPastPrompt, currentStep, diplomaReady, isTouch]);

  return (
    <div className={`game chapter view-${view}`} onClick={advance}>
      <canvas ref={back} className={`layer-back ${view === "desk" ? "defocus" : ""}`} />
      <canvas ref={front} className="layer-front" />
      <div className={`letterbox top ${bars ? "on" : ""}`} />
      <div className={`letterbox bottom ${bars ? "on" : ""}`} />

      {captionOn && (
        <p key={`ch10-cap-${uiLang}`} className="caption">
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
          className={`laptop ${laptopOpen ? "open" : ""} ${resumedPastPrompt ? "ch10-term-done" : ""}`}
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
                step={resumedStep}
                hero={hero}
                lang={uiLang}
                chapter={10}
                history={history}
                permissionMode="auto"
                modelLabel={uiLang === "es" ? "Orchestrator · Noche de Estreno" : "Orchestrator · Launch Night"}
                disabled={paused || terminalLocked || complete}
                onComplete={handleStepComplete}
                onEvent={handleTerminalEvent}
                doneHint={
                  diplomaReady
                    ? isTouch
                      ? { en: "Tap Share Your Launch! to continue", es: "Toca ¡Comparte tu estreno! para seguir" }
                      : { en: "Press Enter or click Share Your Launch!", es: "Pulsa Enter o haz clic en ¡Comparte tu estreno!" }
                    : undefined
                }
              />
            </div>
          </div>
          <div className="laptop-deck" />
        </div>
      )}

      {showVercelDrop && (
        <VercelDropCard
          ref={previewEl}
          hero={hero}
          lang={uiLang}
          paused={paused || complete}
          diplomaReady={diplomaReady}
          onDeployedLive={() => scene.current?.notifyVercelLive()}
          onClaimDiploma={() => scene.current?.notifyClaimDiploma()}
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
          chapter={10}
          hero={hero}
          kicker={copy.complete.kicker}
          title={copy.complete.title}
          subtitle={copy.complete.sub}
          learned={copy.complete.learned}
          extraContent={<FieldDiploma hero={hero} lang={uiLang} />}
          onOpenMap={onOpenMap}
          onReplay={() => onReplay(hero)}
          onExitToTitle={onExitToTitle}
        />
      )}
    </div>
  );
}
