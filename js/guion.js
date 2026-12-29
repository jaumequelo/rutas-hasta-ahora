// Guion del vídeo: qué pasa en cada instante y dónde está la cámara. No dibuja nada, así que se puede probar con Node.
import { distancia, mundoX, mundoY } from './geo.js';
import { TRANSPORTES } from './transportes.js';

export const ANCHO = 1080, ALTO = 1920, FPS = 30;
const INTRO = 1, FINAL = 4.5, MAX_TRAMO = 7;
const ZOOM_MAX = 11.3, ZOOM_MIN = Math.log2(ALTO / 256);
const limitar = (v, a, b) => Math.max(a, Math.min(b, v));
export const suave = p => { const x = limitar(p, 0, 1); return x * x * (3 - 2 * x); };

const cajaDe = puntos => {
  const c = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { xs, ys } of puntos) for (let i = 0; i < xs.length; i++) {
    c[0] = Math.min(c[0], xs[i]); c[1] = Math.min(c[1], ys[i]); c[2] = Math.max(c[2], xs[i]); c[3] = Math.max(c[3], ys[i]);
  }
  return c;
};
const zoomDe = ([x0, y0, x1, y1], ancho, alto) =>
  Math.log2(Math.min(ancho / Math.max(x1 - x0, 1e-9), alto / Math.max(y1 - y0, 1e-9)) / 256);

export function construirGuion(viajes, { duracion = 30, colorPor = 'viaje' } = {}) {
  const tramos = [], sitios = new Map();
  let refX = null, km = 0;
  const partes = [];
  const anotarSitio = (p, x, y, tramo, alSalir) => {
    const clave = `${p.nombre}|${p.lon.toFixed(2)}|${p.lat.toFixed(2)}`;
    if (!sitios.has(clave)) sitios.set(clave, { nombre: p.nombre, x, y, tramo, alSalir });
  };

  const validos = viajes.filter(v => v.paradas.length > 1);
  validos.forEach((viaje, iViaje) => {
    let kmViaje = 0;
    const kmTotalViaje = viaje.paradas.slice(1).reduce((s, p) => s + (p.km ?? 0), 0);
    viaje.paradas.slice(1).forEach((hasta, n) => {
      if (!hasta.coords || hasta.km === null) return;
      const desde = viaje.paradas[n];
      const N = hasta.coords.length, xs = new Float64Array(N), ys = new Float64Array(N), acum = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        let x = mundoX(hasta.coords[i][0]);
        if (refX !== null) x += Math.round(refX - x); // al cruzar el Pacífico la línea sigue recta
        xs[i] = refX = x;
        ys[i] = mundoY(hasta.coords[i][1]);
        if (i) acum[i] = acum[i - 1] + distancia(hasta.coords[i - 1], hasta.coords[i]);
      }
      const largo = acum[N - 1] || 1;
      for (let i = 0; i < N; i++) acum[i] /= largo;
      const t = {
        xs, ys, acum, viaje, iViaje, modo: hasta.modo, km: hasta.km, kmAntes: km, kmViajeAntes: kmViaje, kmTotalViaje,
        color: colorPor === 'transporte' ? TRANSPORTES[hasta.modo].color : viaje.color, caja: cajaDe([{ xs, ys }]),
      };
      const previo = tramos.at(-1);
      if (previo) {
        const ax = previo.xs.at(-1), ay = previo.ys.at(-1);
        const salto = Math.hypot(ax - xs[0], ay - ys[0]);
        if (salto > 4e-5) partes.push({ tipo: 'enlace', tramo: tramos.length, desde: [ax, ay], hasta: [xs[0], ys[0]], dur: 0.45 + Math.min(0.75, salto * 6) });
      }
      anotarSitio(desde, xs[0], ys[0], tramos.length, true);
      anotarSitio(hasta, xs[N - 1], ys[N - 1], tramos.length, false);
      partes.push({ tipo: 'tramo', tramo: tramos.length });
      tramos.push(t);
      km += hasta.km; kmViaje += hasta.km;
    });
  });
  if (!tramos.length) return null;

  // Reparto del tiempo: un tramo largo dura más, pero no en proporción, para que los cortos también se vean.
  const enlaces = partes.filter(p => p.tipo === 'enlace');
  const libre = duracion - INTRO - FINAL;
  const sumaEnlaces = enlaces.reduce((s, p) => s + p.dur, 0);
  const factor = Math.min(1, libre * 0.3 / (sumaEnlaces || 1));
  enlaces.forEach(p => { p.dur *= factor; });
  const paraTramos = libre - sumaEnlaces * factor;
  const peso = t => Math.max(1, t.km) ** 0.33;
  const pesos = tramos.reduce((s, t) => s + peso(t), 0);
  partes.forEach(p => { if (p.tipo === 'tramo') p.dur = Math.min(MAX_TRAMO, paraTramos * peso(tramos[p.tramo]) / pesos); });

  partes.unshift({ tipo: 'intro', tramo: 0, dur: INTRO });
  partes.push({ tipo: 'final', tramo: tramos.length - 1, dur: FINAL });
  let reloj = 0;
  for (const p of partes) { p.t0 = reloj; reloj += p.dur; if (p.tipo === 'tramo') { tramos[p.tramo].t0 = p.t0; tramos[p.tramo].t1 = reloj; } }
  const total = reloj;

  const porModo = new Map();
  tramos.forEach(t => porModo.set(t.modo, (porModo.get(t.modo) ?? 0) + t.km));
  const fechas = validos.flatMap(v => [v.fecha, v.fechaFin]).filter(Boolean).sort();
  const guion = {
    tramos, partes, total, km, sitios: [...sitios.values()].map(s => ({ ...s, t: s.alSalir ? tramos[s.tramo].t0 : tramos[s.tramo].t1 })),
    viajes: new Set(tramos.map(t => t.iViaje)).size, tFinal: total - FINAL,
    porModo: [...porModo].sort((a, b) => b[1] - a[1]), desde: fechas[0] ?? '', hasta: fechas.at(-1) ?? '',
  };
  guion.camara = rodar(guion);
  return guion;
}

