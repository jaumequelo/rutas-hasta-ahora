// Dibuja un fotograma del vídeo en cualquier tamaño, con las medidas del formato elegido (guion.ancho x guion.alto).
import { TAMANOS, estadoEn, camaraEn, suave } from './guion.js';
import { TRANSPORTES } from './transportes.js';

const LETRA = '"Instrument Sans", system-ui, sans-serif';
const TONOS = {
  noche: { gris: 0.5, tinte: '#5f8f87', velo: '4,16,14' },
  azul: { gris: 0.55, tinte: '#587ab0', velo: '5,11,28' },
  ocaso: { gris: 0.6, tinte: '#a8707c', velo: '24,8,20' },
  sepia: { gris: 0.85, tinte: '#a48a68', velo: '20,13,6' },
  gris: { gris: 1, tinte: '#8c8c8c', velo: '9,9,9' },
  natural: { gris: 0.1, tinte: '#b9c0b8', velo: '6,12,12' },
};
// tinte: cuánto oscurece el tono. tapar: capa oscura añadida. velo: fuerza del degradado que hay detrás de los textos.
const LUCES = { normal: { tinte: 1, tapar: 0, velo: 1 }, oscuro: { tinte: 1, tapar: 0.42, velo: 1 }, claro: { tinte: 0.45, tapar: 0, velo: 0.75 } };
const GROSORES = { fina: 0.6, normal: 1, gruesa: 1.7 };
const UNIDADES = { km: 1, mi: 0.621371 };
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

export function dibujar(ctx, guion, tiempo, opciones, escala = 1) {
  const { teselas, tono, nombres, icono } = opciones, { ancho: ANCHO, alto: ALTO } = guion, luz = LUCES[opciones.luz];
  const { letra } = guion, trazo = { neon: opciones.linea === 'neon', g: GROSORES[opciones.grosor] };
  const cam = camaraEn(guion, tiempo), e = estadoEn(guion, tiempo), S = 256 * 2 ** cam.zoom, t = TONOS[tono];
  const px = x => (x - cam.x) * S + ANCHO / 2, py = y => (y - cam.y) * S + ALTO / 2;
  ctx.setTransform(escala, 0, 0, escala, 0, 0);
  ctx.globalAlpha = 1;
  teselas.dibujar(ctx, cam, ANCHO, ALTO, escala);

  ctx.globalCompositeOperation = 'saturation';
  ctx.fillStyle = `rgba(128,128,128,${t.gris})`; ctx.fillRect(0, 0, ANCHO, ALTO);
  ctx.globalCompositeOperation = 'overlay';
  ctx.fillStyle = `rgba(24,34,34,${0.26 * luz.tinte})`; ctx.fillRect(0, 0, ANCHO, ALTO);
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = luz.tinte; ctx.fillStyle = t.tinte; ctx.fillRect(0, 0, ANCHO, ALTO); ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  if (luz.tapar) { ctx.fillStyle = `rgba(${t.velo},${luz.tapar})`; ctx.fillRect(0, 0, ANCHO, ALTO); }
  const norte = py(0);
  if (norte > 0) { // el mapa acaba en el Ártico: se funde con el fondo en lugar de cortarse
    const orilla = ctx.createLinearGradient(0, norte, 0, norte + 260);
    orilla.addColorStop(0, `rgb(${t.velo})`); orilla.addColorStop(1, `rgba(${t.velo},0)`);
    ctx.fillStyle = `rgb(${t.velo})`; ctx.fillRect(0, 0, ANCHO, norte + 1);
    ctx.fillStyle = orilla; ctx.fillRect(0, norte, ANCHO, 260);
  }
  const velo = ctx.createLinearGradient(0, 0, 0, ALTO);
  for (const [p, a] of [[0, 0.72], [0.24, 0.42], [0.4, 0.06], [0.66, 0.06], [0.82, 0.5], [1, 0.8]]) velo.addColorStop(p, `rgba(${t.velo},${a * luz.velo})`);
  ctx.fillStyle = velo; ctx.fillRect(0, 0, ANCHO, ALTO);

  pintarRutas(ctx, guion, e, px, py, trazo);
  if (nombres) pintarSitios(ctx, guion, tiempo, px, py, TAMANOS[opciones.tamano]);
  pintarCabeza(ctx, e, tiempo, px, py, icono, trazo);
  pintarTextos(ctx, guion, e, opciones, letra);
  ctx.font = `400 19px ${LETRA}`; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.6)';
  ctx.fillText(teselas.mapa.credito, ANCHO / 2, guion.credito);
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

