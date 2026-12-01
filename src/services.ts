/**
 * Servicios externos a los que una CUENTA puede conectarse (Telegram, Slack, Discord, Google, Notion, GitHub, S3).
 * Archivo puro (sin vscode): lo usan el host, el motor, el catálogo y el webview.
 * Una cuenta guarda sus datos NO secretos en globalState y sus secretos en SecretStorage (`pradera:account:<id>:<campo>`).
 */
export type AccountService = "telegram" | "slack" | "discord" | "google" | "notion" | "github" | "s3" | "cifrado" | "openverse" | "higgsfield" | "meta" | "youtube" | "instagram" | "threads" | "tiktok" | "linkedin";

export interface AccountField {
  key: string; label: string;
  secret?: boolean;                 // se pide en un cuadro enmascarado del IDE, nunca pasa por el webview
  file?: boolean;                   // se puede elegir desde un archivo (clave JSON de Google)
  placeholder?: string; help?: string; optional?: boolean;
  auto?: boolean;                   // lo llena Pradera sola (p. ej. al pulsar «Probar»): no se pide al crear la cuenta
}
export interface ServiceDef {
  label: string; help: string; fields: AccountField[];
  /** Devuelve un mensaje en español si el valor no sirve; null si está bien. */
  check?(key: string, value: string): string | null;
}

export const NOTION_VERSION_DEFAULT = "2022-06-28";
/** Versión de la API Graph de Meta que usa el conector (una sola constante; la cuenta puede fijar otra). Vigente a 2026-11-18: developers.facebook.com/docs/graph-api/guides/versioning */
export const META_VERSION_DEFAULT = "v27.0";
const HOOK_HELP = "Se guarda cifrada en el IDE; no se muestra después.";

