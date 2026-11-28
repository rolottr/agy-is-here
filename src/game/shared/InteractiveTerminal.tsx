"use client";

import { ClipboardList } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { isChapterId } from "../chapters/types";
import { audio } from "../engine/audio";
import {
  recordPromptChoice,
  saveChoices,
  type GrillMatchPriority,
  type GrillQuizStyle,
} from "../engine/choices";
import { UI_COPY, type Lang } from "../engine/i18n";
import { notifyDeskKeystroke } from "./miaDeskBehavior";
import "./interactive-terminal.css";
import "./desk-layout.css";
import { adaptHintForMobile, tidyTouchHint, useDoubleTap, useIsTouchMobile } from "./useIsTouchMobile";
import { useHudReserve, useVisualViewport } from "./useVisualViewport";
import { AgyCliLogo, Key, RichHint, Typed } from "./terminal/AgyLogo";
import { ContextDiffWidget } from "./terminal/ContextDiffWidget";
import { GoalLoopWidget } from "./terminal/GoalLoopWidget";
import { GrillMeWidget } from "./terminal/GrillMeWidget";
import { McpInspectorWidget } from "./terminal/McpInspectorWidget";
import { ModelPickerWidget } from "./terminal/ModelPickerWidget";
import { PermissionHookWidget } from "./terminal/PermissionHookWidget";
import { PreflightUsageWidget } from "./terminal/PreflightUsageWidget";
import { SkillRunnerWidget } from "./terminal/SkillRunnerWidget";
import { SlashMenuWidget, type WidgetKeyHandle } from "./terminal/SlashMenuWidget";
import { SwarmBoardWidget } from "./terminal/SwarmBoardWidget";
import {
  resolveBiText,
  type InteractiveStepResult,
  type InteractiveTerminalProps,
  type InteractiveTerminalStep,
  type PlanStepItem,
  type TerminalPermissionMode,
  type TerminalLogEntry,
} from "./terminal/types";

export * from "./terminal/types";

/**
 * Returns true while an active `InteractiveTerminal` is mounted and handling
 * keyboard events (text input or interactive widget). Chapter-level keydown
 * handlers should bail out when this returns true so Space/Enter/Esc/digits
 * never bleed out of widgets.
 */
export function isTerminalConsumingKeys(): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(document.querySelector(".term[data-typing='true'], .term[data-widget-active='true']"));
}

function defaultHintForStep(step: InteractiveTerminalStep, lang: Lang, widgetReady = true): string {
  switch (step.mode) {
    case "command":
      return lang === "es"
        ? "Pulsa Tab para autocompletar el comando y luego Enter"
        : "Press Tab to fill the command, then Enter";
    case "prompt":
      return lang === "es"
        ? "Pulsa Tab para usar la sugerencia (o escribe tu idea) y luego Enter"
        : "Press Tab to fill a suggestion (or type your own), then Enter";
    case "slash-menu":
      return step.targetCommand
        ? lang === "es"
          ? `Escribe o usa ↑/↓ para elegir ${step.targetCommand} y pulsa Enter`
          : `Type or use ↑/↓ to pick ${step.targetCommand}, then press Enter`
        : lang === "es"
          ? "Escribe para filtrar comandos / · ↑/↓ mover · Tab completar · Enter ejecutar"
          : "Type to filter / commands · ↑/↓ move · Tab complete · Enter run";
    case "model-picker":
      return lang === "es"
        ? "Prueba ⚡ Turbo y 🧠 Profundo con ↑/↓ y ←/→, y pulsa Enter para fijar"
        : "Test-drive ⚡ Turbo & 🧠 Deep with ↑/↓ and ←/→, then press Enter to lock in";
    case "grill-me":
      return lang === "es"
        ? "Responde a /grill-me con ↑/↓ o 1-4 y pulsa Enter"
        : "Answer /grill-me with ↑/↓ or 1-4, then press Enter";
    case "permission-hook":
      // Until the target mode is on, the one instruction (the widget's note says the same): get
      // to that mode. ALLOW stays locked until then.
      if (!widgetReady && step.targetMode) {
        return lang === "es"
          ? `Pulsa Shift + Tab hasta activar el modo ${step.targetMode} · Luego revisa hooks.json y confirma con Enter`
          : `Press Shift + Tab until ${step.targetMode} mode is on · Then inspect hooks.json and press Enter`;
      }
      return lang === "es"
        ? "Revisa hooks.json y confirma con Enter"
        : "Inspect hooks.json and press Enter";
    case "mcp-inspector": {
      const server = step.serverName ?? "valencia-vet-mcp";
      return lang === "es"
        ? `Conecta ${server} y ejecuta las herramientas con Enter`
        : `Connect ${server} and run the tools with Enter`;
    }
    case "skill-runner": {
      const n = step.batchItems?.length ?? 3;
      return lang === "es"
        ? `Pulsa Space para leer SKILL.md y Enter para generar las ${n} fichas`
        : `Press Space to inspect SKILL.md and Enter to run the ${n}-item batch`;
    }
    case "context-diff":
      return lang === "es"
        ? "Escribe un /btw (o pulsa Enter), resume con /compact y aprueba el /diff con Enter"
        : "Ask a /btw side question, summarize with /compact, and approve /diff with Enter";
    case "goal-loop": {
      const total = step.checks?.length ?? 6;
      return lang === "es"
        ? `Pulsa Enter para lanzar /goal hasta ${total}/${total} OK y activar /schedule`
        : `Press Enter to run /goal until ${total}/${total} PASS and enable /schedule`;
    }
    case "swarm-board": {
      const count = step.members?.length ?? 6;
      return lang === "es"
        ? `Pulsa Enter para lanzar /swarm y ver a los ${count} agentes colaborar`
        : `Press Enter to launch /swarm and watch all ${count} agents collaborate`;
    }
    case "preflight-usage":
      return lang === "es"
        ? "Revisa /usage y pulsa Enter para ejecutar la comprobación agy -p"
        : "Check /usage and press Enter to run the headless agy -p pre-flight";
  }
}

/**
 * Appends typed characters to the input. Right after a suggestion was filled in,
 * a separating space is inserted so "…Paws build." + "Add" doesn't glue into "build.Add".
 */
export function appendTyped(prev: string, added: string, filled: string | null): string {
  if (filled !== null && prev === filled && prev && !/\s$/.test(prev) && /^[^\s.,;:!?)\]}]/.test(added)) {
    return `${prev} ${added}`;
  }
  return prev + added;
}

/** Hint shown once the step has moved past text entry, so "Press Tab to fill…" never lingers. */
function phaseHint(
  phase: "none" | "thinking" | "review" | "building" | "done",
  completed: boolean,
  lang: Lang,
  isMobile: boolean,
): string | null {
  const es = lang === "es";
  if (completed) {
    if (isMobile) return es ? "✓ ¡Hecho! Toca en cualquier sitio para seguir" : "✓ Done! Tap anywhere to continue";
    return es ? "✓ ¡Hecho! Pulsa Enter para continuar" : "✓ Done! Press Enter to continue";
  }
  switch (phase) {
    case "thinking":
      return es ? "Agy está preparando el plan…" : "Agy is drafting the plan…";
    case "review":
      if (isMobile) return es ? "Revisa los pasos y toca Aprobar para construir" : "Review the steps, then tap Approve to build";
      return es
        ? "Revisa los pasos y pulsa Enter para aprobar y construir"
        : "Review the steps, then press Enter to approve and build";
    case "building":
    case "done":
      return es ? "Agy está construyendo: mira cómo se completa cada paso" : "Agy is building: watch each step tick off";
    default:
      return null;
  }
}

export function isDialogOverlayOpen(): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(document.querySelector('[role="dialog"], [aria-modal="true"], .complete'));
}

