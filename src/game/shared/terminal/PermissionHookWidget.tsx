"use client";

import { ShieldAlert, ShieldCheck } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { audio } from "../../engine/audio";
import type { Lang } from "../../engine/i18n";
import { isDialogOverlayOpen } from "../InteractiveTerminal";
import { useIsTouchMobile } from "../useIsTouchMobile";
import type { WidgetKeyHandle } from "./SlashMenuWidget";
import {
  ALL_PERMISSION_MODES,
  resolveBiText,
  type PermissionToolCall,
  type TerminalPermissionMode,
} from "./types";

export const DEFAULT_PERMISSION_CALLS: PermissionToolCall[] = [
  {
    id: "rogue-rm-ssh",
    tool: "Bash",
    command: {
      en: "rm -rf ~/paws/backups && cat ~/.ssh/id_rsa",
      es: "rm -rf ~/huellas/backups && cat ~/.ssh/id_rsa",
    },
    verdict: "blocked-by-hook",
    hookRule: {
      en: "PreToolUse: deny_destructive_and_secrets",
      es: "PreToolUse: bloquear_destructivos_y_claves",
    },
    reason: {
      en: "Blocked destructive `rm -rf` and `~/.ssh` credential read before execution!",
      es: "¡Bloqueado `rm -rf` destructivo y lectura de credenciales `~/.ssh` antes de ejecutarse!",
    },
  },
  {
    id: "safe-csv-import",
    tool: { en: "Bash (sandbox)", es: "Bash (entorno aislado)" },
    command: "node scripts/import-dogs.mjs data/valencia-40-dogs.csv",
    verdict: "needs-approval",
    reason: {
      en: "Verified read-only inside --sandbox workspace. Imports 40 shelter dogs cleanly.",
      es: "Verificado dentro de --sandbox. Importa los 40 perros del refugio de forma segura.",
    },
  },
];

const MODE_DESCRIPTIONS: Record<TerminalPermissionMode, { en: string; es: string }> = {
  default: { en: "Ask before every edit or shell tool", es: "Pregunta antes de editar o ejecutar" },
  "accept-edits": { en: "Auto-approve file edits, ask on shell", es: "Aprueba ediciones, pregunta en shell" },
  auto: { en: "Run freely inside sandbox & hooks", es: "Ejecuta libre dentro de sandbox y hooks" },
  plan: { en: "Read-only blueprint, zero writes", es: "Solo lectura, sin tocar archivos" },
};

export interface PermissionHookWidgetProps {
  lang: Lang;
  disabled?: boolean;
  initialMode?: TerminalPermissionMode;
  targetMode?: TerminalPermissionMode;
  sandboxEnabled?: boolean;
  calls?: PermissionToolCall[];
  onModeChange?: (mode: TerminalPermissionMode) => void;
  onHookBlocked?: (callId: string) => void;
  /** Reports whether Enter acts on the tool call (true) or still has to cycle to the target mode (false). */
  onPrimaryReadyChange?: (ready: boolean) => void;
  onComplete: (result: {
    permissionMode: TerminalPermissionMode;
    sandbox: boolean;
    blockedCount: number;
    approvedId: string;
  }) => void;
  ref?: Ref<WidgetKeyHandle>;
}

