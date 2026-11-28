#!/usr/bin/env node
/**
 * Builds the REAL, full-featured, multi-variant standalone Paws Valencia v1.0 web application
 * ready to drag directly onto https://vercel.com/drop:
 *
 * Outputs (default):
 *   - public/drop/template/{styles.css,app.js,vercel.json}  (shared browser packager assets)
 *   - public/drop/paws-valencia.zip                         (Deflate-compressed default EN bundle)
 *   - public/drop/huellas-valencia.zip                      (Deflate-compressed default ES bundle)
 *
 * Optional CLI flag:
 *   --all-variants  Also write public/drop/variants/<quizStyle>-<cardHighlight>-<en|es>.zip (18 ZIPs)
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { deflateRawSync } from "node:zlib";

const BUILD_ALL_VARIANTS = process.argv.includes("--all-variants");

const IMAGE_FILES = [
  { src: "public/game/dog-idle.webp", dest: "images/dog-idle.webp" },
  { src: "public/game/dog-happy.webp", dest: "images/dog-happy.webp" },
  { src: "public/game/dog-canela.webp", dest: "images/dog-canela.webp" },
  { src: "public/game/dog-toby.webp", dest: "images/dog-toby.webp" },
  { src: "public/game/dog-bruno.webp", dest: "images/dog-bruno.webp" },
  { src: "public/game/dog-chispa.webp", dest: "images/dog-chispa.webp" },
  { src: "public/game/dog-naranjito.webp", dest: "images/dog-naranjito.webp" },
  { src: "public/game/dog-luna.webp", dest: "images/dog-luna.webp" },
  { src: "public/icons/app-icon.webp", dest: "images/app-icon.webp" },
];

const QUIZ_VARIANTS = ["quick_cards", "sliders", "chat_wizard"];
const CARD_VARIANTS = ["why_match", "vet_ready", "meet_now"];
const LANGS = ["en", "es"];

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

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildDeflateZip(entries) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const rawBytes = typeof entry.content === "string" ? enc.encode(entry.content) : entry.content;
    const crc = crc32(rawBytes);
    const deflated = deflateRawSync(rawBytes, { level: 9 });
    const useDeflate = deflated.length < rawBytes.length;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? deflated : rawBytes;

    const local = new Uint8Array(30 + nameBytes.length + payload.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, method, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, payload.length, true);
    lv.setUint32(22, rawBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(payload, 30 + nameBytes.length);
    localParts.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, method, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, payload.length, true);
    cv.setUint32(24, rawBytes.length, true);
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

const VERCEL_JSON = JSON.stringify(
  {
    cleanUrls: true,
    trailingSlash: false,
  },
  null,
  2,
) + "\n";

const STYLES_CSS = `/* Paws Valencia v1.0 — Authentic Warm Terracotta & Cream Rescue Web App */
:root {
  --cream: #fffaf3;
  --cream-2: #fff4e4;
  --cream-card: #ffffff;
  --border: #e7d5c0;
  --border-strong: #d6bc9f;
  --terra: #c2410c;
  --terra-bright: #ea580c;
  --terra-soft: #fff7ed;
  --amber: #d97706;
  --amber-soft: #fef3c7;
  --emerald: #065f46;
  --emerald-mid: #0d9488;
  --emerald-soft: #d1fae5;
  --emerald-border: #6ee7b7;
  --ink: #3b2a1d;
  --ink-muted: #6b5444;
  --shadow: 0 8px 24px rgba(59, 42, 29, 0.08);
  --radius: 16px;
}

*, *::before, *::after {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
  background: var(--cream);
  color: var(--ink);
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}

img {
  max-width: 100%;
  display: block;
}

button, input, select, textarea {
  font: inherit;
  color: inherit;
}

button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible {
  outline: 3px solid #ea580c;
  outline-offset: 2px;
}

/* Header */
.site-header {
  position: sticky;
  top: 0;
  z-index: 40;
  background: rgba(255, 250, 243, 0.94);
  backdrop-filter: blur(10px);
  border-bottom: 2px solid var(--border);
}

.header-inner {
  max-width: 1180px;
  margin: 0 auto;
  padding: 12px 18px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.brand-group {
  display: flex;
  align-items: center;
  gap: 10px;
}

.brand-icon {
  width: 40px;
  height: 40px;
  border-radius: 11px;
  border: 2px solid var(--terra);
  background: linear-gradient(145deg, #fef3c7, #fed7aa);
  padding: 3px;
  image-rendering: pixelated;
  object-fit: contain;
}

.brand-title {
  margin: 0;
  font-size: 20px;
  font-weight: 900;
  color: var(--terra);
  letter-spacing: -0.02em;
  line-height: 1.1;
}

.brand-sub {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--ink-muted);
}

.header-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.live-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 999px;
  background: linear-gradient(135deg, #15803d, #0d9488);
  color: #ffffff;
  font-size: 11.5px;
  font-weight: 800;
}

.locale-switch {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px;
  border-radius: 999px;
  border: 1.5px solid var(--border-strong);
  background: var(--cream-2);
}

.locale-btn {
  border: 0;
  background: transparent;
  color: var(--ink-muted);
  font-size: 11.5px;
  font-weight: 800;
  padding: 5px 10px;
  border-radius: 999px;
  cursor: pointer;
  min-height: 32px;
}

.locale-btn.active {
  background: var(--terra);
  color: #ffffff;
}

/* Navigation Tabs */
.main-nav {
  max-width: 1180px;
  margin: 0 auto;
  padding: 0 18px 12px;
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}

.nav-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  padding: 7px 14px;
  border-radius: 999px;
  border: 1.5px solid var(--border);
  background: var(--cream-card);
  color: var(--ink-muted);
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;
  transition: transform 0.14s ease, border-color 0.14s ease, background 0.14s ease, color 0.14s ease;
}

.nav-tab:hover {
  border-color: var(--terra-bright);
  color: var(--terra);
  background: var(--terra-soft);
  transform: translateY(-1px);
}

.nav-tab.active {
  background: var(--terra);
  border-color: var(--terra);
  color: #ffffff;
  box-shadow: 0 4px 12px rgba(194, 65, 12, 0.28);
}

.nav-pill-count {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(59, 42, 29, 0.08);
}

.nav-tab.active .nav-pill-count {
  background: rgba(255, 255, 255, 0.22);
}

/* Builder Choice Banner */
.choice-banner {
  background: linear-gradient(135deg, #fff7ed, #fef3c7);
  border-bottom: 1.5px solid #fed7aa;
}

.choice-banner-inner {
  max-width: 1180px;
  margin: 0 auto;
  padding: 10px 18px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 14px;
  font-size: 12.5px;
}

.choice-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 800;
  border: 1px solid var(--border-strong);
  background: #ffffff;
  color: var(--ink);
}

.chip.hero {
  background: #ffedd5;
  border-color: #fdba74;
  color: #9a3412;
}

.chip.vet {
  background: var(--emerald-soft);
  border-color: var(--emerald-border);
  color: var(--emerald);
}

.chip.brain {
  background: #eef2ff;
  border-color: #c7d2fe;
  color: #3730a3;
}

.chip.prompt {
  font-style: italic;
  font-weight: 600;
  max-width: 420px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Main Content */
.app-main {
  max-width: 1180px;
  margin: 0 auto;
  padding: 22px 18px 48px;
}

.section-hero {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 18px;
}

.section-hero h2 {
  margin: 0;
  font-size: 26px;
  font-weight: 900;
  letter-spacing: -0.02em;
  color: var(--ink);
}

.section-hero p {
  margin: 4px 0 0;
  color: var(--ink-muted);
  font-size: 14px;
}

/* Controls Toolbar */
.toolbar {
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: var(--cream-card);
  border: 2px solid var(--border);
  border-radius: var(--radius);
  padding: 14px;
  margin-bottom: 18px;
  box-shadow: var(--shadow);
}

.toolbar-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.search-input {
  flex: 1 1 240px;
  min-height: 42px;
  padding: 8px 14px;
  border-radius: 999px;
  border: 1.5px solid var(--border-strong);
  background: var(--cream);
  font-size: 14px;
}

.pill-group {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

.pill-group-label {
  font-size: 11.5px;
  font-weight: 800;
  color: var(--ink-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  margin-right: 4px;
}

.filter-pill {
  min-height: 36px;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1.5px solid var(--border);
  background: var(--cream);
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
}

.filter-pill:hover {
  border-color: var(--terra-bright);
  color: var(--terra);
}

.filter-pill.active {
  background: var(--terra);
  border-color: var(--terra);
  color: #ffffff;
}

.filter-pill.variant-btn.active {
  background: #0f766e;
  border-color: #0f766e;
  color: #ffffff;
}

/* Dog Cards Grid */
.dogs-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(265px, 1fr));
  gap: 16px;
}

.dog-card {
  background: var(--cream-card);
  border: 2px solid var(--border);
  border-radius: var(--radius);
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-shadow: var(--shadow);
  transition: transform 0.16s ease, border-color 0.16s ease;
}

.dog-card:hover {
  transform: translateY(-2px);
  border-color: #fb923c;
}

.dog-card.featured-match {
  border-color: var(--terra);
  box-shadow: 0 0 0 2px rgba(234, 88, 12, 0.2), var(--shadow);
}

.dog-portrait-frame {
  position: relative;
  height: 152px;
  border-radius: 12px;
  border: 2px solid #0f766e;
  background: linear-gradient(155deg, #fef9c3, #fed7aa);
  display: grid;
  place-items: center;
  padding: 10px;
  overflow: hidden;
}

.dog-card.featured-match .dog-portrait-frame {
  border-color: var(--terra-bright);
  background: linear-gradient(155deg, #fef08a, #fdba74);
}

.dog-portrait-img {
  width: 118px;
  height: 118px;
  object-fit: contain;
  image-rendering: pixelated;
}

.vet-seal-badge {
  position: absolute;
  top: 8px;
  right: 8px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--emerald-soft);
  border: 1px solid var(--emerald-border);
  color: var(--emerald);
  font-size: 10.5px;
  font-weight: 800;
}

.fair-pup-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  padding: 3px 8px;
  border-radius: 999px;
  background: #fef08a;
  border: 1px solid #f59e0b;
  color: #7c2d12;
  font-size: 10.5px;
  font-weight: 900;
}

.dog-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.dog-head h3 {
  margin: 0;
  font-size: 18px;
  font-weight: 900;
}

.dog-meta {
  font-size: 12.5px;
  color: var(--ink-muted);
  font-weight: 600;
}

.dog-blurb {
  margin: 0;
  font-size: 13px;
  color: var(--ink);
}

/* Q2 Variant Highlight Boxes */
.highlight-box {
  border-radius: 11px;
  padding: 9px 11px;
  font-size: 12px;
}

.highlight-box.why-match {
  background: #fff7ed;
  border: 1.5px solid #fdba74;
}

.match-bar-head {
  display: flex;
  justify-content: space-between;
  font-weight: 900;
  color: #9a3412;
  margin-bottom: 5px;
}

.match-bar-track {
  height: 8px;
  border-radius: 999px;
  background: #ffedd5;
  overflow: hidden;
  margin-bottom: 6px;
}

.match-bar-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #ea580c, #16a34a);
  transition: width 0.35s ease;
}

.highlight-box.vet-ready {
  background: #ecfdf5;
  border: 1.5px solid #6ee7b7;
  color: #065f46;
}

.highlight-box.vet-ready code {
  display: inline-block;
  margin-top: 3px;
  padding: 2px 6px;
  border-radius: 6px;
  background: #ffffff;
  border: 1px solid #a7f3d0;
  font-size: 11px;
  font-weight: 800;
}

.highlight-box.meet-now {
  background: #eff6ff;
  border: 1.5px solid #93c5fd;
  color: #1e3a8a;
}

.dog-actions {
  margin-top: auto;
  display: flex;
  gap: 7px;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 42px;
  padding: 8px 14px;
  border-radius: 999px;
  border: 1.5px solid transparent;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;
  text-decoration: none;
  transition: transform 0.14s ease, filter 0.14s ease, background 0.14s ease;
}

.btn:hover {
  transform: translateY(-1px);
  filter: brightness(1.04);
}

.btn-primary {
  background: var(--terra);
  color: #ffffff;
  flex: 1;
}

.btn-primary.booked {
  background: #15803d;
}

.btn-secondary {
  background: var(--cream-2);
  border-color: var(--border-strong);
  color: var(--ink);
}

.btn-emerald {
  background: #0f766e;
  color: #ffffff;
}

/* Panels */
.panel {
  background: var(--cream-card);
  border: 2px solid var(--border);
  border-radius: var(--radius);
  padding: 20px;
  box-shadow: var(--shadow);
}

/* Matchmaker Quiz Variants */
.quiz-variant-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 18px;
}

.quiz-cards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 12px;
  margin-top: 14px;
}

.quiz-option-card {
  text-align: left;
  padding: 16px;
  border-radius: 14px;
  border: 2px solid var(--border);
  background: var(--cream);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 108px;
  transition: transform 0.14s ease, border-color 0.14s ease, background 0.14s ease;
}

.quiz-option-card:hover {
  border-color: var(--terra);
  background: var(--terra-soft);
  transform: translateY(-2px);
}

.quiz-option-emoji {
  font-size: 26px;
}

.slider-group {
  display: grid;
  gap: 16px;
  margin: 14px 0 20px;
}

.slider-row {
  background: var(--cream);
  border: 1.5px solid var(--border);
  border-radius: 12px;
  padding: 12px 14px;
}

.slider-head {
  display: flex;
  justify-content: space-between;
  font-weight: 800;
  font-size: 13.5px;
  margin-bottom: 6px;
}

.slider-row input[type="range"] {
  width: 100%;
  accent-color: var(--terra);
  cursor: pointer;
  height: 24px;
}

.slider-ends {
  display: flex;
  justify-content: space-between;
  font-size: 11.5px;
  color: var(--ink-muted);
  font-weight: 600;
}

.chat-log {
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: var(--cream);
  border: 1.5px solid var(--border);
  border-radius: 14px;
  padding: 14px;
  margin-bottom: 14px;
  max-height: 360px;
  overflow-y: auto;
}

.chat-bubble {
  max-width: 82%;
  padding: 10px 14px;
  border-radius: 14px;
  font-size: 13.5px;
  font-weight: 600;
}

