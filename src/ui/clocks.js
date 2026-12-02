import { clock, countdown, urgency } from "../lib/format.js";
import { h, sr } from "./dom.js";

export function meter(start, deadline, style) {
  return h(
    "div",
    { class: "meter", style, "aria-hidden": "true" },
    h("i", { class: "done", "data-start": start, "data-deadline": deadline, "data-fmt": "bar" }),
    h("span", { class: "rest" }),
    h("span", { class: "stop" }),
  );
}

export function bigCountdown(deadline, { timer = true } = {}) {
  return h("div", { class: "big", "data-deadline": deadline, "data-fmt": "big", role: timer ? "timer" : null });
}

function spokenCountdown(deadline, now) {
  if (deadline <= now) return "Vencida";
  const text = countdown(deadline, now)
    .replace(/\b1 d\b/g, "1 día")
    .replace(/\bd\b/g, "días")
    .replace(/\b1 h\b/g, "1 hora")
    .replace(/\bh\b/g, "horas")
    .replace(/\b1 min\b/g, "1 minuto")
    .replace(/\bmin\b/g, "minutos");
  return `${/^1\b/.test(text) ? "Falta" : "Faltan"} ${text}`;
}

export function tickClocks(root) {
  const now = Date.now();
  for (const el of root.querySelectorAll("[data-deadline]")) {
    const deadline = Number(el.dataset.deadline);
    const fmt = el.dataset.fmt;
    if (fmt === "value") {
      const text = countdown(deadline, now);
      const cls = `value is-${urgency(deadline, now)}`;
      if (el.dataset.clockKey !== text) {
        el.dataset.clockKey = text;
        el.replaceChildren(h("span", { "aria-hidden": "true" }, text), sr(spokenCountdown(deadline, now)));
      }
      if (el.className !== cls) el.className = cls;
    } else if (fmt === "big") {
      const { d, h: hh, m, s } = clock(deadline, now);
      const parts = d ? [[d, "d"], [hh, "h"], [m, "min"]] : hh ? [[hh, "h"], [m, "min"], [s, "s"]] : [[m, "min"], [s, "s"]];
      const key = parts.map(([v, u]) => `${v}${u}`).join(":");
      if (el.dataset.clockKey !== key) {
        el.dataset.clockKey = key;
        const label = spokenCountdown(deadline, now);
        el.replaceChildren(
          ...parts.flatMap(([v, u], i) => [
            h("b", { class: u === "s" ? "sec" : null, "aria-hidden": "true" }, i ? String(v).padStart(2, "0") : String(v)),
            h("i", { "aria-hidden": "true" }, u),
          ]),
          el.getAttribute("role") === "timer" ? null : sr(label),
        );
        if (el.getAttribute("role") === "timer") el.setAttribute("aria-label", label);
      }
    } else if (fmt === "bar" || fmt === "pct") {
      const start = Number(el.dataset.start);
      const pct = Math.min(100, Math.max(0, ((now - start) / (deadline - start)) * 100));
      if (fmt === "bar") {
        const width = pct.toFixed(1) + "%";
        if (el.style.width !== width) el.style.width = width;
      } else {
        const text = `${Math.floor(pct)} % del plazo`;
        if (el.textContent !== text) el.textContent = text;
      }
    }
  }
}
