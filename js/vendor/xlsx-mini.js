/* ============================================================
   xlsx-mini.js — Lector mínimo de .xlsx (solo lectura de la
   primera hoja, celdas de texto/número) sin dependencias externas,
   usando zip-mini.js + inflate-mini.js. Suficiente para importar
   la plantilla de productos. No requiere internet ni CDN.
   ============================================================ */
const XlsxMini = (() => {

  function decodeEntities(s) {
    return s
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
      .replace(/&amp;/g, '&');
  }

  function colLetterToIndex(letters) {
    let n = 0;
    for (let i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
    return n - 1;
  }

  function parseSharedStrings(xml) {
    if (!xml) return [];
    const out = [];
    const siRe = /<si[^>]*>([\s\S]*?)<\/si>/g;
    let m;
    while ((m = siRe.exec(xml))) {
      const inner = m[1];
      const tRe = /<t[^>]*>([\s\S]*?)<\/t>/g;
      let tm, text = '';
      let found = false;
      while ((tm = tRe.exec(inner))) { text += tm[1]; found = true; }
      if (!found) text = '';
      out.push(decodeEntities(text));
    }
    return out;
  }

  function resolveFirstSheetPath(entries) {
    const dec = (u8) => new TextDecoder('utf-8').decode(u8);
    try {
      const wbXml = entries.has('xl/workbook.xml') ? dec(entries.get('xl/workbook.xml')) : '';
      const relsXml = entries.has('xl/_rels/workbook.xml.rels') ? dec(entries.get('xl/_rels/workbook.xml.rels')) : '';
      const sheetMatch = /<sheet\b[^>]*r:id="([^"]+)"[^>]*\/?>/.exec(wbXml) || /<sheet\b[^>]*\sid="([^"]+)"[^>]*r:id="([^"]+)"/.exec(wbXml);
      let rId = null;
      const firstSheetTag = /<sheets>[\s\S]*?<sheet\b([^>]*)\/?>/.exec(wbXml);
      if (firstSheetTag) {
        const attrs = firstSheetTag[1];
        const ridM = /r:id="([^"]+)"/.exec(attrs);
        if (ridM) rId = ridM[1];
      }
      if (rId && relsXml) {
        const relRe = new RegExp(`<Relationship\\b[^>]*Id="${rId}"[^>]*Target="([^"]+)"`);
        const rm = relRe.exec(relsXml);
        if (rm) {
          let target = rm[1];
          if (!target.startsWith('xl/')) target = 'xl/' + target.replace(/^\/+/, '').replace(/^worksheets\//, 'worksheets/');
          if (entries.has(target)) return target;
        }
      }
    } catch (e) { /* fallback abajo */ }
    // Fallback: primer sheetN.xml disponible
    const candidates = Array.from(entries.keys()).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort();
    return candidates[0] || null;
  }

  function parseSheetRows(xml, sharedStrings) {
    const rows = [];
    const rowRe = /<row\b[^>]*r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g;
    let rm;
    while ((rm = rowRe.exec(xml))) {
      const rowIdx = parseInt(rm[1], 10) - 1;
      const inner = rm[2];
      const cellRe = /<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;
      let cm;
      const rowArr = [];
      while ((cm = cellRe.exec(inner))) {
        const attrs = cm[1];
        const cellInner = cm[2] || '';
        const refM = /r="([A-Z]+)\d+"/.exec(attrs);
        const colIdx = refM ? colLetterToIndex(refM[1]) : rowArr.length;
        const typeM = /t="([^"]+)"/.exec(attrs);
        const type = typeM ? typeM[1] : 'n';
        let value = '';
        if (type === 'inlineStr') {
          const tM = /<t[^>]*>([\s\S]*?)<\/t>/.exec(cellInner);
          value = tM ? decodeEntities(tM[1]) : '';
        } else {
          const vM = /<v>([\s\S]*?)<\/v>/.exec(cellInner);
          const raw = vM ? vM[1] : '';
          if (type === 's') value = sharedStrings[parseInt(raw, 10)] || '';
          else if (type === 'str' || type === 'b') value = decodeEntities(raw);
          else value = raw; // numérico
        }
        rowArr[colIdx] = value;
      }
      rows[rowIdx] = rowArr;
    }
    // compactar: quitar huecos de filas totalmente vacías al final, normalizar undefined -> ''
    const compact = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i] || [];
      compact.push(r.map(c => (c === undefined ? '' : c)));
    }
    return compact.filter(r => r.some(c => String(c).trim() !== ''));
  }

  /** Lee un ArrayBuffer .xlsx y devuelve { headers, rows } (rows = array de objetos),
   *  igual formato que Util.parseDelimitedText, usando la primera fila como encabezados. */
  function parseXlsxArrayBuffer(arrayBuffer) {
    const entries = ZipMini.readEntries(arrayBuffer, null);
    const dec = (u8) => new TextDecoder('utf-8').decode(u8);
    const sharedStrings = entries.has('xl/sharedStrings.xml') ? parseSharedStrings(dec(entries.get('xl/sharedStrings.xml'))) : [];
    const sheetPath = resolveFirstSheetPath(entries);
    if (!sheetPath || !entries.has(sheetPath)) throw new Error('No se encontró ninguna hoja dentro del archivo .xlsx');
    const sheetXml = dec(entries.get(sheetPath));
    const matrix = parseSheetRows(sheetXml, sharedStrings);
    if (!matrix.length) return { headers: [], rows: [] };
    const headers = matrix[0].map(h => String(h).trim());
    const rows = matrix.slice(1).map(r => {
      const obj = {};
      headers.forEach((h, i) => { obj[h] = r[i] !== undefined ? String(r[i]) : ''; });
      return obj;
    });
    return { headers, rows };
  }

  return { parseXlsxArrayBuffer };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = XlsxMini;
