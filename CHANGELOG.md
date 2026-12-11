# Changelog

Formato: [Fase] - fecha. Este proyecto se entrega por fases incrementales.

## [Fase 4] - 2026-12-10

Última fase planeada — pulido visual final y revisión general de toda la app. Proyecto completo.

### Corregido
- **Desbordamiento horizontal real en la Pestaña Productos** (Tab 3): las filas de subproducto
  (Cant., Unid. medida, Costo tot. sub, Costo unit. prov., Costo tot. prov., Present. prov.) usaban
  `<input>` sin ancho definido dentro de un grid de 3 columnas, así que cada uno tomaba su ancho
  intrínseco de navegador (~170px), forzando toda la página a desbordarse más del doble de su ancho
  en una pantalla de celular angosta (confirmado en un viewport de 360px, equivalente al Moto G24:
  la página se expandía a 978px). Esto a su vez hacía que la caja "Toca para cargar imagen" se viera
  desproporcionadamente grande. Corregido dándole `width:100%` y `min-width:0` a esos campos y a sus
  contenedores flex/grid padres (`.product-edit-left`, `.product-edit-right`, `.item-row .nums`,
  `.provider-box .pb-row`). Verificado con un script que mide `document.body.scrollWidth`: antes
  978px, después exactamente 360px (igual al viewport) en todas las pantallas de la app.
- **Contraste de texto insuficiente en los chips de "Tipo de registro"**: 5 de los 9 chips (Ajuste
  Entrada/Salida, Pago Clientes, Pago Préstamo, Compra Materiales, Cuenta de Cobro) usaban texto
  blanco sobre fondos de tono claro/medio, con una relación de contraste tan baja como 2.3:1 en
  algunos casos (muy por debajo del mínimo recomendado de 4.5:1 para texto de ese tamaño). Se
  oscureció el color del texto de cada uno, manteniendo los mismos colores de fondo, llevando todos
  a una relación de contraste de al menos ~4.2:1 (la mayoría por encima de 4.5:1).
- **Modo oscuro roto en dos elementos de la Pestaña Productos**: la caja "Toca para cargar imagen"
  y el resumen de subproductos ("Subproductos / Insumos") usaban colores de fondo pastel fijos
  (pensados solo para modo claro) sin un color de texto adaptado, lo que en modo oscuro se veía como
  una caja clara "rota" en medio de una interfaz oscura, con el texto del resumen prácticamente
  invisible (texto casi blanco sobre fondo casi blanco). Se añadieron variables de tema específicas
  (`--upload-box-bg/border/text`, `--provider-box-bg/text`, `--autocomplete-hl-bg/text`) que se
  adaptan correctamente en modo oscuro sin afectar otros usos de los colores lavanda/menta
  compartidos (como los encabezados de tabla, que deben seguir siendo claros a propósito).
- **Selector "Tipo producto" cortaba el texto** ("Para la ven" en vez de "Para la venta") sin ninguna
  indicación visual de que el texto estaba incompleto — se añadió `text-overflow: ellipsis`.
- Dos botones (**Generar cuenta de cobro** y **Guardar producto**) no mostraban ningún mensaje de
  error si la operación fallaba internamente (a diferencia de todos los demás botones de guardado).
  Se añadió manejo de errores consistente con el resto de la app.
- Placeholder "Buscar o crear tercero…" se veía cortado en el campo de la Pestaña Principal;
  acortado a "Buscar/crear…" para que quepa sin cortarse.

### Verificado en esta entrega
- Revisión visual completa a tamaño de celular real (360×800 px, equivalente al Moto G24), en modo
  claro y oscuro, de las 3 pestañas y los modales principales (empresa, ficha de tercero, sesiones,
  consulta/edición de registro, Libro Cartera, Libro Diario).
- Verificación automática de que ninguna pantalla desborda el ancho de la ventana
  (`document.body.scrollWidth` igual al ancho del viewport en todos los casos).
- Revisión de contraste de texto en los 9 chips de tipo de registro (antes y después del arreglo).
- Revisión de código: `node --check` en todos los archivos JS (sin errores), sin código de
  depuración olvidado, lista de precache del Service Worker consistente con los archivos reales del
  proyecto, íconos del manifest presentes.