function puntoEn(t, p) {
  const { xs, ys, acum } = t;
  let a = 0, b = acum.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (acum[m] <= p) a = m; else b = m; }
  const f = limitar((p - acum[a]) / (acum[b] - acum[a] || 1), 0, 1);
  return { x: xs[a] + (xs[b] - xs[a]) * f, y: ys[a] + (ys[b] - ys[a]) * f, angulo: Math.atan2(xs[b] - xs[a], ys[a] - ys[b]), indice: a };
}

function fechaEn(viaje, p) {
  if (!viaje.fecha) return null;
  const a = Date.parse(viaje.fecha), b = Math.max(a, Date.parse(viaje.fechaFin || viaje.fecha));
  return new Date(a + Math.floor((b - a) / 864e5 * p) * 864e5);
}

export function estadoEn(guion, tiempo) {
  const t = limitar(tiempo, 0, guion.total);
  const parte = guion.partes.findLast(p => p.t0 <= t);
  const q = limitar((t - parte.t0) / parte.dur, 0, 1);
  let tramo = guion.tramos[parte.tramo], p = 0, visible = 1, cabeza;
  if (parte.tipo === 'enlace') {
    const s = suave(q);
    const angulo = Math.atan2(parte.hasta[0] - parte.desde[0], parte.desde[1] - parte.hasta[1]);
    cabeza = { x: parte.desde[0] + (parte.hasta[0] - parte.desde[0]) * s, y: parte.desde[1] + (parte.hasta[1] - parte.desde[1]) * s, angulo, indice: 0 };
    visible = Math.abs(2 * q - 1);
    if (q < 0.5) { tramo = guion.tramos[parte.tramo - 1]; p = 1; }
  } else {
    if (parte.tipo === 'tramo') p = 0.6 * q + 0.4 * suave(q);
    if (parte.tipo === 'final') p = 1;
    cabeza = puntoEn(tramo, p);
  }
  const kmViaje = tramo.kmViajeAntes + tramo.km * p;
  return {
    tipo: parte.tipo, tramo, p, cabeza, visible, activo: parte.tipo === 'tramo' ? parte.tramo : -1,
    // Tramos ya terminados: se dibujan enteros.
    hechos: parte.tipo === 'final' ? guion.tramos.length : parte.tramo,
    km: tramo.kmAntes + tramo.km * p, kmViaje, fecha: fechaEn(tramo.viaje, tramo.kmTotalViaje ? kmViaje / tramo.kmTotalViaje : 0),
    final: suave((t - guion.tFinal) / 0.7),
  };
}

