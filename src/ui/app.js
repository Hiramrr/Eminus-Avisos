import { Eminus, EminusError, WEB } from "../lib/api.js";
import { DEFAULT_SETTINGS, getSettings, REMINDER_OPTIONS } from "../lib/settings.js";
import { fold } from "../lib/util.js";
import { ago, clock, countdown, dueLabel, grade, greeting, longDate, shortDate, size, startOfDay, urgency } from "./format.js";
import { plain, renderRich } from "./richtext.js";

const params = new URLSearchParams(location.search);
// popup: el de la barra · panel: panel lateral · tab: pestaña completa · embed: panel flotante dentro de Eminus.
const MODE = params.has("embed") ? "embed" : params.has("panel") ? "panel" : params.has("tab") ? "tab" : "popup";
document.body.classList.add(MODE === "popup" ? "popup" : MODE === "tab" ? "wide" : MODE);

const root = document.getElementById("app");
const KEYS = ["session", "data", "feed", "status", "syncing"];
const DAY = 86_400_000;
const OVERDUE_WINDOW = 14 * DAY;
// Eminus casi siempre manda el mismo color (#1697A6) para todos los cursos; se asigna uno propio.
const PALETTE = ["#9b7be0", "#4fb3a4", "#e2856a", "#d2a93c", "#6f9ee8", "#d97aa6", "#7fb86a", "#c98a4b", "#5fa8c9", "#b98fd6"];

// ---------- Formas expresivas ----------
// Contornos tipo Material 3 Expressive (galleta, trébol, flor, sol, squircle) calculados en polar.
// Se usan como máscara, así que escalan a cualquier tamaño.
const SHAPES = [
  { n: 9, a: 0.075 }, // galleta
  { n: 4, a: 0.2 }, // trébol
  { sq: 4.2 }, // squircle
  { n: 6, a: 0.13 }, // flor
  { n: 12, a: 0.05 }, // sol
  { n: 5, a: 0.12 }, // pétalo
];

function shapePath({ n, a, sq }) {
  const pts = [];
  for (let i = 0; i < 180; i++) {
    const t = (i / 180) * Math.PI * 2;
    let x, y;
    if (sq) {
      const c = Math.cos(t), s = Math.sin(t);
      x = 50 + 50 * Math.sign(c) * Math.abs(c) ** (2 / sq);
      y = 50 + 50 * Math.sign(s) * Math.abs(s) ** (2 / sq);
    } else {
      const r = (50 * (1 + a * Math.cos(n * t))) / (1 + a);
      x = 50 + r * Math.cos(t - Math.PI / 2);
      y = 50 + r * Math.sin(t - Math.PI / 2);
    }
    pts.push(`${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return `M${pts.join("L")}Z`;
}

(() => {
  const css = SHAPES.map((shape, i) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="${shapePath(shape)}"/></svg>`;
    const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    return `.sh-${i}{border-radius:0!important;-webkit-mask:${url} center/100% 100% no-repeat;mask:${url} center/100% 100% no-repeat}`;
  }).join("\n");
  document.head.append(Object.assign(document.createElement("style"), { textContent: css }));
})();

const KIND_SHAPE = { activity: 1, content: 3, grade: 4, extension: 0, inbox: 2 };

let S = {};
let settings = { ...DEFAULT_SETTINGS };
let tab = "agenda";
let agendaFilter = "todo";
let animateNext = true; // animación de entrada solo al abrir o cambiar de pestaña
let query = "";
let stack = [];
let windowId = null;
const cache = new Map();
// Qué materias, unidades y archivos están desplegados en la pestaña Contenido.
const openCourses = new Set();
const openUnits = new Set();
const openFiles = new Set();
const elementFiles = new Map();

chrome.windows?.getCurrent?.().then((w) => (windowId = w.id)).catch(() => {});

// ---------- DOM ----------

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val);
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "svg") el.innerHTML = ICONS[v]; // solo íconos propios
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

const svg = (body, size = 20, width = 1.9) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

const ICONS = {
  refresh: svg('<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>'),
  gear: svg('<path d="M10.3 3.6a1.8 1.8 0 0 1 3.4 0l.3.9a1.8 1.8 0 0 0 2.4 1l.9-.4a1.8 1.8 0 0 1 2.4 2.4l-.4.9a1.8 1.8 0 0 0 1 2.4l.9.3a1.8 1.8 0 0 1 0 3.4l-.9.3a1.8 1.8 0 0 0-1 2.4l.4.9a1.8 1.8 0 0 1-2.4 2.4l-.9-.4a1.8 1.8 0 0 0-2.4 1l-.3.9a1.8 1.8 0 0 1-3.4 0l-.3-.9a1.8 1.8 0 0 0-2.4-1l-.9.4a1.8 1.8 0 0 1-2.4-2.4l.4-.9a1.8 1.8 0 0 0-1-2.4l-.9-.3a1.8 1.8 0 0 1 0-3.4l.9-.3a1.8 1.8 0 0 0 1-2.4l-.4-.9a1.8 1.8 0 0 1 2.4-2.4l.9.4a1.8 1.8 0 0 0 2.4-1z"/><circle cx="12" cy="12" r="3"/>'),
  folder: svg('<path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>', 24, 1.7),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  panel: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M14.5 4.5v15"/>'),
  back: svg('<path d="M19 12H5M11 18l-6-6 6-6"/>'),
  chev: svg('<path d="M9.5 6l6 6-6 6"/>', 18, 2),
  search: svg('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>', 18),
  download: svg('<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>', 19),
  arrow: svg('<path d="M7 17L17 7M8 7h9v9"/>', 18, 2.1),
  agenda: svg('<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16M8 14h3"/>', 24, 1.7),
  bell: svg('<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>', 24, 1.7),
  book: svg('<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H19v15H5.5A1.5 1.5 0 0 0 4 20.5z"/><path d="M4 20.5v-15M9 8h6"/>', 24, 1.7),
  task: svg('<rect x="5" y="4" width="14" height="17" rx="3"/><path d="M9 4V3h6v1M9 11l2 2 4-4M9 17h6"/>', 22, 1.7),
  doc: svg('<path d="M14 3H7.5A2.5 2.5 0 0 0 5 5.5v13A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>', 22, 1.7),
  star: svg('<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>', 22, 1.7),
  clock: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', 22, 1.7),
  mail: svg('<rect x="3.5" y="5.5" width="17" height="13" rx="3"/><path d="M4 8l8 5.5L20 8"/>', 22, 1.7),
  course: svg('<path d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5v4.2c0 1.5 2.5 2.8 5.5 2.8s5.5-1.3 5.5-2.8v-4.2"/><path d="M21.5 9.5v5.5"/>', 22, 1.7),
  clip: svg('<path d="M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.4 8.4a1.7 1.7 0 0 1-2.4-2.4l7.7-7.7"/>', 22, 1.7),
  link: svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7L11.5 6.8"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5"/>', 20, 1.8),
  check: svg('<circle cx="12" cy="12" r="9"/><path d="M8 12.3l2.7 2.7L16.2 9.5"/>', 30, 1.5),
  lens: svg('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>', 30, 1.5),
};

