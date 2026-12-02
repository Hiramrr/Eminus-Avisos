import { size } from "../lib/format.js";
import { elementBadge } from "./components.js";
import { h, icon, toast } from "./dom.js";
import { api } from "./runtime.js";

export function filesList(list) {
  return h(
    "div",
    { class: "items" },
    list.map((f) => {
      const dot = f.name.lastIndexOf(".");
      const ext = dot > 0 && f.name.length - dot <= 5 ? f.name.slice(dot + 1) : "";
      const info = [ext.toUpperCase(), size(f.size)].filter(Boolean).join(" · ");
      const btn = h(
        "button",
        { class: "file", title: `Descargar ${f.name}`, "aria-label": `Descargar ${f.name}${info ? `, ${info}` : ""}` },
        elementBadge(),
        h("span", { class: "name" }, h("span", {}, f.name), info ? h("small", {}, info) : null),
        icon("download", "dl"),
      );
      btn.onclick = () => download(f, btn);
      return btn;
    }),
  );
}

async function download(file, el) {
  if (el.classList.contains("busy")) return;
  el.classList.add("busy");
  el.setAttribute("aria-busy", "true");
  el.setAttribute("aria-disabled", "true");
  try {
    const blob = await (await api()).download(file.url);
    const url = URL.createObjectURL(blob);
    const a = h("a", { href: url, download: file.name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    toast(`Descargando ${file.name}`);
  } catch (error) {
    toast(error.message || "No se pudo descargar");
  } finally {
    el.classList.remove("busy");
    el.removeAttribute("aria-busy");
    el.removeAttribute("aria-disabled");
  }
}
