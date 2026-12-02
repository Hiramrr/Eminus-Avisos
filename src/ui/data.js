import { DAY } from "../lib/format.js";
import { eventTarget, unread } from "../lib/model.js";
import { DEFAULT_SETTINGS, saveSettings, withDefaults } from "../lib/settings.js";
import { send } from "./runtime.js";

const OVERDUE_WINDOW = 14 * DAY;

export let snapshot = {};
export let settings = { ...DEFAULT_SETTINGS };
const createDetailCache = () => ({ details: new Map(), elementFiles: new Map() });
export let detailCache = createDetailCache();

export function replaceSnapshot(next) {
  const accountChanged = !!snapshot.session !== !!next.session || snapshot.session?.account !== next.session?.account;
  if (accountChanged) detailCache = createDetailCache();
  if (next.session?.account && next.data?.account && next.session.account !== next.data.account) {
    next = { ...next, data: undefined, feed: undefined };
  }
  snapshot = next;
  settings = withDefaults(next.settings);
  return accountChanged;
}

export async function updateSettings(patch) {
  settings = await saveSettings(patch);
}

export const courses = () => snapshot.data?.courses || [];
export const currentCourses = () => courses().filter((c) => c.current);
export const course = (id) => courses().find((c) => c.id === id);
export const activities = () => snapshot.data?.activities || [];
export const feed = () => snapshot.feed || [];

export function unreadRefs(target) {
  return new Set(unread(feed()).filter((e) => eventTarget(e) === target && e.kind !== "grade").map((e) => e.ref));
}

export function markTargetRead(ref, target) {
  const ids = unread(feed())
    .filter((e) => e.ref === ref && eventTarget(e) === target)
    .map((e) => e.id);
  if (ids.length) send({ type: "markRead", ids });
}

export function pending(now = Date.now()) {
  return activities().filter((a) => !a.submitted && (!a.deadline || a.deadline > now - OVERDUE_WINDOW));
}

export function cached(details, key, fn) {
  if (!details.has(key)) details.set(key, fn().catch((e) => {
    details.delete(key);
    throw e;
  }));
  return details.get(key);
}
