// Viajes y ajustes. Se guardan solo en este navegador.
import { COLORES, TRANSPORTES } from './transportes.js';
import { FORMATOS } from './guion.js';
import { MAPAS } from './mapa.js';

const CLAVE = 'rutas-hasta-ahora';

// Ajustes que se eligen de una lista: [valor, texto]. Los demás son texto, color o casilla.
export const LISTAS = {
  orden: [['fecha', 'Fecha: del más antiguo al más reciente'], ['fecha-desc', 'Fecha: del más reciente al más antiguo'], ['km-desc', 'Kilómetros: de más a menos'],
    ['km', 'Kilómetros: de menos a más'], ['nombre', 'Nombre: de la A a la Z'], ['manual', 'A mi manera, con las flechas']],
  formato: Object.entries(FORMATOS).map(([k, f]) => [k, f.nombre]),
  duracion: [15, 20, 30, 45, 60, 90].map(s => [s, `${s} segundos`]),
  resumen: [[4.5, 'Normal (4,5 s)'], [3, 'Corto (3 s)'], [7, 'Largo (7 s)'], [0, 'Sin resumen']],
  camara: [['sigue', 'Sigue el viaje'], ['cerca', 'Muy cerca'], ['lejos', 'Más lejos'], ['fija', 'Fija']],
  mapa: Object.entries(MAPAS).map(([k, m]) => [k, m.nombre]),
  tono: [['noche', 'Verde noche'], ['azul', 'Azul noche'], ['ocaso', 'Atardecer'], ['sepia', 'Sepia'], ['gris', 'Blanco y negro'], ['natural', 'Natural']],
  luz: [['normal', 'Normal'], ['oscuro', 'Más oscuro'], ['claro', 'Más claro']],
  colorPor: [['viaje', 'Por viaje'], ['transporte', 'Por transporte'], ['unico', 'Uno solo']],
  linea: [['neon', 'Neón'], ['lisa', 'Lisa']],
  grosor: [['fina', 'Fina'], ['normal', 'Normal'], ['gruesa', 'Gruesa']],
  tamano: [['normal', 'Normal'], ['pequeno', 'Pequeño'], ['grande', 'Grande']],
  unidad: [['km', 'Kilómetros'], ['mi', 'Millas']],
  calidad: [['normal', 'Normal'], ['alta', 'Alta'], ['ligera', 'Ligera']],
  fps: [[30, '30 fps'], [60, '60 fps (más fluido)']],
};
const id = () => Math.random().toString(36).slice(2, 10);
const texto = (v, max = 80) => (typeof v === 'string' ? v.slice(0, max) : '');
const fecha = v => (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : '');
const numero = (v, min, max) => (Number.isFinite(v) && v >= min && v <= max ? v : null);

export const ajustesIniciales = () => ({
  titulo: `Mis viajes ${new Date().getFullYear()}`, orden: 'fecha',
  formato: 'vertical', duracion: 30, resumen: 4.5, camara: 'sigue',
  mapa: 'esri', tono: 'noche', luz: 'normal',
  colorPor: 'viaje', colorUnico: '#ffd92e', linea: 'neon', grosor: 'normal', icono: true,
  tamano: 'normal', unidad: 'km', contador: true, fechas: true, nombreViaje: true, kmViaje: true, nombres: true,
  calidad: 'normal', fps: 30,
});

export function nuevaParada({ nombre, lon, lat }, modo = 'coche') {
  return { id: id(), nombre, lon, lat, modo, km: null, coords: null, aviso: '', aMano: false };
}
export function nuevoViaje(viajes) {
  const libre = COLORES.find(c => !viajes.some(v => v.color === c)) ?? COLORES[viajes.length % COLORES.length];
  return { id: id(), nombre: '', fecha: '', fechaFin: '', color: libre, fuera: false, paradas: [] };
}
export const copiarParada = p => ({ ...p, id: id() });
export function copiarViaje(viaje, viajes) {
  return { ...nuevoViaje(viajes), nombre: texto(`${viaje.nombre || 'Viaje'} (copia)`), fecha: viaje.fecha, fechaFin: viaje.fechaFin, paradas: viaje.paradas.map(copiarParada) };
}

// Acepta solo datos con la forma esperada: sirve para lo guardado y para copias abiertas desde un archivo.
export function normalizar(d) {
  const viajes = (Array.isArray(d?.viajes) ? d.viajes : []).map((v, n) => ({
    id: id(), nombre: texto(v?.nombre), fecha: fecha(v?.fecha), fechaFin: fecha(v?.fechaFin),
    color: COLORES.includes(v?.color) ? v.color : COLORES[n % COLORES.length], fuera: v?.fuera === true,
    paradas: (Array.isArray(v?.paradas) ? v.paradas : [])
      .filter(p => numero(p?.lon, -180, 180) !== null && numero(p?.lat, -90, 90) !== null)
      .map(p => {
        const coords = Array.isArray(p.coords) && p.coords.length > 1
          && p.coords.every(c => numero(c?.[0], -180, 180) !== null && numero(c?.[1], -90, 90) !== null) ? p.coords : null;
        return {
          id: id(), nombre: texto(p.nombre) || 'Sitio', lon: p.lon, lat: p.lat,
          modo: Object.hasOwn(TRANSPORTES, p.modo) ? p.modo : 'coche',
          km: coords ? numero(p.km, 0, 100000) : null, coords, aviso: texto(p.aviso, 200), aMano: p.aMano === true,
        };
      }),
  }));
  const base = ajustesIniciales(), a = { ...base, ...(d?.ajustes ?? {}) };
  const ajustes = Object.fromEntries(Object.entries(base).map(([k, inicial]) => {
    const v = a[k];
    if (LISTAS[k]) return [k, LISTAS[k].some(([valor]) => valor === v) ? v : inicial];
    if (typeof inicial === 'boolean') return [k, v !== false];
    if (k === 'colorUnico') return [k, /^#[0-9a-f]{6}$/i.test(v) ? v : inicial];
    return [k, texto(v, 60)];
  }));
  return { viajes, ajustes };
}

export function cargar() {
  try { return normalizar(JSON.parse(localStorage.getItem(CLAVE))); } catch { return normalizar(null); }
}
export function guardar(estado) {
  try { localStorage.setItem(CLAVE, JSON.stringify(estado)); return true; } catch { return false; }
}

export const kmDe = viaje => viaje.paradas.slice(1).reduce((s, p) => s + (p.km ?? 0), 0);

// Los viajes sin fecha o sin nombre van al final. Los empates se quedan como estaban.
const vacios = (a, b, comparar) => (a && b ? comparar(a, b) : !a - !b);
const CRITERIOS = {
  fecha: (a, b) => vacios(a.fecha, b.fecha, (x, y) => x.localeCompare(y)),
  'fecha-desc': (a, b) => vacios(a.fecha, b.fecha, (x, y) => y.localeCompare(x)),
  km: (a, b) => kmDe(a) - kmDe(b),
  'km-desc': (a, b) => kmDe(b) - kmDe(a),
  nombre: (a, b) => vacios(a.nombre.trim(), b.nombre.trim(), (x, y) => x.localeCompare(y, 'es', { numeric: true, sensitivity: 'base' })),
};
export const ordenar = (viajes, criterio = 'fecha') => (CRITERIOS[criterio] ? viajes.toSorted(CRITERIOS[criterio]) : viajes.slice());
