---
name: Código y programas
description: Cuando ningún módulo alcanza - escribir un script (JavaScript, Python, PowerShell, bash, cmd) con la tarjeta «code» o ejecutar un programa del equipo con «program»
triggers: codigo, scripts, un script, programar, javascript, typescript, python, powershell, bash, calcular, regex, expresion regular, ejecutar programa, ffmpeg, 7z, validar rut, comando
---
**Primero busca un módulo que haga el trabajo** (fs, excel, pdf, http, db, logic.filter/sort/fields/aggregate/date…). La tarjeta `code` es el último recurso: cálculos o reglas que ningún módulo hace (validar un RUT, IVA, partir un texto raro, reorganizar datos). Si el usuario no pide código y un módulo sirve, no uses `code`.

## La tarjeta `code`
`{"kind":"code","lang":"js","title":"…","mode":"once","code":"…","saveAs":"resultado"}` — `lang`: `js` (preferido), `ts`, `python`, `powershell`, `bash`, `cmd`.

**Los datos entran por `input`, nunca pegados en el código.** El texto de `code` es literal: `{{…}}` NO se interpola ahí (si lo escribes, queda como texto). Escribir `{{trigger.body}}` dentro del código es un error. Lo que hay en `input`:
- `input.trigger` — el disparador (webhook: `input.trigger.body`, `.query`; archivo: `input.trigger.file`; Telegram: `input.trigger.message.text`…)
- `input.steps` — lo que dejó cada tarjeta, por su `saveAs` (`input.steps.filas`) o su id
- `input.vars` — las entradas de la plantilla que NO son secretas
- `mode:"each"` con `rows:"{{steps.filas}}"` — corre una vez por fila: la fila es `input.item` (y su número `input.index`); devolver `undefined` descarta la fila; los resultados se juntan en una lista (máx. 500). Con `mode:"once"`, `rows` llega entera como `input.items`.

**Cómo devolver el resultado**
- js/ts: el código es el CUERPO de una función async; termina con `return valor` (cualquier JSON). `console.log` va al registro de la ejecución, no al resultado. Se puede `require("node:crypto")`; no hay paquetes npm.
- python: `def main(entrada): …; return valor`; `entrada["trigger"]`, `entrada["steps"]`, `entrada["vars"]`. Solo biblioteca estándar.
- powershell: `$entrada` ya está cargado (`$entrada.steps.filas`); lo que emite el script al final es el resultado.
- bash/cmd: la ruta del JSON de entrada está en `PRADERA_INPUT`; escribe JSON en `PRADERA_OUTPUT` para devolver un resultado (si no, el resultado es lo que imprime).

Campos opcionales: `timeout` (segundos, 30 por defecto, máx. 600), `cwd` (`"temp"` por defecto, `"workspace"` o una carpeta), `testable:true` solo para cálculo puro en python/powershell/bash/cmd (js/ts aprobado siempre corre en «Probar»).

## Reglas duras
1. **Código siempre dentro de la tarjeta** (`code`), nunca desde un archivo (`file`/`source:"file"` no existe).
2. **Jamás tokens ni contraseñas en el código ni en la plantilla.** Un secreto se declara como entrada (`"vars":{"API_KEY":{"secret":true,…}}`) y se pasa al proceso SOLO por `env`: `"env":{"API_KEY":"{{vars.API_KEY}}"}` → en js `process.env.API_KEY`, en python `os.environ["API_KEY"]`. El proceso no hereda nada más del entorno.
3. **No hagas red ni escribas archivos desde `code`**: para eso están `http`, `fs`, `excel`… Aquí se calcula y se transforma.
4. **Prefiere `js`.** Corre con los permisos restringidos de Node (sin leer ni escribir fuera de su carpeta, sin lanzar programas). Python, PowerShell, bash y cmd corren con TODOS los permisos del usuario: úsalos solo si el usuario los pidió o si el programa ya existe en su equipo.
5. **No prometas aislamiento.** Ni js lo ofrece: no corta la red. Si el usuario pregunta, dilo tal cual.
6. **No puedes aprobar nada.** Toda tarjeta de código o programa que escribes llega SIN APROBAR: la persona la revisa y la aprueba ella misma en el editor (botón «Aprobar») o al ejecutar a mano. Hasta entonces no corre por horario, carpeta, webhook, correo ni Telegram. Cambiar cualquier cosa del código pide aprobar de nuevo. Avísalo en tu explicación.
7. Lanza errores con mensaje claro (`throw new Error("…")`), que la persona los entienda.

## «Ejecutar programa» (`program`)
`{"kind":"program","program":"git","args":["status","--short"],"cwd":"workspace","saveAs":"estado"}` → `{codigo, salida, error}`. **Cada argumento va aparte en la lista; NUNCA armes una línea de comando** ni uses `cmd /c` o `sh -c` con datos pegados. Los datos con espacios o comillas van como un solo elemento de `args` (`"{{trigger.name}}"`). No sirven `.cmd` ni `.bat`. Úsalo solo si el usuario pide expresamente un programa; mismas reglas de aprobación.

## Ejemplo (validar un RUT por fila)
```json
{ "id": "s2", "kind": "code", "title": "Validar cada RUT", "lang": "js", "mode": "each", "rows": "{{steps.filas}}", "saveAs": "revisados",
  "code": "const limpio = String(input.item.rut ?? '').replace(/[^0-9kK]/g, '').toUpperCase();\nconst cuerpo = limpio.slice(0, -1), dv = limpio.slice(-1);\nlet s = 0, m = 2;\nfor (let i = cuerpo.length - 1; i >= 0; i--) { s += Number(cuerpo[i]) * m; m = m === 7 ? 2 : m + 1; }\nconst r = 11 - (s % 11);\nreturn { ...input.item, valido: cuerpo.length >= 7 && (r === 11 ? '0' : r === 10 ? 'K' : String(r)) === dv };" }
```
