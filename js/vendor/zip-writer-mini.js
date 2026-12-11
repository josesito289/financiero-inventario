/* ============================================================
   zip-writer-mini.js — Escritor ZIP mínimo (método "store", sin
   compresión) para poder generar un .docx 100% en el navegador,
   sin dependencias externas ni CDN. No se implementa compresión
   DEFLATE de escritura (no hace falta: ZIP sin comprimir es un
   formato válido y Word lo abre sin problema; los .xlsx de
   lectura sí pueden venir comprimidos, por eso existe inflate-mini
   aparte para LEER).
   ============================================================ */
const ZipWriterMini = (() => {

  // Tabla CRC32 estándar (polinomio 0xEDB88320)
  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(uint8arr) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < uint8arr.length; i++) {
      crc = CRC_TABLE[(crc ^ uint8arr[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function strToUint8(str) { return new TextEncoder().encode(str); }

  function dosDateTime(date) {
    const d = date || new Date();
    const dosTime = ((d.getHours() & 0x1F) << 11) | ((d.getMinutes() & 0x3F) << 5) | ((d.getSeconds() >> 1) & 0x1F);
    const dosDate = (((d.getFullYear() - 1980) & 0x7F) << 9) | (((d.getMonth() + 1) & 0x0F) << 5) | (d.getDate() & 0x1F);
    return { dosTime, dosDate };
  }

  /** Crea un archivo ZIP a partir de un array de { name, data(string|Uint8Array) }.
   *  Devuelve un Blob listo para descargar (application/zip o el mime que se pase). */
  function build(entries, mime = 'application/zip') {
    const { dosTime, dosDate } = dosDateTime();
    const localChunks = [];
    const centralChunks = [];
    let offset = 0;

    entries.forEach(({ name, data }) => {
      const nameBytes = strToUint8(name);
      const dataBytes = (typeof data === 'string') ? strToUint8(data) : data;
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      // Local file header
      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);   // signature
      lv.setUint16(4, 20, true);            // version needed
      lv.setUint16(6, 0, true);             // flags
      lv.setUint16(8, 0, true);             // method = 0 (store)
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);          // compressed size
      lv.setUint32(22, size, true);          // uncompressed size
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);             // extra len
      lh.set(nameBytes, 30);

      localChunks.push(lh, dataBytes);

      // Central directory header
      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);             // version made by
      cv.setUint16(6, 20, true);             // version needed
      cv.setUint16(8, 0, true);
      cv.setUint16(10, 0, true);             // method
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);             // extra len
      cv.setUint16(32, 0, true);             // comment len
      cv.setUint16(34, 0, true);             // disk number start
      cv.setUint16(36, 0, true);             // internal attrs
      cv.setUint32(38, 0, true);             // external attrs
      cv.setUint32(42, offset, true);        // offset of local header
      ch.set(nameBytes, 46);

      centralChunks.push(ch);
      offset += lh.length + dataBytes.length;
    });

    const centralStart = offset;
    let centralSize = 0;
    centralChunks.forEach(c => centralSize += c.length);

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, centralStart, true);
    ev.setUint16(20, 0, true);

    const parts = [...localChunks, ...centralChunks, eocd];
    return new Blob(parts, { type: mime });
  }

  return { build, crc32 };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = ZipWriterMini;
