import { course, currentCourses } from "./data.js";
import { h } from "./dom.js";

// Eminus casi siempre manda el mismo color (#1697A6) para todos los cursos; se asigna uno propio.
const PALETTE = ["#9b7be0", "#4fb3a4", "#e2856a", "#d2a93c", "#6f9ee8", "#d97aa6", "#7fb86a", "#c98a4b", "#5fa8c9", "#b98fd6"];

const SHAPES = [
  { n: 9, a: 0.075 }, // galleta
  { n: 4, a: 0.2 }, // trébol
  { sq: 4.2 }, // squircle
  { n: 6, a: 0.13 }, // flor
  { n: 12, a: 0.05 }, // sol
  { n: 5, a: 0.12 }, // pétalo
];

function shapePath({ n, a, sq }) {
  const pts = [];
  for (let i = 0; i < 180; i++) {
    const t = (i / 180) * Math.PI * 2;
    let x, y;
    if (sq) {
      const c = Math.cos(t), s = Math.sin(t);
      x = 50 + 50 * Math.sign(c) * Math.abs(c) ** (2 / sq);
      y = 50 + 50 * Math.sign(s) * Math.abs(s) ** (2 / sq);
    } else {
      const r = (50 * (1 + a * Math.cos(n * t))) / (1 + a);
      x = 50 + r * Math.cos(t - Math.PI / 2);
      y = 50 + r * Math.sin(t - Math.PI / 2);
    }
    pts.push(`${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return `M${pts.join("L")}Z`;
}

// Las formas son máscaras con imágenes data:, así que la CSP del manifest debe incluir «img-src data:»;
// si la máscara no carga, el navegador oculta el elemento completo.
export function installShapes() {
  const css = SHAPES.map((shape, i) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="${shapePath(shape)}"/></svg>`;
    const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    return `.sh-${i}{border-radius:0!important;-webkit-mask:${url} center/100% 100% no-repeat;mask:${url} center/100% 100% no-repeat}`;
  }).join("\n");
  document.head.append(Object.assign(document.createElement("style"), { textContent: css }));
}

export function courseLook(courseId) {
  let index = currentCourses().findIndex((c) => c.id === courseId);
  if (index < 0) {
    index = 0;
    for (const ch of String(courseId)) index = (index * 31 + ch.charCodeAt(0)) >>> 0;
  }
  return { color: course(courseId)?.color || PALETTE[index % PALETTE.length], shape: index % SHAPES.length };
}

export function courseBadge(courseId) {
  const { color, shape } = courseLook(courseId);
  return h("span", { class: `badge course sh-${shape}`, style: { "--c": color }, svg: "course", title: course(courseId)?.title || "", "aria-hidden": "true" });
}
