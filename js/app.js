// Interfaz: editor de viajes, vista previa y exportación.
import { TRANSPORTES, COLORES } from './transportes.js';
import { distancia } from './geo.js';
import { buscar, nombreDe } from './lugares.js';
import { calcularTramo, tramoDeReserva } from './rutas.js';
import { DURACIONES, cargar, guardar, normalizar, nuevaParada, nuevoViaje, ordenar, kmDe } from './datos.js';
import { construirGuion, camaraEn, ANCHO, ALTO } from './guion.js';
import { dibujar, cargarLetra, cifra } from './pintor.js';
import { Teselas, MAPAS } from './mapa.js';
import { crearVideo } from './video.js';

const $ = s => document.querySelector(s);
const estado = cargar();
let guion = null, tiempo = 0, enMarcha = false, sucio = true, creando = null, urlVideo = null;

function h(etiqueta, props = {}, ...hijos) {
  const e = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v;
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  e.append(...hijos.filter(x => x != null && x !== false));
  return e;
}
function svg(d) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p);
  return s;
}
const ICONO = {
  quitar: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  subir: 'M4 12l1.41 1.41L11 7.83V20h2V7.83l5.58 5.59L20 12l-8-8z',
  repetir: 'M17.65 6.35A8 8 0 1 0 19.73 14h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4z',
  mapa: 'M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z',
  play: 'M8 5v14l11-7z', pausa: 'M6 19h4V5H6zm8-14v14h4V5z',
};

/* ---------- Cambios ---------- */

let avisoGuardar = false;
function cambio({ lista = true } = {}) {
  if (!guardar(estado) && !avisoGuardar) { avisoGuardar = true; alert('No queda espacio en el navegador para guardar más viajes. Usa «Guardar una copia» para no perderlos.'); }
  if (lista) pintarLista();
  pintarTotales();
  rehacerGuion();
}

async function calcular(viaje, parada) {
  const desde = viaje.paradas[viaje.paradas.indexOf(parada) - 1], { modo } = parada;
  parada.km = null; parada.coords = null; parada.aviso = ''; parada.aMano = false;
  cambio();
  const r = await calcularTramo(desde, parada, modo).catch(() => tramoDeReserva(desde, parada));
  // Mientras se calculaba, el usuario ha podido mover, borrar o cambiar el tramo.
  const n = viaje.paradas.indexOf(parada);
  if (n < 1 || viaje.paradas[n - 1] !== desde || parada.modo !== modo || parada.coords) return;
  Object.assign(parada, { km: r.km, coords: r.coords, aviso: r.aviso });
  cambio();
}

function modoProbable(viaje, lugar) {
  const u = viaje.paradas.at(-1);
  if (!u) return 'coche';
  if (distancia([u.lon, u.lat], [lugar.lon, lugar.lat]) > 1200) return 'avion';
  return viaje.paradas.length > 1 && u.modo !== 'avion' ? u.modo : 'coche';
}

function anadirParada(viaje, lugar, modo = modoProbable(viaje, lugar)) {
  const p = nuevaParada(lugar, modo);
  viaje.paradas.push(p);
  if (viaje.paradas.length > 1) { if (!viaje.nombre) viaje.nombre = lugar.nombre; calcular(viaje, p); } else cambio();
  enfocarBuscador(viaje);
}

function quitarParada(viaje, p) {
  const n = viaje.paradas.indexOf(p);
  viaje.paradas.splice(n, 1);
  const siguiente = viaje.paradas[n];
  if (n === 0 && siguiente) Object.assign(siguiente, { km: null, coords: null, aviso: '' });
  if (n > 0 && siguiente) calcular(viaje, siguiente); else cambio();
}

function subirParada(viaje, p) {
  const n = viaje.paradas.indexOf(p), a = viaje.paradas;
  [a[n - 1], a[n]] = [a[n], a[n - 1]];
  if (n === 1) { a[1].modo = a[0].modo; Object.assign(a[0], { km: null, coords: null, aviso: '' }); }
  for (const x of [a[n - 1], a[n], a[n + 1]]) if (x && a.indexOf(x) > 0) calcular(viaje, x);
}