// La cámara se calcula entera de antemano: encuadre ideal en cada fotograma y después un suavizado.
function rodar(guion) {
  const N = Math.ceil(guion.total * FPS) + 1;
  const cx = new Float64Array(N), cy = new Float64Array(N), z = new Float64Array(N), cab = [];
  const encuadreFinal = cajaDe(guion.tramos);
  const zFinal = limitar(zoomDe(encuadreFinal, ANCHO * 0.8, ALTO * 0.5), 1.8, ZOOM_MAX - 0.3);
  for (let f = 0; f < N; f++) {
    const e = estadoEn(guion, f / FPS);
    cab.push(e);
    if (e.tipo === 'final') {
      cx[f] = (encuadreFinal[0] + encuadreFinal[2]) / 2; cy[f] = (encuadreFinal[1] + encuadreFinal[3]) / 2; z[f] = zFinal;
      continue;
    }
    let caja = e.tramo.caja;
    if (e.tipo === 'enlace') {
      const { desde: [ax, ay], hasta: [bx, by] } = guion.partes.findLast(p => p.t0 <= f / FPS);
      caja = [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)];
    }
    cx[f] = ((caja[0] + caja[2]) / 2 + e.cabeza.x) / 2;
    cy[f] = ((caja[1] + caja[3]) / 2 + e.cabeza.y) / 2;
    z[f] = limitar(zoomDe(caja, ANCHO * 0.7, ALTO * 0.46), ZOOM_MIN, ZOOM_MAX) + (e.tipo === 'intro' ? 0.6 : 0);
  }
  const sigma = limitar(guion.total / 50, 0.4, 0.8) * FPS;
  // Antes de suavizar se toma el zoom más abierto de alrededor: así la cámara ya está lejos cuando arranca un vuelo.
  const radio = Math.round(sigma * 0.9), abierto = new Float64Array(N);
  for (let f = 0; f < N; f++) {
    let m = Infinity;
    for (let k = Math.max(0, f - radio); k <= Math.min(N - 1, f + radio); k++) m = Math.min(m, z[k]);
    abierto[f] = m;
  }
  const X = difuminar(cx, sigma), Y = difuminar(cy, sigma), Z = difuminar(abierto, sigma);
  for (let f = 0; f < N; f++) {
    const S = 256 * 2 ** Z[f], c = cab[f].cabeza;
    if (cab[f].tipo !== 'final') {
      // El punto nunca se sale de la zona libre de textos.
      X[f] = limitar(X[f], c.x - ANCHO * 0.36 / S, c.x + ANCHO * 0.36 / S);
      Y[f] = limitar(Y[f], c.y - ALTO * 0.2 / S, c.y + ALTO * 0.2 / S);
    }
    // Por arriba puede asomar algo de fondo oscuro, detrás del contador; por abajo el mapa siempre llena.
    const media = ALTO / 2 / S;
    Y[f] = Math.max(media - 0.3 * ALTO / S, Math.min(Y[f], Math.max(1 - media, 0.4)));
  }
  return { X, Y, Z };
}

function difuminar(a, sigma) {
  const r = Math.ceil(sigma * 3), n = a.length, out = new Float64Array(n);
  const nucleo = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const suma = nucleo.reduce((s, v) => s + v, 0);
  for (let f = 0; f < n; f++) {
    let v = 0;
    for (let k = -r; k <= r; k++) v += nucleo[k + r] * a[limitar(f + k, 0, n - 1)];
    out[f] = v / suma;
  }
  return out;
}

export function camaraEn({ camara: { X, Y, Z } }, tiempo) {
  const f = limitar(tiempo * FPS, 0, X.length - 1), i = Math.floor(f), j = Math.min(i + 1, X.length - 1), r = f - i;
  const mez = a => a[i] + (a[j] - a[i]) * r;
  return { x: mez(X), y: mez(Y), zoom: mez(Z) };
}
