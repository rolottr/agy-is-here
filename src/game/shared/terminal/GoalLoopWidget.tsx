"use client";

import { CalendarClock, CheckCircle2, RefreshCw, XCircle } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { audio } from "../../engine/audio";
import type { Lang } from "../../engine/i18n";
import { useIsTouchMobile } from "../useIsTouchMobile";
import type { WidgetKeyHandle } from "./SlashMenuWidget";
import { resolveBiText, type BiText, type GoalCheckItem } from "./types";

export const DEFAULT_GOAL_CHECKS: GoalCheckItem[] = [
  { id: "alt", label: { en: "All puppy photos have EN/ES alt text", es: "Todas las fotos tienen texto alt EN/ES" } },
  { id: "kbd", label: { en: "Keyboard focus ring on Adopt buttons", es: "Foco visible por teclado en Adoptar" } },
  {
    id: "touch",
    label: { en: "Mobile touch targets >= 44×44px", es: "Botones táctiles móviles >= 44×44px" },
    initiallyFailing: true,
    patchFile: "components/DogCard.css",
  },
  {
    id: "contrast",
    label: { en: "WCAG AA contrast >= 4.5:1 on tags", es: "Contraste WCAG AA >= 4.5:1 en etiquetas" },
    initiallyFailing: true,
    patchFile: "components/AdoptForm.tsx",
  },
  { id: "overflow", label: { en: "Zero horizontal overflow at 375px", es: "Sin desborde horizontal en 375px" } },
  { id: "i18n", label: { en: "Zero untranslated keys in ES mode", es: "Cero claves sin traducir en modo ES" } },
];

export interface GoalLoopWidgetProps {
  lang: Lang;
  goalTitle?: BiText;
  checks?: GoalCheckItem[];
  cronExpression?: string;
  scheduleLabel?: BiText;
  disabled?: boolean;
  onGoalPassed?: (passed: number) => void;
  onComplete: (result: { testsPassed: number; iterations: number; cron: string }) => void;
  ref?: Ref<WidgetKeyHandle>;
}

const STEP_MS = 50;
const PATCHING_AT_MS = 850;
const ITER2_AT_MS = 1750;
const PASSED_AT_MS = 2550;

