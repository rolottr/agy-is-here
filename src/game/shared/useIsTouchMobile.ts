"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import type { MouseEventHandler, PointerEventHandler } from "react";
import type { Lang } from "../engine/i18n";

const COARSE_HOVER_NONE_QUERY = "(hover: none) and (pointer: coarse)";
const COARSE_QUERY = "(pointer: coarse)";

let seenTouchPointer = false;

function computeIsTouchMobile(): boolean {
  if (typeof window === "undefined") return false;
  if (seenTouchPointer) return true;
  if (typeof window.matchMedia !== "function") return false;
  return window.matchMedia(COARSE_HOVER_NONE_QUERY).matches || window.matchMedia(COARSE_QUERY).matches;
}

function subscribeTouchMobile(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};

  const mqlCoarseHover =
    typeof window.matchMedia === "function" ? window.matchMedia(COARSE_HOVER_NONE_QUERY) : null;
  const mqlCoarse = typeof window.matchMedia === "function" ? window.matchMedia(COARSE_QUERY) : null;

  const handleMediaChange = () => onChange();
  const handlePointerDown = (event: PointerEvent) => {
    if (event.pointerType === "touch" && !seenTouchPointer) {
      seenTouchPointer = true;
      onChange();
    }
  };

  mqlCoarseHover?.addEventListener("change", handleMediaChange);
  mqlCoarse?.addEventListener("change", handleMediaChange);
  window.addEventListener("pointerdown", handlePointerDown, { passive: true, capture: true });

  return () => {
    mqlCoarseHover?.removeEventListener("change", handleMediaChange);
    mqlCoarse?.removeEventListener("change", handleMediaChange);
    window.removeEventListener("pointerdown", handlePointerDown, { capture: true });
  };
}

function getServerSnapshot(): boolean {
  return false;
}

/**
 * Reactively detects touch/mobile environments using `(hover: none) and (pointer: coarse)`,
 * `(pointer: coarse)`, or observed touch pointer input. Narrow desktop windows remain desktop.
 * SSR-safe.
 */
export function useIsTouchMobile(): boolean {
  return useSyncExternalStore(subscribeTouchMobile, computeIsTouchMobile, getServerSnapshot);
}

const IGNORED_DOUBLE_TAP_SELECTOR =
  "button, a, input, textarea, select, [contenteditable='true'], [contenteditable=''], [role='button'], .keycap, .iterm-mode-chip, .iterm-decision-btn, .iterm-slash-row, .iterm-model-row, .iterm-effort-btn, .iterm-grill-opt, .iterm-td-step, .iterm-lock-btn, .inline-tab-badge, .mobile-kbd-btn, .choice.clickable";

const DOUBLE_TAP_MAX_DIST_PX = 42;
const DBLCLICK_DEDUPE_MS = 400;

export interface DoubleTapOptions {
  windowMs?: number;
  /** Opt-in mouse double-click support (disabled by default so desktop mouse selection/clicks never trigger touch gestures). */
  allowMouseDoubleClick?: boolean;
  /** Optional guard evaluated right before firing the callback. */
  isEnabled?: () => boolean;
}

export interface DoubleTapHandlers {
  onPointerDown: PointerEventHandler<HTMLElement>;
  onPointerUp: PointerEventHandler<HTMLElement>;
  onDoubleClick: MouseEventHandler<HTMLElement>;
}

/**
 * Reliable double-tap gesture helper for touch/pen input.
 * - Requires both taps to come from touch/pen on the same connected non-ignored element.
 * - Ignores synthetic `dblclick` events after touch and leaves desktop mouse double-clicks untouched by default.
 */