function pintarRutas(ctx, guion, e, px, py, { neon, g }) {
  ctx.lineCap = ctx.lineJoin = 'round';
  // Todas las líneas de un color van en un solo trazo: repetir un camino no lo quema.
  const porColor = new Map();
  for (let i = 0; i < e.hechos; i++) {
    const t = guion.tramos[i];
    if (!porColor.has(t.color)) porColor.set(t.color, new Path2D());
    trazar(porColor.get(t.color), t, t.xs.length - 1, null, px, py);
  }
  const trazo = (camino, color, grosor, alfa) => { ctx.strokeStyle = color; ctx.lineWidth = grosor * g; ctx.globalAlpha = alfa; ctx.stroke(camino); };
  for (const [color, camino] of porColor) {
    if (neon) { trazo(camino, color, 24, 0.09 + 0.05 * e.final); trazo(camino, color, 12, 0.22 + 0.08 * e.final); trazo(camino, color, 4.5, 0.95); } else trazo(camino, color, 7, 1);
  }
  if (e.activo >= 0) {
    const camino = new Path2D(), { color } = e.tramo;
    trazar(camino, e.tramo, 0, e.cabeza, px, py);
    if (neon) { trazo(camino, color, 34, 0.12); trazo(camino, color, 16, 0.32); trazo(camino, color, 6.5, 1); trazo(camino, '#fff', 2, 0.75); } else trazo(camino, color, 9, 1);
  }
  ctx.globalAlpha = 1;
}

function pintarSitios(ctx, guion, tiempo, px, py, tamano) {
  const { letra } = guion, cuerpo = 25 * tamano; // en los formatos bajos los nombres no encogen: tienen que leerse en el móvil
  ctx.textAlign = 'center';
  ctx.letterSpacing = '2.5px';
  const cajas = [];
  const visibles = guion.sitios.filter(s => tiempo >= s.t - 0.1).sort((a, b) => b.t - a.t);
  for (const s of visibles) {
    const x = px(s.x), y = py(s.y);
    if (x < -200 || x > guion.ancho + 200 || y < guion.arriba + 102 * letra || y > guion.abajo - 106 * letra) continue;
    const reciente = 1 - suave((tiempo - s.t - 0.6) / 1.2);
    let alfa = suave((tiempo - s.t + 0.1) / 0.3) * (0.72 + 0.28 * reciente);
    ctx.globalAlpha = alfa; ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
    const texto = s.nombre.toUpperCase();
    ctx.font = `600 ${cuerpo}px ${LETRA}`;
    const w = ctx.measureText(texto).width / 2 + 8, caja = [x - w, y + 14, x + w, y + 23 + cuerpo];
    // Un nombre se desvanece según lo tapa otro más reciente, sin apagarse de golpe.
    for (const c of cajas) {
      const h = Math.min(caja[2], c[2]) - Math.max(caja[0], c[0]), v = Math.min(caja[3], c[3]) - Math.max(caja[1], c[1]);
      if (h > 0 && v > 0) alfa *= 1 - Math.min(1, Math.min(h / 20, v / 12));
    }
    if (alfa < 0.02) continue;
    cajas.push(caja);
    ctx.globalAlpha = alfa;
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(3,12,11,.6)'; ctx.strokeText(texto, x, y + 17 + cuerpo); ctx.fillText(texto, x, y + 17 + cuerpo);
  }
  ctx.letterSpacing = '0px'; ctx.globalAlpha = 1;
}

