"use client";

import { ArrowRight, Search, ShieldAlert, ShieldCheck } from "lucide-react";
import { useMemo, useState, type Ref } from "react";
import { audio } from "../../engine/audio";
import type { Lang } from "../../engine/i18n";
import { PawsAppShell } from "../../shared/PawsAppShell";
import { useIsTouchMobile } from "../../shared/useIsTouchMobile";
import { BARRIOS, CH4_COPY, VALENCIA_40_DOGS, type ValenciaBarrio } from "./copy";

export interface ShelterRosterPreviewProps {
  lang: Lang;
  interactive: boolean;
  onContinue: () => void;
  ref?: Ref<HTMLDivElement>;
}

function stripAccents(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

const SIZE_LABELS: Record<"S" | "M" | "L", { en: string; es: string }> = {
  S: { en: "S", es: "P" },
  M: { en: "M", es: "M" },
  L: { en: "L", es: "G" },
};

export function ShelterRosterPreview({
  lang,
  interactive,
  onContinue,
  ref,
}: ShelterRosterPreviewProps) {
  const copy = CH4_COPY[lang].preview;
  const isTouch = useIsTouchMobile();
  const [query, setQuery] = useState("");
  const [barrio, setBarrio] = useState<"all" | ValenciaBarrio>("all");

  const filtered = useMemo(() => {
    const q = stripAccents(query.trim());
    return VALENCIA_40_DOGS.filter((dog) => {
      if (barrio !== "all" && dog.barrio !== barrio) return false;
      if (!q) return true;
      return (
        stripAccents(dog.name).includes(q) ||
        stripAccents(dog.breed[lang]).includes(q) ||
        stripAccents(dog.barrio).includes(q)
      );
    });
  }, [query, barrio, lang]);

  return (
    <PawsAppShell
      ref={ref}
      chapter={4}
      lang={lang}
      url={copy.url}
      stopAllClicks={interactive}
      className="ch4-preview"
      statusSlot={
        <div className="ch4-badges-row">
          <span className="ch4-pill online">
            <ShieldCheck size={11} /> {copy.onlineBadge}
          </span>
          <span className="ch4-pill blocked">
            <ShieldAlert size={11} /> {copy.blockedBadge}
          </span>
          <span className="ch4-pill sandbox">--sandbox</span>
        </div>
      }
      footer={
        interactive && (
          <div className="ch4-footer-bar paws-cta-bar">
            <p className="ch4-footer-hint">{isTouch ? copy.tryHintTouch : copy.tryHint}</p>
            <button
              type="button"
              className="ch4-continue-btn"
              onClick={() => {
                audio.sfx.enter();
                onContinue();
              }}
            >
              <span>{copy.continueBtn}</span>
              <ArrowRight size={13} />
            </button>
          </div>
        )
      }
    >
      <h2 style={{ fontSize: "clamp(14px, 1.35vw, 19px)" }}>{copy.heading}</h2>

      <div className="ch4-toolbar" data-paws-reveal>
        <label className="ch4-search-wrap">
          <Search size={13} aria-hidden />
          <input
            type="text"
            className="ch4-search-input"
            value={query}
            placeholder={copy.searchPlaceholder}
            aria-label={copy.searchPlaceholder}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === "Enter" && !event.repeat) {
                event.currentTarget.blur();
              }
            }}
          />
        </label>
        <div
          className="ch4-filter-row"
          data-paws-row
          role="group"
          aria-label={lang === "es" ? "Filtrar por barrio" : "Filter by neighborhood"}
        >
          <button
            type="button"
            className={`ch4-filter-chip ${barrio === "all" ? "active" : ""}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => {
              event.currentTarget.blur();
              audio.sfx.tick();
              setBarrio("all");
            }}
          >
            {copy.allFilter}
          </button>
          {BARRIOS.map((b) => (
            <button
              key={b}
              type="button"
              className={`ch4-filter-chip ${barrio === b ? "active" : ""}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={(event) => {
                event.currentTarget.blur();
                audio.sfx.tick();
                setBarrio(b);
              }}
            >
              {b}
            </button>
          ))}
        </div>
        <p className="ch4-count-note">{copy.showingCount(filtered.length, VALENCIA_40_DOGS.length)}</p>
      </div>

      <div className="ch4-roster-scroll" tabIndex={0} aria-label={copy.heading}>
        {filtered.length === 0 ? (
          <p className="ch4-empty">{copy.noMatches}</p>
        ) : (
          filtered.map((dog) => (
            <article key={dog.id} className="ch4-roster-row">
              <div className="ch4-roster-avatar" style={{ background: dog.frameBg }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={dog.sprite}
                  alt={`${dog.name} — ${dog.breed[lang]}`}
                  className="ch4-roster-img"
                  draggable={false}
                />
              </div>
              <div className="ch4-roster-info">
                <p className="ch4-roster-name">
                  <span className="ch4-roster-num">#{dog.id}</span> {dog.name} · {dog.barrio}
                </p>
                <p className="ch4-roster-sub">
                  {dog.breed[lang]} · {copy.ageLabel(dog.ageYrs)} · {dog.status[lang]}
                </p>
              </div>
              <span className="ch4-size-tag">{SIZE_LABELS[dog.size][lang]}</span>
            </article>
          ))
        )}
      </div>

    </PawsAppShell>
  );
}