export const SERVICES: Record<AccountService, ServiceDef> = {
  linkedin: {
    label: "LinkedIn", help: "Autoriza el perfil que publicará en esta conexión. Puedes reutilizar la app de LinkedIn y elegir la cuenta en cada plantilla.",
    fields: [{ key: "clientId", label: "Client ID de LinkedIn", optional: true, help: "Vacío usa el Client ID del canal LinkedIn configurado en este IDE." }],
  },
  telegram: {
    label: "Telegram", help: "En Telegram abre @BotFather, escribe /newbot y sigue los pasos: te entrega un TOKEN (algo como 123456:ABC…). Para saber el id de un chat: escríbele algo a tu bot y abre https://api.telegram.org/bot<TOKEN>/getUpdates (en «chat» → «id»); los grupos tienen id negativo. También sirve @nombre para canales públicos.",
    fields: [{ key: "token", label: "Token del bot", secret: true, placeholder: "123456:ABC-DEF…", help: "Te lo da @BotFather. " + HOOK_HELP }],
    check: (k, v) => (k === "token" && !/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(v) ? "Ese token no se ve como uno de Telegram (debe ser como 123456:ABC-DEF…). Cópialo completo desde @BotFather." : null),
  },
  slack: {
    label: "Slack", help: "En api.slack.com/apps crea una app → «Incoming Webhooks» → actívalos → «Add New Webhook to Workspace» y elige el canal. Copia la URL (empieza con https://hooks.slack.com/services/…).",
    fields: [{ key: "webhook", label: "URL del webhook entrante", secret: true, placeholder: "https://hooks.slack.com/services/…", help: "La URL es la llave: quien la tenga puede escribir en ese canal. " + HOOK_HELP }],
    check: (k, v) => (k === "webhook" && !isSlackWebhook(v) ? "Debe ser una URL https://hooks.slack.com/services/… de un webhook entrante de Slack." : null),
  },
  discord: {
    label: "Discord", help: "En Discord: Ajustes del canal → Integraciones → Webhooks → Nuevo webhook → «Copiar URL del webhook» (empieza con https://discord.com/api/webhooks/…).",
    fields: [{ key: "webhook", label: "URL del webhook", secret: true, placeholder: "https://discord.com/api/webhooks/…", help: "La URL es la llave: quien la tenga puede escribir en ese canal. " + HOOK_HELP }],
    check: (k, v) => (k === "webhook" && !isDiscordWebhook(v) ? "Debe ser una URL https://discord.com/api/webhooks/<id>/<token> de un webhook de Discord." : null),
  },
  google: {
    label: "Google (Sheets y Drive)", help: "En console.cloud.google.com: crea un proyecto, activa «Google Sheets API» y «Google Drive API», y en «IAM → Cuentas de servicio» crea una cuenta y una clave JSON. Luego COMPARTE cada planilla o carpeta con el correo de la cuenta de servicio (termina en .iam.gserviceaccount.com), como Editor para poder escribir.",
    fields: [{ key: "key", label: "Clave JSON de la cuenta de servicio", secret: true, file: true, help: "Elige el archivo .json descargado o pega su contenido. " + HOOK_HELP },
      { key: "email", label: "Correo de la cuenta de servicio", optional: true, placeholder: "se llena solo al cargar la clave", help: "Es el correo con el que hay que compartir las planillas y carpetas." }],
    check: (k, v) => (k === "key" ? googleKeyProblem(v) : null),
  },
  youtube: {
    label: "YouTube",
    help: "Activa YouTube Data API v3 en Google Cloud y crea un cliente OAuth de tipo Aplicación de escritorio. Carga su JSON aquí y pulsa «Conectar YouTube». En Google, selecciona el usuario y canal que quieres usar en Pradera.",
    fields: [
      {key:"client",label:"JSON del cliente OAuth",secret:true,file:true,help:HOOK_HELP},
      {key:"refreshToken",label:"Autorización de YouTube",secret:true,optional:true,auto:true},
      {key:"channelId",label:"ID del canal autorizado",optional:true,auto:true},
      {key:"channelName",label:"Canal autorizado",optional:true,auto:true},
    ],
  },
  instagram: {
    label: "Instagram (conexión directa)", help: "Cuenta profesional con Instagram Login. Autoriza instagram_business_basic e instagram_business_content_publish en tu app Meta. Guarda el token aquí; no requiere una Página de Facebook. Para videos por API se necesita una URL HTTPS pública. La cuenta Meta existente sigue disponible para publicar por Página y subir archivos locales.",
    fields: [{ key: "token", label: "Token de Instagram", secret: true, help: HOOK_HELP }, { key: "userId", label: "ID de Instagram", optional: true, auto: true }, { key: "username", label: "Usuario autorizado", optional: true, auto: true }],
    check: (k, v) => k === "token" && (v.length < 20 || /\s/.test(v)) ? "Copia el token completo de Instagram, sin espacios." : null,
  },
  threads: {
    label: "Threads", help: "Usa una app Meta con el caso de uso Threads. Autoriza threads_basic y threads_content_publish con la cuenta destino; puede ser tester de tu propia app. Guarda el token y pulsa Probar. Para videos locales selecciona el almacenamiento S3/R2 de la marca. Pradera entrega el MP4 por enlace temporal.",
    fields: [{ key: "token", label: "Token de Threads", secret: true, help: HOOK_HELP }, { key: "userId", label: "ID de Threads", optional: true, auto: true }, { key: "username", label: "Usuario autorizado", optional: true, auto: true }],
    check: (k, v) => k === "token" && (v.length < 20 || /\s/.test(v)) ? "Copia el token completo de Threads, sin espacios." : null,
  },
  tiktok: {
    label: "TikTok · Direct Post", help: "Activa Content Posting API y Direct Post en TikTok for Developers y autoriza video.publish con Login Kit. Direct Post publica; video.upload solo deja un borrador en el inbox. La API pública requiere auditoría de TikTok. Pradera consulta Creator Info antes del envío y conserva el publish_id para comprobar el resultado sin volver a subir el video.",
    fields: [{ key: "clientKey", label: "Client key de la app", optional: true, placeholder: "Clave pública de TikTok for Developers" }, { key: "clientSecret", label: "Client secret de la app", secret: true, optional: true, help: HOOK_HELP },
      { key: "token", label: "Token de TikTok", secret: true, optional: true, help: `Puedes guardarlo manualmente o usar «Conectar TikTok». ${HOOK_HELP}` },
      { key: "refreshToken", label: "Refresh token de TikTok", secret: true, optional: true, auto: true },
      { key: "tokenExpiresAt", label: "Vencimiento del token", optional: true, auto: true }, { key: "refreshExpiresAt", label: "Vencimiento de renovación", optional: true, auto: true },
      { key: "userId", label: "ID autorizado", optional: true, auto: true }, { key: "username", label: "Usuario autorizado", optional: true, auto: true }],
    check: (k, v) => k === "token" && (v.length < 20 || /\s/.test(v)) ? "Copia el token completo de TikTok, sin espacios." : null,
  },
  notion: {
    label: "Notion", help: "En notion.so/profile/integrations crea una integración interna y copia su token secreto. Luego, en cada base de datos: «⋯ → Conexiones» y agrega tu integración, o no podrá verla.",
    fields: [{ key: "token", label: "Token de la integración", secret: true, placeholder: "ntn_… o secret_…", help: HOOK_HELP },
      { key: "version", label: "Versión de la API (Notion-Version)", optional: true, placeholder: NOTION_VERSION_DEFAULT, help: `Vacío = ${NOTION_VERSION_DEFAULT} (bases de datos clásicas). Con 2025-09-03 o más nueva, el «id» que se usa es el de la fuente de datos.` }],
    check: (k, v) => (k === "token" && v.length < 20 ? "Ese token es muy corto: cópialo completo desde la página de tu integración en Notion." : k === "version" && v && !/^\d{4}-\d{2}-\d{2}$/.test(v) ? "La versión debe verse como 2022-06-28." : null),
  },
  github: {
    label: "GitHub", help: "En github.com → Settings → Developer settings → Personal access tokens: crea un token (fine-grained con permiso «Issues: lectura y escritura» y «Pull requests: lectura» sobre los repos que quieras, o uno clásico con «repo»).",
    fields: [{ key: "token", label: "Token personal", secret: true, placeholder: "github_pat_… o ghp_…", help: HOOK_HELP }],
    check: (k, v) => (k === "token" && !/^[A-Za-z0-9_]{20,}$/.test(v) ? "Ese token no se ve como uno de GitHub (letras, números y guion bajo, sin espacios)." : null),
  },
  s3: {
    label: "Almacenamiento S3 (S3, R2, MinIO)", help: "Funciona con Amazon S3, Cloudflare R2, MinIO y cualquier servicio compatible. Endpoint de ejemplo: S3 → https://s3.us-east-1.amazonaws.com · R2 → https://<id-de-cuenta>.r2.cloudflarestorage.com (región «auto») · MinIO → http://localhost:9000. Crea una llave de acceso con permiso solo sobre ese bucket.",
    fields: [{ key: "endpoint", label: "Endpoint", placeholder: "https://s3.us-east-1.amazonaws.com" }, { key: "region", label: "Región", placeholder: "us-east-1  (R2: auto)" },
      { key: "bucket", label: "Bucket", placeholder: "mi-bucket" }, { key: "accessKey", label: "Access key (id de la llave)", placeholder: "AKIA…" },
      { key: "secret", label: "Secret key", secret: true, help: HOOK_HELP }],
    check: (k, v) => k === "endpoint" ? s3EndpointProblem(v) : k === "bucket" && !/^[a-z0-9][a-z0-9.\-_]{1,62}$/i.test(v) ? "El nombre del bucket no es válido (letras, números, punto y guion)." : k === "region" && !/^[a-z0-9-]{2,30}$/i.test(v) ? "La región debe verse como us-east-1 (en R2: auto)." : null,
  },
  openverse: {
    label: "Openverse (sonidos libres)", help: "Opcional: buscar y descargar sonidos con licencia abierta funciona SIN cuenta, con un límite de uso bajo. Si lo agotas, registra gratis tu aplicación en api.openverse.org (POST /v1/auth_tokens/register/ con un nombre, una descripción y tu correo) y confirma el correo: te entrega un id y un secreto de cliente. Pradera pide y renueva sola el token de acceso; nunca lo guarda en una plantilla.",
    fields: [{ key: "clientId", label: "ID del cliente", secret: true, placeholder: "el client_id que te dio Openverse", help: HOOK_HELP }, { key: "clientSecret", label: "Secreto del cliente", secret: true, help: HOOK_HELP }],
    check: (k, v) => ((k === "clientId" || k === "clientSecret") && v.length < 8 ? "Ese valor es muy corto: cópialo completo del correo de Openverse." : null),
  },
  higgsfield: {
    label: "Higgsfield (video IA)", help: "Motor de video por la API oficial de Higgsfield (de pago por uso: cada clip cuesta). En console.higgsfield.ai crea una llave de API: te da un ID de llave y un secreto. Pradera los guarda cifrados y los manda solo a api.higgsfield.ai; sin llave la tarjeta «Clip de video (Higgsfield)» no llama a la red y la plantilla sigue con su motor de siempre.",
    fields: [{ key: "keyId", label: "ID de la llave", secret: true, placeholder: "el ID de llave de la consola de Higgsfield", help: HOOK_HELP }, { key: "keySecret", label: "Secreto de la llave", secret: true, help: HOOK_HELP }],
    check: (k, v) => ((k === "keyId" || k === "keySecret") && v.length < 8 ? "Ese valor es muy corto: cópialo completo de la consola de Higgsfield." : null),
  },
  meta: {
    label: "Meta (Facebook e Instagram)", help: "1) En developers.facebook.com crea una app (tipo «Empresa») y déjala en modo Desarrollo: sin revisión sirve para páginas donde tú tienes rol. 2) En el Explorador de la API Graph elige tu app, «Obtener token de usuario» y marca los permisos: pages_show_list, pages_read_engagement, pages_manage_posts, pages_manage_engagement, pages_read_user_content, pages_messaging, pages_manage_metadata, instagram_basic, instagram_content_publish, instagram_manage_comments, instagram_manage_messages. 3) Pega el token aquí. Dura ~1–2 horas: para uno de 60 días pon el id y el secreto de la app y pulsa «Probar» (Pradera lo cambia sola); el token de cada página que sale de ahí no vence. Pradera no inicia sesión en Meta por ti.",
    fields: [{ key: "token", label: "Token de acceso (usuario o página)", secret: true, placeholder: "EAA…", help: "Del Explorador de la API Graph. " + HOOK_HELP },
      { key: "appId", label: "Id de la app (opcional)", optional: true, placeholder: "1234567890", help: "Sirve para ver cuándo vence el token y para cambiarlo por uno de larga duración." },
      { key: "appSecret", label: "Secreto de la app (opcional)", secret: true, optional: true, help: "Solo para ver el vencimiento y canjear por un token de 60 días. " + HOOK_HELP },
      { key: "version", label: "Versión de la API", optional: true, placeholder: META_VERSION_DEFAULT, help: `Vacío = ${META_VERSION_DEFAULT}.` },
      { key: "paginas", label: "Páginas encontradas", optional: true, auto: true, help: "Se llena sola al pulsar «Probar» (con el id de cada página y de su Instagram). El token de cada página queda cifrado en el IDE." }],
    check: (k, v) => k === "token" ? (v.length < 20 || /\s/.test(v) ? "Ese token no se ve completo (los de Meta son largos y empiezan con EAA…). Cópialo entero desde el Explorador de la API Graph." : null)
      : k === "appId" ? (/^\d{6,20}$/.test(v) ? null : "El id de la app son solo números.")
      : k === "appSecret" ? (/^[0-9a-f]{32}$/i.test(v) ? null : "El secreto de la app tiene 32 letras y números (a–f); cópialo de Configuración → Básica.")
      : k === "version" ? (/^v\d{2}\.\d$/.test(v) ? null : "La versión debe verse como v27.0.")
      : k === "paginas" ? (() => { try { return Array.isArray(JSON.parse(v)) ? null : "Debe ser una lista."; } catch { return "No es un JSON válido."; } })() : null,
  },
  cifrado: {
    label: "Clave de cifrado y firmas", help: "Una frase o clave secreta para la tarjeta «Cifrado y firmas»: cifrar y descifrar con AES-256-GCM (usa una frase larga, de 12 caracteres o más) o firmar con HMAC (el «secreto» que te da un servicio de pagos o de webhooks). Una cuenta por clave: crea otra para cada servicio. Si pierdes la frase de un archivo cifrado, NO hay forma de recuperarlo.",
    fields: [{ key: "clave", label: "Clave o frase", secret: true, placeholder: "una frase larga y propia", help: HOOK_HELP }],
    check: (k, v) => (k === "clave" && v.length < 8 ? "La clave es muy corta: usa al menos 8 caracteres (12 o más para cifrar archivos)." : null),
  },
};
export const SERVICE_IDS = Object.keys(SERVICES) as AccountService[];
export const isService = (s: unknown): s is AccountService => typeof s === "string" && s in SERVICES;

