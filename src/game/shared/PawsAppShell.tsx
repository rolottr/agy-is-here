"use client";

import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Globe,
  HeartHandshake,
  Lock,
  MapPin,
  PawPrint,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type Ref, type RefObject } from "react";
import { audio } from "../engine/audio";
import {
  getChoicesSnapshot,
  getPriorityHighlightLabel,
  getQuizStyleShortLabel,
  hasAnyPlayerChoices,
  SERVER_CHOICES_SNAPSHOT,
  subscribeChoices,
} from "../engine/choices";
import type { Lang } from "../engine/i18n";
import "./paws-app-shell.css";
import { useHudReserve } from "./useVisualViewport";

function isTextEntry(el: EventTarget | null): el is HTMLElement {
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) {
    if (el.readOnly || el.disabled) return false;
    return !/^(button|checkbox|color|file|hidden|image|radio|range|reset|submit)$/i.test(el.type);
  }
  return el instanceof HTMLElement && el.isContentEditable;
}

function scrollParent(el: HTMLElement, stop: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const overflowY = getComputedStyle(node).overflowY;
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) return node;
    if (node === stop) break;
  }
  return null;
}

/**
 * While a text field in the mock app is focused, the on-screen keyboard covers the bottom of the
 * screen: mirror the visible part of the viewport onto the shell (--paws-vvh, --paws-vv-top) so
 * paws-app-shell.css can fit the preview into it, and keep the field scrolled into view.
 */
function useTypingLayout(shellRef: RefObject<HTMLDivElement | null>, fieldRef: RefObject<HTMLElement | null>, typing: boolean) {
  useEffect(() => {
    const shell = shellRef.current;
    if (!typing || !shell) return;
    const root = document.documentElement;
    const vv = window.visualViewport;
    let raf = 0;
    const apply = () => {
      raf = 0;
      const visibleH = vv ? vv.height : window.innerHeight;
      const top = vv ? Math.max(0, vv.offsetTop) : 0;
      shell.style.setProperty("--paws-vvh", `${Math.round(visibleH)}px`);
      shell.style.setProperty("--paws-vv-top", `${Math.round(top)}px`);
      const field = fieldRef.current;
      if (!field?.isConnected) return;
      const scroller = scrollParent(field, shell);
      if (!scroller) return;
      const box = scroller.getBoundingClientRect();
      const r = field.getBoundingClientRect();
      const visibleBottom = Math.min(box.bottom, top + visibleH);
      if (r.bottom > visibleBottom - 10) scroller.scrollTop += r.bottom - visibleBottom + 10;
      else if (r.top < box.top + 10) scroller.scrollTop -= box.top + 10 - r.top;
    };
    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(apply);
    };
    // The page itself never scrolls: iOS pans it to reveal the field, which would push the HUD away.
    const onScroll = () => {
      if (window.scrollY !== 0 || window.scrollX !== 0) window.scrollTo(0, 0);
      schedule();
    };
    // The keyboard animates in after the focus lands: measure again once it has settled.
    const timers = [120, 360, 720].map((ms) => window.setTimeout(schedule, ms));
    root.dataset.pawsTyping = "";
    apply();
    vv?.addEventListener("resize", schedule);
    vv?.addEventListener("scroll", schedule);
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      for (const id of timers) window.clearTimeout(id);
      vv?.removeEventListener("resize", schedule);
      vv?.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", onScroll);
      delete root.dataset.pawsTyping;
      shell.style.removeProperty("--paws-vvh");
      shell.style.removeProperty("--paws-vv-top");
    };
  }, [shellRef, fieldRef, typing]);
}

const ROW_SELECTOR = ".paws-app-nav, .paws-status-slot, .paws-choices-strip, [data-paws-row]";

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The element that scrolls the window's content: the whole window on phones, the page elsewhere. */
function verticalScroller(shell: HTMLElement): HTMLElement | null {
  for (const sel of [".paws-shell-scroll", ".paws-shell-page"]) {
    const el = shell.querySelector<HTMLElement>(sel);
    if (!el) continue;
    const overflowY = getComputedStyle(el).overflowY;
    if ((overflowY === "auto" || overflowY === "scroll") && el.scrollHeight > el.clientHeight + 2) return el;
  }
  return null;
}

/**
 * Keeps two hints on the window up to date: data-fade on the rows that scroll sideways on phones
 * (nav, status pills, choices strip), which fades the edge that has more to show, and data-more on
 * the shell while content is hidden below the fold (a fade and a chevron above the footer).
 */
