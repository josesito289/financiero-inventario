/* ============================================================
   principal.js — Lógica de la Pestaña 1 (Principal): saldos,
   resumen por tercero, registro de movimientos / cuenta de cobro,
   datos de empresa, ficha de tercero y respaldo/restauración JSON.
   ============================================================ */

const Principal = (() => {
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  let tipoSeleccionado = null;
  let terceroSeleccionado = null; // { id, nombre, cedula, celular, direccion }
  let itemsDraft = [];             // [{codigoProducto,nombreProducto,cantidad,costo,costoTotal}]
  let lastSavedRegistro = null;    // último registro guardado (para habilitar "Generar cuenta de cobro")
  let resumenTerceroId = null;
  let terceroModalTarget = 'registro'; // 'registro' = al guardar, actualiza terceroSeleccionado

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function openModal(sel) { document.querySelector(sel).classList.remove('hidden'); }
  function closeModal(sel) { document.querySelector(sel).classList.add('hidden'); }

  // ---------------- Saldos ----------------
  async function refreshSaldos() {
    const [efectivo, cartera] = await Promise.all([Registros.saldoEfectivo(), Registros.saldoCarteraTotal()]);
    $('#saldoEfectivo').textContent = Util.formatCOP(efectivo);
    $('#saldoCarteraTotal').textContent = Util.formatCOP(cartera);
  }

  // ---------------- Datos de empresa ----------------
  function setupEmpresaModal() {
    $('#btnEmpresa').addEventListener('click', async () => {
      const emp = await Company.get();
      $('#empNombre').value = emp.nombre;
      $('#empNit').value = emp.nit;
      $('#empCiudad').value = emp.ciudad;
      $('#empDepartamento').value = emp.departamento;
      openModal('#modalEmpresa');
    });
    $('#btnGuardarEmpresa').addEventListener('click', async () => {
      await Company.save({
        nombre: $('#empNombre').value.trim(),
        nit: $('#empNit').value.trim(),
        ciudad: $('#empCiudad').value.trim(),
        departamento: $('#empDepartamento').value.trim()
      });
      closeModal('#modalEmpresa');
      Util.toast('Datos de la empresa guardados ✓', 'ok');
    });
  }

  // ---------------- Ficha de tercero ----------------
  let editingTerceroId = null;
  function openFichaTercero(tercero) {
    editingTerceroId = tercero ? tercero.id : null;
    $('#tercNombre').value = tercero ? tercero.nombre : '';
    $('#tercCedula').value = tercero ? (tercero.cedula || '') : '';
    $('#tercCelular').value = tercero ? (tercero.celular || '') : '';
    $('#tercDireccion').value = tercero ? (tercero.direccion || '') : '';
    openModal('#modalTercero');
  }
  function setupFichaTercero() {
    $('#btnGuardarTercero').addEventListener('click', async () => {
      const nombre = $('#tercNombre').value.trim();
      if (!nombre) { Util.toast('El nombre es obligatorio', 'err'); return; }
      const data = {
        nombre, cedula: $('#tercCedula').value.trim(),
        celular: $('#tercCelular').value.trim(), direccion: $('#tercDireccion').value.trim()
      };
      if (editingTerceroId) data.id = editingTerceroId;
      const savedId = await DB.saveTercero(data);
      data.id = editingTerceroId || savedId;
      if (!data.secuenciaCC) data.secuenciaCC = 0;
      closeModal('#modalTercero');
      Util.toast('Tercero guardado ✓', 'ok');
      // Si se estaba editando el tercero actualmente seleccionado en el registro, refrescar referencia
      if (terceroSeleccionado && terceroSeleccionado.id === data.id) {
        terceroSeleccionado = data;
        renderTerceroSeleccionado();
      }
    });
  }

  // ---------------- Autocomplete de tercero (registro) ----------------
  function renderTerceroSeleccionado() {
    const input = $('#regTerceroInput');
    input.value = terceroSeleccionado ? terceroSeleccionado.nombre : '';
    refreshLlaveIdRefOptions();
  }

  function setupTerceroAutocomplete() {
    const input = $('#regTerceroInput');
    const list = $('#listaRegTercero');
    const render = Util.debounce(async () => {
      const term = input.value.trim();
      const all = await DB.getAllTerceros();
      const filtered = term ? all.filter(t => t.nombre.toLowerCase().includes(term.toLowerCase())) : all;
      let html = filtered.slice(0, 15).map(t => `
        <div class="autocomplete-item" data-id="${t.id}">${escapeHtml(t.nombre)}
          <div class="meta">${escapeHtml(t.cedula || 'Sin cédula registrada')}</div>
        </div>`).join('');
      if (term && !all.some(t => t.nombre.toLowerCase() === term.toLowerCase())) {
        html += `<div class="autocomplete-item" data-create="1" style="color:var(--lav-600); font-weight:600;">+ Crear tercero "${escapeHtml(term)}"</div>`;
      }
      if (!html) { list.classList.add('hidden'); list.innerHTML = ''; return; }
      list.innerHTML = html;
      list.classList.remove('hidden');
      list.querySelectorAll('[data-id]').forEach(it => {
        it.addEventListener('click', async () => {
          terceroSeleccionado = await DB.getTerceroById(Number(it.dataset.id));
          list.classList.add('hidden');
          renderTerceroSeleccionado();
        });
      });
      const createEl = list.querySelector('[data-create]');
      if (createEl) {
        createEl.addEventListener('click', async () => {
          terceroSeleccionado = await DB.findOrCreateTercero(term);
          list.classList.add('hidden');
          renderTerceroSeleccionado();
          Util.toast('Tercero creado. Puedes completar sus datos con el botón 👤.', 'ok');
        });
      }
    }, 180);
    input.addEventListener('input', render);
    input.addEventListener('focus', render);
    document.addEventListener('click', (e) => { if (!list.contains(e.target) && e.target !== input) list.classList.add('hidden'); });
  }

  // ---------------- Tipo de registro ----------------
  function setupTipoChips() {
    $$('#tipoGrid .tipo-chip').forEach(btn => {
      btn.addEventListener('click', () => selectTipo(btn.dataset.tipo));
    });
  }

  function selectTipo(tipo) {
    tipoSeleccionado = tipo;
    lastSavedRegistro = null;
    $('#btnGenerarCC').classList.add('hidden');
    $$('#tipoGrid .tipo-chip').forEach(b => b.classList.toggle('selected', b.dataset.tipo === tipo));
    const info = Registros.tipoInfo(tipo);

    $('#campoEstadoCC').classList.toggle('hidden', tipo !== 'cuenta_cobro');
    if (tipo === 'cuenta_cobro') { $('#regEstadoCC').value = 'pendiente'; toggleAbonoField(); }
    $('#campoLlaveIdRef').classList.toggle('hidden', tipo !== 'pago_cliente');
    if (tipo === 'pago_cliente') refreshLlaveIdRefOptions();

    $('#productosSection').classList.toggle('hidden', !info.usaProductos);
    $('#campoMontoDirecto').classList.toggle('hidden', !!info.usaProductos);
    itemsDraft = [];
    renderItemsList();
  }

  function toggleAbonoField() {
    $('#campoAbono').classList.toggle('hidden', $('#regEstadoCC').value !== 'pago_parcial');
  }

  // ---------------- Llave ID (Pago clientes) ----------------
  async function refreshLlaveIdRefOptions() {
    const sel = $('#regLlaveIdRef');
    sel.innerHTML = '';
    if (!terceroSeleccionado) { sel.innerHTML = '<option value="">Elige primero un tercero…</option>'; return; }
    const pendientes = await Registros.facturasPendientes(terceroSeleccionado.id);
    if (!pendientes.length) { sel.innerHTML = '<option value="">Este tercero no tiene cuentas de cobro pendientes</option>'; return; }
    sel.innerHTML = pendientes.map(p => `<option value="${p.llaveId}">${p.llaveId} · saldo ${Util.formatCOP(p.saldo)}</option>`).join('');
    updateLlaveIdRefInfo();
  }
  function updateLlaveIdRefInfo() {
    const sel = $('#regLlaveIdRef');
    const opt = sel.selectedOptions[0];
    $('#llaveIdRefInfo').textContent = opt ? opt.textContent : '';
  }

  // ---------------- Productos del registro ----------------
  function setupProductoAutocomplete() {
    const input = $('#regBuscarProducto');
    const list = $('#listaRegProducto');
    const render = Util.debounce(async () => {
      if (!tipoSeleccionado) return;
      const info = Registros.tipoInfo(tipoSeleccionado);
      const term = input.value.trim();
      const results = await Products.searchByName(term, info.tiposProducto);
      if (!results.length) { list.classList.add('hidden'); list.innerHTML = ''; return; }
      list.innerHTML = results.map(p => `
        <div class="autocomplete-item" data-codigo="${escapeHtml(p.codigoProducto)}">
          ${escapeHtml(p.nombreProducto)}
          <div class="meta">${escapeHtml(p.codigoProducto)} · ${Util.formatCOP(p.costo)}</div>
        </div>`).join('');
      list.classList.remove('hidden');
      list.querySelectorAll('.autocomplete-item').forEach(it => {
        it.addEventListener('click', async () => {
          const prod = await DB.getProducto(it.dataset.codigo);
          addItem(prod);
          input.value = ''; list.classList.add('hidden');
        });
      });
    }, 180);
    input.addEventListener('input', render);
    input.addEventListener('focus', render);
    document.addEventListener('click', (e) => { if (!list.contains(e.target) && e.target !== input) list.classList.add('hidden'); });
  }

  function addItem(producto) {
    itemsDraft.push({
      codigoProducto: producto.codigoProducto, nombreProducto: producto.nombreProducto,
      cantidad: 1, costo: producto.costo, costoTotal: producto.costo
    });
    renderItemsList();
  }

  function renderItemsList() {
    const cont = $('#regItemsList');
    cont.innerHTML = itemsDraft.map((it, i) => `
      <div class="item-row">
        <div class="top"><span><b>${escapeHtml(it.nombreProducto)}</b></span>
          <button class="item-remove" data-remove="${i}">✕</button></div>
        <div class="nums">
          <div><label>Cantidad</label><input type="text" inputmode="decimal" data-cant="${i}" value="${it.cantidad}"></div>
          <div><label>Costo</label><input type="text" class="readonly-field" value="${Util.formatCOP(it.costo)}" disabled></div>
          <div><label>Costo total</label><input type="text" class="readonly-field" value="${Util.formatCOP(it.costoTotal)}" disabled></div>
          <div></div>
        </div>
      </div>`).join('');
    cont.querySelectorAll('[data-remove]').forEach(btn => {
      btn.addEventListener('click', () => { itemsDraft.splice(Number(btn.dataset.remove), 1); renderItemsList(); });
    });
    cont.querySelectorAll('[data-cant]').forEach(inp => {
      inp.addEventListener('change', () => {
        const i = Number(inp.dataset.cant);
        const cant = Util.parseCOPNumber(inp.value) || 0;
        itemsDraft[i].cantidad = cant;
        itemsDraft[i].costoTotal = cant * itemsDraft[i].costo;
        renderItemsList();
      });
    });
    const total = itemsDraft.reduce((s, it) => s + it.costoTotal, 0);
    $('#regTotalRegistro').textContent = Util.formatCOP(total);
  }

  // ---------------- Guardar registro ----------------
  function resetRegistroForm() {
    tipoSeleccionado = null;
    terceroSeleccionado = null;
    itemsDraft = [];
    lastSavedRegistro = null;
    $('#regFecha').value = Util.todayISO();
    $('#regTerceroInput').value = '';
    $$('#tipoGrid .tipo-chip').forEach(b => b.classList.remove('selected'));
    $('#campoEstadoCC').classList.add('hidden');
    $('#campoAbono').classList.add('hidden');
    $('#campoLlaveIdRef').classList.add('hidden');
    $('#productosSection').classList.add('hidden');
    $('#campoMontoDirecto').classList.add('hidden');
    $('#regMontoDirecto').value = '';
    $('#btnGenerarCC').classList.add('hidden');
    renderItemsList();
  }

  function setupGuardarRegistro() {
    $('#regEstadoCC').addEventListener('change', toggleAbonoField);
    $('#regLlaveIdRef').addEventListener('change', updateLlaveIdRefInfo);

    $('#btnGuardarRegistro').addEventListener('click', async () => {
      if (!tipoSeleccionado) { Util.toast('Elige un tipo de registro', 'err'); return; }
      try {
        const data = {
          tipo: tipoSeleccionado,
          fecha: $('#regFecha').value || Util.todayISO(),
          terceroId: terceroSeleccionado ? terceroSeleccionado.id : null,
          terceroNombre: terceroSeleccionado ? terceroSeleccionado.nombre : '',
          items: itemsDraft,
          montoDirecto: $('#regMontoDirecto').value,
          estadoCuentaCobro: $('#regEstadoCC').value,
          valorAbono: $('#regAbono').value,
          llaveIdRef: $('#regLlaveIdRef').value
        };
        const saved = await Registros.saveRegistro(data);
        lastSavedRegistro = saved;
        Util.toast('Registro guardado ✓', 'ok');
        if (saved.tipo === 'cuenta_cobro') {
          $('#btnGenerarCC').classList.remove('hidden');
        }
        await refreshSaldos();
        await Products.computeInventorySummary(); // no-op aquí, pero mantiene consistencia si se usa en otra pestaña
        if (resumenTerceroId && resumenTerceroId === data.terceroId) await renderResumenTercero(resumenTerceroId);
        if (tipoSeleccionado === 'pago_cliente') await refreshLlaveIdRefOptions();
        // Limpiar solo los campos de "contenido" pero mantener tipo/tercero para seguir registrando rápido
        itemsDraft = [];
        renderItemsList();
        $('#regMontoDirecto').value = '';
        $('#regAbono').value = '';
      } catch (err) {
        Util.toast(err.message, 'err');
      }
    });

    $('#btnGenerarCC').addEventListener('click', async () => {
      if (!lastSavedRegistro || lastSavedRegistro.tipo !== 'cuenta_cobro') return;
      try {
        const tercero = await DB.getTerceroById(lastSavedRegistro.terceroId);
        if (!tercero || !tercero.cedula) {
          Util.toast('Completa la cédula del tercero (botón 👤) antes de generar el documento', 'err');
          if (tercero) openFichaTercero(tercero);
          return;
        }
        const empresa = await Company.get();
        const blob = await CuentaCobroDoc.build(lastSavedRegistro, tercero, empresa);
        Util.downloadBlob(CuentaCobroDoc.suggestedFilename(lastSavedRegistro, tercero), blob);
        Util.toast('Cuenta de cobro generada ✓', 'ok');
      } catch (err) {
        Util.toast('No se pudo generar el documento: ' + err.message, 'err');
      }
    });

    // Botón rápido para editar la ficha del tercero seleccionado en el registro
    $('#btnEditarTercero').addEventListener('click', () => {
      if (!terceroSeleccionado) { Util.toast('Primero elige o crea un tercero', 'err'); return; }
      openFichaTercero(terceroSeleccionado);
    });
  }

  // ---------------- Resumen por tercero ----------------
  async function openElegirTercero() {
    const all = await DB.getAllTerceros();
    renderListaTercerosResumen(all);
    openModal('#modalElegirTercero');
    $('#buscarTerceroResumen').oninput = Util.debounce(async () => {
      const term = $('#buscarTerceroResumen').value.trim().toLowerCase();
      renderListaTercerosResumen(term ? all.filter(t => t.nombre.toLowerCase().includes(term)) : all);
    }, 150);
  }
  function renderListaTercerosResumen(list) {
    const cont = $('#listaTercerosResumen');
    if (!list.length) { cont.innerHTML = '<div class="empty-state">No hay terceros registrados todavía.</div>'; return; }
    cont.innerHTML = list.map(t => `<div class="autocomplete-item" data-id="${t.id}">${escapeHtml(t.nombre)}</div>`).join('');
    cont.querySelectorAll('[data-id]').forEach(it => {
      it.addEventListener('click', async () => {
        resumenTerceroId = Number(it.dataset.id);
        closeModal('#modalElegirTercero');
        await renderResumenTercero(resumenTerceroId);
      });
    });
  }
  async function renderResumenTercero(terceroId) {
    const tercero = await DB.getTerceroById(terceroId);
    const resumen = await Registros.resumenTercero(terceroId);
    $('#resumenTerceroNombre').textContent = tercero.nombre;
    $('#resumenTerceroBody').classList.remove('hidden');
    $('#resSaldo').textContent = Util.formatCOP(resumen.saldo);
    $('#resCompras').textContent = Util.formatCOP(resumen.totalCompras);
    $('#resProductosLista').innerHTML = resumen.resumenProductos.length
      ? resumen.resumenProductos.map(p => `<div class="pb-row"><span>${escapeHtml(p.nombre)} (x${p.cantidad})</span><span>${Util.formatCOP(p.total)}</span></div>`).join('')
      : 'Sin compras registradas.';
  }
  function setupResumenTercero() {
    $('#btnResumenTercero').addEventListener('click', openElegirTercero);
  }

  // ---------------- Respaldo / restauración JSON ----------------
  function setupBackup() {
    $('#btnRespaldoJSON').addEventListener('click', async () => {
      const data = await DB.exportAll();
      const sessions = SessionsManager.list();
      const sesionActual = sessions.find(s => s.id === SessionsManager.getActiveId());
      const fecha = Util.todayISO();
      const nombre = `Respaldo_${(sesionActual ? sesionActual.nombre : 'sesion').replace(/[^a-zA-Z0-9]+/g, '_')}_${fecha}.json`;
      Util.downloadTextFile(nombre, JSON.stringify(data, null, 2), 'application/json', false);
      Util.toast('Respaldo generado ✓', 'ok');
    });
    $('#btnRestaurarJSON').addEventListener('click', () => $('#fileRestaurarJSON').click());
    $('#fileRestaurarJSON').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      e.target.value = '';
      if (!confirm('Esto reemplazará TODOS los datos de la sesión actual (productos, terceros y registros) por los del respaldo. ¿Continuar?')) return;
      try {
        const text = (await Util.fileToText(file)).replace(/^﻿/, '');
        const data = JSON.parse(text);
        if (data._app !== 'FinancieroInventario') {
          if (!confirm('El archivo no parece un respaldo de esta app. ¿Intentar cargarlo de todas formas?')) return;
        }
        await DB.importAll(data, { replace: true });
        Util.toast('Respaldo restaurado ✓', 'ok');
        resetRegistroForm();
        resumenTerceroId = null;
        $('#resumenTerceroBody').classList.add('hidden');
        $('#resumenTerceroNombre').textContent = 'Elegir tercero…';
        await refreshSaldos();
        await Products.computeInventorySummary();
        if (window.AppRefreshStats) await window.AppRefreshStats();
        if (window.Libros) {
          window.Libros.resetPanel();
          await window.Libros.setupFiltroCartera();
          await window.Libros.refreshAll();
        }
      } catch (err) {
        Util.toast('Error al restaurar: ' + err.message, 'err');
      }
    });
  }

  // ---------------- Init ----------------
  async function init() {
    $('#regFecha').value = Util.todayISO();
    setupEmpresaModal();
    setupFichaTercero();
    setupTerceroAutocomplete();
    setupTipoChips();
    setupProductoAutocomplete();
    setupGuardarRegistro();
    setupResumenTercero();
    setupBackup();
    await refreshSaldos();
  }

  return { init, refreshSaldos, openFichaTercero, resetRegistroForm };
})();
