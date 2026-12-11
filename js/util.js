/* ============================================================
   util.js — Utilidades generales: números (formato colombiano),
   fechas, ids, toasts, parsing de archivos.
   ============================================================ */

const Util = (() => {

  /** Convierte un string en formato colombiano ("1.500.000,00" o "21.630" o "0,4")
   *  a Number de JS. Regla: se eliminan TODOS los puntos (separador de miles)
   *  y luego la coma (si existe) se convierte en punto decimal.
   *  Esto corrige el bug anterior del "cero de más": antes se reemplazaba la
   *  coma sin quitar los puntos de miles primero, dañando la escala del número.
   */
  function parseCOPNumber(raw) {
    if (raw === null || raw === undefined) return 0;
    if (typeof raw === 'number') return raw;
    let s = String(raw).trim();
    if (s === '') return 0;
    // Si ya viene en formato "plano" tipo 1500000.5 (punto único como decimal y <=3 dígitos tras el punto
    // y sin más de un punto) lo dejamos pasar por el parser normal igual: el algoritmo de abajo es seguro
    // porque primero verificamos si hay coma.
    s = s.replace(/\s/g, '');
    const hasComma = s.includes(',');
    if (hasComma) {
      // quitar puntos (miles) y convertir coma decimal en punto
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      // sin coma: si hay más de un punto, son miles -> quitarlos todos
      const dotCount = (s.match(/\./g) || []).length;
      if (dotCount > 1) {
        s = s.replace(/\./g, '');
      } else if (dotCount === 1) {
        // un solo punto: ambiguo. Si hay exactamente 3 dígitos después -> es separador de miles
        // (caso típico "21.630"). Si hay 1-2 dígitos -> es decimal (caso "12.5").
        const parts = s.split('.');
        if (parts[1] && parts[1].length === 3 && parts[0].length > 0) {
          s = parts.join('');
        }
        // si no, se deja como decimal normal
      }
    }
    const n = parseFloat(s);
    return isNaN(n) ? 0 : n;
  }

  /** Formatea un número como pesos colombianos: 1234567.5 -> "$ 1.234.567,5" */
  function formatCOP(n, withSymbol = true) {
    n = Number(n) || 0;
    const neg = n < 0;
    n = Math.abs(n);
    const fixed = Math.round(n * 100) / 100;
    const [intPart, decPart] = fixed.toString().split('.');
    const withThousands = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    let out = withThousands;
    if (decPart && decPart !== '0' && decPart !== '00') {
      out += ',' + decPart.padEnd(2, '0').slice(0, 2);
    }
    return (neg ? '-' : '') + (withSymbol ? '$ ' : '') + out;
  }

  function todayISO() {
    const d = new Date();
    const tz = d.getTimezoneOffset() * 60000;
    return new Date(d - tz).toISOString().slice(0, 10);
  }

  function fmtDateShort(iso) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y.slice(2)}`;
  }

  /** Genera la Llave ID: DDMMAA-NombreTerceroSinEspacios-secuencia */
  function buildLlaveId(dateISO, terceroNombre, secuencia) {
    const [y, m, d] = dateISO.split('-');
    const fechaCorta = `${d}${m}${y.slice(2)}`;
    const nombreLimpio = (terceroNombre || 'SinTercero')
      .normalize('NFD').replace(/[̀-ͯ]/g, '') // quitar tildes
      .replace(/[^a-zA-Z0-9]/g, '');
    return `${fechaCorta}-${nombreLimpio}-${secuencia}`;
  }

  function uid() {
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  // ---------- Toasts ----------
  let toastTimer = null;
  function toast(msg, type = '') {
    let el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      document.body.appendChild(el);
    }
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.style.display = 'none'; }, 2600);
  }

  // ---------- CSV parsing (soporta ; o , como separador, y comillas) ----------
  function detectDelimiter(headerLine) {
    const semi = (headerLine.match(/;/g) || []).length;
    const comma = (headerLine.match(/,/g) || []).length;
    return semi >= comma ? ';' : ',';
  }

  function parseCSVLine(line, delim) {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (inQuotes) {
        if (c === '"') {
          if (line[i + 1] === '"') { cur += '"'; i++; }
          else inQuotes = false;
        } else cur += c;
      } else {
        if (c === '"') inQuotes = true;
        else if (c === delim) { out.push(cur); cur = ''; }
        else cur += c;
      }
    }
    out.push(cur);
    return out.map(s => s.trim());
  }

  /** Parsea texto CSV/TXT plano. Quita BOM UTF-8 si existe. */
  function parseDelimitedText(text) {
    text = text.replace(/^﻿/, '');
    const lines = text.split(/\r\n|\n|\r/).filter(l => l.trim() !== '');
    if (!lines.length) return { headers: [], rows: [] };
    const delim = detectDelimiter(lines[0]);
    const headers = parseCSVLine(lines[0], delim).map(h => h.trim());
    const rows = lines.slice(1).map(l => {
      const cells = parseCSVLine(l, delim);
      const obj = {};
      headers.forEach((h, i) => { obj[h] = cells[i] !== undefined ? cells[i] : ''; });
      return obj;
    });
    return { headers, rows };
  }

  /** Descarga texto como archivo. Por defecto antepone BOM UTF-8 (necesario para que Excel
   *  abra bien los CSV con tildes/ñ); para JSON u otros formatos que no deben llevar BOM
   *  (rompería JSON.parse en algunos entornos), pasar withBOM=false. */
  function downloadTextFile(filename, content, mime = 'text/csv;charset=utf-8', withBOM = true) {
    const blob = new Blob([withBOM ? '﻿' + content : content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 400);
  }

  function downloadBlob(filename, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 400);
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function fileToArrayBuffer(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsArrayBuffer(file);
    });
  }

  function fileToText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsText(file, 'utf-8');
    });
  }

  function debounce(fn, wait) {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
  }

  return {
    parseCOPNumber, formatCOP, todayISO, fmtDateShort, buildLlaveId, uid, toast,
    parseDelimitedText, downloadTextFile, downloadBlob,
    fileToBase64, fileToArrayBuffer, fileToText, debounce
  };
})();
