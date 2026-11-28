"use client";

import { useEffect, useRef } from "react";

/**
 * Android Back (and the browser Back button) closes the top-most open layer (chapter map,
 * completion card, reset popover, the chapter itself) instead of leaving the game.
 *
 * The game keeps at most ONE extra history entry: a same-URL "sentinel" tagged in history.state.
 * Back pops it and closes the top layer. A layer closed from the UI leaves history alone, and the
 * app never calls history.go() for a UI close: WebKit can skip entries on a scripted traversal and
 * land on another document, which unloads the game.
 *
 * The sentinel is only ever pushed synchronously inside a tap, click or key press. Safari and
 * Chrome skip, on Back, the history entries a page added without a user gesture: a sentinel pushed
 * at load, from an effect or from a timer would make Back jump straight off the site (or grey it
 * out when nothing came before). So:
 * - the handler that opens a layer or starts a chapter calls armBackDismiss() itself;
 * - while a layer is open without a sentinel under it (a deep link, a resumed save, or after Back
 *   closed one layer and another is still open), the next tap or key press anywhere pushes it;
 * - a sentinel left over from before a reload is cleared on boot, since nothing is open yet.
 *
 * Back on the title always leaves the site in a single press: if a sentinel was left behind by a
 * UI close, the Back that pops it, with nothing left to dismiss, carries on to the page before.
 */
interface Layer {
  close(): void;
  poppedByBack: boolean;
}

const SENTINEL = "agy-back-sentinel";
/** Events WebKit and Chrome treat as a user gesture while their handlers run. */
const GESTURE_EVENTS = ["touchend", "mousedown", "click", "keydown"] as const;
const layers: Layer[] = [];
let installed = false;

function onSentinel(): boolean {
  const state: unknown = window.history.state;
  return Boolean(state && typeof state === "object" && (state as { agy?: unknown }).agy === SENTINEL);
}

/** True while the page may add a history entry that Back will not skip. */
function hasUserGesture(): boolean {
  const activation = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
  return activation ? activation.isActive : true;
}

function pushSentinel() {
  if (onSentinel() || !hasUserGesture()) return;
  // Keep the router's own state (Next.js reloads the page on a popstate to an entry without it).
  const state: unknown = window.history.state;
  const base = state && typeof state === "object" ? (state as Record<string, unknown>) : {};
  window.history.pushState({ ...base, agy: SENTINEL }, "");
}

/**
 * Call synchronously from the tap, click or key handler that opens a dismissible layer or starts a
 * chapter, so Back closes it. Never call it from an effect or a timer.
 */
export function armBackDismiss() {
  if (typeof window === "undefined") return;
  install();
  pushSentinel();
}

/** Any gesture while something dismissible is open (and no sentinel is under it) re-arms Back. */
function onGesture() {
  if (layers.length > 0) pushSentinel();
}

function onPopState() {
  // Forward onto a sentinel: nothing to close.
  if (onSentinel()) return;
  const top = layers.pop();
  if (!top) {
    // Back popped a sentinel that a UI close left behind, and nothing is open: the player wants
    // to leave, so finish that Back instead of making them press it twice.
    window.history.back();
    return;
  }
  top.poppedByBack = true;
  top.close();
  // No new sentinel here: Back is not a user gesture, and an entry pushed now would be skipped.
  // If something is still open, the player's next tap or key press re-arms it (onGesture).
}

function install() {
  if (installed) return;
  installed = true;
  // A sentinel from before a reload: nothing is open on boot, so it would only cost an extra Back.
  if (onSentinel()) {
    const rest: Record<string, unknown> = { ...(window.history.state as Record<string, unknown>) };
    delete rest.agy;
    window.history.replaceState(Object.keys(rest).length > 0 ? rest : null, "");
  }
  window.addEventListener("popstate", onPopState);
  for (const type of GESTURE_EVENTS) window.addEventListener(type, onGesture, { capture: true, passive: true });
}

export function useBackDismiss(open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    install();
    if (!open) return;
    const layer: Layer = { close: () => closeRef.current(), poppedByBack: false };
    layers.push(layer);
    return () => {
      if (layer.poppedByBack) return;
      const index = layers.indexOf(layer);
      if (index >= 0) layers.splice(index, 1);
    };
  }, [open]);
}
