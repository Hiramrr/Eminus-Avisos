import { ago } from "../lib/format.js";
import { elementRef } from "../lib/model.js";
import { chip, elementBadge, eminusButton, emptyState, errorBox, groupTitle, makeView, plural, row, skeleton } from "./components.js";
import { courseBadge, courseLook } from "./course-badge.js";
import { cached, course, currentCourses, detailCache, markTargetRead, snapshot, unreadRefs } from "./data.js";
import { h, icon, sr } from "./dom.js";
import { filesList } from "./files.js";
import { renderRich } from "./richtext.js";
import { api, openInEminus } from "./runtime.js";

const openCourses = new Set();
const openUnits = new Set();
const openFiles = new Set();

export function renderContent({ search, openElement }) {
  const { query } = search;
  const list = currentCourses();
  if (!list.length) return [h("div", { style: { height: "10px" } }), emptyState("folder", "Sin contenido", "Cuando tengas cursos activos, su contenido aparecerá aquí.")];
  const fresh = unreadRefs("content");
  const out = [h("div", { class: "tools" }, search.box("Buscar en el contenido"))];
  const searching = !!query.trim();
  let shown = 0;
  const sections = h("div", { class: "subjects" });
  for (const c of list) {
    const units = (snapshot.data?.content?.[c.id] || [])
      .map((u) => ({ ...u, elements: u.elements.filter((el) => search.matches(el.title, u.title, c.title)) }))
      .filter((u) => u.elements.length);
    const total = units.reduce((n, u) => n + u.elements.length, 0);
    if (searching && !total) continue;
    shown += 1;
    const newCount = units.reduce((n, u) => n + unitNewCount(c.id, u, fresh), 0);
    const isOpen = searching || openCourses.has(c.id);
    const details = h(
      "details",
      { class: "subject", open: isOpen || null },
      h(
        "summary",
        { "data-focus-key": `subject:${c.id}` },
        courseBadge(c.id),
        h(
          "span",
          { class: "row-main" },
          h("span", { class: "row-title" }, c.title),
          h("span", { class: "row-sub" }, snapshot.data?.content?.[c.id] ? (total ? plural(total, "elemento", "elementos") : "Sin contenido publicado") : "Descargando…"),
        ),
        newCount ? h("span", { class: "tag" }, sr(", "), plural(newCount, "nuevo", "nuevos")) : null,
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
      const unitOpen = searching || units.length === 1 || openUnits.has(key) || unitNewCount(c.id, u, fresh) > 0;
      const unit = h(
        "details",
        { class: "unit-in", open: unitOpen || null },
        h("summary", { "data-focus-key": `unit:${key}` }, icon("chev", "chev"), h("span", { class: "t" }, u.title), h("span", { class: "n" }, sr(", "), u.elements.length)),
        h("div", { class: "els" }, u.elements.map((el) => contentRow(c.id, u, el, fresh, openElement))),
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
  search.announce(shown, "materia con coincidencias", "materias con coincidencias");
  if (!shown) return [...out, emptyState("lens", "Sin resultados", `Nada del contenido coincide con «${query}».`)];
  out.push(groupTitle("Por materia", shown), sections);
  return out;
}

function unitNewCount(courseId, unit, fresh) {
  return unit.elements.filter((el) => fresh.has(elementRef(courseId, el.id))).length;
}

function elementSubtitle(el, publishedPrefix) {
  const type = el.hasFiles ? (el.fileCount > 1 ? `${el.fileCount} archivos` : "Archivo") : "Lectura";
  return el.publishedAt ? `${type} · ${publishedPrefix}${ago(el.publishedAt)}` : type;
}

function elementRow(courseId, unitId, el, fresh, openElement, { publishedPrefix = "", value } = {}) {
  return row({
    badge: elementBadge(),
    title: el.title,
    sub: elementSubtitle(el, publishedPrefix),
    tag: fresh.has(elementRef(courseId, el.id)) ? "Nuevo" : null,
    navKey: `element:${elementRef(courseId, el.id)}`,
    onclick: (e) => openElement(courseId, el.id, unitId, e.currentTarget),
    value,
  });
}

function contentRow(courseId, unit, el, fresh, openElement) {
  const key = elementRef(courseId, el.id);
  const filesId = `el-files-${courseId}-${el.id}`;
  const { details, elementFiles } = detailCache;
  const wrap = h("div", { class: "el" });
  const filesButton = el.hasFiles ? h("button", {
    class: `ibtn files-btn ${openFiles.has(key) ? "on" : ""}`,
    title: "Ver archivos para descargar",
    "aria-label": `Archivos de ${el.title}`,
    "aria-expanded": String(openFiles.has(key)),
    "aria-controls": filesId,
    "data-focus-key": `files:${key}`,
    svg: "download",
    onclick: () => {
      openFiles.has(key) ? openFiles.delete(key) : openFiles.add(key);
      drawFiles();
    },
  }) : null;
  const main = elementRow(courseId, unit.id, el, fresh, openElement);
  const rowBox = h("div", { class: `el-row ${filesButton ? "has-files" : ""}` }, main, filesButton);
  const filesBox = h("div", { class: "el-files", id: filesId });
  const drawFiles = () => {
    filesButton?.classList.toggle("on", openFiles.has(key));
    filesButton?.setAttribute("aria-expanded", String(openFiles.has(key)));
    if (!openFiles.has(key)) {
      filesBox.removeAttribute("aria-busy");
      return filesBox.replaceChildren();
    }
    const known = elementFiles.get(key);
    if (known) {
      filesBox.removeAttribute("aria-busy");
      filesBox.replaceChildren(known.length ? filesList(known) : h("p", { class: "muted", style: { margin: "4px 8px" } }, "No se encontraron archivos."));
      return;
    }
    filesBox.setAttribute("aria-busy", "true");
    filesBox.replaceChildren(sr("Cargando archivos…"), h("div", { class: "skel w80", "aria-hidden": "true", style: { margin: "8px" } }));
    api()
      .then((client) => cached(details, `el:${key}`, () => client.element(courseId, el.id)))
      .then((detail) => {
        elementFiles.set(key, detail.files);
        if (wrap.isConnected) drawFiles();
      })
      .catch((error) => {
        filesBox.removeAttribute("aria-busy");
        filesBox.replaceChildren(errorBox(error, drawFiles));
      });
  };
  wrap.append(rowBox, filesBox);
  drawFiles();
  return wrap;
}

export function courseContent(courseId, openElement) {
  const units = snapshot.data?.content?.[courseId];
  if (!units) return [h("p", { class: "foot-note", role: "status" }, "El contenido se está descargando…")];
  if (!units.length) return [emptyState("book", "Sin contenido", "El docente aún no publica contenido en este curso.")];
  const fresh = unreadRefs("content");
  return [
    h(
      "div",
      { style: { "margin-top": "10px" } },
      units.map((unit, i) => {
        const newCount = unitNewCount(courseId, unit, fresh);
        const open = newCount > 0 || i === units.length - 1 || units.length <= 2;
        return h(
          "details",
          { class: "unit", open: open || null },
          h("summary", {}, h("span", { class: "t" }, newCount ? [h("span", { class: "tag" }, plural(newCount, "nuevo", "nuevos")), sr(": ")] : null, unit.title), h("span", { class: "n" }, sr(", "), unit.elements.length), icon("chev", "chev")),
          h(
            "div",
            { class: "inner" },
            unit.elements.length
              ? unit.elements.map((el) => elementRow(courseId, unit.id, el, fresh, openElement, { publishedPrefix: "publicado " }))
              : h("p", { class: "muted", style: { margin: "0 10px 8px" } }, "Sin elementos publicados."),
          ),
        );
      }),
    ),
  ];
}

export function elementView(courseId, elementId, unitId, goBack) {
  const c = course(courseId);
  const unit = snapshot.data?.content?.[courseId]?.find((u) => u.id === unitId || u.elements.some((e) => e.id === elementId));
  const meta = unit?.elements.find((e) => e.id === elementId);
  const ref = elementRef(courseId, elementId);
  const { details } = detailCache;
  markTargetRead(ref, "content");

  const title = h("h1", { class: "d-title" }, meta?.title || "Contenido");
  const chips = h("div", { class: "chips" }, chip(c?.title || "Curso", "course", { "--c": courseLook(courseId).color }));
  if (meta?.publishedAt) chips.append(chip(`Publicado ${ago(meta.publishedAt)}`));
  const content = h("div", { "aria-busy": "true" }, h("section", { class: "card" }, skeleton("Cargando contenido…")));
  const target = { courseId, unitId: unit?.id || unitId || 0 };
  const dock = h(
    "div",
    { class: "dock", role: "region", "aria-label": "Acciones" },
    h("button", { class: "btn", onclick: () => openInEminus(target) }, "Ver en Eminus", icon("arrow"), sr(" (se abre en una pestaña nueva)")),
  );
  const view = makeView(c?.title || "Contenido", h("div", {}, unit ? h("p", { class: "d-kicker" }, unit.title) : null, title, chips, content), { dock, goBack, title: meta?.title || "Contenido", action: eminusButton(target, "Abrir en Eminus") });

  const load = async () => {
    content.setAttribute("aria-busy", "true");
    content.replaceChildren(h("section", { class: "card" }, skeleton("Cargando contenido…")));
    try {
      const client = await api();
      const el = await cached(details, `el:${ref}`, () => client.element(courseId, elementId));
      if (el.title) {
        title.textContent = el.title;
        view.title = el.title;
        if (view.el.isConnected) document.title = `${el.title} — Eminus Avisos`;
      }
      const cards = [];
      const rich = renderRich(el.description);
      if (rich.childNodes.length) cards.push(h("section", { class: "card" }, rich));
      if (el.links.length) {
        cards.push(
          h(
            "section",
            { class: "card" },
            h("h2", {}, el.links.length === 1 ? "Enlace" : "Enlaces"),
            h(
              "div",
              { class: "items" },
              el.links.map((l) =>
                h(
                  "a",
                  { class: "file", href: l.url, target: "_blank", rel: "noopener noreferrer", title: l.url },
                  h("span", { class: "badge", svg: "link", "aria-hidden": "true" }),
                  h("span", { class: "name" }, h("span", {}, l.title), h("small", {}, new URL(l.url).host)),
                  icon("arrow", "dl"),
                  sr(" (se abre en una pestaña nueva)"),
                ),
              ),
            ),
          ),
        );
      }
      if (el.files.length) cards.push(h("section", { class: "card" }, h("h2", {}, el.files.length === 1 ? "Archivo" : "Archivos"), filesList(el.files)));
      if (!cards.length) cards.push(h("section", { class: "card" }, h("p", { class: "muted", style: { margin: "0" } }, "Este elemento no tiene texto, enlaces ni archivos.")));
      content.removeAttribute("aria-busy");
      content.replaceChildren(...cards);
    } catch (error) {
      content.removeAttribute("aria-busy");
      content.replaceChildren(h("section", { class: "card" }, errorBox(error, load)));
    }
  };
  load();
  return view;
}
