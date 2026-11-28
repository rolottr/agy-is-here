"use client";

import { MessageSquareQuote } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { audio } from "../../engine/audio";
import type { Lang } from "../../engine/i18n";
import { useIsTouchMobile } from "../useIsTouchMobile";
import type { WidgetKeyHandle } from "./SlashMenuWidget";
import { resolveBiText, type BiText, type GrillQuestion } from "./types";

export const DEFAULT_GRILL_QUESTIONS: GrillQuestion[] = [
  {
    id: "quiz-style",
    question: {
      en: "How should adopters answer the Valencia Matchmaker Quiz?",
      es: "¿Cómo deberían responder al test de compatibilidad de Valencia?",
    },
    options: [
      {
        id: "quick-cards",
        label: { en: "3 rapid visual cards (space, energy, routine)", es: "3 tarjetas visuales rápidas (espacio, energía, rutina)" },
        impact: { en: "30s mobile-first", es: "30s móvil" },
      },
      {
        id: "sliders",
        label: { en: "Interactive lifestyle sliders with live score", es: "Controles interactivos con afinidad en vivo" },
        impact: { en: "Real-time match %", es: "% afinidad vivo" },
      },
      {
        id: "chat-wizard",
        label: { en: "Friendly step-by-step shelter interview", es: "Entrevista amable paso a paso del refugio" },
        impact: { en: "Warm onboarding", es: "Guía cercana" },
      },
    ],
  },
  {
    id: "match-priority",
    question: {
      en: "What should the top match highlight first on each puppy card?",
      es: "¿Qué debería destacar primero en la ficha del perro compatible?",
    },
    options: [
      {
        id: "why-match",
        label: { en: '"Why you match" tags + Mia\'s story', es: 'Etiquetas "Por qué encajáis" + historia de Mia' },
        impact: { en: "High trust", es: "Alta confianza" },
      },
      {
        id: "vet-ready",
        label: { en: "Vet-checked status & neighborhood distance", es: "Estado veterinario y distancia por barrio" },
        impact: { en: "Ruzafa / Turia", es: "Ruzafa / Turia" },
      },
      {
        id: "meet-now",
        label: { en: "One-tap weekend meet-and-greet slot", es: "Cita en un toque para conocerlo el finde" },
        impact: { en: "Fast adoption", es: "Adopción ágil" },
      },
    ],
  },
];

const CONFIRM_PAUSE_MS = 1350;
const CONFIRM_SKIP_GUARD_MS = 240;

export interface GrillMeWidgetProps {
  lang: Lang;
  disabled?: boolean;
  title?: BiText;
  questions?: GrillQuestion[];
  onQuestionActive?: (questionIndex: number, questionId: string) => void;
  onAnswer?: (questionId: string, optionId: string) => void;
  onComplete: (answers: Record<string, string>) => void;
  ref?: Ref<WidgetKeyHandle>;
}