function pintarCabeza(ctx, e, tiempo, px, py, icono, { neon }) {
  const x = px(e.cabeza.x), y = py(e.cabeza.y), alfa = e.visible * (1 - e.final * 0.35), { color, modo } = e.tramo;
  const r = neon ? 78 + 10 * Math.sin(tiempo * 5) : 21;
  ctx.globalAlpha = alfa; ctx.fillStyle = color;
  if (neon) {
    const halo = ctx.createRadialGradient(x, y, 0, x, y, r);
    halo.addColorStop(0, color + 'ff'); halo.addColorStop(0.25, color + '99'); halo.addColorStop(1, color + '00');
    ctx.fillStyle = halo;
  }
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

function ajustado(ctx, texto, x, y, peso, cuerpo, max) {
  ctx.font = `${peso} ${cuerpo}px ${LETRA}`;
  const w = ctx.measureText(texto).width;
  if (w > max) ctx.font = `${peso} ${cuerpo * max / w}px ${LETRA}`;
  ctx.fillText(texto, x, y);
}

function pintarTextos(ctx, guion, e, { titulo, unidad, contador: conContador, fechas, nombreViaje, kmViaje }, k) {
  const C = guion.ancho / 2, max = guion.ancho * 0.84, B = guion.abajo, u = UNIDADES[unidad];
  const medida = (km, dec) => `${cifra(km * u, dec)} ${unidad}`;
  const linea = (texto, y, peso, cuerpo) => ajustado(ctx, texto, C, y, peso, cuerpo * k, max);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 18;
  let y = guion.arriba;
  if (conContador) {
    // El cuerpo se decide con la cifra final: así no cambia de tamaño mientras corre.
    ctx.font = `700 ${142 * k}px ${LETRA}`;
    ctx.font = `700 ${142 * k * Math.min(1, guion.ancho * 0.9 / ctx.measureText(medida(guion.km)).width)}px ${LETRA}`;
    contador(ctx, medida(e.km), C, y);
    y += 74 * k;
  } else y -= 50 * k;

  const curso = 1 - e.final;
  if (curso > 0.01) {
    ctx.globalAlpha = curso;
    const conFecha = fechas && e.fecha;
    if (conFecha) linea(DIA.format(e.fecha), y, 700, 50);
    linea(titulo, conFecha ? y + 54 * k : y, 400, 34);
    ctx.globalAlpha = curso * e.visible;
    if (nombreViaje) linea(e.tramo.viaje.nombre, kmViaje ? B - 78 * k : B, 600, 36);
    if (kmViaje) {
      ctx.font = `700 ${70 * k}px ${LETRA}`;
      contador(ctx, `+${medida(e.kmViaje, e.tramo.kmTotalViaje * u < 1000 ? 1 : 0)}`, C, B);
    }
  }
  if (e.final > 0.01) {
    ctx.globalAlpha = e.final;
    linea(`${plural(guion.viajes, 'viaje', 'viajes')} · ${plural(guion.sitios.length, 'lugar', 'lugares')}`, y, 700, 50);
    if (titulo) linea(titulo, y += 54 * k, 400, 34);
    const p = fechas && periodo(guion.desde, guion.hasta);
    if (p) linea(p, y + 46 * k, 400, 30);
    pintarDesglose(ctx, guion.porModo.slice(0, 6).map(([modo, km]) => ({ modo, texto: medida(km) })), C, B, k, max);
  }
  ctx.globalAlpha = 1; ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
}

function pintarDesglose(ctx, modos, C, B, k, max) {
  const mitad = Math.ceil(modos.length / 2), filas = modos.length > 3 ? [modos.slice(0, mitad), modos.slice(mitad)] : [modos];
  filas.forEach((fila, f) => {
    const y = filas.length === 1 ? B - 16 * k : B - (71 - f * 72) * k;
    const anchoCon = c => { ctx.font = `600 ${40 * c}px ${LETRA}`; return fila.reduce((s, p) => s + 54 * c + ctx.measureText(p.texto).width, 52 * c * (fila.length - 1)); };
    const c = k * Math.min(1, max / anchoCon(k));
    let x = C - anchoCon(c) / 2;
    ctx.textAlign = 'left';
    for (const p of fila) { pintarIcono(ctx, p.modo, x + 21 * c, y - 14 * c, 42 * c, '#fff'); ctx.fillText(p.texto, x + 54 * c, y); x += 106 * c + ctx.measureText(p.texto).width; }
  });
}
