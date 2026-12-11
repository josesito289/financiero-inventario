# Financiero e Inventario (PWA)

Gestor de inventarios + emisor de cuentas de cobro + libros contables internos, pensado para
Android (probado para Moto G24) como app instalable, **100% offline**, con respaldo/restauración
en JSON.

> **Estado del proyecto: Fase 4 de 4 — completo.** Ver `CHANGELOG.md` para el detalle de cada
> entrega.

## 🚀 Instalación en GitHub Pages

1. Crea (o usa) el repo `financiero-inventario` en tu cuenta de GitHub.
2. Sube **todo el contenido** de este zip a la raíz del repo (no en una subcarpeta).
3. Ve a **Settings → Pages**, selecciona la rama `main` y carpeta `/ (root)`.
4. Espera 1-2 minutos y entra a `https://josesito289.github.io/financiero-inventario/`.
5. Desde el celular (Chrome Android), abre esa URL → menú (⋮) → **"Instalar app"** (o aparece el
   banner "Instala la app" dentro de la propia app). Quedará como un ícono más, funcionando offline.

> Si ya tenías instalada una versión anterior: al reinstalar/actualizar, el Service Worker
> detecta la nueva versión del caché (`fininv-cache-v1.3.0`) y descarga los archivos nuevos
> automáticamente la siguiente vez que abras la app con conexión.

### ¿Por qué ya no debería salir "app ya instalada"?
El `manifest.json` trae `"id": "/financiero-inventario/"` (en vez de `"./"`), que es lo que Android
usa para identificar de forma única la PWA. Con un `id` explícito y coincidente con la ruta real del
repo, Android ya no la confunde con otra instalación previa.

### Si cambias el nombre del repo
Si el repo no se llama `financiero-inventario`, edita en `manifest.json` los campos `id`,
`start_url` y `scope` para que coincidan con la ruta real (ej. `/otro-nombre/`), si no la
instalación como "app nativa" puede fallar.

## 📦 Qué incluye esta entrega (Fase 1 + Fase 2 + Fase 3 + Fase 4 — proyecto completo)

### Fase 1 (ya entregada)
- App shell PWA instalable y **funcional sin conexión**.
- **3 sesiones** nombrables, con datos 100% independientes.
- **Gestión de productos** completa (Tab 3): alta/edición/borrado con imagen, 3 tipos de producto,
  subproductos (BOM), importación CSV/CSV UTF-8/XLSX/TXT con plantilla descargable, Kardex.

### Fase 2 (esta entrega) — Pestaña Principal
- **Saldos**: saldo efectivo (libro diario) y saldo total de cartera, siempre visibles arriba.
- **Resumen por tercero**: elige un tercero y ve su saldo pendiente, total histórico de compras
  (cuentas de cobro) y el detalle de productos comprados.
- **Registro de movimientos**, con los 9 tipos de transacción pedidos (cada uno con su color):
  Ajuste Entrada/Salida, Pago Clientes, Solicitar Préstamo, Prestar Plata, Pago Préstamo, Recibir
  Pago Préstamo, Compra Materiales y Cuenta de Cobro.
  - El buscador de productos filtra automáticamente según el tipo (Materiales para compras,
    Para la venta para cuentas de cobro, ambos para ajustes).
  - **Cuenta de cobro**: pendiente / pago parcial / pagado, generando automáticamente la **Llave
    ID** (`fecha-tercero-secuencia`) para poder identificarla después.
  - **Pago Clientes**: selecciona por Llave ID cuál cuenta de cobro pendiente se está pagando (el
    desplegable solo muestra las que tienen saldo).
  - Motor contable confirmado contigo: el abono de un pago parcial entra como caja en el libro
    diario, y la cartera solo registra el saldo neto pendiente (sin duplicar el descuento).
- **Generar cuenta de cobro**: produce un archivo **.docx real, compatible con Word**, con el
  mismo formato de tu documento de muestra (LA COMPAÑIA / DEBE A / tabla de productos / VALOR EN
  LETRAS / firma), generado **100% en el navegador, sin conexión a internet**.
- **Datos de la empresa** (botón 🏢) y **ficha de cada tercero** (cédula, celular, dirección) para
  completar la cuenta de cobro.
