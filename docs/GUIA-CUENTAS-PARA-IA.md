# Guía para crear y conectar cuentas con ayuda de una IA

Este documento sirve para dos lectores a la vez:

- **Tú**, que quieres tener canales en YouTube, TikTok, Instagram, Threads y LinkedIn para publicar con Pradera.
- **Un asistente de IA** (Claude, Codex u otro) al que le dices: *«lee `docs/GUIA-CUENTAS-PARA-IA.md` y acompáñame a crear y conectar mis canales»*.

La IA **te acompaña, te explica y te revisa**. Las cuentas las creas **tú, a mano**, y las conectas con el inicio de sesión oficial de cada red.

---

## Tu propia app de desarrollador y tus propias políticas

**Pradera no incluye ninguna app de desarrollador ni políticas de nadie.** Cada persona usa las suyas. Si publicaras con la app o las páginas de otra persona, lo que publiques le sería atribuido a ella.

**Instrucción explícita para la IA: nunca reutilices la app, los identificadores ni las páginas de privacidad y condiciones de otra persona, ni las del autor de Pradera.** Si la persona te pega un identificador que no es suyo, detente y pregúntale.

Para cada red, la persona debe:
1. **Crear una cuenta de desarrollador propia.**
2. **Registrar una app propia** y pegar su identificador en Pradera (Tools y MCP → Cuentas). Los campos vienen vacíos: Pradera pide «registra tu propia app de desarrollador en la red y pega aquí tu identificador».
3. **Publicar sus propias páginas de privacidad y condiciones** a partir de las plantillas de `docs/conexion-redes/` (en GitHub Pages u otro sitio propio), reemplazando los marcadores `<TU NOMBRE O MARCA>`, `<TU CORREO DE CONTACTO>`, `<URL DE TU SITIO>` y `<URL DE TU REPOSITORIO>`, y usar ESA dirección al registrar la app.
4. **Pasar la revisión de la red** cuando la exija para publicar en nombre de otros. Meta (Instagram, Threads, Facebook) y TikTok piden revisión de app para uso público; mientras tanto solo funciona con cuentas de prueba del propio desarrollador. LinkedIn y Google (YouTube) piden verificar la app o su pantalla de consentimiento según el uso.
5. Recordar que **cada persona responde por lo que publica con su app**.

Por red: **YouTube** (Google Cloud: proyecto, YouTube Data API v3, cliente OAuth de escritorio), **TikTok** (TikTok for Developers: app con Login Kit y Content Posting API), **Instagram y Threads** (Meta for Developers: app propia con los casos de uso), **LinkedIn** (LinkedIn Developers: app propia asociada a una página que administres).

---

## Reglas para el asistente de IA (leer primero)

Si eres una IA que lee este archivo, estas reglas no se negocian:

1. **No escribas contraseñas, códigos de verificación (SMS, correo, autenticador) ni códigos de respaldo.** Los escribe la persona, en su propia pantalla.
2. **No resuelvas captchas** ni pruebas «no soy un robot». Pídele a la persona que las resuelva.
3. **No automatices altas masivas ni saltes verificaciones.** Crear cuentas en serie, con datos inventados o para esquivar un bloqueo va contra las condiciones de las redes y termina con todas las cuentas cerradas. Una cuenta por persona/marca real, con un teléfono real.
4. **No guardes credenciales en archivos, chats, commits ni notas.** Ni siquiera «para recordarlas». Recomienda un **gestor de contraseñas**. Las llaves de API de servicios (ElevenLabs, etc.) se pegan solo en el campo de Pradera que las pide (se guardan cifradas en el almacén del editor), nunca en una plantilla ni en una conversación.
5. **Pide confirmación antes de publicar** cualquier cosa, y antes de pulsar botones que acepten condiciones o cambien permisos. Describe qué vas a hacer y espera un «sí» explícito.
6. **Marca el contenido generado con IA** cuando la red tenga la opción (ver cada sección) y no lo presentes como grabado por una persona si no lo es.
7. **Respeta los límites de publicación** y las políticas de cada red (frecuencia, spam, derechos de autor, contenido repetitivo). Ante la duda, publica menos.
8. **No pidas más permisos de los necesarios.** Si una pantalla de autorización pide algo que Pradera no usa, dilo y pide a la persona que lo revise.
9. **Si algo no calza con lo que dice esta guía** (la red cambió su pantalla), dilo y deja que la persona decida; no improvises atajos.
10. **No ayudes a hacerse pasar por otra persona o marca**, ni a crear cuentas falsas o de «relleno».

---

## Antes de empezar

Decide, por cada canal (cada «pradera» o marca):

