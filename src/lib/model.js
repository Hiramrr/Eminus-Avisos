// Reglas sobre los datos guardados que comparten el service worker, la interfaz y el botón flotante.
import { DAY } from "./format.js";

export const activityRef = (courseId, activityId) => `${courseId}-${activityId}`;
export const elementRef = (courseId, elementId) => `${courseId}-${elementId}`;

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
