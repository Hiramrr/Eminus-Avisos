// Cliente mínimo de la API de Eminus. Contratos tomados de Eminus_iOS/docs/api.md.
import { courseTitle, epoch, flag, identifier, isRow, num, parseDate, pick, readToken, rows, str, titleCase } from "./util.js";

export const NEW_API = "https://eminus.uv.mx/eminusapi8/api";
export const LEGACY_API = "https://eminus.uv.mx/eminusapi/api";
export const MEDIA_BASE = "https://eminus.uv.mx/eminusapi";
export const WEB = "https://eminus.uv.mx/eminus4/";
const APP_KEY = "ow7dxys8glfor9tnc2ansdfo1etkgjcv";

const MESSAGES = {
  signedOut: "Tu sesión de Eminus venció.",
  forbidden: "Eminus no permite consultar esto con tu cuenta.",
  invalid: "Eminus devolvió una respuesta que no se pudo leer.",
  http: "Eminus no pudo completar la consulta.",
  network: "No se pudo conectar con Eminus.",
  credentials: "Usuario o contraseña incorrectos.",
  tooMany: "Demasiados intentos. Espera unos minutos.",
  passwordChange: "Eminus pide cambiar tu contraseña en el portal de la UV.",
};

export class EminusError extends Error {
  constructor(kind, status) {
    super(MESSAGES[kind] + (kind === "http" && status ? ` (código ${status})` : ""));
    this.kind = kind;
    this.status = status;
  }
}

// Mismo sobre que el formulario oficial (CryptoJS): base64(sal ‖ iv ‖ AES-256-CBC), llave PBKDF2-SHA1 ×100.
export async function sealPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(16));
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey("raw", enc.encode(APP_KEY), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-1", salt, iterations: 100 },
    base,
    { name: "AES-CBC", length: 256 },
    false,
    ["encrypt"],
  );
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CBC", iv }, key, enc.encode(password.trim())));
  const out = new Uint8Array(32 + cipher.length);
  out.set(salt, 0);
  out.set(iv, 16);
  out.set(cipher, 32);
  let bin = "";
  for (const b of out) bin += String.fromCharCode(b);
  return btoa(bin);
}

export async function signIn(username, password) {
  let res;
  try {
    res = await fetch(`${LEGACY_API}/auth`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ username: username.trim(), password: await sealPassword(password) }),
      credentials: "omit",
    });
  } catch {
    throw new EminusError("network");
  }
  if (res.status === 429) throw new EminusError("tooMany");
  if (res.status >= 400 && res.status < 500) throw new EminusError("credentials");
  if (!res.ok) throw new EminusError("http", res.status);
  let record = await res.json().catch(() => null);
  if (isRow(record) && "contenido" in record) record = record.contenido;
  if (Array.isArray(record)) record = record[record.length - 1];
  const row = isRow(record) ? record : {};
  if (num(row.estadoUsuarioChecar) === 2) throw new EminusError("passwordChange");
  const token = str(row.accessToken);
  if (!token || /\s/.test(token)) throw new EminusError("invalid");
  const claims = readToken(token);
  if (claims.exp && claims.exp < Date.now()) throw new EminusError("invalid");
  return { token, ...claims };
}

export class Eminus {
  constructor(token) {
    this.token = token;
  }

