import { ago, countdown, DAY, grade, startOfDay, urgency } from "../lib/format.js";
import { eventTarget, unread } from "../lib/model.js";
import { emptyState, groupTitle, row } from "./components.js";
import { activities, feed } from "./data.js";
import { h, icon, sr } from "./dom.js";
import { openWeb, send } from "./runtime.js";

const KIND = {
  activity: ["Actividad nueva", "task", 1],
  content: ["Contenido nuevo", "doc", 3],
  grade: ["Calificación", "star", 4],
  extension: ["Nueva fecha límite", "clock", 0],
  inbox: ["Eminus", "mail", 2],
};

export function renderFeed({ openActivity, openElement }) {
  const items = feed();
  if (!items.length) return [h("div", { style: { height: "10px" } }), emptyState("bell", "Sin novedades", "Aquí aparecerán actividades y contenido nuevos, calificaciones y mensajes.")];
  const unreadCount = unread(items).length;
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
      const action = last === null && unreadCount ? h("button", { class: "text-btn", "data-focus-key": "feed:mark-read", onclick: () => send({ type: "markRead" }) }, "Marcar como leído") : null;
      out.push(groupTitle(b, null, "", action));
      list = h("div", { class: "list" });
      out.push(list);
      last = b;
    }
    list.append(feedRow(e, openActivity, openElement));
  }
  return out;
}

function feedRow(e, openActivity, openElement) {
  const [label, iconName, shape] = KIND[e.kind] || KIND.inbox;
  const where = [e.course, e.kind === "content" ? e.unit : null].filter(Boolean).join(" · ");
  const what = `${label} · ${ago(e.at)}`;
  let value = null;
  if (e.kind === "grade") {
    value = h(
      "span",
      { class: "value done" },
      h("span", { "aria-hidden": "true" }, grade(e.grade) + (e.maxGrade ? `/${grade(e.maxGrade)}` : "")),
      sr(`Calificación: ${grade(e.grade)}${e.maxGrade ? ` de ${grade(e.maxGrade)}` : ""}`),
    );
  } else if ((e.kind === "activity" || e.kind === "extension") && e.deadline > Date.now()) {
    const a = activities().find((x) => x.key === e.ref);
    if (!a?.submitted) value = h("span", { class: `value is-${urgency(e.deadline)}`, "data-deadline": e.deadline, "data-fmt": "value" }, countdown(e.deadline));
  } else if (e.kind === "inbox") value = [icon("arrow", "chev"), sr(" (se abre en una pestaña nueva)")];

  return row({
    badge: h("span", { class: `badge k-${e.kind} sh-${shape}`, svg: iconName, "aria-hidden": "true" }),
    title: e.title,
    sub: where || what,
    meta: where ? what : null,
    value,
    cls: e.read ? "read" : "unread",
    prefix: e.read ? null : sr("Sin leer. "),
    navKey: `feed:${e.id}`,
    onclick: ({ currentTarget }) => {
      if (e.kind === "content") openElement(e.courseId, e.elementId, e.unitId, currentTarget);
      else {
        if (!e.read && !eventTarget(e)) send({ type: "markRead", ids: [e.id] });
        if (e.kind === "inbox") openWeb();
        else openActivity(e.courseId, e.activityId, currentTarget);
      }
    },
  });
}
