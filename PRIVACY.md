# Política de Privacidad — Eminus Avisos

**Última actualización:** 2 de diciembre de 2026

**Eminus Avisos** es una extensión independiente y no oficial para Google Chrome diseñada para ayudar a estudiantes de la Universidad Veracruzana (UV) a consultar sus actividades, fechas límite, contenido y avisos de la plataforma **Eminus** (`eminus.uv.mx`). Este proyecto no está afiliado, respaldado ni administrado por la Universidad Veracruzana.

---

## 1. Qué datos maneja la extensión

Para funcionar, Eminus Avisos accede únicamente a los datos estrictamente necesarios de tu cuenta en `https://eminus.uv.mx/`:

- **Información de autenticación:**
  - La extensión detecta automáticamente el token de una sesión activa en `eminus.uv.mx`. También puede obtener un token mediante su formulario de acceso.
  - Al enviar el formulario de acceso de Eminus, la extensión conserva temporalmente en memoria el usuario y la contraseña de esa pestaña para ofrecerte guardar el perfil si inicias sesión. La copia temporal se elimina al descartar o guardar el perfil, al cerrar la pestaña o en la primera limpieza después de diez minutos.
  - Si aceptas **«Guardar»** en Eminus o eliges **«Guardar perfil»** al entrar desde la extensión, esta cifra el usuario y la contraseña con **AES-GCM de 256 bits**. La llave no exportable queda en IndexedDB. Puedes guardar hasta seis perfiles. El selector usa el nombre, el usuario y la dirección de la foto de cada perfil, que se guardan sin cifrar.
  - El service worker descifra la contraseña para iniciar sesión con Eminus o renovar el token. Al elegir un perfil en la página de Eminus, la extensión completa el formulario oficial de esa pestaña. Si el acceso web falla, vuelve a mostrar ese formulario. Si Eminus rechaza la contraseña al entrar desde la extensión o al renovar el token, la extensión borra la contraseña guardada. Los perfiles quedan en el navegador.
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

- Al pulsar **«Cerrar sesión»** en los ajustes de la extensión, se eliminan el token de sesión, la caché de cursos y actividades y el historial de novedades. La extensión también retira sus avisos activos del navegador. Los perfiles guardados se conservan para volver a entrar.
- Al quitar un perfil (en el acceso o en **Ajustes → Perfiles**), se eliminan su contraseña cifrada y sus datos visibles; al quitar el último, también se borra la llave de IndexedDB.
- Si vuelves a abrir Eminus con una sesión web activa, la extensión puede conectarse de nuevo.
- Desinstalar la extensión elimina sus datos guardados en Chrome. Los archivos descargados quedan en el dispositivo hasta que los borres.

---

## 5. Contacto

Si tienes dudas sobre esta política de privacidad o deseas reportar un problema, puedes abrir un issue en el repositorio oficial del proyecto:

- **Repositorio y soporte:** [https://github.com/Hiramrr/Eminus-Avisos/issues](https://github.com/Hiramrr/Eminus-Avisos/issues)

---

## Privacy Policy Summary (English)

**Eminus Avisos** is an unofficial Chrome extension for Universidad Veracruzana's Eminus platform (`https://eminus.uv.mx/`).

- **Data handled:** Authentication tokens, optional saved sign-in profiles, basic student profile info, course members shown on demand, and academic course content retrieved from `eminus.uv.mx`. Course member details stay in memory while the extension is open.
- **Storage and transmission:** The extension briefly holds submitted portal login details in memory to offer to save a profile. If you choose to save, it encrypts your credentials with AES-GCM 256 and a non-exportable IndexedDB key. Chrome stores the session token and course cache without additional extension-level encryption. Sign-in and course requests go directly to Eminus over HTTPS. External images and links may contact their providers.
- **Use and sharing:** Data is used for the agenda, reminders and access to courses. The extension uses no developer servers, advertising or analytics and does not sell user data.
- **Deletion:** Signing out in Settings clears the token, cache, feed, and active extension notifications. Use the saved profile selector or Settings to remove a saved profile and its credentials. Opening Eminus again with an active web session can reconnect the extension.
- **Contact:** [https://github.com/Hiramrr/Eminus-Avisos/issues](https://github.com/Hiramrr/Eminus-Avisos/issues)
