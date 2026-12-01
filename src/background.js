import { activityWebURL, contentWebURL, Eminus, EminusError, signIn, WEB } from "./lib/api.js";
import { getSettings } from "./lib/settings.js";
import { mapLimit, readToken } from "./lib/util.js";
import { clearCredentials, loadCredentials, saveCredentials } from "./lib/vault.js";

const SYNC_ALARM = "sync";
const TICK_ALARM = "tick";
const CONTENT_EVERY_MS = 30 * 60_000;
const FRESH_WINDOW_MS = 3 * 86_400_000;
const FEED_LIMIT = 120;
const ICON = chrome.runtime.getURL("icons/icon128.png");

const local = chrome.storage.local;

// Si Chrome detuvo el service worker a mitad de una sincronización, la marca quedó puesta.
local.set({ syncing: false });

// ---------- Sesión ----------

async function getSession() {
  const { session } = await local.get("session");
  return session && session.token ? session : null;
}

async function setSession(token, source) {
  const claims = readToken(token);
  if (claims.exp && claims.exp < Date.now()) return false;
  const { data } = await local.get("data");
  // Otra cuenta: empezar de cero para no mezclar pendientes ni avisos.
  if (claims.account && data?.account && data.account !== claims.account) {
    await local.remove(["data", "known", "feed", "reminded"]);
  }
  await local.set({ session: { token, exp: claims.exp, account: claims.account, source, savedAt: Date.now() } });
  await local.set({ status: { state: "ok" } });
  return true;
}

async function validToken() {
  const session = await getSession();
  if (session && (!session.exp || session.exp - Date.now() > 2 * 60_000)) return session.token;
  return renew();
}

async function renew() {
  const creds = await loadCredentials();
  if (!creds) return null;
  try {
    const grant = await signIn(creds.username, creds.password);
    await setSession(grant.token, "login");
    return grant.token;
  } catch (error) {
    if (error.kind === "credentials" || error.kind === "passwordChange") await clearCredentials();
    throw error;
  }
}

// ---------- Sincronización ----------

let syncing = null;

function sync(reason) {
  if (!syncing) {
    syncing = runSync(reason).finally(() => {
      syncing = null;
    });
  }
  return syncing;
}

async function runSync(reason) {
  await local.set({ syncing: true });
  try {
    let token = await validToken();
    if (!token) throw new EminusError("signedOut");
    try {
      await pull(new Eminus(token), reason);
    } catch (error) {
      if (error.kind !== "signedOut") throw error;
      token = await renew();
      if (!token) throw error;
      await pull(new Eminus(token), reason);
    }
    await local.set({ status: { state: "ok", at: Date.now() } });
    return { ok: true };
  } catch (error) {
    const kind = error?.kind || "network";
    const { status: prev } = await local.get("status");
    await local.set({ status: { state: kind === "signedOut" ? "signedOut" : "error", kind, message: error.message, at: Date.now() } });
    if (kind === "signedOut") {
      await local.remove("session");
      if (prev?.state !== "signedOut") {
        notify("session", {
          title: "Tu sesión de Eminus venció",
          message: "Abre Eminus o entra desde la extensión para seguir recibiendo avisos.",
        });
      }
    }
    return { ok: false, kind, message: error.message };
  } finally {
    await local.set({ syncing: false });
    await updateBadge();
  }
}

