# Mocap de referencia del rig 2D (CMU Graphics Lab Motion Capture Database)

Fuente: CMU Graphics Lab Motion Capture Database, http://mocap.cs.cmu.edu/ — "free for all uses"; se puede incluir en productos
comerciales pero no revender los datos (ni convertidos). Atribución pedida: *The data used in this project was obtained from
mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.* Texto completo en `LICENCIA.txt`.
Se descargaron el 2026-11-22 (formato ASF/AMC original, 120 cuadros/s). **Los archivos crudos NO están en este repositorio** (la licencia de la base pide no reempaquetarlos): para regenerar las curvas, bájalos de la fuente oficial y déjalos en esta carpeta.

| archivo | sujeto / clip | descripción en la base | lo que se usa |
|---|---|---|---|
| `16.asf` | sujeto 16 | esqueleto calibrado | huesos y largos |
| `16_15.amc` | 16 / 15 | walk | ciclo de caminar (pasos completos promediados) |
| `16_35.amc`, `16_36.amc` | 16 / 35-36 | run/jog | ciclo de correr |
| `35.asf`, `35_17.amc` | 35 / 17 | run/jog | ciclo de correr (segundo sujeto) |
| `16_01.amc` | 16 / 1 | jump | salto: agache, despegue, cima, aterrizaje, recuperación |
| `141.asf`, `141_16.amc` | 141 / 16 | Wave Hello | saludo: subida del brazo, frecuencia y amplitud del antebrazo |
| `143.asf`, `143_18.amc` | 143 / 18 | Sit Down And Get Up | sentarse y levantarse (cadera, contrapeso del torso) |
| `143_28.amc` | 143 / 28 | Sweeping, Push Broom | empujar: inclinación del torso y ritmo |

Cómo se usan: `node scripts/mocap-a-claves.mjs` lee los ASF/AMC, hace la cinemática directa en 3D, proyecta a la vista lateral
(adelante/arriba) y al lado del cuerpo (para 3/4 y frente), normaliza por el largo de la pierna y escribe curvas clave chicas
(≈10 KB) dentro de `media/video/pradera-kit.js` (tabla `MOCAP`). El rig (`pradera.rig2d/2`) interpola esas curvas (Catmull-Rom)
y les pone encima la exageración del cartoon. Los archivos crudos no viajan en la extensión.