function useScrollHints(shellRef: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      for (const el of shell.querySelectorAll<HTMLElement>(ROW_SELECTOR)) {
        const max = el.scrollWidth - el.clientWidth;
        const start = max > 2 && el.scrollLeft > 2;
        const end = max > 2 && max - el.scrollLeft > 2;
        const next = start && end ? "both" : start ? "start" : end ? "end" : "";
        if ((el.dataset.fade ?? "") !== next) {
          if (next) el.dataset.fade = next;
          else delete el.dataset.fade;
        }
      }
      const scroller = verticalScroller(shell);
      const more = !!scroller && scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 12;
      if (more !== shell.hasAttribute("data-more")) shell.toggleAttribute("data-more", more);
    };
    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    ro?.observe(shell);
    const mo = new MutationObserver(schedule);
    mo.observe(shell, { childList: true, subtree: true, characterData: true });
    shell.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    // Fonts and images change the widths after the first frame.
    const timers = [400, 1200].map((ms) => window.setTimeout(schedule, ms));
    update();
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      for (const id of timers) window.clearTimeout(id);
      ro?.disconnect();
      mo.disconnect();
      shell.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
      shell.removeAttribute("data-more");
    };
  }, [shellRef]);
}

/** Scrolls the nav sideways so the active tab is in view (phones scroll the nav instead of wrapping it). */
function useActiveTabInView(shellRef: RefObject<HTMLDivElement | null>, activeTab: PawsTabId) {
  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const apply = () => {
      const nav = shell.querySelector<HTMLElement>(".paws-app-nav");
      const tab = nav?.querySelector<HTMLElement>(".paws-nav-tab.active");
      if (!nav || !tab || nav.scrollWidth <= nav.clientWidth + 2) return;
      const navBox = nav.getBoundingClientRect();
      const tabBox = tab.getBoundingClientRect();
      if (tabBox.left >= navBox.left + 22 && tabBox.right <= navBox.right - 22) return;
      // Centred, so the neighbours peek in (faded) on both sides and read as "swipe for more".
      const centre = tabBox.left + tabBox.width / 2 - (navBox.left + navBox.width / 2);
      nav.scrollLeft = Math.max(0, Math.min(nav.scrollWidth - nav.clientWidth, nav.scrollLeft + centre));
    };
    apply();
    const timers = [300, 900].map((ms) => window.setTimeout(apply, ms));
    return () => {
      for (const id of timers) window.clearTimeout(id);
    };
  }, [shellRef, activeTab]);
}

