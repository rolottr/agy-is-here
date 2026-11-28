<div align="center">

<img src="./.github/showcase.webp" alt="AGY IS HERE — 16:9 Desktop Gameplay Showcase" width="100%" />

# AGY IS HERE

**Learn Google Antigravity by rescuing Valencia's lost dogs.**

[![Play Live](https://img.shields.io/badge/Play%20Live-agy--is--here.vercel.app-38bdf8?logo=vercel&logoColor=white)](https://agy-is-here.vercel.app)
[![License: MIT](https://img.shields.io/badge/License-MIT-38bdf8.svg)](./LICENSE)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Bilingual EN / ES](https://img.shields.io/badge/Bilingual-EN%20%2F%20ES-f97316.svg)](#highlights)

</div>

---

## What is AGY IS HERE?

Late one night at Valencia's **Ciutat de les Arts i les Ciències**, **Nick** or **Lu** discovers a lost Bichon Maltese puppy named **Mia** with an injured paw. Back at their Ruzafa studio, they open a terminal, run `agy`, and team up with **Agy** to plan, build, secure, verify, translate, and ship **Paws Valencia** (*Huellas Valencia*) — taking a single local prototype from `v0.1` to a live `v1.0` adoption platform helping **43 shelter dogs** find forever homes.

Built as a 10-chapter interactive 16-bit pixel-art adventure game, **AGY IS HERE** teaches real **Google Antigravity CLI** workflows through hands-on terminal sessions, live app previews, and voiced story scenes.

---

## The 10-Chapter Curriculum

| # | Chapter | Valencia Setting | What You Learn | What You Build (`Paws`) |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Paws** | Ciutat de les Arts → Ruzafa Studio | `agy`, Folder Trust, `Shift+Tab` Plan Mode, natural prompts, iterative planning | **`v0.1`** — Local starter prototype & Mia's first profile |
| **2** | **Pick Agy's Brain** | Ruzafa Morning Café | `/model`, `/effort`, `/grill-me` | **`v0.2`** — Adoption Matchmaker Quiz |
| **3** | **Shelter House Rules** | Valencia Dog Shelter HQ | `AGENTS.md`, `GEMINI.md`, `/learn` | **`v0.3`** — Shelter brand palette & bilingual `EN / ES` UI |
| **4** | **Safe Permissions** | Ruzafa Studio | `default / auto / plan`, `--sandbox`, `hooks.json` | **`v0.4`** — Safe CSV import of 40 shelter dogs |
| **5** | **Vet Records via MCP** | Dr. Carmen's Vet Clinic | `/mcp`, `mcp_config.json`, external clinic tools | **`v0.5`** — Verified Vet Passport & vaccine badges |
| **6** | **Reusable Rescue Skills** | Turia Park Adoption Fair | `SKILL.md`, `/skills`, progressive disclosure | **`v0.6`** — Foster Fair & 3 batch-onboarded puppies (43 dogs) |
| **7** | **Keep Memory Sharp** | Late-Night Sprint Studio | Context Meter, `/btw`, `/compact`, `/diff` | **`v0.7`** — Adoption Application Form (+34 phone & RIVIA check) |
| **8** | **Overnight Polish** | Ruzafa Studio at Dawn | `/goal`, `/schedule`, autonomous verify-until-pass loop | **`v0.8`** — Mobile polish & 6/6 WCAG AA passing checks |
| **9** | **Multi-Agent Swarm** | Shelter HQ War Room | `/swarm`, shared message board, fresh verifier | **`v0.9`** — Valencia barrio map, donations (`€`) & Valencian (`VAL`) |
| **10** | **Valencia Launch Night** | Ciutat de les Arts Sunset Festival | `agy -p`, `/usage`, Vercel Drop | **`v1.0`** — Live production launch & downloadable site `.zip` |

---

## Highlights

- **Choose Your Hero & Language**: Play as **Nick** or **Lu** in full **English (`EN`)** or **Spanish (`ES`)** — automatically starts in Spanish when your browser prefers Spanish, saves language switches to `localStorage`, and lets you toggle any time with `L` or the HUD button.
- **456 Voiced Audio Clips (199 Lines + 29 Touch Variants × EN & ES) & Original Soundtrack**: Story and chapter dialogue is voiced in both English and Spanish (including dedicated touch-screen wording clips, with off-topic retry nudges shown as timed subtitles) with real-time WebAudio syllabic lip-sync, paired with **5 original soundtracks** (Valencia chiptune main theme + 4 chill lo-fi area tracks).
- **Desktop Keyboard + Mobile Touch UX**: Full keyboard navigation (`Tab`, `Shift+Tab`, `Enter`) on desktop, plus dedicated mobile touch ergonomics including **double-tap autocomplete** for touch players without hardware `Tab` keys.
- **Real Downloadable Website at the Finale**: Chapter 10 packages a working, personalized standalone **Paws Valencia** static web app (`.zip`) reflecting your in-game choices, ready to drag and drop live onto [vercel.com/drop](https://vercel.com/drop).
- **Zero-Config Out of the Box**: Clone, install, and play immediately — zero API keys required.

---

## Quick Start (Zero-Config)

Requires **Node.js 22+** and **npm**.

```bash
git clone https://github.com/rolottr/agy-is-here.git
cd agy-is-here
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser and start Chapter 1.

### Optional Environment Variables

Everything works locally without any secrets. To enable live Gemini prompt validation or Google Maps tiles, copy [`.env.example`](./.env.example) to `.env.local`:

```bash
cp .env.example .env.local
```

| Variable | Required? | Purpose |
| :--- | :---: | :--- |
| `GEMINI_API_KEY` | Optional | Enables live Gemini validation in `/api/validate-prompt` for custom natural-language prompts, CLI commands, and `/btw` questions (`GOOGLE_API_KEY` is also accepted). Falls back automatically to built-in bilingual validation when unset. **Security note:** on public deployments, any site visitor can trigger `/api/validate-prompt` (protected by same-origin checks and per-instance rate limiting), so configure a quota/budget cap on your key in Google AI Studio. |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Optional | Enables Google Maps JS tiles in Chapter 9's Valencia barrio rescue map. Automatically renders crisp Esri World Street Map tiles when unset. **Security note:** because `NEXT_PUBLIC_*` variables are bundled into client code, restrict this key by HTTP referrer and Maps JavaScript API in Google Cloud Console. |
| `NEXT_PUBLIC_SITE_URL` | Optional | Overrides the canonical URL for Open Graph metadata, `robots.txt`, and `sitemap.xml`. Auto-detected on Vercel via `VERCEL_PROJECT_PRODUCTION_URL`. |

---

## URL Parameters & Educator / Demo Shortcuts

Jump straight into any chapter, hero, or language for workshops, classrooms, or live demos:

| Parameter | Values | Example |
| :--- | :--- | :--- |
| `chapter` | `1`–`10` | `/?chapter=9` |
| `hero` | `nick` \| `lu` | `/?hero=lu&chapter=2` |
| `lang` | `en` \| `es` | `/?lang=es&chapter=1` |
| `unlock` | `all` | `/?unlock=all` (unlocks every chapter in the Chapter Map) |
| `scene` | `paseo` \| `home` \| `desk` | `/?chapter=1&scene=desk` (Chapter 1 jump) |

### Keyboard Shortcuts

| Key | Action |
| :---: | :--- |
| **`C`** | Open Chapter Map (jump between unlocked chapters or toggle Unlock All) |
| **`L`** | Toggle language between **English (`EN`)** and **Spanish (`ES`)** |
| **`M`** | Mute / unmute music, voices, and SFX |
| **`S`** | Skip the current intro cutscene straight to the interactive terminal |

---

## Project Structure

```text
├── public/
│   ├── audio/               # 5 original lo-fi & chiptune BGM tracks
│   ├── drop/                # Standalone Paws Valencia template & prebuilt ZIPs
│   ├── game/                # Pixel-art WebP sprites, Valencia backgrounds & 456 EN/ES voice MP3s
│   ├── icons/               # PWA & app icons
│   └── og-image.png         # Social preview banner (1200×630)
├── scripts/
│   ├── build-drop-bundles.mjs  # Builds downloadable Paws Valencia ZIP bundles
│   ├── build-game-assets.mjs   # Maintainer-only sprite pipeline for local assets-src/
│   ├── build-icons.mjs         # Maintainer-only favicon & PWA icon suite generator (assets-src/)
│   ├── build-og-image.mjs      # Generates public/og-image.png
│   └── gen-voices.mjs          # Voice manifest checker (--check) & TTS generator (ffmpeg + gemini-api)
└── src/
    ├── app/                 # Next.js 16 App Router, metadata, /api/validate-prompt
    ├── game/
    │   ├── chapter1/        # Chapter 1 (Paseo, Home, Desk)
    │   ├── chapters/ch2-10/ # Code-split Chapters 2–10 + registry.ts
    │   ├── engine/          # Canvas stage, actors, WebAudio lip-sync, i18n, persistence
    │   ├── shared/          # InteractiveTerminal, PawsAppShell, ChapterMapModal, widgets
    │   └── title/           # TitleScreen & hero selection
    └── lib/                 # Canonical site URL helper
```

## Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Next.js 16 Turbopack dev server at `http://localhost:3000` |
| `npm run build` | Build the production bundle |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint across the repository |
| `npm run voices:check` | Verify EN/ES script parity and all voiced audio clips (456 EN/ES MP3s including `@touch` variants, skipping subtitle-only lines) |
| `npm run build:og` | Regenerate `public/og-image.png` |
| `npm run build:drop` | Rebuild `public/drop/` standalone Paws Valencia bundles |

---

## Deploy Your Own Fork on Vercel

1. Fork this repository on GitHub.
2. Import your fork in [Vercel](https://vercel.com/new) — Next.js 16 is detected automatically.
3. Click **Deploy** (zero environment variables required; optionally add `GEMINI_API_KEY` or `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` in Project Settings).

---

## License & Attribution

Released under the **[MIT License](./LICENSE)** (`Copyright (c) 2026 rolottr`).

Built with **Google Antigravity** by **[@rolottr](https://x.com/rolottr)**. This is an independent community educational project and is not affiliated with, endorsed by, or sponsored by Google or Vercel.
