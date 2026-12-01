import { clock, countdown, urgency } from "../lib/format.js";
import { h } from "./dom.js";

export function meter(start, deadline, style) {
  return h(
    "div",
    { class: "meter", style },
    h("i", { class: "done", "data-start": start, "data-deadline": deadline, "data-fmt": "bar" }),
    h("span", { class: "rest" }),
    h("span", { class: "stop" }),
  );
}

export function bigCountdown(deadline) {
  return h("div", { class: "big", "data-deadline": deadline, "data-fmt": "big", role: "timer" });
}

export function tickClocks(root) {
  const now = Date.now();
  for (const el of root.querySelectorAll("[data-deadline]")) {
    const deadline = Number(el.dataset.deadline);
    const fmt = el.dataset.fmt;
    if (fmt === "value") {
      el.textContent = countdown(deadline, now);
      el.className = `value is-${urgency(deadline, now)}`;
    } else if (fmt === "big") {
      const { d, h: hh, m, s } = clock(deadline, now);
      const parts = d ? [[d, "d"], [hh, "h"], [m, "min"]] : hh ? [[hh, "h"], [m, "min"], [s, "s"]] : [[m, "min"], [s, "s"]];
      el.replaceChildren(
        ...parts.flatMap(([v, u], i) => [h("b", { class: u === "s" ? "sec" : null }, i ? String(v).padStart(2, "0") : String(v)), h("i", {}, u)]),
      );
      el.setAttribute("aria-label", deadline > now ? `Faltan ${countdown(deadline, now)}` : "Vencida");
    } else if (fmt === "bar" || fmt === "pct") {
      const start = Number(el.dataset.start);
      const pct = Math.min(100, Math.max(0, ((now - start) / (deadline - start)) * 100));
      if (fmt === "bar") el.style.width = pct.toFixed(1) + "%";
      else el.textContent = `${Math.floor(pct)} % del plazo`;
    }
  }
}
