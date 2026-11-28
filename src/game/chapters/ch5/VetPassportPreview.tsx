"use client";

import { Award, CheckCircle2, Cpu, MapPin, PlugZap, Syringe } from "lucide-react";
import { useRef, useState, type Ref } from "react";
import { audio } from "../../engine/audio";
import type { Lang } from "../../engine/i18n";
import { PawsAppShell, VetVerifiedBadge } from "../../shared/PawsAppShell";
import { CH5_COPY } from "./copy";

export interface VetPassportPreviewProps {
  lang: Lang;
  ref?: Ref<HTMLDivElement>;
}

export function VetPassportPreview({ lang, ref }: VetPassportPreviewProps) {
  const p = CH5_COPY[lang].preview;
  const [selectedId, setSelectedId] = useState<string>("mia");
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const activeDog = p.dogs.find((d) => d.id === selectedId) ?? p.dogs[0];

  const selectIndex = (idx: number) => {
    const wrapped = (idx + p.dogs.length) % p.dogs.length;
    audio.sfx.tick();
    setSelectedId(p.dogs[wrapped].id);
    tabRefs.current[wrapped]?.focus();
  };

  return (
    <PawsAppShell
      ref={ref}
      chapter={5}
      lang={lang}
      url={p.url}
      className="ch5-preview"
      pageClassName="ch5-preview-page"
      statusSlot={
        <>
          <span className="ch5-mcp-pill">
            <PlugZap size={11} /> {p.badgeLive}
          </span>
          <span className="ch5-tagline-inline">{p.tagline}</span>
        </>
      }
    >
      <div className="ch5-dog-tabs" role="tablist" aria-label={p.passportHeading}>
        {p.dogs.map((dog, idx) => {
          const active = dog.id === activeDog.id;
          return (
            <button
              key={dog.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`ch5-tab-${dog.id}`}
              type="button"
              role="tab"
              tabIndex={active ? 0 : -1}
              aria-selected={active}
              aria-controls="ch5-passport-panel"
              className={`ch5-dog-tab ${active ? "active" : ""}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={(event) => {
                event.currentTarget.blur();
                audio.sfx.tick();
                setSelectedId(dog.id);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                  e.preventDefault();
                  selectIndex(idx + 1);
                } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                  e.preventDefault();
                  selectIndex(idx - 1);
                } else if (e.key === "Home") {
                  e.preventDefault();
                  selectIndex(0);
                } else if (e.key === "End") {
                  e.preventDefault();
                  selectIndex(p.dogs.length - 1);
                }
              }}
            >
              <span className="ch5-dog-tab-inner">
                <span className="ch5-dog-tab-thumb" style={{ background: dog.frameBg }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={dog.sprite}
                    alt=""
                    className="ch5-dog-tab-img"
                    draggable={false}
                  />
                </span>
                <span className="ch5-dog-tab-copy">
                  <span className="ch5-dog-tab-top">
                    <span>{dog.name}</span>
                    <CheckCircle2 size={13} color="#059669" aria-hidden />
                  </span>
                  <span className="ch5-dog-tab-breed">{dog.breed}</span>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <article
        id="ch5-passport-panel"
        className="ch5-passport-card"
        role="tabpanel"
        aria-labelledby={`ch5-tab-${activeDog.id}`}
      >
        <div className="ch5-avatar" style={{ background: activeDog.frameBg }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={activeDog.sprite}
            alt={`${activeDog.name} — ${activeDog.breed}`}
            className="ch5-avatar-img"
            draggable={false}
          />
          <span className="ch5-avatar-age">{activeDog.age}</span>
        </div>

        <div className="ch5-passport-body">
          <div className="ch5-passport-head">
            <h3>{activeDog.name}</h3>
            <VetVerifiedBadge lang={lang} />
          </div>
          <p className="ch5-meta-loc">
            <MapPin size={12} /> {activeDog.location} · {activeDog.breed}
          </p>

          <div className="ch5-badge-grid">
            <div className="ch5-badge-cell">
              <span>
                <Syringe size={11} /> {p.rabiesOk}
              </span>
              <strong>{activeDog.rabiesLabel}</strong>
            </div>
            <div className="ch5-badge-cell">
              <span>
                <Cpu size={11} /> {p.chipLabel}
              </span>
              <strong>{activeDog.chipId}</strong>
            </div>
          </div>
        </div>
      </article>

      <div className="ch5-seal-bar">
        <span className="ch5-seal-left">
          <Award size={15} />
          <span>
            {p.clinicSeal}: {p.vetName} · {p.clinicName}
          </span>
        </span>
        <strong>{activeDog.sealLabel}</strong>
      </div>

      <p className="ch5-registry-foot">
        {p.registryNote} · {p.selectHint}
      </p>
    </PawsAppShell>
  );
}
