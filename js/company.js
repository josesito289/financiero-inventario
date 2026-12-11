/* ============================================================
   company.js — Datos de la empresa (para el encabezado "LA
   COMPAÑIA" de la cuenta de cobro). Se guardan en el store `meta`
   de la sesión activa, así cada sesión puede tener su propia
   compañía si el usuario lo desea.
   ============================================================ */

const Company = (() => {
  const META_KEY = 'empresa';

  const DEFAULTS = {
    nombre: 'COMERCIALIZADORA Y DISTRIBUIDORA DIVA CORREDOR S.A.S.',
    nit: '901542804',
    ciudad: 'Neiva',
    departamento: 'Huila'
  };

  async function get() {
    const saved = await DB.getMeta(META_KEY, null);
    return saved ? Object.assign({}, DEFAULTS, saved) : Object.assign({}, DEFAULTS);
  }

  async function save(data) {
    const current = await get();
    const merged = Object.assign({}, current, data);
    await DB.setMeta(META_KEY, merged);
    return merged;
  }

  return { get, save, DEFAULTS };
})();