const icon = (name, cls) => h("span", { class: cls, svg: name, "aria-hidden": "true" });

function send(msg) {
  return chrome.runtime.sendMessage(msg).catch((error) => ({ ok: false, message: error.message }));
}

function toast(text) {
  document.querySelector(".toast")?.remove();
  const el = h("div", { class: "toast", role: "status" }, text);
  document.body.append(el);
  setTimeout(() => el.remove(), 2800);
}

async function api() {
  const { token } = await send({ type: "token" });
  if (!token) throw new EminusError("signedOut");
  return new Eminus(token);
}

// ---------- Datos ----------

const courses = () => S.data?.courses || [];
const currentCourses = () => courses().filter((c) => c.current);
const course = (id) => courses().find((c) => c.id === id);
const activities = () => S.data?.activities || [];
const feed = () => S.feed || [];
const unreadRefs = () => new Set(feed().filter((e) => !e.read && e.kind !== "grade").map((e) => e.ref));

function color(courseId) {
  const c = course(courseId);
  if (c?.color && c.color.toLowerCase() !== "#1697a6") return c.color;
  const index = currentCourses().findIndex((x) => x.id === courseId);
  if (index >= 0) return PALETTE[index % PALETTE.length];
  let hash = 0;
  for (const ch of String(courseId)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

function pending(now = Date.now()) {
  return activities().filter((a) => !a.submitted && (!a.deadline || a.deadline > now - OVERDUE_WINDOW));
}

function matches(...texts) {
  if (!query.trim()) return true;
  const hay = fold(texts.join(" "));
  return fold(query).split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// ---------- Render ----------

function applyTheme() {
  if (settings.theme === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = settings.theme;
}

function render() {
  applyTheme();
  const scroll = root.querySelector(".view")?.scrollTop || 0;
  const focusId = document.activeElement?.id;
  root.replaceChildren();

  if (!S.session) {
    root.append(renderLogin());
    return;
  }
  const top = stack[stack.length - 1];
  if (top) {
    root.append(top.el);
    if (top.dock) root.append(top.dock);
    tickClocks();
    return;
  }

  const view = h("main", { class: `view ${animateNext ? "enter" : ""}` }, header(), h("div", { class: "top-grid" }, hero(), tiles()));
  animateNext = false;
  if (!S.data) view.append(h("div", { class: "skel block" }), h("div", { class: "skel block" }), h("div", { class: "skel block" }));
  else if (tab === "agenda") view.append(...renderAgenda());
  else if (tab === "feed") view.append(...renderFeed());
  else if (tab === "content") view.append(...renderContent());
  else view.append(...renderCourses());
  root.append(view, footBar());
  view.scrollTop = scroll;
  if (focusId) {
    const el = document.getElementById(focusId);
    el?.focus();
    el?.setSelectionRange?.(el.value.length, el.value.length);
  }
  tickClocks();
}

function header() {
  const name = S.data?.profile?.firstName?.split(" ")[0];
  return h(
    "header",
    { class: "head" },
    h(
      "div",
      { class: "hello" },
      h("small", {}, new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long" }).format(new Date())),
      h("h1", {}, name ? `Hola, ${name}` : greeting()),
    ),
    h("button", { class: `ibtn ${S.syncing ? "spin" : ""}`, title: "Actualizar ahora", "aria-label": "Actualizar ahora", onclick: refresh, svg: "refresh" }),
    MODE === "popup" && chrome.sidePanel
      ? h("button", { class: "ibtn", title: "Abrir en el panel lateral", "aria-label": "Abrir en el panel lateral", onclick: openPanel, svg: "panel" })
      : null,
    h("button", { class: "ibtn", title: "Ajustes", "aria-label": "Ajustes", onclick: () => push(settingsView()), svg: "gear" }),
    MODE === "embed" ? h("button", { class: "ibtn", title: "Cerrar", "aria-label": "Cerrar", onclick: closeEmbed, svg: "close" }) : null,
  );
}

// La tarjeta lima: siempre muestra lo siguiente que vence.
function hero() {
  const now = Date.now();
  const list = pending(now);
  const next = list.filter((a) => a.deadline > now).sort((a, b) => a.deadline - b.deadline)[0];
  const week = list.filter((a) => a.deadline > now && a.deadline - now < 7 * DAY).length;
  const late = list.filter((a) => a.deadline && a.deadline <= now).length;
  if (!S.data) return h("div", { class: "hero" }, h("div", { class: "hero-top" }, "Cargando tus entregas…"), h("div", { class: "big text" }, h("b", {}, "—")));
  if (!next) {
    return h(
      "div",
      { class: "hero" },
      h("div", { class: "hero-top" }, h("span", {}, "Siguiente entrega")),
      h("div", { class: "big text" }, h("b", {}, "Estás al día")),
      h("div", { class: "hero-sub" }, late ? plural(late, "entrega vencida sin enviar", "entregas vencidas sin enviar") : "No tienes entregas pendientes."),
    );
  }
  const c = course(next.courseId);
  const start = next.startsAt && next.startsAt < next.deadline ? next.startsAt : null;
  const u = urgency(next.deadline);
  const foot = [week ? plural(week, "entrega esta semana", "entregas esta semana") : null, late ? plural(late, "vencida", "vencidas") : null].filter(Boolean).join(" · ");
  return h(
    "button",
    { class: `hero is-${u}`, onclick: () => openActivity(next.courseId, next.id), "aria-label": `Siguiente entrega: ${next.title}` },
    h("div", { class: "hero-top" }, h("span", {}, "Siguiente entrega"), h("span", { class: "go", svg: "arrow" })),
    bigCountdown(next.deadline),
    h("div", { class: "hero-title", title: next.title }, next.title),
    h("div", { class: "hero-sub" }, `${c?.title || "Curso"} · ${dueLabel(next.deadline)}`),
    start ? meter(start, next.deadline) : null,
    start || foot ? h("div", { class: "hero-foot" }, h("span", {}, foot), start ? h("span", { "data-start": start, "data-deadline": next.deadline, "data-fmt": "pct" }) : null) : null,
  );
}

// Progreso ondulado (M3 Expressive): la parte transcurrida ondea, lo que falta es una línea.
function meter(start, deadline, style) {
  return h(
    "div",
    { class: "meter", style },
    h("i", { class: "done", "data-start": start, "data-deadline": deadline, "data-fmt": "bar" }),
    h("span", { class: "rest" }),
    h("span", { class: "stop" }),
  );
}

function bigCountdown(deadline) {
  return h("div", { class: "big", "data-deadline": deadline, "data-fmt": "big", role: "timer" });
}

function tiles() {
  const now = Date.now();
  const due = pending(now).filter((a) => a.deadline > now).length;
  const unread = feed().filter((e) => !e.read).length;
  const t = (id, label, iconName, n, hot) =>
    h(
      "button",
      {
        class: "tile",
        role: "tab",
        "aria-selected": String(tab === id),
        onclick: () => {
          if (tab !== id) animateNext = true;
          tab = id;
          query = "";
          render();
        },
      },
      icon(iconName),
      label,
      n ? h("span", { class: `count ${hot ? "hot" : ""} ${n < 100 ? "sh-4" : ""}` }, n > 99 ? "99+" : n) : null,
    );
  const freshContent = feed().filter((e) => !e.read && e.kind === "content").length;
  return h(
    "nav",
    { class: "tiles", role: "tablist" },
    t("agenda", "Agenda", "agenda", due),
    t("feed", "Novedades", "bell", unread, true),
    t("courses", "Cursos", "course", 0),
    t("content", "Contenido", "folder", freshContent, true),
  );
}

function footBar() {
  const status = S.status || {};
  let led = "";
  let text = "Conectando…";
  if (S.syncing) {
    led = "busy";
    text = "Actualizando…";
  } else if (status.state === "error") {
    led = "warn";
    text = status.kind === "network" ? "Sin conexión con Eminus" : status.message || "No se pudo actualizar";
  } else if (S.data?.syncedAt) text = `Actualizado ${ago(S.data.syncedAt)}`;
  return h(
    "footer",
    { class: "foot" },
    h("div", { class: "state" }, h("span", { class: `led ${led}` }), h("span", {}, text)),
    h("button", { onclick: () => openWeb() }, "Abrir Eminus ↗"),
  );
}

async function refresh() {
  if (S.syncing) return;
  S.syncing = true;
  render();
  const res = await send({ type: "sync" });
  if (!res?.ok && res?.message) toast(res.message);
}

function openPanel() {
  if (windowId == null) return toast("No se pudo abrir el panel lateral");
  chrome.sidePanel
    .open({ windowId })
    .then(() => window.close())
    .catch(() => toast("No se pudo abrir el panel lateral"));
}

// El service worker reutiliza la pestaña de Eminus si ya está abierta; si no, abre una nueva.
function openWeb(url = WEB + "page/course/list") {
  send({ type: "navigate", url }).then((res) => {
    if (res?.ok === false) toast("No se pudo abrir Eminus");
    else if (MODE === "popup") window.close();
  });
}

function closeEmbed() {
  window.parent.postMessage({ emx: "close" }, "https://eminus.uv.mx");
}

function emptyState(iconName, title, text) {
  return h("div", { class: "empty" }, h("span", { class: "blob sh-0", svg: iconName }), h("h3", {}, title), text ? h("p", {}, text) : null);
}

function row({ badge, title, sub, value, onclick, cls = "", tag, label }) {
  return h(
    "button",
    { class: `row ${cls}`, onclick, "aria-label": label || null },
    badge,
    h("span", { class: "row-main" }, h("span", { class: "row-title", title }, tag ? h("span", { class: "tag" }, tag) : null, title), sub ? h("span", { class: "row-sub" }, sub) : null),
    value,
  );
}

// Un solo ícono para todas las materias; el color distingue cada una.
function shapeFor(courseId) {
  const index = currentCourses().findIndex((x) => x.id === courseId);
  let n = index;
  if (n < 0) for (const ch of String(courseId)) n = (Math.max(n, 0) * 31 + ch.charCodeAt(0)) >>> 0;
  return n % SHAPES.length;
}

const courseBadge = (courseId) =>
  h("span", { class: `badge course sh-${shapeFor(courseId)}`, style: { "--c": color(courseId) }, svg: "course", title: course(courseId)?.title || "" });

// ---------- Agenda ----------

function searchBox(placeholder) {
  return h(
    "label",
    { class: "search" },
    icon("search"),
    h("input", {
      id: "q",
      type: "search",
      placeholder,
      value: query,
      autocomplete: "off",
      "aria-label": placeholder,
      oninput: (e) => {
        query = e.target.value;
        render();
      },
    }),
  );
}

function renderAgenda() {
  const now = Date.now();
  const out = [];
  if (S.status?.state === "error" && S.status.kind === "network") {
    out.push(h("div", { class: "notice", style: { "margin-top": "10px" } }, h("span", {}, "No se pudo conectar con Eminus. Ves lo último que se guardó.")));
  }
  out.push(
    h(
      "div",
      { class: "tools" },
      searchBox("Buscar"),
      h(
        "div",
        { class: "seg" },
        h("button", { "aria-pressed": String(agendaFilter === "todo"), onclick: () => ((agendaFilter = "todo"), render()) }, "Pendientes"),
        h("button", { "aria-pressed": String(agendaFilter === "done"), onclick: () => ((agendaFilter = "done"), render()) }, "Entregadas"),
      ),
    ),
  );

  if (agendaFilter === "done") {
    const done = activities()
      .filter((a) => a.submitted && matches(a.title, course(a.courseId)?.title))
      .sort((a, b) => (b.submittedAt || b.deadline || 0) - (a.submittedAt || a.deadline || 0));
    if (!done.length) out.push(emptyState(query ? "lens" : "check", query ? "Sin resultados" : "Aún no hay entregas", query ? `Nada coincide con «${query}».` : null));
    else out.push(groupTitle("Entregadas", done.length), h("div", { class: "list" }, done.slice(0, 100).map((a) => activityRow(a))));
    return out;
  }

  const list = pending(now).filter((a) => matches(a.title, course(a.courseId)?.title));
  if (!list.length) {
    out.push(query ? emptyState("lens", "Sin resultados", `Nada coincide con «${query}».`) : emptyState("check", "Nada pendiente", "Cuando haya entregas aparecerán aquí."));
    return out;
  }
  const groups = [
    ["Vencidas", (a) => a.deadline && a.deadline <= now, (a, b) => b.deadline - a.deadline],
    ["Hoy", (a) => a.deadline > now && startOfDay(a.deadline) === startOfDay(now)],
    ["Mañana", (a) => a.deadline > now && startOfDay(a.deadline) === startOfDay(now + DAY)],
    ["Esta semana", (a) => a.deadline > now && startOfDay(a.deadline) > startOfDay(now + DAY) && a.deadline - startOfDay(now) < 7 * DAY],
    ["Más adelante", (a) => a.deadline && a.deadline - startOfDay(now) >= 7 * DAY],
    ["Sin fecha límite", (a) => !a.deadline],
  ];
  const used = new Set();
  for (const [name, test, sort] of groups) {
    const items = list.filter((a) => !used.has(a.key) && test(a)).sort(sort || ((a, b) => (a.deadline || 0) - (b.deadline || 0)));
    if (!items.length) continue;
    items.forEach((a) => used.add(a.key));
    out.push(groupTitle(name, items.length, name === "Vencidas" ? "late" : ""), h("div", { class: "list" }, items.map((a) => activityRow(a))));
  }
  return out;
}

function groupTitle(text, n, cls = "", action = null) {
  return h("div", { class: `group ${cls}` }, h("span", {}, text, n != null ? h("span", { class: "n" }, n) : null), action);
}

function activityRow(a) {
  const c = course(a.courseId);
  const isNew = unreadRefs().has(a.key);
  let when = "";
  if (a.submitted) when = a.submittedAt ? `entregada ${shortDate(a.submittedAt)}` : "entregada";
  else if (a.deadline && a.deadline <= Date.now()) when = `venció ${dueLabel(a.deadline)}`;
  else if (a.deadline) when = dueLabel(a.deadline);
  const sub = [c?.title, when].filter(Boolean).join(" · ");

  let value;
  if (a.submitted) {
    value = a.grade != null ? h("span", { class: "value done" }, grade(a.grade) + (a.maxGrade ? `/${grade(a.maxGrade)}` : "")) : h("span", { class: "value dim" }, "En revisión");
  } else if (a.deadline) {
    value = h("span", { class: `value is-${urgency(a.deadline)}`, "data-deadline": a.deadline, "data-fmt": "value" }, countdown(a.deadline));
  } else value = h("span", { class: "value dim" }, "—");

  return row({ badge: courseBadge(a.courseId), title: a.title, sub, value, tag: isNew ? "Nuevo" : null, onclick: () => openActivity(a.courseId, a.id) });
}

// ---------- Novedades ----------

const KIND = {
  activity: ["Actividad nueva", "task"],
  content: ["Contenido nuevo", "doc"],
  grade: ["Calificación", "star"],
  extension: ["Nueva fecha límite", "clock"],
  inbox: ["Eminus", "mail"],
};

function renderFeed() {
  const items = feed();
  if (!items.length) return [h("div", { style: { height: "10px" } }), emptyState("bell", "Sin novedades", "Aquí aparecerán actividades y contenido nuevos, calificaciones y mensajes.")];
  const unread = items.filter((e) => !e.read).length;
  const now = Date.now();
  const bucket = (t) => {
    const d = Math.round((startOfDay(now) - startOfDay(t)) / DAY);
    return d <= 0 ? "Hoy" : d === 1 ? "Ayer" : d < 7 ? "Esta semana" : "Antes";
  };
  const out = [];
  let last = null;
  let list = null;
  for (const e of items) {
    const b = bucket(e.at);
    if (b !== last) {
      const action = last === null && unread ? h("button", { class: "text-btn", onclick: () => send({ type: "markRead" }) }, "Marcar como leído") : null;
      out.push(groupTitle(b, null, "", action));
      list = h("div", { class: "list" });
      out.push(list);
      last = b;
    }
    list.append(feedRow(e));
  }
  return out;
}

function feedRow(e) {
  const [label, iconName] = KIND[e.kind] || KIND.inbox;
  const sub = [label, e.course, e.kind === "content" ? e.unit : null, ago(e.at)].filter(Boolean).join(" · ");
  let value = null;
  if (e.kind === "grade") value = h("span", { class: "value done" }, grade(e.grade) + (e.maxGrade ? `/${grade(e.maxGrade)}` : ""));
  else if ((e.kind === "activity" || e.kind === "extension") && e.deadline > Date.now()) {
    const a = activities().find((x) => x.key === e.ref);
    if (!a?.submitted) value = h("span", { class: `value is-${urgency(e.deadline)}`, "data-deadline": e.deadline, "data-fmt": "value" }, countdown(e.deadline));
  } else if (e.kind === "inbox") value = icon("arrow", "chev");

  return row({
    badge: h("span", { class: `badge k-${e.kind} sh-${KIND_SHAPE[e.kind] ?? 2}`, svg: iconName }),
    title: e.title,
    sub,
    value,
    cls: e.read ? "read" : "unread",
    label: `${e.read ? "" : "Sin leer: "}${label}: ${e.title}`,
    onclick: () => {
      if (!e.read) send({ type: "markRead", ids: [e.id] });
      if (e.kind === "content") openElement(e.courseId, e.elementId, e.unitId);
      else if (e.kind === "inbox") openWeb();
      else openActivity(e.courseId, e.activityId);
    },
  });
}

// ---------- Cursos ----------

function renderCourses() {
  const now = Date.now();
  if (!currentCourses().length) return [h("div", { style: { height: "10px" } }), emptyState("book", "Sin cursos vigentes", "Cuando tengas cursos activos en Eminus aparecerán aquí.")];
  const unread = feed().filter((e) => !e.read);
  const list = currentCourses().filter((c) => matches(c.title));
  const out = [h("div", { class: "tools" }, searchBox("Buscar materia"))];
  if (!list.length) return [...out, emptyState("lens", "Sin resultados", `Ninguna materia coincide con «${query}».`)];
  out.push(groupTitle("Cursos actuales", list.length));
  out.push(
    h(
      "div",
      { class: "list" },
      list.map((c) => {
        const todo = activities()
          .filter((a) => a.courseId === c.id && !a.submitted && a.deadline > now)
          .sort((a, b) => a.deadline - b.deadline);
        const fresh = unread.filter((e) => e.courseId === c.id).length;
        const sub = todo.length ? `${plural(todo.length, "pendiente", "pendientes")} · la próxima en ${countdown(todo[0].deadline)}` : "Sin pendientes";
        return row({
          badge: courseBadge(c.id),
          title: c.title,
          sub,
          tag: fresh ? plural(fresh, "nuevo", "nuevos") : null,
          value: icon("chev", "chev"),
          onclick: () => openCourse(c.id),
        });
      }),
    ),
  );
  const old = courses().filter((c) => !c.current).length;
  if (old && !query) out.push(h("p", { class: "foot-note" }, `${plural(old, "curso anterior sigue", "cursos anteriores siguen")} en Eminus.`));
  return out;
}


// ---------- Contenido por materia ----------

function renderContent() {
  const list = currentCourses();
  if (!list.length) return [h("div", { style: { height: "10px" } }), emptyState("folder", "Sin contenido", "Cuando tengas cursos activos, su contenido aparecerá aquí.")];
  const fresh = unreadRefs();
  const out = [h("div", { class: "tools" }, searchBox("Buscar en el contenido"))];
  const searching = !!query.trim();
  let shown = 0;
  const sections = h("div", { class: "subjects" });
  for (const c of list) {
    const units = (S.data?.content?.[c.id] || [])
      .map((u) => ({ ...u, elements: u.elements.filter((el) => matches(el.title, u.title, c.title)) }))
      .filter((u) => u.elements.length);
    const total = units.reduce((n, u) => n + u.elements.length, 0);
    if (searching && !total) continue;
    shown += 1;
    const newCount = units.reduce((n, u) => n + u.elements.filter((el) => fresh.has(`${c.id}-${el.id}`)).length, 0);
    const isOpen = searching || openCourses.has(c.id);
    const details = h(
      "details",
      { class: "subject", open: isOpen || null, style: { "--c": color(c.id) } },
      h(
        "summary",
        {},
        courseBadge(c.id),
        h(
          "span",
          { class: "row-main" },
          h("span", { class: "row-title" }, c.title),
          h("span", { class: "row-sub" }, S.data?.content?.[c.id] ? (total ? plural(total, "elemento", "elementos") : "Sin contenido publicado") : "Descargando…"),
        ),
        newCount ? h("span", { class: "tag" }, plural(newCount, "nuevo", "nuevos")) : null,
        icon("chev", "chev"),
      ),
    );
    details.addEventListener("toggle", () => {
      if (searching) return;
      details.open ? openCourses.add(c.id) : openCourses.delete(c.id);
    });
    const inner = h("div", { class: "inner" });
    if (!total) inner.append(h("p", { class: "muted", style: { margin: "2px 12px 10px" } }, "El docente aún no publica contenido."));
    for (const u of units) {
      const key = `${c.id}:${u.id}`;
      const unitOpen = searching || units.length === 1 || openUnits.has(key) || u.elements.some((el) => fresh.has(`${c.id}-${el.id}`));
      const unit = h(
        "details",
        { class: "unit-in", open: unitOpen || null },
        h("summary", {}, icon("chev", "chev"), h("span", { class: "t" }, u.title), h("span", { class: "n" }, u.elements.length)),
        h("div", { class: "els" }, u.elements.map((el) => contentRow(c.id, u, el, fresh))),
      );
      unit.addEventListener("toggle", () => {
        if (searching) return;
        unit.open ? openUnits.add(key) : openUnits.delete(key);
      });
      inner.append(unit);
    }
    details.append(inner);
    sections.append(details);
  }
  if (!shown) return [...out, emptyState("lens", "Sin resultados", `Nada del contenido coincide con «${query}».`)];
  out.push(groupTitle("Por materia", shown), sections);
  return out;
}

// Fila de un elemento: abrirlo, o desplegar y descargar sus archivos ahí mismo.
function contentRow(courseId, unit, el, fresh) {
  const key = `${courseId}-${el.id}`;
  const wrap = h("div", { class: "el" });
  const sub = [el.hasFiles ? (el.fileCount > 1 ? `${el.fileCount} archivos` : "Archivo") : "Lectura", el.publishedAt ? ago(el.publishedAt) : null].filter(Boolean).join(" · ");
  const main = row({
    badge: elementBadge(el),
    title: el.title,
    sub,
    tag: fresh.has(key) ? "Nuevo" : null,
    onclick: () => openElement(courseId, el.id, unit.id),
    value: el.hasFiles
      ? h("span", {
          class: `ibtn files-btn ${openFiles.has(key) ? "on" : ""}`,
          role: "button",
          tabindex: "0",
          title: "Ver archivos para descargar",
          "aria-label": `Archivos de ${el.title}`,
          "aria-expanded": String(openFiles.has(key)),
          svg: "download",
          onclick: (e) => {
            e.stopPropagation();
            openFiles.has(key) ? openFiles.delete(key) : openFiles.add(key);
            drawFiles();
          },
          onkeydown: (e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.click();
            }
          },
        })
      : null,
  });
  const filesBox = h("div", { class: "el-files" });
  const drawFiles = () => {
    const btn = main.querySelector(".files-btn");
    btn?.classList.toggle("on", openFiles.has(key));
    btn?.setAttribute("aria-expanded", String(openFiles.has(key)));
    if (!openFiles.has(key)) return filesBox.replaceChildren();
    const known = elementFiles.get(key);
    if (known) {
      filesBox.replaceChildren(known.length ? filesList(known) : h("p", { class: "muted", style: { margin: "4px 8px" } }, "No se encontraron archivos."));
      return;
    }
    filesBox.replaceChildren(h("div", { class: "skel w80", style: { margin: "8px" } }));
    api()
      .then((client) => cached(`el:${key}`, () => client.element(courseId, el.id)))
      .then((detail) => {
        elementFiles.set(key, detail.files);
        if (wrap.isConnected) drawFiles();
      })
      .catch((error) => filesBox.replaceChildren(errorBox(error, drawFiles)));
  };
  wrap.append(main, filesBox);
  drawFiles();
  return wrap;
}

// ---------- Vistas de detalle ----------

function push(view) {
  stack.push(view);
  render();
  root.querySelector(".view")?.scrollTo(0, 0);
}

function pop() {
  stack.pop();
  if (!stack.length) animateNext = true;
  render();
}

function detailBar(crumb, action) {
  return h("header", { class: "d-bar" }, h("button", { class: "ibtn", "aria-label": "Volver", title: "Volver", onclick: pop, svg: "back" }), h("div", { class: "crumb" }, crumb || ""), action || null);
}

function makeView(crumb, body, { dock, action } = {}) {
  return { el: h("main", { class: "view enter" }, h("div", { class: "narrow" }, detailBar(crumb, action), body)), dock };
}

function skeleton() {
  return h("div", {}, h("div", { class: "skel w80" }), h("div", { class: "skel" }), h("div", { class: "skel w50" }));
}

function errorBox(error, retry) {
  if (error?.kind === "signedOut") {
    return h("div", { class: "notice" }, h("span", {}, "Tu sesión de Eminus venció."), h("button", { onclick: () => send({ type: "expire" }) }, "Volver a entrar"));
  }
  return h("div", { class: "notice" }, h("span", {}, error?.message || "No se pudo cargar."), retry ? h("button", { onclick: retry }, "Reintentar") : null);
}

function cached(key, fn) {
  if (!cache.has(key)) cache.set(key, fn().catch((e) => (cache.delete(key), Promise.reject(e))));
  return cache.get(key);
}

const eminusButton = (target, label) => h("button", { class: "ibtn", title: label, "aria-label": label, svg: "arrow", onclick: () => openInEminus(target) });

function openInEminus(target) {
  send({ type: "openInEminus", ...target }).then((res) => {
    if (res && res.ok === false) toast(res.message || "No se pudo abrir Eminus");
    else if (MODE === "popup") window.close();
  });
}

function chip(text, cls = "", style) {
  return h("span", { class: `chip ${cls}`, style }, cls === "course" ? h("span", { class: "dot" }) : null, h("span", {}, text));
}

// Actividad
function openActivity(courseId, activityId) {
  const a = activities().find((x) => x.courseId === courseId && x.id === activityId);
  const c = course(courseId);
  const key = `${courseId}-${activityId}`;
  if (feed().some((e) => e.ref === key && !e.read)) send({ type: "markRead", refs: [key] });
  const now = Date.now();

  const chips = h("div", { class: "chips" });
  if (a?.submitted) chips.append(chip(a.grade != null ? `Calificada: ${grade(a.grade)}${a.maxGrade ? ` de ${grade(a.maxGrade)}` : ""}` : "Entregada", "ok"));
  else if (a?.deadline && a.deadline <= now) chips.append(chip("Vencida sin entregar", "late"));
  else chips.append(chip("Por entregar", "todo"));
  chips.append(chip(c?.title || "Curso", "course", { "--c": color(courseId) }));
  if (a?.maxGrade && !a.submitted) chips.append(chip(`Vale ${grade(a.maxGrade)} pts`));
  if (a?.extended) chips.append(chip("Con prórroga"));

  const body = h("div", {}, h("h1", { class: "d-title" }, a?.title || "Actividad"), chips);
  if (a?.deadline) body.append(deadlineCard(a, now));
  const instructions = h("section", { class: "card" }, h("h3", {}, "Instrucciones"), skeleton());
  const extra = h("div", {});
  body.append(instructions, extra);

  const dock = h("div", { class: "dock" }, h("button", { class: "btn primary", onclick: () => openInEminus({ courseId, activityId }) }, a?.submitted ? "Ver en Eminus" : "Entregar en Eminus", icon("arrow")));
  const view = makeView(c?.title || "Actividad", body, { dock, action: eminusButton({ courseId, activityId }, "Abrir en Eminus") });

  const load = async () => {
    instructions.replaceChildren(h("h3", {}, "Instrucciones"), skeleton());
    try {
      const client = await api();
      const detail = await cached(`act:${key}`, () => client.activityDetail(courseId, activityId));
      const rich = renderRich(detail.description);
      instructions.replaceChildren(h("h3", {}, "Instrucciones"), rich.childNodes.length ? rich : h("p", { class: "muted", style: { margin: "0" } }, "El docente no escribió instrucciones."));
      const parts = [];
      if (detail.files.length) parts.push(h("section", { class: "card" }, h("h3", {}, "Archivos de la actividad"), filesList(detail.files)));
      const delivery = await cached(`del:${key}`, () => client.delivery(courseId, activityId, detail)).catch(() => null);
      if (delivery && (delivery.submitted || plain(delivery.text) || delivery.files.length || plain(delivery.feedback))) parts.push(deliveryCard(delivery, a));
      extra.replaceChildren(...parts);
    } catch (error) {
      instructions.replaceChildren(h("h3", {}, "Instrucciones"), errorBox(error, load));
    }
  };
  load();
  push(view);
}

function deadlineCard(a, now) {
  const open = !a.submitted && a.deadline > now;
  const facts = h("dl", { class: "facts" });
  facts.append(h("dt", {}, a.deadline <= now && !a.submitted ? "Venció" : "Vence"), h("dd", {}, longDate(a.deadline)));
  if (a.startsAt) facts.append(h("dt", {}, "Abrió"), h("dd", {}, longDate(a.startsAt)));
  if (a.submittedAt) facts.append(h("dt", {}, "Entregaste"), h("dd", {}, longDate(a.submittedAt)));
  if (!open) return h("section", { class: "card" }, facts);
  const start = a.startsAt && a.startsAt < a.deadline ? a.startsAt : null;
  return h(
    "section",
    { class: `hero is-${urgency(a.deadline, now)}` },
    h("div", { class: "hero-top" }, h("span", {}, "Tiempo restante"), start ? h("span", { "data-start": start, "data-deadline": a.deadline, "data-fmt": "pct", style: { "font-size": "13px", opacity: "0.75" } }) : null),
    bigCountdown(a.deadline),
    start ? meter(start, a.deadline, { "margin-top": "0" }) : null,
    facts,
  );
}

function deliveryCard(d, a) {
  const card = h("section", { class: "card" }, h("h3", {}, "Mi entrega"));
  const g = d.grade ?? a?.grade;
  if (g != null) card.append(h("div", { class: "grade" }, h("b", {}, grade(g)), a?.maxGrade ? h("span", { class: "muted" }, `de ${grade(a.maxGrade)}`) : null));
  const state = d.submitted ? (g != null ? "Revisada" : "Enviada, en revisión") : "Borrador sin enviar";
  const facts = h("dl", { class: "facts" }, h("dt", {}, "Estado"), h("dd", {}, state));
  if (d.sentAt) facts.append(h("dt", {}, "Enviada"), h("dd", {}, longDate(d.sentAt)));
  card.append(facts);
  if (plain(d.text)) card.append(h("div", { class: "quote" }, renderRich(d.text)));
  if (d.files.length) card.append(h("div", { style: { "margin-top": "10px" } }, filesList(d.files)));
  if (plain(d.feedback) || d.reviewFiles.length) {
    card.append(h("h3", { style: { "margin-top": "16px" } }, "Comentarios del docente"));
    if (plain(d.feedback)) card.append(h("div", { class: "quote", style: { "margin-top": "0" } }, renderRich(d.feedback)));
    if (d.reviewFiles.length) card.append(h("div", { style: { "margin-top": "10px" } }, filesList(d.reviewFiles)));
  }
  return card;
}

function filesList(list) {
  return h(
    "div",
    { class: "items" },
    list.map((f) => {
      const dot = f.name.lastIndexOf(".");
      const ext = dot > 0 && f.name.length - dot <= 5 ? f.name.slice(dot + 1) : "";
      const info = [ext.toUpperCase(), size(f.size)].filter(Boolean).join(" · ");
      const btn = h(
        "button",
        { class: "file", title: `Descargar ${f.name}` },
        h("span", { class: "badge doc", svg: "doc" }),
        h("span", { class: "name" }, h("span", {}, f.name), info ? h("small", {}, info) : null),
        icon("download", "dl"),
      );
      btn.onclick = () => download(f, btn);
      return btn;
    }),
  );
}

async function download(file, el) {
  if (el.classList.contains("busy")) return;
  el.classList.add("busy");
  try {
    const blob = await (await api()).download(file.url);
    const url = URL.createObjectURL(blob);
    const a = h("a", { href: url, download: file.name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    toast(`Descargando ${file.name}`);
  } catch (error) {
    toast(error.message || "No se pudo descargar");
  } finally {
    el.classList.remove("busy");
  }
}

// Curso
function openCourse(courseId, section = "activities") {
  const c = course(courseId);
  let current = section;
  const seg = h("div", { class: "seg", style: { "margin-top": "14px", width: "fit-content" } });
  const pane = h("div", {});
  const draw = () => {
    const units = S.data?.content?.[courseId];
    const count = units ? units.reduce((n, u) => n + u.elements.length, 0) : 0;
    const acts = activities().filter((a) => a.courseId === courseId).length;
    seg.replaceChildren(
      h("button", { "aria-pressed": String(current === "activities"), onclick: () => ((current = "activities"), draw()) }, `Actividades${acts ? ` · ${acts}` : ""}`),
      h("button", { "aria-pressed": String(current === "content"), onclick: () => ((current = "content"), draw()) }, `Contenido${count ? ` · ${count}` : ""}`),
    );
    pane.replaceChildren(...(current === "activities" ? courseActivities(courseId) : courseContent(courseId)));
    tickClocks();
  };
  const body = h("div", {}, h("h1", { class: "d-title" }, c?.title || "Curso"), seg, pane);
  const view = makeView("Cursos", body, { action: eminusButton({ courseId, unitId: 0 }, "Abrir el curso en Eminus") });
  view.redraw = draw;
  draw();
  push(view);
}

function courseActivities(courseId) {
  const now = Date.now();
  const list = activities().filter((a) => a.courseId === courseId);
  if (!list.length) return [emptyState("check", "Sin actividades", "Este curso aún no tiene actividades publicadas.")];
  const todo = list.filter((a) => !a.submitted && (!a.deadline || a.deadline > now)).sort((a, b) => (a.deadline || Infinity) - (b.deadline || Infinity));
  const late = list.filter((a) => !a.submitted && a.deadline && a.deadline <= now).sort((a, b) => b.deadline - a.deadline);
  const done = list.filter((a) => a.submitted).sort((a, b) => (b.deadline || 0) - (a.deadline || 0));
  const out = [];
  const group = (title, items, cls) => out.push(groupTitle(title, items.length, cls), h("div", { class: "list" }, items.map((a) => activityRow(a))));
  if (todo.length) group("Por entregar", todo);
  if (late.length) group("Vencidas sin entregar", late, "late");
  if (done.length) group("Entregadas", done);
  return out;
}

function elementBadge(el) {
  return h("span", { class: "badge doc", svg: "doc" });
}

function courseContent(courseId) {
  const units = S.data?.content?.[courseId];
  if (!units) return [h("p", { class: "foot-note" }, "El contenido se está descargando…")];
  if (!units.length) return [emptyState("book", "Sin contenido", "El docente aún no publica contenido en este curso.")];
  const fresh = unreadRefs();
  return [
    h(
      "div",
      { style: { "margin-top": "10px" } },
      units.map((unit, i) => {
        const newCount = unit.elements.filter((el) => fresh.has(`${courseId}-${el.id}`)).length;
        const open = newCount > 0 || i === units.length - 1 || units.length <= 2;
        return h(
          "details",
          { class: "unit", open: open || null },
          h("summary", {}, h("span", { class: "t" }, newCount ? h("span", { class: "tag" }, plural(newCount, "nuevo", "nuevos")) : null, unit.title), h("span", { class: "n" }, unit.elements.length), icon("chev", "chev")),
          h(
            "div",
            { class: "inner" },
            unit.elements.length
              ? unit.elements.map((el) =>
                  row({
                    badge: elementBadge(el),
                    title: el.title,
                    sub: [el.hasFiles ? (el.fileCount > 1 ? `${el.fileCount} archivos` : "Archivo") : "Lectura", el.publishedAt ? `publicado ${ago(el.publishedAt)}` : null].filter(Boolean).join(" · "),
                    tag: fresh.has(`${courseId}-${el.id}`) ? "Nuevo" : null,
                    onclick: () => openElement(courseId, el.id, unit.id),
                  }),
                )
              : h("p", { class: "muted", style: { margin: "0 10px 8px" } }, "Sin elementos publicados."),
          ),
        );
      }),
    ),
  ];
}

// Elemento de contenido
function openElement(courseId, elementId, unitId) {
  const c = course(courseId);
  const unit = S.data?.content?.[courseId]?.find((u) => u.id === unitId || u.elements.some((e) => e.id === elementId));
  const meta = unit?.elements.find((e) => e.id === elementId);
  const ref = `${courseId}-${elementId}`;
  if (feed().some((e) => e.ref === ref && !e.read)) send({ type: "markRead", refs: [ref] });

  const title = h("h1", { class: "d-title" }, meta?.title || "Contenido");
  const chips = h("div", { class: "chips" }, chip(c?.title || "Curso", "course", { "--c": color(courseId) }));
  if (meta?.publishedAt) chips.append(chip(`Publicado ${ago(meta.publishedAt)}`));
  const content = h("div", {}, h("section", { class: "card" }, skeleton()));
  const target = { courseId, unitId: unit?.id || 0 };
  const dock = h("div", { class: "dock" }, h("button", { class: "btn", onclick: () => openInEminus(target) }, "Ver en Eminus", icon("arrow")));
  const view = makeView(c?.title || "Contenido", h("div", {}, unit ? h("p", { class: "d-kicker" }, unit.title) : null, title, chips, content), { dock, action: eminusButton(target, "Abrir en Eminus") });

  const load = async () => {
    content.replaceChildren(h("section", { class: "card" }, skeleton()));
    try {
      const client = await api();
      const el = await cached(`el:${ref}`, () => client.element(courseId, elementId));
      if (el.title) title.textContent = el.title;
      const cards = [];
      const rich = renderRich(el.description);
      if (rich.childNodes.length) cards.push(h("section", { class: "card" }, rich));
      if (el.links.length) {
        cards.push(
          h(
            "section",
            { class: "card" },
            h("h3", {}, el.links.length === 1 ? "Enlace" : "Enlaces"),
            h(
              "div",
              { class: "items" },
              el.links.map((l) =>
                h("a", { class: "file", href: l.url, target: "_blank", rel: "noopener noreferrer", title: l.url }, h("span", { class: "badge", svg: "link" }), h("span", { class: "name" }, h("span", {}, l.title), h("small", {}, new URL(l.url).host)), icon("arrow", "dl")),
              ),
            ),
          ),
        );
      }
      if (el.files.length) cards.push(h("section", { class: "card" }, h("h3", {}, el.files.length === 1 ? "Archivo" : "Archivos"), filesList(el.files)));
      if (!cards.length) cards.push(h("section", { class: "card" }, h("p", { class: "muted", style: { margin: "0" } }, "Este elemento no tiene texto, enlaces ni archivos.")));
      content.replaceChildren(...cards);
    } catch (error) {
      content.replaceChildren(h("section", { class: "card" }, errorBox(error, load)));
    }
  };
  load();
  push(view);
}

// ---------- Ajustes ----------

function settingsView() {
  const body = h("div", { class: "settings" });
  const save = async (patch) => {
    settings = { ...settings, ...patch, notify: { ...settings.notify, ...(patch.notify || {}) } };
    await chrome.storage.local.set({ settings });
    send({ type: "settingsChanged" });
    applyTheme();
    draw();
  };
  const toggle = (label, hint, checked, onchange) =>
    h(
      "label",
      { class: "setting" },
      h("span", { class: "t" }, label, hint ? h("small", {}, hint) : null),
      h("input", { type: "checkbox", class: "switch", checked: checked || null, onchange: (e) => onchange(e.target.checked) }),
    );
  const draw = () => {
    const p = S.data?.profile;
    const session = S.session || {};
    const name = p?.firstName ? `${p.firstName} ${p.lastNames || ""}`.trim() : session.account || "Cuenta de Eminus";
    body.replaceChildren(
      h("h1", { class: "d-title" }, "Ajustes"),
      groupTitle("Cuenta"),
      h(
        "div",
        { class: "set-card" },
        h(
          "div",
          { class: "setting", style: { cursor: "default" } },
          h("span", { class: "t" }, name, h("small", {}, [session.source === "login" ? "Sesión iniciada en la extensión" : "Sesión tomada de Eminus web", p?.email].filter(Boolean).join(" · "))),
          h(
            "button",
            {
              class: "text-btn",
              onclick: async () => {
                stack = [];
                await send({ type: "logout" });
              },
            },
            "Cerrar sesión",
          ),
        ),
      ),
      groupTitle("Recordatorios"),
      h(
        "div",
        { class: "set-card" },
        toggle("Recordarme antes de que venza", "Solo lo que aún no entregas", settings.notify.deadlines, (v) => save({ notify: { deadlines: v } })),
        h(
          "div",
          { class: "picks" },
          REMINDER_OPTIONS.map((o) =>
            h(
              "button",
              {
                "aria-pressed": String(settings.reminders.includes(o.minutes)),
                disabled: !settings.notify.deadlines || null,
                onclick: () => {
                  const set = new Set(settings.reminders);
                  set.has(o.minutes) ? set.delete(o.minutes) : set.add(o.minutes);
                  save({ reminders: [...set].sort((a, b) => b - a) });
                },
              },
              o.label,
            ),
          ),
        ),
      ),
      groupTitle("Avisarme cuando haya"),
      h(
        "div",
        { class: "set-card" },
        toggle("Actividades nuevas", "También si cambia la fecha límite", settings.notify.activities, (v) => save({ notify: { activities: v } })),
        toggle("Contenido nuevo", "Lecturas y archivos del docente", settings.notify.content, (v) => save({ notify: { content: v } })),
        toggle("Calificaciones", null, settings.notify.grades, (v) => save({ notify: { grades: v } })),
        toggle("Mensajes, foros y exámenes", null, settings.notify.inbox, (v) => save({ notify: { inbox: v } })),
      ),
      groupTitle("General"),
      h(
        "div",
        { class: "set-card" },
        h(
          "label",
          { class: "setting" },
          h("span", { class: "t" }, "Revisar Eminus cada"),
          h(
            "select",
            { onchange: (e) => save({ syncMinutes: Number(e.target.value) }) },
            [10, 15, 30, 60].map((m) => h("option", { value: m, selected: settings.syncMinutes === m || null }, m === 60 ? "1 hora" : `${m} min`)),
          ),
        ),
        h(
          "label",
          { class: "setting" },
          h("span", { class: "t" }, "Tema"),
          h(
            "select",
            { onchange: (e) => save({ theme: e.target.value }) },
            [["auto", "Como el sistema"], ["light", "Claro"], ["dark", "Oscuro"]].map(([v, l]) => h("option", { value: v, selected: settings.theme === v || null }, l)),
          ),
        ),
        toggle("Número en el ícono", "Novedades sin leer o lo que vence en 24 h", settings.badge, (v) => save({ badge: v })),
        toggle("Botón flotante en Eminus", "La siguiente entrega y tus avisos sobre la página", settings.floating, (v) => save({ floating: v })),
      ),
      h("p", { class: "foot-note" }, "Proyecto no oficial, sin relación con la Universidad Veracruzana. Tus datos solo viajan entre este navegador y eminus.uv.mx."),
    );
  };
  draw();
  return makeView("Inicio", body);
}

// ---------- Acceso ----------

function renderLogin() {
  const error = h("p", { class: "error", hidden: true });
  const user = h("input", { id: "user", type: "text", autocomplete: "username", autocapitalize: "off", spellcheck: "false", placeholder: "zS12345678", required: true });
  const pass = h("input", { id: "pass", type: "password", autocomplete: "current-password", required: true });
  const remember = h("input", { type: "checkbox", checked: true });
  const submit = h("button", { class: "btn", type: "submit", style: { width: "100%" } }, "Entrar");
  const form = h(
    "form",
    {
      onsubmit: async (e) => {
        e.preventDefault();
        submit.disabled = true;
        submit.textContent = "Entrando…";
        error.hidden = true;
        const res = await send({ type: "login", username: user.value, password: pass.value, remember: remember.checked });
        if (!res?.ok) {
          error.textContent = res?.message || "No se pudo entrar.";
          error.hidden = false;
          submit.disabled = false;
          submit.textContent = "Entrar";
        }
      },
    },
    h("div", { class: "field" }, h("label", { for: "user" }, "Usuario"), user),
    h("div", { class: "field" }, h("label", { for: "pass" }, "Contraseña"), pass),
    h("label", { class: "check" }, remember, h("span", {}, "Mantener sesión", h("small", {}, "Guarda tus datos cifrados en este navegador para avisarte aunque no abras Eminus."))),
    error,
    submit,
  );
  const expired = S.status?.state === "signedOut" && S.status?.at;
  return h(
    "div",
    { class: "login" },
    h(
      "div",
      { class: "hero" },
      h("img", { src: "../../icons/icon128.png", alt: "" }),
      h("h1", {}, expired ? "Tu sesión venció" : "Conecta tu Eminus"),
      h("p", {}, expired ? "Abre Eminus o entra aquí para seguir recibiendo avisos." : "Inicia sesión en Eminus como siempre y la extensión se conecta sola."),
      h("button", { class: "btn dark", style: { width: "100%" }, onclick: () => openWeb(WEB) }, "Abrir Eminus", icon("arrow")),
    ),
    h("section", { class: "card", style: { "margin-top": "10px" } }, h("h2", {}, "O entra aquí"), h("p", {}, "Con tu usuario y contraseña de la UV."), form),
  );
}

// ---------- Relojes en vivo ----------

function tickClocks() {
  const now = Date.now();
  for (const el of root.querySelectorAll("[data-deadline]")) {
    const deadline = Number(el.dataset.deadline);
    const fmt = el.dataset.fmt;
    if (fmt === "value") {
      el.textContent = countdown(deadline, now);
      el.className = `value is-${urgency(deadline, now)}`;
    } else if (fmt === "big") {
      const { d, h: hh, m, s } = clock(deadline, now);
      const parts = d ? [[d, "d"], [hh, "h"], [m, "min"]] : hh ? [[hh, "h"], [m, "min"], [s, "s"]] : [[m, "min"], [s, "s"]];
      el.replaceChildren(
        ...parts.flatMap(([v, u], i) => [h("b", { class: u === "s" ? "sec" : null }, i ? String(v).padStart(2, "0") : String(v)), h("i", {}, u)]),
      );
      el.setAttribute("aria-label", deadline > now ? `Faltan ${countdown(deadline, now)}` : "Vencida");
    } else if (fmt === "bar" || fmt === "pct") {
      const start = Number(el.dataset.start);
      const pct = Math.min(100, Math.max(0, ((now - start) / (deadline - start)) * 100));
      if (fmt === "bar") el.style.width = pct.toFixed(1) + "%";
      else el.textContent = `${Math.floor(pct)} % del plazo`;
    }
  }
}

// ---------- Arranque ----------

async function load() {
  S = await chrome.storage.local.get(KEYS);
  settings = await getSettings();
}

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local") return;
  const hadSession = !!S.session;
  await load();
  if (!S.session) stack = [];
  if (hadSession !== !!S.session) cache.clear();
  const top = stack[stack.length - 1];
  // Las vistas de detalle no se reconstruyen, para no perder lo cargado.
  if (top?.redraw && (changes.data || changes.feed)) top.redraw();
  if (!top || changes.session) render();
});

async function start() {
  await load();
  render();
  setInterval(tickClocks, 1000);
  setInterval(() => !stack.length && !document.activeElement?.matches?.("input") && render(), 60_000);

  if (S.session && (!S.data?.syncedAt || Date.now() - S.data.syncedAt > 5 * 60_000) && !S.syncing) refresh();

  // Enlaces desde los avisos: ?view=activity&c=…&a=…
  const view = params.get("view");
  const c = params.get("c");
  if (view === "activity" && c && params.get("a")) openActivity(c, params.get("a"));
  else if (view === "element" && c && params.get("e")) openElement(c, params.get("e"));
  else if (view === "course" && c) openCourse(c, params.get("s") || "activities");
  else if (view === "settings") push(settingsView());
  else if (view === "feed" || view === "courses" || view === "content") {
    tab = view;
    render();
  }
}

start();
