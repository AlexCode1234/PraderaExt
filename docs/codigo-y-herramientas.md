# Pradera: tarjeta «Código» y herramientas que faltan

> **Estado 2026-11-16: el lote A está implementado en 0.14.0** (§3 y «Ejecutar programa»). Decisiones que se apartan del diseño de abajo: (1) el código recibe SOLO el objeto `input` (no hay variables sueltas `trigger`/`steps`/`vars`: una variable con esos nombres chocaría con las que declare el usuario); (2) `source:"file"` no existe todavía (el código va siempre dentro de la tarjeta, lo que además evita aprobar un archivo que cambia solo); (3) `code:approve` lleva la tarjeta y el host calcula la huella (el webview no entrega huellas); (4) la huella incluye también `testable` y el modo; (5) «Ejecutar programa» devuelve `{codigo, salida, error}` aunque el código de salida no sea 0 y rechaza `.cmd`/`.bat`; (6) las variables de entorno solo interpolan `{{vars.X}}`.

> **Estado 2026-11-16: el lote B quedó implementado en 0.18.0** (Variable guardada, Convertir datos, Comprimir/descomprimir, Cifrado y firmas; `src/runner/almacen.ts`, `convertir.ts`, `comprimir.ts`, `cripto.ts`). Se apartan del diseño: (1) CSV con lector propio (sin papaparse); XML y YAML con `fast-xml-parser` y `yaml` (únicas dependencias nuevas, MIT, JS puro); (2) la clave de HMAC y AES va en una cuenta «Clave de cifrado y firmas» (SecretStorage), nunca en la tarjeta; (3) los webhooks ahora entregan `{{trigger.raw}}` (cuerpo exacto) para poder verificar firmas; (4) **«Texto y plantillas» (regex, plantilla con bucles, Markdown) NO se construyó**: la regex del usuario necesita el runner con tope de tiempo contra ReDoS y se decidió dejarla para el lote C.

Investigación y diseño, 2026-11-16. Solo lectura sobre el código (Pradera 0.12.0). Nada de esto está implementado.
Convención: **[V]** = verificado hoy (prueba local o fuente citada) · **[H]** = hipótesis, verificar al implementar.

---

## 0. Veredicto corto

1. **Una sola tarjeta «Código» con selector de lenguaje, dos runners por debajo.** JavaScript/TypeScript corre en un **proceso hijo** con el propio binario de VS Code (`process.execPath` + `ELECTRON_RUN_AS_NODE=1`) y el modelo de permisos de Node (`--permission`); Python, PowerShell, bash y cmd corren con el intérprete que el usuario ya tiene. Cero peso en el vsix.
2. **Nunca `node:vm` dentro del host de la extensión**, y nunca prometer aislamiento de seguridad. La protección real para plantillas de terceros y del agente es **aprobación por hash antes de ejecutar** (no solo al importar), no el sandbox.
3. **Los datos nunca se pegan dentro del código** (`{{...}}` no se interpola en `code`): entran por un objeto `input`. Es la defensa contra inyección de código desde un webhook, un correo o un RSS.
4. Los secretos entran **solo por variables de entorno declaradas en la tarjeta**, nunca en el JSON de entrada ni en disco.
5. Segundo en prioridad: **«Ejecutar programa»** (comando + argumentos, sin shell), **«Variable guardada»**, **«Convertir datos»** (CSV/JSON/XML/YAML) y **HTML a PDF / captura web** (puppeteer-core ya está en el proyecto).

Plan B si no se quiere proceso hijo con binario de VS Code: `node` del sistema detectado en PATH (misma interfaz), y para aislamiento real QuickJS en WASM (v2).

---

## 1. Qué existe hoy (para no repetir)

- Tipos de tarjeta (`StepKind`): `src/types.ts:53` → trigger, mcp, llm, logic, notify, fs, excel, pdf, word, web, email, ai, table, http, db, image, video, voice, kb, conn.
- Disparadores: cron, manual, folder, drop, onSave, webhook, rss, email, telegram, error.
- Control y datos: if, switch, each/endEach, call/return, approve (solo aviso del IDE), wait, filter, sort, unique, limit, fields, merge, date, pick, split, aggregate, set; `table` local persistente.
- Conectores: Telegram, Slack (webhook), Discord (webhook), Sheets, Drive, Notion (leer/crear), GitHub (issues/crear/comentar), S3/R2.
- **No existe hoy** (grep en `src/`, 2026-11-16): YAML, GraphQL, MQTT, SSH/SFTP/FTP, Airtable, git, ejecutar procesos del usuario (el único `spawn` es el de CLIs de IA `llm.ts:77`, PowerShell de voz y limpieza de Chrome).
- Pesos actuales [V]: `pradera-0.12.0.vsix` = 13,2 MB; `dist/extension.js` = 11,3 MB (minificado).
- Hecho relevante de seguridad [V]: `llm.ts:77` y `mcp.ts:45` pasan **todo** `process.env` a los procesos hijos. La tarjeta Código NO debe copiar ese patrón (ver §3.4).

## 2. Cómo lo resuelven otros (fuentes vigentes)

