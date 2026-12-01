---
name: Video por código
description: Renderizar videos cortos verticales (reels, shorts) dibujados en código, sin modelo de video — texto cinético de un guion, un dato grande o una escena pixel-art con cámara virtual; con narración (texto a voz), música generada y efectos de sonido
triggers: grafico, graficos, grafico de barras, grafico de linea, carrera de barras, bento, problema y solucion, testimonio, lanzamiento, vidrio, vhs, periodico, srt, anuncio, anuncios, oferta, promocion, publicidad, titular, noticia, estilo, formato, carrusel, lista de beneficios, antes y despues, ficha de producto, cuenta regresiva, subtitulos, aspecto, video, videos, reel, reels, shorts, tiktok, mp4, animacion, renderizar, guion, pixel art, pixelart, dolly zoom, texto cinetico, narrar, narrado, narracion, voz, locucion, texto a voz, musica, audio, sonido
---
La tarjeta `video` dibuja una escena HTML cuadro a cuadro y deja un MP4 (1080x1920, 30 cuadros por segundo, H.264). Sale mudo salvo que le pidas audio (voz, música, efectos: ver «Audio» más abajo):

`{"kind":"video","scene":"texto-cinetico","params":{…},"seconds":15,"path":"~/Pradera/videos/{{date}}.mp4","saveAs":"video","writes":true}`

Devuelve la ruta del archivo. Usa el Chrome o Edge instalado en el equipo (no descarga nada); si no hay ninguno, el paso falla con un mensaje claro: dilo en tu explicación. `seconds` máximo 120; si lo omites manda la escena.

Colores: si no pones `colores` en los parámetros, las escenas usan los del tema activo de Pradera (ajuste `pradera.tema`); lo que pongas tú manda.

Qué plantilla usar (`scene`):
- `texto-cinetico` — un GUION frase por frase; cada frase entra palabra por palabra y resalta una. Para noticias, consejos, anuncios. `params`: `lineas` (arreglo de frases cortas; la palabra entre `*asteriscos*` va resaltada), `colores` `{fondo, texto, acento, tenue}`, `firma` (texto chico arriba). Calcula ~3 s por frase.
- `dato-grande` — UN número que cuenta hasta su valor, barras que crecen y un titular. Para métricas del negocio. `params`: `titular`, `valor`, `unidad` ("%", "pedidos"), `prefijo` ("$"), `decimales`, `serie` (`[3,5,9]` o `[{"etiqueta":"lun","valor":3}]`, la última barra va resaltada), `etiqueta`, `pie`, `colores`. Dura 8 s.
- `terminal` — una ventana de terminal donde los comandos se TECLEAN y la salida aparece línea a línea, con cursor y líneas de barrido. Natural para mostrar bots que ejecutan automatizaciones. `params`: `lineas` (`"$ comando"` o `"> comando"` se teclea; `"+ texto"` éxito en color de acento; `"! texto"` alerta; `"# texto"` comentario atenuado; el resto es salida; una palabra entre `*asteriscos*` va resaltada), `titulo` (barra de la ventana), `prompt` (por defecto `$`), `colores`, `firma`. Calcula ~0,5 s por línea de salida y ~24 letras por segundo al teclear. Con narración (`voice`) cada línea entra cuando suena. Texto mínimo ~40 px.
- `camara-pixel` — una escena pixel-art (cabaña, pradera y río al atardecer) filmada con cámara virtual: pantalla dividida "dibujo quieto vs con cámara", un plano titulado por movimiento y cierre. Para piezas de marca o demostrar el estilo. `params`: `titulo`, `cierre`, `pie`, `movimientos` `[{"move":"pullBack"|"pushIn"|"dollyZoom"|"craneUp"|"pan"|"hold","titulo":"…","subtitulo":"…"}]`, `paleta` ("atardecer", "noche", "amanecer"), `semilla`. Dura 26 s.
- Una escena propia: `scene` = ruta a un `.html` (o `"scene":"archivo","file":"~/…/escena.html"`). Escríbela con `fs.write` en un paso anterior, o entrégala al usuario para que la guarde.

