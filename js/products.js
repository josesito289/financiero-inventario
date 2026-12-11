/* ============================================================
   products.js — Lógica de productos: import CSV/XLSX/TXT,
   plantilla descargable, CRUD, Kardex y resumen valorizado.
   ============================================================ */

const Products = (() => {

  const REQUIRED_COLS = ['NombreProducto', 'Costo', 'TipoProducto', 'Presentacion', 'UnidadCompra', 'CodigoProducto', 'ContieneSubProducto'];
  const SUB_COLS = ['Subproducto', 'CantidadSubproducto', 'UnidadMedida', 'CostoTotalSubProducto', 'CostoUnitarioSubProductoProveedor', 'CostoTotalProveedor', 'PresentacionProveedor'];
  const TIPOS = ['Materiales', 'Activos fijos', 'Para la venta'];
  const TIPOS_CON_KARDEX = ['Materiales', 'Para la venta'];

  function normalizeTipo(raw) {
    const r = (raw || '').trim().toLowerCase();
    if (r === 'materiales' || r === 'material') return 'Materiales';
    if (r.startsWith('activo')) return 'Activos fijos';
    if (r.startsWith('para la venta') || r === 'venta') return 'Para la venta';
    return raw ? raw.trim() : '';
  }
  function normalizeSiNo(raw) {
    const r = (raw || '').trim().toLowerCase();
    return (r === 'si' || r === 'sí' || r === 'yes' || r === 'true' || r === '1') ? 'Si' : 'No';
  }

  // ---------- Lectura de archivo (CSV / TXT / XLSX) ----------
  async function parseImportFile(file) {
    const name = file.name.toLowerCase();
    if (name.endsWith('.xlsx') || name.endsWith('.xlsm')) {
      const ab = await Util.fileToArrayBuffer(file);
      return XlsxMini.parseXlsxArrayBuffer(ab);
    }
    const text = await Util.fileToText(file);
    return Util.parseDelimitedText(text);
  }

  /** Agrupa las filas parseadas en productos (uniendo filas de subproductos por CodigoProducto). */
  function groupRowsToProducts(rows) {
    const errores = [];
    const avisos = [];
    const groups = new Map(); // codigoProducto -> [rows]
    const order = [];

    rows.forEach((row, idx) => {
      const codigo = (row.CodigoProducto || '').trim();
      if (!codigo) { errores.push(`Fila ${idx + 2}: falta CodigoProducto, se omite.`); return; }
      if (!groups.has(codigo)) { groups.set(codigo, []); order.push(codigo); }
      groups.get(codigo).push({ row, idx });
    });

    const productos = [];

    order.forEach(codigo => {
      const entries = groups.get(codigo);
      const first = entries[0].row;
      const rowNum = entries[0].idx + 2;

      const faltantes = REQUIRED_COLS.filter(c => !(first[c] && String(first[c]).trim() !== ''));
      if (faltantes.length) {
        errores.push(`Producto "${codigo}" (fila ${rowNum}): faltan columnas obligatorias: ${faltantes.join(', ')}. Producto omitido.`);
        return;
      }

      const tipoProducto = normalizeTipo(first.TipoProducto);
      if (!TIPOS.includes(tipoProducto)) {
        errores.push(`Producto "${codigo}" (fila ${rowNum}): TipoProducto "${first.TipoProducto}" no es válido (debe ser Materiales, Activos fijos o Para la venta). Producto omitido.`);
        return;
      }

      const contieneSub = normalizeSiNo(first.ContieneSubProducto);
      let subproductos = [];

      if (contieneSub === 'Si') {
        entries.forEach(({ row, idx }) => {
          const faltaSub = SUB_COLS.filter(c => !(row[c] && String(row[c]).trim() !== ''));
          if (faltaSub.length) {
            avisos.push(`Producto "${codigo}" (fila ${idx + 2}): ContieneSubProducto=Si requiere todas las columnas de subproducto; faltan: ${faltaSub.join(', ')}. Esta línea de subproducto se omite.`);
            return;
          }
          subproductos.push({
            subproducto: row.Subproducto.trim(),
            cantidadSubproducto: Util.parseCOPNumber(row.CantidadSubproducto),
            unidadMedida: row.UnidadMedida.trim(),
            costoTotalSubProducto: Util.parseCOPNumber(row.CostoTotalSubProducto),
            costoUnitarioSubProductoProveedor: Util.parseCOPNumber(row.CostoUnitarioSubProductoProveedor),
            costoTotalProveedor: Util.parseCOPNumber(row.CostoTotalProveedor),
            presentacionProveedor: row.PresentacionProveedor.trim()
          });
        });
        if (!subproductos.length) {
          errores.push(`Producto "${codigo}": ContieneSubProducto=Si pero ninguna línea de subproducto es válida. Producto omitido.`);
          return;
        }
      }

      productos.push({
        codigoProducto: codigo,
        nombreProducto: first.NombreProducto.trim(),
        costo: Util.parseCOPNumber(first.Costo),
        tipoProducto,
        presentacion: first.Presentacion.trim(),
        unidadCompra: first.UnidadCompra.trim(),
        contieneSubProducto: contieneSub,
        subproductos,
        imagen: null,
        updatedAt: new Date().toISOString()
      });
    });

    return { productos, errores, avisos };
  }

  /** Importa un archivo completo: parsea, agrupa, valida nombres de subproducto
   *  contra materiales existentes, conserva imágenes ya cargadas y guarda en DB. */
  async function importFile(file) {
    const { headers, rows } = await parseImportFile(file);
    const faltanCols = REQUIRED_COLS.filter(c => !headers.includes(c));
    if (faltanCols.length) {
      throw new Error('El archivo no tiene las columnas obligatorias: ' + faltanCols.join(', '));
    }
    const { productos, errores, avisos } = groupRowsToProducts(rows);

    // Validar que los subproductos referenciados existan como Materiales (aviso, no bloquea)
    const existentes = await DB.getAllProductos();
    const nombresMateriales = new Set(
      existentes.filter(p => p.tipoProducto === 'Materiales').map(p => p.nombreProducto.toLowerCase())
    );
    productos.forEach(p => {
      // también considerar materiales que vienen en el mismo archivo
      const materialesEnArchivo = new Set(productos.filter(x => x.tipoProducto === 'Materiales').map(x => x.nombreProducto.toLowerCase()));
      p.subproductos.forEach(sp => {
        const n = sp.subproducto.toLowerCase();
        if (!nombresMateriales.has(n) && !materialesEnArchivo.has(n)) {
          avisos.push(`Producto "${p.nombreProducto}": el subproducto "${sp.subproducto}" no coincide con ningún producto tipo Materiales existente (la salida automática no podrá aplicarse hasta crearlo).`);
        }
      });
    });

    // Conservar imagen previa si el producto ya existía
    const existingMap = new Map(existentes.map(p => [p.codigoProducto, p]));
    productos.forEach(p => {
      const prev = existingMap.get(p.codigoProducto);
      if (prev && prev.imagen) p.imagen = prev.imagen;
    });

    if (productos.length) await DB.saveProductosBulk(productos);
    return { importados: productos.length, errores, avisos, total: rows.length };
  }

  // ---------- Plantilla descargable ----------
  function generateTemplateCSV() {
    const headers = REQUIRED_COLS.concat(SUB_COLS.filter(c => c !== 'Subproducto')).join(';');
    // Construimos encabezado completo en el orden exacto solicitado:
    const fullHeaders = ['NombreProducto', 'Costo', 'TipoProducto', 'Presentacion', 'UnidadCompra', 'CodigoProducto',
      'ContieneSubProducto', 'Subproducto', 'CantidadSubproducto', 'UnidadMedida', 'CostoTotalSubProducto',
      'CostoUnitarioSubProductoProveedor', 'CostoTotalProveedor', 'PresentacionProveedor'];
    const ejemplo1 = ['Ancheta Pequeña Verde Rojo', '21.630', 'Para la venta', 'Und', '1', '100-1', 'Si', 'Zuncho Un tono', '40', 'metro', '8.000', '200', '200', '1'];
    const ejemplo2 = ['Ancheta Pequeña Verde Rojo', '21.630', 'Para la venta', 'Und', '1', '100-1', 'Si', 'Cinta Rojo Raso', '0,4', 'Metros X 1,2cm ancho', '197', '492', '24.605', '50'];
    const ejemplo3 = ['Cinta Rojo Raso', '24.605', 'Materiales', 'x50metros', '50', '110-1', 'No', '', '', '', '', '', '', ''];
    const lines = [fullHeaders.join(';'), ejemplo1.join(';'), ejemplo2.join(';'), ejemplo3.join(';')];
    Util.downloadTextFile('plantilla_productos.csv', lines.join('\r\n'));
  }

  // ---------- CRUD ----------
  async function saveProduct(p) {
    p.updatedAt = new Date().toISOString();
    return DB.saveProducto(p);
  }
  async function deleteProduct(codigo) { return DB.deleteProducto(codigo); }
  async function getAll() { return DB.getAllProductos(); }
  async function searchByName(term, tipos = null) {
    const all = await DB.getAllProductos();
    const t = (term || '').trim().toLowerCase();
    return all.filter(p => {
      if (tipos && !tipos.includes(p.tipoProducto)) return false;
      if (!t) return true;
      return p.nombreProducto.toLowerCase().includes(t) || p.codigoProducto.toLowerCase().includes(t);
    }).slice(0, 25);
  }

  // ---------- Imagen (redimensionada a máx 480px para no inflar el respaldo JSON) ----------
  function resizeImageFile(file, maxSize = 480) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const reader = new FileReader();
      reader.onload = () => {
        img.onload = () => {
          let { width, height } = img;
          if (width > height && width > maxSize) { height = Math.round(height * maxSize / width); width = maxSize; }
          else if (height > maxSize) { width = Math.round(width * maxSize / height); height = maxSize; }
          const canvas = document.createElement('canvas');
          canvas.width = width; canvas.height = height;
          canvas.getContext('2d').drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  // ---------- Kardex (calculado a partir de los registros del libro diario) ----------
  // tipos que afectan kardex: ajuste_entrada, ajuste_salida, compra_materiales, cuenta_cobro
  async function computeKardex(codigoProducto, { desde = null, hasta = null } = {}) {
    const registros = await DB.getAllRegistros();
    const tiposKardex = ['ajuste_entrada', 'ajuste_salida', 'compra_materiales', 'cuenta_cobro'];
    const filas = [];
    registros
      .filter(r => !r.anulado && tiposKardex.includes(r.tipo))
      .filter(r => (!desde || r.fecha >= desde) && (!hasta || r.fecha <= hasta))
      .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.id - b.id)))
      .forEach(r => {
        (r.items || []).forEach(it => {
          if (it.codigoProducto !== codigoProducto) return;
          const esEntrada = (r.tipo === 'ajuste_entrada' || r.tipo === 'compra_materiales');
          const esSalida = (r.tipo === 'ajuste_salida' || r.tipo === 'cuenta_cobro');
          filas.push({
            tipo: r.tipo, fecha: r.fecha, tercero: r.terceroNombre || '',
            producto: it.nombreProducto, cantidad: it.cantidad, costo: it.costo, costoTotal: it.costoTotal,
            entrada: esEntrada ? it.cantidad : 0,
            salida: esSalida ? it.cantidad : 0,
            valorEntrada: esEntrada ? it.costoTotal : 0,
            valorSalida: esSalida ? it.costoTotal : 0
          });
        });
      });
    let saldo = 0, saldoValor = 0;
    filas.forEach(f => {
      saldo += f.entrada - f.salida;
      saldoValor += f.valorEntrada - f.valorSalida;
      f.saldo = saldo; f.saldoValor = saldoValor;
    });
    return filas;
  }

  /** Resumen de inventario para el panel derecho de la pestaña Productos. */
  async function computeInventorySummary() {
    const productos = await DB.getAllProductos();
    const registros = await DB.getAllRegistros();
    const tiposKardex = ['ajuste_entrada', 'ajuste_salida', 'compra_materiales', 'cuenta_cobro'];
    const saldoPorProducto = new Map();

    registros.filter(r => !r.anulado && tiposKardex.includes(r.tipo)).forEach(r => {
      const esEntrada = (r.tipo === 'ajuste_entrada' || r.tipo === 'compra_materiales');
      (r.items || []).forEach(it => {
        const cur = saldoPorProducto.get(it.codigoProducto) || { unidades: 0, valor: 0 };
        const signo = esEntrada ? 1 : -1;
        cur.unidades += signo * it.cantidad;
        cur.valor += signo * it.costoTotal;
        saldoPorProducto.set(it.codigoProducto, cur);
      });
    });

    let totalValor = 0, totalUnidades = 0;
    productos.forEach(p => {
      if (!TIPOS_CON_KARDEX.includes(p.tipoProducto)) return;
      const s = saldoPorProducto.get(p.codigoProducto);
      if (s) { totalValor += s.valor; totalUnidades += s.unidades; }
    });

    return { totalValor, totalUnidades, totalProductos: productos.length, saldoPorProducto };
  }

  return {
    REQUIRED_COLS, SUB_COLS, TIPOS, TIPOS_CON_KARDEX,
    parseImportFile, groupRowsToProducts, importFile, generateTemplateCSV,
    saveProduct, deleteProduct, getAll, searchByName, resizeImageFile,
    computeKardex, computeInventorySummary, normalizeTipo, normalizeSiNo
  };
})();