const enfocarBuscador = viaje => { if (matchMedia('(pointer: fine)').matches) $(`[data-buscador="${viaje.id}"]`)?.focus(); };

/* ---------- Buscador de sitios ---------- */

function buscador({ id, texto, elegir }) {
  let opciones = [], activa = -1, reloj, corte;
  const lista = h('ul', { id: `op-${id}`, role: 'listbox', hidden: true });
  const campo = h('input', {
    type: 'text', placeholder: texto, 'aria-label': texto, autocomplete: 'off', role: 'combobox', 'aria-expanded': 'false',
    'aria-controls': `op-${id}`, 'data-buscador': id, enterKeyHint: 'search',
  });
  const cerrar = () => { lista.hidden = true; campo.setAttribute('aria-expanded', 'false'); };
  const mensaje = t => { opciones = []; activa = -1; lista.replaceChildren(h('li', { className: 'vacio' }, t)); lista.hidden = false; };
  const marcar = n => {
    activa = n;
    [...lista.children].forEach((li, i) => li.setAttribute('aria-selected', i === n));
    campo.setAttribute('aria-activedescendant', `op-${id}-${n}`);
  };
  const escoger = n => { const l = opciones[n]; if (l) { campo.value = ''; cerrar(); elegir(l); } };
  const consultar = async () => {
    corte?.abort(); corte = new AbortController();
    const { signal } = corte;
    try {
      const r = await buscar(campo.value, signal);
      if (!r.length) return mensaje('No encuentro ese sitio. Prueba con la ciudad o márcalo en el mapa.');
      opciones = r;
      lista.replaceChildren(...r.map((l, i) => h('li', { id: `op-${id}-${i}`, role: 'option', onmousedown: e => e.preventDefault(), onclick: () => escoger(i), onmousemove: () => activa !== i && marcar(i) }, h('b', {}, l.nombre), h('span', {}, l.detalle))));
      lista.hidden = false; campo.setAttribute('aria-expanded', 'true'); marcar(0);
    } catch { if (!signal.aborted) mensaje('El buscador no responde. Comprueba la conexión y vuelve a intentarlo.'); }
  };
  campo.addEventListener('input', () => {
    clearTimeout(reloj); corte?.abort(); opciones = [];
    if (campo.value.trim().length < 2) return cerrar();
    reloj = setTimeout(consultar, 300);
  });
  campo.addEventListener('keydown', e => {
    if (e.key === 'Escape') cerrar();
    if (e.key === 'Enter') { e.preventDefault(); escoger(activa); }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && opciones.length) { e.preventDefault(); marcar((activa + (e.key === 'ArrowDown' ? 1 : -1) + opciones.length) % opciones.length); }
  });
  campo.addEventListener('blur', cerrar);
  return h('div', { className: 'buscador' }, campo,
    h('button', { type: 'button', className: 'icono-boton', title: 'Elegir en el mapa', 'aria-label': 'Elegir en el mapa', onclick: () => elegirEnMapa(elegir) }, svg(ICONO.mapa)), lista);
}

let mapaElegir, alElegir;
function elegirEnMapa(elegir) {
  alElegir = elegir;
  $('#dialogo-mapa').showModal();
  if (!mapaElegir) {
    mapaElegir = L.map('mapa-elegir').setView([40, -3.7], 5);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© colaboradores de OpenStreetMap' }).addTo(mapaElegir);
    mapaElegir.on('click', async ({ latlng }) => {
      const { lng: lon, lat } = latlng.wrap();
      $('#mapa-titulo').textContent = 'Buscando el nombre…';
      const { nombre } = await nombreDe(lon, lat);
      $('#mapa-titulo').textContent = 'Toca el sitio en el mapa';
      if (!$('#dialogo-mapa').open) return;
      $('#dialogo-mapa').close();
      alElegir({ nombre, lon: +lon.toFixed(5), lat: +lat.toFixed(5) });
    });
  }
  mapaElegir.invalidateSize();
}
$('[data-cerrar]').onclick = () => $('#dialogo-mapa').close();

