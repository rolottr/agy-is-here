#!/usr/bin/env node
/**
 * Generates the 1200x630 OpenGraph / Twitter social preview image (`public/og-image.png`)
 * by compositing the Valencia Turia Festival twilight skyline, Logo #1 (`Press Start 2P`
 * 16-bit pixel bevel Cyan→Gold `AGY IS HERE`), clean subtitle, and crisp foreground
 * sprites (Nick, Lu, happy Mia, Agy).
 */
import sharp from "sharp";
import path from "node:path";

const WIDTH = 1200;
const HEIGHT = 630;

const GAME_DIR = path.resolve("public/game");
const LOGO_PATH = path.join(GAME_DIR, "logo.webp");
const OUT_PATH = path.resolve("public/og-image.png");

const BG_PATH = path.join(GAME_DIR, "bg-turia-festival.webp");
const ALEX_PATH = path.join(GAME_DIR, "alex-idle.webp");
const LU_PATH = path.join(GAME_DIR, "lu-idle.webp");
const DOG_PATH = path.join(GAME_DIR, "dog-happy.webp");
const AGGY_PATH = path.join(GAME_DIR, "aggy-excited.webp");

function makeBackdropOverlaySvg() {
  return Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs>
    <radialGradient id="centerScrim" cx="50%" cy="32%" r="60%">
      <stop offset="0%" stop-color="#040718" stop-opacity="0.82" />
      <stop offset="52%" stop-color="#060c22" stop-opacity="0.54" />
      <stop offset="100%" stop-color="#030510" stop-opacity="0.24" />
    </radialGradient>
    <linearGradient id="edgeVignette" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#040716" stop-opacity="0.72" />
      <stop offset="30%" stop-color="#040716" stop-opacity="0.14" />
      <stop offset="72%" stop-color="#040716" stop-opacity="0.14" />
      <stop offset="100%" stop-color="#03050f" stop-opacity="0.72" />
    </linearGradient>
    <radialGradient id="logoHalo" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.34" />
      <stop offset="60%" stop-color="#38bdf8" stop-opacity="0.1" />
      <stop offset="100%" stop-color="#38bdf8" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="cometFade" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0" />
      <stop offset="28%" stop-color="#ffffff" stop-opacity="1" />
      <stop offset="100%" stop-color="#ffffff" stop-opacity="1" />
    </linearGradient>
    <mask id="cometMask">
      <rect x="810" y="70" width="460" height="100" fill="url(#cometFade)" />
    </mask>
  </defs>

  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#centerScrim)" />
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#edgeVignette)" />

  <!-- Soft cosmic cyan halo behind Logo #1 -->
  <ellipse cx="600" cy="176" rx="460" ry="118" fill="url(#logoHalo)" />

  <!-- Pixel rainbow comet streak sweeping cleanly from upper-right edge behind HERE -->
  <g opacity="0.86" transform="rotate(-14 980 110)" mask="url(#cometMask)">
    <rect x="820" y="88" width="460" height="8" fill="#fb7185" />
    <rect x="812" y="96" width="468" height="8" fill="#fb923c" />
    <rect x="804" y="104" width="476" height="8" fill="#facc15" />
    <rect x="796" y="112" width="484" height="8" fill="#4ade80" />
    <rect x="788" y="120" width="492" height="8" fill="#38bdf8" />
    <rect x="780" y="128" width="500" height="8" fill="#a78bfa" />
  </g>

  <!-- Crisp 4-point pixel stars -->
  <g fill="#fde047">
    <rect x="172" y="76" width="6" height="18" />
    <rect x="166" y="82" width="18" height="6" />
    <rect x="976" y="64" width="6" height="18" />
    <rect x="970" y="70" width="18" height="6" />
    <rect x="1064" y="148" width="4" height="12" />
    <rect x="1060" y="152" width="12" height="4" />
  </g>
  <g fill="#7dd3fc">
    <rect x="122" y="164" width="6" height="18" />
    <rect x="116" y="170" width="18" height="6" />
    <rect x="898" y="54" width="4" height="12" />
    <rect x="894" y="58" width="12" height="4" />
    <rect x="252" y="256" width="4" height="12" />
    <rect x="248" y="260" width="12" height="4" />
  </g>
  <g fill="#ffffff" opacity="0.88">
    <rect x="96" y="54" width="4" height="4" />
    <rect x="308" y="48" width="4" height="4" />
    <rect x="822" y="42" width="4" height="4" />
    <rect x="1102" y="80" width="4" height="4" />
    <rect x="1142" y="176" width="4" height="4" />
    <rect x="78" y="220" width="4" height="4" />
  </g>

  <!-- Subtle ground contact shadows under the character cast -->
  <ellipse cx="128" cy="614" rx="70" ry="14" fill="#02040d" opacity="0.62" />
  <ellipse cx="322" cy="604" rx="68" ry="12" fill="#02040d" opacity="0.56" />
  <ellipse cx="1072" cy="614" rx="70" ry="14" fill="#02040d" opacity="0.62" />
  <ellipse cx="892" cy="596" rx="56" ry="11" fill="#02040d" opacity="0.44" />
</svg>`);
}

function makeSubtitleAndFrameSvg() {
  return Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs>
    <linearGradient id="rainbowRule" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#38bdf8" />
      <stop offset="28%" stop-color="#4ade80" />
      <stop offset="54%" stop-color="#facc15" />
      <stop offset="78%" stop-color="#fb923c" />
      <stop offset="100%" stop-color="#f472b6" />
    </linearGradient>
    <filter id="textShadow" x="-10%" y="-20%" width="120%" height="150%">
      <feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#020617" flood-opacity="0.9" />
    </filter>
  </defs>

  <!-- Rainbow accent underline bar -->
  <rect x="320" y="250" width="560" height="6" rx="3" fill="url(#rainbowRule)" />

  <!-- Single clean subtitle pill -->
  <g transform="translate(600, 314)">
    <rect
      x="-396"
      y="-32"
      width="792"
      height="64"
      rx="32"
      fill="#060b1f"
      fill-opacity="0.86"
      stroke="#38bdf8"
      stroke-opacity="0.42"
      stroke-width="1.5"
    />
    <text
      x="0"
      y="9"
      text-anchor="middle"
      font-family="-apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif"
      font-size="27"
      font-weight="700"
      letter-spacing="0.2"
      fill="#f8fafc"
      filter="url(#textShadow)"
    >Learn Antigravity by rescuing Valencia&#39;s lost dogs</text>
  </g>

  <!-- Crisp outer frame -->
  <rect x="10" y="10" width="${WIDTH - 20}" height="${HEIGHT - 20}" rx="18" fill="none" stroke="#38bdf8" stroke-opacity="0.32" stroke-width="2" />
</svg>`);
}