/** Scrolls the built section to the top of its scroller when it starts below the top third of it. */
function revealInShell(shell: HTMLElement): void {
  if (shell.hasAttribute("data-typing")) return;
  const target =
    shell.querySelector<HTMLElement>("[data-paws-reveal]") ?? shell.querySelector<HTMLElement>(".paws-shell-page");
  if (!target) return;
  const scroller = scrollParent(target, shell);
  if (!scroller) return;
  const box = scroller.getBoundingClientRect();
  const r = target.getBoundingClientRect();
  // A heading right above the section stays with it.
  const heading = target.previousElementSibling;
  const headTop = heading?.matches("h1, h2, h3") ? heading.getBoundingClientRect().top : r.top;
  const sectionTop = Math.min(r.top, headTop);
  // The scroll that puts the section (and its heading) at the top of the view.
  const alignTop = Math.max(0, scroller.scrollTop + sectionTop - box.top - 6);
  let top = alignTop;
  if (scroller.scrollTop + r.bottom - box.top <= box.height + 1) {
    // At the top of the window the section shows whole: no need to scroll the bar and nav away.
    top = 0;
  } else if (r.top >= box.top - 1 && r.top - box.top <= box.height * 0.35) {
    // Starts in the top third: in view already, unless its end is cut off and it fits the view,
    // when it scrolls up just enough to show all of it (the header and nav go first).
    if (r.bottom <= box.bottom + 1 || r.bottom - sectionTop > box.height - 12) return;
    top = Math.min(alignTop, scroller.scrollTop + r.bottom - box.bottom + 6);
  }
  // A scroll that would only half-hide the browser bar reads as a glitch: the window stays at its top
  // (the "more below" chevron shows the rest is a scroll away).
  const bar = shell.querySelector<HTMLElement>(".paws-browser-bar");
  if (bar && scroller.contains(bar) && top > 0 && top < bar.offsetHeight * 0.75) top = 0;
  if (Math.abs(top - scroller.scrollTop) < 2) return;
  revealedTop.set(scroller, top);
  scroller.scrollTo({ top, behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

/** Where revealInShell last scrolled each scroller: a scroller still there was not moved by the player. */
const revealedTop = new WeakMap<HTMLElement, number>();

/** True when the player has not scrolled the window away from where revealInShell left it. */
function untouchedByPlayer(shell: HTMLElement): boolean {
  const scroller = verticalScroller(shell);
  if (!scroller || scroller.scrollTop < 4) return true;
  const set = revealedTop.get(scroller);
  if (set === undefined) return false;
  if (Math.abs(scroller.scrollTop - set) < 4) return true;
  // Short of where it was sent because the window has grown since (it cannot scroll that far now).
  const maxTop = scroller.scrollHeight - scroller.clientHeight;
  return scroller.scrollTop < set && scroller.scrollTop >= maxTop - 4;
}

/**
 * When the window opens (and whenever `revealKey` changes), scrolls the part the chapter just built
 * (the first [data-paws-reveal] element, else the page) into view if most of it is below the fold:
 * on a short screen the browser bar, nav and status pills would otherwise fill the window. After a
 * rotation it does so again, unless the player has scrolled the window already.
 */
function useRevealBuilt(shellRef: RefObject<HTMLDivElement | null>, revealKey: string | number | undefined) {
  const openedRef = useRef(false);
  const landedRef = useRef(false);
  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    // The window animates in for 0.7s (globals.css .preview); measure once it has landed.
    const delay = openedRef.current ? 80 : 760;
    openedRef.current = true;
    const ids = [
      window.setTimeout(() => {
        landedRef.current = true;
        revealInShell(shell);
      }, delay),
      // Again once late images and fonts have settled the layout, unless the player has scrolled.
      window.setTimeout(() => {
        if (untouchedByPlayer(shell)) revealInShell(shell);
      }, delay + 900),
    ];
    return () => {
      for (const id of ids) window.clearTimeout(id);
    };
  }, [shellRef, revealKey]);

  // After a rotation, and when the window grows or shrinks in the scene (on tablets it runs down to
  // the bottom edge while no subtitle shows), unless the player has scrolled it.
  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    let id = 0;
    const onResize = () => {
      window.clearTimeout(id);
      id = window.setTimeout(() => {
        if (landedRef.current && untouchedByPlayer(shell)) revealInShell(shell);
      }, 350);
    };
    let lastHeight = -1;
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            const h = shell.offsetHeight;
            if (h === lastHeight) return;
            const first = lastHeight < 0;
            lastHeight = h;
            if (!first) onResize();
          })
        : null;
    ro?.observe(shell);
    window.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(id);
      ro?.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [shellRef]);
}

export type PawsChapter = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
export type PawsTabId = "dogs" | "matchmaker" | "vet" | "foster" | "apply" | "a11y" | "map" | "lang";
export type PawsLocale = "en" | "es" | "val";

interface TabDef {
  id: PawsTabId;
  introducedAt: PawsChapter;
  upgradedAt?: PawsChapter[];
  label: (chapter: PawsChapter, locale: PawsLocale) => string;
  summary: (chapter: PawsChapter, locale: PawsLocale) => string;
  icon: ReactNode;
}

function dogCountForChapter(chapter: PawsChapter): number {
  if (chapter <= 1) return 1;
  if (chapter <= 3) return 3;
  if (chapter <= 5) return 40;
  return 43;
}

function defaultActiveTabForChapter(chapter: PawsChapter): PawsTabId {
  switch (chapter) {
    case 1:
    case 3:
    case 4:
    case 8:
    case 10:
      return "dogs";
    case 2:
      return "matchmaker";
    case 5:
      return "vet";
    case 6:
      return "foster";
    case 7:
      return "apply";
    case 9:
      return "map";
  }
}

function newTabsForChapter(chapter: PawsChapter): PawsTabId[] {
  switch (chapter) {
    case 1:
      return [];
    case 2:
      return ["matchmaker"];
    case 3:
      return ["lang"];
    case 4:
      return ["dogs"];
    case 5:
      return ["vet"];
    case 6:
      return ["foster"];
    case 7:
      return ["apply"];
    case 8:
      return ["a11y"];
    case 9:
      return ["map", "lang"];
    case 10:
      return [];
  }
}

