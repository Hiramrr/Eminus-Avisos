import { h, sr } from "./dom.js";
import { openInEminus, send } from "./runtime.js";

export function emptyState(iconName, title, text) {
  return h("div", { class: "empty" }, h("span", { class: "blob sh-0", svg: iconName, "aria-hidden": "true" }), h("h2", {}, title), text ? h("p", {}, text) : null);
}

export function row({ badge, title, sub, meta, value, onclick, cls = "", tag, prefix, label, navKey }) {
  return h(
    "button",
    { class: `row ${cls}`, onclick, "aria-label": label || null, "data-nav-key": navKey },
    badge,
    h(
      "span",
      { class: "row-main" },
      h("span", { class: "row-title", title }, prefix || null, tag ? [h("span", { class: "tag" }, tag), sr(": ")] : null, title),
      sub ? h("span", { class: `row-sub ${meta ? "one" : ""}` }, sub) : null,
      meta ? h("span", { class: "row-sub" }, meta) : null,
    ),
    value,
  );
}

export function groupTitle(text, n, cls = "", action = null, level = 2) {
  return h("div", { class: `group ${cls}` }, h(`h${level}`, {}, text, n != null ? [sr(", "), h("span", { class: "n" }, n)] : null), action);
}

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function elementBadge() {
  return h("span", { class: "badge doc", svg: "doc", "aria-hidden": "true" });
}

function detailBar(crumb, action, goBack) {
  return h("header", { class: "d-bar" }, h("button", { class: "ibtn", "aria-label": "Volver", title: "Volver", onclick: goBack, svg: "back" }), h("div", { class: "crumb", title: crumb || null }, crumb || ""), action || null);
}

export function makeView(crumb, body, { dock, action, goBack, title }) {
  return { el: h("main", { class: "view" }, h("div", { class: "narrow" }, detailBar(crumb, action, goBack), body)), dock, title };
}

export function skeleton(label = "Cargando…") {
  return h("div", {}, sr(label), h("div", { class: "skel w80", "aria-hidden": "true" }), h("div", { class: "skel", "aria-hidden": "true" }), h("div", { class: "skel w50", "aria-hidden": "true" }));
}

export function errorBox(error, retry) {
  if (error?.kind === "signedOut") {
    return h("div", { class: "notice", role: "alert" }, h("span", {}, "Tu sesión de Eminus venció."), h("button", { onclick: () => send({ type: "expire" }) }, "Volver a entrar"));
  }
  return h("div", { class: "notice", role: "alert" }, h("span", {}, error?.message || "No se pudo cargar."), retry ? h("button", { onclick: retry }, "Reintentar") : null);
}

export const eminusButton = (target, label) => h("button", { class: "ibtn", title: label, "aria-label": `${label} (se abre en una pestaña nueva)`, svg: "arrow", onclick: () => openInEminus(target) });

export function chip(text, cls = "", style) {
  return h("span", { class: `chip ${cls}`, style }, cls === "course" ? h("span", { class: "dot", "aria-hidden": "true" }) : null, h("span", {}, text));
}
