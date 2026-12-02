import { greeting } from "../lib/format.js";
import { REMINDER_OPTIONS, SYNC_OPTIONS } from "../lib/settings.js";
import { MAX_CUSTOM, PALETTES, THEME_CACHE_KEY, colorName, customPalettes, markColors, markSVG, newCustomId, paletteById, paletteCSS, seedHue, withHue } from "../lib/themes.js";
import { groupTitle, makeView } from "./components.js";
import { firstName } from "./dashboard.js";
import { settings, snapshot, updateSettings } from "./data.js";
import { h } from "./dom.js";

const MODES = [
  ["auto", "Sistema"],
  ["light", "Claro"],
  ["dark", "Oscuro"],
];

const STYLE_ID = "emx-custom-palettes"; // el mismo que usa theme-boot.js
const DRAFT_ID = "emx-draft";
const SEEDS = ["#d6336c", "#e8590c", "#f59f00", "#74b816", "#0ca678", "#15aabf", "#1c7ed6", "#7048e8", "#ae3ec9", "#495057"];
const HUE_TRACK = `linear-gradient(90deg, ${Array.from({ length: 13 }, (_, i) => withHue("#1c7ed6", i * 30)).join(", ")})`;

// Mientras se crea o edita un tema propio, toda la app se pinta con él sin guardarlo todavía.
let draft = null; // { id, seed, name, el }

function customStyle() {
  let el = document.getElementById(STYLE_ID);
  if (!el) {
    el = document.createElement("style");
    el.id = STYLE_ID;
  }
  if (document.head.lastElementChild !== el) document.head.append(el);
  return el;
}

export function applyTheme() {
  const root = document.documentElement;
  if (draft && !draft.el.isConnected) draft = null;
  const custom = customPalettes(settings);
  const active = paletteById(settings.palette, custom);
  const css = custom.map((p) => paletteCSS(p.id, p.seed));
  if (draft) css.push(paletteCSS(DRAFT_ID, draft.seed));
  const style = customStyle();
  if (style.textContent !== css.join("\n")) style.textContent = css.join("\n");
  if (settings.theme === "auto") delete root.dataset.theme;
  else root.dataset.theme = settings.theme;
  root.dataset.palette = draft ? DRAFT_ID : active.id;
  const favicon = document.querySelector('link[rel="icon"]');
  const href = `data:image/svg+xml,${encodeURIComponent(markSVG(markColors(settings)))}`;
  if (favicon && favicon.getAttribute("href") !== href) {
    favicon.removeAttribute("sizes");
    favicon.href = href;
  }
  try {
    localStorage.setItem(THEME_CACHE_KEY, JSON.stringify({ theme: settings.theme, palette: active.id, css: active.custom ? paletteCSS(active.id, active.seed) : "" }));
  } catch {}
  // Si se salió de Ajustes con el editor abierto, se descarta la vista previa.
  if (draft) requestAnimationFrame(() => draft && !draft.el.isConnected && applyTheme());
}

const swatch = (id, name, pressed, extra = {}) =>
  h(
    "button",
    { type: "button", class: "palette", value: id, "aria-pressed": String(pressed), ...extra },
    h(
      "span",
      { class: "pv", "data-palette": id, "aria-hidden": "true" },
      h("span", { class: "pv-hero" }, h("span", { class: "pv-glow" })),
      h("span", { class: "pv-row" }, h("span", { class: "pv-chip" }), h("span", { class: "pv-line" }), h("span", { class: "pv-dot" })),
    ),
    h("span", { class: "pv-name" }, name),
  );

