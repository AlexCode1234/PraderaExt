---
name: Higgsfield para imagen y video
description: Usar modelos de Higgsfield desde una plantilla Pradera conectada por MCP
triggers: higgsfield, imagen con modelos cloud, video con modelos cloud, analizar video, modelos de video, cinematic video
---
La conexión **Higgsfield** es un servidor MCP remoto. Pradera puede conectarlo desde **Tools y MCP → Agregar**, autorizando la cuenta en el navegador cuando se solicite. La primera conexión puede instalar `mcp-remote` con `npx`; requiere Node.js/npm y acceso a red. La conexión no acredita que exista una suscripción, saldo o crédito de generación.

## Antes de usarlo
- Comprueba que el servidor `higgsfield` aparece conectado y consulta sus herramientas disponibles. La lista real del servidor determina sus nombres y argumentos.
- Sigue la descripción y el esquema de cada herramienta MCP. No inventes identificadores de modelos, opciones, parámetros de tamaño o valores de crédito.
- La generación puede consumir créditos del usuario. Expón el costo estimado si la herramienta lo permite y nunca repitas una solicitud pagada con resultado desconocido. Consulta estado antes de reintentar.
- Las solicitudes de texto dentro de flujos usan referencias `{{steps.<id>.campo}}` y se interpolan al ejecutarse. Conserva el id de trabajo y comprueba su estado antes de declarar que la imagen o el video están listos.

## Flujo de trabajo audiovisual
1. Define propósito, audiencia, formato, duración, ritmo, personajes, continuidad y referencias originales antes de generar.
2. Genera primero imágenes de referencia para personajes y escenas cuando los modelos disponibles lo permitan. Reutiliza las referencias admitidas por el modelo de video para sostener identidad, vestuario y paleta.
3. Genera planos cortos con una acción, encuadre y movimiento de cámara concretos. Conserva el orden de planos para montar la secuencia. El generador local de Pradera dibuja por código y no sustituye un modelo de video.
4. Para narración, usa las tarjetas `voice` o `eleven` de Pradera y una voz configurada por conexión. Solicita intención, emoción, pausa y énfasis por frase, sin imitar a una persona identificable sin autorización.
5. Para música, usa `eleven` con `op:"musica"` si la conexión y el plan habilitan composición. Especifica emoción, instrumentación, tempo aproximado, evolución por secciones y si debe ser instrumental. Para una canción usa la tarjeta `eleven.partitura` y la receta «Dirigir banda sonora y canción por escenas». Define letra propia, versos, coro y duración por sección.
6. Para escenas de guion, usa imágenes y pistas locales en la tarjeta `video`. Para concatenar clips remotos de video usa un editor o herramienta de montaje que admita esos clips. Ajusta duración, cortes, subtítulos, cámara, iluminación, mezcla de voz y música, y revisa la hoja de contacto cuando el director o el flujo la genere.

Para un videoclip con protagonista recurrente, sigue «Personaje persistente y hoja de modelo». La receta de generación oficial de Higgsfield está en https://github.com/higgsfield-ai/skills/tree/main/higgsfield-generate .

Si el modelo remoto solo devuelve un enlace y no un archivo que Pradera pueda consumir, conserva el enlace en los resultados y explica esa limitación. No afirmes que un video fue renderizado o descargado localmente sin un archivo comprobable.
