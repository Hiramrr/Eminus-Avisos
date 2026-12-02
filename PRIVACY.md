# Política de Privacidad — Eminus Avisos

**Última actualización:** 1 de diciembre de 2026

**Eminus Avisos** es una extensión independiente y no oficial para Google Chrome diseñada para ayudar a estudiantes de la Universidad Veracruzana (UV) a consultar sus actividades, fechas límite, contenido y avisos de la plataforma **Eminus** (`eminus.uv.mx`). Este proyecto no está afiliado, respaldado ni administrado por la Universidad Veracruzana.

---

## 1. Qué datos maneja la extensión

Para funcionar, Eminus Avisos accede únicamente a los datos estrictamente necesarios de tu cuenta en `https://eminus.uv.mx/`:

- **Información de autenticación:**
  - La versión 1.0.0 detecta automáticamente el token de una sesión activa en `eminus.uv.mx`. También puede obtener un token mediante el formulario de acceso de la extensión.
  - Si dejas marcada la opción **«Mantener sesión»** al iniciar sesión en la extensión, tu usuario y contraseña de Eminus se cifran en tu navegador usando **AES-GCM de 256 bits** con una llave no exportable guardada en IndexedDB.
- **Información básica de perfil:** tu nombre, apellidos, identificador de cuenta y correo institucional devueltos por la API de Eminus para mostrarlos en la sección de Ajustes.
- **Integrantes de tus cursos:** al abrir un curso, la extensión consulta en Eminus la lista de integrantes (nombre, rol, correo institucional, foto y último acceso) para mostrarte a tus docentes y compañeros, igual que la sección «Integrantes» de Eminus. Esta lista solo se mantiene en memoria mientras la extensión está abierta: no se guarda en `chrome.storage` ni se comparte con nadie.
- **Contenido académico de Eminus:** tus cursos actuales, actividades, fechas límite, estado de entrega, calificaciones, retroalimentación, unidades, archivos descargables y contadores de mensajes, foros y exámenes.
- **Preferencias de usuario:** tus ajustes locales (frecuencia de sincronización, tema claro/oscuro, recordatorios, notificaciones activadas y tamaño/estado del panel flotante).

---

## 2. Cómo se usan y dónde se guardan tus datos

- La extensión guarda el token de sesión y la caché académica en el perfil de Chrome, en `chrome.storage.local`, sin cifrado adicional. Solo los contextos internos de la extensión tienen acceso directo a ese almacén. El cifrado AES-GCM descrito arriba protege las credenciales guardadas.
- Las solicitudes de autenticación y datos académicos se realizan por HTTPS directamente con Eminus. Para abrir una actividad, la extensión consulta las pestañas de Eminus y comunica el acceso al curso a la plataforma.
- Los cursos pueden incluir imágenes y enlaces externos. Al cargar una imagen o abrir un enlace, el navegador se comunica con el sitio que lo aloja. La extensión no envía datos a servidores del desarrollador ni incorpora analíticas, publicidad o telemetría.
- **Sin ejecución de código remoto:** todo el código de la extensión está incluido localmente dentro del paquete publicado en Chrome Web Store.

---

## 3. Compartición y transferencia de datos

La Universidad Veracruzana, operadora de Eminus, recibe las solicitudes necesarias para autenticarte y consultar tus cursos. Eminus Avisos limita el uso de los datos a la agenda, los avisos y el acceso a los cursos. La extensión no vende datos ni los usa para publicidad, préstamos o evaluaciones de crédito.

---

## 4. Control y eliminación de datos

Tienes control total sobre tu información en cualquier momento:

- Al pulsar **«Cerrar sesión»** en los ajustes de la extensión, se eliminan el token de sesión, las credenciales cifradas con su llave en IndexedDB, la caché de cursos y actividades y el historial de novedades. La extensión también retira sus avisos activos del navegador.
- Si vuelves a abrir Eminus con una sesión web activa, la versión 1.0.0 puede conectarse de nuevo.
- Desinstalar la extensión elimina sus datos guardados en Chrome. Los archivos descargados quedan en el dispositivo hasta que los borres.

---

## 5. Contacto

Si tienes dudas sobre esta política de privacidad o deseas reportar un problema, puedes abrir un issue en el repositorio oficial del proyecto:

- **Repositorio y soporte:** [https://github.com/Hiramrr/Eminus-Avisos/issues](https://github.com/Hiramrr/Eminus-Avisos/issues)

---

## Privacy Policy Summary (English)

**Eminus Avisos** is an unofficial Chrome extension for Universidad Veracruzana's Eminus platform (`https://eminus.uv.mx/`).

- **Data handled:** Authentication tokens (and optional user credentials for auto-renewal, encrypted locally with AES-GCM 256-bit using a non-exportable IndexedDB key), basic student profile info (name, email, account ID), course members shown on demand (name, role, institutional email, photo and last access; kept in memory only, never stored), and academic course content (courses, assignments, deadlines, grades, files, and notification counters) retrieved from `eminus.uv.mx`.
- **Storage and transmission:** The extension stores the token and cached course data in Chrome without additional extension-level encryption. Direct storage access is limited to internal extension contexts. Sign-in and course requests go directly to Eminus over HTTPS. External images and links may contact their providers.
- **Use and sharing:** Data is used for the agenda, reminders and access to courses. The extension uses no developer servers, advertising or analytics and does not sell user data.
- **Deletion:** Signing out in Settings clears the token, saved credentials, cached data, notification feed, and active extension notifications. Opening Eminus again with an active web session can reconnect the extension.
- **Contact:** [https://github.com/Hiramrr/Eminus-Avisos/issues](https://github.com/Hiramrr/Eminus-Avisos/issues)
