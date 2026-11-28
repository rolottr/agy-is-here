"use client";

import { CheckCircle2, HeartHandshake, MapPin, Sparkles } from "lucide-react";
import { useState, type Ref } from "react";
import { audio } from "../../engine/audio";
import type { Lang } from "../../engine/i18n";
import { PawsAppShell, VetVerifiedBadge } from "../../shared/PawsAppShell";
import { CH6_COPY } from "./copy";

export interface SkillsFairPreviewProps {
  lang: Lang;
  ref?: Ref<HTMLDivElement>;
}

export function SkillsFairPreview({ lang, ref }: SkillsFairPreviewProps) {
  const p = CH6_COPY[lang].preview;
  const [fostered, setFostered] = useState<Record<string, boolean>>({});

  const toggleFoster = (id: string) => {
    audio.sfx.pop();
    setFostered((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const count = Object.values(fostered).filter(Boolean).length;

  return (
    <PawsAppShell
      ref={ref}
      chapter={6}
      lang={lang}
      url={p.url}
      className="ch6-preview"
      pageClassName="ch6-preview-page"
      statusSlot={
        <>
          <span className="ch6-skill-pill">
            <Sparkles size={11} /> {p.batchBadge}
          </span>
          <span className="ch6-tagline-inline">{p.tagline}</span>
        </>
      }
    >
      <div className="ch6-puppy-grid">
        {p.puppies.map((pup) => {
          const applied = Boolean(fostered[pup.id]);
          return (
            <article key={pup.id} className="ch6-puppy-card">
              <div
                className="ch6-puppy-banner"
                style={{ background: pup.frameBg }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={pup.sprite}
                  alt={`${pup.name} — ${pup.breed}`}
                  className="ch6-puppy-img"
                  draggable={false}
                />
                <span className="ch6-puppy-age">{pup.age}</span>
              </div>
              <div className="ch6-puppy-head">
                <h3>{pup.name}</h3>
                <VetVerifiedBadge lang={lang} compact />
              </div>
              <p className="ch6-puppy-breed">
                {pup.breed} · {pup.trait}
              </p>
              <p className="ch6-puppy-loc">
                <MapPin size={11} /> {pup.neighborhood}
              </p>
              <p className="ch6-puppy-note">{pup.fosterNote}</p>
              <button
                type="button"
                className={`ch6-foster-btn ${applied ? "applied" : ""}`}
                aria-pressed={applied}
                onMouseDown={(event) => event.preventDefault()}
                onClick={(event) => {
                  if (event.detail > 0) event.currentTarget.blur();
                  toggleFoster(pup.id);
                }}
              >
                {applied ? <CheckCircle2 size={12} /> : <HeartHandshake size={12} />}
                <span>{applied ? p.fosterSent : p.fosterCta}</span>
              </button>
            </article>
          );
        })}
      </div>

      <div className="ch6-footer-bar">
        <strong>{p.fosterCount(count)}</strong>
        <span>{p.skillFooter}</span>
      </div>
    </PawsAppShell>
  );
}
