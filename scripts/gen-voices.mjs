#!/usr/bin/env node
/**
 * Generates voice lines from src/game/script/lines.json AND any discovered
 * src/game/chapters/ch*\/lines.json using the canonical voice casting in
 * src/game/script/voices.json via `gemini-api tts`.
 *
 * Outputs:
 *   public/game/voice/en/<speaker>-<id>.mp3
 *   public/game/voice/es/<speaker>-<id>.mp3
 *
 * Usage:
 *   node scripts/gen-voices.mjs                         # all missing lines, en + es
 *   node scripts/gen-voices.mjs --check                 # verify EN/ES parity & missing .mp3s (no TTS)
 *   node scripts/gen-voices.mjs --lang=es               # only Spanish
 *   node scripts/gen-voices.mjs --lang=en alex lu elena # specific speakers
 *   node scripts/gen-voices.mjs --force --only=announcer-title
 *   TTS_FORCE=1 node scripts/gen-voices.mjs --lang=es aggy
 *   node scripts/gen-voices.mjs --touch                 # only the "<id>@touch" touch-screen variants
 *   TTS_MODEL=gemini-3.1-flash-tts-preview node scripts/gen-voices.mjs --touch   # when the lite daily quota is spent
 *
 * Touch variants: a line id ending in "@touch" (e.g. "plan@touch") is the wording used on
 * touch screens (see src/game/engine/i18n.ts). It is voiced by the same speaker/voice and
 * saved next to the original as <speaker>-<id>@touch.mp3.
 *
 * Note: Auto-solo (< 24 chars) changes take batching only for newly generated
 * or `--force` clips; existing .mp3 files are skipped untouched.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { access, mkdir, readdir, readFile, rename } from "node:fs/promises";
import path from "node:path";

const run = promisify(execFile);
const voicesCfg = JSON.parse(await readFile("src/game/script/voices.json", "utf8"));

const MODEL = process.env.TTS_MODEL || voicesCfg.model || "gemini-3.8-flash-lite-tts";
const BATCH = Number(process.env.TTS_BATCH || 12);
// TTS_REUSE_RAW=1 re-cuts an existing raw take (assets-src/voice/<lang>/<take>.wav) without a new TTS request.
const REUSE_RAW = Boolean(process.env.TTS_REUSE_RAW);
// "@touch" variants: if a fresh take reads a line much faster than its original clip did,
// slow it (pitch-preserving atempo, at most 20%) so both versions keep the same pacing.
const MATCH_PACE = !process.env.TTS_NO_MATCH_PACE;
const SHORT_SOLO_THRESHOLD = 24;
const TOUCH_SUFFIX = "@touch";
// Must stay in sync with SUBTITLE_ONLY_LINES / SUBTITLE_ONLY_PATTERN in src/game/engine/i18n.ts.
// These lines are intentionally displayed as timed subtitles without recorded MP3 audio.
const SUBTITLE_ONLY_LINES = new Set(["oops"]);
const SUBTITLE_ONLY_PATTERN = /^ch\d+_oops_fill$/;
const isSubtitleOnly = (id) => {
  const base = id.endsWith(TOUCH_SUFFIX) ? id.slice(0, -TOUCH_SUFFIX.length) : id;
  return SUBTITLE_ONLY_LINES.has(base) || SUBTITLE_ONLY_PATTERN.test(base);
};
// Older Gemini TTS models (e.g. gemini-3.1-flash-tts-preview) reject --style; for those the
// acting direction falls back to the speaker's inline audio tag ("tag" in voices.json).
const STYLE_SUPPORTED = !process.env.TTS_NO_STYLE && !/3\.1-flash-tts/.test(MODEL);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PAUSES = {
  en: "Every paragraph is a separate, self-contained line of dialogue: stop completely and leave two full seconds of silence between paragraphs.",
  es: "Cada párrafo es una línea de diálogo independiente: haz una pausa completa de dos segundos de silencio entre párrafos.",
};

const LANG_CODE = {
  en: "en-US",
  es: "es-ES",
};

const args = process.argv.slice(2);
const checkFlag = args.includes("--check");
const forceFlag = Boolean(process.env.TTS_FORCE) || args.includes("--force");
const touchOnly = args.includes("--touch");
const langArg = args.find((a) => a.startsWith("--lang="))?.split("=")[1];
const onlyArg = args.find((a) => a.startsWith("--only="))?.split("=")[1];
const onlyKeys = onlyArg ? new Set(onlyArg.split(",").map((s) => s.trim())) : null;
const wantedSpeakers = args.filter((a) => !a.startsWith("--"));
const langs = langArg ? [langArg] : ["en", "es"];

async function exists(file) {
  return access(file).then(
    () => true,
    () => false,
  );
}

function emptyLangBucket() {
  return {
    hero: {},
    heroOnly: { alex: {}, lu: {} },
    aggy: {},
    announcer: {},
    elena: {},
    carmen: {},
  };
}

const KNOWN_GROUPS = new Set(["hero", "heroOnly", "aggy", "announcer", "elena", "carmen"]);
const KNOWN_HERO_ONLY = new Set(["alex", "lu"]);

function mergeBucket(target, source, sourceFile, lang, errors) {
  if (!source || typeof source !== "object") return;
  for (const key of Object.keys(source)) {
    if (!KNOWN_GROUPS.has(key)) {
      errors.push(`Unknown speaker group "${lang}.${key}" in ${sourceFile}`);
    }
  }
  for (const group of ["hero", "aggy", "announcer", "elena", "carmen"]) {
    const entries = source[group];
    if (!entries || typeof entries !== "object") continue;
    for (const [id, text] of Object.entries(entries)) {
      if (id in target[group]) {
        errors.push(`Duplicate line id "${lang}.${group}.${id}" in ${sourceFile}`);
      }
      target[group][id] = text;
    }
  }
  if (source.heroOnly && typeof source.heroOnly === "object") {
    for (const key of Object.keys(source.heroOnly)) {
      if (!KNOWN_HERO_ONLY.has(key)) {
        errors.push(`Unknown heroOnly speaker "${lang}.heroOnly.${key}" in ${sourceFile}`);
      }
    }
    for (const heroName of ["alex", "lu"]) {
      const entries = source.heroOnly[heroName];
      if (!entries || typeof entries !== "object") continue;
      for (const [id, text] of Object.entries(entries)) {
        if (id in target.heroOnly[heroName]) {
          errors.push(`Duplicate line id "${lang}.heroOnly.${heroName}.${id}" in ${sourceFile}`);
        }
        target.heroOnly[heroName][id] = text;
      }
    }
  }
}

async function discoverLineFiles() {
  const files = ["src/game/script/lines.json"];
  const chaptersDir = path.resolve("src/game/chapters");
  if (await exists(chaptersDir)) {
    const entries = await readdir(chaptersDir, { withFileTypes: true });
    const chapterDirs = entries
      .filter((d) => d.isDirectory() && /^ch\d+$/i.test(d.name))
      .sort((a, b) => Number(a.name.slice(2)) - Number(b.name.slice(2)));
    for (const dir of chapterDirs) {
      const candidate = path.join("src/game/chapters", dir.name, "lines.json");
      if (await exists(candidate)) files.push(candidate);
    }
  }
  return files;
}

async function loadAggregatedLines() {
  const files = await discoverLineFiles();
  const merged = { en: emptyLangBucket(), es: emptyLangBucket() };
  const mergeErrors = [];
  for (const file of files) {
    const data = JSON.parse(await readFile(file, "utf8"));
    for (const lang of ["en", "es"]) {
      mergeBucket(merged[lang], data[lang], file, lang, mergeErrors);
    }
  }
  return { files, merged, mergeErrors };
}

function buildJobsForLang(L) {
  const heroLines = (who) => [...Object.entries(L.hero), ...Object.entries(L.heroOnly[who])];
  const announcerEntries = Object.entries(L.announcer);
  const titleEntry = announcerEntries.find(([id]) => id === "title");
  const finaleEntries = announcerEntries.filter(([id]) => id === "ch10_grad");
  const finaleIds = new Set(finaleEntries.map(([id]) => id));
  const jobs = [
    { name: "alex", prefix: "alex", voice: voicesCfg.speakers.alex, lines: heroLines("alex") },
    { name: "lu", prefix: "lu", voice: voicesCfg.speakers.lu, lines: heroLines("lu") },
    { name: "aggy", prefix: "aggy", voice: voicesCfg.speakers.aggy, lines: Object.entries(L.aggy) },
    {
      name: "announcer",
      prefix: "announcer",
      voice: voicesCfg.speakers.announcer,
      lines: announcerEntries.filter(([id]) => id !== "title" && !finaleIds.has(id)),
    },
    ...(titleEntry
      ? [
          {
            name: "titleAnnouncer",
            prefix: "announcer",
            voice: voicesCfg.speakers.titleAnnouncer,
            lines: [titleEntry],
          },
        ]
      : []),
    ...(finaleEntries.length
      ? [
          {
            name: "finaleAnnouncer",
            prefix: "announcer",
            voice: voicesCfg.speakers.finaleAnnouncer,
            lines: finaleEntries,
          },
        ]
      : []),
    { name: "elena", prefix: "elena", voice: voicesCfg.speakers.elena, lines: Object.entries(L.elena) },
    { name: "carmen", prefix: "carmen", voice: voicesCfg.speakers.carmen, lines: Object.entries(L.carmen) },
  ];
  return jobs.filter((job) => job.lines.length > 0);
}

function checkParity(merged) {
  const errors = [];
  const groups = [
    ["hero", merged.en.hero, merged.es.hero],
    ["heroOnly.alex", merged.en.heroOnly.alex, merged.es.heroOnly.alex],
    ["heroOnly.lu", merged.en.heroOnly.lu, merged.es.heroOnly.lu],
    ["aggy", merged.en.aggy, merged.es.aggy],
    ["announcer", merged.en.announcer, merged.es.announcer],
    ["elena", merged.en.elena, merged.es.elena],
    ["carmen", merged.en.carmen, merged.es.carmen],
  ];
  for (const [label, enMap, esMap] of groups) {
    const enKeys = new Set(Object.keys(enMap));
    const esKeys = new Set(Object.keys(esMap));
    for (const k of enKeys) {
      if (!esKeys.has(k)) errors.push(`Missing ES line for ${label}.${k}`);
      if (typeof enMap[k] !== "string" || !enMap[k].trim()) errors.push(`Empty EN line for ${label}.${k}`);
    }
    for (const k of esKeys) {
      if (!enKeys.has(k)) errors.push(`Missing EN line for ${label}.${k}`);
      if (typeof esMap[k] !== "string" || !esMap[k].trim()) errors.push(`Empty ES line for ${label}.${k}`);
    }
  }
  return errors;
}

/**
 * Splits lines into takes. Short/exclamation lines (< 24 chars) always get
 * solo takes (BATCH=1) so silence slicing never drifts.
 */
