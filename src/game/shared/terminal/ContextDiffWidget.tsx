"use client";

import { FileDiff, Gauge, Minimize2, Sparkles } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { audio } from "../../engine/audio";
import type { Lang } from "../../engine/i18n";
import { isDialogOverlayOpen } from "../InteractiveTerminal";
import { useDoubleTap, useIsTouchMobile } from "../useIsTouchMobile";
import type { WidgetKeyHandle } from "./SlashMenuWidget";
import { resolveBiText, type BiText, type DiffLine } from "./types";

export const DEFAULT_DIFF_LINES: DiffLine[] = [
  { type: "hunk", text: "@@ -18,7 +18,11 @@ export function AdoptionTracker({ dogs }: Props)" },
  { type: "ctx", oldLine: 18, newLine: 18, text: "  const [filter, setFilter] = useState<Status>('all');" },
  {
    type: "del",
    oldLine: 19,
    text: {
      en: "  const visible = dogs; // TODO: filter by foster/adopt status",
      es: "  const visible = dogs; // PENDIENTE: filtrar por acogida o adopción",
    },
  },
  {
    type: "add",
    newLine: 19,
    text: {
      en: "  // Keep clean adoption & foster status filter after /compact",
      es: "  // Filtro limpio de estado de adopción y acogida tras /compact",
    },
  },
  { type: "add", newLine: 20, text: "  const visible = useMemo(" },
  { type: "add", newLine: 21, text: "    () => (filter === 'all' ? dogs : dogs.filter((d) => d.status === filter))," },
  { type: "add", newLine: 22, text: "    [dogs, filter]," },
  { type: "add", newLine: 23, text: "  );" },
  { type: "ctx", oldLine: 20, newLine: 24, text: "  return <TrackerGrid dogs={visible} onFilter={setFilter} />;" },
];

export interface ContextDiffWidgetProps {
  lang: Lang;
  chapter?: number;
  disabled?: boolean;
  initialContextPct?: number;
  compactedContextPct?: number;
  btwQuestion?: BiText;
  btwAnswer?: BiText;
  diffFile?: string;
  diffLines?: DiffLine[];
  onCompacted?: (pct: number) => void;
  onComplete: (result: { usedBtw: boolean; compactedPct: number; diffApproved: boolean }) => void;
  ref?: Ref<WidgetKeyHandle>;
}

const DEFAULT_BTW_QUESTION: { en: string; es: string } = {
  en: "/btw Does /compact keep our AGENTS.md rules and adoption tracker state?",
  es: "/btw ¿/compact conserva nuestras reglas de AGENTS.md y el estado del panel de adopción?",
};

const DEFAULT_BTW_ANSWER: { en: string; es: string } = {
  en: "Yes — /compact summarizes all 48 turns of today's chat thread into crisp decisions while keeping AGENTS.md and active files intact. (+0% context added)",
  es: "Sí: /compact resume los 48 turnos del hilo de chat de hoy en decisiones clave, manteniendo AGENTS.md y los archivos activos intactos. (+0% contexto añadido)",
};