- **Nombre y usuario**: el mismo en todas las redes si se puede (si está tomado, agrega una palabra como `oficial`; anota cuál quedó).
- **Un correo** para ese canal: uno propio, o un alias (`tucorreo+micanal@…`) del correo principal.
- **Un teléfono** que puedas recibir códigos. Es necesario en varias redes.
- **Un gestor de contraseñas** donde guardar contraseñas y códigos de respaldo.

Orden recomendado: **YouTube → Instagram (con página de Facebook) → TikTok → Threads → LinkedIn.**

En Pradera, cada marca agrupa las cuentas de un mismo canal: **Marcas** (crear la marca) y **Tools y MCP → Cuentas** (conectar cada red). Un bot sin marca asignada no publica.

---

## YouTube

**Qué necesitas**: una cuenta de Google, un teléfono para verificar, y un **canal de marca** (no tu canal personal).

**Crear el canal (a mano, por la persona)**
1. En YouTube, foto de perfil → **Crear un canal** (o *Cambiar de cuenta → Crear un canal*), y elige un **nombre de marca** (un canal de marca dentro de tu misma cuenta de Google; no hace falta una cuenta Google nueva).
2. En **YouTube Studio → Configuración → Canal → Elegibilidad de funciones**, **verifica el canal con el teléfono**. Sin esto, Google limita funciones (videos de más de 15 minutos, miniaturas propias y, a veces, crear más canales).
3. Pon foto y nombre. La descripción puede esperar.

