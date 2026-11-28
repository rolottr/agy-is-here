"use client";

import { PlugZap, Wrench } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from "react";
import { audio } from "../../engine/audio";
import type { Lang } from "../../engine/i18n";
import { useIsTouchMobile } from "../useIsTouchMobile";
import type { WidgetKeyHandle } from "./SlashMenuWidget";
import { resolveBiText, type McpToolDef } from "./types";

export const DEFAULT_MCP_TOOLS: McpToolDef[] = [
  {
    name: "get_vaccine_status",
    args: { dogId: "mia-001" },
    summary: {
      en: "Fetch verified rabies & parvovirus record from Dr. Carmen's clinic",
      es: "Consulta vacunas verificadas en la clínica de la Dra. Carmen",
    },
    response: {
      dogId: "mia-001",
      name: "Mia",
      clinic: "Clínica Veterinaria Ruzafa",
      vet: "Dr. Carmen Morales",
      rabies: "VALID",
      parvo: "VALID",
      passportVerified: true,
    },
    responseEs: {
      perroId: "mia-001",
      nombre: "Mia",
      clinica: "Clínica Veterinaria Ruzafa",
      veterinaria: "Dra. Carmen Morales",
      rabia: "VIGENTE",
      parvovirus: "VIGENTE",
      pasaporteVerificado: true,
    },
  },
  {
    name: "lookup_microchip",
    args: { chipId: "ES-941000028471" },
    summary: {
      en: "Check Valencia municipal registry for microchip owner match",
      es: "Comprueba el registro municipal de Valencia para el microchip",
    },
    response: {
      chipId: "ES-941000028471",
      registry: "RIVIA Valencia",
      status: "SHELTER_CUSTODY",
      adoptable: true,
      shelterCode: "VLC-PAWS-040",
    },
    responseEs: {
      chipId: "ES-941000028471",
      registro: "RIVIA Valencia",
      estado: "EN_CUSTODIA_REFUGIO",
      adoptable: true,
      codigoRefugio: "VLC-HUELLAS-040",
    },
  },
];

function renderColoredJson(obj: Record<string, unknown>): ReactNode[] {
  const lines = JSON.stringify(obj, null, 2).split("\n");
  return lines.map((line, idx) => {
    const m = /^(\s*)("[^"]+"):\s*(.+?)(,?)$/.exec(line);
    if (!m) return <div key={idx}>{line}</div>;
    const [, indent, key, rawVal, comma] = m;
    let valClass = "iterm-json-str";
    if (rawVal === "true" || rawVal === "false") valClass = "iterm-json-bool";
    else if (/^\d/.test(rawVal)) valClass = "iterm-json-num";
    return (
      <div key={idx}>
        {indent}
        <span className="iterm-json-key">{key}</span>: <span className={valClass}>{rawVal}</span>
        {comma}
      </div>
    );
  });
}

export interface McpInspectorWidgetProps {
  lang: Lang;
  serverName?: string;
  tools?: McpToolDef[];
  onToolCall?: (toolName: string) => void;
  onComplete: (result: { server: string; callsRun: string[] }) => void;
  ref?: Ref<WidgetKeyHandle>;
}