- Se re-ejecutaron las pruebas completas de las Fases 1, 2 y 3 sobre el código ya pulido: **cero
  regresiones, cero errores de consola/runtime**.
- Se subió la versión del caché del Service Worker a `v1.3.0` (el CSS cambió).

## [Fase 3] - 2026-12-10

### Añadido
- **Pestaña Libros**, completa:
  - **Sección 1 — Consulta y modificación de registro**: buscador que encuentra cualquier registro
    por Llave ID (cuentas de cobro) o por código interno `#id` (el resto de tipos), tercero o tipo
    (`Registros.listRegistrosOrdenados` + `Registros.etiquetaRegistro`). Al elegir un resultado se
    abre un panel con fecha, productos (cantidad **y costo unitario editables**, a diferencia del
    formulario de creación en la Pestaña Principal), monto directo, estado/abono de cuenta de
    cobro y la Llave ID de referencia si es un Pago Clientes — todo editable excepto el **tipo**.
  - **Botón "Anular registro"**: marca el registro como anulado (deja de sumar en los saldos),
    muestra el badge "ANULADO" y bloquea el panel para que no se vuelva a editar por error.
  - **Libro Cartera**: por tercero, historial completo de cuentas de cobro y pagos con el saldo
    corriente línea a línea, más mini resumen (total cartera global, saldo y compras del tercero
    elegido), con filas tachadas para los registros anulados.
  - **Libro Diario**: todos los movimientos de caja de la sesión en orden cronológico, con saldo
    efectivo corriente y encabezado de saldo total.
  - Cada fila de ambos libros tiene un enlace "Ver / editar" que abre ese registro directo en la
    Sección 1 (`libros.js`: `renderLibroCartera`, `renderLibroDiario`).
  - Todo sincronizado en vivo con la Pestaña Principal y entre sí: crear, editar o anular un
    registro actualiza los saldos en ambas pestañas al instante; el respaldo/restauración JSON
    también refresca los libros (`principal.js` llama a `Libros.resetPanel/setupFiltroCartera/
    refreshAll` tras restaurar).
- Extensiones en `registros.js`: `listRegistrosOrdenados`, `etiquetaRegistro`, `libroDiarioRows`,
  `libroCarteraRows` — todas calculadas dinámicamente a partir de los registros existentes, sin
  nuevas tablas de base de datos.

### Corregido
- El campo "Cuenta de cobro que paga este registro" (al abrir un Pago Clientes en la Pestaña
  Libros) se quedaba visualmente vacío aunque el dato correcto existía — el código escribía
  `.textContent` sobre un `<input disabled>`, que no actualiza lo que se ve en pantalla. Corregido
  a `.value`. Encontrado por revisión visual de una captura de pantalla durante las pruebas, no por
  un fallo de los cálculos (el saldo nunca estuvo mal, solo la visualización de ese campo).
- El filtro de tercero del Libro Cartera (`setupFiltroCartera`) se reconstruye cada vez que se
  entra a la pestaña, se cambia de sesión o se restaura un respaldo; antes esto podía acumular
  listeners duplicados y además perdía el tercero seleccionado visualmente aunque los datos
  seguían correctos. Corregido: ahora usa `onchange` (reemplaza en vez de acumular) y conserva la
  selección visible si el tercero elegido sigue existiendo.

### Verificado en esta entrega
- Se registró una cuenta de cobro, se encontró por Llave ID en el buscador de la Pestaña Libros, y
  se verificó el saldo y conteo de filas del Libro Cartera contra el valor esperado a mano.
- Se editó la cantidad de un ítem directamente en el panel de edición de Libros y se confirmó que
  el saldo se recalcula correctamente tanto en el Libro Cartera como en el saldo total de cartera
  de la Pestaña Principal.
- Se registró un Pago Clientes contra esa misma cuenta de cobro (por su Llave ID) y se verificó que
  el Libro Diario muestra las dos filas con el saldo corriente correcto en cada una y en el
  encabezado.
