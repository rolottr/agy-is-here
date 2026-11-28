import scriptData from "../script/lines.json";
import ch2Lines from "../chapters/ch2/lines.json";
import ch3Lines from "../chapters/ch3/lines.json";
import ch4Lines from "../chapters/ch4/lines.json";
import ch5Lines from "../chapters/ch5/lines.json";
import ch6Lines from "../chapters/ch6/lines.json";
import ch7Lines from "../chapters/ch7/lines.json";
import ch8Lines from "../chapters/ch8/lines.json";
import ch9Lines from "../chapters/ch9/lines.json";
import ch10Lines from "../chapters/ch10/lines.json";

export type Lang = "en" | "es";

/**
 * Touch-screen wording for voiced lines.
 *
 * A lines.json entry "<id>@touch" next to "<id>" is the same line worded for the touch
 * controls on screen ("tap Enter", "double-tap", "tap Approve") instead of keys a phone
 * doesn't have ("press Tab", "Shift Tab"). On touch devices the "<id>" entry itself is
 * swapped to the touch text in the shared JSON modules, so every scene and subtitle that
 * reads its chapter's lines.json (or i18n.script()) gets the touch wording with no
 * per-chapter code, and `audio.speakLine` plays "<speaker>-<id>@touch.mp3" (falling back
 * to the original clip if it's missing). Desktop keeps the original lines untouched.
 */
const TOUCH_SUFFIX = "@touch";
const TOUCH_QUERIES = ["(hover: none) and (pointer: coarse)", "(pointer: coarse)"];
const LINE_SOURCES: unknown[] = [
  scriptData,
  ch2Lines,
  ch3Lines,
  ch4Lines,
  ch5Lines,
  ch6Lines,
  ch7Lines,
  ch8Lines,
  ch9Lines,
  ch10Lines,
];

interface TouchSwap {
  table: Record<string, unknown>;
  id: string;
  desktop: string;
  touch: string;
}

function collectTouchSwaps(): TouchSwap[] {
  const swaps: TouchSwap[] = [];
  const visit = (table: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(table)) {
      if (value && typeof value === "object") {
        visit(value as Record<string, unknown>);
      } else if (typeof value === "string" && key.endsWith(TOUCH_SUFFIX)) {
        const id = key.slice(0, -TOUCH_SUFFIX.length);
        const desktop = table[id];
        if (typeof desktop === "string") swaps.push({ table, id, desktop, touch: value });
      }
    }
  };
  for (const source of LINE_SOURCES) {
    if (source && typeof source === "object") visit(source as Record<string, unknown>);
  }
  return swaps;
}

class TouchLines {
  private swaps = collectTouchSwaps();
  private touchVoice = new Set(this.swaps.map((s) => `${s.id}\u0000${s.touch}`));
  private active = false;

  constructor() {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    // Same signals as useIsTouchMobile, so the dialogue matches the touch hint bar.
    let seenTouchPointer = false;
    const queries = TOUCH_QUERIES.map((q) => window.matchMedia(q));
    const update = () => this.setActive(seenTouchPointer || queries.some((q) => q.matches));
    queries.forEach((q) => q.addEventListener?.("change", update));
    window.addEventListener(
      "pointerdown",
      (event) => {
        if (event.pointerType === "touch" && !seenTouchPointer) {
          seenTouchPointer = true;
          update();
        }
      },
      { passive: true, capture: true },
    );
    update();
  }

  private setActive(next: boolean) {
    if (next === this.active) return;
    this.active = next;
    for (const swap of this.swaps) swap.table[swap.id] = next ? swap.touch : swap.desktop;
  }

  isActive = () => this.active;

  /** "<id>@touch" when `text` is the touch wording of line `id`, otherwise `id`. */
  voiceId(id: string, text: string): string {
    return this.active && this.touchVoice.has(`${id}\u0000${text}`) ? `${id}${TOUCH_SUFFIX}` : id;
  }
}

const touchLines = new TouchLines();

/**
 * Line ids whose current wording has no recorded clip (the old clip says something else).
 * `audio.speakLine` shows them as subtitles timed like speech, in silence, instead of playing a
 * clip that no longer matches. Remove an id once its new voice clips exist.
 *
 * - "oops" (hero, Ch 1 and the chapters that reuse it) and every chapter's "chN_oops_fill": an
 *   off-topic prompt now stays in the box with Gemini's reason and a glowing Tab, so the hero no
 *   longer offers to type it ("let me type what Mia needs..."), and no clip of the new line exists.
 */
