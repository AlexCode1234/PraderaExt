# Plantillas

Una **plantilla** es la receta de un bot: una lista de tarjetas (pasos) conectadas, como «leer correos → pensar con IA → redactar respuesta». Un bot corre una plantilla. Puedes usar las que vienen, cambiarlas o crear las tuyas.

## Dónde están

- **Dentro de Pradera**: botón **Plantillas** (arriba en la pradera). Ahí las ves por categoría, las duplicas, las editas, las exportas y las importas.
- **En este repositorio**: `templates/` (las que se instalan solas la primera vez) y `examples/plantillas/` (ejemplos que importas a mano con **Pradera: Importar plantilla (.flow.json)**).

## Las plantillas de video (ejemplos de canales)

Son canales de ejemplo, **sin cuentas ni marcas**: tú pones tu canal. Todas dejan el video listo y **esperan tu aprobación** antes de publicar.

| Plantilla | Qué hace | Qué conviene editar |
|---|---|---|
| **Video diario de tecnología e IA** (`video-diario-tecnologia`) | Cada día lee canales RSS de tecnología e IA, elige **una** noticia (variando respecto de la semana anterior), investiga con fuentes y hace un video vertical con voz, subtítulos y música. La fuente va en el texto de la publicación. | `FUENTES` (tus canales RSS), `TONO`, `DURACION`, `ASPECTO`, `VOZ` (voz de Windows gratis o ElevenLabs), `PUBLICAR` y `APROBAR`. |
| **Arquitectura en decisiones** (`examples/plantillas/canelo-arquitectura.flow.json`) | Elige una decisión real de arquitectura de software con alternativas y una restricción que cambie la decisión; investiga y prueba en un laboratorio. | Igual que la anterior, más `FUENTES_PRIMARIAS` y el grupo de cuentas. |
| **Taller de programación** (`examples/plantillas/bruno-taller.flow.json`) | Talleres reproducibles (cloud, backend, frontend, agentes, MCP) con un ejemplo pequeño que se puede copiar. | Igual que la anterior. |
| **Ciencia explicada para LinkedIn** (`lunita-ia-explicada`) | Vigila laboratorios de IA y prepara **imagen, texto y fuentes** para una publicación; los borradores quedan en local. | `FUENTES`, `TEMARIO`, `SALIDA`. |
| **Cómo se construye un sistema** (`software-construccion`) | Parte de una lista editable de patrones de construcción; el modelo escribe un ejemplo mínimo con **datos ficticios**, el programa lo mide sin y con el patrón, y el video cuenta el número medido. | `TEMAS` (la lista, una por línea). |
| **Código Arcade, un minuto** (`codigo-arcade-un-minuto`) | Parte de una idea de minijuego; el modelo escribe el juego en HTML + canvas, Pradera lo corre y graba el juego funcionando. | `IDEAS` (la lista). |
| **Mi historia · tira vertical (webtoon)** (`mi-historia-webtoon`) | Convierte un capítulo que tú pegas en viñetas, las dibuja en tu equipo (necesita generación local de imágenes) y arma la tira. No inventa trama. | `CAPITULO`, `FICHAS` (tus personajes), `ESTILO`. |
| **Videos de anuncio** (`video-anuncio-*`), **Noticia → video**, **Gráfico desde un Excel**, **Tema → video narrado**… | Piezas cortas de marketing o información, desde una idea o un archivo. | El texto, los datos y el estilo. |

Los nombres «Homura», «Canelo», «Bruno» y «Lunita» que aparecen dentro de algunas plantillas son **nombres de ejemplo de los presentadores**; cámbialos por los tuyos.

Además hay plantillas de oficina y datos (correo, PDF → Excel, facturas, bases de conocimiento, webhooks, Google Sheets, vigilar una página, alertas de precios, Telegram…) y de redes (Facebook/Instagram con tu aprobación).

## Qué variables editar

En cada plantilla, las **Entradas** (variables) son lo que cambias sin tocar el flujo. Se editan en el bot: clic en el bot → **Entradas**. Las más comunes:

- **Fuentes / tema / ideas**: de dónde sale el contenido.
- **Tono, duración, formato (9:16, 1:1, 16:9)**.
- **Voz**: la de Windows (gratis) o una conexión de ElevenLabs.
- **Cuentas y marca**: a qué canales se publica. Déjalas vacías mientras pruebas.
- **Aprobar antes de publicar** (`APROBAR`): déjalo en «sí».
- **Hashtags y firma**: usa **#TuCanal** como marcador y cámbialo por el tuyo.

Las entradas **secretas** (llaves, contraseñas) se escriben en el campo del bot y se guardan cifradas; la plantilla solo lleva su nombre (`{{vars.NOMBRE}}`).

## Ver, editar y pedir cambios

- **Ver plantilla**: desde el bot, abre el flujo en modo lectura, tarjeta por tarjeta.
- **Editar**: *Plantillas → Editar* abre el JSON de la plantilla; al guardar (Ctrl+S) se valida y se aplica. También hay un editor visual de tarjetas.
- **Pedir un cambio**: desde el bot, **Pedir un cambio** abre el chat con el agente enfocado en esa plantilla; trabaja sobre **una copia propia** del bot, así no rompe la original.
- **Duplicar** antes de cambiar mucho, y vuelve a la original si algo sale mal.

## Compartir una plantilla sin llaves

1. **Plantillas → Exportar** (una plantilla) o **Pradera: Exportar bots y plantillas** (bots y plantillas).
2. Pradera **no exporta secretos**: quedan vacíos y se piden al primer uso.
3. **Aviso de seguridad**: si el contenido trae algo con forma de llave, token o contraseña (por ejemplo una llave pegada dentro de un prompt), Pradera **te avisa y te pide confirmación** antes de escribir el archivo. No lo ignores: borra la llave de la plantilla y usa una variable secreta.
4. Al **importar** una plantilla ajena pasa lo mismo: si trae algo con forma de llave, te avisa antes de importar.
5. Antes de subir una plantilla a un repositorio o foro, ábrela y busca: tu nombre, tus rutas (`C:\Users\…`), tus cuentas, tus correos, tus precios.

Más en [SEGURIDAD.md](SEGURIDAD.md).
