"use client";

import { useEffect, type RefObject } from "react";

/**
 * Tracks the visual viewport (the part of the page the on-screen keyboard leaves
 * visible) and mirrors it onto <html> so the desk layout CSS can keep the
 * terminal input, its send controls and the current hint above the keyboard:
 *
 * - `--vvh`      visible height in px
 * - `--vv-top`   how far the browser has panned the visual viewport down
 * - `--kb-inset` keyboard height in px (0 when closed)
 * - `data-kb`    "open" while a text field is focused and the keyboard is up,
 *                 "tiny" when it leaves less than ~240px (phone landscape)
 *
 * - `--dialogue-reserve` how much of the bottom the desk dialogue really covers, so the
 *                 laptop ends above it even when a line runs longer than the default room
 *
 * While the keyboard is up the document is pinned to the top so iOS Safari can't
 * scroll the HUD off-screen. One listener set is shared by every mounted
 * terminal and removed when the last one unmounts.
 */

// iPad's minimised keyboard (the floating shortcut bar) still covers ~68px.
const KEYBOARD_MIN_PX = 60;
const TINY_VISIBLE_PX = 240;

let mounted = 0;
let teardown: (() => void) | null = null;

function isTextEntry(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) {
    if (el.readOnly || el.disabled) return false;
    return !/^(button|checkbox|color|file|hidden|image|radio|range|reset|submit)$/i.test(el.type);
  }
  return el instanceof HTMLElement && el.isContentEditable;
}

function install(): () => void {
  const root = document.documentElement;
  const vv = window.visualViewport;
  let disposed = false;
  let raf = 0;
  const timers = new Set<number>();
  // Tallest layout height seen at the current width. Browsers that resize the layout for the
  // keyboard (Android with interactive-widget=resizes-content) shrink it instead of the
  // visual viewport, so the drop from this height is the keyboard.
  let baseWidth = 0;
  let baseHeight = 0;

  const apply = () => {
    raf = 0;
    if (disposed) return;
    const layoutW = root.clientWidth || window.innerWidth;
    const layoutH = root.clientHeight || window.innerHeight;
    const typing = isTextEntry(document.activeElement);
    if (layoutW !== baseWidth || !typing) {
      baseWidth = layoutW;
      baseHeight = layoutH;
    } else {
      baseHeight = Math.max(baseHeight, layoutH);
    }
    const visibleH = vv ? vv.height : window.innerHeight;
    const top = vv ? Math.max(0, vv.offsetTop) : 0;
    const zoomed = vv ? vv.scale > 1.05 : false;
    const inset = zoomed ? 0 : Math.max(0, Math.round(baseHeight - visibleH));
    const open = !zoomed && inset >= KEYBOARD_MIN_PX && typing;

    root.style.setProperty("--vvh", `${Math.round(visibleH)}px`);
    root.style.setProperty("--vv-top", `${Math.round(top)}px`);
    root.style.setProperty("--kb-inset", `${open ? inset : 0}px`);
    const state = open ? (visibleH < TINY_VISIBLE_PX ? "tiny" : "open") : null;
    if (state) {
      if (root.dataset.kb !== state) root.dataset.kb = state;
      // iOS scrolls the (overflow: hidden) document to reveal the focused field;
      // pin it so fixed UI stays where the layout put it.
      if (window.scrollY !== 0 || window.scrollX !== 0) window.scrollTo(0, 0);
    } else if (root.dataset.kb) {
      delete root.dataset.kb;
    }
  };

  const schedule = () => {
    if (disposed) return;
    if (!raf) raf = window.requestAnimationFrame(apply);
  };
  const scheduleLater = (ms: number) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      schedule();
    }, ms);
    timers.add(id);
  };
  // Focus changes land before the keyboard animates; re-check once it settles.
  const onFocusChange = () => {
    schedule();
    scheduleLater(320);
  };
  // iOS shows no Done key in landscape and keeps the keyboard up when the page itself is tapped:
  // a tap outside the terminal closes it, as players expect.
  const onPointerDown = (event: PointerEvent) => {
    if (!root.dataset.kb) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(".term")) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && isTextEntry(active)) active.blur();
  };
  // After a rotation iOS settles the visual viewport late: measure again once it has.
  const onResize = () => {
    schedule();
    scheduleLater(320);
    scheduleLater(900);
  };
  const onScroll = () => {
    if (root.dataset.kb && (window.scrollY !== 0 || window.scrollX !== 0)) window.scrollTo(0, 0);
    schedule();
  };

  // The desk dialogue sits at the bottom with a height that depends on the line. Track it so the
  // laptop (desk-layout.css) never ends under it. The typewriter only reveals text that is already
  // laid out, so the height is settled from the line's first frame.
  let dialogueEl: Element | null = null;
  let dialogueRaf = 0;
  const measureDialogue = () => {
    dialogueRaf = 0;
    if (disposed) return;
    const el = document.querySelector(".game.view-desk .dialogue");
    if (el !== dialogueEl) {
      if (dialogueEl) dialogueRo?.unobserve(dialogueEl);
      dialogueEl = el;
      if (el) dialogueRo?.observe(el);
    }
    let reserve = 0;
    if (el) {
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight;
      // Only a band along the bottom (portrait phones, wide short landscape) reserves room; the
      // side column used on small landscape screens does not.
      if (rect.height > 0 && rect.bottom >= vh - 2 && rect.left <= 2 && rect.top > vh * 0.35) {
        reserve = Math.ceil(vh - rect.top);
      }
    }
    if (reserve > 0) root.style.setProperty("--dialogue-reserve", `${reserve}px`);
    else root.style.removeProperty("--dialogue-reserve");
  };
  const scheduleDialogue = () => {
    if (!dialogueRaf) dialogueRaf = window.requestAnimationFrame(measureDialogue);
  };
  const dialogueRo = typeof ResizeObserver !== "undefined" ? new ResizeObserver(scheduleDialogue) : null;
  const isDialogueNode = (node: Node) => node instanceof Element && node.classList.contains("dialogue");
  const dialogueMo = new MutationObserver((records) => {
    for (const record of records) {
      if ([...record.addedNodes].some(isDialogueNode) || [...record.removedNodes].some(isDialogueNode)) {
        scheduleDialogue();
        return;
      }
    }
  });
  dialogueMo.observe(document.body, { childList: true, subtree: true });

  vv?.addEventListener("resize", schedule);
  vv?.addEventListener("scroll", schedule);
  window.addEventListener("resize", scheduleDialogue);
  window.addEventListener("resize", onResize);
  window.addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("focusin", onFocusChange);
  document.addEventListener("focusout", onFocusChange);
  document.addEventListener("pointerdown", onPointerDown, true);
  apply();
  measureDialogue();

  return () => {
    disposed = true;
    for (const id of timers) window.clearTimeout(id);
    timers.clear();
    if (raf) window.cancelAnimationFrame(raf);
    if (dialogueRaf) window.cancelAnimationFrame(dialogueRaf);
    dialogueRo?.disconnect();
    dialogueMo.disconnect();
    window.removeEventListener("resize", scheduleDialogue);
    vv?.removeEventListener("resize", schedule);
    vv?.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("scroll", onScroll);
    document.removeEventListener("focusin", onFocusChange);
    document.removeEventListener("focusout", onFocusChange);
    document.removeEventListener("pointerdown", onPointerDown, true);
    delete root.dataset.kb;
    for (const name of ["--vvh", "--vv-top", "--kb-inset", "--dialogue-reserve"]) root.style.removeProperty(name);
  };
}

