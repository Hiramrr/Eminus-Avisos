import { countdown } from "../lib/format.js";
import { unread, upcoming } from "../lib/model.js";
import { activityRow } from "./agenda.js";
import { tickClocks } from "./clocks.js";
import { eminusButton, emptyState, groupTitle, makeView, plural, row } from "./components.js";
import { courseContent } from "./content.js";
import { courseBadge } from "./course-badge.js";
import { courseMembers, loadMembers, teachers } from "./members.js";
import { activities, course, courses, currentCourses, feed, snapshot, unreadRefs } from "./data.js";
import { h, icon } from "./dom.js";
import { moveView } from "./view-motion.js";

export function renderCourses({ search, openCourse }) {
  const { query } = search;
  const current = currentCourses();
  if (!current.length) return [h("div", { style: { height: "10px" } }), emptyState("book", "Sin cursos vigentes", "Cuando tengas cursos activos en Eminus aparecerán aquí.")];
  const freshEvents = unread(feed());
  const future = upcoming(activities());
  const list = current.filter((c) => search.matches(c.title));
  search.announce(list.length, "materia encontrada", "materias encontradas");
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
          navKey: `course:${c.id}`,
          onclick: (e) => openCourse(c.id, undefined, e.currentTarget),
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
  const order = ["activities", "content", "members"];
  const panelId = `course-panel-${courseId}`;
  let current = order.includes(section) ? section : "activities";
  let memberCount = null;
  const pane = h("div", { class: "tab-content", id: panelId, role: "tabpanel", tabindex: "-1" });
  const select = (next, focusTab = false) => {
    const direction = order.indexOf(next) > order.indexOf(current) ? "tab-next" : "tab-back";
    moveView(next === current ? null : direction, pane, () => {
      current = next;
      draw();
      if (focusTab) tabs[next].focus({ preventScroll: true });
      return pane;
    });
  };
  const onKeyDown = (event) => {
    const idx = order.indexOf(event.currentTarget.dataset.tab);
    if (idx < 0) return;
    let next = -1;
    if (event.key === "ArrowRight") next = (idx + 1) % order.length;
    else if (event.key === "ArrowLeft") next = (idx - 1 + order.length) % order.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = order.length - 1;
    if (next < 0) return;
    event.preventDefault();
    select(order[next], true);
  };
  const tabs = Object.fromEntries(
    order.map((id) => [
      id,
      h("button", {
        id: `course-tab-${courseId}-${id}`,
        role: "tab",
        "data-tab": id,
        "aria-controls": panelId,
        onclick: () => select(id),
        onkeydown: onKeyDown,
      }),
    ]),
  );
  const seg = h("div", { class: "seg course-seg", role: "tablist", "aria-label": "Secciones del curso" }, order.map((id) => tabs[id]));
  const label = (button, text, n) => button.replaceChildren(text, n ? h("span", { class: "n" }, ` · ${n}`) : "");
  const teacherLine = h("p", { class: "d-kicker teacher", hidden: true });
  const showMembers = (members) => {
    memberCount = members.length;
    label(tabs.members, "Integrantes", memberCount);
    const names = teachers(members);
    teacherLine.hidden = !names.length;
    teacherLine.textContent = names.length ? `${names.length > 1 ? "Docentes" : "Docente"}: ${names.join(", ")}` : "";
  };
  const draw = () => {
    const units = snapshot.data?.content?.[courseId];
    const count = units ? units.reduce((n, u) => n + u.elements.length, 0) : 0;
    const acts = activities().filter((a) => a.courseId === courseId).length;
    for (const id of order) {
      const selected = current === id;
      tabs[id].setAttribute("aria-selected", String(selected));
      tabs[id].tabIndex = selected ? 0 : -1;
    }
    pane.setAttribute("aria-labelledby", tabs[current].id);
    label(tabs.activities, "Actividades", acts);
    label(tabs.content, "Contenido", count);
    label(tabs.members, "Integrantes", memberCount);
    const parts = current === "activities" ? courseActivities(courseId, openActivity) : current === "content" ? courseContent(courseId, openElement) : courseMembers(courseId, showMembers);
    pane.replaceChildren(...parts);
    tickClocks(pane);
  };
  // Se piden al abrir el curso para mostrar al docente y el número de integrantes.
  loadMembers(courseId).then(showMembers, () => {});
  const body = h("div", {}, h("h1", { class: "d-title" }, c?.title || "Curso"), teacherLine, seg, pane);
  const view = makeView("Cursos", body, { goBack, title: c?.title || "Curso", action: eminusButton({ courseId, unitId: 0 }, "Abrir el curso en Eminus") });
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
