# Pradera

Una pradera 3D estilo anime dentro de VS Code (y Kiro / Cursor). Perritos, gatos y robots viven ahí y **hacen tus tareas repetitivas**: cada bot tiene una *plantilla* —un flujo por pasos, tipo n8n— que corre por horario, cuando llega un archivo a una carpeta, cuando le sueltas un archivo encima, o a mano.

## Cambios de 0.29.0

- Voces guardadas con nombre e idioma, reutilizables sin volver a buscar el ID. Selección de varias voces para personajes.
- Perfil técnico propio de cada bot: explicación del mecanismo, imágenes pertinentes y gráficos comparables; fuente solo en el texto de publicación.
- Música ElevenLabs con modelo explícito, reutilización del audio generado y errores visibles, sin reemplazo silencioso por música local.
- [Configuración y evidencia multimedia](homura-multimedia.md).

## Cambios de 0.28.0

- Director y Guionista con gancho, explicación, ejemplo visible y remate; skills cargadas según su etapa.
- Narración y diálogos sin truncado silencioso. Los golpes visuales acompañan frases completas.
- Compatibilidad del barrido y tarjetas para afirmaciones que no son un gráfico numérico.
- [Criterios editoriales y muestra local reproducible](guion-editorial.md).

## Cambios de 0.27.1

- Revisión de videos con pista de escucha local sincronizada, compatible con el audio del IDE. El video original se conserva para publicar.
- Los medios funcionan al restaurar el panel y las plantillas de publicación anteriores respetan el modo elegido en el bot.

## Cambios de 0.27.0

- Cada bot elige publicar con revisión o directamente. La bandeja **Publicaciones** muestra texto completo, enlaces, imágenes, carruseles locales, video y subtítulos antes de aprobar.
- Los pendientes se conservan al recargar y se retoman desde el envío, sin regenerar los medios. Los envíos sin confirmación requieren comprobar el resultado antes de repetirlos, también en modo directo.
- [Uso y alcance de la revisión](publicaciones-revision.md).

## Cambios de 0.26.0

- Conexión guiada de LinkedIn: autorización en tu navegador, identificación automática del perfil, token cifrado y fecha de vencimiento. Se mantienen el token manual y las páginas de empresa en opciones avanzadas.
- Los bots pueden preparar y comprobar el canal mediante `configurar_linkedin` o un bloque `linkedin`, sin recibir claves. Nueva skill `configurar-linkedin` con la ruta más sencilla: publicar como perfil personal y reutilizar una página de LinkedIn administrada para asociar la app.
- Cancelar interrumpe la autorización; Desconectar borra las credenciales locales. «Probar sin publicar» no crea publicaciones.

## Cambios de 0.25.2

- Corregido el error de Bruno al renderizar la salida completa del Director: acepta el guion directo o el resultado con `guion` e `imagenes`, valida las escenas antes de recorrerlas y conserva las imágenes.
- Integrado el cambio concurrente que quita la pregunta por cada escritura; la tarjeta «Esperar aprobación» conserva su función.

## Cambios de 0.25.0

- Skills de guion, actuación de personajes, novela, manga y videoclip, y plantilla «Historia original por etapas».
- Descubrimiento de recetas, referencias, campos de tarjetas y esquemas MCP según la etapa actual.
- Selección de varias voces por nombre y cuenta, y de archivos musicales producidos por tarjetas previas.
- Formularios grandes agrupados en acordeones.
- Lector de la pestaña habitual con permiso por sitio y peticiones firmadas de Pradera. El complemento se carga desde Tools y MCP → Navegador → Ver carpeta del complemento.
- Integración de la espera humana del compositor de redes y recuperación de objetivos pendientes.

Las fuentes y el diseño de la integración están en [Dirección creativa y capacidades](direccion-creativa-capacidades.md).

## Usarla

1. `Pradera: Abrir la pradera` (o el ícono de la barra lateral).
2. **Agregar bot** → Perrito, Gato o Bot.
3. Click en un bot → nombre, color, animación, plantilla, horario, conexión de IA. Ahí mismo: **Ejecutar ahora**, **Darle un archivo**, **Dormir** (deja de correr solo), **Editar flujo**, **Quitar**.
4. **Chat con el agente** → cuéntale qué quieres automatizar; te devuelve la plantilla lista y la guardas o asignas con un click.
5. **Plantillas** → importar, exportar, duplicar, asignar. **Tools y MCP** → conexiones de IA, servidores MCP, herramientas incluidas, skills.

Sobre cada bot ves su nombre, su plantilla, cada cuánto corre y qué está haciendo.

## Disparadores

| trigger | cuándo corre | payload |
|---|---|---|
| `cron` | por horario (se ajusta por bot en su panel) | `{{trigger.type}}`, `{{trigger.at}}` |
| `folder` | llega un archivo a `path` que calza con `pattern` | `{{trigger.file}}` `name` `stem` `ext` `dir` `size` |
| `drop` | arrastras un archivo sobre el bot | igual que `folder` |
| `onSave` | guardas en el IDE un archivo que calza con `glob` | igual que `folder` |
| `manual` | botón **Ejecutar ahora** | — |

El payload de la primera entrada queda disponible en todos los pasos. Cualquier plantilla acepta además ejecución manual y archivo arrastrado. Arrastre: desde el explorador del sistema o desde el explorador de VS Code (mantén **Shift** al soltar); también está **Darle un archivo** y el menú contextual *Pradera: Ejecutar bot con un archivo*.

## Herramientas incluidas (sin instalar nada)

`fs` (buscar, leer, escribir, copiar, mover, borrar) · `excel` · `pdf` · `word` · `web` (scraping: texto, tablas, enlaces, selectores) · `email` (IMAP/SMTP: leer, borradores, enviar) · `ai` (IA con memoria entre ejecuciones) · `llm` · `table` (datos locales persistentes) · `http` · `logic` (si, esperar, sumar/contar) · `notify` · `mcp` (cualquier servidor MCP).