.chat-bubble.bot {
  align-self: flex-start;
  background: #ffffff;
  border: 1.5px solid var(--border);
}

.chat-bubble.user {
  align-self: flex-end;
  background: var(--terra);
  color: #ffffff;
}

.match-result-card {
  display: flex;
  flex-wrap: wrap;
  gap: 18px;
  align-items: center;
  padding: 18px;
  border-radius: 16px;
  background: linear-gradient(135deg, #fff7ed, #fef3c7);
  border: 2px solid var(--terra);
  margin-top: 16px;
}

.match-result-portrait {
  width: 132px;
  height: 132px;
  border-radius: 14px;
  border: 2px solid var(--terra);
  background: #ffffff;
  padding: 8px;
  object-fit: contain;
  image-rendering: pixelated;
  flex: none;
}

.match-result-info {
  flex: 1 1 240px;
}

.match-result-info h3 {
  margin: 0 0 6px;
  font-size: 22px;
}

/* Vet Passports */
.vet-layout {
  display: grid;
  grid-template-columns: 280px 1fr;
  gap: 18px;
}

.vet-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 560px;
  overflow-y: auto;
  padding-right: 4px;
}

.vet-list-btn {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 12px;
  border: 1.5px solid var(--border);
  background: var(--cream);
  cursor: pointer;
  text-align: left;
  min-height: 52px;
}

.vet-list-btn.active {
  border-color: #0f766e;
  background: #ecfdf5;
}

.vet-thumb {
  width: 38px;
  height: 38px;
  border-radius: 8px;
  border: 1.5px solid #0f766e;
  background: #fef9c3;
  object-fit: contain;
  image-rendering: pixelated;
  flex: none;
}

.passport-card {
  border: 2px solid #0f766e;
  border-radius: 16px;
  overflow: hidden;
  background: #ffffff;
}

.passport-head {
  background: linear-gradient(135deg, #065f46, #0d9488);
  color: #ffffff;
  padding: 16px 20px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.passport-body {
  padding: 18px 20px;
  display: grid;
  gap: 16px;
}

.passport-top {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  align-items: center;
}

.vaccine-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 10px;
}

.vaccine-item {
  padding: 10px 12px;
  border-radius: 12px;
  background: #ecfdf5;
  border: 1.5px solid #6ee7b7;
  color: #065f46;
  font-size: 13px;
  font-weight: 700;
}

/* Foster Fair */
.fair-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
  gap: 18px;
}

.fair-card {
  background: #ffffff;
  border: 2px solid #fb923c;
  border-radius: 18px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  box-shadow: var(--shadow);
}

.fair-card .dog-portrait-frame {
  height: 176px;
  border-color: #ea580c;
}

.fair-card .dog-portrait-img {
  width: 140px;
  height: 140px;
}

/* Apply Form */
.apply-grid {
  display: grid;
  grid-template-columns: 1.2fr 0.8fr;
  gap: 20px;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.field.full {
  grid-column: 1 / -1;
}

.field label {
  font-size: 12.5px;
  font-weight: 800;
  color: var(--ink);
}

.field input, .field select, .field textarea {
  min-height: 44px;
  padding: 9px 12px;
  border-radius: 10px;
  border: 1.5px solid var(--border-strong);
  background: var(--cream);
  font-size: 14px;
}

.field-error {
  color: #b91c1c;
  font-size: 12px;
  font-weight: 700;
}

/* Map & Donate */
.map-donate-layout {
  display: grid;
  grid-template-columns: 1.35fr 0.65fr;
  gap: 18px;
}

.map-viewport {
  position: relative;
  height: 360px;
  border-radius: 16px;
  border: 2px solid var(--border-strong);
  overflow: hidden;
  background: #f4f1ea;
  user-select: none;
  touch-action: none;
  cursor: grab;
}

.map-viewport.dragging {
  cursor: grabbing;
}

.map-offline-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.map-tiles-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.map-tile {
  position: absolute;
  top: 0;
  left: 0;
  width: 256px;
  height: 256px;
  opacity: 0;
  transition: opacity 0.25s ease;
}

.map-tile.loaded {
  opacity: 1;
}

.map-pins-layer {
  position: absolute;
  inset: 0;
  z-index: 5;
  pointer-events: none;
}

.geo-pin {
  position: absolute;
  transform: translate(-50%, -100%);
  pointer-events: auto;
  border: 0;
  background: transparent;
  padding: 0;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.geo-pin-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: 999px;
  background: #ffffff;
  border: 2px solid #0f766e;
  color: #134e4a;
  font-size: 11.5px;
  font-weight: 900;
  white-space: nowrap;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.22);
}

.geo-pin.mia .geo-pin-pill {
  border-color: #ea580c;
  color: #9a3412;
}

.geo-pin.selected .geo-pin-pill {
  background: #0f766e;
  color: #ffffff;
}

.geo-pin.mia.selected .geo-pin-pill {
  background: #ea580c;
  color: #ffffff;
}

.map-controls {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 8;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.map-ctrl-btn {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 1.5px solid var(--border-strong);
  background: rgba(255, 255, 255, 0.95);
  font-weight: 900;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.14);
}

.map-attrib {
  position: absolute;
  left: 10px;
  bottom: 8px;
  z-index: 8;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.88);
  font-size: 10.5px;
  font-weight: 700;
  color: #475569;
}

.donate-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: linear-gradient(160deg, #fff7ed, #ecfdf5);
  border: 2px solid #6ee7b7;
  border-radius: 16px;
  padding: 18px;
}

.donate-amount {
  font-size: 34px;
  font-weight: 900;
  color: #065f46;
  line-height: 1;
}

.donate-btns {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.donate-toast {
  padding: 9px 11px;
  border-radius: 10px;
  background: #d1fae5;
  border: 1px solid #6ee7b7;
  color: #065f46;
  font-size: 12.5px;
  font-weight: 800;
}

/* Modal */
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: rgba(15, 23, 42, 0.65);
  display: grid;
  place-items: center;
  padding: 16px;
}

.modal-card {
  width: 100%;
  max-width: 460px;
  background: #ffffff;
  border: 2px solid var(--terra);
  border-radius: 20px;
  padding: 22px;
  text-align: center;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
}

.modal-card img {
  width: 112px;
  height: 112px;
  margin: 0 auto 12px;
  border-radius: 14px;
  border: 2px solid var(--terra);
  background: #fef3c7;
  padding: 6px;
  object-fit: contain;
  image-rendering: pixelated;
}

/* Footer */
.site-footer {
  border-top: 2px solid var(--border);
  background: var(--cream-2);
  padding: 22px 18px;
  text-align: center;
  font-size: 13px;
  color: var(--ink-muted);
}

.site-footer a {
  color: var(--terra);
  font-weight: 900;
  text-decoration: none;
}

.site-footer a:hover {
  text-decoration: underline;
}

