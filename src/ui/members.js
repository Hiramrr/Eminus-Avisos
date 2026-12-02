import { ago } from "../lib/format.js";
import { emptyState, errorBox, groupTitle, plural } from "./components.js";
import { cached, detailCache, snapshot } from "./data.js";
import { h, icon, sr, toast } from "./dom.js";
import { api } from "./runtime.js";
import { createSearch } from "./search.js";

// Los integrantes no se guardan en chrome.storage: viven en la caché en memoria de la vista.
export function loadMembers(courseId) {
  return api().then((client) => cached(detailCache.details, `members:${courseId}`, () => client.members(courseId)));
}

export function teachers(members) {
  return members.filter((m) => m.role === "Docentes").map((m) => m.name);
}

const ROLE_ORDER = ["Docentes", "Estudiantes"];

function groupByRole(list) {
  const groups = new Map();
  for (const m of list) {
    if (!groups.has(m.role)) groups.set(m.role, []);
    groups.get(m.role).push(m);
  }
  const rank = (role) => (ROLE_ORDER.includes(role) ? ROLE_ORDER.indexOf(role) : ROLE_ORDER.length);
  return [...groups]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, "es"))
    .map(([role, items]) => [role, items.sort((a, b) => a.name.localeCompare(b.name, "es"))]);
}

async function copy(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast("No se pudo copiar");
  }
}

function initials(name) {
  const words = name.split(" ").filter((w) => /^\p{Lu}/u.test(w));
  return ((words[0]?.[0] || name[0] || "") + (words[1]?.[0] || "")).toUpperCase();
}

function avatar(member) {
  const box = h("span", { class: "avatar", "aria-hidden": "true" }, initials(member.name));
  if (member.photoURL) {
    // Se pide fuera del DOM y entra solo si carga; con loading="lazy" nunca se pediría.
    const img = h("img", { src: member.photoURL, alt: "", decoding: "async", referrerpolicy: "no-referrer" });
    img.addEventListener("load", () => box.replaceChildren(img), { once: true });
  }
  return box;
}

function memberCard(member, myEmail) {
  const me = !!member.email && member.email.toLowerCase() === myEmail;
  const card = h(
    "div",
    { class: "member" },
    h(
      "div",
      { class: "member-top" },
      avatar(member),
      h(
        "span",
        { class: "row-main" },
        h("span", { class: "row-title" }, me ? [h("span", { class: "tag" }, "Tú"), sr(": ")] : null, member.name),
        member.lastAccess ? h("span", { class: "row-sub" }, `Último acceso: ${ago(member.lastAccess)}`) : null,
      ),
    ),
  );
  if (member.email) {
    card.append(
      h(
        "div",
        { class: "mail" },
        h("a", { class: "mail-text", href: `mailto:${member.email}`, title: `Escribir a ${member.name}` }, member.email),
        h("button", { class: "ibtn", title: "Copiar correo", "aria-label": `Copiar el correo de ${member.name}`, svg: "copy", onclick: () => copy(member.email, "Correo copiado") }),
        h("a", { class: "ibtn", href: `mailto:${member.email}`, title: "Escribir", "aria-label": `Escribir a ${member.name}`, svg: "mail" }),
      ),
    );
  }
  return card;
}

export function courseMembers(courseId, onLoaded) {
  const pane = h("div", {});
  const list = h("div", {});
  const search = createSearch(() => draw());
  let members = null;

  const draw = () => {
    const myEmail = (snapshot.data?.profile?.email || "").toLowerCase();
    const matches = members.filter((m) => search.matches(m.name, m.role, m.email));
    search.announce(matches.length, "integrante encontrado", "integrantes encontrados");
    if (!members.length) return list.replaceChildren(emptyState("course", "Sin integrantes", "Eminus no devolvió integrantes para este curso."));
    if (!matches.length) return list.replaceChildren(emptyState("lens", "Sin resultados", `Nadie coincide con «${search.query}».`));
    list.replaceChildren(
      ...groupByRole(matches).flatMap(([role, items]) => {
        // Para escribirles a todos: Outlook acepta la lista separada por «; ». Tu correo no se incluye.
        const emails = items.map((m) => m.email).filter((email) => email && email.toLowerCase() !== myEmail);
        const action = emails.length > 1 ? h("button", { class: "text-btn", "aria-label": `Copiar correos de ${role}`, onclick: () => copy(emails.join("; "), plural(emails.length, "correo copiado", "correos copiados")) }, "Copiar correos") : null;
        return [groupTitle(role, items.length, "", action), h("div", { class: "list members" }, items.map((m) => memberCard(m, myEmail)))];
      }),
    );
  };

  const load = () => {
    pane.setAttribute("aria-busy", "true");
    pane.replaceChildren(sr("Cargando integrantes…"), h("div", { class: "skel block", "aria-hidden": "true" }), h("div", { class: "skel block", "aria-hidden": "true" }), h("div", { class: "skel block", "aria-hidden": "true" }));
    loadMembers(courseId)
      .then((result) => {
        members = result;
        onLoaded?.(result);
        pane.removeAttribute("aria-busy");
        pane.replaceChildren(members.length ? h("div", { class: "tools" }, search.box("Buscar por nombre o correo")) : "", list);
        draw();
      })
      .catch((error) => {
        pane.removeAttribute("aria-busy");
        pane.replaceChildren(h("div", { style: { "margin-top": "10px" } }, errorBox(error, load)));
      });
  };
  load();
  return [pane];
}
