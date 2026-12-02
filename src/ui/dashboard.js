import { ago, DAY, dueLabel, greeting, urgency } from "../lib/format.js";
import { activityRef, countLabel, unread, upcoming } from "../lib/model.js";
import { bigCountdown, meter } from "./clocks.js";
import { plural } from "./components.js";
import { activities, course, feed, pending, settings, snapshot } from "./data.js";
import { h, icon, sr } from "./dom.js";
import { mode, openWeb } from "./runtime.js";

export const dashboardPanelId = "dashboard-panel";
const TAB_ORDER = ["agenda", "feed", "courses", "content"];

export function header({ refresh, openPanel, openSettings, closeEmbed }) {
  const name = settings.nickname || firstName();
  const refreshLabel = snapshot.syncing ? "Actualizando…" : "Actualizar ahora";
  return h(
    "header",
    { class: "head" },
    h(
      "div",
      { class: "hello" },
      h("small", {}, new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long" }).format(new Date())),
      h("h1", { class: name.length > 10 ? "long" : null, title: name ? `Hola, ${name}` : null }, name ? `Hola, ${name}` : greeting()),
    ),
    h("button", {
      class: `ibtn ${snapshot.syncing ? "spin" : ""}`,
      title: refreshLabel,
      "aria-label": refreshLabel,
      "aria-busy": snapshot.syncing ? "true" : null,
      "aria-disabled": snapshot.syncing ? "true" : null,
      "data-focus-key": "header:refresh",
      onclick: refresh,
      svg: "refresh",
    }),
    mode === "popup" && chrome.sidePanel
      ? h("button", { class: "ibtn", title: "Abrir en el panel lateral", "aria-label": "Abrir en el panel lateral", "data-focus-key": "header:panel", onclick: openPanel, svg: "panel" })
      : null,
    h("button", { class: "ibtn", title: "Ajustes", "aria-label": "Ajustes", "data-nav-key": "settings", "data-focus-key": "header:settings", onclick: (e) => openSettings(e.currentTarget), svg: "gear" }),
    mode === "embed" ? h("button", { class: "ibtn", title: "Cerrar", "aria-label": "Cerrar", "data-focus-key": "header:close", onclick: closeEmbed, svg: "close" }) : null,
  );
}

export const firstName = () => snapshot.data?.profile?.firstName?.split(" ")[0] || "";

export function hero(openActivity) {
  const now = Date.now();
  const list = pending(now);
  const future = upcoming(activities(), now);
  const next = future[0];
  const week = future.filter((a) => a.deadline - now < 7 * DAY).length;
  const late = list.filter((a) => a.deadline && a.deadline <= now).length;
  if (!snapshot.data) return h("div", { class: "hero", "aria-busy": "true" }, h("div", { class: "hero-top" }, "Cargando tus entregas…"), h("div", { class: "big text", "aria-hidden": "true" }, h("b", {}, "—")));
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
    { class: `hero is-${u}`, onclick: (e) => openActivity(next.courseId, next.id, e.currentTarget), "data-nav-key": `hero:${activityRef(next.courseId, next.id)}` },
    h("div", { class: "hero-top" }, h("span", {}, "Siguiente entrega", sr(". ")), h("span", { class: "go", svg: "arrow", "aria-hidden": "true" })),
    bigCountdown(next.deadline, { timer: false }),
    h("div", { class: "hero-title", title: next.title }, sr(". "), next.title),
    h("div", { class: "hero-sub" }, sr(". "), `${dueLabel(next.deadline)} · ${c?.title || "Curso"}`),
    start ? meter(start, next.deadline) : null,
    start || foot ? h("div", { class: "hero-foot" }, h("span", {}, foot ? [sr(". "), foot, start ? sr(". ") : null] : start ? sr(". ") : ""), start ? h("span", { "data-start": start, "data-deadline": next.deadline, "data-fmt": "pct" }) : null) : null,
  );
}

export function tiles(tab, onTab) {
  const due = upcoming(activities()).length;
  const fresh = unread(feed());
  const onKeyDown = (event) => {
    const idx = TAB_ORDER.indexOf(event.currentTarget.dataset.tab);
    if (idx < 0) return;
    let next = -1;
    if (event.key === "ArrowRight") next = (idx + 1) % TAB_ORDER.length;
    else if (event.key === "ArrowLeft") next = (idx - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = TAB_ORDER.length - 1;
    if (next < 0) return;
    event.preventDefault();
    onTab(TAB_ORDER[next]);
  };
  const t = (id, label, iconName, n, hot, countDesc) =>
    h(
      "button",
      {
        class: "tile",
        id: `tab-${id}`,
        role: "tab",
        tabindex: tab === id ? "0" : "-1",
        "data-tab": id,
        "aria-controls": dashboardPanelId,
        "aria-selected": String(tab === id),
        onclick: () => onTab(id),
        onkeydown: onKeyDown,
      },
      icon(iconName),
      label,
      n ? [h("span", { class: `count ${hot ? "hot" : ""} ${n < 100 ? "sh-4" : ""}`, "aria-hidden": "true" }, countLabel(n)), sr(`, ${countDesc(n)}`)] : null,
    );
  const freshContent = fresh.filter((e) => e.kind === "content").length;
  return h(
    "div",
    { class: "tiles", role: "tablist", "aria-label": "Secciones" },
    t("agenda", "Agenda", "agenda", due, false, (n) => plural(n, "pendiente", "pendientes")),
    t("feed", "Novedades", "bell", fresh.length, true, (n) => plural(n, "sin leer", "sin leer")),
    t("courses", "Cursos", "course", 0),
    t("content", "Contenido", "folder", freshContent, true, (n) => plural(n, "sin leer", "sin leer")),
  );
}

export function footBar() {
  const status = snapshot.status || {};
  let led = "";
  let text = "Conectando…";
  if (snapshot.syncing) {
    led = "busy";
    text = "Actualizando…";
  } else if (status.state === "error") {
    led = "warn";
    text = status.kind === "network" ? "Sin conexión con Eminus" : status.message || "No se pudo actualizar";
  } else if (snapshot.data?.syncedAt) text = `Actualizado ${ago(snapshot.data.syncedAt)}`;
  return h(
    "footer",
    { class: "foot" },
    h("div", { class: "state" }, h("span", { class: `led ${led}`, "aria-hidden": "true" }), h("span", { title: text }, text)),
    h("button", { "data-focus-key": "foot:open-web", onclick: () => openWeb() }, "Abrir Eminus", h("span", { "aria-hidden": "true" }, " ↗"), sr(" (se abre en una pestaña nueva)")),
  );
}
