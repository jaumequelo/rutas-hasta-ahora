// Geometría: distancias, círculos máximos y proyección Mercator en unidades de mundo (0..1).
// Un punto es siempre [lon, lat] en grados.
const RADIO_KM = 6371.0088;
const rad = g => g * Math.PI / 180;
const deg = r => r * 180 / Math.PI;

export function distancia([lon1, lat1], [lon2, lat2]) {
  const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * RADIO_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function longitud(puntos) {
  let km = 0;
  for (let i = 1; i < puntos.length; i++) km += distancia(puntos[i - 1], puntos[i]);
  return km;
}

// Camino más corto sobre la Tierra. Es la curva que siguen los aviones.
export function circuloMaximo(a, b, pasos = 96) {
  const v = ([lon, lat]) => {
    const l = rad(lon), f = rad(lat);
    return [Math.cos(f) * Math.cos(l), Math.cos(f) * Math.sin(l), Math.sin(f)];
  };
  const p = v(a), q = v(b);
  const ang = distancia(a, b) / RADIO_KM;
  const s = Math.sin(ang);
  if (s < 1e-9) return [a, b];
  const puntos = [a];
  for (let i = 1; i < pasos; i++) {
    const f = i / pasos;
    const m = Math.sin((1 - f) * ang) / s, n = Math.sin(f * ang) / s;
    const [x, y, z] = [0, 1, 2].map(k => m * p[k] + n * q[k]);
    puntos.push([deg(Math.atan2(y, x)), deg(Math.atan2(z, Math.hypot(x, y)))]);
  }
  puntos.push(b);
  return puntos;
}

export const mundoX = lon => lon / 360 + 0.5;
export function mundoY(lat) {
  const s = Math.sin(rad(Math.max(-85.0511, Math.min(85.0511, lat))));
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
}

// Douglas-Peucker iterativo. Quita los puntos que se desvían menos de 1/detalle del tamaño de la ruta.
export function simplificar(puntos, detalle = 1600) {
  if (puntos.length < 3) return puntos.slice();
  const xs = puntos.map(p => mundoX(p[0])), ys = puntos.map(p => mundoY(p[1]));
  const min = a => a.reduce((m, v) => Math.min(m, v), Infinity);
  const max = a => a.reduce((m, v) => Math.max(m, v), -Infinity);
  const tol = Math.max(max(xs) - min(xs), max(ys) - min(ys)) / detalle;
  const queda = new Uint8Array(puntos.length);
  queda[0] = queda[puntos.length - 1] = 1;
  const pila = [[0, puntos.length - 1]];
  while (pila.length) {
    const [i, j] = pila.pop();
    const dx = xs[j] - xs[i], dy = ys[j] - ys[i], l2 = dx * dx + dy * dy;
    let peor = 0, k = -1;
    for (let n = i + 1; n < j; n++) {
      let u = l2 ? ((xs[n] - xs[i]) * dx + (ys[n] - ys[i]) * dy) / l2 : 0;
      u = Math.max(0, Math.min(1, u));
      const d = Math.hypot(xs[n] - xs[i] - u * dx, ys[n] - ys[i] - u * dy);
      if (d > peor) { peor = d; k = n; }
    }
    if (k > 0 && peor > tol) { queda[k] = 1; pila.push([i, k], [k, j]); }
  }
  return puntos.filter((_, i) => queda[i]);
}
