// Corre en eminus.uv.mx/eminus4 desde el inicio de la carga. Dos tareas:
// 1. Pasar a la extensión el token de la sesión web, para no pedir la contraseña.
// 2. Terminar la navegación que pidió la extensión.
//    Repite el flujo que Tareas-Eminus ya usa con el Eminus real: elegir el curso, precargar
//    actividad-principal en un iframe oculto y luego abrir actividad-detalle.
(() => {
  const NAV_KEY = "emx-nav";
  const read = () => localStorage.getItem("accessToken") || sessionStorage.getItem("accessToken") || "";

  // --- Navegación pedida por la extensión ---
  const params = new URLSearchParams(location.search);
  const nonce = params.get("emx");
  if (nonce && /^[0-9a-f-]{36}$/.test(nonce)) {
    sessionStorage.setItem(NAV_KEY, nonce);
    params.delete("emx");
    const query = params.toString();
    history.replaceState(history.state, "", location.pathname + (query ? "?" + query : "") + location.hash);
  }

  function chooseCourse(course, unit) {
    try {
      const parsed = JSON.parse(localStorage.getItem("layoutConfigNavegation") || "{}");
      parsed.config = parsed.config || {};
      parsed.config.navegation = parsed.config.navegation || {};
      parsed.config.navegation.course = { ...(parsed.config.navegation.course || {}), id: Number(course), unit: Number(unit) || 0 };
      localStorage.setItem("layoutConfigNavegation", JSON.stringify(parsed));
    } catch {
      /* Eminus cambió el formato; se abre la página tal cual */
    }
  }

  // El aplicativo de actividades guarda caché propia que a veces muestra otro curso.
  async function clearActivityCache() {
    try {
      for (const key of await caches.keys()) if (/eminus|aplicativo/i.test(key)) await caches.delete(key);
    } catch {
      /* sin acceso a la caché */
    }
    try {
      for (const reg of await navigator.serviceWorker.getRegistrations()) {
        if (reg.scope.startsWith(location.origin + "/aplicativoEminus/")) await reg.unregister();
      }
    } catch {
      /* sin service workers */
    }
  }

  function preload(url) {
    return new Promise((resolve) => {
      const frame = document.createElement("iframe");
      frame.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;border:0;left:-10px;top:-10px;";
      frame.setAttribute("aria-hidden", "true");
      frame.src = url;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        frame.remove();
        resolve();
      };
      frame.onload = () => setTimeout(finish, 500);
      frame.onerror = finish;
      (document.body || document.documentElement).append(frame);
      setTimeout(finish, 6000);
    });
  }

  let navigating = false;
  async function continueNavigation(token) {
    const pending = sessionStorage.getItem(NAV_KEY);
    // Sin sesión en la web, Eminus muestra su acceso: se continúa en cuanto aparezca el token.
    if (!pending || navigating || !/^[0-9a-f-]{36}$/.test(pending)) return;
    navigating = true;
    let result;
    try {
      result = await chrome.runtime.sendMessage({ type: "enterCourse", nonce: pending, token });
    } catch {
      navigating = false;
      return;
    }
    if (sessionStorage.getItem(NAV_KEY) === pending) sessionStorage.removeItem(NAV_KEY);
    const target = result?.target;
    if (!result?.ok || !target || read() !== token) {
      navigating = false;
      return;
    }
    if (target.kind === "content") {
      chooseCourse(target.c, target.u);
      // Se recarga para que Eminus lea el curso y la unidad elegidos.
      location.assign(location.origin + "/eminus4/page/course/content/view/unit");
      return;
    }
    chooseCourse(target.c, 0);
    await clearActivityCache();
    await preload(`${location.origin}/aplicativoEminus/actividad-principal/?courseId=${encodeURIComponent(target.c)}&_timestamp=${Date.now()}`);
    location.assign(`${location.origin}/aplicativoEminus/actividad-detalle/${encodeURIComponent(target.a)}?courseId=${encodeURIComponent(target.c)}&_cb=${Date.now()}`);
  }

  // --- Sesión ---
  let last = "";
  const send = () => {
    const token = read();
    if (!token) return;
    if (token !== last) {
      last = token;
      try {
        const retry = () => setTimeout(() => { if (last === token) last = ""; }, 30_000);
        chrome.runtime.sendMessage({ type: "webToken", token }).then((result) => {
          if (!result?.ok && !["invalid", "signedOut", "forbidden"].includes(result?.kind)) retry();
        }, retry);
      } catch {
        /* la extensión se recargó: esta pestaña ya no tiene contexto */
      }
    }
    continueNavigation(token);
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", send, { once: true });
  else send();
  window.addEventListener("storage", (e) => {
    if (!e.key || e.key === "accessToken") send();
  });
  // Iniciar sesión en la misma pestaña no dispara «storage»: se revisa unos segundos y luego cada medio minuto.
  let ticks = 0;
  const loop = () => {
    send();
    ticks += 1;
    setTimeout(loop, ticks < 60 ? 2000 : 30000);
  };
  setTimeout(loop, 2000);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && send());
})();