async function buildOgImage() {
  const [bgBuf, logoBuf, alexBuf, luBuf, dogBuf, aggyBuf] = await Promise.all([
    sharp(BG_PATH)
      .resize(WIDTH, HEIGHT, { fit: "cover", position: "center" })
      .modulate({ saturation: 1.08, brightness: 0.96 })
      .png()
      .toBuffer(),
    sharp(LOGO_PATH)
      .resize({ width: 836, kernel: "lanczos3" })
      .png()
      .toBuffer(),
    sharp(ALEX_PATH)
      .resize({ height: 396, kernel: "lanczos3" })
      .png()
      .toBuffer(),
    sharp(LU_PATH)
      .flop()
      .resize({ height: 388, kernel: "lanczos3" })
      .png()
      .toBuffer(),
    sharp(DOG_PATH)
      .resize({ height: 186, kernel: "lanczos3" })
      .png()
      .toBuffer(),
    sharp(AGGY_PATH)
      .resize({ height: 168, kernel: "lanczos3" })
      .png()
      .toBuffer(),
  ]);

  const [logoMeta, alexMeta, luMeta, dogMeta, aggyMeta] = await Promise.all([
    sharp(logoBuf).metadata(),
    sharp(alexBuf).metadata(),
    sharp(luBuf).metadata(),
    sharp(dogBuf).metadata(),
    sharp(aggyBuf).metadata(),
  ]);

  const logoLeft = Math.round((WIDTH - (logoMeta.width ?? 836)) / 2);
  const logoTop = 122;

  const alexLeft = 52;
  const alexTop = HEIGHT - (alexMeta.height ?? 396) - 12;

  const dogLeft = 240;
  const dogTop = HEIGHT - (dogMeta.height ?? 186) - 20;

  const luLeft = WIDTH - (luMeta.width ?? 150) - 52;
  const luTop = HEIGHT - (luMeta.height ?? 388) - 12;

  const aggyLeft = luLeft - (aggyMeta.width ?? 172) - 26;
  const aggyTop = HEIGHT - (aggyMeta.height ?? 168) - 48;

  await sharp(bgBuf)
    .composite([
      { input: makeBackdropOverlaySvg(), top: 0, left: 0 },
      { input: alexBuf, left: alexLeft, top: alexTop },
      { input: dogBuf, left: dogLeft, top: dogTop },
      { input: luBuf, left: luLeft, top: luTop },
      { input: aggyBuf, left: aggyLeft, top: aggyTop },
      { input: logoBuf, left: logoLeft, top: logoTop },
      { input: makeSubtitleAndFrameSvg(), top: 0, left: 0 },
    ])
    .png({ palette: true, quality: 90, compressionLevel: 9, effort: 10 })
    .toFile(OUT_PATH);

  console.log(`Generated ${OUT_PATH} (${WIDTH}x${HEIGHT})`);
}

await buildOgImage();
