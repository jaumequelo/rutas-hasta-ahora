import test from 'node:test';
import assert from 'node:assert/strict';
import { distancia, circuloMaximo, longitud, simplificar } from '../js/geo.js';
import { construirGuion, estadoEn, camaraEn, FORMATOS } from '../js/guion.js';
import { normalizar, ordenar, kmDe, nuevoViaje, copiarViaje, ajustesIniciales, LISTAS } from '../js/datos.js';
import { crearMp4 } from '../js/mp4.js';

const MADRID = [-3.7038, 40.4168], TOKIO = [139.6917, 35.6895], LA = [-118.2437, 34.0522], NZ = [174.7633, -36.8485];
const parada = (nombre, punto, desde, modo = 'avion') => ({
  nombre, lon: punto[0], lat: punto[1], modo, km: desde ? distancia(desde, punto) : null, coords: desde ? circuloMaximo(desde, punto) : null,
});
const viaje = (...puntos) => ({ nombre: 'V', fecha: '2026-01-01', fechaFin: '2026-01-11', color: '#ffd92e', paradas: puntos.map((p, i) => parada(`S${i}`, p, puntos[i - 1])) });

test('distancias conocidas', () => {
  assert.ok(Math.abs(distancia(MADRID, TOKIO) - 10770) < 30);
  assert.equal(distancia(MADRID, MADRID), 0);
  assert.ok(Math.abs(longitud(circuloMaximo(MADRID, TOKIO)) - distancia(MADRID, TOKIO)) < 1);
});

test('simplificar conserva los extremos y las curvas', () => {
  const recta = Array.from({ length: 500 }, (_, i) => [i / 100, 0]);
  assert.equal(simplificar(recta).length, 2);
  assert.deepEqual(simplificar([[0, 0], [1, 1], [2, 0]]), [[0, 0], [1, 1], [2, 0]]);
});

test('el contador empieza en 0, no baja nunca y acaba en el total', () => {
  const g = construirGuion([viaje(MADRID, TOKIO, MADRID), viaje(NZ, LA)], { duracion: 30 });
  assert.ok(g.total <= 30.001);
  let previo = -1;
  for (let t = 0; t <= g.total; t += 0.05) { const { km } = estadoEn(g, t); assert.ok(km >= previo - 1e-6); previo = km; }
  assert.equal(estadoEn(g, 0).km, 0);
  assert.ok(Math.abs(estadoEn(g, g.total).km - g.km) < 1e-6);
});

test('el punto siempre está dentro del encuadre, también al cruzar el Pacífico', () => {
  const muchos = Array.from({ length: 40 }, (_, i) => viaje(MADRID, [i * 4 - 80, 30 - i]));
  for (const viajes of [[viaje(MADRID, TOKIO, LA, MADRID)], [viaje(MADRID, NZ, LA)], muchos]) for (const duracion of [15, 60]) for (const formato of Object.keys(FORMATOS)) for (const camara of LISTAS.camara.map(c => c[0])) {
    const g = construirGuion(viajes, { duracion, formato, camara }), { ancho: ANCHO, alto: ALTO } = g;
    for (let t = 0; t < g.tFinal; t += 1 / 30) {
      const c = camaraEn(g, t), { cabeza } = estadoEn(g, t), S = 256 * 2 ** c.zoom;
      assert.ok(Math.abs(cabeza.x - c.x) * S < ANCHO / 2, `x en ${t}, ${formato}, ${camara}`);
      assert.ok(Math.abs(cabeza.y - c.y) * S < ALTO / 2, `y en ${t}, ${formato}, ${camara}`);
      assert.ok(Number.isFinite(c.zoom));
    }
  }
});

test('la línea no salta de lado a lado del mapa al cruzar la línea de cambio de fecha', () => {
  const g = construirGuion([viaje(TOKIO, LA)]);
  const { xs } = g.tramos[0];
  for (let i = 1; i < xs.length; i++) assert.ok(Math.abs(xs[i] - xs[i - 1]) < 0.1);
});

test('la fecha avanza con el viaje', () => {
  const g = construirGuion([viaje(MADRID, TOKIO)]);
  assert.equal(estadoEn(g, 0).fecha.toISOString().slice(0, 10), '2026-01-01');
  assert.equal(estadoEn(g, g.total).fecha.toISOString().slice(0, 10), '2026-01-11');
});

test('sin tramos no hay vídeo', () => {
  assert.equal(construirGuion([]), null);
  assert.equal(construirGuion([viaje(MADRID)]), null);
});

test('una copia dañada no rompe la app', () => {
  assert.deepEqual(normalizar(null).viajes, []);
  const d = normalizar({ viajes: [{ nombre: 5, fecha: 'ayer', color: 'x', paradas: [{ lon: 999, lat: 0 }, { lon: 1, lat: 2, modo: 'constructor', km: 9, coords: 'no' }, null] }, null], ajustes: { duracion: 1e9, tono: 'x' } });
  assert.equal(d.viajes[0].paradas.length, 1);
  assert.equal(d.viajes[0].paradas[0].modo, 'coche');
  assert.equal(d.ajustes.duracion, 30);
  assert.equal(kmDe(d.viajes[0]), 0);
});

