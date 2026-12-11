/* ============================================================
   app.js — Orquestación general: navegación por pestañas,
   sesiones, formulario de productos, Kardex, importación,
   instalación PWA y registro del Service Worker.
   ============================================================ */

(() => {
  let currentSessionId = null;
  let editingCodigo = null; // null = nuevo producto
  let subItemsDraft = [];   // subproductos del producto que se está editando

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  // ---------------- Navegación de pestañas ----------------
  function setupTabs() {
    $$('.bottom-nav button').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
  }
  function switchTab(tab) {
    $$('.tab-panel').forEach(p => p.classList.toggle('active', p.dataset.tab === tab));
    $$('.bottom-nav button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    if (tab === 'libros' && window.Libros) {
      window.Libros.setupFiltroCartera().then(() => window.Libros.refreshAll());
    }
  }

  // ---------------- Sesiones ----------------
  async function initSession() {
    currentSessionId = SessionsManager.getActiveId();
    await DB.open(currentSessionId);
    refreshSessionLabel();
  }
  function refreshSessionLabel() {
    const s = SessionsManager.list().find(x => x.id === currentSessionId);
    $('#sesionLabel').textContent = s ? s.nombre : 'Sesión';
    $('#hdrSubtitle').textContent = 'Gestor de inventarios y cuentas de cobro · Offline';
  }

  function openSesionesModal() {
    const sesiones = SessionsManager.list();
    const cont = $('#listaSesiones');
    cont.innerHTML = '';
    sesiones.forEach(s => {
      const row = document.createElement('div');
      row.className = 'card';
      row.style.marginBottom = '8px';
      row.innerHTML = `
        <div class="field" style="margin-bottom:6px;">
          <input type="text" value="${escapeHtml(s.nombre)}" data-rename="${s.id}">
        </div>
        <button class="btn ${s.id === currentSessionId ? 'secondary' : ''} sm" data-activate="${s.id}">
          ${s.id === currentSessionId ? '✓ Sesión activa' : 'Usar esta sesión'}
        </button>`;
      cont.appendChild(row);
    });
    cont.querySelectorAll('[data-rename]').forEach(inp => {
      inp.addEventListener('change', () => {
        SessionsManager.rename(inp.dataset.rename, inp.value.trim() || 'Sesión');
        refreshSessionLabel();
      });
    });
    cont.querySelectorAll('[data-activate]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.activate;
        if (id === currentSessionId) return;
        SessionsManager.setActiveId(id);
        currentSessionId = id;
        await DB.open(id);
        refreshSessionLabel();
        closeModal('#modalSesiones');
        resetProductForm();
        await refreshStats();
        if (window.Principal) {
          window.Principal.resetRegistroForm();
          await window.Principal.refreshSaldos();
        }
        if (window.Libros) {
          window.Libros.resetPanel();
          await window.Libros.setupFiltroCartera();
          await window.Libros.refreshAll();
        }
        Util.toast('Sesión cambiada');
      });
    });
    openModal('#modalSesiones');
  }

  // ---------------- Modales genéricos ----------------
  function openModal(sel) { $(sel).classList.remove('hidden'); }
  function closeModal(sel) { $(sel).classList.add('hidden'); }
  function setupModals() {
    $$('[data-close-modal]').forEach(el => {
      el.addEventListener('click', () => el.closest('.modal-backdrop').classList.add('hidden'));
    });
    $$('.modal-backdrop').forEach(bd => {
      bd.addEventListener('click', (e) => { if (e.target === bd) bd.classList.add('hidden'); });
    });
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // ---------------- Autocomplete genérico ----------------
  function setupAutocomplete(inputSel, listSel, tipos, onPick) {
    const input = $(inputSel), list = $(listSel);
    const render = Util.debounce(async () => {
      const term = input.value.trim();
      const results = await Products.searchByName(term, tipos);
      if (!results.length) { list.classList.add('hidden'); list.innerHTML = ''; return; }
      list.innerHTML = results.map(p => `
        <div class="autocomplete-item" data-codigo="${escapeHtml(p.codigoProducto)}">
          ${escapeHtml(p.nombreProducto)}
          <div class="meta">${escapeHtml(p.codigoProducto)} · ${escapeHtml(p.tipoProducto)} · ${Util.formatCOP(p.costo)}</div>
        </div>`).join('');
      list.classList.remove('hidden');
      list.querySelectorAll('.autocomplete-item').forEach(it => {
        it.addEventListener('click', async () => {
          const prod = await DB.getProducto(it.dataset.codigo);
          list.classList.add('hidden'); input.value = '';
          onPick(prod);
        });
      });
    }, 180);
    input.addEventListener('input', render);
    input.addEventListener('focus', render);
    document.addEventListener('click', (e) => { if (!list.contains(e.target) && e.target !== input) list.classList.add('hidden'); });
  }

  // ---------------- Formulario de producto ----------------
  function resetProductForm() {
    editingCodigo = null;
    subItemsDraft = [];
    $('#pNombre').value = '';
    $('#pCosto').value = '';
    $('#pCodigo').value = '';
    $('#pCodigo').removeAttribute('disabled');
    $('#pTipo').value = 'Materiales';
    $('#pPresentacion').value = '';
    $('#pUnidadCompra').value = '';
    $('#pContieneSub').value = 'No';
    $('#imgPreview').classList.add('hidden');
    $('#imgPreview').src = '';
    $('#imgUploadHint').classList.remove('hidden');
    $('#imgUploadBox').dataset.img = '';
    $('#btnEliminarProducto').classList.add('hidden');
    renderSubItemsForm();
    toggleSubProductSection();
  }

  function loadProductIntoForm(p) {
    editingCodigo = p.codigoProducto;
    subItemsDraft = (p.subproductos || []).slice();
    $('#pNombre').value = p.nombreProducto;
    $('#pCosto').value = p.costo;
    $('#pCodigo').value = p.codigoProducto;
    $('#pCodigo').setAttribute('disabled', 'disabled');
    $('#pTipo').value = p.tipoProducto;
    $('#pPresentacion').value = p.presentacion || '';
    $('#pUnidadCompra').value = p.unidadCompra || '';
    $('#pContieneSub').value = p.contieneSubProducto || 'No';
    if (p.imagen) {
      $('#imgPreview').src = p.imagen; $('#imgPreview').classList.remove('hidden');
      $('#imgUploadHint').classList.add('hidden'); $('#imgUploadBox').dataset.img = p.imagen;
    } else {
      $('#imgPreview').classList.add('hidden'); $('#imgUploadHint').classList.remove('hidden'); $('#imgUploadBox').dataset.img = '';
    }
    $('#btnEliminarProducto').classList.remove('hidden');
    renderSubItemsForm();
    toggleSubProductSection();
    renderSubproductosResumen(p);
  }

  function toggleSubProductSection() {
    const si = $('#pContieneSub').value === 'Si';
    $('#subproductosForm').classList.toggle('hidden', !si);
  }

  function renderSubItemsForm() {
    const cont = $('#subItemsEdit');
    cont.innerHTML = '';
    subItemsDraft.forEach((sp, i) => {
      const row = document.createElement('div');
      row.className = 'item-row';
      row.innerHTML = `
        <div class="top">
          <input type="text" placeholder="Nombre subproducto" value="${escapeHtml(sp.subproducto)}" data-f="subproducto" style="flex:1; border:1px solid var(--border); border-radius:6px; padding:6px;">
          <button class="item-remove" data-remove="${i}">✕</button>
        </div>
        <div class="nums">
          <div><label>Cant.</label><input type="text" data-f="cantidadSubproducto" value="${sp.cantidadSubproducto}"></div>
          <div><label>Unid. medida</label><input type="text" data-f="unidadMedida" value="${escapeHtml(sp.unidadMedida)}"></div>
          <div><label>Costo tot. sub</label><input type="text" data-f="costoTotalSubProducto" value="${sp.costoTotalSubProducto}"></div>
          <div></div>
        </div>
        <div class="nums">
          <div><label>Costo unit. prov.</label><input type="text" data-f="costoUnitarioSubProductoProveedor" value="${sp.costoUnitarioSubProductoProveedor}"></div>
          <div><label>Costo tot. prov.</label><input type="text" data-f="costoTotalProveedor" value="${sp.costoTotalProveedor}"></div>
          <div><label>Present. prov.</label><input type="text" data-f="presentacionProveedor" value="${escapeHtml(sp.presentacionProveedor)}"></div>
          <div></div>
        </div>`;
      row.querySelectorAll('[data-f]').forEach(inp => {
        inp.addEventListener('change', () => {
          const f = inp.dataset.f;
          const numeric = ['cantidadSubproducto', 'costoTotalSubProducto', 'costoUnitarioSubProductoProveedor', 'costoTotalProveedor'];
          subItemsDraft[i][f] = numeric.includes(f) ? Util.parseCOPNumber(inp.value) : inp.value;
        });
      });
      row.querySelector('[data-remove]').addEventListener('click', () => {
        subItemsDraft.splice(i, 1); renderSubItemsForm();
      });
      cont.appendChild(row);
    });
  }

  function renderSubproductosResumen(p) {
    const box = $('#subproductosResumen');
    if (!p.subproductos || !p.subproductos.length) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    $('#subproductosLista').innerHTML = p.subproductos.map(sp => `
      <div class="pb-row"><span>${escapeHtml(sp.subproducto)} (${sp.cantidadSubproducto} ${escapeHtml(sp.unidadMedida || '')})</span>
      <span>${Util.formatCOP(sp.costoTotalSubProducto)}</span></div>
    `).join('');
  }

  async function saveProductFromForm() {
    const codigo = $('#pCodigo').value.trim();
    const nombre = $('#pNombre').value.trim();
    if (!codigo || !nombre) { Util.toast('Nombre y código son obligatorios', 'err'); return; }
    const tipo = $('#pTipo').value;
    const contieneSub = $('#pContieneSub').value;
    if (contieneSub === 'Si' && !subItemsDraft.length) {
      Util.toast('Agrega al menos un subproducto o cambia a "No"', 'err'); return;
    }
    try {
      const existing = editingCodigo ? await DB.getProducto(editingCodigo) : null;
      const producto = {
        codigoProducto: codigo,
        nombreProducto: nombre,
        costo: Util.parseCOPNumber($('#pCosto').value),
        tipoProducto: tipo,
        presentacion: $('#pPresentacion').value.trim(),
        unidadCompra: $('#pUnidadCompra').value.trim(),
        contieneSubProducto: contieneSub,
        subproductos: contieneSub === 'Si' ? subItemsDraft : [],
        imagen: $('#imgUploadBox').dataset.img || (existing ? existing.imagen : null)
      };
      await Products.saveProduct(producto);
      Util.toast('Producto guardado ✓', 'ok');
      editingCodigo = codigo;
      $('#btnEliminarProducto').classList.remove('hidden');
      $('#pCodigo').setAttribute('disabled', 'disabled');
      await refreshStats();
    } catch (err) {
      Util.toast(err.message, 'err');
    }
  }

  // ---------------- Imagen ----------------
  function setupImageUpload() {
    $('#imgUploadBox').addEventListener('click', () => $('#fileImagen').click());
    $('#fileImagen').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const dataUrl = await Products.resizeImageFile(file);
      $('#imgPreview').src = dataUrl; $('#imgPreview').classList.remove('hidden');
      $('#imgUploadHint').classList.add('hidden');
      $('#imgUploadBox').dataset.img = dataUrl;
      e.target.value = '';
    });
  }

  // ---------------- Import CSV/XLSX/TXT ----------------
  function setupImport() {
    $('#btnImportar').addEventListener('click', () => $('#fileImportar').click());
    $('#fileImportar').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const res = await Products.importFile(file);
        let html = `<p><b>${res.importados}</b> de ${res.total} filas procesadas correctamente.</p>`;
        if (res.errores.length) {
          html += `<p class="muted" style="color:var(--danger);"><b>Errores (${res.errores.length}):</b></p><ul style="font-size:12px; padding-left:18px;">${res.errores.map(x => `<li>${escapeHtml(x)}</li>`).join('')}</ul>`;
        }
        if (res.avisos.length) {
          html += `<p class="muted"><b>Avisos (${res.avisos.length}):</b></p><ul style="font-size:12px; padding-left:18px;">${res.avisos.map(x => `<li>${escapeHtml(x)}</li>`).join('')}</ul>`;
        }
        $('#importResultBody').innerHTML = html;
        openModal('#modalImportResult');
        await refreshStats();
      } catch (err) {
        Util.toast('Error al importar: ' + err.message, 'err');
      }
      e.target.value = '';
    });
    $('#btnPlantilla').addEventListener('click', () => Products.generateTemplateCSV());
  }

  // ---------------- Stats (panel derecho) ----------------
  async function refreshStats() {
    const s = await Products.computeInventorySummary();
    $('#statValorizado').textContent = Util.formatCOP(s.totalValor);
    $('#statProductos').textContent = s.totalProductos;
    $('#statUnidades').textContent = s.totalUnidades;
  }

  // ---------------- Kardex ----------------
  let kardexCodigoSel = null;
  function setupKardex() {
    setupAutocomplete('#kardexProducto', '#listaKardexProducto', Products.TIPOS_CON_KARDEX, (p) => {
      kardexCodigoSel = p.codigoProducto;
      $('#kardexProducto').value = p.nombreProducto;
      renderKardex();
    });
    $('#kardexDesde').addEventListener('change', renderKardex);
    $('#kardexHasta').addEventListener('change', renderKardex);
    $('#btnKardexHistorico').addEventListener('click', () => {
      $('#kardexDesde').value = ''; $('#kardexHasta').value = ''; renderKardex();
    });
  }
  async function renderKardex() {
    const tbody = $('#kardexBody');
    if (!kardexCodigoSel) {
      tbody.innerHTML = ''; $('#kardexEmpty').classList.remove('hidden'); return;
    }
    $('#kardexEmpty').classList.add('hidden');
    const desde = $('#kardexDesde').value || null;
    const hasta = $('#kardexHasta').value || null;
    const filas = await Products.computeKardex(kardexCodigoSel, { desde, hasta });
    if (!filas.length) {
      tbody.innerHTML = '';
      $('#kardexEmpty').textContent = 'No hay movimientos registrados para este producto todavía.';
      $('#kardexEmpty').classList.remove('hidden');
      return;
    }
    tbody.innerHTML = filas.map(f => `
      <tr>
        <td>${f.tipo.replace(/_/g, ' ')}</td>
        <td>${Util.fmtDateShort(f.fecha)}</td>
        <td>${escapeHtml(f.tercero)}</td>
        <td>${escapeHtml(f.producto)}</td>
        <td>${f.cantidad}</td>
        <td>${Util.formatCOP(f.costo)}</td>
        <td>${Util.formatCOP(f.costoTotal)}</td>
        <td class="cell-debito">${f.entrada || ''}</td>
        <td class="cell-credito">${f.salida || ''}</td>
        <td>${f.saldo}</td>
        <td>${Util.formatCOP(f.saldoValor)}</td>
      </tr>`).join('');
  }

  // ---------------- Instalación PWA ----------------
  let deferredPrompt = null;
  function setupInstall() {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      if (!localStorage.getItem('fininv_install_dismissed')) $('#installBanner').classList.remove('hidden');
    });
    $('#btnInstall').addEventListener('click', async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      $('#installBanner').classList.add('hidden');
    });
    $('#btnDismissInstall').addEventListener('click', () => {
      $('#installBanner').classList.add('hidden');
      localStorage.setItem('fininv_install_dismissed', '1');
    });
  }

  function registerSW() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').catch(err => console.warn('SW no registrado:', err));
      });
    }
  }

  // ---------------- Init ----------------
  async function init() {
    setupTabs();
    setupModals();
    setupImageUpload();
    setupImport();
    setupKardex();
    setupInstall();
    registerSW();

    await initSession();

    $('#btnSesion').addEventListener('click', openSesionesModal);
    $('#btnNuevoProducto').addEventListener('click', resetProductForm);
    $('#pContieneSub').addEventListener('change', toggleSubProductSection);
    $('#btnAddSubItem').addEventListener('click', () => {
      subItemsDraft.push({ subproducto: '', cantidadSubproducto: 0, unidadMedida: '', costoTotalSubProducto: 0, costoUnitarioSubProductoProveedor: 0, costoTotalProveedor: 0, presentacionProveedor: '' });
      renderSubItemsForm();
    });
    $('#btnGuardarProducto').addEventListener('click', saveProductFromForm);
    $('#btnEliminarProducto').addEventListener('click', async () => {
      if (!editingCodigo) return;
      if (!confirm('¿Eliminar este producto? Esta acción no se puede deshacer.')) return;
      await Products.deleteProduct(editingCodigo);
      resetProductForm();
      await refreshStats();
      Util.toast('Producto eliminado');
    });

    setupAutocomplete('#buscarProducto', '#listaBuscarProducto', null, (p) => loadProductIntoForm(p));

    resetProductForm();
    await refreshStats();

    window.AppRefreshStats = refreshStats;
    window.Principal = Principal;
    await Principal.init();
    window.Libros = Libros;
    await Libros.init();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