  async request(url, { method = "GET", body, raw = false } = {}) {
    if (!this.token) throw new EminusError("signedOut");
    let res;
    try {
      res = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${this.token}`,
          Accept: "application/json",
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        credentials: "omit",
      });
    } catch {
      throw new EminusError("network");
    }
    if (raw) return res;
    if (res.status === 204) return [];
    if (res.status === 401) throw new EminusError("signedOut", 401);
    if (res.status === 403) throw new EminusError("forbidden", 403);
    const text = (await res.text()).replace(/^﻿+/, "");
    let json = null;
    if (text.trim()) {
      try {
        json = JSON.parse(text);
      } catch {
        if (res.ok) throw new EminusError("invalid");
      }
    }
    if (res.status === 404 && isRow(json) && /No se encontraron/i.test(str(json.salida))) return [];
    if (!res.ok) throw new EminusError("http", res.status);
    return json;
  }

  get(path) {
    return this.request(NEW_API + path);
  }

  legacy(path) {
    return this.request(LEGACY_API + path);
  }

  async profile() {
    const row = detailRow(await this.legacy("/Usuario/getUsuario"));
    if (!row) return {};
    return {
      firstName: titleCase(str(row.nombre)),
      lastNames: titleCase([str(row.paterno), str(row.materno)].filter(Boolean).join(" ")),
      email: str(row.correo),
      photoURL: mediaURL(row.ruta),
    };
  }

  async courses() {
    const seen = new Set();
    const list = [];
    for (const row of rows(await this.get("/Course/getAllCourses"))) {
      const raw = isRow(row.curso) ? row.curso : row;
      const id = identifier(raw.idCurso);
      if (!id || flag(raw.archivado) || seen.has(id)) continue;
      seen.add(id);
      const end = epoch(raw.fechaTerminoEpoch);
      const color = str(raw.codigoHexa);
      list.push({
        id,
        title: courseTitle(str(raw.nombre, `Curso ${id}`)),
        current: end == null || end >= Date.now() - 86_400_000,
        endsAt: end,
        favorite: flag(raw.esFavorito),
        color: /^#[0-9A-Fa-f]{6}$/.test(color) ? color : undefined,
      });
    }
    return list.sort((a, b) => {
      if (a.current !== b.current) return a.current ? -1 : 1;
      if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
      return a.title.localeCompare(b.title, "es", { numeric: true });
    });
  }

  async activities(courseId) {
    const seen = new Set();
    const list = [];
    for (const raw of rows(await this.get(`/Activity/getActividadesEstudiante/${courseId}`))) {
      const id = identifier(raw.idActividad);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      if (raw.visible != null && ["0", "false"].includes(str(raw.visible).toLowerCase())) continue;
      const state = num(raw.idEstado) ?? num(raw.estadoEntrega);
      const deliveredAt = epoch(raw.fechaEntregaEpoch);
      let submitted;
      if (state != null) submitted = state > 0;
      else {
        const delivered = str(raw.fechaEntrega);
        submitted = deliveredAt != null || (!!delivered && !delivered.startsWith("0001") && delivered !== str(raw.fechaTermino));
      }
      const value = num(raw.valor);
      const reviewedAt = epoch(raw.fechaRevisionEpoch);
      const grade = num(raw.calificacion);
      list.push({
        key: `${courseId}-${id}`,
        courseId,
        id,
        title: str(raw.titulo, `Actividad ${id}`),
        deadline: epoch(raw.fechaProrrogaEpoch) ?? epoch(raw.fechaTerminoEpoch),
        startsAt: epoch(raw.fechaInicioEpoch),
        extended: epoch(raw.fechaProrrogaEpoch) != null,
        submitted,
        submittedAt: deliveredAt,
        reviewedAt,
        grade: grade != null && (grade !== 0 || reviewedAt != null || state === 3) ? grade : undefined,
        maxGrade: value && value > 0 ? value : undefined,
      });
    }
    return list;
  }

  async activityDetail(courseId, activityId) {
    const json = await this.get(`/Activity/getActividadEstudiante/${courseId}/${activityId}`);
    const raw = detailRow(json) || {};
    return {
      description: str(raw.descripcion),
      files: files(raw, courseId, activityId),
      teamId: identifier(raw.idEquipo) ?? "0",
      rubricId: identifier(raw.idRubricaUtilizada) ?? "0",
      isTeam: flag(raw.porEquipos),
      kind: str(raw.tipoActividad ?? raw.nombreTipoActividad),
    };
  }

  // Solo lectura: la entrega se hace en la web de Eminus.
  async delivery(courseId, activityId, detail) {
    const legacy = !detail.isTeam && detail.teamId === "0";
    const path = legacy
      ? `${LEGACY_API}/Actividad/getActUsuarioMiRevision/${courseId}/${activityId}/0`
      : `${NEW_API}/Activity/getActUsuarioMiRevision/${courseId}/${activityId}/${detail.teamId}/${detail.rubricId}`;
    let json;
    try {
      json = await this.request(path);
    } catch (error) {
      if (error.status === 404) return null;
      throw error;
    }
    const payload = isRow(json) && "contenido" in json ? json.contenido : json;
    const row = Array.isArray(payload) ? payload[0] : payload;
    if (!isRow(row) || !Object.keys(row).length) return null;
    const reviewDate = str(row.fechaRevision);
    const feedback = str(row.descRevision);
    const reviewed = (!!reviewDate && !reviewDate.startsWith("0001")) || !!feedback || identifier(row.idActividadRevision) != null;
    const grade = num(row.calificacion);
    const state = num(row.idEstado ?? row.estadoEntrega);
    const sentDate = parseDate(row.fechaEntrega);
    return {
      submitted: state != null ? state > 0 : sentDate != null,
      sentAt: sentDate,
      text: str(row.descEntrega ?? row.texto),
      feedback,
      grade: grade != null && (reviewed || grade !== 0) ? grade : undefined,
      files: files({ archivosEntregaConTamano: row.archivosEntregaConTamano }, courseId, activityId, legacy),
      reviewFiles: files({ archivosRevisionConTamano: row.archivosRevisionConTamano }, courseId, activityId, legacy),
    };
  }

  async units(courseId) {
    return rows(await this.legacy(`/Contenido/getUnidades/${courseId}/0`))
      .filter((row) => published(row))
      .map((row) => ({
        id: identifier(pick(row, ["idUnidad", "IdUnidad", "id"])) || "",
        title: titleCase(pick(row, ["nombre", "unidad", "titulo", "nombreUnidad"]) || "Unidad"),
      }))
      .filter((u) => u.id);
  }

  async elements(courseId, unitId) {
    const out = [];
    for (const row of rows(await this.legacy(`/Contenido/getElementos/${courseId}/${unitId}`))) {
      const id = identifier(pick(row, ["idElemento", "IdElemento", "id"]));
      if (!id || !published(row)) continue;
      const attachments = files({ ...row, idElemento: row.idElemento ?? id }, courseId);
      out.push({
        id,
        title: titleCase(pick(row, ["titulo", "nombre", "nombreElemento"]) || "Recurso"),
        publishedAt: publishedAt(row),
        hasFiles: attachments.length > 0 || flag(row.tieneAdjuntos) || flag(row.tieneArchivos),
        fileCount: attachments.length,
      });
    }
    return out;
  }

  async element(courseId, elementId) {
    const json = await this.legacy(`/Contenido/getElemento/${courseId}/${elementId}`);
    const row = detailRow(json) || {};
    const links = [];
    const addLink = (url, title) => {
      if (/^https?:\/\//i.test(url) && !links.some((l) => l.url === url)) links.push({ url, title: title || url });
    };
    addLink(pick(row, ["url", "enlace", "link", "liga"]));
    // Videos y archivos incrustados con el editor (Froala) llegan aparte del texto.
    for (const raw of Array.isArray(row.archivosFroala) ? row.archivosFroala : []) addLink(str(isRow(raw) ? pick(raw, ["url", "ruta"]) : raw), "Video o archivo incrustado");
    for (const raw of Array.isArray(row.enlaces) ? row.enlaces : []) {
      if (isRow(raw)) addLink(pick(raw, ["url", "enlace", "link"]), pick(raw, ["titulo", "nombre"]));
      else addLink(str(raw));
    }
    return {
      title: titleCase(pick(row, ["titulo", "nombre"])),
      description: str(row.descripcion),
      links,
      files: files({ ...row, idElemento: row.idElemento ?? elementId }, courseId),
    };
  }

  // Conteos globales: mensajes, foros y exámenes nuevos.
  async counters() {
    const row = detailRow(await this.legacy("/Global/NotificacionesUsuario"));
    if (!row) return {};
    return {
      messages: num(row.msjNuevos) ?? 0,
      forums: num(row.frNuevos) ?? 0,
      exams: num(row.exNuevos) ?? 0,
      examsActive: num(row.exActivos) ?? 0,
    };
  }

  // Lo mismo que hace la web al entrar a un curso, para que el enlace directo abra el curso correcto.
  // Mismos pasos y en el mismo orden que Tareas-Eminus. Cada paso tiene límite de tiempo
  // para que abrir Eminus nunca se quede esperando.
  async enterCourse(courseId, moduleId = 5) {
    const id = Number(courseId);
    const steps = [
      () => this.request(`${LEGACY_API}/global/accesoModulo`, { method: "PUT", body: { idModulo: moduleId, idCurso: id } }),
      () => this.request(`${LEGACY_API}/Bitacora/BTCursos`, { method: "POST", body: { idCurso: id, idModulo: 0 } }),
      () => this.request(`${LEGACY_API}/Cursos/obtieneCurso/${id}`),
      () => this.request(`${LEGACY_API}/Global/getModulosResumen/${id}/0/0`),
    ];
    for (const step of steps) {
      await Promise.race([step().catch(() => null), new Promise((r) => setTimeout(r, 3000))]);
    }
  }

  async download(url) {
    const res = await this.request(url, { raw: true });
    if (res.status === 401) throw new EminusError("signedOut", 401);
    if (!res.ok) throw new EminusError("http", res.status);
    if ((res.headers.get("content-type") || "").includes("text/html")) throw new EminusError("invalid");
    return res.blob();
  }
}

// Visible y con la fecha de publicación ya cumplida: lo que el docente aún no libera no se muestra.
export function published(row, now = Date.now()) {
  if (row.visible != null && ["0", "false"].includes(str(row.visible).toLowerCase())) return false;
  const from = publishedAt(row);
  return from == null || from <= now;
}

function publishedAt(row) {
  return epoch(row.fechaPublicacionInicioEpoch) ?? parseDate(pick(row, ["fechaPublicacionInicio", "fechaPublicacion"]));
}

function detailRow(json) {
  const content = isRow(json) ? (json.contenido ?? json.data ?? json) : json;
  if (isRow(content)) return content;
  return Array.isArray(content) && isRow(content[0]) ? content[0] : null;
}

export function mediaURL(raw) {
  let path = str(raw).replace(/\\/g, "/");
  if (!path || path.includes("..") || !/^[A-Za-z0-9/_.-]+$/.test(path)) return undefined;
  if (/usuario_generico\.svg$/i.test(path)) return undefined;
  if (!path.startsWith("/")) path = "/" + path;
  return MEDIA_BASE + path;
}

const FILE_KEYS = [
  "archivosActsConTamano",
  "archivosEntregaConTamano",
  "archivosRevisionConTamano",
  "archivosElementosConTamano",
  "archivosElementos",
  "listaArchivos",
  "archivos",
];

export function files(row, course, activity, legacyDelivery = false) {
  const out = [];
  const seen = new Set();
  const add = (file) => {
    if (seen.has(file.url)) return;
    seen.add(file.url);
    out.push(file);
  };
  for (const key of FILE_KEYS) {
    const list = row?.[key];
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      if (!isRow(raw)) continue;
      const name = pick(raw, ["nombreOriginal", "nombreArchivo", "nombre", "fileName"]) || "archivo";
      const size = num(raw.tamanoBytes ?? raw.tamano ?? raw.tamanoArchivo ?? raw.tamanio ?? raw.size);
      const c = course ?? identifier(raw.idCurso ?? row.idCurso);
      const element = identifier(raw.idElemento ?? row.idElemento);
      const elementFile = identifier(raw.idArchivosElementos);
      if (c && element && elementFile) {
        add({ name, size, url: `${LEGACY_API}/contenido/descargaElementoArchivo/${c}/${element}/${elementFile}` });
        continue;
      }
      if (legacyDelivery && c && activity) {
        const deliveryFile = identifier(raw.idArchivosEntregas ?? raw.idArchivoEntrega);
        if (key === "archivosEntregaConTamano" && deliveryFile) {
          add({ name, size, url: `${LEGACY_API}/actividad/descargaEntregaArchivo/${c}/${activity}/${deliveryFile}` });
          continue;
        }
        const reviewFile = identifier(raw.idArchivoActividadRevision ?? raw.idArchivosActividadesRevision);
        if (key === "archivosRevisionConTamano" && reviewFile) {
          add({ name, size, url: `${LEGACY_API}/actividad/descargaArchivoActRevision/${c}/${activity}/${reviewFile}` });
          continue;
        }
      }
      const activityFile = identifier(raw.idArchivosActividades ?? raw.idArchivosEntregas ?? raw.idArchivoActividadRevision);
      if (c && activity && activityFile) {
        const type = key === "archivosActsConTamano" ? 2 : key === "archivosRevisionConTamano" ? 3 : 1;
        add({ name, size, url: `${NEW_API}/Activity/descargaArchivo/${c}/${activity}/${activityFile}/${type}` });
        continue;
      }
      const path = pick(raw, ["ruta", "rutaArchivo", "url"]).replace(/\\/g, "/");
      if (!path || path.includes("..")) continue;
      const url = path.startsWith("https://") ? path : `${MEDIA_BASE}/${path.replace(/^\/+|\/+$/g, "")}`;
      try {
        const parsed = new URL(url);
        if (parsed.protocol === "https:" && parsed.host === "eminus.uv.mx") add({ name, size, url });
      } catch {
        /* ruta inválida */
      }
    }
  }
  return out;
}

// bridge.js lee estos parámetros, termina la navegación dentro de Eminus y los quita de la barra.
export function activityWebURL(courseId, activityId) {
  return `${WEB}page/course/list?emx=activity&c=${encodeURIComponent(courseId)}&a=${encodeURIComponent(activityId)}`;
}

export function contentWebURL(courseId, unitId) {
  return `${WEB}page/course/list?emx=content&c=${encodeURIComponent(courseId)}&u=${encodeURIComponent(unitId || 0)}`;
}
