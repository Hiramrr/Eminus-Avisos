// Las variables de cada paleta viven en src/ui/styles/tokens.css (Lavanda) y themes.css.
// Aquí solo van el nombre y los colores del botón flotante, que se dibuja fuera de la extensión.
// `mark` es el color de la figura del ícono, que va sobre el fondo oscuro (`sheet.dark`).
export const PALETTES = [
  { id: "lavanda", name: "Lavanda", float: { mark: "#d5f26a", accent: "#d5f26a", onAccent: "#1a1f08", soft: "#dcc7f4", onSoft: "#2b1742", sheet: { light: "#fcf8fd", dark: "#1b1420" } } },
  { id: "oceano", name: "Océano", float: { mark: "#8fefd5", accent: "#8fefd5", onAccent: "#00382c", soft: "#bcd9ff", onSoft: "#0b2a4a", sheet: { light: "#f6fafd", dark: "#0f171f" } } },
  { id: "salvia", name: "Salvia", float: { mark: "#f6df86", accent: "#f6df86", onAccent: "#2e2400", soft: "#c4deb4", onSoft: "#1c3410", sheet: { light: "#f8faf4", dark: "#121510" } } },
  { id: "sakura", name: "Sakura", float: { mark: "#b5efcf", accent: "#b5efcf", onAccent: "#00391f", soft: "#ffc8d7", onSoft: "#4a1325", sheet: { light: "#fff8f9", dark: "#1d1416" } } },
  { id: "cafe", name: "Café", float: { mark: "#f5c98a", accent: "#f5c98a", onAccent: "#3a2200", soft: "#ecd2b4", onSoft: "#3b2410", sheet: { light: "#fcf8f4", dark: "#19140f" } } },
  { id: "grafito", name: "Grafito", float: { mark: "#ececf0", accent: "#2a2a2f", onAccent: "#f4f4f6", soft: "#d4d4dc", onSoft: "#1b1b20", sheet: { light: "#f9f9fa", dark: "#121214" } } },
];

// Temas propios: el usuario elige un solo color (`seed`) y de ahí sale la paleta completa, clara y oscura.
export const MAX_CUSTOM = 12;
const CUSTOM_ID = /^c-[a-z0-9]{1,16}$/;
const HEX = /^#[0-9a-f]{6}$/i;

export function customPalettes(settings) {
  const list = Array.isArray(settings?.customPalettes) ? settings.customPalettes : [];
  return list
    .filter((p) => CUSTOM_ID.test(p?.id) && HEX.test(p?.seed))
    .slice(0, MAX_CUSTOM)
    .map((p) => ({ id: p.id, name: String(p.name || "").slice(0, 24) || colorName(p.seed), seed: p.seed.toLowerCase(), custom: true }));
}

export function paletteById(id, custom = []) {
  const builtIn = PALETTES.find((p) => p.id === id);
  if (builtIn) return builtIn;
  const own = custom.find((p) => p.id === id);
  return own ? { ...own, float: generatePalette(own.seed).float } : PALETTES[0];
}

export const newCustomId = () => `c-${Date.now().toString(36)}`;

// ---------- Color: sRGB <-> OKLCH ----------

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function hexToOklch(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}

function oklchToRgb(L, C, H) {
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(fromLinear);
}

const inGamut = (rgb) => rgb.every((v) => v >= -0.0005 && v <= 1.0005);

// Baja el croma hasta que el color quepa en sRGB, para que no se deforme el tono.
function oklch(L, C, H) {
  let rgb = oklchToRgb(L, C, H);
  if (!inGamut(rgb)) {
    let lo = 0;
    let hi = C;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklchToRgb(L, mid, H))) lo = mid;
      else hi = mid;
    }
    rgb = oklchToRgb(L, lo, H);
  }
  return "#" + rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("");
}

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (x, y) => {
  const [a, b] = [luminance(x), luminance(y)].sort((p, q) => q - p);
  return (a + 0.05) / (b + 0.05);
};

// ---------- Generador ----------

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const STATUS = {
  light: { red: "#b3261e", amber: "#8a5a00", green: "#3b6b1f", coral: "#ffb4a6", "coral-2": "#ff9785", "on-coral": "#3d0a05" },
  dark: { red: "#ffb4ab", amber: "#f6cd7a", green: "#b9e58a", coral: "#ffb4a6", "coral-2": "#ff9785", "on-coral": "#3d0a05" },
};

const deltaE = (x, y) => {
  const [p, q] = [hexToOklch(x), hexToOklch(y)];
  const rad = Math.PI / 180;
  return Math.hypot(p.l - q.l, p.c * Math.cos(p.h * rad) - q.c * Math.cos(q.h * rad), p.c * Math.sin(p.h * rad) - q.c * Math.sin(q.h * rad));
};