export function useDoubleTap(callback: () => void, options?: number | DoubleTapOptions): DoubleTapHandlers {
  const opts: DoubleTapOptions = typeof options === "number" ? { windowMs: options } : (options ?? {});
  const windowMs = opts.windowMs ?? 360;
  const allowMouseDoubleClick = opts.allowMouseDoubleClick ?? false;

  const callbackRef = useRef(callback);
  const isEnabledRef = useRef(opts.isEnabled);
  const lastPointerTypeRef = useRef<string>("");
  const lastTapRef = useRef<{ time: number; x: number; y: number; target: EventTarget | null } | null>(null);
  const lastTriggerAtRef = useRef(0);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    isEnabledRef.current = opts.isEnabled;
  }, [opts.isEnabled]);

  const onPointerDown: PointerEventHandler<HTMLElement> = (event) => {
    lastPointerTypeRef.current = event.pointerType;
  };

  const onPointerUp: PointerEventHandler<HTMLElement> = (event) => {
    lastPointerTypeRef.current = event.pointerType;
    if (event.pointerType !== "touch" && event.pointerType !== "pen") return;
    if (isEnabledRef.current && !isEnabledRef.current()) {
      lastTapRef.current = null;
      return;
    }
    const target = event.target as HTMLElement | null;
    if (!target || target.closest(IGNORED_DOUBLE_TAP_SELECTOR)) {
      lastTapRef.current = null;
      return;
    }

    const now = performance.now();
    const prev = lastTapRef.current;
    const sameElement = prev !== null && prev.target === target && target.isConnected;
    if (
      prev &&
      sameElement &&
      now - prev.time <= windowMs &&
      Math.hypot(event.clientX - prev.x, event.clientY - prev.y) <= DOUBLE_TAP_MAX_DIST_PX
    ) {
      lastTapRef.current = null;
      lastTriggerAtRef.current = now;
      callbackRef.current();
    } else {
      lastTapRef.current = { time: now, x: event.clientX, y: event.clientY, target };
    }
  };

  const onDoubleClick: MouseEventHandler<HTMLElement> = (event) => {
    if (!allowMouseDoubleClick) return;
    if (lastPointerTypeRef.current !== "mouse") return;
    if (isEnabledRef.current && !isEnabledRef.current()) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest(IGNORED_DOUBLE_TAP_SELECTOR)) return;
    const now = performance.now();
    if (now - lastTriggerAtRef.current <= DBLCLICK_DEDUPE_MS) return;
    lastTriggerAtRef.current = now;
    callbackRef.current();
  };

  return { onPointerDown, onPointerUp, onDoubleClick };
}

/**
 * Rewrites desktop keyboard-combo hints into clear, idiomatic mobile touch/double-tap
 * instructions in both EN and ES.
 */
