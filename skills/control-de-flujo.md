---
name: Control de flujo y datos
description: Webhooks, RSS y correo como disparadores, varias salidas según un valor, subflujos, flujo de error, aprobación de una persona, y ordenar, unir o recortar listas y fechas
triggers: webhook, api que me llama, recibir datos, post, n8n, zapier, rss, feed, entrada nueva, llega un correo, correo nuevo, según, segun, switch, casos, si falla, error, reintentar, subflujo, otro flujo, reutilizar, aprobar, aprobación, aprobacion, confirmar antes, ordenar, duplicados, repetidos, primeras, últimas, ultimas, top, columnas, renombrar, unir, cruzar, buscarv, fecha, días, dias, ayer, hace una semana, vencimiento, paralelo, a la vez, al mismo tiempo, simultaneo, simultáneo, ramas
---
**Disparadores nuevos** (siempre `steps[0]`):
- `{"trigger":"webhook"}` — otro programa hace `POST` a la dirección local del bot (su panel la muestra, con un token). Llega en `{{trigger.body}}` (JSON ya convertido: `{{trigger.body.cliente}}`), `{{trigger.query.x}}` y `{{trigger.headers.x}}`. Solo escucha en este equipo: para recibir desde internet el usuario necesita su propio túnel. Con 5 tokens malos seguidos desde un mismo origen (5 min) ese origen queda bloqueado 10 min y recibe 429 con `Retry-After`; mientras tanto ni el token correcto entra desde ahí.
- `{"trigger":"rss","url":"{{vars.RSS}}","every":15}` — corre UNA vez por entrada nueva: `{{trigger.item.titulo}}`, `.url`, `.fecha`, `.resumen`. No uses un ciclo: cada entrada es una ejecución.
- `{"trigger":"email","host":"{{vars.EMAIL_HOST}}","user":"{{vars.EMAIL_USER}}","pass":"{{vars.EMAIL_PASS}}","every":15}` — una ejecución por correo nuevo sin leer: `{{trigger.mail.from}}`, `.fromName`, `.subject`, `.text`, `.uid`, `.messageId`. Declara las tres entradas (EMAIL_PASS con `"secret": true`). No marca leído: si hace falta, agrega `email.markRead` con `"uids":"[{{trigger.mail.uid}}]"`.
- En RSS y correo la primera revisión solo toma nota de lo que ya existe. Díselo al usuario para que no espere avisos de lo antiguo.

**Según el valor** (varias salidas; mejor que encadenar `if`):
```
{"id":"s1","kind":"logic","op":"switch","title":"¿De qué trata?","value":"{{trigger.item.titulo}}",
 "cases":[{"label":"Urgente","contains":"caída","to":"s2"},{"label":"Caro","cmp":">","value":"100000","to":"s3"},{"label":"Exacto","equals":"pagado","to":"s4"}],
 "default":null}
```
Gana el primer caso que calza. `to` / `default`: id de una tarjeta, `null` = terminar, sin poner = seguir con la siguiente. Cada rama que no deba continuar en la tarjeta de al lado termina con `"next": null`.

**Subflujo**: la plantilla usa `"flows"`; un flujo ejecuta a otro con `{"kind":"logic","op":"call","flow":"<id>","input":{"cliente":"{{steps.fila.nombre}}"},"saveAs":"resultado"}`. Allá `input` es `{{trigger.body}}`. Devuelve lo último que dejó, o lo que diga su tarjeta `{"op":"return","value":"{{steps.total}}"}`. El flujo llamado parte con `{"trigger":"manual"}`. Nunca un flujo que se llame a sí mismo ni en círculo.

**Errores**:
- Por tarjeta: `"onError":"continue"` (anota y sigue) o `"onError":"goto","onErrorTo":"s9"`. Después puedes revisar `{{steps.error.mensaje}}`. Úsalo en pasos que pueden fallar sin que importe (una web caída), no en los que guardan plata o datos.
- Para toda la plantilla: `"onError":{"flow":"si-falla"}` en la raíz, y un flujo `si-falla` que empieza con `{"trigger":"error"}` y avisa con `{{trigger.flow}}`, `{{trigger.step}}` y `{{trigger.error}}`. Recomiéndalo en todo flujo que corre solo (horario, webhook, RSS, correo). Un flujo puede tener el suyo propio: `"onError":{"flow":"otro-flujo"}` dentro del flujo (en el editor, la barra «Si este flujo falla» sobre sus tarjetas); manda sobre el de la plantilla y no puede ser el mismo flujo.

**Esperar aprobación** antes de enviar, publicar o borrar: `{"kind":"logic","op":"approve","message":"¿Publico esto?\n{{steps.texto}}","timeout":600,"then":"s5","else":null}`. Rechazada, cerrada o sin respuesta en `timeout` segundos → `else` (sin `else` = termina).

**Datos** (todas reciben `rows` y devuelven una lista; encadénalas con `saveAs`):
- `sort` `{"rows":"{{steps.productos}}","by":"precio","dir":"desc"}` · `unique` `{"rows":…,"by":"url"}` · `limit` `{"rows":…,"count":5,"from":"first"}` → "los 5 más caros" = sort desc + limit 5.
- `fields` `{"rows":…,"keep":"nombre, precio","rename":{"nombre":"producto"},"add":{"detalle":"{{fila.nombre}} a ${{fila.precio}}"}}` — `{{fila.columna}}` es el valor de cada fila.
- `merge` `{"rows":"{{steps.ventas}}","with":"{{steps.clientes}}","mode":"lookup","on":"rut"}` completa cada venta con los datos del cliente (como BUSCARV); `"mode":"concat"` pega una lista tras otra.
- `date` `{"action":"add","days":-7,"saveAs":"desde"}` → `"2026-11-09"`; luego `filter` con `"field":"fecha","cmp":">=","value":"{{steps.desde}}"`. `"action":"diff","value":"{{steps.fila.vence}}"` cuenta días hasta hoy; `"action":"format","format":"long"` → "16 de noviembre de 2026".

**En paralelo** (`logic` op `paralelo`): cuando dos o más tarjetas lentas NO leen el resultado una de otra, córrelas a la vez. `{"op":"paralelo","ramas":[{"label":"Imágenes","desde":"s3"},{"label":"Música","desde":"s5"},{"label":"Efectos","desde":"s6"}],"luego":"s7","alFallar":"detener"}`. Escribe las ramas una debajo de otra justo después del paralelo; la última tarjeta de cada rama no lleva `next` (termina sola al llegar al comienzo de otra rama o a `luego`). Ejemplos: tras dirigir un video, generar imágenes + componer música + buscar efectos; leer 3 fuentes web y después resumir. Reglas: una rama no lee `{{steps.X}}` de otra rama ni guarda con el mismo `saveAs`; lo que junta todo va en `luego`; `max` (4) limita cuántas van a la vez; la imagen local, la IA local y un mismo perfil de navegador van de a uno aunque estén en ramas distintas; `alFallar:"seguir"` deja terminar las demás si una falla.