- **Respaldo y restauración JSON** completos (productos + terceros + registros) desde la propia
  Pestaña Principal.

### Fase 3 (esta entrega) — Pestaña Libros
- **Sección 1 — Consulta y modificación de registro**: buscador que encuentra cualquier registro
  por su **Llave ID** (cuentas de cobro) o por **código interno** (`#id`, el resto de tipos), tercero
  o tipo. Al abrir un registro se puede:
  - Editar fecha, productos (cantidad **y costo unitario**, a diferencia de la Pestaña Principal),
    monto directo, estado (pendiente/pago parcial/pagado) y abono — todo excepto el **tipo**, que
    nunca cambia.
  - **Anular el registro**: lo marca como anulado (se ve tachado y con badge "ANULADO" en los
    libros), deja de sumar en los saldos, y bloquea el panel de edición para que no se vuelva a
    tocar por error.
- **Sección 2 — Libro Cartera**: elige un tercero y ve su historial completo de cuentas de cobro y
  pagos, con el **saldo corriente** (débitos menos créditos) calculado línea a línea, más un mini
  resumen (total cartera de todos los terceros, saldo y compras del tercero elegido).
- **Sección 2 — Libro Diario**: todos los movimientos de caja de la sesión, en orden cronológico,
  con el **saldo efectivo corriente** y un encabezado con el saldo total.
- Cada fila de ambos libros tiene un enlace **"Ver / editar"** que abre ese registro directo en la
  Sección 1.
- Todo queda sincronizado con la Pestaña Principal: crear, editar o anular un registro actualiza
  los saldos en ambas pestañas al instante, y el respaldo/restauración JSON también refresca los
  libros.

### Fase 4 (esta entrega) — Pulido visual final y revisión general
- **Corrección de un desbordamiento horizontal real** en la Pestaña Productos: las filas de
  subproducto (Cant. / Unid. medida / Costo tot. sub, etc.) usaban campos sin ancho definido, lo que
  hacía que toda la página se saliera del ancho de la pantalla en un celular angosto como el Moto
  G24. Ahora todos los campos encajan correctamente y la página nunca se desborda.
- **Corrección de contraste de texto** en los 9 chips de "Tipo de registro": varios (Pago Clientes,
  Pago Préstamo, Compra Materiales, Cuenta de Cobro, Ajuste Entrada/Salida) tenían texto blanco con
  muy poco contraste sobre sus colores de fondo, dificultando la lectura. Se oscureció el color del
  texto en cada uno para que sea legible en ambos temas (claro/oscuro).
- **Corrección de modo oscuro**: la caja de "Toca para cargar imagen" y el resumen de subproductos
  en la ficha de producto se quedaban con fondo claro fijo en modo oscuro (se veían como un error
  visual, con texto invisible en el caso del resumen). Ahora ambos se adaptan correctamente al tema
  oscuro.
- Revisión completa de la app a tamaño de celular real (360×800, equivalente a un Moto G24), en modo
  claro y oscuro, recorriendo las 3 pestañas y los modales principales (empresa, tercero, sesiones).
- Pequeños ajustes de texto (placeholders abreviados) y manejo de errores más consistente (algunos
  botones no mostraban un mensaje si algo fallaba al guardar; ahora todos lo hacen).
- Revisión general de código: sin errores de sintaxis, sin código de depuración olvidado, archivos
  del Service Worker y de precache consistentes con los del proyecto.

## 🏁 Proyecto completo

Las 4 fases planeadas están entregadas. Si en el futuro quieres pedir ajustes o nuevas funciones,
puedes seguir usando este mismo repositorio como base.

## ✅ Cómo se verificó esta entrega

No es solo código escrito: antes de entregarlo se probó con un navegador real (Chromium vía
Playwright), simulando un uso completo:
- Se registraron cuentas de cobro (pendiente y pago parcial), un pago de cliente, una compra de
  materiales, un ajuste de entrada y préstamos — y **cada saldo resultante se verificó a mano**
  contra el valor esperado (coinciden exactamente).
