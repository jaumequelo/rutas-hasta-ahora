// Genera el MP4 fotograma a fotograma en el propio navegador. No depende de la velocidad del equipo.
import { ANCHO, ALTO, FPS, camaraEn } from './guion.js';
import { dibujar, cargarLetra } from './pintor.js';
import { crearMp4 } from './mp4.js';

const CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028'];

async function elegirCodec() {
  if (!('VideoEncoder' in window)) return null;
  for (const codec of CODECS) {
    const config = { codec, width: ANCHO, height: ALTO, framerate: FPS, bitrate: 12_000_000, avc: { format: 'avc' } };
    const r = await VideoEncoder.isConfigSupported(config).catch(() => null);
    if (r?.supported) return config;
  }
  return null;
}

export async function crearVideo({ guion, opciones, alAvanzar, alPintar, signal }) {
  const config = await elegirCodec();
  if (!config) throw new Error('Este navegador no puede crear vídeos MP4. Ábrelo en Chrome, Edge o Safari actualizados.');
  await cargarLetra();
  const lienzo = document.createElement('canvas');
  lienzo.width = ANCHO; lienzo.height = ALTO;
  const ctx = lienzo.getContext('2d', { alpha: false });
  const { teselas } = opciones, N = Math.round(guion.total * FPS);
  const muestras = [];
  let avcC, color, error, huecos = 0;
  const encoder = new VideoEncoder({
    output(trozo, meta) {
      const datos = new Uint8Array(trozo.byteLength);
      trozo.copyTo(datos);
      muestras.push({ datos, us: trozo.timestamp, clave: trozo.type === 'key' });
      if (meta?.decoderConfig?.description && !avcC) {
        const d = meta.decoderConfig.description;
        avcC = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice() : new Uint8Array(d).slice();
        color = meta.decoderConfig.colorSpace;
      }
    },
    error(e) { error = e; },
  });
  encoder.configure(config);
  const pedidas = f => teselas.necesarias(camaraEn(guion, f / FPS), ANCHO, ALTO, 1);
  try {
    for (let f = 0; f < N; f++) {
      signal?.throwIfAborted();
      if (error) throw error;
      if (f % 10 === 0) for (let k = f; k < Math.min(N, f + 45); k += 5) pedidas(k).forEach(c => teselas.pedir(c));
      if (await teselas.asegurar(pedidas(f))) huecos++;
      dibujar(ctx, guion, f / FPS, opciones, 1);
      if (f % 3 === 0) alPintar?.(lienzo, f / FPS);
      const cuadro = new VideoFrame(lienzo, { timestamp: Math.round(f * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
      encoder.encode(cuadro, { keyFrame: f % (FPS * 2) === 0 });
      cuadro.close();
      while (encoder.encodeQueueSize > 4 && !error) await new Promise(r => encoder.addEventListener('dequeue', r, { once: true }));
      if (f % 15 === 0) { teselas.podar(); alAvanzar?.(f / N); }
    }
    await encoder.flush();
    if (error) throw error;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  alAvanzar?.(1);
  return { archivo: crearMp4({ muestras, avcC, ancho: ANCHO, alto: ALTO, fps: FPS, color }), huecos };
}
