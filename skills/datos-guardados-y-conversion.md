---
name: Variables guardadas y conversión de datos
description: Guardar un valor entre ejecuciones (contador, último visto, no repetir avisos) con «var», y convertir CSV, JSON, XML y YAML con «convert»
triggers: variable guardada, guardar un valor, recordar entre ejecuciones, contador, ultimo visto, no repetir, ya avise, convertir csv, csv a json, json a csv, xml a json, yaml, cartola, xml del sii, dte, pasar a csv, exportar csv
---
## Variable guardada (`var`)
Un valor suelto que PERSISTE entre ejecuciones y es propio de cada bot (no viaja en plantillas ni exportaciones). Úsala para contadores, «último pedido visto», o no repetir un aviso. Para filas con varias columnas usa la tarjeta `table`.
`{kind:"var", op:"get"|"set"|"add"|"push"|"delete", key, value?, amount?, default?, max?, unique?, saveAs}`
- `get` → el valor (o `default`, o `null` si no existe). `set` guarda `value` (texto, número o JSON). `add` suma `amount` (1 por defecto) a un número que parte de 0. `push` agrega `value` a una lista (`max` hasta 1000; `unique:true` evita repetidos). `delete` → true/false.
- `key`: 1 a 64 letras, números, `_`, `-` o `.`. Máx. 500 variables por bot y 64.000 caracteres por valor.
- Patrón «no avisar dos veces lo mismo»: `var get ultimo` → `logic if {{steps.ultimo}} != {{trigger.item.url}}` → avisar → `var set ultimo {{trigger.item.url}}`. En «Probar» las escrituras se saltan (el contador no sube).
- NUNCA guardes claves ni contraseñas aquí: no se cifran.

## Convertir datos (`convert`)
`{kind:"convert", op:"csv-json"|"json-csv"|"xml-json"|"yaml-json"|"json-yaml", data? | file?, delimiter?, header?, numbers?, protect?, encoding?, path?, saveAs}`
- Entrada: `data` (texto o `{{steps.x}}`) o `file` (hasta 50 MB; `encoding:"latin1"` para CSV de Excel antiguos). `path` además guarda el resultado.
- `csv-json` → lista de filas `{columna: valor}`. Detecta `,` `;` tabulador `|` solo (Excel en español usa `;`). Los valores quedan como TEXTO: `numbers:true` solo si no hay RUT, folios ni códigos con ceros a la izquierda. `header:false` entrega listas.
- `json-csv` → texto CSV desde una lista de objetos (columnas = unión de claves). `protect` (por defecto sí) escribe con una comilla delante los textos que empiezan con `=`, `+`, `-`, `@`, para que Excel no los ejecute como fórmula.
- `xml-json` → objeto; atributos como `"@_nombre"`, texto mezclado como `"#text"`; todo queda como texto. Rechaza cualquier `DOCTYPE`/`ENTITY` (seguridad). Sirve para el XML del SII (DTE): después usa `logic.pick`/`fields` o la tarjeta `code` para llegar al dato.
- `yaml-json` / `json-yaml`: YAML simple (un documento; sin etiquetas raras).
- No inventes datos: convierte lo que llega.
