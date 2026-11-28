"use client";

import { AlertTriangle, ArrowRight, BookOpen, CheckCircle2, Eye, Heart } from "lucide-react";
import { useState, type Ref } from "react";
import { audio } from "../../engine/audio";
import type { Lang } from "../../engine/i18n";
import { PawsAppShell } from "../../shared/PawsAppShell";
import { useIsTouchMobile } from "../../shared/useIsTouchMobile";
import { AGENTS_MD_RULES, CH3_COPY, SHELTER_GALLERY_DOGS } from "./copy";

export interface ShelterGalleryPreviewProps {
  lang: Lang;
  mode: "broken" | "healed";
  interactive: boolean;
  onContinue: () => void;
  ref?: Ref<HTMLDivElement>;
}

export function ShelterGalleryPreview({
  lang,
  mode,
  interactive,
  onContinue,
  ref,
}: ShelterGalleryPreviewProps) {
  const copy = CH3_COPY[lang].preview;
  const isTouch = useIsTouchMobile();
  const [inspectBefore, setInspectBefore] = useState(false);
  const [showRules, setShowRules] = useState(false);

  const displayBroken = mode === "broken" || (interactive && inspectBefore);

  return (
    <PawsAppShell
      ref={ref}
      chapter={3}
      lang={lang}
      url={copy.url}
      broken={displayBroken}
      stopAllClicks={interactive}
      className={`ch3-preview ${displayBroken ? "broken" : "healed"}`}
      revealKey={displayBroken ? "broken" : "healed"}
      statusSlot={
        displayBroken ? (
          <span className="ch3-broken-banner">
            <AlertTriangle size={12} /> {copy.brokenBanner}
          </span>
        ) : (
          <span className="ch3-healed-badge">
            <CheckCircle2 size={12} /> {copy.healedBadge}
          </span>
        )
      }
      footer={
        interactive && (
          <div className="ch3-footer paws-cta-bar">
            <p className="ch3-try-hint">{isTouch ? copy.tryHintTouch : copy.tryHint}</p>
            <div className="ch3-controls-row">
              <button
                type="button"
                className="ch3-pill-btn"
                aria-label={inspectBefore ? copy.showHealed : copy.showBroken}
                aria-pressed={inspectBefore}
                onMouseDown={(event) => event.preventDefault()}
                onClick={(event) => {
                  event.currentTarget.blur();
                  audio.sfx.tick();
                  setInspectBefore((v) => !v);
                }}
              >
                <Eye size={12} aria-hidden />
                <span className="ch3-pill-label">{inspectBefore ? copy.showHealed : copy.showBroken}</span>
                <span className="ch3-pill-short" aria-hidden>
                  {inspectBefore ? copy.showHealedShort : copy.showBrokenShort}
                </span>
              </button>
              {!displayBroken && (
                <button
                  type="button"
                  className="ch3-pill-btn"
                  aria-label={showRules ? copy.hideRules : copy.toggleRules}
                  aria-pressed={showRules}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={(event) => {
                    event.currentTarget.blur();
                    audio.sfx.tick();
                    setShowRules((v) => !v);
                  }}
                >
                  <BookOpen size={12} aria-hidden />
                  <span className="ch3-pill-label">{showRules ? copy.hideRules : copy.toggleRules}</span>
                  <span className="ch3-pill-short" aria-hidden>
                    {copy.rulesShort}
                  </span>
                </button>
              )}
              <button
                type="button"
                className="ch3-continue-btn"
                onClick={() => {
                  audio.sfx.enter();
                  onContinue();
                }}
              >
                <span>{copy.continueBtn}</span>
                <ArrowRight size={13} />
              </button>
            </div>
          </div>
        )
      }
    >
      <h2>{displayBroken ? copy.brokenHeadline : copy.healedHeadline}</h2>

      {showRules && !displayBroken && (
        <div className="ch3-rules-drawer">
          {AGENTS_MD_RULES[lang].map((rule, idx) => (
            <p key={idx}>{rule}</p>
          ))}
        </div>
      )}

      <div className="ch3-gallery-grid" data-paws-reveal>
        {SHELTER_GALLERY_DOGS.map((dog) => (
          <article key={dog.id} className="ch3-dog-tile">
            <div
              className="ch3-dog-thumb"
              style={displayBroken ? undefined : { background: dog.frameBg }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={dog.sprite}
                alt={`${dog.name} — ${dog.age[lang]}`}
                className="ch3-dog-img"
                draggable={false}
              />
              {!displayBroken && <span className="ch3-dog-tag">{dog.tag[lang]}</span>}
            </div>
            <h3>{displayBroken ? dog.name.toUpperCase() + "!!!" : dog.name}</h3>
            <p className="ch3-dog-meta">
              {displayBroken
                ? lang === "es"
                  ? "VALENCIA · SIN REGLAS"
                  : "VALENCIA · NO RULES"
                : `${dog.neighborhood} · ${dog.age[lang]}`}
            </p>
            <p className="ch3-dog-bio">{displayBroken ? dog.brokenBio[lang] : dog.bio[lang]}</p>
            <span className="ch3-dog-cta">
              <Heart size={11} />{" "}
              {displayBroken
                ? copy.brokenAdoptBtn
                : dog.id === "mia"
                  ? lang === "es"
                    ? "Adoptada · Mascota"
                    : "Adopted · Mascot"
                  : copy.adoptBtn}
            </span>
          </article>
        ))}
      </div>

    </PawsAppShell>
  );
}
