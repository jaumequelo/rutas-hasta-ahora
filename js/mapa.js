// Fondo de satélite: descarga las teselas, las guarda y las dibuja con mezcla continua entre niveles de zoom.
export const MAPAS = {
  esri: {
    nombre: 'Detallado (Esri)', max: 17, credito: 'Imágenes: Esri, Maxar, Earthstar Geographics',
    url: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
  },
  sentinel: {
    nombre: 'Libre (Sentinel-2)', max: 13, credito: 'Sentinel-2 cloudless 2016 by EOX (datos Copernicus), CC BY 4.0',
    url: (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${z}/${y}/${x}.jpg`,
  },
};
const LADO = 256, SESGO = 0.5, MAX_IMAGENES = 450, A_LA_VEZ = 10;

export class Teselas {
  constructor(mapa, alCargar = () => {}) {
    this.mapa = MAPAS[mapa]; this.alCargar = alCargar;
    this.fichas = new Map(); // clave -> { blob, img, promesa, fallo }
    this.espera = []; this.activas = 0;
    this.lienzo = document.createElement('canvas');
  }

  niveles(zoom, escala) {
    const z = Math.max(0, Math.min(this.mapa.max - 1, zoom + Math.log2(escala) - SESGO));
    const base = Math.floor(z);
    return { base, mezcla: Math.min(1, (z - base) / 0.6) };
  }

  zona(cam, nivel, ancho, alto) {
    const n = 2 ** nivel, s = 256 * 2 ** cam.zoom;
    const x0 = (cam.x - ancho / 2 / s) * n, x1 = (cam.x + ancho / 2 / s) * n;
    const y0 = (cam.y - alto / 2 / s) * n, y1 = (cam.y + alto / 2 / s) * n;
    return { n, x0, x1, y0, y1, X0: Math.floor(x0), X1: Math.floor(x1), Y0: Math.max(0, Math.floor(y0)), Y1: Math.min(n - 1, Math.floor(y1)) };
  }

  necesarias(cam, ancho, alto, escala) {
    const { base, mezcla } = this.niveles(cam.zoom, escala), claves = [];
    for (const nivel of mezcla > 0 ? [base, base + 1] : [base]) {
      const { n, X0, X1, Y0, Y1 } = this.zona(cam, nivel, ancho, alto);
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) claves.push(`${nivel}/${((x % n) + n) % n}/${y}`);
    }
    return claves;
  }

  pedir(clave) {
    let f = this.fichas.get(clave);
    if (f?.img) { this.fichas.delete(clave); this.fichas.set(clave, f); return Promise.resolve(); } // la más usada, al final
    if (f?.promesa) return f.promesa;
    if (f?.fallo > Date.now()) return Promise.resolve(); // acaba de fallar: no insistir en cada fotograma
    f ??= {};
    this.fichas.set(clave, f);
    f.promesa = (f.blob ? Promise.resolve(f.blob) : this.descargar(clave))
      .then(async blob => { f.blob = blob; f.img = await createImageBitmap(blob); f.fallo = 0; this.alCargar(); })
      .catch(() => { f.fallo = Date.now() + 20000; })
      .finally(() => { f.promesa = null; });
    return f.promesa;
  }

  descargar(clave) {
    return new Promise((ok, mal) => { this.espera.push({ clave, ok, mal }); this.seguir(); });
  }

  seguir() {
    while (this.activas < A_LA_VEZ && this.espera.length) {
      const { clave, ok, mal } = this.espera.shift();
      this.activas++;
      this.bajar(clave).then(ok, mal).finally(() => { this.activas--; this.seguir(); });
    }
  }

  async bajar(clave) {
    const url = this.mapa.url(...clave.split('/').map(Number));
    for (let intento = 0; ; intento++) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
        if (!r.ok) throw new Error(r.status);
        return await r.blob();
      } catch (e) {
        if (intento === 2) throw e;
        await new Promise(s => setTimeout(s, 400 * (intento + 1)));
      }
    }
  }

  faltan(claves) { return claves.some(c => !this.fichas.get(c)?.img && !this.fichas.get(c)?.fallo); }

  // Espera a que estén todas. Devuelve cuántas han fallado.
  async asegurar(claves) {
    await Promise.all(claves.map(c => this.pedir(c)));
    return claves.filter(c => !this.fichas.get(c)?.img).length;
  }

  // Libera imágenes descomprimidas antiguas; el archivo descargado se conserva.
  podar() {
    let vivas = 0;
    for (const f of this.fichas.values()) if (f.img) vivas++;
    for (const f of this.fichas.values()) {
      if (vivas <= MAX_IMAGENES) break;
      if (f.img) { f.img.close(); f.img = null; vivas--; }
    }
  }

  dibujar(ctx, cam, ancho, alto, escala) {
    const { base, mezcla } = this.niveles(cam.zoom, escala);
    ctx.fillStyle = '#0a1a24';
    ctx.fillRect(0, 0, ancho, alto);
    ctx.imageSmoothingQuality = 'high';
    this.nivel(ctx, cam, base, 1, ancho, alto);
    if (mezcla > 0) this.nivel(ctx, cam, base + 1, mezcla, ancho, alto);
  }

  // Las teselas se pegan enteras en un lienzo auxiliar y se escala el conjunto: sin juntas ni temblores.
  nivel(ctx, cam, nivel, alfa, ancho, alto) {
    const { n, x0, x1, y0, y1, X0, X1, Y0, Y1 } = this.zona(cam, nivel, ancho, alto);
    if (Y1 < Y0) return;
    const w = (X1 - X0 + 1) * LADO, h = (Y1 - Y0 + 1) * LADO;
    if (this.lienzo.width < w || this.lienzo.height < h) {
      this.lienzo.width = Math.max(this.lienzo.width, w); this.lienzo.height = Math.max(this.lienzo.height, h);
    }
    const g = this.lienzo.getContext('2d');
    g.clearRect(0, 0, w, h);
    for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) this.tesela(g, nivel, ((x % n) + n) % n, y, (x - X0) * LADO, (y - Y0) * LADO);
    const px = ancho / (x1 - x0), py = alto / (y1 - y0); // píxeles por tesela
    ctx.globalAlpha = alfa;
    ctx.drawImage(this.lienzo, 0, 0, w, h, (X0 - x0) * px, (Y0 - y0) * py, (X1 - X0 + 1) * px, (Y1 - Y0 + 1) * py);
    ctx.globalAlpha = 1;
  }

  tesela(g, z, x, y, dx, dy) {
    // Si falta, se amplía el trozo correspondiente de una tesela de menos zoom.
    for (let k = 0; k <= Math.min(z, 6); k++) {
      const img = this.fichas.get(`${z - k}/${x >> k}/${y >> k}`)?.img;
      if (!img) continue;
      const l = LADO / 2 ** k;
      g.drawImage(img, (x % 2 ** k) * l, (y % 2 ** k) * l, l, l, dx, dy, LADO, LADO);
      return;
    }
  }
}
