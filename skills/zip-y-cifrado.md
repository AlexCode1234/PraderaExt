---
name: Zip, cifrado y firmas
description: Comprimir y descomprimir zip con defensas, y hash, HMAC (verificar webhooks), base64 y cifrado AES-256-GCM con la clave en una cuenta cifrada
triggers: comprimir, descomprimir, zip, respaldo comprimido, cifrar, descifrar, cifrado, hash, sha256, hmac, firma del webhook, verificar la firma, base64, aes
---
## Comprimir / descomprimir (`zip`)
`{kind:"zip", op:"zip", sources, path, maxEntries?, maxMb?, saveAs}` → `{archivo, entradas, bytes, tamano}`: `sources` es una carpeta o archivo por línea (o lista JSON); no sigue enlaces simbólicos ni se mete a sí mismo.
`{kind:"zip", op:"unzip", file, dest, overwrite?, maxEntries?, maxMb?, saveAs}` → `{carpeta, entradas, archivos, bytes}`.
- Al abrir, el zip se trata como hostil: si UNA entrada tiene una ruta que escapa (`../`, absoluta, `C:`) se rechaza todo sin escribir nada; hay tope de entradas (1000 por defecto, máx. 20.000) y de MB reales descomprimidos (200 por defecto, máx. 2048): una bomba de descompresión se detiene y se borra lo escrito. No sobrescribe sin `overwrite:true`. No pongas los topes más altos «por si acaso».
- El zip puede venir de un correo o una carpeta vigilada: `file:"{{trigger.file}}"`, `dest:"~/Pradera/recibido/{{trigger.stem}}"`.

## Cifrado y firmas (`crypto`)
`{kind:"crypto", op:"hash"|"hmac"|"b64enc"|"b64dec"|"encrypt"|"decrypt", text? | file?, account?, algorithm?, output?, keyFormat?, expected?, urlSafe?, path?, saveAs}`
- `hash` → `{hash, algoritmo, bytes}` (sha256 por defecto; md5 y sha1 solo para huellas, no para seguridad). Con `file` lee el archivo en flujo.
- `hmac` → `{firma, algoritmo, valida?}`. Para VERIFICAR un webhook: `expected` = la firma que llegó (p. ej. `{{trigger.headers.x-hub-signature-256}}`) y después `logic.if {{steps.firma.valida}}`; si no es true, no actúes. La firma se calcula sobre el cuerpo EXACTO recibido: usa `text:"{{trigger.raw}}"` (el texto tal cual llegó), NUNCA `{{trigger.body}}` (un JSON ya convertido cambia espacios y orden y la firma no coincide).
- `b64enc` / `b64dec` (`urlSafe` para base64url). `encrypt` / `decrypt` = AES-256-GCM: texto → texto base64, o archivo → archivo con `path` (obligatorio con `file`).
- LA CLAVE NUNCA VA EN LA TARJETA NI EN EL FLUJO. Va en una cuenta «Clave de cifrado y firmas» (Tools y MCP → Cuentas) que la persona crea y llena en el cuadro seguro del IDE; tú solo escribes su nombre en `account`. No pidas la clave por el chat ni la escribas en `text`, `vars` ni en ningún campo. Una cuenta por servicio (una para el webhook de pagos, otra para los respaldos). Para cifrar, la frase debe tener 12+ caracteres. Si la pierde, lo cifrado NO se puede recuperar: dilo.
- Un fallo al descifrar no distingue entre clave mala y datos alterados (a propósito).
