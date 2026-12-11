/* ============================================================
   registros.js — Motor contable: tipos de registro, cómputo de
   débito/crédito para el Libro Diario y el Libro Cartera (de
   deudores), saldo efectivo, saldo cartera por tercero, manejo
   de Llave ID y balance de cuentas de cobro pendientes.

   Reglas de negocio confirmadas con el usuario (ver chat):
   - Libro diario (caja):
       Débito: ajuste_entrada (total), pago_cliente (monto),
                solicitar_prestamo (monto), recibir_pago_prestamo (monto),
                cuenta_cobro: pendiente=0, pago_parcial=abono, pagado=total.
       Crédito: ajuste_salida (total), prestar_plata (monto),
                 pago_prestamo (monto), compra_materiales (total).
   - Libro cartera (por tercero, deudores):
       Débito: cuenta_cobro: pendiente=total, pago_parcial=(total-abono), pagado=0.
       Crédito: pago_cliente (monto, aplicado contra una factura por Llave ID).
       (El abono de un "pago parcial" al crear la cuenta de cobro SOLO
        afecta el libro diario como entrada de caja; no genera una fila
        de crédito adicional en cartera, para no duplicar el descuento.)
   ============================================================ */

const Registros = (() => {

  const TIPOS = {
    ajuste_entrada:        { label: 'Ajuste Entrada',        color: 'gris',          usaProductos: true,  tiposProducto: ['Materiales', 'Para la venta'] },
    ajuste_salida:         { label: 'Ajuste Salida',         color: 'gris',          usaProductos: true,  tiposProducto: ['Materiales', 'Para la venta'] },
    pago_cliente:          { label: 'Pago Clientes',         color: 'verde',         usaProductos: false },
    solicitar_prestamo:    { label: 'Solicitar Préstamo',    color: 'amarillo_oscuro', usaProductos: false },
    prestar_plata:         { label: 'Prestar Plata',         color: 'verde_pastel',  usaProductos: false },
    pago_prestamo:         { label: 'Pago Préstamo',         color: 'aguamarina',    usaProductos: false },
    recibir_pago_prestamo: { label: 'Recibir Pago Préstamo', color: 'azul_fosfo',    usaProductos: false },
    compra_materiales:     { label: 'Compra Materiales',     color: 'naranja',       usaProductos: true,  tiposProducto: ['Materiales'] },
    cuenta_cobro:          { label: 'Cuenta de Cobro',       color: 'rojo',          usaProductos: true,  tiposProducto: ['Para la venta'] }
  };

  const ESTADOS_CC = ['pendiente', 'pago_parcial', 'pagado'];

  function tipoInfo(tipo) { return TIPOS[tipo]; }

  // ---------- Cómputo de un registro individual ----------
  /** Devuelve { diarioDebito, diarioCredito, carteraDebito, carteraCredito } para un registro ya guardado. */
  function computeAmounts(r) {
    const total = r.costoTotalRegistro || 0;
    const abono = r.valorAbono || 0;
    const monto = r.montoDirecto || 0;
    let diarioDebito = 0, diarioCredito = 0, carteraDebito = 0, carteraCredito = 0;

    switch (r.tipo) {
      case 'ajuste_entrada': diarioDebito = total; break;
      case 'ajuste_salida': diarioCredito = total; break;
      case 'pago_cliente': diarioDebito = monto; carteraCredito = monto; break;
      case 'solicitar_prestamo': diarioDebito = monto; break;
      case 'recibir_pago_prestamo': diarioDebito = monto; break;
      case 'prestar_plata': diarioCredito = monto; break;
      case 'pago_prestamo': diarioCredito = monto; break;
      case 'compra_materiales': diarioCredito = total; break;
      case 'cuenta_cobro':
        if (r.estadoCuentaCobro === 'pendiente') {
          carteraDebito = total;
        } else if (r.estadoCuentaCobro === 'pago_parcial') {
          diarioDebito = abono;
          carteraDebito = total - abono;
        } else if (r.estadoCuentaCobro === 'pagado') {
          diarioDebito = total;
        }
        break;
    }
    return { diarioDebito, diarioCredito, carteraDebito, carteraCredito };
  }

  // ---------- Llave ID ----------
  async function generateLlaveId(fechaISO, terceroId, terceroNombre) {
    const secuencia = await DB.nextSecuenciaCC(terceroId);
    return Util.buildLlaveId(fechaISO, terceroNombre, secuencia);
  }

  // ---------- Guardar registro ----------
  /** data: { tipo, fecha, terceroId, terceroNombre, estadoCuentaCobro, valorAbono,
   *          items, montoDirecto, llaveIdRef, id (si se está editando) } */
  async function saveRegistro(data) {
    const info = TIPOS[data.tipo];
    if (!info) throw new Error('Tipo de registro inválido: ' + data.tipo);

    const registro = {
      tipo: data.tipo,
      fecha: data.fecha,
      terceroId: data.terceroId || null,
      terceroNombre: data.terceroNombre || '',
      anulado: false,
      createdAt: data.id ? (data.createdAt || new Date().toISOString()) : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    if (data.id) registro.id = data.id;

    if (info.usaProductos) {
      const items = (data.items || []).filter(it => it.codigoProducto && it.cantidad > 0);
      if (!items.length) throw new Error('Agrega al menos un producto al registro.');
      registro.items = items;
      registro.costoTotalRegistro = items.reduce((s, it) => s + it.costoTotal, 0);
    } else {
      registro.montoDirecto = Util.parseCOPNumber(data.montoDirecto);
      registro.costoTotalRegistro = registro.montoDirecto;
      if (!registro.montoDirecto || registro.montoDirecto <= 0) throw new Error('Ingresa un valor mayor a cero.');
    }

    if (data.tipo === 'cuenta_cobro') {
      registro.estadoCuentaCobro = data.estadoCuentaCobro || 'pendiente';
      registro.valorAbono = registro.estadoCuentaCobro === 'pago_parcial' ? Util.parseCOPNumber(data.valorAbono) : 0;
      if (registro.estadoCuentaCobro === 'pago_parcial' && (!registro.valorAbono || registro.valorAbono <= 0)) {
        throw new Error('Ingresa el valor del abono para un pago parcial.');
      }
      if (registro.estadoCuentaCobro === 'pago_parcial' && registro.valorAbono >= registro.costoTotalRegistro) {
        throw new Error('El abono no puede ser mayor o igual al total de la cuenta de cobro (usa "Pagado" en ese caso).');
      }
      if (!data.terceroId) throw new Error('Selecciona el tercero (cliente) para la cuenta de cobro.');
      // Llave ID: se genera una sola vez, al crear el registro (no se regenera al editar)
      registro.llaveId = data.llaveId || await generateLlaveId(registro.fecha, data.terceroId, data.terceroNombre);
    }

    if (data.tipo === 'pago_cliente') {
      if (!data.llaveIdRef) throw new Error('Selecciona a qué cuenta de cobro (Llave ID) aplica este pago.');
      registro.llaveIdRef = data.llaveIdRef;
      if (!data.terceroId) throw new Error('Selecciona el tercero.');
    }

    if (['pago_cliente', 'solicitar_prestamo', 'prestar_plata', 'pago_prestamo', 'recibir_pago_prestamo', 'compra_materiales', 'cuenta_cobro'].includes(data.tipo) && !data.terceroId) {
      throw new Error('Selecciona el tercero para este tipo de registro.');
    }

    const amounts = computeAmounts(registro);
    Object.assign(registro, amounts);

    const id = await DB.saveRegistro(registro);
    registro.id = registro.id || id;
    return registro;
  }

  async function anularRegistro(id) {
    const r = await DB.getRegistro(id);
    if (!r) throw new Error('Registro no encontrado');
    r.anulado = true;
    r.updatedAt = new Date().toISOString();
    await DB.saveRegistro(r);
    return r;
  }

  // ---------- Saldos ----------
  async function saldoEfectivo() {
    const registros = await DB.getAllRegistros();
    return registros.filter(r => !r.anulado).reduce((s, r) => s + (r.diarioDebito || 0) - (r.diarioCredito || 0), 0);
  }

  async function saldoCarteraPorTercero(terceroId) {
    const registros = await DB.getAllRegistros();
    return registros
      .filter(r => !r.anulado && r.terceroId === terceroId)
      .reduce((s, r) => s + (r.carteraDebito || 0) - (r.carteraCredito || 0), 0);
  }

  async function saldoCarteraTotal() {
    const registros = await DB.getAllRegistros();
    return registros.filter(r => !r.anulado).reduce((s, r) => s + (r.carteraDebito || 0) - (r.carteraCredito || 0), 0);
  }

  /** Terceros con saldo de cartera distinto de 0 (positivo = deben, negativo = a favor). */
  async function tercerosConSaldo() {
    const [registros, terceros] = await Promise.all([DB.getAllRegistros(), DB.getAllTerceros()]);
    const porTercero = new Map();
    registros.filter(r => !r.anulado && r.terceroId).forEach(r => {
      const cur = porTercero.get(r.terceroId) || 0;
      porTercero.set(r.terceroId, cur + (r.carteraDebito || 0) - (r.carteraCredito || 0));
    });
    const out = [];
    terceros.forEach(t => {
      const saldo = porTercero.get(t.id) || 0;
      if (Math.abs(saldo) > 0.001) out.push({ tercero: t, saldo });
    });
    return out.sort((a, b) => b.saldo - a.saldo);
  }

  // ---------- Balance de una cuenta de cobro (factura) por Llave ID ----------
  async function invoiceBalance(llaveId) {
    const registros = await DB.getAllRegistros();
    const factura = registros.find(r => r.tipo === 'cuenta_cobro' && r.llaveId === llaveId && !r.anulado);
    if (!factura) return null;
    const pagos = registros
      .filter(r => r.tipo === 'pago_cliente' && r.llaveIdRef === llaveId && !r.anulado)
      .reduce((s, r) => s + (r.montoDirecto || 0), 0);
    const debitoInicial = factura.carteraDebito || 0; // 0 si ya nació "pagado"
    const saldo = Math.max(0, debitoInicial - pagos);
    let estadoDinamico = 'pendiente';
    if (factura.estadoCuentaCobro === 'pagado' || saldo <= 0.001) estadoDinamico = 'pagado';
    else if (pagos > 0 || factura.estadoCuentaCobro === 'pago_parcial') estadoDinamico = 'pago_parcial';
    return { factura, pagos, debitoInicial, saldo, estadoDinamico };
  }

  /** Lista de cuentas de cobro con saldo pendiente > 0 para un tercero (para el selector de Llave ID en Pago clientes). */
  async function facturasPendientes(terceroId) {
    const registros = await DB.getAllRegistros();
    const facturas = registros.filter(r => r.tipo === 'cuenta_cobro' && r.terceroId === terceroId && !r.anulado);
    const out = [];
    for (const f of facturas) {
      const bal = await invoiceBalance(f.llaveId);
      if (bal && bal.saldo > 0.001) out.push({ ...bal, llaveId: f.llaveId, fecha: f.fecha, total: f.costoTotalRegistro });
    }
    return out.sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
  }

  // ---------- Consulta / listado para la Pestaña Libros ----------
  /** Todos los registros, más reciente primero (para el buscador/lista desplegable de la
   *  Sección 1 de Libros). Incluye anulados (se muestran marcados, no se ocultan). */
  async function listRegistrosOrdenados() {
    const registros = await DB.getAllRegistros();
    return registros.sort((a, b) => (b.id || 0) - (a.id || 0));
  }

  /** Etiqueta legible para identificar un registro en el buscador/lista:
   *  usa la Llave ID real si es una cuenta de cobro (ya es su identificador natural),
   *  y un código genérico #id en los demás tipos. */
  function etiquetaRegistro(r) {
    const codigo = r.tipo === 'cuenta_cobro' && r.llaveId ? r.llaveId : ('#' + r.id);
    const info = TIPOS[r.tipo];
    const marcaAnulado = r.anulado ? ' [ANULADO]' : '';
    return `${codigo} · ${info ? info.label : r.tipo} · ${r.fecha} · ${r.terceroNombre || 'Sin tercero'}${marcaAnulado}`;
  }

  /** Filas del Libro Diario: TODOS los tipos de registro, orden cronológico, con saldo
   *  corrido (los registros anulados se muestran pero no afectan el saldo). */
  async function libroDiarioRows() {
    const registros = await DB.getAllRegistros();
    const ordenados = registros.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.id - b.id)));
    let saldo = 0;
    return ordenados.map(r => {
      if (!r.anulado) saldo += (r.diarioDebito || 0) - (r.diarioCredito || 0);
      return { registro: r, saldo };
    });
  }

  /** Filas del Libro Cartera para UN tercero: solo cuenta_cobro y pago_cliente (los únicos
   *  tipos que tocan la cartera), orden cronológico, con saldo corrido. */
  async function libroCarteraRows(terceroId) {
    const registros = await DB.getAllRegistros();
    const filtrados = registros.filter(r => r.terceroId === terceroId && (r.tipo === 'cuenta_cobro' || r.tipo === 'pago_cliente'));
    const ordenados = filtrados.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.id - b.id)));
    let saldo = 0;
    return ordenados.map(r => {
      if (!r.anulado) saldo += (r.carteraDebito || 0) - (r.carteraCredito || 0);
      return { registro: r, saldo };
    });
  }

  // ---------- Resumen por tercero (Tab 1, Sección 2) ----------
  async function resumenTercero(terceroId) {
    const registros = await DB.getAllRegistros();
    const facturas = registros.filter(r => r.tipo === 'cuenta_cobro' && r.terceroId === terceroId && !r.anulado);
    const totalCompras = facturas.reduce((s, r) => s + (r.costoTotalRegistro || 0), 0);
    const saldo = await saldoCarteraPorTercero(terceroId);

    const productosMap = new Map(); // codigo -> { nombre, cantidad, total }
    facturas.forEach(f => {
      (f.items || []).forEach(it => {
        const cur = productosMap.get(it.codigoProducto) || { nombre: it.nombreProducto, cantidad: 0, total: 0 };
        cur.cantidad += it.cantidad;
        cur.total += it.costoTotal;
        productosMap.set(it.codigoProducto, cur);
      });
    });
    const resumenProductos = Array.from(productosMap.entries()).map(([codigo, v]) => ({ codigo, ...v }));
    return { saldo, totalCompras, resumenProductos, numFacturas: facturas.length };
  }

  return {
    TIPOS, ESTADOS_CC, tipoInfo, computeAmounts, generateLlaveId,
    saveRegistro, anularRegistro,
    saldoEfectivo, saldoCarteraPorTercero, saldoCarteraTotal, tercerosConSaldo,
    invoiceBalance, facturasPendientes, resumenTercero,
    listRegistrosOrdenados, etiquetaRegistro, libroDiarioRows, libroCarteraRows
  };
})();
