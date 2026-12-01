// Prueba del service worker con chrome y fetch simulados: node tests/sync.test.mjs
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const store = {}; const listeners = {}; const notes = []; let badge = "";
const ev = (name) => ({ addListener: (f) => (listeners[name] = f) });
const changed = (keys) => listeners.changed?.(Object.fromEntries(keys.map((k) => [k, {}])), "local");
globalThis.chrome = {
  runtime: { getURL: (p) => "chrome-extension://x/" + p, onMessage: ev("msg"), onInstalled: ev("inst"), onStartup: ev("start") },
  storage: {
    local: {
      get: async (k) => { const o = {}; (Array.isArray(k) ? k : [k]).forEach((x) => x in store && (o[x] = structuredClone(store[x]))); return o; },
      set: async (o) => { Object.assign(store, structuredClone(o)); changed(Object.keys(o)); },
      remove: async (k) => { const keys = Array.isArray(k) ? k : [k]; keys.forEach((x) => delete store[x]); changed(keys); },
    },
    onChanged: ev("changed"),
  },
  alarms: { get: async () => null, create: async () => {}, onAlarm: ev("alarm") },
  notifications: { create: async (id, o) => notes.push({ id, ...o }), onClicked: ev("click"), clear() {} },
  action: { setBadgeText: async ({ text }) => (badge = text), setBadgeBackgroundColor: async () => {} },
  tabs: { create: async () => {} },
};
const now = Date.now(), H = 3600e3, D = 24 * H, s = (ms) => Math.floor(ms / 1000);
let round = 1;
const acts = () => [
  { idActividad: 1, titulo: "Tarea vieja", fechaInicioEpoch: s(now - 20 * D), fechaTerminoEpoch: s(now + 2 * D), idEstado: 0 },
  { idActividad: 2, titulo: "Entregada", fechaInicioEpoch: s(now - 9 * D), fechaTerminoEpoch: s(now - D), idEstado: round > 1 ? 3 : 1, calificacion: round > 1 ? 9 : null, fechaRevisionEpoch: round > 1 ? s(now) : null, valor: 10 },
  { idActividad: 3, titulo: "Recién abierta", fechaInicioEpoch: s(now - H), fechaTerminoEpoch: s(now + 50 * 60e3), idEstado: 0 },
  ...(round > 1 ? [{ idActividad: 4, titulo: "Actividad nueva", fechaInicioEpoch: s(now), fechaTerminoEpoch: s(now + 3 * D), idEstado: 0 }] : []),
];
globalThis.fetch = async (url) => {
  const j = (o, st = 200) => new Response(JSON.stringify(o), { status: st });
  if (url.includes("getAllCourses")) return j({ contenido: [{ curso: { idCurso: 7, nombre: "PROGRAMACIÓN (12345)", codigoHexa: "#1697A6" } }] });
  if (url.includes("getActividadesEstudiante")) return j({ contenido: acts() });
  if (url.includes("getUsuario")) return j({ nombre: "HIRAM", paterno: "X" });
  if (url.includes("NotificacionesUsuario")) return j({ msjNuevos: round > 1 ? 2 : 0, frNuevos: 0, exNuevos: 0 });
  if (url.includes("getUnidades")) return j([{ idUnidad: 5, nombre: "UNIDAD 1" }]);
  if (url.includes("getElementos/7/0")) return new Response(null, { status: 204 });
  if (url.includes("getElementos")) return j([{ idElemento: 50, titulo: "Lectura", fechaPublicacion: "2025-01-01T10:00:00" }, ...(round > 1 ? [{ idElemento: 51, titulo: "Diapositivas", tieneAdjuntos: true }] : [])]);
  return j([], 404);
};
await import("file://" + root + "/src/background.js");
const call = (m) => new Promise((r) => listeners.msg(m, { url: "https://eminus.uv.mx/eminus4/x" }, r));
const jwt = "h." + Buffer.from(JSON.stringify({ exp: s(now + 2 * H), nameid: "zs1" })).toString("base64url") + ".s";
assert.equal((await call({ type: "webToken", token: jwt })).ok, true);
await new Promise((r) => setTimeout(r, 50));
await call({ type: "sync" });
assert.deepEqual(store.data.courses.map((c) => c.title), ["Programación"]);
assert.equal(store.data.activities.length, 3);
// Primera sincronización: solo lo publicado en los últimos 3 días entra al feed, sin notificar.
assert.deepEqual(store.feed.map((e) => e.title), ["Recién abierta"]);
assert.equal(notes.length, 0);

round = 2;
store.data.contentAt = 0;
await call({ type: "sync" });
const kinds = store.feed.filter((e) => !e.read).map((e) => e.kind).sort();
assert.deepEqual(kinds, ["activity", "activity", "content", "grade", "inbox"]);
assert.equal(notes.length, 1, "más de 3 novedades se agrupan en un aviso");
assert.match(notes[0].title, /4 novedades/);

notes.length = 0;
listeners.alarm({ name: "tick" });
await new Promise((r) => setTimeout(r, 50));
assert.deepEqual(notes.map((n) => n.message), ["Recién abierta"], "recordatorio al cruzar 1 h");
assert.match(notes[0].title, /Vence en 50 min/);
notes.length = 0;
listeners.alarm({ name: "tick" });
await new Promise((r) => setTimeout(r, 50));
assert.equal(notes.length, 0, "el mismo umbral no se repite");

assert.equal(badge, "5");
await call({ type: "markRead" });
await new Promise((r) => setTimeout(r, 50));
assert.equal(badge, "1", "sin novedades, el ícono cuenta lo que vence en 24 h");
console.log("ok: sincronización, novedades, recordatorios e ícono");
