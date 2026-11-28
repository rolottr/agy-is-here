"use client";

import { ClipboardList } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { HeroName } from "../engine/assets";
import { audio } from "../engine/audio";
import { UI_COPY, type Lang } from "../engine/i18n";
import type { DeskCheckpoint } from "../engine/progress";
import { appendTyped, isDialogOverlayOpen } from "../shared/InteractiveTerminal";
import "../shared/interactive-terminal.css";
import "../shared/desk-layout.css";
import { notifyDeskKeystroke } from "../shared/miaDeskBehavior";
import { RichHint, Typed } from "../shared/terminal/AgyLogo";
import { adaptHintForMobile, tidyTouchHint, useDoubleTap, useIsTouchMobile } from "../shared/useIsTouchMobile";
import { useHudReserve, useVisualViewport } from "../shared/useVisualViewport";
import type { TermEvent, TermStep } from "./scene";

type Mode = "auto" | "accept-edits" | "plan";

const MODES: Mode[] = ["auto", "accept-edits", "plan"];
const AGY_RUNNING: TermStep[] = ["idle", "mode", "prompt", "thinking", "plan", "refine", "building", "done"];
/** Steps in which the terminal is waiting for the player's keys. */
export const TERM_WAITING: TermStep[] = ["shell", "trust", "mode", "prompt", "plan", "refine"];

/**
 * Where the log should rest: at its newest line, except that the choices the step waits on
 * (trust Yes / No, Approve and build / Keep planning) stay whole. On a short screen the first
 * choice sits right under the title bar instead of half under it.
 */
function focusScrollTop(el: HTMLElement): number {
  const maxTop = Math.max(0, el.scrollHeight - el.clientHeight);
  const choices = el.querySelectorAll<HTMLElement>(".choice.clickable");
  if (choices.length === 0) return maxTop;
  const rect = el.getBoundingClientRect();
  // While the laptop opens it is scaled: measure in the log's own (unscaled) pixels.
  const scale = el.offsetHeight > 0 && rect.height > 0 ? rect.height / el.offsetHeight : 1;
  const firstTop = (choices[0].getBoundingClientRect().top - rect.top) / scale + el.scrollTop;
  const lastBottom = (choices[choices.length - 1].getBoundingClientRect().bottom - rect.top) / scale + el.scrollTop;
  let target = Math.min(maxTop, Math.max(0, lastBottom + 8 - el.clientHeight));
  if (firstTop - 8 < target) target = Math.max(0, firstTop - 8);
  return target;
}

interface Props {
  step: TermStep;
  hero: HeroName;
  hint: string | null;
  lang: Lang;
  refined: boolean;
  paused?: boolean;
  resumeAt?: DeskCheckpoint;
  onEvent(event: TermEvent, payload?: string): void;
}

/**
 * Pixel-accurate recreation of the real Antigravity CLI terminal logo:
 * crisp 12x10 rainbow pixel "A" glyph (orange/gold apex, lime-green to sky-cyan
 * left leg, coral/magenta/violet to royal-blue right leg).
 */
const AGY_LOGO_PIXELS: [number, number, string][] = [
  [5, 0, "#f97316"], [6, 0, "#fb923c"],
  [4, 1, "#eab308"], [5, 1, "#f59e0b"], [6, 1, "#fb923c"], [7, 1, "#f97316"],
  [3, 2, "#a3e635"], [4, 2, "#d9b830"], [5, 2, "#f59e0b"], [6, 2, "#f97316"], [7, 2, "#f43f5e"], [8, 2, "#ef4444"],
  [3, 3, "#84cc16"], [4, 3, "#a3e635"], [5, 3, "#eab308"], [6, 3, "#f97316"], [7, 3, "#ef4444"], [8, 3, "#e11d48"],
  [2, 4, "#4ade80"], [3, 4, "#84cc16"], [4, 4, "#67c587"], [5, 4, "#5ea2d8"], [6, 4, "#8b72d6"], [7, 4, "#a855f7"], [8, 4, "#c04c9c"], [9, 4, "#b84a8e"],
  [2, 5, "#4ade80"], [3, 5, "#47c4a5"], [4, 5, "#3b9de6"], [7, 5, "#5d7ce6"], [8, 5, "#8b64d6"], [9, 5, "#8b5cf6"],
  [2, 6, "#34d399"], [3, 6, "#38bdf8"], [8, 6, "#6366f1"], [9, 6, "#5b7cfa"],
  [1, 7, "#6ee7b7"], [2, 7, "#38bdf8"], [3, 7, "#3b82f6"], [8, 7, "#4f7bf8"], [9, 7, "#3b82f6"], [10, 7, "#6366f1"],
  [1, 8, "#38bdf8"], [2, 8, "#3b82f6"], [9, 8, "#3b82f6"], [10, 8, "#4f7bf8"],
  [0, 9, "#60a5fa"], [1, 9, "#38bdf8"], [10, 9, "#3b82f6"], [11, 9, "#4f7bf8"],
];