function versionPillText(chapter: PawsChapter, locale: PawsLocale, broken?: boolean, polished?: boolean): string {
  const es = locale === "es";
  const val = locale === "val";
  if (chapter === 3 && broken) {
    return es ? "v0.3 · Sin reglas" : "v0.3 · Off-Brand";
  }
  switch (chapter) {
    case 1:
      if (polished) return es ? "v0.1 · Refinado" : "v0.1 · Refined";
      return es ? "v0.1 · Prototipo local" : "v0.1 · Local Prototype";
    case 2:
      return es ? "v0.2 · + Test Adopción" : "v0.2 · + Matchmaker";
    case 3:
      return es ? "v0.3 · + Marca y EN/ES" : "v0.3 · + Brand & EN/ES";
    case 4:
      return es ? "v0.4 · + 40 Perros" : "v0.4 · + 40 Shelter Dogs";
    case 5:
      return es ? "v0.5 · + Pasaporte Vet" : "v0.5 · + Vet Passports";
    case 6:
      return es ? "v0.6 · + Acogida (+3)" : "v0.6 · + Foster Fair (+3)";
    case 7:
      return es ? "v0.7 · + Solicitud" : "v0.7 · + Adoption Form";
    case 8:
      return es ? "v0.8 · + Móvil y 6/6 AA" : "v0.8 · + Mobile & 6/6 AA";
    case 9:
      if (val) return "v0.9 · + Mapa, € i VAL";
      return es ? "v0.9 · + Mapa, € y VAL" : "v0.9 · + Map, € & VAL";
    case 10:
      if (val) return "v1.0 EN DIRECTE · 43/43";
      return es ? "v1.0 EN VIVO · 43/43" : "v1.0 LIVE · 43/43";
  }
}

function brandText(chapter: PawsChapter, locale: PawsLocale, broken?: boolean): string {
  if (chapter === 3 && broken) {
    return locale === "es" ? "¡¡HUELLAZ 9000!!" : "PAWZ 9000!!!";
  }
  if (chapter <= 2) {
    return locale === "es" ? "Huellas" : "Paws";
  }
  if (locale === "val") return "Potes València";
  if (locale === "es") return "Huellas Valencia";
  return "Paws Valencia";
}

const PAWS_TABS: readonly TabDef[] = [
  {
    id: "dogs",
    introducedAt: 1,
    upgradedAt: [4, 6],
    icon: <PawPrint size={11} aria-hidden />,
    label: (ch, loc) => {
      const count = dogCountForChapter(ch);
      if (loc === "val") return `Gossos (${count})`;
      if (loc === "es") return `Perros (${count})`;
      return `Dogs (${count})`;
    },
    summary: (ch, loc) => {
      if (loc === "val") {
        if (ch >= 6) return "✓ Millorat en Cap.4 i Cap.6 · 43 gossos actius (40 del refugi + 3 de la Fira del Túria)";
        return "✓ Construït en Cap.1 · Fitxes de gossos del refugi actives";
      }
      if (loc === "es") {
        if (ch <= 1) return "✓ Construido en Cap.1 · Primera ficha local de Mia activa";
        if (ch <= 3) return "✓ Construido en Cap.1 · 3 perros iniciales activos (Mia, Canela y Toby)";
        if (ch <= 5) return "✓ Ampliado en Cap.4 · 40 perros del refugio de Valencia filtrables en vivo";
        return "✓ Ampliado en Cap.4 y Cap.6 · 43 perros activos (40 refugio + 3 Feria del Turia)";
      }
      if (ch <= 1) return "✓ Built in Ch.1 · Mia's starter local adoption profile active";
      if (ch <= 3) return "✓ Built in Ch.1 · 3 starter dogs active (Mia, Canela, Toby)";
      if (ch <= 5) return "✓ Upgraded in Ch.4 · 40 Valencia shelter dogs live & filterable";
      return "✓ Upgraded in Ch.4 & Ch.6 · 43 dogs live (40 shelter + 3 Turia Fair pups)";
    },
  },
  {
    id: "matchmaker",
    introducedAt: 2,
    icon: <Sparkles size={11} aria-hidden />,
    label: (_ch, loc) => {
      if (loc === "val") return "Test";
      if (loc === "es") return "Test";
      return "Matchmaker";
    },
    summary: (_ch, loc) => {
      if (loc === "val") return "✓ Construït en Cap.2 · Test d'afinitat en 2 passos actiu";
      if (loc === "es") return "✓ Construido en Cap.2 · Test de Adopción en 2 pasos activo";
      return "✓ Built in Ch.2 · 2-step Matchmaker Quiz active";
    },
  },
  {
    id: "vet",
    introducedAt: 5,
    icon: <Stethoscope size={11} aria-hidden />,
    label: (ch, loc) => {
      if (ch === 5) return "Vet MCP";
      if (loc === "val") return "Vet";
      return "Vet";
    },
    summary: (_ch, loc) => {
      if (loc === "val") return "✓ Construït en Cap.5 · Passaports valencia-vet-mcp i segells de la Dra. Carmen";
      if (loc === "es") return "✓ Construido en Cap.5 · Pasaportes valencia-vet-mcp y sellos de la Dra. Carmen";
      return "✓ Built in Ch.5 · valencia-vet-mcp passports & Dr. Carmen's clinic seals live";
    },
  },
  {
    id: "foster",
    introducedAt: 6,
    icon: <HeartHandshake size={11} aria-hidden />,
    label: (_ch, loc) => {
      if (loc === "val") return "Acollida";
      if (loc === "es") return "Acogida";
      return "Foster";
    },
    summary: (_ch, loc) => {
      if (loc === "val") return "✓ Construït en Cap.6 · Skill rescue-card · Bruno, Chispa i Naranjito (+3)";
      if (loc === "es") return "✓ Construido en Cap.6 · Skill rescue-card · Bruno, Chispa y Naranjito (+3)";
      return "✓ Built in Ch.6 · rescue-card SKILL.md · Bruno, Chispa & Naranjito (+3)";
    },
  },
  {
    id: "apply",
    introducedAt: 7,
    icon: <ClipboardCheck size={11} aria-hidden />,
    label: (_ch, loc) => {
      if (loc === "val") return "Sol·licitar";
      if (loc === "es") return "Solicitar";
      return "Apply";
    },
    summary: (_ch, loc) => {
      if (loc === "val") return "✓ Construït en Cap.7 · Formulari d'adopció amb telèfon +34 i xip RIVIA";
      if (loc === "es") return "✓ Construido en Cap.7 · Formulario de adopción +34 y microchip RIVIA activo";
      return "✓ Built in Ch.7 · Validated +34 phone & RIVIA microchip Adoption Form live";
    },
  },
  {
    id: "map",
    introducedAt: 9,
    icon: <MapPin size={11} aria-hidden />,
    label: (_ch, loc) => {
      if (loc === "val") return "Mapa €";
      if (loc === "es") return "Mapa €";
      return "Map & €";
    },
    summary: (_ch, loc) => {
      if (loc === "val") return "✓ Construït en Cap.9 · Mapa real de barris de València i microdonacions €";
      if (loc === "es") return "✓ Construido en Cap.9 · Mapa real de barrios de Valencia y microdonaciones €";
      return "✓ Built in Ch.9 · Real Valencia Barrio Map & € Micro-Donations live";
    },
  },
];

