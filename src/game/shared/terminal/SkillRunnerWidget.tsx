"use client";

import { BookOpen, CheckCircle2, Sparkles } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { audio } from "../../engine/audio";
import type { Lang } from "../../engine/i18n";
import { isDialogOverlayOpen } from "../InteractiveTerminal";
import { useDoubleTap, useIsTouchMobile } from "../useIsTouchMobile";
import type { WidgetKeyHandle } from "./SlashMenuWidget";
import { resolveBiText, type SkillBatchItem } from "./types";

export const DEFAULT_SKILL_BATCH: SkillBatchItem[] = [
  {
    id: "luna",
    puppyName: "Luna",
    breed: { en: "Podenco mix · Turia Park", es: "Cruce podenco · Parque del Turia" },
    outputFile: "data/dogs/luna-card.tsx",
  },
  {
    id: "roco",
    puppyName: "Roco",
    breed: { en: "Beagle pup · El Carmen", es: "Cachorro beagle · El Carmen" },
    outputFile: "data/dogs/roco-card.tsx",
  },
  {
    id: "nala",
    puppyName: "Nala",
    breed: { en: "Water dog · Malvarrosa", es: "Perro de agua · Malvarrosa" },
    outputFile: "data/dogs/nala-card.tsx",
  },
];

export interface SkillRunnerWidgetProps {
  lang: Lang;
  skillPath?: string;
  skillName?: string;
  batchItems?: SkillBatchItem[];
  disabled?: boolean;
  onExpanded?: () => void;
  onComplete: (result: { skill: string; itemsGenerated: number }) => void;
  ref?: Ref<WidgetKeyHandle>;
}

