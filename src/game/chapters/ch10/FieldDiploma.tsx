"use client";

import { Check, Copy, Download, MessageCircle, Share2 } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { HEROES, type HeroName } from "../../engine/assets";
import { audio } from "../../engine/audio";
import { getChoicesSnapshot, SERVER_CHOICES_SNAPSHOT, subscribeChoices } from "../../engine/choices";
import type { Lang } from "../../engine/i18n";
import { CH10_COPY } from "./copy";
import { downloadPersonalizedDropZip } from "./dropZip";

export interface FieldDiplomaProps {
  hero: HeroName;
  lang: Lang;
}

const FALLBACK_SHARE_URL = "https://agy-is-here.vercel.app";

function VercelTriangleIcon({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={Math.round((size * 65) / 76)} viewBox="0 0 76 65" fill="currentColor" aria-hidden="true">
      <path d="M37.5274 0L75.0548 65H0L37.5274 0Z" />
    </svg>
  );
}

export function FieldDiploma({ hero, lang }: FieldDiplomaProps) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [zipState, setZipState] = useState<"idle" | "packaging" | "done">("idle");
  const [canNativeShare, setCanNativeShare] = useState(false);
  const [shareUrl, setShareUrl] = useState(FALLBACK_SHARE_URL);
  const copyTimerRef = useRef<number | null>(null);
  const zipTimerRef = useRef<number | null>(null);
  const choices = useSyncExternalStore(subscribeChoices, getChoicesSnapshot, () => SERVER_CHOICES_SNAPSHOT);

  const copy = CH10_COPY[lang].share;
  const dropCopy = CH10_COPY[lang].drop;
  const heroName = HEROES[hero].displayName;
  const shareText = copy.shareText(heroName);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      if (typeof window !== "undefined") {
        const origin = window.location.origin;
        if (origin && !origin.includes("localhost") && !origin.includes("127.0.0.1")) {
          setShareUrl(origin);
        }
        if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
          setCanNativeShare(true);
        }
      }
    });
    return () => {
      window.cancelAnimationFrame(id);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (zipTimerRef.current !== null) window.clearTimeout(zipTimerRef.current);
    };
  }, []);

  const handleCopyLink = async () => {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const ta = document.createElement("textarea");
        ta.value = shareUrl;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy") === true;
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      audio.sfx.chime();
      setCopyStatus("copied");
    } else {
      audio.sfx.deny();
      setCopyStatus("failed");
    }
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopyStatus("idle"), 3000);
  };

  const handleNativeShare = async () => {
    audio.sfx.tick();
    try {
      await navigator.share({
        title: "AGY IS HERE",
        text: shareText,
        url: shareUrl,
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      if (name !== "AbortError") {
        await handleCopyLink();
      }
    }
  };

  const handleDownloadZip = async () => {
    if (zipState === "packaging") return;
    setZipState("packaging");
    audio.sfx.tick();
    try {
      await downloadPersonalizedDropZip({ lang, hero, choices });
      audio.sfx.chime();
      setZipState("done");
      if (zipTimerRef.current !== null) window.clearTimeout(zipTimerRef.current);
      zipTimerRef.current = window.setTimeout(() => setZipState("idle"), 3200);
    } catch {
      setZipState("idle");
    }
  };

  const xIntentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`;
  const linkedInUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`;

  const zipBtnLabel =
    zipState === "packaging"
      ? dropCopy.packagingZipPill
      : zipState === "done"
        ? dropCopy.downloadedZipPill
        : dropCopy.downloadZipBtn;

  return (
    <section className="ch10-share-card" aria-label={copy.title}>
      <div className="ch10-share-header">
        <h3>{copy.title}</h3>
        <p className="ch10-share-sub">{copy.subtitle}</p>
      </div>

      {/* Exact uncropped 1200x630 /og-image.png social share banner */}
      <div className="ch10-og-preview">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/og-image.png"
          alt={copy.ogAlt}
          width={1200}
          height={630}
          className="ch10-og-img"
          draggable={false}
          onError={(e) => {
            if (!e.currentTarget.dataset.fb) {
              e.currentTarget.dataset.fb = "1";
              e.currentTarget.src = "/game/bg-turia-festival.webp";
            }
          }}
        />
      </div>

      {/* Clean social share actions */}
      <div className="ch10-share-actions" role="group" aria-label={copy.title}>
        <a
          href={xIntentUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="ch10-share-btn x"
          onClick={() => audio.sfx.tick()}
        >
          <span>{copy.xBtn}</span>
        </a>

        <a
          href={linkedInUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="ch10-share-btn linkedin"
          onClick={() => audio.sfx.tick()}
        >
          <span className="ch10-in-glyph" aria-hidden>
            in
          </span>
          <span>{copy.linkedinBtn}</span>
        </a>

        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="ch10-share-btn whatsapp"
          onClick={() => audio.sfx.tick()}
        >
          <MessageCircle size={13} aria-hidden />
          <span>{copy.whatsappBtn}</span>
        </a>

        {canNativeShare && (
          <button type="button" className="ch10-share-btn native" onClick={() => void handleNativeShare()}>
            <Share2 size={13} aria-hidden />
            <span>{copy.nativeBtn}</span>
          </button>
        )}

        <button
          type="button"
          className={`ch10-share-btn copy ${copyStatus === "copied" ? "copied" : ""}`}
          onClick={() => void handleCopyLink()}
        >
          {copyStatus === "copied" ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
          <span>
            {copyStatus === "copied"
              ? copy.copiedPill
              : copyStatus === "failed"
                ? copy.copyFailed
                : copy.copyBtn}
          </span>
        </button>
      </div>

      <span className="sr-only" role="status" aria-live="polite">
        {copyStatus === "copied" ? copy.copiedPill : copyStatus === "failed" ? copy.copyFailed : ""}
      </span>

      {/* Prominent Vercel Drop export & publish bar */}
      <div className="ch10-share-drop-bar">
        <span className="ch10-share-drop-label">{copy.dropPromptLabel}</span>
        <div className="ch10-share-foot-links">
          <button
            type="button"
            className="ch10-zip-dl-btn"
            disabled={zipState === "packaging"}
            onClick={() => void handleDownloadZip()}
          >
            <Download size={13} aria-hidden />
            <span>{zipBtnLabel}</span>
          </button>
          <a
            href="https://vercel.com/drop"
            target="_blank"
            rel="noopener noreferrer"
            className="ch10-vercel-drop-cta"
          >
            <VercelTriangleIcon size={12} />
            <span>{dropCopy.openVercelDropBtn}</span>
          </a>
        </div>
      </div>
    </section>
  );
}
