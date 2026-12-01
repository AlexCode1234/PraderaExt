---
name: Bases de datos y ciclos
description: Leer y guardar filas en SQLite/Postgres/MySQL, recorrer una lista fila por fila, juntar noticias de varios sitios y publicar
triggers: base de datos, bd, sql, sqlite, postgres, mysql, tabla, ingesta, ingestar, guardar en, por cada, cada fila, ciclo, bucle, for, recorrer, noticias, rss, linkedin, publicar, imagen, al azar
---
**Base de datos** (`kind: "db"`). `connection` por defecto `"pradera"`: una SQLite propia que siempre existe. Otras conexiones las crea el usuario en Tools y MCP → Bases de datos.
- Leer: `{"op":"select","table":"fuentes","where":{"activa":1},"orderBy":"fecha desc","limit":100}`.
- Guardar: `{"op":"insert","table":"noticias","rows":"{{steps.noticias}}","key":"url","mode":"ignore","extra":{"fecha_ingesta":"{{date}}"},"writes":true}`. Crea la tabla y las columnas que falten. `key` + `mode:"ignore"` evita duplicados entre ejecuciones; `"upsert"` actualiza.
- SQL a mano solo si hace falta: `query` (lectura) y `exec` (escritura), con los datos en `params` (`"sql":"… WHERE fecha = ?","params":["{{date}}"]`). Nunca pegues `{{…}}` dentro del SQL.

**Ciclo**: dos tarjetas que encierran el cuerpo.
```
{"id":"s4","kind":"logic","op":"each","title":"Por cada fuente","rows":"{{steps.fuentes}}","saveAs":"fuente","onError":"skip","ms":1500}
   … tarjetas que usan {{steps.fuente.url}} …
{"id":"s7","kind":"logic","op":"endEach","title":"Fin del ciclo","value":"{{steps.noticias}}","saveAs":"todas"}
```
`endEach` junta lo de todas las vueltas en una lista. Con `onError:"skip"` una fuente caída no detiene el resto. Pon `ms` de pausa al recorrer sitios web. Para saltar una fila desde un `if`, apunta su rama al `endEach`.

**Noticias**: `web` con `op:"articles"` → filas `{titulo, url, fecha, resumen, autor, fuente}` desde el sitio o su RSS. Las de hoy: `logic.filter` con `field:"fecha"`, `cmp:">="`, `value:"{{date}}"`. Clasificar por tema: un paso `ai` que devuelva el mismo array filtrado.

**Elegir y publicar**: `logic.pick` (`how:"random"`) → `ai` que redacta → `image` (`prompt`, `path`) → `notify` con `channel:"linkedin"`, `message` e `image:"{{steps.imagen}}"`. Todo lo que escribe o publica lleva `"writes": true`. Las fuentes van como entrada del bot (lista separada por comas) y `logic.split` las convierte en filas.

Recuérdale al usuario lo que debe configurar una vez en Tools y MCP: el canal de LinkedIn, y una conexión de imágenes si el flujo genera una.