// Como el acento y el tono suave comparten tono, el acento se aclara u oscurece lo mínimo
// para no fundirse con él (p. ej., el contador sobre el mosaico seleccionado).
const MIN_GAP = 0.15;
function apart(L, C, H, soft) {
  for (let d = 0; d <= 0.7; d += 0.01) {
    for (const t of [L - d, L + d]) if (t >= 0.25 && t <= 0.97 && deltaE(oklch(t, C, H), soft) >= MIN_GAP) return t;
  }
  return L;
}

// El color elegido es el acento principal; los fondos y textos se tiñen levemente con su tono.
function accent(L, C, H, soft) {
  L = apart(L, C, H, soft);
  const lime = oklch(L, C, H);
  const lime2 = oklch(L > 0.6 ? L - 0.06 : L + 0.08, C, H);
  const darkInk = oklch(0.22, Math.min(C, 0.06), H);
  const lightInk = oklch(0.98, Math.min(C, 0.015), H);
  return { lime, "lime-2": lime2, "on-lime": contrast(lime, darkInk) >= contrast(lime, lightInk) ? darkInk : lightInk };
}

export function generatePalette(seed) {
  const { l, c, h } = hexToOklch(HEX.test(seed) ? seed : "#7048e8");
  const n = Math.min(c, 0.12); // cuánto se tiñen los neutros
  const soft = Math.min(c * 0.5, 0.075);
  const lightSoft = oklch(0.9, soft, h);
  const darkSoft = oklch(0.86, Math.min(c * 0.55, 0.08), h);
  const light = {
    bg: oklch(0.985, n * 0.06, h),
    surface: oklch(0.952, n * 0.14, h),
    "surface-2": oklch(0.917, n * 0.18, h),
    "surface-3": oklch(0.872, n * 0.22, h),
    ink: oklch(0.2, n * 0.18, h),
    "ink-2": oklch(0.42, n * 0.18, h),
    "ink-3": oklch(0.57, n * 0.16, h),
    ...accent(clamp(l, 0.25, 0.93), c, h, lightSoft),
    lavender: lightSoft,
    "lavender-2": oklch(0.85, soft * 1.15, h),
    "on-lavender": oklch(0.28, Math.min(c, 0.09), h),
    "tile-off": oklch(0.94, n * 0.16, h),
    ...STATUS.light,
    focus: oklch(0.5, Math.min(c, 0.13), h),
  };
  const dark = {
    bg: oklch(0.19, n * 0.2, h),
    surface: oklch(0.235, n * 0.22, h),
    "surface-2": oklch(0.275, n * 0.24, h),
    "surface-3": oklch(0.32, n * 0.26, h),
    ink: oklch(0.95, n * 0.1, h),
    "ink-2": oklch(0.82, n * 0.16, h),
    "ink-3": oklch(0.66, n * 0.16, h),
    // Un acento oscuro se perdería contra el fondo, así que se aclara.
    ...accent(l < 0.6 ? 0.82 : Math.min(l, 0.95), l < 0.6 ? Math.min(c, 0.14) : c, h, darkSoft),
    lavender: darkSoft,
    "lavender-2": oklch(0.81, Math.min(c * 0.6, 0.09), h),
    "on-lavender": light["on-lavender"],
    "tile-off": oklch(0.26, n * 0.22, h),
    ...STATUS.dark,
    focus: darkSoft,
  };
  return {
    light,
    dark,
    float: { mark: dark.lime, accent: light.lime, onAccent: light["on-lime"], soft: darkSoft, onSoft: light["on-lavender"], sheet: { light: light.bg, dark: dark.bg } },
  };
}

const block = (selectors, vars, scheme) =>
  `${selectors.join(",\n")} {\n${Object.entries(vars).map(([k, v]) => `  --${k}: ${v};`).join("\n")}\n  color-scheme: ${scheme};\n}`;

// Mismos selectores que themes.css, con :root delante para ganarle a tokens.css aunque se cargue antes.
export function paletteCSS(id, seed) {
  if (!/^[a-z0-9-]+$/.test(id)) return "";
  const { light, dark, float } = generatePalette(seed);
  const p = `[data-palette="${id}"]`;
  const mark = { "mark-tile": float.sheet.dark, mark: float.mark };
  return [
    block([`:root${p}`, p], { ...light, ...mark }, "light"),
    `@media (prefers-color-scheme: dark) {\n${block([`:root:not([data-theme="light"])${p}`, `:root:not([data-theme="light"]) ${p}`], { ...dark, ...mark }, "dark")}\n}`,
    block([`:root[data-theme="dark"]${p}`, `:root[data-theme="dark"] ${p}`], { ...dark, ...mark }, "dark"),
  ].join("\n");
}