export function SkillRunnerWidget({
  lang,
  skillPath = ".agents/skills/rescue-card/SKILL.md",
  skillName = "rescue-card",
  batchItems = DEFAULT_SKILL_BATCH,
  disabled = false,
  onExpanded,
  onComplete,
  ref,
}: SkillRunnerWidgetProps) {
  const isMobile = useIsTouchMobile();
  const [expanded, setExpanded] = useState(false);
  const [running, setRunning] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  const timerRef = useRef<number | null>(null);
  const disabledRef = useRef(disabled);
  const onExpandedRef = useRef(onExpanded);

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  useEffect(() => {
    onExpandedRef.current = onExpanded;
  }, [onExpanded]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, []);

  const allDone = doneCount >= batchItems.length;

  const toggleExpand = () => {
    if (running) return;
    const next = !expanded;
    setExpanded(next);
    audio.sfx.tick();
    if (next) onExpandedRef.current?.();
  };

  const startBatch = () => {
    if (running) return;
    if (allDone) {
      audio.sfx.enter();
      onComplete({ skill: skillName, itemsGenerated: batchItems.length });
      return;
    }
    if (!expanded) {
      setExpanded(true);
      onExpandedRef.current?.();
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
      if (count >= batchItems.length) {
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setRunning(false);
        audio.sfx.chime();
      }
    }, 620);
  };

  useImperativeHandle(
    ref,
    () => ({
      onKey: (key, _shift, repeat) => {
        if (running) {
          return key === "Enter" || key === " " || key === "Tab" || key.startsWith("Arrow");
        }
        if ((key === " " || key === "Tab") && !repeat) {
          toggleExpand();
          return true;
        }
        if (key === "Enter" && !repeat) {
          if (!expanded) {
            toggleExpand();
          } else {
            startBatch();
          }
          return true;
        }
        return false;
      },
      onPrimary: () => {
        if (!expanded) toggleExpand();
        else startBatch();
      },
    }),
  );

  const cardDoubleTap = useDoubleTap(
    () => {
      if (disabledRef.current || isDialogOverlayOpen() || running) return;
      if (!expanded) toggleExpand();
      else startBatch();
    },
    { isEnabled: () => !disabledRef.current && !isDialogOverlayOpen() && !running },
  );

  return (
    <div className="iterm-card" {...cardDoubleTap}>
      <div className="iterm-card-head">
        <span className="iterm-card-title">
          <BookOpen size={15} />
          {skillPath}
        </span>
        <span className={`iterm-pill ${expanded ? "ok" : ""}`}>
          {expanded
            ? lang === "es"
              ? "Capa 2 cargada · 310 tok"
              : "Layer 2 loaded · 310 tok"
            : lang === "es"
              ? "Capa 1 metadatos · 42 tok"
              : "Layer 1 metadata · 42 tok"}
        </span>
      </div>

      <div
        className={`iterm-code-box ${!expanded ? "iterm-tappable" : ""}`}
        role={!expanded ? "button" : undefined}
        tabIndex={!expanded ? 0 : undefined}
        onClick={(e) => {
          if (!expanded) {
            e.stopPropagation();
            toggleExpand();
          }
        }}
        onKeyDown={(e) => {
          if (!expanded && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            toggleExpand();
          }
        }}
      >
        <div>---</div>
        <div>
          <span className="iterm-json-key">name</span>: <span className="iterm-json-str">{skillName}</span>
        </div>
        <div>
          <span className="iterm-json-key">description</span>:{" "}
          <span className="iterm-json-str">
            {lang === "es"
              ? "Genera fichas bilingües de rescate y formulario de acogida al estilo de Huellas"
              : "Generate bilingual rescue cards + foster forms in Paws style"}
          </span>
        </div>
        <div>---</div>
      </div>

      {expanded && (
        <div className="iterm-skill-layer">
          <strong style={{ color: "#7dd3fc" }}>
            <Sparkles size={13} style={{ display: "inline", verticalAlign: "-2px", marginRight: 5 }} />
            {lang === "es"
              ? "Instrucciones progresivas (cargadas al invocar):"
              : "Progressive disclosure body (loaded on demand):"}
          </strong>
          <div className="dim" style={{ marginTop: 4 }}>
            {lang === "es"
              ? "1. Aplicar reglas de AGENTS.md · 2. Generar ficha EN/ES · 3. Incluir formulario de acogida e insignia veterinaria."
              : "1. Enforce AGENTS.md palette · 2. Generate EN/ES card · 3. Attach foster form & vet badge."}
          </div>
        </div>
      )}

      <div className="iterm-checklist">
        {batchItems.map((item, idx) => {
          const done = doneCount > idx;
          const busy = running && doneCount === idx;
          return (
            <div key={item.id} className={`iterm-check-row ${done ? "done" : busy ? "busy" : ""}`}>
              <span>
                {done ? (
                  <CheckCircle2 size={14} color="#4ade80" />
                ) : busy ? (
                  <span className="spinner" />
                ) : (
                  <span className="dim">{idx + 1}.</span>
                )}
              </span>
              <strong>{item.puppyName}</strong>
              <span className="dim">{resolveBiText(item.breed, lang)}</span>
              {done && <span className="iterm-check-file">+ {item.outputFile}</span>}
            </div>
          );
        })}
      </div>

      <div className="iterm-decision-row">
        {!expanded && (
          <button
            type="button"
            className="iterm-decision-btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              toggleExpand();
            }}
          >
            {lang === "es" ? "Desplegar SKILL.md" : "Inspect SKILL.md"}
            <span className="inline-key glow">
              {isMobile ? (lang === "es" ? "👆 Tocar" : "👆 Tap") : "␣ Space"}
            </span>
          </button>
        )}
        <button
          type="button"
          className="iterm-decision-btn allow active"
          disabled={running}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation();
            if (!expanded) toggleExpand();
            else startBatch();
          }}
        >
          {running
            ? lang === "es"
              ? `Ejecutando lote (${doneCount}/${batchItems.length})…`
              : `Running batch (${doneCount}/${batchItems.length})…`
            : allDone
              ? lang === "es"
                ? `Publicar ${batchItems.length} fichas nuevas`
                : `Publish ${batchItems.length} new puppy cards`
              : expanded
                ? lang === "es"
                  ? `Ejecutar /skills ${skillName} (${batchItems.length} cachorros)`
                  : `Run /skills ${skillName} (${batchItems.length} puppies)`
                : lang === "es"
                  ? "Abrir instrucciones"
                  : "Expand instructions"}
          <span className="inline-key glow">⏎ Enter</span>
        </button>
      </div>

      <p className="iterm-subhint">
        {isMobile
          ? lang === "es"
            ? `👆👆 Doble toque (o toca SKILL.md) para ver · Toca Ejecutar lote (${batchItems.length})`
            : `👆👆 Double-tap (or tap SKILL.md) to inspect · Tap Run batch (${batchItems.length})`
          : lang === "es"
            ? `␣ Space / ⇥ Tab Ver cuerpo SKILL.md · ⏎ Enter Ejecutar lote (${batchItems.length})`
            : `␣ Space / ⇥ Tab Toggle SKILL.md body · ⏎ Enter Run batch (${batchItems.length})`}
      </p>
    </div>
  );
}
