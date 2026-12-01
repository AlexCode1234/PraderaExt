---
name: Imagen local
description: Generar imágenes en el equipo de la persona, sin nube, con la tarjeta «localimage» (stable-diffusion.cpp), y usarlas de fondo en un video
triggers: imagen local, generar imagen local, imagen en mi equipo, sin nube, flux, stable diffusion, sd-cli, fondo generado, imagen con ia en mi pc, generar un fondo, generar fondos
---
La tarjeta `localimage` genera una imagen en ESTE equipo (GPU), sin nube y sin suscripción. Es distinta de `image` (que llama a una conexión de imágenes en internet): usa `localimage` cuando la persona pide algo local, privado o sin costo por imagen; usa `image` si ya tiene una conexión de nube y no le importa.

## La tarjeta
`{kind:"localimage", prompt, preset?:"9:16"|"4:5"|"1:1"|"16:9"|"custom", width?, height?, seed?, steps?, cfg?, path, saveAs}` → `{archivo, semilla, ancho, alto, pasos, ms}`.
- Formatos: `9:16` = 720x1280 (reels, por defecto), `4:5` = 864x1088, `1:1` = 1024x1024, `16:9` = 1280x720. Con `"custom"`, `width` y `height` son múltiplos de 16 entre 256 y 2048.
- `steps` por defecto 4 y `cfg` 1: es lo que pide FLUX.2 klein; no los subas «para mejorar» (tarda más y casi no cambia). `seed` vacío = al azar; queda en el resultado para repetir la imagen.
- `path` termina en `.png` (si no, se agrega). Acepta `~`, `{{date}}` y `{{vars.X}}`.
- Tarda del orden de 1 minuto por imagen y SOLO corre una a la vez (las demás esperan turno). No pongas una de estas dentro de un ciclo de decenas de filas.

## Lo que NO haces
- El programa (`sd-cli`) y los modelos los instala la persona a mano y los apunta en Ajustes → `pradera.localImage.*`. La tarjeta NO tiene campos de ruta del programa y tú NO los inventes ni intentes instalar nada. Si falta algo, la tarjeta falla con un mensaje que dice qué falta y remite a `docs/generacion-local.md`: repítelo a la persona tal cual.
- No pidas texto escrito dentro de la imagen (los modelos pequeños lo deforman): el texto, el precio y el logo se dibujan con la tarjeta `video`.
- No pidas rostros de personas reales, marcas ni personajes con derechos: la salida de un modelo no garantiza que no se parezca a algo protegido; la persona debe revisar antes de publicar. Escribe el prompt en inglés si la persona no pidió lo contrario (suele salir mejor), sin inventar datos del negocio.

## Imagen local → video (plantilla «imagen-local-video»)
1. `localimage` con `preset:"9:16"`, `saveAs:"fondo"`.
2. `video` con `scene:"guion"` y una escena `formato:"imagen-fondo"` cuyo `datos.imagen` es `"{{steps.fondo.archivo}}"` (más `texto`, y opcional `sub`, `camara`, `velo`). El aspecto del video debe calzar con el de la imagen (9:16 con 720x1280). El texto exacto (precio, marca) lo pinta el video, no el modelo.
Ver también el skill «Video» para el resto de los formatos.
