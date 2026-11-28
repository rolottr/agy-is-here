"use client";

import { Component, type ReactNode } from "react";
import type { Lang } from "../engine/i18n";

const RELOAD_GUARD_KEY = "agy-chunk-reload-at";
const RELOAD_COOLDOWN_MS = 30_000;

function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const text = `${error.name} ${error.message}`;
  return /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(
    text,
  );
}

interface ChapterErrorBoundaryProps {
  resetKey: string;
  lang: Lang;
  onExitToTitle: () => void;
  children: ReactNode;
}

interface ChapterErrorBoundaryState {
  hasError: boolean;
}

export class ChapterErrorBoundary extends Component<ChapterErrorBoundaryProps, ChapterErrorBoundaryState> {
  state: ChapterErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ChapterErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    if (!isChunkLoadError(error) || typeof window === "undefined") return;
    try {
      const last = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) ?? "0");
      const now = Date.now();
      if (!Number.isFinite(last) || now - last > RELOAD_COOLDOWN_MS) {
        window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
        window.location.reload();
      }
    } catch {
      // Ignore storage failures in private browsing modes.
    }
  }

  componentDidUpdate(prevProps: ChapterErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    const isEs = this.props.lang === "es";
    return (
      <div className="resume-gate" role="alert">
        <div className="resume-card">
          <span className="kicker">{isEs ? "ERROR DE CARGA" : "LOAD ERROR"}</span>
          <h2>{isEs ? "No se pudo cargar el capítulo" : "Could not load this chapter"}</h2>
          <p>
            {isEs
              ? "Puede que haya una nueva versión disponible o un corte de red. Recarga para continuar donde lo dejaste."
              : "A new version may have deployed or the connection dropped. Reload to continue right where you left off."}
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            <button type="button" onClick={() => window.location.reload()}>
              {isEs ? "Recargar" : "Reload"}
            </button>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false });
                this.props.onExitToTitle();
              }}
            >
              {isEs ? "Volver al inicio" : "Back to Title"}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
