/* ============================================================
   db.js — Capa de datos (IndexedDB) + gestión de 3 sesiones
   independientes. Cada sesión es una base de datos IndexedDB
   separada: FinInv_<sessionId>. El registro de sesiones (nombres,
   cuál está activa) vive en localStorage porque es metadata liviana
   y debe sobrevivir aunque se borre alguna sesión.
   ============================================================ */

const SessionsManager = (() => {
  const LS_KEY = 'fininv_sessions_v1';
  const LS_ACTIVE = 'fininv_active_session_v1';

  function _load() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* ignore */ }
    const def = [
      { id: 'ses1', nombre: 'Sesión 1', creada: new Date().toISOString() },
      { id: 'ses2', nombre: 'Sesión 2', creada: new Date().toISOString() },
      { id: 'ses3', nombre: 'Sesión 3', creada: new Date().toISOString() }
    ];
    localStorage.setItem(LS_KEY, JSON.stringify(def));
    return def;
  }

  function list() { return _load(); }

  function rename(id, nuevoNombre) {
    const arr = _load();
    const s = arr.find(x => x.id === id);
    if (s) { s.nombre = nuevoNombre; localStorage.setItem(LS_KEY, JSON.stringify(arr)); }
  }

  function getActiveId() {
    return localStorage.getItem(LS_ACTIVE) || _load()[0].id;
  }

  function setActiveId(id) {
    localStorage.setItem(LS_ACTIVE, id);
  }

  function dbNameFor(id) { return `FinInv_${id}`; }

  return { list, rename, getActiveId, setActiveId, dbNameFor };
})();