Pradera no pregunta antes de cada paso que escribe o envía: lo que debe revisarse antes de salir se frena con la tarjeta «Esperar aprobación» del flujo. Los secretos se declaran en `vars` con `"secret": true`, se piden una vez y viven cifrados en el IDE; nunca se exportan.

## Código y programas (0.14)

Dos tarjetas del grupo «Código»: **Código** (JavaScript, TypeScript, Python, PowerShell, bash o cmd) y **Ejecutar programa** (un ejecutable y su lista de argumentos, sin shell). Los datos del flujo llegan al código por el objeto `input` (`{{…}}` NO se interpola dentro del código) y el resultado vuelve como JSON; modos «una vez» y «por cada fila».

- **No hay aislamiento de seguridad.** JavaScript/TypeScript corre en un proceso aparte con el modelo de permisos de Node (sin leer ni escribir fuera de su carpeta, sin lanzar programas), pero la red NO se corta y Node dice que no es un límite de seguridad. Python, PowerShell, bash, cmd y los programas corren con todos los permisos de tu usuario. Pradera usa el intérprete que ya tienes instalado y nunca instala nada.
- **Aprobación por huella.** El código solo corre si una persona aprobó exactamente ese código (más lenguaje, variables de entorno, carpeta, tiempo y modo) en el cuadro del IDE, que muestra el código completo. Si cambia algo, se pide de nuevo. Las plantillas importadas, las del agente y las de fábrica llegan sin aprobar. Las ejecuciones desatendidas (horario, carpeta, webhook, correo, Telegram) con código sin aprobar fallan con un aviso y no abren cuadros. El agente de chat y el editor no pueden aprobar nada.
- **Secretos.** Solo por variables de entorno declaradas en la tarjeta (`{"API_KEY": "{{vars.API_KEY}}"}`); el proceso no hereda el entorno del IDE y los valores secretos se tapan en la salida, el registro y el historial.
- **Límites.** Tiempo máximo (30 s por defecto, 600 como tope; al vencer se mata todo el árbol de procesos), salida de 1 MB, resultado de 8 MB, 4 procesos de código a la vez, carpeta temporal por ejecución (se borra al terminar). En «Probar», JavaScript/TypeScript aprobado corre; los demás lenguajes y los programas se saltan salvo que marques la tarjeta como «probable».

## Conexiones de IA

El agente y los pasos de IA usan una *conexión*: **CLI** (Claude Code, Codex, Kiro, o cualquier ejecutable que lea el prompt por stdin) o **cloud** (API de Anthropic, o cualquier API compatible con OpenAI: OpenAI, OpenRouter, Ollama local, LM Studio). Se administran en **Tools y MCP**. Las claves se piden en un cuadro seguro del IDE.

**Crear conexión, sesión propia y modelos (0.21).** En **Tools y MCP → Conexiones de IA → Crear conexión** un asistente de cinco pasos: tipo (CLI en este equipo —Claude Code, Codex, Kiro u otro ejecutable— o proveedor por API) → nombre → iniciar sesión → probar → modelos. Las conexiones de fábrica siguen ahí y se conectan igual.

- **Sesión propia por conexión CLI.** Cada conexión de Claude Code o Codex puede tener su propia carpeta de cuenta, creada por Pradera en el almacenamiento global de la extensión (`<globalStorage>/cuentas/<id>`; nunca en el proyecto ni en el espacio de trabajo). Al ejecutar, el programa recibe `CLAUDE_CONFIG_DIR` (Claude) o `CODEX_HOME` (Codex) apuntando a esa carpeta, y se le quitan del entorno heredado las variables que cambian la autenticación (`ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL`, `CLAUDE_CODE_OAUTH_TOKEN`, la carpeta de la otra herramienta y, en Codex, `OPENAI_API_KEY`): manda la sesión de la conexión, no la global. Todo pasa por una sola función (`envParaCli` en `src/runner/llm.ts`). Opciones avanzadas por conexión: «Usar la sesión global» (como antes) o «Elegir otra carpeta…». Las conexiones guardadas antes siguen con la sesión global. Kiro y los ejecutables propios usan la sesión que guarde el propio programa.
- **Iniciar sesión (sin terminal).** En Claude Code y Codex, «Iniciar sesión» muestra un panel de pasos en la misma pantalla: *Preparando…* → *Abre esta página para autorizar: <sitio> [Abrir] [Copiar enlace]* (en Codex, además *Tu código: XXXX-XXXXX [Copiar]*) → *Esperando que termines en el navegador…* [Cancelar] → *Sesión iniciada* (y se refrescan el estado y los modelos), o *No se pudo: <motivo> [Abrir en una terminal]*. Por dentro Pradera lanza el programa oculto, con la carpeta de cuenta de la conexión: **Codex** con `codex login --device-auth` (de su salida saca la dirección y el código de un solo uso; la dirección debe ser `https` de `auth.openai.com`) y **Claude** con `claude auth login --claudeai`, con `BROWSER` apuntando a un guion temporal propio que no abre nada y solo anota la dirección (debe ser `https` de `claude.ai`, `claude.com` o `console.anthropic.com`, o un subdominio); también sirve la dirección si el programa la imprime. El navegador solo se abre cuando la persona pulsa «Abrir» y el panel antes le dice el sitio (solo el host). Si el programa pide pegar un código, aparece un cuadro: lo que se pega va al programa por su entrada estándar y se olvida. Un solo ingreso a la vez por conexión, «Cancelar» mata el proceso y borra el guion, y hay un tope de 10 minutos. Si el programa no se puede lanzar, no entrega una dirección válida en ~25 s, entrega una de un sitio no permitido o termina con error, el panel lo dice en una línea y ofrece «Abrir en una terminal» (el flujo anterior: terminal del IDE con el entorno de la conexión). Kiro y los ejecutables propios siguen con la terminal. Las ayudas del programa se miran una vez (`claude auth login --help`, `codex login --help`): sin `--claudeai` se usa `claude auth login` a secas; sin `--device-auth` o sin `auth login` se ofrece la terminal. Pradera nunca pide, lee, guarda ni muestra usuario, contraseña, tokens ni archivos de credenciales, nunca usa `setup-token` ni `--with-api-key`, y de la salida del programa solo conserva la dirección y el código: el resto no va ni al canal de salida ni a la pantalla (el canal solo recibe líneas propias).
- **Probar.** En Claude Code y Codex, «Probar» le pregunta al propio programa (`claude auth status`, `codex login status`, con el entorno de la conexión): no llama al modelo ni gasta cupo; «Probar con un mensaje» hace la llamada mínima («responde solo: ok») y es aparte; si el programa no tiene ese comando, «Probar» usa la llamada mínima. En las demás conexiones, la llamada mínima. Estado visible y con fecha en la lista (y si fue según el programa o con un mensaje): conectada · sesión vencida o sin iniciar · programa no encontrado · error. Si una ejecución falla por sesión vencida, el error nombra la conexión y el IDE ofrece «Iniciar sesión» (que abre la terminal; el panel de pasos se usa desde Tools y MCP).
- **Quitar.** Pregunta si además se borra la carpeta de cuenta (por defecto se conserva; las carpetas que elegiste tú nunca se borran desde Pradera).
- **Modelos.** Se cargan al crear la conexión y con «Actualizar modelos»; la interfaz dice de dónde salió cada uno: *del servicio* (Anthropic `GET /v1/models`, OpenAI y compatibles `GET /models`, Ollama `GET /api/tags`), *del programa* (Codex entrega su catálogo con `codex debug models --bundled`, o el `model` de su `config.toml` de la cuenta), *de fábrica* (Claude Code: `opus`, `sonnet`, `haiku`, los alias que acepta `--model`) o *escrito por ti* («Agregar modelo»). Ninguno se muestra como verificado hasta que «Probar modelo» hace la llamada con él. El modelo por defecto de la conexión se usa cuando la tarjeta no trae uno; el de la tarjeta manda. En las tarjetas «IA con memoria» e «IA sin memoria» el campo Modelo es una lista de la conexión elegida (con «el de la conexión» por defecto y «Otro…» para escribir uno); el panel del bot y el chat del agente también eligen modelo, y el modo Objetivo usa el del bot. Exportar un bot o una plantilla nunca incluye la carpeta de cuenta. Receta: `skills/conexiones.md`.

