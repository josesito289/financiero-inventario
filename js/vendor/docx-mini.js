/* ============================================================
   docx-mini.js — Generador mínimo de documentos .docx (Word)
   100% en el navegador, sin dependencias ni CDN. Construye el
   paquete OOXML (ZIP) a mano usando zip-writer-mini.js.
   API declarativa simple: párrafos con runs (texto con negrita/
   tamaño/alineación) y una tabla sencilla con bordes.
   ============================================================ */
const DocxMini = (() => {

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }

  // ---------- Runs y párrafos ----------
  /** run: { text, bold, size (en puntos), underline } */
  function buildRun(run) {
    const sizeHalfPts = Math.round((run.size || 11) * 2);
    let rpr = `<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>`;
    if (run.bold) rpr += '<w:b/>';
    rpr += `<w:sz w:val="${sizeHalfPts}"/><w:szCs w:val="${sizeHalfPts}"/>`;
    if (run.underline) rpr += '<w:u w:val="single"/>';
    const text = esc(run.text || '');
    return `<w:r><w:rPr>${rpr}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
  }

  /** paragraph: { runs: [...], align: 'left'|'center'|'right', spacingAfter (dxa twips) } */
  function buildParagraph(p) {
    const align = p.align || 'left';
    const spacingAfter = p.spacingAfter !== undefined ? p.spacingAfter : 160;
    const ppr = `<w:pPr><w:spacing w:after="${spacingAfter}"/><w:jc w:val="${align}"/></w:pPr>`;
    const runsXml = (p.runs || []).map(buildRun).join('');
    return `<w:p>${ppr}${runsXml}</w:p>`;
  }

  // ---------- Tabla ----------
  const BORDER = '<w:tcBorders>' +
    '<w:top w:val="single" w:sz="4" w:space="0" w:color="000000"/>' +
    '<w:left w:val="single" w:sz="4" w:space="0" w:color="000000"/>' +
    '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="000000"/>' +
    '<w:right w:val="single" w:sz="4" w:space="0" w:color="000000"/>' +
    '</w:tcBorders>';

  /** cell: { text, bold, align, colspan, widthDxa, shade } */
  function buildCell(cell) {
    const gridSpan = cell.colspan ? `<w:gridSpan w:val="${cell.colspan}"/>` : '';
    const shade = cell.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${cell.shade}"/>` : '';
    const widthXml = `<w:tcW w:w="${cell.widthDxa || 2000}" w:type="dxa"/>`;
    const vAlign = '<w:vAlign w:val="center"/>';
    const tcPr = `<w:tcPr>${widthXml}${gridSpan}${BORDER}${shade}${vAlign}</w:tcPr>`;
    const para = buildParagraph({ runs: [{ text: cell.text, bold: cell.bold, size: cell.size || 10 }], align: cell.align || 'left', spacingAfter: 0 });
    return `<w:tc>${tcPr}${para}</w:tc>`;
  }

  /** row: { cells: [...] } */
  function buildRow(row) {
    return `<w:tr>${(row.cells || []).map(buildCell).join('')}</w:tr>`;
  }

  /** table: { colWidths: [dxa,...], rows: [{cells:[...]}, ...] } */
  function buildTable(table) {
    const colWidths = table.colWidths || [];
    const totalWidth = colWidths.reduce((a, b) => a + b, 0);
    const grid = colWidths.map(w => `<w:gridCol w:w="${w}"/>`).join('');
    const tblPr = `<w:tblPr><w:tblW w:w="${totalWidth}" w:type="dxa"/>` +
      `<w:tblBorders>` +
      `<w:top w:val="single" w:sz="4" w:color="000000"/><w:left w:val="single" w:sz="4" w:color="000000"/>` +
      `<w:bottom w:val="single" w:sz="4" w:color="000000"/><w:right w:val="single" w:sz="4" w:color="000000"/>` +
      `<w:insideH w:val="single" w:sz="4" w:color="000000"/><w:insideV w:val="single" w:sz="4" w:color="000000"/>` +
      `</w:tblBorders></w:tblPr>`;
    const tblGrid = `<w:tblGrid>${grid}</w:tblGrid>`;
    const rows = (table.rows || []).map(buildRow).join('');
    return `<w:tbl>${tblPr}${tblGrid}${rows}</w:tbl>`;
  }

  // ---------- Documento completo ----------
  /** blocks: array de { type: 'paragraph'|'table', ...} en el orden deseado. */
  function buildDocumentXml(blocks, { marginsDxa = 1134 } = {}) {
    const body = blocks.map(b => b.type === 'table' ? buildTable(b) : buildParagraph(b)).join('');
    const sectPr = `<w:sectPr><w:pgSz w:w="12240" w:h="15840"/>` +
      `<w:pgMar w:top="${marginsDxa}" w:right="${marginsDxa}" w:bottom="${marginsDxa}" w:left="${marginsDxa}" w:header="708" w:footer="708" w:gutter="0"/>` +
      `</w:sectPr>`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ` +
      `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<w:body>${body}${sectPr}</w:body></w:document>`;
  }

  const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
    `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
    `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>` +
    `</Types>`;

  const RELS_ROOT = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
    `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>` +
    `</Relationships>`;

  const RELS_DOCUMENT = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>` +
    `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>` +
    `</w:styles>`;

  function coreXml(title) {
    const now = new Date().toISOString();
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
      `xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
      `<dc:title>${esc(title)}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created>` +
      `<dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
  }

  const APP_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">` +
    `<Application>FinancieroInventario PWA</Application></Properties>`;

  /** Construye el Blob .docx final a partir de los bloques (párrafos/tablas). */
  function buildDocxBlob(blocks, { title = 'Documento' } = {}) {
    const documentXml = buildDocumentXml(blocks);
    const entries = [
      { name: '[Content_Types].xml', data: CONTENT_TYPES },
      { name: '_rels/.rels', data: RELS_ROOT },
      { name: 'word/document.xml', data: documentXml },
      { name: 'word/styles.xml', data: STYLES_XML },
      { name: 'word/_rels/document.xml.rels', data: RELS_DOCUMENT },
      { name: 'docProps/core.xml', data: coreXml(title) },
      { name: 'docProps/app.xml', data: APP_XML }
    ];
    return ZipWriterMini.build(entries, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  }

  return { buildDocxBlob, buildParagraph, buildTable, esc };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = DocxMini;
