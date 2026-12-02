import { ago, DAY, dueLabel, greeting, urgency } from "../lib/format.js";
import { activityRef, countLabel, unread, upcoming } from "../lib/model.js";
import { bigCountdown, meter } from "./clocks.js";
import { plural } from "./components.js";
import { activities, course, feed, pending, settings, snapshot } from "./data.js";
import { h, icon } from "./dom.js";
import { mode, openWeb } from "./runtime.js";

export const dashboardPanelId = "dashboard-panel";

export function header({ refresh, openPanel, openSettings, closeEmbed }) {
  const name = settings.nickname || firstName();
  return h(
    "header",
    { class: "head" },
    h(
      "div",
      { class: "hello" },
      h("small", {}, new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long" }).format(new Date())),
      h("h1", { class: name.length > 10 ? "long" : null, title: name ? `Hola, ${name}` : null }, name ? `Hola, ${name}` : greeting()),
    ),
    h("button", { class: `ibtn ${snapshot.syncing ? "spin" : ""}`, title: "Actualizar ahora", "aria-label": "Actualizar ahora", onclick: refresh, svg: "refresh" }),
    mode === "popup" && chrome.sidePanel
      ? h("button", { class: "ibtn", title: "Abrir en el panel lateral", "aria-label": "Abrir en el panel lateral", onclick: openPanel, svg: "panel" })
      : null,
    h("button", { class: "ibtn", title: "Ajustes", "aria-label": "Ajustes", "data-nav-key": "settings", onclick: (e) => openSettings(e.currentTarget), svg: "gear" }),
    mode === "embed" ? h("button", { class: "ibtn", title: "Cerrar", "aria-label": "Cerrar", onclick: closeEmbed, svg: "close" }) : null,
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
  if (!snapshot.data) return h("div", { class: "hero" }, h("div", { class: "hero-top" }, "Cargando tus entregas…"), h("div", { class: "big text" }, h("b", {}, "—")));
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
    { class: `hero is-${u}`, onclick: (e) => openActivity(next.courseId, next.id, e.currentTarget), "aria-label": `Siguiente entrega: ${next.title}`, "data-nav-key": `hero:${activityRef(next.courseId, next.id)}` },
    h("div", { class: "hero-top" }, h("span", {}, "Siguiente entrega"), h("span", { class: "go", svg: "arrow" })),
    bigCountdown(next.deadline),
    h("div", { class: "hero-title", title: next.title }, next.title),
    h("div", { class: "hero-sub" }, `${dueLabel(next.deadline)} · ${c?.title || "Curso"}`),
    start ? meter(start, next.deadline) : null,
    start || foot ? h("div", { class: "hero-foot" }, h("span", {}, foot), start ? h("span", { "data-start": start, "data-deadline": next.deadline, "data-fmt": "pct" }) : null) : null,
  );
}

export function tiles(tab, onTab) {
  const due = upcoming(activities()).length;
  const fresh = unread(feed());
  const t = (id, label, iconName, n, hot) =>
    h(
      "button",
      {
        class: "tile",
        id: `tab-${id}`,
        role: "tab",
        "aria-controls": dashboardPanelId,
        "aria-selected": String(tab === id),
        onclick: () => onTab(id),
      },
      icon(iconName),
      label,
      n ? h("span", { class: `count ${hot ? "hot" : ""} ${n < 100 ? "sh-4" : ""}` }, countLabel(n)) : null,
    );
  const freshContent = fresh.filter((e) => e.kind === "content").length;
  return h(
    "nav",
    { class: "tiles", role: "tablist" },
    t("agenda", "Agenda", "agenda", due),
    t("feed", "Novedades", "bell", fresh.length, true),
    t("courses", "Cursos", "course", 0),
    t("content", "Contenido", "folder", freshContent, true),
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
    h("div", { class: "state" }, h("span", { class: `led ${led}` }), h("span", { title: text }, text)),
    h("button", { onclick: () => openWeb() }, "Abrir Eminus ↗"),
  );
}
