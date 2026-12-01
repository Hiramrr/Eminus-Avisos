// Direcciones que cruzan de un contexto a otro: páginas de Eminus y vistas de la extensión.

export const EMINUS_ORIGIN = "https://eminus.uv.mx";
export const WEB = `${EMINUS_ORIGIN}/eminus4/`;
export const COURSE_LIST = `${WEB}page/course/list`;

export function isEminus(url) {
  return String(url || "").startsWith(EMINUS_ORIGIN + "/");
}

// bridge.js lee `emx` (activity|content), `c`, `a` y `u` —no puede importar este módulo—, termina la navegación dentro de Eminus y los quita de la barra.
export function eminusURL({ courseId, activityId, unitId } = {}) {
  if (!courseId) return COURSE_LIST;
  const query = activityId
    ? { emx: "activity", c: courseId, a: activityId }
    : { emx: "content", c: courseId, u: unitId || 0 };
  return `${COURSE_LIST}?${new URLSearchParams(query)}`;
}

// app.js lee el modo (`embed`, `panel`, `tab`) y la vista (`view`, `c`, `a`, `e`, `s`).
const APP_PAGE = "src/ui/app.html";

export function appURL(params) {
  return chrome.runtime.getURL(APP_PAGE) + "?" + new URLSearchParams(params);
}