Encadenar con un guion hecho por IA (es la plantilla de fábrica «Tema → video corto»):
1. `llm` o `ai` con `saveAs:"guion"` y un prompt que pida SOLO un JSON array de 4 a 6 frases de máximo 7 palabras, con la palabra clave entre asteriscos, sin emojis ni texto fuera del JSON. El tema va como entrada (`{{vars.TEMA}}`).
2. `video` con `"scene":"texto-cinetico","params":{"lineas":"{{steps.guion}}"}`. La plantilla entiende el arreglo aunque llegue como texto.
3. `notify` con `{{steps.video}}` (la ruta), o `notify` con `channel:"linkedin"` si el usuario lo pide.
Para `dato-grande` saca el número de sus datos (`excel.read`, `db.select`, `logic.aggregate`) y pásalo en `valor`.

Reglas para que el video funcione en un teléfono:
- Formato 9:16. Texto GRANDE: nada bajo ~56 px en 1080 de ancho; frases de 3 a 7 palabras; un solo mensaje por pantalla.
- Gancho en los primeros 2 segundos: la primera frase dice de qué va y promete algo. El primer cuadro ya debe tener algo que leer (es la miniatura).
- Un corte o cambio cada 3 a 5 segundos. Videos de 10 a 30 s.
- Deja libres los bordes: ~8 % arriba y ~15 % abajo los tapan las interfaces de las apps.
- Aunque lleve voz, el mensaje tiene que entenderse leyendo: la mayoría mira los videos sin sonido.

AUDIO — narración, música y efectos (todo opcional; sin estos campos el video sale mudo, como siempre). No usa ffmpeg ni internet.
- Voz: tarjeta `voice` («Texto a voz») ANTES del video: `{"kind":"voice","mode":"lineas","lines":"{{steps.guion}}","path":"~/Pradera/videos/{{date}}-voz","saveAs":"voz","writes":true}`. Deja un audio por frase y devuelve `{archivos, duraciones, lineas, total, voz, idioma, aviso?}` (duraciones en segundos). Sin `connection` usa la voz que ya trae el equipo (Windows o macOS), sin configurar nada; con `connection` usa una conexión de IA de tipo «Voz» (suena más natural, necesita clave e internet). `voice` = nombre de la voz (opcional), `rate` = velocidad de −10 a 10. Para un solo audio suelto: `"mode":"texto","text":"…","path":"~/…/saludo.wav"`.
- Video narrado: en la tarjeta `video` pon `"voice":"{{steps.voz}}"`. Con `texto-cinetico` cada frase entra justo cuando empieza su audio, sus palabras aparecen repartidas a lo largo de la voz y la que se está diciendo va resaltada. La duración se calcula sola (suma de las voces + respiros): NO pongas `seconds` ni `params.lineas` (se usan las mismas frases que se narraron). Con las otras plantillas la voz suena igual, una frase tras otra, pero el dibujo no se sincroniza.
- Música: `"music":"generada"` + `"mood"` crea música de 8 bits por código (va con el pixel-art; cada ánimo tiene su tempo y su armonía). `"music":"archivo"` + `"musicFile":"~/…/tema.mp3"` usa un archivo del usuario (mp3, wav, m4a, ogg; si es más corto que el video, se repite). `musicGain` 0–1 (por defecto 0,5). Con voz, la música baja sola mientras se habla.
- Efectos: `"sfx":"si"` suma los sonidos que declara la escena (un barrido en cada cambio de frase o de movimiento de cámara, un «pop» por palabra, el tic del contador en `dato-grande`).

Cuándo narrar: explicaciones, consejos, noticias y anuncios (`texto-cinetico`). NO narres un `dato-grande` de 8 s ni una pieza de marca corta: ahí bastan música y efectos. Si el usuario no pide voz, ofrece música + efectos y pregunta por la narración.
Cómo elegir `mood`: `tranquilo` (consejos, bienestar, tutoriales, marca; el más seguro bajo una voz) · `alegre` (lanzamientos, ofertas, buenas noticias) · `tenso` (alertas, plazos, «ojo con esto») · `epico` (logros, cifras récord, cierres de campaña). Ante la duda, `tranquilo`.
Guion para voz: 4 a 6 frases de 5 a 9 palabras, escritas para decirse en voz alta (sin siglas raras ni cifras largas; los asteriscos de resaltado no se leen). Cada frase dura ~2 a 3,5 s hablada: 6 frases ≈ 20 s.
Límites del audio: la voz del equipo suena sintética (correcta para borradores y avisos; para publicar con mejor voz, una conexión «Voz»); si el equipo no tiene una voz en español la tarjeta lo avisa y explica cómo instalarla; máximo 40 líneas y 4.000 caracteres por línea; el video sigue topado en 120 s; en Linux no hay voz integrada (hace falta la conexión «Voz»). El MP4 lleva el audio en AAC 48 kHz estéreo.