const SUBTITLE_ONLY_LINES = new Set<string>(["oops"]);
const SUBTITLE_ONLY_PATTERN = /^ch\d+_oops_fill$/;

const STORAGE_KEY = "agy-is-here:lang";

function parseLang(raw: string | null | undefined): Lang | null {
  const normalized = raw?.trim().toLowerCase();
  return normalized === "es" || normalized === "en" ? normalized : null;
}

function readSavedLang(): Lang | null {
  try {
    return parseLang(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function persistSavedLang(lang: Lang): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // ignore storage errors (strict private mode / webview)
  }
}

function syncDocumentLang(lang: Lang): void {
  try {
    if (typeof document !== "undefined" && document.documentElement) {
      document.documentElement.lang = lang;
    }
  } catch {
    // ignore
  }
}

function detectBrowserLang(): Lang {
  const locales: string[] = [];
  try {
    if (typeof navigator !== "undefined") {
      if (Array.isArray(navigator.languages)) {
        for (const loc of navigator.languages) {
          if (typeof loc === "string" && loc.trim()) locales.push(loc);
        }
      }
      if (typeof navigator.language === "string" && navigator.language.trim()) {
        locales.push(navigator.language);
      }
    }
  } catch {
    // ignore navigator access errors
  }

  if (locales.length === 0) {
    try {
      const intlLocale = Intl.DateTimeFormat().resolvedOptions().locale;
      if (typeof intlLocale === "string" && intlLocale.trim()) {
        locales.push(intlLocale);
      }
    } catch {
      // ignore Intl errors
    }
  }

  for (const loc of locales) {
    const primary = loc.trim().toLowerCase().split(/[-_;]/)[0];
    if (primary === "es") return "es";
    if (primary === "en") return "en";
  }
  return "en";
}

function detectInitialLang(): { lang: Lang; explicit: boolean } {
  if (typeof window === "undefined") return { lang: "en", explicit: false };

  // 1. Explicit URL query ?lang=es or ?lang=en (case-insensitive).
  // URL cleanup stays in GameRoot's bootstrap effect so window.location.search remains intact there.
  try {
    const param = parseLang(new URLSearchParams(window.location.search).get("lang"));
    if (param) {
      persistSavedLang(param);
      return { lang: param, explicit: true };
    }
  } catch {
    // ignore URL errors
  }

  // 2. Saved user choice in localStorage (isolated so SecurityError falls through to browser preference).
  const saved = readSavedLang();
  if (saved) return { lang: saved, explicit: true };

  // 3. Browser preferred language detection.
  return { lang: detectBrowserLang(), explicit: false };
}

interface Snapshot {
  /** Immediately applied UI/UX language. */
  uiLang: Lang;
  /** Audio/dialogue language: only switches when there is a pause and nobody is speaking. */
  speechLang: Lang;
  /** True while a language switch is waiting for the current speaker to finish. */
  speechPending: boolean;
}

class I18nStore {
  private hydrated = false;
  private listenersBound = false;
  private hasExplicitChoice = false;
  private uiLang: Lang = "en";
  private speechLang: Lang = "en";
  private speakingCount = 0;
  private listeners = new Set<() => void>();
  private snapshot: Snapshot = { uiLang: "en", speechLang: "en", speechPending: false };

  constructor() {
    this.ensureHydrated();
  }

  private ensureHydrated() {
    if (this.hydrated || typeof window === "undefined") return;
    this.hydrated = true;
    const { lang: detected, explicit } = detectInitialLang();
    this.hasExplicitChoice = explicit;
    this.uiLang = detected;
    this.speechLang = detected;
    this.snapshot = {
      uiLang: this.uiLang,
      speechLang: this.speechLang,
      speechPending: false,
    };
    syncDocumentLang(this.uiLang);
    this.bindWindowListeners();
  }

  private bindWindowListeners() {
    if (this.listenersBound || typeof window === "undefined" || typeof window.addEventListener !== "function") {
      return;
    }
    this.listenersBound = true;

    window.addEventListener("languagechange", () => {
      if (this.hasExplicitChoice || readSavedLang() !== null) return;
      this.applyLang(detectBrowserLang());
    });

    window.addEventListener("storage", (event) => {
      try {
        if (event.storageArea && event.storageArea !== window.localStorage) return;
      } catch {
        return;
      }
      if (event.key === STORAGE_KEY) {
        const next = parseLang(event.newValue);
        if (next) {
          this.hasExplicitChoice = true;
          this.applyLang(next);
        } else if (event.newValue === null) {
          this.hasExplicitChoice = false;
          this.applyLang(detectBrowserLang());
        }
      } else if (event.key === null) {
        this.hasExplicitChoice = false;
        this.applyLang(detectBrowserLang());
      }
    });
  }

  private emit() {
    this.snapshot = {
      uiLang: this.uiLang,
      speechLang: this.speechLang,
      speechPending: this.uiLang !== this.speechLang,
    };
    this.listeners.forEach((fn) => fn());
  }

  private applyLang(next: Lang) {
    syncDocumentLang(next);
    if (next === this.uiLang && next === this.speechLang) return;
    this.uiLang = next;
    if (this.speakingCount === 0) {
      this.speechLang = next;
    }
    this.emit();
  }

  subscribe = (listener: () => void) => {
    this.ensureHydrated();
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): Snapshot => {
    this.ensureHydrated();
    return this.snapshot;
  };

  getUiLang = (): Lang => {
    this.ensureHydrated();
    return this.uiLang;
  };

  getSpeechLang = (): Lang => {
    this.ensureHydrated();
    return this.speechLang;
  };

  setLang(next: Lang) {
    this.ensureHydrated();
    this.hasExplicitChoice = true;
    persistSavedLang(next);
    this.applyLang(next);
  }

  toggle() {
    this.ensureHydrated();
    this.setLang(this.uiLang === "en" ? "es" : "en");
  }

  beginSpeaking() {
    this.speakingCount += 1;
  }

  endSpeaking() {
    this.speakingCount = Math.max(0, this.speakingCount - 1);
    if (this.speakingCount === 0 && this.speechLang !== this.uiLang) {
      this.speechLang = this.uiLang;
      this.emit();
    }
  }

  isSpeaking() {
    return this.speakingCount > 0;
  }

  voiceUrl(speaker: string, id: string, lang?: Lang): string {
    const resolved = lang ?? this.getSpeechLang();
    return `/game/voice/${resolved}/${speaker}-${id}.mp3`;
  }

  /** Voice clip id for a spoken line: its "@touch" variant when the touch wording is shown. */
  voiceId(id: string, text: string): string {
    return touchLines.voiceId(id, text);
  }

  /** True when line `id` (any speaker) has no voice clip for its current wording. */
  isSubtitleOnly(id: string): boolean {
    const base = id.endsWith(TOUCH_SUFFIX) ? id.slice(0, -TOUCH_SUFFIX.length) : id;
    return SUBTITLE_ONLY_LINES.has(base) || SUBTITLE_ONLY_PATTERN.test(base);
  }

  /** True while voiced lines use their touch-screen wording. */
  isTouchWording(): boolean {
    return touchLines.isActive();
  }

  script(lang?: Lang) {
    const resolved = lang ?? this.getSpeechLang();
    return scriptData[resolved];
  }
}

export const i18n = new I18nStore();

export interface UiCopy {
  appName: string;
  folderName: string;
  soundOn: string;
  soundOff: string;
  switchLangLabel: string;
  audioPendingHint: string;
  restartLabel: string;
  restartConfirmTitle: string;
  restartConfirmYes: string;
  restartConfirmCancel: string;
  playAs: (name: string) => string;
  titleShortcuts: string;
  skipToLaptop: string;
  skipShort: string;
  resume: { body: string; cta: string; bodyTouch: string; ctaTouch: string };
  chapterCard: { kicker: string; title: string; sub: string };
  chapterStart: { label: string; keycap: string };
  paseoCaption: string;
  homeCaption: (heroName: string) => string;
  hotspots: { paw: string; tag: string };
  hints: {
    folder: string;
    trust: string;
    plan: string;
    prompt: string;
    review: string;
    refine: string;
    approve: string;
  };
  terminal: {
    lastLogin: string;
    cmdNotFound: (cmd: string) => string;
    cliVersion: string;
    cliModelLine: string;
    trustQuestion: string;
    trustDesc: string;
    trustYes: string;
    trustNo: string;
    trustDeclined: string;
    navConfirm: string;
    trustedOk: string;
    thinking: (sec: number) => string;
    planTitle: (refined: boolean) => string;
    planSteps: (refined: boolean) => { step: string; file: string }[];
    nothingChanged: string;
    approveBuild: string;
    keepPlanning: string;
    keepPlanningLockedWarn: string;
    validating: string;
    autoTypingHint: string;
    refinePromptLabel: string;
    refineSuggestion: string;
    stepsProgress: (done: number, total: number) => string;
    doneLine: (total: number) => string;
    shiftTabHint: string;
    pressTabHint: string;
    pressEnterHint: string;
    suggestion: string;
    keyYes: string;
    keyTab: string;
    keySend: string;
    keyApprove: string;
    keyRefine: string;
    ariaInput: string;
  };
  preview: {
    url: string;
    adopt: string;
    foster: string;
    about: string;
    headline: string;
    foundTonight: string;
    vetChecked: string;
    location: string;
    mapPill: string;
    desc: string;
    adoptBtn: string;
    photoAlt: string;
  };
  complete: {
    kicker: string;
    title: string;
    sub: string;
    learned: { id: "agy" | "plan" | "prompt"; keys: string; what: string }[];
    /** The same moves worded for the on-screen touch controls. */
    learnedTouch: { id: "agy" | "plan" | "prompt"; keys: string; what: string }[];
    nextUp: string;
    playAgain: string;
    backToTitle: string;
    shortcuts: string;
  };
  hud: {
    chapters: string;
    chaptersTitle: string;
    chapterShort: (id: number) => string;
    progressCount: (done: number, total: number) => string;
  };
  chapterMap: {
    kicker: string;
    title: string;
    subtitle: string;
    close: string;
    unlockAll: string;
    unlockAllActive: string;
    /** Unlock All's labels on narrow phones, where it shares the progress row with the count. */
    unlockAllShort: string;
    unlockAllActiveShort: string;
    unlockHint: string;
    unlockHintTouch: string;
    locked: string;
    unlocked: string;
    current: string;
    completed: string;
    comingSoon: string;
    chapterPrefix: (id: number) => string;
    countLabel: (done: number, total: number) => string;
    shortcuts: string;
  };
  chapterComplete: {
    chapterKicker: (id: number) => string;
    nextChapter: string;
    /** The primary button's label where the full one does not fit (narrow phones). */
    nextChapterShort: string;
    graduationCta: string;
    graduationCtaShort: string;
    chapterMap: string;
    playAgain: string;
    backToTitle: string;
    shortcuts: string;
    shortcutsFinal: string;
  };
  placeholder: {
    badge: string;
    description: string;
    conceptsHeading: string;
    deployLabel: string;
    openMap: string;
    backToTitle: string;
    shortcuts: string;
  };
}

export const UI_COPY: Record<Lang, UiCopy> = {
  en: {
    appName: "Paws",
    folderName: "paws",
    soundOn: "Turn sound on (M)",
    soundOff: "Mute sound (M)",
    switchLangLabel: "Switch language (L)",
    audioPendingHint: "Audio switches on next pause",
    restartLabel: "Restart from scratch",
    restartConfirmTitle: "Restart story from the beginning?",
    restartConfirmYes: "Restart",
    restartConfirmCancel: "Cancel",
    playAs: (name) => `Play as ${name}`,
    titleShortcuts: "← → Select · Enter Play · L Language · M Sound",
    skipToLaptop: "Skip to laptop (S) ▸▸",
    skipShort: "Skip ▸▸",
    resume: {
      body: "Click or press any key to resume your adventure.",
      cta: "Continue ⏎",
      bodyTouch: "Tap to resume your adventure.",
      ctaTouch: "Tap to resume",
    },
    chapterCard: {
      kicker: "Chapter 1",
      title: "Paws",
      sub: "A late walk. A lost puppy. One command.",
    },
    chapterStart: {
      label: "Start",
      keycap: "⏎ Enter",
    },
    paseoCaption: "Valencia · Ciutat de les Arts i les Ciències · 22:47",
    homeCaption: (heroName) => `${heroName}'s place · Ruzafa · 23:30`,
    hotspots: {
      paw: "Check her paw",
      tag: "Look for a tag",
    },
    hints: {
      folder: "Type agy and press Enter",
      trust: "Press Enter to trust this folder",
      plan: "Press Shift + Tab until the badge switches to plan",
      prompt: "Press Tab to fill a suggestion (or type your own), then Enter",
      review: "Press Enter to approve, or ↓ + Enter to Keep planning",
      refine: "Press Tab to add a polish idea (or type your own), then Enter",
      approve: "Plan updated! Press Enter to approve and build",
    },
    terminal: {
      lastLogin: "Last login: Thu Nov 26 22:58:07 on ttys003",
      cmdNotFound: (cmd) => `zsh: command not found: ${cmd}`,
      cliVersion: "Antigravity CLI 1.5.18",
      cliModelLine: "Gemini 4 Neon (High)",
      trustQuestion: "Do you trust the contents of this project?",
      trustDesc: "Antigravity CLI requires permission to read, edit, and execute files here.",
      trustYes: "Yes, I trust this folder",
      trustNo: "No, exit",
      trustDeclined: "Agy can only help in a folder you trust. Pick Yes to carry on.",
      navConfirm: "↑/↓ Navigate · ⏎ Enter Confirm",
      trustedOk: "✓ Trusted ~/paws",
      thinking: (sec) => `Thinking… ${sec}s`,
      planTitle: (refined) =>
        refined ? "Plan v2 (Polished) · Paws, a home for Valencia's lost dogs" : "Plan · Paws, a home for Valencia's lost dogs",
      planSteps: (refined) => [
        { step: "Scaffold the web app", file: "app/layout.tsx" },
        { step: "Dog cards: photo, name, story, where they were found", file: "components/DogCard.tsx" },
        { step: 'An "Adopt me" form for each dog', file: "app/adopt/page.tsx" },
        { step: "Add the first puppy: Mia", file: "data/dogs.ts" },
        ...(refined
          ? [
              { step: "Add a Vet-Checked badge & Valencia lost-pet map", file: "components/ValenciaMap.tsx" },
            ]
          : []),
      ],
      nothingChanged: "Nothing has been changed yet.",
      approveBuild: "Approve and build",
      keepPlanning: "Keep planning",
      keepPlanningLockedWarn: "This plan is ready to go! Pick Approve and build so Mia gets her page tonight.",
      validating: "Checking prompt…",
      autoTypingHint: "Press Enter to send!",
      refinePromptLabel: "What would you like to add or adjust in the plan?",
      refineSuggestion: "Add a Vet-Checked badge for Mia and a Valencia neighborhood alert map.",
      stepsProgress: (done, total) => `${done}/${total} steps`,
      doneLine: (total) =>
        `✓ ${total}/${total} steps · ${total} files created · local preview running at http://localhost:3000/paws`,
      shiftTabHint: "Shift+Tab to switch mode",
      pressTabHint: "Tab to autocomplete",
      pressEnterHint: "Enter to confirm",
      suggestion: "Build a web app where people in Valencia can adopt lost dogs like Mia. Call it Paws.",
      keyYes: "⏎ Enter",
      keyTab: "⇥ Tab",
      keySend: "⏎ Enter",
      keyApprove: "⏎ Approve",
      keyRefine: "↓ Keep planning",
      ariaInput: "Terminal input",
    },
    preview: {
      url: "localhost:3000/paws",
      adopt: "Adopt",
      foster: "Foster",
      about: "About",
      headline: "Every lost dog in Valencia deserves a way home.",
      foundTonight: "Found tonight",
      vetChecked: "Vet checked",
      location: "Ciutat de les Arts i les Ciències",
      mapPill: "Valencia Alert Map · Live",
      desc: "Fluffy white Bichon Maltese, a bandaged paw and an enormous heart. Looking for her forever home.",
      adoptBtn: "Adopt Mia",
      photoAlt: "Mia, a small fluffy white Bichon Maltese puppy",
    },
    complete: {
      kicker: "Chapter 1 complete",
      title: "First prototype ready",
      sub: "Mia has her first local adoption page at localhost:3000/paws — ready to keep building with Antigravity CLI.",
      learned: [
        { id: "agy", keys: "agy", what: "Start Antigravity console: run agy in a terminal." },
        { id: "plan", keys: "Shift + Tab", what: "Plan mode: review or refine the blueprint before a single file changes." },
        { id: "prompt", keys: "Plain words", what: "Describe what you want, keep planning if needed, then press Enter to build." },
      ],
      learnedTouch: [
        { id: "agy", keys: "agy", what: "Start Antigravity console: run agy in a terminal." },
        { id: "plan", keys: "Tap the mode", what: "Plan mode: review or refine the blueprint before a single file changes." },
        { id: "prompt", keys: "Plain words", what: "Describe what you want, keep planning if needed, then tap Enter to build." },
      ],
      nextUp: "Next: Chapter 2. Pick Agy's brain with /model.",
      playAgain: "Play again (R)",
      backToTitle: "Back to title (Esc)",
      shortcuts: "← → Switch · Enter Select · R Replay · Esc Title",
    },
    hud: {
      chapters: "Chapters",
      chaptersTitle: "Chapter Map (C)",
      chapterShort: (id) => `Ch ${id}`,
      progressCount: (done, total) => `${done}/${total}`,
    },
    chapterMap: {
      kicker: "Valencia · 10-Chapter Journey",
      title: "Chapter Map",
      subtitle: "Master Antigravity CLI step by step while building Paws for Valencia's lost dogs.",
      close: "Close (Esc)",
      unlockAll: "Unlock All",
      unlockAllActive: "All Unlocked",
      unlockAllShort: "Unlock All",
      unlockAllActiveShort: "Unlocked",
      unlockHint: "Complete the previous chapter or press U to unlock all chapters for demo/educator mode.",
      unlockHintTouch: "Complete the previous chapter, or tap Unlock All to open every chapter for demo/educator mode.",
      locked: "Locked",
      unlocked: "Ready",
      current: "Playing",
      completed: "Completed",
      comingSoon: "Preview",
      chapterPrefix: (id) => `Chapter ${id}`,
      countLabel: (done, total) => `${done} / ${total} completed`,
      shortcuts: "← → ↑ ↓ Navigate · Enter Play · U Unlock All · L Language · Esc Close",
    },
    chapterComplete: {
      chapterKicker: (id) => `Chapter ${id} complete`,
      nextChapter: "Next Chapter",
      nextChapterShort: "Next",
      graduationCta: "Graduation & Chapter Map",
      graduationCtaShort: "Graduation",
      chapterMap: "Chapter Map (C)",
      playAgain: "Replay (R)",
      backToTitle: "Back to Title (Esc)",
      shortcuts: "← → Switch · Enter Select · C Map · R Replay · Esc Title",
      shortcutsFinal: "← → Switch · Enter Select · R Replay · Esc Title",
    },
    placeholder: {
      badge: "Next Up in Valencia",
      description: "This Valencia episode is coming soon. Open the Chapter Map to replay completed chapters or explore the full journey.",
      conceptsHeading: "Antigravity CLI Moves",
      deployLabel: "Live Deploy Target",
      openMap: "Chapter Map (C)",
      backToTitle: "Back to Title (Esc)",
      shortcuts: "Enter Chapter Map · C Map · L Language · Esc Title",
    },
  },
  es: {
    appName: "Huellas",
    folderName: "huellas",
    soundOn: "Activar sonido (M)",
    soundOff: "Silenciar sonido (M)",
    switchLangLabel: "Cambiar idioma (L)",
    audioPendingHint: "El audio cambiará en la siguiente pausa",
    restartLabel: "Reiniciar desde cero",
    restartConfirmTitle: "¿Reiniciar la historia desde el principio?",
    restartConfirmYes: "Reiniciar",
    restartConfirmCancel: "Cancelar",
    playAs: (name) => `Jugar como ${name}`,
    titleShortcuts: "← → Elegir · Enter Jugar · L Idioma · M Sonido",
    skipToLaptop: "Saltar al portátil (S) ▸▸",
    skipShort: "Saltar ▸▸",
    resume: {
      body: "Haz clic o pulsa cualquier tecla para continuar tu partida.",
      cta: "Continuar ⏎",
      bodyTouch: "Toca para continuar tu partida.",
      ctaTouch: "Toca para continuar",
    },
    chapterCard: {
      kicker: "Capítulo 1",
      title: "Huellas",
      sub: "Un paseo nocturno. Una perrita perdida. Un comando.",
    },
    chapterStart: {
      label: "Empezar",
      keycap: "⏎ Enter",
    },
    paseoCaption: "Valencia · Ciudad de las Artes y las Ciencias · 22:47",
    homeCaption: (heroName) => `Casa de ${heroName} · Ruzafa · 23:30`,
    hotspots: {
      paw: "Mirar su patita",
      tag: "Buscar una chapa",
    },
    hints: {
      folder: "Escribe agy y pulsa Enter",
      trust: "Pulsa Enter para confiar en esta carpeta",
      plan: "Pulsa Shift + Tab hasta que cambie a modo plan",
      prompt: "Pulsa Tab para usar la sugerencia (o escribe tu idea) y luego Enter",
      review: "Pulsa Enter para aprobar, o ↓ + Enter para Seguir planificando",
      refine: "Pulsa Tab para añadir una mejora (o escribe la tuya) y luego Enter",
      approve: "¡Plan actualizado! Pulsa Enter para aprobar y construir",
    },
    terminal: {
      lastLogin: "Último acceso: Jue 26 Nov 22:58:07 en ttys003",
      cmdNotFound: (cmd) => `zsh: comando no encontrado: ${cmd}`,
      cliVersion: "Antigravity CLI 1.5.18",
      cliModelLine: "Gemini 4 Neon (Alto)",
      trustQuestion: "¿Confías en el contenido de este proyecto?",
      trustDesc: "Antigravity CLI necesita permiso para leer, editar y ejecutar archivos aquí.",
      trustYes: "Sí, confío en esta carpeta",
      trustNo: "No, salir",
      trustDeclined: "Agy solo puede ayudar en una carpeta de confianza. Elige Sí para seguir.",
      navConfirm: "↑/↓ Navegar · ⏎ Enter Confirmar",
      trustedOk: "✓ Carpeta ~/huellas de confianza",
      thinking: (sec) => `Pensando… ${sec}s`,
      planTitle: (refined) =>
        refined
          ? "Plan v2 (Mejorado) · Huellas, un hogar para los perros perdidos de Valencia"
          : "Plan · Huellas, un hogar para los perros perdidos de Valencia",
      planSteps: (refined) => [
        { step: "Crear la estructura de la app web", file: "app/layout.tsx" },
        { step: "Fichas de perros: foto, nombre, historia y lugar", file: "components/DogCard.tsx" },
        { step: 'Un formulario de "Adóptame" para cada perro', file: "app/adopt/page.tsx" },
        { step: "Añadir a la primera perrita: Mia", file: "data/dogs.ts" },
        ...(refined
          ? [
              { step: "Añadir insignia veterinaria y mapa de alertas en Valencia", file: "components/ValenciaMap.tsx" },
            ]
          : []),
      ],
      nothingChanged: "Todavía no se ha modificado ningún archivo.",
      approveBuild: "Aprobar y construir",
      keepPlanning: "Seguir planificando",
      keepPlanningLockedWarn: "¡Este plan ya está listo! Elige Aprobar y construir para que Mia tenga su página esta noche.",
      validating: "Comprobando idea…",
      autoTypingHint: "¡Pulsa Enter para enviar!",
      refinePromptLabel: "¿Qué te gustaría añadir o ajustar en el plan?",
      refineSuggestion: "Añade una insignia de revisión veterinaria para Mia y un mapa de alertas en Valencia.",
      stepsProgress: (done, total) => `${done}/${total} pasos`,
      doneLine: (total) =>
        `✓ ${total}/${total} pasos · ${total} archivos creados · vista previa local en http://localhost:3000/huellas`,
      shiftTabHint: "Shift+Tab para cambiar modo",
      pressTabHint: "Tab para autocompletar",
      pressEnterHint: "Enter para confirmar",
      suggestion: "Crea una app web para que la gente de Valencia adopte perritos perdidos como Mia. Llámala Huellas.",
      keyYes: "⏎ Enter",
      keyTab: "⇥ Tab",
      keySend: "⏎ Enter",
      keyApprove: "⏎ Aprobar",
      keyRefine: "↓ Seguir planificando",
      ariaInput: "Entrada de terminal",
    },
    preview: {
      url: "localhost:3000/huellas",
      adopt: "Adoptar",
      foster: "Acoger",
      about: "Acerca de",
      headline: "Cada perro perdido en Valencia merece un camino a casa.",
      foundTonight: "Encontrada esta noche",
      vetChecked: "Revisión vet.",
      location: "Ciudad de las Artes y las Ciencias",
      mapPill: "Mapa de alertas Valencia · Activo",
      desc: "Bichón maltés blanca y esponjosa, patita vendada y un corazón enorme. Busca su hogar definitivo.",
      adoptBtn: "Adoptar a Mia",
      photoAlt: "Mia, una pequeña bichón maltés blanca y esponjosa",
    },
    complete: {
      kicker: "Capítulo 1 completado",
      title: "Primer prototipo listo",
      sub: "Mia ya tiene su primera página local en localhost:3000/huellas — listo para seguir construyendo con Antigravity CLI.",
      learned: [
        { id: "agy", keys: "agy", what: "Iniciar la consola de Antigravity: ejecuta agy en una terminal." },
        { id: "plan", keys: "Shift + Tab", what: "Modo Plan: revisa o pule el plano antes de tocar un solo archivo." },
        { id: "prompt", keys: "Palabras claras", what: "Describe lo que quieres, ajusta el plan si hace falta y pulsa Enter para construir." },
      ],
      learnedTouch: [
        { id: "agy", keys: "agy", what: "Iniciar la consola de Antigravity: ejecuta agy en una terminal." },
        { id: "plan", keys: "Toca el modo", what: "Modo Plan: revisa o pule el plano antes de tocar un solo archivo." },
        { id: "prompt", keys: "Palabras claras", what: "Describe lo que quieres, ajusta el plan si hace falta y toca Enter para construir." },
      ],
      nextUp: "Siguiente: Capítulo 2. Elige el cerebro de Agy con /model.",
      playAgain: "Jugar de nuevo (R)",
      backToTitle: "Volver al título (Esc)",
      shortcuts: "← → Cambiar · Enter Elegir · R Repetir · Esc Título",
    },
    hud: {
      chapters: "Capítulos",
      chaptersTitle: "Mapa de capítulos (C)",
      chapterShort: (id) => `Cap ${id}`,
      progressCount: (done, total) => `${done}/${total}`,
    },
    chapterMap: {
      kicker: "Valencia · Viaje de 10 capítulos",
      title: "Mapa de capítulos",
      subtitle: "Domina Antigravity CLI paso a paso construyendo Huellas para los perros de Valencia.",
      close: "Cerrar (Esc)",
      unlockAll: "Desbloquear todo",
      unlockAllActive: "Todo desbloqueado",
      unlockAllShort: "Desbloquear",
      unlockAllActiveShort: "Desbloqueado",
      unlockHint: "Completa el capítulo anterior o pulsa U para desbloquear todos los capítulos en modo demo.",
      unlockHintTouch: "Completa el capítulo anterior o toca Desbloquear todo para abrir todos los capítulos en modo demo.",
      locked: "Bloqueado",
      unlocked: "Disponible",
      current: "Jugando",
      completed: "Completado",
      comingSoon: "Avance",
      chapterPrefix: (id) => `Capítulo ${id}`,
      countLabel: (done, total) => `${done} / ${total} completados`,
      shortcuts: "← → ↑ ↓ Navegar · Enter Jugar · U Desbloquear todo · L Idioma · Esc Cerrar",
    },
    chapterComplete: {
      chapterKicker: (id) => `Capítulo ${id} completado`,
      nextChapter: "Siguiente capítulo",
      nextChapterShort: "Siguiente",
      graduationCta: "Graduación y Mapa",
      graduationCtaShort: "Graduación",
      chapterMap: "Mapa de capítulos (C)",
      playAgain: "Repetir (R)",
      backToTitle: "Volver al título (Esc)",
      shortcuts: "← → Cambiar · Enter Elegir · C Mapa · R Repetir · Esc Título",
      shortcutsFinal: "← → Cambiar · Enter Elegir · R Repetir · Esc Título",
    },
    placeholder: {
      badge: "Próximamente en Valencia",
      description: "Este episodio de Valencia llegará muy pronto. Abre el Mapa de capítulos para repetir capítulos o explorar el recorrido.",
      conceptsHeading: "Movimientos de Antigravity CLI",
      deployLabel: "Despliegue en vivo",
      openMap: "Mapa de capítulos (C)",
      backToTitle: "Volver al título (Esc)",
      shortcuts: "Enter Mapa · C Capítulos · L Idioma · Esc Título",
    },
  },
};
