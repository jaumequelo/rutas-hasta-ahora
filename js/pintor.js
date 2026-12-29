// Dibuja un fotograma del vídeo (coordenadas lógicas de 1080x1920) en cualquier tamaño.
import { ANCHO, ALTO, estadoEn, camaraEn, suave } from './guion.js';
import { TRANSPORTES } from './transportes.js';

const LETRA = '"Instrument Sans", system-ui, sans-serif';
const TONOS = {
  noche: { gris: 0.5, tinte: '#5f8f87', velo: '4,16,14' },
  azul: { gris: 0.55, tinte: '#587ab0', velo: '5,11,28' },
  natural: { gris: 0.1, tinte: '#b9c0b8', velo: '6,12,12' },
};
export const cifra = (n, dec = 0) =>
  n.toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: 'always' });
const formato = o => new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', ...o });
const DIA = formato({ day: 'numeric', month: 'short', year: 'numeric' }), DIA_CORTO = formato({ day: 'numeric', month: 'short' });

export function periodo(desde, hasta) {
  if (!desde) return '';
  const a = new Date(desde), b = new Date(hasta || desde);
  if (+a === +b) return DIA.format(a);
  return `${(a.getUTCFullYear() === b.getUTCFullYear() ? DIA_CORTO : DIA).format(a)} – ${DIA.format(b)}`;
}
const plural = (n, uno, varios) => `${cifra(n)} ${n === 1 ? uno : varios}`;
const trazos = Object.fromEntries(Object.entries(TRANSPORTES).map(([k, t]) => [k, new Path2D(t.icono)]));

export const cargarLetra = () => Promise.all([400, 600, 700].map(p => document.fonts.load(`${p} 80px "Instrument Sans"`, 'Ñ0ł')));

export function dibujar(ctx, guion, tiempo, { teselas, tono, titulo, nombres, icono }, escala = 1) {
  const cam = camaraEn(guion, tiempo), e = estadoEn(guion, tiempo), S = 256 * 2 ** cam.zoom, t = TONOS[tono];
  const px = x => (x - cam.x) * S + ANCHO / 2, py = y => (y - cam.y) * S + ALTO / 2;
  ctx.setTransform(escala, 0, 0, escala, 0, 0);
  ctx.globalAlpha = 1;
  teselas.dibujar(ctx, cam, ANCHO, ALTO, escala);

  ctx.globalCompositeOperation = 'saturation';
  ctx.fillStyle = `rgba(128,128,128,${t.gris})`; ctx.fillRect(0, 0, ANCHO, ALTO);
  ctx.globalCompositeOperation = 'overlay';
  ctx.fillStyle = 'rgba(24,34,34,.26)'; ctx.fillRect(0, 0, ANCHO, ALTO);
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = t.tinte; ctx.fillRect(0, 0, ANCHO, ALTO);
  ctx.globalCompositeOperation = 'source-over';
  const norte = py(0);
  if (norte > 0) { // el mapa acaba en el Ártico: se funde con el fondo en lugar de cortarse
    const orilla = ctx.createLinearGradient(0, norte, 0, norte + 260);
    orilla.addColorStop(0, `rgb(${t.velo})`); orilla.addColorStop(1, `rgba(${t.velo},0)`);
    ctx.fillStyle = `rgb(${t.velo})`; ctx.fillRect(0, 0, ANCHO, norte + 1);
    ctx.fillStyle = orilla; ctx.fillRect(0, norte, ANCHO, 260);
  }
  const velo = ctx.createLinearGradient(0, 0, 0, ALTO);
  for (const [p, a] of [[0, 0.72], [0.24, 0.42], [0.4, 0.06], [0.66, 0.06], [0.82, 0.5], [1, 0.8]]) velo.addColorStop(p, `rgba(${t.velo},${a})`);
  ctx.fillStyle = velo; ctx.fillRect(0, 0, ANCHO, ALTO);

  pintarRutas(ctx, guion, e, px, py);
  if (nombres) pintarSitios(ctx, guion, tiempo, px, py);
  pintarCabeza(ctx, e, tiempo, px, py, icono);
  pintarTextos(ctx, guion, e, titulo);
  ctx.font = `400 19px ${LETRA}`; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.6)';
  ctx.fillText(teselas.mapa.credito, ANCHO / 2, 1648);
}