| Producto | Qué ofrece | Fuente |
|---|---|---|
| n8n | Nodo Code: JS en Node; Python nativo con task runners (estable en n8n 2); el Python con Pyodide está **removido en n8n 2.0**. Modos «una vez para todos los ítems» / «una vez por ítem». «No puedes acceder al sistema de archivos ni hacer HTTP» desde Code (para eso hay otros nodos). Execute Command: **desactivado por defecto desde n8n 2.0** por riesgo, solo self-hosted | [Code node](https://docs.n8n.io/code/code-node/) · [Execute Command](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.executecommand/) |
| Make | App «Make Code»: JavaScript (Node 20.19.4) y Python (3.12.11) | [apps.make.com/code](https://apps.make.com/code) |
| Zapier | Code by Zapier: Node 22 en sandbox, entrada `inputData`, salida `output`; un array de objetos hace que los pasos siguientes corran una vez por ítem; E/S tope 6 MB | [Ayuda Zapier](https://help.zapier.com/hc/en-us/articles/8496310939021-Use-JavaScript-code-in-Zaps) |
| Pipedream | Node.js 20, Python, Go, Bash. La página indica cierre de Workflows el 31-03-2027 | [Pipedream docs](https://pipedream.com/docs/workflows/building-workflows/code) |
| Windmill | TypeScript (Bun/Node), Python, Bash, PowerShell, Go, SQL, PHP, Rust, C#, Java, Ruby, R… | [Windmill docs](https://www.windmill.dev/docs/getting_started/scripts_quickstart) |
| Activepieces | Paso de código TypeScript con paquetes npm; modos de ejecución por `AP_EXECUTION_MODE` (dato de un espejo de terceros [H]) | [Resource](https://www.activepieces.com/resources/automation-use-cases/automation-for-typescript-developers) |

Lectura: el estándar de facto es **JS + Python**, con entrada JSON y salida JSON, con modo «todo» y modo «por ítem». Lo que toca disco, red o procesos se separa a otro nodo (n8n) o se bloquea/desactiva por defecto (n8n Execute Command). Pradera ya tiene esos otros nodos (fs, http), así que la tarjeta Código puede seguir el mismo criterio.

---

## 3. Parte 1: tarjeta «Código»

### 3.1 Lenguajes y mecanismos (con prueba local)

Entorno de prueba: Windows 11, VS Code con Electron 39.2.7 / **Node v22.21.1** [V].

| Opción | Mecanismo | Peso en vsix | Aislamiento real | Veredicto |
|---|---|---|---|---|
| **JS en proceso hijo con binario de VS Code** | `spawn(process.execPath, ["--permission", …, "-e", runner], {env:{ELECTRON_RUN_AS_NODE:"1",…}})`. Probado: `Code.exe -p process.version` → `v22.21.1`; `--permission` + lectura de `C:/Windows/win.ini` → `ERR_ACCESS_DENIED`; TypeScript con tipos corre directo (`const x: number`) | 0 | Aísla **el crash y la memoria** del host (importante: el host es compartido con todas las extensiones). Con `--permission` bloquea fs fuera de lo concedido, `child_process` y `worker_threads` (probado en Node 22.14 y en el Code.exe local). **No bloquea red** (probado: `fetch` funcionó bajo `--permission`; `--allow-net` no existe en 22.14, el doc actual de Node lo lista como alcance nuevo). La doc de Node dice que **no es un límite de seguridad** ("seat belt") | **Recomendado v1** |
| `node:vm` en el host | `vm.runInNewContext(code,…,{timeout})` | 0 | **Ninguno.** Doc oficial: «`node:vm` is not a security mechanism. Do not use it to run untrusted code». Probado: `this.constructor.constructor("return typeof process")()` dentro de `vm` devuelve `"object"` (escape a `process`). Un bucle síncrono sí se corta con `timeout`, pero memoria y promesas no | **Descartado** |
| `worker_threads` | `new Worker(code,{eval:true, resourceLimits})` | 0 | Comparte proceso con el host; el modelo de permisos no se hereda bien (un `execArgv` propio reemplaza las banderas del padre, doc de Node) | Descartado (el proceso hijo es mejor y más simple) |
| `isolated-vm` | Addon nativo con isolates V8 | 21 MB sin empaquetar (npm) | Bueno (V8 isolate) | Descartado: addon nativo atado a la ABI de Electron y obliga a un vsix por plataforma [H] |
| **QuickJS en WASM** (`quickjs-emscripten` 0.32.0, MIT) | Intérprete JS en WASM, sin APIs del host salvo las que se inyecten; `setMemoryLimit` + interrupt handler para tiempo | ~2,4 MB en npm (todas las variantes); una sola variante empaquetada ~0,5-1,5 MB [H, medir] | **Real**: sin fs, red ni procesos por construcción. Límites: ES2023, sin módulos de Node, ~decenas de veces más lento que V8 [H], hay un reporte (issue #219) de que una operación larga que crece en memoria puede no disparar el interrupt | **v2 «modo estricto»** para plantillas de terceros |
| **Deno** (si está en PATH) | `deno run` con permisos explícitos (por defecto sin red, fs ni env) y TypeScript nativo | 0 (lo instala el usuario) | **Real y con red** [H: flags no probados, deno no está en este equipo] | v2, detección automática |
| Bun | `bun run` | 0 | Sin modelo de permisos | v2 como opción «sin aislamiento» |
| **Python del sistema** | Detectar `python3` / `python` / `py -3` ejecutando `--version` y exigiendo `Python 3.x`. Aquí: `python3` = 3.14.3 [V]. En Windows el `python` del Microsoft Store es un stub que abre la tienda: la verificación por salida lo descarta | 0 | **Ninguno** (acceso total del usuario) | **v1** |
| **Pyodide** (Python en WASM) | `pyodide` npm 314.0.8, MPL-2.0 | **13,9 MB** sin empaquetar [V]; vsix pasaría de 13,2 a ~20-25 MB [H] | Parcial: en Node el módulo `js` de Pyodide expone `globalThis`, o sea no es sandbox [H, por doc de Pyodide, no probado] | **Descartado.** Además n8n lo eliminó en 2.0 por lento y limitado (fuente arriba). Solo stdlib de todos modos |
| **PowerShell** | `pwsh` 7 si existe (aquí 7.6.9 [V]); si no `powershell.exe` 5.1 (siempre en Windows). `-NoProfile -NonInteractive -File script.ps1`; archivo UTF-8 **con BOM** para 5.1 | 0 | Ninguno | **v1** (Windows es el público principal) |
| **bash / sh** | macOS y Linux nativo; en Windows solo si hay Git Bash (verificar que `bash` no sea `System32\bash.exe`, que es el lanzador de WSL con rutas distintas) | 0 | Ninguno | v1 (en Windows opcional) |
| **cmd** | `cmd.exe /d /c archivo.cmd` (los `.cmd`/`.bat` exigen shell en Node ≥ 20.12, CVE-2024-27980 [H]) | 0 | Ninguno | v1, solo Windows |
| SQL | Ya existe la tarjeta `db` (query/exec) | 0 | n/a | No duplicar |
| php, ruby, R, go run | Solo detectables en PATH. Aquí no hay php, ruby, go, R, deno ni bun [V]. `dotnet` 9.0.101 está pero los «file-based apps» (`dotnet run archivo.cs`) pedirían .NET 10 [H] | 0 | Ninguno | v2 por **configuración**, no por código |

**Intérpretes propios (v2):** en vez de codificar cada lenguaje, un ajuste `pradera.code.interpreters` = `{ id: { command, args:["{file}"], ext } }`. Cubre php, ruby, R, go, perl, julia, lo que sea, sin liberar una versión por lenguaje. Detección automática solo para los de la tabla.

**TypeScript:** el Node de VS Code ya quita tipos solo [V]. Permitir `lang: "ts"` es gratis en v1 (se escribe el código a un `.ts` temporal o se usa `--input-type`); lo importante es avisar que **no** verifica tipos.

### 3.2 Contrato de datos

**Entrada.** Un único objeto JSON `input` (en disco temporal 0600 o por stdin; se borra al terminar):

```json
{ "trigger": {…payload del disparador…}, "steps": {…salidas por saveAs/id…},
  "vars": {…entradas NO secretas…}, "item": {…}, "index": 0, "items": […] }
```

- `item`/`index` solo en modo «por cada fila»; `items` solo en modo «una vez» con `rows`.
- Los secretos **no** van en `input` (que toca disco). Van por `env` (§3.4).
- Tope de entrada: 16 MB serializada; si se pasa, error claro con el nombre de la tarjeta que la produjo. Referencia: Zapier topa E/S en 6 MB.

**Salida** (por lenguaje, todas terminan en JSON o texto):

| Lenguaje | Cómo se escribe el código | Cómo sale el resultado |
|---|---|---|
| JS / TS | Cuerpo de función `async`; `input`, `trigger`, `steps`, `vars`, `item` ya definidos; `return valor` | Valor de retorno (JSON). `console.log` → registro |
| Python | Define `def main(entrada): …; return valor` (sin globales ocultos, patrón Windmill) | El envoltorio llama `main` y escribe JSON en `PRADERA_OUTPUT`. `print` → registro |
| PowerShell | `$entrada` ya cargado (`ConvertFrom-Json`); lo que emite el script al final es el resultado | Envoltorio: `ConvertTo-Json -Depth 20 -Compress` → `PRADERA_OUTPUT` |
| bash / cmd | Variables `PRADERA_INPUT` (ruta del JSON), `PRADERA_OUTPUT` | Si el script escribe `PRADERA_OUTPUT`, JSON; si no, su stdout como texto (y JSON si parsea) |

Reglas comunes: stdout y stderr son **registro**, no resultado (excepto el caso bash/cmd sin archivo de salida); `undefined`/`null` = la tarjeta devuelve vacío.

**Modos:**

- `once` (por defecto): el código corre una vez; `rows` opcional llega como `items`.
- `each` (equivalente a «una vez por ítem» de n8n): corre una vez por fila de `rows`; los resultados se juntan en una lista; retornar `undefined` **descarta** esa fila (sirve de filtro). Un proceso por fila es caro: el runner JS mantiene **un solo proceso** y llama al cuerpo N veces; con otros lenguajes, un proceso por fila con tope (`max`, 500 como el ciclo actual, `engine.ts:446`).
- En «Probar», `each` procesa solo las 2 primeras filas, igual que los ciclos (`loopLimit`, `engine.ts:446` y `:774`).

**Límites por defecto** (ajustes `pradera.code.*`):

| Límite | Valor | Cómo se aplica |
|---|---|---|
| Tiempo | 30 s (máx 600) | timeout del runner + matar **árbol** de procesos (`taskkill /T /F` en Windows, patrón ya usado en `video.ts`; `kill(-pgid)` en Unix) |
| Memoria | JS: `--max-old-space-size=512`; otros: **sin límite** (Node no puede poner Job Objects) | No prometer memoria para Python/PowerShell |
| Salida | stdout+stderr 1 MB (se guarda la cola); resultado 8 MB; registro del historial 6.000 caracteres (ya existe `MAX_OUT`) / 40.000 en Probar | Truncado con marca `truncated` |
| Concurrencia | 4 procesos de código a la vez en toda la extensión (cola) | Semáforo en el runner, no por bot |

**Registro de ejecución.** stdout/stderr se escriben línea a línea en el OutputChannel (`this.out`) con prefijo `[código] <tarjeta>` y **pasan por `redact()`**. Se agrega al historial `RunStepRecord.log?: string` (cola de 4.000 caracteres, también redactada). Hoy `RunStepRecord` solo tiene `output` (`types.ts:300`).

### 3.3 Cambios necesarios en el motor (evidencia)

| Hecho | Dónde | Consecuencia |
|---|---|---|
| `exec(bot, step, ctx)` no recibe los secretos | `engine.ts:546`; `Ctx` sin campo de secretos `engine.ts:766`; los secretos viven en `WalkOpts.secrets` `engine.ts:774` | Agregar `ctx.secrets?: string[]` (o pasarlo a `exec`) para poder redactar stdout/stderr dentro de la tarjeta |
| Las tarjetas «de módulo» reciben el paso ya interpolado completo | `engine.ts:619-620`: `interpolateDeep(step, ctx)` | **`case "code"` debe ir ANTES y no interpolar `code`.** Interpolar solo `input`, `env`, `cwd`, `file`, `rows` |
| «Probar» salta lo que escribe | `engine.ts:553` (`ctx.dry` → `SKIPPED`) | Ver §3.5 |
| Confirmación modal de escritura en cada ejecución | `engine.ts:554` | Para `code` se reemplaza por aprobación por hash (§3.5) |
| Reintentos: espera lineal 1 s·n | `engine.ts:532` | Un fallo por timeout reintentado triplica el tiempo; `retries` en código por defecto 0 |
| Validación única de plantillas | `contract.ts:195` (`KINDS`), `:200` (`REQUIRED`), `validateSteps` `:262` | Agregar `code` a `KINDS`; exigir `lang` y (`code` o `file`) |
| Agente | `MODULE_CATALOG` `contract.ts:9` | Documentar la tarjeta y sus reglas para el agente (§3.7) |

### 3.4 Variables de entorno y secretos

- El proceso hijo arranca con **entorno mínimo**: `PATH`, `SystemRoot`, `TEMP`, `TMP`, `HOME`/`USERPROFILE`, `LANG`, `PATHEXT`, `COMSPEC` + `ELECTRON_RUN_AS_NODE` (solo JS) + `PRADERA_INPUT` / `PRADERA_OUTPUT` + lo declarado. **No** `...process.env` (distinto de `llm.ts:77`, `mcp.ts:45`).
- Campo `env: Record<string,string>` de la tarjeta, por ejemplo `{ "API_KEY": "{{vars.API_KEY}}" }`. Reusa la interpolación existente (entradas secretas ya resueltas en `ctx.vars`, `engine.ts:368`). Ventajas: la exposición es **explícita y visible** al revisar la tarjeta, y el diálogo de aprobación puede decir «este código recibirá API_KEY (secreto)».
- Los valores de `env` que vengan de entradas secretas se agregan a la lista de ocultamiento. `redact()` (`engine.ts:755`) ignora valores de menos de 4 caracteres y solo ve coincidencias **literales**: un secreto en base64 o troceado no se oculta. Decirlo en la ayuda.
- Ni el webview ni el historial reciben secretos (hoy se cumple: `secretsSet` solo manda nombres, `store.ts:121`).

### 3.5 Seguridad: aprobación, «Probar», directorio, red

Amenaza real: no es el usuario contra sí mismo, es **código que llega por importación (`store.importFile`, `store.ts:201`), por bundle, por semilla o por el agente de chat** y se ejecuta después en segundo plano (cron, webhook, Telegram) sin que nadie lo mire. Hoy `importFile` y `template:save` (`panel.ts:107`) no piden confirmación para nada, lo cual era inocuo hasta ahora.

**Regla única: el código corre solo si su hash está aprobado. La compuerta va en la ejecución (`exec`), no solo en la importación**, porque hay cuatro entradas (importar, bundle, agente, editor) y una sola salida.

1. **Hash** = SHA-256 de `lang` + código (o contenido del archivo leído al ejecutar) + `env` (nombres) + `cwd` + `timeout`. Cualquier cambio invalida la aprobación. Se guarda en `globalState` (`codeApproved: { [hash]: { at, template } }`). No viaja en la exportación (el que importa decide).
2. **Importar** (archivo, bundle) o **recibir del agente**: las tarjetas con código quedan «Sin aprobar» (insignia ámbar en el editor). Al importar, un diálogo lista cada tarjeta de código (título, lenguaje, nivel de acceso, variables `env` que recibe) con botón «Ver código» (abre un documento de solo lectura) y tres salidas: «Aprobar todo», «Importar sin aprobar», «Cancelar».
3. **Ejecución manual** de código sin aprobar: modal con el código y «Aprobar y ejecutar». Un clic, queda recordado por hash.
4. **Ejecución desatendida** (cron, webhook, RSS, correo, Telegram, carpeta, error): **no abre modales ni corre**; falla con «Código sin aprobar en "<tarjeta>"» y una notificación con botón «Revisar». Esto cierra el caso de una plantilla importada que se activa sola con el primer webhook.
5. **El agente no puede aprobar.** La aprobación es una acción del webview ejecutada por la persona (mensaje `code:approve`), no una herramienta del contrato del agente. El texto que escribe el agente es dato, no instrucción.
6. **Guardar desde el editor NO aprueba** (evita aprobar por accidente código pegado). La aprobación es explícita: botón en la tarjeta o el modal de la primera ejecución.
7. Archivo en disco (`source: "file"`): el hash se calcula al ejecutar; si el archivo cambió, se pide de nuevo. Ajuste opcional `pradera.code.trustWorkspaceFiles` para quien edita su script a menudo.

**Decisión pendiente del dueño [supuesto marcado]:** las tarjetas de código no usan `pradera.confirmWrites`; la aprobación por hash la reemplaza (si no, habría doble confirmación en cada ejecución).

**Modo «Probar»** (`ctx.dry`):

| Caso | Comportamiento |
|---|---|
| JS/TS aprobado | **Corre de verdad** (es cálculo sobre datos; sin él «Probar» no sirve para la tarjeta que más se prueba) |
| JS/TS sin aprobar | Pide aprobación (mismo modal). No corre código de terceros solo por abrir el editor |
| Python, PowerShell, bash, cmd, otros | **Se salta**, igual que fs.write (`engine.ts:553`), con la nota «no se ejecutó en la prueba: puede escribir o enviar», salvo que la tarjeta tenga `testable: true` («Es seguro de probar: solo lee y calcula») **y** esté aprobada |
| `each` | 2 primeras filas |

**Directorio de trabajo:** por defecto una carpeta temporal por ejecución, `<globalStorage>/code/<runId>/`, borrada al terminar (también si falla). Opciones `workspace` (carpeta abierta) o ruta propia. Solo en JS con `--permission` el hijo **no puede escribir** fuera de esa carpeta (`--allow-fs-write=<tmp>`); en los demás lenguajes `cwd` solo cambia dónde parte.

**Red:** hoy no se puede cortar en el Node de VS Code [V]. El campo `red` de la tarjeta es informativo («este código puede usar internet»). Cortarla de verdad: QuickJS (v2) o Deno (v2).

**Qué NO prometer** (texto de ayuda y del diálogo de aprobación):

- «Aislado» o «seguro» para JS: es **contención de errores**, no un sandbox. La propia doc de Node dice que el modelo de permisos no es un límite de seguridad, con casos documentados de evasión (descriptores abiertos, enlaces simbólicos).
- Que Python/PowerShell/bash/cmd estén restringidos: corren con **todos** los permisos del usuario.
- Que los secretos no puedan filtrarse: el código del usuario los recibe en claro; solo se oculta la salida literal.
- Límite de memoria fuera de JS.
- Que `node:vm`, Pyodide en Node o `worker_threads` sean sandbox.

Insignia en la tarjeta: «Cálculo (JS)» vs «Acceso total» (resto) + «Sin aprobar»/«Aprobado».

### 3.6 Experiencia en el editor

Hoy: el tipo de campo `sql` es un `<textarea>` monoespaciado sin resaltado (`catalog.ts:22`, `webview/editor.ts:1142`). La política del webview es `script-src 'nonce-…'` sin CDN, fuentes y estilos locales (`panel.ts:224`), y `webview.js` ya empaqueta three.js, así que **empaquetar un editor con esbuild es viable** sin tocar la CSP.

| Opción | Peso | Qué da | Cuándo |
|---|---|---|---|
| `<textarea>` mono + tecla Tab + números de línea + capa `<pre>` con resaltador propio (palabras clave, cadenas, comentarios, números) | ~3-5 KB de código propio [H] | Resaltado básico JS/Python/PowerShell/bash/SQL | **v1** |
| **CodeMirror 6** empaquetado (`@codemirror/lang-javascript`, `lang-python`, `lang-sql`, modos legados para shell/PowerShell [H: confirmar disponibilidad]) | ~200-700 KB según módulos (fuentes: foros de CodeMirror, [guía comparativa](https://www.pkgpulse.com/guides/monaco-editor-vs-codemirror-6-vs-sandpack-in-browser-2026)) | Resaltado real, sangría, plegado, búsqueda, autocompletado de `input.` | v2 |
| Monaco | 2-5 MB (misma guía) | Igual a VS Code | Descartado: pesa lo que todo el vsix creció en 0.11 |
| **Abrir en una pestaña real de VS Code** | 0 | Resaltado, Pylance/ESLint/Copilot/formateo del usuario, atajos propios | **v1** (botón «Editar en pestaña») |

**Editar en pestaña:** el host escribe `<globalStorage>/code-edit/<plantilla>/<flujo>/<tarjeta>.<ext>` (archivo real, no esquema virtual: los servidores de lenguaje funcionan mejor), lo abre con `showTextDocument` y al guardar (`onDidSaveTextDocument`) manda `code:changed {stepId, code}` al editor, que actualiza el borrador de la plantilla. Mensajes nuevos: `FromWebview { type:"code:edit", stepId, lang, code }` y `ToWebview { type:"code:changed", stepId, code }`. Si la plantilla está sin guardar, la pestaña edita el **borrador**; no se guarda la plantilla por detrás.

**En línea vs archivo:** `source: "inline"` (por defecto, viaja dentro de la plantilla y es lo que exporta/importa) o `source: "file"` con `file` (acepta `~`, `{{vars.X}}`, relativa al workspace; permite git y revisión por pares). Al exportar una plantilla con `source:"file"`, ofrecer «Incrustar el código» porque el `.flow.json` no lleva el archivo. Un `file` fuera del workspace aprueba por hash del contenido (§3.5).

**Fragmentos** (`src/codeSnippets.ts`, menú «Ejemplos» en la tarjeta, por lenguaje): sumar columna por grupo; quitar duplicados por RUT; **validar y formatear RUT chileno**; IVA 19% (neto↔bruto); CSV pegado → filas; regex para sacar montos «$ 9.990»; fechas en `America/Santiago`; armar HTML de un informe; leer `input.steps.x`; devolver `undefined` para filtrar en modo `each`; Python con `json`/`csv`/`re`; PowerShell con `Get-ChildItem`.

**El agente de chat** puede escribirlos: línea nueva en `MODULE_CATALOG` (`contract.ts:9`) con la forma `{kind:"code", lang, code, mode?, rows?, env?, saveAs}` y reglas duras: código **inline**, nunca `file`; solo stdlib (Python) / sin `require` de paquetes (JS); jamás tokens (declarar `env` con `{{vars.X}}` y la entrada como secreta); no hacer red ni escribir archivos desde Código (para eso están `http` y `fs`); sin `testable: true` salvo que sea cálculo puro. Toda tarjeta que escribe el agente llega **sin aprobar**.

### 3.7 Alcance v1 y v2

**v1 («Código», lote 0.13)**

- Lenguajes: `js` (incluye TS por stripping nativo), `python`, `powershell`, `bash`, `cmd`.
- Runner JS: hijo con `process.execPath` + `ELECTRON_RUN_AS_NODE=1`; la bandera de permisos se **sondea** al primer uso (`--permission` si Node ≥ 22.13, `--experimental-permission` en Node 20) y, si el arranque falla, usa `node` del PATH; si nada funciona, error claro (no cae en silencio a un modo sin protección).
- Modos `once` / `each`, `rows`, `env`, `cwd`, `timeout`, `testable`.
- Aprobación por hash, insignia, modal, regla de desatendido.
- Campo `code` = textarea mono + Tab + «Editar en pestaña» + menú de ejemplos.
- Registro redactado + `RunStepRecord.log`.
- Agente + validación + 1 plantilla de ejemplo.
- Peso agregado al vsix: ~0 MB (decenas de KB de código propio).

**v2 (lote 0.16+)**

- Modo «estricto» JS en **QuickJS-WASM** (sin fs/red/procesos reales) y que sea el **por defecto para código recién importado**.
- CodeMirror 6 en el campo.
- Detección de Deno/Bun y TS con permisos reales de Deno.
- `pradera.code.interpreters` para intérpretes propios (php, ruby, R, go…).
- Python con entorno virtual por plantilla (`requirements` declarado, nunca instalado sin pedir permiso).
- Bash de WSL en Windows con traducción de rutas.

**Tipos (propuesta)**

```ts
// types.ts
export type StepKind = … | "code";                       // línea 53
export type CodeLang = "js" | "ts" | "python" | "powershell" | "bash" | "cmd" | string;  // string = id de intérprete propio (v2)
/**
 * Código del usuario. js/ts: cuerpo de función async con `input`, `trigger`, `steps`, `vars`, `item` y `return`;
 * python: `def main(entrada)`; powershell: `$entrada`; bash/cmd: PRADERA_INPUT / PRADERA_OUTPUT.
 * El texto de `code` NUNCA se interpola ({{…}} queda tal cual): los datos entran por `input`.
 */
export interface CodeStep extends StepBase { kind: "code";
  lang: CodeLang; source?: "inline" | "file"; code?: string; file?: string;
  mode?: "once" | "each"; rows?: string;                 // each: lista a recorrer; once: llega como `items`
  env?: Record<string, string>;                          // NOMBRE → "{{vars.X}}" (única vía de los secretos)
  cwd?: "temp" | "workspace" | string;
  timeout?: number | string;                             // segundos, 30 por defecto, máx 600
  testable?: boolean | string;                           // permitir correrlo en «Probar» (solo no-JS; exige aprobación)
  saveAs?: string }
// RunStepRecord: + log?: string  (cola de stdout/stderr, redactada)
// FromWebview: + { type:"code:edit"; stepId:string; lang:string; code:string } + { type:"code:approve"; hash:string }
// ToWebview:   + { type:"code:changed"; stepId:string; code:string } + { type:"code:status"; approved:string[]; interpreters:Record<string,{found:boolean;version?:string}> }
// catalog.ts: FieldType + "code"  (con `lang` ligado al campo "lang");  CardDef.group + "Código"
```

Catálogo: `{ kind:"code", label:"Código", group:"Código", hint:"Escribe un script (JavaScript, Python, PowerShell…) que recibe los datos del flujo y devuelve un resultado", output:"lo que devuelve tu código", writes: no, fields:[lang, code, mode, rows(when each), env, timeout, saveAs] }`. Los pasos se identifican como los demás por `kind` + `lang` (`opKey` nuevo `"lang"`).

**Pruebas a escribir** (nuevo `test/codigo.ts`, mismo estilo entrada→salida del harness; usar el binario de Node del propio test y un doble de `process.execPath`):

Contrato
1. JS `once`: `return input.steps.x.length` → número; `console.log` va al registro, no al resultado.
2. JS `each`: filas `[1,2,3]` con `return item*2` → `[2,4,6]`; `return undefined` descarta la fila.
3. Python (`def main(entrada)`) devuelve objeto; PowerShell con `$entrada.x`; bash con `PRADERA_OUTPUT` y sin él (stdout texto; stdout JSON parseado). Los de lenguajes ausentes se **omiten con aviso**, no fallan.
4. Salida inválida (BigInt, circular, > 8 MB) → error con nombre de tarjeta.
5. Detección de Python: stub de Microsoft Store (salida sin `Python 3.`) se rechaza; `py -3` se usa si `python` no sirve.

Seguridad (las más importantes)
6. **`{{trigger.body}}` con comillas y `process.exit()` dentro del código NO se interpola** (`code` se conserva literal; el dato llega solo por `input`).
7. Plantilla importada con código y disparador webhook: la ejecución desatendida **no corre** y deja el error «sin aprobar» y la notificación; tras aprobar el hash, corre.
8. Cambiar un carácter del código o el `env` invalida la aprobación.
9. El agente no puede aprobar (el contrato del agente no expone `code:approve`; una respuesta del agente con código llega con estado «sin aprobar»).
10. Secreto en `env`: el proceso lo ve, **stdout/stderr, error, `RunStepRecord.output/log` y el OutputChannel** lo muestran como `••••`; el secreto no aparece en `input` ni en el archivo temporal.
11. Entorno limpio: una variable inventada del host (`PRADERA_TEST_FUGA=1`) no llega al hijo.
12. JS bajo permisos: `fs.readFileSync` de un archivo fuera de la carpeta temporal → `ERR_ACCESS_DENIED`; escribir fuera → denegado; `child_process` → denegado. (Test de **contención**, con comentario explícito de que no es sandbox.)

Límites y ciclo de vida
13. Bucle infinito → corta a los N s con error legible y **el árbol de procesos muere** (verificar con un hijo que lanza otro).
14. Salida de 5 MB de stdout → truncada con `truncated`, el flujo no revienta.
15. La carpeta temporal se borra también cuando falla o se cancela.
16. 6 ejecuciones simultáneas → nunca más de 4 procesos vivos.

Modo Probar y motor
17. En `ctx.dry`: JS aprobado corre; JS sin aprobar pide aprobación; Python sin `testable` se salta como `fs.write`; `each` toma 2 filas.
18. `retries:2` con timeout no deja procesos huérfanos.
19. `validateFlow`: `lang` desconocido, sin `code` ni `file`, `source:"file"` sin ruta, `env` con valor no-string → mensaje claro; `KINDS` acepta `code`.
20. Editor (`test/editor.ts`): la tarjeta aparece en la paleta, la insignia cambia con el estado y «Editar en pestaña» manda `code:edit`.
21. Exportar una plantilla con `source:"file"` ofrece incrustar; importar un bundle con N tarjetas muestra N en el diálogo.

---

## 4. Parte 2: las 15 herramientas más útiles que faltan

Criterio: valor para una persona o pyme (en Chile) ÷ esfuerzo, sin repetir lo que ya hay. Peso = tamaño **sin empaquetar** en npm (`npm view … dist.unpackedSize`, 2026-11-16 [V]); el real tras esbuild+minify es bastante menor [H, medir antes de cerrar cada lote]. Más del 80 % no agrega dependencias nuevas.

| # | Tarjeta | Valor | Implementación | Peso | Riesgo |
|---|---|---|---|---|---|
| 1 | **Código** | Todo lo que no tiene tarjeta; paridad con n8n/Make/Zapier | §3 | 0 | Alto si se hace mal (§3.5); medio con la aprobación por hash |
| 2 | **Ejecutar programa** (`program`, `args[]`, `cwd`, `timeout`) → `{codigo, salida, error}` | Git, ffmpeg, 7z, robocopy, scripts propios; equivale al Execute Command de n8n | `spawn(shell:false)` con **argumentos separados**, nunca una línea de shell con `{{…}}` pegado (un nombre de archivo `a; rm -rf` rompería una línea interpolada). Comparte el runner y la aprobación de §3 | 0 | Alto (acceso total): aprobación por hash, entorno limpio. n8n lo desactiva por defecto desde la 2.0 |
| 3 | **Variable guardada** (leer, fijar, sumar, agregar a lista; por bot o por plantilla) | Contadores, «último visto», no repetir avisos, límite de frecuencia. Hoy hay `table` (filas con clave) pero no un valor suelto | Una tabla clave/valor encima del SQLite que ya existe (`sql.js`) | 0 | Bajo; definir alcance (bot/plantilla) y que no viaje en exportaciones |
| 4 | **Convertir datos**: CSV ↔ JSON ↔ XML ↔ YAML (+ «extraer de texto») | Cartolas y planillas CSV; **XML del SII (DTE)**; configuraciones YAML. Hoy `kb.ts` lee CSV pero solo como texto de documento | `papaparse` 273 KB (o el CSV de `exceljs`, ya incluido), `fast-xml-parser` 1,3 MB, `yaml` 0,7 MB (todos MIT) | ≈0,3-0,6 MB min [H] | Bajo. Ojo con XML de entrada no confiable (desactivar entidades) |
| 5 | **Texto y plantillas**: regex (buscar/extraer/reemplazar), plantilla con bucles, Markdown → HTML | Armar correos e informes con listas; extraer RUT, montos, folios | `RegExp` nativo; plantilla con `handlebars` (3,0 MB sin empaquetar, MIT) o `liquidjs` (1,9 MB); `marked` 0,6 MB. Alternativa sin dependencias: ampliar `interpolate` con `{{#each}}` | ≈0,1-0,3 MB min [H] | Bajo. Regex del usuario puede colgarse (ReDoS): ejecutar con tope de tiempo vía el runner de §3 |
| 6 | **HTML → PDF** y **captura de pantalla** de una web | Cotizaciones/boletas con diseño real; evidencia visual; reportes de precios. Hoy `pdf.create` solo hace texto simple | `puppeteer-core` ya es dependencia y `video.ts` ya lanza Chrome/Edge (`page.pdf()`, `page.screenshot()`) | 0 | Medio: exige Chrome/Edge instalado (igual que video y OCR de PDF); URLs locales (SSRF) en plantillas de terceros → pedir confirmación |
| 7 | **Comprimir / descomprimir** (zip; tar.gz) | Respaldos, adjuntos, recibir lotes comprimidos | `jszip` **ya está en el bundle** (`kb.ts:144`); `.tar.gz` con `node:zlib` + `tar-stream` 34 KB | 0 | Bajo-medio: zip-slip (validar rutas al extraer) y bombas de descompresión (tope de tamaño) |
| 8 | **Cifrado y firmas**: hash (sha256/md5), HMAC, base64, uuid, aleatorio, JWT sin firma | **Verificar la firma de un webhook** (pagos, GitHub, Shopify) antes de actuar; huellas de archivos | `node:crypto` | 0 | Bajo. Sin cifrado de archivos «casero» |
| 9 | **SFTP / FTP / SSH** (subir, bajar, listar; v2: ejecutar remoto) | Pymes que publican en hosting por FTP; respaldo a un servidor | `basic-ftp` 159 KB, `ssh2` 1,1 MB + `ssh2-sftp-client` 247 KB (MIT/Apache) como **conectores con Cuenta** (`services.ts`: nuevos servicios `sftp`, `ftp`; las op de escritura en `CONN_WRITES`) | ≈0,3-0,8 MB min [H] | Medio: guardar la **huella del servidor** al primer uso y exigirla después; `ssh.run` va con aprobación como código |
| 10 | **Aprobación por Telegram/WhatsApp** (+ «Esperar hasta fecha/hora») | Hoy `approve` solo avisa en el IDE: si el dueño no está frente al PC, el flujo se agota. Aprobar desde el teléfono es el uso real | Telegram ya tiene sondeo largo (`tgGetUpdates`) y envío: mensaje con botones en línea + `callback_query` | 0 | Medio: solo aceptar respuestas del `chatId` permitido (ya hay lista) |
| 11 | **Imágenes**: redimensionar, convertir (jpg/png/webp), comprimir, marca de agua | Fotos de productos para tienda online, reducir adjuntos | `jimp` 1.6.1, JS puro (3,3 MB sin empaquetar). `sharp` es más rápido pero nativo (binarios por plataforma) → descartado por el vsix único | ≈1-1,5 MB min [H] | Medio: memoria con imágenes grandes (tope de píxeles) |
| 12 | **Código QR** (y barras en v2) | Links de pago, tickets, etiquetas | `qrcode` 135 KB (MIT) a PNG/SVG; barras: `bwip-js` pesa 12,9 MB sin empaquetar, medir solo el módulo de Node antes de adoptar | ≈0,1 MB (QR) | Bajo |
| 13 | **Google Calendar** + **archivos .ics** | Agendar/leer citas, enviar invitaciones por correo | Calendar: mismo mecanismo de cuenta de servicio que Sheets/Drive (`google.ts`). `.ics`: generar a mano (~50 líneas) o `ical-generator` 0,8 MB; leer con `node-ical` 0,45 MB (Apache-2.0) | ≈0-0,3 MB | Bajo-medio: una cuenta de servicio no puede invitar a terceros sin delegación (documentarlo) |
| 14 | **Airtable** + **Notion (actualizar/agregar bloques)** + **Slack con token de bot** | Pymes usan Airtable como base; hoy Notion solo lee/crea y Slack solo por webhook entrante | REST con `fetch` (sin `airtable` 363 KB ni SDKs), como los conectores actuales | 0 | Bajo; cuentas con SecretStorage, igual que hoy |
| 15 | **Reintentos con espera, límite de frecuencia y cola** | Los reintentos actuales son lineales y fijos (`engine.ts:532`). Faltan espera exponencial configurable, «máx. N por minuto» (APIs con cuota) y que un flujo largo no bloquee al bot | Campos nuevos en `StepBase` (`retryDelay`, `retryBackoff`) + un limitador por clave en el runner | 0 | Bajo |

**Evaluadas y aplazadas** (con motivo):

| Idea | Decisión |
|---|---|
| **GraphQL** | No necesita tarjeta: una `op:"graphql"` dentro de `http` (consulta + variables → cuerpo). No instalar `graphql` (6,7 MB sin empaquetar) |
| **Git** | Cubierto por «Ejecutar programa» con plantillas listas; un tipado propio solo si hay demanda |
| **Portapapeles** | `vscode.env.clipboard` (leer/escribir) es 1 hora de trabajo y 0 peso; útil pero menor. Lote C como extra |
| **Notificaciones del sistema** | `node-notifier` (6,1 MB sin empaquetar, binarios nativos) no vale la pena: ya hay aviso en IDE, Telegram y WhatsApp |
| **MQTT** | `mqtt` 1,9 MB; útil en domótica/IoT, poco en pymes. Disparador de conexión larga como Telegram. v3 |
| **Subflujos con espera / flujos que sobreviven a reinicios** | Hoy `call` es síncrono. Una espera de horas exige persistir el estado de la ejecución: diseño aparte, no en estos lotes |
| Discord con bot (más allá del webhook) | Solo con demanda; mismo patrón que Slack bot |
| Mercado Pago / Flow / Transbank, WooCommerce, Shopify | Relevantes para Chile; entran como conectores REST tras el lote de conexiones, **con la verificación de firma de #8 como base** |
| Sharp, isolated-vm, Pyodide, Monaco | Descartados por peso o por módulos nativos (§3.1, #11) |

---

## 5. Orden recomendado de construcción (lotes)

Cada lote pasa por el playbook de QA como cualquier otro; no hay dependencias entre los puntos de un mismo lote salvo donde se indica.

**Lote A: 0.13 «Código seguro»** (el pedido del dueño)
1. Infra común: `ctx.secrets`, runner de procesos (entorno limpio, tope de tiempo, matar árbol, semáforo de 4), aprobación por hash (store + diálogo + modal + regla de desatendido).
2. Tarjeta Código v1 (js/ts, python, powershell, bash, cmd) + «Editar en pestaña» + ejemplos + `RunStepRecord.log` + agente + validación.
3. **Ejecutar programa** (reusa el runner y la aprobación).
4. Pruebas 1-21 de §3.7.

**Lote B: 0.14 «Datos y archivos»** (casi todo funciones puras, fácil de probar)
Variable guardada · Convertir datos (CSV/JSON/XML/YAML) · Texto y plantillas · Comprimir/descomprimir · Cifrado y firmas (con `webhook.verify`).

**Lote C: 0.15 «Documentos y web»**
HTML → PDF y captura de pantalla (reusa el lanzador de Chrome de `video.ts`) · QR · Imágenes (`jimp`) · .ics · Portapapeles.

**Lote D: 0.16 «Conexiones»**
SFTP/FTP (con cuentas y huella de servidor) · Google Calendar · Airtable / Notion ampliado / Slack bot · Aprobación remota por Telegram y WhatsApp · Reintentos con espera, límite de frecuencia y cola · `op:"graphql"` en `http`.

**Lote E: 0.17 «Código v2»**
QuickJS estricto (por defecto para código importado) · CodeMirror 6 en el campo · Deno/Bun · `pradera.code.interpreters` · Python con entorno por plantilla · barras (EAN-13/Code128) · MQTT si hay demanda.

Razón del orden: A destraba lo más pedido y crea las dos piezas (runner y aprobación) que B-D reutilizan; B entrega valor rápido sin riesgo; C es casi gratis porque el navegador ya está; D toca cuentas y red con servicios reales, que hoy **no se han probado contra servicios reales** (según el checkpoint, Telegram y conectores siguen sin probar), así que conviene hacerlo después de cerrar esa deuda.

---

## 6. Riesgos e incógnitas

- **Kiro y otros forks de VS Code**: `ELECTRON_RUN_AS_NODE` depende del fusible `runAsNode` de Electron (activo por defecto; si se desactiva se ignora y `child_process.fork` falla, [doc de fusibles](https://www.electronjs.org/docs/latest/tutorial/fuses)). Probado en VS Code local, **no** en Kiro ni en macOS/Linux. Mitigación ya incluida: sondeo al primer uso y respaldo a `node` del PATH.
- **Versión de Node del host**: `engines.vscode ^1.90` implica Node 20 en Electron 29 [H]: allí la bandera es `--experimental-permission`. El sondeo lo resuelve; añadir una prueba por versión.
- **Antivirus/AppLocker** pueden bloquear que `Code.exe` se lance como Node en equipos corporativos [H]. Mensaje de error específico + salida por intérprete propio.
- **Red no bloqueable** en Node 22 (probado): cualquier texto de ayuda que sugiera lo contrario es incorrecto.
- **Peso**: las cifras «min» de §4 son estimaciones; medir con `esbuild --metafile` antes de aceptar cada dependencia. Hoy el vsix es 13,2 MB y el lote A no lo mueve.
- **Cambio de comportamiento del motor**: `ctx.secrets` y el nuevo `case "code"` tocan `engine.ts` (849 líneas); otro agente edita temas en paralelo, así que el lote A debe partir de un árbol limpio.
- **No probado en esta investigación**: flags de Deno, `bash` de Git en Windows, `dotnet` file-based apps, tamaño real de QuickJS empaquetado, Pyodide dentro de Node.

## 7. Fuentes

- n8n, [Code node](https://docs.n8n.io/code/code-node/) y [Execute Command](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.executecommand/) (consultadas 2026-11-16)
- Node.js, [vm: «not a security mechanism»](https://nodejs.org/api/vm.html) y [Permissions](https://nodejs.org/api/permissions.html)
- Electron, [variables de entorno (ELECTRON_RUN_AS_NODE)](https://www.electronjs.org/docs/latest/api/environment-variables) y [fusibles](https://www.electronjs.org/docs/latest/tutorial/fuses)
- Zapier, [Code by Zapier JS](https://help.zapier.com/hc/en-us/articles/8496310939021-Use-JavaScript-code-in-Zaps) · Make, [Code app](https://apps.make.com/code) · Windmill, [lenguajes](https://www.windmill.dev/docs/getting_started/scripts_quickstart) · Pipedream, [código](https://pipedream.com/docs/workflows/building-workflows/code) · Activepieces, [TypeScript](https://www.activepieces.com/resources/automation-use-cases/automation-for-typescript-developers)
- QuickJS, [quickjs-emscripten](https://github.com/justjake/quickjs-emscripten) y [issue #219](https://github.com/justjake/quickjs-emscripten/issues/219) · Pyodide, [npm](https://npmjs.com/package/pyodide) · Editores, [comparativa Monaco/CodeMirror/Sandpack](https://www.pkgpulse.com/guides/monaco-editor-vs-codemirror-6-vs-sandpack-in-browser-2026)
- Pesos de paquetes: `npm view <paquete> dist.unpackedSize license`, 2026-11-16.
- Pruebas locales (2026-11-16): `Code.exe` con `ELECTRON_RUN_AS_NODE=1` → Node v22.21.1 / Electron 39.2.7; `--permission` deniega fs y child_process pero no red; escape de `node:vm` a `process`; TypeScript con tipos ejecuta directo.
