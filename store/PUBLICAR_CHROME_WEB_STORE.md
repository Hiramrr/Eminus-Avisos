# Kit completo para publicar **Eminus Avisos** en Chrome Web Store

Todo lo que necesitas para llenar el **Panel para desarrolladores de Chrome Web Store** siguiendo la guía oficial de [Cómo crear una página de ficha excelente](https://developer.chrome.com/docs/webstore/best-listing?hl=es-419).

---

## 0. Antes de abrir el Panel de Chrome Web Store

1. Usa la siguiente URL en el campo **Política de privacidad**:
   ```
   https://github.com/Hiramrr/Eminus-Avisos/blob/main/PRIVACY.md
   ```
2. Entra al panel de desarrolladores y verifica el correo de contacto en **Publicador → Configuración**. [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole)
3. Pulsa **Elemento nuevo (New item)** para subir el ZIP al borrador.
   - El ZIP `store/eminus-avisos-1.0.0.zip` corresponde al borrador de la versión 1.0.0. Empaqueta el código actual para incluir las correcciones de seguridad.

La versión 1.0.0 toma el token de Eminus en automático y guarda ese token y la caché sin cifrado adicional. Antes de enviar a revisión, añade consentimiento explícito en la extensión antes de acceder a la sesión web, cifra los datos de usuario guardados y actualiza las declaraciones para la versión que envíes. [Guía de privacidad y manejo de datos](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)

---

## 1. Pestaña: Ficha de Chrome Web Store (Store listing)

### Nombre y Resumen
*(Se toman automáticamente de `manifest.json`, no hace falta volver a escribirlos)*
- **Nombre:** `Eminus Avisos` (13 caracteres — límite: 75)
- **Resumen:** `Tus pendientes de Eminus (UV) con cuenta regresiva, avisos de lo nuevo y acceso rápido a actividades y contenido.` (113 caracteres — límite: 132)

### Descripción detallada (copiar y pegar)
```text
Eminus Avisos te ayuda a llevar al día tus materias de Eminus (Universidad Veracruzana) directamente desde Google Chrome, con cuenta regresiva en vivo, notificaciones automáticas y acceso rápido a tus actividades y archivos.

¿QUÉ INCLUYE?

• Agenda con cuenta regresiva en vivo
Mira de inmediato cuál es tu siguiente entrega, cuánto tiempo falta y el avance del plazo. Cuando falta menos de 24 horas, la tarjeta principal cambia de color para alertarte. Todas tus actividades pendientes se agrupan por urgencia (vencidas, hoy, mañana, esta semana y más adelante), con buscador y vista de entregadas con calificación.

• Avisos automáticos en segundo plano
Recibe notificaciones del sistema cuando se publica una actividad nueva, cuando un docente sube contenido o archivos, cuando se amplía una fecha límite, cuando te califican o cuando tienes mensajes, foros o exámenes nuevos. También puedes activar recordatorios antes de que venza una entrega (desde 2 días hasta 15 minutos antes).

• Contenido y descargas directas
Explora el contenido publicado de todos tus cursos agrupado por materia y unidad, busca por tema y descarga los archivos adjuntos directamente desde la extensión.

• Panel flotante dentro de Eminus
Mientras navegas en eminus.uv.mx, una píldora flotante muestra el tiempo restante para tu próxima entrega y tus novedades sin leer. Al pulsarla se abre un panel redimensionable sobre la página para consultar tus pendientes sin cambiar de pestaña (puedes desactivarlo en Ajustes).

• Popup, panel lateral y pestaña completa
Úsala desde el ícono de la barra, ábrela fija en el panel lateral de Chrome junto a tus pestañas o en vista amplia. Elige entre seis paletas de color (Lavanda, Océano, Salvia, Sakura, Café y Grafito), cada una en modo claro, oscuro o automático según tu sistema.

• Conexión rápida y privada
Basta con iniciar sesión en Eminus como siempre para que la extensión detecte tu sesión, o puedes iniciar sesión directamente desde la extensión. Con la opción «Mantener sesión», tus credenciales se cifran localmente en tu navegador (AES-GCM de 256 bits) para renovar el token automáticamente.

PRIVACIDAD
La extensión consulta la cuenta directamente en eminus.uv.mx y guarda sus datos en el perfil de Chrome. Las imágenes y los enlaces externos de los cursos pueden generar solicitudes a sus sitios de origen. Al cerrar sesión se borran el token, las credenciales guardadas, la caché y el historial de novedades.

AVISO IMPORTANTE
Proyecto independiente y no oficial. Eminus Avisos no está afiliado, respaldado ni administrado por la Universidad Veracruzana. La extensión es de consulta y recordatorios: para enviar entregas te lleva directamente a la actividad correspondiente en eminus.uv.mx.
```

### Categoría e Idioma
- **Categoría:** `Educación` (`Education`) *(también encaja en `Productividad`, pero `Educación` posiciona mejor para estudiantes buscando herramientas escolares/universitarias)*
- **Idioma:** `Español (Latinoamérica)`

### Activos gráficos (todos listos en `store/assets/`)
| Campo en el Dashboard | Archivo a subir | Dimensiones | Notas |
| --- | --- | --- | --- |
| **Ícono de la tienda** (obligatorio) | `store/assets/store-icon-128x128.png` | `128 × 128 px` (PNG con transparencia) | Arte de 96×96 centrado con 16 px de margen transparente (regla oficial) |
| **Captura de pantalla 1** (obligatoria) | `store/assets/screenshot-1-agenda.png` | `1280 × 800 px` (PNG 24-bit) | Agenda y cuenta regresiva en vivo |
| **Captura de pantalla 2** | `store/assets/screenshot-2-novedades.png` | `1280 × 800 px` (PNG 24-bit) | Avisos al sincronizar y tarjeta coral < 24 h |
| **Captura de pantalla 3** | `store/assets/screenshot-3-contenido.png` | `1280 × 800 px` (PNG 24-bit) | Contenido por materia y descargas directas |
| **Captura de pantalla 4** | `store/assets/screenshot-4-flotante.png` | `1280 × 800 px` (PNG 24-bit) | Panel flotante dentro de `eminus.uv.mx` |
| **Captura de pantalla 5** | `store/assets/screenshot-5-ajustes-claro.png` | `1280 × 800 px` (PNG 24-bit) | Modo claro y ajustes de recordatorios |
| **Mosaico promocional pequeño** (muy recomendado) | `store/assets/promo-small-440x280.png` | `440 × 280 px` (PNG 24-bit) | Se muestra en resultados de búsqueda y destacados |
| **Mosaico promocional de marquesina** (opcional, necesario para destacados) | `store/assets/promo-marquee-1400x560.png` | `1400 × 560 px` (PNG 24-bit) | Banner destacado en Chrome Web Store |

### Campos adicionales
- **URL oficial:** *(dejar vacío a menos que verifiques un dominio propio en Google Search Console)*
- **URL de la página principal (Homepage URL):** `https://github.com/Hiramrr/Eminus-Avisos`
- **URL de asistencia (Support URL):** `https://github.com/Hiramrr/Eminus-Avisos/issues`
- **Contenido para adultos (Mature content):** `No`

---

## 2. Pestaña: Prácticas de privacidad (Privacy practices)

Puedes pegar los textos de propósito único y permisos en inglés.

### Propósito único (Single purpose)
**Texto en inglés**
```text
Help Universidad Veracruzana students track upcoming assignments, deadlines, course content, grades, and notifications from their Eminus (eminus.uv.mx) academic platform directly in Chrome.
```
*(En español: «Ayudar a estudiantes de la Universidad Veracruzana a consultar actividades pendientes, fechas límite, contenido, calificaciones y avisos de su plataforma académica Eminus (eminus.uv.mx) directamente en Chrome.»)*

---

### Justificación de permisos (Permission justifications)

- **`storage`**
```text
Stores the cached list of Eminus courses, activities, course content, notification feed, user preferences (theme, reminder thresholds, sync interval), session token, and optionally AES-GCM encrypted login credentials strictly in chrome.storage.local on the user's device.
```

- **`alarms`**
```text
Schedules two lightweight background alarms in the Manifest V3 service worker: a periodic sync alarm (default every 15 minutes, user-configurable) to check eminus.uv.mx for new activities, grades, or course materials, and a 1-minute local tick alarm (no network calls) to trigger upcoming deadline reminders and refresh the toolbar badge count.
```

- **`notifications`**
```text
Displays native desktop notifications for approaching assignment deadlines (user-configurable intervals from 2 days to 15 minutes before due time) and newly detected Eminus events (new activities, extended deadlines, published grades, new course content, and unread messages/forums/exams). Clicking a notification opens the corresponding item.
```

- **`sidePanel`**
```text
Allows users to open the extension's agenda, notifications, and course content inside Chrome's Side Panel alongside any open webpage (such as eminus.uv.mx) by clicking the side-panel button in the extension header.
```

- **Host permissions (`https://eminus.uv.mx/*`)**
```text
Strictly limited to Universidad Veracruzana's Eminus domain (eminus.uv.mx). Required to: (1) query the official Eminus REST APIs directly from the browser for the user's courses, activities, grades, and downloadable course files; (2) run lightweight content scripts on eminus.uv.mx to detect an active web session token (so users don't have to re-enter passwords), display the optional floating deadline pill/panel inside Eminus, and navigate directly to a chosen activity or course unit; and (3) reuse an already-open eminus.uv.mx tab when opening an activity in the web portal.
```

- **¿Usas código remoto? (Are you using remote code?)**
  - Seleccionar: **`No, no estoy usando código remoto` (`No, I am not using remote code`)**.
  - Todo el JavaScript, CSS y la tipografía (`GoogleSansFlex.woff2`) están empaquetados localmente dentro del ZIP.

---

### Uso de datos (Data usage)

Declara también los datos que la extensión maneja o guarda solo en el navegador. Para la versión 1.0.0, revisa estas casillas:

- [x] **Información de identificación personal (Personally identifiable information)** — *La extensión consulta nombre, apellidos, correo institucional e ID de cuenta desde `eminus.uv.mx` para mostrarlos localmente en Ajustes.*
- [x] **Información de autenticación (Authentication information)** — *La extensión lee el `accessToken` de `eminus.uv.mx` y permite opcionalmente guardar usuario y contraseña cifrados localmente con AES-GCM 256-bit (llave no exportable en IndexedDB) para renovar la sesión.*
- [x] **Contenido del sitio web (Website content)** — *La extensión consulta y almacena localmente los cursos, actividades, calificaciones, unidades y archivos del usuario en `eminus.uv.mx`.*
- [x] **Comunicaciones personales (Personal communications)** — *Al consultar una entrega, la extensión muestra la retroalimentación privada. De los mensajes y foros consulta sus contadores.*
- [x] **Historial web (Web history)** — *La consulta se limita a las pestañas de Eminus necesarias para abrir o reutilizar la página correspondiente.*
- [x] **Actividad del usuario (User activity)** — *Al abrir un curso o actividad, la extensión comunica a Eminus el acceso al curso como parte de esa navegación.*

**Dejar DESMARCADAS:**
- [ ] Información financiera y de pagos
- [ ] Información de salud
- [ ] Ubicación

### Certificaciones

Confirma estas declaraciones cuando hayas verificado que describen la versión que se enviará a revisión.

- [ ] No vendo ni transfiero los datos de los usuarios a terceros, salvo en los casos de uso aprobados.
- [ ] No uso ni transfiero los datos de los usuarios con fines que no estén relacionados con el propósito único del elemento.
- [ ] No uso ni transfiero los datos de los usuarios para determinar su solvencia ni para otorgar préstamos.

### URL de la Política de privacidad
```text
https://github.com/Hiramrr/Eminus-Avisos/blob/main/PRIVACY.md
```

---

## 3. Pestaña: Distribución (Distribution)

- **Visibilidad:** `Pública` (si prefieres probar primero con amigos de la UV antes de abrirla a todos, puedes usar `No listada` / `Unlisted` y luego cambiarla a `Pública`).
- **Distribución geográfica:** `Todas las regiones` (recomendado, por si estudiantes de la UV están de intercambio o usando VPN).
- **Precio:** `Gratis`.

---

## 4. Notas para los revisores (en la sección de Pruebas / Test instructions, si el panel la muestra)

Como Eminus es una plataforma universitaria privada de la Universidad Veracruzana que requiere matrícula institucional UV, es muy útil pegar esta nota en el campo de instrucciones de prueba (si aparece al enviar a revisión) para evitar rechazos por «no pudimos iniciar sesión»:

```text
This extension is a companion tool for Eminus (https://eminus.uv.mx), the private Learning Management System of Universidad Veracruzana (Mexico). Accessing live course data requires an active Universidad Veracruzana student account, which cannot be publicly created or shared.

Without an institutional account, reviewers can still verify:
1. Opening the extension popup or side panel shows the sign-in screen, with the option to open Eminus or sign in directly. Sign-in and course data requests go to https://eminus.uv.mx/ over HTTPS.
2. All source code is unminified ES modules inside src/ and can be inspected directly:
   - src/background.js: service worker sync, alarms, notifications, badge
   - src/lib/api.js: direct calls only to https://eminus.uv.mx/eminusapi and /eminusapi8
   - src/lib/vault.js: local-only AES-GCM 256-bit credential encryption using a non-exportable Web Crypto key in IndexedDB
   - src/content/: content scripts scoped strictly to https://eminus.uv.mx/*
3. Automated unit tests can be run locally via `node --test tests/*.mjs`.
```

---

## Checklist final antes de pulsar «Enviar para revisión»

- [ ] `PRIVACY.md` subido y visible en `https://github.com/Hiramrr/Eminus-Avisos/blob/main/PRIVACY.md`
- [ ] `store/eminus-avisos-1.0.0.zip` subido en la pestaña **Paquete**
- [ ] Descripción detallada + Categoría (`Educación`) + Idioma (`Español (Latinoamérica)`) completos
- [ ] Ícono de tienda `128×128`, 5 capturas `1280×800`, mosaico pequeño `440×280` y marquesina `1400×560` subidos
- [ ] Propósito único + justificaciones de los 5 permisos + `No usa código remoto` completos
- [ ] Consentimiento y almacenamiento de datos revisados en la versión que se enviará
- [ ] Uso de datos, certificaciones y URL de `PRIVACY.md` completos
- [ ] Correo de contacto verificado en la pestaña **Cuenta** del Developer Dashboard
- [ ] Pulsar **Enviar para revisión (Submit for review)**.