## ElevenLabs, formatos con imagen y bot de promoción (0.17)

- **Conexión «ElevenLabs»** (Tools y MCP → Conexiones de IA): voz natural, efectos de sonido, música y transcripción. La llave vive solo en el almacén cifrado del IDE (`xi-api-key` en cada llamada); la conexión guarda únicamente la voz por defecto (id) y el modelo. La tarjeta «Texto a voz» la acepta como cualquier conexión de voz; hay tarjetas «Efecto de sonido», «Música» y «Transcribir audio». Un video con `scene:"guion"` puede narrar con ella (`narrarCon`), usar música de un archivo (`audio.musica.archivo`) y efectos de archivo en un instante (`audio.efectos`). Los errores 401/402/429 salen en español y sin la llave. Detalle: `skills/elevenlabs.md`.
- **Formatos con imagen** para el guion: `imagen-fondo` (imagen del usuario a pantalla completa con velo de contraste medido y cámara lenta) y `captura` (captura en un marco neutro, con zona resaltada y acercamiento). Imágenes de hasta 12 MB.
- **Plantilla `promo-redes`**: tema + imágenes → guion con IA → video narrado con ElevenLabs → texto de la publicación → *aprobación humana* → abre el compositor de Facebook e Instagram con el video y el texto y se detiene: el botón Publicar lo pulsas tú. Usa la tarjeta «Preparar publicación (web)» con un perfil de navegador donde ya iniciaste sesión; nunca escribe usuarios ni contraseñas ni salta verificaciones. Los selectores de cada red son una base a ajustar (no se probaron contra los sitios reales). Ejemplo de bot: `docs/ejemplos/promo-redes.bot.json`.
- **Higiene**: `.gitignore` completo y `node scripts/barrido-secretos.mjs` (archivo:línea y tipo, nunca el valor); la suite lo ejecuta.

## Imagen local y herramientas de datos (0.18)

- **Imagen local**: genera una imagen en tu equipo (sin nube) con stable-diffusion.cpp (`sd-cli`), de a una por vez, sin shell. Pradera **no instala ni descarga** el programa ni los modelos: los pones tú y los apuntas en Ajustes (`pradera.localImage.*`). Pasos, licencias y errores en `docs/generacion-local.md`. Plantilla `imagen-local-video` (imagen local → video con el formato `imagen-fondo`).
- **Variable guardada** (valor que persiste entre ejecuciones, por bot) · **Convertir datos** (CSV, JSON, XML, YAML) · **Comprimir / descomprimir** (zip con defensa contra rutas que escapan y bombas de descompresión) · **Cifrado y firmas** (sha256, HMAC para verificar webhooks con `{{trigger.raw}}`, base64 y AES-256-GCM; la clave vive en una cuenta «Clave de cifrado y firmas» en SecretStorage, nunca en la tarjeta).
- Dependencias nuevas: `yaml` y `fast-xml-parser` (MIT, JS puro, van dentro del paquete).

## Objetivo y praderas (0.19)

