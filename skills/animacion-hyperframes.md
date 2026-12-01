---
name: Video por código con HyperFrames
description: Escenas HTML + GSAP deterministas con la CLI local de HyperFrames (laboratorio aparte del motor de Producción) — línea de tiempo pausada y registrada, tiempos en cuadros, curvas por intención, escalonado, motion blur y la verificación con check, snapshot y render
triggers: hyperframes, hyperframe, gsap, html a video, transiciones shader, tipografía cinética
---
HyperFrames NO es una técnica del motor de Producción (allí van Canvas, rig 2D, 3D y Remotion). Es un laboratorio aparte: la CLI vive instalada en `~/ia-local\hyperframes-pradera` (hyperframes 0.9.26, gsap 3.15) y se invoca con la tarjeta **Programa**, con argumentos separados, solo si está aprobada en este equipo.

## Composición
- Una carpeta por pieza con `index.html` y recursos locales (sin CDN en el render). La raíz lleva `data-composition-id="root"`, `data-width="1080"` y `data-height="1920"`; cada elemento con tiempo, `class="clip"` y `data-start` / `data-duration` en segundos.
- Una línea de tiempo GSAP PAUSADA y registrada: `const tl = gsap.timeline({ paused: true }); window.__timelines = window.__timelines || {}; window.__timelines["root"] = tl;`. El runtime la busca por tiempo: nada de `Math.random`, `Date`, `setTimeout`, transiciones CSS ni animaciones que no estén en la línea.
- Solo `set`, `to`, `from`, `fromTo`, con el tercer argumento como tiempo ABSOLUTO (`tl.to("#barra", { scaleX: 1, duration: 0.5, ease: "power3.out" }, 1.2)`). Propiedades: opacity, x, y, scale, scaleX, scaleY, rotation, width, height, visibility.

## Oficio (el mismo de la skill de principios)
- Tiempos a 30 fps: anticipación 4-8 cuadros, entrada 8-20, asentamiento 8-16, escalonado 2-4 (`stagger: 0.1`), rótulo quieto ≥ 1 s, cambio de plano cada 2-3 s.
- Curvas: entra `expo.out` / `power3.out`, sale `power2.in`, viaja `power2.inOut`, juguetón `back.out(1.6)`, mecánico `none`.
- Un héroe grande que cambia de estado todo el plano; la cámara (escalar el contenedor) no cuenta como movimiento del sujeto. Continuidad del objeto hilo entre planos.
- Motion blur solo en lo que cruza rápido: `data-motion-blur="on"` en la raíz (obturador 180-240).

## Verificación
`hyperframes check` (lint + validación en Chrome + encuadre en una pasada), `hyperframes snapshot` para cuadros clave en PNG y revisar desbordes, contraste y zona segura vertical en varios instantes; `hyperframes keyframes` para ver las poses; después `hyperframes render`. Conserva MP4 y código fuente. En Homura separa cifras verificadas, gráficas conceptuales y recreaciones, y revisa el video con voz, subtítulos y cortes antes de proponerlo en Publicaciones.
Referencia: https://github.com/heygen-com/hyperframes (documentación local: `hyperframes docs`).
