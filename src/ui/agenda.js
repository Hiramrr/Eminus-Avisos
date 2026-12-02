import { countdown, dueGroup, dueLabel, grade, GROUP_ORDER, longDate, shortDate, urgency } from "../lib/format.js";
import { activityRef } from "../lib/model.js";
import { bigCountdown, meter } from "./clocks.js";
import { chip, eminusButton, emptyState, errorBox, groupTitle, makeView, row, skeleton } from "./components.js";
import { courseBadge, courseLook } from "./course-badge.js";
import { activities, cached, course, detailCache, markTargetRead, pending, snapshot, unreadRefs } from "./data.js";
import { h, icon, sr } from "./dom.js";
import { filesList } from "./files.js";
import { plain, renderRich } from "./richtext.js";
import { api, openInEminus } from "./runtime.js";

let agendaFilter = "todo";

export function renderAgenda({ search, openActivity, render }) {
  const { query } = search;
  const now = Date.now();
  const out = [];
  if (snapshot.status?.state === "error" && snapshot.status.kind === "network") {
    out.push(h("div", { class: "notice", role: "status", style: { "margin-top": "10px" } }, h("span", {}, "No se pudo conectar con Eminus. Ves lo último que se guardó.")));
  }
  out.push(
    h(
      "div",
      { class: "tools" },
      search.box("Buscar"),
      h(
        "div",
        { class: "seg", role: "group", "aria-label": "Filtrar actividades" },
        h("button", { "aria-pressed": String(agendaFilter === "todo"), "data-focus-key": "agenda:todo", onclick: () => ((agendaFilter = "todo"), render()) }, "Pendientes"),
        h("button", { "aria-pressed": String(agendaFilter === "done"), "data-focus-key": "agenda:done", onclick: () => ((agendaFilter = "done"), render()) }, "Entregadas"),
      ),
    ),
  );

  if (agendaFilter === "done") {
    const done = activities()
      .filter((a) => a.submitted && search.matches(a.title, course(a.courseId)?.title))
      .sort((a, b) => (b.submittedAt || b.deadline || 0) - (a.submittedAt || a.deadline || 0));
    search.announce(done.length, "entrega encontrada", "entregas encontradas");
    if (!done.length) out.push(emptyState(query ? "lens" : "check", query ? "Sin resultados" : "Aún no hay entregas", query ? `Nada coincide con «${query}».` : null));
    else {
      const fresh = unreadRefs("activity");
      out.push(groupTitle("Entregadas", done.length), h("div", { class: "list" }, done.slice(0, 100).map((a) => activityRow(a, fresh, openActivity))));
    }
    return out;
  }

  const list = pending(now).filter((a) => search.matches(a.title, course(a.courseId)?.title));
  search.announce(list.length, "actividad encontrada", "actividades encontradas");
  if (!list.length) {
    out.push(query ? emptyState("lens", "Sin resultados", `Nada coincide con «${query}».`) : emptyState("check", "Nada pendiente", "Cuando haya entregas aparecerán aquí."));
    return out;
  }
  const groups = new Map(GROUP_ORDER.map((name) => [name, []]));
  for (const a of list) groups.get(dueGroup(a.deadline, now)).push(a);
  const fresh = unreadRefs("activity");
  for (const [name, items] of groups) {
    if (!items.length) continue;
    const deadline = items[0].deadline;
    const late = deadline && deadline <= now;
    if (deadline) items.sort(late ? (a, b) => b.deadline - a.deadline : (a, b) => a.deadline - b.deadline);
    out.push(groupTitle(name, items.length, late ? "late" : ""), h("div", { class: "list" }, items.map((a) => activityRow(a, fresh, openActivity))));
  }
  return out;
}

