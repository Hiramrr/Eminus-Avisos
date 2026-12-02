# Eminus Avisos

Eminus Avisos es una extensión de Chrome para Eminus de la Universidad Veracruzana y la versión mejorada de [Tareas Eminus](https://github.com/Hiramrr/Tareas-Eminus).

Conserva los recordatorios de entrega y añade una agenda con cuenta regresiva, avisos de actividades, contenido y calificaciones, y un panel flotante para abrir actividades y cursos dentro de Eminus. La extensión usa Manifest V3 y consulta la API de `eminus.uv.mx` directamente, igual que las apps de iOS, Android y escritorio.

> **Proyecto no oficial.** No está afiliado ni respaldado por la Universidad Veracruzana.

## Instalación

1. Abre `chrome://extensions/` y activa **Modo de desarrollador**.
2. **Cargar descomprimida** → elige esta carpeta.
3. Fija el ícono en la barra y ábrelo.

Para conectarte, inicia sesión en Eminus como siempre (la extensión toma la sesión de la página) o entra desde la extensión. Con **Mantener sesión**, la extensión renueva el token sola y te sigue avisando aunque no abras Eminus.

## Diseño

Estilo expresivo, como un widget de Android: fondo ciruela (o lavanda muy claro en modo claro), una tarjeta lima con la siguiente entrega y su reloj en vivo, mosaicos lavanda para cambiar entre Agenda, Novedades y Cursos, y cada elemento en una fila tipo tarjeta con su ícono a la izquierda y el tiempo que falta a la derecha. Tiene el movimiento y las formas de Material 3 Expressive:
- La tarjeta de la siguiente entrega pasa a coral cuando falta menos de un día, y su barra de progreso ondea.
- Los segundos rebotan al cambiar.
- Cada materia tiene su forma (galleta, trébol, squircle, flor, sol o pétalo), asignada por orden como su color; el ícono es el mismo para todas.
- La pestaña elegida se vuelve píldora, las filas se encogen al pulsarlas y las listas entran con rebote al cambiar de pestaña.
- Respeta «reducir movimiento» del sistema.

En Ajustes → Apariencia se elige el modo (sistema, claro u oscuro) y una de seis paletas, cada una con versión clara y oscura: Lavanda (la predeterminada), Océano, Salvia, Sakura, Café y Grafito. También se pueden crear temas propios (hasta 12): basta elegir un color y la extensión genera la paleta completa, clara y oscura, con vista previa en vivo mientras se edita. El botón flotante sobre Eminus usa la misma paleta.

La tipografía es Google Sans Flex con ejes de peso, ancho y redondez, incluida en `src/ui/fonts` (licencia OFL).

El panel flotante de Eminus se amplía con un clic en el botón de la esquina superior izquierda, y otro clic lo regresa a su tamaño normal. También cambia de tamaño arrastrando ese botón o los bordes, o con las flechas sobre el botón. El tamaño se recuerda. A partir de 620 px de ancho (panel ampliado, panel lateral o pestaña), la interfaz pone la tarjeta y los mosaicos lado a lado y muestra las listas en columnas. El popup de la barra no se puede redimensionar porque Chrome no lo permite. Los textos largos se acomodan en varias líneas y nunca se salen de la pantalla.

## Qué hace

- **Agenda**: la tarjeta lima muestra la siguiente entrega con su reloj en vivo, el avance del plazo y cuántas vencen esta semana. Abajo están las pendientes por fecha (vencidas, hoy, mañana, esta semana, más adelante y sin fecha), con el tiempo que falta en color según la urgencia. Tiene buscador y una vista de entregadas con su nota.
- **Novedades**: actividades nuevas, contenido nuevo, calificaciones, fechas límite ampliadas y mensajes, foros o exámenes nuevos. Cada una se marca como leída al abrirla.
- **Cursos**: los cursos actuales con sus pendientes y novedades. Cada curso muestra a su docente, sus actividades, su contenido por unidades y sus integrantes: docentes y compañeros con su foto, último acceso y correo, con botones para copiarlo o escribir, y para copiar los correos de todo el grupo.
- **Contenido**: todo el contenido publicado, agrupado por materia y por unidad, en secciones que se colapsan. Tiene un buscador, y el botón ↓ de cada elemento despliega sus archivos para descargarlos ahí mismo.
- **Dentro de Eminus**: una píldora flotante en la esquina con el tiempo que falta para la siguiente entrega y el número de novedades. Al pulsarla se abre la extensión en un panel flotante sobre la página, que se cierra con ×, Esc o un clic fuera. Se desactiva en Ajustes con «Botón flotante en Eminus».
- **Abrir en Eminus**: si ya hay una pestaña de Eminus abierta, se usa esa; si no, se abre una nueva. Antes de abrir una actividad, la página elige el curso en Eminus con las mismas llamadas que Tareas-Eminus, precarga `actividad-principal` y luego abre el detalle, donde aparece «Volver a Eminus». Si la web no tiene sesión, la navegación sigue en cuanto inicias sesión.
- **Detalle**: instrucciones de la actividad (HTML saneado), archivos descargables, tu entrega, la calificación y la retroalimentación. El botón «Entregar en Eminus» abre la actividad en la web. La extensión no envía entregas.
- **Avisos del sistema**:
  - Recordatorios antes de que venza algo: por defecto 1 día, 3 horas y 1 hora antes. Se pueden elegir entre 2 días y 15 minutos.
  - Aviso de cada novedad. Si llegan más de 3 juntas, se agrupan en uno solo.
  - Al tocar un aviso se abre el detalle.
- **Ícono**: muestra las novedades sin leer, o lo que vence en 24 h si no hay novedades. Muestra «!» si la sesión venció.
- **Panel lateral**: el botón ▯ del encabezado deja la extensión abierta junto a la página.

## Cómo funciona

| Archivo | Papel |
| --- | --- |
| `src/background.js` | Service worker. Revisa Eminus cada 15 min (ajustable), compara con lo ya visto, guarda las novedades, manda los avisos, revisa los recordatorios cada minuto sin usar la red y actualiza el número del ícono |
| `src/content/bridge.js` | Corre en `eminus.uv.mx/eminus4`. Pasa el `accessToken` de la web a la extensión y termina la navegación hacia una actividad o hacia el contenido de un curso |
| `src/content/float.js` | Píldora flotante y panel con la extensión (iframe de `app.html?embed=1`) dentro de Eminus |
| `src/content/detail.js` | Botón «Volver a Eminus» en `actividad-detalle` |
| `src/lib/api.js` | Cliente de la API (`eminusapi` y `eminusapi8`), cifrado del acceso igual que el formulario oficial y lectura de archivos |
| `src/lib/vault.js` | Credenciales de «Mantener sesión», cifradas con AES-GCM y una llave no exportable guardada en IndexedDB |
| `src/lib/model.js`, `format.js`, `settings.js`, `links.js` | Reglas compartidas por el service worker, la interfaz y los content scripts: pendientes y novedades, textos de tiempo, ajustes y direcciones entre Eminus y la extensión. Los content scripts los importan como módulos, por eso están en `web_accessible_resources` |
| `src/ui/` | Interfaz compartida por el popup, el panel lateral y la pestaña completa |

Del contenido solo se muestra lo visible y con la fecha de publicación ya cumplida, igual que en la app de escritorio. Así, lo que el docente programa para después se anuncia cuando de verdad se publica.

La primera sincronización y los cursos que aparecen por primera vez se registran sin avisos. Al feed solo entra lo publicado en los últimos 3 días, para que no lleguen decenas de notificaciones del temario completo. El contenido de los cursos se actualiza cada 30 min o al pulsar ⟳, porque cada curso necesita varias consultas.

Los contratos de la API están en `Eminus_iOS/docs/api.md`.

## Pruebas

```bash
node --test tests/*.mjs
```

Las pruebas simulan `chrome` y `fetch` para comprobar la sincronización, las novedades, los avisos, los recordatorios y el número del ícono. También comprueban el orden de navegación al interrumpir una transición.

También se probó la extensión cargada en Chrome for Testing 158, con la red de `eminus.uv.mx` simulada por CDP. La prueba cubrió:
- la toma de la sesión desde la web;
- dos rondas de sincronización con actividad nueva, calificación, contenido y mensajes;
- el filtro de contenido no publicado;
- las vistas de detalle, la descarga de archivos y el aviso agrupado;
- «Abrir en Eminus», que fija el curso y la unidad, reutiliza la pestaña abierta o crea una nueva;
- la píldora flotante, el panel dentro de Eminus y la pestaña Contenido con descarga directa;
- el cierre de sesión;
- el saneado de HTML con `<script>` y `onerror`;
- que ningún elemento se salga horizontalmente.

## Privacidad

Las consultas de cuenta se hacen directamente con `eminus.uv.mx`. Al cerrar sesión se borran el token, las credenciales guardadas, la caché y las novedades. [Política de privacidad](PRIVACY.md)

El ZIP, las capturas y los textos de la ficha están en la [guía de publicación en Chrome Web Store](store/PUBLICAR_CHROME_WEB_STORE.md).
