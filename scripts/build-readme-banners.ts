import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fontsDir = path.join(repoRoot, "packages", "ui", "vendor", "fonts");
const assetsDir = path.join(repoRoot, "assets");

function loadFontBase64(fileName: string): string {
  const fullPath = path.join(fontsDir, fileName);
  return readFileSync(fullPath).toString("base64");
}

function renderBannerSvg(mode: "light" | "dark", fonts: {
  bricolageB64: string;
  figtreeB64: string;
  geistMonoB64: string;
}): string {
  const isDark = mode === "dark";

  const palette = isDark
    ? {
        cardStops: ["#162138", "#111a2e", "#0d1424"],
        cardStroke: "#283856",
        topHighlight: "#93c5fd",
        topHighlightOpacity: "0.18",
        auraColor: "#60a5fa",
        auraOpacity: "0.16",
        pedestalFill: "#0a101d",
        pedestalStroke: "#223150",
        moteA: "#60a5fa",
        moteB: "#93c5fd",
        badgeFill: "#132342",
        badgeStroke: "#264378",
        badgeInk: "#60a5fa",
        mottoInk: "#94a3b8",
        titleInk: "#f8fafc",
        dotInk: "#64748b",
        sub1Ink: "#cbd5e1",
        sub2Ink: "#a3b4cc",
        pillLip: "#060a12",
        pillFace: "#1b2842",
        pillStroke: "#2c3f63",
        pillDot: "#60a5fa",
        pillInk: "#f8fafc",
        jewelMid: "#60a5fa",
      }
    : {
        cardStops: ["#ffffff", "#f8fafc", "#f1f6fc"],
        cardStroke: "#dbe3ee",
        topHighlight: "#ffffff",
        topHighlightOpacity: "0.85",
        auraColor: "#2563eb",
        auraOpacity: "0.13",
        pedestalFill: "#edf2f7",
        pedestalStroke: "#dbe3ee",
        moteA: "#3b82f6",
        moteB: "#93c5fd",
        badgeFill: "#eff6ff",
        badgeStroke: "#bfdbfe",
        badgeInk: "#1d4ed8",
        mottoInk: "#64748b",
        titleInk: "#0f172a",
        dotInk: "#64748b",
        sub1Ink: "#334155",
        sub2Ink: "#475569",
        pillLip: "#cbd5e1",
        pillFace: "#ffffff",
        pillStroke: "#dbe3ee",
        pillDot: "#2563eb",
        pillInk: "#0f172a",
        jewelMid: "#3b82f6",
      };

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 236" width="920" height="236" fill="none" role="img" aria-label="Mehan Studio · @alamehan — Porcelain SaaS 2.5D kinetic banner">
  <defs>
    <linearGradient id="cardBg" x1="0" y1="0" x2="920" y2="236" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${palette.cardStops[0]}"/><stop offset="58%" stop-color="${palette.cardStops[1]}"/><stop offset="100%" stop-color="${palette.cardStops[2]}"/>
    </linearGradient>
    <radialGradient id="stageAura" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(118 118) scale(118)">
      <stop offset="0%" stop-color="${palette.auraColor}" stop-opacity="${palette.auraOpacity}"/>
      <stop offset="100%" stop-color="${palette.auraColor}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="kcFace" x1="12" y1="6" x2="84" y2="88" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#1e293b"/>
      <stop offset="52%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#070b14"/>
    </linearGradient>
    <linearGradient id="kcWell" x1="16" y1="12" x2="80" y2="84" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#090e1a"/>
      <stop offset="100%" stop-color="#152036"/>
    </linearGradient>
    <radialGradient id="kcGlow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="scale(34)">
      <stop offset="0%" stop-color="#3b82f6" stop-opacity="0.38"/>
      <stop offset="100%" stop-color="#3b82f6" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="pTop" x1="24" y1="20" x2="68" y2="76" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="70%" stop-color="#f1f5f9"/>
      <stop offset="100%" stop-color="#dbeafe"/>
    </linearGradient>
    <linearGradient id="pWall" x1="24" y1="22" x2="70" y2="78" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#94a3b8"/>
      <stop offset="100%" stop-color="#475569"/>
    </linearGradient>
    <linearGradient id="jewelGrad" x1="-5" y1="-5" x2="6" y2="6" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#93c5fd"/>
      <stop offset="45%" stop-color="${palette.jewelMid}"/>
      <stop offset="100%" stop-color="#1d4ed8"/>
    </linearGradient>
    <style>
      @font-face {
        font-family: 'MehanDisplay';
        src: url('data:font/woff2;base64,${fonts.bricolageB64}') format('woff2');
        font-weight: 200 800;
        font-style: normal;
      }
      @font-face {
        font-family: 'MehanBody';
        src: url('data:font/woff2;base64,${fonts.figtreeB64}') format('woff2');
        font-weight: 300 800;
        font-style: normal;
      }
      @font-face {
        font-family: 'MehanMono';
        src: url('data:font/woff2;base64,${fonts.geistMonoB64}') format('woff2');
        font-weight: 600;
        font-style: normal;
      }
      .display { font-family: 'MehanDisplay', -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-weight: 800; }
      .body    { font-family: 'MehanBody', -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
      .mono    { font-family: 'MehanMono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-weight: 600; }
      .alm-glow  { animation: glowPulse 3.2s ease-in-out infinite; }
      .alm-frame { animation: frameFloat 3.2s cubic-bezier(0.34, 1.56, 0.64, 1) infinite; }
      .alm-b1    { animation: bladeWave1 3.2s cubic-bezier(0.34, 1.56, 0.64, 1) infinite; }
      .alm-b2    { animation: bladeWave2 3.2s cubic-bezier(0.34, 1.56, 0.64, 1) infinite; }
      .alm-b3    { animation: bladeWave3 3.2s cubic-bezier(0.34, 1.56, 0.64, 1) infinite; }
      .alm-orb   { animation: orbPop 3.2s cubic-bezier(0.34, 1.56, 0.64, 1) infinite; }
      .alm-ring  { animation: orbRipple 3.2s cubic-bezier(0.16, 1, 0.3, 1) infinite; }
      .alm-spark { animation: sparkGlint 3.2s cubic-bezier(0.34, 1.56, 0.64, 1) infinite; }
      .mote-a    { animation: moteFloat 4.6s ease-in-out infinite; }
      .mote-b    { animation: moteFloat 4.6s ease-in-out 2.3s infinite; }
      @keyframes glowPulse {
        0%, 100% { transform: scale(1); opacity: 0.72; }
        56% { transform: scale(1.18); opacity: 1; }
      }
      @keyframes frameFloat {
        0%, 100% { transform: translate(0px, 0px); }
        12% { transform: translate(0px, 1.2px); }
        32% { transform: translate(0px, -1.6px); }
        68% { transform: translate(0px, -1px); }
      }
      @keyframes bladeWave1 {
        0%, 100% { transform: translate(0px, 0px); }
        18% { transform: translate(-2.6px, -2.8px); }
        38% { transform: translate(0.8px, 0.8px); }
        68% { transform: translate(0px, -1px); }
      }
      @keyframes bladeWave2 {
        0%, 8%, 100% { transform: translate(0px, 0px); }
        26% { transform: translate(-2.8px, -2.8px); }
        46% { transform: translate(0.8px, 0.8px); }
        72% { transform: translate(0px, -1px); }
      }
      @keyframes bladeWave3 {
        0%, 16%, 100% { transform: translate(0px, 0px); }
        34% { transform: translate(-3px, -2.8px); }
        52% { transform: translate(1px, 0.8px); }
        76% { transform: translate(0px, -1px); }
      }
      @keyframes orbPop {
        0%, 42%, 100% { transform: scale(1); }
        49% { transform: scale(0.82); }
        58% { transform: scale(1.26); }
        72% { transform: scale(0.95); }
        84% { transform: scale(1.03); }
      }
      @keyframes orbRipple {
        0%, 50%, 100% { transform: scale(0.65); opacity: 0; }
        56% { transform: scale(1.05); opacity: 0.88; }
        82% { transform: scale(2.3); opacity: 0; }
      }
      @keyframes sparkGlint {
        0%, 50%, 84%, 100% { transform: scale(0) rotate(0deg); opacity: 0; }
        62% { transform: scale(1.18) rotate(45deg); opacity: 1; }
        76% { transform: scale(0.4) rotate(90deg); opacity: 0; }
      }
      @keyframes moteFloat {
        0%, 100% { transform: translate(0px, 0px); opacity: 0.45; }
        50% { transform: translate(0px, -5px); opacity: 0.95; }
      }
      @media (prefers-reduced-motion: reduce) {
        .alm-glow, .alm-frame, .alm-b1, .alm-b2, .alm-b3, .alm-orb, .alm-ring, .alm-spark, .mote-a, .mote-b { animation: none !important; }
      }
    </style>
  </defs>

  <!-- Outer Porcelain SaaS Showcase Card -->
  <rect x="2" y="2" width="916" height="232" rx="22" fill="url(#cardBg)" stroke="${palette.cardStroke}" stroke-width="1.5"/>
  <path d="M28 3.5H892" stroke="${palette.topHighlight}" stroke-opacity="${palette.topHighlightOpacity}" stroke-width="1"/>
  <circle cx="118" cy="118" r="112" fill="url(#stageAura)"/>

  <!-- Left Stage Recessed Porcelain Well and Ambient Motes -->
  <rect x="38" y="38" width="160" height="160" rx="36" fill="${palette.pedestalFill}" fill-opacity="0.88" stroke="${palette.pedestalStroke}" stroke-width="1"/>
  <circle cx="52" cy="54" r="2.5" fill="${palette.moteA}" class="mote-a"/>
  <circle cx="184" cy="182" r="2" fill="${palette.moteB}" class="mote-b"/>

  <!-- 2.5D Kinetic @alamehan Hardware Keycap Emblem -->
  <g transform="translate(51.8, 51.8) scale(1.38)">
    <rect x="4" y="9.2" width="88" height="85" rx="22" fill="#0f172a" opacity="0.14"/><rect x="4" y="7.2" width="88" height="84.5" rx="22" fill="#070b14"/>
    <rect x="4" y="4" width="88" height="84" rx="22" fill="url(#kcFace)" stroke="#334155" stroke-width="1.2"/>
    <rect x="9" y="9" width="78" height="74" rx="17" fill="url(#kcWell)" stroke="#1e293b" stroke-width="1"/>
    <path d="M20 5.5H76" stroke="#94a3b8" stroke-width="1.3" stroke-linecap="round" opacity="0.42"/>
    <g transform="translate(54, 54)"><circle cx="0" cy="0" r="32" fill="url(#kcGlow)" class="alm-glow"/></g>

    <g class="alm-frame">
      <path d="M33.49 22.87H61.98C66.93 22.87 70.94 26.88 70.94 31.82H33.49V77.82C28.54 77.82 24.53 73.81 24.53 68.86V31.82C24.53 26.88 28.54 22.87 33.49 22.87Z" fill="url(#pWall)"/>
      <path d="M33.49 20.27H61.98C66.93 20.27 70.94 24.28 70.94 29.22H33.49V75.22C28.54 75.22 24.53 71.21 24.53 66.26V29.22C24.53 24.28 28.54 20.27 33.49 20.27Z" fill="url(#pTop)"/>
    </g>
    <g class="alm-b1">
      <path d="M51.07 47.46C53.98 42.48 61.03 38.44 66.80 38.44L64.46 42.45C61.54 47.43 54.50 51.47 48.73 51.47L51.07 47.46Z" fill="url(#pWall)"/>
      <path d="M51.07 45.16C53.98 40.18 61.03 36.14 66.80 36.14L64.46 40.15C61.54 45.13 54.50 49.17 48.73 49.17L51.07 45.16Z" fill="url(#pTop)"/>
    </g>
    <g class="alm-b2">
      <path d="M43.45 60.50C46.37 55.51 53.41 51.47 59.19 51.47L56.86 55.46C53.94 60.45 46.89 64.49 41.11 64.49L43.45 60.50Z" fill="url(#pWall)"/>
      <path d="M43.45 58.20C46.37 53.21 53.41 49.17 59.19 49.17L56.86 53.16C53.94 58.15 46.89 62.19 41.11 62.19L43.45 58.20Z" fill="url(#pTop)"/>
    </g>
    <g class="alm-b3">
      <path d="M35.83 73.52C38.74 68.54 45.79 64.49 51.56 64.49L49.22 68.49C46.31 73.48 39.26 77.52 33.49 77.52L35.83 73.52Z" fill="url(#pWall)"/>
      <path d="M35.83 71.22C38.74 66.24 45.79 62.19 51.56 62.19L49.22 66.19C46.31 71.18 39.26 75.22 33.49 75.22L35.83 71.22Z" fill="url(#pTop)"/>
    </g>

    <g transform="translate(65.54, 69.73)">
      <circle cx="0" cy="0" r="6.2" stroke="#60a5fa" stroke-width="2" class="alm-ring"/>
      <circle cx="0" cy="2.3" r="5.7" fill="#050811" opacity="0.65"/>
      <g class="alm-orb">
        <circle cx="0" cy="0" r="5.7" fill="url(#jewelGrad)"/>
        <circle cx="-1.84" cy="-1.83" r="1.75" fill="#ffffff" opacity="0.9"/>
      </g>
    </g>
    <g transform="translate(72.5, 62.5)">
      <path d="M0 -3.8L1 -1L3.8 0L1 1L0 3.8L-1 1L-3.8 0L-1 -1Z" fill="#93c5fd" class="alm-spark"/>
    </g>
  </g>

  <!-- Right Editorial Stage (Bricolage Grotesque + Figtree + Geist Mono) -->
  <rect x="232" y="38" width="218" height="24" rx="12" fill="${palette.badgeFill}" stroke="${palette.badgeStroke}" stroke-width="1"/>
  <text x="245" y="54" class="mono" fill="${palette.badgeInk}" font-size="11" letter-spacing="0.02em">@alamehan&#160;·&#160;3D FILM STUDIO</text>
  <text x="884" y="54" text-anchor="end" class="mono" fill="${palette.mottoInk}" font-size="11" letter-spacing="0.03em">COMPLEX&#160;→&#160;SIMPLE</text>

  <text x="232" y="100" class="display" fill="${palette.titleInk}" font-size="31" letter-spacing="-0.025em">Mehan Studio<tspan dx="5" fill="${palette.dotInk}" font-weight="600">·</tspan><tspan dx="5">@alamehan</tspan></text>
  <text x="232" y="128" class="body" fill="${palette.sub1Ink}" font-size="14.5" font-weight="500">Local-first 3D short-film engine, pluggable visual style packs &amp; deterministic physics</text>
  <text x="232" y="150" class="body" fill="${palette.sub2Ink}" font-size="14.5" font-weight="450">co-directed with Antigravity or any free web AI at $0 extra subscription cost.</text>

  <!-- 3 Tactile 2.5D Feature Pills -->
  <g transform="translate(232, 170)">
    <rect x="0" y="2" width="210" height="28" rx="9" fill="${palette.pillLip}"/>
    <rect x="0" y="0" width="210" height="28" rx="9" fill="${palette.pillFace}" stroke="${palette.pillStroke}" stroke-width="1"/>
    <circle cx="14" cy="14" r="3.2" fill="${palette.pillDot}"/>
    <text x="24" y="18" class="body" fill="${palette.pillInk}" font-size="12" font-weight="600">Pluggable 3D Style Packs</text>

    <g transform="translate(220, 0)">
      <rect x="0" y="2" width="208" height="28" rx="9" fill="${palette.pillLip}"/>
      <rect x="0" y="0" width="208" height="28" rx="9" fill="${palette.pillFace}" stroke="${palette.pillStroke}" stroke-width="1"/>
      <circle cx="14" cy="14" r="3.2" fill="${palette.pillDot}"/>
      <text x="24" y="18" class="body" fill="${palette.pillInk}" font-size="12" font-weight="600">$0 Local Voice &amp; -14 LUFS</text>
    </g>

    <g transform="translate(438, 0)">
      <rect x="0" y="2" width="214" height="28" rx="9" fill="${palette.pillLip}"/>
      <rect x="0" y="0" width="214" height="28" rx="9" fill="${palette.pillFace}" stroke="${palette.pillStroke}" stroke-width="1"/>
      <circle cx="14" cy="14" r="3.2" fill="${palette.pillDot}"/>
      <text x="24" y="18" class="body" fill="${palette.pillInk}" font-size="12" font-weight="600">Antigravity + Free BYOAI</text>
    </g>
  </g>
</svg>
`;
}

export function buildReadmeBanners(): { lightPath: string; darkPath: string } {
  mkdirSync(assetsDir, { recursive: true });
  const fonts = {
    bricolageB64: loadFontBase64("bricolage-grotesque-latin-opsz-normal.woff2"),
    figtreeB64: loadFontBase64("figtree-latin-wght-normal.woff2"),
    geistMonoB64: loadFontBase64("geist-mono-latin-600-normal.woff2"),
  };

  const lightPath = path.join(assetsDir, "readme-header-light.svg");
  const darkPath = path.join(assetsDir, "readme-header-dark.svg");
  writeFileSync(lightPath, renderBannerSvg("light", fonts), "utf8");
  writeFileSync(darkPath, renderBannerSvg("dark", fonts), "utf8");
  return { lightPath, darkPath };
}

const isDirectCli =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectCli) {
  const out = buildReadmeBanners();
  console.log(`[build:banners] Wrote ${path.relative(repoRoot, out.lightPath)} & ${path.relative(repoRoot, out.darkPath)}`);
}