/** Controls that are "the thing to press now": widgets mark theirs, or it is the glowing action. */
const NEXT_CONTROL_SELECTOR =
  "[data-term-next], .iterm-lock-btn.ready, .iterm-decision-btn.active:not([data-term-hold] *)";

function findNextControl(root: HTMLElement): HTMLElement | null {
  const all = root.querySelectorAll<HTMLElement>(NEXT_CONTROL_SELECTOR);
  return all.length > 0 ? all[all.length - 1] : null;
}

export function InteractiveTerminal(props: InteractiveTerminalProps) {
  const [liveMode, setLiveMode] = useState<TerminalPermissionMode | null>(null);
  const [liveModel, setLiveModel] = useState<string | null>(null);
  /** Steps finished in this terminal, and the last one (still mounted, shown as done). */
  const [done, setDone] = useState<{ ids: string[]; last: InteractiveTerminalStep | null }>({ ids: [], last: null });

  const effectiveMode = liveMode ?? props.permissionMode ?? "auto";
  const effectiveModel = liveModel ?? props.modelLabel ?? "Gemini 4 Neon · high";

  // Between two steps some chapters hand back an earlier, already finished step while the
  // terminal is idle (e.g. the slash menu again after /mcp). Keep showing the step that was just
  // finished, in its done state, instead of a fresh copy of the old one that looks like it waits.
  const step =
    props.disabled && done.last && done.ids.includes(props.step.id) && props.step.id !== done.last.id
      ? done.last
      : props.step;
  const { onComplete } = props;
  const handleComplete = (result: InteractiveStepResult) => {
    setDone((prev) => ({ ids: prev.ids.includes(step.id) ? prev.ids : [...prev.ids, step.id], last: step }));
    onComplete(result);
  };

  return (
    <InteractiveTerminalSession
      key={step.id}
      {...props}
      step={step}
      onComplete={handleComplete}
      effectiveMode={effectiveMode}
      effectiveModel={effectiveModel}
      onUpdateMode={setLiveMode}
      onUpdateModel={setLiveModel}
    />
  );
}

interface SessionProps extends InteractiveTerminalProps {
  effectiveMode: TerminalPermissionMode;
  effectiveModel: string;
  onUpdateMode: (m: TerminalPermissionMode) => void;
  onUpdateModel: (label: string) => void;
}