const DB = (() => {
  const VERSION = 1;
  let _db = null;
  let _dbName = null;

  function open(sessionId) {
    const name = SessionsManager.dbNameFor(sessionId);
    if (_db && _dbName === name) return Promise.resolve(_db);
    if (_db) { _db.close(); _db = null; }
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(name, VERSION);
      req.onupgradeneeded = (ev) => {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains('productos')) {
          const store = db.createObjectStore('productos', { keyPath: 'codigoProducto' });
          store.createIndex('nombreProducto', 'nombreProducto', { unique: false });
          store.createIndex('tipoProducto', 'tipoProducto', { unique: false });
        }
        if (!db.objectStoreNames.contains('terceros')) {
          const store = db.createObjectStore('terceros', { keyPath: 'id', autoIncrement: true });
          store.createIndex('nombre', 'nombre', { unique: true });
        }
        if (!db.objectStoreNames.contains('registros')) {
          const store = db.createObjectStore('registros', { keyPath: 'id', autoIncrement: true });
          store.createIndex('tipo', 'tipo', { unique: false });
          store.createIndex('fecha', 'fecha', { unique: false });
          store.createIndex('terceroId', 'terceroId', { unique: false });
          store.createIndex('llaveId', 'llaveId', { unique: false });
          store.createIndex('estadoCC', 'estadoCuentaCobro', { unique: false });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      };
      req.onsuccess = (ev) => { _db = ev.target.result; _dbName = name; resolve(_db); };
      req.onerror = (ev) => reject(ev.target.error);
    });
  }

  function tx(storeNames, mode = 'readonly') {
    return _db.transaction(storeNames, mode);
  }

  function promisifyReq(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  // ---------- Genéricos ----------
  async function getAll(store) {
    const t = tx(store, 'readonly');
    return promisifyReq(t.objectStore(store).getAll());
  }
  async function get(store, key) {
    const t = tx(store, 'readonly');
    return promisifyReq(t.objectStore(store).get(key));
  }
  async function put(store, value) {
    const t = tx(store, 'readwrite');
    const res = await promisifyReq(t.objectStore(store).put(value));
    return res;
  }
  async function putMany(store, values) {
    const t = tx(store, 'readwrite');
    const os = t.objectStore(store);
    values.forEach(v => os.put(v));
    return new Promise((resolve, reject) => {
      t.oncomplete = () => resolve(true);
      t.onerror = () => reject(t.error);
    });
  }
  async function del(store, key) {
    const t = tx(store, 'readwrite');
    return promisifyReq(t.objectStore(store).delete(key));
  }
  async function clearStore(store) {
    const t = tx(store, 'readwrite');
    return promisifyReq(t.objectStore(store).clear());
  }
  async function count(store) {
    const t = tx(store, 'readonly');
    return promisifyReq(t.objectStore(store).count());
  }

  // ---------- Meta (config key-value) ----------
  async function getMeta(key, def = null) {
    const r = await get('meta', key);
    return r ? r.value : def;
  }
  async function setMeta(key, value) {
    return put('meta', { key, value });
  }

  // ---------- Productos ----------
  async function getAllProductos() { return getAll('productos'); }
  async function getProducto(codigo) { return get('productos', codigo); }
  async function saveProducto(p) { return put('productos', p); }
  async function saveProductosBulk(list) { return putMany('productos', list); }
  async function deleteProducto(codigo) { return del('productos', codigo); }

  // ---------- Terceros ----------
  async function getAllTerceros() { return getAll('terceros'); }
  async function getTerceroById(id) { return get('terceros', id); }
  async function saveTercero(t) { return put('terceros', t); }
  async function deleteTercero(id) { return del('terceros', id); }
  /** Busca un tercero por nombre exacto (case-insensitive) o crea uno nuevo solo con el nombre.
   *  Los demás datos (cédula, celular, dirección) se completan luego desde la ficha del tercero. */
  async function findOrCreateTercero(nombre) {
    nombre = (nombre || '').trim();
    if (!nombre) return null;
    const all = await getAllTerceros();
    const found = all.find(t => t.nombre.toLowerCase() === nombre.toLowerCase());
    if (found) return found;
    const t = tx('terceros', 'readwrite');
    const os = t.objectStore('terceros');
    const id = await promisifyReq(os.add({ nombre, cedula: '', celular: '', direccion: '', secuenciaCC: 0 }));
    return { id, nombre, cedula: '', celular: '', direccion: '', secuenciaCC: 0 };
  }
  /** Incrementa y devuelve el consecutivo de cuentas de cobro de un tercero (para la Llave ID). */
  async function nextSecuenciaCC(terceroId) {
    const t = tx('terceros', 'readwrite');
    const os = t.objectStore('terceros');
    const tercero = await promisifyReq(os.get(terceroId));
    const next = (tercero.secuenciaCC || 0) + 1;
    tercero.secuenciaCC = next;
    await promisifyReq(os.put(tercero));
    return next;
  }

  // ---------- Registros ----------
  async function getAllRegistros() { return getAll('registros'); }
  async function getRegistro(id) { return get('registros', id); }
  async function saveRegistro(r) { return put('registros', r); }
  async function deleteRegistro(id) { return del('registros', id); }

  // ---------- Export / Import completo (respaldo JSON) ----------
  async function exportAll() {
    const [productos, terceros, registros, metaAll] = await Promise.all([
      getAll('productos'), getAll('terceros'), getAll('registros'), getAll('meta')
    ]);
    return {
      _app: 'FinancieroInventario', _version: 1, _exportedAt: new Date().toISOString(),
      productos, terceros, registros, meta: metaAll
    };
  }

  async function importAll(data, { replace = true } = {}) {
    if (replace) {
      await Promise.all([clearStore('productos'), clearStore('terceros'), clearStore('registros'), clearStore('meta')]);
    }
    if (Array.isArray(data.productos)) await putMany('productos', data.productos);
    if (Array.isArray(data.terceros)) await putMany('terceros', data.terceros);
    if (Array.isArray(data.registros)) await putMany('registros', data.registros);
    if (Array.isArray(data.meta)) await putMany('meta', data.meta);
    return true;
  }

  return {
    open, getAll, get, put, putMany, del, clearStore, count,
    getMeta, setMeta,
    getAllProductos, getProducto, saveProducto, saveProductosBulk, deleteProducto,
    getAllTerceros, getTerceroById, saveTercero, deleteTercero, findOrCreateTercero, nextSecuenciaCC,
    getAllRegistros, getRegistro, saveRegistro, deleteRegistro,
    exportAll, importAll
  };
})();
