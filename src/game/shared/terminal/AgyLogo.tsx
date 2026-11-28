"use client";

import { useRef, type ReactNode } from "react";
import type { Lang } from "../../engine/i18n";

const AGY_LOGO_PIXELS: [number, number, string][] = [
  [5, 0, "#f97316"], [6, 0, "#fb923c"],
  [4, 1, "#eab308"], [5, 1, "#f59e0b"], [6, 1, "#fb923c"], [7, 1, "#f97316"],
  [3, 2, "#a3e635"], [4, 2, "#d9b830"], [5, 2, "#f59e0b"], [6, 2, "#f97316"], [7, 2, "#f43f5e"], [8, 2, "#ef4444"],
  [3, 3, "#84cc16"], [4, 3, "#a3e635"], [5, 3, "#eab308"], [6, 3, "#f97316"], [7, 3, "#ef4444"], [8, 3, "#e11d48"],
  [2, 4, "#4ade80"], [3, 4, "#84cc16"], [4, 4, "#67c587"], [5, 4, "#5ea2d8"], [6, 4, "#8b72d6"], [7, 4, "#a855f7"], [8, 4, "#c04c9c"], [9, 4, "#b84a8e"],
  [2, 5, "#4ade80"], [3, 5, "#47c4a5"], [4, 5, "#3b9de6"], [7, 5, "#5d7ce6"], [8, 5, "#8b64d6"], [9, 5, "#8b5cf6"],
  [2, 6, "#34d399"], [3, 6, "#38bdf8"], [8, 6, "#6366f1"], [9, 6, "#5b7cfa"],
  [1, 7, "#6ee7b7"], [2, 7, "#38bdf8"], [3, 7, "#3b82f6"], [8, 7, "#4f7bf8"], [9, 7, "#3b82f6"], [10, 7, "#6366f1"],
  [1, 8, "#38bdf8"], [2, 8, "#3b82f6"], [9, 8, "#3b82f6"], [10, 8, "#4f7bf8"],
  [0, 9, "#60a5fa"], [1, 9, "#38bdf8"], [10, 9, "#3b82f6"], [11, 9, "#4f7bf8"],
];

export function AgyCliLogo({ compact = false }: { compact?: boolean }) {
  return (
    <svg
      className={`agy-cli-logo ${compact ? "iterm-logo-compact" : ""}`}
      viewBox="0 0 12 10"
      width={compact ? 42 : 60}
      height={compact ? 35 : 50}
      shapeRendering="crispEdges"
      aria-hidden
    >
      {AGY_LOGO_PIXELS.map(([x, y, fill], i) => (
        <rect key={i} x={x} y={y} width={1} height={1} fill={fill} />
      ))}
    </svg>
  );
}

const HINT_KEY_GLYPHS: Record<string, string> = {
  "Shift+Tab": "⇧⇥",
  Shift: "⇧",
  Tab: "⇥",
  Enter: "⏎",
  Space: "␣",
  Espacio: "␣",
  Esc: "⎋",
  "Double-tap": "👆👆",
  "double-tap": "👆👆",
  "Doble toque": "👆👆",
  "doble toque": "👆👆",
};

/**
 * Renders inline glowing command pills (`/model`, `/effort`, `agy --sandbox`, `agy -p`, `--sandbox`, `AGENTS.md`, `agy`),
 * mode badges (`plan`, `auto`, `default`, `accept-edits`), and keyboard/touch keycaps inside `.term-hint`.
 */
