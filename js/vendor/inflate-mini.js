/* ============================================================
   inflate-mini.js — Decodificador DEFLATE (RFC1951) puro en JS,
   sin dependencias externas, para poder leer archivos .xlsx
   100% offline (sin CDN). Basado en el algoritmo estándar de
   inflate (stored / fixed-huffman / dynamic-huffman blocks).
   Exposición: InflateMini.inflateRaw(Uint8Array) -> Uint8Array
   ============================================================ */
const InflateMini = (() => {

  const LENGTH_BASE = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
  const LENGTH_EXTRA = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
  const DIST_BASE = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
  const DIST_EXTRA = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
  const CLC_ORDER = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];

  function buildHuffman(lengths) {
    const maxBits = Math.max(...lengths, 0);
    const blCount = new Array(maxBits + 1).fill(0);
    for (const l of lengths) if (l > 0) blCount[l]++;
    const nextCode = new Array(maxBits + 1).fill(0);
    let code = 0;
    for (let bits = 1; bits <= maxBits; bits++) {
      code = (code + blCount[bits - 1]) << 1;
      nextCode[bits] = code;
    }
    const codes = new Array(lengths.length).fill(0);
    for (let n = 0; n < lengths.length; n++) {
      const len = lengths[n];
      if (len > 0) { codes[n] = nextCode[len]; nextCode[len]++; }
    }
    // Map: para decodificar, construimos un árbol simple usando un objeto { bitsLeídos -> símbolo }
    // Usamos un enfoque de tabla: map "len:code" -> symbol
    const map = new Map();
    for (let n = 0; n < lengths.length; n++) {
      if (lengths[n] > 0) map.set(lengths[n] + ':' + codes[n], n);
    }
    return { map, maxBits };
  }

  class BitReader {
    constructor(data) { this.data = data; this.pos = 0; this.bitBuf = 0; this.bitCnt = 0; }
    getBit() {
      if (this.bitCnt === 0) { this.bitBuf = this.data[this.pos++]; this.bitCnt = 8; }
      const bit = this.bitBuf & 1; this.bitBuf >>= 1; this.bitCnt--; return bit;
    }
    getBits(n) {
      let v = 0;
      for (let i = 0; i < n; i++) v |= this.getBit() << i;
      return v;
    }
    alignByte() { this.bitCnt = 0; }
    readByte() { return this.data[this.pos++]; }
  }

  function decodeSymbol(br, huff) {
    let code = 0, len = 0;
    while (len < huff.maxBits + 1) {
      code = (code << 1) | br.getBit();
      len++;
      const sym = huff.map.get(len + ':' + code);
      if (sym !== undefined) return sym;
    }
    throw new Error('Símbolo Huffman inválido (archivo xlsx corrupto o formato no soportado)');
  }

  const FIXED_LIT_LENGTHS = (() => {
    const l = new Array(288);
    for (let i = 0; i <= 143; i++) l[i] = 8;
    for (let i = 144; i <= 255; i++) l[i] = 9;
    for (let i = 256; i <= 279; i++) l[i] = 7;
    for (let i = 280; i <= 287; i++) l[i] = 8;
    return l;
  })();
  const FIXED_DIST_LENGTHS = new Array(30).fill(5);

  function inflateBlockData(br, litHuff, distHuff, out) {
    while (true) {
      const sym = decodeSymbol(br, litHuff);
      if (sym < 256) { out.push(sym); }
      else if (sym === 256) { break; }
      else {
        const li = sym - 257;
        if (li >= LENGTH_BASE.length) throw new Error('Longitud inválida en deflate');
        const length = LENGTH_BASE[li] + br.getBits(LENGTH_EXTRA[li]);
        const dsym = decodeSymbol(br, distHuff);
        const dist = DIST_BASE[dsym] + br.getBits(DIST_EXTRA[dsym]);
        const start = out.length - dist;
        for (let k = 0; k < length; k++) out.push(out[start + k]);
      }
    }
  }

  function readDynamicHuffmans(br) {
    const hlit = br.getBits(5) + 257;
    const hdist = br.getBits(5) + 1;
    const hclen = br.getBits(4) + 4;
    const clcLengths = new Array(19).fill(0);
    for (let i = 0; i < hclen; i++) clcLengths[CLC_ORDER[i]] = br.getBits(3);
    const clcHuff = buildHuffman(clcLengths);

    const allLengths = [];
    while (allLengths.length < hlit + hdist) {
      const sym = decodeSymbol(br, clcHuff);
      if (sym <= 15) allLengths.push(sym);
      else if (sym === 16) { const rep = br.getBits(2) + 3; const prev = allLengths[allLengths.length - 1]; for (let i = 0; i < rep; i++) allLengths.push(prev); }
      else if (sym === 17) { const rep = br.getBits(3) + 3; for (let i = 0; i < rep; i++) allLengths.push(0); }
      else if (sym === 18) { const rep = br.getBits(7) + 11; for (let i = 0; i < rep; i++) allLengths.push(0); }
    }
    const litLengths = allLengths.slice(0, hlit);
    const distLengths = allLengths.slice(hlit, hlit + hdist);
    return { litHuff: buildHuffman(litLengths), distHuff: buildHuffman(distLengths) };
  }

  /** Descomprime un stream DEFLATE "raw" (sin cabecera zlib). */
  function inflateRaw(uint8arr) {
    const br = new BitReader(uint8arr);
    const out = [];
    let final = 0;
    do {
      final = br.getBit();
      const type = br.getBits(2);
      if (type === 0) {
        br.alignByte();
        const len = br.readByte() | (br.readByte() << 8);
        br.readByte(); br.readByte(); // nlen (ignorado)
        for (let i = 0; i < len; i++) out.push(br.readByte());
      } else if (type === 1) {
        const litHuff = buildHuffman(FIXED_LIT_LENGTHS);
        const distHuff = buildHuffman(FIXED_DIST_LENGTHS);
        inflateBlockData(br, litHuff, distHuff, out);
      } else if (type === 2) {
        const { litHuff, distHuff } = readDynamicHuffmans(br);
        inflateBlockData(br, litHuff, distHuff, out);
      } else {
        throw new Error('Tipo de bloque DEFLATE inválido');
      }
    } while (!final);
    return Uint8Array.from(out);
  }

  return { inflateRaw };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = InflateMini;
