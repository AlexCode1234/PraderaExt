# Código y contenido de terceros en el kit de animación (PK)

## cth9191/animate — MIT
- Repositorio: https://github.com/cth9191/animate · commit `7e5eb56`. Nada de ese repo se ejecutó: se leyó y se portó a mano.
- Portado a `media/video/pradera-kit.js` (reescrito en ES5, nombres en español, estado del cuadro por `PK.cuadro` en vez de globales):
  - `plugins/animate/skills/animate/kit/core.js`: azar con claves (`mulberry32`, `hash`, `RNG`), curvas `EZ`, `ev`/`popS`, resortes en forma cerrada (`springEase`, `springMove`, `springTrack` → `resorte`, `mover`, `pista`), geometría (`ellipsePts`, `rrectPts`, `arcPts`, `xform`, `bbox`, `resample`, `subPath`, `pointAt`), trazo a mano (`wobble`, `trace`, `ink`, `paint`, `hatch`, `pencil`, `stipple`, `grain`), `burst`, `star4`, `camera`.
  - `kit/morph.js`: remuestreo por ángulo (`byAngle`) y mezcla de color (`mixHex`) → `PK.morph`, `PK.mezclaColor`.
  - `styles/cut-paper/kit.js`: paleta `PAL`, `torn`, `cut` (→ `PK.papel.recorte`; el grano pasó a una baldosa de patrón para caber en 50 ms por cuadro), `pat.*`, `face`, `spark` (la chispa), `person`, `hand`, `clock`, `cat`, `mug`, `plant`, `books`, `tag`.
  - `grammar/FRAME.md` y `craft.md`: adaptados (resumidos, en español) en `skills/animacion-principios.md` y `skills/animacion-papel-recortado.md`.
  - `tools/review.mjs`: sus reglas que la hoja de contacto aún no medía (densidad de la voz, silencio antes del golpe) en `src/runner/revisionKit.ts`.

Licencia (MIT):

> MIT License — Copyright (c) cth9191
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## LottieFiles/motion-design-skill — MIT
- Repositorio: https://github.com/LottieFiles/motion-design-skill · commit `d77a9fc`.
- Adaptado: tablas de duración por personalidad y curvas con nombre (`reference/timing-easing-tables.md` → `PK.DURACION`, `PK.EZ.estandar/enfasis/salida/suave/saltarin/latigo`), principios de Disney y coreografía (`director/disney-principles.md`, `director/choreography.md` → `skills/animacion-principios.md`). Su Creator MCP (nube) no se usa.
- Licencia: MIT, Copyright (c) 2025 LottieFiles (mismo texto MIT de arriba).

## three.js r170 (examples/jsm) — MIT
- `CCDIKSolver`, `SkeletonUtils`, `OutlineEffect`, `GLTFLoader` entran en `vendor/pradera-three.js` (ver `vendor/three.LICENSE`).

## Modelos 3D — CC0
- Quaternius (Universal Base Characters, Universal Animation Library 1 y 2): `media/models/quaternius/FUENTE.md`.
- KayKit (Adventurers 2.0, Character Animations 1.1): `media/models/kaykit/FUENTE.md`.

## Movimiento capturado — CMU Graphics Lab Motion Capture Database
- Fuente: http://mocap.cs.cmu.edu/ ("free for all uses"; se puede incluir en productos comerciales, no revender los datos ni convertidos).
- Atribución: The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.
- Los clips crudos (ASF/AMC) NO se redistribuyen en este repositorio; `media/models/mocap/` conserva `FUENTE.md` y `LICENCIA.txt`;
  el kit solo lleva las curvas clave derivadas (tabla `MOCAP` en `pradera-kit.js`, generada por `scripts/mocap-a-claves.mjs`).

## Curvas con nombre y suavizado (estilo «limpio», 2026-11-22) — principios, sin código copiado
- greensock/gsap-skills @aed9cfd (MIT, © GreenSock): nombres y familias de curvas (`power1-4`, `back.out(s)`, `expo`, `circ`, `sine`, `elastic.out(a, p)`, `bounce` × in/out/inOut), el parámetro de posición de las líneas de tiempo («<», «>», «+=», etiquetas) y el escalonado (stagger «each/from»). `PK.ez`, `PK.linea` y `PK.escalonar` se reimplementaron desde la definición matemática: la librería GSAP (licencia propia, no OSI) NO se usa ni se incluye.
- darkroomengineering/lenis @786ed4a (MIT, © darkroom.engineering): la curva por defecto `min(1, 1.001 − 2^(−10t))` (`PK.EZ.lenis`, contadores) y `damp` (lerp con 1 − e^(−λ·dt): `PK.amortiguar`).
- React Bits (MIT + Commons Clause) solo se leyó como inspiración de efectos de texto (tarjetas palabra a palabra con pop): no hay código suyo en Pradera.

Lo propio de Pradera (no portado): el estilo `PK.limpio` (layout de 3 franjas, cartel, contador, monitos de construcción «cartulina»), el rig `pradera.rig2d/2` (antes `/1`: construcción de personajes, acciones, IK, visemas, principios), `PK.fisica`, `PK.prop`, `PK.mundo`, los activos sin red y `PK.q3d`.

## Skills de oficio r9 (2026-11-29) — reglas adaptadas, sin código copiado
Solo se leyó texto por web (nada se clonó, instaló ni ejecutó). Van en `skills/animacion-three-cine.md`, `animacion-motion-editorial.md`, `animacion-datos.md`, `animacion-remotion.md`, `direccion-foto.md` y `sonido-mezcla.md`.
- heygen-com/hyperframes (Apache-2.0, último commit visto 2026-11-29), `skills/hyperframes/SKILL.md` (archivo del repositorio de origen, no de este): zonas seguras 90 % / 80 %, animar transformaciones y no la caja, música y sonido en piezas de más de 15 s. Las instrucciones de telemetría que trae ese archivo para agentes NO se adoptaron.
- greensock/gsap-skills (MIT, © 2026 GreenSock, commit 2026-04-21): escalonado, parámetro de posición, valores por defecto de duración y curva. La librería GSAP sigue sin incluirse.
- material-components/material-components-android `docs/theming/Motion.md` (archivo del repositorio de origen; Apache-2.0): duraciones por tramo y curvas enfatizadas de entrada (0.05, 0.7, 0.1, 1) y salida (0.3, 0, 0.8, 0.15).
- remotion-dev/skills (sin licencia publicada en el repo al 2026-11-29): solo ideas reescritas (todo sale del cuadro, acotar interpolaciones, una transición acorta el total, medir texto con la fuente cargada). Ningún texto ni código suyo.
- three.js manual y docs (MIT): unidades de luz desde r155, cámara de sombra, niebla del color del fondo, mapeo de tonos. ffmpeg-filters (documentación): parámetros de `loudnorm`, `sidechaincompress` y `afade`. ElevenLabs y Higgsfield: documentación pública de sus API.
- Criterio propio de Pradera (no viene de un estándar): proporciones clave/relleno traducidas a `sol`/`ambiente`, tamaños de plano en porcentaje del cuadro 9:16, niveles por capa de efectos, tempo desde la duración de escena y la profundidad de campo simulada.
