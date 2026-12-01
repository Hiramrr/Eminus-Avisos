import { Eminus, EminusError, signIn } from "./lib/api.js";
import { DAY, grade, roughly } from "./lib/format.js";
import { appURL, COURSE_LIST, EMINUS_ORIGIN, eminusURL, isEminus, WEB } from "./lib/links.js";
import { countLabel, dueWithinADay, elementRef, unread } from "./lib/model.js";
import { getSettings } from "./lib/settings.js";
import { mapLimit, readToken } from "./lib/util.js";
import { clearCredentials, loadCredentials, saveCredentials } from "./lib/vault.js";

const SYNC_ALARM = "sync";
const TICK_ALARM = "tick";
const CONTENT_EVERY_MS = 30 * 60_000;
const FRESH_WINDOW_MS = 3 * DAY;
const FEED_LIMIT = 120;
const ICON = chrome.runtime.getURL("icons/icon128.png");
// Lo que pertenece a una cuenta: se borra al cerrar sesión o al entrar con otra cuenta.
const ACCOUNT_KEYS = ["data", "known", "feed", "reminded"];
// El número del ícono se calcula con esto; cualquier cambio en estas claves lo recalcula.
const BADGE_INPUTS = ["feed", "data", "status", "settings"];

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
  if (claims.account && data?.account && data.account !== claims.account) await local.remove(ACCOUNT_KEYS);
  await local.set({
    session: { token, exp: claims.exp, account: claims.account, source, savedAt: Date.now() },
    status: { state: "ok" },
  });
  return true;
}

// Eminus dio la sesión por vencida: se conserva lo guardado y se pide entrar otra vez.
async function expireSession() {
  await local.remove("session");
  await local.set({ status: { state: "signedOut", expired: true, at: Date.now() } });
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

// Quien pide sincronizar recibe una vuelta que empezó después de pedirla: si ya hay una en curso
// (quizá de otra cuenta, o sin refrescar el contenido), se forma una más al terminar.
const REFRESHES_CONTENT = new Set(["manual", "login"]);
let running = null;
let queued = null;

function sync(reason) {
  if (!running) {
    running = runSync(reason).finally(() => {
      running = null;
    });
    return running;
  }
  if (!queued) {
    queued = { reason };
    queued.done = running.then(() => {
      const { reason: next } = queued;
      queued = null;
      return sync(next);
    });
  } else if (REFRESHES_CONTENT.has(reason)) queued.reason = reason;
  return queued.done;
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
    if (await getSession()) await local.set({ status: { state: "ok", at: Date.now() } });
    return { ok: true };
  } catch (error) {
    const kind = error?.kind || "network";
    if (kind === "signedOut") {
      const { status: prev } = await local.get("status");
      await expireSession();
      if (prev?.state !== "signedOut") {
        notify("session", {
          title: "Tu sesión de Eminus venció",
          message: "Abre Eminus o entra desde la extensión para seguir recibiendo avisos.",
        });
      }
    } else {
      await local.set({ status: { state: "error", kind, message: error.message, at: Date.now() } });
    }
    return { ok: false, kind, message: error.message };
  } finally {
    await local.set({ syncing: false });
  }
}

