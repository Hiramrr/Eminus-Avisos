import { countdown } from "../lib/format.js";
import { unread, upcoming } from "../lib/model.js";
import { activityRow } from "./agenda.js";
import { tickClocks } from "./clocks.js";
import { eminusButton, emptyState, groupTitle, makeView, plural, row } from "./components.js";
import { courseContent } from "./content.js";
import { courseBadge } from "./course-badge.js";
import { activities, course, courses, currentCourses, feed, snapshot, unreadRefs } from "./data.js";
import { h, icon } from "./dom.js";

export function renderCourses({ search, openCourse }) {
  const { query } = search;
  const current = currentCourses();
  if (!current.length) return [h("div", { style: { height: "10px" } }), emptyState("book", "Sin cursos vigentes", "Cuando tengas cursos activos en Eminus aparecerán aquí.")];
  const freshEvents = unread(feed());
  const future = upcoming(activities());
  const list = current.filter((c) => search.matches(c.title));
  const out = [h("div", { class: "tools" }, search.box("Buscar materia"))];
  if (!list.length) return [...out, emptyState("lens", "Sin resultados", `Ninguna materia coincide con «${query}».`)];
  out.push(groupTitle("Cursos actuales", list.length));
  out.push(
    h(
      "div",
      { class: "list" },
      list.map((c) => {
        const todo = future.filter((a) => a.courseId === c.id);
        const fresh = freshEvents.filter((e) => e.courseId === c.id).length;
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

export function courseView(courseId, section, { goBack, openActivity, openElement }) {
  const c = course(courseId);
  let current = section;
  const seg = h("div", { class: "seg", style: { "margin-top": "14px", width: "fit-content" } });
  const pane = h("div", {});
  const draw = () => {
    const units = snapshot.data?.content?.[courseId];
    const count = units ? units.reduce((n, u) => n + u.elements.length, 0) : 0;
    const acts = activities().filter((a) => a.courseId === courseId).length;
    seg.replaceChildren(
      h("button", { "aria-pressed": String(current === "activities"), onclick: () => ((current = "activities"), draw()) }, `Actividades${acts ? ` · ${acts}` : ""}`),
      h("button", { "aria-pressed": String(current === "content"), onclick: () => ((current = "content"), draw()) }, `Contenido${count ? ` · ${count}` : ""}`),
    );
    pane.replaceChildren(...(current === "activities" ? courseActivities(courseId, openActivity) : courseContent(courseId, openElement)));
    tickClocks(pane);
  };
  const body = h("div", {}, h("h1", { class: "d-title" }, c?.title || "Curso"), seg, pane);
  const view = makeView("Cursos", body, { goBack, action: eminusButton({ courseId, unitId: 0 }, "Abrir el curso en Eminus") });
  view.redraw = draw;
  draw();
  return view;
}

function courseActivities(courseId, openActivity) {
  const now = Date.now();
  const list = activities().filter((a) => a.courseId === courseId);
  if (!list.length) return [emptyState("check", "Sin actividades", "Este curso aún no tiene actividades publicadas.")];
  const todo = upcoming(list, now).concat(list.filter((a) => !a.submitted && !a.deadline));
  const late = list.filter((a) => !a.submitted && a.deadline && a.deadline <= now).sort((a, b) => b.deadline - a.deadline);
  const done = list.filter((a) => a.submitted).sort((a, b) => (b.deadline || 0) - (a.deadline || 0));
  const out = [];
  const fresh = unreadRefs("activity");
  const group = (title, items, cls) => out.push(groupTitle(title, items.length, cls), h("div", { class: "list" }, items.map((a) => activityRow(a, fresh, openActivity))));
  if (todo.length) group("Por entregar", todo);
  if (late.length) group("Vencidas sin entregar", late, "late");
  if (done.length) group("Entregadas", done);
  return out;
}
