import { REMINDER_OPTIONS, SYNC_OPTIONS } from "../lib/settings.js";
import { groupTitle, makeView } from "./components.js";
import { settings, snapshot, updateSettings } from "./data.js";
import { h } from "./dom.js";

export function applyTheme() {
  if (settings.theme === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = settings.theme;
}

export function settingsView({ goBack, logout }) {
  const body = h("div", { class: "settings" });
  const save = async (patch) => {
    await updateSettings(patch);
    applyTheme();
    for (const button of body.querySelectorAll(".picks button")) {
      button.disabled = !settings.notify.deadlines;
      button.setAttribute("aria-pressed", String(settings.reminders.includes(Number(button.value))));
    }
  };
  const toggle = (label, hint, checked, onchange) =>
    h(
      "label",
      { class: "setting" },
      h("span", { class: "t" }, label, hint ? h("small", {}, hint) : null),
      h("input", { type: "checkbox", class: "switch", checked: checked || null, onchange: (e) => onchange(e.target.checked) }),
    );
  const p = snapshot.data?.profile;
  const session = snapshot.session || {};
  const name = p?.firstName ? `${p.firstName} ${p.lastNames || ""}`.trim() : session.account || "Cuenta de Eminus";
  body.append(
    h("h1", { class: "d-title" }, "Ajustes"),
    groupTitle("Cuenta"),
    h(
      "div",
      { class: "set-card" },
      h(
        "div",
        { class: "setting", style: { cursor: "default" } },
        h("span", { class: "t" }, name, h("small", {}, [session.source === "login" ? "Sesión iniciada en la extensión" : "Sesión tomada de Eminus web", p?.email].filter(Boolean).join(" · "))),
        h(
          "button",
          {
            class: "text-btn",
            onclick: logout,
          },
          "Cerrar sesión",
        ),
      ),
    ),
    groupTitle("Recordatorios"),
    h(
      "div",
      { class: "set-card" },
      toggle("Recordarme antes de que venza", "Solo lo que aún no entregas", settings.notify.deadlines, (v) => save({ notify: { deadlines: v } })),
      h(
        "div",
        { class: "picks" },
        REMINDER_OPTIONS.map((o) =>
          h(
            "button",
            {
              value: o.minutes,
              "aria-pressed": String(settings.reminders.includes(o.minutes)),
              disabled: !settings.notify.deadlines || null,
              onclick: () => {
                const set = new Set(settings.reminders);
                set.has(o.minutes) ? set.delete(o.minutes) : set.add(o.minutes);
                save({ reminders: [...set].sort((a, b) => b - a) });
              },
            },
            o.label,
          ),
        ),
      ),
    ),
    groupTitle("Avisarme cuando haya"),
    h(
      "div",
      { class: "set-card" },
      toggle("Actividades nuevas", "También si cambia la fecha límite", settings.notify.activities, (v) => save({ notify: { activities: v } })),
      toggle("Contenido nuevo", "Lecturas y archivos del docente", settings.notify.content, (v) => save({ notify: { content: v } })),
      toggle("Calificaciones", null, settings.notify.grades, (v) => save({ notify: { grades: v } })),
      toggle("Mensajes, foros y exámenes", null, settings.notify.inbox, (v) => save({ notify: { inbox: v } })),
    ),
    groupTitle("General"),
    h(
      "div",
      { class: "set-card" },
      h(
        "label",
        { class: "setting" },
        h("span", { class: "t" }, "Revisar Eminus cada"),
        h(
          "select",
          { onchange: (e) => save({ syncMinutes: Number(e.target.value) }) },
          SYNC_OPTIONS.map((m) => h("option", { value: m, selected: settings.syncMinutes === m || null }, m === 60 ? "1 hora" : `${m} min`)),
        ),
      ),
      h(
        "label",
        { class: "setting" },
        h("span", { class: "t" }, "Tema"),
        h(
          "select",
          { onchange: (e) => save({ theme: e.target.value }) },
          [["auto", "Como el sistema"], ["light", "Claro"], ["dark", "Oscuro"]].map(([v, l]) => h("option", { value: v, selected: settings.theme === v || null }, l)),
        ),
      ),
      toggle("Número en el ícono", "Novedades sin leer o lo que vence en 24 h", settings.badge, (v) => save({ badge: v })),
      toggle("Botón flotante en Eminus", "La siguiente entrega y tus avisos sobre la página", settings.floating, (v) => save({ floating: v })),
    ),
    h("p", { class: "foot-note" }, "Proyecto no oficial, sin relación con la Universidad Veracruzana. Tus datos solo viajan entre este navegador y eminus.uv.mx."),
  );
  return makeView("Inicio", body, { goBack });
}