- Se abrió ese Pago Clientes desde el enlace "Ver / editar", se anuló, y se confirmó: aparece el
  badge "ANULADO", los campos quedan deshabilitados, los botones de acción se ocultan, y los saldos
  (efectivo y cartera) revierten exactamente al valor anterior al pago.
- Se re-ejecutaron las pruebas de la Fase 1 (Tab Productos) y la Fase 2 (Pestaña Principal) junto
  con las de esta fase, sin regresiones.
- Sin errores de consola/runtime en ningún paso.

### Pendiente para próximas fases
- Fase 4: pulido visual final y revisión general de toda la app.

## [Fase 2] - 2026-12-08

### Añadido
- **Motor contable** (`registros.js`) con los 9 tipos de registro pedidos, cada uno con su color,
  y el cómputo de débito/crédito confirmado contigo:
  - Libro diario (caja): débito en Ajuste Entrada, Pago Clientes, Solicitar Préstamo y Recibir Pago
    Préstamo; crédito en Ajuste Salida, Prestar Plata, Pago Préstamo y Compra Materiales. Cuenta de
    cobro: pendiente no toca caja, pago parcial lleva el abono al débito, pagado lleva el total.
  - Libro cartera (deudores): débito = total de la cuenta de cobro (pendiente) o total menos abono
    (pago parcial); nada si nace pagada. Crédito = lo que un "Pago Clientes" aplica contra una
    factura puntual por su Llave ID. Sin doble conteo (confirmado en el chat con un ejemplo
    numérico antes de programarlo).
- **Llave ID** automática (`fecha-tercero-secuencia`) para cada cuenta de cobro, con secuencia
  propia por tercero; selector de facturas pendientes (con saldo > 0) al registrar un Pago Cliente.
- **Generador de cuenta de cobro en .docx** (`cuenta_cobro_doc.js` + `vendor/docx-mini.js` +
  `vendor/zip-writer-mini.js`): reproduce el formato exacto del documento de muestra (LA COMPAÑIA /
  DEBE A / tabla de productos / TOTAL A PAGAR / VALOR EN LETRAS / firma), escrito 100% en el
  navegador sin ninguna librería externa. Validado contra el esquema oficial de Word.