function InteractiveTerminalSession({
  step,
  hero,
  lang,
  chapter,
  history = [],
  hint,
  doneHint,
  showBanner = true,
  sandbox = false,
  disabled = false,
  effectiveMode,
  effectiveModel,
  onUpdateMode,
  onUpdateModel,
  onComplete,
  onEvent,
}: SessionProps) {
  const copy = UI_COPY[lang];
  const t = copy.terminal;
  const folder = copy.folderName;

  const capture = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const bodyContent = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const widgetRef = useRef<WidgetKeyHandle>(null);
  const stepEnteredAt = useRef(0);
  const autoTypeTimer = useRef<number | null>(null);
  const buildTimer = useRef<number | null>(null);
  const finishTimer = useRef<number | null>(null);
  const abortCheck = useRef<AbortController | null>(null);
  const completedRef = useRef(false);
  /** Set the moment a command / prompt is accepted, and when the build starts (re-entry guards). */
  const acceptedRef = useRef(false);
  const buildStartedRef = useRef(false);
  const disabledRef = useRef(disabled);
  const onCompleteRef = useRef(onComplete);
  const onEventRef = useRef(onEvent);
  const isMobile = useIsTouchMobile();
  const isMobileRef = useRef(isMobile);
  /** The suggestion text last filled in by Tab / Fill / double-tap (cleared once the player types). */
  const filledRef = useRef<string | null>(null);
  /** The command last filled in: typing over it starts the line again instead of doubling it. */
  const commandFillRef = useRef<string | null>(null);
  /** When the "Double-tap" badge was last tapped (a second tap right after fills the suggestion). */
  const badgeTapAt = useRef(0);
  /** Ignore scroll events caused by our own auto-scroll when deciding whether the player scrolled away. */
  const autoScrollUntil = useRef(0);
  /** Where the smooth scroll now running is heading. */
  const smoothTarget = useRef<number | null>(null);
  const settleTimer = useRef<number | null>(null);
  /** Last time the player scrolled the log themselves (touch or wheel). */
  const userScrollAt = useRef(-Infinity);
  const [widgetReady, setWidgetReady] = useState(true);
  /** When a tap on the prompt box last opened the keyboard (so the double-tap it starts keeps it open). */
  const boxFocusAt = useRef(0);
  const termBar = useRef<HTMLDivElement>(null);
  useVisualViewport();
  useHudReserve(termBar);

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  useEffect(() => {
    isMobileRef.current = isMobile;
  }, [isMobile]);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  const [completed, setCompleted] = useState(false);
  /** The slash command the player picked: the menu collapses to this one line once done. */
  const [doneCommand, setDoneCommand] = useState<string | null>(null);
  /**
   * How many history entries there were when the step finished. The chapter then logs the prompt
   * (or command) and its result: those entries render after this step's own lines (the prompt, the
   * plan), and the prompt is not repeated.
   */
  const [historyAtDone, setHistoryAtDone] = useState<number | null>(null);
  const historyLenRef = useRef(history.length);
  useEffect(() => {
    historyLenRef.current = history.length;
  }, [history.length]);

  const finishOnce = (result: InteractiveStepResult) => {
    if (completedRef.current) return;
    completedRef.current = true;
    setCompleted(true);
    setHistoryAtDone(historyLenRef.current);
    if (result.mode === "slash-menu") setDoneCommand(result.command);
    if (result.mode === "prompt" && isChapterId(chapter)) {
      recordPromptChoice(chapter, result.prompt);
    } else if (result.mode === "model-picker") {
      saveChoices({ model: result.model, effort: result.effort });
    } else if (result.mode === "grill-me") {
      const style = result.answers["quiz-style"];
      const priority = result.answers["match-priority"];
      saveChoices({
        ...(style === "quick-cards" || style === "sliders" || style === "chat-wizard"
          ? { quizStyle: style as GrillQuizStyle }
          : {}),
        ...(priority === "why-match" || priority === "vet-ready" || priority === "meet-now"
          ? { matchPriority: priority as GrillMatchPriority }
          : {}),
      });
    }
    onCompleteRef.current(result);
  };

  const [slashActiveId, setSlashActiveId] = useState<string | undefined>(undefined);

  const isTextStep = step.mode === "command" || step.mode === "prompt" || step.mode === "slash-menu";
  const isZshShell = step.mode === "command" && step.promptStyle === "zsh";
  const activeSuggestion =
    step.mode === "command" || step.mode === "prompt"
      ? resolveBiText(step.suggestion, lang)
      : step.mode === "slash-menu"
        ? (step.targetCommand ?? "")
        : "";
  const activeSuggestionRef = useRef(activeSuggestion);
  useEffect(() => {
    activeSuggestionRef.current = activeSuggestion;
  }, [activeSuggestion]);

  const [text, setText] = useState(() =>
    step.mode === "slash-menu" ? (step.initialFilter ?? "/") : "",
  );
  const [misses, setMisses] = useState<{ cmd: string; reason?: string }[]>([]);
  const [submittedText, setSubmittedText] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [autoTyping, setAutoTyping] = useState(false);
  const [autoCorrected, setAutoCorrected] = useState(false);
  /** The prompt text that was just turned down: until it is edited, Fill (not Enter) glows. */
  const [rejectedText, setRejectedText] = useState<string | null>(null);
  const [planPhase, setPlanPhase] = useState<"none" | "thinking" | "review" | "building" | "done">("none");
  const [builtCount, setBuiltCount] = useState(0);

  const typingActive =
    !disabled &&
    isTextStep &&
    planPhase === "none" &&
    !checking &&
    !autoTyping &&
    !autoCorrected;

  const blockGlobalHotkeys =
    !disabled &&
    (typingActive || checking || autoTyping || autoCorrected || planPhase !== "none");

  useEffect(() => {
    stepEnteredAt.current = performance.now();
    if (!disabled && !completed) {
      if (!isMobile) {
        capture.current?.focus({ preventScroll: true });
      }
    } else if (document.activeElement === capture.current) {
      capture.current?.blur();
    }
  }, [disabled, completed, isMobile]);

  useEffect(() => {
    if (isMobile && !typingActive && document.activeElement === capture.current) {
      capture.current?.blur();
    }
  }, [isMobile, typingActive]);

  /**
   * Scrolls the log to what the player needs next: the newest output, or, when a widget
   * marks its controls with `data-term-anchor` and they would be cut off at the bottom,
   * the top of those controls (e.g. the /model test-drive row or the permission modes).
   */
  const scrollToFocus = (behavior: ScrollBehavior) => {
    const el = body.current;
    if (!el) return;
    const maxTop = Math.max(0, el.scrollHeight - el.clientHeight);
    let target = maxTop;
    const elRect = el.getBoundingClientRect();
    const elTop = elRect.top;
    // While the laptop opens it is scaled: measure in the log's own (unscaled) pixels.
    const scale = el.offsetHeight > 0 && elRect.height > 0 ? elRect.height / el.offsetHeight : 1;
    const anchor = el.querySelector<HTMLElement>("[data-term-anchor]");
    if (anchor) {
      const anchorTop = (anchor.getBoundingClientRect().top - elTop) / scale + el.scrollTop;
      if (anchorTop < maxTop) target = Math.max(0, anchorTop - 8);
    }
    // The control the step needs now (Lock In, Continue, ALLOW…) is never left half under the
    // hint row: it wins over the anchor's top when both don't fit.
    const next = completedRef.current ? null : findNextControl(el);
    if (next) {
      const rect = next.getBoundingClientRect();
      const nextTop = (rect.top - elTop) / scale + el.scrollTop;
      const nextBottom = (rect.bottom - elTop) / scale + el.scrollTop;
      if (nextBottom + 8 > target + el.clientHeight) target = Math.min(maxTop, nextBottom + 8 - el.clientHeight);
      if (nextTop - 8 < target) target = Math.max(0, nextTop - 8);
    }
    if (Math.abs(el.scrollTop - target) < 2) return;
    // Re-issuing the same smooth scroll while it runs restarts it, and WebKit then often stops
    // short of the target: let a running scroll to this target finish.
    const now = performance.now();
    if (behavior === "smooth" && smoothTarget.current === target && now < autoScrollUntil.current) return;
    smoothTarget.current = behavior === "smooth" ? target : null;
    autoScrollUntil.current = now + (behavior === "smooth" ? 700 : 120);
    el.scrollTo({ top: target, behavior });
    if (behavior === "smooth") {
      // If the smooth scroll was cut short, finish the job once it has had its time.
      if (settleTimer.current !== null) window.clearTimeout(settleTimer.current);
      settleTimer.current = window.setTimeout(() => {
        settleTimer.current = null;
        if (stickToBottomRef.current) scrollToFocusRef.current("auto");
      }, 760);
    }
  };
  const scrollToFocusRef = useRef(scrollToFocus);
  useEffect(() => {
    scrollToFocusRef.current = scrollToFocus;
  });

  useEffect(() => {
    stickToBottomRef.current = true;
    scrollToFocusRef.current("smooth");
  }, [history.length, misses.length, submittedText, planPhase, builtCount, checking, step.mode, completed]);

  useEffect(() => {
    const scrollEl = body.current;
    const contentEl = bodyContent.current;
    if (!scrollEl || !contentEl) return;
    let rafId: number | null = null;
    const scheduleScroll = (behavior: ScrollBehavior) => {
      if (!stickToBottomRef.current) return;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        if (stickToBottomRef.current) scrollToFocusRef.current(behavior);
      });
    };
    const onContent = () => scheduleScroll("smooth");
    // A new control to press (a button turning "ready" or "active") is brought into view even
    // if the player had scrolled the log.
    let lastNext: HTMLElement | null = null;
    const onMutations = () => {
      const next = completedRef.current ? null : findNextControl(scrollEl);
      if (next !== lastNext) {
        lastNext = next;
        if (next) {
          const view = scrollEl.getBoundingClientRect();
          const rect = next.getBoundingClientRect();
          if (rect.bottom > view.bottom || rect.top < view.top) stickToBottomRef.current = true;
        }
      }
      onContent();
    };
    // The log itself resized (rotation, on-screen keyboard, layout change): bring the
    // active widget or newest output back into view even if the player had scrolled.
    let lastHeight = scrollEl.clientHeight;
    let lastWidth = scrollEl.clientWidth;
    const onViewport = () => {
      if (scrollEl.clientHeight === lastHeight && scrollEl.clientWidth === lastWidth) return;
      lastHeight = scrollEl.clientHeight;
      lastWidth = scrollEl.clientWidth;
      stickToBottomRef.current = true;
      scheduleScroll("auto");
    };
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(onContent) : null;
    ro?.observe(contentEl);
    const viewportRo = typeof ResizeObserver !== "undefined" ? new ResizeObserver(onViewport) : null;
    viewportRo?.observe(scrollEl);
    const mo = new MutationObserver(onMutations);
    mo.observe(contentEl, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "data-term-next"] });
    // The laptop opens (and the desk view settles) with transforms no ResizeObserver sees: once
    // such an animation around the log ends, bring the active widget into view again.
    const onSettled = (event: Event) => {
      if (event.target instanceof Node && event.target !== scrollEl && event.target.contains(scrollEl)) {
        scheduleScroll("auto");
      }
    };
    document.addEventListener("animationend", onSettled, true);
    document.addEventListener("transitionend", onSettled, true);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      viewportRo?.disconnect();
      mo.disconnect();
      document.removeEventListener("animationend", onSettled, true);
      document.removeEventListener("transitionend", onSettled, true);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (autoTypeTimer.current !== null) window.clearInterval(autoTypeTimer.current);
      if (buildTimer.current !== null) window.clearInterval(buildTimer.current);
      if (finishTimer.current !== null) window.clearTimeout(finishTimer.current);
      if (settleTimer.current !== null) window.clearTimeout(settleTimer.current);
      abortCheck.current?.abort();
    };
  }, []);

  const runPlanAndBuild = (
    acceptedValue: string,
    modeKind: "command" | "prompt",
    planSteps: PlanStepItem[],
    requireApproval: boolean,
  ) => {
    setSubmittedText(acceptedValue);
    setText("");
    setPlanPhase("thinking");
    finishTimer.current = window.setTimeout(() => {
      if (requireApproval) {
        setPlanPhase("review");
        stepEnteredAt.current = performance.now();
        audio.sfx.pop();
      } else {
        startBuilding(acceptedValue, modeKind, planSteps);
      }
    }, 650);
  };

  const startBuilding = (
    acceptedValue: string,
    modeKind: "command" | "prompt",
    planSteps: PlanStepItem[],
  ) => {
    if (buildStartedRef.current) return;
    buildStartedRef.current = true;
    setPlanPhase("building");
    setBuiltCount(0);
    audio.sfx.enter();
    let count = 0;
    buildTimer.current = window.setInterval(() => {
      if (disabledRef.current) return;
      count += 1;
      setBuiltCount(count);
      audio.sfx.pop();
      if (count >= planSteps.length) {
        if (buildTimer.current !== null) {
          window.clearInterval(buildTimer.current);
          buildTimer.current = null;
        }
        setPlanPhase("done");
        audio.sfx.chime();
        const builtFiles = planSteps.map((s) => s.file);
        const scheduleFinish = () => {
          finishTimer.current = window.setTimeout(() => {
            if (disabledRef.current) {
              scheduleFinish();
              return;
            }
            if (modeKind === "command") {
              finishOnce({ mode: "command", command: acceptedValue, builtFiles });
            } else {
              finishOnce({ mode: "prompt", prompt: acceptedValue, builtFiles });
            }
          }, 550);
        };
        scheduleFinish();
      }
    }, 560);
  };

  const acceptCommandOrPrompt = (value: string) => {
    // Two Enters / an Enter tap plus a double-tap land before React re-renders: accept only once.
    if (completedRef.current || acceptedRef.current) return;
    if (step.mode !== "command" && step.mode !== "prompt") return;
    acceptedRef.current = true;
    audio.sfx.enter();
    setAutoCorrected(false);
    setAutoTyping(false);

    if (step.planSteps && step.planSteps.length > 0) {
      runPlanAndBuild(value, step.mode, step.planSteps, step.requirePlanApproval ?? true);
      return;
    }

    setSubmittedText(value);
    setText("");
    if (step.mode === "command") {
      finishOnce({ mode: "command", command: value });
    } else {
      finishOnce({ mode: "prompt", prompt: value });
    }
  };

  const startAutoTypeFix = (correctText: string) => {
    if (autoTypeTimer.current !== null) window.clearInterval(autoTypeTimer.current);
    setText("");
    setAutoTyping(true);
    setAutoCorrected(false);
    let idx = 0;
    autoTypeTimer.current = window.setInterval(() => {
      if (disabledRef.current) return;
      idx += 1;
      setText(correctText.slice(0, idx));
      if (idx % 2 === 1) audio.sfx.key();
      if (idx >= correctText.length) {
        if (autoTypeTimer.current !== null) {
          window.clearInterval(autoTypeTimer.current);
          autoTypeTimer.current = null;
        }
        setAutoTyping(false);
        setAutoCorrected(true);
        audio.sfx.pop();
        if (!isMobileRef.current) {
          capture.current?.focus({ preventScroll: true });
        }
      }
    }, 24);
  };

  const submitCommand = async (rawValue: string) => {
    if (step.mode !== "command" || checking || autoTyping) return;
    const cmd = rawValue.trim();
    if (!cmd) {
      audio.sfx.deny();
      return;
    }

    if (autoCorrected) {
      acceptCommandOrPrompt(cmd);
      return;
    }

    if (step.expectedCommands && step.expectedCommands.length > 0) {
      const normalized = cmd.toLowerCase();
      const matched = step.expectedCommands.some((exp) => exp.trim().toLowerCase() === normalized);
      if (!matched) {
        // On zsh shell steps (e.g. `agy --sandbox`), keep strict zsh command check
        if (isZshShell) {
          audio.sfx.deny();
          setMisses((prev) => [...prev.slice(-1), { cmd }]);
          setText("");
          return;
        }

        // On non-zsh `agy` command steps (e.g. `/learn`), verify semantic equivalence via Gemini fast model
        setChecking(true);
        abortCheck.current?.abort();
        const controller = new AbortController();
        abortCheck.current = controller;
        const timeoutId = window.setTimeout(() => controller.abort("timeout"), 5000);
        let valid = false;
        let reason: string | undefined;
        try {
          const res = await fetch("/api/validate-prompt", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              prompt: cmd,
              stage: "command",
              chapter,
              stepHint: resolveBiText(step.hint ?? step.suggestion, lang),
              expectedCommands: step.expectedCommands,
              lang,
            }),
            signal: controller.signal,
          });
          if (res.ok) {
            const data = (await res.json()) as { valid?: boolean; reason?: string };
            valid = Boolean(data.valid);
            reason = typeof data.reason === "string" && data.reason.trim() ? data.reason.trim() : undefined;
          } else if (res.status === 429 || res.status >= 500) {
            valid = true;
          }
        } catch {
          if (controller.signal.aborted && controller.signal.reason !== "timeout") return;
          valid = true;
        } finally {
          window.clearTimeout(timeoutId);
          if (!controller.signal.aborted || controller.signal.reason === "timeout") {
            setChecking(false);
          }
        }

        if (controller.signal.aborted && controller.signal.reason !== "timeout") return;

        if (!valid) {
          audio.sfx.deny();
          setMisses((prev) => [...prev.slice(-1), { cmd, reason }]);
          startAutoTypeFix(activeSuggestionRef.current);
          return;
        }
      }
    }
    acceptCommandOrPrompt(cmd);
  };

  const submitPrompt = async (rawValue: string) => {
    if (step.mode !== "prompt" || checking || autoTyping) return;
    const idea = rawValue.trim();
    if (idea.length < 2) {
      audio.sfx.deny();
      return;
    }

    const matchesEitherLangSuggestion =
      idea === activeSuggestion ||
      idea === resolveBiText(step.suggestion, "en") ||
      idea === resolveBiText(step.suggestion, "es");
    if (autoCorrected || matchesEitherLangSuggestion || step.skipValidation) {
      acceptCommandOrPrompt(idea);
      return;
    }

    if (step.validateLocally) {
      if (step.validateLocally(idea)) {
        acceptCommandOrPrompt(idea);
      } else {
        rejectPrompt(idea);
      }
      return;
    }

    setChecking(true);
    abortCheck.current?.abort();
    const controller = new AbortController();
    abortCheck.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort("timeout"), 6000);
    let valid = true;
    let reason: string | undefined;
    try {
      const res = await fetch("/api/validate-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: idea,
          stage: step.stage ?? "prompt",
          chapter,
          stepHint: resolveBiText(step.hint ?? step.suggestion, lang),
          lang,
        }),
        signal: controller.signal,
      });
      if (res.ok) {
        const data = (await res.json()) as { valid?: boolean; reason?: string };
        valid = Boolean(data.valid);
        reason = typeof data.reason === "string" && data.reason.trim() ? data.reason.trim() : undefined;
      }
    } catch {
      if (controller.signal.aborted && controller.signal.reason !== "timeout") return;
      valid = true;
    } finally {
      window.clearTimeout(timeoutId);
      if (!controller.signal.aborted || controller.signal.reason === "timeout") {
        setChecking(false);
      }
    }

    if (controller.signal.aborted && controller.signal.reason !== "timeout") return;

    if (valid) {
      acceptCommandOrPrompt(idea);
    } else {
      rejectPrompt(idea, reason);
    }
  };

  /**
   * An off-topic prompt: say why in the log and keep the player's words in the box to edit
   * (Tab / double-tap still puts the suggestion in).
   */
  const rejectPrompt = (idea: string, reason?: string) => {
    audio.sfx.deny();
    onEventRef.current?.({ type: "oops", prompt: idea });
    const es = lang === "es";
    const why = reason ?? (es ? "Eso no va sobre la app Huellas." : "That's not about the Paws app.");
    const next = isMobileRef.current
      ? es
        ? "Haz doble toque para usar la sugerencia."
        : "Double-tap for the suggested prompt."
      : es
        ? "Pulsa Tab para usar la sugerencia."
        : "Press Tab for the suggested prompt.";
    setMisses((prev) => [...prev.slice(-1), { cmd: idea, reason: `✗ ${why} ${next}` }]);
    setText(idea);
    setRejectedText(idea);
  };

  const fillSuggestion = (value: string) => {
    setText(value);
    filledRef.current = step.mode === "prompt" ? value : null;
    commandFillRef.current = step.mode === "command" ? value : null;
    audio.sfx.pop();
  };

  /**
   * The state update for typing `added`: right after a command was filled in, the player typing it
   * themselves starts the line again ("/goal", not "/goal/goal"); a filled prompt is extended.
   */
  const typedOnto = (added: string) => {
    const filledCommand = commandFillRef.current;
    const filledPrompt = filledRef.current;
    commandFillRef.current = null;
    filledRef.current = null;
    return (prev: string): string =>
      filledCommand !== null && prev === filledCommand ? added : appendTyped(prev, added, filledPrompt);
  };

  const handleKey = (key: string, shift: boolean, repeat = false): boolean => {
    if (disabled || completedRef.current) return false;
    notifyDeskKeystroke();
    // 0 until this step's mount effect ran: a key that lands in between belongs to the step before.
    const enterArmed = !repeat && stepEnteredAt.current > 0 && performance.now() - stepEnteredAt.current > 360;

    if (checking || autoTyping) return key === "Tab" || key === "Enter";

    if (planPhase === "thinking" || planPhase === "building" || planPhase === "done") {
      return key === "Tab" || key === "Enter";
    }

    if (planPhase === "review" && (step.mode === "command" || step.mode === "prompt") && step.planSteps) {
      if (key === "Enter" && enterArmed) {
        startBuilding(submittedText ?? activeSuggestion, step.mode, step.planSteps);
        return true;
      }
      return key === "Tab";
    }

    if (step.mode === "command") {
      if (autoCorrected) {
        if (key === "Enter" && !repeat) void submitCommand(text);
        return true;
      }
      if (key === "Tab" || (key === "ArrowRight" && activeSuggestion.startsWith(text))) {
        fillSuggestion(activeSuggestion);
        return true;
      }
      if (key === "Enter" && !repeat) {
        void submitCommand(text);
        return true;
      }
      return false;
    }

    if (step.mode === "prompt") {
      if (autoCorrected) {
        if (key === "Enter" && !repeat) void submitPrompt(text);
        return true;
      }
      if (key === "Tab" && !shift) {
        fillSuggestion(activeSuggestion);
        return true;
      }
      if (key === "Enter" && !repeat) {
        void submitPrompt(text);
        return true;
      }
      return key === "Tab";
    }

    if (step.mode === "slash-menu") {
      if (key === "Enter" && !enterArmed) return true;
      return widgetRef.current?.onKey(key, shift, repeat) ?? false;
    }

    // Specialized interactive widget modes
    if (key === "Enter" && !enterArmed) return true;
    return widgetRef.current?.onKey(key, shift, repeat) ?? false;
  };

  const onPageKey = useEffectEvent((event: KeyboardEvent) => {
    if (
      disabled ||
      completedRef.current ||
      event.defaultPrevented ||
      event.target === capture.current ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey
    ) {
      return;
    }
    if (isDialogOverlayOpen()) return;
    const target = event.target as HTMLElement | null;
    if (
      target &&
      target !== document.body &&
      !target.classList.contains("term-capture") &&
      target.closest("button, a, input, textarea, select, [contenteditable='true'], .hud-bar, [role='dialog']")
    ) {
      return;
    }
    capture.current?.focus({ preventScroll: true });
    if (typingActive && event.key.length === 1) {
      // Allow SlashMenuWidget 1-9 quick-select when input is empty or "/"
      if (step.mode === "slash-menu" && /^[1-9]$/.test(event.key) && (!text.trim() || text.trim() === "/")) {
        if (handleKey(event.key, event.shiftKey, event.repeat)) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
      }
      setText(typedOnto(event.key));
      notifyDeskKeystroke();
      audio.sfx.key();
      event.preventDefault();
      event.stopPropagation();
    } else if (typingActive && event.key === "Backspace") {
      setText((prev) => prev.slice(0, -1));
      event.preventDefault();
      event.stopPropagation();
    } else if (handleKey(event.key, event.shiftKey, event.repeat)) {
      event.preventDefault();
      event.stopPropagation();
    }
  });

  const onPointerRestore = useEffectEvent((event: PointerEvent) => {
    if (disabled || completedRef.current || isDialogOverlayOpen()) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, a, input, textarea, select, .hud-bar, [role='dialog']")) return;
    if (event.pointerType === "mouse") {
      capture.current?.focus({ preventScroll: true });
    }
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => onPageKey(event);
    const onPointerUp = (event: PointerEvent) => onPointerRestore(event);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, []);

  const handleTermDoubleTap = () => {
    if (disabled || completedRef.current || checking || autoTyping || isDialogOverlayOpen()) return;
    const armed = stepEnteredAt.current > 0 && performance.now() - stepEnteredAt.current >= 360;
    // A tap on the prompt box opens the keyboard; when that tap was the first of this double-tap,
    // keep it open (closing it again would flash it) and just fill the suggestion.
    if (isMobile && document.activeElement === capture.current && performance.now() - boxFocusAt.current > 700) {
      capture.current?.blur();
    }
    if (planPhase === "review" && (step.mode === "command" || step.mode === "prompt") && step.planSteps) {
      if (!armed) return;
      startBuilding(submittedText ?? activeSuggestion, step.mode, step.planSteps);
      return;
    }
    if (planPhase !== "none") return;
    if (step.mode === "command") {
      notifyDeskKeystroke();
      const readyToSubmit =
        autoCorrected ||
        text.trim() === activeSuggestion.trim() ||
        (!isZshShell && text.trim().length >= 2);
      if (readyToSubmit) {
        if (!armed) return;
        void submitCommand(text);
      } else {
        fillSuggestion(activeSuggestion);
      }
      return;
    }
    if (step.mode === "prompt") {
      notifyDeskKeystroke();
      if (rejectedText !== null && text === rejectedText) {
        fillSuggestion(activeSuggestion);
      } else if (autoCorrected || text.trim() === activeSuggestion.trim() || text.trim().length >= 2) {
        if (!armed) return;
        void submitPrompt(text);
      } else {
        fillSuggestion(activeSuggestion);
      }
      return;
    }
    if (step.mode === "slash-menu") {
      notifyDeskKeystroke();
      const targetCmd = step.targetCommand ?? activeSuggestion;
      const targetFilled = targetCmd
        ? text.trim().toLowerCase() === targetCmd.toLowerCase()
        : text.trim().length > 1;
      if (targetFilled) {
        if (!armed) return;
        widgetRef.current?.onPrimary?.();
      } else if (targetCmd) {
        setText(targetCmd);
        audio.sfx.pop();
      }
      return;
    }
    if (step.mode === "permission-hook") {
      notifyDeskKeystroke();
      widgetRef.current?.onPrimary?.();
    }
  };

  /** Touch: a tap on the prompt (box or shell line) is "I want to type": focus the field so the keyboard opens. */
  const focusForTyping = (event: React.MouseEvent<HTMLElement>) => {
    if (!isMobile || !typingActive || isDialogOverlayOpen()) return;
    if ((event.target as HTMLElement | null)?.closest("button, [role='button']")) return;
    if (document.activeElement !== capture.current) {
      boxFocusAt.current = performance.now();
      capture.current?.focus({ preventScroll: true });
    }
  };

  /**
   * The "Double-tap" badge in the shell line and the prompt box. On touch one tap on it is "I want to
   * type": it opens the keyboard (as a tap anywhere else on the line does); a second tap right after
   * fills the suggestion, as its label says. With a mouse (the "Tab" badge) a click fills.
   */
  const tapFillBadge = (fill: () => void) => {
    if (!isMobile) {
      fill();
      return;
    }
    const now = performance.now();
    if (now - badgeTapAt.current < 450) {
      badgeTapAt.current = 0;
      fill();
      return;
    }
    badgeTapAt.current = now;
    if (typingActive && document.activeElement !== capture.current) {
      boxFocusAt.current = now;
      capture.current?.focus({ preventScroll: true });
    }
  };

  const termDoubleTap = useDoubleTap(handleTermDoubleTap, {
    isEnabled: () => !disabled && !completedRef.current && !checking && !autoTyping && !isDialogOverlayOpen(),
  });

  const heroHandle = hero === "alex" ? "nick" : hero;
  const ps1 = (
    <span className="ps1">
      {heroHandle}@valencia <b>{folder}</b> %
    </span>
  );

  const renderHistoryEntry = (entry: TerminalLogEntry, idx: number) => {
    const content = resolveBiText(entry.text, lang);
    if (entry.kind === "prompt") {
      return (
        <p key={entry.id ?? idx} className="you">
          <span>›</span> {content}
        </p>
      );
    }
    if (entry.kind === "cmd") {
      return (
        <p key={entry.id ?? idx} className="iterm-log-row">
          {entry.prefix ? <span className="ps1">{entry.prefix}</span> : ps1} {content}
        </p>
      );
    }
    return (
      <p key={entry.id ?? idx} className={`iterm-log-row ${entry.kind ?? ""}`}>
        {content}
      </p>
    );
  };

  // Once a typed step is done, what the chapter logs for it goes after the step's own lines (the
  // prompt, then the plan, then the result), and the prompt or command it echoes is not repeated.
  const echoedText =
    (step.mode === "command" || step.mode === "prompt") && submittedText
      ? submittedText
      : step.mode === "slash-menu"
        ? doneCommand
        : null;
  const splitAt =
    completed && echoedText && historyAtDone !== null ? Math.min(historyAtDone, history.length) : history.length;
  const historyBefore = history.slice(0, splitAt);
  const historyAfter: { entry: TerminalLogEntry; idx: number }[] = [];
  // A zsh line keeps the chapter's own copy (with its shell prompt) in place of the live one.
  let echoMatched = false;
  history.slice(splitAt).forEach((entry, i) => {
    if (
      !echoMatched &&
      echoedText &&
      (entry.kind === "prompt" || entry.kind === "cmd") &&
      resolveBiText(entry.text, lang).trim().toLowerCase() === echoedText.trim().toLowerCase()
    ) {
      echoMatched = true;
      if (!isZshShell) return;
    }
    historyAfter.push({ entry, idx: splitAt + i });
  });
  const showSubmitted = !!submittedText && !(isZshShell && echoMatched);

  const displayedModel =
    lang === "es"
      ? effectiveModel
          .replace(/·\s*high$/i, "· alto")
          .replace(/·\s*medium$/i, "· medio")
          .replace(/·\s*low$/i, "· bajo")
      : effectiveModel;

  const stepPhaseHint =
    completed && doneHint ? resolveBiText(doneHint, lang) : phaseHint(planPhase, completed, lang, isMobile);
  // Once the step is done the hint row says so (and how to go on) even where the chapter hides
  // its hint: a finished widget must not look like it still waits for input.
  const rawHintText =
    hint === null
      ? completed
        ? stepPhaseHint
        : null
      : (stepPhaseHint ?? resolveBiText(step.hint ?? hint, lang)) || defaultHintForStep(step, lang, widgetReady);
  // Touch, Chapter 3 on: the double-tap has been taught. The typing steps' "double-tap to fill,
  // then tap Enter" goes (Agy's line says what to type, the keys are right there), as does the
  // permission step's "switch to auto mode" while the widget's own note says it; the other hints
  // lose their double-tap asides, and the 👆👆 mark in the title bar is the reminder left.
  const touchVeteran = isMobile && chapter >= 3;
  const isTypingStep = step.mode === "command" || step.mode === "prompt";
  const touchHint = rawHintText && isMobile ? tidyTouchHint(adaptHintForMobile(rawHintText, lang), lang, !touchVeteran) : null;
  const hintText = rawHintText
    ? isMobile
      ? touchVeteran && !completed && ((isTypingStep && planPhase === "none") || (step.mode === "permission-hook" && !widgetReady))
        ? null
        : touchHint
      : rawHintText
    : null;
  const resolvedAutoTypingHint = isMobile ? tidyTouchHint(adaptHintForMobile(t.autoTypingHint, lang), lang, !touchVeteran) : t.autoTypingHint;
  // The row's keys: they stay (disabled while a prompt is checked) when the hint text above goes.
  const typingKeys = isTypingStep && planPhase === "none" && !completed;
  const showHintRow = Boolean(hintText) || (Boolean(rawHintText) && touchVeteran && (typingKeys || !isTypingStep));

  const promptRejected = rejectedText !== null && text === rejectedText;
  const tabGlowActive =
    (step.mode === "command" || step.mode === "prompt") &&
    planPhase === "none" &&
    !autoCorrected &&
    !autoTyping &&
    !checking &&
    (text.trim().length < 2 || promptRejected);

  const enterGlowActive =
    !checking &&
    !autoTyping &&
    !promptRejected &&
    (autoCorrected ||
      planPhase === "review" ||
      ((step.mode === "command" || step.mode === "prompt") && text.trim().length >= 2));

  const showBottomInput = !isZshShell;
  const effectiveSandbox = sandbox || (step.mode === "permission-hook" && (step.sandboxEnabled ?? true));

  return (
    <div
      className="term"
      data-touch={isMobile ? "true" : undefined}
      data-step-kind={isTextStep && planPhase === "none" && !completed ? "text" : "widget"}
      data-typing={blockGlobalHotkeys && !completed ? "true" : undefined}
      data-widget-active={!disabled && !completed ? "true" : undefined}
      data-done={completed ? "true" : undefined}
      data-idle={disabled && !completed ? "true" : undefined}
      onClick={(event) => {
        if (isMobile) return;
        const target = event.target as HTMLElement | null;
        if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
        if (!disabled && !completed) capture.current?.focus({ preventScroll: true });
      }}
      {...termDoubleTap}
    >
      <div className="term-bar" ref={termBar}>
        <i /> <i /> <i />
        <span>
          ~/{folder} — {isZshShell ? "zsh" : lang === "es" ? `agy · Cap.${chapter}` : `agy · Ch.${chapter}`}
        </span>
        {touchVeteran && (
          <span
            className={`term-dbltap-mark ${tabGlowActive ? "glow" : ""}`}
            role="img"
            aria-label={lang === "es" ? "Doble toque para rellenar" : "Double-tap to fill"}
            title={lang === "es" ? "Doble toque para rellenar" : "Double-tap to fill"}
          >
            👆👆
          </span>
        )}
      </div>

      <div
        className="term-body"
        ref={body}
        role="log"
        aria-live="polite"
        aria-relevant="additions text"
        onScroll={(event) => {
          if (performance.now() < autoScrollUntil.current) return;
          // Only the player's own scrolling (finger, wheel) unpins the log; our smooth scrolls and
          // layout shifts must not, or the next control can be left below the fold.
          if (performance.now() - userScrollAt.current > 1200) return;
          const el = event.currentTarget;
          stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight <= 52;
        }}
        onTouchMove={() => {
          userScrollAt.current = performance.now();
        }}
        onWheel={() => {
          userScrollAt.current = performance.now();
        }}
      >
        <div ref={bodyContent}>
        {showBanner && !isZshShell && (
          <div className="iterm-banner-compact">
            <AgyCliLogo compact />
            <div className="banner-info">
              <p className="cli-title">{t.cliVersion}</p>
              <p className="dim">
                {heroHandle}@valencia.dev · ~/{folder}
              </p>
            </div>
            {effectiveSandbox && (
              <span className="iterm-pill sandbox" style={{ marginLeft: "auto" }}>
                --sandbox
              </span>
            )}
          </div>
        )}

        {historyBefore.map((entry, idx) => renderHistoryEntry(entry, idx))}

        {misses.map((miss, i) => (
          <div key={i}>
            <p>
              {isZshShell ? ps1 : <span className="ps1">›</span>} {miss.cmd}
            </p>
            <p className="bad">{miss.reason ?? t.cmdNotFound(miss.cmd)}</p>
          </div>
        ))}

        {isZshShell && planPhase === "none" && (
          <p className="shell-live" onClick={focusForTyping}>
            {ps1}{" "}
            <Typed
              text={text}
              ghost={activeSuggestion.startsWith(text) ? activeSuggestion : ""}
              showTabBadge={!text && !touchVeteran}
              showEnterBadge={
                !isMobile &&
                text.trim().length >= 2 &&
                text.trim().toLowerCase() === activeSuggestion.trim().toLowerCase()
              }
              isMobile={isMobile}
              lang={lang}
              onBadgeTap={() => {
                if (
                  text.trim().length >= 2 &&
                  text.trim().toLowerCase() === activeSuggestion.trim().toLowerCase()
                ) {
                  void submitCommand(text);
                } else {
                  tapFillBadge(() => fillSuggestion(activeSuggestion));
                }
              }}
            />
          </p>
        )}

        {showSubmitted && (
          <p className="you">
            <span>›</span> {submittedText}
          </p>
        )}

        {planPhase === "thinking" && (
          <p className="think">
            <span className="spinner" /> {t.thinking(1)}
          </p>
        )}

        {(planPhase === "review" || planPhase === "building" || planPhase === "done") &&
          (step.mode === "command" || step.mode === "prompt") &&
          step.planSteps && (
            <div className="plan">
              <p className="plan-title">
                <ClipboardList size={15} className="plan-icon" />{" "}
                {resolveBiText(
                  step.planTitle,
                  lang,
                  lang === "es" ? "Plan de ejecución · Agy" : "Execution Plan · Agy",
                )}
              </p>
              <ol>
                {step.planSteps.map((item, i) => {
                  const state =
                    planPhase === "review"
                      ? "todo"
                      : builtCount > i
                        ? "done"
                        : builtCount === i && planPhase === "building"
                          ? "busy"
                          : "todo";
                  return (
                    <li key={item.file + i} className={state}>
                      <span className="mark">
                        {state === "done" ? "✓" : state === "busy" ? <span className="spinner" /> : i + 1}
                      </span>
                      <span>{resolveBiText(item.step, lang)}</span>
                      {state === "done" && <em>+ {item.file}</em>}
                    </li>
                  );
                })}
              </ol>
              {planPhase === "review" && (
                <p
                  className="choice on clickable"
                  onClick={(e) => {
                    e.stopPropagation();
                    startBuilding(submittedText ?? activeSuggestion, step.mode, step.planSteps!);
                  }}
                >
                  &gt; {t.approveBuild}
                  <span className="inline-key glow">⏎ Enter</span>
                </p>
              )}
              {planPhase === "building" && (
                <p className="dim">{t.stepsProgress(Math.min(builtCount, step.planSteps.length), step.planSteps.length)}</p>
              )}
              {planPhase === "done" && (
                <p className="ok">✓ {t.stepsProgress(step.planSteps.length, step.planSteps.length)}</p>
              )}
            </div>
          )}

        {step.mode === "slash-menu" && completed && doneCommand && (
          <p className="you iterm-done-cmd">
            <span>›</span> {doneCommand} <span className="ok">✓</span>
          </p>
        )}

        {historyAfter.map(({ entry, idx }) => renderHistoryEntry(entry, idx))}

        {step.mode === "slash-menu" && !completed && (
          <SlashMenuWidget
            ref={widgetRef}
            lang={lang}
            query={text}
            onQueryChange={setText}
            targetCommand={step.targetCommand}
            commands={step.commands}
            onActiveOptionChange={setSlashActiveId}
            onSelect={(command) => finishOnce({ mode: "slash-menu", command })}
          />
        )}

        {step.mode === "model-picker" && (
          <ModelPickerWidget
            ref={widgetRef}
            lang={lang}
            initialModel={step.initialModel}
            initialEffort={step.initialEffort}
            recommendedModel={step.recommendedModel}
            recommendedEffort={step.recommendedEffort}
            onPrimaryReadyChange={setWidgetReady}
            onPreview={(model, effort) => {
              onUpdateModel(`${model} · ${effort}`);
              onEventRef.current?.({ type: "model-preview", model, effort });
            }}
            onConfirm={(res) => {
              onUpdateModel(`${res.model} · ${res.effort}`);
              finishOnce({ mode: "model-picker", ...res });
            }}
          />
        )}

        {step.mode === "grill-me" && (
          <GrillMeWidget
            ref={widgetRef}
            lang={lang}
            disabled={disabled}
            title={step.title}
            questions={step.questions}
            onQuestionActive={(questionIndex, questionId) =>
              onEventRef.current?.({ type: "grill-question", questionIndex, questionId })
            }
            onAnswer={(questionId, optionId) => onEventRef.current?.({ type: "grill-answer", questionId, optionId })}
            onComplete={(answers) => finishOnce({ mode: "grill-me", answers })}
          />
        )}

        {step.mode === "permission-hook" && (
          <PermissionHookWidget
            ref={widgetRef}
            lang={lang}
            disabled={disabled}
            initialMode={step.initialMode ?? effectiveMode}
            targetMode={step.targetMode}
            onPrimaryReadyChange={setWidgetReady}
            sandboxEnabled={step.sandboxEnabled ?? true}
            calls={step.calls}
            onModeChange={(m) => {
              onUpdateMode(m);
              onEventRef.current?.({ type: "mode-change", permissionMode: m });
            }}
            onHookBlocked={(callId) => onEventRef.current?.({ type: "hook-blocked", callId })}
            onComplete={(res) => {
              onUpdateMode(res.permissionMode);
              finishOnce({ mode: "permission-hook", ...res });
            }}
          />
        )}

        {step.mode === "mcp-inspector" && (
          <McpInspectorWidget
            ref={widgetRef}
            lang={lang}
            serverName={step.serverName}
            tools={step.tools}
            onToolCall={(toolName) => onEventRef.current?.({ type: "mcp-call", toolName })}
            onComplete={(res) => finishOnce({ mode: "mcp-inspector", ...res })}
          />
        )}

        {step.mode === "skill-runner" && (
          <SkillRunnerWidget
            ref={widgetRef}
            lang={lang}
            disabled={disabled}
            skillPath={step.skillPath}
            skillName={step.skillName}
            batchItems={step.batchItems}
            onExpanded={() => onEventRef.current?.({ type: "skill-expanded" })}
            onComplete={(res) => finishOnce({ mode: "skill-runner", ...res })}
          />
        )}

        {step.mode === "context-diff" && (
          <ContextDiffWidget
            ref={widgetRef}
            lang={lang}
            chapter={chapter}
            disabled={disabled}
            initialContextPct={step.initialContextPct}
            compactedContextPct={step.compactedContextPct}
            btwQuestion={step.btwQuestion}
            btwAnswer={step.btwAnswer}
            diffFile={step.diffFile}
            diffLines={step.diffLines}
            onCompacted={(pct) => onEventRef.current?.({ type: "context-compacted", pct })}
            onComplete={(res) => finishOnce({ mode: "context-diff", ...res })}
          />
        )}

        {step.mode === "goal-loop" && (
          <GoalLoopWidget
            ref={widgetRef}
            lang={lang}
            disabled={disabled}
            goalTitle={step.goalTitle}
            checks={step.checks}
            cronExpression={step.cronExpression}
            scheduleLabel={step.scheduleLabel}
            onGoalPassed={(passed) => onEventRef.current?.({ type: "goal-passed", passed })}
            onComplete={(res) => finishOnce({ mode: "goal-loop", ...res })}
          />
        )}

        {step.mode === "swarm-board" && (
          <SwarmBoardWidget
            ref={widgetRef}
            lang={lang}
            disabled={disabled}
            swarmTitle={step.swarmTitle}
            members={step.members}
            posts={step.posts}
            onBugCaught={() => onEventRef.current?.({ type: "swarm-bug-caught" })}
            onComplete={(res) => finishOnce({ mode: "swarm-board", ...res })}
          />
        )}

        {step.mode === "preflight-usage" && (
          <PreflightUsageWidget
            ref={widgetRef}
            lang={lang}
            disabled={disabled}
            quotaPct={step.quotaPct}
            outputDir={step.outputDir}
            headlessCommand={step.headlessCommand}
            checks={step.checks}
            onPreflightReady={(outputDir) => onEventRef.current?.({ type: "preflight-ready", outputDir })}
            onComplete={(res) => finishOnce({ mode: "preflight-usage", ...res })}
          />
        )}
        </div>
      </div>

      {showBottomInput && (
        <div className="term-input">
          <div
            className={`box ${tabGlowActive || enterGlowActive || step.mode === "slash-menu" ? "active-focus" : ""} ${autoCorrected ? "auto-fixed" : ""}`}
            onClick={focusForTyping}
          >
            <span className="chev">›</span>
            {isTextStep && planPhase === "none" && !completed ? (
              checking ? (
                <span className="validating-pill">
                  <span className="spinner" /> {t.validating}
                </span>
              ) : (
                <Typed
                  text={text}
                  ghost={
                    step.mode === "slash-menu"
                      ? activeSuggestion && activeSuggestion.startsWith(text)
                        ? activeSuggestion
                        : ""
                      : text || autoTyping || autoCorrected
                        ? ""
                        : activeSuggestion
                  }
                  showTabBadge={
                    !touchVeteran &&
                    ((step.mode !== "slash-menu" && ((!text && !autoTyping && !autoCorrected) || promptRejected)) ||
                      (step.mode === "slash-menu" &&
                        isMobile &&
                        Boolean(activeSuggestion) &&
                        text.trim().toLowerCase() !== activeSuggestion.toLowerCase()))
                  }
                  // Touch: the hint row's Enter key is on screen, so the box never shows a second one.
                  showEnterBadge={autoCorrected && !isMobile}
                  isMobile={isMobile}
                  lang={lang}
                  onBadgeTap={() => {
                    if (step.mode === "slash-menu") {
                      const targetCmd = step.targetCommand ?? activeSuggestion;
                      if (targetCmd && text.trim().toLowerCase() === targetCmd.toLowerCase()) {
                        widgetRef.current?.onPrimary?.();
                      } else if (targetCmd) {
                        tapFillBadge(() => {
                          setText(targetCmd);
                          audio.sfx.pop();
                        });
                      }
                      return;
                    }
                    if (!promptRejected && (autoCorrected || text.trim().length >= 2)) {
                      if (step.mode === "command") void submitCommand(text);
                      else void submitPrompt(text);
                    } else {
                      tapFillBadge(() => fillSuggestion(activeSuggestion));
                    }
                  }}
                />
              )
            ) : (
              <span className="dim">
                {step.mode === "model-picker"
                  ? "/model"
                  : step.mode === "grill-me"
                    ? "/grill-me"
                    : step.mode === "mcp-inspector"
                      ? "/mcp"
                      : step.mode === "skill-runner"
                        ? "/skills"
                        : step.mode === "context-diff"
                          ? "/compact · /diff"
                          : step.mode === "goal-loop"
                            ? "/goal · /schedule"
                            : step.mode === "swarm-board"
                              ? "/swarm"
                              : step.mode === "preflight-usage"
                                ? "/usage · agy -p"
                                : " "}
              </span>
            )}
          </div>
          <div className="status">
            <span
              className={`mode ${effectiveMode} ${step.mode === "permission-hook" && isMobile ? "pulse-mode tappable-mode" : ""}`}
              role={step.mode === "permission-hook" ? "button" : undefined}
              tabIndex={step.mode === "permission-hook" ? 0 : undefined}
              onClick={
                step.mode === "permission-hook"
                  ? (e) => {
                      e.stopPropagation();
                      handleKey("Tab", true, false);
                    }
                  : undefined
              }
              onKeyDown={
                step.mode === "permission-hook"
                  ? (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleKey("Tab", true, false);
                      }
                    }
                  : undefined
              }
            >
              {effectiveMode === "plan" && <ClipboardList size={12} />}
              {effectiveMode}
            </span>
            {step.mode === "permission-hook" && isMobile && (
              <span
                className="shift-callout tappable-mode"
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  handleKey("Tab", true, false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleKey("Tab", true, false);
                  }
                }}
              >
                {lang === "es" ? "Toca para cambiar modo" : "Tap to cycle mode"}
              </span>
            )}
            {effectiveSandbox && <span className="iterm-pill sandbox">--sandbox</span>}
            <span className="model">{displayedModel}</span>
          </div>
        </div>
      )}

      {showHintRow && (
        <div className="term-hint" data-keys-only={hintText ? undefined : "true"}>
          {hintText && (
            <span className="hint-text">
              {checking ? (
                t.validating
              ) : autoTyping ? (
                "…"
              ) : (
                <RichHint text={autoCorrected ? resolvedAutoTypingHint : hintText} />
              )}
            </span>
          )}

          {typingKeys && (touchVeteran || (!checking && !autoTyping)) && (
            <>
              {isMobile && (typingActive || touchVeteran) && (
                <button
                  type="button"
                  className="mobile-kbd-btn"
                  aria-label={lang === "es" ? "Escribir" : "Type"}
                  disabled={!typingActive || checking || autoTyping}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation();
                    capture.current?.focus({ preventScroll: true });
                  }}
                >
                  <span aria-hidden="true">⌨</span>{" "}
                  <span className="kbd-label">{lang === "es" ? "Escribir" : "Type"}</span>
                </button>
              )}
              {/* Touch has no Fill key: a double-tap anywhere on the terminal fills the suggestion. */}
              {!autoCorrected && !isMobile && (
                <Key
                  glow={tabGlowActive}
                  onPress={() => {
                    fillSuggestion(activeSuggestion);
                  }}
                >
                  {t.keyTab}
                </Key>
              )}
              <Key
                glow={enterGlowActive && !checking && !autoTyping}
                disabled={checking || autoTyping}
                onPress={() => {
                  const val = text.trim() || activeSuggestion;
                  if (step.mode === "command") void submitCommand(val);
                  else void submitPrompt(val);
                }}
              >
                {t.keySend}
              </Key>
            </>
          )}

          {planPhase === "review" && (step.mode === "command" || step.mode === "prompt") && step.planSteps && (
            <Key
              glow
              onPress={() => startBuilding(submittedText ?? activeSuggestion, step.mode, step.planSteps!)}
            >
              {t.keyApprove}
            </Key>
          )}

          {step.mode !== "command" && step.mode !== "prompt" && !completed && (
            <Key
              glow={widgetReady || step.mode === "permission-hook"}
              pending={!widgetReady && step.mode !== "permission-hook"}
              onPress={() => widgetRef.current?.onPrimary?.()}
            >
              {!widgetReady && step.mode === "permission-hook"
                ? lang === "es"
                  ? "↻ Modo"
                  : "↻ Mode"
                : t.keySend}
            </Key>
          )}
        </div>
      )}

      <input
        ref={capture}
        className="term-capture"
        aria-label={t.ariaInput}
        aria-activedescendant={step.mode === "slash-menu" ? slashActiveId : undefined}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        inputMode={typingActive ? "text" : "none"}
        readOnly={!typingActive}
        enterKeyHint="send"
        value={typingActive ? text : ""}
        onChange={(event) => {
          if (!typingActive) return;
          const next = event.target.value;
          // Support 1-9 quick pick on SlashMenuWidget when user types a single digit on "/"
          if (step.mode === "slash-menu" && (text === "" || text === "/")) {
            const added = next.slice(text.length);
            if (/^[1-9]$/.test(added)) {
              if (widgetRef.current?.onKey(added, false, false)) return;
            }
          }
          if (next.startsWith(text)) {
            setText(typedOnto(next.slice(text.length)));
          } else {
            setText(next);
            commandFillRef.current = null;
            filledRef.current = null;
          }
          audio.sfx.key();
        }}
        onKeyDown={(event) => {
          if (handleKey(event.key, event.shiftKey, event.repeat)) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      />
    </div>
  );
}
