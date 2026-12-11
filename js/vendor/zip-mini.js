/* ============================================================
   zip-mini.js — Lector mínimo de archivos ZIP (sin dependencias)
   para extraer entradas de un .xlsx (que es un ZIP de XMLs).
   Soporta método 0 (sin comprimir) y 8 (deflate, vía InflateMini).
   ============================================================ */
const ZipMini = (() => {

  function u16(dv, off) { return dv.getUint16(off, true); }
  function u32(dv, off) { return dv.getUint32(off, true); }

  /** Lee todas las entradas de un ArrayBuffer ZIP.
   *  Devuelve Map<nombreEntrada, Uint8Array (datos descomprimidos)>. */
  function readEntries(arrayBuffer, wantedNames = null) {
    const buf = new Uint8Array(arrayBuffer);
    const dv = new DataView(arrayBuffer);
    // Buscar el End Of Central Directory (EOCD), firma 0x06054b50, desde el final
    let eocd = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd === -1) throw new Error('No es un archivo ZIP/XLSX válido (no se encontró EOCD)');
    const totalEntries = u16(dv, eocd + 10);
    const cdOffset = u32(dv, eocd + 16);

    const result = new Map();
    let ptr = cdOffset;
    for (let i = 0; i < totalEntries; i++) {
      const sig = u32(dv, ptr);
      if (sig !== 0x02014b50) break; // fin de central directory
      const method = u16(dv, ptr + 10);
      const compSize = u32(dv, ptr + 20);
      const nameLen = u16(dv, ptr + 28);
      const extraLen = u16(dv, ptr + 30);
      const commentLen = u16(dv, ptr + 32);
      const localHeaderOffset = u32(dv, ptr + 42);
      const name = new TextDecoder('utf-8').decode(buf.subarray(ptr + 46, ptr + 46 + nameLen));

      if (!wantedNames || wantedNames.includes(name)) {
        // Leer el local file header para saber dónde empiezan los datos reales
        const lh = localHeaderOffset;
        const lhNameLen = u16(dv, lh + 26);
        const lhExtraLen = u16(dv, lh + 28);
        const dataStart = lh + 30 + lhNameLen + lhExtraLen;
        const compData = buf.subarray(dataStart, dataStart + compSize);
        let outData;
        if (method === 0) outData = compData;
        else if (method === 8) outData = InflateMini.inflateRaw(compData);
        else throw new Error('Método de compresión ZIP no soportado: ' + method);
        result.set(name, outData);
      }
      ptr += 46 + nameLen + extraLen + commentLen;
    }
    return result;
  }

  return { readEntries };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = ZipMini;
