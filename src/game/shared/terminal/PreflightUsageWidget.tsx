"use client";

import { Activity, CheckCircle2, FolderUp, Rocket } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { audio } from "../../engine/audio";
import type { Lang } from "../../engine/i18n";
import { useIsTouchMobile } from "../useIsTouchMobile";
import type { WidgetKeyHandle } from "./SlashMenuWidget";
import { resolveBiText, type BiText, type PreflightCheck } from "./types";

export const DEFAULT_PREFLIGHT_CHECKS: PreflightCheck[] = [
  { id: "tsc", cmd: "npx tsc --noEmit", detail: { en: "0 type errors", es: "0 errores de tipos" } },
  { id: "lint", cmd: "npm run lint", detail: { en: "0 warnings", es: "0 avisos" } },
  { id: "i18n", cmd: "check:bilingual", detail: { en: "EN/ES/VAL parity 100%", es: "Paridad EN/ES/VAL 100%" } },
  { id: "mcp", cmd: "check:vet-mcp", detail: { en: "40/40 vet passports synced", es: "40/40 pasaportes vet. sincronizados" } },
  { id: "bundle", cmd: "next build (static export)", detail: { en: "142 KB gzipped", es: "142 KB comprimido" } },
];

export interface PreflightUsageWidgetProps {
  lang: Lang;
  quotaPct?: number;
  outputDir?: string;
  headlessCommand?: BiText;
  checks?: PreflightCheck[];
  disabled?: boolean;
  onPreflightReady?: (outputDir: string) => void;
  onComplete: (result: { outputDir: string; quotaPct: number; checksPassed: number }) => void;
  ref?: Ref<WidgetKeyHandle>;
}

