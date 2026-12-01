---
name: Carpetas y archivos
description: Reaccionar cuando llega un archivo a una carpeta o cuando se arrastra al bot; analizarlo, renombrarlo, moverlo
triggers: carpeta, carpetas, archivo, archivos, llega, llegue, descargas, arrastr, soltar, mover, ordenar, organizar, renombrar, clasificar
---
Dos disparadores para archivos:
- `{"trigger":"folder","path":"{{vars.ENTRADA}}","pattern":"*.pdf"}` — vigila la carpeta; corre una vez por cada archivo NUEVO.
- `{"trigger":"drop"}` — el usuario arrastra el archivo sobre el bot en la pradera.

En ambos el archivo queda en el payload: `{{trigger.file}}` (ruta completa), `{{trigger.name}}`, `{{trigger.stem}}`, `{{trigger.ext}}`, `{{trigger.dir}}`.

Patrón típico:
1. trigger folder/drop.
2. Leer según tipo: `pdf.extract`, `word.read`, `excel.read` o `fs.read` con `path: "{{trigger.file}}"`.
3. `ai` para analizar/clasificar. Si necesitas decidir destino, pide una sola palabra o un JSON pequeño.
4. `fs.move` (o `copy`) con `to` = carpeta destino terminada en `/` para conservar el nombre, o ruta completa para renombrar: `"{{vars.DESTINO}}/{{date}}-{{trigger.name}}"`. `writes: true`.
5. notify.

Reglas: declara las carpetas como vars con default bajo `~/Pradera/…`. Nunca dejes el archivo procesado dentro de la misma carpeta vigilada con otro nombre que calce con el pattern (se volvería a disparar). Si el flujo solo analiza y no mueve, dilo.
