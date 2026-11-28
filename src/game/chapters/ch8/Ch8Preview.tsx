"use client";

import {
  BatteryFull,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Heart,
  HeartHandshake,
  MapPin,
  Monitor,
  PawPrint,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Stethoscope,
  Wifi,
} from "lucide-react";
import { useEffect, useState, type Ref } from "react";
import { audio } from "../../engine/audio";
import type { Lang } from "../../engine/i18n";
import { PawsAppShell, VetVerifiedBadge } from "../../shared/PawsAppShell";
import { useIsTouchMobile } from "../../shared/useIsTouchMobile";
import { CH8_COPY } from "./copy";

export interface Ch8PreviewProps {
  lang: Lang;
  onContinue: () => void;
  ref?: Ref<HTMLDivElement>;
}

type MobileTabId = "dogs" | "matchmaker" | "vet" | "foster" | "apply";

export function Ch8Preview({ lang, onContinue, ref }: Ch8PreviewProps) {
  const [viewport, setViewport] = useState<"mobile" | "desktop">("mobile");
  const [testedDogs, setTestedDogs] = useState<Record<string, boolean>>({});
  const [mobileTab, setMobileTab] = useState<MobileTabId>("dogs");

  const copy = CH8_COPY[lang].preview;
  const isTouch = useIsTouchMobile();
  const anyTapTested = Object.values(testedDogs).some(Boolean);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      if (document.querySelector(".chapter-map-overlay, .complete, [role='dialog']")) return;
      if (event.key.toLowerCase() === "v") {
        event.preventDefault();
        audio.sfx.tick();
        setViewport((prev) => (prev === "mobile" ? "desktop" : "mobile"));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const verifyTap = (dogId: string) => {
    audio.sfx.chime();
    setTestedDogs((prev) => ({ ...prev, [dogId]: true }));
  };

  const brandName = lang === "es" ? "Huellas Valencia" : "Paws Valencia";

  const viewportSwitch = (
    <div className="ch8-vp-switch" role="group" aria-label={copy.viewportHint}>
      <button
        type="button"
        aria-pressed={viewport === "mobile"}
        aria-keyshortcuts="v"
        title={copy.viewportHint}
        className={viewport === "mobile" ? "active" : ""}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          if (e.detail > 0) e.currentTarget.blur();
          audio.sfx.tick();
          setViewport("mobile");
        }}
      >
        <Smartphone size={11} aria-hidden />
        <span>{copy.mobileBtn}</span>
      </button>
      <button
        type="button"
        aria-pressed={viewport === "desktop"}
        aria-keyshortcuts="v"
        title={copy.viewportHint}
        className={viewport === "desktop" ? "active" : ""}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          if (e.detail > 0) e.currentTarget.blur();
          audio.sfx.tick();
          setViewport("desktop");
        }}
      >
        <Monitor size={11} aria-hidden />
        <span>{copy.desktopBtn}</span>
      </button>
    </div>
  );

  return (
    <PawsAppShell
      ref={ref}
      chapter={8}
      lang={lang}
      url={copy.url}
      className="ch8-preview"
      pageClassName="ch8-page"
      revealKey={viewport}
      hideAppHeader={viewport === "mobile"}
      barRight={viewportSwitch}
      statusSlot={
        <div className="ch8-status-strip">
          <span className="ch8-badge green">
            <CheckCircle2 size={12} aria-hidden />
            {copy.a11yBadge}
          </span>
          <span className="ch8-badge violet">
            <CalendarClock size={12} aria-hidden />
            {copy.cronBadge}
          </span>
        </div>
      }
      footer={
        <div className="ch8-footer-row paws-cta-bar">
          <span className="ch8-cron-foot">
            <CalendarClock size={13} aria-hidden />
            {copy.cronDetail}
          </span>
          <button
            type="button"
            className="ch8-continue-btn"
            onClick={() => {
              audio.sfx.enter();
              onContinue();
            }}
          >
            {isTouch ? copy.continueBtn.replace(/\s*⏎$/, "") : copy.continueBtn}
          </button>
        </div>
      }
    >
      {viewport === "mobile" && (
        <div className="ch8-status-strip">
          <span className="ch8-badge green">
            <CheckCircle2 size={12} aria-hidden />
            {copy.a11yBadge}
          </span>
          <span className="ch8-badge violet">
            <CalendarClock size={12} aria-hidden />
            {copy.cronBadge}
          </span>
        </div>
      )}

      {viewport === "mobile" ? (
        <div className="ch8-mobile-split" data-paws-reveal>
          <div className="ch8-phone-bezel" aria-label={copy.mobileBtn}>
            <div className="ch8-phone-status" aria-hidden>
              <span className="ch8-phone-time">09:41</span>
              <span className="ch8-dynamic-island" />
              <span className="ch8-phone-icons">
                <Wifi size={10} />
                <BatteryFull size={12} />
              </span>
            </div>

            <div className="ch8-phone-body">
              <header className="ch8-phone-head">
                <span className="ch8-phone-brand">
                  <span className="paws-brand-icon" aria-hidden>
                    <PawPrint size={11} />
                  </span>
                  <span>{brandName}</span>
                </span>
                <span className="ch8-phone-pills">
                  <span className="ch8-vp-pill">375px</span>
                  <span className="ch8-vp-pill lang">{lang.toUpperCase()}</span>
                </span>
              </header>

              {mobileTab !== "dogs" && (
                <div className="ch8-phone-tab-toast" role="status" aria-live="polite">
                  {copy.mobileTabNotes[mobileTab]}
                </div>
              )}

              <div className="ch8-m-list">
                {copy.dogs.map((dog) => {
                  const isTested = Boolean(testedDogs[dog.id]);
                  return (
                    <article key={dog.id} className="ch8-m-card">
                      <div className="ch8-m-top">
                        <div className="ch8-m-photo" style={{ background: dog.frameBg }}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={dog.sprite}
                            alt={`${dog.name} — ${dog.breed}`}
                            className="ch8-dog-img"
                            draggable={false}
                          />
                        </div>
                        <div className="ch8-m-meta">
                          <div className="ch8-m-title-row">
                            <h3>{dog.name}</h3>
                            <span className="ch8-barrio-pill">
                              <MapPin size={9} aria-hidden /> {dog.neighborhood}
                            </span>
                          </div>
                          <p className="ch8-m-breed">
                            {dog.breed} · {dog.age}
                          </p>
                          <div className="ch8-m-badges">
                            <VetVerifiedBadge lang={lang} compact />
                            <span className="ch8-tag-aa-mini">
                              <ShieldCheck size={9} aria-hidden /> AA 7.2:1
                            </span>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`ch8-adopt-btn ch8-m-adopt ${isTested ? "tested" : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => {
                          if (e.detail > 0) e.currentTarget.blur();
                          verifyTap(dog.id);
                        }}
                      >
                        <Heart size={13} aria-hidden />
                        <span>{isTested ? copy.tapTested : dog.adoptBtn}</span>
                      </button>
                    </article>
                  );
                })}
              </div>
            </div>

            <nav className="ch8-phone-nav" aria-label={brandName}>
              {(
                [
                  { id: "dogs", icon: <PawPrint size={11} aria-hidden />, label: copy.mobileNav.dogs },
                  { id: "matchmaker", icon: <Sparkles size={11} aria-hidden />, label: copy.mobileNav.matchmaker },
                  { id: "vet", icon: <Stethoscope size={11} aria-hidden />, label: copy.mobileNav.vet },
                  { id: "foster", icon: <HeartHandshake size={11} aria-hidden />, label: copy.mobileNav.foster },
                  { id: "apply", icon: <ClipboardCheck size={11} aria-hidden />, label: copy.mobileNav.apply },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-current={mobileTab === item.id ? "page" : undefined}
                  className={mobileTab === item.id ? "active" : ""}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    if (e.detail > 0) e.currentTarget.blur();
                    audio.sfx.tick();
                    setMobileTab(item.id);
                  }}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
            <div className="ch8-home-bar" aria-hidden />
          </div>

          <aside className="ch8-audit-card" aria-label={copy.auditTitle}>
            <div className="ch8-audit-head">
              <span className="ch8-audit-title">
                <ShieldCheck size={14} aria-hidden />
                {copy.auditTitle}
              </span>
              <span className="ch8-audit-pass">{copy.auditPassPill}</span>
            </div>

            <ul className="ch8-audit-list">
              {copy.auditMetrics.map((metric) => (
                <li key={metric.id} className="ch8-audit-row">
                  <span className="ch8-audit-label">
                    <CheckCircle2 size={13} aria-hidden />
                    {metric.label}
                  </span>
                  <span className="ch8-audit-val">{metric.value} ✓</span>
                </li>
              ))}
            </ul>

            <div className={`ch8-tap-status ${anyTapTested ? "verified" : ""}`}>
              <Sparkles size={13} aria-hidden />
              <span>{anyTapTested ? copy.tapTested : copy.tapPrompt}</span>
            </div>
          </aside>
        </div>
      ) : (
        <div className="ch8-desktop-shell" data-paws-reveal>
          <div className="ch8-desktop-top">
            <h2 className="ch8-headline">{copy.headline}</h2>
            <span className="ch8-vp-pill">{copy.desktopPill}</span>
          </div>

          <div className="ch8-desktop-grid">
            {copy.dogs.map((dog) => {
              const isTested = Boolean(testedDogs[dog.id]);
              return (
                <article key={dog.id} className="ch8-d-card">
                  <div className="ch8-d-photo" style={{ background: dog.frameBg }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={dog.sprite}
                      alt={`${dog.name} — ${dog.breed}`}
                      className="ch8-dog-img"
                      draggable={false}
                    />
                    <span className="ch8-d-barrio">
                      <MapPin size={10} aria-hidden /> {dog.neighborhood}
                    </span>
                  </div>

                  <div className="ch8-d-body">
                    <div className="dog-badges">
                      <VetVerifiedBadge lang={lang} compact />
                      <span className="tag ch8-tag-aa">
                        <ShieldCheck size={10} aria-hidden /> {copy.tagContrast}
                      </span>
                      <span className="tag vet">{copy.tagTouch}</span>
                    </div>

                    <div className="ch8-d-head">
                      <h3>{dog.name}</h3>
                      <span className="ch8-d-sub">
                        {dog.breed} · {dog.age}
                      </span>
                    </div>

                    <p className="ch8-d-note">{dog.note}</p>

                    <button
                      type="button"
                      className={`ch8-adopt-btn ch8-d-adopt ${isTested ? "tested" : ""}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        if (e.detail > 0) e.currentTarget.blur();
                        verifyTap(dog.id);
                      }}
                    >
                      <Heart size={14} aria-hidden />
                      <span>{isTested ? copy.tapTested : dog.adoptBtn}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

    </PawsAppShell>
  );
}
