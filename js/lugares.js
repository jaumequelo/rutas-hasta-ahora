// Buscador de sitios: ciudades en español (Open-Meteo, datos de GeoNames) y cualquier lugar (Photon, OpenStreetMap).
import { distancia } from './geo.js';

const json = async (url, signal) => {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error('servicio');
  return r.json();
};
const unir = (...partes) => [...new Set(partes.filter(Boolean))].join(', ');
const lugar = (nombre, detalle, lon, lat) => ({ nombre, detalle, lon: +lon.toFixed(5), lat: +lat.toFixed(5) });

const dePhoton = f => {
  const p = f.properties;
  const nombre = p.name || unir(p.street, p.housenumber) || p.city;
  return nombre && lugar(nombre, unir(p.city !== nombre && p.city, p.state, p.country), ...f.geometry.coordinates);
};

export async function buscar(texto, signal) {
  const q = encodeURIComponent(texto.trim());
  const [ciudades, sitios] = await Promise.allSettled([
    json(`https://geocoding-api.open-meteo.com/v1/search?name=${q}&count=5&language=es`, signal),
    json(`https://photon.komoot.io/api/?q=${q}&limit=6`, signal),
  ]);
  signal?.throwIfAborted();
  if (ciudades.status === 'rejected' && sitios.status === 'rejected') throw new Error('servicio');
  const lista = [
    ...(ciudades.value?.results ?? []).map(c => lugar(c.name, unir(c.admin2, c.admin1, c.country), c.longitude, c.latitude)),
    ...(sitios.value?.features ?? []).map(dePhoton).filter(Boolean),
  ];
  const unicos = [];
  for (const l of lista) {
    const repetido = unicos.some(u => distancia([u.lon, u.lat], [l.lon, l.lat]) < (u.nombre === l.nombre ? 25 : 1));
    if (!repetido) unicos.push(l);
  }
  return unicos.slice(0, 7);
}

export async function nombreDe(lon, lat) {
  try {
    const d = await json(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&limit=1`, AbortSignal.timeout(6000));
    const p = d.features[0]?.properties;
    if (p) return { nombre: p.city || p.name || p.county || 'Sitio en el mapa', detalle: unir(p.state, p.country) };
  } catch { /* sin nombre: el usuario lo escribe */ }
  return { nombre: 'Sitio en el mapa', detalle: '' };
}