- **Modo Objetivo** (0.19; 0.21: «bot con objetivo»): «Nuevo bot con objetivo» (botón junto a «Agregar bot») crea un bot SIN plantilla que, con la conexión y el modelo que elijas, construye su propia plantilla para cumplir la meta y sigue hasta lograrla; en un bot que ya tiene plantilla, Pradera pregunta una vez si mejorarla (versiones nuevas del mismo id), armar una nueva (la anterior se conserva y hay botón para volver) o crear otro bot. La IA recibe el perfil del bot (plantilla, entradas no secretas, nombres de cuentas y conexiones, MCP con sus herramientas reales, skills) y la memoria del objetivo.
  - **Persistencia**: 8 vueltas por defecto o «sin tope»; con «sin tope» frenan el tiempo (12 h por defecto, `pradera.goal.maxMinutes`), el costo en US$ (si la conexión lo informa) y las llamadas a la IA, y la espera crece entre fallas (5 s → 15 s → 1 min → 5 min → 15 min). Un freno deja el objetivo «en pausa» con su botón «Seguir». El atasco no termina el objetivo: lleva el registro de enfoques ya probados, exige uno distinto y cada 4 fallas seguidas replantea en hitos. Errores de infraestructura no cuentan como vuelta; sesión vencida deja «esperando». Se guarda tras cada vuelta y, con «seguir al abrir», se reanuda al abrir el IDE. Bitácora: últimas 30 vueltas + enfoques e hitos.
  - **Necesidades** (bloque `necesito`): servidores MCP (los presets de Pradera se agregan solos en «autónomo»; cualquier otro pide confirmación con el comando exacto), cuentas o conexiones (la llave la escribes tú), datos, herramientas propias y memoria. MCP ya no viene apagado en los objetivos (`pradera.goal.useMcp`).
  - **Autonomía** (tres niveles; los valores viejos «aprobar»/«autónomo» se migran): *Guiado* (apruebas cada vuelta), *Autónomo* (solo pregunta por lo que sale a terceros y por MCP fuera de los presets) y *Autónomo con herramientas propias* (la IA puede PROPONER herramientas JavaScript; no aprueba nada por sí misma).
  - **Código: nada corre sin aprobación explícita, en ningún nivel.** Aprueba una persona (por defecto: ve el código completo y lo que dice su autor; Aprobar o Rechazar con motivo) o, si lo eliges por objetivo (`pradera.goal.revisionCodigo`, `pradera.goal.juez.*`), primero un *juez* (otra IA, conviene una distinta a la del bot): solo ve código, lenguaje, para qué se necesita, meta y reglas; responde JSON estricto; `rechazar` vuelve al autor (3 seguidos → espera a una persona); `duda`, errores o `aprobar` con riesgos van a la persona. El juez no puede aprobar lo que no es JavaScript, `program`, variables de entorno, carpeta propia ni código con red, procesos, `eval`, módulos, ofuscación o texto dirigido al revisor (`barreraCodigo`). La aprobación va atada a la huella del código; cada revisión queda registrada y las herramientas muestran quién las aprobó; se pueden revocar. El juez reduce el riesgo pero NO es un aislamiento: el intérprete JS (permisos de Node: sin archivos fuera de su carpeta temporal, sin subprocesos) **no corta la red**, y el código que toque la red siempre lo decide una persona. Los secretos y las llaves no llegan a la IA ni a la bitácora; lo que devuelve una ejecución viaja como DATO delimitado. Un objetivo a la vez por bot.
  - Al cumplir, el último flujo queda como plantilla del bot (`objetivo-<bot>` o la que se mejoró). Comandos: «Pradera: Darle un objetivo a un bot», «Pradera: Nuevo bot con objetivo» y «Pradera: Detener el objetivo de un bot». Receta: `skills/objetivo.md`.
- **Praderas** (cajas de bots, como las cajas de Pokémon): varias praderas con nombre propio («Finanzas», «TI»…); la barra de arriba trae ‹ nombre · contador › y una lista para saltar directo, con nueva / renombrar / reordenar / eliminar. El mundo 3D muestra solo los bots de la pradera activa (y recuerda la última abierta); el panel de cada bot trae el selector «Pradera» para moverlo. Son **organización visual**: los bots de una pradera que no miras siguen con sus horarios, webhooks, carpetas, Telegram y objetivos, y cambiar de pradera nunca detiene nada. Las otras praderas se marcan si tienen un bot trabajando, esperando una aprobación o con error, y los avisos de aprobación dicen en qué pradera vive el bot. Eliminar una pradera con bots pide a cuál moverlos (nunca borra bots); la última no se elimina. El tope de etiquetas visibles en el mundo (5) ahora es por pradera.

## Lienzo libre y señales de problema en el editor (0.20)

- **Lienzo libre**: en el editor de plantillas, arrastra una tarjeta por el cuerpo y se mueve donde quieras (rejilla de 20 px; con **Alt** sin rejilla). Mover una tarjeta **solo cambia dónde se ve** (`pos: {x, y}` en la tarjeta): el orden de ejecución y las ramas no cambian. El orden se cambia con ◀ ▶, **Alt + flechas** o arrastrando el asa ⠿ (esta última, solo en línea recta). Mayús + clic o un marco (Mayús + arrastrar el fondo) selecciona varias; con el teclado, las flechas mueven la tarjeta enfocada (Mayús = paso grande) y Ctrl+Z / Ctrl+Y deshacen y rehacen.
- **Zoom**: Ctrl + rueda (o pellizco), botones + / − / 100 % / «Ajustar a la vista» (25 %–200 %), desplazamiento arrastrando el fondo (o Espacio / botón del medio) y minimapa cuando el flujo no cabe. El zoom se recuerda por plantilla en el estado del webview, no dentro de la plantilla.
- **Ordenar** acomoda las tarjetas por capas siguiendo el orden y las ramas (vertical u horizontal); **Quitar posiciones** vuelve a la línea recta de siempre. Una plantilla sin `pos` se guarda idéntica a antes.
- **Señales de problema**: con las ejecuciones recientes de los bots que usan la plantilla, cada tarjeta muestra la insignia de la última ejecución (ok + cuánto tardó / «falló 2 de 5» / «no corrió»); la que falló lleva borde y un pulso suave (se apaga con «reducir movimiento»), su mensaje de error al pasar el cursor y la conexión que llega hasta ella marcada. Arriba, un resumen («última ejecución hace 5 min · tardó 6,0 s · falló en «…»») y un selector del bot y de la ejecución que se pintan. Mientras un bot ejecuta la plantilla, la tarjeta en curso se resalta en vivo.

## Observabilidad, IA con herramientas y variables (0.20)

