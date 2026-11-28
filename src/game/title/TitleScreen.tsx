"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { preload } from "react-dom";
import { HEROES, type HeroName } from "../engine/assets";
import { audio } from "../engine/audio";
import { i18n, UI_COPY } from "../engine/i18n";
import { useIsTouchMobile } from "../shared/useIsTouchMobile";
import { TitleScene } from "./scene";

const SIDES: { hero: HeroName; side: "left" | "right" }[] = [
  { hero: "alex", side: "left" },
  { hero: "lu", side: "right" },
];

export function TitleScreen({ onPick }: { onPick: (hero: HeroName) => void }) {
  preload("/game/bg-night.webp", { as: "image", fetchPriority: "high" });
  preload("/game/logo.webp", { as: "image", fetchPriority: "high" });
  const back = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const scene = useRef<TitleScene | null>(null);
  const [ready, setReady] = useState(false);
  const [hover, setHover] = useState<HeroName | null>(null);
  const [picked, setPicked] = useState<HeroName | null>(null);
  const armed = useRef(false);
  const { uiLang } = useSyncExternalStore(i18n.subscribe, i18n.getSnapshot, () => ({
    uiLang: "en" as const,
    speechLang: "en" as const,
    speechPending: false,
  }));
  const isMobile = useIsTouchMobile();
  const copy = UI_COPY[uiLang];
  const mobileShortcutHint = hover
    ? uiLang === "es"
      ? `Toca otra vez a ${HEROES[hover].displayName} para empezar ▶`
      : `Tap ${HEROES[hover].displayName} again to play ▶`
    : uiLang === "es"
      ? "Toca a Nick o a Lu · Doble toque para jugar"
      : "Tap Nick or Lu · Double-tap to play";

  useEffect(() => {
    let disposed = false;
    const created = new TitleScene(back.current!, front.current!, {
      onReady: () => setReady(true),
      onPicked: (hero) => onPick(hero),
    });
    scene.current = created;
    void created.load().then(() => {
      if (!disposed) created.begin();
    });
    return () => {
      disposed = true;
      created.dispose();
    };
  }, [onPick]);

  const highlight = useCallback(
    (hero: HeroName | null) => {
      if (!ready || picked || hero === hover) return;
      setHover(hero);
      scene.current?.setHover(hero);
      if (hero) {
        audio.sfx.hover();
        scene.current?.speakHover(hero);
      }
    },
    [ready, picked, hover],
  );

  const choose = useCallback(
    (hero: HeroName) => {
      if (!ready || picked) return;
      audio.unlock();
      setHover(hero);
      setPicked(hero);
      scene.current?.pick(hero);
    },
    [ready, picked],
  );

  // Full keyboard navigation on Title Screen: ←/→ (or A/D) to select, Enter/Space to start!
  useEffect(() => {
    if (!ready || picked) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      if (document.querySelector(".chapter-map-overlay, .reset-popover")) return;
      const target = event.target as HTMLElement | null;
      const onOtherControl =
        Boolean(target && target !== document.body && !target.classList.contains("pick")) &&
        Boolean(target?.closest("button, a, input, textarea, select, [role='dialog'], .hud-bar"));
      if (onOtherControl) return;
      if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") {
        event.preventDefault();
        audio.unlock();
        highlight("alex");
      } else if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") {
        event.preventDefault();
        audio.unlock();
        highlight("lu");
      } else if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        choose(hover ?? "alex");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ready, picked, hover, highlight, choose]);

  return (
    <div
      className="game"
      onPointerMove={(event) => scene.current?.setPointer(event.clientX, event.clientY)}
    >
      <canvas ref={back} className="layer-back" />
      <canvas ref={front} className="layer-front" />
      <h1 className="sr-only">AGY IS HERE</h1>
      {SIDES.map(({ hero, side }) => (
        <div key={hero}>
          <div
            className={`nameplate ${side} ${hover === hero ? "on" : ""} ${picked === hero ? "locked" : ""}`}
            style={{ "--hero": HEROES[hero].color, "--hero-deep": HEROES[hero].deep } as React.CSSProperties}
            aria-hidden
          >
            {HEROES[hero].name}
          </div>
          <button
            type="button"
            className={`pick ${side}`}
            aria-label={copy.playAs(HEROES[hero].displayName)}
            disabled={!ready || picked !== null}
            onPointerEnter={(event) => {
              if (event.pointerType !== "touch") highlight(hero);
            }}
            onPointerLeave={(event) => {
              if (event.pointerType !== "touch") highlight(null);
            }}
            onPointerDown={(event) => {
              armed.current = event.pointerType !== "touch" || hover === hero;
            }}
            onFocus={() => highlight(hero)}
            onClick={() => {
              if (armed.current) choose(hero);
              else highlight(hero);
              armed.current = true;
            }}
          />
        </div>
      ))}
      {ready && !picked && (
        <div
          className={`title-shortcuts ${isMobile && hover ? "armed" : ""}`}
          style={isMobile && hover ? ({ "--hero": HEROES[hover].color } as React.CSSProperties) : undefined}
        >
          {isMobile ? mobileShortcutHint : copy.titleShortcuts}
        </div>
      )}
    </div>
  );
}
