/* eslint-disable @next/next/no-img-element */
"use client";

import { ArrowRight, Check, Cpu, Heart, MapPin, RotateCcw, Sparkles } from "lucide-react";
import { useEffect, useEffectEvent, useState, useSyncExternalStore, type Ref } from "react";
import { audio } from "../../engine/audio";
import {
  getChoicesSnapshot,
  getPriorityHighlightLabel,
  saveChoices,
  SERVER_CHOICES_SNAPSHOT,
  subscribeChoices,
} from "../../engine/choices";
import type { Lang } from "../../engine/i18n";
import { PawsAppShell, type PawsTabId } from "../../shared/PawsAppShell";
import { isTerminalConsumingKeys } from "../../shared/terminal";
import { useIsTouchMobile } from "../../shared/useIsTouchMobile";
import { CH2_COPY, LIVE_QUIZ_QUESTIONS, MATCH_DOG_ORDER, MATCH_DOGS, type MatchDog } from "./copy";

export interface MatchmakerPreviewProps {
  lang: Lang;
  modelLabel: string;
  specStyle: string;
  interactive: boolean;
  onContinue: () => void;
  ref?: Ref<HTMLDivElement>;
}

const SPEC_LABELS: Record<string, { en: string; es: string }> = {
  "quick-cards": { en: "30s Visual Cards", es: "Tarjetas 30s" },
  sliders: { en: "Lifestyle Sliders", es: "Controles de estilo de vida" },
  "chat-wizard": { en: "Shelter Interview", es: "Entrevista amable" },
};

