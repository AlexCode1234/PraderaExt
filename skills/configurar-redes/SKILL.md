---
name: configurar-redes
description: Preparar y probar conexiones para publicar videos de Homura en Instagram, Threads, TikTok o YouTube, o continuar un envío que quedó subido sin publicar.
metadata:
  triggers: conectar instagram, configurar instagram, conectar threads, configurar threads, conectar tiktok, configurar tiktok, youtube borrador, publicar youtube, conectar redes
---

Usa el MCP nativo `configurar_redes` con `accion:"estado"`, `"preparar"` o `"probar"` y `redes:["instagram","threads","tiktok","youtube"]` (elige solo las necesarias). Preparar crea cuentas locales reutilizables; no obtiene autorizaciones ni publica. Las claves se definen en **Tools y MCP → Cuentas**, nunca en el chat, el código ni las plantillas.

Consulta el estado primero y reutiliza cuentas existentes. En la sección plegable de redes están los requisitos y enlaces oficiales. Prueba la identidad autorizada antes de asignarla al bot. Informa separadamente cuenta preparada, autorización pendiente, prueba de acceso y publicación confirmada.

Para administrar apps de Meta existe el MCP oficial `https://mcp.facebook.com/devtools`. Preparar redes registra **Meta Social oficial (Codex)**: un puente de protocolo incluido en Pradera que usa el cliente Codex instalado y su autorización oficial. No lee tokens, no inicia turnos de IA ni consume contexto de un modelo. Si falta autorización, conecta `meta-social` en Codex mediante su OAuth oficial y vuelve a probar. Meta rechaza el registro dinámico del proxy genérico `mcp-remote`; no lo uses ni suplantes un cliente. Comprueba el catálogo real antes de anunciar conexión. Este MCP administra apps y revisiones; publicar videos usa las cuentas de Conectores. Si una gestión devuelve `not_confirmed`, la confirmación interactiva está pendiente: muestra la acción concreta y completa ese paso con la persona en el panel oficial; no repitas la misma llamada ni simules una aprobación.

- **Instagram:** cuenta profesional y permisos de Instagram Login. Usa `instagram.publicar_directo` para esa cuenta; `instagram.publicar` sigue usando la cuenta Meta por Página. El directo recibe `video` local para revisión y `videoUrl` pública del mismo archivo. Pradera compara los bytes antes del envío.
- **Threads:** `threads.publicar` crea el contenedor y luego publica; no declares éxito por crearlo. Requiere `threads_basic`, `threads_content_publish` y `videoUrl` pública del mismo `video` revisado. Texto máximo 500 caracteres: prepara una versión breve sin cortar palabras.
- **TikTok:** define el client key de la app y su client secret en el campo cifrado de Cuentas; luego usa **Conectar TikTok**. Login Kit Desktop debe registrar `http://127.0.0.1:*/oauth/tiktok` y conceder `user.info.basic,video.publish`. Pradera usa state y PKCE, guarda los tokens en SecretStorage y los renueva antes del vencimiento. `tiktok.cuenta` obtiene Creator Info y sus opciones. `tiktok.publicar` usa MP4 local, privacidad elegida entre esas opciones y los ajustes permitidos. Direct Post público requiere auditoría de TikTok. La subida al inbox deja borrador. Conserva `publish_id` y consulta `tiktok.estado`; no subas otra vez para averiguar qué pasó.
- **YouTube:** conecta el canal con OAuth desde Cuentas. Para la petición de publicar usa visibilidad `public` explícita y la audiencia infantil correcta. `youtube.estado` comprueba procesamiento y privacidad; `youtube.publicar_existente` termina el mismo video del canal autorizado sin reenviar bytes. Una URL de video privado no acredita publicación pública.

Configura las cuentas en `redesVideo` de la tarjeta de revisión. Sin API disponible, el compositor del navegador usa el perfil **TuCanal** de Pradera; la persona inicia sesión una vez. El lector de la pestaña habitual es de lectura y no autoriza clics de publicación. No copies cookies ni automatices verificaciones. Conserva la revisión del usuario y el destino elegido.

Si aparece **Falta completar la publicación**, continúa esa revisión. Pradera conserva el identificador anterior. Ante resultado incierto comprueba el envío existente antes de crear otro; no regeneres video, voz ni música para reparar la conexión. No apruebes una revisión por la persona.

Fuentes: [Instagram](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login), [Threads](https://developers.facebook.com/documentation/threads/posts), [TikTok Direct Post](https://developers.tiktok.com/doc/content-posting-api-reference-direct-post), [YouTube videos.update](https://developers.google.com/youtube/data/reference/rest/v3/videos/update).
