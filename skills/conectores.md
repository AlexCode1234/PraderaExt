---
name: Conectores y cuentas
description: Telegram, Slack, Discord, Google Sheets y Drive, Notion, GitHub y almacenamiento S3/R2/MinIO con cuentas guardadas; qué cuenta necesita cada uno y recetas cortas
triggers: telegram, bot de telegram, slack, discord, google sheets, planilla, hoja de cálculo, hojas de google, google drive, drive, notion, github, issue, pull request, s3, r2, cloudflare, minio, bucket, aws, cuenta, conector, avisar por, registrar en
---
**Cuentas.** Todo conector usa una CUENTA que la persona crea una vez en Tools y MCP → Cuentas (la clave se pide en un cuadro seguro y queda cifrada). Tú NUNCA pides ni escribes claves, tokens ni URL de webhook: la tarjeta solo lleva `"account"` con el nombre de la cuenta, o vacío si tiene una sola de ese servicio. Dile qué cuenta debe crear y cómo se consigue (abajo). Los datos que cambian de un bot a otro (id de chat, planilla, carpeta, repo) van como entradas (`vars`).

**Qué cuenta necesita cada uno**
- Telegram (`telegram.*` y el disparador `telegram`): token del bot. En Telegram: @BotFather → `/newbot` → copiar el token. Para el id del chat: escribirle algo al bot y abrir `https://api.telegram.org/bot<TOKEN>/getUpdates` (en `chat` → `id`; los grupos son negativos). Para que un bot escriba a una persona, ella debe haberle escrito antes (botón Iniciar).
- Slack (`slack.send`): URL de webhook entrante (api.slack.com/apps → Incoming Webhooks). Discord (`discord.send`): URL de webhook (Ajustes del canal → Integraciones → Webhooks).
- Google (`sheets.*`, `drive.*`): clave JSON de una cuenta de servicio (Google Cloud: activar Sheets API y Drive API, IAM → Cuentas de servicio → clave JSON). IMPORTANTE: hay que COMPARTIR la planilla o carpeta con el correo de la cuenta de servicio (termina en `.iam.gserviceaccount.com`), como Editor si se va a escribir. Una cuenta de servicio no tiene espacio propio en Drive: para subir archivos la carpeta debe estar en un «Drive compartido».
- Notion (`notion.*`): token de una integración interna (notion.so/profile/integrations) y, en cada base, «⋯ → Conexiones» para agregarla.
- GitHub (`github.*`): token personal con permiso de issues (y lectura de pull requests).
- S3 (`s3.*`): endpoint, región, bucket, access key y secret. Sirve para Amazon S3, Cloudflare R2 (región `auto`) y MinIO.

**Cómo se usan**
- `{"kind":"conn","op":"telegram.send","chat":"{{vars.TELEGRAM_CHAT}}","text":"…","writes":true}`. Todas las que envían o escriben llevan `"writes": true`.
- Hojas: `sheets.read` devuelve filas `{cabecera: valor}`; `sheets.append` recibe `rows` (lista de objetos) y ubica cada dato por el NOMBRE de la columna (si la hoja está vacía crea la cabecera); `sheets.update` busca por `key` (columna) = `keyValue` y cambia `values`.
- Notion: `notion.read` aplana cada propiedad a una columna; `notion.create` recibe `properties` por nombre (`{"Nombre":"…","Estado":"Pendiente"}`).
- Un resultado por tarjeta en `{{steps.nombre}}`; para recorrerlo usa «Por cada fila».

**Recetas cortas**
- Aviso por Telegram: trigger `rss` (o `cron`) → `telegram.send` con el título y el enlace.
- Registro en Sheets: trigger `webhook` → `sheets.append` con `rows:"{{trigger.body}}"` → `notify`.
- Responder por Telegram: trigger `telegram` (con `prefix:"/estado"` si es un comando y SIEMPRE con `chats:"{{vars.TELEGRAM_CHATS}}"`, la lista de ids de chat permitidos separados por coma: sin lista el bot le responde a cualquier persona que le escriba y solo queda un aviso en el registro) → lo que haga falta → `telegram.send` con `chat:"{{trigger.message.chatId}}"`.
- Respaldo: trigger `folder` → `drive.upload` o `s3.upload` con `path:"{{trigger.file}}"`.
- Pendientes de GitHub a Notion: `github.issues` → «Por cada fila» → `notion.create` → «Fin del ciclo».
