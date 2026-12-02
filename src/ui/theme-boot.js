// Script clásico y síncrono: aplica la paleta guardada antes del primer pintado para evitar un destello de colores.
// La clave coincide con THEME_CACHE_KEY de src/lib/themes.js; settings.js la actualiza en cada render.
try {
  const saved = JSON.parse(localStorage.getItem("emx-theme") || "null");
  if (saved?.palette) document.documentElement.dataset.palette = saved.palette;
  // Tema propio: su CSS generado viaja en la misma caché (el id coincide con STYLE_ID de settings.js).
  if (typeof saved?.css === "string" && saved.css) {
    const style = document.createElement("style");
    style.id = "emx-custom-palettes";
    style.textContent = saved.css;
    document.head.append(style);
  }
  if (saved?.theme === "light" || saved?.theme === "dark") document.documentElement.dataset.theme = saved.theme;
} catch {}
