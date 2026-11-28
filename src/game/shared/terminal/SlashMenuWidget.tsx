"use client";

import { Terminal as TerminalIcon } from "lucide-react";
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { audio } from "../../engine/audio";
import type { Lang } from "../../engine/i18n";
import { useIsTouchMobile } from "../useIsTouchMobile";
import { SLASH_COMMANDS, type SlashCommandItem, type SlashCommandName } from "./types";

export interface WidgetKeyHandle {
  onKey(key: string, shift: boolean, repeat: boolean): boolean;
  onPrimary?(): void;
}

export interface SlashMenuWidgetProps {
  lang: Lang;
  query: string;
  onQueryChange: (next: string) => void;
  targetCommand?: SlashCommandName;
  commands?: SlashCommandItem[];
  onActiveOptionChange?: (optionId: string | undefined) => void;
  onSelect: (command: SlashCommandName) => void;
  ref?: Ref<WidgetKeyHandle>;
}

export function SlashMenuWidget({
  lang,
  query,
  onQueryChange,
  targetCommand,
  commands = SLASH_COMMANDS,
  onActiveOptionChange,
  onSelect,
  ref,
}: SlashMenuWidgetProps) {
  const isMobile = useIsTouchMobile();
  const [cursor, setCursor] = useState(0);
  const [nudgeItem, setNudgeItem] = useState<SlashCommandItem | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const normalized = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!normalized || normalized === "/") return commands;
    const stripped = normalized.startsWith("/") ? normalized.slice(1) : normalized;
    return commands.filter(
      (item) =>
        item.command.toLowerCase().includes(stripped) ||
        item.desc[lang].toLowerCase().includes(stripped) ||
        item.category[lang].toLowerCase().includes(stripped),
    );
  }, [commands, normalized, lang]);

  const safeCursor = filtered.length > 0 ? Math.min(cursor, filtered.length - 1) : 0;
  const activeOptionId = filtered[safeCursor]
    ? `iterm-slash-opt-${filtered[safeCursor].command.slice(1)}`
    : undefined;

  useEffect(() => {
    onActiveOptionChange?.(activeOptionId);
  }, [activeOptionId, onActiveOptionChange]);

  // Follows the cursor as the player moves it or filters the list. Not on the first render: then
  // the terminal brings the command to pick into view, and pulling the cursor's row (often the
  // first one) back into a short log would hide that command again.
  const shownCursor = useRef({ cursor: safeCursor, count: filtered.length });
  useEffect(() => {
    const shown = shownCursor.current;
    if (shown.cursor === safeCursor && shown.count === filtered.length) return;
    shownCursor.current = { cursor: safeCursor, count: filtered.length };
    const activeEl = listRef.current?.querySelector<HTMLElement>(".iterm-slash-row.active");
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [safeCursor, filtered.length]);

  const commitItem = (item: SlashCommandItem | undefined) => {
    if (!item) {
      audio.sfx.deny();
      return;
    }
    if (targetCommand && item.command !== targetCommand) {
      audio.sfx.deny();
      setNudgeItem(item);
      return;
    }
    audio.sfx.enter();
    setNudgeItem(null);
    onQueryChange(item.command);
    onSelect(item.command);
  };

  useImperativeHandle(
    ref,
    () => ({
      onKey: (key, _shift, repeat) => {
        if (key === "ArrowDown") {
          if (filtered.length === 0) return true;
          setCursor((c) => (c + 1) % filtered.length);
          setNudgeItem(null);
          audio.sfx.tick();
          return true;
        }
        if (key === "ArrowUp") {
          if (filtered.length === 0) return true;
          setCursor((c) => (c - 1 + filtered.length) % filtered.length);
          setNudgeItem(null);
          audio.sfx.tick();
          return true;
        }
        if (key === "Tab" && !repeat) {
          const preferred =
            filtered.find((it) => it.command === targetCommand && (!normalized || normalized === "/")) ??
            filtered[safeCursor];
          if (preferred) {
            onQueryChange(preferred.command);
            const idx = filtered.indexOf(preferred);
            if (idx >= 0) setCursor(idx);
            setNudgeItem(null);
            audio.sfx.pop();
          }
          return true;
        }
        if (key === "Enter" && !repeat) {
          const exact = commands.find((c) => c.command.toLowerCase() === normalized);
          commitItem(exact ?? filtered[safeCursor]);
          return true;
        }
        if (key === "Escape") {
          onQueryChange("/");
          setCursor(0);
          setNudgeItem(null);
          audio.sfx.tick();
          return true;
        }
        if (/^[1-9]$/.test(key) && (!normalized || normalized === "/")) {
          const idx = Number(key) - 1;
          if (idx < filtered.length) {
            setCursor(idx);
            commitItem(filtered[idx]);
            return true;
          }
        }
        return false;
      },
      onPrimary: () => {
        const preferred =
          (targetCommand ? commands.find((c) => c.command === targetCommand) : undefined) ?? filtered[safeCursor];
        commitItem(preferred);
      },
    }),
  );

  return (
    <div className="iterm-card iterm-slash-card" role="listbox" aria-label={lang === "es" ? "Comandos slash" : "Slash commands"}>
      <div className="iterm-card-head">
        <span className="iterm-card-title">
          <TerminalIcon size={15} />
          {lang === "es" ? "Comandos Slash (/)" : "Slash Commands (/)"}
        </span>
        <span className="iterm-pill">
          {filtered.length}/{commands.length}
        </span>
      </div>

      <div className="iterm-slash-list" ref={listRef}>
        {filtered.length === 0 ? (
          <p className="dim">
            {isMobile
              ? lang === "es"
                ? "Sin coincidencias. Borra el filtro para ver todos los comandos."
                : "No matches. Clear the filter to show all slash commands."
              : lang === "es"
                ? "Sin coincidencias. Pulsa Esc para ver todos los comandos."
                : "No matches. Press Esc to show all slash commands."}
          </p>
        ) : (
          filtered.map((item, i) => {
            const active = i === safeCursor;
            const isTarget = targetCommand === item.command;
            return (
              <button
                key={item.command}
                id={`iterm-slash-opt-${item.command.slice(1)}`}
                type="button"
                role="option"
                aria-selected={active}
                data-term-anchor={(targetCommand ? isTarget : active) ? "true" : undefined}
                className={`iterm-slash-row ${active ? "active" : ""} ${isTarget ? "target" : ""}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  setCursor(i);
                  commitItem(item);
                }}
              >
                <span className="iterm-kbd">{i < 9 ? i + 1 : "·"}</span>
                <span className="iterm-slash-cmd">
                  {item.command}
                  {item.args ? <span className="dim"> {item.args}</span> : null}
                </span>
                <span className="iterm-slash-desc">{item.desc[lang]}</span>
                <span className="iterm-slash-cat">{item.category[lang]}</span>
              </button>
            );
          })
        )}
      </div>

      {nudgeItem && targetCommand && (
        <p className="warn">
          {lang === "es"
            ? `${nudgeItem.command}: ${nudgeItem.desc.es}. Para este paso, elige ${targetCommand}.`
            : `${nudgeItem.command}: ${nudgeItem.desc.en}. For this step, pick ${targetCommand}.`}
        </p>
      )}
      <p className="iterm-subhint">
        {isMobile
          ? lang === "es"
            ? "Toca un comando abajo · o haz 👆👆 doble toque en la barra para rellenar"
            : "Tap a command below · or 👆👆 double-tap the input bar to fill"
          : lang === "es"
            ? "Escribe para filtrar · ↑/↓ Mover · ⇥ Tab Autocompletar · ⏎ Enter Ejecutar · Esc Limpiar"
            : "Type to filter · ↑/↓ Move · ⇥ Tab Complete · ⏎ Enter Run · Esc Clear"}
      </p>
    </div>
  );
}
