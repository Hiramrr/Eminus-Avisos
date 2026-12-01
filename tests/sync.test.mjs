// Pruebas del service worker con Chrome y fetch simulados: node tests/sync.test.mjs
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 5, 15, 16);
const epoch = (ms) => ms / 1000;
const eminus = "https://eminus.uv.mx";
const extension = "chrome-extension://x/";
const jwt = (nameid) =>
  "h." + Buffer.from(JSON.stringify({ exp: epoch(NOW + 2 * HOUR), nameid })).toString("base64url") + ".s";

const activity = (idActividad, titulo, start, end, extra = {}) => ({
  idActividad, titulo, fechaInicioEpoch: epoch(start), fechaTerminoEpoch: epoch(end), idEstado: 0, ...extra,
});

function courseResponse(idCurso = 7, nombre = "PROGRAMACIÓN (12345)") {
  return Response.json({ contenido: [{ curso: { idCurso, nombre } }] });
}

function courseAPI({ activities = [], elements = [], messages = 0 } = {}) {
  return (url) => {
    if (url.endsWith("/getAllCourses")) return courseResponse();
    if (url.includes("/getActividadesEstudiante/")) return Response.json({ contenido: activities });
    if (url.endsWith("/getUsuario")) return Response.json({ nombre: "Hiram" });
    if (url.endsWith("/NotificacionesUsuario")) return Response.json({ msjNuevos: messages });
    if (url.endsWith("/getUnidades/7/0")) return Response.json([{ idUnidad: 5, nombre: "UNIDAD 1" }]);
    if (url.endsWith("/getElementos/7/5")) return Response.json(elements);
    if (url.endsWith("/getElementos/7/0")) return new Response(null, { status: 204 });
    return new Response(null, { status: 404 });
  };
}

let scenario = 0;

