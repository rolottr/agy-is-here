"use client";

import {
  ArrowDown,
  ArrowRight,
  Download,
  FolderUp,
  Globe,
  Heart,
  PawPrint,
  Rocket,
  Share2,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
  type Ref,
} from "react";
import type { HeroName } from "../../engine/assets";
import { audio } from "../../engine/audio";
import { getChoicesSnapshot, SERVER_CHOICES_SNAPSHOT, subscribeChoices } from "../../engine/choices";
import type { Lang } from "../../engine/i18n";
import { PawsAppShell, VetVerifiedBadge } from "../../shared/PawsAppShell";
import { useIsTouchMobile } from "../../shared/useIsTouchMobile";
import { CH10_COPY, CH10_HAPPY_DOGS, CH10_LIVE_ADOPTION_FEED } from "./copy";
import { downloadPersonalizedDropZip } from "./dropZip";

export interface VercelDropCardProps {
  hero: HeroName;
  lang: Lang;
  paused?: boolean;
  diplomaReady?: boolean;
  onDeployedLive: () => void;
  onClaimDiploma: () => void;
  ref?: Ref<HTMLDivElement>;
}

type DeployPhase = "ready" | "uploading" | "ssl" | "live";

function VercelTriangleIcon({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={Math.round((size * 65) / 76)} viewBox="0 0 76 65" fill="currentColor" aria-hidden="true">
      <path d="M37.5274 0L75.0548 65H0L37.5274 0Z" />
    </svg>
  );
}