@media (max-width: 860px) {
  .vet-layout, .apply-grid, .map-donate-layout {
    grid-template-columns: 1fr;
  }
  .form-grid {
    grid-template-columns: 1fr;
  }
}
`;

const APP_JS = `(function () {
  "use strict";

  const CFG = Object.assign(
    {
      locale: "en",
      heroName: "Nick",
      heroId: "alex",
      brain: "Gemini 4 Carbon",
      effort: "high",
      quizStyle: "quick_cards",
      cardHighlight: "why_match",
      matchedDog: "mia",
      barrio: "all",
      donationTotal: 45,
      prompts: [],
    },
    window.__PAWS_CONFIG__ || {},
  );

  try {
    const sp = new URLSearchParams(window.location.search);
    const q1 = sp.get("q1");
    const q2 = sp.get("q2");
    const qLang = sp.get("lang");
    if (q1 === "quick_cards" || q1 === "sliders" || q1 === "chat_wizard") CFG.quizStyle = q1;
    if (q2 === "why_match" || q2 === "vet_ready" || q2 === "meet_now") CFG.cardHighlight = q2;
    if (qLang === "en" || qLang === "es" || qLang === "val") CFG.locale = qLang;
  } catch {
    // ignore invalid URL environments
  }

  const BARRIOS = {
    carmen: {
      id: "carmen",
      name: { en: "El Carmen", es: "El Carmen", val: "El Carme" },
      lat: 39.4789,
      lng: -0.3813,
      count: 10,
    },
    turia: {
      id: "turia",
      name: { en: "Jardín del Turia", es: "Jardín del Turia", val: "Jardí del Túria" },
      lat: 39.4735,
      lng: -0.3685,
      count: 13,
    },
    ruzafa: {
      id: "ruzafa",
      name: { en: "Ruzafa", es: "Ruzafa", val: "Russafa" },
      lat: 39.4619,
      lng: -0.3736,
      count: 12,
    },
    ciutat: {
      id: "ciutat",
      name: { en: "Ciutat de les Arts", es: "Ciudad de las Artes", val: "Ciutat de les Arts" },
      lat: 39.4549,
      lng: -0.3505,
      count: 8,
      hasMia: true,
    },
  };

  const CANONICAL_DOGS = [
    {
      id: "mia",
      name: "Mia",
      image: "./images/dog-happy.webp",
      altImage: "./images/dog-idle.webp",
      breed: { en: "Bichon Maltese", es: "Bichón maltés", val: "Bichon maltés" },
      age: { en: "1 yr", es: "1 año", val: "1 any" },
      size: "small",
      barrio: "ciutat",
      chipId: "ES-941000028471",
      matchPct: 99,
      energy: 42,
      space: 28,
      cuddle: 96,
      slot: "17:30 CET",
      weight: "4.2 kg",
      blurb: {
        en: "Paw healed by Dr. Carmen. Gentle, bright-eyed, and happiest curling up near sunny windows.",
        es: "Patita curada por la Dra. Carmen. Cariñosa, alegre y feliz en cafés tranquilos y tardes soleadas.",
        val: "Pateta curada per la Dra. Carmen. Carinyosa, alegre i feliç en cafès tranquils i vesprades assolellades.",
      },
      why: {
        en: "Apartment-friendly cuddle buddy with calm social manners.",
        es: "Compañera ideal de piso, muy cariñosa y tranquila en paseos.",
        val: "Companyera ideal de pis, molt carinyosa i tranquil·la en passejos.",
      },
      vetNote: {
        en: "Front-left paw bandage removed cleanly. Full mobility restored, cleared for adoption.",
        es: "Vendaje de patita retirado con éxito. Movilidad completa y alta veterinaria.",
        val: "Embenat de la pateta retirat amb èxit. Mobilitat completa i alta veterinària.",
      },
    },
    {
      id: "canela",
      name: "Canela",
      image: "./images/dog-canela.webp",
      breed: { en: "Valencian Podenco", es: "Podenco valenciano", val: "Podenc valencià" },
      age: { en: "2 yrs", es: "2 años", val: "2 anys" },
      size: "medium",
      barrio: "carmen",
      chipId: "ES-941000034882",
      matchPct: 96,
      energy: 78,
      space: 58,
      cuddle: 82,
      slot: "18:00 CET",
      weight: "11.4 kg",
      blurb: {
        en: "Cinnamon coat and amber eyes; loves plaza strolls through El Carmen and sunny terraces.",
        es: "Pelaje canela y ojos ámbar; adora pasear por las plazas de El Carmen y terrazas soleadas.",
        val: "Pelatge canyella i ulls ambre; adora passejar per les places d'El Carme i terrasses assolellades.",
      },
      why: {
        en: "Loves daily brisk walks and curious exploration around historic plazas.",
        es: "Ideal si disfrutas paseos diarios activos por plazas y calles.",
        val: "Ideal si disfrutes passejos diaris actius per places i carrers.",
      },
      vetNote: {
        en: "All RIVIA vaccines up to date. Lean athletic build, negative Leishmania screening.",
        es: "Vacunas RIVIA al día. Excelente salud atlética y test Leishmania negativo.",
        val: "Vacunes RIVIA al dia. Excel·lent salut atlètica i test Leishmània negatiu.",
      },
    },
    {
      id: "toby",
      name: "Toby",
      image: "./images/dog-toby.webp",
      breed: { en: "Golden Mix", es: "Mestizo Golden", val: "Mestís Golden" },
      age: { en: "3 yrs", es: "3 años", val: "3 anys" },
      size: "large",
      barrio: "turia",
      chipId: "ES-941000031109",
      matchPct: 97,
      energy: 86,
      space: 84,
      cuddle: 90,
      slot: "18:30 CET",
      weight: "24.8 kg",
      blurb: {
        en: "Loyal golden buddy who thrives on morning jogs along Jardín del Turia and family picnics.",
        es: "Compañero noble que disfruta trotar por el Jardín del Turia y tardes de parque en familia.",
        val: "Company noble que disfruta trotar pel Jardí del Túria i vesprades de parc en família.",
      },
      why: {
        en: "Best match for active Turia Park runners and outdoor weekend families.",
        es: "Mejor afinidad para deportistas del Turia y familias con escapadas al aire libre.",
        val: "Millor afinitat per a esportistes del Túria i famílies actives.",
      },
      vetNote: {
        en: "Strong joints and heart auscultation normal. Microchipped and neutered.",
        es: "Articulaciones fuertes y corazón sano. Con microchip RIVIA y esterilizado.",
        val: "Articulacions fortes i cor sa. Amb microxip RIVIA i esterilitzat.",
      },
    },
    {
      id: "luna",
      name: "Luna",
      image: "./images/dog-luna.webp",
      breed: { en: "Silver Galgo Mix", es: "Galgo mestizo", val: "Llebrer mestís" },
      age: { en: "3 yrs", es: "3 años", val: "3 anys" },
      size: "large",
      barrio: "ruzafa",
      chipId: "ES-941000036415",
      matchPct: 95,
      energy: 50,
      space: 45,
      cuddle: 88,
      slot: "19:00 CET",
      weight: "21.0 kg",
      blurb: {
        en: "Graceful couch-loving galgo who enjoys gentle twilight walks through Ruzafa.",
        es: "Galgo elegante y serena, amante de las siestas en sofá y paseos tranquilos por Ruzafa.",
        val: "Llebrer elegant i serena, amant de les migdiades en sofà i passejos tranquils per Russafa.",
      },
      why: {
        en: "Surprisingly calm indoor companion who naps 16 hours a day.",
        es: "Compañera muy tranquila en casa con un carácter dulce y silencioso.",
        val: "Companyera molt tranquil·la a casa amb un caràcter dolç i silenciós.",
      },
      vetNote: {
        en: "Dental check spotless. Calm on leash, fully vaccinated under RIVIA.",
        es: "Revisión dental impecable. Pasea sin tirar y vacunación RIVIA completa.",
        val: "Revisió dental impecable. Passeja sense tirar i vacunació RIVIA completa.",
      },
    },
    {
      id: "bruno",
      name: "Bruno",
      image: "./images/dog-bruno.webp",
      breed: { en: "Podenco pup", es: "Cachorro podenco", val: "Cadell podenc" },
      age: { en: "4 mo", es: "4 meses", val: "4 mesos" },
      size: "small",
      barrio: "turia",
      chipId: "ES-941000039104",
      matchPct: 94,
      energy: 82,
      space: 62,
      cuddle: 85,
      slot: "17:00 CET",
      weight: "5.1 kg",
      fairPup: true,
      blurb: {
        en: "Playful Turia Park Fair rescue puppy who already sits for carrot treats.",
        es: "Cachorro rescatado en la Feria del Turia; ya se sienta cuando ve premios.",
        val: "Cadell rescatat en la Fira del Túria; ja s'asseu quan veu premis.",
      },
      why: {
        en: "Fast learner ready for foster-to-adopt puppy training.",
        es: "Aprende muy rápido, ideal para acogida con opción a adopción.",
        val: "Aprén molt ràpid, ideal per a acollida amb opció a adopció.",
      },
      vetNote: {
        en: "Puppy booster #2 complete. Dewormed and thriving at Turia Fair foster check.",
        es: "Segunda dosis de cachorro lista. Desparasitado y muy activo.",
        val: "Segona dosi de cadell llesta. Desparasitat i molt actiu.",
      },
    },
    {
      id: "chispa",
      name: "Chispa",
      image: "./images/dog-chispa.webp",
      breed: { en: "Bodeguero mix", es: "Cruce bodeguero", val: "Mestissa bodeguera" },
      age: { en: "5 mo", es: "5 meses", val: "5 mesos" },
      size: "small",
      barrio: "ruzafa",
      chipId: "ES-941000039218",
      matchPct: 93,
      energy: 74,
      space: 40,
      cuddle: 89,
      slot: "17:45 CET",
      weight: "4.8 kg",
      fairPup: true,
      blurb: {
        en: "Sparky little explorer rescued at the Turia Fair who adores squeaky toys.",
        es: "Pequeña exploradora rescatada en la Feria del Turia; le encantan los juegos.",
        val: "Xicoteta exploradora rescatada en la Fira del Túria; li encanten els jocs.",
      },
      why: {
        en: "Compact, clever, and great with kids and apartment life.",
        es: "Pequeña, lista y genial para familias en piso.",
        val: "Xicoteta, llesta i genial per a famílies en pis.",
      },
      vetNote: {
        en: "Microchipped at Turia Fair clinic tent. Puppy polyvalent complete.",
        es: "Microchip colocado en la carpa de la Feria del Turia. Polivalente completa.",
        val: "Microxip col·locat en la carpa de la Fira del Túria. Polivalent completa.",
      },
    },
    {
      id: "naranjito",
      name: "Naranjito",
      image: "./images/dog-naranjito.webp",
      breed: { en: "Golden spaniel", es: "Spaniel dorado", val: "Spaniel daurat" },
      age: { en: "3 mo", es: "3 meses", val: "3 mesos" },
      size: "small",
      barrio: "carmen",
      chipId: "ES-941000039331",
      matchPct: 96,
      energy: 60,
      space: 35,
      cuddle: 95,
      slot: "18:15 CET",
      weight: "3.9 kg",
      fairPup: true,
      blurb: {
        en: "Fluffy Valencia-orange pup from the Turia Fair who falls asleep in warm laps.",
        es: "Cachorro dorado como las naranjas de Valencia; adora dormir en brazos.",
        val: "Cadell daurat com les taronges de València; adora dormir en braços.",
      },
      why: {
        en: "Sweetest lap-warmer puppy for cozy El Carmen homes.",
        es: "El cachorro más tierno para hogares acogedores.",
        val: "El cadell més tendre per a llars acollidores.",
      },
      vetNote: {
        en: "Healthy appetite and glossy coat. Cleared for foster or permanent family.",
        es: "Excelente apetito y pelaje sano. Apto para acogida o adopción.",
        val: "Excel·lent apetit i pelatge sa. Apte per a acollida o adopció.",
      },
    },
  ];

  // Generate 36 more authentic Valencia shelter dogs so total = 43 and barrio totals match:
  // carmen=10 (has 2 canonical -> +8), turia=13 (has 2 -> +11), ruzafa=12 (has 2 -> +10), ciutat=8 (has 1 -> +7) => 7 + 36 = 43!
  const EXTRA_SPECS = [
    ["Sol", "carmen", "small", 2, "./images/dog-idle.webp", "Terrier Mix", "Mestizo Terrier", "Mestís Terrier"],
    ["Coco", "carmen", "medium", 4, "./images/dog-canela.webp", "Podenco Mix", "Cruce Podenco", "Mestís Podenc"],
    ["Kira", "carmen", "medium", 3, "./images/dog-luna.webp", "Spanish Water Dog", "Perro de Agua", "Gos d'Aigua"],
    ["Lola", "carmen", "small", 5, "./images/dog-chispa.webp", "Bodeguero", "Bodeguero Andaluz", "Bodeguer"],
    ["Milo", "carmen", "large", 2, "./images/dog-toby.webp", "Labrador Mix", "Mestizo Labrador", "Mestís Labrador"],
    ["Duna", "carmen", "medium", 1, "./images/dog-bruno.webp", "Breton Spaniel", "Epagneul Bretón", "Epagneul Bretó"],
    ["Pepa", "carmen", "small", 6, "./images/dog-naranjito.webp", "Cocker Mix", "Mestiza Cocker", "Mestissa Cocker"],
    ["Nico", "carmen", "medium", 3, "./images/dog-happy.webp", "Poodle Mix", "Cruce Caniche", "Mestís Canitx"],

    ["Rocky", "turia", "large", 4, "./images/dog-toby.webp", "Shepherd Mix", "Mestizo Pastor", "Mestís Pastor"],
    ["Simba", "turia", "large", 2, "./images/dog-canela.webp", "Golden Retriever Mix", "Cruce Golden", "Mestís Golden"],
    ["Nala", "turia", "medium", 3, "./images/dog-luna.webp", "Husky Mix", "Mestiza Husky", "Mestissa Husky"],
    ["Thor", "turia", "large", 5, "./images/dog-toby.webp", "Mastiff Mix", "Mestizo Mastín", "Mestís Mastí"],
    ["Leo", "turia", "medium", 2, "./images/dog-bruno.webp", "Beagle Mix", "Mestizo Beagle", "Mestís Beagle"],
    ["Gala", "turia", "large", 4, "./images/dog-luna.webp", "Galgo Español", "Galgo Español", "Llebrer Espanyol"],
    ["Otto", "turia", "medium", 3, "./images/dog-canela.webp", "Boxer Mix", "Mestizo Bóxer", "Mestís Bòxer"],
    ["Hugo", "turia", "small", 2, "./images/dog-chispa.webp", "Jack Russell Mix", "Cruce Jack Russell", "Mestís Jack Russell"],
    ["Tango", "turia", "large", 3, "./images/dog-toby.webp", "Pointer Mix", "Mestizo Pointer", "Mestís Pointer"],
    ["Bosco", "turia", "medium", 5, "./images/dog-bruno.webp", "Collie Mix", "Mestizo Collie", "Mestís Collie"],
    ["Fito", "turia", "small", 1, "./images/dog-naranjito.webp", "Dachshund Mix", "Mestizo Teckel", "Mestís Teckel"],

    ["Max", "ruzafa", "medium", 3, "./images/dog-toby.webp", "Border Collie Mix", "Mestizo Border Collie", "Mestís Border Collie"],
    ["Lucas", "ruzafa", "small", 2, "./images/dog-idle.webp", "Bichon Mix", "Mestizo Bichón", "Mestís Bichon"],
    ["Bimba", "ruzafa", "small", 4, "./images/dog-chispa.webp", "Ratonero Valenciano", "Ratonero Valenciano", "Gos Rater Valencià"],
    ["Maya", "ruzafa", "medium", 2, "./images/dog-canela.webp", "Podenco Ibicenco Mix", "Cruce Podenco", "Mestís Podenc"],
    ["Zeus", "ruzafa", "large", 5, "./images/dog-luna.webp", "Greyhound Mix", "Mestizo Galgo", "Mestís Llebrer"],
    ["Reina", "ruzafa", "medium", 3, "./images/dog-naranjito.webp", "Spaniel Mix", "Mestiza Spaniel", "Mestissa Spaniel"],
    ["Trufa", "ruzafa", "small", 2, "./images/dog-happy.webp", "Maltese Mix", "Mestiza Maltés", "Mestissa Maltés"],
    ["Vera", "ruzafa", "medium", 4, "./images/dog-luna.webp", "Whippet Mix", "Mestiza Whippet", "Mestissa Whippet"],
    ["Moka", "ruzafa", "small", 1, "./images/dog-bruno.webp", "Pug Mix", "Mestizo Carlino", "Mestís Carlí"],
    ["Alba", "ruzafa", "medium", 3, "./images/dog-idle.webp", "Samoyed Mix", "Mestiza Samoyedo", "Mestissa Samoiede"],

    ["Choco", "ciutat", "medium", 3, "./images/dog-bruno.webp", "Chocolate Lab Mix", "Cruce Labrador", "Mestís Labrador"],
    ["Pipa", "ciutat", "small", 2, "./images/dog-chispa.webp", "Ratonero Mix", "Mestiza Ratonero", "Mestissa Rater"],
    ["Greta", "ciutat", "large", 4, "./images/dog-luna.webp", "Shepherd Galgo Mix", "Mestiza Pastor Galgo", "Mestissa Pastor"],
    ["Pancho", "ciutat", "small", 5, "./images/dog-naranjito.webp", "Cavalier Mix", "Mestizo Cavalier", "Mestís Cavalier"],
    ["Sira", "ciutat", "medium", 2, "./images/dog-canela.webp", "Podenco Andaluz", "Podenco Andaluz", "Podenc Andalús"],
    ["Olí", "ciutat", "small", 1, "./images/dog-happy.webp", "Bichon Frisé Mix", "Cruce Bichón", "Mestís Bichon"],
    ["Berta", "ciutat", "large", 3, "./images/dog-toby.webp", "Golden Mix", "Mestiza Golden", "Mestissa Golden"],
  ];

  const SLOTS = ["16:30 CET", "17:00 CET", "17:30 CET", "18:00 CET", "18:30 CET", "19:00 CET"];
  const ALL_DOGS = CANONICAL_DOGS.concat(
    EXTRA_SPECS.map(function (row, idx) {
      const id = row[0].toLowerCase().replace(/[^a-z0-9]/g, "") + "-" + (idx + 8);
      const yrs = row[3];
      const size = row[2];
      const energy = size === "large" ? 76 + (idx % 16) : size === "medium" ? 56 + (idx % 20) : 34 + (idx % 22);
      const space = size === "large" ? 78 : size === "medium" ? 54 : 30;
      const cuddle = 76 + (idx % 20);
      return {
        id: id,
        name: row[0],
        image: row[4],
        breed: { en: row[5], es: row[6], val: row[7] },
        age: {
          en: yrs === 1 ? "1 yr" : yrs + " yrs",
          es: yrs === 1 ? "1 año" : yrs + " años",
          val: yrs === 1 ? "1 any" : yrs + " anys",
        },
        size: size,
        barrio: row[1],
        chipId: "ES-94100004" + String(1010 + idx * 17),
        matchPct: 88 + (idx % 10),
        energy: energy,
        space: space,
        cuddle: cuddle,
        slot: SLOTS[idx % SLOTS.length],
        weight: size === "large" ? (20 + (idx % 8)) + ".2 kg" : size === "medium" ? (11 + (idx % 6)) + ".5 kg" : (4 + (idx % 4)) + ".6 kg",
        blurb: {
          en: "Friendly Valencia shelter rescue ready for daily walks and a warm home.",
          es: "Perro rescatado en Valencia, sociable y listo para paseos diarios y un hogar.",
          val: "Gos rescatat a València, sociable i llest per a passejos diaris i una llar.",
        },
        why: {
          en: size === "small" ? "Great apartment temperament & affectionate daily routine." : size === "medium" ? "Balanced neighborhood walker & cheerful companion." : "Energetic park partner who loves Turia green trails.",
          es: size === "small" ? "Ideal para piso y muy cariñoso en el día a día." : size === "medium" ? "Paseador equilibrado y compañero alegre de barrio." : "Compañero activo perfecto para rutas por el Turia.",
          val: size === "small" ? "Ideal per a pis i molt carinyós en el dia a dia." : size === "medium" ? "Passejador equilibrat i company alegre de barri." : "Company actiu perfecte per a rutes pel Túria.",
        },
        vetNote: {
          en: "Examined by Dr. Carmen at Clínica Vet Turia. Full RIVIA vaccination & deworming complete.",
          es: "Revisado por la Dra. Carmen en Clínica Vet Turia. Vacunación RIVIA y desparasitación completas.",
          val: "Revisat per la Dra. Carmen en Clínica Vet Túria. Vacunació RIVIA i desparasitació completes.",
        },
      };
    }),
  );

  const I18N = {
    en: {
      brand: "Paws Valencia",
      brandSub: "v1.0 LIVE · 43/43 RIVIA Vet Verified · WCAG AA",
      liveBadge: "● Live in Valencia",
      tabs: {
        dogs: "Dogs",
        quiz: "Matchmaker Quiz",
        vet: "Vet Passports",
        foster: "Foster (+3 Fair)",
        apply: "Apply",
        map: "Barrio Map & €",
      },
      builtBy: "Built by",
      brainLabel: "Brain",
      quizLabel: "Quiz",
      cardLabel: "Card Focus",
      dogsTitle: "Valencia Shelter Dogs (43)",
      dogsSub: "Every dog is microchipped, vaccinated, and verified by Dr. Carmen.",
      searchPlaceholder: "Search by name, breed, barrio, or RIVIA chip…",
      allBarrios: "All Barrios",
      allSizes: "All sizes",
      small: "Small",
      medium: "Medium",
      large: "Large",
      cardFocusLabel: "Card Highlight:",
      hlWhy: "★ Why You Match",
      hlVet: "✓ Vet Ready First",
      hlMeet: "⚡ Meet Today",
      vetVerified: "✓ RIVIA Vet Verified",
      fairPup: "🎪 Turia Fair",
      matchSuffix: "% Match",
      whyPrefix: "Why you match:",
      vetReadyTitle: "Dr. Carmen RIVIA Seal",
      vetReadySub: "Rabies + Polyvalent + Dewormed · Ready now",
      meetTodayPrefix: "Meet Today in",
      meetApplyBtn: "Meet / Apply",
      bookedBtn: "✓ Visit Booked",
      passportBtn: "Vet Passport",
      showingOf: function (n) { return "Showing " + n + " of 43 shelter dogs"; },
      quizTitle: "Valencia Matchmaker Quiz",
      quizSub: "All 3 quiz styles work live — defaulting to the one you designed.",
      qStyleCards: "Visual Cards",
      qStyleSliders: "Lifestyle Sliders",
      qStyleChat: "Chat Wizard",
      restartQuiz: "Restart Quiz",
      yourTopMatch: "Your Top Valencia Match",
      applyForDog: "Apply to Meet",
      slidersSpace: "Home Space",
      slidersSpaceLo: "Cozy Apartment",
      slidersSpaceHi: "Garden House",
      slidersEnergy: "Daily Walk Energy",
      slidersEnergyLo: "Easy Strolls",
      slidersEnergyHi: "Turia Park Runs",
      slidersCuddle: "Cuddle & Social Level",
      slidersCuddleLo: "Independent",
      slidersCuddleHi: "Velcro Cuddler",
      top3Live: "Live Top 3 Valencia Matches",
      vetTitle: "Dr. Carmen · RIVIA Vet Passports",
      vetSub: "Official clinic vaccination certificates & microchip registry for all 43 dogs.",
      clinicName: "Clínica Vet Turia · Valencia",
      chipLabel: "RIVIA Microchip",
      statusCleared: "✓ Cleared for Adoption",
      vaccines: ["✓ Rabies Vaccine", "✓ DHPPi-L Polyvalent", "✓ Leishmania Negative", "✓ Deworming & Flea Shield"],
      fosterTitle: "Turia Park Fair · +3 Newly Rescued Puppies",
      fosterSub: "Bruno, Chispa & Naranjito arrived at the Sunday rescue fair. Foster or adopt today!",
      fosterCta: "Foster This Pup",
      fosterKit: "Includes starter leash, RIVIA check & 2-week puppy food pack.",
      applyTitle: "Adoption & Foster Application",
      applySub: "Validated +34 phone & RIVIA microchip confirmation — direct to Elena's shelter desk.",
      typeAdopt: "Adopt Forever",
      typeFoster: "Foster Care",
      fDog: "Choose Dog",
      fName: "Full Name",
      fEmail: "Email Address",
      fPhone: "Spanish Phone (+34)",
      fBarrio: "Your Valencia Barrio",
      fHome: "Home Type",
      fNotes: "Tell Elena about your routine",
      fRivia: "I agree to register the dog's RIVIA microchip upon adoption.",
      submitApp: "Send Application",
      errName: "Please enter your full name.",
      errEmail: "Please enter a valid email address.",
      errPhone: "Enter a valid Spanish phone starting with +34 (e.g. +34 612 345 678).",
      errRivia: "Please confirm the RIVIA microchip agreement.",
      modalTitle: "Application Confirmed!",
      modalClose: "Back to Paws Valencia",
      mapTitle: "Valencia Barrio Rescue Map & Shelter Fund",
      mapSub: "Click any Valencia barrio pin to filter dogs, and support Dr. Carmen's medical fund.",
      allPins: "Show All 43",
      viewInDogs: "Filter in Dogs Tab →",
      fundTitle: "Valencia Shelter Medical Fund",
      fundGoal: "of €500 launch goal",
      donateThanks: function (amt) { return "Thank you! +" + amt + "€ funds vaccines & microchips for Valencia's rescue dogs."; },
      footerBuilt: "Built with",
      footerBy: "by",
      footerTail: "· Paws Valencia v1.0 · Deployed via Vercel Drop",
    },
    es: {
      brand: "Huellas Valencia",
      brandSub: "v1.0 EN VIVO · 43/43 Vet RIVIA · WCAG AA",
      liveBadge: "● En vivo en Valencia",
      tabs: {
        dogs: "Perros",
        quiz: "Test Adopción",
        vet: "Pasaportes Vet",
        foster: "Acogida (+3 Feria)",
        apply: "Solicitar",
        map: "Mapa y €",
      },
      builtBy: "Creada por",
      brainLabel: "Cerebro",
      quizLabel: "Test",
      cardLabel: "Destacado",
      dogsTitle: "Perros del Refugio de Valencia (43)",
      dogsSub: "Todos con microchip RIVIA, vacunas al día y sello de la Dra. Carmen.",
      searchPlaceholder: "Buscar por nombre, raza, barrio o chip RIVIA…",
      allBarrios: "Todos los barrios",
      allSizes: "Todos",
      small: "Pequeño",
      medium: "Mediano",
      large: "Grande",
      cardFocusLabel: "Destacado en tarjeta:",
      hlWhy: "★ Por qué encajáis",
      hlVet: "✓ Vet listo primero",
      hlMeet: "⚡ Cita hoy",
      vetVerified: "✓ Vet RIVIA Verificado",
      fairPup: "🎪 Feria del Turia",
      matchSuffix: "% Afinidad",
      whyPrefix: "Por qué encajáis:",
      vetReadyTitle: "Sello RIVIA Dra. Carmen",
      vetReadySub: "Rabia + Polivalente + Desparasitado · Listo",
      meetTodayPrefix: "Cita hoy en",
      meetApplyBtn: "Conocer / Solicitar",
      bookedBtn: "✓ Cita reservada",
      passportBtn: "Pasaporte Vet",
      showingOf: function (n) { return "Mostrando " + n + " de 43 perros del refugio"; },
      quizTitle: "Test de Afinidad de Valencia",
      quizSub: "Los 3 modos funcionan en vivo — empezando por tu diseño elegido.",
      qStyleCards: "Tarjetas Visuales",
      qStyleSliders: "Controles de Vida",
      qStyleChat: "Entrevista Chat",
      restartQuiz: "Repetir Test",
      yourTopMatch: "Tu Mejor Afinidad en Valencia",
      applyForDog: "Solicitar conocer a",
      slidersSpace: "Espacio en casa",
      slidersSpaceLo: "Piso acogedor",
      slidersSpaceHi: "Casa con jardín",
      slidersEnergy: "Ritmo de paseos",
      slidersEnergyLo: "Paseos suaves",
      slidersEnergyHi: "Correr por el Turia",
      slidersCuddle: "Nivel de mimos",
      slidersCuddleLo: "Independiente",
      slidersCuddleHi: "Súper mimoso",
      top3Live: "Top 3 Afinidades en Vivo",
      vetTitle: "Dra. Carmen · Pasaportes Veterinarios RIVIA",
      vetSub: "Certificados oficiales de vacunación y microchip de los 43 perros.",
      clinicName: "Clínica Vet Turia · Valencia",
      chipLabel: "Microchip RIVIA",
      statusCleared: "✓ Apto para Adopción",
      vaccines: ["✓ Vacuna Rabia", "✓ Polivalente DHPPi-L", "✓ Test Leishmania Negativo", "✓ Desparasitación Completa"],
      fosterTitle: "Feria del Turia · +3 Cachorros Rescatados",
      fosterSub: "Bruno, Chispa y Naranjito llegaron en la feria solidaria. ¡Acoge o adopta hoy!",
      fosterCta: "Acoger a este cachorro",
      fosterKit: "Incluye correa inicial, revisión RIVIA y pienso para 2 semanas.",
      applyTitle: "Solicitud de Adopción o Acogida",
      applySub: "Validación de teléfono +34 y microchip RIVIA directo al refugio de Elena.",
      typeAdopt: "Adopción Definitiva",
      typeFoster: "Casa de Acogida",
      fDog: "Elige perro",
      fName: "Nombre completo",
      fEmail: "Correo electrónico",
      fPhone: "Teléfono (+34)",
      fBarrio: "Tu barrio en Valencia",
      fHome: "Tipo de vivienda",
      fNotes: "Cuéntale a Elena sobre tu rutina",
      fRivia: "Acepto registrar el microchip RIVIA al completar la adopción.",
      submitApp: "Enviar Solicitud",
      errName: "Escribe tu nombre completo.",
      errEmail: "Introduce un correo electrónico válido.",
      errPhone: "Introduce un teléfono español válido (+34 612 345 678).",
      errRivia: "Confirma el compromiso de registro RIVIA.",
      modalTitle: "¡Solicitud Confirmada!",
      modalClose: "Volver a Huellas Valencia",
      mapTitle: "Mapa de Barrios de Valencia y Donaciones €",
      mapSub: "Pulsa cualquier pin de Valencia para ver sus perros y apoya el fondo veterinario.",
      allPins: "Ver los 43",
      viewInDogs: "Filtrar en Perros →",
      fundTitle: "Fondo Médico del Refugio",
      fundGoal: "del objetivo de 500€",
      donateThanks: function (amt) { return "¡Gracias! +" + amt + "€ financian vacunas y microchips en Valencia."; },
      footerBuilt: "Creada con",
      footerBy: "por",
      footerTail: "· Huellas Valencia v1.0 · Publicada en Vercel Drop",
    },
    val: {
      brand: "Potes València",
      brandSub: "v1.0 EN DIRECTE · 43/43 Vet RIVIA · WCAG AA",
      liveBadge: "● En directe a València",
      tabs: {
        dogs: "Gossos",
        quiz: "Test d'Afinitat",
        vet: "Passaports Vet",
        foster: "Acollida (+3 Fira)",
        apply: "Sol·licitar",
        map: "Mapa i €",
      },
      builtBy: "Creada per",
      brainLabel: "Cervell",
      quizLabel: "Test",
      cardLabel: "Destacat",
      dogsTitle: "Gossos del Refugi de València (43)",
      dogsSub: "Tots amb microxip RIVIA, vacunes al dia i segell de la Dra. Carmen.",
      searchPlaceholder: "Cercar per nom, raça, barri o xip RIVIA…",
      allBarrios: "Tots els barris",
      allSizes: "Tots",
      small: "Xicotet",
      medium: "Mitjà",
      large: "Gran",
      cardFocusLabel: "Destacat en targeta:",
      hlWhy: "★ Per què encaixeu",
      hlVet: "✓ Vet llest primer",
      hlMeet: "⚡ Cita hui",
      vetVerified: "✓ Vet RIVIA Verificat",
      fairPup: "🎪 Fira del Túria",
      matchSuffix: "% Afinitat",
      whyPrefix: "Per què encaixeu:",
      vetReadyTitle: "Segell RIVIA Dra. Carmen",
      vetReadySub: "Ràbia + Polivalent + Desparasitat · Llest",
      meetTodayPrefix: "Cita hui en",
      meetApplyBtn: "Conéixer / Sol·licitar",
      bookedBtn: "✓ Cita reservada",
      passportBtn: "Passaport Vet",
      showingOf: function (n) { return "Mostrant " + n + " de 43 gossos del refugi"; },
      quizTitle: "Test d'Afinitat de València",
      quizSub: "Els 3 estils funcionen en directe — començant pel teu disseny triat.",
      qStyleCards: "Targetes Visuals",
      qStyleSliders: "Controls de Vida",
      qStyleChat: "Entrevista Xat",
      restartQuiz: "Repetir Test",
      yourTopMatch: "La Teua Millor Afinitat a València",
      applyForDog: "Sol·licitar conéixer",
      slidersSpace: "Espai a casa",
      slidersSpaceLo: "Pis acollidor",
      slidersSpaceHi: "Casa amb jardí",
      slidersEnergy: "Ritme de passejos",
      slidersEnergyLo: "Passejos suaus",
      slidersEnergyHi: "Córrer pel Túria",
      slidersCuddle: "Nivell d'afecte",
      slidersCuddleLo: "Independent",
      slidersCuddleHi: "Súper afectuós",
      top3Live: "Top 3 Afinitats en Directe",
      vetTitle: "Dra. Carmen · Passaports Veterinaris RIVIA",
      vetSub: "Certificats oficials de vacunació i microxip dels 43 gossos.",
      clinicName: "Clínica Vet Túria · València",
      chipLabel: "Microxip RIVIA",
      statusCleared: "✓ Apte per a Adopció",
      vaccines: ["✓ Vacuna Ràbia", "✓ Polivalent DHPPi-L", "✓ Test Leishmània Negatiu", "✓ Desparasitació Completa"],
      fosterTitle: "Fira del Túria · +3 Cadells Rescatats",
      fosterSub: "Bruno, Chispa i Naranjito van arribar en la fira solidària. Acull o adopta hui!",
      fosterCta: "Acollir aquest cadell",
      fosterKit: "Inclou corretja inicial, revisió RIVIA i pinso per a 2 setmanes.",
      applyTitle: "Sol·licitud d'Adopció o Acollida",
      applySub: "Validació de telèfon +34 i microxip RIVIA directe al refugi d'Elena.",
      typeAdopt: "Adopció Definitiva",
      typeFoster: "Casa d'Acollida",
      fDog: "Tria gos",
      fName: "Nom complet",
      fEmail: "Correu electrònic",
      fPhone: "Telèfon (+34)",
      fBarrio: "El teu barri a València",
      fHome: "Tipus d'habitatge",
      fNotes: "Conta-li a Elena la teua rutina",
      fRivia: "Accepte registrar el microxip RIVIA en completar l'adopció.",
      submitApp: "Enviar Sol·licitud",
      errName: "Escriu el teu nom complet.",
      errEmail: "Introdueix un correu electrònic vàlid.",
      errPhone: "Introdueix un telèfon vàlid (+34 612 345 678).",
      errRivia: "Confirma el compromís de registre RIVIA.",
      modalTitle: "Sol·licitud Confirmada!",
      modalClose: "Tornar a Potes València",
      mapTitle: "Mapa de Barris de València i Donacions €",
      mapSub: "Polsa qualsevol pin de València per a veure els seus gossos i recolza el fons mèdic.",
      allPins: "Veure els 43",
      viewInDogs: "Filtrar en Gossos →",
      fundTitle: "Fons Mèdic del Refugi",
      fundGoal: "de l'objectiu de 500€",
      donateThanks: function (amt) { return "Gràcies! +" + amt + "€ financen vacunes i microxips a València."; },
      footerBuilt: "Creada amb",
      footerBy: "per",
      footerTail: "· Potes València v1.0 · Publicada en Vercel Drop",
    },
  };

  const QUICK_QUESTIONS = [
    {
      q: {
        en: "1/3 · What does your ideal Valencia weekend look like?",
        es: "1/3 · ¿Cómo es tu fin de semana ideal en Valencia?",
        val: "1/3 · Com és el teu cap de setmana ideal a València?",
      },
      opts: [
        { emoji: "☕", dog: "mia", label: { en: "Sunny café in Ruzafa & cozy sofa", es: "Café tranquilo en Ruzafa y sofá", val: "Cafè tranquil a Russafa i sofà" } },
        { emoji: "🏛️", dog: "canela", label: { en: "Exploring El Carmen plazas on foot", es: "Pasear por plazas de El Carmen", val: "Passejar per places d'El Carme" } },
        { emoji: "🌳", dog: "toby", label: { en: "Morning run along Jardín del Turia", es: "Correr por el Jardín del Turia", val: "Córrer pel Jardí del Túria" } },
      ],
    },
    {
      q: {
        en: "2/3 · How much space does your home have?",
        es: "2/3 · ¿Qué espacio tienes en casa?",
        val: "2/3 · Quin espai tens a casa?",
      },
      opts: [
        { emoji: "🏙️", dog: "mia", label: { en: "Cozy city apartment", es: "Piso acogedor en ciudad", val: "Pis acollidor en ciutat" } },
        { emoji: "🪴", dog: "canela", label: { en: "Bright flat with sunny terrace", es: "Piso luminoso con terraza", val: "Pis lluminós amb terrassa" } },
        { emoji: "🏡", dog: "toby", label: { en: "Big home near parks or patio", es: "Casa amplia junto a parques", val: "Casa àmplia vora parcs" } },
      ],
    },
    {
      q: {
        en: "3/3 · Pick your favorite dog personality:",
        es: "3/3 · Elige la personalidad que más te enamora:",
        val: "3/3 · Tria la personalitat que més t'enamora:",
      },
      opts: [
        { emoji: "💛", dog: "mia", label: { en: "Sweet lap-cuddler & gentle friend", es: "Muy mimoso y dulce en casa", val: "Molt afectuós i dolç a casa" } },
        { emoji: "✨", dog: "canela", label: { en: "Curious, clever & always smiling", es: "Curioso, listo y siempre feliz", val: "Curiós, llest i sempre feliç" } },
        { emoji: "⚡", dog: "toby", label: { en: "Playful outdoor adventure buddy", es: "Compañero activo de aventuras", val: "Company actiu d'aventures" } },
      ],
    },
  ];

  const CHAT_STEPS = [
    {
      bot: {
        en: "Hola! I'm Elena from the Valencia Shelter. Are you looking for a calm indoor friend or an active outdoor buddy?",
        es: "¡Hola! Soy Elena del Refugio de Valencia. ¿Buscas un compi tranquilo de piso o un compañero activo de parque?",
        val: "Hola! Soc Elena del Refugi de València. Busques un company tranquil de pis o un company actiu de parc?",
      },
      replies: [
        { dog: "mia", text: { en: "Calm indoor cuddle friend", es: "Tranquilo y mimoso en piso", val: "Tranquil i afectuós en pis" } },
        { dog: "canela", text: { en: "Balanced walks + terraces", es: "Paseos diarios y terrazas", val: "Passejos diaris i terrasses" } },
        { dog: "toby", text: { en: "Active Turia Park runner!", es: "¡Activo para correr en el Turia!", val: "Actiu per a córrer pel Túria!" } },
      ],
    },
    {
      bot: {
        en: "Lovely! Which Valencia barrio feels most like your daily stroll?",
        es: "¡Genial! ¿Qué barrio de Valencia encaja más con tus paseos diarios?",
        val: "Genial! Quin barri de València encaixa més amb els teus passejos?",
      },
      replies: [
        { dog: "mia", text: { en: "Ciutat de les Arts / Ruzafa", es: "Ciudad de las Artes / Ruzafa", val: "Ciutat de les Arts / Russafa" } },
        { dog: "canela", text: { en: "El Carmen historic center", es: "Centro histórico de El Carmen", val: "Centre històric d'El Carme" } },
        { dog: "toby", text: { en: "Jardín del Turia green riverbed", es: "Jardín del Turia", val: "Jardí del Túria" } },
      ],
    },
    {
      bot: {
        en: "Last question — what dog size feels right for your home?",
        es: "Última pregunta: ¿qué tamaño de perro encaja mejor en tu hogar?",
        val: "Última pregunta: quina grandària de gos encaixa millor a ta casa?",
      },
      replies: [
        { dog: "mia", text: { en: "Small & easy to carry", es: "Pequeño y fácil de llevar", val: "Xicotet i fàcil de portar" } },
        { dog: "canela", text: { en: "Medium & agile", es: "Mediano y ágil", val: "Mitjà i àgil" } },
        { dog: "toby", text: { en: "Large & huggable", es: "Grande y abrazable", val: "Gran i abraçable" } },
      ],
    },
  ];

  // State
  let savedDonation = CFG.donationTotal;
  try {
    const stored = Number(window.localStorage.getItem("paws-valencia-donation-v1"));
    if (stored > savedDonation) savedDonation = stored;
  } catch {}

  const state = {
    locale: CFG.locale === "es" || CFG.locale === "val" ? CFG.locale : "en",
    tab: "dogs",
    search: "",
    barrio: CFG.barrio || "all",
    size: "all",
    cardHighlight: CFG.cardHighlight || "why_match",
    bookedDogs: {},
    quizVariant: CFG.quizStyle || "quick_cards",
    qcStep: 0,
    qcVotes: [],
    sliders: { space: 40, energy: 55, cuddle: 88 },
    chatStep: 0,
    chatVotes: [],
    chatHistory: [],
    vetDogId: CFG.matchedDog || "mia",
    applyType: "adopt",
    applyDogId: CFG.matchedDog || "mia",
    applyForm: { name: "", email: "", phone: "+34 ", barrio: "ruzafa", home: "apartment", notes: "", rivia: true },
    applyErrors: {},
    modalReceipt: null,
    mapZone: CFG.barrio || "all",
    mapCenter: { lat: 39.4675, lng: -0.367 },
    mapZoom: 13,
    donationTotal: savedDonation,
    donateToast: "",
  };

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function t() {
    return I18N[state.locale] || I18N.en;
  }

  function findDog(id) {
    for (let i = 0; i < ALL_DOGS.length; i++) {
      if (ALL_DOGS[i].id === id) return ALL_DOGS[i];
    }
    return ALL_DOGS[0];
  }

  function pickWinner(votes) {
    const counts = { mia: 0, canela: 0, toby: 0 };
    votes.forEach(function (v) { if (counts[v] != null) counts[v]++; });
    if (counts.canela >= counts.mia && counts.canela >= counts.toby && counts.canela > 0) return findDog("canela");
    if (counts.toby >= counts.mia && counts.toby >= counts.canela && counts.toby > 0) return findDog("toby");
    return findDog("mia");
  }

  function computeSliderMatches() {
    const s = state.sliders;
    return ALL_DOGS.slice(0, 7)
      .map(function (dog) {
        const diff = (Math.abs(dog.space - s.space) + Math.abs(dog.energy - s.energy) + Math.abs(dog.cuddle - s.cuddle)) / 3;
        const score = Math.max(72, Math.min(99, Math.round(100 - diff * 0.48)));
        return { dog: dog, score: score };
      })
      .sort(function (a, b) { return b.score - a.score; })
      .slice(0, 3);
  }

  // Web Mercator helpers for Valencia Slippy Map
  const TILE_SIZE = 256;
  function project(lat, lng, zoom) {
    const scale = TILE_SIZE * Math.pow(2, zoom);
    const x = ((lng + 180) / 360) * scale;
    const sinLat = Math.sin((lat * Math.PI) / 180);
    const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
    return { x: x, y: y };
  }
  function unproject(x, y, zoom) {
    const scale = TILE_SIZE * Math.pow(2, zoom);
    const lng = (x / scale) * 360 - 180;
    const n = Math.PI - (2 * Math.PI * y) / scale;
    const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
    return { lat: lat, lng: lng };
  }
  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function renderDogCard(dog) {
    const copy = t();
    const loc = state.locale;
    const barrioName = BARRIOS[dog.barrio].name[loc];
    const isBooked = Boolean(state.bookedDogs[dog.id]);
    const isFeatured = dog.id === CFG.matchedDog;

    let highlightHtml = "";
    if (state.cardHighlight === "why_match") {
      highlightHtml =
        '<div class="highlight-box why-match">' +
        '<div class="match-bar-head"><span>★ ' + esc(copy.whyPrefix) + '</span><span>' + dog.matchPct + esc(copy.matchSuffix) + "</span></div>" +
        '<div class="match-bar-track"><div class="match-bar-fill" style="width:' + dog.matchPct + '%"></div></div>' +
        "<div>" + esc(dog.why[loc]) + "</div></div>";
    } else if (state.cardHighlight === "vet_ready") {
      highlightHtml =
        '<div class="highlight-box vet-ready">' +
        "<strong>✓ " + esc(copy.vetReadyTitle) + "</strong><div>" + esc(copy.vetReadySub) + "</div>" +
        "<code>" + esc(dog.chipId) + "</code></div>";
    } else {
      highlightHtml =
        '<div class="highlight-box meet-now">' +
        "<strong>⚡ " + esc(copy.meetTodayPrefix) + " " + esc(barrioName) + " · " + esc(dog.slot) + "</strong>" +
        "<div>" + esc(dog.chipId) + " · " + esc(copy.vetVerified) + "</div></div>";
    }

    return (
      '<article class="dog-card' + (isFeatured ? " featured-match" : "") + '" data-dog-id="' + esc(dog.id) + '">' +
      '<div class="dog-portrait-frame">' +
      (dog.fairPup ? '<span class="fair-pup-badge">' + esc(copy.fairPup) + "</span>" : "") +
      '<span class="vet-seal-badge">' + esc(copy.vetVerified) + "</span>" +
      '<img src="' + esc(dog.image) + '" alt="' + esc(dog.name) + '" class="dog-portrait-img" loading="lazy">' +
      "</div>" +
      '<div class="dog-head"><h3>' + esc(dog.name) + '</h3><span class="dog-meta">' + esc(dog.age[loc]) + "</span></div>" +
      '<div class="dog-meta">' + esc(dog.breed[loc]) + " · 📍 " + esc(barrioName) + "</div>" +
      '<p class="dog-blurb">' + esc(dog.blurb[loc]) + "</p>" +
      highlightHtml +
      '<div class="dog-actions">' +
      '<button type="button" class="btn btn-primary' + (isBooked ? " booked" : "") + '" data-action="book-dog" data-dog="' + esc(dog.id) + '">' +
      esc(isBooked ? copy.bookedBtn : copy.meetApplyBtn) +
      "</button>" +
      '<button type="button" class="btn btn-secondary" data-action="open-vet" data-dog="' + esc(dog.id) + '">' +
      esc(copy.passportBtn) +
      "</button></div></article>"
    );
  }

  function renderDogsTab() {
    const copy = t();
    const loc = state.locale;
    const q = state.search.trim().toLowerCase();
    const filtered = ALL_DOGS.filter(function (d) {
      if (state.barrio !== "all" && d.barrio !== state.barrio) return false;
      if (state.size !== "all" && d.size !== state.size) return false;
      if (q) {
        const hay = (d.name + " " + d.breed[loc] + " " + BARRIOS[d.barrio].name[loc] + " " + d.chipId).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    return (
      '<section aria-label="' + esc(copy.dogsTitle) + '">' +
      '<div class="section-hero"><div><h2>' + esc(copy.dogsTitle) + "</h2><p>" + esc(copy.dogsSub) + "</p></div>" +
      '<span class="chip vet">' + esc(copy.showingOf(filtered.length)) + "</span></div>" +
      '<div class="toolbar">' +
      '<div class="toolbar-row">' +
      '<input type="search" id="dog-search-input" class="search-input" value="' + esc(state.search) + '" placeholder="' + esc(copy.searchPlaceholder) + '" aria-label="' + esc(copy.searchPlaceholder) + '">' +
      '<div class="pill-group">' +
      '<span class="pill-group-label">' + esc(copy.cardFocusLabel) + "</span>" +
      '<button type="button" class="filter-pill variant-btn' + (state.cardHighlight === "why_match" ? " active" : "") + '" data-action="set-highlight" data-val="why_match">' + esc(copy.hlWhy) + "</button>" +
      '<button type="button" class="filter-pill variant-btn' + (state.cardHighlight === "vet_ready" ? " active" : "") + '" data-action="set-highlight" data-val="vet_ready">' + esc(copy.hlVet) + "</button>" +
      '<button type="button" class="filter-pill variant-btn' + (state.cardHighlight === "meet_now" ? " active" : "") + '" data-action="set-highlight" data-val="meet_now">' + esc(copy.hlMeet) + "</button>" +
      "</div></div>" +
      '<div class="toolbar-row">' +
      '<div class="pill-group">' +
      '<button type="button" class="filter-pill' + (state.barrio === "all" ? " active" : "") + '" data-action="set-barrio" data-val="all">' + esc(copy.allBarrios) + " (43)</button>" +
      Object.keys(BARRIOS).map(function (bid) {
        const b = BARRIOS[bid];
        return '<button type="button" class="filter-pill' + (state.barrio === bid ? " active" : "") + '" data-action="set-barrio" data-val="' + bid + '">' + esc(b.name[loc]) + " (" + b.count + ")</button>";
      }).join("") +
      "</div>" +
      '<div class="pill-group" style="margin-left:auto">' +
      ["all", "small", "medium", "large"].map(function (sz) {
        const lbl = sz === "all" ? copy.allSizes : copy[sz];
        return '<button type="button" class="filter-pill' + (state.size === sz ? " active" : "") + '" data-action="set-size" data-val="' + sz + '">' + esc(lbl) + "</button>";
      }).join("") +
      "</div></div></div>" +
      '<div class="dogs-grid">' + filtered.map(renderDogCard).join("") + "</div></section>"
    );
  }

  function renderMatchResultCard(dog, pct) {
    const copy = t();
    const loc = state.locale;
    return (
      '<div class="match-result-card">' +
      '<img src="' + esc(dog.image) + '" alt="' + esc(dog.name) + '" class="match-result-portrait">' +
      '<div class="match-result-info">' +
      '<span class="chip vet">' + esc(copy.yourTopMatch) + " · " + pct + esc(copy.matchSuffix) + "</span>" +
      "<h3>" + esc(dog.name) + " · " + esc(dog.breed[loc]) + "</h3>" +
      "<p style='margin:0 0 10px;color:#5c4534'>" + esc(dog.blurb[loc]) + " <strong>(" + esc(BARRIOS[dog.barrio].name[loc]) + ")</strong></p>" +
      '<div style="display:flex;flex-wrap:wrap;gap:8px">' +
      '<button type="button" class="btn btn-primary" style="flex:0 1 auto" data-action="apply-dog" data-dog="' + esc(dog.id) + '">' + esc(copy.applyForDog) + " " + esc(dog.name) + "</button>" +
      '<button type="button" class="btn btn-secondary" data-action="restart-quiz">' + esc(copy.restartQuiz) + "</button>" +
      "</div></div></div>"
    );
  }

  function renderQuizTab() {
    const copy = t();
    const loc = state.locale;
    let body = "";

    if (state.quizVariant === "quick_cards") {
      if (state.qcStep < QUICK_QUESTIONS.length) {
        const cur = QUICK_QUESTIONS[state.qcStep];
        body =
          "<h3>" + esc(cur.q[loc]) + "</h3>" +
          '<div class="quiz-cards-grid">' +
          cur.opts.map(function (opt) {
            return (
              '<button type="button" class="quiz-option-card" data-action="qc-pick" data-dog="' + opt.dog + '">' +
              '<span class="quiz-option-emoji" aria-hidden="true">' + opt.emoji + "</span>" +
              "<strong>" + esc(opt.label[loc]) + "</strong></button>"
            );
          }).join("") +
          "</div>";
      } else {
        const win = pickWinner(state.qcVotes);
        body = renderMatchResultCard(win, win.matchPct);
      }
    } else if (state.quizVariant === "sliders") {
      const top3 = computeSliderMatches();
      body =
        '<div class="slider-group">' +
        '<div class="slider-row"><div class="slider-head"><label for="sl-space">' + esc(copy.slidersSpace) + '</label><span id="sl-space-val">' + state.sliders.space + "%</span></div>" +
        '<input id="sl-space" type="range" min="1" max="100" value="' + state.sliders.space + '" data-slider="space">' +
        '<div class="slider-ends"><span>' + esc(copy.slidersSpaceLo) + "</span><span>" + esc(copy.slidersSpaceHi) + "</span></div></div>" +
        '<div class="slider-row"><div class="slider-head"><label for="sl-energy">' + esc(copy.slidersEnergy) + '</label><span id="sl-energy-val">' + state.sliders.energy + "%</span></div>" +
        '<input id="sl-energy" type="range" min="1" max="100" value="' + state.sliders.energy + '" data-slider="energy">' +
        '<div class="slider-ends"><span>' + esc(copy.slidersEnergyLo) + "</span><span>" + esc(copy.slidersEnergyHi) + "</span></div></div>" +
        '<div class="slider-row"><div class="slider-head"><label for="sl-cuddle">' + esc(copy.slidersCuddle) + '</label><span id="sl-cuddle-val">' + state.sliders.cuddle + "%</span></div>" +
        '<input id="sl-cuddle" type="range" min="1" max="100" value="' + state.sliders.cuddle + '" data-slider="cuddle">' +
        '<div class="slider-ends"><span>' + esc(copy.slidersCuddleLo) + "</span><span>" + esc(copy.slidersCuddleHi) + "</span></div></div>" +
        "</div>" +
        "<h3>" + esc(copy.top3Live) + "</h3>" +
        '<div class="dogs-grid" id="slider-matches-grid">' +
        top3.map(function (item) {
          const d = item.dog;
          return (
            '<article class="dog-card featured-match">' +
            '<div class="dog-portrait-frame"><span class="vet-seal-badge">' + item.score + esc(copy.matchSuffix) + "</span>" +
            '<img src="' + esc(d.image) + '" alt="' + esc(d.name) + '" class="dog-portrait-img"></div>' +
            '<div class="dog-head"><h3>' + esc(d.name) + "</h3><span>" + esc(d.age[loc]) + "</span></div>" +
            '<div class="match-bar-track"><div class="match-bar-fill" style="width:' + item.score + '%"></div></div>' +
            '<p class="dog-blurb">' + esc(d.why[loc]) + "</p>" +
            '<button type="button" class="btn btn-primary" data-action="apply-dog" data-dog="' + esc(d.id) + '">' + esc(copy.applyForDog) + " " + esc(d.name) + "</button></article>"
          );
        }).join("") +
        "</div>";
    } else {
      const bubbles = [];
      for (let i = 0; i <= Math.min(state.chatStep, CHAT_STEPS.length - 1); i++) {
        bubbles.push('<div class="chat-bubble bot">🐾 ' + esc(CHAT_STEPS[i].bot[loc]) + "</div>");
        if (state.chatHistory[i]) {
          bubbles.push('<div class="chat-bubble user">' + esc(state.chatHistory[i][loc]) + "</div>");
        }
      }
      if (state.chatStep < CHAT_STEPS.length) {
        const step = CHAT_STEPS[state.chatStep];
        body =
          '<div class="chat-log">' + bubbles.join("") + "</div>" +
          '<div class="pill-group">' +
          step.replies.map(function (rep, idx) {
            return '<button type="button" class="btn btn-secondary" data-action="chat-reply" data-idx="' + idx + '">' + esc(rep.text[loc]) + "</button>";
          }).join("") +
          "</div>";
      } else {
        const win = pickWinner(state.chatVotes);
        body = '<div class="chat-log">' + bubbles.join("") + "</div>" + renderMatchResultCard(win, win.matchPct);
      }
    }

    return (
      '<section class="panel" aria-label="' + esc(copy.quizTitle) + '">' +
      '<div class="section-hero"><div><h2>✨ ' + esc(copy.quizTitle) + "</h2><p>" + esc(copy.quizSub) + "</p></div></div>" +
      '<div class="quiz-variant-bar" role="tablist">' +
      '<button type="button" class="filter-pill variant-btn' + (state.quizVariant === "quick_cards" ? " active" : "") + '" data-action="set-quiz" data-val="quick_cards">🃏 ' + esc(copy.qStyleCards) + "</button>" +
      '<button type="button" class="filter-pill variant-btn' + (state.quizVariant === "sliders" ? " active" : "") + '" data-action="set-quiz" data-val="sliders">🎚️ ' + esc(copy.qStyleSliders) + "</button>" +
      '<button type="button" class="filter-pill variant-btn' + (state.quizVariant === "chat_wizard" ? " active" : "") + '" data-action="set-quiz" data-val="chat_wizard">💬 ' + esc(copy.qStyleChat) + "</button>" +
      "</div>" +
      body +
      "</section>"
    );
  }

  function renderVetTab() {
    const copy = t();
    const loc = state.locale;
    const dog = findDog(state.vetDogId);
    return (
      '<section aria-label="' + esc(copy.vetTitle) + '">' +
      '<div class="section-hero"><div><h2>🩺 ' + esc(copy.vetTitle) + "</h2><p>" + esc(copy.vetSub) + "</p></div></div>" +
      '<div class="vet-layout">' +
      '<div class="panel" style="padding:12px"><div class="vet-list">' +
      ALL_DOGS.map(function (d) {
        return (
          '<button type="button" class="vet-list-btn' + (d.id === dog.id ? " active" : "") + '" data-action="select-vet" data-dog="' + esc(d.id) + '">' +
          '<img src="' + esc(d.image) + '" alt="' + esc(d.name) + '" class="vet-thumb">' +
          '<div><strong>' + esc(d.name) + '</strong><div style="font-size:11.5px;color:#6b5444">' + esc(d.chipId) + "</div></div></button>"
        );
      }).join("") +
      "</div></div>" +
      '<div class="passport-card">' +
      '<div class="passport-head"><div><div style="font-size:11.5px;opacity:.9;font-weight:700">' + esc(copy.clinicName) + '</div><h3 style="margin:2px 0 0;font-size:22px">' + esc(dog.name) + " · " + esc(dog.breed[loc]) + "</h3></div>" +
      '<span class="chip vet">' + esc(copy.statusCleared) + "</span></div>" +
      '<div class="passport-body">' +
      '<div class="passport-top">' +
      '<img src="' + esc(dog.image) + '" alt="' + esc(dog.name) + '" class="match-result-portrait" style="border-color:#0f766e">' +
      '<div><div><strong>' + esc(copy.chipLabel) + ':</strong> <code>' + esc(dog.chipId) + "</code></div>" +
      "<div><strong>📍 " + esc(BARRIOS[dog.barrio].name[loc]) + "</strong> · " + esc(dog.age[loc]) + " · " + esc(dog.weight) + "</div>" +
      '<p style="margin:8px 0 0;color:#134e4a;font-weight:700">“' + esc(dog.vetNote[loc]) + '” — Dra. Carmen</p></div></div>' +
      '<div class="vaccine-grid">' + copy.vaccines.map(function (v) { return '<div class="vaccine-item">' + esc(v) + "</div>"; }).join("") + "</div>" +
      '<div><button type="button" class="btn btn-primary" data-action="apply-dog" data-dog="' + esc(dog.id) + '">' + esc(copy.applyForDog) + " " + esc(dog.name) + "</button></div>" +
      "</div></div></div></section>"
    );
  }

  function renderFosterTab() {
    const copy = t();
    const loc = state.locale;
    const pups = ALL_DOGS.filter(function (d) { return d.fairPup; });
    return (
      '<section aria-label="' + esc(copy.fosterTitle) + '">' +
      '<div class="section-hero"><div><h2>🎪 ' + esc(copy.fosterTitle) + "</h2><p>" + esc(copy.fosterSub) + "</p></div></div>" +
      '<div class="fair-grid">' +
      pups.map(function (pup) {
        return (
          '<article class="fair-card">' +
          '<div class="dog-portrait-frame"><span class="fair-pup-badge">' + esc(copy.fairPup) + '</span><span class="vet-seal-badge">' + esc(copy.vetVerified) + '</span>' +
          '<img src="' + esc(pup.image) + '" alt="' + esc(pup.name) + '" class="dog-portrait-img"></div>' +
          '<div class="dog-head"><h3>' + esc(pup.name) + '</h3><span class="chip hero">' + esc(pup.age[loc]) + "</span></div>" +
          '<div class="dog-meta">' + esc(pup.breed[loc]) + " · 📍 " + esc(BARRIOS[pup.barrio].name[loc]) + " · " + esc(pup.chipId) + "</div>" +
          '<p class="dog-blurb">' + esc(pup.blurb[loc]) + "</p>" +
          '<div class="highlight-box vet-ready">✓ ' + esc(copy.fosterKit) + "</div>" +
          '<button type="button" class="btn btn-primary" data-action="foster-dog" data-dog="' + esc(pup.id) + '">' + esc(copy.fosterCta) + " · " + esc(pup.name) + "</button></article>"
        );
      }).join("") +
      "</div></section>"
    );
  }

  function renderApplyTab() {
    const copy = t();
    const loc = state.locale;
    const selectedDog = findDog(state.applyDogId);
    const f = state.applyForm;
    const errs = state.applyErrors;
    return (
      '<section aria-label="' + esc(copy.applyTitle) + '">' +
      '<div class="section-hero"><div><h2>📋 ' + esc(copy.applyTitle) + "</h2><p>" + esc(copy.applySub) + "</p></div></div>" +
      '<div class="apply-grid">' +
      '<form class="panel" id="paws-apply-form" novalidate>' +
      '<div class="pill-group" style="margin-bottom:14px">' +
      '<button type="button" class="filter-pill' + (state.applyType === "adopt" ? " active" : "") + '" data-action="set-apply-type" data-val="adopt">🏡 ' + esc(copy.typeAdopt) + "</button>" +
      '<button type="button" class="filter-pill' + (state.applyType === "foster" ? " active" : "") + '" data-action="set-apply-type" data-val="foster">💛 ' + esc(copy.typeFoster) + "</button>" +
      "</div>" +
      '<div class="form-grid">' +
      '<div class="field full"><label for="af-dog">' + esc(copy.fDog) + '</label><select id="af-dog" name="dog">' +
      ALL_DOGS.map(function (d) {
        return '<option value="' + esc(d.id) + '"' + (d.id === selectedDog.id ? " selected" : "") + ">" + esc(d.name) + " — " + esc(d.breed[loc]) + " (" + esc(d.chipId) + ")</option>";
      }).join("") +
      "</select></div>" +
      '<div class="field"><label for="af-name">' + esc(copy.fName) + '</label><input id="af-name" name="name" value="' + esc(f.name) + '" placeholder="Sofía García">' + (errs.name ? '<span class="field-error">' + esc(errs.name) + "</span>" : "") + "</div>" +
      '<div class="field"><label for="af-email">' + esc(copy.fEmail) + '</label><input id="af-email" name="email" type="email" value="' + esc(f.email) + '" placeholder="sofia@valencia.es">' + (errs.email ? '<span class="field-error">' + esc(errs.email) + "</span>" : "") + "</div>" +
      '<div class="field"><label for="af-phone">' + esc(copy.fPhone) + '</label><input id="af-phone" name="phone" value="' + esc(f.phone) + '" placeholder="+34 612 345 678">' + (errs.phone ? '<span class="field-error">' + esc(errs.phone) + "</span>" : "") + "</div>" +
      '<div class="field"><label for="af-barrio">' + esc(copy.fBarrio) + '</label><select id="af-barrio" name="barrio">' +
      Object.keys(BARRIOS).map(function (bid) {
        return '<option value="' + bid + '"' + (f.barrio === bid ? " selected" : "") + ">" + esc(BARRIOS[bid].name[loc]) + "</option>";
      }).join("") +
      "</select></div>" +
      '<div class="field full"><label for="af-notes">' + esc(copy.fNotes) + '</label><textarea id="af-notes" name="notes" rows="3">' + esc(f.notes) + "</textarea></div>" +
      '<div class="field full"><label style="display:flex;align-items:center;gap:8px;cursor:pointer"><input type="checkbox" id="af-rivia" name="rivia"' + (f.rivia ? " checked" : "") + ' style="min-height:20px;width:20px">' + esc(copy.fRivia) + "</label>" + (errs.rivia ? '<span class="field-error">' + esc(errs.rivia) + "</span>" : "") + "</div>" +
      "</div>" +
      '<div style="margin-top:16px"><button type="submit" class="btn btn-primary" style="width:100%">🐾 ' + esc(copy.submitApp) + "</button></div>" +
      "</form>" +
      '<aside class="panel" style="display:flex;flex-direction:column;gap:12px">' +
      '<div class="dog-portrait-frame"><span class="vet-seal-badge">' + esc(copy.vetVerified) + '</span><img src="' + esc(selectedDog.image) + '" alt="' + esc(selectedDog.name) + '" class="dog-portrait-img"></div>' +
      '<h3 style="margin:0">' + esc(selectedDog.name) + " · " + esc(selectedDog.breed[loc]) + "</h3>" +
      '<div class="dog-meta">📍 ' + esc(BARRIOS[selectedDog.barrio].name[loc]) + " · " + esc(selectedDog.age[loc]) + " · " + esc(selectedDog.chipId) + "</div>" +
      '<p class="dog-blurb">' + esc(selectedDog.blurb[loc]) + "</p>" +
      '<div class="highlight-box meet-now">⚡ ' + esc(copy.meetTodayPrefix) + " " + esc(BARRIOS[selectedDog.barrio].name[loc]) + " · " + esc(selectedDog.slot) + "</div>" +
      "</aside></div></section>"
    );
  }

  function renderMapTab() {
    const copy = t();
    const loc = state.locale;
    const pct = Math.min(100, Math.round((state.donationTotal / 500) * 100));
    const zoneDogs = ALL_DOGS.filter(function (d) { return state.mapZone === "all" || d.barrio === state.mapZone; });

    return (
      '<section aria-label="' + esc(copy.mapTitle) + '">' +
      '<div class="section-hero"><div><h2>🗺️ ' + esc(copy.mapTitle) + "</h2><p>" + esc(copy.mapSub) + "</p></div></div>" +
      '<div class="map-donate-layout">' +
      '<div class="panel" style="padding:14px">' +
      '<div class="pill-group" style="margin-bottom:10px">' +
      '<button type="button" class="filter-pill' + (state.mapZone === "all" ? " active" : "") + '" data-action="map-zone" data-val="all">' + esc(copy.allPins) + "</button>" +
      Object.keys(BARRIOS).map(function (bid) {
        const b = BARRIOS[bid];
        return '<button type="button" class="filter-pill' + (state.mapZone === bid ? " active" : "") + '" data-action="map-zone" data-val="' + bid + '">' + esc(b.name[loc]) + " (" + b.count + ")</button>";
      }).join("") +
      "</div>" +
      '<div class="map-viewport" id="valencia-map-vp">' +
      '<svg class="map-offline-svg" viewBox="0 0 640 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
      '<rect width="640" height="360" fill="#f4f1ea"/>' +
      '<path d="M545 0 L640 0 L640 360 L565 360 Z" fill="#c8e6f5"/>' +
      '<g stroke="#e6e0d3" stroke-width="1">' +
      '<line x1="0" y1="60" x2="560" y2="60"/><line x1="0" y1="120" x2="560" y2="120"/><line x1="0" y1="180" x2="560" y2="180"/><line x1="0" y1="240" x2="560" y2="240"/><line x1="0" y1="300" x2="560" y2="300"/>' +
      '<line x1="100" y1="0" x2="100" y2="360"/><line x1="200" y1="0" x2="200" y2="360"/><line x1="300" y1="0" x2="300" y2="360"/><line x1="400" y1="0" x2="400" y2="360"/><line x1="500" y1="0" x2="500" y2="360"/>' +
      "</g>" +
      '<path d="M18 82 C130 62, 235 66, 315 130 C385 186, 445 245, 570 288" fill="none" stroke="#9ad8a4" stroke-width="28" stroke-linecap="round"/>' +
      '<path d="M18 82 C130 62, 235 66, 315 130 C385 186, 445 245, 570 288" fill="none" stroke="#c7eed0" stroke-width="12" stroke-linecap="round"/>' +
      '<ellipse cx="468" cy="242" rx="34" ry="12" transform="rotate(20 468 242)" fill="#7dd3fc"/>' +
      "</svg>" +
      '<div class="map-tiles-layer" id="valencia-map-tiles" aria-hidden="true"></div>' +
      '<div class="map-pins-layer" id="valencia-map-pins"></div>' +
      '<div class="map-controls">' +
      '<button type="button" class="map-ctrl-btn" data-action="map-zoom" data-delta="1" aria-label="Zoom in">+</button>' +
      '<button type="button" class="map-ctrl-btn" data-action="map-zoom" data-delta="-1" aria-label="Zoom out">−</button>' +
      '<button type="button" class="map-ctrl-btn" data-action="map-reset" aria-label="Recenter">◎</button>' +
      "</div>" +
      '<span class="map-attrib">© Esri · OpenStreetMap contributors</span>' +
      "</div>" +
      '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:12px">' +
      "<strong>" + (state.mapZone === "all" ? esc(copy.allBarrios) : esc(BARRIOS[state.mapZone].name[loc])) + " · " + zoneDogs.length + "</strong>" +
      '<button type="button" class="btn btn-secondary" style="min-height:36px" data-action="jump-dogs-barrio" data-val="' + esc(state.mapZone) + '">' + esc(copy.viewInDogs) + "</button>" +
      "</div></div>" +
      '<aside class="donate-card">' +
      '<h3 style="margin:0">' + esc(copy.fundTitle) + "</h3>" +
      '<div class="donate-amount">€' + state.donationTotal + "</div>" +
      '<div style="font-size:12.5px;color:#065f46;font-weight:700">' + pct + "% " + esc(copy.fundGoal) + "</div>" +
      '<div class="match-bar-track" style="height:12px;background:#d1fae5"><div class="match-bar-fill" style="width:' + pct + '%;background:linear-gradient(90deg,#0d9488,#16a34a)"></div></div>' +
      '<div class="donate-btns">' +
      '<button type="button" class="btn btn-emerald" data-action="donate" data-amt="5">+5€</button>' +
      '<button type="button" class="btn btn-emerald" data-action="donate" data-amt="10">+10€</button>' +
      '<button type="button" class="btn btn-emerald" data-action="donate" data-amt="25">+25€</button>' +
      "</div>" +
      (state.donateToast ? '<div class="donate-toast" role="status">' + esc(state.donateToast) + "</div>" : "") +
      "</aside></div>" +
      '<div class="dogs-grid" style="margin-top:16px">' + zoneDogs.slice(0, 6).map(renderDogCard).join("") + "</div></section>"
    );
  }

  function hydrateValenciaMap() {
    const vp = document.getElementById("valencia-map-vp");
    const tilesEl = document.getElementById("valencia-map-tiles");
    const pinsEl = document.getElementById("valencia-map-pins");
    if (!vp || !tilesEl || !pinsEl) return;

    const rect = vp.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width));
    const h = Math.max(240, Math.round(rect.height));
    const zoom = state.mapZoom;
    const cPx = project(state.mapCenter.lat, state.mapCenter.lng, zoom);
    const leftPx = cPx.x - w / 2;
    const topPx = cPx.y - h / 2;
    const minTx = Math.floor(leftPx / TILE_SIZE);
    const maxTx = Math.floor((leftPx + w) / TILE_SIZE);
    const minTy = Math.floor(topPx / TILE_SIZE);
    const maxTy = Math.floor((topPx + h) / TILE_SIZE);
    const maxIdx = Math.pow(2, zoom) - 1;

    tilesEl.innerHTML = "";
    for (let ty = minTy; ty <= maxTy; ty++) {
      if (ty < 0 || ty > maxIdx) continue;
      for (let tx = minTx; tx <= maxTx; tx++) {
        const wrapX = ((tx % (maxIdx + 1)) + (maxIdx + 1)) % (maxIdx + 1);
        const img = document.createElement("img");
        img.alt = "";
        img.className = "map-tile";
        img.draggable = false;
        img.style.transform = "translate3d(" + Math.round(tx * TILE_SIZE - leftPx) + "px," + Math.round(ty * TILE_SIZE - topPx) + "px,0)";
        img.onload = function () { img.classList.add("loaded"); };
        img.onerror = function () { img.style.display = "none"; };
        img.src = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/" + zoom + "/" + ty + "/" + wrapX;
        tilesEl.appendChild(img);
      }
    }

    const loc = state.locale;
    pinsEl.innerHTML = Object.keys(BARRIOS).map(function (bid) {
      const pin = BARRIOS[bid];
      const pt = project(pin.lat, pin.lng, zoom);
      const px = w / 2 + (pt.x - cPx.x);
      const py = h / 2 + (pt.y - cPx.y);
      const sel = state.mapZone === pin.id;
      return (
        '<button type="button" class="geo-pin' + (sel ? " selected" : "") + (pin.hasMia ? " mia" : "") + '" style="left:' + Math.round(px) + "px;top:" + Math.round(py) + 'px" data-action="map-zone" data-val="' + pin.id + '">' +
        '<span class="geo-pin-pill">📍 ' + esc(pin.name[loc]) + " (" + pin.count + ")" + (pin.hasMia ? " ★ Mia" : "") + "</span></button>"
      );
    }).join("");

    // Drag to pan
    let drag = null;
    vp.onpointerdown = function (e) {
      if (e.target && e.target.closest("button")) return;
      vp.setPointerCapture(e.pointerId);
      vp.classList.add("dragging");
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, start: project(state.mapCenter.lat, state.mapCenter.lng, state.mapZoom) };
    };
    vp.onpointermove = function (e) {
      if (!drag || drag.id !== e.pointerId) return;
      const next = unproject(drag.start.x - (e.clientX - drag.x), drag.start.y - (e.clientY - drag.y), state.mapZoom);
      state.mapCenter = { lat: clamp(next.lat, 39.438, 39.498), lng: clamp(next.lng, -0.415, -0.32) };
      hydrateValenciaMap();
    };
    vp.onpointerup = function () {
      drag = null;
      vp.classList.remove("dragging");
    };
  }

  function renderModal() {
    if (!state.modalReceipt) return "";
    const copy = t();
    const r = state.modalReceipt;
    return (
      '<div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="' + esc(copy.modalTitle) + '">' +
      '<div class="modal-card">' +
      '<img src="' + esc(r.dog.image) + '" alt="' + esc(r.dog.name) + '">' +
      '<h2 style="margin:0 0 6px;color:#15803d">✓ ' + esc(copy.modalTitle) + "</h2>" +
      '<p style="margin:0 0 10px;font-weight:700">' + esc(r.summary) + "</p>" +
      '<div class="highlight-box vet-ready" style="margin-bottom:14px">' +
      "<strong>" + esc(r.dog.name) + "</strong> · <code>" + esc(r.dog.chipId) + "</code><div>" + esc(r.slot) + " · Ref #" + esc(r.code) + "</div></div>" +
      '<button type="button" class="btn btn-primary" style="width:100%" data-action="close-modal">' + esc(copy.modalClose) + "</button>" +
      "</div></div>"
    );
  }

  function render() {
    const root = document.getElementById("paws-root");
    if (!root) return;
    const copy = t();
    document.documentElement.lang = state.locale === "val" ? "ca" : state.locale;
    document.title = copy.brand + " v1.0 · 43";

    const quizName =
      state.quizVariant === "sliders" ? copy.qStyleSliders : state.quizVariant === "chat_wizard" ? copy.qStyleChat : copy.qStyleCards;
    const cardName =
      state.cardHighlight === "vet_ready" ? copy.hlVet : state.cardHighlight === "meet_now" ? copy.hlMeet : copy.hlWhy;

    let tabHtml = "";
    if (state.tab === "dogs") tabHtml = renderDogsTab();
    else if (state.tab === "quiz") tabHtml = renderQuizTab();
    else if (state.tab === "vet") tabHtml = renderVetTab();
    else if (state.tab === "foster") tabHtml = renderFosterTab();
    else if (state.tab === "apply") tabHtml = renderApplyTab();
    else tabHtml = renderMapTab();

    const promptsHtml = (CFG.prompts || []).slice(0, 2).map(function (p) {
      return '<span class="chip prompt" title="' + esc(p.text) + '">💬 ' + esc(p.chapter) + ": “" + esc(p.text) + "”</span>";
    }).join("");

    root.innerHTML =
      '<header class="site-header">' +
      '<div class="header-inner">' +
      '<div class="brand-group">' +
      '<img src="./images/app-icon.webp" alt="' + esc(copy.brand) + '" class="brand-icon">' +
      '<div><h1 class="brand-title">' + esc(copy.brand) + '</h1><div class="brand-sub">' + esc(copy.brandSub) + "</div></div></div>" +
      '<div class="header-right">' +
      '<span class="live-badge">' + esc(copy.liveBadge) + "</span>" +
      '<div class="locale-switch" role="group" aria-label="Language">' +
      ["en", "es", "val"].map(function (code) {
        return '<button type="button" class="locale-btn' + (state.locale === code ? " active" : "") + '" data-action="set-locale" data-val="' + code + '">' + code.toUpperCase() + "</button>";
      }).join("") +
      "</div></div></div>" +
      '<nav class="main-nav" aria-label="Main navigation">' +
      '<button type="button" class="nav-tab' + (state.tab === "dogs" ? " active" : "") + '" data-action="set-tab" data-val="dogs">🐾 ' + esc(copy.tabs.dogs) + ' <span class="nav-pill-count">43</span></button>' +
      '<button type="button" class="nav-tab' + (state.tab === "quiz" ? " active" : "") + '" data-action="set-tab" data-val="quiz">✨ ' + esc(copy.tabs.quiz) + "</button>" +
      '<button type="button" class="nav-tab' + (state.tab === "vet" ? " active" : "") + '" data-action="set-tab" data-val="vet">🩺 ' + esc(copy.tabs.vet) + "</button>" +
      '<button type="button" class="nav-tab' + (state.tab === "foster" ? " active" : "") + '" data-action="set-tab" data-val="foster">🎪 ' + esc(copy.tabs.foster) + "</button>" +
      '<button type="button" class="nav-tab' + (state.tab === "apply" ? " active" : "") + '" data-action="set-tab" data-val="apply">📋 ' + esc(copy.tabs.apply) + "</button>" +
      '<button type="button" class="nav-tab' + (state.tab === "map" ? " active" : "") + '" data-action="set-tab" data-val="map">🗺️ ' + esc(copy.tabs.map) + "</button>" +
      "</nav></header>" +
      '<div class="choice-banner"><div class="choice-banner-inner">' +
      '<div class="choice-chips">' +
      '<span class="chip hero">⚡ ' + esc(copy.builtBy) + " " + esc(CFG.heroName) + "</span>" +
      '<span class="chip brain">🧠 ' + esc(CFG.brain) + (CFG.effort ? " · " + esc(CFG.effort) : "") + "</span>" +
      '<span class="chip">' + esc(copy.quizLabel) + ": " + esc(quizName) + "</span>" +
      '<span class="chip vet">' + esc(copy.cardLabel) + ": " + esc(cardName) + "</span>" +
      promptsHtml +
      "</div></div></div>" +
      '<main class="app-main">' + tabHtml + "</main>" +
      '<footer class="site-footer">' +
      esc(copy.footerBuilt) + ' <strong>Antigravity</strong> ' + esc(copy.footerBy) + ' <a href="https://x.com/rolottr" target="_blank" rel="noopener noreferrer">@rolottr</a> ' + esc(copy.footerTail) +
      "</footer>" +
      renderModal();

    if (state.tab === "map") {
      hydrateValenciaMap();
    }
    bindLiveInputs();
  }

  function bindLiveInputs() {
    const searchInput = document.getElementById("dog-search-input");
    if (searchInput) {
      searchInput.oninput = function (e) {
        state.search = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const next = document.getElementById("dog-search-input");
        if (next) {
          next.focus();
          try { next.setSelectionRange(pos, pos); } catch {}
        }
      };
    }

    document.querySelectorAll("input[data-slider]").forEach(function (el) {
      el.oninput = function (e) {
        const key = e.target.getAttribute("data-slider");
        state.sliders[key] = Number(e.target.value);
        const valSpan = document.getElementById("sl-" + key + "-val");
        if (valSpan) valSpan.textContent = state.sliders[key] + "%";
        const grid = document.getElementById("slider-matches-grid");
        if (grid) {
          const copy = t();
          const loc = state.locale;
          grid.innerHTML = computeSliderMatches().map(function (item) {
            const d = item.dog;
            return (
              '<article class="dog-card featured-match">' +
              '<div class="dog-portrait-frame"><span class="vet-seal-badge">' + item.score + esc(copy.matchSuffix) + "</span>" +
              '<img src="' + esc(d.image) + '" alt="' + esc(d.name) + '" class="dog-portrait-img"></div>' +
              '<div class="dog-head"><h3>' + esc(d.name) + "</h3><span>" + esc(d.age[loc]) + "</span></div>" +
              '<div class="match-bar-track"><div class="match-bar-fill" style="width:' + item.score + '%"></div></div>' +
              '<p class="dog-blurb">' + esc(d.why[loc]) + "</p>" +
              '<button type="button" class="btn btn-primary" data-action="apply-dog" data-dog="' + esc(d.id) + '">' + esc(copy.applyForDog) + " " + esc(d.name) + "</button></article>"
            );
          }).join("");
        }
      };
    });

    const applyForm = document.getElementById("paws-apply-form");
    if (applyForm) {
      const dogSel = document.getElementById("af-dog");
      if (dogSel) {
        dogSel.onchange = function (e) {
          state.applyDogId = e.target.value;
          render();
        };
      }
      applyForm.onsubmit = function (e) {
        e.preventDefault();
        const fd = new FormData(applyForm);
        const name = String(fd.get("name") || "").trim();
        const email = String(fd.get("email") || "").trim();
        const phone = String(fd.get("phone") || "").trim();
        const barrio = String(fd.get("barrio") || "ruzafa");
        const notes = String(fd.get("notes") || "").trim();
        const rivia = Boolean(fd.get("rivia"));
        state.applyForm = { name: name, email: email, phone: phone, barrio: barrio, home: "apartment", notes: notes, rivia: rivia };

        const copy = t();
        const errs = {};
        if (name.length < 2) errs.name = copy.errName;
        if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) errs.email = copy.errEmail;
        if (!/^\\+34[\\s-]?\\d{3}[\\s-]?\\d{3}[\\s-]?\\d{3}$/.test(phone)) errs.phone = copy.errPhone;
        if (!rivia) errs.rivia = copy.errRivia;

        state.applyErrors = errs;
        if (Object.keys(errs).length > 0) {
          render();
          return;
        }
        const dog = findDog(state.applyDogId);
        state.bookedDogs[dog.id] = true;
        state.modalReceipt = {
          dog: dog,
          slot: BARRIOS[dog.barrio].name[state.locale] + " · " + dog.slot,
          code: "VLC-" + String(Math.floor(1000 + Math.random() * 9000)),
          summary: name + " (" + phone + ") → " + (state.applyType === "foster" ? copy.typeFoster : copy.typeAdopt),
        };
        render();
      };
    }
  }

  document.addEventListener("click", function (e) {
    const btn = e.target && e.target.closest ? e.target.closest("[data-action]") : null;
    if (!btn) return;
    const action = btn.getAttribute("data-action");
    const val = btn.getAttribute("data-val");
    const dogId = btn.getAttribute("data-dog");

    if (action === "set-locale") {
      state.locale = val;
      render();
    } else if (action === "set-tab") {
      state.tab = val;
      render();
    } else if (action === "set-barrio") {
      state.barrio = val;
      render();
    } else if (action === "set-size") {
      state.size = val;
      render();
    } else if (action === "set-highlight") {
      state.cardHighlight = val;
      render();
    } else if (action === "book-dog") {
      state.bookedDogs[dogId] = true;
      state.applyDogId = dogId;
      const dog = findDog(dogId);
      state.modalReceipt = {
        dog: dog,
        slot: BARRIOS[dog.barrio].name[state.locale] + " · " + dog.slot,
        code: "VLC-" + String(1042 + ALL_DOGS.indexOf(dog)),
        summary: t().meetTodayPrefix + " " + BARRIOS[dog.barrio].name[state.locale] + " · " + dog.name,
      };
      render();
    } else if (action === "open-vet") {
      state.vetDogId = dogId;
      state.tab = "vet";
      render();
    } else if (action === "select-vet") {
      state.vetDogId = dogId;
      render();
    } else if (action === "apply-dog") {
      state.applyDogId = dogId;
      state.applyType = "adopt";
      state.tab = "apply";
      render();
    } else if (action === "foster-dog") {
      state.applyDogId = dogId;
      state.applyType = "foster";
      state.tab = "apply";
      render();
    } else if (action === "set-apply-type") {
      state.applyType = val;
      render();
    } else if (action === "set-quiz") {
      state.quizVariant = val;
      render();
    } else if (action === "qc-pick") {
      state.qcVotes.push(dogId);
      state.qcStep += 1;
      render();
    } else if (action === "chat-reply") {
      const idx = Number(btn.getAttribute("data-idx"));
      const step = CHAT_STEPS[state.chatStep];
      if (step && step.replies[idx]) {
        state.chatVotes.push(step.replies[idx].dog);
        state.chatHistory.push(step.replies[idx].text);
        state.chatStep += 1;
        render();
      }
    } else if (action === "restart-quiz") {
      state.qcStep = 0;
      state.qcVotes = [];
      state.chatStep = 0;
      state.chatVotes = [];
      state.chatHistory = [];
      render();
    } else if (action === "map-zone") {
      state.mapZone = val;
      if (val !== "all" && BARRIOS[val]) {
        state.mapCenter = { lat: BARRIOS[val].lat, lng: BARRIOS[val].lng };
        state.mapZoom = 14;
      } else {
        state.mapCenter = { lat: 39.4675, lng: -0.367 };
        state.mapZoom = 13;
      }
      render();
    } else if (action === "map-zoom") {
      state.mapZoom = clamp(state.mapZoom + Number(btn.getAttribute("data-delta")), 13, 15);
      hydrateValenciaMap();
    } else if (action === "map-reset") {
      state.mapZone = "all";
      state.mapCenter = { lat: 39.4675, lng: -0.367 };
      state.mapZoom = 13;
      render();
    } else if (action === "jump-dogs-barrio") {
      state.barrio = val || "all";
      state.tab = "dogs";
      render();
    } else if (action === "donate") {
      const amt = Number(btn.getAttribute("data-amt")) || 5;
      state.donationTotal += amt;
      state.donateToast = t().donateThanks(amt);
      try { window.localStorage.setItem("paws-valencia-donation-v1", String(state.donationTotal)); } catch {}
      render();
    } else if (action === "close-modal") {
      state.modalReceipt = null;
      render();
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", render);
  } else {
    render();
  }
})();
`;

function escapeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function renderIndexHtml(config) {
  const isEs = config.locale === "es";
  const brand = isEs ? "Huellas Valencia" : "Paws Valencia";
  const title = isEs
    ? `${brand} v1.0 · 43 Perros del Refugio de Valencia`
    : `${brand} v1.0 · 43 Valencia Shelter Dogs`;
  return `<!doctype html>
<html lang="${isEs ? "es" : "en"}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title}</title>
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

// 1. Load all 9 real pixel-art .webp images from disk
const loadedImages = await Promise.all(
  IMAGE_FILES.map(async (item) => ({
    dest: item.dest,
    bytes: new Uint8Array(await readFile(path.resolve(item.src))),
  })),
);

function buildBundleEntries(folder, config) {
  const html = renderIndexHtml(config);
  return [
    { name: `${folder}/index.html`, content: html },
    { name: `${folder}/styles.css`, content: STYLES_CSS },
    { name: `${folder}/app.js`, content: APP_JS },
    { name: `${folder}/vercel.json`, content: VERCEL_JSON },
    ...loadedImages.map((img) => ({
      name: `${folder}/${img.dest}`,
      content: img.bytes,
    })),
  ];
}

// 2. Write shared browser-side template assets to public/drop/template/
const templateDir = path.resolve("public/drop/template");
await mkdir(templateDir, { recursive: true });
await writeFile(path.join(templateDir, "styles.css"), STYLES_CSS, "utf8");
await writeFile(path.join(templateDir, "app.js"), APP_JS, "utf8");
await writeFile(path.join(templateDir, "vercel.json"), VERCEL_JSON, "utf8");

// 3. Build Deflate-compressed default ZIPs for EN (paws-valencia) & ES (huellas-valencia)
for (const { lang, folder, heroName, prompts } of [
  {
    lang: "en",
    folder: "paws-valencia",
    heroName: "Nick",
    prompts: [
      { chapter: "Ch.1", text: "Build a warm Valencia shelter website to help Mia and 43 shelter dogs find homes." },
    ],
  },
  {
    lang: "es",
    folder: "huellas-valencia",
    heroName: "Lu",
    prompts: [
      { chapter: "Ch.1", text: "Crea una web cálida de refugio en Valencia para ayudar a Mia y a 43 perros." },
    ],
  },
]) {
  const defaultConfig = {
    locale: lang,
    heroName,
    heroId: lang === "es" ? "lu" : "alex",
    brain: "Gemini 4 Carbon",
    effort: "high",
    quizStyle: "quick_cards",
    cardHighlight: "why_match",
    matchedDog: "mia",
    barrio: "all",
    donationTotal: 45,
    prompts,
  };

  const zip = buildDeflateZip(buildBundleEntries(folder, defaultConfig));
  await writeFile(path.resolve("public/drop", `${folder}.zip`), zip);
  console.log(`Built default ${folder}: ${loadedImages.length} real images, zip=${(zip.length / 1024).toFixed(1)}KB`);
}

// 4. Optional: pre-build all 18 (3 quizStyle × 3 cardHighlight × 2 lang) variant ZIPs when --all-variants is passed
if (BUILD_ALL_VARIANTS) {
  await mkdir(path.resolve("public/drop/variants"), { recursive: true });
  let variantCount = 0;
  for (const quizStyle of QUIZ_VARIANTS) {
    for (const cardHighlight of CARD_VARIANTS) {
      for (const lang of LANGS) {
        const folder = lang === "es" ? "huellas-valencia" : "paws-valencia";
        const config = {
          locale: lang,
          heroName: lang === "es" ? "Lu" : "Nick",
          heroId: lang === "es" ? "lu" : "alex",
          brain: "Gemini 4 Carbon",
          effort: "high",
          quizStyle,
          cardHighlight,
          matchedDog: "mia",
          barrio: "all",
          donationTotal: 45,
          prompts: [
            {
              chapter: "Ch.2",
              text:
                lang === "es"
                  ? `Test (${quizStyle}) + tarjetas (${cardHighlight}) para 43 perros de Valencia.`
                  : `Matchmaker (${quizStyle}) + dog cards (${cardHighlight}) for 43 Valencia dogs.`,
            },
          ],
        };
        const zip = buildDeflateZip(buildBundleEntries(folder, config));
        const variantFile = `${quizStyle}-${cardHighlight}-${lang}.zip`;
        await writeFile(path.resolve("public/drop/variants", variantFile), zip);
        variantCount += 1;
      }
    }
  }
  console.log(`Built ${variantCount} pre-generated variant ZIPs in public/drop/variants/!`);
}
