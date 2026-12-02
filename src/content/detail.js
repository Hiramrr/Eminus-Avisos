// En la página de una actividad abierta desde la extensión (fuera del marco de Eminus),
// un botón flotante para volver a Eminus.
(async () => {
  if (window.top !== window || document.getElementById("emx-back")) return;
  const [{ COURSE_LIST }, { setFloatTokens }] = await Promise.all([import(chrome.runtime.getURL("src/lib/links.js")), import(chrome.runtime.getURL("src/lib/themes.js"))]);
  const FONT_URL = chrome.runtime.getURL("src/ui/fonts/GoogleSansFlex.woff2");
  const host = document.createElement("div");
  host.id = "emx-back";
  host.style.cssText = "all:initial;position:fixed;z-index:2147483646;left:20px;bottom:20px;";
  const root = host.attachShadow({ mode: "closed" });
  root.innerHTML = `
<style>
  @font-face { font-family: "EMX Sans"; src: url("${FONT_URL}") format("woff2"); font-weight: 400 700; }
  a { all: unset; cursor: pointer; display: flex; align-items: center; gap: 8px; height: 48px; padding: 0 20px 0 14px;
      border-radius: 24px; background: var(--emx-accent, #d5f26a); color: var(--emx-on-accent, #1a1f08); font: 600 15px/1 "EMX Sans", system-ui, sans-serif;
      box-shadow: 0 8px 24px rgba(20, 8, 30, .28), 0 1px 3px rgba(20, 8, 30, .2); }
  a:hover { transform: translateY(-1px); }
  a:focus-visible { outline: 3px solid var(--emx-soft, #dcc7f4); outline-offset: 3px; }
  @media (prefers-reduced-motion: reduce) { a:hover { transform: none; } }
  @media (forced-colors: active) { a { border: 2px solid ButtonText; } }
</style>
<a href="${COURSE_LIST}">
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>
  Volver a Eminus
</a>`;
  (document.body || document.documentElement).append(host);
  chrome.runtime.sendMessage({ type: "getFloatTheme" }).then((theme) => setFloatTokens(host, theme)).catch(() => {});
})();
