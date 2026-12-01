// Corre en eminus.uv.mx/eminus4 desde el inicio de la carga. Dos tareas:
// 1. Pasar a la extensión el token de la sesión web, para no pedir la contraseña.
// 2. Terminar la navegación que pidió la extensión (?emx=activity|content&c=…&a=…&u=…).
//    Repite el flujo que Tareas-Eminus ya usa con el Eminus real: elegir el curso, precargar
//    actividad-principal en un iframe oculto y luego abrir actividad-detalle.
(() => {
  const NAV_KEY = "emx-nav";
  const NAV_TTL = 5 * 60_000;
  const read = () => localStorage.getItem("accessToken") || sessionStorage.getItem("accessToken") || "";

  // --- Navegación pedida por la extensión ---
  // Los parámetros los arma eminusURL() en src/lib/links.js; `kind` llega a enterCourse() en src/lib/api.js.
  const params = new URLSearchParams(location.search);
  const kind = params.get("emx");
  if (kind === "activity" || kind === "content") {
    const target = { kind, c: params.get("c"), a: params.get("a"), u: params.get("u"), ts: Date.now() };
    if (/^\d+$/.test(target.c || "")) sessionStorage.setItem(NAV_KEY, JSON.stringify(target));
    ["emx", "c", "a", "u"].forEach((k) => params.delete(k));
    const query = params.toString();
    history.replaceState(history.state, "", location.pathname + (query ? "?" + query : "") + location.hash);
  }

  function pendingTarget() {
    try {
      const target = JSON.parse(sessionStorage.getItem(NAV_KEY) || "null");
      if (target && Date.now() - target.ts < NAV_TTL) return target;
    } catch {
      /* valor dañado */
    }
    sessionStorage.removeItem(NAV_KEY);
    return null;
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
      for (const reg of await navigator.serviceWorker.getRegistrations()) if (/aplicativo/i.test(reg.scope)) await reg.unregister();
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
  async function continueNavigation() {
    const target = pendingTarget();
    // Sin sesión en la web, Eminus muestra su acceso: se continúa en cuanto aparezca el token.
    if (!target || navigating || !read()) return;
    navigating = true;
    sessionStorage.removeItem(NAV_KEY);
    // Elegir el curso en el servidor con la sesión de esta página, como hace la web al entrar a un curso.
    try {
      await chrome.runtime.sendMessage({ type: "enterCourse", courseId: target.c, kind: target.kind, token: read() });
    } catch {
      /* sin respuesta de la extensión: se intenta igual */
    }
    if (target.kind === "content") {
      chooseCourse(target.c, target.u);
      // Se recarga para que Eminus lea el curso y la unidad elegidos.
      location.assign(location.origin + "/eminus4/page/course/content/view/unit");
      return;
    }
    if (!/^\d+$/.test(target.a || "")) return;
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
        chrome.runtime.sendMessage({ type: "webToken", token }).catch(() => {});
      } catch {
        /* la extensión se recargó: esta pestaña ya no tiene contexto */
      }
    }
    continueNavigation();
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
