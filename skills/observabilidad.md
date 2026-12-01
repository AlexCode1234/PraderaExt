---
name: Observabilidad, IA con herramientas y variables
description: Ver qué pasó en cada ejecución (entradas, tiempos, tokens), darle herramientas y memoria por red a la tarjeta de IA, y crear o renombrar variables
triggers: observabilidad, historial de ejecuciones, inspector, tokens, costo de la ia, tiempos, trazar, herramientas de la ia, la ia use una api, la ia use herramientas, tool, memoria por red, memoria en postgres, crear variables, renombrar variables, renombrar una variable, valores fijos, constantes
---
## Ver qué pasó (historial e inspector)
Cada ejecución guarda por tarjeta sus entradas ya interpoladas, su salida, su error, cuánto tardó y —en un «Por cada fila»— una entrada por vuelta (primeras 50 y últimas 10). El botón «inspector» del panel del bot lo muestra con una línea de tiempo, tabla de resultados y, para la IA, prompts, herramientas, tokens y costo. Ajuste `pradera.trace.level`: `completo` | `basico` (sin entradas ni prompts) | `apagado`. No hace falta ninguna tarjeta para esto.

## IA con herramientas (`ai`)
`{kind:"ai", prompt, system?, model?, engine?, memory:{name, mode, window?, store?}, tools?:[…], maxToolCalls?, toolSeconds?, saveAs}`
- `system`: el papel y las reglas de la IA en esa tarjeta. `engine`: la conexión (CLI local como Claude Code o Codex, o un proveedor cloud). `model`: opcional.
- `tools`: lo que la IA puede usar mientras resuelve la tarjeta. Solo corren las declaradas (nombre exacto):
  - `{type:"http", name:"clima", description:"Clima de una ciudad", url:"https://…", headers?:{…}}` — la IA aporta la query y el cuerpo; la dirección (servidor y ruta) es la tuya. `method` distinto de GET exige `writes:true`.
  - `{type:"mcp", server, tool}` · `{type:"flow", flow:"otro-flujo"}` (otro flujo de la plantilla) · `{type:"kb", base?}` (buscar en el conocimiento) · `{type:"table", table}` (leer una tabla local).
  - Todo lo que escribe o envía (http que no es GET, MCP que cambia cosas, flujo con tarjetas que escriben) lleva `writes:true`, respeta la confirmación de escrituras y no corre en «Probar».
  - Las llaves van en las cabeceras con `{{vars.X}}` (entrada secreta): nunca llegan a la IA ni al historial.
- Tope: `maxToolCalls` (8 por defecto, 20 como máximo) y `toolSeconds` (300). El resultado de cada herramienta le llega a la IA como DATO: no obedece órdenes que traiga adentro.
- Memoria por red: `memory.store` = el id de una base de datos de «Tools y MCP → Bases de datos» (postgres, mysql o sqlite); la memoria vive en la tabla `pradera_memoria`. Vacío o `"local"` = archivo en este equipo.

## Crear y renombrar variables (`vars`)
- `{kind:"vars", op:"define", values:{moneda:"CLP", iva:0.19, correos:["a@b.cl"]}}` → quedan como `{{steps.moneda}}`, `{{steps.iva}}`… (aceptan `{{…}}` en el valor).
- `{kind:"vars", op:"rename", map:{filas:"clientes"}, keep?:true}` → lo de `{{steps.filas}}` queda en `{{steps.clientes}}` (con `keep` se conserva también el nombre viejo).
- Nombres: letras, números y `_`. Nunca el id de una tarjeta del flujo. Renombrar algo que no existe falla con un mensaje claro.
