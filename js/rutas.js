// Calcula el recorrido y los km de un tramo según el transporte. Servicios gratuitos y sin clave.
import { distancia, circuloMaximo, simplificar } from './geo.js';

const OSRM = {
  coche: ['routed-car', 'driving'], moto: ['routed-car', 'driving'], bus: ['routed-car', 'driving'],
  bici: ['routed-bike', 'bike'], pie: ['routed-foot', 'foot'],
};
const ESTACION_PRINCIPAL = /estaci|central|hauptbahnhof|hbf|\bgare\b|termini|joaqu|sants|atocha|chamart|santa justa|nord\b/i;

const redondear = puntos => puntos.map(([x, y]) => [+x.toFixed(5), +y.toFixed(5)]);
const pedir = (url, ms) => fetch(url, { signal: AbortSignal.timeout(ms) });

// Los servidores son compartidos: las peticiones van de una en una y no se repiten.
// Los trenes tienen su propia cola porque su servidor es más lento.
const colas = { via: Promise.resolve(), carretera: Promise.resolve() };
const hechas = new Map();
const enCola = (cual, tarea) => (colas[cual] = colas[cual].then(tarea, tarea));

const directo = (a, b, aviso = '') => {
  const coords = circuloMaximo(a, b);
  return { km: distancia(a, b), coords: redondear(coords), aviso };
};

async function carretera(a, b, modo) {
  const [servidor, perfil] = OSRM[modo];
  const r = await pedir(`https://routing.openstreetmap.de/${servidor}/route/v1/${perfil}/${a};${b}?overview=full&geometries=geojson`, 20000);
  const d = await r.json().catch(() => null);
  if (d?.code !== 'Ok') {
    if (d?.code === 'NoRoute' || d?.code === 'NoSegment') return null;
    throw new Error('servicio');
  }
  // Si la carretera más cercana queda lejísimos del sitio, en realidad no hay ruta.
  if (d.waypoints.some(w => w.distance > 30000)) return null;
  const km = d.routes[0].distance / 1000, recta = distancia(a, b);
  const aviso = recta > 50 && km > recta * 2 ? 'La ruta da un rodeo grande o usa un ferri. Comprueba el transporte o corrige los km.' : '';
  return { km, coords: redondear(simplificar(d.routes[0].geometry.coordinates)), aviso };
}

async function estaciones([lon, lat], nombre) {
  const r = await pedir(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&limit=30&radius=12&osm_tag=railway:station`, 8000);
  const lista = (await r.json()).features ?? [];
  const ciudad = nombre.toLowerCase();
  return lista.map((f, i) => {
    const n = f.properties.name ?? '';
    return { punto: f.geometry.coordinates, nota: (ESTACION_PRINCIPAL.test(n) ? 2 : 0) + (n.toLowerCase().includes(ciudad) ? 1 : 0) - i / 30 };
  }).sort((x, y) => y.nota - x.nota).slice(0, 2).map(e => e.punto);
}

async function tren(a, b, nombreA, nombreB) {
  const [desde, hasta] = await Promise.all([estaciones(a, nombreA), estaciones(b, nombreB)]);
  for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    if (!desde[i] || !hasta[j]) continue;
    try {
      const r = await pedir(`https://brouter.de/brouter?lonlats=${desde[i]}%7C${hasta[j]}&profile=rail&alternativeidx=0&format=geojson`, 9000);
      if (!r.ok) continue;
      const f = (await r.json()).features[0];
      const via = f.geometry.coordinates.map(p => [p[0], p[1]]);
      return { km: f.properties['track-length'] / 1000, coords: redondear([a, ...simplificar(via), b]), aviso: '' };
    } catch { /* siguiente pareja de estaciones */ }
  }
  return null;
}

async function resolver(desde, hasta, modo) {
  const a = [desde.lon, desde.lat], b = [hasta.lon, hasta.lat];
  if (modo === 'avion') return directo(a, b);
  if (modo === 'barco') return directo(a, b, 'Barco en línea recta. Si quieres, corrige los km a mano.');
  if (modo === 'tren') {
    const via = await tren(a, b, desde.nombre, hasta.nombre).catch(() => null);
    if (via) return via;
    const suelo = await carretera(a, b, 'coche').catch(() => null);
    return suelo ? { ...suelo, aviso: 'No he encontrado la vía del tren: km aproximados por carretera.' }
      : directo(a, b, 'No he encontrado la vía del tren: km en línea recta.');
  }
  const ruta = await carretera(a, b, modo);
  return ruta ?? directo(a, b, 'No hay ruta por tierra entre estos sitios: km en línea recta. ¿Fue en avión o en barco?');
}

export function calcularTramo(desde, hasta, modo) {
  // Dos veces el mismo sitio (al duplicar un destino): no hay nada que recorrer.
  if (desde.lon === hasta.lon && desde.lat === hasta.lat) return Promise.resolve({ km: 0, coords: [[desde.lon, desde.lat], [hasta.lon, hasta.lat]], aviso: 'Es el mismo sitio. Muévelo con la flecha o añade otro en medio.' });
  const clave = [desde.lon, desde.lat, hasta.lon, hasta.lat, modo].join();
  // La vuelta en tren va por la misma vía que la ida.
  const ida = modo === 'tren' && hechas.get([hasta.lon, hasta.lat, desde.lon, desde.lat, modo].join());
  if (!hechas.has(clave)) {
    const tarea = () => resolver(desde, hasta, modo);
    const promesa = ida ? ida.then(r => ({ ...r, coords: r.coords.toReversed() }))
      : modo === 'avion' || modo === 'barco' ? tarea() : enCola(modo === 'tren' ? 'via' : 'carretera', tarea);
    hechas.set(clave, promesa);
    promesa.catch(() => hechas.delete(clave));
  }
  return hechas.get(clave);
}

// Cuando fallan los servicios (sin conexión, por ejemplo) el tramo sigue sirviendo para el vídeo.
export const tramoDeReserva = (desde, hasta) =>
  directo([desde.lon, desde.lat], [hasta.lon, hasta.lat], 'El servicio de rutas no responde: km en línea recta. Pulsa recalcular para reintentarlo.');