function trazar(camino, t, hasta, cabeza, px, py) {
  let ux = px(t.xs[0]), uy = py(t.ys[0]);
  camino.moveTo(ux, uy);
  const fin = cabeza ? cabeza.indice : hasta;
  for (let i = 1; i <= fin; i++) {
    const x = px(t.xs[i]), y = py(t.ys[i]);
    if (i < fin && (x - ux) ** 2 + (y - uy) ** 2 < 2.5) continue;
    camino.lineTo(x, y); ux = x; uy = y;
  }
  if (cabeza) camino.lineTo(px(cabeza.x), py(cabeza.y));
}

function pintarRutas(ctx, guion, e, px, py) {
  ctx.lineCap = ctx.lineJoin = 'round';
  // Todas las líneas de un color van en un solo trazo: repetir un camino no lo quema.
  const porColor = new Map();
  for (let i = 0; i < e.hechos; i++) {
    const t = guion.tramos[i];
    if (!porColor.has(t.color)) porColor.set(t.color, new Path2D());
    trazar(porColor.get(t.color), t, t.xs.length - 1, null, px, py);
  }
  const trazo = (camino, color, grosor, alfa) => { ctx.strokeStyle = color; ctx.lineWidth = grosor; ctx.globalAlpha = alfa; ctx.stroke(camino); };
  for (const [color, camino] of porColor) {
    trazo(camino, color, 24, 0.09 + 0.05 * e.final); trazo(camino, color, 12, 0.22 + 0.08 * e.final); trazo(camino, color, 4.5, 0.95);
  }
  if (e.activo >= 0) {
    const camino = new Path2D(), { color } = e.tramo;
    trazar(camino, e.tramo, 0, e.cabeza, px, py);
    trazo(camino, color, 34, 0.12); trazo(camino, color, 16, 0.32); trazo(camino, color, 6.5, 1); trazo(camino, '#fff', 2, 0.75);
  }
  ctx.globalAlpha = 1;
}

function pintarSitios(ctx, guion, tiempo, px, py) {
  ctx.textAlign = 'center';
  ctx.letterSpacing = '2.5px';
  const cajas = [];
  const visibles = guion.sitios.filter(s => tiempo >= s.t - 0.1).sort((a, b) => b.t - a.t);
  for (const s of visibles) {
    const x = px(s.x), y = py(s.y);
    if (x < -200 || x > ANCHO + 200 || y < 420 || y > 1470) continue;
    const reciente = 1 - suave((tiempo - s.t - 0.6) / 1.2);
    let alfa = suave((tiempo - s.t + 0.1) / 0.3) * (0.72 + 0.28 * reciente);
    ctx.globalAlpha = alfa; ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
    const texto = s.nombre.toUpperCase();
    ctx.font = `600 25px ${LETRA}`;
    const w = ctx.measureText(texto).width / 2 + 8, caja = [x - w, y + 14, x + w, y + 48];
    // Un nombre se desvanece según lo tapa otro más reciente, sin apagarse de golpe.
    for (const c of cajas) {
      const h = Math.min(caja[2], c[2]) - Math.max(caja[0], c[0]), v = Math.min(caja[3], c[3]) - Math.max(caja[1], c[1]);
      if (h > 0 && v > 0) alfa *= 1 - Math.min(1, Math.min(h / 20, v / 12));
    }
    if (alfa < 0.02) continue;
    cajas.push(caja);
    ctx.globalAlpha = alfa;
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(3,12,11,.6)'; ctx.strokeText(texto, x, y + 42); ctx.fillText(texto, x, y + 42);
  }
  ctx.letterSpacing = '0px'; ctx.globalAlpha = 1;
}

function pintarCabeza(ctx, e, tiempo, px, py, icono) {
  const x = px(e.cabeza.x), y = py(e.cabeza.y), alfa = e.visible * (1 - e.final * 0.35), { color, modo } = e.tramo;
  const r = 78 + 10 * Math.sin(tiempo * 5);
  const halo = ctx.createRadialGradient(x, y, 0, x, y, r);
  halo.addColorStop(0, color + 'ff'); halo.addColorStop(0.25, color + '99'); halo.addColorStop(1, color + '00');
  ctx.globalAlpha = alfa; ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff';
  const conIcono = icono ? 1 - e.final : 0, vuelo = modo === 'avion' && e.tipo === 'tramo';
  if (vuelo && conIcono) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(e.cabeza.angulo); ctx.scale(3.3, 3.3); ctx.translate(-11.5, -12);
    ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(3,12,11,.75)'; ctx.stroke(trazos.avion); ctx.fill(trazos.avion); ctx.restore();
  } else {
    ctx.beginPath(); ctx.arc(x, y, 12, 0, 7); ctx.fill();
    if (conIcono) {
      const Y = y - 72;
      ctx.globalAlpha = alfa * conIcono;
      ctx.beginPath(); ctx.arc(x, Y, 35, 0, 7); ctx.fillStyle = 'rgba(4,16,14,.82)'; ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = color; ctx.stroke();
      pintarIcono(ctx, modo, x, Y, 40, '#fff');
    }
  }
  ctx.globalAlpha = 1;
}