// Editor de un tema propio: un color basta, el nombre es opcional.
function themeMaker({ onSave, onCancel, onDelete }) {
  const autoName = () => colorName(draft.seed);
  const name = h("input", {
    type: "text",
    class: "text-input",
    maxlength: "24",
    spellcheck: "false",
    "aria-label": "Nombre del tema",
    placeholder: autoName(),
    value: draft.name,
    oninput: (e) => (draft.name = e.target.value),
    onkeydown: (e) => e.key === "Enter" && onSave(),
  });
  const picker = h("input", { type: "color", value: draft.seed, "aria-label": "Elegir cualquier color" });
  const hue = h("input", { type: "range", class: "tm-hue", min: "0", max: "359", step: "1", value: String(Math.round(seedHue(draft.seed))), "aria-label": "Tono", style: { "--track": HUE_TRACK } });
  const seeds = h(
    "div",
    { class: "tm-seeds", role: "group", "aria-label": "Colores sugeridos" },
    SEEDS.map((seed) => h("button", { type: "button", class: "tm-seed", value: seed, title: colorName(seed), "aria-label": colorName(seed), style: { "--seed": seed } })),
    h("label", { class: "tm-seed tm-any", title: "Cualquier color" }, picker),
  );
  let hueBase = draft.seed; // el deslizador parte de aquí, para no ir perdiendo intensidad
  const pick = (seed, from) => {
    draft.seed = seed;
    if (from !== hue) hueBase = seed;
    name.placeholder = autoName();
    if (from !== picker) picker.value = seed;
    if (from !== hue) hue.value = String(Math.round(seedHue(seed)));
    hue.setAttribute("aria-valuetext", autoName());
    for (const b of seeds.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.value === seed));
    seeds.querySelector(".tm-any").style.setProperty("--seed", seed);
    applyTheme();
  };
  seeds.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) pick(b.value, b);
  });
  picker.addEventListener("input", () => pick(picker.value, picker));
  hue.addEventListener("input", () => pick(withHue(hueBase, Number(hue.value)), hue));
  const el = h(
    "div",
    {
      class: "theme-maker",
      onkeydown: (e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        onCancel();
      },
    },
    h("span", { class: "t" }, draft.id ? "Editar tema" : "Crea tu tema", h("small", {}, "Elige un color y armamos el resto, en claro y oscuro")),
    seeds,
    hue,
    name,
    h(
      "div",
      { class: "tm-actions" },
      draft.id ? h("button", { type: "button", class: "text-btn tm-delete", onclick: onDelete }, "Eliminar") : null,
      h("span", { class: "tm-gap" }),
      h("button", { type: "button", class: "tm-btn", onclick: onCancel }, "Cancelar"),
      h("button", { type: "button", class: "tm-btn primary", onclick: onSave }, "Guardar"),
    ),
  );
  draft.el = el;
  queueMicrotask(() => draft?.el === el && pick(draft.seed));
  return el;
}

// Cada muestra lleva su propio data-palette, así se pinta con los colores reales en el modo actual.
function appearanceCard(save) {
  const modes = h(
    "div",
    { class: "seg mode-seg", role: "group", "aria-label": "Modo" },
    MODES.map(([value, label]) => h("button", { type: "button", value, "aria-pressed": String(settings.theme === value) }, label)),
  );
  const swatches = h("div", { class: "palettes", role: "group", "aria-label": "Paleta de colores" });
  const extra = h("div", { class: "tm-slot" });

  const focusSwatch = (id) => {
    const target = (id && swatches.querySelector(`button[value="${CSS.escape(id)}"]`)) || swatches.querySelector(".palette.add") || swatches.querySelector("button");
    target?.focus({ preventScroll: true });
  };
  const closeDraft = () => {
    const returnId = draft?.id || null;
    draft = null;
    applyTheme();
    paint();
    focusSwatch(returnId);
  };
  const store = (list, palette) => save({ customPalettes: list.map(({ id, name, seed }) => ({ id, name, seed })), palette });
  const saveDraft = async () => {
    const list = customPalettes(settings);
    const item = { id: draft.id || newCustomId(), name: draft.name.replace(/\s+/g, " ").trim() || colorName(draft.seed), seed: draft.seed };
    const next = draft.id ? list.map((p) => (p.id === item.id ? item : p)) : [...list, item];
    draft = null;
    await store(next, item.id);
    paint();
    focusSwatch(item.id);
  };
  const deleteDraft = async () => {
    const id = draft.id;
    const nextPalette = settings.palette === id ? PALETTES[0].id : settings.palette;
    draft = null;
    await store(customPalettes(settings).filter((p) => p.id !== id), nextPalette);
    paint();
    focusSwatch(nextPalette);
  };
  const openDraft = (base) => {
    draft = base ? { id: base.id, seed: base.seed, name: base.name } : { id: null, seed: SEEDS[Math.floor(Math.random() * SEEDS.length)], name: "" };
    paint();
    draft?.el?.querySelector(".tm-seed")?.focus();
  };

  function paint() {
    const custom = customPalettes(settings);
    const active = paletteById(settings.palette, custom);
    const creating = draft && !draft.id;
    swatches.replaceChildren(
      ...PALETTES.map((p) => swatch(p.id, p.name, !draft && active.id === p.id)),
      ...custom.map((p) => swatch(p.id, p.name, draft ? draft.id === p.id : active.id === p.id, { title: "Clic otra vez para editar" })),
      custom.length < MAX_CUSTOM || creating
        ? swatch(creating ? DRAFT_ID : "", creating ? "Nuevo" : "Crear", !!creating, { class: "palette add", "aria-label": "Crear un tema propio" })
        : null,
    );
    const current = !draft && active.custom ? active : null;
    extra.replaceChildren(
      draft
        ? themeMaker({ onSave: saveDraft, onCancel: closeDraft, onDelete: deleteDraft })
        : current
          ? h("div", { class: "tm-current" }, h("span", {}, `Tema propio «${current.name}»`), h("button", { type: "button", class: "text-btn", onclick: () => openDraft(current) }, "Editar"))
          : null,
    );
  }
  paint();

  modes.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (b && b.value !== settings.theme) await save({ theme: b.value });
    for (const m of modes.children) m.setAttribute("aria-pressed", String(settings.theme === m.value));
  });
  swatches.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.classList.contains("add")) {
      if (!draft || draft.id) openDraft(null);
      return;
    }
    const own = customPalettes(settings).find((p) => p.id === b.value);
    if (own && (settings.palette === own.id || draft)) return openDraft(own);
    draft = null;
    if (b.value !== settings.palette) await save({ palette: b.value });
    else applyTheme();
    paint();
  });
  return h(
    "div",
    { class: "set-card" },
    h("div", { class: "setting static" }, h("span", { class: "t" }, "Modo"), modes),
    h("div", { class: "setting stack static" }, h("span", { class: "t" }, "Paleta", h("small", {}, "Cada una tiene versión clara y oscura, o crea la tuya con un color")), swatches, extra),
  );
}

