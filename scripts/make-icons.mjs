// Generates web icons and the source images for `npx capacitor-assets generate`.
// Usage: node scripts/make-icons.mjs
import sharp from "sharp";
import fs from "node:fs";

const mark = (size, extra = "") => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2f5bf5"/><stop offset="1" stop-color="#1838c4"/></linearGradient></defs>
  ${extra}
  <path d="M50 18A24 24 0 1 0 56 34H34" fill="none" stroke="url(#g)" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M45 22c-6 0-10.5 4.5-10.5 10.2 0 7.3 10.5 17.8 10.5 17.8s10.5-10.5 10.5-17.8C55.5 26.5 51 22 45 22z" fill="#ffc629" stroke="#fff" stroke-width="2.5"/>
  <circle cx="45" cy="32" r="3.8" fill="#1838c4"/>
  <path d="M57 6l1.4 3.6L62 11l-3.6 1.4L57 16l-1.4-3.6L52 11l3.6-1.4z" fill="#5f84fb"/>
</svg>`;

const onBg = async (size, bg, scale) => {
  const inner = Math.round(size * scale);
  const logo = await sharp(Buffer.from(mark(inner))).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: bg } })
    .composite([{ input: logo, gravity: "center" }]).png();
};

fs.mkdirSync("assets", { recursive: true });
fs.mkdirSync("client/public", { recursive: true });

// Web
await (await onBg(512, "#ffffff", 0.72)).toFile("client/public/icon-512.png");
await (await onBg(192, "#ffffff", 0.72)).toFile("client/public/icon-192.png");
await (await onBg(64, { r: 0, g: 0, b: 0, alpha: 0 }, 1)).toFile("client/public/favicon.png");

// Native sources (capacitor-assets)
await (await onBg(1024, "#ffffff", 0.66)).toFile("assets/icon-only.png");
await (await onBg(1024, { r: 0, g: 0, b: 0, alpha: 0 }, 0.5)).toFile("assets/icon-foreground.png");
await sharp({ create: { width: 1024, height: 1024, channels: 4, background: "#ffffff" } }).png().toFile("assets/icon-background.png");

const splash = (bg, word) => `
<svg xmlns="http://www.w3.org/2000/svg" width="2732" height="2732">
  <rect width="2732" height="2732" fill="${bg}"/>
  <circle cx="1366" cy="1220" r="300" fill="#fff"/>
  <text x="1366" y="1720" font-family="Segoe UI, Arial, sans-serif" font-size="210" font-weight="800" text-anchor="middle">
    <tspan fill="${word}">Guay</tspan><tspan fill="#ffc629">Go</tspan>
  </text>
</svg>`;
for (const [file, bg, word] of [["assets/splash.png", "#1d47e6", "#ffffff"], ["assets/splash-dark.png", "#0f1b4d", "#ffffff"]]) {
  const logo = await sharp(Buffer.from(mark(440))).png().toBuffer();
  await sharp(Buffer.from(splash(bg, word))).composite([{ input: logo, left: 1366 - 220, top: 1220 - 220 }]).png().toFile(file);
}

// Social preview (centered safe zone so both WhatsApp square crops and wide 1200x630 cards look crisp)
const og = `
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#2f5bf5"/>
      <stop offset="58%" stop-color="#1838c4"/>
      <stop offset="100%" stop-color="#0f1b4d"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="38%" r="55%">
      <stop offset="0%" stop-color="#5f84fb" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#0f1b4d" stop-opacity="0"/>
    </radialGradient>
    <filter id="sh" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="14" stdDeviation="18" flood-color="#0a1238" flood-opacity="0.42"/>
    </filter>
  </defs>

  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#glow)"/>

  <!-- Decorative accents -->
  <circle cx="1128" cy="72" r="165" fill="#ffc629" opacity="0.92"/>
  <circle cx="48" cy="595" r="140" fill="#ffc629" opacity="0.88"/>
  <circle cx="155" cy="110" r="85" fill="#5f84fb" opacity="0.22"/>
  <circle cx="1055" cy="540" r="110" fill="#5f84fb" opacity="0.18"/>
  <!-- Subtle soundwave bars on sides -->
  <g fill="#ffffff" opacity="0.14">
    <rect x="112" y="275" width="10" height="80" rx="5"/>
    <rect x="134" y="245" width="10" height="140" rx="5"/>
    <rect x="156" y="265" width="10" height="100" rx="5"/>
    <rect x="178" y="290" width="10" height="50" rx="5"/>
    <rect x="1012" y="290" width="10" height="50" rx="5"/>
    <rect x="1034" y="265" width="10" height="100" rx="5"/>
    <rect x="1056" y="245" width="10" height="140" rx="5"/>
    <rect x="1078" y="275" width="10" height="80" rx="5"/>
  </g>

  <!-- Centered logo badge -->
  <rect x="498" y="56" width="204" height="204" rx="54" fill="#ffffff" filter="url(#sh)"/>

  <!-- Wordmark -->
  <text x="600" y="366" font-family="Segoe UI, Arial, sans-serif" font-size="108" font-weight="900" text-anchor="middle" letter-spacing="-2">
    <tspan fill="#ffffff">Guay</tspan><tspan fill="#ffc629">Go</tspan>
  </text>

  <!-- Tagline -->
  <text x="600" y="432" font-family="Segoe UI, Arial, sans-serif" font-size="36" font-weight="700" fill="#eef3ff" text-anchor="middle">
    Conecta. Compite. Comparte tu música.
  </text>

  <!-- Feature pills -->
  <g font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="700" text-anchor="middle">
    <rect x="206" y="476" width="246" height="56" rx="28" fill="#ffffff" fill-opacity="0.14" stroke="#ffffff" stroke-opacity="0.24" stroke-width="1.5"/>
    <text x="329" y="512" fill="#ffffff">Misiones y Fotos</text>

    <rect x="476" y="476" width="248" height="56" rx="28" fill="#ffc629"/>
    <text x="600" y="512" fill="#0f1b4d">GuayGo Música</text>

    <rect x="748" y="476" width="246" height="56" rx="28" fill="#ffffff" fill-opacity="0.14" stroke="#ffffff" stroke-opacity="0.24" stroke-width="1.5"/>
    <text x="871" y="512" fill="#ffffff">Ligas y Amigos</text>
  </g>
</svg>`;
const ogLogo = await sharp(Buffer.from(mark(154))).png().toBuffer();
const ogComposite = sharp(Buffer.from(og)).composite([{ input: ogLogo, left: 600 - 77, top: 56 + 25 }]);
await ogComposite.clone().jpeg({ quality: 90, mozjpeg: true }).toFile("client/public/og-image.jpg");
await ogComposite.clone().png().toFile("client/public/og.png");
console.log("Iconos y miniatura OG generados");