function chunkJobLines(lines, batchSize) {
  const takes = [];
  let regular = [];
  let takeIndex = 1;

  const flushRegular = () => {
    if (!regular.length) return;
    takes.push({ takeNameSuffix: `take${takeIndex++}`, entries: regular });
    regular = [];
  };

  for (const entry of lines) {
    const [id, text] = entry;
    if (String(text).trim().length < SHORT_SOLO_THRESHOLD) {
      flushRegular();
      takes.push({ takeNameSuffix: `solo-${id}`, entries: [entry] });
    } else {
      regular.push(entry);
      if (regular.length >= batchSize) flushRegular();
    }
  }
  flushRegular();
  return takes;
}

async function runWithRetry(cmd, cmdArgs, opts) {
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      return await run(cmd, cmdArgs, opts);
    } catch (err) {
      const msg = `${err.stderr ?? ""} ${err.message ?? ""}`;
      if (/requests per day|retry in \d+h/i.test(msg)) {
        throw new Error(`Daily quota exhausted for ${cmd}: ${msg.trim()}`);
      }
      if (msg.includes("429") || msg.includes("rate_limit") || msg.includes("503") || msg.includes("UNAVAILABLE")) {
        if (attempt === 6) break;
        const waitMatch = /retry in (\d+)s/i.exec(msg);
        const waitSec = waitMatch ? Number(waitMatch[1]) + 4 : 25 * attempt;
        const summary = msg.split(/\r?\n/).find((l) => /error|429|503|rate/i.test(l))?.trim() || "rate-limit";
        console.log(`  [rate-limit] ${summary} — waiting ${waitSec}s before retry ${attempt}/5...`);
        await sleep(waitSec * 1000);
        continue;
      }
      throw err;
    }
  }
  throw new Error(`Failed after retries: ${cmd}`);
}