/** Punctuation that stays on a chip's line: closing after it ("Enter,"), opening before it ("(/btw"). */
const HINT_CLOSING_PUNCT = /^[.,;:!?…)\]»”’"'%]+/u;
const HINT_OPENING_PUNCT = /[(\[¿¡«“‘"']+$/u;

export function RichHint({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  const regex =
    /(?<![\p{L}\p{N}\/._-])(\/(?:model|effort|grill-me|learn|plan|mcp|skills|btw|compact|diff|goal|schedule|swarm|usage))(?![\p{L}\p{N}_-]|(?:\.[\p{L}\p{N}]))|(?<![\p{L}\p{N}-])(Double-tap|double-tap|Doble toque|doble toque|agy[ \t]+--sandbox|agy[ \t]+-p|--sandbox|accept-edits)(?![\p{L}\p{N}-])|(?<![\p{L}\p{N}_.-])(AGENTS\.md|GEMINI\.md|SKILL\.md|hooks\.json|mcp_config\.json)(?![\p{L}\p{N}_-]|(?:\.[\p{L}\p{N}]))|(?<![\p{L}\p{N}])(Shift\+Tab|Shift|Tab|Enter|Space|Espacio|Esc|agy|plan)(?![\p{L}\p{N}])|↑\/↓|←\/→|↓|↑|←|→/gu;
  let last = 0;
  let match: RegExpExecArray | null;
  let k = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) {
      parts.push(text.slice(last, match.index));
    }
    const token = match[0];
    if (token === "plan" || token === "accept-edits") {
      parts.push(
        <span key={k++} className="hint-mode">
          {token}
        </span>,
      );
    } else if (HINT_KEY_GLYPHS[token]) {
      parts.push(
        <kbd key={k++} className="hint-key">
          <span aria-hidden>{HINT_KEY_GLYPHS[token]}</span>
          {token}
        </kbd>,
      );
    } else if (/^[↑↓←→/]+$/.test(token)) {
      parts.push(
        <kbd key={k++} className="hint-key">
          {token}
        </kbd>,
      );
    } else {
      parts.push(
        <code key={k++} className="hint-cmd">
          {token}
        </code>,
      );
    }
    last = match.index + token.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{glueHintChips(parts)}</>;
}

/**
 * Joins each chip / keycap with the punctuation touching it, in one no-wrap span, so the hint
 * never wraps between them (", haz" alone at the start of a line). A chip is an atomic inline
 * that browsers may break after.
 */
function glueHintChips(parts: ReactNode[]): ReactNode[] {
  const out: ReactNode[] = [];
  const rest = [...parts];
  for (let i = 0; i < rest.length; i += 1) {
    const part = rest[i];
    if (typeof part === "string") {
      if (part) out.push(part);
      continue;
    }
    const group: ReactNode[] = [];
    const prev = out[out.length - 1];
    const opening = typeof prev === "string" ? HINT_OPENING_PUNCT.exec(prev) : null;
    if (typeof prev === "string" && opening) {
      out.pop();
      const head = prev.slice(0, prev.length - opening[0].length);
      if (head) out.push(head);
      group.push(opening[0]);
    }
    group.push(part);
    const next = rest[i + 1];
    const closing = typeof next === "string" ? HINT_CLOSING_PUNCT.exec(next) : null;
    if (typeof next === "string" && closing) {
      group.push(closing[0]);
      rest[i + 1] = next.slice(closing[0].length);
    }
    out.push(
      group.length > 1 ? (
        <span key={`glue-${i}`} className="hint-glue">
          {group}
        </span>
      ) : (
        part
      ),
    );
  }
  return out;
}

export function Typed({
  text,
  ghost,
  showTabBadge = false,
  showEnterBadge = false,
  isMobile = false,
  lang = "en",
  onBadgeTap,
}: {
  text: string;
  ghost: string;
  showTabBadge?: boolean;
  showEnterBadge?: boolean;
  isMobile?: boolean;
  lang?: Lang;
  onBadgeTap?: () => void;
}) {
  const lastTabFillAtRef = useRef(0);
  // Touch: the 👆👆 alone marks where to double-tap; the hint row under the terminal says it in words.
  const tabLabel = isMobile ? "👆👆" : "⇥ Tab";
  const tabName = isMobile ? (lang === "es" ? "Doble toque para rellenar" : "Double-tap to fill") : undefined;
  return (
    <span className="typed">
      {text}
      <span className="cursor" />
      {ghost && <span className="ghost">{ghost.slice(text.length)}</span>}
      {showTabBadge && (
        <button
          type="button"
          className="inline-tab-badge"
          tabIndex={-1}
          aria-label={tabName}
          title={tabName}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            lastTabFillAtRef.current = performance.now();
            onBadgeTap?.();
          }}
        >
          {tabLabel}
        </button>
      )}
      {showEnterBadge && (
        <button
          type="button"
          className="inline-tab-badge enter-badge"
          tabIndex={-1}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            // Absorb the 2nd tap if the user double-tapped the "Double-tap" badge itself
            if (performance.now() - lastTabFillAtRef.current < 450) return;
            onBadgeTap?.();
          }}
        >
          ⏎ Enter
        </button>
      )}
    </span>
  );
}

export function Key({
  children,
  glow = false,
  disabled = false,
  pending = false,
  onPress,
}: {
  children: ReactNode;
  glow?: boolean;
  disabled?: boolean;
  /** Still pressable (it nudges the player), but drawn as not-ready-yet. */
  pending?: boolean;
  onPress(): void;
}) {
  return (
    <button
      type="button"
      className={`keycap ${glow ? "glow" : ""} ${pending ? "pending" : ""}`}
      aria-disabled={pending || undefined}
      tabIndex={-1}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        event.stopPropagation();
        if (!disabled) onPress();
      }}
    >
      {children}
    </button>
  );
}