/* ---------- Lista de viajes ---------- */

function pintarLista() {
  // Repintar no debe quitar el foco ni borrar lo que se está escribiendo en un buscador.
  const foco = document.activeElement?.dataset?.foco, buscadores = {};
  document.querySelectorAll('[data-buscador]').forEach(c => { buscadores[c.dataset.buscador] = c.closest('.buscador'); });
  const conFoco = document.activeElement?.dataset?.buscador;
  const conservar = (id, crear) => buscadores[id] ?? crear();

  $('#lista').replaceChildren(...(estado.viajes.length ? estado.viajes.map(v => tarjeta(v, conservar)) : [bienvenida(conservar)]));
  $('#nuevo').hidden = !estado.viajes.length;
  if (foco) $(`[data-foco="${foco}"]`)?.focus();
  if (conFoco) $(`[data-buscador="${conFoco}"]`)?.focus();
}

function bienvenida(conservar) {
  return h('div', { className: 'inicio' },
    h('h2', {}, '¿Desde dónde empieza tu primer viaje?'),
    h('p', {}, 'Escribe la ciudad de salida. Después añade los sitios donde has estado y elige cómo llegaste a cada uno: los kilómetros se calculan solos.'),
    conservar('inicio', () => buscador({ id: 'inicio', texto: 'Ciudad, pueblo o lugar', elegir: l => { const v = nuevoViaje(estado.viajes); estado.viajes.push(v); anadirParada(v, l); } })),
    h('button', { type: 'button', className: 'enlace', onclick: ponerEjemplo }, 'Ver un ejemplo con cuatro viajes'));
}

function tarjeta(v, conservar) {
  const filas = [];
  v.paradas.forEach((p, n) => {
    if (n) filas.push(filaTramo(v, p));
    filas.push(h('li', { className: `parada${v.paradas.length === 1 ? ' sola' : ''}` },
      h('input', { value: p.nombre, maxLength: 80, 'aria-label': 'Nombre del sitio en el vídeo', 'data-foco': `p-${p.id}`, oninput: e => { p.nombre = e.target.value; cambio({ lista: false }); } }),
      n > 0 && h('button', { type: 'button', className: 'icono-boton', title: 'Mover antes', 'aria-label': `Mover ${p.nombre} antes`, onclick: () => subirParada(v, p) }, svg(ICONO.subir)),
      h('button', { type: 'button', className: 'icono-boton', title: 'Quitar', 'aria-label': `Quitar ${p.nombre}`, onclick: () => quitarParada(v, p) }, svg(ICONO.quitar))));
  });
  const primera = v.paradas[0], ultima = v.paradas.at(-1);
  const puedeVolver = v.paradas.length > 1 && distancia([primera.lon, primera.lat], [ultima.lon, ultima.lat]) > 1;
  filas.push(h('li', { className: 'anadir' },
    conservar(v.id, () => buscador({ id: v.id, texto: primera ? '¿A dónde fuiste después?' : '¿De dónde saliste?', elegir: l => anadirParada(v, l) })),
    puedeVolver && h('button', { type: 'button', className: 'enlace volver', onclick: () => anadirParada(v, { nombre: primera.nombre, lon: primera.lon, lat: primera.lat }, ultima.modo) }, `Añadir la vuelta a ${primera.nombre}`)));

  const fechaDe = (k, texto) => h('label', {}, texto, h('input', {
    type: 'date', value: v[k], 'data-foco': `${k}-${v.id}`, max: '9999-12-31',
    onchange: e => { v[k] = e.target.value; cambio({ lista: false }); },
    onblur: () => { const o = ordenar(estado.viajes); if (o.some((x, i) => x !== estado.viajes[i])) { estado.viajes = o; setTimeout(cambio); } },
  }));
  const tarjeta = h('article', { className: 'viaje', 'aria-label': v.nombre || 'Viaje sin nombre' },
    h('div', { className: 'viaje-cabeza' },
      h('button', { type: 'button', className: 'color', title: 'Cambiar color', 'aria-label': 'Cambiar el color del viaje', 'data-foco': `c-${v.id}`, onclick: () => { v.color = COLORES[(COLORES.indexOf(v.color) + 1) % COLORES.length]; cambio(); } }),
      h('input', { className: 'viaje-nombre', value: v.nombre, maxLength: 80, placeholder: 'Nombre del viaje', 'aria-label': 'Nombre del viaje', 'data-foco': `n-${v.id}`, oninput: e => { v.nombre = e.target.value; cambio({ lista: false }); } }),
      h('span', { className: 'viaje-km' }, `${cifra(kmDe(v))} km`),
      h('button', { type: 'button', className: 'icono-boton', title: 'Borrar viaje', 'aria-label': `Borrar el viaje ${v.nombre}`, onclick: () => { if (v.paradas.length < 2 || confirm(`¿Borrar el viaje «${v.nombre}»?`)) { estado.viajes.splice(estado.viajes.indexOf(v), 1); cambio(); } } }, svg(ICONO.quitar))),
    h('div', { className: 'fechas' }, fechaDe('fecha', 'Desde'), fechaDe('fechaFin', 'hasta')),
    h('ol', { className: 'recorrido' }, ...filas));
  tarjeta.style.setProperty('--c', v.color);
  return tarjeta;
}