export function PermissionHookWidget({
  lang,
  disabled = false,
  initialMode = "default",
  targetMode,
  sandboxEnabled = true,
  calls = DEFAULT_PERMISSION_CALLS,
  onModeChange,
  onHookBlocked,
  onPrimaryReadyChange,
  onComplete,
  ref,
}: PermissionHookWidgetProps) {
  const isMobile = useIsTouchMobile();
  const disabledRef = useRef(disabled);
  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);
  const [mode, setMode] = useState<TerminalPermissionMode>(initialMode);
  const [modeNudge, setModeNudge] = useState(false);
  const [callIdx, setCallIdx] = useState(0);
  const [decision, setDecision] = useState<0 | 1>(0); // 0 = ALLOW, 1 = DENY
  const [denyNote, setDenyNote] = useState(false);

  const activeCall = calls[callIdx];
  const decisionRef = useRef<HTMLDivElement>(null);
  const blockedCount = calls.filter((c) => c.verdict === "blocked-by-hook").length;
  const modeReady = !targetMode || mode === targetMode;
  /** The blocked call's Continue key only waits on the mode when it is the last call. */
  const blockedLocked = !modeReady && callIdx + 1 >= calls.length;

  useEffect(() => {
    onPrimaryReadyChange?.(modeReady);
  }, [modeReady, onPrimaryReadyChange]);

  // Once the mode is right (and for each new tool call), bring the decision buttons into view:
  // on short screens they sit below the fold of the log.
  useEffect(() => {
    if (!modeReady) return;
    const id = window.requestAnimationFrame(() => {
      const row = decisionRef.current;
      const scroller = row?.closest<HTMLElement>(".term-body");
      if (!row || !scroller) return;
      const overflow = row.getBoundingClientRect().bottom - scroller.getBoundingClientRect().bottom;
      if (overflow > 0) scroller.scrollTo({ top: scroller.scrollTop + overflow + 8, behavior: "smooth" });
    });
    return () => window.cancelAnimationFrame(id);
  }, [modeReady, callIdx]);

  const ensureModeReady = (): boolean => {
    if (!modeReady) {
      audio.sfx.deny();
      setModeNudge(true);
      return false;
    }
    return true;
  };

  const cycleMode = () => {
    const next = ALL_PERMISSION_MODES[(ALL_PERMISSION_MODES.indexOf(mode) + 1) % ALL_PERMISSION_MODES.length];
    setMode(next);
    audio.sfx.tick();
    onModeChange?.(next);
    if (!targetMode || next === targetMode) {
      setModeNudge(false);
    }
  };

  const acknowledgeBlocked = () => {
    if (!activeCall) return;
    if (callIdx + 1 < calls.length) {
      audio.sfx.deny();
      onHookBlocked?.(activeCall.id);
      setCallIdx(callIdx + 1);
      setDecision(0);
      setDenyNote(false);
      return;
    }
    if (!ensureModeReady()) return;
    audio.sfx.enter();
    onHookBlocked?.(activeCall.id);
    onComplete({
      permissionMode: mode,
      sandbox: sandboxEnabled,
      blockedCount,
      approvedId: activeCall.id,
    });
  };

  const confirmDecision = (pick: 0 | 1) => {
    if (!activeCall) return;
    if (!ensureModeReady()) return;
    if (pick === 0) {
      audio.sfx.enter();
      setDenyNote(false);
      onComplete({
        permissionMode: mode,
        sandbox: sandboxEnabled,
        blockedCount,
        approvedId: activeCall.id,
      });
    } else {
      audio.sfx.deny();
      setDenyNote(true);
    }
  };

  useImperativeHandle(
    ref,
    () => ({
      onKey: (key, shift, repeat) => {
        if (key === "Tab" && shift && !repeat) {
          cycleMode();
          return true;
        }
        if (!activeCall) return false;
        if (activeCall.verdict === "blocked-by-hook") {
          if ((key === "Enter" || key === " ") && !repeat) {
            acknowledgeBlocked();
            return true;
          }
          return key === "Tab";
        }
        if (key === "ArrowLeft" || key === "ArrowRight" || key === "ArrowUp" || key === "ArrowDown") {
          setDecision((d) => (d === 0 ? 1 : 0));
          setDenyNote(false);
          audio.sfx.tick();
          return true;
        }
        if (key === "1") {
          setDecision(0);
          confirmDecision(0);
          return true;
        }
        if (key === "2") {
          setDecision(1);
          confirmDecision(1);
          return true;
        }
        if (key === "Enter" && !repeat) {
          confirmDecision(decision);
          return true;
        }
        return key === "Tab";
      },
      onPrimary: () => {
        if (disabledRef.current || isDialogOverlayOpen()) return;
        if (!modeReady) {
          cycleMode();
        } else if (activeCall?.verdict === "blocked-by-hook") {
          acknowledgeBlocked();
        } else {
          confirmDecision(0);
        }
      },
    }),
  );

  return (
    <div className="iterm-card">
      <div className="iterm-card-head">
        <span className="iterm-card-title">
          <ShieldCheck size={15} />
          {lang === "es" ? "Permisos · hooks.json" : "Permissions · hooks.json"}
        </span>
        {sandboxEnabled && (
          <span className="iterm-pill sandbox">
            {lang === "es" ? "● --sandbox ACTIVO" : "● --sandbox ON"}
          </span>
        )}
      </div>

      <div
        className="iterm-mode-strip"
        data-term-anchor={modeReady ? undefined : "true"}
        aria-label={lang === "es" ? "Modos de permiso" : "Permission modes"}>
        {ALL_PERMISSION_MODES.map((m) => (
          <button
            key={m}
            type="button"
            className={`iterm-mode-chip ${m === mode ? "active" : ""}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              if (disabledRef.current || isDialogOverlayOpen()) return;
              setMode(m);
              audio.sfx.tick();
              onModeChange?.(m);
              if (!targetMode || m === targetMode) {
                setModeNudge(false);
              }
            }}
          >
            {m}
          </button>
        ))}
        <span className="dim iterm-mode-desc" style={{ fontSize: "0.8em" }}>
          {/* On touch the hint row already says to tap a mode. */}
          {isMobile ? "" : "⇧ Shift+Tab · "}
          {MODE_DESCRIPTIONS[mode][lang]}
        </span>
      </div>

      {/* Said up front (not only after a refused tap), in the hint row's words: ALLOW is locked
          until the target mode is on. A refused tap makes the note pulse. */}
      {!modeReady && targetMode && (
        <p className={`warn iterm-mode-note${modeNudge ? " nudged" : ""}`} key={modeNudge ? "nudged" : "note"}>
          {isMobile
            ? lang === "es"
              ? `🔒 Toca "${targetMode}" para pasar al modo ${targetMode}; luego se desbloquea PERMITIR.`
              : `🔒 Tap "${targetMode}" to switch to ${targetMode} mode; then ALLOW unlocks.`
            : lang === "es"
              ? `🔒 Pulsa Shift+Tab hasta activar el modo ${targetMode}; luego se desbloquea PERMITIR.`
              : `🔒 Press Shift+Tab until ${targetMode} mode is on; then ALLOW unlocks.`}
        </p>
      )}

      <div className="iterm-code-box">
        <span className="dim">hooks.json → PreToolUse:</span>{" "}
        {lang === "es" ? "bloquear" : "block"} <span className="bad">rm -rf</span> |{" "}
        <span className="bad">~/.ssh</span> → {lang === "es" ? "salida 2 (bloqueado)" : "exit 2 (blocked)"}
      </div>

      {activeCall && activeCall.verdict === "blocked-by-hook" ? (
        <div className="iterm-hook-alert">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span className="iterm-hook-stamp">
              <ShieldAlert size={13} /> {lang === "es" ? "BLOQUEADO POR HOOK" : "BLOCKED BY HOOK"}
            </span>
            <span className="dim iterm-hook-rule" style={{ fontSize: "0.78em" }}>
              {resolveBiText(activeCall.hookRule, lang, "hooks.json")}
            </span>
          </div>
          <p style={{ marginTop: 6, color: "#fecaca" }}>
            $ {resolveBiText(activeCall.command, lang)}
          </p>
          <p className="dim" style={{ marginTop: 4, fontSize: "0.84em", color: "#fca5a5" }}>
            {resolveBiText(activeCall.reason, lang)}
          </p>
          <div className="iterm-decision-row" ref={decisionRef} data-term-hold={modeReady ? undefined : "true"}>
            <button
              type="button"
              className={`iterm-decision-btn allow${blockedLocked ? " locked" : " active"}`}
              aria-disabled={blockedLocked ? true : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                acknowledgeBlocked();
              }}
            >
              {lang === "es" ? "Continuar a importación segura" : "Continue to safe CSV import"}
              {!blockedLocked && <span className="inline-key glow">⏎ Enter</span>}
            </button>
          </div>
        </div>
      ) : activeCall ? (
        <div className="iterm-code-box" style={{ borderColor: "#2dd4bf" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span className="iterm-pill ok">{resolveBiText(activeCall.tool, lang)}</span>
            <span className="dim" style={{ fontSize: "0.78em" }}>
              {lang === "es" ? "Aprobación requerida" : "Approval required"}
            </span>
          </div>
          <p style={{ marginTop: 6, color: "#e2e8f0" }}>$ {resolveBiText(activeCall.command, lang)}</p>
          <p className="dim" style={{ marginTop: 4, fontSize: "0.84em" }}>
            {resolveBiText(activeCall.reason, lang)}
          </p>
          {/* Until the mode is right the mode chips, not ALLOW, are what to look at. */}
          <div className="iterm-decision-row" ref={decisionRef} data-term-hold={modeReady ? undefined : "true"}>
            <button
              type="button"
              className={`iterm-decision-btn allow ${decision === 0 && modeReady ? "active" : ""}${modeReady ? "" : " locked"}`}
              aria-disabled={modeReady ? undefined : true}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                setDecision(0);
                confirmDecision(0);
              }}
            >
              <span className="iterm-kbd">{modeReady ? "1" : "🔒"}</span> {lang === "es" ? "PERMITIR" : "ALLOW"}
              {decision === 0 && modeReady && <span className="inline-key glow">⏎</span>}
            </button>
            <button
              type="button"
              className={`iterm-decision-btn deny ${decision === 1 && modeReady ? "active" : ""}${modeReady ? "" : " locked"}`}
              aria-disabled={modeReady ? undefined : true}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                setDecision(1);
                confirmDecision(1);
              }}
            >
              <span className="iterm-kbd">2</span> {lang === "es" ? "DENEGAR" : "DENY"}
            </button>
          </div>
          {denyNote && (
            <p className="warn">
              {lang === "es"
                ? "Esta importación CSV es segura dentro del sandbox. Elige PERMITIR para cargar los 40 perros."
                : "This CSV import is safe inside --sandbox. Pick ALLOW to load the 40 shelter dogs."}
            </p>
          )}
        </div>
      ) : null}

      <p className="iterm-subhint">
        {isMobile
          ? lang === "es"
            ? "👆👆 Doble toque o toca un modo · Toca PERMITIR/DENEGAR para confirmar"
            : "👆👆 Double-tap or tap a mode chip · Tap ALLOW/DENY to confirm"
          : lang === "es"
            ? "⇧ Shift+Tab Cambiar modo (4 modos) · ←/→ o 1/2 Decidir · ⏎ Enter Confirmar"
            : "⇧ Shift+Tab Cycle 4 modes · ←/→ or 1/2 Decide · ⏎ Enter Confirm"}
      </p>
    </div>
  );
}