Encadenar un video narrado (es la plantilla de fábrica «Tema → video narrado»): `llm` (guion, `saveAs:"guion"`) → `voice` (`lines:"{{steps.guion}}"`, `saveAs:"voz"`) → `video` (`"scene":"texto-cinetico","voice":"{{steps.voz}}","music":"generada","mood":"tranquilo","sfx":"si"`) → `notify` con `{{steps.video}}`.

GUION CON ESTILO (`scene:"guion"`, lo recomendado para anuncios, noticias y datos). Tres ejes que se combinan: ESTILO (la piel: paleta, fuentes empaquetadas, texturas, movimiento, sonido), FORMATO (la estructura de una escena: gancho, dato, oferta, lista…) y GUION (la lista de escenas con su duración). Todo se dibuja en Canvas y sale igual cada vez; la lista exacta de estilos, formatos, campos y límites está en la sección «GUION DE VIDEO» del contrato (se genera del catálogo: úsala, no la inventes).
- Tarjeta: `{"kind":"video","scene":"guion","guion":{"estilo":"neobrutalista","aspecto":"9:16","red":"reels","escenas":[{"formato":"gancho","dur":3,"datos":{"frase":"¿Pagas de más por *tu café*?"}},{"formato":"cta","dur":3,"datos":{"texto":"Pídelo *hoy*","accion":"Ver la oferta","donde":"tutienda.cl"}}],"audio":{"musica":{"genero":"percusion-anuncio"}}},"path":"~/Pradera/videos/{{date}}.mp4","saveAs":"video","writes":true}`. `estilo`, `aspecto` y `musica` de la tarjeta rellenan lo que el guion no traiga.
- Aspectos: 9:16 (reels, tiktok, shorts), 1:1, 4:5 (feed de LinkedIn) y 16:9. Lo que importa (texto, precios, botones) queda dentro de la zona segura de la red (`red`: reels, tiktok, shorts, linkedin, generico); los márgenes están en `media/video/zonas.json` y se pueden pisar con `zonas`.
- Un anuncio ya armado: `"formato":"anuncio-oferta"` (o `anuncio-gancho`, `anuncio-antes-despues`, `anuncio-beneficios`, `anuncio-cta`, `anuncio-problema-solucion`, `anuncio-testimonio`, `anuncio-lanzamiento`) con `"params":{"variante":6|15|30,"datos":{…}}`. 6 s = una idea; 15 s = estándar de redes (gancho en los primeros 3 s); 30 s = explicación, producto o prueba.
- OFERTA: exige `hasta` (fecha de término) y `condiciones`: son datos que da el usuario y se muestran siempre visibles. NUNCA los inventes ni escribas textos legales. La cuenta regresiva es dibujada (ilustrativa); el plazo real es `hasta`.
- Gráficos (`grafico-barras`, `grafico-linea`, `carrera-barras`): los datos entran como arreglos paralelos y del MISMO largo: `"etiquetas":["T1","T2","T3"],"valores":[120,150,180]` (en la carrera: `periodos` y `series:[{nombre, valores:[uno por periodo]}]`). Barras y carrera aceptan solo valores ≥ 0; la línea admite negativos. Los números vienen del usuario o de su Excel: JAMÁS los inventes (si no los tienes, pídelos). Un largo distinto falla con el motivo en español. `resalta` elige la barra o el punto destacado; `fuente` va al pie.
- Otros formatos del lote 2: `bento` (3 a 6 celdas con `titulo`, `valor`, `texto`), `problema-solucion` (el dolor, una cortina y la solución, con `prueba` opcional), `testimonio` (`cita` ≤140 car., `autor`, `cargo`, `resultado`, `estrellas`, foto tuya opcional: SOLO citas reales y autorizadas, nunca inventes personas) y `lanzamiento` (cuenta atrás dibujada `cuenta` 0–5, `producto`, `eslogan`, hasta 3 `atributos`, `fecha`). Pieles nuevas: `vidrio` (producto, datos), `vhs-retro` (lanzamientos, marca), `periodico` (noticia, testimonio), `neon` (datos, tecnología) y `editorial` (cifras, reportajes).
- Subtítulos: con `subtitulos:{"modo":"frase"|"palabra"}` y escenas con `voz`, además del MP4 se guarda un `.srt` con el mismo nombre (útil para LinkedIn y accesibilidad).
- Imágenes: solo las que el usuario te dé como ruta de archivo (campo `imagen`, `marca.logo`; png, jpg o webp, hasta 12 MB). No uses logos, marcas, personajes ni arte de terceros, ni imites la interfaz de una red social.
- Formatos con imagen (lote 0.17): `imagen-fondo` = la imagen del usuario a pantalla completa con un velo que sube lo justo para que el texto grande cumpla 4,5:1 (medido sobre la propia imagen), `texto`, `sub?`, `camara` (acercar, alejar, izquierda, derecha, arriba, abajo; lenta y determinista) y `velo` (abajo | completo). `captura` = una captura de pantalla dentro de un marco neutro (`marco`: ventana | tableta; sin logos), con `titulo`, `region` (la parte que se muestra, fracciones x,y,w,h), `foco` (zona resaltada a la que se acerca la cámara, fracciones de la captura completa), `zoom` 1–3 y `pie`. Sin `imagen` dibujan un degradado o una pantalla de ejemplo. Antes de usar una captura real, recórtala con `region` si trae datos personales, teléfonos, correos o direcciones.
- Música y efectos desde archivo (p. ej. hechos con ElevenLabs; ver el skill «ElevenLabs»): `"audio":{"musica":{"archivo":"~/…/musica.mp3","ganancia":0.25},"sfx":"off","efectos":[{"archivo":"~/…/caja.mp3","at":4.2,"ganancia":1}]}` (`at` = segundo del video completo). Narrar con otra voz: `"narrar":"si","narrarCon":"<id de la conexión de voz>"`.
- Sonido (todo sintetizado, sin audio de terceros): `audio.musica.genero` = `lofi` (calma, explicativo), `corporativo` (producto, LinkedIn), `percusion-anuncio` (ofertas, ganchos) o `chiptune` (con `mood`); los efectos (entrada, transición, énfasis, precio, cuenta) salen solos de las animaciones y del kit del estilo (`audio.sfx:"off"` los apaga).
- Voz y subtítulos: pon `voz` en las escenas que se narran y `"narrar":"si"` en la tarjeta; con `subtitulos:{"modo":"frase"|"palabra"}` aparecen por frase, sincronizados con la voz (la escena dura lo que dura su voz). Sin voz real, el tiempo se estima por lectura.
- Si algo pasa de los límites del formato se recorta y avisa; un guion inválido falla con el motivo en español: corrígelo y vuelve a emitir.
- Noticia: un `titular` (con `fuente`) → `dato` o `lista` (2–3 puntos) → `cta`; con `titular-cinta` o `suizo`. Beneficios: `gancho` → `lista` → `cta`.

