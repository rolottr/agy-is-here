"use client";

import { CheckCircle2, Cpu, Gauge } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type Ref } from "react";
import { audio } from "../../engine/audio";
import type { Lang } from "../../engine/i18n";
import { useIsTouchMobile } from "../useIsTouchMobile";
import type { WidgetKeyHandle } from "./SlashMenuWidget";
import {
  classifyBrainVibe,
  EFFORT_LEVELS,
  MODEL_SPECS,
  type BrainVibe,
  type EffortLevel,
  type ModelId,
} from "./types";

export interface ModelPickerWidgetProps {
  lang: Lang;
  initialModel?: ModelId;
  initialEffort?: EffortLevel;
  recommendedModel?: ModelId;
  recommendedEffort?: EffortLevel;
  onPreview?: (model: ModelId, effort: EffortLevel) => void;
  /** Reports whether Enter would lock in now (both test drives done and a build brain picked). */
  onPrimaryReadyChange?: (ready: boolean) => void;
  onConfirm: (result: { model: ModelId; effort: EffortLevel; speedScore: number; depthScore: number }) => void;
  ref?: Ref<WidgetKeyHandle>;
}

const EFFORT_DELTA: Record<EffortLevel, { speed: number; depth: number; label: { en: string; es: string } }> = {
  low: { speed: 12, depth: -16, label: { en: "Low", es: "Bajo" } },
  medium: { speed: 0, depth: 0, label: { en: "Medium", es: "Medio" } },
  high: { speed: -14, depth: 12, label: { en: "High", es: "Alto" } },
};

const BUILD_BRAINS = new Set<ModelId>(["Gemini 4 Neon", "Gemini 4 Carbon", "Orchestrator"]);

const VIBE_PILL: Record<BrainVibe, { en: string; es: string; cls: string }> = {
  turbo: { en: "⚡ TURBO SPEED", es: "⚡ VELOCIDAD TURBO", cls: "turbo" },
  deep: { en: "🧠 DEEP THINKING", es: "🧠 PENSANDO A FONDO", cls: "deep" },
  balanced: { en: "✨ READY TO BUILD", es: "✨ LISTO PARA CREAR", cls: "balanced" },
};

function computeMetrics(modelId: ModelId, effort: EffortLevel) {
  const spec = MODEL_SPECS.find((m) => m.id === modelId) ?? MODEL_SPECS[0];
  const delta = EFFORT_DELTA[effort];
  const speedScore = Math.max(20, Math.min(100, spec.baseSpeed + delta.speed));
  const depthScore = Math.max(25, Math.min(100, spec.baseDepth + delta.depth));
  const tokSec = Math.round(spec.tokensPerSec * (effort === "low" ? 1.25 : effort === "high" ? 0.78 : 1));
  return { spec, speedScore, depthScore, tokSec };
}

function isTurboChoice(model: ModelId, effort: EffortLevel): boolean {
  return classifyBrainVibe(model, effort) === "turbo";
}

function isDeepChoice(model: ModelId, effort: EffortLevel): boolean {
  return classifyBrainVibe(model, effort) === "deep";
}

