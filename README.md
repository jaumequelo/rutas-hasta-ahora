# Rutas hasta ahora

Apunta los sitios donde has estado, elige cómo llegaste a cada uno y crea un vídeo vertical con todos tus viajes dibujándose sobre el mapa, con el contador de kilómetros en marcha. Listo para Reels, TikTok o Shorts.

**Úsala aquí: https://jaumequelo.github.io/rutas-hasta-ahora/**

Es una webapp estática: sin instalación, sin cuentas y sin claves.

## Qué hace

- **Sitios:** buscador de ciudades en español y de cualquier lugar, o elegir el punto en el mapa.
- **Transportes:** coche, avión, autobús, tren, barco, moto, bici y a pie. Cada tramo puede ser distinto.
- **Kilómetros automáticos:** por carretera, por la vía del tren o en línea recta (avión y barco). Se pueden corregir a mano.
- **Viajes:** nombre, fechas y color. «Añadir la vuelta» cierra el viaje con un toque.
- **Ordenar:** por fecha, kilómetros o nombre, o a mano con las flechas. El vídeo sigue el mismo orden.
- **Duplicar:** un viaje entero, o un sitio dentro del mismo viaje, en otro o en uno nuevo.
- **Vídeo:** MP4 vertical (9:16), retrato (4:5), cuadrado u horizontal (16:9), de hasta 90 segundos, a 30 o 60 fps y en tres calidades. La cámara sigue cada trayecto y al final sale el resumen con los km por transporte.
- **Opciones del vídeo:** cámara, duración del resumen, tono y luz del mapa, colores, estilo y grosor de la línea, tamaño de los textos, km o millas, qué textos se ven y qué viajes salen.
- **Privacidad:** el vídeo se crea en el dispositivo de quien lo usa y no se guarda en ningún servidor. Hay que descargarlo antes de cerrar la página.
- **Copias:** los viajes se guardan solo en el navegador. «Guardar una copia» los descarga en un archivo.

## Verla en el ordenador

```
python -m http.server 8000
```

Después abre http://localhost:8000. Abrir `index.html` con doble clic no funciona: el navegador bloquea los módulos.

## Publicarla

Está en GitHub Pages: cada subida a `main` la actualiza en un par de minutos. También sirve cualquier otro alojamiento de archivos estáticos con **https**. Sin https, el navegador no permite crear el vídeo.

Para crear vídeos hace falta un navegador que codifique H.264: Chrome, Edge o Safari actualizados.

## Límites

- **Barco:** km en línea recta. La línea puede pasar por encima de tierra; añade una parada intermedia para rodearla.
- **Tren:** se buscan las estaciones cercanas y la vía entre ellas. En trayectos muy largos o en algunos países no la encuentra: usa los km por carretera y lo avisa.
- **Sonido:** el vídeo no lleva música. Añádela al publicarlo.

## Servicios que usa

Son gratuitos y compartidos, pensados para un uso moderado. Si la web va a tener muchas visitas, hay que pasar a servidores propios o de pago. Reciben los sitios que se buscan y los puntos de cada tramo.

| Para | Servicio | Datos |
| --- | --- | --- |
| Buscar ciudades | Open-Meteo (uso no comercial) | GeoNames, CC BY 4.0 |
| Buscar lugares y estaciones | Photon, de komoot | © colaboradores de OpenStreetMap, ODbL |
| Carretera, bici y a pie | OSRM, de FOSSGIS | © colaboradores de OpenStreetMap, ODbL |
| Tren | BRouter | © colaboradores de OpenStreetMap, ODbL |
| Elegir en el mapa | OpenStreetMap | © colaboradores de OpenStreetMap, ODbL |
| Fondo «Detallado» | Esri World Imagery | Esri, Maxar, Earthstar Geographics |
| Fondo «Libre» | Sentinel-2 cloudless 2016, de EOX | CC BY 4.0, datos Copernicus |

El crédito de las imágenes sale dentro del vídeo: no lo recortes. El fondo de Esri está sujeto a sus condiciones de uso; para vídeos comerciales, el fondo «Libre» es la opción segura.

## Código

| Archivo | Qué hace |
| --- | --- |
| `js/app.js` | Interfaz: editor, vista previa y exportación |
| `js/datos.js` | Viajes, ajustes, guardado y copias |
| `js/lugares.js` | Buscador de sitios |
| `js/rutas.js` | Recorrido y km de cada tramo |
| `js/guion.js` | Qué pasa en cada instante del vídeo y movimiento de la cámara |
| `js/mapa.js` | Descarga y dibujo del satélite |
| `js/pintor.js` | Dibujo de cada fotograma |
| `js/video.js`, `js/mp4.js` | Codificación y archivo MP4 |

Pruebas: `npm test` (Node 20 o posterior). El ejemplo se recalcula con `node tools/ejemplo.mjs`.

Incluye Leaflet (BSD-2-Clause), Instrument Sans (OFL) e iconos de Material Icons (Apache 2.0).
