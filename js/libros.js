/* ============================================================
   libros.js — Lógica de la Pestaña 2 (Libros): consulta y
   modificación de un registro por Llave ID / lista desplegable,
   anulación, y las tablas de Libro Diario y Libro Cartera.
   ============================================================ */

const Libros = (() => {
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  let registroActual = null; // el registro cargado en el panel de consulta/modificación
  let itemsEdit = [];
  let libroActivo = 'cartera'; // 'cartera' | 'diario'
  let terceroCarteraId = null;

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // ================= Sección 1: Consulta y modificación =================
  function setupBuscador() {
    const input = $('#libBuscarRegistro');
    const list = $('#listaLibBuscarRegistro');
    const render = Util.debounce(async () => {
      const term = input.value.trim().toLowerCase();
      const todos = await Registros.listRegistrosOrdenados();
      const filtrados = term
        ? todos.filter(r => Registros.etiquetaRegistro(r).toLowerCase().includes(term))
        : todos.slice(0, 30);
      if (!filtrados.length) { list.innerHTML = '<div class="empty-state">Sin resultados.</div>'; list.classList.remove('hidden'); return; }
      list.innerHTML = filtrados.slice(0, 30).map(r => `
        <div class="autocomplete-item" data-id="${r.id}">${escapeHtml(Registros.etiquetaRegistro(r))}
          <div class="meta">${Util.formatCOP(r.costoTotalRegistro)}</div>
        </div>`).join('');
      list.classList.remove('hidden');
      list.querySelectorAll('[data-id]').forEach(it => {
        it.addEventListener('click', async () => {
          const r = await DB.getRegistro(Number(it.dataset.id));
          cargarRegistroEnPanel(r);
          list.classList.add('hidden');
          input.value = '';
        });
      });
    }, 180);
    input.addEventListener('input', render);
    input.addEventListener('focus', render);
    document.addEventListener('click', (e) => { if (!list.contains(e.target) && e.target !== input) list.classList.add('hidden'); });
  }

  function cargarRegistroEnPanel(r) {
    registroActual = r;
    itemsEdit = (r.items || []).map(it => ({ ...it }));
    const info = Registros.tipoInfo(r.tipo);
    $('#panelConsulta').classList.remove('hidden');
    $('#panelConsultaVacio').classList.add('hidden');
    $('#libCodigo').textContent = Registros.etiquetaRegistro(r);
    $('#libTipo').value = info.label;
    $('#libFecha').value = r.fecha;
    $('#libFecha').disabled = !!r.anulado;

    const anulBadge = $('#libAnuladoBadge');
    anulBadge.classList.toggle('hidden', !r.anulado);

    $('#libCamposProductos').classList.toggle('hidden', !info.usaProductos);
    $('#libCampoMonto').classList.toggle('hidden', !!info.usaProductos);
    if (!info.usaProductos) $('#libMontoDirecto').value = r.montoDirecto || 0;

    $('#libCampoEstadoCC').classList.toggle('hidden', r.tipo !== 'cuenta_cobro');
    if (r.tipo === 'cuenta_cobro') {
      $('#libEstadoCC').value = r.estadoCuentaCobro;
      $('#libAbono').value = r.valorAbono || 0;
      toggleLibAbono();
    }
    $('#libCampoLlaveRef').classList.toggle('hidden', r.tipo !== 'pago_cliente');
    if (r.tipo === 'pago_cliente') $('#libLlaveRefInfo').value = r.llaveIdRef || '—';

    renderItemsEdit();
    const disabled = !!r.anulado;
    ['#libFecha', '#libMontoDirecto', '#libEstadoCC', '#libAbono', '#libBuscarProductoEdit'].forEach(sel => {
      $(sel).disabled = disabled;
    });
    $('#btnGuardarModificacion').classList.toggle('hidden', disabled);
    $('#btnAnularRegistro').classList.toggle('hidden', disabled);
  }

  function toggleLibAbono() {
    $('#libCampoAbono').classList.toggle('hidden', $('#libEstadoCC').value !== 'pago_parcial');
  }

  function renderItemsEdit() {
    const cont = $('#libItemsEdit');
    cont.innerHTML = itemsEdit.map((it, i) => `
      <div class="item-row">
        <div class="top"><span><b>${escapeHtml(it.nombreProducto)}</b></span>
          <button class="item-remove" data-remove="${i}">✕</button></div>
        <div class="nums">
          <div><label>Cantidad</label><input type="text" inputmode="decimal" data-cant="${i}" value="${it.cantidad}"></div>
          <div><label>Costo unit.</label><input type="text" inputmode="decimal" data-costo="${i}" value="${it.costo}"></div>
          <div><label>Costo total</label><input type="text" class="readonly-field" value="${Util.formatCOP(it.costoTotal)}" disabled></div>
          <div></div>
        </div>
      </div>`).join('');
    cont.querySelectorAll('[data-remove]').forEach(btn => {
      btn.addEventListener('click', () => { itemsEdit.splice(Number(btn.dataset.remove), 1); renderItemsEdit(); });
    });
    const recalc = (i) => {
      const cant = Util.parseCOPNumber($(`[data-cant="${i}"]`).value) || 0;
      const costo = Util.parseCOPNumber($(`[data-costo="${i}"]`).value) || 0;
      itemsEdit[i].cantidad = cant; itemsEdit[i].costo = costo; itemsEdit[i].costoTotal = cant * costo;
      renderItemsEdit();
    };
    cont.querySelectorAll('[data-cant]').forEach(inp => inp.addEventListener('change', () => recalc(Number(inp.dataset.cant))));
    cont.querySelectorAll('[data-costo]').forEach(inp => inp.addEventListener('change', () => recalc(Number(inp.dataset.costo))));
    const total = itemsEdit.reduce((s, it) => s + it.costoTotal, 0);
    $('#libTotalRegistro').textContent = Util.formatCOP(total);
  }

  function setupProductoEditAutocomplete() {
    const input = $('#libBuscarProductoEdit');
    const list = $('#listaLibProductoEdit');
    const render = Util.debounce(async () => {
      if (!registroActual) return;
      const info = Registros.tipoInfo(registroActual.tipo);
      const term = input.value.trim();
      const results = await Products.searchByName(term, info.tiposProducto);
      if (!results.length) { list.classList.add('hidden'); list.innerHTML = ''; return; }
      list.innerHTML = results.map(p => `
        <div class="autocomplete-item" data-codigo="${escapeHtml(p.codigoProducto)}">${escapeHtml(p.nombreProducto)}
          <div class="meta">${escapeHtml(p.codigoProducto)} · ${Util.formatCOP(p.costo)}</div></div>`).join('');
      list.classList.remove('hidden');
      list.querySelectorAll('.autocomplete-item').forEach(it => {
        it.addEventListener('click', async () => {
          const prod = await DB.getProducto(it.dataset.codigo);
          itemsEdit.push({ codigoProducto: prod.codigoProducto, nombreProducto: prod.nombreProducto, cantidad: 1, costo: prod.costo, costoTotal: prod.costo });
          renderItemsEdit();
          input.value = ''; list.classList.add('hidden');
        });
      });
    }, 180);
    input.addEventListener('input', render);
    input.addEventListener('focus', render);
    document.addEventListener('click', (e) => { if (!list.contains(e.target) && e.target !== input) list.classList.add('hidden'); });
  }

  function setupGuardarYAnular() {
    $('#libEstadoCC').addEventListener('change', toggleLibAbono);

    $('#btnGuardarModificacion').addEventListener('click', async () => {
      if (!registroActual) return;
      try {
        const data = {
          id: registroActual.id,
          tipo: registroActual.tipo,
          fecha: $('#libFecha').value,
          terceroId: registroActual.terceroId,
          terceroNombre: registroActual.terceroNombre,
          createdAt: registroActual.createdAt,
          llaveId: registroActual.llaveId,
          llaveIdRef: registroActual.llaveIdRef,
          items: itemsEdit,
          montoDirecto: $('#libMontoDirecto').value,
          estadoCuentaCobro: $('#libEstadoCC').value,
          valorAbono: $('#libAbono').value
        };
        const saved = await Registros.saveRegistro(data);
        registroActual = saved;
        Util.toast('Registro modificado ✓', 'ok');
        await refreshAll();
      } catch (err) {
        Util.toast(err.message, 'err');
      }
    });

    $('#btnAnularRegistro').addEventListener('click', async () => {
      if (!registroActual) return;
      if (!confirm('¿Anular este registro? Dejará de afectar los saldos, pero quedará visible marcado como ANULADO.')) return;
      const r = await Registros.anularRegistro(registroActual.id);
      cargarRegistroEnPanel(r);
      Util.toast('Registro anulado', 'ok');
      await refreshAll();
    });
  }

  // ================= Sección 2: Libro Cartera / Libro Diario =================
  function setupToggleLibro() {
    $('#btnLibroCartera').addEventListener('click', () => { libroActivo = 'cartera'; renderToggle(); renderLibroActivo(); });
    $('#btnLibroDiario').addEventListener('click', () => { libroActivo = 'diario'; renderToggle(); renderLibroActivo(); });
  }
  function renderToggle() {
    $('#btnLibroCartera').classList.toggle('secondary', libroActivo !== 'cartera');
    $('#btnLibroDiario').classList.toggle('secondary', libroActivo !== 'diario');
    $('#seccionLibroCartera').classList.toggle('hidden', libroActivo !== 'cartera');
    $('#seccionLibroDiario').classList.toggle('hidden', libroActivo !== 'diario');
  }

  async function renderLibroActivo() {
    if (libroActivo === 'cartera') await renderLibroCartera();
    else await renderLibroDiario();
  }

  // -------- Libro Cartera --------
  async function renderMiniHeaderCartera() {
    const [total, conSaldo] = await Promise.all([Registros.saldoCarteraTotal(), Registros.tercerosConSaldo()]);
    $('#carteraTotalMini').textContent = Util.formatCOP(total);
    $('#carteraTercerosMini').textContent = conSaldo.length ? conSaldo.map(x => x.tercero.nombre).join(', ') : 'Ninguno';
  }

  async function setupFiltroCartera() {
    const sel = $('#carteraFiltroTercero');
    const terceros = await DB.getAllTerceros();
    const sigueExistiendo = terceroCarteraId && terceros.some(t => t.id === terceroCarteraId);
    if (!sigueExistiendo) terceroCarteraId = null;
    sel.innerHTML = '<option value="">Elige un tercero…</option>' + terceros.map(t => `<option value="${t.id}">${escapeHtml(t.nombre)}</option>`).join('');
    sel.value = terceroCarteraId || '';
    sel.onchange = async () => {
      terceroCarteraId = sel.value ? Number(sel.value) : null;
      await renderLibroCartera();
    };
  }

  function itemsResumen(r) {
    const items = r.items || [];
    if (!items.length) return { producto: '—', cantidad: '', costo: '', costoTotal: '' };
    if (items.length === 1) {
      return { producto: items[0].nombreProducto, cantidad: items[0].cantidad, costo: Util.formatCOP(items[0].costo), costoTotal: Util.formatCOP(items[0].costoTotal) };
    }
    const cant = items.reduce((s, it) => s + it.cantidad, 0);
    const total = items.reduce((s, it) => s + it.costoTotal, 0);
    return { producto: `${items.length} productos`, cantidad: cant, costo: '—', costoTotal: Util.formatCOP(total) };
  }

  async function renderLibroCartera() {
    await renderMiniHeaderCartera();
    const tbody = $('#carteraBody');
    const empty = $('#carteraEmpty');
    if (!terceroCarteraId) {
      tbody.innerHTML = '';
      $('#carteraSaldoMini').textContent = '$ 0';
      $('#carteraComprasMini').textContent = '$ 0';
      empty.textContent = 'Elige un tercero en el filtro para ver su libro de cartera.';
      empty.classList.remove('hidden');
      return;
    }
    const [resumen, filas] = await Promise.all([
      Registros.resumenTercero(terceroCarteraId),
      Registros.libroCarteraRows(terceroCarteraId)
    ]);
    $('#carteraSaldoMini').textContent = Util.formatCOP(resumen.saldo);
    $('#carteraComprasMini').textContent = Util.formatCOP(resumen.totalCompras);
    if (!filas.length) {
      tbody.innerHTML = '';
      empty.textContent = 'Este tercero no tiene movimientos de cartera todavía.';
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');
    tbody.innerHTML = filas.map(({ registro: r, saldo }) => {
      const resumenIt = itemsResumen(r);
      const codigo = Registros.etiquetaRegistro(r);
      const opacity = r.anulado ? 'opacity:.45; text-decoration:line-through;' : '';
      return `<tr style="${opacity}">
        <td>${Registros.tipoInfo(r.tipo).label}${r.anulado ? ' <span class="badge anulado">ANULADO</span>' : ''}</td>
        <td>${Util.fmtDateShort(r.fecha)}</td>
        <td>${escapeHtml(r.terceroNombre)}</td>
        <td>${escapeHtml(String(resumenIt.producto))}</td>
        <td>${resumenIt.cantidad}</td>
        <td>${resumenIt.costo}</td>
        <td>${resumenIt.costoTotal}</td>
        <td class="cell-debito">${r.carteraDebito ? Util.formatCOP(r.carteraDebito) : ''}</td>
        <td class="cell-credito">${r.carteraCredito ? Util.formatCOP(r.carteraCredito) : ''}</td>
        <td><b>${Util.formatCOP(saldo)}</b></td>
        <td><span class="row-link" data-abrir="${r.id}">Ver / editar</span></td>
      </tr>`;
    }).join('');
    tbody.querySelectorAll('[data-abrir]').forEach(el => {
      el.addEventListener('click', async () => {
        const r = await DB.getRegistro(Number(el.dataset.abrir));
        cargarRegistroEnPanel(r);
        document.querySelector('#panelConsulta').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  // -------- Libro Diario --------
  async function renderLibroDiario() {
    const saldoEf = await Registros.saldoEfectivo();
    $('#diarioSaldoEfectivo').textContent = Util.formatCOP(saldoEf);
    const filas = await Registros.libroDiarioRows();
    const tbody = $('#diarioBody');
    const empty = $('#diarioEmpty');
    if (!filas.length) { tbody.innerHTML = ''; empty.classList.remove('hidden'); return; }
    empty.classList.add('hidden');
    const conProducto = ['cuenta_cobro', 'compra_materiales', 'ajuste_entrada', 'ajuste_salida'];
    tbody.innerHTML = filas.map(({ registro: r, saldo }) => {
      const resumenIt = conProducto.includes(r.tipo) ? itemsResumen(r) : { producto: '—', cantidad: '', costo: '', costoTotal: '' };
      const opacity = r.anulado ? 'opacity:.45; text-decoration:line-through;' : '';
      return `<tr style="${opacity}">
        <td>${Registros.tipoInfo(r.tipo).label}${r.anulado ? ' <span class="badge anulado">ANULADO</span>' : ''}</td>
        <td>${Util.fmtDateShort(r.fecha)}</td>
        <td>${escapeHtml(r.terceroNombre || '—')}</td>
        <td>${escapeHtml(String(resumenIt.producto))}</td>
        <td>${resumenIt.cantidad}</td>
        <td>${resumenIt.costo}</td>
        <td>${resumenIt.costoTotal}</td>
        <td>${Util.formatCOP(r.costoTotalRegistro)}</td>
        <td class="cell-debito">${r.diarioDebito ? Util.formatCOP(r.diarioDebito) : ''}</td>
        <td class="cell-credito">${r.diarioCredito ? Util.formatCOP(r.diarioCredito) : ''}</td>
        <td><b>${Util.formatCOP(saldo)}</b></td>
        <td><span class="row-link" data-abrir="${r.id}">Ver / editar</span></td>
      </tr>`;
    }).join('');
    tbody.querySelectorAll('[data-abrir]').forEach(el => {
      el.addEventListener('click', async () => {
        const r = await DB.getRegistro(Number(el.dataset.abrir));
        cargarRegistroEnPanel(r);
        document.querySelector('#panelConsulta').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  async function refreshAll() {
    await renderLibroActivo();
    if (window.Principal) await window.Principal.refreshSaldos();
  }

  function resetPanel() {
    registroActual = null;
    itemsEdit = [];
    $('#panelConsulta').classList.add('hidden');
    $('#panelConsultaVacio').classList.remove('hidden');
    terceroCarteraId = null;
  }

  // ================= Init =================
  async function init() {
    setupBuscador();
    setupProductoEditAutocomplete();
    setupGuardarYAnular();
    setupToggleLibro();
    await setupFiltroCartera();
    renderToggle();
    await renderLibroActivo();
  }

  return { init, refreshAll, resetPanel, setupFiltroCartera };
})();