- **Historial con traza.** Cada ejecución guarda, por tarjeta: cuándo empezó, cuánto tardó, los campos que recibió **ya interpolados**, lo que dejó, el error, y —dentro de un «Por cada fila»— **una entrada por vuelta** (se guardan las primeras 50 y las últimas 10, con aviso de cuántas se omitieron; cada registro dice su vuelta, y con ciclos anidados «2.5»). Al final queda qué había en `steps.*` (nombre, tipo, tamaño, valor recortado) y las entradas del bot usadas (las secretas como ••••). Todo pasa por la redacción de secretos y por topes (≈2.000 caracteres por campo, ≈20.000 por prompt, ≈300 kB por ejecución; si se pasa, avisa qué recortó). Se conservan las últimas **30** ejecuciones por bot, con escritura atómica. Los datos quedan solo en este equipo. Ajuste `pradera.trace.level`: `completo` (por defecto), `basico` (sin entradas ni prompts) o `apagado` (no guarda historial).
- **Inspector de ejecuciones**: botón «inspector» en el historial del panel del bot. Lista (fecha, disparador, duración, ok/error) con «solo con error»; línea de tiempo con barras de duración (marca la más lenta); al abrir una tarjeta: entradas, salida en JSON y en **tabla** (primeras 100 filas), error, y navegación **vuelta a vuelta** para ver cómo cambia cada valor. Para las de IA: prompt de sistema, de entrada, respuesta, herramientas llamadas, tokens (entrada, salida, caché leída y escrita), costo, tiempo, conexión y modelo. Totales por ejecución y por bot (tokens, costo, tiempo promedio, tasa de fallas), «Copiar como JSON» y «Exportar a archivo». Lo que el proveedor no informa (Codex, un CLI propio, algunas APIs) dice «no informado»: nunca un cero inventado.
- **IA con memoria**: `system` (prompt de sistema propio), `model` (opcional) y `engine` (CLI local o proveedor cloud). **Herramientas** (`tools`): `mcp`, `http` (la IA aporta query y cuerpo; la dirección es la tuya), `flow` (otro flujo de la plantilla), `kb` (conocimiento) y `table` (tabla local), por un protocolo de texto igual para toda conexión: la IA pide ```` ```tool {"name","args"} ````, el motor ejecuta SOLO las declaradas y le devuelve el resultado como DATO delimitado y sin instrucciones. Tope de 8 llamadas (máximo 20) y de tiempo. Lo que escribe o envía exige `"writes": true`, no corre en «Probar», y en el modo Objetivo cuenta como salida a terceros. Si una salida requiere revisión humana, el flujo debe incluir «Esperar aprobación». Las cabeceras con llaves nunca llegan a la IA ni al historial. **Memoria por red**: `memory.store` = el id de una base de datos (postgres, mysql o sqlite de Tools y MCP) y la memoria vive en su tabla `pradera_memoria`. Receta: `skills/observabilidad.md`.
- **Crear variables** (`{op:"define", values:{nombre: valor}}`) y **Renombrar variables** (`{op:"rename", map:{viejo: nuevo}, keep?}`): valores fijos como `{{steps.nombre}}`, y cambio de nombre de lo que dejó una tarjeta (error claro si el viejo no existe o el nuevo es el id de una tarjeta).

## El agente

- **Memoria** en SQLite (`pradera.sqlite` en el almacenamiento de la extensión): conversaciones, mensajes, hechos durables que aprende de ti y contexto de trabajo. Puedes ver, agregar y borrar lo que recuerda.
- **Skills**: recetas en markdown (`skills/` de fábrica + tu carpeta, `Pradera: Abrir carpeta de skills del agente`). Se cargan según lo que pidas.
- **Contrato**: catálogo de módulos, herramientas reales de los MCP que marques, plantillas y bots existentes. Botón *Ver contrato* en el chat.
- Puede proponer un servidor MCP que falte; lo agregas con un click (con confirmación).

## Temas

Tema × modo × estación, con cambio en vivo desde el botón de la paleta de la barra (o en los ajustes `pradera.tema`, `pradera.modo`, `pradera.estacion`).

- **Estilo**: *Anime pradera* (el de siempre), *Neón nocturno* (mundo de noche con brillo opcional e interfaz de terminal), *Pixel-art 8-bit* (mundo 3D a baja resolución con paleta cerrada de 32 colores e interfaz 8-bit con título en tipografía de píxeles propia) o *Plastilina* (materiales mate, sombras blandas, pasteles saturados e interfaz clay). Un tema es un JSON en `media/themes/` con `world`, `ui` (claro y oscuro) y `video`; se valida al cargar y, si está mal, se usa «anime» con un aviso.
- **Modo**: claro, oscuro o *nativo* (sigue el tema de color del IDE y cambia con él).
- **Estación**: primavera, verano, otoño o invierno sobre cualquier tema (recolorea por nombre de material, tiñe el cielo y suma pétalos, hojas o nieve; no toca los modelos).
- Los videos usan los colores del tema cuando el flujo no define `colores`; con *Pixel-art*, la escena `camara-pixel` usa además su paleta. Escena: `terminal`.
- Sin tipografías de terceros: solo las fuentes del sistema. Las etiquetas de bots cercanos no se enciman (se compactan o suben con un hilito hasta su bot). El brillo (bloom) se apaga solo si los cuadros caen o si el sistema pide menos movimiento.

## Los bots saben dónde pisan (0.21)

Los bots ya no se atascan contra la mesa, los árboles ni los arbustos: al cargar la escena se arma un **mapa de obstáculos** con las cajas envolventes reales de las mallas de `scene.glb` (cada objeto con su huella en el plano, su altura y su tipo: *saltable* — mesa, piedra baja, cerco —, *rodeable* — cabaña, árboles, arbustos —, *pisable* — flores, pasto, camino — o *interactivo* — el escritorio y las plantas que se riegan). Se recalcula si cambia la escena o el tema. El bot planifica una ruta (A* sobre una rejilla, suavizada) que **rodea** lo rodeable con una curva natural, **salta** lo saltable cuando rodearlo cuesta bastante más y hay espacio libre al otro lado (el robot salta menos que el perro y la gata), no atraviesa a otros bots (uno cede el paso si van de frente) y, si se atasca ~1,5 s, hace un gesto, cambia de destino y, tras 3 atascos seguidos, se va a un punto libre lejano; si queda dentro de algo (al cargar, al soltarlo o al cambiar de tema) sale al punto libre más cercano. Al trabajar se para **frente** al escritorio, no dentro. De paso hacen gracias: el robot riega arbustos y arbolitos, el perro olfatea y rodea un árbol, la gata se sube a una piedra o cerco bajo y se queda sentada. Con «reducir movimiento» no hay saltos ni agua: solo rodea. Para verlo: abrir `test/preview.html?nav` (dibuja las huellas — amarillo saltable, rojo rodeable, cian interactivo — y la ruta de cada bot; `?pos=x,z;x,z;x,z` coloca a los bots). Lógica pura y probada en `webview/navegacion.ts` / `test/navegacion.ts`.

## Sonidos libres y «Escuchar audio» (0.22)

Dos tarjetas nuevas para que un video suene bien. **Buscar sonido libre** usa Openverse (API pública, sin llave): `buscar` efectos y música, `descargar` el archivo con su `.credito.json` (autor, licencia, enlace y texto de atribución) y `creditos` para juntar el texto listo para pegar en la publicación. Por defecto solo trae licencias que permiten uso comercial y nunca las «sin derivadas» (un video recorta y mezcla); `licencia: cc0` trae solo dominio público. Una cuenta «Openverse» (opcional, en Tools y MCP → Cuentas) sube el límite de uso: Pradera pide y renueva sola el token y nunca lo escribe en una plantilla ni en el historial.

**Escuchar audio** analiza un audio o la pista de un video EN TU EQUIPO, con el Chrome o Edge que ya usa el video (sin dependencias nuevas): `medir` (volumen LUFS aproximado, silencios, energía y brillo, tempo con su confianza, golpes, secciones), `imagen` (PNG con onda y espectrograma), `cortes` a compás, `sincronia` de unos cortes con los golpes, `planos` (cortes de imagen de un video), `resumen` para pasárselo a una IA y `colocar` efectos en su segundo exacto (o al empezar una palabra) en una pista WAV que el guion de video acepta como `audio.efectos`. Solo `transcribir` (ElevenLabs, con eventos sonoros) envía el audio fuera del equipo, y lo avisa. El tempo solo es confiable con ritmo estable; no describe timbre ni emoción. Skill: `skills/sonido.md` · plantilla: `sonido-para-video`.
## Navegador, variables globales y el formulario del agente (0.22)

**El agente ya puede mirar un panel.** Con un bloque ```explorar abre la página (con tu permiso, en un perfil propio de Pradera con tu sesión), espera a que cargue y recibe un informe compacto y sin secretos: título, texto visible, controles con su selector, tablas y la FORMA del JSON que usa la página (claves y tipos; nunca cookies ni cabeceras). Solo lectura: no hace clic ni escribe. Si la página pide iniciar sesión, te ofrece **«Abrir para iniciar sesión»** (una ventana donde entras TÚ; Pradera no escribe nada).

