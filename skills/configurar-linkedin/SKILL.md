---
name: configurar-linkedin
description: Preparar, conectar y comprobar el canal oficial de LinkedIn cuando un bot necesita publicar texto, imágenes o video y falta su configuración.
metadata:
  triggers: configurar linkedin, conectar linkedin, conector linkedin, canal linkedin
---

Configura el canal que usa `notify` con `channel:"linkedin"`. Conserva el archivo generado y el punto de control del flujo; después de conectar se retoma la publicación, sin rehacer el video.

Usa la herramienta `configurar_linkedin`. Si el modelo no tiene herramientas, emite un bloque `linkedin` con el mismo JSON y espera el resultado de Pradera.

1. `{"accion":"estado"}`: comprueba si ya está conectado, su cuenta, vencimiento y qué falta. Para videos por API revisa `videoPorApi`: un webhook listo no sube videos por la API. Un estado listo acredita configuración; `probar` comprueba acceso sin publicar.
2. Si falta app, `{"accion":"preparar"}` abre LinkedIn Developers en el navegador habitual. Revisa primero las apps existentes. La ruta más sencilla es publicar como el **perfil personal** y reutilizar una página de empresa de LinkedIn ya administrada por la persona para asociar la app. Su perfil personal o un sitio web externo no sustituyen esa página. Crea una app llamada **Pradera** si el usuario pidió crear/configurar el conector. Asóciala únicamente a una página de la que sea propietario o administrador: esa asociación es permanente. Si no hay página administrada y el usuario autorizó crear la presencia del proyecto, crea una página de Pradera con datos reales del proyecto. No uses la página predeterminada de Member Data Portability para publicar.
3. Habilita los productos **Share on LinkedIn** y **Sign In with LinkedIn using OpenID Connect**. En **Auth → Authorized redirect URLs** registra exactamente `http://127.0.0.1:8766/pradera/linkedin/callback` (o el retorno que muestra el canal).
4. Guarda solo los datos públicos: `{"accion":"preparar","clientId":"ID_PUBLICO_DE_LA_APP","redirectUri":"http://127.0.0.1:8766/pradera/linkedin/callback"}`. El **Client Secret** se guarda con **Tools y MCP → Canales de aviso → LinkedIn → Guardar clave de la app**. No lo leas ni lo incluyas en chat, variables normales, código o plantillas.
5. `{"accion":"conectar"}` abre el consentimiento de LinkedIn. Si falta la clave, el IDE muestra el campo cifrado. El host solicita `openid profile w_member_social`, obtiene el autor y guarda el token cifrado. La persona resuelve un login, MFA o consentimiento que LinkedIn le exija. No extraigas cookies de su perfil.
6. Si el estado es `conectando`, espera el consentimiento; no consultes en círculo. En un objetivo, declara `necesito:[{"tipo":"cuenta","servicio":"linkedin","para":"autorizar la publicación por API"}]` en el bloque `objetivo`: Pradera espera esa cuenta y retoma cuando quede conectada. Tras el consentimiento consulta `estado` y llama `{"accion":"probar"}`. Si faltan permisos o venció la autorización, corrige ese dato y reconecta; no repitas una publicación para diagnosticar. El token debe pertenecer al autor y el diagnóstico no sustituye el consentimiento de publicación del flujo.

Para publicar como página se necesitan permisos de organización y un administrador; la conexión guiada conecta el perfil personal. No conviertas un URN personal en uno de organización ni inventes IDs. Si el usuario no indicó la página ni delegó su elección, pídele elegirla una vez antes de asociar la app. Conserva una elección o delegación ya concedida. Mientras tanto se puede preparar el compositor web si el usuario lo eligió.

La prueba del canal no debe publicar contenido. Una publicación final conserva la tarjeta «Esperar aprobación» cuando el flujo la tiene. Informa por separado app preparada, cuenta autorizada, prueba sin publicar y publicación real.

Fuentes: [OAuth de LinkedIn](https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow), [ejemplo oficial con retorno local](https://learn.microsoft.com/en-us/linkedin/shared/authentication/sample-applications), [OpenID Connect](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2), [Videos API](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/videos-api).
