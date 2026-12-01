# Conexión de LinkedIn

Pradera puede publicar por la API oficial con el perfil personal. La app se asocia a una página de LinkedIn administrada; esa asociación no cambia el autor del post. Un perfil personal o un sitio web externo no sustituyen la página de empresa que pide LinkedIn para crear la app.

La ruta preferida es reutilizar una app y página propias si existen. Si se autorizó crear la presencia del proyecto y no hay página, se prepara una de Pradera con los datos reales del proyecto. No se elige la página predeterminada de Member Data Portability: ese producto sirve para exportar datos y no para publicar.

## Autorización

En la app habilita **Share on LinkedIn** y **Sign In with LinkedIn using OpenID Connect**. En Auth registra exactamente el retorno mostrado por Pradera; por defecto es `http://127.0.0.1:8766/pradera/linkedin/callback`. Copia el Client ID, que es público, al canal. Guarda el Client Secret con el campo cifrado de **Clave de la app**.

**Conectar LinkedIn** abre el navegador habitual. El host solicita `openid profile w_member_social`, comprueba el state y el retorno local, canjea el código directamente con LinkedIn y consulta `/v2/userinfo` para reconocer el autor. El token y la clave se guardan en SecretStorage del IDE. Los bots reciben solo estado y datos públicos. El puerto de retorno solo escucha durante ese intento y la operación caduca a los cinco minutos.

**Cancelar conexión** interrumpe también el canje. **Desconectar y borrar credenciales** elimina las claves locales; para retirar además el consentimiento en LinkedIn, usa la configuración de aplicaciones autorizadas de esa cuenta. **Probar sin publicar** comprueba acceso y versión de la API sin crear un post. No es una prueba de publicación completa.

La opción avanzada de token manual y URN permite conservar integraciones existentes o un autor de organización con los permisos apropiados. El webhook sigue siendo para texto e imagen; un video por API necesita una cuenta autorizada para la API.

## Bots

La skill `configurar-linkedin` utiliza `configurar_linkedin` con `estado`, `preparar`, `conectar` y `probar`. Para conexiones sin herramientas nativas funciona el bloque `linkedin` con los mismos campos públicos. Ambos caminos respetan el perfil de herramientas permitido. La creación de app/página requiere un navegador capaz de actuar y autorización del usuario; la herramienta del canal no pretende crear esas entidades por API.

El video ya producido y el punto de control se conservan. Después de conectar, se puede retomar la tarjeta fallida. La configuración no publica el video ni sustituye una aprobación del flujo.

## Evidencia local

`test/linkedin-config.ts`: autorización, retorno/state, permiso de publicación, consulta de identidad, cancelación durante canje, aislamiento de secretos, MCP/bloques/perfil, desconexión y selección real de la skill. Usa dobles de fetch y no abre sockets. `test/contexto-capacidades.ts` conserva la compatibilidad de skills y el descubrimiento progresivo.

Fuentes primarias: [Authorization Code Flow](https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow), [ejemplo oficial con localhost](https://learn.microsoft.com/en-us/linkedin/shared/authentication/sample-applications), [OpenID Connect](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2), [Native Clients](https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow-native), [asociación de una app y una página](https://www.linkedin.com/help/linkedin/answer/a548360).

Se usa una app propia con secreto cifrado y retorno registrado. La variante nativa PKCE requiere habilitación de LinkedIn y no se presupone disponible para toda app.