**Tarjeta Navegador** (`browser`, sobre el Chrome o Edge instalado con puppeteer-core): abrir, esperar, leer (texto, html, tabla, lista, atributo), contar, clic, escribir, elegir, tecla, desplazar, captura y `datos_de_red` (el JSON de las respuestas XHR/fetch del panel). Selectores por CSS, texto visible o rol+nombre, con alternativas. Seguridad: lista de dominios permitidos (navegar o enviar formularios fuera se bloquea), sin descargas ni `file://` ni red local, máximo 40 pasos y tope de tiempo; lo leído es dato, no instrucciones. El paso `iniciar_sesion` escribe tu clave SOLO desde una variable secreta atada a un sitio, en un formulario de ese mismo dominio, y se detiene ante CAPTCHAs y segundos factores; lo recomendado es «Abrir para iniciar sesión». Plantilla de fábrica: «Revisar pendientes de un panel con sesión».

**Formulario de datos.** Cuando al agente le falta un dato tuyo (dirección, usuario, clave, id) emite un bloque ```pedir y ves un formulario en la conversación: secretos enmascarados, y para cada dato eliges si es **global** (todos tus bots, `{{global.NOMBRE}}`) o de un bot o una plantilla. El valor de un secreto va directo al cofre cifrado del IDE: nunca entra a un prompt, a la conversación, a la memoria del agente ni al historial (la IA solo sabe que está «guardada»). Un secreto puede atarse a un **sitio** (`example.com`): solo se entrega a tarjetas http, web o navegador hacia ese dominio. Se administran en **Tools y MCP → Variables** y los perfiles en **→ Navegador**. En el modo Objetivo, «necesito: dato/cuenta» muestra el mismo formulario.

## Formato portable

`.flow.json` (`pradera.flow/1`) plantilla · `.bot.json` (`pradera.bot/1`) bot · `pradera.bundle/1` bots + plantillas. Importar/exportar desde **Plantillas**. Editar: **Editar flujo** abre el JSON; al guardar se valida y se aplica solo.

## Desarrollo

```bash
npm install
npm run build        # dist/extension.js + dist/webview.js + sql-wasm.wasm
npm test             # toda la suite en paralelo (ver «Pruebas» abajo); test:rapido, test:cambios y test:serie
node test/activate.cjs   # humo del bundle real
node scripts/preview-server.mjs   # vista previa del webview en http://127.0.0.1:5187
npm run package      # pradera-<versión>.vsix
```

```
src/extension.ts        activación, comandos, árbol lateral, siembra
src/panel.ts            panel de la pradera + protocolo host ⇄ webview (types.ts)
src/store.ts            bots/plantillas, variables y secretos, import/export
src/db.ts               memoria del agente (SQLite vía sql.js)
src/runner/engine.ts    FlowRunner: pasos, payload, cron, vigilancia de carpetas, cola por bot
src/runner/llm.ts       conexiones de IA: CLI y cloud
src/runner/mcp.ts       cliente MCP (stdio / http) + catálogo de servidores
src/runner/modules.ts   fs, excel, pdf, ai, table, http, aggregate
src/runner/office.ts    word, web, email
src/agent/*             contrato, skills, panel de chat
webview/world.ts        escena three.js: toon de 3 tonos + contorno, actores, anclas
webview/main.ts         interfaz
blender/gen.py          genera 4 GLB:  blender -b --factory-startup -P blender/gen.py
scripts/gen-fauna.mjs   genera zorro.glb y mapache.glb:  node scripts/gen-fauna.mjs
```

### Pruebas (0.23): cuál usar y cuándo

La suite tiene 35 baterías (≈ 3.300 pruebas, sin red real, sin GPU, sin IA real). Se corre en paralelo y el tiempo de cada batería queda a la vista.

| Comando | Cuándo | Qué hace |
|---|---|---|
| `npm test` | antes de entregar una versión | Compila una vez y corre TODAS las baterías repartidas en `PRADERA_TEST_JOBS` procesos (por defecto 4). Falla si pasa de 15 min de reloj. |
| `npm run test:rapido -- chat editor` | mientras desarrollas | Solo esas baterías (nombre de batería o de archivo: `chat`, `editor`, `elevenlabs`, `direccion-022`, `chatTests`…). `npm run test:lista` las enumera. |
| `npm run test:cambios` | al terminar un cambio | Elige las baterías según los archivos tocados desde la última corrida COMPLETA verde (`test/.out/ultima-verde.json`). Lo que no esté en el mapa corre todo. |
| `npm run test:serie` | si sospechas de interferencia entre baterías | El comportamiento anterior: todas, una tras otra, en un solo proceso (≈ 30 min). |

- **Variables**: `PRADERA_TEST_JOBS=N` (trabajadores), `PRADERA_TEST_LIMITE_MIN=M` (tope de la corrida completa, 15 por defecto; súbelo en un equipo lento). También `--jobs=N`, `--limite=M`, `--sin-compilar`, `--forzar`.
- **Tiempos**: cada corrida imprime la tabla por batería, las 30 pruebas más lentas y las 15 secciones más lentas, y la guarda en `test/.out/tiempos-paralelo.txt` (serie: `tiempos-serie.txt`; las duraciones medidas reparten la carga en la corrida siguiente: `test/duraciones.json`).
- **Mapa archivo → baterías** (`test:cambios`): `test/mapa-baterias.mjs`. Sale solo del grafo de imports de cada prueba; ahí solo se agregan las reglas de lo que no se importa (plantillas, skills, CSS del webview…).
- **Agregar una batería**: una función `xxxTests(ok, eq, tmp, root)` en `test/xxx.ts` y UNA línea en `BATERIAS` de `test/harness.ts`. Cada batería recibe su carpeta temporal propia; los servidores usan puerto efímero (`listen(0)`); una batería que necesite un recurso exclusivo lo declara con `exclusiva: "nombre"` y el runner no la corre junto a otra con el mismo nombre.
- **Plazos**: arrancar el navegador y abrir una página local tienen techo de 60 s en las pruebas (`test/entorno.ts`); son techos, no pausas. Las esperas son por condición (`until`, `settled`), no `sleep` fijos.
- **La página de pruebas** `test/preview.html` se GENERA (`node test/compilar.mjs`, lo hace `npm test`) desde `test/preview.plantilla.html` + `src/panelMarkup.ts` (`cuerpoPanel`, el mismo marcado que usa el panel real). No se edita a mano: agrega el elemento en `src/panelMarkup.ts`.

### Modelos

Modelos propios, generados por código de este repositorio: `media/models/{samoyedo,gata,robot,scene}.glb` con `blender/gen.py` (Blender, solo bpy/bmesh) y `zorro.glb` y `mapache.glb` con `node scripts/gen-fauna.mjs` (three.js). Contrato con el runtime: clips `idle walk work sleep celebrate wave` (+ `run` en perro y gata, `water` en el robot); materiales `tint_*` se recolorean por bot (el samoyedo no tiene), `glow_*` emiten; la escena trae `Terrain`, `anchor_work_N`, `anchor_porch_N`, `anchor_desk`, `anchor_water_N` + `anchor_tree_N` (arbolitos que riega el robot) y `block_*` (escala = radio de la zona donde no se pasea; desde 0.21 solo son respaldo: los obstáculos salen de las mallas). El material `water` marca el nivel bajo el cual los bots no caminan.

## Arranque limpio, herramientas propias y procesos vivos (0.23)

**Arranque limpio (por defecto).** Claude Code cargaba, en cada llamada de Pradera, TUS hooks, plugins, memoria e instrucciones personales y todos tus servidores MCP: el agente de Pradera recibía órdenes ajenas y herramientas que no le tocaban. Ahora cada conexión tiene un modo de arranque: **limpio** (tu sesión, pero sin nada de lo tuyo: `--setting-sources ""`, `--strict-mcp-config`, sin skills ni herramientas propias del programa, carpeta de trabajo neutra), **cuenta propia** (la carpeta de cuenta de la 0.21) o **global** (como antes, con aviso). No hay que volver a iniciar sesión. Si el programa instalado no tiene una opción que el modo necesita, Pradera cae a otro modo y lo avisa en una línea.

**Perfiles de agente.** Lo que recibe la IA según el uso (chat, objetivo, tarjeta de IA, juez de código): su rol, sus servidores MCP, las herramientas permitidas y prohibidas y el modelo. Editables por conexión (Tools y MCP → Conexiones de IA → «Perfiles de agente»); cada bot puede cambiar el suyo con el campo `perfilAgente` (la pantalla por bot llega en una versión próxima). Nunca se le dan archivos, terminal ni internet propios; el juez no recibe ninguna herramienta.

**Pradera como servidor de herramientas de sus agentes.** Un servidor MCP local (127.0.0.1, un token efímero por proceso) le da al agente `explorar_pagina`, `pedir_datos`, `validar_plantilla`, `guardar_plantilla`, `probar_flujo`, `ejecutar_flujo`, `ver_ejecucion` y otras, con las mismas barreras de siempre (aprobación de la persona para lo que sale a terceros, código solo con revisión humana, secretos tapados en todo resultado). Los bloques de texto siguen funcionando como respaldo.

**Procesos vivos.** Claude Code tarda ~6 s en arrancar; con un proceso por mensaje cada turno del chat y cada vuelta de un objetivo lo pagaban. Ahora el chat y el modo Objetivo usan un proceso persistente por conversación o bot (entrada y salida en flujo), más una reserva ya arrancada para el próximo chat. Ajustes: `pradera.cli.maxVivos` (3), `pradera.cli.reserva`, `pradera.cli.inactividadMin` (10). Se cierran al desactivar la extensión y los que queden tras recargar la ventana se limpian al activar. En el chat verás «· proceso vivo» o «· arrancando». Codex sigue con un proceso por llamada.

**Subagentes del Objetivo.** Opcional: explorador, armador y revisor con contexto acotado y solo las herramientas de su papel.

**Verificación real.** Con la sesión de Claude iniciada: `node scripts/verificar-cli-limpio.mjs` hace ~5 llamadas mínimas y reporta, por modo, hooks de usuario ejecutados, servidores MCP vistos por el modelo, tokens de entrada, tiempos y la memoria de un proceso vivo (sin imprimir respuestas, rutas ni secretos).

## Entradas con tipo (0.24.1)

Cada entrada de una plantilla (`vars`) puede declarar su **tipo** y el panel del bot dibuja el control justo: nadie escribe ids a mano. Tipos: `texto` (por defecto) · `texto-largo` · `numero` · `si-no` · `opcion` (+ `opciones`) · `url` · `carpeta` y `archivo` (botón «Elegir…») · `conexion` (+ `clase`: texto, voz, musica, imagen, eleven) · `voz` (+ `de`: la entrada de conexión de la que salen las voces) · `modelo` · `cuenta` (+ `servicio`) · `pagina-meta` · `perfil-navegador` · `base-de-datos`. Lo que se guarda es siempre el id (de la conexión, de la voz, de la cuenta); lo que se ve es el nombre. También: `etiqueta` (nombre legible), `grupo` (Fuentes · Voz y música · Publicación · Avanzado; plegables, las obligatorias arriba), `vacio` (rótulo de la opción vacía) y `mismaQue`. Una entrada con comportamiento definido estando vacía es opcional y no sale como «Falta»; solo las `required`. Un valor que no calza (por ejemplo el id de una voz escrito donde va la conexión) se marca con una explicación y el flujo no parte hasta corregirlo. El id de cada conexión se ve y se copia en su tarjeta de Tools y MCP. `node scripts/meta-entradas.mjs` aplica la tabla de tipos, etiquetas y grupos a `templates/*.flow.json`.

## Video diario de tecnología e IA (plantilla `video-diario-tecnologia`)

Todos los días a las 09:00 lee canales RSS de tecnología e IA, elige UNA noticia (distinta de los temas de los últimos 7 días), y arma un video vertical con voz, música y subtítulos. Para que el público no se aburra de siempre lo mismo, **el código fija cada día cómo se ve**: la tarjeta «Plan del día» (`src/runner/rotacion.ts`) toma la fecha (día de la semana + semana del año) y decide el tipo de pieza (noticia con imágenes y lámina · explicación con pantalla dividida y terminal · antes y después con comparador · historia corta con personajes animados · dato grande con atmósfera · pixel art), el estilo de casa, la familia de paleta, el ritmo, la transición, la música y la atmósfera, sin repetir ninguna combinación de los últimos 14 días. El Director recibe ese plan como restricciones, el plan se rechaza si le faltan los formatos del día y el motor lo impone sobre el guion aunque la IA lo ignore. Junto al video queda `AAAA-MM-DD-direccion.txt`: el plan escena a escena (encuadre, cámara, luz, fondo, ritmo, texto, voz; en una historia, elenco y gestos) para que lo leas.

Antes de publicar, la hoja de contacto mide el video: si queda quieto (> 40 %), con texto cortado o fuera de la zona segura, o con personajes superpuestos o cortados, **ese día no se publica**: avisa el motivo y deja los archivos en `~/Pradera/video-diario`. Si la publicación sale, anota la noticia, el tema y la combinación usada. Ejemplo de bot: `docs/ejemplos/video-diario-tecnologia.bot.json`.

**Lo que tienes que configurar (4 cosas):**
1. **Voz y música con ElevenLabs** (opcional pero recomendado): crea la conexión «ElevenLabs» en Tools y MCP → Conexiones de IA con tu llave (queda en el almacén cifrado del IDE) y elígela por su nombre en «Voz de la narración» (`VOZ`) y en «Música de fondo» (`ELEVEN`, con el botón «Usar la misma»); «Qué voz usa» (`VOZ_ID`) lista las voces de esa conexión por nombre (con «Oír» cuando ElevenLabs entrega una vista previa) y `VOCES` reparte voces distintas entre los personajes de los días de historia. Vacío = voz del equipo y música generada por Pradera.
2. **LinkedIn**: Tools y MCP → Canales de aviso → LinkedIn (token y autor; para el video por la API). Con `PUBLICAR = navegador` en vez de la API, deja en `PERFIL` una carpeta de navegador donde ya iniciaste sesión (no se escribe ninguna contraseña); con `ninguno` solo arma el video.
3. **Generación local de imágenes**: Ajustes `pradera.localImage.*` (ver `docs/generacion-local.md`). Con ella el Director pide de 1 a 3 imágenes cinematográficas por video (de a una, ~1 min cada una); sin ella compensa con piezas hechas por código.
4. **`APROBAR`**: por defecto `si`: antes de publicar te llega «¿Publico esto?» con la noticia, el video, la hoja de contacto, el plan y el texto; si rechazas, o nadie responde en 6 horas, no se publica nada. Con `no` publica directo (recomendado solo cuando ya confías en el control de calidad).

Otras entradas: `FUENTES` (seis canales verificados), `DURACION` (30 a 45 s), `ASPECTO` (9:16), `EFECTOS = si` (busca un efecto libre en Openverse, lo suena en cada cambio de escena y agrega su crédito al texto), `PRESENTADOR` (imagen opcional, solo los días de explicación) y `FECHA` (solo para pruebas: simula otro día del plan de rotación).