export function McpInspectorWidget({
  lang,
  serverName = "valencia-vet-mcp",
  tools = DEFAULT_MCP_TOOLS,
  onToolCall,
  onComplete,
  ref,
}: McpInspectorWidgetProps) {
  const isMobile = useIsTouchMobile();
  const [phase, setPhase] = useState<"disconnected" | "connecting" | "connected">("disconnected");
  const [toolIdx, setToolIdx] = useState(0);
  const [calling, setCalling] = useState(false);
  const [completedCalls, setCompletedCalls] = useState<string[]>([]);
  const completedCallsRef = useRef<string[]>([]);
  const [activeOutput, setActiveOutput] = useState<McpToolDef | null>(null);
  const timerRef = useRef<number | null>(null);
  const onToolCallRef = useRef(onToolCall);

  useEffect(() => {
    onToolCallRef.current = onToolCall;
  }, [onToolCall]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const allRun = tools.every((t) => completedCalls.includes(t.name));

  const connect = () => {
    if (phase !== "disconnected") return;
    setPhase("connecting");
    audio.sfx.tick();
    timerRef.current = window.setTimeout(() => {
      setPhase("connected");
      audio.sfx.pop();
    }, 420);
  };

  const runTool = (idx: number) => {
    if (phase !== "connected" || calling) return;
    const tool = tools[idx];
    if (!tool) return;
    setToolIdx(idx);
    setCalling(true);
    audio.sfx.tick();
    timerRef.current = window.setTimeout(() => {
      setCalling(false);
      setActiveOutput(tool);
      const next = completedCallsRef.current.includes(tool.name)
        ? completedCallsRef.current
        : [...completedCallsRef.current, tool.name];
      completedCallsRef.current = next;
      setCompletedCalls(next);
      const nextUnrun = tools.findIndex((t) => !next.includes(t.name));
      if (nextUnrun >= 0) setToolIdx(nextUnrun);
      audio.sfx.pop();
      onToolCallRef.current?.(tool.name);
    }, 360);
  };

  const finish = () => {
    audio.sfx.enter();
    onComplete({ server: serverName, callsRun: completedCalls });
  };

  const primaryAction = () => {
    if (phase === "disconnected") connect();
    else if (phase === "connected" && !calling) {
      if (allRun) finish();
      else runTool(toolIdx);
    }
  };

  useImperativeHandle(
    ref,
    () => ({
      onKey: (key, _shift, repeat) => {
        if (calling || phase === "connecting") {
          return key === "Enter" || key === " " || key === "Tab" || key.startsWith("Arrow");
        }
        if (phase === "disconnected") {
          if ((key === "Enter" || key === " ") && !repeat) {
            connect();
            return true;
          }
          return false;
        }
        if (key === "ArrowDown") {
          setToolIdx((i) => (i + 1) % tools.length);
          audio.sfx.tick();
          return true;
        }
        if (key === "ArrowUp") {
          setToolIdx((i) => (i - 1 + tools.length) % tools.length);
          audio.sfx.tick();
          return true;
        }
        if (/^[1-9]$/.test(key)) {
          const idx = Number(key) - 1;
          if (idx < tools.length) {
            runTool(idx);
            return true;
          }
        }
        if (key === "Enter" && !repeat) {
          primaryAction();
          return true;
        }
        return false;
      },
      onPrimary: primaryAction,
    }),
  );

  return (
    <div className="iterm-card">
      <div className="iterm-card-head">
        <span className="iterm-card-title">
          <PlugZap size={15} />
          /mcp · {serverName}
        </span>
        <span className={`iterm-pill ${phase === "connected" ? "ok" : phase === "connecting" ? "warn" : ""}`}>
          {phase === "connected"
            ? lang === "es"
              ? `● Conectado · ${tools.length} herramientas`
              : `● Connected · ${tools.length} tools`
            : phase === "connecting"
              ? lang === "es"
                ? "Conectando…"
                : "Connecting…"
              : lang === "es"
                ? "mcp_config.json listo"
                : "mcp_config.json ready"}
        </span>
      </div>

      {phase !== "connected" ? (
        <>
          <div className="iterm-code-box">
            {`{ "mcpServers": { "${serverName}": { "command": "npx", "args": ["@valencia-vet/mcp"] } } }`}
          </div>
          <div className="iterm-decision-row">
            <button
              type="button"
              className="iterm-decision-btn allow active"
              disabled={phase === "connecting"}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                connect();
              }}
            >
              {phase === "connecting" ? (
                <>
                  <span className="spinner" /> {lang === "es" ? "Conectando servidor MCP…" : "Connecting MCP server…"}
                </>
              ) : (
                <>
                  {lang === "es" ? `Conectar ${serverName}` : `Connect ${serverName}`}
                  <span className="inline-key glow">⏎ Enter</span>
                </>
              )}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="iterm-grill-options">
            {tools.map((tool, idx) => {
              const active = idx === toolIdx;
              const ran = completedCalls.includes(tool.name);
              return (
                <button
                  key={tool.name}
                  type="button"
                  className={`iterm-grill-opt ${active ? "active" : ""}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation();
                    runTool(idx);
                  }}
                >
                  <span className="iterm-kbd">{idx + 1}</span>
                  <Wrench size={13} />
                  <span>
                    <strong style={{ color: "#7dd3fc" }}>{tool.name}</strong>
                    <span className="dim" style={{ marginLeft: 6, fontSize: "0.82em" }}>
                      {resolveBiText(tool.summary, lang)}
                    </span>
                  </span>
                  <span className={`iterm-pill ${ran ? "ok" : ""}`} style={{ marginLeft: "auto" }}>
                    {ran ? "✓ JSON" : lang === "es" ? "EJECUTAR" : "RUN"}
                  </span>
                </button>
              );
            })}
          </div>

          {calling && (
            <p className="think" style={{ marginTop: 8 }}>
              <span className="spinner" /> tools/call {serverName}/{tools[toolIdx]?.name}…
            </p>
          )}

          {activeOutput && !calling && (
            <div className="iterm-json">
              <div className="dim" style={{ marginBottom: 4 }}>
                → {serverName}.{activeOutput.name}({JSON.stringify(activeOutput.args)})
              </div>
              {renderColoredJson(
                lang === "es" && activeOutput.responseEs ? activeOutput.responseEs : activeOutput.response,
              )}
            </div>
          )}

          {allRun && !calling && (
            <div className="iterm-decision-row">
              <button
                type="button"
                className="iterm-decision-btn allow active"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  finish();
                }}
              >
                {lang === "es"
                  ? "Aplicar pasaportes veterinarios a Huellas"
                  : "Apply Verified Vet Passports to Paws"}
                <span className="inline-key glow">⏎ Enter</span>
              </button>
            </div>
          )}
        </>
      )}

      <p className="iterm-subhint">
        {isMobile
          ? lang === "es"
            ? "Toca cada herramienta MCP para ejecutarla y luego toca Aplicar"
            : "Tap each MCP tool to call it, then tap Apply"
          : lang === "es"
            ? `↑/↓ o 1-${Math.max(1, tools.length)} Elegir herramienta · ⏎ Enter Ejecutar / Continuar`
            : `↑/↓ or 1-${Math.max(1, tools.length)} Pick tool · ⏎ Enter Call / Continue`}
      </p>
    </div>
  );
}
