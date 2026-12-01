---
name: Avisos y alertas
description: Avisar por el IDE, WhatsApp o correo cuando pasa algo (umbral de precio, stock en cero, archivo nuevo, error) y publicar en LinkedIn (texto, imagen o video)
triggers: linkedin, publicar video, avisa, avisame, aviso, alerta, alertar, notifica, whatsapp, wasap, wsp, mensaje, umbral, menor que, mayor que, gratis, precio 0, stock
---
Tres canales, misma tarjeta `notify`:
- IDE (por defecto): `{"kind":"notify","message":"…","level":"warn"}`.
- WhatsApp: `{"kind":"notify","channel":"whatsapp","to":"{{vars.WHATSAPP}}","message":"…","writes":true}`.
- Correo: `{"kind":"notify","channel":"email","to":"{{vars.CORREO}}","subject":"…","message":"…","writes":true}`.

El destinatario es una ENTRADA del bot: declara `WHATSAPP` ("Número que recibe el aviso, con código de país: 56912345678") o `CORREO` en `vars`, sin default. El canal en sí (token, SMTP) lo configura el usuario una vez en Tools y MCP → Canales de aviso; recuérdaselo en tu explicación si usas WhatsApp o correo.

Alertas por umbral, sin gastar IA en comparar:
1. Consigue filas con el dato (`web.table`, `excel.read`, o `ai` que devuelva un JSON array `[{"producto","precio"}]` desde `web.text`).
2. `logic.filter` con `rows`, `field`, `cmp` (`<`, `<=`, `>`, `>=`, `==`, `!=`, `contains`) y `value` → deja solo las que cumplen. Entiende precios escritos como "$ 9.990" o "0,50". El umbral va como entrada: `"value": "{{vars.UMBRAL}}"`.
3. `logic.if` con `expr` = el resultado del filtro; `else: null` para terminar en silencio cuando no hay nada.
4. `notify` por el canal pedido, con las filas en el mensaje.

Avisa solo cuando hay algo que decir. Para no repetir la misma alerta cada hora, guarda lo ya avisado con `table.upsert` y filtra contra eso, o deja que un paso `ai` con memoria decida si es nuevo.

## Publicar en LinkedIn (texto, imagen o video)
Si falta la conexión, carga primero la skill `configurar-linkedin`. La ruta sencilla es conectar el perfil personal mediante `configurar_linkedin`: estado → preparar → conectar → probar. El autor y el token se obtienen en el host; no pidas que los copien al chat. Una página de LinkedIn administrada sirve para asociar la app; el perfil personal y un sitio web externo no la sustituyen.
Dos caminos; elige según lo que la persona tenga:
- **API oficial** (`notify` con `channel:"linkedin"`): `{"kind":"notify","channel":"linkedin","message":"{{steps.texto}}","video":"{{steps.video}}","videoTitle":"…","writes":true,"saveAs":"publicado"}`. `video` = ruta de un MP4 (75 KB–500 MB, 3 s–30 min; si hay un `.srt` con el mismo nombre se sube como subtítulos) o `image` = ruta de una imagen; no los dos. Texto ≤ 3.000 caracteres. Devuelve `{id, url, mensaje}`. Necesita el canal configurado UNA vez en Tools y MCP → Canales de aviso → LinkedIn: una app de LinkedIn Developers con el producto que da `w_member_social` (persona) o `w_organization_social` (página, siendo administrador), su token de acceso (dura ~60 días) y el URN de quien publica (`urn:li:person:…` / `urn:li:organization:…`); el botón «Probar» lo comprueba sin publicar. NUNCA pidas ni escribas el token.
- **Sin app de desarrollador**: `{"kind":"web","op":"compose","red":"linkedin","perfil":"~/Pradera/perfiles/linkedin","archivo":"{{steps.video}}","texto":"{{steps.texto}}","publicar":"","visible":"si","writes":true}`. Abre LinkedIn en un navegador donde la persona ya inició sesión, adjunta el video, espera a que suba, escribe el texto y se detiene: la persona pulsa Publicar. No escribas selectores (el preajuste `red` ya los trae). `publicar:"si"` solo tras un `logic approve` aprobado.
Si el usuario dice «publica el video en LinkedIn» y no sabes si tiene el canal por API, deja una entrada `PUBLICAR` con `api` (por defecto) | `navegador` | `imagen` y un `logic switch` (ver la plantilla «Noticia de IA → imagen, video narrado y LinkedIn»).

## Revisión de publicaciones dentro de Pradera
El bot elige «Publicar con revisión» (predeterminado) o «Publicar directamente». Esa configuración la cambia la persona en el panel del bot; una skill o una plantilla no la concede. El motor revisa la pieza ya resuelta antes de subir o enviar nada. La bandeja «Publicaciones» muestra texto completo, enlace, imágenes, carruseles locales, video y subtítulos; Aprobar y publicar retoma el checkpoint sin regenerar los medios. Rechazar no publica. Una espera de revisión no es un error que el agente deba corregir, repetir ni escalar de modelo.

Entrega los medios como archivos locales (`image`/`video` en LinkedIn, `imagen`/`video`/`archivos` en Meta, `archivo` en web). Si solo hay URL de imagen o video para Meta y se requiere revisión, descarga antes el archivo con las herramientas de archivos/HTTP y usa la ruta: la revisión necesita la copia visible que se enviará. El enlace normal de un post de Facebook (`enlace`) sí se muestra completo.

No agregues otra aprobación genérica para reemplazar esta revisión final. Se conserva `logic approve` cuando corresponde a una decisión distinta o a ramas de negocio. `publicar:"si"` en web sigue respetando el modo de publicación del bot; vacío solo prepara el compositor. Si un envío pierde su confirmación, revisa primero la red: la bandeja pide confirmar que no se publicó antes de preparar un reintento.
