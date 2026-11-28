"use client";

import { CheckCircle2, Heart, MapPin, PawPrint, Sparkles } from "lucide-react";
import { useState, type Ref } from "react";
import { audio } from "../../engine/audio";
import { saveChoices } from "../../engine/choices";
import type { Lang } from "../../engine/i18n";
import { PawsAppShell, VetVerifiedBadge } from "../../shared/PawsAppShell";
import { useIsTouchMobile } from "../../shared/useIsTouchMobile";
import { CH9_COPY, CH9_PREVIEW_LOCALES, CH9_RESCUE_DOGS, type PreviewLocale } from "./copy";
import { VALENCIA_PINS, ValenciaMap, type BarrioId } from "./ValenciaMap";

export interface Ch9PreviewProps {
  lang: Lang;
  onContinue: () => void;
  ref?: Ref<HTMLDivElement>;
}

export function Ch9Preview({ lang, onContinue, ref }: Ch9PreviewProps) {
  const [userLocale, setUserLocale] = useState<PreviewLocale | null>(null);
  const previewLocale: PreviewLocale = userLocale ?? lang;
  const [selectedZone, setSelectedZone] = useState<"all" | BarrioId>("all");
  const [raised, setRaised] = useState(0);
  const [justDonated, setJustDonated] = useState(false);

  const isTouch = useIsTouchMobile();
  const t = CH9_PREVIEW_LOCALES[previewLocale];
  const chapterCopy = CH9_COPY[lang];
  const visiblePins = selectedZone === "all" ? VALENCIA_PINS : VALENCIA_PINS.filter((p) => p.id === selectedZone);
  const totalShownDogs = visiblePins.reduce((acc, p) => acc + p.dogs, 0);
  const selectedPin = selectedZone === "all" ? null : VALENCIA_PINS.find((p) => p.id === selectedZone) ?? null;
  const shownDogs =
    selectedZone === "all"
      ? CH9_RESCUE_DOGS.filter((dog) => dog.featured)
      : CH9_RESCUE_DOGS.filter((dog) => dog.barrio === selectedZone);

  const goalPct = raised > 0 ? Math.min(100, Math.max(8, Math.round((raised / 500) * 100))) : 0;

  const donate = (amount: number) => {
    audio.sfx.chime();
    const next = raised + amount;
    setRaised(next);
    saveChoices({ donationTotal: next });
    setJustDonated(true);
  };

  const handleSelectZone = (zone: "all" | BarrioId) => {
    setSelectedZone(zone);
    saveChoices({ barrio: zone });
  };

  const handleLocaleChange = (next: PreviewLocale) => {
    setUserLocale(next);
    saveChoices({ appLocale: next });
  };

  return (
    <PawsAppShell
      ref={ref}
      chapter={9}
      lang={lang}
      locale={previewLocale}
      onLocaleChange={handleLocaleChange}
      url={chapterCopy.previewUrl}
      extraInteractiveSelector=".ch9-map-viewport"
      className="ch9-preview"
      pageClassName="ch9-page"
      statusSlot={
        <>
          <span className="ch9-verified-pill">
            <CheckCircle2 size={11} aria-hidden />
            {t.bugFixedPill}
          </span>
          <span className="ch9-sub-inline">{t.headline}</span>
        </>
      }
      footer={
        <div className="ch9-footer paws-cta-bar">
          <button
            type="button"
            className="ch9-continue-btn"
            onClick={() => {
              audio.sfx.enter();
              onContinue();
            }}
          >
            {isTouch ? chapterCopy.continueBtn.replace(/\s*⏎$/, "") : chapterCopy.continueBtn}
          </button>
        </div>
      }
    >
      {/* Real Interactive Street Map of Valencia (Google Maps JS API or Zero-Key CartoDB Voyager Tiles) */}
      <section className="ch9-map-card" data-paws-reveal>
        <div className="ch9-map-top">
          <span className="ch9-map-title">
            <MapPin size={14} aria-hidden />
            <span className="ch9-map-title-text">
              <span className="ch9-map-title-name">{t.mapTitle}</span>{" "}
              <span className="ch9-map-title-count">
                · <strong>{totalShownDogs}</strong> {t.dogsUnit}
              </span>
            </span>
          </span>
          <div className="ch9-zone-filters" data-paws-row>
            <button
              type="button"
              aria-pressed={selectedZone === "all"}
              className={selectedZone === "all" ? "active" : ""}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                if (e.detail > 0) e.currentTarget.blur();
                audio.sfx.tick();
                handleSelectZone("all");
              }}
            >
              {t.allLabel}
            </button>
            {VALENCIA_PINS.map((pin) => (
              <button
                key={pin.id}
                type="button"
                aria-pressed={selectedZone === pin.id}
                className={selectedZone === pin.id ? "active" : ""}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  if (e.detail > 0) e.currentTarget.blur();
                  audio.sfx.tick();
                  handleSelectZone(pin.id);
                }}
              >
                {pin.name[previewLocale]}
              </button>
            ))}
          </div>
        </div>

        <ValenciaMap
          selectedZone={selectedZone}
          locale={previewLocale}
          miaPinLabel={t.miaPin}
          ariaLabel={t.mapTitle}
          onSelectZone={handleSelectZone}
        />
      </section>

      {/* Filtered Barrio Dogs Strip */}
      <section className="ch9-dogs-strip" aria-label={t.barrioStripAll}>
        <div className="ch9-dogs-strip-head">
          <span>
            <PawPrint size={12} aria-hidden />
            {selectedPin
              ? `${t.barrioStripSelected} ${selectedPin.name[previewLocale]}`
              : t.barrioStripAll}
          </span>
          <span className="ch9-dogs-strip-count">
            {selectedPin ? `${selectedPin.dogs} ${t.dogsUnit}` : `${totalShownDogs} ${t.dogsUnit}`}
          </span>
        </div>
        <div className={`ch9-dogs-grid cols-${shownDogs.length}`}>
          {shownDogs.map((dog) => {
            const barrioPin = VALENCIA_PINS.find((p) => p.id === dog.barrio);
            return (
              <article key={dog.id} className={`ch9-dog-card ${dog.id === "mia" ? "is-mia" : ""}`}>
                <div className="ch9-dog-frame">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={dog.img}
                    alt={dog.name}
                    className="ch9-dog-img"
                    draggable={false}
                    onError={(e) => {
                      if (!e.currentTarget.dataset.fb) {
                        e.currentTarget.dataset.fb = "1";
                        e.currentTarget.src = "/game/dog-idle.webp";
                      }
                    }}
                  />
                </div>
                <div className="ch9-dog-meta">
                  <div className="ch9-dog-name-row">
                    <strong>{dog.name}</strong>
                    <span className={`ch9-dog-badge ${dog.id === "mia" ? "mia" : ""}`}>
                      {dog.badge[previewLocale]}
                    </span>
                    <VetVerifiedBadge lang={lang} locale={previewLocale} compact />
                  </div>
                  <span className="ch9-dog-breed">
                    {dog.breed[previewLocale]}
                    {selectedZone === "all" && barrioPin ? ` · ${barrioPin.name[previewLocale]}` : ""}
                  </span>
                  <p className="ch9-dog-blurb">{dog.blurb[previewLocale]}</p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Interactive Micro-Donations */}
      <section className="ch9-donate-card">
        <div className="ch9-donate-head">
          <span>
            <Heart size={13} aria-hidden /> {t.donateTitle}
          </span>
          <strong>
            {previewLocale === "en"
              ? `€${raised.toLocaleString("en-US")}`
              : `${raised.toLocaleString("es-ES")} €`}{" "}
            / {t.donateGoal}
          </strong>
        </div>
        <div className="ch9-donate-track">
          <div className="ch9-donate-fill" style={{ width: `${goalPct}%` }} />
        </div>
        <div className="ch9-donate-actions">
          {[5, 10, 25].map((amt) => (
            <button
              key={amt}
              type="button"
              className="ch9-donate-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                if (e.detail > 0) e.currentTarget.blur();
                donate(amt);
              }}
            >
              +{amt} €
            </button>
          ))}
          {justDonated && (
            <span className="ch9-donate-thanks">
              <Sparkles size={12} aria-hidden /> {t.donateThanks}
            </span>
          )}
        </div>
      </section>

    </PawsAppShell>
  );
}