export function GoalLoopWidget({
  lang,
  goalTitle,
  checks = DEFAULT_GOAL_CHECKS,
  cronExpression = "0 3 * * *",
  scheduleLabel,
  disabled = false,
  onGoalPassed,
  onComplete,
  ref,
}: GoalLoopWidgetProps) {
  const isMobile = useIsTouchMobile();
  const [phase, setPhase] = useState<"idle" | "iter1" | "patching" | "iter2" | "passed" | "scheduled">("idle");
  const intervalRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const stageRef = useRef<"idle" | "iter1" | "patching" | "iter2" | "passed" | "scheduled">("idle");
  const disabledRef = useRef(disabled);
  const onGoalPassedRef = useRef(onGoalPassed);
  const checksLenRef = useRef(checks.length);
  const cronActionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  useEffect(() => {
    onGoalPassedRef.current = onGoalPassed;
  }, [onGoalPassed]);

  useEffect(() => {
    checksLenRef.current = checks.length;
  }, [checks.length]);

  useEffect(() => {
    return () => {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (phase === "passed") {
      window.requestAnimationFrame(() => {
        cronActionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    }
  }, [phase]);

  const initialPassCount = checks.filter((c) => !c.initiallyFailing).length;
  const passWord = lang === "es" ? "OK" : "PASS";

  const launchGoal = () => {
    if (disabledRef.current || stageRef.current !== "idle") return;
    stageRef.current = "iter1";
    elapsedRef.current = 0;
    setPhase("iter1");
    audio.sfx.tick();

    if (intervalRef.current !== null) window.clearInterval(intervalRef.current);
    intervalRef.current = window.setInterval(() => {
      if (disabledRef.current) return;
      elapsedRef.current += STEP_MS;

      if (elapsedRef.current >= PATCHING_AT_MS && stageRef.current === "iter1") {
        stageRef.current = "patching";
        audio.sfx.deny();
        setPhase("patching");
      } else if (elapsedRef.current >= ITER2_AT_MS && stageRef.current === "patching") {
        stageRef.current = "iter2";
        audio.sfx.pop();
        setPhase("iter2");
      } else if (elapsedRef.current >= PASSED_AT_MS && stageRef.current === "iter2") {
        stageRef.current = "passed";
        if (intervalRef.current !== null) {
          window.clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
        setPhase("passed");
        audio.sfx.chime();
        onGoalPassedRef.current?.(checksLenRef.current);
      }
    }, STEP_MS);
  };

  const activateSchedule = () => {
    if (disabledRef.current) return;
    if (stageRef.current === "passed") {
      stageRef.current = "scheduled";
      setPhase("scheduled");
      audio.sfx.enter();
      onComplete({
        testsPassed: checks.length,
        iterations: 2,
        cron: cronExpression,
      });
    }
  };

  const primaryAction = () => {
    if (disabledRef.current) return;
    if (phase === "idle") launchGoal();
    else if (phase === "passed") activateSchedule();
  };

  useImperativeHandle(
    ref,
    () => ({
      onKey: (key, _shift, repeat) => {
        if (disabledRef.current) return false;
        if ((key === "Enter" || key === " ") && !repeat) {
          primaryAction();
          return true;
        }
        return false;
      },
      onPrimary: primaryAction,
    }),
  );

  const passCount =
    phase === "idle"
      ? 0
      : phase === "iter1" || phase === "patching"
        ? initialPassCount
        : checks.length;

  return (
    <div className="iterm-card">
      <div className="iterm-card-head">
        <span className="iterm-card-title">
          <RefreshCw size={15} />
          {resolveBiText(
            goalTitle,
            lang,
            lang === "es" ? "/goal · Verificación autónoma (a11y + móvil)" : "/goal · Autonomous Verify Loop (a11y + mobile)",
          )}
        </span>
        <span
          className={`iterm-pill ${
            phase === "passed" || phase === "scheduled"
              ? "ok"
              : phase === "iter1" || phase === "patching"
                ? "danger"
                : ""
          }`}
        >
          {passCount}/{checks.length} {passWord}
        </span>
      </div>

      <div className="iterm-checklist">
        {checks.map((item) => {
          const failed = (phase === "iter1" || phase === "patching") && Boolean(item.initiallyFailing);
          const passed =
            phase === "passed" ||
            phase === "scheduled" ||
            phase === "iter2" ||
            ((phase === "iter1" || phase === "patching") && !item.initiallyFailing);
          return (
            <div key={item.id} className={`iterm-check-row ${failed ? "fail" : passed ? "done" : ""}`}>
              <span>
                {failed ? (
                  <XCircle size={14} color="#f87171" />
                ) : passed ? (
                  <CheckCircle2 size={14} color="#4ade80" />
                ) : (
                  <span className="dim">○</span>
                )}
              </span>
              <span>{resolveBiText(item.label, lang)}</span>
              {failed && phase === "patching" && item.patchFile && (
                <span className="iterm-pill warn" style={{ marginLeft: "auto" }}>
                  <span className="spinner" /> {lang === "es" ? "parcheando" : "patching"} {item.patchFile}
                </span>
              )}
              {failed && phase === "iter1" && (
                <span className="iterm-pill danger" style={{ marginLeft: "auto" }}>
                  {lang === "es" ? "FALLO" : "FAIL"}
                </span>
              )}
              {passed && <span className="iterm-check-file">{passWord}</span>}
            </div>
          );
        })}
      </div>

      {phase === "patching" && (
        <p className="think">
          <span className="spinner" />
          {lang === "es"
            ? `Iteración 1 falló (${initialPassCount}/${checks.length}). Agy corrige automáticamente CSS/a11y y vuelve a ejecutar…`
            : `Iteration 1 failed (${initialPassCount}/${checks.length}). Agy is auto-patching CSS/a11y and re-running…`}
        </p>
      )}
      {phase === "iter2" && (
        <p className="think">
          <span className="spinner" />
          {lang === "es"
            ? `Iteración 2: verificando de nuevo ${checks.length}/${checks.length} pruebas…`
            : `Iteration 2: re-verifying ${checks.length}/${checks.length} checks…`}
        </p>
      )}

      {(phase === "passed" || phase === "scheduled") && (
        <div ref={cronActionRef} className={`iterm-cron-card ${phase === "passed" ? "ready" : ""}`}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <span className="iterm-card-title" style={{ color: "#e9d5ff" }}>
              <CalendarClock size={15} />
              /schedule · <code>{cronExpression}</code>
            </span>
            <span className={`iterm-pill ${phase === "scheduled" ? "ok" : "warn"}`}>
              {phase === "scheduled"
                ? lang === "es"
                  ? "✓ ACTIVO"
                  : "✓ ACTIVE"
                : lang === "es"
                  ? `✓ ${checks.length}/${checks.length} OK · Siguiente paso`
                  : `✓ ${checks.length}/${checks.length} PASS · Next step`}
            </span>
          </div>
          <p className="dim" style={{ marginTop: 4, fontSize: "0.84em", color: "#d8b4fe" }}>
            {resolveBiText(
              scheduleLabel,
              lang,
              lang === "es"
                ? "Cada noche a las 03:00 CET: revisar enlaces rotos, fichas y el listado del refugio."
                : "Every night at 03:00 CET: verify broken links, shelter feed & mobile scores.",
            )}
          </p>
          {phase === "passed" && (
            <div className="iterm-decision-row">
              <button
                type="button"
                className="iterm-decision-btn allow active"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  activateSchedule();
                }}
              >
                <CalendarClock size={14} />
                {lang === "es" ? `Activar /schedule (${cronExpression})` : `Enable /schedule (${cronExpression})`}
                <span className="inline-key glow">⏎ Enter</span>
              </button>
            </div>
          )}
        </div>
      )}

      {phase === "idle" && (
        <div className="iterm-decision-row">
          <button
            type="button"
            className="iterm-decision-btn allow active"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              launchGoal();
            }}
          >
            {lang === "es"
              ? `Lanzar /goal (verificar hasta ${checks.length}/${checks.length})`
              : `Launch /goal (verify until ${checks.length}/${checks.length} pass)`}
            <span className="inline-key glow">⏎ Enter</span>
          </button>
        </div>
      )}

      <p className="iterm-subhint">
        {phase === "passed"
          ? isMobile
            ? lang === "es"
              ? `✓ ¡Todas las pruebas pasaron! Toca el botón para activar /schedule (${cronExpression})`
              : `✓ All checks passed! Tap the button to enable /schedule (${cronExpression})`
            : lang === "es"
              ? `✓ ¡Todas las pruebas pasaron! Pulsa ⏎ Enter para activar /schedule (${cronExpression})`
              : `✓ All checks passed! Press ⏎ Enter to enable /schedule (${cronExpression})`
          : phase === "scheduled"
            ? lang === "es"
              ? `✓ /schedule (${cronExpression}) activado`
              : `✓ /schedule (${cronExpression}) enabled`
            : phase === "idle"
              ? isMobile
                ? lang === "es"
                  ? "Toca Lanzar /goal y luego activa /schedule nocturno"
                  : "Tap Launch /goal & then activate nightly /schedule"
                : lang === "es"
                  ? "⏎ Enter Iniciar bucle /goal y luego activar /schedule nocturno"
                  : "⏎ Enter Run /goal loop & then activate nightly /schedule"
              : lang === "es"
                ? "Ejecutando bucle autónomo de verificación…"
                : "Running autonomous verify-until-pass loop…"}
      </p>
    </div>
  );
}
