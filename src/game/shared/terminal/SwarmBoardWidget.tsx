"use client";

import { Network } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type Ref } from "react";
import { audio } from "../../engine/audio";
import type { Lang } from "../../engine/i18n";
import { useIsTouchMobile } from "../useIsTouchMobile";
import type { WidgetKeyHandle } from "./SlashMenuWidget";
import { resolveBiText, type BiText, type SwarmMember, type SwarmPost } from "./types";

export const DEFAULT_SWARM_MEMBERS: SwarmMember[] = [
  { handle: "@coordinator", role: { en: "Lead", es: "Coord." }, model: "Orchestrator", accent: "#38bdf8" },
  { handle: "@architect", role: { en: "Map Spec", es: "Mapa" }, model: "Neon", accent: "#22d3ee" },
  { handle: "@builder", role: { en: "Donations", es: "Donaciones" }, model: "Hydrogen", accent: "#fb923c" },
  { handle: "@i18n", role: { en: "EN/ES/VAL", es: "EN/ES/VAL" }, model: "Neon", accent: "#34d399" },
  { handle: "@auditor", role: { en: "Security", es: "Seguridad" }, model: "Gemini 4 Carbon", accent: "#c084fc" },
  { handle: "@verifier", role: { en: "QA Gate", es: "Verificación" }, model: "Neon", accent: "#f43f5e" },
];

export const DEFAULT_SWARM_POSTS: SwarmPost[] = [
  {
    seq: 1,
    from: "@coordinator",
    to: "@all",
    kind: "assign",
    text: {
      en: "Sharding launch features: @architect Valencia Map, @builder Donations, @i18n EN/ES/Valencian, @auditor security pass.",
      es: "Reparto en paralelo: @architect Mapa Valencia, @builder Donaciones, @i18n EN/ES/Valenciano, @auditor auditoría de seguridad.",
    },
  },
  {
    seq: 2,
    from: "@architect",
    to: "@builder",
    kind: "update",
    text: {
      en: "Interactive Ruzafa/Turia rescue map pins landed with keyboard arrow focus.",
      es: "Marcadores interactivos de Ruzafa/Turia listos con navegación por flechas.",
    },
  },
  {
    seq: 3,
    from: "@i18n",
    to: "@coordinator",
    kind: "update",
    text: {
      en: "Added Valencian toggle alongside EN & ES (`Benvinguts a Huellas`).",
      es: "Añadido selector de valenciano junto a EN y ES (`Benvinguts a Huellas`).",
    },
  },
  {
    seq: 4,
    from: "@auditor",
    to: "@builder",
    kind: "update",
    text: {
      en: "Gemini 4 Carbon check: donation webhook signature verified; zero secrets exposed.",
      es: "Revisión Gemini 4 Carbon: firma del webhook de donaciones verificada; cero secretos expuestos.",
    },
  },
  {
    seq: 5,
    from: "@verifier",
    to: "@builder",
    kind: "bug",
    text: {
      en: "[BUG CAUGHT] Donation modal loses keyboard Escape trap on 375px mobile & missing `val.donateCta` key!",
      es: "[ERROR DETECTADO] El modal de donación pierde el cierre con Escape en móvil 375px y falta la clave `val.donateCta`.",
    },
  },
  {
    seq: 6,
    from: "@builder",
    to: "@verifier",
    kind: "fix",
    text: {
      en: "Fixed Escape focus trap + @i18n added `val.donateCta`. Ready for re-check!",
      es: "Corregido el foco con Escape y @i18n añadió `val.donateCta`. ¡Listo para revisar de nuevo!",
    },
  },
  {
    seq: 7,
    from: "@verifier",
    to: "@coordinator",
    kind: "done",
    text: {
      en: "[PASS] 0 bugs remaining. Map, Donations & EN/ES/VAL verified cleanly.",
      es: "[APROBADO] 0 errores pendientes. Mapa, Donaciones y EN/ES/VAL verificados.",
    },
  },
];

export interface SwarmBoardWidgetProps {
  lang: Lang;
  swarmTitle?: BiText;
  members?: SwarmMember[];
  posts?: SwarmPost[];
  disabled?: boolean;
  onBugCaught?: () => void;
  onComplete: (result: { agentsCount: number; bugCaughtAndFixed: boolean }) => void;
  ref?: Ref<WidgetKeyHandle>;
}

