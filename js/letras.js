/* ============================================================
   letras.js — Conversión de números a letras en español
   (estilo colombiano) para el "VALOR EN LETRAS" de la cuenta de
   cobro. Soporta hasta 999.999.999.999 (casi un billón).
   ============================================================ */

const Letras = (() => {

  const UNIDADES = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE'];
  const DIEZ_A_DIECINUEVE = ['DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE'];
  const DECENAS = ['', '', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
  const CENTENAS = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];

  /** Convierte un número de 0 a 999 a letras. */
  function tresCifras(n) {
    if (n === 0) return '';
    if (n === 100) return 'CIEN';
    let out = '';
    const c = Math.floor(n / 100);
    const resto = n % 100;
    if (c > 0) out += CENTENAS[c] + ' ';

    if (resto >= 10 && resto <= 19) {
      out += DIEZ_A_DIECINUEVE[resto - 10];
    } else if (resto >= 20 && resto <= 29) {
      const u = resto % 10;
      const especiales = { 1: 'VEINTIÚN', 2: 'VEINTIDÓS', 3: 'VEINTITRÉS', 6: 'VEINTISÉIS' };
      if (u === 0) out += 'VEINTE';
      else if (especiales[u]) out += especiales[u];
      else out += 'VEINTI' + UNIDADES[u];
    } else if (resto >= 30) {
      const d = Math.floor(resto / 10);
      const u = resto % 10;
      out += DECENAS[d];
      if (u > 0) out += ' Y ' + UNIDADES[u];
    } else if (resto > 0) {
      out += UNIDADES[resto];
    }
    return out.trim();
  }

  /** Convierte un entero no negativo a letras completas (sin "pesos"). */
  function enteroALetras(n) {
    n = Math.floor(n);
    if (n === 0) return 'CERO';
    if (n < 0) return 'MENOS ' + enteroALetras(-n);

    const billones = Math.floor(n / 1_000_000_000_000);
    n %= 1_000_000_000_000;
    const miles_millones = Math.floor(n / 1_000_000_000); // "mil millones"
    n %= 1_000_000_000;
    const millones = Math.floor(n / 1_000_000);
    n %= 1_000_000;
    const miles = Math.floor(n / 1_000);
    n %= 1_000;
    const resto = n;

    const partes = [];

    if (billones > 0) {
      partes.push(billones === 1 ? 'UN BILLÓN' : tresCifras(billones) + ' BILLONES');
    }
    if (miles_millones > 0) {
      partes.push(miles_millones === 1 ? 'MIL MILLONES' : tresCifras(miles_millones) + ' MIL MILLONES');
    }
    if (millones > 0) {
      partes.push(millones === 1 ? 'UN MILLÓN' : tresCifras(millones) + ' MILLONES');
    }
    if (miles > 0) {
      partes.push(miles === 1 ? 'MIL' : tresCifras(miles) + ' MIL');
    }
    if (resto > 0) {
      partes.push(tresCifras(resto));
    }
    return partes.join(' ').replace(/\s+/g, ' ').trim();
  }

  /** Formatea un valor monetario en letras + número, estilo cuenta de cobro:
   *  "SESENTA Y CINCO MIL CIENTO CUARENTA Y DOS PESOS M/CTE. ($65.142)." */
  function valorEnLetras(valor) {
    const entero = Math.round(Math.abs(valor));
    const letras = enteroALetras(entero);
    const letrasFinal = letras === 'UN' ? 'UN PESO' : letras + ' PESOS';
    return `${letrasFinal} M/CTE. (${Util.formatCOP(entero)}).`;
  }

  return { tresCifras, enteroALetras, valorEnLetras };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Letras;