- Se generó una cuenta de cobro real desde la propia app y se validó su XML contra el esquema
  oficial de Word (`validate.py` → *All validations PASSED!*) y se revisó visualmente convertida a
  PDF: coincide con el formato de tu documento de muestra.
- Se probó el respaldo JSON completo: exportar, restaurar en una sesión nueva, y confirmar que los
  saldos y productos quedan idénticos.
- **Fase 3**: se registró una cuenta de cobro, se buscó por Llave ID en la Pestaña Libros, se
  verificó el Libro Cartera (saldo y conteo de filas), se editó la cantidad de un ítem directo en el
  panel de edición y se confirmó que el saldo se recalcula tanto en Libro Cartera como en el saldo
  total de la Pestaña Principal, se registró un pago de cliente contra esa cuenta de cobro y se
  verificó el Libro Diario (filas y saldo corriente), y finalmente se anuló ese pago y se confirmó
  que el registro queda marcado "ANULADO", bloqueado para edición, y que los saldos revierten
  exactamente al valor anterior al pago.
- Se repitieron las pruebas de Fase 1 y Fase 2 junto con las de Fase 3 para confirmar que no hay
  regresiones.
- **Fase 4**: se tomaron capturas de pantalla de las 3 pestañas y los modales principales, en modo
  claro y oscuro, a tamaño de celular real (360×800 px), y se revisaron visualmente una por una. Se
  usó un script de verificación automática que detecta elementos que se salen del ancho de la
  pantalla (`document.body.scrollWidth` contra el ancho del viewport), confirmando que, tras los
  arreglos, la página nunca se desborda (antes sí lo hacía en la Pestaña Productos). Se repitieron
  las pruebas de las Fases 1, 2 y 3 una vez más sobre el código ya pulido.
- Sin errores de consola/runtime en ningún paso, en ninguna fase.

## 🗂️ Estructura del proyecto

```
financiero-inventario/
├── index.html
├── manifest.json          ← id/start_url/scope ya configurados para tu repo
├── sw.js                   ← Service Worker (cache offline, v1.3.0)
├── css/style.css           ← Tema lavanda + menta
├── js/
│   ├── util.js              ← Parsers de número colombiano, fechas, toasts, CSV
│   ├── db.js                 ← IndexedDB + 3 sesiones + terceros
│   ├── company.js            ← Datos de la empresa ("LA COMPAÑIA")
│   ├── letras.js              ← Número a letras en español (para la cuenta de cobro)
│   ├── products.js            ← Import/CRUD/Kardex de productos
│   ├── registros.js           ← Motor contable: débitos/créditos, saldos, Llave ID
│   ├── cuenta_cobro_doc.js     ← Arma el contenido de la cuenta de cobro
│   ├── principal.js            ← UI de la Pestaña Principal
│   ├── libros.js               ← UI de la Pestaña Libros (consulta/edición/anulación, Diario, Cartera)
│   ├── app.js                  ← Orquestación general + Tab Productos
│   └── vendor/                 ← Librerías propias, sin CDN ni dependencias:
│       ├── inflate-mini.js     ←   lector DEFLATE (para leer .xlsx)
│       ├── zip-mini.js         ←   lector ZIP (para leer .xlsx)
│       ├── xlsx-mini.js        ←   lector .xlsx completo
│       ├── zip-writer-mini.js  ←   escritor ZIP (para crear .docx)
│       └── docx-mini.js        ←   escritor .docx (Word) completo
└── icons/                      ← Íconos PWA
```

Tanto el lector `.xlsx` (Fase 1) como el escritor `.docx` (Fase 2) se construyeron **desde cero**,
sin ninguna librería externa ni CDN, porque el entorno de desarrollo no tenía salida a internet
para traer paquetes de terceros y, sobre todo, porque la cuenta de cobro debe poder generarse en el
celular del usuario final, sin conexión. Ambos se probaron contra archivos reales y se validaron
con las herramientas oficiales de Office Open XML.

## 💾 Respaldo de datos

Desde la Pestaña Principal: **"⬇️ Respaldo JSON"** descarga todo (productos, terceros y
registros) de la sesión activa; **"⬆️ Cargar respaldo"** lo restaura (reemplaza los datos de la
sesión actual, pide confirmación antes de hacerlo).
