export const DEFAULT_SETTINGS = {
  // Minutos antes de la fecha límite en que llega un recordatorio.
  reminders: [1440, 180, 60],
  notify: { activities: true, content: true, grades: true, inbox: true, deadlines: true },
  syncMinutes: 15,
  badge: true,
  floating: true,
  theme: "auto",
  // Paleta de colores (src/lib/themes.js); el modo claro u oscuro lo decide `theme`.
  palette: "lavanda",
  // Temas propios [{ id, name, seed }]: cada uno sale de un solo color (generatePalette en themes.js).
  customPalettes: [],
  // Cómo saludar al usuario; vacío usa el nombre de Eminus.
  nickname: "",
};

export const REMINDER_OPTIONS = [
  { minutes: 2880, label: "2 días antes" },
  { minutes: 1440, label: "1 día antes" },
  { minutes: 360, label: "6 horas antes" },
  { minutes: 180, label: "3 horas antes" },
  { minutes: 60, label: "1 hora antes" },
  { minutes: 15, label: "15 minutos antes" },
];

export const SYNC_OPTIONS = [10, 15, 30, 60];

function merge(base, patch = {}) {
  return { ...base, ...patch, notify: { ...base.notify, ...(patch.notify || {}) } };
}

export function withDefaults(stored) {
  return merge(DEFAULT_SETTINGS, stored || {});
}

export async function getSettings() {
  const { settings } = await chrome.storage.local.get("settings");
  return withDefaults(settings);
}

// El service worker reacciona al cambio en `settings` (alarmas e ícono).
export async function saveSettings(patch) {
  const next = merge(await getSettings(), patch);
  await chrome.storage.local.set({ settings: next });
  return next;
}
