import { MARK_PATH } from "../lib/themes.js";

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (tag === "button" && !(props && "type" in props)) el.type = "button";
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val);
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "svg") el.innerHTML = ICONS[v]; // solo íconos propios, nunca texto de Eminus
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

const svg = (body, size = 20, width = 1.9) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;

const ICONS = {
  // La figura del ícono de la app; el color de fondo y de la figura los pone el CSS del tema.
  mark: `<svg viewBox="4 4 120 120" aria-hidden="true" focusable="false"><path fill="currentColor" d="${MARK_PATH}"/></svg>`,
  refresh: svg('<path d="M20 12a8 8 0 1 0-2.34 5.66M20 5v7h-7"/>'),
  gear: svg('<g transform="translate(12 12) scale(.85) translate(-12 -12.8)"><path d="M10.3 3.6a1.8 1.8 0 0 1 3.4 0l.3.9a1.8 1.8 0 0 0 2.4 1l.9-.4a1.8 1.8 0 0 1 2.4 2.4l-.4.9a1.8 1.8 0 0 0 1 2.4l.9.3a1.8 1.8 0 0 1 0 3.4l-.9.3a1.8 1.8 0 0 0-1 2.4l.4.9a1.8 1.8 0 0 1-2.4 2.4l-.9-.4a1.8 1.8 0 0 0-2.4 1l-.3.9a1.8 1.8 0 0 1-3.4 0l-.3-.9a1.8 1.8 0 0 0-2.4-1l-.9.4a1.8 1.8 0 0 1-2.4-2.4l.4-.9a1.8 1.8 0 0 0-1-2.4l-.9-.3a1.8 1.8 0 0 1 0-3.4l.9-.3a1.8 1.8 0 0 0 1-2.4l-.4-.9a1.8 1.8 0 0 1 2.4-2.4l.9.4a1.8 1.8 0 0 0 2.4-1z"/><circle cx="12" cy="12.8" r="3"/></g>', 20, 2.2),
  folder: svg('<path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>', 24, 1.7),
  close: svg('<path d="M4.5 4.5l15 15M19.5 4.5l-15 15"/>'),
  panel: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M14.5 4.5v15"/>'),
  back: svg('<path d="M19 12H5M11 18l-6-6 6-6"/>'),
  chev: svg('<path d="M9.5 6l6 6-6 6"/>', 18, 2),
  search: svg('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>', 18),
  download: svg('<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>', 19),
  arrow: svg('<path d="M7 17L17 7M8 7h9v9"/>', 18, 2.1),
  agenda: svg('<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16M8 14h3"/>', 24, 1.7),
  bell: svg('<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>', 24, 1.7),
  book: svg('<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H19v15H5.5A1.5 1.5 0 0 0 4 20.5z"/><path d="M4 20.5v-15M9 8h6"/>', 24, 1.7),
  task: svg('<rect x="5" y="4" width="14" height="17" rx="3"/><path d="M9 4V3h6v1M9 11l2 2 4-4M9 17h6"/>', 22, 1.7),
  doc: svg('<path d="M14 3H7.5A2.5 2.5 0 0 0 5 5.5v13A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>', 22, 1.7),
  star: svg('<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>', 22, 1.7),
  clock: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', 22, 1.7),
  copy: svg('<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>', 19),
  mail: svg('<rect x="3.5" y="5.5" width="17" height="13" rx="3"/><path d="M4 8l8 5.5L20 8"/>', 22, 1.7),
  course: svg('<path d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5v4.2c0 1.5 2.5 2.8 5.5 2.8s5.5-1.3 5.5-2.8v-4.2"/><path d="M21.5 9.5v5.5"/>', 22, 1.7),
  clip: svg('<path d="M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.4 8.4a1.7 1.7 0 0 1-2.4-2.4l7.7-7.7"/>', 22, 1.7),
  link: svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7L11.5 6.8"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5"/>', 20, 1.8),
  check: svg('<circle cx="12" cy="12" r="9"/><path d="M8 12.3l2.7 2.7L16.2 9.5"/>', 30, 1.5),
  lens: svg('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>', 30, 1.5),
};

export const icon = (name, cls) => h("span", { class: cls, svg: name, "aria-hidden": "true" });

export const sr = (text) => h("span", { class: "sr-only" }, text);

const liveRegions = {};
let announceTimers = {};

function liveRegion(priority) {
  if (liveRegions[priority]?.isConnected) return liveRegions[priority];
  const el = h("div", {
    class: "sr-only",
    role: priority === "assertive" ? "alert" : "status",
    "aria-live": priority,
    "aria-atomic": "true",
  });
  document.body.append(el);
  liveRegions[priority] = el;
  return el;
}

export function announce(text, priority = "polite") {
  const region = liveRegion(priority);
  clearTimeout(announceTimers[priority]);
  region.textContent = "";
  if (!text) return;
  announceTimers[priority] = setTimeout(() => {
    region.textContent = text;
  }, 20);
}

let toastTimer;

export function toast(text) {
  document.querySelector(".toast")?.remove();
  clearTimeout(toastTimer);
  const el = h("div", { class: "toast", "aria-hidden": "true" }, text);
  document.body.append(el);
  announce(text, "polite");
  toastTimer = setTimeout(() => el.remove(), 2800);
}