ESCENA PROPIA — contrato. La página define `window.pradera = { duration?, setup?(), frame(t, i) }` y dibuja en `<canvas id="stage">` (el motor le pone el tamaño). `frame` recibe `t` en segundos (= cuadro / fps) y debe dibujar ese instante completo, sin depender de cuadros anteriores. Obligatorio:
- Determinista: nada de `Date`, `performance.now`, `Math.random`, `requestAnimationFrame` ni `setTimeout`. El azar sale de `PV.rng(semilla)`, `PV.hash2`, `PV.noise2`; todo movimiento es función de `t`.
- Sin red y sin archivos externos: la página corre aislada (se bloquea todo lo que no sea el propio .html). Nada de `<img src="http…">`, CDN ni fuentes remotas: texto con fuentes del sistema vía `PV.text.font("display"|"sans"|"serif"|"mono", px, estilo)`.
- Está disponible `PraderaVideo` (no hay que cargarlo), más `PV.env()` → `{width, height, fps, seconds, params}` con los `params` de la tarjeta.
- Sonido de la escena (opcional): `window.pradera.audio = () => ({ sfx: [{ at: 3.0, type: "whoosh" }, { at: 3.3, type: "pop", gain: 0.3 }], music: { mood: "tranquilo", seed: 7 } })`. `at` en segundos; tipos: `whoosh` (cambio de escena), `pop` (aparece un texto), `tick` (contador), `rise` (antes de un momento fuerte), `hit` (remate). Solo suenan si la tarjeta lleva `"sfx":"si"`; la música de la escena se usa si la tarjeta no pide otra. La escena no reproduce audio por su cuenta (nada de `<audio>` ni `AudioContext`).