export function GrillMeWidget({
  lang,
  disabled = false,
  title,
  questions = DEFAULT_GRILL_QUESTIONS,
  onQuestionActive,
  onAnswer,
  onComplete,
  ref,
}: GrillMeWidgetProps) {
  const isMobile = useIsTouchMobile();
  const [qIndex, setQIndex] = useState(0);
  const [optIndex, setOptIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [confirmedPick, setConfirmedPick] = useState<{
    questionId: string;
    optionId: string;
    nextAnswers: Record<string, string>;
    pickedAt: number;
  } | null>(null);

  const emptyDoneRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  const onQuestionActiveRef = useRef(onQuestionActive);
  const advanceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    onQuestionActiveRef.current = onQuestionActive;
  }, [onQuestionActive]);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (questions.length === 0 && !emptyDoneRef.current) {
      emptyDoneRef.current = true;
      onCompleteRef.current({});
    }
  }, [questions.length]);

  const currentQ = questions[qIndex];
  const currentQId = currentQ?.id;
  const optionCount = currentQ?.options.length ?? 0;

  useEffect(() => {
    if (currentQId) {
      onQuestionActiveRef.current?.(qIndex, currentQId);
    }
  }, [qIndex, currentQId]);

  const clearPendingAdvance = () => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  };

  const finalizePick = (nextAnswers: Record<string, string>, fromIndex: number) => {
    clearPendingAdvance();
    setConfirmedPick(null);
    if (fromIndex + 1 < questions.length) {
      setQIndex(fromIndex + 1);
      setOptIndex(0);
    } else {
      onCompleteRef.current(nextAnswers);
    }
  };

  // Pause auto-advance timer while disabled (e.g. Chapter Map open) and resume cleanly when unpaused
  useEffect(() => {
    if (!confirmedPick) return;
    if (disabled) {
      clearPendingAdvance();
      return;
    }
    const capturedIndex = qIndex;
    const capturedAnswers = confirmedPick.nextAnswers;
    const elapsed = performance.now() - confirmedPick.pickedAt;
    const remaining = Math.max(320, CONFIRM_PAUSE_MS - elapsed);
    advanceTimerRef.current = window.setTimeout(() => {
      advanceTimerRef.current = null;
      setConfirmedPick(null);
      if (capturedIndex + 1 < questions.length) {
        setQIndex(capturedIndex + 1);
        setOptIndex(0);
      } else {
        onCompleteRef.current(capturedAnswers);
      }
    }, remaining);
    return () => clearPendingAdvance();
  }, [confirmedPick, disabled, qIndex, questions.length]);

  const chooseOption = (idx: number) => {
    if (disabled || !currentQ || idx < 0 || idx >= currentQ.options.length) return;
    if (confirmedPick) {
      if (performance.now() - confirmedPick.pickedAt >= CONFIRM_SKIP_GUARD_MS) {
        finalizePick(confirmedPick.nextAnswers, qIndex);
      }
      return;
    }
    const picked = currentQ.options[idx];
    audio.sfx.enter();
    const nextAnswers = { ...answers, [currentQ.id]: picked.id };
    setAnswers(nextAnswers);
    setOptIndex(idx);
    setConfirmedPick({
      questionId: currentQ.id,
      optionId: picked.id,
      nextAnswers,
      pickedAt: performance.now(),
    });
    onAnswer?.(currentQ.id, picked.id);
  };

  useImperativeHandle(
    ref,
    () => ({
      onKey: (key, _shift, repeat) => {
        if (!currentQ) return false;
        if (confirmedPick) {
          if ((key === "Enter" || key === " ") && !repeat) {
            if (performance.now() - confirmedPick.pickedAt >= CONFIRM_SKIP_GUARD_MS) {
              finalizePick(confirmedPick.nextAnswers, qIndex);
            }
            return true;
          }
          return key === "ArrowDown" || key === "ArrowUp" || /^[1-4]$/.test(key);
        }
        if (key === "ArrowDown") {
          setOptIndex((i) => (i + 1) % optionCount);
          audio.sfx.tick();
          return true;
        }
        if (key === "ArrowUp") {
          setOptIndex((i) => (i - 1 + optionCount) % optionCount);
          audio.sfx.tick();
          return true;
        }
        if (/^[1-4]$/.test(key)) {
          const idx = Number(key) - 1;
          if (idx < optionCount) {
            setOptIndex(idx);
            chooseOption(idx);
            return true;
          }
        }
        if ((key === "Enter" || key === " ") && !repeat) {
          chooseOption(optIndex);
          return true;
        }
        if ((key === "Escape" || key === "ArrowLeft") && qIndex > 0) {
          clearPendingAdvance();
          setConfirmedPick(null);
          setQIndex((q) => Math.max(0, q - 1));
          setOptIndex(0);
          audio.sfx.tick();
          return true;
        }
        return false;
      },
      onPrimary: () => chooseOption(optIndex),
    }),
  );

  if (!currentQ) return null;

  return (
    <div className="iterm-card">
      <div className="iterm-card-head">
        <span className="iterm-card-title">
          <MessageSquareQuote size={15} />
          {resolveBiText(title, lang, lang === "es" ? "/grill-me · Entrevista de diseño" : "/grill-me · Spec Interview")}
        </span>
        <span className={`iterm-pill ${confirmedPick ? "ok" : "warn"}`}>
          {confirmedPick
            ? lang === "es"
              ? "✓ Elegido"
              : "✓ Selected"
            : `${qIndex + 1} / ${questions.length}`}
        </span>
      </div>

      {Object.keys(answers).length > 0 && qIndex > 0 && (
        <div className="iterm-chip-row">
          {questions.slice(0, qIndex).map((q) => {
            const picked = q.options.find((o) => o.id === answers[q.id]);
            if (!picked) return null;
            return (
              <span key={q.id} className="iterm-pill ok">
                ✓ {resolveBiText(picked.impact ?? picked.label, lang)}
              </span>
            );
          })}
        </div>
      )}

      {/* The terminal scrolls the question into view, but never at the cost of the answers: on a
          short screen the first answer sits right under the title bar, not cut off by it. */}
      <p className="iterm-grill-q" data-term-anchor="true">
        {resolveBiText(currentQ.question, lang)}
      </p>

      <div
        className="iterm-grill-options"
        role="radiogroup"
        aria-label={resolveBiText(currentQ.question, lang)}
        data-term-next={confirmedPick ? undefined : "true"}
      >
        {currentQ.options.map((opt, idx) => {
          const active = idx === optIndex;
          const isConfirmed =
            confirmedPick?.questionId === currentQ.id && confirmedPick.optionId === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active || isConfirmed}
              className={`iterm-grill-opt ${active ? "active" : ""}`}
              style={
                isConfirmed
                  ? {
                      borderColor: "#4ade80",
                      background: "rgb(34 197 94 / 0.2)",
                      color: "#ecfdf5",
                      boxShadow: "0 0 14px rgb(74 222 128 / 0.28)",
                    }
                  : confirmedPick
                    ? { opacity: 0.48 }
                    : undefined
              }
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                if (!confirmedPick) {
                  setOptIndex(idx);
                  chooseOption(idx);
                } else if (performance.now() - confirmedPick.pickedAt >= CONFIRM_SKIP_GUARD_MS) {
                  finalizePick(confirmedPick.nextAnswers, qIndex);
                }
              }}
            >
              <span className="iterm-kbd">{isConfirmed ? "✓" : idx + 1}</span>
              <span>{resolveBiText(opt.label, lang)}</span>
              {isConfirmed ? (
                <span className="iterm-pill ok" style={{ marginLeft: "auto" }}>
                  {lang === "es" ? "✓ Elegido" : "✓ Selected"}
                </span>
              ) : (
                <>
                  {opt.impact && <span className="iterm-grill-impact">{resolveBiText(opt.impact, lang)}</span>}
                  {active && !confirmedPick && <span className="inline-key glow">⏎</span>}
                </>
              )}
            </button>
          );
        })}
      </div>

      <p className="iterm-subhint">
        {confirmedPick
          ? isMobile
            ? lang === "es"
              ? "✓ Respuesta guardada · Toca para continuar ya"
              : "✓ Choice locked · Tap to continue right away"
            : lang === "es"
              ? "✓ Respuesta guardada · Pulsa ⏎ Enter para continuar ya"
              : "✓ Choice locked · Press ⏎ Enter to continue right away"
          : isMobile
            ? lang === "es"
              ? "Toca una opción arriba para responder"
              : "Tap an option above to answer"
            : lang === "es"
              ? `↑/↓ o 1-${optionCount} Elegir · ⏎ Enter Confirmar`
              : `↑/↓ or 1-${optionCount} Pick · ⏎ Enter Confirm`}
      </p>
    </div>
  );
}
