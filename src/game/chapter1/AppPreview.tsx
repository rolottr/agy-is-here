"use client";

import { Heart, Map, MapPin, ShieldCheck } from "lucide-react";
import type { Ref } from "react";
import { UI_COPY, type Lang } from "../engine/i18n";
import { PawsAppShell } from "../shared/PawsAppShell";

/** The app Agy "built": v0.1 local starter prototype showing Paws / Huellas with Mia's first profile. */
export function AppPreview({
  lang,
  polished = false,
  ref,
}: {
  lang: Lang;
  polished?: boolean;
  ref?: Ref<HTMLDivElement>;
}) {
  const copy = UI_COPY[lang];
  const p = copy.preview;
  return (
    <PawsAppShell
      ref={ref}
      chapter={1}
      lang={lang}
      url={p.url}
      polished={polished}
      className="ch1-preview"
    >
      <h2>{p.headline}</h2>
      {/* What Agy built: on a short screen the window opens scrolled to it (with the headline
          above), past the browser bar and the app's nav (PawsAppShell useRevealBuilt). */}
      <article className="dog-card" data-paws-reveal>
        <div className="dog-photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/game/dog-bandaged.webp"
            alt={p.photoAlt}
            className="dog-photo-img"
            draggable={false}
          />
        </div>
        <div className="dog-info">
          <div className="dog-badges">
            <span className="tag">{p.foundTonight}</span>
            {polished && (
              <span className="tag vet">
                <ShieldCheck size={11} /> {p.vetChecked}
              </span>
            )}
          </div>
          <h3>Mia</h3>
          <p className="where">
            <MapPin size={14} /> {p.location}
          </p>
          <p>{p.desc}</p>
          <span className="adopt">
            <Heart size={15} /> {p.adoptBtn}
          </span>
        </div>
      </article>
      {polished ? (
        <div className="map-banner">
          <Map size={15} />
          <span>{p.mapPill}</span>
        </div>
      ) : (
        <div className="more-dogs" aria-hidden>
          <span /> <span /> <span />
        </div>
      )}
    </PawsAppShell>
  );
}