export function MatchmakerPreview({
  lang,
  modelLabel,
  specStyle,
  interactive,
  onContinue,
  ref,
}: MatchmakerPreviewProps) {
  const copy = CH2_COPY[lang].preview;
  const isTouch = useIsTouchMobile();
  const choices = useSyncExternalStore(subscribeChoices, getChoicesSnapshot, () => SERVER_CHOICES_SNAPSHOT);
  const priorityLabel = getPriorityHighlightLabel(choices.matchPriority, lang);
  const resolvedSpecStyle = SPEC_LABELS[specStyle]?.[lang] ?? specStyle;
  const [activeTab, setActiveTab] = useState<"matchmaker" | "dogs">("matchmaker");
  const [stepIdx, setStepIdx] = useState(0);
  const [votes, setVotes] = useState<MatchDog["id"][]>([]);
  const [inspectedDog, setInspectedDog] = useState<MatchDog["id"] | null>(null);
  const [booked, setBooked] = useState(false);

  const isFinished = votes.length >= LIVE_QUIZ_QUESTIONS.length;
  const quizMatchedDogId: MatchDog["id"] = (() => {
    if (!isFinished) return "mia";
    const counts: Record<MatchDog["id"], number> = { mia: 0, canela: 0, toby: 0 };
    for (const v of votes) counts[v] += 1;
    if (counts.canela >= 2) return "canela";
    if (counts.toby >= 2) return "toby";
    if (counts.mia >= 1) return "mia";
    return votes[0] ?? "mia";
  })();
  const displayedDogId = inspectedDog ?? quizMatchedDogId;
  const matchedDog = MATCH_DOGS[displayedDogId];
  const currentQ = LIVE_QUIZ_QUESTIONS[stepIdx];

  const pickChoice = (favors: MatchDog["id"]) => {
    audio.sfx.pop();
    const nextVotes = [...votes, favors];
    setVotes(nextVotes);
    setInspectedDog(null);
    if (stepIdx + 1 < LIVE_QUIZ_QUESTIONS.length) {
      setStepIdx(stepIdx + 1);
    } else {
      audio.sfx.chime();
      const counts: Record<MatchDog["id"], number> = { mia: 0, canela: 0, toby: 0 };
      for (const v of nextVotes) counts[v] += 1;
      const winner: MatchDog["id"] =
        counts.canela >= 2 ? "canela" : counts.toby >= 2 ? "toby" : counts.mia >= 1 ? "mia" : (nextVotes[0] ?? "mia");
      saveChoices({ matchedDog: winner });
    }
  };

  const resetQuiz = () => {
    audio.sfx.tick();
    setStepIdx(0);
    setVotes([]);
    setInspectedDog(null);
    setBooked(false);
  };

  const onQuizKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
    if (isTerminalConsumingKeys() || document.querySelector(".chapter-map-overlay, .complete, [role='dialog']")) return;
    if (activeTab === "matchmaker" && !isFinished && currentQ && /^[1-3]$/.test(event.key)) {
      const choice = currentQ.choices[Number(event.key) - 1];
      if (choice) {
        event.preventDefault();
        event.stopPropagation();
        pickChoice(choice.favors);
      }
    }
  });

  useEffect(() => {
    if (!interactive) return;
    const handler = (event: KeyboardEvent) => onQuizKey(event);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [interactive]);

  const localizedModelLabel =
    lang === "es"
      ? modelLabel
          .replace(/\blow\b/, "bajo")
          .replace(/\bmedium\b/, "medio")
          .replace(/\bhigh\b/, "alto")
      : modelLabel;

  const handleTabSelect = (tab: PawsTabId): boolean => {
    if (tab === "dogs" || tab === "matchmaker") {
      setActiveTab(tab);
      return true;
    }
    return false;
  };

  return (
    <PawsAppShell
      ref={ref}
      chapter={2}
      lang={lang}
      url={copy.url}
      activeTab={activeTab}
      onTabSelect={handleTabSelect}
      stopAllClicks={interactive}
      className="ch2-preview"
      revealKey={activeTab === "dogs" ? "dogs" : isFinished ? "result" : `q${stepIdx}`}
      statusSlot={
        <div className="ch2-meta-strip">
          <span className="ch2-chip">
            <Cpu size={11} /> {localizedModelLabel}
          </span>
          <span className="ch2-chip warm">{copy.specTag(resolvedSpecStyle)}</span>
        </div>
      }
      footer={
        interactive && (
          <div className="ch2-footer-bar paws-cta-bar">
            <p className="ch2-footer-hint">{isTouch ? copy.tryHintTouch : copy.tryHint}</p>
            <button
              type="button"
              className="ch2-continue-btn"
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
      {activeTab === "dogs" ? (
        <div className="ch2-dogs-view" data-paws-reveal>
          <div className="ch2-dogs-head">
            <div>
              <h2 className="ch2-heading">
                {lang === "es" ? "3 perros iniciales en Huellas" : "3 starter dogs in Paws"}
              </h2>
              <p className="ch2-dogs-sub">
                {lang === "es"
                  ? "✓ Mia + las fotos de Canela y Toby que envió Elena del refugio esta mañana."
                  : "✓ Mia + Canela & Toby from the shelter photos Elena texted this morning."}
              </p>
            </div>
            <button
              type="button"
              className="ch2-switch-quiz-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                if (e.detail > 0) e.currentTarget.blur();
                audio.sfx.tick();
                setActiveTab("matchmaker");
              }}
            >
              <Sparkles size={12} />
              <span>{lang === "es" ? "Ir al Test" : "Open Matchmaker"}</span>
            </button>
          </div>

          <div className="ch2-dogs-grid">
            {MATCH_DOG_ORDER.map((id) => {
              const dog = MATCH_DOGS[id];
              return (
                <article key={dog.id} className="ch2-starter-dog-card">
                  <div
                    className="ch2-starter-dog-photo"
                    style={{ background: dog.frameBg, borderColor: dog.badgeColor }}
                  >
                    <div className="ch2-studio-stage">
                      <img src={dog.portrait} alt={dog.name} className="ch2-dog-img" draggable={false} />
                    </div>
                  </div>
                  <h3>{dog.name}</h3>
                  <p className="ch2-starter-dog-meta">
                    <MapPin size={10} aria-hidden /> {dog.neighborhood}
                  </p>
                  <p className="ch2-starter-dog-breed">{dog.breed[lang]}</p>
                  <p className="ch2-starter-dog-blurb">{dog.blurb[lang]}</p>
                </article>
              );
            })}
          </div>
        </div>
      ) : (
        <>
          <h2 className="ch2-heading">{copy.heading}</h2>

          {!isFinished && currentQ ? (
            <div className="ch2-quiz-card" data-paws-reveal>
              <div className="ch2-quiz-top">
                <span className="ch2-step-badge">
                  {copy.stepOf(stepIdx + 1, LIVE_QUIZ_QUESTIONS.length)}
                </span>
                <div className="ch2-progress-track" aria-hidden="true">
                  {LIVE_QUIZ_QUESTIONS.map((q, idx) => (
                    <span
                      key={q.id}
                      className={`ch2-progress-seg ${idx <= stepIdx ? "active" : ""}`}
                    />
                  ))}
                </div>
              </div>

              <p className="ch2-quiz-q">{currentQ.prompt[lang]}</p>
              {interactive && <p className="ch2-quiz-sub">{isTouch ? copy.subTouch : copy.sub}</p>}

              <div className="ch2-choice-grid">
                {currentQ.choices.map((choice, idx) => (
                  <button
                    key={choice.id}
                    type="button"
                    className="ch2-choice-btn"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={(event) => {
                      if (event.detail > 0) event.currentTarget.blur();
                      pickChoice(choice.favors);
                    }}
                  >
                    <span className="ch2-choice-key">{idx + 1}</span>
                    <span>{choice.label[lang]}</span>
                  </button>
                ))}
              </div>

              <div className="ch2-roster-strip">
                <span className="ch2-roster-label">{copy.rosterLabel}</span>
                <div className="ch2-roster-cards">
                  {MATCH_DOG_ORDER.map((id) => {
                    const dog = MATCH_DOGS[id];
                    return (
                      <div key={dog.id} className="ch2-roster-card" style={{ borderColor: dog.badgeColor }}>
                        <div className="ch2-roster-photo" style={{ background: dog.frameBg }}>
                          <div className="ch2-studio-stage">
                            <img src={dog.portrait} alt={dog.name} className="ch2-dog-img" draggable={false} />
                          </div>
                        </div>
                        <div className="ch2-roster-meta">
                          <strong>{dog.name}</strong>
                          <span>{dog.neighborhood}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="ch2-result-wrap" data-paws-reveal>
              <div
                className="ch2-result-card"
                style={{ borderColor: matchedDog.badgeColor }}
              >
                <div
                  className="ch2-portrait-frame"
                  style={{ background: matchedDog.frameBg, borderColor: matchedDog.badgeColor }}
                >
                  <div className="ch2-portrait-inner">
                    <img
                      src={matchedDog.portrait}
                      alt={matchedDog.name}
                      className="ch2-dog-img"
                    />
                  </div>
                </div>
                <div className="ch2-result-info">
                  <div className="ch2-result-head">
                    <h3>{matchedDog.name}</h3>
                    <span className="ch2-match-pill" style={{ background: matchedDog.badgeColor }}>
                      {priorityLabel
                        ? /\d+%/.test(priorityLabel)
                          ? priorityLabel.replace(/\d+%/, `${matchedDog.matchPct}%`)
                          : `${matchedDog.matchPct}% · ${priorityLabel}`
                        : `${matchedDog.matchPct}% · ${copy.yourMatch}`}
                    </span>
                  </div>
                  <p className="where ch2-result-where">
                    <MapPin size={12} style={{ display: "inline", verticalAlign: "-2px" }} />{" "}
                    {matchedDog.neighborhood} · {matchedDog.breed[lang]}
                  </p>
                  <div className="ch2-tags">
                    {matchedDog.vibeTags[lang].map((tag) => (
                      <span key={tag}>{tag}</span>
                    ))}
                  </div>
                  <p className="ch2-result-blurb">{matchedDog.blurb[lang]}</p>
                  <div className="ch2-result-actions">
                    <button
                      type="button"
                      className={`ch2-meet-btn ${booked ? "booked" : ""}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={(event) => {
                        if (event.detail > 0) event.currentTarget.blur();
                        audio.sfx.happyBark();
                        setBooked(true);
                      }}
                    >
                      {booked ? <Check size={13} /> : <Heart size={13} />}
                      <span>{booked ? copy.meetBooked : copy.meetBtn}</span>
                    </button>
                    <button
                      type="button"
                      className="ch2-retake-btn"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={(event) => {
                        if (event.detail > 0) event.currentTarget.blur();
                        resetQuiz();
                      }}
                    >
                      <RotateCcw size={11} style={{ display: "inline", verticalAlign: "-1px", marginRight: 4 }} />
                      {copy.retake}
                    </button>
                  </div>
                </div>
              </div>

              <div className="ch2-dog-switcher" role="tablist" aria-label={copy.rosterLabel}>
                {MATCH_DOG_ORDER.map((id) => {
                  const dog = MATCH_DOGS[id];
                  const active = dog.id === matchedDog.id;
                  return (
                    <button
                      key={dog.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={`ch2-dog-tab ${active ? "active" : ""}`}
                      style={active ? { borderColor: dog.badgeColor } : undefined}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={(event) => {
                        if (event.detail > 0) event.currentTarget.blur();
                        audio.sfx.tick();
                        setInspectedDog(dog.id);
                        saveChoices({ matchedDog: dog.id });
                        setBooked(false);
                      }}
                    >
                      <div
                        className="ch2-switcher-photo"
                        style={{ background: dog.frameBg, borderColor: dog.badgeColor }}
                      >
                        <div className="ch2-studio-stage">
                          <img src={dog.portrait} alt={dog.name} className="ch2-dog-img" draggable={false} />
                        </div>
                      </div>
                      <span className="ch2-tab-meta">
                        <strong>{dog.name}</strong>
                        <small style={{ color: dog.badgeColor }}>{dog.matchPct}%</small>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

    </PawsAppShell>
  );
}