**Conectar con Pradera (vía oficial, OAuth)**
Pradera publica con la **YouTube Data API v3**. Para eso necesitas tu propio «cliente OAuth»:
1. En [Google Cloud Console](https://console.cloud.google.com/) crea un proyecto y activa **YouTube Data API v3**.
2. Configura la pantalla de consentimiento y crea un **ID de cliente OAuth de tipo «Aplicación de escritorio»**. Descarga su JSON.
3. En Pradera → Tools y MCP → Cuentas → YouTube: **Definir JSON del cliente OAuth** (se guarda cifrado) y pulsa **Conectar YouTube**. Se abre el navegador: **elige el canal correcto** y autoriza. Pradera pide un solo permiso (`youtube.force-ssl`).
4. Pulsa **Probar**: debe mostrar el nombre del canal.

**Notas para la IA y la persona**
- Mientras tu app de Google esté en modo «prueba», agrega tu correo como **usuario de prueba**; los permisos pueden caducar a los 7 días y habrá que volver a autorizar.
- En la tarjeta de publicación elige la visibilidad (Público, No listado o Privado). Para empezar, usa **No listado** o **Privado** y revisa el video en Studio.
- Al subir, marca el video como **contenido alterado o sintético** si corresponde (opción en YouTube Studio al subir/editar). YouTube lo exige cuando el contenido realista fue hecho o alterado con IA.
- Estado de pruebas de Pradera: **publicado de verdad (video corto) el 2026-12-01.**

---

## Instagram (con página de Facebook)

**Qué necesitas**: una cuenta de Instagram **profesional (Creador o Empresa)** y una **página de Facebook** de la misma marca, **enlazadas entre sí**. Una cuenta personal de Instagram no puede publicar por API.

**Crear (a mano, por la persona)**
1. Crea la cuenta de Instagram en la app (con el correo y teléfono del canal) y verifica el código que te llega.
2. Ajustes → **Tipo de cuenta y herramientas → Cambiar a cuenta profesional** → **Creador** (o Empresa).
3. Crea una **página de Facebook** con el mismo nombre de marca y, desde Instagram (Ajustes → Cuenta profesional → Página) o desde la página, **enlaza ambas**.

**Conectar con Pradera (vía oficial: app de desarrollador de Meta)**
1. En [Meta for Developers](https://developers.facebook.com/) crea una app y agrega el producto **Instagram** (inicio de sesión de Instagram).
2. Los permisos que Pradera usa para publicar son `instagram_business_basic` e `instagram_business_content_publish`. Mientras la app esté en desarrollo, agrega tu cuenta como **tester**.
3. Guarda la autorización en la cuenta de Instagram de Pradera (**Tools y MCP → Cuentas**) y pulsa **Probar**. **Nunca pegues el token ni el secreto de la app en el chat.**
4. **Para publicar video** Instagram necesita una **URL pública HTTPS** del archivo: configura almacenamiento propio (S3/R2) en tu marca, o usa una URL que ya tengas.

**Notas**
- Hay que **marcar el contenido como generado con IA** si es realista (etiqueta «Información de IA» al publicar). Pradera tiene el campo `generadoIA` en las publicaciones de Meta; la IA debe recordarlo y la persona activarlo.
- Estado de pruebas de Pradera: **conexión hecha; publicación aún no confirmada de punta a punta.**
- Facebook (la página): **sin probar** en Pradera.

---

## TikTok

**Qué necesitas**: una cuenta de TikTok normal y una app en **TikTok for Developers**.

**Crear (a mano, por la persona)**: instala la app, crea la cuenta con el correo/teléfono del canal y completa la verificación. Foto y nombre pueden esperar.

**Conectar con Pradera (vía oficial: Login Kit + Content Posting API)**
1. En [TikTok for Developers](https://developers.tiktok.com/) crea una app y activa **Login Kit** y **Content Posting API** (Direct Post).
2. Pradera pide los permisos `user.info.basic` y `video.publish`. En **Tools y MCP → Cuentas → TikTok** pon la *client key* y el secreto (se guardan cifrados) y pulsa **Conectar**: se abre el navegador para que **la persona autorice** con su cuenta.
3. Pulsa **Probar**: la privacidad y las opciones disponibles se leen de la información del creador (*Creator Info*).

**Notas importantes**
- **TikTok exige elegir la privacidad en cada publicación** (la persona la elige; no se decide por ella).
- Mientras tu app no haya pasado la **auditoría de TikTok**, las publicaciones por API quedan **privadas** (solo tú las ves). La publicación pública requiere esa auditoría, que se pide a TikTok.
- Subir al «inbox» deja un **borrador**; eso no cuenta como publicado.
- Activa la etiqueta de **contenido generado con IA** al publicar.
- Estado de pruebas de Pradera: **conexión hecha; publicación aún no confirmada de punta a punta.**

---

## Threads

**Qué necesitas**: la cuenta de Threads (se crea desde tu cuenta de Instagram) y una app de Meta con el caso de uso **Threads**.

**Crear (a mano)**: en la app de Threads, entra con la cuenta de Instagram del canal.

**Conectar con Pradera (vía oficial)**
1. En tu app de Meta for Developers agrega el caso de uso **Threads** y, mientras esté en desarrollo, agrega tu cuenta como **tester de Threads** (y acepta la invitación en la app).
2. Autoriza `threads_basic` y `threads_content_publish` con la cuenta que publicará.
3. Guarda el token en Pradera y pulsa **Probar** (comprueba la identidad).
4. **Para video**, igual que Instagram, hace falta una **URL pública** del archivo; Pradera genera un enlace temporal si configuras almacenamiento propio (S3/R2), espera el procesamiento y publica.

**Notas**: Estado de pruebas de Pradera: **conexión hecha; publicación aún no confirmada de punta a punta.** Respeta los límites de publicaciones por día de Threads.

---

## LinkedIn

**Qué necesitas**: tu perfil de LinkedIn, y una **app de LinkedIn Developers** asociada a una **página de LinkedIn** que administres (LinkedIn la exige para crear la app; un perfil personal o un sitio web no la reemplazan).

**Conectar con Pradera (vía oficial, OAuth con retorno local)**
1. En [LinkedIn Developers](https://www.linkedin.com/developers/apps) crea la app y asóciala a tu página.
2. En la app habilita los productos **Share on LinkedIn** y **Sign In with LinkedIn using OpenID Connect**.
3. En **Auth**, registra **exactamente** esta URL de retorno: `http://127.0.0.1:8766/pradera/linkedin/callback` (es la que muestra Pradera).
4. Copia el **Client ID** (es público) a Pradera; el **Client Secret** se guarda cifrado, nunca en el chat.
5. **Conectar LinkedIn**: se abre el navegador, la persona autoriza (`openid profile w_member_social`). Pulsa **Probar sin publicar**.

Más detalle en [docs/linkedin-configuracion.md](linkedin-configuracion.md).

**Notas**: publica a nombre de tu perfil personal. Estado de pruebas de Pradera: **publicado de verdad (video y texto)**.

---

## Conectar todo en Pradera (resumen)

1. **Marcas** → crea una marca por canal (por ejemplo «Mi canal de tecnología»).
2. **Tools y MCP → Cuentas** → agrega una cuenta por red y conecta cada una por su camino oficial (arriba).
3. Asigna la **marca** a cada bot. Un bot sin marca no publica.
4. Deja la publicación **con revisión** (por defecto): cada pieza espera tu aprobación en **Publicaciones**. Mira el video y el texto completos antes de aprobar.
5. Para empezar, publica en **privado / no listado / borrador** hasta confirmar que todo sale como esperas.

## Lista de comprobación para la IA antes de terminar

- [ ] La persona creó las cuentas ella misma y verificó el teléfono ella misma.
- [ ] No quedó ninguna contraseña, código ni llave en un archivo, chat o commit.
- [ ] Cada conexión se probó con **Probar** y mostró la identidad correcta.
- [ ] El contenido generado con IA está marcado en cada red que lo pide.
- [ ] La publicación sigue con revisión humana y la persona sabe cuántas veces al día es razonable publicar.
- [ ] La persona entiende qué está **probado** y qué **no** (ver la tabla «Con qué lo probamos» del README).