async function pull(api, reason) {
  const store = await local.get(["data", "known"]);
  const prev = store.data || {};
  const account = readToken(api.token).account;
  const now = Date.now();

  const [courses, profile, counters] = await Promise.all([
    api.courses(),
    prev.profile && now - (prev.profileAt || 0) < DAY ? prev.profile : api.profile().catch(() => prev.profile),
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
  if (REFRESHES_CONTENT.has(reason) || now - contentAt > CONTENT_EVERY_MS) {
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

  // La sesión cambió mientras se descargaba (cerró sesión u otra cuenta): esto ya no le corresponde.
  const session = await getSession();
  if (!session || (account && session.account && session.account !== account)) return;

  const data = {
    account: account || prev.account,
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
  await updateFeed((feed) => [...events, ...feed].slice(0, FEED_LIMIT), { data, known });
  await announce(events.filter((e) => e.notify));
}

// Toda escritura del feed pasa por aquí, en fila: así ninguna deshace lo que otra acaba de escribir.
let feedQueue = Promise.resolve();
function updateFeed(change, alsoWrite = {}) {
  const run = async () => {
    const { feed = [] } = await local.get("feed");
    await local.set({ ...alsoWrite, feed: change(feed) });
  };
  feedQueue = feedQueue.then(run, run);
  return feedQueue;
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
        const key = elementRef(courseId, el.id);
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

// El id de cada aviso empieza con su destino; onClicked lo abre.
const toActivity = (courseId, activityId) => `act|${courseId}|${activityId}`;
const toElement = (courseId, elementId) => `el|${courseId}|${elementId}`;
const join = (...parts) => parts.filter(Boolean).join(" · ");

// Por cada tipo de novedad: qué ajuste la permite, a dónde lleva y cómo se anuncia.
const NOTICES = {
  activity: {
    setting: "activities",
    target: (e) => toActivity(e.courseId, e.activityId),
    show: (e) => ({ title: "Nueva actividad", message: e.title, context: join(e.course, e.deadline ? `vence en ${roughly(e.deadline - Date.now())}` : "") }),
  },
  extension: {
    setting: "activities",
    target: (e) => toActivity(e.courseId, e.activityId),
    show: (e) => ({ title: "Se amplió la fecha límite", message: e.title, context: join(e.course, `ahora vence en ${roughly(e.deadline - Date.now())}`) }),
  },
  grade: {
    setting: "grades",
    target: (e) => toActivity(e.courseId, e.activityId),
    show: (e) => ({ title: `Calificación: ${grade(e.grade)}${e.maxGrade ? " / " + grade(e.maxGrade) : ""}`, message: e.title, context: e.course }),
  },
  content: {
    setting: "content",
    target: (e) => toElement(e.courseId, e.elementId),
    show: (e) => ({ title: "Contenido nuevo", message: e.title, context: join(e.course, e.unit) }),
  },
  inbox: {
    setting: "inbox",
    target: (e) => `web|${e.sub}`,
    show: (e) => ({ title: "Eminus", message: `Tienes ${e.title}.`, context: "Toca para abrir Eminus" }),
  },
};

async function notify(target, { title, message, context }) {
  try {
    await chrome.notifications.create(`${target}|${Math.random().toString(36).slice(2, 7)}`, {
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
  const allowed = events.filter((e) => NOTICES[e.kind] && settings.notify[NOTICES[e.kind].setting]);
  // Muchas novedades a la vez se agrupan en un solo aviso.
  if (allowed.length > 3) {
    const courses = [...new Set(allowed.map((e) => e.course).filter(Boolean))];
    return notify("feed", {
      title: `${allowed.length} novedades en Eminus`,
      message: allowed.slice(0, 3).map((e) => "• " + e.title).join("\n"),
      context: courses.slice(0, 3).join(" · "),
    });
  }
  for (const e of allowed) await notify(NOTICES[e.kind].target(e), NOTICES[e.kind].show(e));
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
      await notify(toActivity(a.courseId, a.id), {
        title: `Vence en ${roughly(left)}`,
        message: a.title,
        context: names[a.courseId] || "Eminus",
      });
    }
    next[a.key] = entry;
  }
  if (changed || Object.keys(next).length !== Object.keys(reminded).length) await local.set({ reminded: next });
}

async function updateBadge() {
  const settings = await getSettings();
  const { feed, data, status } = await local.get(["feed", "data", "status"]);
  if (status?.state === "signedOut") {
    await chrome.action.setBadgeBackgroundColor({ color: "#9AA0A6" });
    return chrome.action.setBadgeText({ text: "!" });
  }
  if (!settings.badge) return chrome.action.setBadgeText({ text: "" });
  const count = unread(feed).length;
  if (count) {
    await chrome.action.setBadgeBackgroundColor({ color: "#5B5BD6" });
    return chrome.action.setBadgeText({ text: countLabel(count) });
  }
  const soon = dueWithinADay(data?.activities).length;
  await chrome.action.setBadgeBackgroundColor({ color: "#E5484D" });
  await chrome.action.setBadgeText({ text: soon ? String(soon) : "" });
}

// En fila, para que una actualización vieja no escriba encima de una nueva.
let badgeQueue = Promise.resolve();
function refreshBadge() {
  badgeQueue = badgeQueue.then(updateBadge, updateBadge);
  return badgeQueue;
}

async function schedule() {
  const settings = await getSettings();
  const minutes = Math.max(5, settings.syncMinutes);
  const existing = await chrome.alarms.get(SYNC_ALARM);
  if (!existing || existing.periodInMinutes !== minutes) {
    await chrome.alarms.create(SYNC_ALARM, { delayInMinutes: 1, periodInMinutes: minutes });
  }
  if (!(await chrome.alarms.get(TICK_ALARM))) await chrome.alarms.create(TICK_ALARM, { periodInMinutes: 1 });
}

// ---------- Abrir cosas ----------

// Abre una página de Eminus: si ya hay una pestaña de Eminus, la reutiliza y la trae al frente;
// si no, abre una nueva. `preferTabId` es la pestaña desde la que se pidió (el panel flotante).
async function openEminusTab(url, preferTabId) {
  let tab = null;
  if (preferTabId != null) tab = await chrome.tabs.get(preferTabId).catch(() => null);
  if (!isEminus(tab?.url)) {
    const tabs = await chrome.tabs.query({ url: `${EMINUS_ORIGIN}/*` }).catch(() => []);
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

chrome.notifications.onClicked.addListener(async (id) => {
  chrome.notifications.clear(id);
  const [kind, a, b] = id.split("|");
  const openApp = (params) => chrome.tabs.create({ url: appURL({ tab: "1", ...params }) });
  if (kind === "act") await openApp({ view: "activity", c: a, a: b });
  else if (kind === "el") await openApp({ view: "element", c: a, e: b });
  else if (kind === "web") await openEminusTab(COURSE_LIST);
  else if (kind === "session") await openEminusTab(WEB);
  else await openApp({ view: "feed" });
});

// ---------- Mensajes ----------

const handlers = {
  async webToken(msg, sender) {
    if (!isEminus(sender.url)) return { ok: false };
    const token = String(msg.token || "");
    const session = await getSession();
    if (!token || session?.token === token) return { ok: true };
    const claims = readToken(token);
    if (!claims.exp || claims.exp < Date.now()) return { ok: false };
    // Se conserva un token más largo obtenido por la extensión, salvo que cambie la cuenta.
    if (session?.exp && session.exp > claims.exp && session.account === claims.account) return { ok: true };
    await setSession(token, "web");
    if (!session || session.account !== claims.account) sync("login");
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
    await local.remove(["session", ...ACCOUNT_KEYS]);
    await local.set({ status: { state: "signedOut" } });
    return { ok: true };
  },

  // La sesión dejó de servir en una vista de detalle: intenta renovarla y, si no, pide entrar otra vez.
  async expire() {
    const token = await renew().catch(() => null);
    if (!token) await expireSession();
    return { ok: true };
  },

  sync() {
    return sync("manual");
  },

  async token() {
    return { token: await validToken().catch(() => null) };
  },

  // Sin `ids`, marca todo.
  async markRead(msg) {
    const ids = msg.ids ? new Set(msg.ids) : null;
    await updateFeed((feed) => feed.map((e) => (!ids || ids.has(e.id) ? { ...e, read: true } : e)));
    return { ok: true };
  },

  async openInEminus(msg, sender) {
    await openEminusTab(eminusURL(msg), sender.tab?.id);
    return { ok: true };
  },

  // bridge.js lo pide antes de abrir una actividad o el contenido de un curso.
  async enterCourse(msg, sender) {
    if (!isEminus(sender.url) || !/^\d+$/.test(String(msg.courseId))) return { ok: false };
    const token = String(msg.token || "") || (await validToken().catch(() => null));
    if (!token) return { ok: false };
    await new Eminus(token).enterCourse(msg.courseId, msg.kind);
    return { ok: true };
  },

  // «Abrir Eminus» desde cualquier vista: reutiliza la pestaña de Eminus si existe. Solo hacia eminus.uv.mx.
  async navigate(msg, sender) {
    const url = String(msg.url || "");
    if (!isEminus(url)) return { ok: false };
    await openEminusTab(url, sender.tab?.id);
    return { ok: true };
  },
};

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const handler = handlers[msg?.type];
  if (!handler) return false;
  Promise.resolve()
    .then(() => handler(msg, sender))
    .then(reply)
    .catch((error) => reply({ ok: false, kind: error?.kind, message: error?.message || String(error) }));
  return true;
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.settings) schedule();
  if (BADGE_INPUTS.some((key) => key in changes)) refreshBadge();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === SYNC_ALARM) sync("alarm");
  else if (alarm.name === TICK_ALARM) {
    await tick();
    // Lo que vence en 24 h cambia con el tiempo, no solo con los datos.
    await refreshBadge();
  }
});

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await schedule();
  const session = await getSession();
  if (session) sync("startup");
  else if (reason === "install") await local.set({ status: { state: "signedOut" } });
  await refreshBadge();
});

chrome.runtime.onStartup.addListener(async () => {
  await schedule();
  await refreshBadge();
  sync("startup");
});