function filaTramo(v, p) {
  const espera = p.km === null;
  const km = h('input', {
    type: 'text', inputMode: 'decimal', value: espera ? '…' : cifra(p.km, p.km < 10 ? 1 : 0), disabled: espera, 'aria-label': 'Kilómetros del tramo', 'data-foco': `k-${p.id}`,
    onchange: e => {
      const n = Number(e.target.value.replace(/\s|\./g, '').replace(',', '.'));
      if (Number.isFinite(n) && n > 0 && n <= 100000) { p.km = n; p.aMano = true; }
      cambio();
    },
  });
  return h('li', { className: 'tramo' },
    h('span', { className: 'modo' }, svg(TRANSPORTES[p.modo].icono),
      h('select', { 'aria-label': `Transporte hasta ${p.nombre}`, 'data-foco': `m-${p.id}`, onchange: e => { p.modo = e.target.value; calcular(v, p); } },
        ...Object.entries(TRANSPORTES).map(([k, t]) => h('option', { value: k, selected: k === p.modo }, t.nombre)))),
    h('label', { className: 'hito', 'data-espera': espera || null }, km, 'km'),
    (p.aMano || p.aviso) && h('button', { type: 'button', className: 'icono-boton', title: 'Recalcular', 'aria-label': 'Recalcular los kilómetros', onclick: () => calcular(v, p) }, svg(ICONO.repetir)),
    p.aviso && !p.aMano && h('p', { className: 'aviso' }, p.aviso));
}

const pintarTotales = () => {
  $('#total').textContent = cifra(estado.viajes.reduce((s, v) => s + kmDe(v), 0));
  document.querySelectorAll('.viaje').forEach((t, i) => { if (estado.viajes[i]) t.querySelector('.viaje-km').textContent = `${cifra(kmDe(estado.viajes[i]))} km`; });
};

$('#nuevo').onclick = () => {
  const casa = estado.viajes.findLast(v => v.paradas.length)?.paradas[0], v = nuevoViaje(estado.viajes);
  if (casa) v.paradas.push(nuevaParada(casa));
  estado.viajes.push(v);
  cambio();
  $('#lista').lastElementChild.scrollIntoView({ block: 'center' });
  enfocarBuscador(v);
};