function AgyCliLogo() {
  return (
    <svg className="agy-cli-logo" viewBox="0 0 12 10" width="60" height="50" shapeRendering="crispEdges" aria-hidden>
      {AGY_LOGO_PIXELS.map(([x, y, fill], i) => (
        <rect key={i} x={x} y={y} width={1} height={1} fill={fill} />
      ))}
    </svg>
  );
}

export function Terminal({ step, hero, hint, lang, refined, paused = false, resumeAt, onEvent }: Props) {
  const copy = UI_COPY[lang];
  const t = copy.terminal;
  const suggestion = t.suggestion;
  const refineSuggestion = t.refineSuggestion;
  const planSteps = t.planSteps(refined);
  const folder = copy.folderName;

  const capture = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const bodyContent = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const stepEnteredAt = useRef(0);
  /** The step stepEnteredAt was taken for (a key between a step change and its effect is not armed). */
  const enteredStepRef = useRef<TermStep | null>(null);
  const abortCheck = useRef<AbortController | null>(null);
  /** The step whose one-shot event (launched, trusted, prompt, refined, approved…) already fired. */
  const firedStepRef = useRef<TermStep | null>(null);
  /** Claims this step's one-shot event; false when it already fired (a second Enter / tap before the re-render). */
  const claimStep = () => {
    if (firedStepRef.current === step) return false;
    firedStepRef.current = step;
    return true;
  };
  const checkingRef = useRef(false);
  const pausedRef = useRef(paused);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  const isMobile = useIsTouchMobile();
  const isMobileRef = useRef(isMobile);
  /** The suggestion last filled in by Tab / Fill / double-tap (cleared once the player types). */
  const filledRef = useRef<string | null>(null);
  /** The shell command last filled in ("agy"): typing over it starts the line again instead of "agyagy". */
  const shellFillRef = useRef<string | null>(null);
  /** When the "Double-tap" badge was last tapped (a second tap right after fills the suggestion). */
  const badgeTapAt = useRef(0);
  useVisualViewport();
  const termBar = useRef<HTMLDivElement>(null);
  useHudReserve(termBar);
  /** When a tap on the prompt box last opened the keyboard (so the double-tap it starts keeps it open). */
  const boxFocusAt = useRef(0);
  useEffect(() => {
    isMobileRef.current = isMobile;
  }, [isMobile]);
  const activeGhost = step === "refine" ? refineSuggestion : suggestion;
  const activeGhostRef = useRef(activeGhost);
  useEffect(() => {
    activeGhostRef.current = activeGhost;
  }, [activeGhost]);

  const [text, setText] = useState("");
  const [misses, setMisses] = useState<string[]>([]);
  const [trustChoice, setTrustChoice] = useState(0);
  const [declined, setDeclined] = useState(false);
  const [planChoice, setPlanChoice] = useState(0);
  const [planLockedWarn, setPlanLockedWarn] = useState(false);
  const [mode, setMode] = useState<Mode>(() => (resumeAt === "prompt" || resumeAt === "plan" ? "plan" : "auto"));
  const [prompts, setPrompts] = useState<string[]>(() => (resumeAt === "plan" ? [t.suggestion] : []));
  const [built, setBuilt] = useState(0);
  const [seconds, setSeconds] = useState(1);

  // Prompt validation state
  const [checking, setChecking] = useState(false);
  /** Off-topic prompts turned down at this prompt/refine step, with the reason shown in the log. */
  const [promptMisses, setPromptMisses] = useState<{ cmd: string; reason: string }[]>([]);
  /** The prompt text that was just turned down: until it is edited, Fill (not Enter) glows. */
  const [rejectedText, setRejectedText] = useState<string | null>(null);

  const typing = (step === "shell" || step === "prompt" || step === "refine") && !checking;
  const running = AGY_RUNNING.includes(step);
  const planned = step === "plan" || step === "refine" || step === "building" || step === "done";

  useEffect(() => {
    stepEnteredAt.current = performance.now();
    enteredStepRef.current = step;
    firedStepRef.current = null;
    if (!isMobile && TERM_WAITING.includes(step)) {
      capture.current?.focus({ preventScroll: true });
    }
  }, [step, isMobile]);

  useEffect(() => {
    if (isMobile && !typing && document.activeElement === capture.current) {
      capture.current?.blur();
    }
  }, [isMobile, typing]);

  useEffect(() => {
    stickToBottomRef.current = true;
    if (body.current) body.current.scrollTo({ top: focusScrollTop(body.current), behavior: "smooth" });
  }, [step, built, misses, promptMisses, declined, planLockedWarn, prompts, refined, checking]);

  useEffect(() => {
    const scrollEl = body.current;
    const contentEl = bodyContent.current;
    if (!scrollEl || !contentEl) return;
    let rafId: number | null = null;
    const scheduleScroll = () => {
      if (!stickToBottomRef.current) return;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        if (stickToBottomRef.current) {
          scrollEl.scrollTo({ top: focusScrollTop(scrollEl), behavior: "smooth" });
        }
      });
    };
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(scheduleScroll) : null;
    ro?.observe(contentEl);
    // The log itself resized (rotation, on-screen keyboard): bring the newest lines back into view.
    let lastHeight = scrollEl.clientHeight;
    const viewportRo =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            if (scrollEl.clientHeight === lastHeight) return;
            lastHeight = scrollEl.clientHeight;
            stickToBottomRef.current = true;
            scrollEl.scrollTo({ top: focusScrollTop(scrollEl) });
          })
        : null;
    viewportRo?.observe(scrollEl);
    const mo = new MutationObserver(scheduleScroll);
    mo.observe(contentEl, { childList: true, subtree: true });
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      viewportRo?.disconnect();
      mo.disconnect();
    };
  }, []);

  useEffect(() => {
    return () => {
      abortCheck.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (step !== "thinking") return;
    const timer = window.setInterval(() => {
      if (!pausedRef.current) setSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [step]);

  useEffect(() => {
    if (step !== "building") return;
    let done = 0;
    let finish = 0;
    const total = refined ? 5 : 4;
    const timer = window.setInterval(() => {
      if (pausedRef.current) return;
      done += 1;
      setBuilt(done);
      audio.sfx.pop();
      if (done >= total) {
        window.clearInterval(timer);
        finish = window.setTimeout(() => onEvent("built"), 750);
      }
    }, 950);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(finish);
    };
  }, [step, refined, onEvent]);

  const fillGhost = () => {
    setText(activeGhost);
    filledRef.current = activeGhost;
    audio.sfx.pop();
  };

  const fillShell = () => {
    setText("agy");
    shellFillRef.current = "agy";
  };

  /**
   * What typing `added` onto `prev` gives: right after the shell command was filled in, the player
   * typing it themselves starts the line again ("agy", not "agyagy"); a filled prompt is extended.
   */
  const typedOnto = (added: string) => {
    const filledShell = shellFillRef.current;
    const filledPrompt = filledRef.current;
    shellFillRef.current = null;
    filledRef.current = null;
    return (prev: string): string =>
      filledShell !== null && prev === filledShell ? added : appendTyped(prev, added, filledPrompt);
  };

  const launch = () => {
    if (!claimStep()) return;
    audio.sfx.enter();
    setText("");
    onEvent("launched");
  };

  const submitShell = () => {
    const command = text.trim();
    // "agy" typed over a filled-in "agy" (or twice in a row) still means agy.
    if (/^agy(\s*agy)*$/i.test(command)) return launch();
    if (!command) return;
    audio.sfx.deny();
    setMisses((list) => [...list.slice(-1), command]);
    setText("");
  };

  const confirmTrust = (choice: number) => {
    if (choice === 0) {
      if (!claimStep()) return;
      audio.sfx.enter();
      onEvent("trusted");
    } else {
      audio.sfx.deny();
      setDeclined(true);
    }
  };

  const cycleMode = () => {
    if (step !== "mode" || mode === "plan") return;
    const next = MODES[(MODES.indexOf(mode) + 1) % MODES.length];
    setMode(next);
    audio.sfx.tick();
    if (next === "plan") onEvent("plan");
  };

  const acceptPrompt = (idea: string) => {
    if (!claimStep()) return;
    audio.sfx.enter();
    setPrompts((list) => [...list, idea]);
    setText("");
    setSeconds(1);
    setPlanChoice(0);
    setPlanLockedWarn(false);
    setPromptMisses([]);
    setRejectedText(null);
    if (step === "refine") onEvent("refined", idea);
    else onEvent("prompt", idea);
  };

  /**
   * An off-topic prompt: say why in the log and keep the player's words in the box to edit
   * (Tab / double-tap still puts the suggestion in), like the shared terminal.
   */
  const rejectPrompt = (idea: string, reason?: string) => {
    audio.sfx.deny();
    onEvent("oops", idea);
    const es = lang === "es";
    const why = reason ?? (es ? "Eso no va sobre la app Huellas." : "That's not about the Paws app.");
    const next = isMobileRef.current
      ? es
        ? "Haz doble toque para usar la sugerencia."
        : "Double-tap for the suggested prompt."
      : es
        ? "Pulsa Tab para usar la sugerencia."
        : "Press Tab for the suggested prompt.";
    setPromptMisses((prev) => [...prev.slice(-1), { cmd: idea, reason: `✗ ${why} ${next}` }]);
    setText(idea);
    setRejectedText(idea);
  };

  const submitPrompt = async (value: string) => {
    if (checking || checkingRef.current || firedStepRef.current === step) return;
    const idea = value.trim();
    if (idea.length < 2) {
      audio.sfx.deny();
      return;
    }

    // Matches the built-in Tab suggestion verbatim -> fast accept!
    if (idea === activeGhost) {
      acceptPrompt(idea);
      return;
    }

    // Validate custom prompt via Gemini Fast Model API route (bounded 6s client timeout)
    setChecking(true);
    checkingRef.current = true;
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
          stage: step === "refine" ? "refine" : "prompt",
          chapter: 1,
          stepHint: activeGhostRef.current,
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
      // On timeout or transient network error, let the story keep moving cleanly
      valid = true;
    } finally {
      window.clearTimeout(timeoutId);
      checkingRef.current = false;
      if (!controller.signal.aborted || controller.signal.reason === "timeout") setChecking(false);
    }

    if (controller.signal.aborted && controller.signal.reason !== "timeout") return;

    if (valid) {
      acceptPrompt(idea);
    } else {
      // Off-topic / nonsense / bypass attempt: hero reacts ("oops!") and the log says why.
      rejectPrompt(idea, reason);
    }
  };

  const confirmPlanChoice = (choice: number) => {
    if (choice === 0) {
      if (!claimStep()) return;
      audio.sfx.enter();
      setBuilt(0);
      setPlanLockedWarn(false);
      onEvent("approved");
    } else if (!refined) {
      if (!claimStep()) return;
      audio.sfx.tick();
      setText("");
      setPromptMisses([]);
      setRejectedText(null);
      setPlanLockedWarn(false);
      onEvent("keep-planning");
    } else {
      // Keep planning is still visible on Plan v2, but nudges the player to approve and move the story forward!
      audio.sfx.deny();
      setPlanChoice(1);
      setPlanLockedWarn(true);
    }
  };

  const command = (key: string, shift: boolean, repeat = false): boolean => {
    notifyDeskKeystroke();
    const enterArmed = !repeat && enteredStepRef.current === step && performance.now() - stepEnteredAt.current > 360;
    if (checking) return key === "Tab" || key === "Enter";

    if (step === "shell") {
      if (key === "Tab" || (key === "ArrowRight" && "agy".startsWith(text))) {
        fillShell();
        audio.sfx.tick();
      } else if (key === "Enter" && !repeat) submitShell();
      else return false;
    } else if (step === "trust") {
      if (key === "ArrowDown" || key === "ArrowUp") {
        setTrustChoice((choice) => 1 - choice);
        setDeclined(false);
        audio.sfx.tick();
      } else if (key === "Enter") {
        if (enterArmed) confirmTrust(trustChoice);
      } else return false;
    } else if (step === "mode") {
      if (key === "Tab" && shift && !repeat) cycleMode();
      else return key === "Tab";
    } else if (step === "prompt" || step === "refine") {
      if (key === "Tab" && !shift) {
        fillGhost();
      } else if (key === "Enter" && !repeat) {
        void submitPrompt(text);
      } else return key === "Tab";
    } else if (step === "plan") {
      if (key === "ArrowDown" || key === "ArrowUp") {
        setPlanChoice((c) => 1 - c);
        setPlanLockedWarn(false);
        audio.sfx.tick();
      } else if (key === "Enter") {
        if (enterArmed) confirmPlanChoice(planChoice);
      } else return key === "Tab";
    } else {
      return false;
    }
    return true;
  };

  const onPageKey = useEffectEvent((event: KeyboardEvent) => {
    if (paused || isDialogOverlayOpen()) return;
    if (event.defaultPrevented || event.target === capture.current || event.metaKey || event.ctrlKey || event.altKey) return;
    if (!TERM_WAITING.includes(step)) return;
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
    if (typing && event.key.length === 1) {
      setText(typedOnto(event.key));
      notifyDeskKeystroke();
      audio.sfx.key();
      event.preventDefault();
    } else if (typing && event.key === "Backspace") {
      setText((value) => value.slice(0, -1));
      event.preventDefault();
    } else if (command(event.key, event.shiftKey, event.repeat)) {
      event.preventDefault();
    }
  });

  const onPointerRestore = useEffectEvent((event: PointerEvent) => {
    if (paused || isDialogOverlayOpen()) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, a, input, textarea, select, .hud-bar, [role='dialog']")) return;
    if (event.pointerType === "mouse" && TERM_WAITING.includes(step)) {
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

  const handleDoubleTap = () => {
    if (paused || checking || isDialogOverlayOpen()) return;
    if (!TERM_WAITING.includes(step)) return;
    const armed = enteredStepRef.current === step && performance.now() - stepEnteredAt.current >= 360;
    // A tap on the prompt box opens the keyboard; when that tap was the first of this double-tap,
    // keep it open (closing it again would flash it).
    if (isMobileRef.current && document.activeElement === capture.current && performance.now() - boxFocusAt.current > 700) {
      capture.current?.blur();
    }
    notifyDeskKeystroke();
    if (step === "shell") {
      if (text.trim() === "agy") {
        launch();
      } else {
        fillShell();
        audio.sfx.pop();
      }
      return;
    }
    if (step === "mode") {
      cycleMode();
      return;
    }
    if (step === "prompt" || step === "refine") {
      if (rejectedText !== null && text === rejectedText) {
        fillGhost();
      } else if (text.trim() === activeGhost.trim() || text.trim().length >= 3) {
        if (!armed) return;
        void submitPrompt(text);
      } else {
        fillGhost();
      }
      return;
    }
    if (step === "trust") {
      if (!armed) return;
      confirmTrust(trustChoice);
      return;
    }
    if (step === "plan") {
      if (!armed) return;
      confirmPlanChoice(planChoice);
    }
  };

  /** Touch: a tap on the prompt (box or shell line) is "I want to type": focus the field so the keyboard opens. */
  const focusForTyping = (event: React.MouseEvent<HTMLElement>) => {
    if (!isMobile || !typing || isDialogOverlayOpen()) return;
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
    if (typing && document.activeElement !== capture.current) {
      boxFocusAt.current = now;
      capture.current?.focus({ preventScroll: true });
    }
  };

  const termDoubleTap = useDoubleTap(handleDoubleTap, {
    isEnabled: () => !paused && !checking && !isDialogOverlayOpen() && TERM_WAITING.includes(step),
  });

  const heroHandle = hero === "alex" ? "nick" : hero;
  const ps1 = (
    <span className="ps1">
      {heroHandle}@valencia <b>{folder}</b> %
    </span>
  );

  const promptRejected = rejectedText !== null && text === rejectedText;
  const tabGlowActive = (step === "prompt" || step === "refine") && !checking && (text.trim().length < 3 || promptRejected);
  const enterGlowActive =
    !checking &&
    !promptRejected &&
    (step === "trust" ||
      step === "plan" ||
      (step === "shell" && text.trim() === "agy") ||
      ((step === "prompt" || step === "refine") && text.trim().length >= 3));

  // Touch: the row's own keys are never named again in its hint (Chapter 1 still teaches the double-tap).
  const resolvedHint = hint ? (isMobile ? tidyTouchHint(adaptHintForMobile(hint, lang), lang, true) : hint) : null;

  return (
      <div
        className="term"
        data-touch={isMobile ? "true" : undefined}
        // Choosing (trust, the plan) and watching (thinking, building) need no prompt box: on a
        // phone the log gets its row, as in the other chapters' widget steps.
        data-step-kind={
          step === "trust" || step === "thinking" || step === "plan" || step === "building" || step === "done"
            ? "widget"
            : "text"
        }
        data-typing={typing || checking ? "true" : undefined}
        {...termDoubleTap}
        onClick={() => {
          if (!isMobile && TERM_WAITING.includes(step)) {
            capture.current?.focus({ preventScroll: true });
          }
        }}
      >
        <div className="term-bar" ref={termBar}>
          <i /> <i /> <i />
          <span>
            ~/{folder} — {step === "shell" || step === "off" ? "zsh" : "agy"}
          </span>
        </div>

        <div
          className="term-body"
          ref={body}
          onScroll={(event) => {
            const el = event.currentTarget;
            stickToBottomRef.current = focusScrollTop(el) - el.scrollTop <= 52;
          }}
        >
        <div ref={bodyContent}>
        {step !== "off" && <p className="dim">{t.lastLogin}</p>}
        {misses.map((cmd, i) => (
          <div key={i}>
            <p>
              {ps1} {cmd}
            </p>
            <p className="bad">{t.cmdNotFound(cmd)}</p>
          </div>
        ))}
        {step === "shell" && (
          <p className="shell-live" onClick={focusForTyping}>
            {ps1}{" "}
            <Typed
              text={text}
              ghost={"agy".startsWith(text) ? "agy" : ""}
              showTabBadge={isMobile && !text}
              showEnterBadge={false}
              isMobile={isMobile}
              lang={lang}
              onBadgeTap={() => {
                if (text.trim() === "agy") {
                  launch();
                } else {
                  tapFillBadge(() => {
                    fillShell();
                    audio.sfx.pop();
                  });
                }
              }}
            />
          </p>
        )}

        {step !== "shell" && step !== "off" && (
          <>
            <p>{ps1} agy</p>
            <div className="banner">
              <AgyCliLogo />
              <div className="banner-info">
                <p className="cli-title">{t.cliVersion}</p>
                <p className="dim">{heroHandle}@valencia.dev (Google AI Ultra)</p>
                <p className="dim">{t.cliModelLine}</p>
                <p className="dim">~/{folder}</p>
              </div>
            </div>
          </>
        )}

        {step === "trust" && (
          <div className="ask">
            <p className="q">{t.trustQuestion}</p>
            <p className="dim">{t.trustDesc}</p>
            {[t.trustYes, t.trustNo].map((label, i) => (
              <p
                key={i}
                className={trustChoice === i ? "choice on clickable" : "choice clickable"}
                onClick={(e) => {
                  e.stopPropagation();
                  setTrustChoice(i);
                  confirmTrust(i);
                }}
              >
                {trustChoice === i ? ">" : " "} {label}
                {trustChoice === i && !isMobile && <span className="inline-key glow">⏎ Enter</span>}
              </p>
            ))}
            {declined && <p className="bad">{t.trustDeclined}</p>}
            {!isMobile && <p className="dim keys">{t.navConfirm}</p>}
          </div>
        )}

        {running && <p className="ok">{t.trustedOk}</p>}
        {prompts.map((p, idx) => {
          const shownPrompt =
            p === UI_COPY.en.terminal.suggestion || p === UI_COPY.es.terminal.suggestion
              ? t.suggestion
              : p === UI_COPY.en.terminal.refineSuggestion || p === UI_COPY.es.terminal.refineSuggestion
                ? t.refineSuggestion
                : p;
          return (
            <p key={idx} className="you">
              <span>›</span> {shownPrompt}
            </p>
          );
        })}
        {step === "prompt" && promptMisses.map((miss, i) => (
          <div key={`pm${i}`}>
            <p>
              <span className="ps1">›</span> {miss.cmd}
            </p>
            <p className="bad">{miss.reason}</p>
          </div>
        ))}
        {step === "thinking" && (
          <p className="think">
            <span className="spinner" /> {t.thinking(seconds)}
          </p>
        )}

        {planned && (
          <div className="plan">
            <p className="plan-title">
              <ClipboardList size={15} className="plan-icon" /> {t.planTitle(refined)}
            </p>
            <ol>
              {planSteps.map((item, i) => {
                const state =
                  step === "plan" || step === "refine"
                    ? "todo"
                    : built > i
                      ? "done"
                      : built === i && step === "building"
                        ? "busy"
                        : "todo";
                return (
                  <li key={item.file} className={state}>
                    <span className="mark">{state === "done" ? "✓" : state === "busy" ? <span className="spinner" /> : i + 1}</span>
                    <span>{item.step}</span>
                    {state === "done" && <em>+ {item.file}</em>}
                  </li>
                );
              })}
            </ol>
            {step === "plan" && (
              <>
                <p className="dim">{t.nothingChanged}</p>
                <p
                  className={planChoice === 0 ? "choice on clickable" : "choice clickable"}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPlanChoice(0);
                    confirmPlanChoice(0);
                  }}
                >
                  {planChoice === 0 ? ">" : " "} {t.approveBuild}
                  {planChoice === 0 && !isMobile && <span className="inline-key glow">⏎ Enter</span>}
                </p>
                <p
                  className={planChoice === 1 ? "choice on clickable" : "choice clickable"}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPlanChoice(1);
                    confirmPlanChoice(1);
                  }}
                >
                  {planChoice === 1 ? ">" : " "} {t.keepPlanning}
                  {planChoice === 1 && !isMobile && <span className="inline-key glow">⏎ Enter</span>}
                </p>
                {planLockedWarn && <p className="warn">{t.keepPlanningLockedWarn}</p>}
                {!isMobile && <p className="dim keys">{t.navConfirm}</p>}
              </>
            )}
            {step === "refine" && <p className="refine-note">✎ {t.refinePromptLabel}</p>}
            {step === "refine" &&
              promptMisses.map((miss, i) => (
                <div key={`pm${i}`}>
                  <p>
                    <span className="ps1">›</span> {miss.cmd}
                  </p>
                  <p className="bad">{miss.reason}</p>
                </div>
              ))}
            {step === "building" && <p className="dim">{t.stepsProgress(Math.min(built, planSteps.length), planSteps.length)}</p>}
          </div>
        )}
        {step === "done" && <p className="ok">{t.doneLine(planSteps.length)}</p>}
        </div>
      </div>

      {running && (
        <div className="term-input">
          <div
            className={`box ${tabGlowActive || enterGlowActive ? "active-focus" : ""}`}
            onClick={focusForTyping}
          >
            <span className="chev">›</span>
            {step === "prompt" || step === "refine" ? (
              checking ? (
                <span className="validating-pill">
                  <span className="spinner" /> {t.validating}
                </span>
              ) : (
                <Typed
                  text={text}
                  ghost={text ? "" : activeGhost}
                  showTabBadge={!text || promptRejected}
                  showEnterBadge={false}
                  isMobile={isMobile}
                  lang={lang}
                  onBadgeTap={() => {
                    if (!promptRejected && text.trim().length >= 3) {
                      void submitPrompt(text);
                    } else {
                      tapFillBadge(fillGhost);
                    }
                  }}
                />
              )
            ) : (
              <span className="dim">{step === "mode" || step === "idle" ? "" : " "}</span>
            )}
          </div>
          <div className="status">
            <span
              className={`mode ${mode} ${step === "mode" ? "pulse-mode tappable-mode" : ""}`}
              role={step === "mode" ? "button" : undefined}
              tabIndex={step === "mode" ? 0 : undefined}
              onClick={
                step === "mode"
                  ? (e) => {
                      e.stopPropagation();
                      cycleMode();
                    }
                  : undefined
              }
              onKeyDown={
                step === "mode"
                  ? (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        cycleMode();
                      }
                    }
                  : undefined
              }
            >
              {mode === "plan" && <ClipboardList size={12} />}
              {mode}
            </span>
            {/* Touch: the hint row under the terminal (and its Mode key) already says how. */}
            {!isMobile && <span className="dim">{t.shiftTabHint}</span>}
            <span className="model">{lang === "es" ? "Gemini 4 Neon · alto" : "Gemini 4 Neon · high"}</span>
          </div>
        </div>
      )}

      {resolvedHint && (
        <div className="term-hint">
          <span className="hint-text">
            {checking ? (
              t.validating
            ) : (
              <RichHint text={resolvedHint} />
            )}
          </span>
          {step === "shell" && (
            <>
              {isMobile && typing && (
                <button
                  type="button"
                  className="mobile-kbd-btn"
                  aria-label={lang === "es" ? "Escribir" : "Type"}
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
              <Key glow onPress={launch}>
                agy ⏎
              </Key>
            </>
          )}
          {step === "trust" && (
            <Key glow onPress={() => confirmTrust(0)}>
              {t.keyYes}
            </Key>
          )}
          {step === "mode" && (
            <Key glow onPress={cycleMode}>
              {isMobile ? (lang === "es" ? "Modo ↻" : "Mode ↻") : "⇧ Shift + Tab"}
            </Key>
          )}
          {(step === "prompt" || step === "refine") && !checking && (
            <>
              {isMobile && typing && (
                <button
                  type="button"
                  className="mobile-kbd-btn"
                  aria-label={lang === "es" ? "Escribir" : "Type"}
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
              {!isMobile && (
                <Key
                  glow={tabGlowActive}
                  onPress={() => {
                    fillGhost();
                  }}
                >
                  {t.keyTab}
                </Key>
              )}
              <Key glow={enterGlowActive} onPress={() => void submitPrompt(text || activeGhost)}>
                {t.keySend}
              </Key>
            </>
          )}
          {step === "plan" && (
            <>
              <Key onPress={() => confirmPlanChoice(1)}>{t.keyRefine}</Key>
              <Key glow onPress={() => confirmPlanChoice(0)}>
                {t.keyApprove}
              </Key>
            </>
          )}
        </div>
      )}

      <input
        ref={capture}
        className="term-capture"
        aria-label={t.ariaInput}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        inputMode={typing ? "text" : "none"}
        readOnly={!typing}
        enterKeyHint="send"
        value={typing ? text : ""}
        disabled={paused}
        onChange={(event) => {
          if (!typing || paused || isDialogOverlayOpen()) return;
          const next = event.target.value;
          if (next.startsWith(text)) {
            setText(typedOnto(next.slice(text.length)));
          } else {
            setText(next);
            shellFillRef.current = null;
            filledRef.current = null;
          }
          audio.sfx.key();
        }}
        onKeyDown={(event) => {
          if (paused || isDialogOverlayOpen()) return;
          if (command(event.key, event.shiftKey, event.repeat)) event.preventDefault();
        }}
      />
    </div>
  );
}

function Key({ children, glow = false, onPress }: { children: React.ReactNode; glow?: boolean; onPress(): void }) {
  return (
    <button
      type="button"
      className={`keycap ${glow ? "glow" : ""}`}
      tabIndex={-1}
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        event.stopPropagation();
        onPress();
      }}
    >
      {children}
    </button>
  );
}
