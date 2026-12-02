// Direcciones que cruzan de un contexto a otro: páginas de Eminus y vistas de la extensión.

export const EMINUS_ORIGIN = "https://eminus.uv.mx";
export const WEB = `${EMINUS_ORIGIN}/eminus4/`;
export const COURSE_LIST = `${WEB}page/course/list`;

export function isEminus(url) {
  if (typeof url !== "string") return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.origin === EMINUS_ORIGIN && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

// app.js lee el modo (`embed`, `panel`, `tab`) y la vista (`view`, `c`, `a`, `e`, `s`).
export const APP_PAGE = "src/ui/app.html";

export function appURL(params) {
  return chrome.runtime.getURL(APP_PAGE) + "?" + new URLSearchParams(params);
}
