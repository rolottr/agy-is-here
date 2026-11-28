"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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
import "./ch6.css";
import { CH6_COPY, CH6_INITIAL_HISTORY, CH6_PLAN_STEPS, CH6_SKILL_BATCH } from "./copy";
import {
  Chapter6Scene,
  lookupCh6Line,
  speakerLabel,
  type Ch6LineState,
  type Ch6Phase,
  type Ch6SceneUI,
} from "./scene";
import { SkillsFairPreview } from "./SkillsFairPreview";

export function Chapter6({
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
  const [startAt] = useState<"world" | "desk">(() => (checkpoint === "desk" ? "desk" : "world"));
  const back = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const previewEl = useRef<HTMLDivElement>(null);
  const dialogue = useRef<DialogueHandle>(null);
  const startBtnRef = useRef<HTMLButtonElement>(null);
  const scene = useRef<Chapter6Scene | null>(null);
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

  const [line, setLine] = useState<Ch6LineState | null>(null);
  const [captionOn, setCaptionOn] = useState(false);
  const [cardOn, setCardOn] = useState(false);
  const [bars, setBars] = useState(false);
  const [view, setView] = useState<"world" | "desk">(startAt);
  const [laptopOpen, setLaptopOpen] = useState(false);
  const [phase, setPhase] = useState<Ch6Phase>("off");
  const [preview, setPreview] = useState(false);
  const [complete, setComplete] = useState(false);
  const [history, setHistory] = useState<TerminalLogEntry[]>(CH6_INITIAL_HISTORY);

  const { uiLang } = useSyncExternalStore(i18n.subscribe, i18n.getSnapshot, () => ({
    uiLang: "en" as const,
    speechLang: "en" as const,
    speechPending: false,
  }));
  const globalCopy = UI_COPY[uiLang];
  const copy = CH6_COPY[uiLang];

  useEffect(() => {
    let disposed = false;
    const ui: Ch6SceneUI = {
      line: setLine,
      caption: setCaptionOn,
      card: setCardOn,
      bars: setBars,
      view: setView,
      laptop: setLaptopOpen,
      phase: setPhase,
      preview: setPreview,
      saveDeskCheckpoint: () => onSaveCheckpointRef.current("desk"),
      complete: () => {
        setComplete(true);
        onCompleteRef.current();
      },
      screenRect: () => screen.current?.getBoundingClientRect() ?? null,
      previewRect: () => previewEl.current?.getBoundingClientRect() ?? null,
    };
    const created = new Chapter6Scene(back.current!, front.current!, hero, ui);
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
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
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
        target.closest("button, a, input, textarea, select, [role='tab'], [contenteditable='true']")
      ) {
        return;
      }

      if (view === "world" && event.key.toLowerCase() === "s") {
        event.preventDefault();
        scene.current?.skip();
        return;
      }

      if ((event.key === " " || event.key === "Enter") && line && !line.sticky) {
        event.preventDefault();
        advance();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [line, advance, view, complete, paused, cardOn]);

  const terminalStep = useMemo<InteractiveTerminalStep>(() => {
    if (phase === "off" || phase === "slash") {
      return {
        id: "ch6-slash-skills",
        mode: "slash-menu",
        targetCommand: "/skills",
        initialFilter: "/",
        hint: { en: CH6_COPY.en.hints.slash, es: CH6_COPY.es.hints.slash },
      };
    }
    if (phase === "runner") {
      return {
        id: "ch6-skill-runner",
        mode: "skill-runner",
        skillPath: ".agents/skills/rescue-card/SKILL.md",
        skillName: "rescue-card",
        batchItems: CH6_SKILL_BATCH,
        hint: { en: CH6_COPY.en.hints.runner, es: CH6_COPY.es.hints.runner },
      };
    }
    return {
      id: "ch6-prompt-foster",
      mode: "prompt",
      suggestion: { en: CH6_COPY.en.promptSuggestion, es: CH6_COPY.es.promptSuggestion },
      planTitle: { en: CH6_COPY.en.planTitle, es: CH6_COPY.es.planTitle },
      planSteps: CH6_PLAN_STEPS,
      requirePlanApproval: true,
      hint: { en: CH6_COPY.en.hints.prompt, es: CH6_COPY.es.hints.prompt },
    };
  }, [phase]);

  const handleStepComplete = useCallback((result: InteractiveStepResult) => {
    if (result.mode === "slash-menu") {
      setHistory((prev) => [
        ...prev,
        {
          id: "ch6-log-skills",
          kind: "info",
          text: { en: CH6_COPY.en.logs.skillsOpened, es: CH6_COPY.es.logs.skillsOpened },
        },
      ]);
      scene.current?.completeStep("slash");
    } else if (result.mode === "skill-runner") {
      setHistory((prev) => [
        ...prev,
        {
          id: "ch6-log-batch",
          kind: "ok",
          text: { en: CH6_COPY.en.logs.batchDone, es: CH6_COPY.es.logs.batchDone },
        },
      ]);
      scene.current?.completeStep("runner");
    } else if (result.mode === "prompt") {
      setHistory((prev) => [
        ...prev,
        { id: "ch6-log-prompt", kind: "prompt", text: result.prompt },
        {
          id: "ch6-log-done",
          kind: "ok",
          text: { en: CH6_COPY.en.logs.cardsPublished, es: CH6_COPY.es.logs.cardsPublished },
        },
      ]);
      scene.current?.completeStep("prompt");
    }
  }, []);

  const handleTermEvent = useCallback((event: InteractiveTerminalEvent) => {
    if (event.type === "skill-expanded") {
      setHistory((prev) =>
        prev.some((entry) => entry.id === "ch6-log-expanded")
          ? prev
          : [
              ...prev,
              {
                id: "ch6-log-expanded",
                kind: "dim",
                text: { en: CH6_COPY.en.logs.skillExpanded, es: CH6_COPY.es.logs.skillExpanded },
              },
            ],
      );
      scene.current?.onSkillExpanded();
    } else if (event.type === "oops") {
      scene.current?.onPromptOops();
    }
  }, []);

  const resolvedLine = useMemo(() => {
    if (!line) return null;
    // The subtitle follows the UI language at once: switching EN/ES re-renders the current line in
    // the new language (the voice clip that is already playing finishes in the language it started in).
    if (line.scriptRef) {
      const { who, id, isCh1Oops } = line.scriptRef;
      const text = (isCh1Oops ? i18n.script(uiLang).hero.oops : lookupCh6Line(who, id, uiLang)) || line.text;
      const { name, color } = speakerLabel(who, hero);
      // Dialogue keys a line by speaker + script key, so the swap keeps it on screen whole.
      const lineKey = { who: who === "hero" ? ("hero" as const) : ("aggy" as const), id };
      return { speaker: name, color, text, sticky: line.sticky, lineKey };
    }
    return { speaker: line.speaker, color: line.color, text: line.text, sticky: line.sticky };
  }, [line, uiLang, hero]);

  const terminalActive = phase === "slash" || phase === "runner" || phase === "prompt";

  return (
    <div className={`game chapter view-${view}`} onClick={advance}>
      <canvas ref={back} className={`layer-back ${view === "desk" ? "defocus" : ""}`} />
      <canvas ref={front} className="layer-front" />
      <div className={`letterbox top ${bars ? "on" : ""}`} />
      <div className={`letterbox bottom ${bars ? "on" : ""}`} />

      {captionOn && (
        <p key={`ch6-cap-${uiLang}`} className="caption">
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
            if ((line && !line.sticky) || !terminalActive) {
              advance();
              return;
            }
            event.stopPropagation();
          }}
        >
          <div className="laptop-lid">
            <div className="laptop-screen" ref={screen}>
              <InteractiveTerminal
                step={terminalStep}
                hero={hero}
                lang={uiLang}
                chapter={6}
                history={history}
                hint={terminalActive ? undefined : null}
                disabled={!terminalActive || paused || complete}
                permissionMode="auto"
                modelLabel={uiLang === "es" ? "Gemini 4 Neon · alto" : "Gemini 4 Neon · high"}
                onComplete={handleStepComplete}
                onEvent={handleTermEvent}
              />
            </div>
          </div>
          <div className="laptop-deck" />
        </div>
      )}

      {preview && <SkillsFairPreview ref={previewEl} lang={uiLang} />}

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
          chapter={6}
          hero={hero}
          kicker={copy.complete.kicker}
          title={copy.complete.title}
          subtitle={copy.complete.subtitle}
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