export function VercelDropCard({
  hero,
  lang,
  paused = false,
  diplomaReady = false,
  onDeployedLive,
  onClaimDiploma,
  ref,
}: VercelDropCardProps) {
  const [phase, setPhase] = useState<DeployPhase>("ready");
  const [dragOver, setDragOver] = useState(false);
  const [progress, setProgress] = useState(0);
  const [appsCount, setAppsCount] = useState(0);
  const [visibleFeedCount, setVisibleFeedCount] = useState(1);
  const [zipState, setZipState] = useState<"idle" | "packaging" | "done">("idle");
  const choices = useSyncExternalStore(subscribeChoices, getChoicesSnapshot, () => SERVER_CHOICES_SNAPSHOT);
  const isTouch = useIsTouchMobile();
  // Finger / pen drag of the folder chip (HTML5 drag-and-drop only works with a mouse).
  const [chipOffset, setChipOffset] = useState<{ x: number; y: number } | null>(null);
  const chipDragRef = useRef<{
    id: number;
    x: number;
    y: number;
    scroll: number;
    moved: boolean;
    /** Where the finger last was (a release or cancel can report a stale or zero position). */
    lastX: number;
    lastY: number;
  } | null>(null);
  /** Mirrors dragOver for the pointer handlers: the zone lit green when the finger left the glass. */
  const dragOverRef = useRef(false);
  const suppressChipClickUntilRef = useRef(0);
  const dropzoneRef = useRef<HTMLDivElement>(null);

  const dropBtnRef = useRef<HTMLButtonElement>(null);
  const diplomaBtnRef = useRef<HTMLButtonElement>(null);
  const timersRef = useRef<number[]>([]);
  const mountedAtRef = useRef(0);
  const pausedRef = useRef(paused);
  const pendingSslRef = useRef(false);
  const pendingLiveRef = useRef(false);
  const onDeployedLiveRef = useRef(onDeployedLive);
  const onClaimDiplomaRef = useRef(onClaimDiploma);

  useEffect(() => {
    mountedAtRef.current = performance.now();
  }, []);

  useEffect(() => {
    pausedRef.current = paused;
    if (!paused) {
      if (pendingLiveRef.current) {
        pendingLiveRef.current = false;
        pendingSslRef.current = false;
        setProgress(100);
        setPhase("live");
        audio.sfx.chime();
        onDeployedLiveRef.current();
      } else if (pendingSslRef.current) {
        pendingSslRef.current = false;
        setProgress(68);
        setPhase("ssl");
        audio.sfx.pop();
      }
    }
  }, [paused]);

  useEffect(() => {
    onDeployedLiveRef.current = onDeployedLive;
  }, [onDeployedLive]);

  useEffect(() => {
    onClaimDiplomaRef.current = onClaimDiploma;
  }, [onClaimDiploma]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  // Prevent browser navigation if a user drags a Finder folder and misses the dropzone
  useEffect(() => {
    const preventNav = (event: globalThis.DragEvent) => {
      event.preventDefault();
    };
    window.addEventListener("dragover", preventNav);
    window.addEventListener("drop", preventNav);
    return () => {
      window.removeEventListener("dragover", preventNav);
      window.removeEventListener("drop", preventNav);
    };
  }, []);

  // Auto-focus primary CTA so keyboard Enter / Space works effortlessly
  useEffect(() => {
    if (phase === "ready" && !paused) {
      const id = window.setTimeout(() => dropBtnRef.current?.focus(), 80);
      return () => window.clearTimeout(id);
    }
    if (phase === "live" && diplomaReady && !paused) {
      const id = window.setTimeout(() => diplomaBtnRef.current?.focus(), 100);
      return () => window.clearTimeout(id);
    }
  }, [phase, diplomaReady, paused]);

  // Global Enter/Space fallback while Dropzone is ready
  useEffect(() => {
    if (phase !== "ready" || paused) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      if (performance.now() - mountedAtRef.current < 400) return;
      if (document.querySelector(".chapter-map-overlay, .complete, .reset-popover")) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        target !== document.body &&
        target.closest('button, a, input, textarea, select, [role="button"], [role="dialog"]')
      ) {
        return;
      }
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        dropBtnRef.current?.click();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, paused]);

  // Animate adoption applications counter up to 43/43 AND stagger live adoption feed items once live!
  useEffect(() => {
    if (phase !== "live") return;
    let current = 0;
    const counterInterval = window.setInterval(() => {
      if (pausedRef.current) return;
      current = Math.min(43, current + 3);
      setAppsCount(current);
      if (current >= 43) window.clearInterval(counterInterval);
    }, 65);

    let feedIdx = 1;
    const feedInterval = window.setInterval(() => {
      if (pausedRef.current) return;
      feedIdx += 1;
      setVisibleFeedCount(feedIdx);
      audio.sfx.pop();
      if (feedIdx >= CH10_LIVE_ADOPTION_FEED.length) {
        window.clearInterval(feedInterval);
      }
    }, 460);

    return () => {
      window.clearInterval(counterInterval);
      window.clearInterval(feedInterval);
    };
  }, [phase]);

  const setZoneLit = (lit: boolean) => {
    dragOverRef.current = lit;
    setDragOver((prev) => (prev === lit ? prev : lit));
  };

  const startDeploy = () => {
    setZoneLit(false);
    if (phase !== "ready" || pausedRef.current) return;
    setPhase("uploading");
    setProgress(32);
    audio.sfx.whoosh();

    timersRef.current.push(
      window.setTimeout(() => {
        if (pausedRef.current) {
          pendingSslRef.current = true;
          return;
        }
        setProgress(68);
        setPhase("ssl");
        audio.sfx.pop();
      }, 780),
      window.setTimeout(() => {
        if (pausedRef.current) {
          pendingLiveRef.current = true;
          return;
        }
        setProgress(100);
        setPhase("live");
        audio.sfx.chime();
        onDeployedLiveRef.current();
      }, 1750),
    );
  };

  const copy = CH10_COPY[lang].drop;

  const handleDragStart = (event: DragEvent<HTMLDivElement>) => {
    event.dataTransfer.setData("text/plain", copy.folderPath);
    event.dataTransfer.effectAllowed = "copyMove";
    audio.sfx.tick();
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    if (!dragOverRef.current) setZoneLit(true);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    startDeploy();
  };

  // A drag that ends anywhere (dropped outside, cancelled with Esc) never leaves the zone lit.
  useEffect(() => {
    if (phase !== "ready") return;
    const clear = () => {
      if (!chipDragRef.current) setZoneLit(false);
    };
    window.addEventListener("dragend", clear);
    window.addEventListener("drop", clear);
    return () => {
      window.removeEventListener("dragend", clear);
      window.removeEventListener("drop", clear);
    };
  }, [phase]);

  // The drop zone (a little larger, so a drop on its edge counts), or the sticky Drop & Publish bar
  // that covers its lower part on small phones.
  const isOverDropzone = (x: number, y: number) => {
    const zone = dropzoneRef.current;
    const targets = [zone, zone?.closest(".paws-shell")?.querySelector(".ch10-drop-footer")];
    const slack = 16;
    return targets.some((el) => {
      const rect = el?.getBoundingClientRect();
      return Boolean(
        rect &&
          rect.width > 0 &&
          x >= rect.left - slack &&
          x <= rect.right + slack &&
          y >= rect.top - slack &&
          y <= rect.bottom + slack,
      );
    });
  };

  /** Scroll offset of the preview window and its page, so the dragged chip follows the finger. */
  const previewScroll = (chip: HTMLElement) => {
    const scroller = chip.closest<HTMLElement>(".paws-shell");
    return (scroller?.scrollTop ?? 0) + (scroller?.querySelector<HTMLElement>(".paws-shell-page")?.scrollTop ?? 0);
  };

  const handleChipPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    // A mouse uses the HTML5 drag, except where that is off (touch screens, an iPad with a trackpad).
    if (phase !== "ready" || (event.pointerType === "mouse" && !isTouch) || !event.isPrimary) return;
    chipDragRef.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      scroll: previewScroll(event.currentTarget),
      moved: false,
      lastX: event.clientX,
      lastY: event.clientY,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // A pointer that is already gone cannot be captured; the drag still tracks it while it lasts.
    }
  };

  const handleChipPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = chipDragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 8) return;
      drag.moved = true;
      audio.sfx.tick();
    }
    setChipOffset({ x: dx, y: dy + previewScroll(event.currentTarget) - drag.scroll });
    // Dragging toward the bottom edge scrolls the preview so the drop zone comes into view.
    const scroller = event.currentTarget.closest<HTMLElement>(".paws-shell");
    const page = scroller?.querySelector<HTMLElement>(".paws-shell-page");
    for (const box of [scroller, page]) {
      if (!box || box.scrollHeight <= box.clientHeight + 1) continue;
      const rect = box.getBoundingClientRect();
      if (event.clientY > rect.bottom - 56) box.scrollTop += 14;
      else if (event.clientY < rect.top + 40) box.scrollTop -= 14;
    }
    setZoneLit(isOverDropzone(event.clientX, event.clientY));
  };

  /**
   * The finger left the glass (pointerup), or the system took the pointer away (pointercancel,
   * lostpointercapture: iOS can cancel a drag as the finger lifts). It is a drop when the zone was lit
   * or the release point, or the last point the finger was seen at, is over the zone.
   */
  const endChipDrag = (event: ReactPointerEvent<HTMLDivElement>, released: boolean) => {
    const drag = chipDragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    chipDragRef.current = null;
    setChipOffset(null);
    const lit = dragOverRef.current;
    setZoneLit(false);
    if (!drag.moved) return;
    suppressChipClickUntilRef.current = performance.now() + 450;
    const releasedOver = released && isOverDropzone(event.clientX, event.clientY);
    if (lit || releasedOver || isOverDropzone(drag.lastX, drag.lastY)) startDeploy();
  };

  const handleDownloadZip = async () => {
    if (zipState === "packaging") return;
    setZipState("packaging");
    audio.sfx.tick();
    try {
      await downloadPersonalizedDropZip({ lang, hero, choices });
      audio.sfx.chime();
      setZipState("done");
      timersRef.current.push(window.setTimeout(() => setZipState("idle"), 3200));
    } catch {
      setZipState("idle");
    }
  };

  const zipBtnLabel =
    zipState === "packaging"
      ? copy.packagingZipPill
      : zipState === "done"
        ? copy.downloadedZipPill
        : copy.downloadZipBtn;

  const extLink = (
    <div className="ch10-bar-actions">
      <button
        type="button"
        className="ch10-zip-dl-btn compact"
        disabled={zipState === "packaging"}
        onClick={() => void handleDownloadZip()}
      >
        <Download size={11} aria-hidden />
        <span>
          {zipState === "done"
            ? copy.downloadedZipPill
            : zipState === "packaging"
              ? "…"
              : `${copy.folderPath}.zip`}
        </span>
      </button>
      <a
        href="https://vercel.com/drop"
        target="_blank"
        rel="noopener noreferrer"
        className="ch10-vercel-drop-cta compact"
      >
        <VercelTriangleIcon size={10} />
        <span>{copy.openVercelDropBtn}</span>
      </a>
    </div>
  );

  return (
    <PawsAppShell
      ref={ref}
      chapter={10}
      lang={lang}
      url={phase === "live" ? copy.liveUrl : `https://${copy.barTitle}`}
      live={phase === "live"}
      darkDeployMode={phase !== "live"}
      hideAppHeader={phase !== "live"}
      stopAllClicks={phase !== "live"}
      className={`ch10-drop-window ${phase === "live" ? "is-live" : ""}`}
      pageClassName="ch10-drop-body"
      revealKey={phase}
      barRight={extLink}
      footer={
        phase === "ready" ? (
          <div className="ch10-drop-footer paws-cta-bar">
            <button ref={dropBtnRef} type="button" className="ch10-drop-cta" onClick={startDeploy}>
              <Rocket size={15} aria-hidden />
              <span>{isTouch ? copy.dropBtn.replace(/\s*⏎$/, "") : copy.dropBtn}</span>
            </button>
          </div>
        ) : phase === "live" && diplomaReady ? (
          <div className="ch10-diploma-footer paws-cta-bar">
            <button
              ref={diplomaBtnRef}
              type="button"
              className="ch10-diploma-cta"
              onClick={() => {
                audio.sfx.enter();
                onClaimDiplomaRef.current();
              }}
            >
              <Share2 size={15} aria-hidden />
              <span>{isTouch ? copy.openDiplomaBtn.replace(/\s*⏎$/, "") : copy.openDiplomaBtn}</span>
              <ArrowRight size={15} aria-hidden />
            </button>
          </div>
        ) : null
      }
    >
      {phase !== "live" ? (
        <>
          <div className="ch10-vercel-brand">
            <VercelTriangleIcon size={20} />
            <strong>Vercel Drop</strong>
            <span className="ch10-vercel-tag">{copy.explainerTag}</span>
          </div>

          <p className="ch10-drop-explainer">{copy.explainerNote}</p>

          {phase === "ready" && (
            <div className="ch10-drag-banner" role="note">
              {isTouch ? copy.dragBannerTouch : copy.dragBanner}
            </div>
          )}

          <div className="ch10-drop-stage" data-paws-reveal>
            {/* Draggable & keyboard-activatable finished app folder chip */}
            <div
              className={`ch10-folder-chip ${phase === "ready" ? "pulse-ready" : "launched"} ${chipOffset ? "dragging" : ""}`}
              role="button"
              tabIndex={phase === "ready" ? 0 : -1}
              // Touch drags go through the pointer handlers: iPadOS would also start its own (HTML5) drag
              // on a long press, which can end without a drop and leave the zone lit.
              draggable={phase === "ready" && !isTouch}
              onDragStart={handleDragStart}
              onPointerDown={handleChipPointerDown}
              onPointerMove={handleChipPointerMove}
              onPointerUp={(e) => endChipDrag(e, true)}
              onPointerCancel={(e) => endChipDrag(e, false)}
              onLostPointerCapture={(e) => endChipDrag(e, false)}
              onClick={() => {
                if (performance.now() < suppressChipClickUntilRef.current) return;
                startDeploy();
              }}
              style={
                chipOffset
                  ? { transform: `translate(${chipOffset.x}px, ${chipOffset.y}px) scale(1.03)`, transition: "none" }
                  : undefined
              }
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
                  e.preventDefault();
                  startDeploy();
                }
              }}
              title={isTouch ? copy.dragChipHintTouch : copy.dragChipHint}
            >
              <div className="ch10-folder-icon">
                <FolderUp size={24} aria-hidden />
              </div>
              <div className="ch10-folder-text">
                <strong>📁 {copy.folderName}</strong>
                <span>{copy.folderMeta}</span>
                <em>{isTouch ? copy.dragChipHintTouch : copy.dragChipHint}</em>
              </div>
              {phase === "ready" && (
                <span className="ch10-grab-pill" aria-hidden>
                  ⋮⋮
                </span>
              )}
            </div>

            {/* Unmistakable animated dashed arrow + ghost-drag motion pointing straight into Vercel Drop */}
            {phase === "ready" && (
              <div className="ch10-drag-guide" aria-hidden>
                <span className="ch10-drag-dashed" />
                <span className="ch10-ghost-folder">
                  <FolderUp size={12} />
                  <span>{copy.dragArrowLabel}</span>
                  <ArrowDown size={13} />
                </span>
                <span className="ch10-drag-dashed" />
              </div>
            )}

            {/* Tactile Vercel Dropzone (drag-and-drop OR Enter/Space!) */}
            <div
              ref={dropzoneRef}
              className={`ch10-dropzone ${phase === "ready" ? "pulse-target" : ""} ${dragOver ? "drag-over" : ""} ${phase !== "ready" ? "deploying" : ""}`}
              onDragOver={handleDragOver}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setZoneLit(false);
                }
              }}
              onDrop={handleDrop}
            >
              {phase === "ready" ? (
                <>
                  <UploadCloud size={28} className="ch10-cloud-icon" aria-hidden />
                  <h3>{copy.dropzoneTitle}</h3>
                  <p>{isTouch ? copy.dropzoneSubTouch : copy.dropzoneSub}</p>
                  <div className="ch10-drop-secondary-row">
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
                      <span>{copy.openVercelDropBtn}</span>
                    </a>
                  </div>
                </>
              ) : (
                <div className="ch10-deploy-progress" role="status" aria-live="polite">
                  <div className="ch10-spinner-row">
                    <span className="ch10-spin" />
                    <strong>{phase === "uploading" ? copy.stageUpload : copy.stageSsl}</strong>
                  </div>
                  <div className="ch10-bar-track">
                    <div className="ch10-bar-fill" style={{ width: `${progress}%` }} />
                  </div>
                  <p className="ch10-edge-note">
                    <Globe size={12} aria-hidden /> {copy.stageEdge}
                  </p>
                </div>
              )}
            </div>
          </div>

        </>
      ) : (
        <div className="ch10-live-panel">
          <div className="ch10-live-banner" role="status" aria-live="polite">
            <span className="ch10-live-pill">{copy.liveBadge}</span>
            <span className="ch10-live-domain">{copy.liveUrl}</span>
          </div>

          <div className="ch10-counter-hero">
            <div className="ch10-counter-num">
              <PawPrint size={22} aria-hidden />
              <strong>{appsCount} / 43</strong>
            </div>
            <p>{copy.appsCounterLabel}</p>
          </div>

          {/* Vibrant Happy Adopted Dog Portrait Grid (all 7 Valencia shelter dogs!) */}
          <section className="ch10-happy-pack" aria-label={copy.adoptedGridTitle}>
            <div className="ch10-section-head">
              <span>
                <Sparkles size={12} aria-hidden /> {copy.adoptedGridTitle}
              </span>
              <span className="ch10-pack-badges">
                <VetVerifiedBadge lang={lang} compact />
                <span className="ch10-matched-tag">
                  <Heart size={11} aria-hidden /> 43/43
                </span>
              </span>
            </div>
            <div className="ch10-dog-pack-grid">
              {CH10_HAPPY_DOGS.map((dog, idx) => (
                <div
                  key={dog.id}
                  className={`ch10-pack-item ${dog.featured ? "is-mia" : ""}`}
                  style={{ animationDelay: `${idx * 90}ms` }}
                >
                  <div className="ch10-pack-frame">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={dog.img}
                      alt=""
                      className="ch10-pack-img"
                      draggable={false}
                      onError={(e) => {
                        if (!e.currentTarget.dataset.fb) {
                          e.currentTarget.dataset.fb = "1";
                          e.currentTarget.src = "/game/dog-idle.webp";
                        }
                      }}
                    />
                    <span className="ch10-pack-heart" aria-hidden>
                      ♥
                    </span>
                  </div>
                  <strong>{dog.name}</strong>
                  <span>{dog.barrio[lang]}</span>
                </div>
              ))}
            </div>
          </section>

          {/* Animated Staggered Live Adoption Feed */}
          <section className="ch10-adoption-feed" aria-label={copy.liveFeedTitle} aria-live="polite">
            <div className="ch10-section-head">
              <span>
                <Heart size={12} aria-hidden /> {copy.liveFeedTitle}
              </span>
            </div>
            <div className="ch10-feed-list">
              {CH10_LIVE_ADOPTION_FEED.slice(0, Math.max(1, visibleFeedCount)).map((post) => (
                <div key={post.id} className={`ch10-feed-card ${post.highlight ? "is-mia" : ""}`}>
                  <span className="ch10-feed-icon" aria-hidden>
                    {post.icon}
                  </span>
                  <span className="ch10-feed-text">{post.text[lang]}</span>
                </div>
              ))}
            </div>
          </section>

          <div className="ch10-live-actions">
            <div className="ch10-live-export-group">
              <button
                type="button"
                className="ch10-zip-dl-btn on-light"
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
                className="ch10-vercel-drop-cta on-light"
              >
                <VercelTriangleIcon size={11} />
                <span>{copy.openVercelDropBtn}</span>
              </a>
            </div>
          </div>

        </div>
      )}
    </PawsAppShell>
  );
}