export function PreflightUsageWidget({
  lang,
  quotaPct = 34,
  outputDir: outputDirProp,
  headlessCommand,
  checks = DEFAULT_PREFLIGHT_CHECKS,
  disabled = false,
  onPreflightReady,
  onComplete,
  ref,
}: PreflightUsageWidgetProps) {
  const outputDir = outputDirProp ?? (lang === "es" ? "dist/huellas" : "dist/paws");
  const isMobile = useIsTouchMobile();
  const [running, setRunning] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  const timerRef = useRef<number | null>(null);
  const disabledRef = useRef(disabled);
  const onPreflightReadyRef = useRef(onPreflightReady);

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  useEffect(() => {
    onPreflightReadyRef.current = onPreflightReady;
  }, [onPreflightReady]);

  const ready = doneCount >= checks.length;

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, []);

  const runPreflight = () => {
    if (running) return;
    if (ready) {
      audio.sfx.enter();
      onComplete({
        outputDir,
        quotaPct,
        checksPassed: checks.length,
      });
      return;
    }
    setRunning(true);
    setDoneCount(0);
    audio.sfx.enter();
    let count = 0;
    timerRef.current = window.setInterval(() => {
      if (disabledRef.current) return;
      count += 1;
      setDoneCount(count);
      audio.sfx.pop();
      if (count >= checks.length) {
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setRunning(false);
        audio.sfx.chime();
        onPreflightReadyRef.current?.(outputDir);
      }
    }, 460);
  };

  useImperativeHandle(
    ref,
    () => ({
      onKey: (key, _shift, repeat) => {
        if (running) {
          return key === "Enter" || key === " " || key === "Tab" || key.startsWith("Arrow");
        }
        if ((key === "Enter" || key === " ") && !repeat) {
          runPreflight();
          return true;
        }
        return false;
      },
      onPrimary: runPreflight,
    }),
  );

  const cmdText = resolveBiText(
    headlessCommand,
    lang,
    lang === "es"
      ? `agy -p "Ejecuta la comprobación previa de producción y exporta ${outputDir} para Vercel Drop"`
      : `agy -p "Run production pre-flight & export ${outputDir} for Vercel Drop"`,
  );

  const fastQuotaPct = Math.min(100, Math.max(5, Math.round(quotaPct * 0.53)));
  const deepQuotaPct = Math.min(100, Math.max(10, Math.round(quotaPct * 1.2)));

  return (
    <div className="iterm-card">
      <div className="iterm-card-head">
        <span className="iterm-card-title">
          <Activity size={15} />
          /usage &amp; agy -p
        </span>
        <span className="iterm-pill ok">
          {lang === "es" ? "Plan Pro" : "Plan"} · {100 - quotaPct}% {lang === "es" ? "libre" : "left"}
        </span>
      </div>

      <div className="iterm-usage-grid">
        <div className="iterm-usage-tile">
          <div className="iterm-meter-label">
            <span>{lang === "es" ? "Cuota diaria" : "Daily Quota"}</span>
            <span>{quotaPct}%</span>
          </div>
          <div className="iterm-meter-track">
            <div className="iterm-meter-fill" style={{ width: `${quotaPct}%`, backgroundColor: "#4ade80" }} />
          </div>
        </div>
        <div className="iterm-usage-tile">
          <div className="iterm-meter-label">
            <span>Neon / Hydrogen</span>
            <span>{fastQuotaPct}%</span>
          </div>
          <div className="iterm-meter-track">
            <div className="iterm-meter-fill" style={{ width: `${fastQuotaPct}%`, backgroundColor: "#38bdf8" }} />
          </div>
        </div>
        <div className="iterm-usage-tile">
          <div className="iterm-meter-label">
            <span>Gemini 4 Carbon</span>
            <span>{deepQuotaPct}%</span>
          </div>
          <div className="iterm-meter-track">
            <div className="iterm-meter-fill" style={{ width: `${deepQuotaPct}%`, backgroundColor: "#c084fc" }} />
          </div>
        </div>
      </div>

      <div className="iterm-code-box">
        <span className="ps1">$</span> {cmdText}
      </div>

      <div className="iterm-checklist">
        {checks.map((c, idx) => {
          const done = doneCount > idx;
          const busy = running && doneCount === idx;
          return (
            <div key={c.id} className={`iterm-check-row ${done ? "done" : busy ? "busy" : ""}`}>
              <span>
                {done ? (
                  <CheckCircle2 size={14} color="#4ade80" />
                ) : busy ? (
                  <span className="spinner" />
                ) : (
                  <span className="dim">{idx + 1}.</span>
                )}
              </span>
              <code>{c.cmd}</code>
              <span className="iterm-check-file">{resolveBiText(c.detail, lang)}</span>
            </div>
          );
        })}
      </div>

      {ready && (
        <div className="iterm-drop-ready">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontWeight: 700 }}>
            <FolderUp size={16} color="#4ade80" />
            {outputDir}/ {lang === "es" ? "listo para Vercel Drop" : "ready for Vercel Drop"}
          </span>
          <span className="iterm-pill ok">vercel.com/drop</span>
        </div>
      )}

      <div className="iterm-decision-row">
        <button
          type="button"
          className="iterm-decision-btn allow active"
          disabled={running}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation();
            runPreflight();
          }}
        >
          <Rocket size={14} />
          {running
            ? lang === "es"
              ? `Comprobando (${doneCount}/${checks.length})…`
              : `Running pre-flight (${doneCount}/${checks.length})…`
            : ready
              ? lang === "es"
                ? `Enviar ${outputDir}/ a Vercel Drop`
                : `Deploy ${outputDir}/ with Vercel Drop`
              : lang === "es"
                ? "Ejecutar comprobación agy -p"
                : "Run agy -p pre-flight"}
          <span className="inline-key glow">⏎ Enter</span>
        </button>
      </div>

      <p className="iterm-subhint">
        {isMobile
          ? lang === "es"
            ? "Toca el botón para ejecutar la comprobación y abrir Vercel Drop"
            : "Tap the button to run pre-flight & open Vercel Drop"
          : lang === "es"
            ? "⏎ Enter Ejecutar comprobación sin interfaz y preparar carpeta para Vercel Drop"
            : "⏎ Enter Run headless pre-flight & export bundle for Vercel Drop"}
      </p>
    </div>
  );
}
