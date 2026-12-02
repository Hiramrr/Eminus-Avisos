// Es un content script clásico: las reglas compartidas se importan como módulos de la extensión.
(async () => {
  if (window.top !== window || document.getElementById("emx-float")) return;
  const lib = (path) => import(chrome.runtime.getURL(`src/lib/${path}`));
  const [{ countdown, urgency }, { countLabel }, { appURL }, { addRipples, setMotionTokens }, { MARK_PATH, setFloatTokens }] = await Promise.all([
    lib("format.js"),
    lib("model.js"),
    lib("links.js"),
    lib("motion.js"),
    lib("themes.js"),
  ]);

  const PANEL_URL = appURL({ embed: "1" });
  const FONT_URL = chrome.runtime.getURL("src/ui/fonts/GoogleSansFlex.woff2");
  const EXTENSION_ORIGIN = chrome.runtime.getURL("").slice(0, -1);
  const DEFAULT_SIZE = { w: 392, h: 596 };
  const MIN = { w: 340, h: 420 };
  const BIG_MAX_W = 960;

  const host = document.createElement("div");
  host.id = "emx-float";
  host.style.cssText = "all:initial;position:fixed;z-index:2147483646;right:20px;bottom:20px;pointer-events:none;";
  setMotionTokens(host);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => setFloatTokens(host, state));
  const root = host.attachShadow({ mode: "closed" });
  root.innerHTML = `
<style>
  @font-face { font-family: "EMX Sans"; src: url("${FONT_URL}") format("woff2"); font-weight: 400 800; font-stretch: 75% 125%; }
  :host { all: initial; }
  * { box-sizing: border-box; }
  .wrap { display: flex; flex-direction: column; align-items: flex-end; gap: 12px; font-family: "EMX Sans", system-ui, sans-serif; }
  .panel {
    position: relative; width: 392px; height: 596px; max-width: calc(100vw - 40px); max-height: calc(100vh - 100px);
    transform-origin: bottom right; transition: transform var(--motion-spatial), opacity var(--motion-effect);
  }
  .panel:not([hidden]) :is(.sheet, .edge, .grip) { pointer-events: auto; }
  .sheet {
    width: 100%; height: 100%; border-radius: 32px; overflow: hidden; background: var(--emx-sheet);
    transition: border-radius var(--motion-spatial), background var(--motion-effect-fast);
    box-shadow: 0 18px 50px rgba(20, 8, 30, .35), 0 2px 8px rgba(20, 8, 30, .2);
  }
  .panel[hidden] {
    display: block; visibility: hidden; opacity: 0; transform: translate(12px, 24px) scale(.83);
    transition: transform var(--motion-effect), opacity var(--motion-effect-fast), visibility 0s 185ms;
  }
  .panel[hidden] .sheet { border-radius: 56px; transition: border-radius var(--motion-effect); }
  .sheet iframe { display: block; width: 100%; height: 100%; border: 0; background: transparent; }
  .panel.resizing iframe { pointer-events: none; }
  .panel.resizing { transition: none; user-select: none; }
  .panel.sizing { transition: width var(--motion-spatial), height var(--motion-spatial), transform var(--motion-spatial), opacity var(--motion-effect); }
  .grip .shrink, .grip.big .grow { display: none; }
  .grip.big .shrink { display: inline; }
  .edge { position: absolute; z-index: 2; }
  .edge.left { left: -5px; top: 28px; bottom: 28px; width: 10px; cursor: ew-resize; }
  .edge.top { top: -5px; left: 28px; right: 28px; height: 10px; cursor: ns-resize; }
  .grip {
    position: absolute; z-index: 3; left: -9px; top: -9px; width: 28px; height: 28px; border-radius: 14px;
    display: grid; place-items: center; cursor: nwse-resize; color: var(--emx-soft); background: color-mix(in srgb, var(--emx-on-soft) 85%, transparent);
    opacity: 0; transition: opacity var(--motion-effect-fast), transform var(--motion-fast), border-radius var(--motion-fast);
  }
  .panel:hover .grip, .grip:focus-visible, .panel.resizing .grip { opacity: 1; }
  .grip { box-shadow: 0 2px 8px rgba(20, 8, 30, .3); }
  .grip:hover, .panel.resizing .grip { transform: scale(1.15); border-radius: 9px; background: var(--emx-soft); color: var(--emx-on-soft); }
  .grip:focus-visible { outline: 3px solid var(--emx-soft); outline-offset: 2px; }
  .pill {
    all: unset; cursor: pointer; display: flex; align-items: center; gap: 10px; height: 52px; padding: 0 20px 0 8px;
    border-radius: 26px; background: var(--emx-accent); color: var(--emx-on-accent); font: 600 15px/1 "EMX Sans", system-ui, sans-serif;
    font-variant-numeric: tabular-nums; box-shadow: 0 8px 24px rgba(20, 8, 30, .28), 0 1px 3px rgba(20, 8, 30, .2);
    transition: transform var(--motion-fast), border-radius var(--motion-fast), background var(--motion-effect-fast);
    position: relative; white-space: nowrap; pointer-events: auto;
  }
  .pill:hover { transform: translateY(-2px); border-radius: 18px; }
  .pill:active { transform: scale(.92); }
  .pill.urgent { background: #ffb4a6; color: #3d0a05; }
  .pill.urgent .count { box-shadow: 0 0 0 2px #ffb4a6; }
  .mark { transition: transform var(--motion-fast), border-radius var(--motion-fast); }
  .pill:hover .mark { transform: rotate(-12deg); border-radius: 50%; }
  .pill.open .mark { transform: scale(.9); border-radius: 50%; }
  .pill:focus-visible { outline: 3px solid var(--emx-soft); outline-offset: 3px; }
  .pill.only { padding: 0 8px; }
  .pill.open { border-radius: 18px; }
  /* El fondo del ícono es la propia caja: así la figura no se recorta cuando la forma cambia. */
  .mark { width: 36px; height: 36px; border-radius: 11px; display: block; flex: none; overflow: hidden; background: var(--emx-mark-tile, #1b1420); color: var(--emx-mark, #d5f26a); }
  .mark svg { display: block; width: 100%; height: 100%; }
  .txt { display: flex; flex-direction: column; gap: 3px; }
  .txt small { font-size: 11px; font-weight: 500; opacity: .7; }
  .txt span { font-weight: 800; font-stretch: 110%; font-size: 16px; }
  .count {
    position: absolute; top: -6px; right: -4px; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px;
    background: var(--emx-on-soft); color: var(--emx-soft); font: 700 12px/22px "EMX Sans", system-ui, sans-serif; text-align: center;
    box-shadow: 0 0 0 2px var(--emx-accent);
  }
  @media (max-width: 480px) { .panel { width: calc(100vw - 24px); } }
  @media (prefers-reduced-motion: reduce) {
    .panel, .panel[hidden], .panel.sizing, .sheet, .panel[hidden] .sheet, .grip, .pill, .mark { transition: none; }
    .motion-ripple { display: none; }
  }
  @media (forced-colors: active) {
    .sheet, .pill, .grip, .count { border: 1px solid ButtonBorder; }
    .pill, .grip { border-width: 2px; border-color: ButtonText; }
    .count { forced-color-adjust: none; background: Highlight; color: HighlightText; border-color: Highlight; }
  }
</style>
<div class="wrap">
  <div id="emx-panel" class="panel" hidden inert role="dialog" aria-modal="false" aria-label="Eminus Avisos">
    <div class="sheet"></div>
    <div class="edge left" data-dir="w"></div>
    <div class="edge top" data-dir="n"></div>
    <button class="grip" type="button" data-dir="nw">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true" focusable="false"><path class="grow" d="M4 10V4h6M4 4l7 7M20 14v6h-6M20 20l-7-7"/><path class="shrink" d="M10 4v6H4M10 10L3 3M14 20v-6h6M14 14l7 7"/></svg>
    </button>
  </div>
  <button class="pill only" type="button" aria-expanded="false" aria-controls="emx-panel" aria-label="Abrir Eminus Avisos">
    <span class="mark" aria-hidden="true"><svg viewBox="4 4 120 120" focusable="false"><path fill="currentColor" d="${MARK_PATH}"/></svg></span>
    <span class="txt" hidden></span>
  </button>
</div>`;

  const panel = root.querySelector(".panel");
  const pill = root.querySelector(".pill");
  const txt = root.querySelector(".txt");
  addRipples(root, ".pill");
  let frame = null;
  let frameReady = false;
  let state = {};
  const shown = () => !!state.shown;

  function pillLabel(countdownText) {
    const parts = [];
    if (state.count) parts.push(`${state.count} ${state.count === 1 ? "aviso pendiente" : "avisos pendientes"}`);
    if (countdownText) parts.push(`Siguiente entrega en ${countdownText}`);
    parts.push(panel.hidden ? "Abrir Eminus Avisos" : "Cerrar Eminus Avisos");
    return parts.join(". ");
  }

  function paint() {
    const now = Date.now();
    const { count, deadline } = state;
    pill.querySelector(".count")?.remove();
    if (count) {
      const c = document.createElement("span");
      c.className = "count";
      c.setAttribute("aria-hidden", "true");
      c.textContent = countLabel(count);
      pill.append(c);
    }
    if (deadline > now) {
      txt.hidden = false;
      txt.replaceChildren();
      const big = document.createElement("span");
      big.textContent = countdown(deadline, now);
      const small = document.createElement("small");
      small.textContent = "siguiente entrega";
      txt.append(big, small);
      pill.classList.remove("only");
      pill.classList.toggle("urgent", urgency(deadline, now) === "high");
      pill.setAttribute("aria-label", pillLabel(big.textContent));
    } else {
      txt.hidden = true;
      pill.classList.add("only");
      pill.classList.remove("urgent");
      pill.setAttribute("aria-label", pillLabel(""));
    }
  }

  function focusFrame() {
    if (!frame || panel.hidden) return;
    frame.focus({ preventScroll: true });
    frame.contentWindow?.postMessage({ emx: "focus" }, EXTENSION_ORIGIN);
  }

  function open() {
    if (!frame) {
      frame = document.createElement("iframe");
      frame.src = PANEL_URL;
      frame.title = "Eminus Avisos";
      frame.allow = "clipboard-write";
      frame.addEventListener("load", () => {
        frameReady = true;
        focusFrame();
      }, { once: true });
      panel.querySelector(".sheet").append(frame);
    }
    panel.hidden = false;
    panel.inert = false;
    pill.classList.add("open");
    pill.setAttribute("aria-expanded", "true");
    paint();
    if (frameReady) focusFrame();
  }

  function close(forceFocus = false) {
    const restoreFocus = forceFocus || panel.contains(root.activeElement);
    panel.hidden = true;
    panel.inert = true;
    pill.classList.remove("open");
    pill.setAttribute("aria-expanded", "false");
    paint();
    if (restoreFocus) pill.focus({ preventScroll: true });
  }

  pill.addEventListener("click", () => (panel.hidden ? open() : close()));
  document.addEventListener("keydown", (e) => e.key === "Escape" && !panel.hidden && close(true));
  document.addEventListener("pointerdown", (e) => !panel.hidden && !e.composedPath().includes(host) && close(), true);
  window.addEventListener("message", (e) => {
    if (frame && e.origin === EXTENSION_ORIGIN && e.source === frame.contentWindow && e.data?.emx === "close") close(true);
  });

  // ---------- Cambiar el tamaño ----------
  const grip = panel.querySelector(".grip");
  let size = { ...DEFAULT_SIZE };
  let dragged = false;
  const clamp = ({ w, h }) => ({
    w: Math.round(Math.min(Math.max(w, MIN.w), window.innerWidth - 40)),
    h: Math.round(Math.min(Math.max(h, MIN.h), window.innerHeight - 100)),
  });
  // Tamaño ampliado: tan grande como deja la ventana, con la interfaz en columnas.
  const bigSize = () => clamp({ w: BIG_MAX_W, h: Infinity });
  const isBig = () => {
    const big = bigSize();
    const normal = clamp(DEFAULT_SIZE);
    if (big.w === normal.w && big.h === normal.h) return false; // la ventana no deja ampliar
    return size.w >= big.w - 2 && size.h >= big.h - 2;
  };
  function applySize(next, save) {
    size = clamp(next);
    panel.style.width = size.w + "px";
    panel.style.height = size.h + "px";
    const big = isBig();
    grip.classList.toggle("big", big);
    const label = big ? "Restablecer el tamaño del panel" : "Ampliar el panel";
    grip.setAttribute("aria-label", `${label}. También puedes arrastrar o usar las flechas para cambiar el tamaño`);
    grip.title = `${label} · arrastra para ajustar el tamaño`;
    if (save) chrome.runtime.sendMessage({ type: "saveFloatSize", ...size }).catch(() => {});
  }
  applySize(size);
  window.addEventListener("resize", () => applySize(grip.classList.contains("big") ? bigSize() : size));

  for (const handle of panel.querySelectorAll("[data-dir]")) {
    handle.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const dir = handle.dataset.dir;
      const start = { x: e.clientX, y: e.clientY, ...size };
      handle.setPointerCapture(e.pointerId);
      dragged = false;
      const move = (ev) => {
        if (!dragged && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return;
        dragged = true;
        panel.classList.add("resizing");
        applySize({
          w: dir.includes("w") ? start.w + (start.x - ev.clientX) : start.w,
          h: dir.includes("n") ? start.h + (start.y - ev.clientY) : start.h,
        });
      };
      const up = () => {
        panel.classList.remove("resizing");
        handle.removeEventListener("pointermove", move);
        if (dragged) applySize(size, true);
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up, { once: true });
      handle.addEventListener("pointercancel", up, { once: true });
    });
  }
  let sizingTimer;
  // Un clic (o Enter) alterna entre el tamaño normal y el ampliado; tras arrastrar, el clic se ignora.
  grip.addEventListener("click", (e) => {
    if (dragged && e.detail) {
      dragged = false;
      return;
    }
    panel.classList.add("sizing");
    clearTimeout(sizingTimer);
    sizingTimer = setTimeout(() => panel.classList.remove("sizing"), 450);
    applySize(isBig() ? DEFAULT_SIZE : bigSize(), true);
  });
  grip.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 60 : 20;
    const delta = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (!delta) return;
    e.preventDefault();
    applySize({ w: size.w + delta[0], h: size.h + delta[1] }, true);
  });

  let loadedSize = false;
  async function load() {
    try {
      const next = await chrome.runtime.sendMessage({ type: "getFloatState" });
      if (typeof next?.shown !== "boolean") return;
      state = next;
    } catch {
      return; // la extensión se recargó
    }
    if (!loadedSize) {
      loadedSize = true;
      if (state.floatSize) applySize(state.floatSize);
    }
    setFloatTokens(host, state);
    if (shown() && !host.isConnected) (document.body || document.documentElement).append(host);
    if (!shown() && host.isConnected) {
      close();
      host.remove();
    }
    paint();
  }

  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (sender.id === chrome.runtime.id && msg?.type === "floatChanged") load();
  });
  // Eminus es una SPA: si su código reemplaza el body, se vuelve a colocar el botón.
  new MutationObserver(() => {
    if (shown() && !host.isConnected) document.body?.append(host);
  }).observe(document.documentElement, { childList: true });
  setInterval(load, 30_000);
  load();
})();
