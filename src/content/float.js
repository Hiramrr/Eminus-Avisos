// Botón flotante en Eminus: una píldora con el tiempo que falta para la siguiente entrega.
// Al pulsarla abre la interfaz de la extensión en un panel flotante (iframe de la extensión).
(() => {
  if (window.top !== window || document.getElementById("emx-float")) return;

  const PANEL_URL = chrome.runtime.getURL("src/ui/app.html?embed=1");
  const FONT_URL = chrome.runtime.getURL("src/ui/fonts/GoogleSansFlex.woff2");
  const DAY = 86_400_000;
  const DEFAULT_SIZE = { w: 392, h: 596 };
  const MIN = { w: 340, h: 420 };

  const host = document.createElement("div");
  host.id = "emx-float";
  host.style.cssText = "all:initial;position:fixed;z-index:2147483646;right:20px;bottom:20px;";
  const root = host.attachShadow({ mode: "closed" });
  root.innerHTML = `
<style>
  @font-face { font-family: "EMX Sans"; src: url("${FONT_URL}") format("woff2"); font-weight: 400 800; font-stretch: 75% 125%; }
  :host { all: initial; }
  * { box-sizing: border-box; }
  .wrap { display: flex; flex-direction: column; align-items: flex-end; gap: 12px; font-family: "EMX Sans", system-ui, sans-serif; }
  .panel {
    position: relative; width: 392px; height: 596px; max-width: calc(100vw - 40px); max-height: calc(100vh - 100px);
    transform-origin: bottom right; transition: transform .45s cubic-bezier(.34, 1.56, .64, 1), opacity .2s ease;
  }
  .sheet {
    width: 100%; height: 100%; border-radius: 32px; overflow: hidden; background: #1b1420;
    box-shadow: 0 18px 50px rgba(20, 8, 30, .35), 0 2px 8px rgba(20, 8, 30, .2);
    transition: border-radius .45s cubic-bezier(.34, 1.56, .64, 1);
  }
  .panel[hidden] { display: block; visibility: hidden; opacity: 0; transform: scale(.6) translate(30px, 40px); pointer-events: none; }
  .panel[hidden] .sheet { border-radius: 60px; }
  .sheet iframe { display: block; width: 100%; height: 100%; border: 0; background: transparent; }
  .panel.resizing iframe { pointer-events: none; }
  .panel.resizing { transition: none; user-select: none; }
  /* Bordes y esquina para cambiar el tamaño (el panel crece hacia arriba y a la izquierda). */
  .edge { position: absolute; z-index: 2; }
  .edge.left { left: -5px; top: 28px; bottom: 28px; width: 10px; cursor: ew-resize; }
  .edge.top { top: -5px; left: 28px; right: 28px; height: 10px; cursor: ns-resize; }
  /* En la esquina redondeada, fuera del contenido. */
  .grip {
    position: absolute; z-index: 3; left: -9px; top: -9px; width: 28px; height: 28px; border-radius: 14px;
    display: grid; place-items: center; cursor: nwse-resize; color: #cdbfd3; background: rgba(51, 40, 58, .85);
    opacity: 0; transition: opacity .2s, transform .35s cubic-bezier(.34, 1.56, .64, 1), border-radius .35s;
  }
  .panel:hover .grip, .grip:focus-visible, .panel.resizing .grip { opacity: 1; }
  .grip { box-shadow: 0 2px 8px rgba(20, 8, 30, .3); }
  .grip:hover, .panel.resizing .grip { transform: scale(1.15); border-radius: 9px; background: #dcc7f4; color: #2b1742; }
  .grip:focus-visible { outline: 3px solid #dcc7f4; outline-offset: 2px; }
  .pill {
    all: unset; cursor: pointer; display: flex; align-items: center; gap: 10px; height: 52px; padding: 0 20px 0 8px;
    border-radius: 26px; background: #d5f26a; color: #1a1f08; font: 600 15px/1 "EMX Sans", system-ui, sans-serif;
    font-variant-numeric: tabular-nums; box-shadow: 0 8px 24px rgba(20, 8, 30, .28), 0 1px 3px rgba(20, 8, 30, .2);
    transition: transform .4s cubic-bezier(.34, 1.56, .64, 1), border-radius .45s cubic-bezier(.34, 1.56, .64, 1), background .3s;
    position: relative; white-space: nowrap;
  }
  .pill:hover { transform: translateY(-2px); border-radius: 18px; }
  .pill:active { transform: scale(.92); }
  .pill.urgent { background: #ffb4a6; color: #3d0a05; }
  .pill.urgent .count { box-shadow: 0 0 0 2px #ffb4a6; }
  .mark { transition: transform .5s cubic-bezier(.34, 1.56, .64, 1), border-radius .5s cubic-bezier(.34, 1.56, .64, 1); }
  .pill:hover .mark { transform: rotate(-12deg); border-radius: 50%; }
  .pill.open .mark { transform: scale(.9); border-radius: 50%; background: rgba(26, 31, 8, .18); }
  .pill:focus-visible { outline: 3px solid #dcc7f4; outline-offset: 3px; }
  .pill.only { padding: 0 8px; }
  .pill.open { border-radius: 18px; }
  .mark { width: 36px; height: 36px; border-radius: 14px; display: grid; place-items: center; background: rgba(26, 31, 8, .1); }
  .txt { display: flex; flex-direction: column; gap: 3px; }
  .txt small { font-size: 11px; font-weight: 500; opacity: .7; }
  .txt span { font-weight: 800; font-stretch: 110%; font-size: 16px; }
  .count {
    position: absolute; top: -6px; right: -4px; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px;
    background: #2b1742; color: #dcc7f4; font: 700 12px/22px "EMX Sans", system-ui, sans-serif; text-align: center;
    box-shadow: 0 0 0 2px #d5f26a;
  }
  @media (max-width: 480px) { .panel { width: calc(100vw - 24px); } }
  @media (prefers-reduced-motion: reduce) { .panel, .pill { transition: none; } }
</style>
<div class="wrap">
  <div class="panel" hidden role="dialog" aria-label="Eminus Avisos">
    <div class="sheet"></div>
    <div class="edge left" data-dir="w"></div>
    <div class="edge top" data-dir="n"></div>
    <button class="grip" type="button" data-dir="nw" aria-label="Cambiar tamaño del panel. Arrastra, o usa las flechas; doble clic restablece" title="Arrastra para cambiar el tamaño · doble clic restablece">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M4 10V4h6M4 4l7 7M20 14v6h-6M20 20l-7-7"/></svg>
    </button>
  </div>
  <button class="pill only" type="button" aria-expanded="false" aria-label="Abrir Eminus Avisos">
    <span class="mark" aria-hidden="true">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="7.5"/><path d="M12 13V9M10 2.5h4"/></svg>
    </span>
    <span class="txt" hidden></span>
  </button>
</div>`;

  const panel = root.querySelector(".panel");
  const pill = root.querySelector(".pill");
  const txt = root.querySelector(".txt");
  let frame = null;
  let state = {};

  function countdown(left) {
    if (left <= 0) return "Vencida";
    const min = Math.floor(left / 60000);
    if (min < 60) return `${Math.max(1, min)} min`;
    const h = Math.floor(min / 60);
    if (left < DAY) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
    const d = Math.floor(left / DAY);
    const hh = Math.floor((left % DAY) / 3_600_000);
    return d < 7 && hh ? `${d} d ${hh} h` : `${d} d`;
  }

  function paint() {
    const now = Date.now();
    const acts = state.data?.activities || [];
    const next = acts.filter((a) => !a.submitted && a.deadline > now).sort((a, b) => a.deadline - b.deadline)[0];
    const unread = (state.feed || []).filter((e) => !e.read).length;
    pill.querySelector(".count")?.remove();
    if (unread) {
      const c = document.createElement("span");
      c.className = "count";
      c.textContent = unread > 99 ? "99+" : String(unread);
      pill.append(c);
    }
    if (next) {
      const left = next.deadline - now;
      txt.hidden = false;
      txt.replaceChildren();
      const big = document.createElement("span");
      big.textContent = countdown(left);
      const small = document.createElement("small");
      small.textContent = "siguiente entrega";
      txt.append(big, small);
      pill.classList.remove("only");
      pill.classList.toggle("urgent", left < DAY);
      pill.setAttribute("aria-label", `Siguiente entrega en ${countdown(left)}. Abrir Eminus Avisos`);
    } else {
      txt.hidden = true;
      pill.classList.add("only");
      pill.classList.remove("urgent");
      pill.setAttribute("aria-label", "Abrir Eminus Avisos");
    }
  }

  function open() {
    if (!frame) {
      frame = document.createElement("iframe");
      frame.src = PANEL_URL;
      frame.title = "Eminus Avisos";
      frame.allow = "clipboard-write";
      panel.querySelector(".sheet").append(frame);
    }
    panel.hidden = false;
    pill.classList.add("open");
    pill.setAttribute("aria-expanded", "true");
  }

  function close() {
    panel.hidden = true;
    pill.classList.remove("open");
    pill.setAttribute("aria-expanded", "false");
  }

  pill.addEventListener("click", () => (panel.hidden ? open() : close()));
  document.addEventListener("keydown", (e) => e.key === "Escape" && !panel.hidden && close());
  // Clic fuera del panel lo cierra.
  document.addEventListener("pointerdown", (e) => !panel.hidden && !e.composedPath().includes(host) && close(), true);
  window.addEventListener("message", (e) => {
    if (frame && e.source === frame.contentWindow && e.data?.emx === "close") close();
  });

  // ---------- Cambiar el tamaño ----------
  let size = { ...DEFAULT_SIZE };
  const clamp = ({ w, h }) => ({
    w: Math.round(Math.min(Math.max(w, MIN.w), window.innerWidth - 40)),
    h: Math.round(Math.min(Math.max(h, MIN.h), window.innerHeight - 100)),
  });
  function applySize(next, save) {
    size = clamp(next);
    panel.style.width = size.w + "px";
    panel.style.height = size.h + "px";
    if (save) chrome.storage.local.set({ floatSize: size }).catch(() => {});
  }
  chrome.storage.local.get("floatSize").then(({ floatSize }) => floatSize && applySize(floatSize)).catch(() => {});
  window.addEventListener("resize", () => applySize(size));

  for (const handle of panel.querySelectorAll("[data-dir]")) {
    handle.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const dir = handle.dataset.dir;
      const start = { x: e.clientX, y: e.clientY, ...size };
      handle.setPointerCapture(e.pointerId);
      panel.classList.add("resizing");
      const move = (ev) =>
        applySize({
          w: dir.includes("w") ? start.w + (start.x - ev.clientX) : start.w,
          h: dir.includes("n") ? start.h + (start.y - ev.clientY) : start.h,
        });
      const up = () => {
        panel.classList.remove("resizing");
        handle.removeEventListener("pointermove", move);
        applySize(size, true);
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up, { once: true });
      handle.addEventListener("pointercancel", up, { once: true });
    });
  }
  const grip = panel.querySelector(".grip");
  grip.addEventListener("dblclick", () => applySize(DEFAULT_SIZE, true));
  grip.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 60 : 20;
    const delta = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (!delta) return;
    e.preventDefault();
    applySize({ w: size.w + delta[0], h: size.h + delta[1] }, true);
  });

  async function load() {
    try {
      state = await chrome.storage.local.get(["session", "data", "feed", "settings"]);
    } catch {
      return; // la extensión se recargó
    }
    const visible = !!state.session && state.settings?.floating !== false;
    if (visible && !host.isConnected) (document.body || document.documentElement).append(host);
    if (!visible && host.isConnected) {
      close();
      host.remove();
    }
    paint();
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && (changes.session || changes.data || changes.feed || changes.settings)) load();
  });
  // Eminus es una SPA: si su código reemplaza el body, se vuelve a colocar el botón.
  new MutationObserver(() => {
    if (state.session && state.settings?.floating !== false && !host.isConnected) document.body?.append(host);
  }).observe(document.documentElement, { childList: true });
  setInterval(paint, 30_000);
  load();
})();