async function pull(api, reason) {
  const store = await local.get(["data", "known", "feed"]);
  const prev = store.data || {};
  const now = Date.now();

  const [courses, profile, counters] = await Promise.all([
    api.courses(),
    prev.profile && now - (prev.profileAt || 0) < 86_400_000 ? prev.profile : api.profile().catch(() => prev.profile),
    api.counters().catch(() => prev.counters),
  ]);
  const current = courses.filter((c) => c.current);

  // Actividades: si un curso falla se conservan las de la última sincronización.
  const prevByCourse = groupBy(prev.activities || [], "courseId");
  const results = await mapLimit(current, 4, (course) => api.activities(course.id));
  const failed = results.find((r) => r?.error?.kind === "signedOut");
  if (failed) throw failed.error;
  const activities = [];
  const okCourses = new Set();
  current.forEach((course, i) => {
    const r = results[i];
    if (Array.isArray(r)) {
      okCourses.add(course.id);
      activities.push(...r);
    } else activities.push(...(prevByCourse[course.id] || []));
  });

  // Contenido: como pide varias consultas por curso, se refresca cada 30 minutos o a mano.
  let content = prev.content || {};
  let contentAt = prev.contentAt || 0;
  if (reason === "manual" || reason === "login" || now - contentAt > CONTENT_EVERY_MS) {
    const next = {};
    const pulled = await mapLimit(current, 3, async (course) => {
      const units = [{ id: "0", title: "Inicio" }, ...(await api.units(course.id)).filter((u) => u.id !== "0")];
      const withElements = await mapLimit(units, 3, async (unit) => ({ ...unit, elements: await api.elements(course.id, unit.id) }));
      return withElements.filter((u) => Array.isArray(u.elements)).filter((u) => u.id !== "0" || u.elements.length);
    });
    current.forEach((course, i) => {
      next[course.id] = Array.isArray(pulled[i]) ? pulled[i] : content[course.id] || [];
    });
    content = next;
    contentAt = now;
  }

  const data = {
    account: readToken((await getSession())?.token).account || prev.account,
    profile,
    profileAt: profile === prev.profile ? prev.profileAt : now,
    courses,
    activities,
    content,
    contentAt,
    counters,
    syncedAt: now,
  };

  const { known, events } = diff(store.known, data, okCourses);
  const feed = [...events, ...(store.feed || [])].slice(0, FEED_LIMIT);
  await local.set({ data, known, feed });
  await announce(events.filter((e) => e.notify));
}

function groupBy(list, key) {
  const out = {};
  for (const item of list) (out[item[key]] ||= []).push(item);
  return out;
}

// Compara con lo ya visto y devuelve las novedades. Un curso que aparece por primera vez
// (o la primera sincronización) se registra en silencio: solo entra al feed lo publicado
// en los últimos 3 días, sin notificación.
function diff(known, data, okCourses) {
  const now = Date.now();
  const courseName = Object.fromEntries(data.courses.map((c) => [c.id, c.title]));
  const first = !known;
  const knownCourses = new Set(known?.courses || []);
  const next = {
    courses: [...new Set([...(known?.courses || []), ...data.courses.map((c) => c.id)])],
    activities: { ...(known?.activities || {}) },
    content: { ...(known?.content || {}) },
    counters: data.counters || known?.counters || {},
  };
  const events = [];
  const push = (event) => events.push({ at: now, read: false, ...event, id: `${event.kind}:${event.ref}:${now}` });

  for (const a of data.activities) {
    const seen = next.activities[a.key];
    const quiet = first || !knownCourses.has(a.courseId);
    const base = { courseId: a.courseId, activityId: a.id, course: courseName[a.courseId], title: a.title, deadline: a.deadline };
    if (!seen) {
      if (!okCourses.has(a.courseId)) continue;
      next.activities[a.key] = { grade: a.grade, deadline: a.deadline };
      const fresh = (a.startsAt ?? 0) > now - FRESH_WINDOW_MS;
      if (quiet && (!fresh || a.submitted)) continue;
      push({ ...base, kind: "activity", ref: a.key, notify: !quiet && !a.submitted, at: quiet ? a.startsAt || now : now });
      continue;
    }
    next.activities[a.key] = { grade: a.grade, deadline: a.deadline };
    if (a.grade != null && a.grade !== seen.grade) {
      push({ ...base, kind: "grade", ref: a.key, grade: a.grade, maxGrade: a.maxGrade, notify: true });
    }
    if (!a.submitted && a.deadline && seen.deadline && a.deadline > seen.deadline + 60_000) {
      push({ ...base, kind: "extension", ref: a.key, previous: seen.deadline, notify: true });
    }
  }

  for (const [courseId, units] of Object.entries(data.content || {})) {
    const quiet = first || !knownCourses.has(courseId) || !known?.contentReady;
    for (const unit of units) {
      for (const el of unit.elements || []) {
        const key = `${courseId}-${el.id}`;
        if (next.content[key]) continue;
        next.content[key] = 1;
        const fresh = (el.publishedAt ?? 0) > now - FRESH_WINDOW_MS;
        if (quiet && !fresh) continue;
        push({
          kind: "content",
          ref: key,
          courseId,
          elementId: el.id,
          unitId: unit.id,
          unit: unit.title,
          course: courseName[courseId],
          title: el.title,
          hasFiles: el.hasFiles,
          notify: !quiet,
          at: quiet ? el.publishedAt || now : now,
        });
      }
    }
  }
  next.contentReady = known?.contentReady || Object.keys(data.content || {}).length > 0;

  const before = known?.counters || {};
  const after = data.counters || {};
  if (!first) {
    const inbox = [
      ["messages", "mensaje nuevo", "mensajes nuevos"],
      ["forums", "comentario nuevo en foros", "comentarios nuevos en foros"],
      ["exams", "examen nuevo", "exámenes nuevos"],
    ];
    for (const [key, one, many] of inbox) {
      const delta = (after[key] || 0) - (before[key] || 0);
      if (delta > 0) {
        push({ kind: "inbox", sub: key, ref: key, count: after[key], title: `${after[key]} ${after[key] === 1 ? one : many}`, notify: true });
      }
    }
  }

  events.sort((a, b) => b.at - a.at);
  return { known: next, events };
}