- **Número a letras en español** (`letras.js`), estilo colombiano ("SESENTA Y CINCO MIL CIENTO
  CUARENTA Y DOS PESOS M/CTE."), probado contra el valor exacto del documento de muestra.
- **Datos de la empresa** configurables (nombre, NIT, ciudad, departamento) para el encabezado "LA
  COMPAÑIA" de cada cuenta de cobro.
- **Ficha de tercero** ampliada: cédula, celular y dirección (se usan en la firma de la cuenta de
  cobro), editable desde el botón 👤 junto al selector de tercero.
- **Pestaña Principal** completa: saldos (efectivo + cartera), resumen por tercero (saldo, total
  compras, productos comprados), formulario de registro con chips de tipo coloreados, buscador de
  productos filtrado por tipo de registro, campos dinámicos según el tipo elegido.
- **Respaldo y restauración JSON** ahora accesibles desde la propia interfaz (antes solo existía la
  capa de datos).

### Corregido
- El respaldo JSON llevaba por error el mismo BOM (marca UTF-8) que se usa para que Excel abra bien
  los CSV; en algunos casos eso rompía `JSON.parse` al restaurar. Se separó la descarga de texto
  para que el JSON se genere sin BOM, y además se añadió una limpieza defensiva al restaurar por si
  se carga un respaldo antiguo que sí lo tuviera.

### Verificado en esta entrega
- Se recorrió el flujo completo en un navegador real (Chromium/Playwright): cuenta de cobro
  pendiente, cuenta de cobro con pago parcial, pago de cliente contra una Llave ID específica,
  compra de materiales, ajuste de entrada y un ciclo de préstamo — **los saldos resultantes se
  verificaron a mano en cada paso y coinciden exactamente** con lo esperado.
- La cuenta de cobro generada por la app (no una prueba aislada) se validó contra el esquema XML
  oficial de Word (*All validations PASSED!*) y se revisó visualmente convertida a PDF, coincidiendo
  con el formato del documento de muestra que enviaste.
- Se probó el ciclo completo de respaldo → restauración en una sesión nueva: saldos y productos
  quedaron idénticos a los originales.
- Se re-ejecutaron las pruebas de la Fase 1 (Tab Productos) para confirmar que no hubo regresiones.
- Sin errores de consola/runtime en ningún escenario probado.

### Pendiente para próximas fases
- Fase 3: Pestaña Libros (libro diario, libro cartera en tabla, consulta/edición/anulación por
  Llave ID). *(Entregada — ver sección [Fase 3] arriba.)*
- Fase 4: pulido visual final.

## [Fase 1] - 2026-12-06

### Añadido
- Esqueleto PWA instalable: `manifest.json` con `id`, `start_url` y `scope` apuntando a
  `https://josesito289.github.io/financiero-inventario/` (corrige el problema de Android
  detectando la app como "ya instalada").
- Service Worker (`sw.js`) con cache del app shell: la app abre y funciona sin conexión tras la
  primera visita.
- Íconos PWA 192/512 (normal y maskable) generados en la paleta lavanda + menta.
- Gestión de 3 sesiones nombrables con aislamiento total de datos (una base IndexedDB por sesión).
- Capa de datos (`db.js`): esquema IndexedDB con stores `productos`, `terceros`, `registros` y
  `meta`, más export/import completo (usado en fases siguientes para el respaldo JSON).
- Módulo de productos (`products.js`):
  - Importación desde CSV, CSV UTF-8, TXT y **XLSX**.
  - Lector `.xlsx` propio (`js/vendor/inflate-mini.js` + `zip-mini.js` + `xlsx-mini.js`), sin
    dependencias externas ni CDN, probado contra un archivo `.xlsx` real comprimido con DEFLATE.
  - Agrupación automática de filas por `CodigoProducto`, uniendo las líneas de subproducto cuando
    `ContieneSubProducto = Si`.
  - Validación de columnas obligatorias y de las columnas de subproducto cuando aplica, con
    reporte de errores y avisos (no bloquea la importación completa, solo omite lo inválido).
  - Aviso cuando un `Subproducto` referenciado no coincide con ningún producto `Materiales`
    existente (para saber si la salida automática va a funcionar).
  - Generador de plantilla CSV descargable con el encabezado exacto solicitado.
  - **Corrección del bug del "cero de más"**: el parser de números ahora limpia primero los puntos
    de miles y luego convierte la coma en separador decimal (antes se hacía al revés / incompleto,
    lo que desplazaba la escala del número).
  - Cálculo de Kardex por producto (solo tipos Materiales y Para la venta) y resumen de inventario
    valorizado — ambos ya conectados a los registros del libro diario, listos para cuando la Fase 2
    empiece a generar esos registros.
- Interfaz (Tab 3 — Gestión de productos): formulario de edición con imagen, subproductos
  editables, buscador con autocompletado, y tabla de Kardex con filtro de fechas/histórico.
- Tema visual lavanda + menta, sans-serif, con soporte de modo oscuro automático.
- Navegación inferior de 3 pestañas (Principal y Libros quedan como placeholders hasta sus fases).

### Verificado en esta entrega
- Importación probada contra tu `productos.csv` real (48 filas → 12 productos agrupados
  correctamente); se detectaron y reportaron 2 inconsistencias reales en ese archivo (faltan datos
  de proveedor en las líneas "Piñas navideñas" y "Mano de obra" de los 4 productos Ancheta) — no
  son un bug de la app, son datos incompletos en el CSV original.
- Aislamiento de datos entre sesiones verificado (cambiar de sesión muestra 0 productos en una
  sesión nueva y conserva los datos al volver).
- Sin errores de consola/runtime en Chromium (Playwright) durante navegación, importación,
  edición de producto y cambio de sesión.

### Pendiente para próximas fases
- Fase 2: Pestaña Principal (saldos, resumen por tercero, registro de movimientos, generación de
  cuenta de cobro en archivo compatible con Word).
- Fase 3: Pestaña Libros (libro diario, libro cartera, consulta/edición/anulación por Llave ID).
- Fase 4: Botones de respaldo/restauración JSON en la UI (la capa de datos ya está lista desde esta
  fase) y pulido visual final.