function pintarIcono(ctx, modo, x, y, lado, color) {
  ctx.save(); ctx.translate(x - lado / 2, y - lado / 2); ctx.scale(lado / 24, lado / 24); ctx.fillStyle = color; ctx.fill(trazos[modo]); ctx.restore();
}

// Cifras de ancho fijo: el contador no baila mientras corre.
function contador(ctx, texto, x, y) {
  const fijo = ctx.measureText('0').width;
  const anchos = [...texto].map(c => (/\d/.test(c) ? fijo : ctx.measureText(c).width));
  let X = x - anchos.reduce((a, b) => a + b, 0) / 2;
  ctx.textAlign = 'center';
  [...texto].forEach((c, i) => { ctx.fillText(c, X + anchos[i] / 2, y); X += anchos[i]; });
}

function ajustado(ctx, texto, x, y, peso, cuerpo, max = 900) {
  ctx.font = `${peso} ${cuerpo}px ${LETRA}`;
  const w = ctx.measureText(texto).width;
  if (w > max) ctx.font = `${peso} ${cuerpo * max / w}px ${LETRA}`;
  ctx.fillText(texto, x, y);
}

function pintarTextos(ctx, guion, e, titulo) {
  const C = ANCHO / 2;
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 18;
  ctx.font = `700 142px ${LETRA}`;
  contador(ctx, `${cifra(e.km)} km`, C, 318);

  const curso = 1 - e.final;
  if (curso > 0.01) {
    ctx.globalAlpha = curso;
    if (e.fecha) ajustado(ctx, DIA.format(e.fecha), C, 392, 700, 50);
    ajustado(ctx, titulo, C, e.fecha ? 446 : 390, 400, 34);
    ctx.globalAlpha = curso * e.visible;
    ajustado(ctx, e.tramo.viaje.nombre, C, 1498, 600, 36);
    ctx.font = `700 70px ${LETRA}`;
    contador(ctx, `+${cifra(e.kmViaje, e.tramo.kmTotalViaje < 1000 ? 1 : 0)} km`, C, 1576);
  }
  if (e.final > 0.01) {
    ctx.globalAlpha = e.final;
    ajustado(ctx, `${plural(guion.viajes, 'viaje', 'viajes')} · ${plural(guion.sitios.length, 'lugar', 'lugares')}`, C, 392, 700, 50);
    const p = periodo(guion.desde, guion.hasta);
    ajustado(ctx, titulo, C, 446, 400, 34);
    if (p) ajustado(ctx, p, C, 492, 400, 30);
    pintarDesglose(ctx, guion.porModo.slice(0, 6));
  }
  ctx.globalAlpha = 1; ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
}

function pintarDesglose(ctx, modos) {
  const filas = modos.length > 3 ? [modos.slice(0, Math.ceil(modos.length / 2)), modos.slice(Math.ceil(modos.length / 2))] : [modos];
  ctx.font = `600 40px ${LETRA}`;
  filas.forEach((fila, f) => {
    const y = filas.length === 1 ? 1560 : 1505 + f * 72;
    const piezas = fila.map(([modo, km]) => ({ modo, texto: `${cifra(km)} km` })).map(p => ({ ...p, w: 54 + ctx.measureText(p.texto).width }));
    let x = ANCHO / 2 - (piezas.reduce((s, p) => s + p.w, 0) + 52 * (piezas.length - 1)) / 2;
    ctx.textAlign = 'left';
    for (const p of piezas) { pintarIcono(ctx, p.modo, x + 21, y - 14, 42, '#fff'); ctx.fillText(p.texto, x + 54, y); x += p.w + 52; }
  });
}