/** Keeps the visual-viewport CSS variables and `data-kb` on <html> up to date while mounted. */
export function useVisualViewport(): void {
  useEffect(() => {
    mounted += 1;
    if (mounted === 1) teardown = install();
    return () => {
      mounted -= 1;
      if (mounted === 0) {
        teardown?.();
        teardown = null;
      }
    };
  }, []);
}

/**
 * Keeps the terminal title text and traffic lights clear of the HUD buttons. Where the HUD
 * overlaps the title bar (short landscape screens put it in that strip), the bar gets a
 * `--hud-reserve` right padding as wide as the overlap and its title truncates before it.
 */
export function useHudReserve(barRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const hud = document.querySelector<HTMLElement>(".hud-bar");
      let reserve = 0;
      if (hud) {
        const h = hud.getBoundingClientRect();
        const b = bar.getBoundingClientRect();
        const overlapsY = h.height > 0 && h.bottom > b.top + 2 && h.top < b.bottom - 2;
        if (overlapsY && h.left < b.right && h.right > b.left) reserve = Math.ceil(b.right - h.left + 10);
      }
      if (reserve > 0) bar.style.setProperty("--hud-reserve", `${reserve}px`);
      else bar.style.removeProperty("--hud-reserve");
    };
    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(measure);
    };
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    ro?.observe(bar);
    // The laptop opens with a transform animation, which no ResizeObserver sees.
    const timers = [window.setTimeout(schedule, 450), window.setTimeout(schedule, 1300)];
    window.addEventListener("resize", schedule);
    document.addEventListener("transitionend", schedule, true);
    document.addEventListener("animationend", schedule, true);
    schedule();
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      ro?.disconnect();
      for (const t of timers) window.clearTimeout(t);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("transitionend", schedule, true);
      document.removeEventListener("animationend", schedule, true);
    };
  }, [barRef]);
}
