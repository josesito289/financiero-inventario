/* ============================================================
   cuenta_cobro_doc.js — Genera el archivo .docx de la cuenta de
   cobro, replicando el formato de muestra entregado por el
   usuario (Neiva Huila / LA COMPAÑIA / DEBE A / tabla / VALOR EN
   LETRAS / firma del tercero).
   ============================================================ */

const CuentaCobroDoc = (() => {

  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  function fechaLarga(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return `${d} de ${MESES[m - 1]} de ${y}`;
  }

  function p(runs, opts) { return Object.assign({ type: 'paragraph', runs }, opts || {}); }

  /** registro: el objeto cuenta_cobro ya guardado (con items, costoTotalRegistro, llaveId, fecha).
   *  tercero: { nombre, cedula, celular, direccion }.
   *  empresa: { nombre, nit, ciudad, departamento }. */
  async function build(registro, tercero, empresa) {
    const items = registro.items || [];
    const total = registro.costoTotalRegistro || 0;

    const blocks = [
      p([{ text: `${empresa.ciudad}, ${empresa.departamento}, ${fechaLarga(registro.fecha)}`, size: 11 }], { align: 'right', spacingAfter: 400 }),
      p([{ text: 'CUENTA DE COBRO', bold: true, size: 20 }], { align: 'center', spacingAfter: 400 }),
      p([{ text: 'LA COMPAÑIA:', bold: true, size: 11 }], { align: 'center', spacingAfter: 0 }),
      p([{ text: empresa.nombre, size: 11 }], { align: 'center', spacingAfter: 0 }),
      p([{ text: 'NIT ' + empresa.nit, size: 11 }], { align: 'center', spacingAfter: 300 }),
      p([{ text: 'DEBE A: ', bold: true, size: 11 }, { text: (tercero.nombre || '').toUpperCase(), size: 11 }], { align: 'center', spacingAfter: 0 }),
      p([{ text: 'C.C. ', bold: true, size: 11 }, { text: tercero.cedula || '', size: 11 }], { align: 'center', spacingAfter: 300 }),
      p([{ text: 'CONCEPTO: ', bold: true, size: 11 }, { text: 'Suministro de los siguientes artículos:', size: 11 }], { align: 'left', spacingAfter: 120 }),
      {
        type: 'table',
        colWidths: [1500, 4900, 1700, 1700],
        rows: [
          { cells: [
            { text: 'CANTIDAD', bold: true, align: 'center', widthDxa: 1500 },
            { text: 'DESCRIPCIÓN', bold: true, align: 'center', widthDxa: 4900 },
            { text: 'VALOR UNITARIO', bold: true, align: 'center', widthDxa: 1700 },
            { text: 'VALOR TOTAL', bold: true, align: 'center', widthDxa: 1700 }
          ]},
          ...items.map(it => ({ cells: [
            { text: String(it.cantidad), align: 'center', widthDxa: 1500 },
            { text: (it.nombreProducto || '').toUpperCase(), align: 'left', widthDxa: 4900 },
            { text: Util.formatCOP(it.costo), align: 'center', widthDxa: 1700 },
            { text: Util.formatCOP(it.costoTotal), align: 'center', widthDxa: 1700 }
          ]})),
          { cells: [
            { text: '', align: 'center', widthDxa: 1500 },
            { text: 'TOTAL A PAGAR', bold: true, align: 'right', colspan: 2, widthDxa: 6600 },
            { text: Util.formatCOP(total), bold: true, align: 'center', widthDxa: 1700 }
          ]}
        ]
      },
      p([{ text: '', size: 11 }], { spacingAfter: 200 }),
      p([{ text: 'VALOR EN LETRAS: ', bold: true, size: 11 }, { text: Letras.valorEnLetras(total), size: 11 }], { align: 'left', spacingAfter: 600 }),
      p([{ text: '____________________________________________', size: 11 }], { align: 'left', spacingAfter: 60 }),
      p([{ text: (tercero.nombre || '').toUpperCase(), bold: true, size: 11 }], { align: 'left', spacingAfter: 0 }),
      p([{ text: 'C.C. ' + (tercero.cedula || ''), size: 11 }], { align: 'left', spacingAfter: 0 }),
      p([{ text: 'Cel. ' + (tercero.celular || ''), size: 11 }], { align: 'left', spacingAfter: 0 }),
      p([{ text: 'Dirección: ', bold: true, size: 11 }, { text: tercero.direccion || '', size: 11 }], { align: 'left', spacingAfter: 0 })
    ];

    return DocxMini.buildDocxBlob(blocks, { title: 'Cuenta de cobro ' + (registro.llaveId || '') });
  }

  function suggestedFilename(registro, tercero) {
    const nombreLimpio = (tercero.nombre || 'tercero').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '_');
    return `Cuenta_de_cobro_${nombreLimpio}.docx`;
  }

  return { build, suggestedFilename, fechaLarga };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = CuentaCobroDoc;
