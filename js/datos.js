// Viajes y ajustes. Se guardan solo en este navegador.
import { COLORES, TRANSPORTES } from './transportes.js';

const CLAVE = 'rutas-hasta-ahora';
export const DURACIONES = [15, 30, 45, 60];
const id = () => Math.random().toString(36).slice(2, 10);
const texto = (v, max = 80) => (typeof v === 'string' ? v.slice(0, max) : '');
const fecha = v => (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : '');
const numero = (v, min, max) => (Number.isFinite(v) && v >= min && v <= max ? v : null);

export const ajustesIniciales = () => ({
  titulo: `Mis viajes ${new Date().getFullYear()}`, duracion: 30, tono: 'noche', mapa: 'esri',
  colorPor: 'viaje', nombres: true, icono: true,
});

export function nuevaParada({ nombre, lon, lat }, modo = 'coche') {
  return { id: id(), nombre, lon, lat, modo, km: null, coords: null, aviso: '', aMano: false };
}
export function nuevoViaje(viajes) {
  const libre = COLORES.find(c => !viajes.some(v => v.color === c)) ?? COLORES[viajes.length % COLORES.length];
  return { id: id(), nombre: '', fecha: '', fechaFin: '', color: libre, paradas: [] };
}

// Acepta solo datos con la forma esperada: sirve para lo guardado y para copias abiertas desde un archivo.
export function normalizar(d) {
  const viajes = (Array.isArray(d?.viajes) ? d.viajes : []).map((v, n) => ({
    id: id(), nombre: texto(v?.nombre), fecha: fecha(v?.fecha), fechaFin: fecha(v?.fechaFin),
    color: COLORES.includes(v?.color) ? v.color : COLORES[n % COLORES.length],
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
  const a = { ...ajustesIniciales(), ...(d?.ajustes ?? {}) };
  return {
    viajes,
    ajustes: {
      titulo: texto(a.titulo, 60), duracion: DURACIONES.includes(a.duracion) ? a.duracion : 30,
      tono: ['noche', 'azul', 'natural'].includes(a.tono) ? a.tono : 'noche',
      mapa: ['esri', 'sentinel'].includes(a.mapa) ? a.mapa : 'esri',
      colorPor: a.colorPor === 'transporte' ? 'transporte' : 'viaje',
      nombres: a.nombres !== false, icono: a.icono !== false,
    },
  };
}

export function cargar() {
  try { return normalizar(JSON.parse(localStorage.getItem(CLAVE))); } catch { return normalizar(null); }
}
export function guardar(estado) {
  try { localStorage.setItem(CLAVE, JSON.stringify(estado)); return true; } catch { return false; }
}

// Los viajes con fecha van en orden; los que no tienen, al final y como se añadieron.
export const ordenar = viajes => viajes.map((v, i) => [v, i])
  .sort(([a, i], [b, j]) => (a.fecha || '9999').localeCompare(b.fecha || '9999') || i - j).map(([v]) => v);

export const kmDe = viaje => viaje.paradas.slice(1).reduce((s, p) => s + (p.km ?? 0), 0);
