import { EMINUS_ORIGIN } from "../lib/links.js";
import { activityView, renderAgenda } from "./agenda.js";
import { tickClocks } from "./clocks.js";
import { elementView, renderContent } from "./content.js";
import { installShapes } from "./course-badge.js";
import { courseView, renderCourses } from "./courses.js";
import { footBar, header, hero, tiles } from "./dashboard.js";
import { replaceSnapshot, snapshot } from "./data.js";
import { h, toast } from "./dom.js";
import { renderFeed } from "./feed.js";
import { renderLogin } from "./login.js";
import { mode, params, send } from "./runtime.js";
import { createSearch } from "./search.js";
import { applyTheme, settingsView } from "./settings.js";

document.body.classList.add(mode === "popup" ? "popup" : mode === "tab" ? "wide" : mode);
installShapes();

const root = document.getElementById("app");
const keys = ["session", "data", "feed", "status", "syncing", "settings"];
const search = createSearch(render);
const updateClocks = () => tickClocks(root);
let tab = "agenda";
let animateNext = true;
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

  const view = h("main", { class: `view ${animateNext ? "enter" : ""}` }, header({ refresh, openPanel, openSettings, closeEmbed }), h("div", { class: "top-grid" }, hero(openActivity), tiles(tab, selectTab)));
  animateNext = false;
  if (!snapshot.data) view.append(h("div", { class: "skel block" }), h("div", { class: "skel block" }), h("div", { class: "skel block" }));
  else if (tab === "agenda") view.append(...renderAgenda({ search, openActivity, render }));
  else if (tab === "feed") view.append(...renderFeed({ openActivity, openElement }));
  else if (tab === "content") view.append(...renderContent({ search, openElement }));
  else view.append(...renderCourses({ search, openCourse }));
  root.append(view, footBar());
  view.scrollTop = scroll;
  if (focusId) {
    const el = document.getElementById(focusId);
    el?.focus();
    el?.setSelectionRange?.(el.value.length, el.value.length);
  }
  updateClocks();
}

function selectTab(id) {
  if (tab !== id) animateNext = true;
  tab = id;
  search.clear();
  render();
}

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

function openActivity(courseId, activityId) {
  push(activityView(courseId, activityId, pop));
}

function openElement(courseId, elementId, unitId) {
  push(elementView(courseId, elementId, unitId, pop));
}

function openCourse(courseId, section = "activities") {
  push(courseView(courseId, section, { goBack: pop, openActivity, openElement }));
}

function openSettings() {
  push(settingsView({
    goBack: pop,
    logout: async () => {
      stack = [];
      await send({ type: "logout" });
    },
  }));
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
  const view = params.get("view");
  const c = params.get("c");
  if (view === "activity" && c && params.get("a")) openActivity(c, params.get("a"));
  else if (view === "element" && c && params.get("e")) openElement(c, params.get("e"));
  else if (view === "course" && c) openCourse(c, params.get("s") || "activities");
  else if (view === "settings") openSettings();
  else if (view === "feed" || view === "courses" || view === "content") {
    tab = view;
    render();
  }
}

start();