async function silences(wav) {
  const { stderr } = await run("ffmpeg", ["-hide_banner", "-i", wav, "-af", "silencedetect=noise=-38dB:d=0.14", "-f", "null", "-"]);
  const starts = [...stderr.matchAll(/silence_start: ([\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...stderr.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  const total = /Duration: (\d+):(\d+):([\d.]+)/.exec(stderr).slice(1).reduce((s, v) => s * 60 + Number(v), 0);
  return { total, gaps: ends.map((end, i) => ({ start: starts[i], end })) };
}

const words = (text) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s']/g, " ")
    .split(/\s+/)
    .filter(Boolean);

/**
 * Normalizes CLI commands, filenames, and acronyms for natural EN / Castilian ES TTS
 * pronunciation and clean word alignment, while keeping `lines.json` subtitles rich
 * with tokens for `Dialogue.tsx` pill highlighting.
 */
function spokenForTts(text, lang) {
  let out = String(text);
  if (lang === "es") {
    const esRules = [
      [/\bagy\s+--sandbox\b/gi, "Águi con modo sandbox"],
      [/\bagy\s+-p\b/gi, "Águi guion p"],
      [/\b(?:[Aa]gy|AGY)\b/g, "Águi"],
      [/\bRIVIA\b/g, "Rivia"],
      [/\bWCAG\b/g, "accesibilidad"],
      [/\bCSV\b/g, "ce ese uve"],
      [/\bUI\b/g, "interfaz"],
      [/\bvalencia-vet-mcp\b/gi, "el servidor veterinario de Valencia"],
      [/\bmcp_config\.json\b/gi, "el archivo de configuración eme ce pe"],
      [/\bhooks\.json\b/gi, "el archivo de reglas hooks"],
      [/\bAGENTS\.md\b/g, "el archivo agents eme de"],
      [/\bGEMINI\.md\b/g, "el archivo Gemini eme de"],
      [/\bSKILL\.md\b/g, "el archivo skill eme de"],
      [/\brescue-card\b/gi, "ficha de rescate"],
      [/--sandbox\b/gi, "modo sandbox"],
      [/\/grill-me\b/gi, "barra grill mi"],
      [/\/model\b/gi, "barra model"],
      [/\/effort\b/gi, "barra effort"],
      [/\/learn\b/gi, "barra learn"],
      [/\/mcp\b/gi, "barra eme ce pe"],
      [/\/skills\b/gi, "barra skills"],
      [/\/btw\b/gi, "barra be te uve"],
      [/\/compact\b/gi, "barra compact"],
      [/\/diff\b/gi, "barra diff"],
      [/\/goal\b/gi, "barra goal"],
      [/\/schedule\b/gi, "barra schedule"],
      [/\/swarm\b/gi, "barra swarm"],
      [/\/usage\b/gi, "barra usage"],
      [/\bMCP\b/g, "eme ce pe"],
      [/\bJSON\b/g, "yeison"],
      [/\bYAML\b/g, "yamel"],
      [/\bWebP\b/gi, "web pe"],
      [/\bpre-flight\b/gi, "comprobación previa"],
      [/\bbucle goal\b/gi, "bucle de objetivos"],
      [/\belijamos swarm\b/gi, "elijamos el enjambre"],
    ];
    for (const [re, rep] of esRules) out = out.replace(re, rep);
  } else {
    const enRules = [
      [/\bagy\s+--sandbox\b/gi, "Aggy with flag sandbox"],
      [/\bagy\s+-p\b/gi, "Aggy dash p"],
      [/\b(?:[Aa]gy|AGY)\b/g, "Aggy"],
      [/\bRIVIA\b/g, "Rivia"],
      [/\bWCAG\b/g, "accessibility"],
      [/\bCSV\b/g, "C S V"],
      [/\bUI\b/g, "U I"],
      [/\bvalencia-vet-mcp\b/gi, "the Valencia vet M C P server"],
      [/\bmcp_config\.json\b/gi, "the M C P config file"],
      [/\bhooks\.json\b/gi, "hooks dot json"],
      [/\bAGENTS\.md\b/g, "agents dot M D"],
      [/\bGEMINI\.md\b/g, "Gemini dot M D"],
      [/\bSKILL\.md\b/g, "skill dot M D"],
      [/\brescue-card\b/gi, "rescue card"],
      [/--sandbox\b/gi, "sandbox mode"],
      [/\/grill-me\b/gi, "slash grill me"],
      [/\/model\b/gi, "slash model"],
      [/\/effort\b/gi, "slash effort"],
      [/\/learn\b/gi, "slash learn"],
      [/\/mcp\b/gi, "slash M C P"],
      [/\/skills\b/gi, "slash skills"],
      [/\/btw\b/gi, "slash by the way"],
      [/\/compact\b/gi, "slash compact"],
      [/\/diff\b/gi, "slash diff"],
      [/\/goal\b/gi, "slash goal"],
      [/\/schedule\b/gi, "slash schedule"],
      [/\/swarm\b/gi, "slash swarm"],
      [/\/usage\b/gi, "slash usage"],
      [/\bMCP\b/g, "M C P"],
      [/\bWebP\b/gi, "web P"],
      [/\bCiutat de les Arts\b/g, "City of Arts"],
    ];
    for (const [re, rep] of enRules) out = out.replace(re, rep);
  }
  return out;
}

const seconds = (stamp) => stamp.split(":").reduce((s, v) => s * 60 + Number(v), 0);

async function heardWords(wav, fresh) {
  const json = wav.replace(/\.wav$/, ".json");
  const cached = !fresh && (await exists(json));
  if (!cached) {
    await runWithRetry("gemini-api", ["transcribe", "-i", wav, "--format", "json", "--no-speakers", "--out", json], {
      maxBuffer: 1 << 24,
    });
  }
  const { segments } = JSON.parse(await readFile(json, "utf8"));
  return segments.flatMap((seg) => {
    const list = words(seg.content);
    const from = seconds(seg.start_time);
    const to = seconds(seg.end_time);
    return list.map((word, i) => ({ word, time: from + ((to - from) * i) / Math.max(1, list.length) }));
  });
}

function align(script, heard) {
  const n = script.length;
  const m = heard.length;
  const cost = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = 0; i <= n; i++) cost[i][0] = i;
  for (let j = 0; j <= m; j++) cost[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const same = script[i - 1] === heard[j - 1].word ? 0 : 1.2;
      cost[i][j] = Math.min(cost[i - 1][j - 1] + same, cost[i - 1][j] + 1, cost[i][j - 1] + 1);
    }
  }
  const map = new Array(n).fill(0);
  let i = n;
  let j = m;
  while (i > 0) {
    if (j > 0 && cost[i][j] === cost[i - 1][j - 1] + (script[i - 1] === heard[j - 1].word ? 0 : 1.2)) {
      map[--i] = --j;
    } else if (j > 0 && cost[i][j] === cost[i][j - 1] + 1) {
      j--;
    } else {
      map[--i] = Math.min(j, Math.max(0, m - 1));
    }
  }
  return map;
}

async function cut(wav, from, to, dst, pitch) {
  const filters = [];
  if (pitch && Math.abs(pitch - 1) > 0.001) {
    filters.push(`asetrate=24000*${pitch}`, "aresample=24000", `atempo=${(1 / pitch).toFixed(4)}`);
  }
  filters.push("loudnorm=I=-17:TP=-1.5:LRA=11", "aresample=24000");
  await run("ffmpeg", [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-ss",
    Math.max(0, from).toFixed(3),
    "-to",
    Math.max(from + 0.1, to).toFixed(3),
    "-i",
    wav,
    "-af",
    filters.join(","),
    "-ac",
    "1",
    "-b:a",
    "48k",
    dst,
  ]);
}

/**
 * Transcript-free fallback (used when the gemini-3.5-transcribe daily quota is spent): picks the
 * N-1 line boundaries among the take's silences, preferring long pauses whose spacing best matches
 * each line's expected length. Pauses split by a tiny breath are merged first.
 */
function boundariesFromSilences({ total, gaps }, expected) {
  const merged = [];
  for (const g of gaps) {
    const prev = merged.at(-1);
    if (prev && g.start - prev.end < 0.12) prev.end = g.end;
    else merged.push({ ...g });
  }
  const lead = merged[0]?.start < 0.05 ? merged[0] : null;
  const trail = merged.at(-1)?.end > total - 0.05 ? merged.at(-1) : null;
  const from = lead ? lead.end : 0;
  const to = trail ? trail.start : total;
  const cands = merged
    .filter((g) => g !== lead && g !== trail)
    .map((g) => ({ ...g, mid: (g.start + g.end) / 2, len: g.end - g.start }));
  const n = expected.length;
  const avgGap = 0.5;
  const scale = (to - from - (n - 1) * avgGap) / expected.reduce((a, b) => a + b, 0);
  const span = expected.map((e) => e * scale + avgGap);
  const segCost = (d, k) => 6 * ((d - span[k]) / span[k]) ** 2;
  const bonus = (g) => 2 * Math.min(g.len, 1.2);
  const G = cands.length;
  if (G < n - 1) throw new Error(`only ${G} pauses for ${n} lines`);
  const cost = Array.from({ length: n - 1 }, () => new Float64Array(G).fill(Infinity));
  const back = Array.from({ length: n - 1 }, () => new Int32Array(G).fill(-1));
  for (let j = 0; j < G; j++) cost[0][j] = segCost(cands[j].mid - from, 0) - bonus(cands[j]);
  for (let k = 1; k < n - 1; k++) {
    for (let j = k; j < G; j++) {
      for (let i = k - 1; i < j; i++) {
        const c = cost[k - 1][i] + segCost(cands[j].mid - cands[i].mid, k) - bonus(cands[j]);
        if (c < cost[k][j]) {
          cost[k][j] = c;
          back[k][j] = i;
        }
      }
    }
  }
  let best = Infinity;
  let at = -1;
  for (let j = 0; j < G; j++) {
    const c = cost[n - 2][j] + segCost(to - cands[j].mid, n - 1);
    if (c < best) {
      best = c;
      at = j;
    }
  }
  const picks = [];
  for (let k = n - 2; k >= 0; k--) {
    picks.unshift(cands[at]);
    at = back[k][at];
  }
  const bounds = [from, ...picks.map((p) => p.mid), to];
  bounds.slice(1).forEach((b, i) => {
    const off = (b - bounds[i]) / span[i] - 1;
    if (Math.abs(off) > 0.45) console.warn(`  [check] line ${i + 1} is ${Math.round(off * 100)}% off its expected length: skipped or merged line?`);
  });
  return picks;
}

/** Expected spoken length of a line: its original clip's pace for "@touch" variants, else ~60ms/char. */
async function expectedSeconds(lang, outPrefix, id, line) {
  if (id.endsWith("@touch")) {
    const baseId = id.slice(0, -"@touch".length);
    const baseText = originalLineText(lang, outPrefix, baseId);
    const baseFile = path.resolve("public/game/voice", lang, `${outPrefix}-${baseId}.mp3`);
    if (baseText && (await exists(baseFile))) return ((await durationOf(baseFile)) / baseText.length) * line.length;
  }
  return line.length * 0.06;
}

async function synthesizeBatch(lang, outPrefix, voiceSpec, batch, takeName) {
  const RAW = path.resolve("assets-src/voice", lang);
  const OUT = path.resolve("public/game/voice", lang);
  await mkdir(RAW, { recursive: true });
  await mkdir(OUT, { recursive: true });

  // Filter out lines that already exist unless forced
  const pending = [];
  for (const entry of batch) {
    const [id] = entry;
    const key = `${outPrefix}-${id}`;
    if (onlyKeys && !onlyKeys.has(key)) continue;
    const dst = path.join(OUT, `${key}.mp3`);
    if (!forceFlag && (await exists(dst))) continue;
    pending.push(entry);
  }
  if (!pending.length) return;

  const wav = path.join(RAW, `${takeName}.wav`);
  const style = `${voiceSpec.style[lang]} ${pending.length > 1 ? PAUSES[lang] : ""}`.trim();
  const spokenPending = pending.map(([id, line]) => [id, spokenForTts(line, lang)]);
  const tag = STYLE_SUPPORTED ? "" : (voiceSpec.tag?.[lang] ?? voiceSpec.tag ?? "");
  const text = spokenPending.map(([, line]) => (typeof tag === "string" && tag ? `${tag} ${line}` : line)).join("\n\n");

  const reuse = REUSE_RAW && (await exists(wav));
  if (reuse) {
    console.log(`[${lang}] reusing raw take ${takeName}.wav (${pending.map(([id]) => id).join(", ")})`);
  } else {
    console.log(`[${lang}] TTS ${takeName} (${pending.map(([id]) => id).join(", ")}) voice=${voiceSpec.voice}...`);
    await runWithRetry(
      "gemini-api",
      ["tts", text, "-m", MODEL, "--voice", voiceSpec.voice, "--language", LANG_CODE[lang], ...(STYLE_SUPPORTED ? ["--style", style] : []), "--out", wav],
      { maxBuffer: 1 << 24 },
    );
    // Respect Free Tier RPM pacing gently between TTS calls
    await sleep(6000);
  }

  if (pending.length === 1) {
    const [id, line] = pending[0];
    const { total, gaps } = await silences(wav);
    const from = Math.max(0, (gaps[0]?.start < 0.05 ? gaps[0].end : 0) - 0.04);
    const tail = gaps.at(-1)?.end > total - 0.05 ? gaps.at(-1).start + 0.1 : total;
    const dst = path.join(OUT, `${outPrefix}-${id}.mp3`);
    await cut(wav, from, tail, dst, voiceSpec.pitch);
    console.log(`  -> ${lang}/${outPrefix}-${id}.mp3  ${(tail - from).toFixed(2)}s  "${line.slice(0, 42)}"`);
    await matchTouchPace(lang, outPrefix, id, line, dst);
    return;
  }

  const { total, gaps } = await silences(wav);
  let heard = null;
  try {
    heard = await heardWords(wav, !reuse);
  } catch (err) {
    if (!/quota exhausted/i.test(String(err?.message))) throw err;
    console.log("  [transcribe quota spent] cutting on pauses only (verify the clips by ear)");
  }
  let starts;
  if (heard) {
    const script = spokenPending.flatMap(([, line], lineIndex) => words(line).map((word) => ({ word, lineIndex })));
    const map = align(
      script.map((w) => w.word),
      heard,
    );

    starts = pending.map((_, lineIndex) => {
      if (lineIndex === 0) return { cutIn: Math.max(0, (gaps[0]?.start < 0.05 ? gaps[0].end : 0) - 0.06), prevEnd: 0 };
      const first = script.findIndex((w) => w.lineIndex === lineIndex);
      const guess = heard[map[first]]?.time ?? 0;
      const gap = gaps
        .filter((g) => Math.abs(g.end - guess) < 1.1)
        .sort((a, b) => Math.abs(a.end - guess) - Math.abs(b.end - guess))[0];
      return gap
        ? { cutIn: gap.end - 0.06, prevEnd: gap.start + 0.1, gap: gap.end - gap.start }
        : { cutIn: guess - 0.1, prevEnd: guess - 0.1, gap: 0 };
    });
  } else {
    const expected = await Promise.all(pending.map(([id, line]) => expectedSeconds(lang, outPrefix, id, line)));
    const picks = boundariesFromSilences({ total, gaps }, expected);
    starts = pending.map((_, i) =>
      i === 0
        ? { cutIn: Math.max(0, (gaps[0]?.start < 0.05 ? gaps[0].end : 0) - 0.06), prevEnd: 0 }
        : { cutIn: picks[i - 1].end - 0.06, prevEnd: picks[i - 1].start + 0.1, gap: picks[i - 1].len },
    );
  }
  const tail = gaps.at(-1)?.end > total - 0.05 ? gaps.at(-1).start + 0.12 : total;

  for (let i = 0; i < pending.length; i++) {
    const [id, line] = pending[i];
    const from = starts[i].cutIn;
    const to = i + 1 < pending.length ? starts[i + 1].prevEnd : tail;
    const dst = path.join(OUT, `${outPrefix}-${id}.mp3`);
    await cut(wav, from, to, dst, voiceSpec.pitch);
    console.log(
      `  -> ${lang}/${outPrefix}-${id}.mp3  ${(to - from).toFixed(2)}s  ${(((to - from) / Math.max(1, line.length)) * 1000).toFixed(0)}ms/char  gap=${(starts[i].gap ?? 0).toFixed(2)}s`,
    );
    await matchTouchPace(lang, outPrefix, id, line, dst);
  }
}

async function durationOf(file) {
  const { stderr } = await run("ffmpeg", ["-hide_banner", "-i", file, "-f", "null", "-"]).catch((e) => e);
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(stderr ?? "");
  return m ? m.slice(1).reduce((s, v) => s * 60 + Number(v), 0) : 0;
}

function originalLineText(lang, outPrefix, id) {
  const L = merged[lang];
  return L.hero[id] ?? L.heroOnly[outPrefix]?.[id] ?? L[outPrefix]?.[id] ?? null;
}

/** Keeps an "@touch" clip at the pace (ms per character) of the original clip it replaces. */
async function matchTouchPace(lang, outPrefix, id, line, dst) {
  if (!MATCH_PACE || !id.endsWith("@touch")) return;
  const baseId = id.slice(0, -"@touch".length);
  const baseText = originalLineText(lang, outPrefix, baseId);
  const baseFile = path.resolve("public/game/voice", lang, `${outPrefix}-${baseId}.mp3`);
  if (!baseText || !(await exists(baseFile))) return;
  const [baseDur, dur] = await Promise.all([durationOf(baseFile), durationOf(dst)]);
  const target = (baseDur / baseText.length) * line.length;
  if (!target || !dur || dur >= target * 0.92) return;
  if (dur < target * 0.6) {
    console.warn(`  [check] ${path.basename(dst)} is ${dur.toFixed(2)}s, far shorter than its original pace (${target.toFixed(2)}s): bad cut?`);
    return;
  }
  const tempo = Math.max(0.8, dur / target);
  const tmp = dst.replace(/\.mp3$/, ".pace.mp3");
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", dst, "-af", `atempo=${tempo.toFixed(4)}`, "-ar", "24000", "-ac", "1", "-b:a", "48k", tmp]);
  await rename(tmp, dst);
  console.log(`     paced ${path.basename(dst)} ${dur.toFixed(2)}s -> ${(dur / tempo).toFixed(2)}s (original pace ${target.toFixed(2)}s)`);
}

function validateVoiceSpec(name, spec) {
  if (!spec || typeof spec !== "object") {
    return `Missing speaker config in voices.json for "${name}"`;
  }
  if (typeof spec.voice !== "string" || !spec.voice.trim()) {
    return `Missing voice name in voices.json for "${name}"`;
  }
  if (!spec.style || typeof spec.style.en !== "string" || !spec.style.en.trim()) {
    return `Missing style.en in voices.json for "${name}"`;
  }
  if (typeof spec.style.es !== "string" || !spec.style.es.trim()) {
    return `Missing style.es in voices.json for "${name}"`;
  }
  return null;
}

const { files, merged, mergeErrors } = await loadAggregatedLines();

if (checkFlag) {
  const parityErrors = checkParity(merged);
  const missingVoiceConfigs = [];
  const missingMp3s = [];
  let totalChecked = 0;
  let subtitleOnlySkipped = 0;
  let soloLines = 0;

  for (const [speakerName, spec] of Object.entries(voicesCfg.speakers ?? {})) {
    const err = validateVoiceSpec(speakerName, spec);
    if (err) missingVoiceConfigs.push(err);
  }

  for (const lang of langs) {
    const jobs = buildJobsForLang(merged[lang]);
    const OUT = path.resolve("public/game/voice", lang);
    for (const job of jobs) {
      if (wantedSpeakers.length && !wantedSpeakers.includes(job.name) && !wantedSpeakers.includes(job.prefix)) continue;
      const specErr = validateVoiceSpec(job.name, job.voice);
      if (specErr && !missingVoiceConfigs.includes(specErr)) {
        missingVoiceConfigs.push(specErr);
      }
      for (const [id, text] of job.lines) {
        const key = `${job.prefix}-${id}`;
        if (onlyKeys && !onlyKeys.has(key)) continue;
        if (isSubtitleOnly(id)) {
          subtitleOnlySkipped += 1;
          continue;
        }
        totalChecked += 1;
        if (String(text).trim().length < SHORT_SOLO_THRESHOLD) soloLines += 1;
        const dst = path.join(OUT, `${key}.mp3`);
        if (!(await exists(dst))) {
          missingMp3s.push(`public/game/voice/${lang}/${key}.mp3`);
        }
      }
    }
  }

  console.log(`Voice check sources (${files.length}): ${files.join(", ")}`);
  console.log(
    `Checked ${totalChecked} voiced clips across [${langs.join(", ")}] (${soloLines} auto-solo <${SHORT_SOLO_THRESHOLD} chars; ${subtitleOnlySkipped} subtitle-only entries skipped).`,
  );
  console.log(`Merge/schema errors: ${mergeErrors.length}`);
  for (const err of mergeErrors) console.error(`  [merge] ${err}`);
  console.log(`EN/ES parity errors: ${parityErrors.length}`);
  for (const err of parityErrors) console.error(`  [parity] ${err}`);
  for (const err of missingVoiceConfigs) console.error(`  [voice] ${err}`);
  console.log(`Missing .mp3 files: ${missingMp3s.length}`);
  for (const file of missingMp3s) console.log(`  [missing] ${file}`);

  if (mergeErrors.length > 0 || parityErrors.length > 0 || missingVoiceConfigs.length > 0 || missingMp3s.length > 0) {
    process.exitCode = 1;
  } else {
    console.log("✓ Voice parity and MP3 assets are complete.");
  }
} else {
  if (mergeErrors.length > 0) {
    for (const err of mergeErrors) console.error(`[merge] ${err}`);
    throw new Error(`Refusing to generate voices with ${mergeErrors.length} merge/schema error(s)`);
  }
  for (const lang of langs) {
    const jobs = buildJobsForLang(merged[lang]);
    for (const job of jobs) {
      if (wantedSpeakers.length && !wantedSpeakers.includes(job.name) && !wantedSpeakers.includes(job.prefix)) continue;
      const specErr = validateVoiceSpec(job.name, job.voice);
      if (specErr) {
        throw new Error(specErr);
      }
      // Drop lines that need no TTS *before* batching, so the few missing clips (e.g. new
      // "@touch" variants scattered across chapters) share one request instead of one per take.
      const OUT = path.resolve("public/game/voice", lang);
      const wanted = [];
      for (const entry of job.lines) {
        const key = `${job.prefix}-${entry[0]}`;
        if (touchOnly && !entry[0].endsWith("@touch")) continue;
        if (onlyKeys && !onlyKeys.has(key)) continue;
        if (!onlyKeys && isSubtitleOnly(entry[0])) continue;
        if (!forceFlag && (await exists(path.join(OUT, `${key}.mp3`)))) continue;
        wanted.push(entry);
      }
      const takes = chunkJobLines(wanted, BATCH);
      const takePrefix = wanted.length && wanted.every(([id]) => id.endsWith("@touch")) ? `${job.name}-touch` : job.name;
      for (const take of takes) {
        await synthesizeBatch(lang, job.prefix, job.voice, take.entries, `${takePrefix}-${take.takeNameSuffix}`);
      }
    }
  }
}