Lo que trae `PraderaVideo` (PV):
- `new PV.PixelStage({canvas, viewW:270, viewH:480})`: mundo pixel-art en baja resolución (486x864; en reposo se ve la ventana central) compuesto sin suavizado. `stage.add({name, depth, static, draw(ctx, t)})`: `depth` 0 = plano del sujeto, mayor = más lejos (paralaje), `Infinity` = cielo, negativo (hasta −0.25) = primer plano; `static:true` se dibuja una sola vez. `stage.render(t, cam, rect?)`.
- Cámara `{x, y, zoom, dolly, roll}` y movimientos con nombre en `PV.timeline([{dur, move, title, subtitle, amount?}], {base: stage.camera({y})})` → `tl.at(t)` da `{index, shot, local, cam}`. Movimientos: `pullBack`, `pushIn`, `dollyZoom` (vértigo: el sujeto no cambia, el fondo crece), `craneUp`, `pan`, `hold`.
- Dibujo (`PV.draw`, coordenadas del mundo): `sky` (degradado tramado), `sun`, `disc`, `stars`, `water` (reflejos animados), `hills` + `ridge`, `cloud`, `pine`, `tree`, `cabin`, `house`, `lighthouse` (haz giratorio), `smoke`, `grass`, `fireflies`, `birds`, `speckle`, `rect`. Paletas: `PV.palette("atardecer"|"noche"|"amanecer")`.
- Interfaz en alta resolución (`PV.hud`): `viewfinder` (esquinas, REC que parpadea, contador, etiqueta "MOVE 01"), `title` (título en mayúsculas + subtítulo en cursiva con entrada y salida), `split` (pantalla dividida arriba/abajo con etiquetas), `tag`, `progress`. Utilidades: `PV.ease.*`, `PV.span(t, a, b)`, `PV.lerp`, `PV.clamp`, `PV.mix`, `PV.text.fit/wrap/list/number`.

Ejemplo mínimo completo (un faro de noche con tres movimientos de cámara, 9 s):

