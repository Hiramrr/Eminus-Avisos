import { Eminus, EminusError, signIn } from "./lib/api.js";
import { DAY, grade, roughly } from "./lib/format.js";
import { APP_PAGE, appURL, COURSE_LIST, EMINUS_ORIGIN, isEminus, WEB } from "./lib/links.js";
import { countLabel, dueWithinADay, elementRef, unread, upcoming } from "./lib/model.js";
import { getSettings, withDefaults } from "./lib/settings.js";
import { customPalettes, drawMark, markColors } from "./lib/themes.js";
import { identifier, mapLimit, readToken } from "./lib/util.js";
import { clearCredentials, loadCredentials, saveCredentials } from "./lib/vault.js";

const SYNC_ALARM = "sync";
const TICK_ALARM = "tick";
const CONTENT_EVERY_MS = 30 * 60_000;
const FRESH_WINDOW_MS = 3 * DAY;
const FEED_LIMIT = 120;
const ICON = chrome.runtime.getURL("icons/icon128.png");
const ACCOUNT_KEYS = ["data", "known", "feed", "reminded"];
const BADGE_INPUTS = ["feed", "data", "status", "settings"];
// A las páginas de Eminus solo llega el color del tema propio activo, sin nombres.
const activeCustom = (settings, palette) => customPalettes(settings).filter((p) => p.id === palette).map(({ id, seed }) => ({ id, seed }));
const FLOAT_INPUTS = ["session", "data", "feed", "settings"];
const NAV_TTL = 5 * 60_000;

const local = chrome.storage.local;
const storageReady = local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });

// Si Chrome detuvo el service worker a mitad de una sincronización, la marca quedó puesta.
local.set({ syncing: false });

// ---------- Sesión ----------

let revision = 0;
let stateQueue = Promise.resolve();
function writeState(run) {
  const result = stateQueue.then(run);
  stateQueue = result.catch(() => {});
  return result;
}

async function getSession() {
  const { session } = await local.get("session");
  return session && session.token ? session : null;
}

// Se llama dentro de writeState para que los resultados de una cuenta no se guarden en otra.
async function setSession(token, source) {
  const claims = readToken(token);
  if (!claims.account || !claims.exp || claims.exp <= Date.now()) throw new EminusError("invalid");
  await local.set({
    session: { token, exp: claims.exp, account: claims.account, source, savedAt: Date.now() },
    status: { state: "ok" },
  });
}

async function expireSession() {
  revision += 1;
  await local.remove("session");
  await local.set({ status: { state: "signedOut", expired: true, at: Date.now() } });
}

async function validToken(expected = revision) {
  const session = await getSession();
  if (expected !== revision) return null;
  if (session && (!session.exp || session.exp - Date.now() > 2 * 60_000)) return session.token;
  return renew(expected);
}

let renewal;
function renew(expected) {
  if (renewal?.revision === expected) return renewal.done;
  const done = renewSession(expected).finally(() => {
    if (renewal?.done === done) renewal = null;
  });
  renewal = { revision: expected, done };
  return done;
}

async function renewSession(expected) {
  const creds = await loadCredentials();
  if (!creds || expected !== revision) return null;
  try {
    const grant = await signIn(creds.username, creds.password);
    return await writeState(async () => {
      if (expected !== revision) return null;
      const { session, data } = await local.get(["session", "data"]);
      const account = session?.account || data?.account;
      if (!account || grant.account !== account) {
        await clearCredentials();
        return null;
      }
      await setSession(grant.token, "login");
      return grant.token;
    });
  } catch (error) {
    if (error.kind === "credentials" || error.kind === "passwordChange") {
      await writeState(() => expected === revision && clearCredentials());
    }
    throw error;
  }
}