export function VetVerifiedBadge({
  lang,
  locale,
  compact = false,
}: {
  lang: Lang;
  locale?: PawsLocale;
  compact?: boolean;
}) {
  const loc: PawsLocale = locale ?? lang;
  const label =
    loc === "val" ? "Vet Verificat" : loc === "es" ? "Vet Verificado" : "Vet Verified";
  return (
    <span className={`paws-vet-badge ${compact ? "compact" : ""}`}>
      <ShieldCheck size={compact ? 10 : 11} aria-hidden />
      <span>{label}</span>
    </span>
  );
}

export interface PawsAppShellProps {
  chapter: PawsChapter;
  lang: Lang;
  /** Optional trilingual preview locale (used in Ch 9–10). Defaults to `lang`. */
  locale?: PawsLocale;
  onLocaleChange?: (next: PawsLocale) => void;
  url: string;
  /** Ch 1 refined state for subtle version indicator. */
  polished?: boolean;
  /** Ch 3 off-brand neon state before AGENTS.md. */
  broken?: boolean;
  /** Ch 10 live production state (`https://paws-valencia.vercel.app`). */
  live?: boolean;
  /** Ch 10 pre-deploy dark Vercel Drop window styling. */
  darkDeployMode?: boolean;
  /** Hides the Paws app header & nav (used in Ch 8 mobile bezel mode or Ch 10 pre-deploy). */
  hideAppHeader?: boolean;
  /** Override active tab (e.g. Ch 2 live Dogs (3) <-> Matchmaker tab switching). */
  activeTab?: PawsTabId;
  /** Optional handler when user clicks a tab; return true if handled as a view switch (skips summary popover). */
  onTabSelect?: (tab: PawsTabId) => boolean | void;
  /** Right side of browser top bar (e.g. Ch 8 Mobile/Desktop switch or Ch 10 Vercel link). */
  barRight?: ReactNode;
  /** Slim optional status strip right beneath the Paws navbar (for chapter-specific badges). */
  statusSlot?: ReactNode;
  /** Stop all clicks inside the preview from bubbling to the scene advance handler. */
  stopAllClicks?: boolean;
  /** Extra CSS selector inside the preview whose clicks should stop propagation. */
  extraInteractiveSelector?: string;
  className?: string;
  pageClassName?: string;
  ref?: Ref<HTMLDivElement>;
  /**
   * The chapter's CTA bar (.paws-cta-bar). It sits below the scrolling part of the window, so it is
   * always in view: a sticky bar inside the scroller is not re-laid out by iOS Safari after the
   * window animates in, and starts off-screen.
   */
  footer?: ReactNode;
  /**
   * Changes when the chapter shows a new part (a quiz step, a phase): the first [data-paws-reveal]
   * element in the window is scrolled into view again (see useRevealBuilt).
   */
  revealKey?: string | number;
  children: ReactNode;
}