export function ModelPickerWidget({
  lang,
  initialModel = "Gemini 4 Neon",
  initialEffort = "medium",
  recommendedModel = "Gemini 4 Carbon",
  recommendedEffort = "high",
  onPreview,
  onPrimaryReadyChange,
  onConfirm,
  ref,
}: ModelPickerWidgetProps) {
  const isMobile = useIsTouchMobile();
  const [modelIdx, setModelIdx] = useState(() =>
    Math.max(0, MODEL_SPECS.findIndex((m) => m.id === initialModel)),
  );
  const [effortIdx, setEffortIdx] = useState(() =>
    Math.max(0, EFFORT_LEVELS.indexOf(initialEffort)),
  );
  const [triedTurbo, setTriedTurbo] = useState(false);
  const [triedDeep, setTriedDeep] = useState(false);
  const [switchCount, setSwitchCount] = useState(0);
  const [nudge, setNudge] = useState<"turbo" | "deep" | "build" | null>(null);
  const nudgeRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (nudge) {
      nudgeRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [nudge]);

  const activeModel = MODEL_SPECS[modelIdx] ?? MODEL_SPECS[0];
  const activeEffort = EFFORT_LEVELS[effortIdx] ?? "medium";
  const { speedScore, depthScore, tokSec } = computeMetrics(activeModel.id, activeEffort);
  const activeVibe = classifyBrainVibe(activeModel.id, activeEffort);
  const vibeBadge = VIBE_PILL[activeVibe];

  const testedEnough = (triedTurbo && triedDeep) || switchCount >= 2;
  const onBuildBrain = BUILD_BRAINS.has(activeModel.id);
  const canLockIn = testedEnough && onBuildBrain;

  useEffect(() => {
    onPrimaryReadyChange?.(canLockIn);
  }, [canLockIn, onPrimaryReadyChange]);

  const applySelection = (nextModelIdx: number, nextEffortIdx: number) => {
    const wrappedModel = (nextModelIdx + MODEL_SPECS.length) % MODEL_SPECS.length;
    const wrappedEffort = (nextEffortIdx + EFFORT_LEVELS.length) % EFFORT_LEVELS.length;
    const nextModel = MODEL_SPECS[wrappedModel].id;
    const nextEffort = EFFORT_LEVELS[wrappedEffort];

    const changed = wrappedModel !== modelIdx || wrappedEffort !== effortIdx;
    setModelIdx(wrappedModel);
    setEffortIdx(wrappedEffort);
    setNudge(null);

    if (changed) {
      setSwitchCount((c) => c + 1);
    }
    const nextTurbo = triedTurbo || isTurboChoice(nextModel, nextEffort);
    const nextDeep = triedDeep || isDeepChoice(nextModel, nextEffort);
    if (nextTurbo !== triedTurbo) setTriedTurbo(true);
    if (nextDeep !== triedDeep) setTriedDeep(true);

    audio.sfx.tick();
    onPreview?.(nextModel, nextEffort);
  };

  const updateModel = (nextIdx: number) => {
    applySelection(nextIdx, effortIdx);
  };

  const updateEffort = (nextIdx: number) => {
    applySelection(modelIdx, nextIdx);
  };

  const selectPreset = (modelId: ModelId, effort: EffortLevel) => {
    const mIdx = MODEL_SPECS.findIndex((m) => m.id === modelId);
    const eIdx = EFFORT_LEVELS.indexOf(effort);
    if (mIdx >= 0 && eIdx >= 0) {
      applySelection(mIdx, eIdx);
    }
  };

  const confirm = () => {
    if (!testedEnough) {
      audio.sfx.pop();
      setNudge(!triedTurbo ? "turbo" : "deep");
      return;
    }
    if (!onBuildBrain) {
      audio.sfx.pop();
      setNudge("build");
      return;
    }
    audio.sfx.enter();
    onConfirm({
      model: activeModel.id,
      effort: activeEffort,
      speedScore,
      depthScore,
    });
  };

  useImperativeHandle(
    ref,
    () => ({
      onKey: (key, shift, repeat) => {
        if (key === "ArrowDown") {
          updateModel(modelIdx + 1);
          return true;
        }
        if (key === "ArrowUp") {
          updateModel(modelIdx - 1);
          return true;
        }
        if (key === "ArrowRight" || (key === "Tab" && !shift && !repeat)) {
          updateEffort(effortIdx + 1);
          return true;
        }
        if (key === "ArrowLeft" || (key === "Tab" && shift && !repeat)) {
          updateEffort(effortIdx - 1);
          return true;
        }
        if (/^[1-4]$/.test(key)) {
          updateModel(Number(key) - 1);
          return true;
        }
        if (key === "Enter" && !repeat) {
          confirm();
          return true;
        }
        return false;
      },
      onPrimary: confirm,
    }),
  );

  const nudgeMessage =
    nudge === "turbo"
      ? lang === "es"
        ? "Primero prueba ⚡ Velocidad Turbo (Gemini 4 Hydrogen o esfuerzo Bajo) y mira a Agy despegar."
        : "First test-drive ⚡ Turbo Speed (Gemini 4 Hydrogen or Low effort) and watch Agy zoom!"
      : nudge === "deep"
        ? lang === "es"
          ? "Ahora prueba 🧠 Pensar a Fondo (Gemini 4 Carbon + esfuerzo Alto) y mira pensar a Agy."
          : "Now test-drive 🧠 Deep Thinking (Gemini 4 Carbon + High effort) and watch Agy think hard!"
        : nudge === "build"
          ? isMobile
            ? lang === "es"
              ? "Toca un cerebro constructor (Neon, Carbon u Orchestrator) y toca Fijar."
              : "Tap a build brain (Neon, Carbon, or Orchestrator) and tap Lock In!"
            : lang === "es"
              ? "Elige un cerebro constructor (Neon, Carbon u Orchestrator) y pulsa Enter para fijarlo."
              : "Switch to a build brain (Neon, Carbon, or Orchestrator) and press Enter to lock it in!"
          : null;

  return (
    <div className="iterm-card iterm-model-card" data-term-anchor="true">
      <div className="iterm-card-head">
        <span className="iterm-card-title">
          <Cpu size={15} />
          /model &amp; /effort
        </span>
        <span className={`iterm-pill iterm-vibe-pill ${vibeBadge.cls}`}>
          {vibeBadge[lang]}
        </span>
      </div>

      <div
        className="iterm-testdrive"
        aria-label={lang === "es" ? "Prueba de 3 pasos del cerebro" : "3-step brain test-drive"}
      >
        <button
          type="button"
          className={`iterm-td-step ${triedTurbo ? "done" : nudge === "turbo" ? "pulse" : "next"}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation();
            selectPreset("Gemini 4 Hydrogen", "low");
          }}
        >
          <span className="iterm-td-num">{triedTurbo ? <CheckCircle2 size={13} /> : "1"}</span>
          <span>{lang === "es" ? "⚡ Velocidad Turbo" : "⚡ Try Turbo Speed"}</span>
        </button>

        <button
          type="button"
          className={`iterm-td-step ${triedDeep ? "done" : triedTurbo || nudge === "deep" ? "next" : ""} ${nudge === "deep" ? "pulse" : ""}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation();
            selectPreset("Gemini 4 Carbon", "high");
          }}
        >
          <span className="iterm-td-num">{triedDeep ? <CheckCircle2 size={13} /> : "2"}</span>
          <span>{lang === "es" ? "🧠 Pensar a Fondo" : "🧠 Try Deep Thinking"}</span>
        </button>

        <button
          type="button"
          className={`iterm-td-step ${canLockIn ? "ready" : testedEnough ? "next" : ""} ${nudge === "build" ? "pulse" : ""}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation();
            if (canLockIn) {
              confirm();
            } else if (testedEnough) {
              selectPreset(recommendedModel, recommendedEffort);
            } else {
              confirm();
            }
          }}
        >
          <span className="iterm-td-num">{canLockIn ? "⏎" : "3"}</span>
          <span>{lang === "es" ? "✨ Fijar Cerebro" : "✨ Lock In Build Brain"}</span>
        </button>
      </div>

      {nudgeMessage && <p ref={nudgeRef} className="iterm-td-nudge">{nudgeMessage}</p>}

      <div className="iterm-model-grid" role="radiogroup" aria-label={lang === "es" ? "Seleccionar modelo" : "Select model"}>
        {MODEL_SPECS.map((m, idx) => {
          const active = idx === modelIdx;
          const isRec = recommendedModel === m.id;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={active}
              className={`iterm-model-row ${active ? "active" : ""}`}
              style={{ "--model-accent": m.accent } as CSSProperties}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                updateModel(idx);
              }}
            >
              <span className="iterm-kbd">{idx + 1}</span>
              <span>
                <span className="iterm-model-name">
                  {active ? "▸ " : ""}
                  {m.id}
                </span>
                <span className="iterm-model-tag">{m.tagline[lang]}</span>
              </span>
              <span className={`iterm-pill ${isRec ? "warn" : ""}`}>
                {isRec ? "★ Ideal" : m.badge[lang]}
              </span>
            </button>
          );
        })}
      </div>

      <div className="iterm-effort-bar" role="radiogroup" aria-label={lang === "es" ? "Nivel de esfuerzo" : "Effort level"}>
        <span className="dim">
          <Gauge size={13} style={{ display: "inline", verticalAlign: "-2px", marginRight: 5 }} />
          /effort:
        </span>
        {EFFORT_LEVELS.map((lvl, idx) => {
          const active = idx === effortIdx;
          const isRec = recommendedEffort === lvl;
          return (
            <button
              key={lvl}
              type="button"
              role="radio"
              aria-checked={active}
              className={`iterm-effort-btn ${active ? "active" : ""}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                updateEffort(idx);
              }}
            >
              {EFFORT_DELTA[lvl].label[lang]}
              {isRec ? " ★" : ""}
            </button>
          );
        })}
        <button
          type="button"
          className={`iterm-lock-btn ${canLockIn ? "ready" : ""}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation();
            confirm();
          }}
        >
          {canLockIn
            ? lang === "es"
              ? "Fijar ⏎"
              : "Lock In ⏎"
            : lang === "es"
              ? `Prueba (${Math.min(switchCount, 2)}/2)`
              : `Test (${Math.min(switchCount, 2)}/2)`}
        </button>
      </div>

      <div className="iterm-bench">
        <div>
          <div className="iterm-meter-label">
            <span>{lang === "es" ? "Velocidad" : "Speed"}</span>
            <span>{tokSec} tok/s</span>
          </div>
          <div className="iterm-meter-track">
            <div
              className="iterm-meter-fill"
              style={{ width: `${speedScore}%`, backgroundColor: "#22d3ee" }}
            />
          </div>
        </div>
        <div>
          <div className="iterm-meter-label">
            <span>{lang === "es" ? "Profundidad" : "Reasoning Depth"}</span>
            <span>{depthScore}/100</span>
          </div>
          <div className="iterm-meter-track">
            <div
              className="iterm-meter-fill"
              style={{ width: `${depthScore}%`, backgroundColor: activeModel.accent }}
            />
          </div>
        </div>
      </div>

      <p className="iterm-subhint">
        {isMobile
          ? lang === "es"
            ? "Toca modelo y esfuerzo · Prueba ⚡ Turbo y 🧠 Profundo · Toca Fijar"
            : "Tap a model & effort · Try ⚡ Turbo & 🧠 Deep · Tap Lock In"
          : lang === "es"
            ? "↑/↓ o 1-4 Modelo · ←/→ o ⇥ Tab Esfuerzo · Prueba rápido y profundo · ⏎ Enter Fijar"
            : "↑/↓ or 1-4 Model · ←/→ or ⇥ Tab Effort · Try fast & deep · ⏎ Enter Lock In"}
      </p>
    </div>
  );
}