test('un viaje nuevo usa un color libre', () => {
  const viajes = [nuevoViaje([])];
  viajes.push(nuevoViaje(viajes), nuevoViaje([]));
  viajes.shift();
  assert.ok(!viajes.some(v => v.color === nuevoViaje(viajes).color));
});

test('los viajes sin fecha van al final', () => {
  assert.deepEqual(ordenar([{ fecha: '' }, { fecha: '2026-05-01' }, { fecha: '2025-01-01' }]).map(v => v.fecha), ['2025-01-01', '2026-05-01', '']);
});

test('los viajes se ordenan por cada criterio y los empates no se mueven', () => {
  const v = (nombre, fecha, km) => ({ nombre, fecha, paradas: [{}, { km }] });
  const viajes = [v('Ámsterdam', '2026-03-01', 50), v('zamora', '', 10), v('Berlín', '2025-01-01', 900), v('', '2026-03-01', 50)];
  const orden = c => ordenar(viajes, c).map(x => x.nombre).join();
  assert.equal(orden('fecha'), 'Berlín,Ámsterdam,,zamora');
  assert.equal(orden('fecha-desc'), 'Ámsterdam,,Berlín,zamora');
  assert.equal(orden('km'), 'zamora,Ámsterdam,,Berlín');
  assert.equal(orden('km-desc'), 'Berlín,Ámsterdam,,zamora');
  assert.equal(orden('nombre'), 'Ámsterdam,Berlín,zamora,');
  assert.equal(orden('manual'), 'Ámsterdam,zamora,Berlín,');
});

test('la copia de un viaje es independiente del original', () => {
  const original = viaje(MADRID, TOKIO), copia = copiarViaje(original, [original]);
  assert.equal(copia.nombre, 'V (copia)');
  assert.notEqual(copia.color, original.color);
  copia.paradas[1].km = 1;
  assert.ok(original.paradas[1].km > 10000);
  assert.equal(copia.paradas.length, 2);
});

test('un destino repetido no gasta tiempo ni rompe el vídeo', () => {
  const v = viaje(MADRID, MADRID, TOKIO);
  assert.equal(v.paradas[1].km, 0);
  assert.equal(construirGuion([v]).tramos.length, 1);
  assert.equal(construirGuion([viaje(MADRID, MADRID)]), null);
});

test('sin resumen el vídeo acaba con el contador completo', () => {
  const g = construirGuion([viaje(MADRID, TOKIO, LA, MADRID)], { duracion: 15, resumen: 0 });
  assert.equal(g.total, 15);
  const e = estadoEn(g, g.total);
  assert.ok(Math.abs(e.km - g.km) < 1e-6);
  assert.equal(e.final, 0);
});

test('los viajes desmarcados no salen en el vídeo', () => {
  const a = viaje(MADRID, TOKIO), b = { ...viaje(TOKIO, LA), fuera: true };
  assert.equal(construirGuion([a, b]).viajes, 1);
  assert.equal(construirGuion([b]), null);
});

test('los ajustes guardados se respetan y los desconocidos vuelven al inicial', () => {
  const buenos = Object.fromEntries(Object.entries(LISTAS).map(([k, l]) => [k, l.at(-1)[0]]));
  assert.deepEqual(normalizar({ ajustes: { ...buenos, colorUnico: '#123abc', contador: false } }).ajustes, { ...ajustesIniciales(), ...buenos, colorUnico: '#123abc', contador: false });
  const malos = Object.fromEntries(Object.keys(ajustesIniciales()).map(k => [k, { x: 1 }]));
  assert.deepEqual(normalizar({ ajustes: { ...malos, titulo: 'T' } }).ajustes, { ...ajustesIniciales(), titulo: 'T' });
});

test('el índice del MP4 apunta a los datos de cada bloque', async () => {
  const muestras = Array.from({ length: 65 }, (_, i) => ({ datos: new Uint8Array(10 + i).fill(i + 1), us: Math.round(i * 1e6 / 30), clave: i % 60 === 0 }));
  const b = Buffer.from(await crearMp4({ muestras, avcC: new Uint8Array([1, 100, 0, 40]), ancho: 1080, alto: 1920, fps: 30 }).arrayBuffer());
  let i = 0; const cajas = [];
  while (i < b.length) { cajas.push(b.toString('latin1', i + 4, i + 8)); i += b.readUInt32BE(i); }
  assert.deepEqual(cajas, ['ftyp', 'moov', 'mdat']);
  assert.equal(i, b.length);
  const s = b.indexOf('stco');
  assert.equal(b.readUInt32BE(s + 8), 3);
  assert.deepEqual([0, 1, 2].map(k => b[b.readUInt32BE(s + 12 + k * 4)]), [1, 31, 61]);
});
