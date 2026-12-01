---
name: Correo
description: Leer la bandeja, clasificar y dejar respuestas en borradores (o enviarlas) por IMAP/SMTP
triggers: correo, correos, mail, email, e-mail, gmail, outlook, bandeja, inbox, responder, respuesta
---
Usa el módulo nativo `email` (no hace falta MCP).

Vars que SIEMPRE declaras:
- `EMAIL_HOST` default `imap.gmail.com` (Outlook: `outlook.office365.com`)
- `EMAIL_USER` sin default (la dirección)
- `EMAIL_PASS` con `"secret": true` — en Gmail/Outlook es una **contraseña de aplicación**, no la normal. Dilo en la explicación.

Forma del flujo "leer y responder":
1. trigger cron (p. ej. `*/15 * * * *`).
2. `email.list` con `unseen: true`, `limit: 10`, `saveAs: "correos"`.
3. `logic.if` con `expr: "{{steps.correos}}"`, `then` → paso de IA, `else` → un notify final tipo "sin correos nuevos" con `anim: "sleep"`.
4. `ai` con `memory: {name: "correo", mode: "use"}`: pásale `{{steps.correos}}` y pide SOLO un JSON array `[{"to","subject","text","inReplyTo"}]` — `to` = `from` del original, `subject` = "Re: …", `inReplyTo` = `messageId`. Indícale que omita newsletters, notificaciones automáticas y spam, y que responda en el idioma del remitente. `saveAs: "respuestas"`.
5. `email.draft` con `messages: "{{steps.respuestas}}"`, `writes: true`. Usa `send` solo si el usuario pidió enviar sin revisar.
6. `email.markRead` con `uids: "{{steps.correos}}"` (acepta el array de correos tal cual).
7. notify con cuántos borradores quedaron.

El tono, la firma y las reglas del usuario ("no respondas a X", "firma como Y") van dentro del prompt del paso `ai`; si son preferencias estables, guárdalas también en un bloque `memory`.
