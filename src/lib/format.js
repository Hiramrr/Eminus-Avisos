const MIN = 60_000;
const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

export function startOfDay(t) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

// Tiempo que falta, corto: «12 min», «3 h 20 min», «2 d 4 h», «15 días».
export function countdown(deadline, now = Date.now()) {
  const left = deadline - now;
  if (left <= 0) return "Vencida";
  if (left < HOUR) return `${Math.max(1, Math.floor(left / MIN))} min`;
  if (left < DAY) {
    const h = Math.floor(left / HOUR);
    const m = Math.floor((left % HOUR) / MIN);
    return m ? `${h} h ${m} min` : `${h} h`;
  }
  if (left < 7 * DAY) {
    const d = Math.floor(left / DAY);
    const h = Math.floor((left % DAY) / HOUR);
    return h ? `${d} d ${h} h` : `${d} d`;
  }
  return `${Math.round(left / DAY)} días`;
}

// Tiempo redondeado para los avisos del sistema: «50 min», «3 h», «2 días».
export function roughly(ms) {
  const min = Math.max(1, Math.round(ms / MIN));
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} días`;
}

// Reloj largo para la siguiente entrega.
export function clock(deadline, now = Date.now()) {
  let left = Math.max(0, deadline - now);
  const d = Math.floor(left / DAY);
  left -= d * DAY;
  const h = Math.floor(left / HOUR);
  left -= h * HOUR;
  const m = Math.floor(left / MIN);
  const s = Math.floor((left - m * MIN) / 1000);
  return { d, h, m, s };
}

export function urgency(deadline, now = Date.now()) {
  if (!deadline) return "none";
  const left = deadline - now;
  if (left <= 0) return "late";
  if (left < DAY) return "high";
  if (left < 3 * DAY) return "mid";
  return "low";
}

export function ago(t, now = Date.now()) {
  const diff = now - t;
  if (diff < MIN) return "ahora";
  if (diff < HOUR) return `hace ${Math.floor(diff / MIN)} min`;
  if (diff < DAY) return `hace ${Math.floor(diff / HOUR)} h`;
  const days = Math.floor((startOfDay(now) - startOfDay(t)) / DAY);
  if (days === 1) return "ayer";
  if (days < 7) return `hace ${days} días`;
  return shortDate(t);
}

const dayFmt = new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short" });
const timeFmt = new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit" });
const longFmt = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

export function shortDate(t) {
  return dayFmt.format(t).replace(/\./g, "");
}

export function dueLabel(t, now = Date.now()) {
  const day = Math.round((startOfDay(t) - startOfDay(now)) / DAY);
  const time = timeFmt.format(t);
  if (day === 0) return `hoy, ${time}`;
  if (day === 1) return `mañana, ${time}`;
  if (day === -1) return `ayer, ${time}`;
  return `${shortDate(t)}, ${time}`;
}

export function longDate(t) {
  const text = longFmt.format(t);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function dueGroup(deadline, now = Date.now()) {
  if (!deadline) return "Sin fecha límite";
  if (deadline <= now) return "Vencidas";
  const days = Math.round((startOfDay(deadline) - startOfDay(now)) / DAY);
  if (days === 0) return "Hoy";
  if (days === 1) return "Mañana";
  if (days < 7) return "Esta semana";
  return "Más adelante";
}

export const GROUP_ORDER = ["Vencidas", "Hoy", "Mañana", "Esta semana", "Más adelante", "Sin fecha límite"];

export function size(bytes) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function grade(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export function greeting(now = new Date()) {
  const h = now.getHours();
  if (h < 12) return "Buenos días";
  if (h < 19) return "Buenas tardes";
  return "Buenas noches";
}
