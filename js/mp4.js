// Empaqueta vídeo H.264 en un MP4 con el índice al principio, listo para subir a redes.
const ESCALA = 30000, POR_BLOQUE = 30;
const u8 = (...v) => Uint8Array.from(v);
const u16 = v => u8(v >> 8 & 255, v & 255);
const u32 = (...vs) => { const b = new Uint8Array(vs.length * 4), d = new DataView(b.buffer); vs.forEach((v, i) => d.setUint32(i * 4, v >>> 0)); return b; };
const letras = s => Uint8Array.from(s, c => c.charCodeAt(0));
const ceros = n => new Uint8Array(n);

function caja(tipo, ...partes) {
  const largo = partes.reduce((s, p) => s + p.length, 8), b = new Uint8Array(largo);
  b.set(u32(largo)); b.set(letras(tipo), 4);
  let i = 8;
  for (const p of partes) { b.set(p, i); i += p.length; }
  return b;
}
const completa = (tipo, version, marcas, ...p) => caja(tipo, u32(version << 24 | marcas), ...p);
const MATRIZ = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

const PRIMARIOS = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9 };
const TRANSFER = { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 };
const MATRICES = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, 'bt2020-ncl': 9 };

// muestras: [{ datos: Uint8Array, us: instante en microsegundos, clave: boolean }] en orden de decodificación.
export function crearMp4({ muestras, avcC, ancho, alto, fps, color }) {
  const n = muestras.length, paso = ESCALA / fps, dur = n * paso;
  const claves = muestras.flatMap((m, i) => (m.clave ? [i + 1] : []));
  const desfases = muestras.map((m, i) => Math.round(m.us * ESCALA / 1e6) - i * paso);
  const bloques = Math.ceil(n / POR_BLOQUE), resto = n % POR_BLOQUE;
  const colr = color && caja('colr', letras('nclx'), u16(PRIMARIOS[color.primaries] ?? 2), u16(TRANSFER[color.transfer] ?? 2),
    u16(MATRICES[color.matrix] ?? 2), u8(color.fullRange ? 128 : 0));

  const indice = posiciones => {
    const avc1 = caja('avc1', ceros(6), u16(1), ceros(16), u16(ancho), u16(alto), u32(0x480000, 0x480000, 0), u16(1), ceros(32), u16(24), u16(0xffff),
      caja('avcC', avcC), ...(colr ? [colr] : []));
    const grupos = resto && bloques > 1 ? [1, POR_BLOQUE, 1, bloques, resto, 1] : [1, resto || POR_BLOQUE, 1];
    const stbl = caja('stbl',
      completa('stsd', 0, 0, u32(1), avc1),
      completa('stts', 0, 0, u32(1, n, paso)),
      ...(desfases.some(Boolean) ? [completa('ctts', 1, 0, u32(n, ...desfases.flatMap(d => [1, d])))] : []),
      completa('stss', 0, 0, u32(claves.length, ...claves)),
      completa('stsc', 0, 0, u32(grupos.length / 3, ...grupos)),
      completa('stsz', 0, 0, u32(0, n, ...muestras.map(m => m.datos.length))),
      completa('stco', 0, 0, u32(bloques, ...posiciones)));
    const minf = caja('minf', completa('vmhd', 0, 1, ceros(8)), caja('dinf', completa('dref', 0, 0, u32(1), completa('url ', 0, 1))), stbl);
    const mdia = caja('mdia', completa('mdhd', 0, 0, u32(0, 0, ESCALA, dur), u16(0x55c4), u16(0)),
      completa('hdlr', 0, 0, u32(0), letras('vide'), ceros(12), letras('Video\0')), minf);
    const tkhd = completa('tkhd', 0, 3, u32(0, 0, 1, 0, dur, 0, 0, 0, 0), MATRIZ, u32(ancho * 65536, alto * 65536));
    return caja('moov',
      completa('mvhd', 0, 0, u32(0, 0, ESCALA, dur, 0x10000), u16(0x100), ceros(10), MATRIZ, ceros(24), u32(2)),
      caja('trak', tkhd, mdia));
  };

  const ftyp = caja('ftyp', letras('isom'), u32(512), letras('isomiso2avc1mp41'));
  let pos = ftyp.length + indice(new Array(bloques).fill(0)).length + 8;
  const posiciones = [];
  muestras.forEach((m, i) => { if (i % POR_BLOQUE === 0) posiciones.push(pos); pos += m.datos.length; });
  const peso = muestras.reduce((s, m) => s + m.datos.length, 8);
  return new Blob([ftyp, indice(posiciones), u32(peso), letras('mdat'), ...muestras.map(m => m.datos)], { type: 'video/mp4' });
}