export function SwarmBoardWidget({
  lang,
  swarmTitle,
  members = DEFAULT_SWARM_MEMBERS,
  posts = DEFAULT_SWARM_POSTS,
  disabled = false,
  onBugCaught,
  onComplete,
  ref,
}: SwarmBoardWidgetProps) {
  const isMobile = useIsTouchMobile();
  const [visibleCount, setVisibleCount] = useState(0);
  const [playing, setPlaying] = useState(false);
  const feedRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);
  const disabledRef = useRef(disabled);
  const onBugCaughtRef = useRef(onBugCaught);

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  useEffect(() => {
    onBugCaughtRef.current = onBugCaught;
  }, [onBugCaught]);

  const finished = visibleCount >= posts.length;

  useEffect(() => {
    feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight, behavior: "smooth" });
  }, [visibleCount]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, []);

  const revealStep = (nextCount: number) => {
    const post = posts[nextCount - 1];
    if (post?.kind === "bug") {
      audio.sfx.deny();
      onBugCaughtRef.current?.();
    } else if (post?.kind === "done") {
      audio.sfx.chime();
    } else {
      audio.sfx.pop();
    }
    setVisibleCount(nextCount);
  };

  const startAutoPlay = () => {
    if (playing) return;
    if (finished) {
      audio.sfx.enter();
      onComplete({ agentsCount: members.length, bugCaughtAndFixed: true });
      return;
    }
    setPlaying(true);
    let idx = visibleCount;
    const tick = () => {
      if (disabledRef.current) return;
      idx += 1;
      revealStep(idx);
      if (idx >= posts.length) {
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setPlaying(false);
      }
    };
    tick();
    if (idx < posts.length) {
      timerRef.current = window.setInterval(tick, 680);
    }
  };

  const stepOne = () => {
    if (finished) return;
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
      setPlaying(false);
    }
    revealStep(visibleCount + 1);
  };

  useImperativeHandle(
    ref,
    () => ({
      onKey: (key, _shift, repeat) => {
        if (key === "ArrowDown" || key === "ArrowUp") {
          feedRef.current?.scrollBy({ top: key === "ArrowDown" ? 48 : -48, behavior: "smooth" });
          return true;
        }
        if (key === " " && !repeat) {
          if (finished) startAutoPlay();
          else stepOne();
          return true;
        }
        if (key === "Enter" && !repeat) {
          startAutoPlay();
          return true;
        }
        return false;
      },
      onPrimary: startAutoPlay,
    }),
  );

  const activeSender = visibleCount > 0 ? posts[visibleCount - 1]?.from : null;

  return (
    <div className="iterm-card">
      <div className="iterm-card-head">
        <span className="iterm-card-title">
          <Network size={15} />
          {resolveBiText(
            swarmTitle,
            lang,
            lang === "es" ? "/swarm · Tablero multi-agente" : "/swarm · Multi-Agent Board",
          )}
        </span>
        <span className={`iterm-pill ${finished ? "ok" : "warn"}`}>
          {finished
            ? lang === "es"
              ? "✓ Enjambre listo"
              : "✓ Swarm merged"
            : `${visibleCount}/${posts.length}`}
        </span>
      </div>

      <div className="iterm-roster">
        {members.map((m) => {
          const working = playing && !finished && (activeSender === m.handle || m.handle === "@coordinator");
          return (
            <span
              key={m.handle}
              className={`iterm-agent-chip ${working ? "working" : ""}`}
              style={{ "--agent-color": m.accent } as CSSProperties}
            >
              <span className="iterm-agent-dot" />
              <strong>{m.handle}</strong>
              <span className="dim">({m.model})</span>
            </span>
          );
        })}
      </div>

      <div className="iterm-board-feed" ref={feedRef}>
        {visibleCount === 0 ? (
          <p className="dim">
            {lang === "es"
              ? `${members.length} especialistas listos en paralelo. ${isMobile ? "Toca Lanzar para poner en marcha el enjambre." : "Pulsa Enter para lanzar el enjambre."}`
              : `${members.length} specialist agents standing by. ${isMobile ? "Tap Launch to start the swarm." : "Press Enter to launch the swarm."}`}
          </p>
        ) : (
          posts.slice(0, visibleCount).map((post) => (
            <div key={post.seq} className={`iterm-post ${post.kind ?? ""}`}>
              <span className="dim">#{post.seq}</span>{" "}
              <span className="iterm-mention">{post.from}</span> →{" "}
              <span className="iterm-mention">{post.to}</span>: {resolveBiText(post.text, lang)}
            </div>
          ))
        )}
      </div>

      <div className="iterm-decision-row">
        <button
          type="button"
          className="iterm-decision-btn allow active"
          disabled={playing}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation();
            startAutoPlay();
          }}
        >
          {playing
            ? lang === "es"
              ? "Enjambre trabajando en paralelo…"
              : "Swarm running in parallel…"
            : finished
              ? lang === "es"
                ? "Integrar trabajo del enjambre"
                : "Merge verified swarm output"
              : lang === "es"
                ? `Lanzar /swarm (${members.length} agentes)`
                : `Launch /swarm (${members.length} agents)`}
          <span className="inline-key glow">⏎ Enter</span>
        </button>
      </div>

      <p className="iterm-subhint">
        {isMobile
          ? lang === "es"
            ? "Toca Lanzar / Integrar · Desliza para ver el tablero"
            : "Tap Launch / Merge · Swipe to scroll board"
          : lang === "es"
            ? "⏎ Enter Lanzar / Integrar · ␣ Space Paso a paso · ↑/↓ Desplazar tablero"
            : "⏎ Enter Launch / Merge · ␣ Space Step post-by-post · ↑/↓ Scroll board"}
      </p>
    </div>
  );
}
