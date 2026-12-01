# Matriz de técnicas: qué queremos contar → con qué se hace

Para el Director de arte (elige `tecnica` por elemento) y para quien arma plantillas. Estado medido el 2026-11-29 en este equipo; el detalle de cada herramienta está en `~/Pradera/revision-2026-11-29/inventario-herramientas.md`.

| Qué queremos contar | Técnica (valor de `tecnica`) y herramienta | Skills que recibe el animador | Cuándo NO |
|---|---|---|---|
| Un dato o una cifra | `remotion` (plantillas contador y grafico) o `codigo` en canvas | animacion-remotion, animacion-motion-editorial, animacion-datos | Si no hay fuente para la cifra; si son más de 5 valores (parte en dos planos) |
| Proceso o flujo (A pasa a B) | `kit` (monitos y props que actúan) o `codigo` (piezas que viajan) | animacion-actuacion, animacion-interaccion | Si el proceso tiene más de 4 pasos en un plano; no lo conviertas en lista de texto |
| Arquitectura o sistema | `3d` con mallas simples y cámara cenital o 3/4 (maqueta), o `codigo` en capas | animacion-3d-quaternius, animacion-three-cine | Si lo que importa son los nombres de las cajas: eso es un diagrama 2D legible, no 3D |
| Comparación (A contra B) | `remotion` o `codigo`: dos barras con razón; `collage` para antes y después con fotos | animacion-datos; animacion-collage | Tabla de varias columnas; más de dos cosas a la vez |
| Historia con ambiente y personajes | `kit` sobre `imagen-local` (fondo FLUX) o `3d` con Quaternius | animacion-actuacion, animacion-papel-recortado, animacion-3d-quaternius | Si la escena es solo una explicación: el personaje distrae |
| Producto u objeto 3D | `3d` con material PBR, luz 4:1 y travelling | animacion-three-cine | Si necesitas el producto real fotografiado: usa `imagen-local` o una foto con `collage` |
| Plano cinematográfico generativo | `clip-local` (Wan 2.2, ~3 min por 3,4 s) o tarjeta Higgsfield (pago, tope diario) | direccion-foto (sección 6) para escribir el plano | Texto legible, logotipos, caras conocidas, o cuando el plano debe repetirse igual entre capítulos |
| Portada o lámina | Tarjeta «Imagen local» (FLUX) con rótulos compuestos encima; ficha didáctica de lunita | direccion-de-imagen | Pedirle el texto al generador; láminas con más de 3 niveles de texto |
| Tipografía, cita, gancho | `remotion` (titular) o `codigo` con `PK.texto` | animacion-motion-editorial | Repetir la locución entera en pantalla |
| Música | ElevenLabs música (descripción con tempo y tonalidad) o biblioteca local con licencia | sonido-mezcla | Música con letra bajo locución |
| Voz | ElevenLabs voz con casting por personaje; respaldo voces de Windows | sonido-mezcla, diseno-de-sonido | Más de 2,8 palabras por segundo en una explicación |

## Reglas de elección
1. Primero el contenido (columna 1), después la técnica. Dos escenas seguidas no usan la misma técnica salvo que sea la misma idea continuada.
2. En un video de 6-8 escenas: al menos 3 técnicas distintas, y a lo más 2 escenas de solo texto.
3. Lo generativo (imagen, clip) es fondo o inserto; el dato y el texto siempre se componen por código encima.

## Propuesta de cambio (no aplicada: el archivo es de otro autor)
- `src/runner/produccion/produccion.ts:91` (`tecnicaDeEscena`): el `switch` de la línea 104 solo conoce kit, 3d, imagen-local, clip-local, collage y remotion; todo lo demás cae a «codigo — dibújalo con canvas» (línea 126). Propuesta: que la línea de cada técnica nombre el OFICIO esperado («(3d) producto: material PBR, luz 4:1 y travelling; ver skill animacion-three-cine») cuando el elemento no es personaje, y que el caso `codigo` distinga dato («barras desde cero, cifra héroe») de proceso.
- `src/runner/engine.ts:1404` (lista `tecnicas` del paso de producción): `imagen-local` y `clip-local` solo entran si la tarjeta trae `imagenesLocales` o `clipsLocales: "si"`. Las plantillas de Homura, Canelo y Bruno no los traen: el Director de arte nunca puede elegir fondo generado ni clip. Propuesta: encender `imagenesLocales: "auto"` en esas tarjetas (cuesta ~1 min de GPU por imagen) y dejar `clipsLocales` para una escena por video.
- `src/runner/produccion/biblia.ts:26` (`TECNICAS`): no existe técnica para Higgsfield ni HyperFrames. Propuesta: `clip-nube` (Higgsfield, con el tope diario que ya existe) como técnica elegible solo para el plano de apertura; HyperFrames no hace falta como técnica (Remotion cubre lo mismo dentro del motor).
- `src/agent/contextoCapacidades.ts` (aplicado en esta rama): la técnica `3d` carga además animacion-three-cine; `remotion` carga animacion-motion-editorial; una escena que nombra cifra, gráfico, porcentaje o estadística carga animacion-datos en cualquier técnica.