// ---------- Sincronización ----------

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
  const expected = revision;
  await local.set({ syncing: true });
  try {
    let token = await validToken(expected);
    if (!token) throw new EminusError("signedOut");
    try {
      await pull(new Eminus(token), reason, expected);
    } catch (error) {
      if (error.kind !== "signedOut" || expected !== revision) throw error;
      token = await renew(expected);
      if (!token) throw error;
      await pull(new Eminus(token), reason, expected);
    }
    return { ok: true };
  } catch (error) {
    const kind = error?.kind || "network";
    await writeState(async () => {
      if (expected !== revision) return;
      if (kind === "signedOut") {
        const { status: prev } = await local.get("status");
        await expireSession();
        if (prev?.state !== "signedOut") {
          await notify("session", {
            title: "Tu sesión de Eminus venció",
            message: "Abre Eminus o entra desde la extensión para seguir recibiendo avisos.",
          });
        }
      } else {
        await local.set({ status: { state: "error", kind, message: error.message, at: Date.now() } });
      }
    });
    return { ok: false, kind, message: error.message };
  } finally {
    await local.set({ syncing: false });
  }
}

async function pull(api, reason, expected) {
  const store = await local.get(["data", "known"]);
  const account = readToken(api.token).account;
  const oldAccount = store.data?.account && store.data.account !== account;
  const prev = oldAccount ? {} : store.data || {};
  const now = Date.now();

  const [courses, profile, counters] = await Promise.all([
    api.courses(),
    prev.profile && now - (prev.profileAt || 0) < DAY ? prev.profile : api.profile().catch(() => prev.profile),
    api.counters().catch(() => prev.counters),
  ]);
  const current = courses.filter((c) => c.current);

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

  const { known, events } = diff(oldAccount ? undefined : store.known, data, okCourses);
  await writeState(async () => {
    if (expected !== revision) return;
    if (oldAccount) await clearAccount();
    await updateFeed((feed) => [...events, ...feed].slice(0, FEED_LIMIT), { data, known, status: { state: "ok", at: now } });
    await announce(events.filter((e) => e.notify));
  });
}

async function updateFeed(change, alsoWrite = {}) {
  const { feed = [] } = await local.get("feed");
  await local.set({ ...alsoWrite, feed: change(feed) });
}

function groupBy(list, key) {
  const out = {};
  for (const item of list) (out[item[key]] ||= []).push(item);
  return out;
}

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

const toActivity = (courseId, activityId) => `act|${courseId}|${activityId}`;
const toElement = (courseId, elementId) => `el|${courseId}|${elementId}`;
const join = (...parts) => parts.filter(Boolean).join(" · ");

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

// ---------- Ícono del tema ----------

// El ícono de la barra y el de las notificaciones toman los colores del tema elegido.
let markKey = "";
let markURL = ICON;

function paintMark(px, colors) {
  const ctx = new OffscreenCanvas(px, px).getContext("2d");
  drawMark(ctx, px, colors);
  return ctx;
}

async function refreshIcon() {
  const colors = markColors(await getSettings());
  const key = `${colors.tile}${colors.glyph}`;
  if (key === markKey) return;
  await chrome.action.setIcon({ imageData: Object.fromEntries([16, 24, 32, 48].map((px) => [px, paintMark(px, colors).getImageData(0, 0, px, px)])) });
  const bytes = new Uint8Array(await (await paintMark(128, colors).canvas.convertToBlob({ type: "image/png" })).arrayBuffer());
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  markURL = `data:image/png;base64,${btoa(binary)}`;
  markKey = key;
}

let iconReady = Promise.resolve();
const queueIcon = () => (iconReady = iconReady.then(refreshIcon).catch(() => {}));
queueIcon();