async function ponerEjemplo() {
  const datos = await fetch('js/ejemplo.json').then(r => r.json()).catch(() => null);
  if (!datos) return alert('No se ha podido abrir el ejemplo. Comprueba la conexión.');
  estado.viajes = normalizar(datos).viajes;
  cambio();
}

/* ---------- Copias ---------- */

$('#guardar-copia').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(estado)], { type: 'application/json' }));
  h('a', { href: url, download: 'rutas-hasta-ahora.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};
$('#abrir-copia').onclick = () => $('#archivo').click();
$('#archivo').onchange = async e => {
  const archivo = e.target.files[0];
  e.target.value = '';
  if (!archivo) return;
  let datos;
  try { datos = JSON.parse(await archivo.text()); } catch { /* se avisa abajo */ }
  if (!Array.isArray(datos?.viajes)) return alert('Este archivo no es una copia de Rutas hasta ahora.');
  if (estado.viajes.length && !confirm('La copia sustituye a los viajes que tienes ahora. ¿Continuar?')) return;
  Object.assign(estado, normalizar(datos));
  pintarAjustes(); cambio(); completar();
};
$('#borrar-todo').onclick = () => {
  if (!estado.viajes.length || !confirm('¿Borrar todos los viajes? No se puede deshacer.')) return;
  estado.viajes = []; cambio();
};

/* ---------- Vista previa ---------- */

const previa = $('#previa'), lapiz = previa.getContext('2d', { alpha: false });
let teselas;
const usarMapa = () => { teselas = new Teselas(estado.ajustes.mapa, () => { sucio = true; }); };
const opciones = () => ({ teselas, ...estado.ajustes });

function rehacerGuion() {
  guion = construirGuion(estado.viajes, estado.ajustes);
  $('#previa-vacia').hidden = !!guion;
  previa.style.visibility = guion ? '' : 'hidden';
  $('#play').disabled = $('#barra').disabled = !guion;
  $('#crear').disabled = !guion || !!creando;
  if (guion) tiempo = Math.min(tiempo, guion.total); else { $('#cargando').hidden = true; tiempo = 0; marcha(false); }
  if (!creando) { $('#listo').hidden = true; }
  sucio = true;
}

function marcha(si) {
  enMarcha = si;
  $('#play path').setAttribute('d', si ? ICONO.pausa : ICONO.play);
  $('#play').setAttribute('aria-label', si ? 'Pausar' : 'Reproducir');
}
$('#play').onclick = () => { if (!enMarcha && tiempo >= guion.total - 0.05) tiempo = 0; marcha(!enMarcha); };
$('#barra').oninput = e => { marcha(false); tiempo = e.target.value / 1000 * guion.total; sucio = true; };

const minutos = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
let anterior = 0, cuadros = 0;
function cuadro(ahora) {
  requestAnimationFrame(cuadro);
  const paso = Math.min(0.1, (ahora - anterior) / 1000);
  anterior = ahora;
  if (!guion || creando || !(enMarcha || sucio)) return;
  if (enMarcha) { tiempo += paso; if (tiempo >= guion.total) { tiempo = guion.total; marcha(false); } }
  sucio = false;
  const E = previa.width / ANCHO;
  const pedir = t => { const c = teselas.necesarias(camaraEn(guion, Math.min(t, guion.total)), ANCHO, ALTO, E); c.forEach(x => teselas.pedir(x)); return c; };
  $('#cargando').hidden = !teselas.faltan(pedir(tiempo));
  if (enMarcha && cuadros++ % 8 === 0) { pedir(tiempo + 0.5); pedir(tiempo + 1); pedir(tiempo + 1.6); teselas.podar(); }
  dibujar(lapiz, guion, tiempo, opciones(), E);
  $('#barra').value = tiempo / guion.total * 1000;
  $('#reloj').textContent = `${minutos(tiempo)} / ${minutos(guion.total)}`;
}

/* ---------- Ajustes ---------- */

$('#duracion').append(...DURACIONES.map(s => h('option', { value: s }, `${s} segundos`)));
$('#mapa').append(...Object.entries(MAPAS).map(([k, m]) => h('option', { value: k }, m.nombre)));
function pintarAjustes() {
  for (const [k, v] of Object.entries(estado.ajustes)) { const c = $(`#${k}`); if (c.type === 'checkbox') c.checked = v; else c.value = v; }
}
for (const k of Object.keys(estado.ajustes)) {
  $(`#${k}`).addEventListener('input', e => {
    const c = e.target;
    estado.ajustes[k] = c.type === 'checkbox' ? c.checked : k === 'duracion' ? Number(c.value) : c.value;
    if (k === 'mapa') usarMapa();
    cambio({ lista: false });
  });
}

/* ---------- Crear vídeo ---------- */

$('#crear').onclick = async () => {
  creando = new AbortController();
  marcha(false);
  $('#crear').hidden = $('#listo').hidden = $('#error').hidden = true;
  $('#progreso').hidden = false; $('#cargando').hidden = true;
  const bloqueo = await navigator.wakeLock?.request('screen').catch(() => null);
  const inicio = performance.now();
  try {
    // Copia del guion y los ajustes: seguir editando no altera el vídeo en marcha.
    const { archivo, huecos } = await crearVideo({
      guion, opciones: opciones(), signal: creando.signal,
      alPintar: lienzo => { lapiz.setTransform(1, 0, 0, 1, 0, 0); lapiz.globalAlpha = 1; lapiz.drawImage(lienzo, 0, 0, previa.width, previa.height); },
      alAvanzar: p => {
        $('#progreso-barra').value = p;
        const queda = p > 0.04 ? Math.ceil((performance.now() - inicio) / 1000 * (1 - p) / p) : 0;
        $('#progreso-texto').textContent = `Creando el vídeo: ${Math.round(p * 100)} %${queda ? `, quedan unos ${queda} s` : ''}`;
      },
    });
    const nombre = 'rutas-hasta-ahora.mp4', fichero = new File([archivo], nombre, { type: 'video/mp4' });
    if (urlVideo) URL.revokeObjectURL(urlVideo);
    urlVideo = URL.createObjectURL(fichero);
    Object.assign($('#descargar'), { href: urlVideo, download: nombre });
    $('#compartir').hidden = !navigator.canShare?.({ files: [fichero] });
    $('#compartir').onclick = () => navigator.share({ files: [fichero] }).catch(() => {});
    $('#listo-texto').textContent = `Vídeo listo: 1080 × 1920, ${(archivo.size / 1048576).toFixed(1).replace('.', ',')} MB.`
      + (huecos ? ' Algunas imágenes del mapa no se han descargado: si ves zonas borrosas, vuelve a crearlo.' : '');
    $('#listo').hidden = false;
  } catch (e) {
    if (!creando.signal.aborted) { $('#error').textContent = e.message?.startsWith('Este navegador') ? e.message : `No se ha podido crear el vídeo (${e.message}). Vuelve a intentarlo.`; $('#error').hidden = false; }
  } finally {
    bloqueo?.release();
    creando = null;
    $('#progreso').hidden = true; $('#crear').hidden = false; $('#crear').disabled = !guion;
    sucio = true;
  }
};
$('#cancelar').onclick = () => creando?.abort();

document.querySelectorAll('[data-ir]').forEach(b => { b.onclick = () => {
  document.body.dataset.vista = b.dataset.ir;
  document.querySelectorAll('[data-ir]').forEach(x => x.setAttribute('aria-current', x === b));
  scrollTo(0, 0);
}; });

/* ---------- Arranque ---------- */

const completar = () => estado.viajes.forEach(v => v.paradas.slice(1).forEach(p => { if (!p.coords) calcular(v, p); }));
usarMapa(); pintarAjustes(); pintarLista(); pintarTotales(); rehacerGuion(); completar();
cargarLetra().then(() => { sucio = true; });
requestAnimationFrame(cuadro);