/** Una cuenta tal como la ve el webview: nunca trae secretos, solo si cada uno está puesto. */
export const LINKEDIN_CANAL = "linkedin:canal";
export interface AccountInfo { id: string; name: string; service: AccountService; fields: Record<string, string>; secretsSet: Record<string, boolean>; ready: boolean }

// ---------------------------------------------------------------- validaciones puras
export function isSlackWebhook(v: string): boolean { try { const u = new URL(v); return u.protocol === "https:" && u.hostname === "hooks.slack.com" && /^\/(services|workflows|triggers)\/.+/.test(u.pathname); } catch { return false; } }
export const DISCORD_HOSTS = ["discord.com", "discordapp.com", "canary.discord.com", "ptb.discord.com"];
export function isDiscordWebhook(v: string): boolean { try { const u = new URL(v); return u.protocol === "https:" && DISCORD_HOSTS.includes(u.hostname) && /^\/api(\/v\d+)?\/webhooks\/\d+\/[\w-]+\/?$/.test(u.pathname); } catch { return false; } }
export function s3EndpointProblem(v: string): string | null {
  let u: URL; try { u = new URL(v); } catch { return "El endpoint debe ser una dirección completa, por ejemplo https://s3.us-east-1.amazonaws.com"; }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) return "El endpoint debe empezar con https:// (http:// solo vale para localhost).";
  if (u.username || u.password) return "El endpoint no debe llevar usuario ni clave dentro.";
  return null;
}
export function googleKeyProblem(v: string): string | null {
  let j: { type?: string; client_email?: string; private_key?: string };
  try { j = JSON.parse(v); } catch { return "Eso no es un JSON válido: elige el archivo .json completo que descargaste de Google Cloud."; }
  if (!j || j.type !== "service_account" || !j.client_email || !j.private_key) return "Ese JSON no es la clave de una cuenta de servicio (le faltan type, client_email o private_key).";
  if (!/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(j.private_key)) return "La private_key de ese JSON no se ve completa.";
  return null;
}

