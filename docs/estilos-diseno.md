# Pradera — catálogo de estilos de diseño y arquitectura de temas

Investigación (solo lectura, sin tocar código). Fecha: 2026-11-16. Autor: Kurisu (investigación).
Alcance: A) mundo 3D, B) interfaz, C) escenas de video, D) arquitectura de "tema", E) recomendación.

## 0. Punto de partida verificado en el repo

| Hecho | Dónde | Consecuencia |
|---|---|---|
| Colores del mundo hardcodeados: `INK` (tinta del contorno), `DAY`, `NIGHT` (cielo, niebla, luces, brillo) | `webview/world.ts:28-30` | Primer candidato a leerse de un tema. |
| Rampa toon de 3 tonos (150/215/255) | `webview/world.ts:83-84` | Rampa = array; cambiarla por tema es trivial. |
| Cielo = esfera con shader de 2 colores + estrellas + nubes | `webview/world.ts:107-131` | Parametrizable sin tocar modelos. |
| `setNight` ya intercambia paletas completas en caliente | `webview/world.ts:133-144` | El patrón "preset → aplicar" ya existe; un tema es lo mismo con más campos. |
| Conversión PBR→toon por material al cargar el GLB (`toon()`) y contorno por casco invertido (`outlineMat`/`addOutline`) | `webview/world.ts:148-175` | El punto donde se decide el estilo de material es UNO: se cambia la fábrica, no los modelos. |
| Materiales con nombre semántico: `grass*`, `sand`, `leaf_a..d`, `rock_a..c`, `water`, `tint_*` (recoloreable por actor), `glow_*` (emisivo) | `blender/gen.py:513-514, 759, 956-961` | Estaciones y biomas se hacen recoloreando por nombre, sin regenerar GLB. |
| Modelos `media/models/{samoyedo,gata,robot,scene}.glb` con armadura y clips | `media/models/`, `blender/gen.py` | Estilos que cambian GEOMETRÍA (voxel, low-poly real) tocan Blender y animación: caros. |
| UI con tokens propios en `:root` (`--ink --acc --vio --card --r --shadow --font --display`), sin `--vscode-*`; fondo del editor fijo claro `#f4f0e9`; `body.night` solo ajusta un par de reglas | `media/webview.css:1-8`, `media/editor.css:2`, `media/webview.css:199` | La UI es "siempre clara y pastel": en VS Code oscuro desentona. Hay base de tokens, falta variante oscura y modo nativo. |
| `backdrop-filter: blur` ya se usa en botones/popovers sobre el canvas WebGL | `media/webview.css` (`.btn`, `.pop`) | Riesgo de rendimiento ya presente; los estilos "glass" lo agravan. |
| CSP del webview: `font-src ${cspSource}`, sin CDN | `src/panel.ts:218` | Las fuentes de los temas van EMPAQUETADAS (`media/fonts/*.woff2`); nada de Google Fonts por URL. |
| Host ya escucha cambios de configuración `pradera` | `src/panel.ts:41` | Una setting `pradera.tema` encaja sin infraestructura nueva. |
| Escenas de video: canvas 2D 1080x1920, parámetro `colores {fondo,texto,acento,tenue}`, `paleta` (camara-pixel), `T.font("display"/"mono"/"sans")`, `PV.PALETTES`, `PV.mix`, `PV.css`, `PV.rng` | `media/video/escenas/*.html`, `media/video/pradera-video.js:89-111,503-547` | Los colores YA son parametrizables por escena; falta unificarlos con mundo/UI y añadir tipografía y decorado. |
| VS Code: el `body` del webview recibe `vscode-light` / `vscode-dark` / `vscode-high-contrast`, `data-vscode-theme-id` y variables `--vscode-*` (+ `--vscode-editor-font-family/size/weight`) | https://code.visualstudio.com/api/extension-guides/webview | Se puede seguir el tema del IDE sin código nuevo en el host. |

Regla de licencias (pedido del dueño): solo recursos propios o de licencia libre. Todo estilo de abajo se construye con código, shaders y texturas procedurales propios; las referencias son INSPIRACIÓN de look, nunca fuente de personajes, arte o assets. Tipografías: la mayoría de Google Fonts son OFL (hipótesis razonable, NO verificada familia por familia; verificar antes de empaquetar).

---

## A. Mundo 3D

Principio: **el estilo vive en la fábrica de materiales, la paleta, cielo/luces y una cadena opcional de post-proceso**; el GLB no cambia. Solo "voxel real" y "low-poly real" exigen modelos nuevos.

