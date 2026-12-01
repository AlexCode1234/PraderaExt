# Capa 3D (cámara real, 2.5D, estilos «anime» y «papel»)

Escena 3D para el video por código: three.js dentro de la página de render, mismo contrato `window.pradera.frame(t, i)`, determinista y cuadro a cuadro.

| Archivo | Qué es |
|---|---|
| `media/video/pradera-camara3d.js` | Rig de cámara: 18 movimientos + `fija`, funciones puras de `t` y semilla (Node y navegador). |
| `media/video/pradera-estilos3d.js` | Definición de los estilos, impact frame, líneas de velocidad, contorno de papel, planos 2.5D, validación. |
| `media/video/pradera-escena3d.js` | Dibujo (three.js): escena → textura con MSAA y profundidad → un pase de post → lienzo; espera a la GPU. |
| `media/video/escenas/capa3d.html` | Escena de fábrica. |
| `src/runner/capa3d.ts` | API de enganche (abajo). No toca `video.ts`. |
| `scripts/muestra-3d.mjs` | Muestra de 8,4 s (3 tomas) a 1920x1080. |

## Dentro de un guion (formato `capa3d`)
Una escena del guion con `formato: "capa3d"` se dibuja en el mismo video que las 2D (transiciones, subtítulos, sonido y marca normales). `datos` = `DatosCapa3d` (`src/runner/capa3d.ts`), validado por `revisarCapa3d` (`guion.ts`) y documentado al Director en `docCapa3d()`:
```json
{"formato":"capa3d","dur":3.6,"datos":{"estilo":"anime","camara3d":{"movimiento":"push-in-overshoot"},"impactos":[{"at":2,"cuadros":3}],
  "velocidad":{"modo":"radial","at":1.7,"dur":1},"modelo":{"id":"robot","clip":"celebrate","alto":3.6},"planos":[{"tipo":"forma","forma":"rect","color":"acento","cubrir":true,"capa":"fondo"}]}}
```
- Los tiempos de `impactos` y `velocidad` cuentan desde el inicio de la escena (sin la transición de entrada). Sin `camara3d` se usa la `camara` de la escena (2D o 3D); una cámara solo-3D en una escena 2D se cambia por su equivalente con aviso.
- El cuadro de WebGL entra al lienzo 2D por `readPixels` + `putImageData` (con `drawImage` el texto 2D posterior salía ±1 nivel distinto entre sesiones). Los textos 3D se registran como rectángulos para la hoja de contacto (texto cortado, zona segura, contraste).
- Los GLB viajan por `modelos3dDe` → `PRADERA_MODELOS` → `PV.preparar3d` → `PV.gltf3d`; three.js solo se carga si el guion trae alguna escena capa3d (`PRADERA_CAPA3D`).
- Costo: ~3-5× una escena 2D en render. La muestra mixta (13,4 s, 1080x1920, 4 escenas) se renderiza en ~21 s: `node scripts/muestra-mixta.mjs --det`.

## Enganche (escena 3D sola)
```ts
import { renderCapa3d, camara3dDe2d, impactosDeSfx, validarCapa3d, CAPA3D_LIBS } from "./capa3d";
const r = await renderCapa3d({ spec, out, width: 1920, height: 1080, fps: 30, audio });   // incrusta las librerías en el HTML
```
- Por ruta: sumar `CAPA3D_LIBS` a `VIDEO_LIBS` y `"capa3d"` a `VIDEO_SCENES` en `video.ts`; `params` = `Capa3dSpec`.
- Cámara 2D → 3D: `camara3dDe2d("acercar")` → `{ movimiento: "dolly-in" }` (`sacudida` → `mano-alzada` con intensidad 2,6).
- Golpes del plan de sonido → impact frames: `impactosDeSfx(plan.sfx)` (`hit` y `thud`).
- PC sin GPU: agregar `--enable-unsafe-swiftshader` a los argumentos de `launchBrowser` (Chrome ≥137 ya no cae solo al WebGL por software). La capa lo detecta (`window.pradera3d.software`) y baja MSAA y taps de desenfoque.

## Spec
`{ semilla?, tomas: [{ dur, estilo: "anime"|"papel", estiloParams?, fondo?, camara?, capas?, modelo3d? }], modelos?, imagenes? }`
- `camara`: `{ movimiento, intensidad (0-3), easing, mano (temblor extra 0-3), grados, punto, direccion, foco, apertura, puntos, objetivo, base: { fov } }`. Movimientos: `PraderaCamara3D.LISTA`.
- `capas` (2.5D): `{ tipo: imagen|texto|forma, capa: fondo|medio|frente | z, x, y, alto, ancho, cubrir, forma: rect|blob|colina|circulo|nube, color, color2, motivo, texto, imagen, balanceo }`. La escena mide 10 unidades de alto a la distancia del sujeto; `z` va como fracción de esa distancia (fondo -0,6, medio 0, frente +0,35).
- `modelo3d`: GLB de `media/models` (`robot`, `gata`, `samoyedo`) o de `modelos`; en «anime» pasa a `MeshToonMaterial` con contorno.
- «anime» `estiloParams`: `contorno {grosor,color}`, `tonos`, `dosesFps`, `impactos [{at,cuadros 2-4}]`, `velocidad {modo radial|lineal, at, dur, intensidad, centro, angulo, densidad, tinta}`.
- «papel» `estiloParams`: `borde`, `irregularidad`, `sombra {dx,dy,opacidad,desenfoque}`, `balanceo {grados,hz}`, `stopMotionFps`.
- Desenfoque (rack focus, `apertura > 0`): por profundidad en el pase de post, foco = `pose.foco`.

Prueba: `npm run test:capa-3d`.
