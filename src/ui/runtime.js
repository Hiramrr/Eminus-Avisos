import { Eminus, EminusError } from "../lib/api.js";
import { COURSE_LIST } from "../lib/links.js";
import { toast } from "./dom.js";

export const params = new URLSearchParams(location.search);
// popup: el de la barra · panel: panel lateral · tab: pestaña completa · embed: panel flotante dentro de Eminus.
export const mode = window.top !== window ? "embed" : params.has("panel") ? "panel" : params.has("tab") ? "tab" : "popup";

export function send(msg) {
  return chrome.runtime.sendMessage(msg).catch((error) => ({ ok: false, message: error.message }));
}

export async function api() {
  const { token } = await send({ type: "token" });
  if (!token) throw new EminusError("signedOut");
  return new Eminus(token);
}

// El service worker reutiliza la pestaña de Eminus si ya está abierta; si no, abre una nueva.
async function navigateEminus(message) {
  const res = await send(message);
  if (res?.ok === false) toast((message.type === "openInEminus" && res.message) || "No se pudo abrir Eminus");
  else if (mode === "popup") window.close();
}

export function openWeb(url = COURSE_LIST) {
  navigateEminus({ type: "navigate", url });
}

export function openInEminus(target) {
  navigateEminus({ type: "openInEminus", ...target });
}
