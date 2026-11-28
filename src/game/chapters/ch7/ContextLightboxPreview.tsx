"use client";

import { Brain, CheckCircle2, Cpu, FileDiff, Phone, Send, UserCheck } from "lucide-react";
import { useState, type Ref } from "react";
import { audio } from "../../engine/audio";
import type { Lang } from "../../engine/i18n";
import { PawsAppShell, VetVerifiedBadge } from "../../shared/PawsAppShell";
import { CH7_COPY } from "./copy";

export interface ContextLightboxPreviewProps {
  lang: Lang;
  ref?: Ref<HTMLDivElement>;
}

export function ContextLightboxPreview({ lang, ref }: ContextLightboxPreviewProps) {
  const p = CH7_COPY[lang].preview;
  const [activeId, setActiveId] = useState<string>("mia");
  const [validatedByDog, setValidatedByDog] = useState<Record<string, boolean>>({});

  const activeDog = p.dogs.find((item) => item.id === activeId) ?? p.dogs[0];
  const isValidated = Boolean(validatedByDog[activeDog.id]);

  return (
    <PawsAppShell
      ref={ref}
      chapter={7}
      lang={lang}
      url={p.url}
      className="ch7-preview"
      pageClassName="ch7-preview-page"
      statusSlot={
        <div className="ch7-badges-row">
          <span className="ch7-perf-pill">
            <Brain size={11} /> {p.memoryBadge}
          </span>
          <span className="ch7-diff-pill">
            <FileDiff size={10} /> {p.diffBadge}
          </span>
        </div>
      }
    >
      {/* Session Memory Card */}
      <section className="ch7-memory-card" aria-label={p.memoryTitle}>
        <div className="ch7-memory-head">
          <span>{p.keptLabel}</span>
          <strong>24% · 48k / 200k</strong>
        </div>
        <div className="ch7-kept-chips">
          {p.keptItems.map((item) => (
            <span key={item}>
              <CheckCircle2 size={10} aria-hidden /> {item}
            </span>
          ))}
        </div>
        <p className="ch7-trimmed-note">{p.trimmedLabel}</p>
      </section>

      {/* Adoption Application Form Preview */}
      <section className="ch7-form-card" aria-label={p.formTitle} data-paws-reveal>
        <div className="ch7-form-head">
          <h3>{p.formTitle}</h3>
          <div className="ch7-form-pills">
            <VetVerifiedBadge lang={lang} compact />
            <span className="ch7-dog-pill" style={{ borderColor: activeDog.accent, color: activeDog.accent }}>
              {activeDog.name} · {activeDog.breed}
            </span>
          </div>
        </div>

        <div className="ch7-form-layout">
          <div className="ch7-dog-portrait" style={{ background: activeDog.frameBg }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activeDog.sprite}
              alt={`${activeDog.name} — ${activeDog.breed}`}
              className="ch7-dog-portrait-img"
              draggable={false}
            />
          </div>

          <div className="ch7-field-grid">
            <div className="ch7-field">
              <span>
                <UserCheck size={11} aria-hidden /> {p.applicantLabel}
              </span>
              <strong>{activeDog.sampleApplicant}</strong>
            </div>
            <div className="ch7-field">
              <span>
                <Phone size={11} aria-hidden /> {p.phoneLabel}
              </span>
              <strong>
                {activeDog.samplePhone} <em>{p.phoneValid}</em>
              </strong>
            </div>
            <div className="ch7-field ch7-field-wide">
              <span>
                <Cpu size={11} aria-hidden /> {p.chipLabel}
              </span>
              <strong>{activeDog.chipId}</strong>
            </div>
          </div>
        </div>

        <button
          type="button"
          className={`ch7-submit-btn ${isValidated ? "done" : ""}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            if (event.detail > 0) event.currentTarget.blur();
            audio.sfx.chime();
            setValidatedByDog((prev) => ({ ...prev, [activeDog.id]: true }));
          }}
        >
          {isValidated ? <CheckCircle2 size={13} aria-hidden /> : <Send size={13} aria-hidden />}
          <span>{isValidated ? p.submitDone : p.submitBtn}</span>
        </button>
      </section>

      <div className="ch7-thumb-strip" role="group" aria-label={p.formTitle}>
        {p.dogs.map((dog) => {
          const active = dog.id === activeDog.id;
          return (
            <button
              key={dog.id}
              type="button"
              aria-pressed={active}
              className={`ch7-thumb ${active ? "active" : ""}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={(event) => {
                if (event.detail > 0) event.currentTarget.blur();
                audio.sfx.tick();
                setActiveId(dog.id);
              }}
            >
              <span className="ch7-thumb-left">
                <span className="ch7-thumb-avatar" style={{ background: dog.frameBg }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={dog.sprite}
                    alt=""
                    className="ch7-thumb-avatar-img"
                    draggable={false}
                  />
                </span>
                <span>{dog.name}</span>
              </span>
              <span className="ch7-thumb-kb">{dog.chipId.slice(-4)}</span>
            </button>
          );
        })}
      </div>

      <p className="ch7-summary-foot">{p.footerNote}</p>
    </PawsAppShell>
  );
}