export function PawsAppShell({
  chapter,
  lang,
  locale,
  onLocaleChange,
  url,
  polished = false,
  broken = false,
  live = false,
  darkDeployMode = false,
  hideAppHeader = false,
  activeTab,
  onTabSelect,
  barRight,
  statusSlot,
  stopAllClicks = false,
  extraInteractiveSelector,
  className = "",
  pageClassName = "",
  ref,
  footer,
  revealKey,
  children,
}: PawsAppShellProps) {
  const effectiveLocale: PawsLocale = locale ?? lang;
  const [popoverTab, setPopoverTab] = useState<PawsTabId | null>(null);
  const popoverTriggerRef = useRef<HTMLButtonElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const fieldRef = useRef<HTMLElement | null>(null);
  const [typing, setTyping] = useState(false);
  useTypingLayout(shellRef, fieldRef, typing);
  const browserBarRef = useRef<HTMLDivElement | null>(null);
  useHudReserve(browserBarRef);
  useScrollHints(shellRef);
  useRevealBuilt(shellRef, revealKey);
  const choices = useSyncExternalStore(subscribeChoices, getChoicesSnapshot, () => SERVER_CHOICES_SNAPSHOT);
  const priorityLabel = getPriorityHighlightLabel(choices.matchPriority, effectiveLocale);
  const quizStyleShort = getQuizStyleShortLabel(choices.quizStyle, effectiveLocale);
  const showChoicesStrip = chapter >= 3 && !broken && hasAnyPlayerChoices(choices);
  const latestPrompt =
    choices.prompts?.[chapter] ?? choices.prompts?.[2] ?? choices.prompts?.[1];

  const visibleTabs = PAWS_TABS.filter((tab) => chapter >= tab.introducedAt);
  const currentActiveTab = activeTab ?? defaultActiveTabForChapter(chapter);
  useActiveTabInView(shellRef, currentActiveTab);
  const newTabs = broken ? [] : newTabsForChapter(chapter);
  const newTagText = effectiveLocale === "val" ? "+NOU" : effectiveLocale === "es" ? "+NUEVO" : "+NEW";

  const themeClass = darkDeployMode
    ? "paws-theme-deploy"
    : chapter <= 2
      ? "paws-theme-starter"
      : broken
        ? "paws-theme-broken"
        : live || chapter === 10
          ? "paws-theme-live"
          : "paws-theme-branded";

  const closePopover = (restoreFocus = false) => {
    setPopoverTab(null);
    if (restoreFocus && popoverTriggerRef.current?.isConnected) {
      const trigger = popoverTriggerRef.current;
      window.requestAnimationFrame(() => trigger.focus());
    }
  };

  // Clear stale popover state whenever the app header is hidden or off-brand
  useEffect(() => {
    if ((hideAppHeader || broken) && popoverTab) {
      const id = window.requestAnimationFrame(() => setPopoverTab(null));
      return () => window.cancelAnimationFrame(id);
    }
  }, [hideAppHeader, broken, popoverTab]);

  // Escape closes an open tab-continuity popover without hijacking outer modals
  useEffect(() => {
    if (!popoverTab || hideAppHeader || broken) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector("[role='dialog'], .chapter-map-overlay, .reset-popover")) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      closePopover(true);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [popoverTab, hideAppHeader, broken]);

  const handleTabClick = (tabId: PawsTabId, trigger?: HTMLButtonElement | null) => {
    audio.sfx.tick();
    if (onTabSelect) {
      const handled = onTabSelect(tabId);
      if (handled) {
        setPopoverTab(null);
        return;
      }
    }
    if (trigger) popoverTriggerRef.current = trigger;
    setPopoverTab((prev) => (prev === tabId ? null : tabId));
  };

  const popoverText = (() => {
    if (!popoverTab) return null;
    if (popoverTab === "a11y") {
      if (effectiveLocale === "val") {
        return "✓ Construït en Cap.8 · 6/6 WCAG AA · botons 48px · cron nocturn 03:00 CET actiu";
      }
      if (effectiveLocale === "es") {
        return "✓ Construido en Cap.8 · 6/6 WCAG AA · móvil 48px · cron nocturno 03:00 CET activo";
      }
      return "✓ Built in Ch.8 · 6/6 WCAG AA · 48px mobile tap · 03:00 CET cron armed";
    }
    if (popoverTab === "lang") {
      if (chapter >= 9) {
        if (effectiveLocale === "val") {
          return "✓ Millorat en Cap.9 · Interfície trilingüe EN | ES | VAL activa";
        }
        if (effectiveLocale === "es") {
          return "✓ Mejorado en Cap.9 · Interfaz trilingüe EN | ES | VAL activa";
        }
        return "✓ Upgraded in Ch.9 · Trilingual EN | ES | VAL locale switcher active";
      }
      if (effectiveLocale === "es") {
        return "✓ Construido en Cap.3 · Marca cálida AGENTS.md y soporte bilingüe EN | ES activos";
      }
      return "✓ Built in Ch.3 · Warm AGENTS.md brand & bilingual EN | ES support active";
    }
    const found = PAWS_TABS.find((t) => t.id === popoverTab);
    return found ? found.summary(chapter, effectiveLocale) : null;
  })();

  const versionChip = darkDeployMode
    ? effectiveLocale === "es"
      ? "v1.0 · Listo para publicar"
      : "v1.0 · Ready to Ship"
    : versionPillText(chapter, effectiveLocale, broken, polished);

  const setRootRef = useCallback(
    (node: HTMLDivElement | null) => {
      shellRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) (ref as { current: HTMLDivElement | null }).current = node;
    },
    [ref],
  );

  const interactiveSelector = extraInteractiveSelector
    ? `button, a, input, [role='tab'], [role='button'], .paws-tab-popover, ${extraInteractiveSelector}`
    : "button, a, input, [role='tab'], [role='button'], .paws-tab-popover";

  return (
    <div
      ref={setRootRef}
      className={`preview paws-shell ${themeClass} ${className}`.trim()}
      lang={effectiveLocale === "val" ? "ca" : effectiveLocale}
      data-typing={typing ? "" : undefined}
      onFocus={(event) => {
        if (!isTextEntry(event.target)) return;
        fieldRef.current = event.target;
        setTyping(true);
      }}
      onBlur={(event) => {
        if (isTextEntry(event.relatedTarget) && event.currentTarget.contains(event.relatedTarget)) return;
        fieldRef.current = null;
        setTyping(false);
      }}
      onClick={(event) => {
        if (stopAllClicks || (event.target as HTMLElement).closest(interactiveSelector)) {
          event.stopPropagation();
        }
      }}
    >
      <div className="paws-shell-scroll">
        {/* Unified Browser Window Top Bar */}
        <div ref={browserBarRef} className="preview-bar paws-browser-bar">
          <i /> <i /> <i />
          <span className="paws-url-pill">
            {(live || darkDeployMode) && <Lock size={10} aria-hidden />}
            <span className="paws-url-text">{url}</span>
          </span>
          <span className={`paws-ver-pill ${broken ? "broken" : ""} ${live ? "live" : ""}`}>
            {broken ? <AlertTriangle size={10} aria-hidden /> : live ? <CheckCircle2 size={10} aria-hidden /> : null}
            <span>{versionChip}</span>
          </span>
          {barRight}
        </div>

        {/* Unified Cumulative Paws / Huellas Application Header + Navbar */}
        {!hideAppHeader && (
          <div className="paws-app-chrome">
            <div className="paws-app-header">
              <span className="paws-app-brand">
                <span className="paws-brand-icon" aria-hidden>
                  <PawPrint size={13} />
                </span>
                <span className="paws-brand-name">{brandText(chapter, effectiveLocale, broken)}</span>
              </span>

              {broken ? (
                <div className="paws-broken-nav" aria-hidden>
                  <span>DOGZ (3)!!!</span>
                  <span>QUIZ!!!</span>
                </div>
              ) : (
                <nav className="paws-app-nav" aria-label={brandText(chapter, effectiveLocale, false)}>
                  {visibleTabs.map((tab) => {
                    const isActive = currentActiveTab === tab.id;
                    const isNew = newTabs.includes(tab.id);
                    const isInspected = popoverTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        className={`paws-nav-tab ${isActive ? "active" : ""} ${isNew ? "is-new" : ""} ${isInspected ? "inspected" : ""}`}
                        aria-current={isActive ? "page" : undefined}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => {
                          if (e.detail > 0) e.currentTarget.blur();
                          handleTabClick(tab.id, e.currentTarget);
                        }}
                      >
                        {tab.icon}
                        <span>
                          {tab.id === "matchmaker" && quizStyleShort && chapter >= 3
                            ? `${tab.label(chapter, effectiveLocale)} · ${quizStyleShort}`
                            : tab.label(chapter, effectiveLocale)}
                        </span>
                        {isNew && <em className="paws-new-tag">{newTagText}</em>}
                      </button>
                    );
                  })}

                  {chapter >= 8 && (
                    <button
                      type="button"
                      className={`paws-nav-tab paws-a11y-tab ${newTabs.includes("a11y") ? "is-new" : ""} ${popoverTab === "a11y" ? "inspected" : ""}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        if (e.detail > 0) e.currentTarget.blur();
                        handleTabClick("a11y", e.currentTarget);
                      }}
                    >
                      <ShieldCheck size={11} aria-hidden />
                      <span>6/6 AA</span>
                      {newTabs.includes("a11y") && <em className="paws-new-tag">{newTagText}</em>}
                    </button>
                  )}

                  {chapter >= 3 &&
                    (chapter >= 9 && onLocaleChange ? (
                      <div
                        className={`paws-locale-pill ${newTabs.includes("lang") ? "is-new" : ""}`}
                        role="group"
                        aria-label={
                          effectiveLocale === "val"
                            ? "Idioma de l'app"
                            : effectiveLocale === "es"
                              ? "Idioma de la app"
                              : "App language"
                        }
                      >
                        <Globe size={10} aria-hidden />
                        {(["en", "es", "val"] as const).map((code) => (
                          <button
                            key={code}
                            type="button"
                            aria-pressed={effectiveLocale === code}
                            className={effectiveLocale === code ? "active" : ""}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={(e) => {
                              if (e.detail > 0) e.currentTarget.blur();
                              audio.sfx.tick();
                              onLocaleChange(code);
                            }}
                          >
                            {code.toUpperCase()}
                          </button>
                        ))}
                        {newTabs.includes("lang") && <em className="paws-new-tag">{newTagText}</em>}
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={`paws-lang-chip ${newTabs.includes("lang") ? "is-new" : ""} ${popoverTab === "lang" ? "inspected" : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => {
                          if (e.detail > 0) e.currentTarget.blur();
                          handleTabClick("lang", e.currentTarget);
                        }}
                      >
                        <Globe size={10} aria-hidden />
                        <span className={effectiveLocale === "en" ? "on" : ""}>EN</span>
                        <i>|</i>
                        <span className={effectiveLocale === "es" ? "on" : ""}>ES</span>
                        {chapter >= 9 && (
                          <>
                            <i>|</i>
                            <span className={effectiveLocale === "val" ? "on" : ""}>VAL</span>
                          </>
                        )}
                        {newTabs.includes("lang") && <em className="paws-new-tag">{newTagText}</em>}
                      </button>
                    ))}
                </nav>
              )}
            </div>

            {/* Interactive Tab Continuity Summary Pill */}
            {popoverText && !broken && (
              <div className="paws-tab-popover" role="status" aria-live="polite">
                <span>{popoverText}</span>
                <button
                  type="button"
                  className="paws-popover-close"
                  aria-label={effectiveLocale === "val" ? "Tancar" : effectiveLocale === "es" ? "Cerrar" : "Close"}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    const fromKeyboard = e.detail === 0;
                    if (!fromKeyboard) e.currentTarget.blur();
                    audio.sfx.tick();
                    closePopover(fromKeyboard);
                  }}
                >
                  <X size={11} />
                </button>
              </div>
            )}

            {showChoicesStrip && (
              <div className="paws-choices-strip">
                <span className="paws-choices-kicker">
                  <Sparkles size={10} aria-hidden />
                  {effectiveLocale === "val"
                    ? "Fet a mida amb les teues decisions"
                    : effectiveLocale === "es"
                      ? "Moldeada por tus decisiones"
                      : "Shaped by your choices"}
                </span>
                {priorityLabel && <span className="paws-choice-chip priority">{priorityLabel}</span>}
                {choices.model && (
                  <span className="paws-choice-chip">
                    {choices.model}
                    {choices.effort ? ` · ${choices.effort}` : ""}
                  </span>
                )}
                {latestPrompt && (
                  <span className="paws-choice-chip prompt" title={latestPrompt}>
                    “{latestPrompt.length > 42 ? `${latestPrompt.slice(0, 42)}…` : latestPrompt}”
                  </span>
                )}
              </div>
            )}

            {statusSlot && <div className="paws-status-slot">{statusSlot}</div>}
          </div>
        )}

        {/* Chapter Page Content */}
        <div className={`preview-page paws-shell-page ${pageClassName}`.trim()}>{children}</div>
      </div>
      <div className="paws-more-hint" aria-hidden />
      {footer}
    </div>
  );
}
