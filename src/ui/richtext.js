import { EMINUS_ORIGIN } from "../lib/links.js";

// El template evita que el navegador cargue recursos antes de que se revise el HTML.
const ALLOWED = new Set([
  "P", "BR", "B", "STRONG", "I", "EM", "U", "S", "SUB", "SUP", "UL", "OL", "LI", "BLOCKQUOTE", "PRE", "CODE",
  "H1", "H2", "H3", "H4", "H5", "H6", "TABLE", "CAPTION", "THEAD", "TBODY", "TFOOT", "TR", "TD", "TH", "HR", "SPAN", "DIV", "A", "IMG",
]);
const DROP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD", "SVG", "OBJECT", "EMBED", "FORM", "INPUT", "BUTTON", "SELECT", "TEXTAREA", "LINK", "META"]);
const SCOPES = new Set(["col", "row", "colgroup", "rowgroup"]);

function safeLink(raw) {
  if (!raw) return undefined;
  try {
    const url = new URL(String(raw).trim(), EMINUS_ORIGIN);
    if (!url.username && !url.password && ["https:", "http:", "mailto:"].includes(url.protocol)) return url.href;
  } catch {
    return undefined;
  }
}

function srOnly(text) {
  const s = document.createElement("span");
  s.className = "sr-only";
  s.textContent = text;
  return s;
}

function external(href, text) {
  const a = document.createElement("a");
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  const arrow = document.createElement("span");
  arrow.setAttribute("aria-hidden", "true");
  arrow.textContent = " ↗";
  a.append(text, arrow, srOnly(" (se abre en una pestaña nueva)"));
  return a;
}

function copy(node, out) {
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      out.append(child.textContent);
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE || child.namespaceURI !== "http://www.w3.org/1999/xhtml") continue;
    const tag = child.tagName;
    if (DROP.has(tag)) continue;
    if (tag === "IFRAME" || tag === "VIDEO" || tag === "AUDIO") {
      const href = safeLink(child.getAttribute("src"));
      if (href) out.append(external(href, tag === "IFRAME" ? "Abrir contenido incrustado" : "Abrir multimedia"));
      continue;
    }
    if (!ALLOWED.has(tag)) {
      copy(child, out);
      continue;
    }
    const el = document.createElement(/^H[1-3]$/.test(tag) ? "h3" : /^H[4-6]$/.test(tag) ? "h4" : tag.toLowerCase());
    if (tag === "A") {
      const href = safeLink(child.getAttribute("href"));
      if (href) {
        el.href = href;
        el.target = "_blank";
        el.rel = "noopener noreferrer";
      }
    } else if (tag === "IMG") {
      const src = safeLink(child.getAttribute("src"));
      if (!src || !src.startsWith("https://")) continue;
      el.alt = child.getAttribute("alt") || "";
      el.loading = "lazy";
      el.referrerPolicy = "no-referrer";
      el.src = src;
    } else if (tag === "TD" || tag === "TH") {
      const span = Number(child.getAttribute("colspan"));
      if (span > 1 && span < 20) el.colSpan = span;
      const rspan = Number(child.getAttribute("rowspan"));
      if (rspan > 1 && rspan < 50) el.rowSpan = rspan;
      const scope = child.getAttribute("scope")?.toLowerCase();
      if (tag === "TH" && scope && SCOPES.has(scope)) el.scope = scope;
    }
    copy(child, el);
    if (tag === "A" && el.href) {
      const hasName = el.textContent.trim() || [...el.querySelectorAll("img")].some((img) => img.alt.trim());
      if (!hasName) {
        try {
          el.setAttribute("aria-label", `Abrir enlace en ${new URL(el.href).host} (se abre en una pestaña nueva)`);
        } catch {
          el.setAttribute("aria-label", "Abrir enlace (se abre en una pestaña nueva)");
        }
      } else {
        el.append(srOnly(" (se abre en una pestaña nueva)"));
      }
    }
    out.append(el);
  }
}

export function renderRich(html) {
  const box = document.createElement("div");
  box.className = "rich";
  if (!html || !String(html).trim()) return box;
  copy(parse(html), box);
  // Quita párrafos vacíos que Froala deja de sobra.
  box.querySelectorAll("p, div").forEach((p) => {
    if (!p.textContent.trim() && !p.querySelector("img, br, a")) p.remove();
  });
  box.querySelectorAll("table").forEach((t) => {
    const wrap = document.createElement("div");
    wrap.className = "table-wrap";
    wrap.tabIndex = 0;
    wrap.setAttribute("role", "region");
    wrap.setAttribute("aria-label", t.caption?.textContent?.trim() || "Tabla");
    t.replaceWith(wrap);
    wrap.append(t);
  });
  return box;
}

export function plain(html) {
  if (!html) return "";
  return parse(html).textContent.replace(/\s+/g, " ").trim();
}

function parse(html) {
  const template = document.createElement("template");
  template.innerHTML = String(html);
  return template.content;
}
