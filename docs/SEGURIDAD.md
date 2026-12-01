# Seguridad

## Dónde guarda Pradera tus llaves

- Las llaves, tokens y contraseñas (ElevenLabs, LinkedIn, TikTok, YouTube, correo, bases de datos…) se guardan en el **almacén cifrado del editor** (`SecretStorage` de VS Code: el llavero de tu sistema, no un archivo de texto).
- Un bot solo lleva el **nombre** de su variable secreta (`{{vars.NOMBRE}}`). El valor no está en la plantilla, ni en el JSON del bot, ni en los registros.
- Las variables secretas pueden atarse a un **sitio** (por ejemplo, solo valen para `example.com`): el motor solo las entrega a una tarjeta que se conecta a ese dominio o a un subdominio suyo.
- Al **exportar** bots y plantillas los secretos **no salen**. Pradera además **te avisa y te pide confirmar** si encuentra algo con forma de llave dentro del contenido que vas a exportar o importar.
- Las CLI de `claude`/`codex` se usan **con la sesión que ya tienes iniciada**: Pradera no les pide ni copia tus credenciales.
- Las redes se conectan por sus **vías oficiales** (OAuth o app de desarrollador). Pradera no te pide la contraseña de tus redes.

## Qué NO pegar en una plantilla

- Llaves de API (`sk-…`, `sk_…`, `AKIA…`, `ghp_…`, `AIza…`, `EAA…`), tokens (JWT `eyJ…`), claves privadas (`-----BEGIN … PRIVATE KEY-----`).
- Contraseñas, códigos de verificación y códigos de respaldo.
- Direcciones (URL) que lleven el usuario y la clave metidos dentro de la dirección.
- Archivos de credenciales (JSON de cuentas de servicio, `.env`).
- Tus rutas personales, correos, ids de cuentas o de apps, ni datos de clientes.

Usa siempre una **variable secreta** y escribe el valor en el campo del bot. Si una llave se filtró (en un chat, un commit o una plantilla), **revócala en el servicio y crea otra**: borrarla del archivo no basta.

## Reglas de convivencia con la IA

- No le pegues llaves a un chat; Pradera tiene un formulario de datos que las recibe enmascaradas.
- Las tarjetas que **escriben o publican** piden aprobación: revisa antes de aprobar. El modo automático de publicación es opcional, se activa por bot y por red, y solo actúa si la pieza pasó la revisión interna.
- Los topes de gasto de los servicios de pago (`pradera.higgsfield.*`) están para que los uses. Revísalos antes de encender un servicio de pago.

## Cómo reportar un problema

- **Fallos y dudas comunes**: abre un *issue* en el repositorio. No pegues llaves, tokens, correos ni capturas con cuentas.
- **Vulnerabilidades**: **no** las publiques en un issue. Usa el *reporte privado de vulnerabilidades* de GitHub (pestaña *Security* del repositorio → *Report a vulnerability*), con los pasos para reproducirlo.
- Si encuentras una llave tuya en el repositorio, revócala primero y avisa después.
