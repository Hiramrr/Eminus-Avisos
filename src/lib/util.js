// Utilidades sin dependencias del DOM: se usan en el service worker y en la interfaz.

export function str(raw, fallback = "") {
  let value = "";
  if (typeof raw === "string") value = raw.trim();
  else if (typeof raw === "number" && Number.isFinite(raw)) value = String(raw);
  else if (typeof raw === "boolean") value = String(raw);
  return value === "" ? fallback : value;
}

export function num(raw) {
  const text = str(raw);
  if (text === "") return undefined;
  const value = Number(text.replace(",", "."));
  return Number.isFinite(value) ? value : undefined;
}

export function identifier(raw) {
  const value = str(raw);
  return /^\d{1,19}$/.test(value) && /[1-9]/.test(value) ? value.replace(/^0+(?=\d)/, "") : undefined;
}

export function epoch(raw) {
  const seconds = num(raw);
  if (!seconds || seconds <= 0) return undefined;
  // Algunos campos llegan en milisegundos.
  const ms = seconds > 100_000_000_000 ? seconds : seconds * 1000;
  return ms < 253_402_300_800_000 ? ms : undefined;
}

export function flag(raw) {
  const text = str(raw).toLowerCase();
  return text === "true" || text === "1";
}

export function pick(row, keys) {
  if (!row || typeof row !== "object") return "";
  for (const key of keys) {
    const value = str(row[key]);
    if (value) return value;
  }
  return "";
}

export function isRow(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// Las listas llegan como arreglo directo, dentro de `contenido` o dentro de `data`.
export function rows(json) {
  if (Array.isArray(json)) return json.filter(isRow);
  if (isRow(json)) {
    if (Array.isArray(json.contenido)) return rows(json.contenido);
    if (Array.isArray(json.data)) return rows(json.data);
    if (isRow(json.contenido)) return [json.contenido];
  }
  return [];
}

const MONTHS = { ene: 0, feb: 1, mar: 2, abr: 3, may: 4, jun: 5, jul: 6, ago: 7, sep: 8, oct: 9, nov: 10, dic: 11 };

// Fechas de Eminus: epoch, ISO sin zona (hora local), ISO con zona o «dd/mmm/yyyy - hh:mm».
export function parseDate(raw) {
  if (raw == null || raw === "") return undefined;
  if (typeof raw === "number") return epoch(raw);
  const text = str(raw);
  if (!text || text.startsWith("0001-")) return undefined;
  if (/^\d{9,13}$/.test(text)) return epoch(text);
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?)?$/.exec(text);
  if (m) {
    const ms = m[7] ? Number(m[7].slice(0, 3).padEnd(3, "0")) : 0;
    return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0), ms).getTime();
  }
  m = /(\d{1,2})\/(\w{3})\/(\d{4})(?:\s*-?\s*(\d{1,2}):(\d{2}))?/i.exec(text);
  if (m && MONTHS[m[2].toLowerCase()] !== undefined) {
    return new Date(+m[3], MONTHS[m[2].toLowerCase()], +m[1], +(m[4] || 0), +(m[5] || 0)).getTime();
  }
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(text);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)).getTime();
  const t = Date.parse(text);
  return Number.isNaN(t) ? undefined : t;
}

const MINOR = new Set(["de", "del", "la", "las", "el", "los", "y", "e", "o", "u", "en", "a", "al", "para", "por", "con"]);
const ROMAN = new Set(["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"]);

// Eminus guarda muchos nombres en MAYÚSCULAS.
export function titleCase(text) {
  const letters = String(text).replace(/[^\p{L}]/gu, "");
  if (!letters || letters !== letters.toUpperCase()) return text;
  return String(text)
    .toLowerCase()
    .split(" ")
    .map((word, i) => {
      if (ROMAN.has(word)) return word.toUpperCase();
      if (i > 0 && MINOR.has(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

const PERIOD = /(?:\s|^|(?<=[a-záéíóúñ]))(?:Ene|Feb|Mar|Abr|May|Jun|Jul|Ago|Sep|Oct|Nov|Dic)[a-z]*[-_ ]?\d{2,4}$/i;

// «PROGRAMACIÓN (12345)» → «Programación»; «ExperieciaRecepcionalAgo26» → «Experiecia Recepcional».
export function courseTitle(raw) {
  let clean = String(raw || "").replace(/\s*\(\d{3,}\).*$/, "").replace(/[_]+/g, " ").replace(/^[\s\-]+|[\s\-]+$/g, "");
  if (!/\s/.test(clean) && /[a-zá-ú][A-ZÁ-Ú]/.test(clean)) {
    clean = clean
      .replace(PERIOD, "")
      .replace(/([a-zá-úñ])([A-ZÁ-ÚÑ])/g, "$1 $2")
      .replace(/([A-Za-zá-ú])(\d)/g, "$1 $2")
      .split(" ")
      .map((w, i) => (i > 0 && MINOR.has(w.toLowerCase()) ? w.toLowerCase() : w))
      .join(" ");
  }
  // Eminus corta los nombres a 30 caracteres: «…Y ESCALAS DE» queda mejor sin el conector suelto.
  clean = clean.trim().replace(/(?:\s+(?:de|del|la|las|el|los|y|e|en|a|al|para|por|con))+$/i, "");
  return titleCase(clean || raw || "Curso");
}

export function fold(text) {
  return String(text || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function readToken(token) {
  if (typeof token !== "string" || token.length > 16_384 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return {};
  const [, payload] = token.split(".");
  try {
    let body = payload.replace(/-/g, "+").replace(/_/g, "/");
    body += "=".repeat((4 - (body.length % 4)) % 4);
    const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes));
    const account = ["nameid", "unique_name", "sub", "email", "idPersona", "matricula"]
      .map((k) => typeof claims[k] === "boolean" ? "" : str(claims[k]))
      .find((v) => v !== "");
    const exp = Number(claims.exp) * 1000;
    return { exp: Number.isSafeInteger(exp) && exp > 0 ? exp : undefined, account };
  } catch {
    return {};
  }
}

export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = await fn(items[i], i);
      } catch (error) {
        out[i] = { error };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
