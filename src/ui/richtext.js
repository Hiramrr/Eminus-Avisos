import { EMINUS_ORIGIN } from "../lib/links.js";

// El HTML de Eminus se reconstruye con una lista de etiquetas permitidas. DOMParser crea un
// documento inerte; solo se copian texto, etiquetas seguras y enlaces http(s)/mailto.
const ALLOWED = new Set([
  "P", "BR", "B", "STRONG", "I", "EM", "U", "S", "SUB", "SUP", "UL", "OL", "LI", "BLOCKQUOTE", "PRE", "CODE",
  "H1", "H2", "H3", "H4", "H5", "H6", "TABLE", "THEAD", "TBODY", "TR", "TD", "TH", "HR", "SPAN", "DIV", "A", "IMG",
]);
const DROP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD", "SVG", "OBJECT", "EMBED", "FORM", "INPUT", "BUTTON", "SELECT", "TEXTAREA", "LINK", "META"]);

function safeLink(raw) {
  if (!raw) return undefined;
  try {
    const url = new URL(String(raw).trim(), EMINUS_ORIGIN);
    return ["https:", "http:", "mailto:"].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function external(href, text) {
  const a = document.createElement("a");
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.textContent = text;
  return a;
}

function copy(node, out) {
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      out.append(child.textContent);
      continue;
    }
    if (!(child instanceof Element)) continue;
    const tag = child.tagName;
    if (DROP.has(tag)) continue;
    if (tag === "IFRAME" || tag === "VIDEO" || tag === "AUDIO") {
      const href = safeLink(child.getAttribute("src"));
      if (href) out.append(external(href, tag === "IFRAME" ? "Abrir contenido incrustado ↗" : "Abrir multimedia ↗"));
      continue;
    }
    if (!ALLOWED.has(tag)) {
      copy(child, out);
      continue;
    }
    const el = document.createElement(/^H[1-3]$/.test(tag) ? "h4" : /^H[4-6]$/.test(tag) ? "h5" : tag.toLowerCase());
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
      el.src = src;
      el.alt = child.getAttribute("alt") || "";
      el.loading = "lazy";
      el.referrerPolicy = "no-referrer";
    } else if (tag === "TD" || tag === "TH") {
      const span = Number(child.getAttribute("colspan"));
      if (span > 1 && span < 20) el.colSpan = span;
    }
    copy(child, el);
    out.append(el);
  }
}

export function renderRich(html) {
  const box = document.createElement("div");
  box.className = "rich";
  if (!html || !String(html).trim()) return box;
  const doc = new DOMParser().parseFromString(String(html), "text/html");
  copy(doc.body, box);
  // Quita párrafos vacíos que Froala deja de sobra.
  box.querySelectorAll("p, div").forEach((p) => {
    if (!p.textContent.trim() && !p.querySelector("img, br, a")) p.remove();
  });
  box.querySelectorAll("table").forEach((t) => {
    const wrap = document.createElement("div");
    wrap.className = "table-wrap";
    t.replaceWith(wrap);
    wrap.append(t);
  });
  return box;
}

export function plain(html) {
  if (!html) return "";
  return new DOMParser().parseFromString(String(html), "text/html").body.textContent.replace(/\s+/g, " ").trim();
}