export function settingsView({ goBack, logout }) {
  const leave = (fn) => (...args) => {
    draft = null;
    applyTheme();
    return fn(...args);
  };
  goBack = leave(goBack);
  logout = leave(logout);
  const body = h("div", { class: "settings" });
  let switchIndex = 0;
  const save = async (patch) => {
    await updateSettings(patch);
    applyTheme();
    for (const button of body.querySelectorAll(".picks button")) {
      button.disabled = !settings.notify.deadlines;
      button.setAttribute("aria-pressed", String(settings.reminders.includes(Number(button.value))));
    }
  };
  const toggle = (label, hint, checked, onchange) => {
    const id = `sw-${++switchIndex}`;
    const lblId = `${id}-lbl`;
    const hintId = hint ? `${id}-hint` : null;
    return h(
      "label",
      { class: "setting" },
      h("span", { class: "t" }, h("span", { id: lblId }, label), hint ? h("small", { id: hintId }, hint) : null),
      h("input", {
        type: "checkbox",
        role: "switch",
        class: "switch",
        checked: checked || null,
        "aria-labelledby": lblId,
        "aria-describedby": hintId,
        onchange: (e) => onchange(e.target.checked),
      }),
    );
  };
  const p = snapshot.data?.profile;
  const session = snapshot.session || {};
  const name = p?.firstName ? `${p.firstName} ${p.lastNames || ""}`.trim() : session.account || "Cuenta de Eminus";
  const nicknameField = () => {
    const fallback = firstName();
    const preview = h("small", { id: "nickname-preview" });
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
      "aria-labelledby": "nickname-label",
      "aria-describedby": "nickname-preview",
      oninput: (e) => {
        show(clean(e.target.value));
        clearTimeout(timer);
        timer = setTimeout(() => commit(e.target), 500);
      },
      onchange: (e) => commit(e.target),
      onkeydown: (e) => e.key === "Enter" && e.target.blur(),
    });
    show(settings.nickname);
    return h("label", { class: "setting stack", for: "nickname" }, h("span", { class: "t" }, h("span", { id: "nickname-label" }, "¿Cómo quieres que te llamemos?"), preview), input);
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
        { class: "picks", role: "group", "aria-label": "Anticipación de recordatorios" },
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
  return makeView("Inicio", body, { goBack, title: "Ajustes" });
}
