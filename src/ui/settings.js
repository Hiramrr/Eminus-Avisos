import { greeting } from "../lib/format.js";
import { REMINDER_OPTIONS, SYNC_OPTIONS } from "../lib/settings.js";
import { PALETTES, THEME_CACHE_KEY, paletteById } from "../lib/themes.js";
import { groupTitle, makeView } from "./components.js";
import { firstName } from "./dashboard.js";
import { settings, snapshot, updateSettings } from "./data.js";
import { h } from "./dom.js";

const MODES = [
  ["auto", "Sistema"],
  ["light", "Claro"],
  ["dark", "Oscuro"],
];

export function applyTheme() {
  const root = document.documentElement;
  const palette = paletteById(settings.palette).id;
  if (settings.theme === "auto") delete root.dataset.theme;
  else root.dataset.theme = settings.theme;
  root.dataset.palette = palette;
  try {
    localStorage.setItem(THEME_CACHE_KEY, JSON.stringify({ theme: settings.theme, palette }));
  } catch {}
}

// Cada muestra lleva su propio data-palette, así se pinta con los colores reales en el modo actual.
function appearanceCard(save) {
  const modes = h(
    "div",
    { class: "seg mode-seg", role: "group", "aria-label": "Modo" },
    MODES.map(([value, label]) => h("button", { type: "button", value, "aria-pressed": String(settings.theme === value) }, label)),
  );
  const swatches = h(
    "div",
    { class: "palettes", role: "group", "aria-label": "Paleta de colores" },
    PALETTES.map((p) =>
      h(
        "button",
        { type: "button", class: "palette", value: p.id, "aria-pressed": String(paletteById(settings.palette).id === p.id) },
        h(
          "span",
          { class: "pv", "data-palette": p.id, "aria-hidden": "true" },
          h("span", { class: "pv-hero" }, h("span", { class: "pv-glow" })),
          h("span", { class: "pv-row" }, h("span", { class: "pv-chip" }), h("span", { class: "pv-line" }), h("span", { class: "pv-dot" })),
        ),
        h("span", { class: "pv-name" }, p.name),
      ),
    ),
  );
  const sync = () => {
    for (const b of modes.children) b.setAttribute("aria-pressed", String(settings.theme === b.value));
    for (const b of swatches.children) b.setAttribute("aria-pressed", String(paletteById(settings.palette).id === b.value));
  };
  modes.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (b && b.value !== settings.theme) await save({ theme: b.value });
    sync();
  });
  swatches.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (b && b.value !== settings.palette) await save({ palette: b.value });
    sync();
  });
  return h(
    "div",
    { class: "set-card" },
    h("div", { class: "setting static" }, h("span", { class: "t" }, "Modo"), modes),
    h("div", { class: "setting stack static" }, h("span", { class: "t" }, "Paleta", h("small", {}, "Cada una tiene versión clara y oscura")), swatches),
  );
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
  const nicknameField = () => {
    const fallback = firstName();
    const preview = h("small", {});
    const show = (nick) => (preview.textContent = nick || fallback ? `Te saludaremos con «Hola, ${nick || fallback}».` : `Sin nombre, el saludo será «${greeting()}».`);
    const clean = (value) => value.replace(/\s+/g, " ").trim();
    let timer;
    const commit = (input) => {
      clearTimeout(timer);
      const nick = clean(input.value);
      if (nick !== settings.nickname) save({ nickname: nick });
    };
    const input = h("input", {
      id: "nickname",
      type: "text",
      class: "text-input",
      maxlength: "24",
      autocomplete: "nickname",
      spellcheck: "false",
      placeholder: fallback || "Tu nombre",
      value: settings.nickname,
      oninput: (e) => {
        show(clean(e.target.value));
        clearTimeout(timer);
        timer = setTimeout(() => commit(e.target), 500);
      },
      onchange: (e) => commit(e.target),
      onkeydown: (e) => e.key === "Enter" && e.target.blur(),
    });
    show(settings.nickname);
    return h("label", { class: "setting stack", for: "nickname" }, h("span", { class: "t" }, "¿Cómo quieres que te llamemos?", preview), input);
  };
  body.append(
    h("h1", { class: "d-title" }, "Ajustes"),
    groupTitle("Cuenta"),
    h(
      "div",
      { class: "set-card" },
      h(
        "div",
        { class: "setting", style: { cursor: "default" } },
        h("span", { class: "t" }, name, h("small", {}, session.source === "login" ? "Sesión iniciada en la extensión" : "Sesión tomada de Eminus web"), p?.email ? h("small", { class: "email" }, p.email) : null),
        h(
          "button",
          {
            class: "text-btn",
            onclick: logout,
          },
          "Cerrar sesión",
        ),
      ),
      nicknameField(),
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
    groupTitle("Apariencia"),
    appearanceCard(save),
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
      toggle("Número en el ícono", "Novedades sin leer o lo que vence en 24 h", settings.badge, (v) => save({ badge: v })),
      toggle("Botón flotante en Eminus", "La siguiente entrega y tus avisos sobre la página", settings.floating, (v) => save({ floating: v })),
    ),
    h("p", { class: "foot-note" }, "Proyecto no oficial, sin relación con la Universidad Veracruzana. Tus datos solo viajan entre este navegador y eminus.uv.mx."),
  );
  return makeView("Inicio", body, { goBack });
}