// ---------------------------------------------------------------- ids de recursos a partir de enlaces
export const idFromUrl = (v: string, kinds: RegExp): string => {
  const t = (v ?? "").trim(); if (!t) return "";
  const m = t.match(kinds); if (m) return m.slice(1).find(Boolean) ?? "";
  return /^[\w-]{10,}$/.test(t) ? t : "";
};
export const spreadsheetId = (v: string) => idFromUrl(v, /\/spreadsheets\/d\/([\w-]+)/);
export const driveFolderId = (v: string) => idFromUrl(v, /\/folders\/([\w-]+)|[?&]id=([\w-]+)/);
export const driveFileId = (v: string) => idFromUrl(v, /\/(?:file|document|presentation|spreadsheets)\/d\/([\w-]+)|[?&]id=([\w-]+)/);
export const notionId = (v: string): string => {
  const t = (v ?? "").trim(); if (!t) return "";
  const dashed = t.match(/(?<![0-9a-f])[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![0-9a-f])/i);
  if (dashed) return dashed[0].toLowerCase();
  const hex = t.match(/(?<![0-9a-f])[0-9a-f]{32}(?![0-9a-f])/i);
  return hex ? hex[0].toLowerCase().replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5") : "";
};
export const githubRepo = (v: string): string => {
  const t = (v ?? "").trim().replace(/\.git$/, "").replace(/\/+$/, "");
  const m = t.match(/github\.com[/:]([\w.-]+)\/([\w.-]+)/) ?? t.match(/^([\w.-]+)\/([\w.-]+)$/);
  return m ? `${m[1]}/${m[2]}` : "";
};

