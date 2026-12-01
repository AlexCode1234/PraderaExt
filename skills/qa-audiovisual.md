---
name: QA audiovisual
description: De cada falla de la hoja de contacto al rol que la corrige y al arreglo más barato primero (visual, de montaje y de sonido)
triggers: falla de la hoja, hoja de contacto falla, corregir el video, revisar el video, qa audiovisual, corregir por metricas, sfx-faltante, video quieto, texto cortado, sincronia de cortes
---
Cada regla que falla en la hoja tiene un dueño. Corrige UNA vez, solo la parte de ese rol, y parte por el arreglo que no cuesta nada (un parámetro) antes de rehacer escenas o medios (imagen, voz, efecto).

| id | rol | arreglo, de barato a caro |
|---|---|---|
| `quieto`, `golpes`, `camara-monotona`, `toma-sostenida` | cámara | `camara` en escenas de más de 3 s → `golpes` de 2 a 3,5 s → otro movimiento → formato animado; no partir la frase |
| `movimiento-real`, `variedad-recursos`, `composicion` | arte | `accion` al sujeto; llenar los tercios |
| `personajes-superpuestos`, `personajes-cortados` | cámara | plano más abierto (`plano-general`) → otro puesto → reescribir la acción |
| `contraste`, `zona-segura`, `texto-cortado`, `subtitulo-solapado` | arte | `direccion.luz.velo` → 3 a 7 palabras → quitar texto que repite la voz → paleta |
| `formatos`, `presencia`, `peso`, `tecnica-repetida`, `huella-distinta` | arte | cambiar el formato o recurso repetido → pieza animada → imagen nueva · `peso`: fondo simple y `direccion.luz.grano` en 0 |
| `duracion` | guion | quitar una idea secundaria; la voz no se acelera |
| `sync` | montaje | `dur` o `golpes` a múltiplos del compás de `audio.musica.bpm` → `transicion` → reordenar. La música no se toca |
| `sfx-faltante` | sonido | un FOL o SFX en `audio.sonido` con `at` en la acción; sin sonido adecuado, silencio reportado |
| `duck`, `lufs` | sonido | `audio.musica.ganancia` → `energia` baja en las `secciones` con voz → `nivel_voz_db` de los efectos. La voz no se sube |

Con umbrales de audio sin calibrar, `sync`, `sfx-faltante`, `duck` y `lufs` pueden ser solo aviso: no sacrifiques lo visual por ellos. Si un id persiste tras la vuelta, queda en las lecciones y sube de nivel de modelo: no repitas el arreglo.

Taxonomía adaptada de DirectorSKILL (MIT, wuwangzhang1216).