async function notify(target, { title, message, context }) {
  await iconReady;
  try {
    await chrome.notifications.create(`${target}|${Math.random().toString(36).slice(2, 7)}`, {
      type: "basic",
      iconUrl: markURL,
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

async function tick() {
  const settings = await getSettings();
  if (!settings.notify.deadlines || !settings.reminders.length) return;
  const { session, data, reminded = {} } = await local.get(["session", "data", "reminded"]);
  if (!data?.activities || (session?.account && data.account && session.account !== data.account)) return;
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

async function findEminusTab(preferTabId) {
  let tab = null;
  if (preferTabId != null) tab = await chrome.tabs.get(preferTabId).catch(() => null);
  if (isEminus(tab?.url)) return tab;
  const tabs = await chrome.tabs.query({ url: `${EMINUS_ORIGIN}/*` }).catch(() => []);
  const [current] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => []);
  return tabs.find((t) => t.id === current?.id) || tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0] || null;
}

async function openEminusTab(url, tab) {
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
  else if (kind === "web") await openEminusTab(COURSE_LIST, await findEminusTab());
  else if (kind === "session") await openEminusTab(WEB, await findEminusTab());
  else await openApp({ view: "feed" });
});

// ---------- Mensajes ----------

const appPage = chrome.runtime.getURL(APP_PAGE);
const extensionOrigin = chrome.runtime.getURL("").slice(0, -1);
const bridgeMessages = new Set(["webToken", "enterCourse", "getFloatState", "saveFloatSize"]);
const navKey = (tabId) => `navigation:${tabId}`;

async function clearAccount() {
  await local.remove(ACCOUNT_KEYS);
  const notices = await chrome.notifications.getAll();
  await Promise.all(Object.keys(notices).map((id) => chrome.notifications.clear(id)));
}

const handlers = {
  async webToken({ token }) {
    const claims = readToken(token);
    if (!claims.account || !claims.exp || claims.exp <= Date.now()) return { ok: false, kind: "invalid" };
    const expected = revision;
    const session = await getSession();
    if (session?.token === token || (session?.account === claims.account && session.exp > claims.exp)) return { ok: true };
    // El almacenamiento de la página puede contener cualquier texto. Eminus comprueba el JWT.
    const profile = await new Eminus(token).profile();
    if (!profile.firstName && !profile.lastNames && !profile.email) return { ok: false, kind: "invalid" };
    const changed = await writeState(async () => {
      if (expected !== revision || claims.exp <= Date.now()) return false;
      const { data } = await local.get("data");
      const previous = session?.account || data?.account;
      if (previous !== claims.account) {
        await clearCredentials();
        await clearAccount();
      }
      revision += 1;
      await setSession(token, "web");
      return true;
    });
    if (changed && (!session || session.account !== claims.account || running)) sync("login");
    return { ok: true };
  },

  async login(msg, sender) {
    if ((sender.frameId ?? 0) !== 0 || typeof msg.username !== "string" || typeof msg.password !== "string") return { ok: false };
    const expected = revision;
    try {
      const grant = await signIn(msg.username, msg.password);
      const changed = await writeState(async () => {
        if (expected !== revision || grant.exp <= Date.now()) return false;
        const { session, data } = await local.get(["session", "data"]);
        if ((session?.account || data?.account) !== grant.account) await clearAccount();
        if (msg.remember === true) await saveCredentials(msg.username.trim(), msg.password);
        else await clearCredentials();
        revision += 1;
        await setSession(grant.token, "login");
        return true;
      });
      return changed ? sync("login") : { ok: false };
    } catch (error) {
      return { ok: false, kind: error.kind, message: error.message };
    }
  },

  logout() {
    return writeState(async () => {
      revision += 1;
      await clearCredentials();
      await local.remove("session");
      await clearAccount();
      await local.set({ status: { state: "signedOut" } });
      return { ok: true };
    });
  },

  // app.js lo pide cuando la sesión dejó de servir en una vista de detalle.
  async expire() {
    const expected = revision;
    const token = await renew(expected).catch(() => null);
    if (!token) await writeState(() => expected === revision && expireSession());
    return { ok: true };
  },

  sync() {
    return sync("manual");
  },

  async token() {
    return { token: await validToken().catch(() => null) };
  },

  async markRead(msg) {
    const ids = msg.ids ? new Set(msg.ids) : null;
    await writeState(() => updateFeed((feed) => feed.map((e) => (!ids || ids.has(e.id) ? { ...e, read: true } : e))));
    return { ok: true };
  },

  async openInEminus(msg, sender) {
    const c = identifier(msg.courseId);
    const a = identifier(msg.activityId);
    const u = identifier(msg.unitId) || "0";
    if (!c || (msg.activityId != null && !a)) return { ok: false };
    await writeState(async () => {
      const tab = await findEminusTab(sender.tab?.id) || await chrome.tabs.create({ url: "about:blank" });
      const nonce = crypto.randomUUID();
      const key = navKey(tab.id);
      await chrome.storage.session.set({ [key]: { nonce, c, a, u, kind: a ? "activity" : "content", expires: Date.now() + NAV_TTL } });
      try {
        await openEminusTab(`${COURSE_LIST}?emx=${nonce}`, tab);
      } catch (error) {
        await chrome.storage.session.remove(key);
        throw error;
      }
    });
    return { ok: true };
  },

  // bridge.js lo pide antes de abrir una actividad o el contenido de un curso.
  async enterCourse({ nonce, token }, sender) {
    const { account, exp } = readToken(token);
    if (!account || !exp || exp <= Date.now()) return { ok: false };
    const key = navKey(sender.tab.id);
    const target = await writeState(async () => {
      const { [key]: pending } = await chrome.storage.session.get(key);
      if (!pending || pending.nonce !== nonce) return null;
      await chrome.storage.session.remove(key);
      return pending.expires > Date.now() ? pending : null;
    });
    if (!target) return { ok: false };
    await new Eminus(token).enterCourse(target.c, target.kind);
    return { ok: true, target: { kind: target.kind, c: target.c, a: target.a, u: target.u } };
  },

  async getFloatState() {
    const { session, data, feed, settings, floatSize } = await local.get([...FLOAT_INPUTS, "floatSize"]);
    const { floating, theme, palette, ...rest } = withDefaults(settings);
    const shown = !!session && floating;
    const showSummary = shown && (!data?.account || session.account === data.account);
    return {
      shown,
      deadline: showSummary ? upcoming(data?.activities)[0]?.deadline : undefined,
      count: showSummary ? unread(feed).length : 0,
      theme,
      palette,
      customPalettes: activeCustom(rest, palette),
      floatSize,
    };
  },

  async getFloatTheme() {
    const settings = await getSettings();
    return { theme: settings.theme, palette: settings.palette, customPalettes: activeCustom(settings, settings.palette) };
  },

  async saveFloatSize({ w, h }) {
    if (![w, h].every((n) => Number.isSafeInteger(n) && n > 0)) return { ok: false };
    await local.set({ floatSize: { w, h } });
    return { ok: true };
  },

  // Lo piden los botones «Abrir Eminus» de app.js.
  async navigate(msg, sender) {
    const url = String(msg.url || "");
    if (!isEminus(url)) return { ok: false };
    await openEminusTab(url, await findEminusTab(sender.tab?.id));
    return { ok: true };
  },
};

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const type = msg?.type;
  if (typeof type !== "string" || !Object.hasOwn(handlers, type)) return false;
  const fromWeb = sender.frameId === 0 && sender.tab?.id != null && sender.origin === EMINUS_ORIGIN;
  const allowed = sender.id === chrome.runtime.id && (bridgeMessages.has(type)
    ? fromWeb && sender.url?.startsWith(WEB)
    : type === "getFloatTheme"
      ? fromWeb && sender.url?.startsWith(`${EMINUS_ORIGIN}/aplicativoEminus/actividad-detalle/`)
      : sender.origin === extensionOrigin && sender.url?.split(/[?#]/, 1)[0] === appPage);
  if (!allowed) {
    reply({ ok: false });
    return false;
  }
  storageReady
    .then(() => handlers[type](msg, sender))
    .then(reply)
    .catch((error) => reply({ ok: false, kind: error?.kind, message: error?.message || String(error) }));
  return true;
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.settings) {
    schedule();
    queueIcon();
  }
  if (BADGE_INPUTS.some((key) => key in changes)) refreshBadge();
  if (FLOAT_INPUTS.some((key) => key in changes)) {
    chrome.tabs.query({ url: `${WEB}*` }).then((tabs) => {
      for (const { id } of tabs) chrome.tabs.sendMessage(id, { type: "floatChanged" }, { frameId: 0 }).catch(() => {});
    }).catch(() => {});
  }
});

chrome.tabs.onRemoved.addListener((id) => chrome.storage.session.remove(navKey(id)).catch(() => {}));

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === SYNC_ALARM) sync("alarm");
  else if (alarm.name === TICK_ALARM) {
    await writeState(tick);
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
