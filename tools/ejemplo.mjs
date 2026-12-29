// Recalcula js/ejemplo.json (viajes inventados). Uso: node tools/ejemplo.mjs
import { writeFile } from 'node:fs/promises';
import { calcularTramo } from '../js/rutas.js';

const VLC = ['Valencia', 39.4699, -0.3763];
const VIAJES = [
  ['Finde en Madrid', '2026-02-13', '2026-02-15', '#ffd92e', [VLC, ['Madrid', 40.4168, -3.7038, 'tren'], [...VLC, 'tren']]],
  ['Ruta por Andalucía', '2026-04-02', '2026-04-09', '#35d6ff', [VLC, ['Granada', 37.1773, -3.5986, 'coche'], ['Sevilla', 37.3891, -5.9845, 'coche'], ['Cádiz', 36.5271, -6.2886, 'coche'], [...VLC, 'coche']]],
  ['Italia en tren', '2026-06-20', '2026-06-29', '#ff4fa3', [VLC, ['Roma', 41.8919, 12.5113, 'avion'], ['Florencia', 43.7793, 11.2463, 'tren'], ['Venecia', 45.4371, 12.3326, 'tren'], [...VLC, 'avion']]],
  ['Japón', '2026-10-10', '2026-10-24', '#5dff7a', [VLC, ['Tokio', 35.6895, 139.6917, 'avion'], ['Kioto', 35.0211, 135.7538, 'tren'], ['Osaka', 34.6938, 135.5011, 'bus'], [...VLC, 'avion']]],
];

const viajes = await Promise.all(VIAJES.map(async ([nombre, fecha, fechaFin, color, sitios]) => {
  const paradas = sitios.map(([n, lat, lon, modo = 'coche']) => ({ nombre: n, lon, lat, modo }));
  await Promise.all(paradas.slice(1).map(async (p, i) => {
    const { km, coords, aviso } = await calcularTramo(paradas[i], p, p.modo);
    Object.assign(p, { km: +km.toFixed(1), coords, aviso });
  }));
  return { nombre, fecha, fechaFin, color, paradas };
}));
await writeFile(new URL('../js/ejemplo.json', import.meta.url), JSON.stringify({ viajes }));
for (const v of viajes) console.log(v.nombre, v.paradas.slice(1).map(p => `${p.nombre} ${p.km} km ${p.aviso}`).join(' | '));
