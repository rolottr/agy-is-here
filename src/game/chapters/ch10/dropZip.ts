import { HEROES, type HeroName } from "../../engine/assets";
import type { GrillMatchPriority, GrillQuizStyle, PlayerChoices, SavedAppLocale, SavedBarrioId } from "../../engine/choices";
import type { Lang } from "../../engine/i18n";

export type DropQuizVariant = "quick_cards" | "sliders" | "chat_wizard";
export type DropCardVariant = "why_match" | "vet_ready" | "meet_now";

export interface DropSiteConfig {
  locale: SavedAppLocale;
  heroName: string;
  heroId: HeroName;
  brain: string;
  effort: string;
  quizStyle: DropQuizVariant;
  cardHighlight: DropCardVariant;
  matchedDog: string;
  barrio: SavedBarrioId;
  donationTotal: number;
  prompts: { chapter: string; text: string }[];
}

export const DROP_IMAGE_ASSETS: readonly { src: string; zipPath: string }[] = [
  { src: "/game/dog-idle.webp", zipPath: "images/dog-idle.webp" },
  { src: "/game/dog-happy.webp", zipPath: "images/dog-happy.webp" },
  { src: "/game/dog-canela.webp", zipPath: "images/dog-canela.webp" },
  { src: "/game/dog-toby.webp", zipPath: "images/dog-toby.webp" },
  { src: "/game/dog-bruno.webp", zipPath: "images/dog-bruno.webp" },
  { src: "/game/dog-chispa.webp", zipPath: "images/dog-chispa.webp" },
  { src: "/game/dog-naranjito.webp", zipPath: "images/dog-naranjito.webp" },
  { src: "/game/dog-luna.webp", zipPath: "images/dog-luna.webp" },
  { src: "/icons/app-icon.webp", zipPath: "images/app-icon.webp" },
];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** Zero-dependency uncompressed (Store method 0) ZIP builder supporting UTF-8 strings and binary Uint8Arrays. */
export function buildStoreZip(
  entries: readonly { name: string; content: string | Uint8Array }[],
): Uint8Array {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const dataBytes =
      typeof entry.content === "string" ? enc.encode(entry.content) : entry.content;
    const crc = crc32(dataBytes);

    const local = new Uint8Array(30 + nameBytes.length + dataBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(12, 0x0021, true); // DOS date: 1980-01-01
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(dataBytes, 30 + nameBytes.length);
    localParts.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(14, 0x0021, true); // DOS date: 1980-01-01
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + centralSize + eocd.length);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const p of centralParts) {
    out.set(p, pos);
    pos += p.length;
  }
  out.set(eocd, pos);
  return out;
}

export function normalizeQuizVariant(style?: GrillQuizStyle | string): DropQuizVariant {
  if (style === "sliders") return "sliders";
  if (style === "chat-wizard" || style === "chat_wizard") return "chat_wizard";
  return "quick_cards";
}

export function normalizeCardVariant(priority?: GrillMatchPriority | string): DropCardVariant {
  if (priority === "vet-ready" || priority === "vet_ready") return "vet_ready";
  if (priority === "meet-now" || priority === "meet_now") return "meet_now";
  return "why_match";
}

export function getPrebuiltVariantZipUrl(lang: Lang, _choices?: PlayerChoices): string {
  void _choices;
  return `/drop/${lang === "es" ? "huellas-valencia" : "paws-valencia"}.zip`;
}

export function buildDropSiteConfig({
  lang,
  hero,
  choices,
}: {
  lang: Lang;
  hero: HeroName;
  choices: PlayerChoices;
}): DropSiteConfig {
  const heroName = HEROES[hero].displayName;
  const prompts: { chapter: string; text: string }[] = [];
  if (choices.prompts) {
    for (const [ch, text] of Object.entries(choices.prompts)) {
      if (text && text.trim()) {
        prompts.push({ chapter: `Ch.${ch}`, text: text.trim().slice(0, 220) });
      }
    }
  }
  return {
    locale: choices.appLocale ?? lang,
    heroName,
    heroId: hero,
    brain: choices.model ?? "Gemini 4 Carbon",
    effort: choices.effort ?? "high",
    quizStyle: normalizeQuizVariant(choices.quizStyle),
    cardHighlight: normalizeCardVariant(choices.matchPriority),
    matchedDog: choices.matchedDog ?? "mia",
    barrio: choices.barrio ?? "all",
    donationTotal: typeof choices.donationTotal === "number" && choices.donationTotal > 0 ? choices.donationTotal : 45,
    prompts,
  };
}

function escapeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function buildPersonalizedDropHtml({
  lang,
  hero,
  choices,
}: {
  lang: Lang;
  hero: HeroName;
  choices: PlayerChoices;
}): string {
  const config = buildDropSiteConfig({ lang, hero, choices });
  const isEs = config.locale === "es";
  const isVal = config.locale === "val";
  const brand = isVal ? "Potes València" : isEs ? "Huellas Valencia" : "Paws Valencia";
  const pageTitle = isVal
    ? `${brand} v1.0 · 43 Gossos del Refugi de València`
    : isEs
      ? `${brand} v1.0 · 43 Perros del Refugio de Valencia`
      : `${brand} v1.0 · 43 Valencia Shelter Dogs`;
  const htmlLang = isVal ? "ca" : isEs ? "es" : "en";

  return `<!doctype html>
<html lang="${htmlLang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${pageTitle}</title>
  <meta name="description" content="43 RIVIA vet-verified Valencia shelter dogs ready for adoption, interactive matchmaker quiz, vet passports, foster fair & Valencia barrio rescue map.">
  <link rel="icon" type="image/webp" href="./images/app-icon.webp">
  <link rel="stylesheet" href="./styles.css">
</head>
<body>
  <div id="paws-root"></div>
  <noscript>
    <main style="max-width:720px;margin:40px auto;padding:20px;font-family:system-ui,sans-serif;color:#3b2a1d;background:#fffaf3">
      <h1>${brand} v1.0</h1>
      <p>Enable JavaScript to browse all 43 RIVIA vet-verified Valencia shelter dogs, take the Matchmaker Quiz, inspect Dr. Carmen's Vet Passports, and explore the Valencia Rescue Map.</p>
    </main>
  </noscript>
  <script>window.__PAWS_CONFIG__=${escapeJsonForScript(config)};</script>
  <script src="./app.js" defer></script>
</body>
</html>
`;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function triggerDirectUrlDownload(href: string, filename: string) {
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

async function fetchTextAsset(url: string): Promise<string> {
  const res = await fetch(url, { cache: "force-cache" });
  if (!res.ok) throw new Error(`Asset HTTP ${res.status}: ${url}`);
  return res.text();
}

async function fetchBinaryAsset(url: string): Promise<Uint8Array> {
  const res = await fetch(url, { cache: "force-cache" });
  if (!res.ok) throw new Error(`Asset HTTP ${res.status}: ${url}`);
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * Generates a complete, real, standalone multi-file Paws Valencia ZIP with all 9 real pixel-art
 * .webp portraits + styles.css + app.js + vercel.json + player's live choices baked into index.html.
 * Gracefully falls back to the pre-built language ZIP (/drop/paws-valencia.zip or /drop/huellas-valencia.zip)
 * if any asset fetch fails (e.g. offline).
 */
export async function downloadPersonalizedDropZip({
  lang,
  hero,
  choices,
}: {
  lang: Lang;
  hero: HeroName;
  choices: PlayerChoices;
}): Promise<string> {
  const folder = lang === "es" ? "huellas-valencia" : "paws-valencia";
  const filename = `${folder}.zip`;

  try {
    const html = buildPersonalizedDropHtml({ lang, hero, choices });
    const [stylesCss, appJs, vercelJson, ...imageBytes] = await Promise.all([
      fetchTextAsset("/drop/template/styles.css"),
      fetchTextAsset("/drop/template/app.js"),
      fetchTextAsset("/drop/template/vercel.json"),
      ...DROP_IMAGE_ASSETS.map((asset) => fetchBinaryAsset(asset.src)),
    ]);

    const entries: { name: string; content: string | Uint8Array }[] = [
      { name: `${folder}/index.html`, content: html },
      { name: `${folder}/styles.css`, content: stylesCss },
      { name: `${folder}/app.js`, content: appJs },
      { name: `${folder}/vercel.json`, content: vercelJson },
      ...DROP_IMAGE_ASSETS.map((asset, idx) => ({
        name: `${folder}/${asset.zipPath}`,
        content: imageBytes[idx],
      })),
    ];

    const zipBytes = buildStoreZip(entries);
    const safeBytes = new Uint8Array(zipBytes);
    const blob = new Blob([safeBytes.buffer], { type: "application/zip" });
    triggerBlobDownload(blob, filename);
    return filename;
  } catch {
    // Offline or asset fetch fallback: serve the pre-built language ZIP.
    const fallbackUrl = getPrebuiltVariantZipUrl(lang, choices);
    triggerDirectUrlDownload(fallbackUrl, filename);
    return filename;
  }
}