/** Conector Meta: operaciones (las que publican, responden, ocultan o envían van también en CONN_WRITES). */
export const META_OPS = ["facebook.publicar", "facebook.reel", "facebook.publicaciones", "facebook.comentarios", "facebook.responder_comentario", "facebook.ocultar_comentario", "facebook.conversaciones", "facebook.mensajes", "facebook.responder_mensaje",
  "instagram.publicar", "instagram.publicaciones", "instagram.comentarios", "instagram.responder_comentario", "instagram.ocultar_comentario", "instagram.conversaciones", "instagram.responder_mensaje"];
export const META_WRITE_OPS = ["facebook.publicar", "facebook.reel", "facebook.responder_comentario", "facebook.ocultar_comentario", "facebook.responder_mensaje", "instagram.publicar", "instagram.responder_comentario", "instagram.ocultar_comentario", "instagram.responder_mensaje"];
export const YOUTUBE_WRITES = ["youtube.publicar", "youtube.publicar_existente", "youtube.responder_comentario"];
export const REDES_VIDEO_WRITES = ["instagram.publicar_directo", "threads.publicar", "tiktok.publicar"];
/** Operaciones de conector que escriben o envían: se saltan en la prueba del editor y piden confirmación. */
export const CONN_WRITES = new Set(["telegram.send", "telegram.file", "slack.send", "discord.send", "sheets.append", "sheets.update", "drive.upload", "drive.download", "notion.create", "github.create", "github.comment", "s3.upload", "s3.download", ...META_WRITE_OPS, ...YOUTUBE_WRITES, ...REDES_VIDEO_WRITES]);
/** Servicio de cada operación. */
export const opService = (op: string): AccountService | "" => { const s = op.split(".")[0]; return s === "sheets" || s === "drive" ? "google" : s === "facebook" || s === "instagram" && !["instagram.publicar_directo", "instagram.cuenta", "instagram.estado"].includes(op) ? "meta" : isService(s) ? s : ""; };
export const CONN_OPS = ["telegram.send", "telegram.file", "slack.send", "discord.send", "sheets.read", "sheets.append", "sheets.update", "drive.list", "drive.download", "drive.upload", "notion.read", "notion.create", "github.issues", "github.create", "github.comment", "s3.upload", "s3.download", "s3.list", ...META_OPS, "youtube.canal", "youtube.videos", "youtube.comentarios", "youtube.estado", ...YOUTUBE_WRITES, "instagram.cuenta", "instagram.estado", "threads.cuenta", "threads.estado", "tiktok.cuenta", "tiktok.estado", ...REDES_VIDEO_WRITES];
