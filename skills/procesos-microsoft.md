---
name: Briefs de producción en Outlook y Teams
description: Buscar el brief vigente, contrastar comentarios de Teams y preparar una respuesta para producción
triggers: outlook, teams, work iq, microsoft 365, correo corporativo, brief de produccion
---
Desde Tools y MCP, agrega **Microsoft 365 (Work IQ)** y consulta las herramientas disponibles. El preset usa el servidor stdio del proyecto de Microsoft. Requiere acceso organizacional, licencia compatible y consentimiento aplicable. La persona hace el inicio de sesión interactivo. Para el servicio remoto Work IQ, la facturación y las políticas dependen del tenant. Ver la documentación de la modalidad concreta antes de consumir el servicio. No pedir tokens en el chat.

Para un tráiler encargado por correo, busca primero por el nombre distintivo del proyecto, remitente y periodo. Recupera el último brief y cita su fecha. Lee comentarios del chat de producción al que la cuenta ya tenga acceso. Si hay cambios contradictorios entre correo y chat, guarda ambas citas y deja la decisión al responsable. Redacta asunto y cuerpo, y guarda un archivo local de revisión. Crear un borrador en Outlook requiere una herramienta que lo ofrezca expresamente; devuelve el identificador del borrador solo si el servicio lo confirma. Para distribuir el anuncio pide el destino y sigue la autorización de publicación del flujo.

Una integración alternativa con Microsoft Graph utiliza OAuth delegado. Leer los encabezados puede requerir solo Mail.ReadBasic; para leer el cuerpo del brief hace falta Mail.Read. Crear un borrador usa Mail.ReadWrite y no requiere Mail.Send. Las operaciones de lectura de chats para Teams necesitan una cuenta laboral compatible y permisos de chat. Una sesión de Chrome puede facilitar la pantalla de acceso; por sí sola no configura el conector Graph. Pradera incorpora el preset Work IQ; la ruta Graph requiere un cliente registrado/configurado por el equipo.

Fuentes: https://github.com/microsoft/work-iq · https://learn.microsoft.com/en-us/graph/api/user-post-messages?view=graph-rest-1.0 · https://learn.microsoft.com/en-us/graph/api/chat-list-messages?view=graph-rest-1.0 .
