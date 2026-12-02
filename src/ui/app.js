import { EMINUS_ORIGIN } from "../lib/links.js";
import { addRipples, setMotionTokens } from "../lib/motion.js";
import { identifier } from "../lib/util.js";
import { activityView, renderAgenda } from "./agenda.js";
import { tickClocks } from "./clocks.js";
import { elementView, renderContent } from "./content.js";
import { installShapes } from "./course-badge.js";
import { courseView, renderCourses } from "./courses.js";
import { dashboardPanelId, footBar, header, hero, tiles } from "./dashboard.js";
import { replaceSnapshot, snapshot } from "./data.js";
import { h, toast } from "./dom.js";
import { renderFeed } from "./feed.js";
import { renderLogin } from "./login.js";
import { mode, params, send } from "./runtime.js";
import { createSearch } from "./search.js";
import { applyTheme, settingsView } from "./settings.js";
import { moveView } from "./view-motion.js";

document.body.classList.add(mode === "popup" ? "popup" : mode === "tab" ? "wide" : mode);
installShapes();

const root = document.getElementById("app");
setMotionTokens(document.documentElement);
addRipples(root, "button:is(.hero, .tile, .row, .ibtn, .btn), .seg button, :is(.unit, .subject, .unit-in) > summary");
const keys = ["session", "data", "feed", "status", "syncing", "settings"];
const search = createSearch(render);
const updateClocks = () => tickClocks(root);
let tab = "agenda";
let stack = [];
let windowId = null;

chrome.windows?.getCurrent?.().then((w) => (windowId = w.id)).catch(() => {});

function render() {
  applyTheme();
  const scroll = root.querySelector(".view")?.scrollTop || 0;
  const focusId = document.activeElement?.id;
  root.replaceChildren();

  if (!snapshot.session) {
    root.append(renderLogin());
    return;
  }
  const top = stack[stack.length - 1];
  if (top) {
    root.append(top.el);
    if (top.dock) root.append(top.dock);
    updateClocks();
    return;
  }

  const view = h("main", { class: "view" }, header({ refresh, openPanel, openSettings, closeEmbed }), h("div", { class: "top-grid" }, hero(openActivity), tiles(tab, selectTab)), tabContent());
  root.append(view, footBar());
  view.scrollTop = scroll;
  if (focusId) {
    const el = document.getElementById(focusId);
    el?.focus();
    el?.setSelectionRange?.(el.value.length, el.value.length);
  }
  updateClocks();
}

function tabContent() {
  const body = h("div", { class: "tab-content", id: dashboardPanelId, role: "tabpanel", "aria-labelledby": `tab-${tab}` });
  if (!snapshot.data) body.append(h("div", { class: "skel block" }), h("div", { class: "skel block" }), h("div", { class: "skel block" }));
  else if (tab === "agenda") body.append(...renderAgenda({ search, openActivity, render }));
  else if (tab === "feed") body.append(...renderFeed({ openActivity, openElement }));
  else if (tab === "content") body.append(...renderContent({ search, openElement }));
  else body.append(...renderCourses({ search, openCourse }));
  return body;
}

function selectTab(id) {
  const pane = document.getElementById(dashboardPanelId);
  const ids = [...root.querySelectorAll(".tile")].map((tile) => tile.id);
  const direction = ids.indexOf(`tab-${id}`) > ids.indexOf(`tab-${tab}`) ? "tab-next" : "tab-back";
  moveView(tab === id ? null : direction, pane, () => {
    const current = document.getElementById(dashboardPanelId);
    if (!current) return;
    tab = id;
    search.clear();
    for (const tile of root.querySelectorAll(".tile")) tile.setAttribute("aria-selected", String(tile.id === `tab-${id}`));
    const next = tabContent();
    current.replaceWith(next);
    document.getElementById(`tab-${id}`).focus({ preventScroll: true });
    updateClocks();
    return next;
  });
}

function focusHeading(view) {
  const heading = view?.querySelector("h1");
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

function push(buildView, opener) {
  const parent = stack.at(-1);
  const account = snapshot.session?.account;
  moveView("open", opener, () => {
    if (!snapshot.session || snapshot.session.account !== account || stack.at(-1) !== parent) return;
    const scroll = root.querySelector(".view")?.scrollTop || 0;
    const view = buildView();
    stack.push({ ...view, returnKey: opener?.dataset.navKey, scroll });
    render();
    focusHeading(view.el);
    return view.el;
  });
}

function pop() {
  const detail = stack.at(-1);
  if (!detail) return;
  moveView("back", detail.returnKey && detail.el, () => {
    if (stack.at(-1) !== detail) return;
    stack.pop();
    render();
    const view = root.querySelector(".view");
    if (!view) return;
    view.scrollTop = detail.scroll;
    const key = detail.returnKey;
    const target = key && view.querySelector(`[data-nav-key="${CSS.escape(key)}"]`);
    if (target) target.focus({ preventScroll: true });
    else focusHeading(view);
    return target;
  });
}

function openActivity(courseId, activityId, opener) {
  push(() => activityView(courseId, activityId, pop), opener);
}

function openElement(courseId, elementId, unitId, opener) {
  push(() => elementView(courseId, elementId, unitId, pop), opener);
}

function openCourse(courseId, section = "activities", opener) {
  push(() => courseView(courseId, section, { goBack: pop, openActivity, openElement }), opener);
}

function openSettings(opener) {
  push(() => settingsView({
    goBack: pop,
    logout: async () => {
      stack = [];
      await send({ type: "logout" });
    },
  }), opener);
}

async function refresh() {
  if (snapshot.syncing) return;
  snapshot.syncing = true;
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

function closeEmbed() {
  window.parent.postMessage({ emx: "close" }, EMINUS_ORIGIN);
}

async function load() {
  const next = await chrome.storage.local.get(keys);
  if (replaceSnapshot(next)) stack = [];
}

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local" || !keys.some((key) => key in changes)) return;
  await load();
  if (changes.settings) applyTheme();
  const top = stack[stack.length - 1];
  // Las vistas de detalle no se reconstruyen, para no perder lo cargado.
  if (top?.redraw && (changes.data || changes.feed)) top.redraw();
  if (!top || changes.session) render();
});

async function start() {
  await load();
  render();
  setInterval(updateClocks, 1000);
  setInterval(() => !stack.length && !document.activeElement?.matches?.("input") && render(), 60_000);

  if (snapshot.session && (!snapshot.data?.syncedAt || Date.now() - snapshot.data.syncedAt > 5 * 60_000) && !snapshot.syncing) refresh();

  // Enlaces desde los avisos: ?view=activity&c=…&a=…
  if (mode === "embed") return;
  const view = params.get("view");
  const c = identifier(params.get("c"));
  const a = identifier(params.get("a"));
  const e = identifier(params.get("e"));
  if (view === "activity" && c && a) openActivity(c, a);
  else if (view === "element" && c && e) openElement(c, e);
  else if (view === "course" && c) openCourse(c, params.get("s") || "activities");
  else if (view === "settings") openSettings();
  else if (view === "feed" || view === "courses" || view === "content") {
    tab = view;
    render();
  }
}

start();
