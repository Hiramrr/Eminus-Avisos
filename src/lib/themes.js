// Las variables de cada paleta viven en src/ui/styles/tokens.css (Lavanda) y themes.css.
// Aquí solo van el nombre y los colores del botón flotante, que se dibuja fuera de la extensión.
export const PALETTES = [
  { id: "lavanda", name: "Lavanda", float: { accent: "#d5f26a", onAccent: "#1a1f08", soft: "#dcc7f4", onSoft: "#2b1742", sheet: { light: "#fcf8fd", dark: "#1b1420" } } },
  { id: "oceano", name: "Océano", float: { accent: "#8fefd5", onAccent: "#00382c", soft: "#bcd9ff", onSoft: "#0b2a4a", sheet: { light: "#f6fafd", dark: "#0f171f" } } },
  { id: "salvia", name: "Salvia", float: { accent: "#f6df86", onAccent: "#2e2400", soft: "#c4deb4", onSoft: "#1c3410", sheet: { light: "#f8faf4", dark: "#121510" } } },
  { id: "sakura", name: "Sakura", float: { accent: "#b5efcf", onAccent: "#00391f", soft: "#ffc8d7", onSoft: "#4a1325", sheet: { light: "#fff8f9", dark: "#1d1416" } } },
  { id: "cafe", name: "Café", float: { accent: "#f5c98a", onAccent: "#3a2200", soft: "#ecd2b4", onSoft: "#3b2410", sheet: { light: "#fcf8f4", dark: "#19140f" } } },
  { id: "grafito", name: "Grafito", float: { accent: "#2a2a2f", onAccent: "#f4f4f6", soft: "#d4d4dc", onSoft: "#1b1b20", sheet: { light: "#f9f9fa", dark: "#121214" } } },
];

export const paletteById = (id) => PALETTES.find((p) => p.id === id) || PALETTES[0];

// Guarda tema y paleta en localStorage para que theme-boot.js los aplique antes del primer pintado.
export const THEME_CACHE_KEY = "emx-theme";

// Variables CSS para los botones que la extensión dibuja sobre las páginas de Eminus.
export function setFloatTokens(element, settings) {
  const { float } = paletteById(settings?.palette);
  const dark = settings?.theme === "dark" || (settings?.theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  const vars = { accent: float.accent, "on-accent": float.onAccent, soft: float.soft, "on-soft": float.onSoft, sheet: float.sheet[dark ? "dark" : "light"] };
  for (const [name, value] of Object.entries(vars)) element.style.setProperty(`--emx-${name}`, value);
}