async function within(promise, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out waiting for ${label}`)), 5000);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function worker(t, { storage = {}, fetch = () => new Response(null, { status: 404 }) } = {}) {
  const store = structuredClone(storage);
  const events = new EventEmitter();
  const listeners = {};
  const listen = (name) => ({ addListener: (fn) => { listeners[name] = fn; } });
  const notes = [];
  const writes = [];
  const alarms = new Map();
  const createdTabs = [];
  const updatedTabs = [];
  const openTabs = [];
  let now = NOW;

  async function observe(name, matches, label = name) {
    let listener;
    const signal = new Promise((resolve) => {
      listener = (value) => { if (matches(value)) resolve(value); };
      events.on(name, listener);
    });
    try {
      return await within(signal, label);
    } finally {
      events.off(name, listener);
    }
  }

  function changed(changes) {
    listeners.changed?.(changes, "local");
  }

  globalThis.chrome = {
    runtime: { getURL: (path) => extension + path, onMessage: listen("message"), onInstalled: listen("install"), onStartup: listen("startup") },
    storage: {
      local: {
        async get(keys) {
          const selected = Array.isArray(keys) ? keys : [keys];
          return structuredClone(Object.fromEntries(selected.filter((key) => key in store).map((key) => [key, store[key]])));
        },
        async set(values) {
          const written = structuredClone(values);
          const changes = Object.fromEntries(Object.entries(written).map(([key, newValue]) => [key, { oldValue: store[key], newValue }]));
          Object.assign(store, written);
          writes.push(written);
          changed(changes);
          events.emit("storage", written);
        },
        async remove(keys) {
          const changes = {};
          for (const key of Array.isArray(keys) ? keys : [keys]) {
            if (key in store) changes[key] = { oldValue: store[key] };
            delete store[key];
          }
          changed(changes);
        },
      },
      onChanged: listen("changed"),
    },
    alarms: {
      get: async (name) => alarms.get(name),
      async create(name, options) {
        alarms.set(name, options);
        events.emit("alarmCreated", { name, ...options });
      },
      onAlarm: listen("alarm"),
    },
    notifications: {
      create: async (id, options) => { notes.push({ id, ...options }); },
      onClicked: listen("click"),
      clear: async () => true,
    },
    action: {
      setBadgeText: async ({ text }) => { events.emit("badge", text); },
      setBadgeBackgroundColor: async () => {},
    },
    tabs: {
      create: async (options) => { createdTabs.push(options); },
      query: async (query) => openTabs.filter((tab) => query.active ? tab.active : tab.url.startsWith(eminus + "/")),
      update: async (id, options) => { updatedTabs.push({ id, ...options }); },
    },
    windows: { update: async () => {} },
  };
  t.after(() => { delete globalThis.chrome; });
  t.mock.method(globalThis, "fetch", fetch);
  t.mock.method(Date, "now", () => now);
  await import(`../src/background.js?scenario=${++scenario}`);

  return {
    store, notes, writes, createdTabs, updatedTabs, openTabs, observe,
    setTime: (value) => { now = value; },
    setStorage: chrome.storage.local.set,
    call: (message) => within(new Promise((resolve) => {
      listeners.message(message, { url: eminus + "/eminus4/x" }, resolve);
    }), `${message.type} reply`),
    install: () => listeners.install({ reason: "update" }),
    alarm: (name) => listeners.alarm({ name }),
    click: (id) => listeners.click(id),
  };
}

const session = (account) => ({ token: jwt(account), account, exp: NOW + 2 * HOUR });

test("webToken fills the cache quietly, then sync groups new activity, grade, content and inbox notices", async (t) => {
  const original = [
    activity(1, "Tarea vieja", NOW - 20 * DAY, NOW + 2 * DAY),
    activity(2, "Entregada", NOW - 9 * DAY, NOW - DAY, { idEstado: 1, valor: 10 }),
    activity(3, "Recién abierta", NOW - HOUR, NOW + 50 * 60_000),
  ];
  const reading = { idElemento: 50, titulo: "Lectura", fechaPublicacionInicioEpoch: epoch(NOW - 10 * DAY) };
  let respond = courseAPI({ activities: original, elements: [reading] });
  const w = await worker(t, { fetch: (...args) => respond(...args) });
  const [, login] = await Promise.all([
    w.observe("storage", ({ syncing }) => syncing === false, "the bootstrap sync to finish"),
    w.call({ type: "webToken", token: jwt("zs1") }),
  ]);
  assert.deepEqual(login, { ok: true });
  assert.deepEqual(w.store.data.courses.map((c) => c.title), ["Programación"]);
  assert.equal(w.store.data.activities.length, 3);
  assert.deepEqual(w.store.feed.map((e) => e.title), ["Recién abierta"]);
  assert.equal(w.notes.length, 0);

  respond = courseAPI({
    activities: [
      original[0],
      { ...original[1], idEstado: 3, calificacion: 9, fechaRevisionEpoch: epoch(NOW) },
      original[2],
      activity(4, "Actividad nueva", NOW, NOW + 3 * DAY),
    ],
    elements: [reading, { idElemento: 51, titulo: "Diapositivas", tieneAdjuntos: true }],
    messages: 2,
  });
  assert.deepEqual(await w.call({ type: "sync" }), { ok: true });
  assert.deepEqual(w.store.feed.filter((e) => !e.read).map((e) => e.kind).sort(),
    ["activity", "activity", "content", "grade", "inbox"]);
  assert.equal(w.notes.length, 1);
  assert.match(w.notes[0].title, /4 novedades/);
});

test("the tick alarm sends a deadline reminder once when the threshold is crossed", async (t) => {
  const deadline = NOW + 61 * 60_000;
  const w = await worker(t, {
    storage: {
      settings: { reminders: [60] },
      data: {
        courses: [{ id: "7", title: "Programación" }],
        activities: [{ key: "7-3", id: "3", courseId: "7", title: "Recién abierta", deadline }],
      },
    },
  });
  await w.alarm("tick");
  assert.equal(w.notes.length, 0);
  w.setTime(deadline - 50 * 60_000);
  await w.alarm("tick");
  assert.deepEqual(w.notes.map((n) => [n.title, n.message]), [["Vence en 50 min", "Recién abierta"]]);
  await w.alarm("tick");
  assert.equal(w.notes.length, 1, "el mismo umbral no se repite");
});

test("markRead separates activity and content with the same ref, and the badge follows", async (t) => {
  const w = await worker(t, {
    storage: { session: session("zs1") },
    fetch: courseAPI({
      activities: [
        activity(4, "Actividad", NOW - HOUR, NOW + 12 * HOUR),
        activity(5, "Otra actividad", NOW - HOUR, NOW + 2 * DAY),
      ],
      elements: [{ idElemento: 4, titulo: "Contenido", fechaPublicacionInicioEpoch: epoch(NOW - HOUR) }],
    }),
  });
  const [, sync] = await Promise.all([
    w.observe("badge", (text) => text === "3", 'badge "3" after sync'),
    w.call({ type: "sync" }),
  ]);
  assert.deepEqual(sync, { ok: true });
  const events = w.store.feed;
  assert.equal(events.length, 3);
  const task = events.find((e) => e.kind === "activity" && e.activityId === "4");
  const element = events.find((e) => e.kind === "content" && e.elementId === "4");
  assert.ok(task && element, "ambos destinos aparecen en el feed");
  assert.equal(typeof task.ref, "string");
  assert.equal(task.ref, element.ref);
  assert.notEqual(task.id, element.id);

  const [, partial] = await Promise.all([
    w.observe("badge", (text) => text === "2", 'badge "2" after marking one event read'),
    w.call({ type: "markRead", ids: [task.id] }),
  ]);
  assert.deepEqual(partial, { ok: true });
  assert.deepEqual(w.store.feed.filter((e) => e.read).map((e) => e.id), [task.id]);
  assert.equal(w.store.feed.find((e) => e.id === element.id).read, false);

  const [, all] = await Promise.all([
    w.observe("badge", (text) => text === "1", 'badge "1" for the deadline within 24 hours'),
    w.call({ type: "markRead" }),
  ]);
  assert.deepEqual(all, { ok: true });
  assert.deepEqual(w.store.feed.filter((e) => !e.read), []);

  await Promise.all([
    w.observe("badge", (text) => text === "", "an empty badge after disabling it"),
    w.setStorage({ settings: { badge: false } }),
  ]);
});

test("switching accounts during a pull discards old results and syncs the new account", async (t) => {
  const old = session("zs1");
  const next = session("zs2");
  const oldFetch = Promise.withResolvers();
  const started = Promise.withResolvers();
  const w = await worker(t, {
    storage: { session: old, data: { account: old.account } },
    async fetch(url, { headers }) {
      if (!url.endsWith("/getAllCourses")) return Response.json([]);
      if (headers.Authorization === `Bearer ${old.token}`) {
        started.resolve();
        return oldFetch.promise;
      }
      assert.equal(headers.Authorization, `Bearer ${next.token}`);
      return courseResponse(8, "MATEMÁTICAS");
    },
  });
  const pull = w.call({ type: "sync" });
  let newSync;
  let switchAt;
  let cachedWhenSwitched;
  try {
    await Promise.race([
      started.promise,
      pull.then((result) => assert.fail(`Sync finished before the old courses request: ${JSON.stringify(result)}`)),
    ]);
    switchAt = w.writes.length;
    assert.deepEqual(await w.call({ type: "webToken", token: next.token }), { ok: true });
    cachedWhenSwitched = w.store.data;
    newSync = w.observe("storage", ({ syncing }) => syncing === false && w.store.data?.account === next.account,
      "the new account's queued sync to finish");
  } finally {
    oldFetch.resolve(courseResponse());
    await Promise.all([pull, newSync]);
  }
  assert.equal(cachedWhenSwitched, undefined);
  assert.deepEqual(w.store.data.courses.map((c) => c.title), ["Matemáticas"]);
  assert.deepEqual(w.writes.slice(switchAt).filter(({ data }) => data?.account === old.account), [],
    "la respuesta pendiente de la cuenta anterior no vuelve al caché");
});

test("writing settings directly to local storage reschedules the sync alarm", async (t) => {
  const w = await worker(t, { storage: { settings: { syncMinutes: 15 } } });
  const [initial] = await Promise.all([
    w.observe("alarmCreated", ({ name }) => name === "sync"),
    w.install(),
  ]);
  assert.equal(initial.periodInMinutes, 15);
  const [rescheduled] = await Promise.all([
    w.observe("alarmCreated", ({ name }) => name === "sync"),
    w.setStorage({ settings: { syncMinutes: 30 } }),
  ]);
  assert.equal(rescheduled.periodInMinutes, 30);
});

for (const [kind, module] of [["activity", 5], ["content", 1]]) {
  test(`enterCourse for ${kind} calls the legacy endpoints in order`, async (t) => {
    const requests = [];
    let pending = 0;
    let overlapping = false;
    const w = await worker(t, {
      async fetch(url, { method, body }) {
        requests.push([url, method, body && JSON.parse(body)]);
        pending++;
        overlapping ||= pending > 1;
        await Promise.resolve();
        pending--;
        return new Response(null, { status: 204 });
      },
    });
    assert.deepEqual(await w.call({ type: "enterCourse", token: jwt("zs1"), kind, courseId: "7" }), { ok: true });
    const api = eminus + "/eminusapi/api";
    assert.deepEqual(requests, [
      [api + "/global/accesoModulo", "PUT", { idModulo: module, idCurso: 7 }],
      [api + "/Bitacora/BTCursos", "POST", { idCurso: 7, idModulo: 0 }],
      [api + "/Cursos/obtieneCurso/7", "GET", undefined],
      [api + "/Global/getModulosResumen/7/0/0", "GET", undefined],
    ]);
    assert.equal(overlapping, false);
  });
}

test("notification clicks open the activity, element or Eminus course list", async (t) => {
  const w = await worker(t);
  await w.click("act|7|4|notice");
  await w.click("el|7|50|notice");
  await w.click("web|messages|notice");
  assert.equal(w.createdTabs.length, 3);
  const [activityTab, elementTab, webTab] = w.createdTabs.splice(0);
  for (const [tab, params] of [
    [activityTab, { tab: "1", view: "activity", c: "7", a: "4" }],
    [elementTab, { tab: "1", view: "element", c: "7", e: "50" }],
  ]) {
    const url = new URL(tab.url);
    assert.equal(url.href.split("?")[0], extension + "src/ui/app.html");
    assert.deepEqual(Object.fromEntries(url.searchParams), params);
  }
  const courseList = eminus + "/eminus4/page/course/list";
  assert.deepEqual(webTab, { url: courseList });

  w.openTabs.push({ id: 9, url: eminus + "/eminus4/x", active: true, windowId: 1 });
  await w.click("web|messages|notice");
  assert.deepEqual(w.createdTabs, []);
  assert.deepEqual(w.updatedTabs, [{ id: 9, url: courseList, active: true }]);
});