```html
<!doctype html><html><body style="margin:0"><canvas id="stage"></canvas><script>
const PV = PraderaVideo, D = PV.draw, E = PV.env(), P = PV.palette("noche"), seed = Number(E.params.semilla) || 3;
let stage, tl, g;
window.pradera = {
  duration: 9,
  setup() {
    const c = document.getElementById("stage"); g = c.getContext("2d");
    stage = new PV.PixelStage({ canvas: c, viewW: 270, viewH: 480, background: P.dark });
    const W = stage.worldW, H = stage.worldH;
    stage.add({ name: "cielo", depth: Infinity, static: true, draw: x => D.sky(x, W, H, { colors: P.sky, horizon: 470 }) });
    stage.add({ name: "estrellas", depth: Infinity, draw: (x, t) => D.stars(x, W, H, { seed, t, maxY: 430, color: P.star }) });
    stage.add({ name: "luna", depth: 30, static: true, draw: x => D.disc(x, 300, 330, 22, P.sun, { glow: P.sun2 }) });
    stage.add({ name: "mar", depth: 3, draw: (x, t) => D.water(x, 0, 470, W, H - 470, { t, seed, colors: P.water, sunX: 300 }) });
    stage.add({ name: "costa", depth: 0, static: true, draw: x => D.hills(x, { y: 560, amp: 14, seed, color: P.near, rim: P.mid }) });
    stage.add({ name: "faro", depth: 0, draw: (x, t) => D.lighthouse(x, 215, 566, 60, { t, light: P.light, dark: P.dark }) });
    stage.add({ name: "pasto", depth: -0.15, height: 1040, draw: (x, t) => { D.hills(x, { y: 680, amp: 8, seed: seed + 1, color: P.grass[0] }); D.grass(x, { y: 682, t, seed, colors: [P.grass[0], P.grass[1]] }); } });
    tl = PV.timeline([
      { dur: 3, move: "pushIn", title: "Un faro", subtitle: "dibujado en código" },
      { dur: 3, move: "dollyZoom", title: "Dolly zoom", subtitle: "el mar se viene encima", amount: 0.6 },
      { dur: 3, move: "craneUp", title: "Crane up", subtitle: "y la cámara sube" },
    ], { base: stage.camera({ y: 500 }) });
  },
  frame(t) {
    const s = tl.at(t), full = { x: 0, y: 0, w: E.width, h: E.height };
    stage.render(t, s.cam, full);
    PV.hud.viewfinder(g, full, { t, fps: E.fps, label: "MOVE 0" + (s.index + 1), accent: P.accent });
    PV.hud.title(g, full, { title: s.shot.title, subtitle: s.shot.subtitle, local: s.local, dur: s.shot.dur, color: P.ink, accent: P.accent });
  },
};
</script></body></html>
```

Para una escena que no es pixel-art (texto, gráficos) dibuja directo en el lienzo con el contexto 2D usando `E.width` y `E.height` como medidas y `u = E.width / 1080` como unidad, igual que hacen `texto-cinetico` y `dato-grande`. Si la escena no tiene `<canvas id="stage">` se captura el DOM por pantallazos: funciona, pero es mucho más lento; prefiere el lienzo.

## Dirigir el video (0.21): no siempre las mismas paletas

Un guion trae un `estilo` (punto de partida) y, opcionalmente, una `direccion` que lo sobreescribe. La tarjeta **Director de video** (`kind:"director"`, `op:"video"`) hace esto sola con IA a partir de un tema o de datos y VALIDA el resultado contra el motor (hasta 2 reintentos; si falla, cae a una dirección segura derivada del tema y avisa). Úsala para piezas con contenido propio (una noticia, un dato); para un anuncio con datos fijos sigue sirviendo la plantilla. `tripulacionPreset` elige quién dirige: `"luna-primero"` (por defecto: modelo barato de la conexión del bot que sube si falla) o `"tripulacion-claude"` (Fable guion/arte/cámara, Opus anima las simulaciones, Sonnet el resto, por el CLI de Claude): úsala solo cuando se pida calidad máxima, porque consume cupo de Claude (si no hay cupo baja sola a la escalera del bot).

Cuándo cada cosa:
- **Paleta** `{fondo, texto, acento, acento2?, fondo2?, tenue?}` en #hex: por el ánimo del tema (tecnología = fondos oscuros y acentos fríos; salud o comida = claros y cálidos; urgencia = contraste alto con un acento rojo o amarillo). El motor GARANTIZA contraste: si el texto no llega a 4,5:1 contra el fondo (o un acento a 3:1) ajusta su luminosidad y lo anota en `ajustes`; no falla ni sale ilegible. `paletaDesde:"imagen"` saca los colores dominantes de la imagen principal del guion.
- **Tipografía** `{titular, cuerpo}` SOLO de las familias que trae Pradera (el catálogo del contrato las lista); titular condensado (Anton, Archivo Black) para golpe, serif (Instrument Serif) para tono editorial, monoespaciada para datos y código.
- **Ritmo** `calmo | medio | rapido`: calmo para explicar (escenas más largas, más aire), rápido para vender o noticias de último minuto. Cambia duraciones, escalonado de palabras y transiciones.
- **Transición** por defecto y por escena: corte, fundido, barrido, empuje, zoom, flash, whip-pan. Pocas y coherentes: una por video, y un cambio fuerte (zoom o flash) solo en el giro de la historia.
- **Cámara** por escena (cualquier formato): acercar para tensión, alejar para revelar, izquierda/derecha para recorrer, `orbita` para calma, `sacudida` leve para impacto.
- **Luz** sobre imágenes de fondo: `velo` abajo si el texto va abajo, completo si va al centro; `tinte` para dar clima (cálido, frío); `viñeta` y `grano` para peso; `desenfoqueFondo` cuando el texto manda.
- **Fondo** `liso | degradado | malla | patron | imagen`, y `semilla`: mismo guion + misma semilla = mismo video.