// ---------- Avisos ----------

function remaining(ms) {
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} días`;
}

async function notify(id, { title, message, context }) {
  try {
    await chrome.notifications.create(`${id}|${Math.random().toString(36).slice(2, 7)}`, {
      type: "basic",
      iconUrl: ICON,
      title,
      message,
      contextMessage: context,
      priority: 1,
    });
  } catch {
    /* notificaciones desactivadas en el sistema */
  }
}

async function announce(events) {
  if (!events.length) return;
  const settings = await getSettings();
  const allowed = events.filter((e) => {
    if (e.kind === "activity" || e.kind === "extension") return settings.notify.activities;
    if (e.kind === "content") return settings.notify.content;
    if (e.kind === "grade") return settings.notify.grades;
    if (e.kind === "inbox") return settings.notify.inbox;
    return true;
  });
  // Muchas novedades a la vez se agrupan en un solo aviso.
  if (allowed.length > 3) {
    const courses = [...new Set(allowed.map((e) => e.course).filter(Boolean))];
    return notify("feed", {
      title: `${allowed.length} novedades en Eminus`,
      message: allowed.slice(0, 3).map((e) => "• " + e.title).join("\n"),
      context: courses.slice(0, 3).join(" · "),
    });
  }
  for (const e of allowed) {
    if (e.kind === "activity") {
      await notify(`act|${e.courseId}|${e.activityId}`, {
        title: "Nueva actividad",
        message: e.title,
        context: [e.course, e.deadline ? `vence en ${remaining(e.deadline - Date.now())}` : ""].filter(Boolean).join(" · "),
      });
    } else if (e.kind === "grade") {
      await notify(`act|${e.courseId}|${e.activityId}`, {
        title: `Calificación: ${fmtGrade(e.grade)}${e.maxGrade ? " / " + fmtGrade(e.maxGrade) : ""}`,
        message: e.title,
        context: e.course,
      });
    } else if (e.kind === "extension") {
      await notify(`act|${e.courseId}|${e.activityId}`, {
        title: "Se amplió la fecha límite",
        message: e.title,
        context: [e.course, `ahora vence en ${remaining(e.deadline - Date.now())}`].filter(Boolean).join(" · "),
      });
    } else if (e.kind === "content") {
      await notify(`el|${e.courseId}|${e.elementId}`, {
        title: "Contenido nuevo",
        message: e.title,
        context: [e.course, e.unit].filter(Boolean).join(" · "),
      });
    } else if (e.kind === "inbox") {
      await notify(`web|${e.sub}`, { title: "Eminus", message: `Tienes ${e.title}.`, context: "Toca para abrir Eminus" });
    }
  }
}

function fmtGrade(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

// Recordatorios de fecha límite: se revisan cada minuto sin tocar la red.
async function tick() {
  const settings = await getSettings();
  if (!settings.notify.deadlines || !settings.reminders.length) return;
  const { data, reminded = {} } = await local.get(["data", "reminded"]);
  if (!data?.activities) return;
  const now = Date.now();
  const thresholds = [...settings.reminders].sort((a, b) => a - b);
  const names = Object.fromEntries((data.courses || []).map((c) => [c.id, c.title]));
  const next = {};
  let changed = false;
  for (const a of data.activities) {
    if (a.submitted || !a.deadline || a.deadline <= now) continue;
    const left = a.deadline - now;
    const entry = reminded[a.key]?.deadline === a.deadline ? reminded[a.key] : { deadline: a.deadline, sent: [] };
    const crossed = thresholds.filter((m) => left <= m * 60_000 && !entry.sent.includes(m));
    if (crossed.length) {
      entry.sent = [...entry.sent, ...crossed];
      changed = true;
      await notify(`act|${a.courseId}|${a.id}`, {
        title: `Vence en ${remaining(left)}`,
        message: a.title,
        context: names[a.courseId] || "Eminus",
      });
    }
    next[a.key] = entry;
  }
  if (changed || Object.keys(next).length !== Object.keys(reminded).length) await local.set({ reminded: next });
  await updateBadge();
}

async function updateBadge() {
  const settings = await getSettings();
  const { feed = [], data, status } = await local.get(["feed", "data", "status"]);
  if (status?.state === "signedOut") {
    await chrome.action.setBadgeBackgroundColor({ color: "#9AA0A6" });
    return chrome.action.setBadgeText({ text: "!" });
  }
  if (!settings.badge) return chrome.action.setBadgeText({ text: "" });
  const unread = feed.filter((e) => !e.read).length;
  if (unread) {
    await chrome.action.setBadgeBackgroundColor({ color: "#5B5BD6" });
    return chrome.action.setBadgeText({ text: unread > 99 ? "99+" : String(unread) });
  }
  const now = Date.now();
  const soon = (data?.activities || []).filter((a) => !a.submitted && a.deadline > now && a.deadline - now < 86_400_000).length;
  await chrome.action.setBadgeBackgroundColor({ color: "#E5484D" });
  await chrome.action.setBadgeText({ text: soon ? String(soon) : "" });
}

async function schedule() {
  const settings = await getSettings();
  const minutes = Math.max(5, Number(settings.syncMinutes) || 15);
  const existing = await chrome.alarms.get(SYNC_ALARM);
  if (!existing || existing.periodInMinutes !== minutes) {
    await chrome.alarms.create(SYNC_ALARM, { delayInMinutes: 1, periodInMinutes: minutes });
  }
  if (!(await chrome.alarms.get(TICK_ALARM))) await chrome.alarms.create(TICK_ALARM, { periodInMinutes: 1 });
}

// ---------- Abrir cosas ----------

async function openApp(params) {
  const url = chrome.runtime.getURL("src/ui/app.html") + "?" + new URLSearchParams({ tab: "1", ...params });
  await chrome.tabs.create({ url });
}

// Abre una página de Eminus: si ya hay una pestaña de Eminus, la reutiliza y la trae al frente;
// si no, abre una nueva. `preferTabId` es la pestaña desde la que se pidió (el panel flotante).
async function openEminusTab(url, preferTabId) {
  let tab = null;
  if (preferTabId != null) tab = await chrome.tabs.get(preferTabId).catch(() => null);
  if (!tab?.url?.startsWith("https://eminus.uv.mx/")) {
    const tabs = await chrome.tabs.query({ url: "https://eminus.uv.mx/*" }).catch(() => []);
    const [current] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => []);
    tab = tabs.find((t) => t.id === current?.id) || tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0] || null;
  }
  if (tab) {
    await chrome.tabs.update(tab.id, { url, active: true });
    await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
  } else {
    await chrome.tabs.create({ url });
  }
}

// bridge.js elige el curso y termina la navegación dentro de Eminus.
async function openInEminus({ courseId, activityId, unitId }, tabId) {
  let url = WEB + "page/course/list";
  if (courseId && activityId) url = activityWebURL(courseId, activityId);
  else if (courseId) url = contentWebURL(courseId, unitId);
  await openEminusTab(url, tabId);
}

chrome.notifications.onClicked.addListener(async (id) => {
  chrome.notifications.clear(id);
  const [kind, a, b] = id.split("|");
  if (kind === "act") await openApp({ view: "activity", c: a, a: b });
  else if (kind === "el") await openApp({ view: "element", c: a, e: b });
  else if (kind === "web") await openEminusTab(WEB + "page/course/list");
  else if (kind === "session") await openEminusTab(WEB);
  else await openApp({ view: "feed" });
});

// ---------- Mensajes ----------

const handlers = {
  async webToken(msg, sender) {
    if (!sender.url?.startsWith("https://eminus.uv.mx/")) return { ok: false };
    const token = String(msg.token || "");
    const session = await getSession();
    if (!token || session?.token === token) return { ok: true };
    const claims = readToken(token);
    if (!claims.exp || claims.exp < Date.now()) return { ok: false };
    // Se conserva un token más largo obtenido por la extensión, salvo que cambie la cuenta.
    if (session?.exp && session.exp > claims.exp && session.account === claims.account) return { ok: true };
    const wasSignedOut = !session;
    await setSession(token, "web");
    if (wasSignedOut) sync("login");
    return { ok: true };
  },

  async login(msg) {
    try {
      const grant = await signIn(msg.username, msg.password);
      if (msg.remember) await saveCredentials(msg.username.trim(), msg.password);
      else await clearCredentials();
      await setSession(grant.token, "login");
      return sync("login");
    } catch (error) {
      return { ok: false, kind: error.kind, message: error.message };
    }
  },

  async logout() {
    await clearCredentials();
    await local.remove(["session", "data", "known", "feed", "reminded"]);
    await local.set({ status: { state: "signedOut" } });
    await updateBadge();
    return { ok: true };
  },

  // La sesión dejó de servir en una vista de detalle: intenta renovarla y, si no, pide entrar otra vez.
  async expire() {
    const token = await renew().catch(() => null);
    if (token) return { ok: true };
    await local.remove("session");
    await local.set({ status: { state: "signedOut", at: Date.now() } });
    await updateBadge();
    return { ok: true };
  },

  sync() {
    return sync("manual");
  },

  async token() {
    return { token: await validToken().catch(() => null) };
  },

  async markRead(msg) {
    const { feed = [] } = await local.get("feed");
    const ids = msg.ids ? new Set(msg.ids) : null;
    const refs = msg.refs ? new Set(msg.refs) : null;
    const next = feed.map((e) => (!ids && !refs) || ids?.has(e.id) || refs?.has(e.ref) ? { ...e, read: true } : e);
    await local.set({ feed: next });
    await updateBadge();
    return { ok: true };
  },

  async settingsChanged() {
    await schedule();
    await updateBadge();
    return { ok: true };
  },

  async openInEminus(msg, sender) {
    await openInEminus(msg, sender.tab?.id);
    return { ok: true };
  },

  // bridge.js lo pide antes de abrir una actividad o el contenido de un curso.
  async enterCourse(msg, sender) {
    if (!sender.url?.startsWith("https://eminus.uv.mx/") || !/^\d+$/.test(String(msg.courseId))) return { ok: false };
    const token = String(msg.token || "") || (await validToken().catch(() => null));
    if (!token) return { ok: false };
    await new Eminus(token).enterCourse(msg.courseId, msg.moduleId === 1 ? 1 : 5);
    return { ok: true };
  },

  // «Abrir Eminus» desde cualquier vista: reutiliza la pestaña de Eminus si existe. Solo hacia eminus.uv.mx.
  async navigate(msg, sender) {
    const url = String(msg.url || "");
    if (!url.startsWith("https://eminus.uv.mx/")) return { ok: false };
    await openEminusTab(url, sender.tab?.id);
    return { ok: true };
  },

};

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const handler = handlers[msg?.type];
  if (!handler) return false;
  Promise.resolve(handler(msg, sender))
    .then(reply)
    .catch((error) => reply({ ok: false, message: error?.message || String(error) }));
  return true;
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === SYNC_ALARM) sync("alarm");
  else if (alarm.name === TICK_ALARM) tick();
});

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await schedule();
  await updateBadge();
  const session = await getSession();
  if (session) sync("startup");
  else if (reason === "install") await local.set({ status: { state: "signedOut" } });
});

chrome.runtime.onStartup.addListener(async () => {
  await schedule();
  sync("startup");
});
