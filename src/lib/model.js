// Reglas sobre los datos guardados que comparten el service worker, la interfaz y el botón flotante.
import { DAY } from "./format.js";

// Actividades y elementos usan el mismo formato de ref, que ya está guardado en `known` y en el feed:
// un ref solo es único junto con su destino (eventTarget).
export const activityRef = (courseId, activityId) => `${courseId}-${activityId}`;
export const elementRef = (courseId, elementId) => `${courseId}-${elementId}`;

const ACTIVITY_EVENTS = new Set(["activity", "extension", "grade"]);

// A qué apunta una novedad: "activity", "content" o nada (avisos de la bandeja de Eminus).
export function eventTarget(event) {
  if (ACTIVITY_EVENTS.has(event.kind)) return "activity";
  return event.kind === "content" ? "content" : null;
}

// Pendientes con fecha límite todavía por delante, la más próxima primero.
export function upcoming(activities = [], now = Date.now()) {
  return activities.filter((a) => !a.submitted && a.deadline > now).sort((a, b) => a.deadline - b.deadline);
}

export function dueWithinADay(activities, now = Date.now()) {
  return upcoming(activities, now).filter((a) => a.deadline - now < DAY);
}

export function unread(feed = []) {
  return feed.filter((e) => !e.read);
}

export function countLabel(n) {
  return n > 99 ? "99+" : String(n);
}