export function adaptHintForMobile(text: string, lang: Lang): string {
  if (!text) return text;
  let out = text;

  if (lang === "es") {
    // Specific compound phrases first
    out = out
      .replace(/Escribe agy y pulsa Enter/gi, "Haz doble toque para escribir agy y toca Enter")
      .replace(
        /Pulsa Enter para aprobar, o ↓ \+ Enter para Seguir planificando/gi,
        "Haz doble toque (o toca Aprobar) para construir, o toca Seguir planificando",
      )
      .replace(
        /¡Plan actualizado! Pulsa Enter para aprobar y construir/gi,
        "¡Plan actualizado! Haz doble toque (o toca Aprobar) para construir",
      )
      .replace(/Pulsa Enter para confiar en esta carpeta/gi, "Haz doble toque (o toca Enter) para confiar en esta carpeta")
      .replace(/¡Pulsa Enter para enviar!/gi, "¡Haz doble toque o toca Enter para enviar!")
      .replace(
        /Pulsa Enter \(o 1 → 2 → 3\) para usar \/btw, \/compact al 24% y aprobar \/diff/gi,
        "Pregunta con /btw, haz /compact al 24% y aprueba /diff",
      )
      .replace(
        /Escribe un \/btw \(o pulsa Enter\), resume con \/compact y aprueba el \/diff con Enter/gi,
        "Haz doble toque para rellenar /btw, resume con /compact y aprueba /diff con Enter",
      )
      .replace(
        /Prueba ⚡ Turbo y 🧠 Profundo con ↑\/↓ y ←\/→, y pulsa Enter para fijar/gi,
        "Toca para probar ⚡ Turbo y 🧠 Profundo, y toca Fijar",
      )
      .replace(/Responde a \/grill-me con ↑\/↓ o 1-4 y pulsa Enter/gi, "Toca una respuesta de /grill-me para continuar")
      .replace(
        /Escribe o usa ↑\/↓ para elegir ([^\s,]+) y pulsa Enter/gi,
        "Toca o haz doble toque para elegir $1",
      )
      .replace(
        /Escribe para filtrar comandos \/ · ↑\/↓ mover · Tab completar · Enter ejecutar/gi,
        "Toca un comando / (o haz doble toque para completar)",
      )
      .replace(
        /Elige (\/[\w-]+) con ↑\/↓ \(o escribe \/[\w-]+\) y pulsa Enter/gi,
        "Toca $1 (o haz doble toque para rellenar)",
      )
      .replace(/Elige (\/[\w-]+) en el menú slash y pulsa Enter/gi, "Toca $1 en el menú (o haz doble toque para rellenar)")
      .replace(/ \(o Espacio paso a paso\)/gi, "");

    // General keyboard-combo replacements
    out = out
      .replace(/Pulsa Shift\s*\+\s*Tab hasta activar el modo ([\w-]+)/gi, "Toca $1 (o haz doble toque) para pasar al modo $1")
      .replace(/Pulsa Shift\s*\+\s*Tab/gi, "Haz doble toque (o toca el modo)")
      .replace(/Shift\s*\+\s*Tab/gi, "Doble toque (o toca el modo)")
      .replace(/Pulsa Tab para/gi, "Haz doble toque para")
      .replace(/Pulsa (?:Space|Espacio) para/gi, "Haz doble toque (o toca el botón) para")
      .replace(/confirma con Enter/gi, "toca Enter para confirmar")
      .replace(/y luego Enter/gi, "y toca Enter")
      .replace(/y pulsa Enter/gi, "y toca Enter")
      .replace(/y Enter para/gi, "y toca Enter para")
      .replace(/luego Enter para/gi, "luego toca Enter para")
      .replace(/^Pulsa Enter para/i, "Toca Enter para")
      .replace(/pulsa Enter para/gi, "toca Enter para")
      .replace(/pulsa Enter/gi, "toca Enter")
      .replace(/con ↑\/↓ y ←\/→/gi, "tocando")
      .replace(/con ↑\/↓ o 1-4/gi, "tocando")
      .replace(/con ↑\/↓/gi, "tocando");

    return out;
  }

  // English — specific compound phrases first
  out = out
    .replace(/Type agy and press Enter/gi, "Double-tap to fill agy (or tap Type), then tap Enter")
    .replace(
      /Press Enter to approve, or ↓ \+ Enter to Keep planning/gi,
      "Double-tap (or tap Approve) to build, or tap Keep planning",
    )
    .replace(
      /Plan updated! Press Enter to approve and build/gi,
      "Plan updated! Double-tap (or tap Approve) to build",
    )
    .replace(/Press Enter to trust this folder/gi, "Double-tap (or tap Enter) to trust this folder")
    .replace(/Press Enter to send!/gi, "Double-tap or tap Enter to send!")
    .replace(
      /Press Enter \(or 1 → 2 → 3\) to ask \/btw, run \/compact to 24%, and approve \/diff/gi,
      "Ask /btw, run /compact to 24%, approve /diff",
    )
    .replace(
      /Ask a \/btw side question, summarize with \/compact, and approve \/diff with Enter/gi,
      "Double-tap to fill /btw, summarize with /compact, and tap Enter to approve /diff",
    )
    .replace(
      /Test-drive ⚡ Turbo & 🧠 Deep with ↑\/↓ and ←\/→, then press Enter to lock in/gi,
      "Tap to test-drive ⚡ Turbo & 🧠 Deep, then tap Lock In",
    )
    .replace(/Answer \/grill-me with ↑\/↓ or 1-4, then press Enter/gi, "Tap an answer for /grill-me to continue")
    .replace(
      /Type or use ↑\/↓ to pick ([^\s,]+), then press Enter/gi,
      "Tap or double-tap to pick $1",
    )
    .replace(
      /Type to filter \/ commands · ↑\/↓ move · Tab complete · Enter run/gi,
      "Tap a / command (or double-tap to fill)",
    )
    .replace(
      /(?:Select|Pick) (\/[\w-]+) with ↑\/↓ \(or type \/[\w-]+\) and press Enter/gi,
      "Tap $1 (or double-tap to fill)",
    )
    .replace(/Pick (\/[\w-]+) in the slash menu and press Enter/gi, "Tap $1 in the slash menu (or double-tap to fill)")
    .replace(/run the tools with Enter/gi, "tap each tool or Enter to run")
    .replace(/ \(or Space step-by-step\)/gi, "");

  // General keyboard-combo replacements
  out = out
    .replace(/Press Shift\s*\+\s*Tab until ([\w-]+) mode is on/gi, "Tap $1 (or double-tap) to switch to $1 mode")
    .replace(/Press Shift\s*\+\s*Tab/gi, "Double-tap (or tap mode)")
    .replace(/Shift\s*\+\s*Tab/gi, "Double-tap (or tap mode)")
    .replace(/Press Tab to/gi, "Double-tap to")
    .replace(/Press Space to/gi, "Double-tap (or tap the button) to")
    .replace(/then press Enter/gi, "then tap Enter")
    .replace(/then Enter/gi, "then tap Enter")
    .replace(/and press Enter/gi, "and tap Enter")
    .replace(/and Enter to/gi, "and tap Enter to")
    .replace(/^Press Enter to/i, "Tap Enter to")
    .replace(/press Enter to/gi, "tap Enter to")
    .replace(/press Enter/gi, "tap Enter")
    .replace(/with ↑\/↓ and ←\/→/gi, "by tapping")
    .replace(/with ↑\/↓ or 1-4/gi, "by tapping")
    .replace(/with ↑\/↓/gi, "by tapping");

  return out;
}