export const seedHue = (seed) => hexToOklch(HEX.test(seed) ? seed : "#7048e8").h;

// Mismo color con otro tono; si era casi gris, se le da color para que el cambio se note.
export function withHue(seed, hue) {
  const { l, c } = hexToOklch(HEX.test(seed) ? seed : "#7048e8");
  return c < 0.04 ? oklch(0.62, 0.15, hue) : oklch(l, c, hue);
}

const HUE_NAMES = [
  [6, "Rosa"], [22, "Frambuesa"], [40, "Rojo"], [66, "Naranja"], [88, "Ámbar"], [110, "Amarillo"], [128, "Lima"],
  [160, "Verde"], [188, "Menta"], [228, "Turquesa"], [266, "Azul"], [282, "Índigo"], [328, "Violeta"], [350, "Magenta"], [361, "Rosa"],
];

export function colorName(seed) {
  if (!HEX.test(seed)) return "Mi tema";
  const { l, c, h } = hexToOklch(seed);
  if (c < 0.03) return l < 0.35 ? "Carbón" : l > 0.8 ? "Niebla" : "Gris";
  return HUE_NAMES.find(([max]) => h < max)[1];
}

// Guarda tema y paleta en localStorage para que theme-boot.js los aplique antes del primer pintado.
export const THEME_CACHE_KEY = "emx-theme";

// Variables CSS para los botones que la extensión dibuja sobre las páginas de Eminus.
export function setFloatTokens(element, settings) {
  const { float } = paletteById(settings?.palette, customPalettes(settings));
  const dark = settings?.theme === "dark" || (settings?.theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  const vars = { mark: float.mark, "mark-tile": float.sheet.dark, accent: float.accent, "on-accent": float.onAccent, soft: float.soft, "on-soft": float.onSoft, sheet: float.sheet[dark ? "dark" : "light"] };
  for (const [name, value] of Object.entries(vars)) element.style.setProperty(`--emx-${name}`, value);
}

// ---------- Ícono ----------

// La figura del ícono (">E") en una caja de 128×128; el fondo lo pone quien la dibuja.
export const MARK_PATH =
  "M57.95 75.87C60.88 74.73 61.59 73.71 61.59 70.58V66.87C61.59 63.73 60.88 62.72 57.98 61.57L30.96 51.01C26.68 49.33 24.32 50.95 24.32 55.53V56.95C24.32 60.05 25.06 61.07 28 62.08L47.96 68.72L28 75.37C25.06 76.38 24.32 77.39 24.32 80.49V81.84C24.32 86.43 26.68 88.05 30.96 86.36ZM67.39 84.27C67.39 87.85 68.67 89.13 72.24 89.13H98.69C102.26 89.13 103.55 87.85 103.55 84.27V82.99C103.55 79.41 102.26 78.13 98.69 78.13H80.88V69.09H96.97C100.54 69.09 101.82 67.81 101.82 64.24V63.22C101.82 59.65 100.54 58.37 96.97 58.37H80.88V49.87H98.82C102.4 49.87 103.68 48.59 103.68 45.01V43.73C103.68 40.15 102.4 38.87 98.82 38.87H72.24C68.67 38.87 67.39 40.15 67.39 43.73Z";
// Mismo marco que icons/icon.svg: un cuadro redondeado con 4 de margen.
export const MARK_TILE = { inset: 4, size: 120, radius: 36 };

// El ícono siempre va en oscuro (fondo del tema oscuro + acento), así se ve igual en cualquier barra.
export function markColors(settings) {
  const { float } = paletteById(settings?.palette, customPalettes(settings));
  return { tile: float.sheet.dark, glyph: float.mark };
}

export function markSVG({ tile, glyph }) {
  const { inset, size, radius } = MARK_TILE;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect x="${inset}" y="${inset}" width="${size}" height="${size}" rx="${radius}" fill="${tile}"/><path d="${MARK_PATH}" fill="${glyph}"/></svg>`;
}

// Dibuja el ícono en un lienzo de `px`×`px` (sirve en el service worker, que no tiene DOM).
export function drawMark(ctx, px, { tile, glyph }) {
  const { inset, size, radius } = MARK_TILE;
  const k = px / 128;
  ctx.clearRect(0, 0, px, px);
  ctx.save();
  ctx.scale(k, k);
  ctx.fillStyle = tile;
  ctx.beginPath();
  ctx.roundRect(inset, inset, size, size, radius);
  ctx.fill();
  ctx.fillStyle = glyph;
  ctx.fill(new Path2D(MARK_PATH));
  ctx.restore();
}