### A1. Anime cel (actual) — baseline
- Rampa de 3 tonos + contorno de casco invertido violeta oscuro + cielo pastel. Estilo de marca.
- Referencias de técnica: [OutlineEffect de three.js](https://threejs.org/docs/pages/OutlineEffect.html) (alternativa por post-proceso, solo WebGLRenderer), [Three.js From Zero — NPR](https://masterallarts.pages.dev/learn/threejs-from-zero/s4-09-stylized-npr/).
- Implementación: ya está; sacar `INK`, `ramp`, `DAY/NIGHT` a `theme.world`.
- Costo: bajo (refactor). Riesgo: ninguno nuevo.

### A2. Neón nocturno (synthwave / cyber)
- Escena oscura, contornos de color emisivo por bot, suelo con grilla, brillo en ojos y ventanas.
- Referencias: estética synthwave/outrun (genérica, sin copiar obras); bloom oficial: [UnrealBloomPass](https://threejs.org/examples/#webgl_postprocessing_unreal_bloom).
- Implementación: paleta tipo `NIGHT` más extrema; contorno `INK` → color por actor (`tint_*`); `glow_*` con `emissiveIntensity` alto; `UnrealBloomPass` a media resolución; grilla procedural en canvas; sol sintético en el shader del cielo.
- Costo: bajo-medio (la parte nocturna existe). Riesgo: bloom a pantalla completa cuesta GPU → media resolución y desactivable; etiquetas CSS2D sobre fondo vivo → chip con fondo sólido.

### A3. Estaciones del año (modificador, no estilo)
- Primavera/verano/otoño/invierno sobre el MISMO mundo: cambian follaje, suelo, cielo, partículas.
- Implementación: tabla `recolor` por prefijo de material (`leaf_*` → naranja/rojo en otoño, blanco-azulado en invierno; `grass*` → amarillo/blanco; `water` → hielo en invierno) aplicada en `toon()` (`world.ts:148-158`); partículas con `THREE.Points` (pétalos, hojas, nieve) reutilizando el patrón de `drops`/`emit`; niebla y luz del tema.
- Costo: bajo-medio. Riesgo: bajo (recolor + ≤300 puntos). Ventaja: ortogonal — estilo × estación multiplica el catálogo sin multiplicar trabajo.

### A4. Biomas (playa, nieve, desierto, espacio): recolor primero, geometría después
- Mismo terreno `scene.glb` con otra piel (arena, nieve, roca marciana) y cielo/partículas propias.
- Referencias: skills internas `biome-worlds` y `blender-environment-kits` (para la versión geométrica); props libres: [Kenney, CC0 verificado](https://kenney.nl/support).
- Implementación en dos etapas. Etapa 1 (barata): recolor por nombre (`grass`→`sand`/`snow`/regolito, `water`→turquesa o hielo), cielo (espacio: negro + planeta/anillos como esferas, sin niebla ni nubes), partículas (nieve, polvo, meteoritos). Etapa 2 (cara): parametrizar `build_scene(col)` de `gen.py` (cactus/palmeras/cristales en vez de árboles) y exportar `scene_<bioma>.glb`.
- Costo: etapa 1 bajo-medio; etapa 2 alto (un GLB por bioma + QA de `free()`/`fg_clear()` que ubican bots). Riesgo: peso del `.vsix`.

### A5. Low-poly facetado
- Caras planas visibles, sin contorno (o muy fino), paleta corta, luz dura.
- Referencias: Kenney (CC0); [Quaternius](https://quaternius.com/) (CC0 1.0, dominio público: verificado en los paquetes oficiales; ver `media/models/quaternius/LICENSE-CC0.txt`).
- Implementación: `flatShading: true` en material estándar/Lambert, sin `gradientMap`. Los modelos actuales son suaves (`ico_data`, normales suavizadas): el facetado sobre malla densa se ve ruidoso; para verse bien hay que decimar en Blender (`*_low.glb`) y re-verificar skinning.
- Costo: bajo (flat shading sobre malla actual) a medio-alto (variante decimada con rig intacto). Riesgo: look pobre con la malla actual; pesos de skin se deforman.

### A6. Plastilina / clay (stop-motion)
- Materiales mate con huella de dedos, luz suave y animación "a saltos" (12 fps) que imita stop-motion.
- Referencias: look de animación stop-motion con plastilina (estilo general, sin copiar estudios ni personajes); [`bumpMap` de MeshStandardMaterial](https://threejs.org/docs/#api/en/materials/MeshStandardMaterial.bumpMap).
- Implementación: `MeshStandardMaterial` rugosidad 0.85-1, bump/normal de ruido generado en canvas (cero assets), sin contorno o del mismo tono más oscuro, luz hemisférica alta + sombra suave; cuantizar el tiempo del `AnimationMixer` a pasos de 1/12 s (el truco de stop-motion más barato y el que más carácter da).
- Costo: bajo-medio. Riesgo: rendimiento bajo (PBR sin post); 12 fps puede parecer lag → opcional y bien nombrado.

### A7. Pixel-art 3D
- Misma escena 3D renderizada a baja resolución con vecino más cercano, bordes de 1 px y paleta limitada.
- Referencias: [ejemplo oficial three.js "post processing - pixelation" (RenderPixelatedPass, bordes de 1 px por normales y profundidad)](https://threejs.org/examples/webgl_postprocessing_pixel.html). La plantilla de video `camara-pixel` ya trabaja pixel-art → coherencia entre superficies.
- Implementación: `RenderPixelatedPass(pixelSize 3-4)` + opcional cuantización a 16-32 colores o 4 tonos "Game Boy"; desactivar `outlineMat` y dejar que el pase dibuje bordes; etiquetas CSS2D quedan nítidas.
- Costo: bajo-medio. Riesgo: mejora rendimiento (menos píxeles); legibilidad de actores pequeños → mantener `ring` y chips.

### A8. Acuarela / pintado
- Manchas suaves, bordes difusos oscurecidos, textura de papel.
- Referencias reales: [Susurrus — mundo acuarela con Three.js y shaders (Codrops, 2026-04)](https://tympanus.net/codrops/2026/04/24/susurrus-crafting-a-cozy-watercolor-world-with-three-js-and-shaders/); [On Crafting Painterly Shaders (Maxime Heckel)](https://blog.maximeheckel.com/posts/on-crafting-painterly-shaders) (Kuwahara); [Kuwahara generalizado, referencia GLSL traducible](https://godotshaders.com/shader/generalized-kuwahara/).
- Implementación: pase Kuwahara (radio 3-4) + textura de papel multiplicada + oscurecido de bordes con Sobel (three.js incluye `SobelOperatorShader`); sin hull; pigmentos desaturados.
- Costo: ALTO (shader propio; la búsqueda no halló ejemplo three.js plug-and-play). Riesgo: el más caro en GPU (muestreo múltiple a pantalla completa × DPR 2); mitigar con resolución media o "render de calidad solo al pausar". No va en la primera tanda.

### A9. Papel recortado (paper craft)
- Capas planas con sombra nítida, grano de papel, borde claro tipo corte.
- Implementación: rampa de 2 tonos casi plana, contorno claro (crema) y grueso con el hull existente, sombras duras (`shadow.radius` bajo), grano como overlay CSS (`mix-blend-mode: multiply`, `pointer-events:none`), cielo en bandas planas.
- Costo: bajo-medio (todo parámetro + un overlay). Riesgo: los personajes siguen teniendo volumen 3D ("paper-toon", no recortes reales).

### A10. Voxel
- Todo hecho de cubos; referencia de género (juegos de voxel), sin copiar assets.
- Implementación real: re-voxelizar con Remesh en Blender pierde pesos de skin (habría que transferirlos con Data Transfer y re-verificar los clips por bot); voxelizar en runtime con `InstancedMesh` rompe la animación esquelética. Solo terreno/props estáticos son baratos.
- Costo: ALTO para personajes, medio solo-escenario. Riesgo: retrabajo de rig y peso en triángulos. **Descartar para bots**; el efecto "bloque" se aproxima con A7.

### Extras baratos (no estaban en la lista)
- **Plano técnico / blueprint**: fondo azul oscuro, líneas cian, relleno = color de fondo, solo contorno de hull. Casi gratis y coincide con la identidad de automatización. Costo bajo.
- **Diorama inclinado (tilt-shift)**: cámara casi cenital, desenfoque de bordes falso, colores saturados. Costo bajo-medio.
- **Lápiz/boceto**: [Sketchy Pencil Effect (Codrops)](https://tympanus.net/codrops/2022/11/29/sketchy-pencil-effect-with-three-js-post-processing/). Costo medio-alto; descartable por ahora.

---

## B. Interfaz (paneles, editor de flujos, etiquetas)

VS Code expone `body.vscode-light|vscode-dark|vscode-high-contrast`, `data-vscode-theme-id` y variables `--vscode-*` ([doc oficial](https://code.visualstudio.com/api/extension-guides/webview), verificada). Hoy la UI es fija en claro pastel y no consume nada de eso.
Catálogo base: skill `ui-ux-pro-max` (consultas a `styles.csv` y `typography.csv` ejecutadas el 2026-11-16). Fuentes: empaquetar woff2 (CSP sin CDN).

| # | Estilo | Descripción | Paleta / tipografía | Implementación | Costo | Riesgos |
|---|---|---|---|---|---|---|
| B1 | **Pradera pastel (actual)** | Tarjetas translúcidas, píldoras, naranja + violeta sobre crema. | `--acc #ff8a3d`, `--vio #7a5cff`; Segoe UI Variable (sistema). | Mover tokens de `:root` al tema y añadir variante oscura. | Bajo | Sin modo oscuro; `backdrop-filter` sobre WebGL. |
| B2 | **Nativo VS Code** | Hereda colores del IDE; se siente parte del editor. | `--vscode-editor-background`, `--vscode-foreground`, `--vscode-button-background`, `--vscode-focusBorder`; `--vscode-font-family`. | Tokens apuntando a `var(--vscode-*)` con fallback; alto contraste lo fuerza. | Bajo | Pierde identidad; mapear cada token de Pradera. |
| B3 | **Oscuro código (OLED / developer)** | Casi negro, acento verde "run", jerarquía por luminancia. | Skill: `#0F172A` fondo, `#1E293B/#334155` superficies, CTA `#22C55E`, texto `#F8FAFC`; par **JetBrains Mono + IBM Plex Sans** (o Fredoka + Nunito si se quiere amable). | Variante dark de tokens; `color-scheme: dark`. | Bajo | Validar ≥4.5:1 en etiquetas chicas. |
| B4 | **Neobrutalista** | Bordes negros gruesos, sombras desplazadas sin blur, colores planos. | Skill: `#FFEB3B #FF5252 #2196F3` + borde `#000`, `border:3px solid`, `box-shadow:5px 5px 0 #000`; **Space Mono**. Skill: WCAG AAA, rendimiento excelente, complejidad baja. | Tokens `--border-w`, `--shadow-offset`; sin `backdrop-filter`. | Bajo | Estridente en uso largo; ideal para nodos del editor de flujos. |
| B5 | **Clay UI** | Tarjetas "hinchadas" pastel con sombra interior y rebote. | Skill: Peach `#FDBCB4`, Baby Blue `#ADD8E6`, Mint `#98FF98`, Lilac `#E6E6FA`; radio 16-24 px, `cubic-bezier(.34,1.56,.64,1)`; Varela Round + Nunito Sans. | Mismos tokens + sombra doble; combina con A6. | Medio | Skill avisa: asegurar 4.5:1 (pastel sobre pastel falla). |
| B6 | **Glass / liquid glass** | Paneles translúcidos con desenfoque sobre el mundo. | Skill: `rgba(255,255,255,.1-.3)`, `backdrop-filter: blur(15px)`, borde 1 px translúcido. | Ya parcial en `.btn/.pop`. | Medio | Blur sobre canvas WebGL animado se recalcula por frame; ofrecer "reducir efectos"; en claro usar `rgba(255,255,255,.8)` (regla del skill). |
| B7 | **Terminal / CRT / cyberpunk** | Monoespaciada, verde/magenta sobre negro, scanlines opcionales. | Skill: `#00FF00 #FF00FF #00FFFF` sobre `#0D0D0D`; **Share Tech Mono + Fira Code**. | Tokens + `::before` de scanlines (`repeating-linear-gradient`). | Bajo | Skill: accesibilidad limitada; glitch/scanlines apagables con `prefers-reduced-motion`. |
| B8 | **Pixel 8-bit UI** | Bordes escalonados por `box-shadow`, tipografía pixelada. | Skill: `Press Start 2P`, `image-rendering: pixelated`, paleta NES. | Tokens + bordes de 4 px; combina con A7. | Bajo-medio | Legibilidad: fuente pixelada solo en títulos cortos, nunca en texto corrido ni código. |
| B9 | **Papel / E-Ink** | Fondo crema, tinta casi negra, bordes 1 px, sin gradientes ni sombras, serif. | Skill: `#FDFBF7`, `#1A1A1A`, borde `#E0E0E0`, transiciones `none`; Lora + Raleway o Caveat + Quicksand. | Tokens sin sombra/blur, ruido sutil opcional. | Bajo | Poco "wow"; excelente para docs, chat y notas. |
| B10 | **Bento (layout)** | Mosaico modular de tarjetas de distinto tamaño. | Skill: `#F5F5F7`, `#FFFFFF`, texto `#1D1D1F`, `grid`, radio 20 px. Tendencia: [Line25](https://line25.com/articles/web-design-trends-2026/) (blog, opinión). | Es layout más que color: vista resumen de bots/flujos; reutiliza tokens de cualquier tema. | Bajo | Más trabajo en CSS que en el tema; empezar por la pantalla de inicio. |
| B11 | **Blueprint** | Azul de plano, líneas cian, rejilla. | Paleta propia (no está en el skill); JetBrains Mono. | Tokens + fondo de grilla; combina con el mundo "plano técnico". | Bajo | Medir contraste cian sobre azul. |

Notas:
- Cada tema de UI declara `claro` y `oscuro`; con `modo: "auto"` se elige según `body.vscode-dark|light`. `vscode-high-contrast` fuerza B2 siempre.
- Editor de flujos: nodos se benefician de bordes marcados (B4, B7, B11); paneles de lectura y chat, de estilos calmados (B2, B9).
- Etiquetas CSS2D del mundo: fondo sólido del tema, no translúcido, para leerse sobre cualquier estilo 3D.
- Reglas del skill para todos: contraste 4.5:1, foco visible (hoy `outline:2.5px solid var(--vio)`), `prefers-reduced-motion`, sin emojis como iconos, transiciones 150-300 ms.

---

## C. Escenas de video

Base: `camara-pixel`, `texto-cinetico`, `dato-grande` (canvas 2D 1080x1920, parámetros de color, `T.font(rol)`). Un tema de video hace que la MISMA plantilla se vea distinta (colores, tipografía, decorado, ritmo/sonido) y habilita 2-3 plantillas nuevas. Las fuentes de tendencias son blogs de agencias (opinión, no medición); coinciden en que la tipografía cinética es la más repetida porque el video corto se ve sin sonido, y en diseñar vertical primero ([autoae](https://autoae.online/blog/motion-graphics-trends-2026), [Digital Silk](https://www.digitalsilk.com/web-design/web-trends/kinetic-typography/)).

| # | Estilo | Descripción | Implementación | Costo | Riesgos |
|---|---|---|---|---|---|
| C1 | **Tipografía cinética (existe)** | Frase por frase, palabra resaltada, sincronizada con voz. | `texto-cinetico.html`; el tema aporta `colores`, fuente `display`, decorado. | Bajo | Ninguno nuevo. |
| C2 | **Terminal** | Comandos que se escriben, cursor, log; natural para "bots que ejecutan automatizaciones". | Plantilla nueva `terminal.html`: máquina de escribir con `T.font("mono")`, prompt, verde/ámbar, `tick`/`pop` de `pradera-audio.js`. | Bajo | Texto chico en vertical: mínimo ~40 px a 1080 de ancho. |
| C3 | **Bento / tarjetas** | Mosaico de tarjetas en cascada, cada una con un dato. | Plantilla nueva `bento.html` reutilizando contador y barras de `dato-grande`; limitar a 4-6 tarjetas. | Medio | Layout dinámico según cantidad. |
| C4 | **Glass** | Tarjetas esmeriladas sobre manchas de color en movimiento. | Fondo de blobs con `PV.fbm`; en canvas 2D no hay `backdrop-filter`: precalcular el fondo desenfocado una vez y reusarlo. | Medio | Blur por cuadro es lento en el render con puppeteer. |
| C5 | **Retro / VHS / CRT** | Scanlines, aberración cromática, ruido, timestamp. | Capa de post sobre el canvas final con ruido determinista (`PV.rng`); coherente con B7. | Bajo-medio | Mantener determinismo por semilla (regla ya vigente en `camara-pixel`). |
| C6 | **Cómic** | Semitono, globos de diálogo, viñetas que saltan, onomatopeyas. | Plantilla `comic.html`; halftone con `PV.bayer`; tipografía manuscrita empaquetada. | Medio-alto | Mucha composición; fuentes de cómic de terceros → verificar licencia. |
| C7 | **Neobrutalista** | Cajas con borde negro y sombra dura, texto enorme. | `texto-cinetico`/`dato-grande` con tema B4 (borde/sombra en cajas). | Bajo | Poco. |
| C8 | **Pixel-art (existe)** | `camara-pixel`. | Se enlaza con A7 y B8 → "familia pixel". | Bajo | Ninguno nuevo. |
| C9 | **Papel / editorial** | Fondo crema, serif, subrayados a mano. | Tema de colores + fuente serif. | Bajo | Contraste del acento sobre crema. |
| C10 | **Mundo 3D como escena** | Render del mundo con el estilo activo dentro del video. | Capturar WebGL con puppeteer: fuera del alcance de las plantillas 2D; fase posterior. | Alto | Rendimiento y determinismo. |

Regla: todo estilo renderiza determinista (semilla) y respeta el contrato de parámetros (`colores`, `paleta`, `segundos`, `firma`) para que la tarjeta `video` no cambie.

---

## D. Arquitectura de "tema" (un archivo, tres superficies)

### D1. Principio
Un tema es **datos, no código**: un JSON validable. Cada superficie tiene un intérprete pequeño. Agregar un estilo = un `.json`; solo se escribe código cuando aparece un `engine` de render genuinamente nuevo (p. ej. `painted`, `pixel`), y entonces sirve a todos los temas que lo usen.

### D2. Archivos propuestos
```
media/themes/<id>.json        # un archivo por tema (empaquetado en el vsix)
media/themes/_schema.json     # JSON Schema (el repo ya tiene schemas/ para plantillas)
media/fonts/*.woff2           # solo familias con licencia verificada
src/theme.ts                  # carga, valida, resuelve "extends", entrega a webview y a runner de video
webview/theme-world.ts        # aplica theme.world al World
webview/theme-ui.ts           # vuelca theme.ui a variables CSS y escoge claro/oscuro
media/video/pradera-video.js  # PV.theme(): colores/fuentes/decor del tema para las escenas
```
Configuración: `pradera.tema = { estilo: "anime-cel", modificador: "otono", modo: "auto" }`. El host (que ya escucha `onDidChangeConfiguration`, `src/panel.ts:41`) resuelve el tema y lo manda al webview por mensaje y al runner de video como `PRADERA_PARAMS.tema`.

### D3. Esquema de tokens (propuesta)
```jsonc
{
  "id": "neon-nocturno", "nombre": "Neón nocturno", "extends": "anime-cel",
  "modos": ["oscuro"],
  "world": {
    "engine": "toon",                        // toon | flat | clay | painted | pixel | blueprint
    "ramp": [90, 170, 255],                  // 2-4 tonos (hoy 150/215/255)
    "outline": { "mode": "hull", "color": "porActor", "thickness": 1.4 },   // hull | postprocess | none
    "sky": { "top": "#0a0620", "horizon": "#3b1d6e", "fog": "#1a1038", "stars": 0.95, "clouds": false },
    "light": { "hemiSky": "#8f9cff", "hemiGround": "#2a2350", "hemi": 0.5, "sun": "#9fb4ff", "sunI": 0.7, "glow": 2.2 },
    "recolor": { "grass": "#27134a", "leaf_*": "#ff2bd6", "water": "#00e5ff" },   // por nombre de material
    "post": [ { "pass": "bloom", "res": 0.5, "strength": 0.9 } ],
    "particles": { "kind": "none" },
    "stopMotionFps": 0, "pixelSize": 0, "pixelRatioMax": 2
  },
  "ui": {
    "tokens": {
      "claro":  { "ink": "…", "bg": "…", "card": "…", "acc": "…", "vio": "…", "line": "…", "ok": "…", "bad": "…" },
      "oscuro": { "ink": "…", "bg": "…", "card": "…", "acc": "…", "vio": "…", "line": "…", "ok": "…", "bad": "…" }
    },
    "radius": 14, "borderWidth": 1, "shadow": "soft | hard | none", "blur": 0, "density": "normal",
    "fonts": { "display": "Fredoka", "body": "Nunito", "mono": "JetBrains Mono" },
    "vscodeNative": false                    // true => tokens = var(--vscode-*)
  },
  "video": {
    "colores": { "fondo": "#14102a", "texto": "#fff7e6", "acento": "#ffcf4a", "tenue": "#3a2f6b" },   // mismo contrato de hoy
    "fuentes": { "display": "…", "sans": "…", "mono": "…" },
    "decor": "none | scanlines | halftone | grain | blobs",
    "ritmo": { "ease": "outBack", "mood": "chiptune" }       // conecta con pradera-audio.js
  }
}
```
Capas combinables: **estilo** (motor + paleta base) × **modificador** (estación/bioma: solo `recolor`, `sky`, `particles`, `light`, merge profundo) × **modo** (claro/oscuro/auto). 8 estilos × 4 estaciones × 4 biomas = 16 archivos, no 128.

### D4. Dónde cambia el código existente (mínimo)
1. `webview/world.ts:28-30`: `INK`, `DAY`, `NIGHT` se leen de `theme.world`.
2. `webview/world.ts:83-84`: `ramp` desde `theme.world.ramp`.
3. `webview/world.ts:148-175`: `toon()` pasa a fábrica por `engine` y aplica `recolor`; `addOutline` respeta `outline.mode/color`.
4. `webview/world.ts:107-144`: cielo/estrellas/nubes con parámetros del tema.
5. Post-proceso: hoy el render es directo; introducir `EffectComposer` SOLO cuando el tema declare `post`, para no pagar costo en el estilo base.
6. `media/webview.css` y `media/editor.css` (~20 KB y ~33 KB): mapear tokens de `:root` a `var(--pradera-*)` generadas por `theme-ui.ts`, añadir variante oscura; el fondo fijo `#f4f0e9` de `.ed-root` pasa a token. Cambio mecánico, laborioso por volumen de colores literales.
7. `media/video/pradera-video.js`: `PV.theme()`; cada escena usa `prm.colores || tema.colores || defaults` (hoy ya usa `prm.colores`: una línea por escena).

### D5. Cómo comprobar que "agregar un estilo es barato"
- Un tema que reutiliza un `engine` existente = 1 JSON + 0 líneas de código, validado por `_schema.json` dentro de `npm test` (ya hay pruebas de esquemas de plantillas).
- Prueba automática de contraste por tema (`ink` sobre `bg/card`, acento sobre fondo ≥4.5:1): falla el build si un tema no pasa (mitiga B5/B7/A2).
- Captura de referencia por tema y superficie con puppeteer (ya en el repo).

### D6. Riesgos de la arquitectura
- Sobre-ingeniería: el esquema es el objetivo; implementar por capas (1: `ui.tokens` + `world.ramp/sky/light/outline`; 2: `post`; 3: `video`).
- Un motor nuevo no es un tema: `painted` y `pixel` exigen código y medición; tratarlos como funcionalidades.
- Peso del `.vsix`: fuentes woff2 y GLB por bioma; máximo 3 familias nuevas en la primera tanda.
- Alto contraste de VS Code debe poder anular cualquier tema.

---

## E. Recomendación ordenada (construir primero)

Criterio: máximo cambio visible por mínimo código, riesgo de rendimiento bajo, coherencia entre superficies, licencia limpia (todo procedural o propio).

| Orden | Qué construir | Superficie | Por qué |
|---|---|---|---|
| 1 | **Sistema de tema (D) + modos claro/oscuro/nativo VS Code (B2 + B3) sobre la UI actual** | B (base de A y C) | Abarata todo lo demás y arregla un defecto real: la UI es siempre clara y desentona en VS Code oscuro. |
| 2 | **Neón nocturno (A2) + terminal/CRT (B7 + C2)** | A+B+C | Parte del `NIGHT` existente; da una identidad "dev/automatización" coherente en las tres superficies; la plantilla `terminal` encaja con la narrativa de los bots. |
| 3 | **Estaciones (A3) como modificador** | A | Multiplica el catálogo ×4 con recolor por nombre y partículas; riesgo mínimo. |
| 4 | **Pixel-art 3D (A7) + UI 8-bit (B8) + `camara-pixel` (C8)** | A+B+C | "Familia pixel": ya hay plantilla pixel; `RenderPixelatedPass` es oficial y renderiza menos píxeles (más rápido). |
| 5 | **Plastilina/clay (A6) + UI clay (B5)** | A+B | Look muy distinto del cel con PBR + ruido procedural + stop-motion 12 fps; encaja con samoyedo y gata. Vigilar contraste. |
| 6 | **Neobrutalista (B4 + C7) y Papel/E-Ink (B9)** | B+C | Casi gratis (tokens), rendimiento excelente, AAA según el skill; cubren "nodos marcados" y "lectura calmada". |
| 7 | **Biomas etapa 1 (A4: nieve, desierto/playa, espacio por recolor + cielo + partículas)** | A | Valor percibido alto con el mismo `scene.glb`. Etapa 2 (geometría) solo con demanda. |
| 8 | **Plano técnico / blueprint (A + B11)** | A+B | Casi sin costo (el contorno ya existe); refuerza la identidad de automatización. |

Plantillas de video nuevas tras el ítem 2: `terminal` (bajo), luego `bento` (medio). `cómic` solo con diseñador.

### Descartar (por ahora)
- **Voxel con personajes (A10)**: rompe skinning y clips; el efecto se aproxima con pixel-art 3D.
- **Acuarela (A8)**: la más cara en GPU y afinación, sin ejemplo three.js listo; reconsiderar como "solo al pausar" cuando exista el sistema de post.
- **Low-poly real (A5)**: exige decimar y re-rigguear; flat shading sobre la malla actual se ve mal.
- **Lápiz/boceto, cómic, mundo 3D dentro del video (C10)**: costo alto, retorno incierto.
- **Glass a pantalla completa (B6)**: no ampliar; revisar el `backdrop-filter` actual sobre el canvas y ofrecer "reducir efectos".

---

## F. Riesgos e incógnitas
- Nada se probó dentro de VS Code real (el checkpoint ya lo marca: seis lotes sin IDE). Los costos de rendimiento (bloom, pixelado, Kuwahara) son estimaciones por técnica, no mediciones en el webview: medir en el equipo más modesto antes de comprometer un estilo.
- Licencias: Kenney verificado CC0 ([kenney.nl/support](https://kenney.nl/support)); Quaternius y KayKit verificados CC0 (la licencia viaja junto a cada paquete en `media/models/`); tipografías OFL sin verificar una a una. Regla: propio o verificado, con el enlace de licencia guardado junto al archivo.
- Las referencias de tendencias son blogs comerciales: contexto, no evidencia de rendimiento ni retención.
- No se midió número de triángulos ni costo real de decimar los GLB (afecta A5/A10).
- No se revisó cómo `T.font` resuelve familias ni si el render con puppeteer puede cargar fuentes empaquetadas (dato necesario para el ítem 7 de D4).

## G. Plan B
Si hay que acotar a una sola entrega: ítem 1 (tokens de UI claro/oscuro/nativo) + ítem 3 (estaciones) + plantilla `terminal` de video. Es lo de menor riesgo y da variedad visible en las tres superficies sin post-proceso ni Blender.

## Fuentes (consultadas 2026-11-16)
- VS Code, webviews (temas, clases `vscode-*`, `--vscode-*`): https://code.visualstudio.com/api/extension-guides/webview
- three.js OutlineEffect: https://threejs.org/docs/pages/OutlineEffect.html
- three.js ejemplo de pixelado: https://threejs.org/examples/webgl_postprocessing_pixel.html
- Susurrus, acuarela con Three.js (Codrops): https://tympanus.net/codrops/2026/04/24/susurrus-crafting-a-cozy-watercolor-world-with-three-js-and-shaders/
- Painterly shaders / Kuwahara (Maxime Heckel): https://blog.maximeheckel.com/posts/on-crafting-painterly-shaders
- Generalized Kuwahara (GLSL de referencia): https://godotshaders.com/shader/generalized-kuwahara/
- Sketchy pencil (Codrops): https://tympanus.net/codrops/2022/11/29/sketchy-pencil-effect-with-three-js-post-processing/
- Kenney, CC0: https://kenney.nl/support · Quaternius (CC0): https://quaternius.com/
- Tendencias (blogs): https://line25.com/articles/web-design-trends-2026/ · https://autoae.online/blog/motion-graphics-trends-2026 · https://www.digitalsilk.com/web-design/web-trends/kinetic-typography/

## Lote 0.13.0 — lo que se construyó (2026-11-16)

- **Neón: bots translúcidos.** Causa real: el brillo (UnrealBloom, umbral 0,3) se aplicaba a TODA la escena, incluidos los bots; el contorno de casco claro (`#8ffff0`) de un bot chico es más angosto que el radio del halo, así que el resplandor lo cubría entero, y el cuerpo (luz violeta tenue × rampa 70/255) quedaba más oscuro que el halo. La gata (negro casi puro) no tenía nada que levantar. Arreglo declarativo y común a todos los modelos: `world.actors` = `{ fill, floor, outline, overPost }` (autoiluminación con el color propio —también el `tint_*` del usuario—, piso para los casi negros, contorno propio y bots dibujados DESPUÉS del brillo con un pase por capa: el mundo escribe su color, el bot solo profundidad y sombra, luego bloom, luego el bot encima). Archivos: `webview/world.ts` (`actorLook`, `setActorColor`), `webview/effects.ts` (`ScenePass`, `BloomStage`).
- **Motores de render declarados por el tema** (reutilizables): `world.render` `{ pixel, palette, dither }` (render a baja resolución, ampliación por vecino más cercano, paleta cerrada de ≤32 colores, tramado ordenado 4×4; `webview/pixel.ts` + `src/themeRender.ts`), `world.rampSmooth` (sombreado continuo mate), `world.shadow` `{ soft, intensity }` (sombra blanda VSM), `ui.skin` (`plain | pixel | clay`), `ui.pixelFont` (título con tipografía de píxeles propia, `webview/pixelfont.ts`), `video.paleta` (paleta de `camara-pixel`).
- **Etiquetas que no se enciman**: `webview/chipLayout.ts` (puro, probado) reparte las etiquetas CSS2D en pantalla: la más cercana a la cámara se queda, las demás se compactan (sin la línea de la plantilla) y, si aún chocan, suben con un hilo hasta su bot; con histéresis para no parpadear. Respeta el máximo de 5 etiquetas y la clase `.chip.off`.
- **Decisiones**: el pixelado va solo al lienzo 3D (las etiquetas y la UI son HTML, nítidas); en pixel-art la paleta cerrada manda sobre el color del bot (se lleva al más cercano de la paleta); con pixel activo el brillo no se combina (un motor de post a la vez); la tipografía 8-bit es propia (glifos 5×7 dibujados en este repo), el resto usa fuentes del sistema.
