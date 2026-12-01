export const DEFAULT_SETTINGS = {
  // Minutos antes de la fecha límite en que llega un recordatorio.
  reminders: [1440, 180, 60],
  notify: { activities: true, content: true, grades: true, inbox: true, deadlines: true },
  syncMinutes: 15,
  badge: true,
  floating: true,
  theme: "auto",
};

export const REMINDER_OPTIONS = [
  { minutes: 2880, label: "2 días antes" },
  { minutes: 1440, label: "1 día antes" },
  { minutes: 360, label: "6 horas antes" },
  { minutes: 180, label: "3 horas antes" },
  { minutes: 60, label: "1 hora antes" },
  { minutes: 15, label: "15 minutos antes" },
];

export async function getSettings() {
  const { settings } = await chrome.storage.local.get("settings");
  return {
    ...DEFAULT_SETTINGS,
    ...(settings || {}),
    notify: { ...DEFAULT_SETTINGS.notify, ...(settings?.notify || {}) },
  };
}