Imágenes del Director: el plan trae `imagenes:[{escena, prompt}]` (máx. 3; cada una tarda ~1 minuto en «Imagen local» y se genera de a una). El `prompt` va en INGLÉS, con encuadre, lente, iluminación, ánimo y paleta coherente con la dirección; sin texto escrito, sin logos, sin marcas, sin personas reales. Las rutas ya generadas entran a la tarjeta de video en `imagenes` (`[{escena, archivo}]`); la escena que se quede sin imagen dibuja el fondo del estilo.

### Presentador y avatar

`guion.presentador {imagen, posicion: izq|der|centro|esquina, marco: circulo|tarjeta|sin-marco}` agrega un personaje a todas las escenas con `voz`; el formato `avatar {imagen, posicion, marco, texto?, sub?}` lo pone en grande. El personaje respira, se balancea y un aro de ondas reacciona a la AMPLITUD del audio real de la escena; con `subtitulos.modo:"palabra"` aparecen los subtítulos palabra a palabra. **No es sincronía de labios**: es un presentador animado por la amplitud. No lo vendas como un humano hablando. La imagen puede ser una ilustración hecha con la tarjeta «Imagen local» (personajes originales, nunca de marcas ni de terceros).

## Herramientas de composición (0.22): armar piezas dinámicas desde cero
Además de los formatos de siempre hay once formatos de composición (cada uno con sus campos y límites en el catálogo del contrato): `lamina` (composición grande con cámara virtual 2D que la recorre por zonas), `dividida` (2 o 3 franjas, cada una con su formato, imagen, personaje o texto), `comparador` (antes/después con divisor que barre), `terminal` (se teclea, con etiquetas de color), `contador`, `progreso`, `tabla-barras`, `tira-film`, `tarjeta-codigo`, `ventana-app` (captura con marco y fondo desenfocado) y `paisaje` (pixel art: bosque con follaje de onda viajera, río con agua en 6 capas).
Por escena: `"golpes":[{"de","a","que"}]` (segundos, o cuadros con `"22f"`; el motor los respeta al cuadro; con `impacto`, `flash` o `pulso` la cámara da un golpe) y `"atmosfera":{hora, clima, luz, luna, bucle, cambios}`. En `direccion`: `casa` (brutalista | brillo | collage | vector) y `atmosfera`. Subtítulos: `{"modo":"frase","estilo":"caja|contorno|sombra","palabras":3,"adelanto":0.2}` (2 a 4 palabras con la clave resaltada, 150-250 ms antes de la voz).
Tarjeta `video` con `"hoja":"si"`: deja `<video>-hoja.jpg` y las métricas del video en `{{steps.<saveAs>Hoja}}` (video quieto, texto cortado o fuera de zona, contraste, personajes superpuestos o cortados, peso por segundo). La tasa de bits es de ~6,5 Mbit/s a 1080x1920 (≈4 MB cada 5 s).
Formato `simulacion` `{idea, codigo?, rotulo?, estilo?: 2d|3d}`: recreación por código del mecanismo de la noticia (el gancho). `codigo` es el cuerpo de `dibujar(ctx, t, w, h, paleta, azar)` (3d: `dibujar(THREE, escena, camara, t, w, h, paleta, azar)`), función pura de t; corre aislado (iframe sandbox + Worker, sin red, sin eval, tope de 50 ms por cuadro) y si falla se dibuja el rótulo en grande. Lo pide el Director de arte cuando el dossier trae «Idea de recreación»; no lo escribas a mano salvo que el usuario lo pida.
Para dirigir una pieza completa lee el skill **Dirección de video**; para describir imágenes, **Dirección de imagen**; para personajes, **Animación de personajes** e **Historias con personajes**.