/** Spanish infinitives a touch hint turns into the imperative once "toca Enter para" goes. */
const ES_IMPERATIVE: Record<string, string> = {
  abrir: "abre",
  activar: "activa",
  aprobar: "aprueba",
  confirmar: "confirma",
  continuar: "continúa",
  ejecutar: "ejecuta",
  enviar: "envía",
  generar: "genera",
  integrar: "integra",
  lanzar: "lanza",
  seguir: "sigue",
};

const esImperative = (verb: string) => ES_IMPERATIVE[verb.toLowerCase()] ?? verb;
const capitalize = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/**
 * Tidies a touch hint (already through adaptHintForMobile) for the row it sits in. That row has
 * its own keys (Type, Enter, Approve, Keep planning), so the hint never names one of them again.
 * With `teachDoubleTap` off (Chapter 3 on, the gesture is learnt by then) it also drops the
 * double-tap reminders: the 👆👆 mark in the terminal's title bar is the one cue left.
 */
export function tidyTouchHint(text: string, lang: Lang, teachDoubleTap: boolean): string {
  if (!text) return text;
  let out = text;

  if (lang === "es") {
    if (!teachDoubleTap) {
      out = out
        .replace(/^Haz doble toque \(o toca el botón\) para desplegar SKILL\.md/i, "Toca SKILL.md para desplegarlo")
        .replace(/Haz doble toque \(o toca ([^)]+)\) para/gi, "Toca $1 para")
        .replace(/\s*\(o haz doble toque(?: para (?:rellenar|completar))?\)/gi, "")
        .replace(/Toca o haz doble toque para /gi, "Toca para ")
        .replace(/ y toca Aprobar para construir/gi, "")
        .replace(/\s*\([^)]*→[^)]*\)/g, "");
    }
    out = out
      .replace(/\s*\(o toca (?:Escribir|Enter|Aprobar|el modo)\)/gi, "")
      .replace(/ o toca Enter(?= para)/gi, "")
      .replace(/, o toca Seguir planificando/gi, "")
      .replace(/ y toca Enter para confirmar(?=\s*(?:$|·))/gi, "")
      .replace(/,? y (?:luego )?toca Enter(?=\s*(?:$|·|!))/gi, "")
      .replace(/^Toca Enter para (\p{L}+)/iu, (_, verb: string) => capitalize(esImperative(verb)))
      .replace(/ y (luego )?toca Enter para (\p{L}+)/giu, (_, luego: string | undefined, verb: string) => ` y ${luego ?? ""}${esImperative(verb)}`)
      .replace(/, luego toca Enter para (\p{L}+)/giu, (_, verb: string) => `, luego ${esImperative(verb)}`);
    return out.trim();
  }

  if (!teachDoubleTap) {
    out = out
      .replace(/^Double-tap \(or tap the button\) to expand SKILL\.md body/i, "Tap SKILL.md to expand it")
      .replace(/Double-tap \(or tap ([^)]+)\) to/gi, "Tap $1 to")
      .replace(/\s*\(or double-tap(?: to fill)?\)/gi, "")
      .replace(/Tap or double-tap to /gi, "Tap to ")
      .replace(/, then tap Approve to build/gi, "")
      .replace(/\s*\([^)]*→[^)]*\)/g, "");
  }
  out = out
    .replace(/\s*\(or tap (?:Type|Enter|Approve|mode)\)/gi, "")
    .replace(/ or tap Enter(?= to)/gi, "")
    .replace(/, or tap Keep planning/gi, "")
    .replace(/,? (?:then|and) tap Enter(?=\s*(?:$|·|!))/gi, "")
    .replace(/, then tap Enter to /gi, ", then ")
    .replace(/ and tap Enter to /gi, ", ")
    .replace(/^Tap Enter to (\p{L})/iu, (_, first: string) => first.toUpperCase());
  return out.trim();
}