export function ContextDiffWidget({
  lang,
  chapter = 7,
  disabled = false,
  initialContextPct = 88,
  compactedContextPct = 24,
  btwQuestion,
  btwAnswer,
  diffFile = "components/AdoptionTracker.tsx",
  diffLines = DEFAULT_DIFF_LINES,
  onCompacted,
  onComplete,
  ref,
}: ContextDiffWidgetProps) {
  const isMobile = useIsTouchMobile();
  const [stage, setStage] = useState<"high" | "btw" | "compacted" | "diff">("high");
  const [contextPct, setContextPct] = useState(initialContextPct);
  const [usedBtw, setUsedBtw] = useState(false);
  const [customBtw, setCustomBtw] = useState("");
  const [submittedBtw, setSubmittedBtw] = useState<string | null>(null);
  const [customAnswer, setCustomAnswer] = useState<string | null>(null);
  const [btwChecking, setBtwChecking] = useState(false);
  const [btwNudge, setBtwNudge] = useState<string | null>(null);

  const diffRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const disabledRef = useRef(disabled);

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const defaultQEn = resolveBiText(btwQuestion, "en", DEFAULT_BTW_QUESTION.en);
  const defaultQEs = resolveBiText(btwQuestion, "es", DEFAULT_BTW_QUESTION.es);
  const defaultQText = lang === "es" ? defaultQEs : defaultQEn;
  const defaultQCleanEn = defaultQEn.replace(/^\/btw\s*/i, "").trim();
  const defaultQCleanEs = defaultQEs.replace(/^\/btw\s*/i, "").trim();
  const defaultQClean = lang === "es" ? defaultQCleanEs : defaultQCleanEn;
  const defaultAText = resolveBiText(btwAnswer, lang, DEFAULT_BTW_ANSWER[lang]);

  const displayedQ = submittedBtw ?? defaultQText;
  const displayedA = customAnswer ?? defaultAText;

  const submitBtw = async (rawInput?: string) => {
    if (disabledRef.current || btwChecking || stage !== "high") return;
    const typed = (rawInput ?? customBtw).trim();
    const typedClean = typed.replace(/^\/btw\s*/i, "").trim();

    // Empty input or exact match with default EN/ES suggestion -> instant fast-path
    if (!typedClean || typedClean === defaultQCleanEn || typedClean === defaultQCleanEs) {
      setBtwNudge(null);
      setSubmittedBtw(null);
      setCustomAnswer(null);
      setUsedBtw(true);
      setStage("btw");
      audio.sfx.pop();
      return;
    }

    const formatted = typed.startsWith("/btw") ? typed : `/btw ${typed}`;
    setBtwChecking(true);
    setBtwNudge(null);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort("timeout"), 5000);

    let valid = true;
    let reason: string | undefined;
    try {
      const res = await fetch("/api/validate-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: formatted,
          stage: "btw",
          chapter,
          stepHint: defaultQText,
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
        setBtwChecking(false);
      }
    }

    if (controller.signal.aborted && controller.signal.reason !== "timeout") return;

    if (valid) {
      setSubmittedBtw(formatted);
      setCustomAnswer(
        reason ??
          (lang === "es"
            ? "Anotado sin engrosar el hilo: tus 48 turnos siguen listos para /compact. (+0% contexto añadido)"
            : "Answered off-thread: your 48-turn conversation stays untouched for /compact. (+0% context added)"),
      );
      setUsedBtw(true);
      setStage("btw");
      audio.sfx.pop();
    } else {
      audio.sfx.deny();
      setBtwNudge(
        reason ??
          (lang === "es"
            ? "Haz una pregunta breve de código o del proyecto (hemos rellenado la sugerencia; pulsa Enter)."
            : "Ask a short project or dev question (we filled the default — press Enter)."),
      );
      setCustomBtw(defaultQClean);
    }
  };

  const runCompact = () => {
    if (disabledRef.current) return;
    setContextPct(compactedContextPct);
    setStage("compacted");
    audio.sfx.chime();
    onCompacted?.(compactedContextPct);
  };

  const openDiff = () => {
    if (disabledRef.current) return;
    setStage("diff");
    audio.sfx.tick();
  };

  const approveDiff = () => {
    if (disabledRef.current) return;
    audio.sfx.enter();
    onComplete({
      usedBtw,
      compactedPct: contextPct,
      diffApproved: true,
    });
  };

  const advance = () => {
    if (disabledRef.current || btwChecking) return;
    if (stage === "high") void submitBtw();
    else if (stage === "btw") runCompact();
    else if (stage === "compacted") openDiff();
    else approveDiff();
  };

  useImperativeHandle(
    ref,
    () => ({
      onKey: (key, _shift, repeat) => {
        if (disabledRef.current || btwChecking) return key === "Enter" || key === "Tab";

        if (stage === "high") {
          if (key === "Tab" && !repeat) {
            setCustomBtw(defaultQClean);
            setBtwNudge(null);
            audio.sfx.pop();
            return true;
          }
          if (key === "1" && !customBtw) {
            void submitBtw("");
            return true;
          }
          if (key === "Enter" && !repeat) {
            void submitBtw();
            return true;
          }
          if (key === "Backspace" && customBtw.length > 0) {
            setCustomBtw((prev) => prev.slice(0, -1));
            return true;
          }
          if (key.length === 1 && (customBtw.length > 0 || key !== " ")) {
            setCustomBtw((prev) => prev + key);
            setBtwNudge(null);
            audio.sfx.key();
            return true;
          }
          if (key === " " && !repeat && !customBtw) {
            void submitBtw("");
            return true;
          }
          return false;
        }

        if (key === "2") {
          if (stage === "btw") runCompact();
          else audio.sfx.deny();
          return true;
        }
        if (key === "3") {
          if (stage === "compacted") openDiff();
          else audio.sfx.deny();
          return true;
        }
        if (stage === "diff" && (key === "ArrowDown" || key === "ArrowUp")) {
          diffRef.current?.scrollBy({ top: key === "ArrowDown" ? 40 : -40, behavior: "smooth" });
          return true;
        }
        if ((key === "Enter" || key === " " || key === "Tab") && !repeat) {
          advance();
          return true;
        }
        return false;
      },
      onPrimary: advance,
    }),
  );

  const btwDoubleTap = useDoubleTap(
    () => {
      if (disabledRef.current || isDialogOverlayOpen() || btwChecking || stage !== "high") return;
      if (customBtw.trim().length > 0) {
        void submitBtw();
      } else {
        setCustomBtw(defaultQClean);
        setBtwNudge(null);
        audio.sfx.pop();
      }
    },
    { isEnabled: () => !disabledRef.current && !isDialogOverlayOpen() && !btwChecking && stage === "high" },
  );

  const meterColor = contextPct >= 80 ? "#f87171" : contextPct >= 50 ? "#fbbf24" : "#4ade80";
  const tokensK = Math.round((contextPct / 100) * 200);

  return (
    <div className="iterm-card">
      <div className="iterm-card-head">
        <span className="iterm-card-title">
          <Gauge size={15} />
          {lang === "es" ? "Memoria de contexto & /diff" : "Context Memory & /diff"}
        </span>
        <span className={`iterm-pill ${contextPct >= 80 ? "danger" : "ok"}`}>
          {contextPct >= 80
            ? lang === "es"
              ? `48 turnos · ${contextPct}% (${tokensK}k/200k)`
              : `48 turns · ${contextPct}% (${tokensK}k/200k)`
            : lang === "es"
              ? `Resumido · ${contextPct}% (${tokensK}k/200k)`
              : `Summarized · ${contextPct}% (${tokensK}k/200k)`}
        </span>
      </div>

      <div className="iterm-ctx-bar-wrap">
        <div className="iterm-meter-label">
          <span>
            {contextPct >= 80
              ? lang === "es"
                ? "⚠ Mismo hilo de chat todo el día (48 turnos · 88% lleno)"
                : "⚠ Same chat thread all day (48 turns · 88% context full)"
              : lang === "es"
                ? "✓ Hilo largo resumido — memoria limpia y enfocada"
                : "✓ Long thread summarized — sharp, focused memory"}
          </span>
          <span>{contextPct}%</span>
        </div>
        <div className="iterm-meter-track">
          <div className="iterm-meter-fill" style={{ width: `${contextPct}%`, backgroundColor: meterColor }} />
        </div>
      </div>

      {stage === "high" && (
        <div className="iterm-btw-compose" {...btwDoubleTap}>
          <label className="dim" htmlFor="iterm-btw-field" style={{ fontSize: "0.78em", display: "block", marginBottom: 4 }}>
            {isMobile
              ? lang === "es"
                ? "Pregunta rápida con /btw (o escribe la tuya):"
                : "Quick /btw side question (or type your own):"
              : lang === "es"
                ? "Pregunta rápida con /btw (escribe la tuya o pulsa Tab / Enter para la sugerida):"
                : "Quick /btw side question (type your own or press Tab / Enter for the default):"}
          </label>
          <div className="iterm-btw-input-row">
            <span className="iterm-slash-cmd">/btw</span>
            <input
              id="iterm-btw-field"
              ref={inputRef}
              type="text"
              className="iterm-btw-input"
              disabled={disabled || btwChecking}
              value={customBtw}
              placeholder={defaultQClean}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                setCustomBtw(e.target.value);
                setBtwNudge(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Tab") {
                  e.preventDefault();
                  e.stopPropagation();
                  setCustomBtw(defaultQClean);
                  setBtwNudge(null);
                  audio.sfx.pop();
                } else if (e.key === "Enter" && !e.repeat) {
                  e.preventDefault();
                  e.stopPropagation();
                  void submitBtw();
                }
              }}
            />
            {/* Touch (Chapter 7): the 👆👆 mark in the terminal's title bar is the double-tap cue. */}
            {!customBtw && !isMobile && (
              <button
                type="button"
                className="inline-tab-badge iterm-btw-badge"
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  setCustomBtw(defaultQClean);
                  setBtwNudge(null);
                  audio.sfx.pop();
                }}
              >
                ⇥ Tab
              </button>
            )}
          </div>
          {btwChecking && (
            <p className="think" style={{ marginTop: 6, fontSize: "0.84em" }}>
              <span className="spinner" /> {lang === "es" ? "Respondiendo /btw (+0% contexto)…" : "Answering /btw (+0% context)…"}
            </p>
          )}
          {btwNudge && !btwChecking && (
            <p className="warn" style={{ marginTop: 6, fontSize: "0.82em" }}>
              {btwNudge}
            </p>
          )}
        </div>
      )}

      {(stage === "btw" || usedBtw) && (
        <div className="iterm-btw-box">
          <div style={{ color: "#7dd3fc", fontWeight: 700 }}>
            <Sparkles size={13} style={{ display: "inline", verticalAlign: "-2px", marginRight: 5 }} />
            {displayedQ}
          </div>
          <div style={{ marginTop: 4, color: "#e2e8f0" }}>{displayedA}</div>
        </div>
      )}

      {(stage === "compacted" || stage === "diff") && (
        <p className="ok" style={{ fontSize: "0.86em" }}>
          ✓ /compact: {initialContextPct}% → {compactedContextPct}%{" "}
          {lang === "es"
            ? "(hilo de 48 turnos resumido, ruido antiguo eliminado)"
            : "(48-turn thread summarized, old chatter cleared)"}
        </p>
      )}

      {stage === "diff" && (
        <div className="iterm-diff-box" ref={diffRef} aria-label={`Diff ${diffFile}`}>
          <div className="iterm-diff-line hunk">
            <span className="iterm-diff-ln" />
            <span className="iterm-diff-ln" />
            <span> </span>
            <span>
              <FileDiff size={12} style={{ display: "inline", verticalAlign: "-2px", marginRight: 5 }} />
              {diffFile}
            </span>
          </div>
          {diffLines.map((line, i) => (
            <div key={i} className={`iterm-diff-line ${line.type}`}>
              <span className="iterm-diff-ln">{line.oldLine ?? ""}</span>
              <span className="iterm-diff-ln">{line.newLine ?? ""}</span>
              <span>{line.type === "add" ? "+" : line.type === "del" ? "-" : " "}</span>
              <span>{resolveBiText(line.text, lang)}</span>
            </div>
          ))}
        </div>
      )}

      <div className="iterm-decision-row">
        {stage === "high" && (
          <button
            type="button"
            className="iterm-decision-btn allow active"
            disabled={btwChecking}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              void submitBtw();
            }}
          >
            <span className="iterm-kbd">1</span>
            {lang === "es" ? "Preguntar con /btw (+0%)" : "Ask side question /btw (+0%)"}
            <span className="inline-key glow">⏎ Enter</span>
          </button>
        )}
        {stage === "btw" && (
          <button
            type="button"
            className="iterm-decision-btn allow active"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              runCompact();
            }}
          >
            <Minimize2 size={14} />
            {lang === "es"
              ? `Resumir hilo con /compact (→ ${compactedContextPct}%)`
              : `Summarize thread with /compact (→ ${compactedContextPct}%)`}
            <span className="inline-key glow">⏎ Enter</span>
          </button>
        )}
        {stage === "compacted" && (
          <button
            type="button"
            className="iterm-decision-btn allow active"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              openDiff();
            }}
          >
            <FileDiff size={14} />
            {lang === "es" ? "Revisar cambios con /diff" : "Inspect changes with /diff"}
            <span className="inline-key glow">⏎ Enter</span>
          </button>
        )}
        {stage === "diff" && (
          <button
            type="button"
            className="iterm-decision-btn allow active"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              approveDiff();
            }}
          >
            {lang === "es" ? "Aprobar /diff y aplicar" : "Approve /diff & apply"}
            <span className="inline-key glow">⏎ Enter</span>
          </button>
        )}
      </div>

      <p className="iterm-subhint">
        {isMobile
          ? lang === "es"
            ? "👆👆 Doble toque para rellenar /btw · Toca el botón para /compact y /diff"
            : "👆👆 Double-tap to fill /btw · Tap the button below for /compact & /diff"
          : lang === "es"
            ? "Escribe tu /btw o ⇥ Tab sugerencia · 2 /compact · 3 /diff · ⏎ Enter Avanzar"
            : "Type your /btw or ⇥ Tab default · 2 /compact · 3 /diff · ⏎ Enter Next"}
      </p>
    </div>
  );
}