export function activityRow(a, fresh, openActivity) {
  const c = course(a.courseId);
  const isNew = fresh.has(a.key);
  let when = "";
  if (a.submitted) when = a.submittedAt ? `entregada ${shortDate(a.submittedAt)}` : "entregada";
  else if (a.deadline && a.deadline <= Date.now()) when = `venció ${dueLabel(a.deadline)}`;
  else if (a.deadline) when = dueLabel(a.deadline);

  let value;
  if (a.submitted) {
    value = a.grade != null
      ? h("span", { class: "value done" }, h("span", { "aria-hidden": "true" }, grade(a.grade) + (a.maxGrade ? `/${grade(a.maxGrade)}` : "")), sr(`Calificación: ${grade(a.grade)}${a.maxGrade ? ` de ${grade(a.maxGrade)}` : ""}`))
      : h("span", { class: "value dim" }, "En revisión");
  } else if (a.deadline) {
    value = h("span", { class: `value is-${urgency(a.deadline)}`, "data-deadline": a.deadline, "data-fmt": "value" }, countdown(a.deadline));
  } else value = h("span", { class: "value dim" }, h("span", { "aria-hidden": "true" }, "—"), sr("Sin fecha límite"));

  return row({
    badge: courseBadge(a.courseId),
    title: a.title,
    sub: c?.title,
    meta: when || null,
    value,
    tag: isNew ? "Nuevo" : null,
    navKey: `activity:${activityRef(a.courseId, a.id)}`,
    onclick: (e) => openActivity(a.courseId, a.id, e.currentTarget),
  });
}

export function activityView(courseId, activityId, goBack) {
  const a = activities().find((x) => x.courseId === courseId && x.id === activityId);
  const c = course(courseId);
  const key = activityRef(courseId, activityId);
  const { details } = detailCache;
  markTargetRead(key, "activity");
  const now = Date.now();

  const chips = h("div", { class: "chips" });
  if (a?.submitted) chips.append(chip(a.grade != null ? `Calificada: ${grade(a.grade)}${a.maxGrade ? ` de ${grade(a.maxGrade)}` : ""}` : "Entregada", "ok"));
  else if (a?.deadline && a.deadline <= now) chips.append(chip("Vencida sin entregar", "late"));
  else chips.append(chip("Por entregar", "todo"));
  chips.append(chip(c?.title || "Curso", "course", { "--c": courseLook(courseId).color }));
  if (a?.maxGrade && !a.submitted) chips.append(chip(`Vale ${grade(a.maxGrade)} pts`));
  if (a?.extended) chips.append(chip("Con prórroga"));

  const body = h("div", {}, h("h1", { class: "d-title" }, a?.title || "Actividad"), chips);
  if (a?.deadline) body.append(deadlineCard(a, now));
  const instructions = h("section", { class: "card", "aria-busy": "true" }, h("h2", {}, "Instrucciones"), skeleton("Cargando instrucciones…"));
  const extra = h("div", {});
  body.append(instructions, extra);

  const dock = h(
    "div",
    { class: "dock", role: "region", "aria-label": "Acciones" },
    h("button", { class: "btn primary", onclick: () => openInEminus({ courseId, activityId }) }, a?.submitted ? "Ver en Eminus" : "Entregar en Eminus", icon("arrow"), sr(" (se abre en una pestaña nueva)")),
  );
  const view = makeView(c?.title || "Actividad", body, { dock, goBack, title: a?.title || "Actividad", action: eminusButton({ courseId, activityId }, "Abrir en Eminus") });

  const load = async () => {
    instructions.setAttribute("aria-busy", "true");
    instructions.replaceChildren(h("h2", {}, "Instrucciones"), skeleton("Cargando instrucciones…"));
    try {
      const client = await api();
      const detail = await cached(details, `act:${key}`, () => client.activityDetail(courseId, activityId));
      const rich = renderRich(detail.description);
      instructions.removeAttribute("aria-busy");
      instructions.replaceChildren(h("h2", {}, "Instrucciones"), rich.childNodes.length ? rich : h("p", { class: "muted", style: { margin: "0" } }, "El docente no escribió instrucciones."));
      const parts = [];
      if (detail.files.length) parts.push(h("section", { class: "card" }, h("h2", {}, "Archivos de la actividad"), filesList(detail.files)));
      const delivery = await cached(details, `del:${key}`, () => client.delivery(courseId, activityId, detail)).catch(() => null);
      if (delivery && (delivery.submitted || plain(delivery.text) || delivery.files.length || plain(delivery.feedback))) parts.push(deliveryCard(delivery, a));
      extra.replaceChildren(...parts);
    } catch (error) {
      instructions.removeAttribute("aria-busy");
      instructions.replaceChildren(h("h2", {}, "Instrucciones"), errorBox(error, load));
    }
  };
  load();
  return view;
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
  const card = h("section", { class: "card" }, h("h2", {}, "Mi entrega"));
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
