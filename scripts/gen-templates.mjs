// Genera las plantillas de fábrica y sincroniza schemas/flow.schema.json con los módulos nuevos.
// Uso: node scripts/gen-templates.mjs
import fs from "node:fs";

const CAT = {"correo-responder": ["Correo y mensajería", "Correo"], "facturas-entrantes": ["Documentos", "Facturas"], "analizar-archivo": ["Documentos", "PDF y Word"], "vigia-web": ["Avisos y vigilancia", "Web"], "precios-anomalos": ["Avisos y vigilancia", "Precios"], "noticias-ia-linkedin": ["Redes", "LinkedIn"], "video-noticia": ["Video", "Noticias"], "video-anuncio-oferta": ["Video", "Anuncios"], "video-anuncio-beneficios": ["Video", "Anuncios"], "video-noticia-titular": ["Video", "Noticias"], "video-terminal": ["Video", "Desde una idea"], "video-narrado": ["Video", "Desde una idea"], "promo-redes": ["Redes", "Promoción"], "conocimiento-carpeta": ["Documentos", "Conocimiento"], "conocimiento-preguntar": ["Documentos", "Conocimiento"], "webhook-a-tabla": ["Datos", "Tablas"], "validar-ruts": ["Datos", "Planillas"], "webhook-iva": ["Datos", "Webhooks"], "rss-a-aviso": ["Avisos y vigilancia", "RSS"], "telegram-avisos": ["Correo y mensajería", "Telegram"], "sheets-registro": ["Datos", "Planillas"]};   // 0.23.1: categoría y subcategoría de cada plantilla de fábrica de este script (las demás se editan a mano en templates/)
const W = (f, o) => { const c = CAT[f]; const out = c && !("categoria" in o) ? Object.fromEntries(Object.entries(o).flatMap(([k, v]) => (k === "description" ? [[k, v], ["categoria", c[0]], ["subcategoria", c[1]]] : [[k, v]]))) : o; fs.writeFileSync(`templates/${f}.flow.json`, JSON.stringify(out, null, 2) + "\n"); };
const mail = { host: "{{vars.EMAIL_HOST}}", user: "{{vars.EMAIL_USER}}", pass: "{{vars.EMAIL_PASS}}" };

W("correo-responder", {
  schema: "pradera.flow/1", id: "correo-responder", name: "Correo: leer y preparar respuestas", version: 1,
  description: "Revisa la bandeja, redacta respuestas con IA y las deja como borradores para que solo tengas que revisarlas y enviar.",
  vars: {
    EMAIL_HOST: { description: "Servidor IMAP (Gmail: imap.gmail.com · Outlook: outlook.office365.com)", default: "imap.gmail.com" },
    EMAIL_USER: { description: "Tu dirección de correo" },
    EMAIL_PASS: { description: "Contraseña de aplicación (no la normal)", secret: true },
    FIRMA: { description: "Cómo firmas tus correos", default: "Saludos" },
  },
  steps: [
    { id: "t", kind: "trigger", title: "Cada 15 minutos", trigger: "cron", cron: "*/15 * * * *" },
    { id: "s1", kind: "email", title: "Leer correos sin leer", anim: "walk", op: "list", ...mail, unseen: true, limit: 10, saveAs: "correos", retries: 1 },
    { id: "s2", kind: "logic", title: "¿Hay correos nuevos?", op: "if", expr: "{{steps.correos}}", then: "s3", else: "s7" },
    { id: "s3", kind: "ai", title: "Redactar respuestas", anim: "work", memory: { name: "correo", mode: "use", window: 6 }, saveAs: "respuestas",
      prompt: 'Eres mi asistente de correo. Para cada correo de la lista que merezca respuesta de una persona, redacta una respuesta breve, cordial y útil en el idioma del remitente, firmada con "{{vars.FIRMA}}". Omite newsletters, notificaciones automáticas, publicidad y spam. Si falta información para responder, pide el dato concreto.\nDevuelve SOLO un JSON array (puede ser []) con objetos {"to": <from del original>, "subject": "Re: <asunto>", "text": <respuesta>, "inReplyTo": <messageId del original>}.\n\nCorreos:\n{{steps.correos}}' },
    { id: "s4", kind: "email", title: "Guardar borradores", anim: "work", op: "draft", ...mail, messages: "{{steps.respuestas}}", writes: true, saveAs: "guardado" },
    { id: "s5", kind: "email", title: "Marcar como leídos", op: "markRead", ...mail, uids: "{{steps.correos}}", writes: true },
    { id: "s6", kind: "notify", title: "Avisar", anim: "celebrate", message: "Dejé {{steps.guardado.drafts}} borradores de respuesta en tu correo", next: null },
    { id: "s7", kind: "notify", title: "Nada nuevo", anim: "sleep", message: "Sin correos nuevos" },
  ],
});

W("facturas-entrantes", {
  schema: "pradera.flow/1", id: "facturas-entrantes", name: "Carpeta: PDF que llega → Excel", version: 1,
  description: "Cuando llega un PDF a la carpeta de entrada (o se lo sueltas al bot): extrae los datos con IA, los anota en un Excel y archiva el PDF.",
  vars: {
    ENTRADA: { description: "Carpeta que se vigila", default: "~/Pradera/entrada" },
    PROCESADOS: { description: "Carpeta donde quedan los ya procesados", default: "~/Pradera/procesados/" },
    EXCEL: { description: "Planilla donde se anota", default: "~/Pradera/facturas.xlsx" },
  },
  steps: [
    { id: "t", kind: "trigger", title: "Llega un PDF", trigger: "folder", path: "{{vars.ENTRADA}}", pattern: "*.pdf" },
    { id: "s1", kind: "pdf", title: "Leer el PDF", anim: "walk", op: "extract", path: "{{trigger.file}}", saveAs: "texto" },
    { id: "s2", kind: "ai", title: "Extraer los datos", anim: "work", memory: { name: "facturas", mode: "use", window: 4 }, saveAs: "datos",
      prompt: 'Del siguiente texto de un documento devuelve SOLO un JSON array con UN objeto {"archivo": "{{trigger.name}}", "proveedor": ..., "fecha": "YYYY-MM-DD", "numero": ..., "total": <número>}. Usa null si un dato no aparece.\n\n{{steps.texto}}' },
    { id: "s3", kind: "excel", title: "Anotar en el Excel", anim: "work", op: "append", path: "{{vars.EXCEL}}", sheet: "Facturas", rows: "{{steps.datos}}", writes: true },
    { id: "s4", kind: "fs", title: "Archivar el PDF", anim: "walk", op: "move", path: "{{trigger.file}}", to: "{{vars.PROCESADOS}}", writes: true },
    { id: "s5", kind: "notify", title: "Avisar", anim: "celebrate", message: "{{trigger.name}} anotada y archivada" },
  ],
});

W("analizar-archivo", {
  schema: "pradera.flow/1", id: "analizar-archivo", name: "Suéltame un PDF y te lo resumo", version: 1,
  description: "Arrastra un PDF sobre el bot: lo lee, escribe un resumen en Word junto al original y te avisa.",
  steps: [
    { id: "t", kind: "trigger", title: "Me sueltan un archivo", trigger: "drop" },
    { id: "s1", kind: "pdf", title: "Leer el documento", anim: "walk", op: "extract", path: "{{trigger.file}}", saveAs: "texto" },
    { id: "s2", kind: "ai", title: "Resumir", anim: "work", memory: { name: "resumenes", mode: "use", window: 3 }, saveAs: "resumen",
      prompt: "Resume en español el siguiente documento en markdown simple: un párrafo de qué es, luego ## Puntos clave con viñetas (-), y ## Pendientes o fechas si las hay.\n\n{{steps.texto}}" },
    { id: "s3", kind: "word", title: "Escribir el resumen", anim: "work", op: "create", path: "{{trigger.dir}}/{{trigger.stem}} - resumen.docx", heading: "Resumen de {{trigger.name}}", text: "{{steps.resumen}}", writes: true, saveAs: "salida" },
    { id: "s4", kind: "notify", title: "Avisar", anim: "celebrate", message: "Resumen listo: {{steps.salida}}" },
  ],
});

W("vigia-web", {
  schema: "pradera.flow/1", id: "vigia-web", name: "Vigía de una página web", version: 1,
  description: "Cada hora lee una página, la compara con lo que recordaba y avisa solo si cambió algo importante (precio, stock, texto).",
  vars: { URL: { description: "Página a vigilar" }, QUE: { description: "Qué te interesa de esa página", default: "el precio y la disponibilidad" } },
  steps: [
    { id: "t", kind: "trigger", title: "Cada hora", trigger: "cron", cron: "0 * * * *" },
    { id: "s1", kind: "web", title: "Leer la página", anim: "walk", op: "text", url: "{{vars.URL}}", saveAs: "pagina", retries: 1 },
    { id: "s2", kind: "ai", title: "Comparar con la vez anterior", anim: "work", memory: { name: "vigia-web", mode: "use", window: 3 }, saveAs: "cambio",
      prompt: 'Me interesa {{vars.QUE}} de esta página. Compara con lo que respondiste antes (tu memoria). Si es la primera vez o NO cambió nada relevante, responde exactamente: false. Si cambió, responde una sola frase diciendo qué cambió (valor anterior → nuevo) seguida de " | ESTADO: <valor actual>".\n\n{{steps.pagina}}' },
    { id: "s3", kind: "logic", title: "¿Cambió algo?", op: "if", expr: "{{steps.cambio}}", then: "s4", else: null },
    { id: "s4", kind: "notify", title: "Avisar el cambio", anim: "wave", level: "warn", message: "{{steps.cambio}}" },
  ],
});

W("precios-anomalos", {
  schema: "pradera.flow/1", id: "precios-anomalos", name: "Alerta de precios anómalos", version: 1,
  description: "Revisa una página de productos y avisa si algún precio quedó bajo el umbral (por ejemplo, alguien publicó algo a $0). Agrega una tarjeta de WhatsApp o correo si quieres el aviso fuera del IDE.",
  vars: {
    URL: { description: "Página de productos a revisar" },
    UMBRAL: { description: "Avisar si el precio es menor que", default: "1" },
  },
  steps: [
    { id: "t", kind: "trigger", title: "Cada hora", trigger: "cron", cron: "0 * * * *" },
    { id: "s1", kind: "web", title: "Sacar productos", anim: "walk", op: "products", url: "{{vars.URL}}", saveAs: "productos", retries: 1 },
    { id: "s2", kind: "logic", title: "¿La tienda entregó productos?", op: "if", expr: "{{steps.productos}}", then: "s5", else: "s3" },
    { id: "s3", kind: "web", title: "Leer la página como texto", anim: "walk", op: "text", url: "{{vars.URL}}", saveAs: "pagina", retries: 1 },
    { id: "s4", kind: "ai", title: "Listar productos con IA", anim: "work", memory: { name: "precios-anomalos", mode: "new" }, saveAs: "productos",
      prompt: 'Del siguiente texto de una página de tienda, devuelve SOLO un JSON array con un objeto por producto: {"nombre": <nombre>, "precio": <precio tal como aparece>}. Si un producto dice gratis, usa "0". Si no hay productos, devuelve [].\n\n{{steps.pagina}}' },
    { id: "s5", kind: "logic", title: "Precios bajo el umbral", op: "filter", rows: "{{steps.productos}}", field: "precio", cmp: "<", value: "{{vars.UMBRAL}}", saveAs: "sospechosos" },
    { id: "s6", kind: "logic", title: "¿Hay alguno?", op: "if", expr: "{{steps.sospechosos}}", then: "s7", else: null },
    { id: "s7", kind: "notify", title: "Alertar", anim: "wave", level: "warn", message: "{{steps.sospechosos.length}} producto(s) bajo {{vars.UMBRAL}} en {{vars.URL}} — el primero: {{steps.sospechosos.0.nombre}} a {{steps.sospechosos.0.precio}}" },
  ],
});

W("noticias-ia-linkedin", {
  schema: "pradera.flow/1", id: "noticias-ia-linkedin", name: "Noticias de IA → LinkedIn", version: 1,
  description: "Cada mañana recorre tus fuentes, guarda las noticias en la base de datos, se queda con las de IA de hoy, elige una al azar, la redacta con humor, le genera una imagen y la publica en LinkedIn.",
  vars: {
    FUENTES: { description: "Sitios o canales RSS a revisar, separados por coma o uno por línea", default: "https://huggingface.co/blog/feed.xml, https://simonwillison.net/atom/everything/" },
    TONO: { description: "Cómo quieres que suene la publicación", default: "humor liviano y cercano, en español de Chile, sin burlarse de nadie" },
  },
  steps: [
    { id: "t", kind: "trigger", title: "Todos los días 09:00", trigger: "cron", cron: "0 9 * * *" },
    { id: "s1", kind: "logic", title: "Fuentes escritas a filas", op: "split", value: "{{vars.FUENTES}}", field: "url", saveAs: "nuevas_fuentes" },
    { id: "s2", kind: "db", title: "Guardar fuentes en la base", anim: "work", op: "insert", connection: "pradera", table: "fuentes", rows: "{{steps.nuevas_fuentes}}", key: "url", mode: "ignore", writes: true },
    { id: "s3", kind: "db", title: "Leer fuentes de la base", anim: "walk", op: "select", connection: "pradera", table: "fuentes", limit: 100, saveAs: "fuentes" },
    { id: "s4", kind: "logic", title: "Por cada fuente", op: "each", rows: "{{steps.fuentes}}", saveAs: "fuente", onError: "skip", ms: 1500, max: 50 },
    { id: "s5", kind: "web", title: "Sacar noticias", anim: "walk", op: "articles", url: "{{steps.fuente.url}}", limit: 30, saveAs: "noticias", retries: 1 },
    { id: "s6", kind: "db", title: "Guardar noticias", anim: "work", op: "insert", connection: "pradera", table: "noticias", rows: "{{steps.noticias}}", key: "url", mode: "ignore", extra: { fecha_ingesta: "{{date}}" }, writes: true },
    { id: "s7", kind: "logic", title: "Fin del ciclo", op: "endEach", value: "{{steps.noticias}}", saveAs: "todas" },
    { id: "s8", kind: "logic", title: "Solo las de hoy", op: "filter", rows: "{{steps.todas}}", field: "fecha", cmp: ">=", value: "{{date}}", saveAs: "de_hoy" },
    { id: "s9", kind: "ai", title: "¿Cuáles son de IA?", anim: "work", memory: { name: "noticias-ia", mode: "new" }, saveAs: "ia_hoy",
      prompt: 'De esta lista de noticias devuelve SOLO un JSON array con las que tratan de inteligencia artificial (modelos nuevos, agentes, skills, MCP, herramientas o avances de IA en general). Conserva cada objeto tal cual, con sus campos titulo, url, fecha, resumen y fuente. Si ninguna es de IA devuelve [].\n\n{{steps.de_hoy}}' },
    { id: "s10", kind: "logic", title: "¿Hay alguna?", op: "if", expr: "{{steps.ia_hoy}}", then: "s11", else: "s17" },
    { id: "s11", kind: "logic", title: "Elegir una al azar", op: "pick", rows: "{{steps.ia_hoy}}", how: "random", saveAs: "elegida" },
    { id: "s12", kind: "ai", title: "Redactar con humor", anim: "work", memory: { name: "noticias-ia-posts", mode: "use", window: 6 }, saveAs: "texto",
      prompt: 'Escribe una publicación para LinkedIn sobre esta noticia de IA. Tono: {{vars.TONO}}. Máximo 900 caracteres, 2 o 3 párrafos cortos, cuenta el hecho con exactitud (no inventes datos), cierra con una pregunta y termina con el enlace de la noticia y 3 hashtags. No repitas chistes de tus publicaciones anteriores. Devuelve solo el texto.\n\nTítulo: {{steps.elegida.titulo}}\nResumen: {{steps.elegida.resumen}}\nFuente: {{steps.elegida.fuente}}\nEnlace: {{steps.elegida.url}}' },
    { id: "s13", kind: "llm", title: "Idear la imagen", anim: "work", saveAs: "idea_imagen",
      prompt: 'Describe en inglés, en una sola frase de máximo 60 palabras, una ilustración divertida y limpia (estilo flat, colores pastel, sin texto ni logos ni personas reales) que represente esta noticia: {{steps.elegida.titulo}}. Devuelve solo la frase.' },
    { id: "s14", kind: "image", title: "Generar la imagen", anim: "work", prompt: "{{steps.idea_imagen}}", size: "1536x1024", path: "~/Pradera/noticias/{{date}}.png", saveAs: "imagen", writes: true },
    { id: "s15", kind: "notify", title: "Publicar en LinkedIn", anim: "celebrate", channel: "linkedin", message: "{{steps.texto}}", image: "{{steps.imagen}}", writes: true, saveAs: "publicado" },
    { id: "s16", kind: "db", title: "Anotar lo publicado", op: "insert", connection: "pradera", table: "publicaciones", rows: "{{steps.elegida}}", extra: { publicada_el: "{{date}}" }, key: "url", mode: "ignore", writes: true, next: null },
    { id: "s17", kind: "notify", title: "Sin noticias de IA hoy", anim: "sleep", message: "Revisé {{steps.fuentes.length}} fuentes y hoy no hay noticias de IA nuevas" },
  ],
});

W("video-noticia", {
  schema: "pradera.flow/1", id: "video-noticia", name: "Tema → video corto", version: 1,
  description: "Le das un tema, la IA escribe un guion de 4 a 6 frases y Pradera lo dibuja como video vertical (texto cinético, 1080x1920, sin audio) y te avisa dónde quedó. Necesita Chrome o Edge instalado.",
  vars: {
    TEMA: { description: "De qué trata el video (una idea, una noticia, un dato de tu negocio)" },
    TONO: { description: "Cómo debe sonar", default: "directo y cercano, en español de Chile" },
  },
  steps: [
    { id: "t", kind: "trigger", title: "A mano", trigger: "manual" },
    { id: "s1", kind: "llm", title: "Escribir el guion", anim: "work", saveAs: "guion",
      prompt: 'Escribe el guion de un video vertical de 15 segundos sobre: {{vars.TEMA}}. Tono: {{vars.TONO}}.\nDevuelve SOLO un JSON array con 4 a 6 frases, cada una de máximo 7 palabras. La primera es el gancho; la última, el cierre o llamado a la acción. En cada frase encierra entre asteriscos la palabra más importante (por ejemplo "Tus precios *suben* mañana"). Sin emojis, sin hashtags, sin numerar, sin texto fuera del JSON.' },
    { id: "s2", kind: "video", title: "Renderizar el video", anim: "work", scene: "texto-cinetico", params: { lineas: "{{steps.guion}}" }, path: "~/Pradera/videos/{{date}}-video.mp4", saveAs: "video", writes: true },
    { id: "s3", kind: "notify", title: "Avisar", anim: "celebrate", message: "Video listo: {{steps.video}}" },
  ],
});

W("video-anuncio-oferta", {
  schema: "pradera.flow/1", id: "video-anuncio-oferta", name: "Anuncio de oferta (video con cuenta regresiva)", version: 1,
  description: "Arma un anuncio vertical de 15 s: gancho, producto, precio tachado y nuevo con cuenta regresiva y llamada a la acción, con música y efectos sintetizados. La fecha de término y las condiciones las pones tú (Pradera no inventa textos legales). Necesita Chrome o Edge.",
  vars: {
    FRASE: { description: "Gancho de 3 s (marca la palabra clave con *asteriscos*)", default: "¿Pagas de más por *tu café*?" },
    PRODUCTO: { description: "Nombre del producto", default: "Café de grano 1 kg" },
    PRECIO_ANTES: { description: "Precio anterior (solo número)", default: "14990" },
    PRECIO_AHORA: { description: "Precio de la oferta (solo número)", default: "9990" },
    HASTA: { description: "Fecha y hora de término de la oferta (obligatorio)", default: "domingo 23:59" },
    CONDICIONES: { description: "Condiciones de la oferta, como las quieres mostrar (obligatorio)", default: "Stock limitado. Precio final con IVA incluido." },
    ACCION: { description: "Texto del botón final", default: "Ver la oferta" },
    DONDE: { description: "Dónde encontrarte (web, usuario)", default: "tutienda.cl" },
    VARIANTE: { description: "Duración del anuncio: 6, 15 o 30 segundos", default: "15" },
    ASPECTO: { description: "9:16 (reels), 1:1, 4:5 o 16:9", default: "9:16" },
  },
  steps: [
    { id: "t", kind: "trigger", title: "A mano", trigger: "manual" },
    { id: "s1", kind: "video", title: "Renderizar el anuncio", anim: "work", scene: "guion", formato: "anuncio-oferta", estilo: "oferta-cuenta", aspecto: "{{vars.ASPECTO}}", musica: "percusion-anuncio",
      params: { variante: "{{vars.VARIANTE}}", datos: { frase: "{{vars.FRASE}}", producto: "{{vars.PRODUCTO}}", precioAntes: "{{vars.PRECIO_ANTES}}", precioAhora: "{{vars.PRECIO_AHORA}}", hasta: "{{vars.HASTA}}", condiciones: "{{vars.CONDICIONES}}", accion: "{{vars.ACCION}}", donde: "{{vars.DONDE}}", cuenta: "47:59:59" } },
      path: "~/Pradera/videos/{{date}}-oferta.mp4", saveAs: "video", writes: true },
    { id: "s2", kind: "notify", title: "Avisar", anim: "celebrate", message: "Anuncio listo: {{steps.video}}" },
  ],
});

W("video-anuncio-beneficios", {
  schema: "pradera.flow/1", id: "video-anuncio-beneficios", name: "Anuncio de beneficios (lista en video)", version: 1,
  description: "Un anuncio vertical con un gancho, tres beneficios que entran uno a uno y una llamada a la acción, en estilo suizo, con música corporativa suave. Necesita Chrome o Edge.",
  vars: {
    FRASE: { description: "Gancho inicial", default: "Automatiza lo repetido" },
    TITULO: { description: "Título de la lista", default: "Por qué automatizar" },
    BENEFICIO1: { description: "Beneficio 1 (hasta 7 palabras)", default: "Menos tareas repetidas" },
    BENEFICIO2: { description: "Beneficio 2", default: "Menos errores de digitación" },
    BENEFICIO3: { description: "Beneficio 3", default: "Más tiempo para pensar" },
    ACCION: { description: "Texto del botón final", default: "Empieza gratis" },
    DONDE: { description: "Dónde encontrarte", default: "example.com" },
    VARIANTE: { description: "6, 15 o 30 segundos", default: "15" },
  },
  steps: [
    { id: "t", kind: "trigger", title: "A mano", trigger: "manual" },
    { id: "s1", kind: "video", title: "Renderizar el anuncio", anim: "work", scene: "guion", formato: "anuncio-beneficios", estilo: "suizo", aspecto: "9:16", musica: "corporativo",
      params: { variante: "{{vars.VARIANTE}}", datos: { frase: "{{vars.FRASE}}", titulo: "{{vars.TITULO}}", items: ["{{vars.BENEFICIO1}}", "{{vars.BENEFICIO2}}", "{{vars.BENEFICIO3}}"], accion: "{{vars.ACCION}}", donde: "{{vars.DONDE}}" } },
      path: "~/Pradera/videos/{{date}}-beneficios.mp4", saveAs: "video", writes: true },
    { id: "s2", kind: "notify", title: "Avisar", anim: "celebrate", message: "Anuncio listo: {{steps.video}}" },
  ],
});

W("video-noticia-titular", {
  schema: "pradera.flow/1", id: "video-noticia-titular", name: "Noticia → video con titular y cinta", version: 1,
  description: "Le das una noticia o un tema, la IA escribe etiqueta, titular, bajada y cinta de datos, y Pradera los dibuja como video vertical con titular, cinta que se desplaza, música y efectos. Necesita Chrome o Edge.",
  vars: {
    NOTICIA: { description: "La noticia o el tema (texto)" },
    FUENTE: { description: "Quién publicó la noticia (se muestra en pantalla)", default: "" },
  },
  steps: [
    { id: "t", kind: "trigger", title: "A mano", trigger: "manual" },
    { id: "s1", kind: "llm", title: "Escribir el titular", anim: "work", saveAs: "datos",
      prompt: 'Con esta noticia: {{vars.NOTICIA}}\nDevuelve SOLO un objeto JSON con estas claves: "etiqueta" (máx. 2 palabras, p. ej. Última hora), "titular" (máx. 12 palabras, con la palabra clave entre *asteriscos*), "bajada" (máx. 25 palabras), "cinta" (lista de 3 a 5 datos de máx. 5 palabras cada uno), "fuente" ("{{vars.FUENTE}}" si no está vacío), "fecha" (si aparece). Sin emojis ni texto fuera del JSON. No inventes datos que no estén en la noticia.' },
    { id: "s2", kind: "video", title: "Renderizar el video", anim: "work", scene: "guion", formato: "titular", estilo: "titular-cinta", aspecto: "9:16", musica: "corporativo", params: { datos: "{{steps.datos}}" },
      path: "~/Pradera/videos/{{date}}-noticia.mp4", saveAs: "video", writes: true },
    { id: "s3", kind: "notify", title: "Avisar", anim: "celebrate", message: "Video listo: {{steps.video}}" },
  ],
});

W("video-terminal", {
  schema: "pradera.flow/1", id: "video-terminal", name: "Bot en la terminal → video corto", version: 1,
  description: "Muestra a un bot trabajando como en una terminal: los comandos se escriben letra por letra y la salida aparece línea a línea (video vertical 1080x1920, con tic de teclado y colores del tema activo). Cambia las líneas por las tuyas, o pide a la IA un guion con el tema. Necesita Chrome o Edge instalado.",
  vars: {
    TEMA: { description: "Qué hace el bot (una frase: «revisa las facturas de la carpeta y las anota en el Excel»)" },
  },
  steps: [
    { id: "t", kind: "trigger", title: "A mano", trigger: "manual" },
    { id: "s1", kind: "llm", title: "Escribir el guion de terminal", anim: "work", saveAs: "guion",
      prompt: 'Escribe lo que se vería en una terminal donde un bot hace esto: {{vars.TEMA}}.\nDevuelve SOLO un JSON array de 8 a 12 líneas de texto. Los comandos empiezan con "$ " (por ejemplo "$ pradera correr facturas"); las líneas de éxito empiezan con "+ "; los comentarios con "# "; el resto es salida corta (máximo 38 caracteres por línea). Encierra entre asteriscos la cifra o palabra más importante (por ejemplo "Encontré *12* PDF"). Sin emojis ni texto fuera del JSON.' },
    { id: "s2", kind: "video", title: "Renderizar el video", anim: "work", scene: "terminal", params: { lineas: "{{steps.guion}}", titulo: "pradera — bot" }, sfx: "si", path: "~/Pradera/videos/{{date}}-terminal.mp4", saveAs: "video", writes: true },
    { id: "s3", kind: "notify", title: "Avisar", anim: "celebrate", message: "Video listo: {{steps.video}}" },
  ],
});

W("video-narrado", {
  schema: "pradera.flow/1", id: "video-narrado", name: "Tema → video narrado", version: 1,
  description: "Le das un tema, la IA escribe un guion de 4 a 6 frases, Pradera lo lee en voz alta con la voz de tu equipo y lo dibuja como video vertical (1080x1920): cada frase aparece justo cuando suena, con música de 8 bits generada y efectos. No necesita internet ni programas extra para la voz ni el video; sí Chrome o Edge instalado.",
  vars: {
    TEMA: { description: "De qué trata el video (una idea, una noticia, un dato de tu negocio)" },
    TONO: { description: "Cómo debe sonar", default: "directo y cercano, en español de Chile" },
    ANIMO: { description: "Ánimo de la música: tranquilo, alegre, tenso o epico", default: "tranquilo" },
  },
  steps: [
    { id: "t", kind: "trigger", title: "A mano", trigger: "manual" },
    { id: "s1", kind: "llm", title: "Escribir el guion", anim: "work", saveAs: "guion",
      prompt: 'Escribe el guion de un video vertical narrado de unos 20 segundos sobre: {{vars.TEMA}}. Tono: {{vars.TONO}}.\nDevuelve SOLO un JSON array con 4 a 6 frases, cada una de 5 a 9 palabras, escritas para decirse en voz alta (sin siglas raras, sin cifras largas: escribe los números con palabras si son cortos). La primera es el gancho; la última, el cierre o llamado a la acción. En cada frase encierra entre asteriscos la palabra más importante (por ejemplo "Tus precios *suben* mañana"). Sin emojis, sin hashtags, sin numerar, sin texto fuera del JSON.' },
    { id: "s2", kind: "voice", title: "Narrar el guion", anim: "work", mode: "lineas", lines: "{{steps.guion}}", path: "~/Pradera/videos/{{date}}-voz", saveAs: "voz", writes: true },
    { id: "s3", kind: "video", title: "Renderizar el video", anim: "work", scene: "texto-cinetico", voice: "{{steps.voz}}", music: "generada", mood: "{{vars.ANIMO}}", musicGain: 0.5, sfx: "si", path: "~/Pradera/videos/{{date}}-narrado.mp4", saveAs: "video", writes: true },
    { id: "s4", kind: "notify", title: "Avisar", anim: "celebrate", message: "Video narrado listo: {{steps.video}}" },
  ],
});

W("promo-redes", {
  schema: "pradera.flow/1", id: "promo-redes", name: "Promo para redes (video + Facebook e Instagram, con tu aprobación)", version: 1,
  description: "Le das un tema y tus imágenes: la IA escribe el guion, ElevenLabs lo narra, Pradera dibuja el video vertical con tus imágenes y capturas, la IA (o tu texto fijo) escribe el texto de la publicación y, ANTES de tocar nada, te muestra todo para que apruebes. Si apruebas, abre el compositor de Facebook y el de Instagram en un navegador donde TÚ ya iniciaste sesión, sube el video, escribe el texto y SE DETIENE: el botón Publicar lo pulsas tú. Pradera nunca escribe usuarios ni contraseñas ni salta verificaciones. Necesita una conexión «ElevenLabs» (Tools y MCP) y Chrome o Edge. Los selectores de Facebook e Instagram son una base que hay que ajustar: no se probaron contra los sitios reales.",
  vars: {
    TEMA: { description: "De qué trata la promoción (producto, servicio, novedad). Solo lo que sea verdad" },
    IMAGEN: { description: "Ruta de una imagen tuya para la primera escena (png, jpg o webp)" },
    CAPTURA: { description: "Ruta de una captura de pantalla tuya para las escenas del medio" },
    TEXTO_FIJO: { description: "Opcional: si lo escribes, es el texto de la publicación tal cual (la IA no lo cambia)", default: "" },
    TONO: { description: "Cómo debe sonar", default: "directo y cercano, en español de Chile" },
    CONEXION_ELEVEN: { description: "Id de tu conexión ElevenLabs (Tools y MCP → Conexiones de IA); vacío = la primera", default: "" },
    PERFIL: { description: "Carpeta del perfil de navegador donde ya iniciaste sesión (una por red: se agrega /facebook e /instagram)", default: "~/Pradera/perfiles/redes" },
    URL_FACEBOOK: { description: "Página donde se crea una publicación en Facebook", default: "https://www.facebook.com/" },
    URL_INSTAGRAM: { description: "Página donde se crea una publicación en Instagram", default: "https://www.instagram.com/" },
  },
  steps: [
    { id: "t", kind: "trigger", title: "A mano", trigger: "manual" },
    { id: "s1", kind: "llm", title: "Escribir el guion", anim: "work", saveAs: "guion", prompt: 'Escribe el guion de un video corto vertical para redes sobre: {{vars.TEMA}}. Tono: {{vars.TONO}}.\nDevuelve SOLO un JSON (sin texto antes ni después, sin ```) con esta forma exacta, reemplazando lo que está entre < >:\n{"estilo":"dato-grande","aspecto":"9:16","red":"reels","subtitulos":{"modo":"frase"},"escenas":[{"formato":"imagen-fondo","voz":"<frase 1: el gancho>","datos":{"imagen":"{{vars.IMAGEN}}","texto":"<frase 1, con UNA palabra entre *asteriscos*>"}},{"formato":"captura","voz":"<frase 2>","datos":{"imagen":"{{vars.CAPTURA}}","titulo":"<frase 2, con UNA palabra entre *asteriscos*>"}},{"formato":"captura","voz":"<frase 3>","datos":{"imagen":"{{vars.CAPTURA}}","titulo":"<frase 3, con UNA palabra entre *asteriscos*>","marco":"tableta"}},{"formato":"cta","voz":"<frase 4: el cierre>","datos":{"texto":"<el cierre, con UNA palabra entre *asteriscos*>","accion":"<2 o 3 palabras>"}}]}\nReglas: cada frase de 4 a 9 palabras, escrita para decirse en voz alta, en español de Chile. No inventes cifras, precios, plazos ni promesas: usa solo lo que dice el tema. No uses emojis. Deja las rutas de las imágenes tal cual.' },
    { id: "s2", kind: "video", title: "Narrar con ElevenLabs y dibujar el video", anim: "work", scene: "guion", guion: "{{steps.guion}}", narrar: "si", narrarCon: "{{vars.CONEXION_ELEVEN}}", path: "~/Pradera/videos/{{date}}-promo.mp4", saveAs: "video", writes: true },
    { id: "s3", kind: "llm", title: "Escribir el texto de la publicación", anim: "work", saveAs: "texto", prompt: 'Escribe el texto de una publicación para Facebook e Instagram que acompaña un video sobre: {{vars.TEMA}}. Tono: {{vars.TONO}}.\nMáximo 350 caracteres, en español de Chile, 1 o 2 frases y a lo más 3 hashtags. No inventes cifras, precios, plazos ni promesas. No uses emojis.\nSi el siguiente texto NO está vacío, respóndelo tal cual, sin cambiar nada: {{vars.TEXTO_FIJO}}\nDevuelve SOLO el texto de la publicación.' },
    { id: "s4", kind: "logic", op: "approve", title: "¿Abro el compositor con esto?", anim: "idle", timeout: 900,
      message: "Video: {{steps.video}}\n\nTexto de la publicación:\n{{steps.texto}}\n\nSi apruebas, se abre el compositor de Facebook y el de Instagram con el video y este texto. NO se publica nada: el botón Publicar lo pulsas tú. Si rechazas, el flujo termina aquí." },
    { id: "s5", kind: "web", op: "compose", title: "Preparar Facebook", anim: "work", url: "{{vars.URL_FACEBOOK}}", perfil: "{{vars.PERFIL}}/facebook", archivo: "{{steps.video}}", texto: "{{steps.texto}}", selectorArchivo: "input[type=file]", selectorTexto: "[contenteditable=true][role=textbox]", publicar: "", saveAs: "facebook", writes: true },
    { id: "s6", kind: "web", op: "compose", title: "Preparar Instagram", anim: "work", url: "{{vars.URL_INSTAGRAM}}", perfil: "{{vars.PERFIL}}/instagram", archivo: "{{steps.video}}", texto: "{{steps.texto}}", selectorArchivo: "input[type=file]", selectorTexto: "[contenteditable=true]", publicar: "", saveAs: "instagram", writes: true },
    { id: "s7", kind: "notify", title: "Avisar", anim: "celebrate", message: "Compositores listos con el video {{steps.video}}. Revisa y pulsa Publicar tú. Facebook: {{steps.facebook.nota}} Instagram: {{steps.instagram.nota}}" },
  ],
});

{
  const vars = {
    CARPETA: { description: "Carpeta donde están tus documentos (PDF, Word, Excel, PowerPoint, texto…)", default: "~/Pradera/documentos" },
    BASE: { description: "Nombre de esta base de conocimiento (solo letras, números y guion bajo)", default: "conocimiento" },
  };
  const ingest = { kind: "kb", anim: "work", op: "ingest", path: "{{vars.CARPETA}}", connection: "pradera", base: "{{vars.BASE}}", size: 1200, overlap: 150, purge: true, ocr: "auto", embed: false, saveAs: "ingesta", writes: true, retries: 0 };
  const aviso = "Base «{{steps.ingesta.base}}» al día: {{steps.ingesta.nuevos}} nuevos, {{steps.ingesta.actualizados}} actualizados, {{steps.ingesta.sin_cambios}} sin cambios, {{steps.ingesta.quitados}} quitados. Sin texto (escaneados): {{steps.ingesta.sin_texto}}. Con error: {{steps.ingesta.errores.length}}. Total: {{steps.ingesta.total_documentos}} documentos en {{steps.ingesta.total_trozos}} trozos.";
  const manual = [
    { id: "t", kind: "trigger", title: "A mano", trigger: "manual" },
    { id: "s1", title: "Ingestar la carpeta", ...ingest },
    { id: "s2", kind: "notify", title: "Avisar el resumen", anim: "celebrate", message: aviso },
  ];
  W("conocimiento-carpeta", {
    schema: "pradera.flow/1", id: "conocimiento-carpeta", name: "Base de conocimiento: ingestar una carpeta", version: 1,
    description: "Lee todos los documentos de una carpeta (PDF, Word, Excel, PowerPoint, CSV, texto, HTML), los parte en trozos y los guarda en la base de datos para buscarlos y hacerles preguntas. Solo procesa lo nuevo o cambiado, y se actualiza sola cuando llega un archivo.",
    vars, steps: manual,
    flows: [
      { id: "ingestar", name: "Ingestar toda la carpeta", steps: manual },
      { id: "al-llegar", name: "Cuando llega un archivo", steps: [
        { id: "t", kind: "trigger", title: "Llega un archivo", trigger: "folder", path: "{{vars.CARPETA}}", pattern: "*" },
        { id: "s1", title: "Actualizar la base", ...ingest },
        { id: "s2", kind: "notify", title: "Avisar", anim: "celebrate", message: "Llegó {{trigger.name}}. " + aviso },
      ] },
    ],
  });
  W("conocimiento-preguntar", {
    schema: "pradera.flow/1", id: "conocimiento-preguntar", name: "Base de conocimiento: preguntar a mis documentos", version: 1,
    description: "Escribe una pregunta y el bot la responde usando solo lo que dicen tus documentos ya ingestados, indicando de qué documento y página salió cada dato. Antes corre una vez «Base de conocimiento: ingestar una carpeta».",
    vars: {
      PREGUNTA: { description: "Qué quieres saber de tus documentos" },
      BASE: { description: "Nombre de la base de conocimiento donde buscar", default: "conocimiento" },
    },
    steps: [
      { id: "t", kind: "trigger", title: "A mano", trigger: "manual" },
      { id: "s1", kind: "kb", title: "Preguntar a mis documentos", anim: "work", op: "ask", question: "{{vars.PREGUNTA}}", connection: "pradera", base: "{{vars.BASE}}", limit: 6, saveAs: "consulta" },
      { id: "s2", kind: "notify", title: "Mostrar la respuesta", anim: "celebrate", message: "{{steps.consulta.respuesta}}\n\nFuentes:\n{{steps.consulta.fuentes_texto}}" },
    ],
  });
}

W("webhook-a-tabla", {
  schema: "pradera.flow/1", id: "webhook-a-tabla", name: "Webhook → guardar en una tabla", version: 1,
  description: "Otro programa (tu sistema de ventas, un formulario, n8n…) le envía datos al bot con un POST, y el bot los guarda como filas en una tabla de la Base de Pradera y te avisa. La dirección y el token están en el panel del bot. Envía un objeto JSON (una fila) o una lista de objetos (varias).",
  vars: { TABLA: { description: "Tabla donde se guarda lo que llega (se crea sola)", default: "webhook_recibidos" } },
  steps: [
    { id: "t", kind: "trigger", title: "Llega un webhook", trigger: "webhook" },
    { id: "s1", kind: "db", title: "Guardar lo que llegó", anim: "work", op: "insert", connection: "pradera", table: "{{vars.TABLA}}", rows: "{{trigger.body}}", mode: "insert", extra: { recibido_el: "{{now}}" }, writes: true, saveAs: "guardado" },
    { id: "s2", kind: "logic", title: "¿Se guardó algo?", op: "if", expr: "{{steps.guardado.insertadas}}", then: "s3", else: "s4" },
    { id: "s3", kind: "notify", title: "Avisar", anim: "celebrate", message: "Llegó un webhook: guardé {{steps.guardado.insertadas}} fila(s) en la tabla {{vars.TABLA}}", next: null },
    { id: "s4", kind: "notify", title: "Avisar que no venían datos", anim: "wave", level: "warn", message: "Llegó un webhook sin datos que guardar. Debe traer un objeto JSON o una lista de objetos. Llegó: {{trigger.body}}" },
  ],
});

// ---- tarjeta «Código»: ejemplos de fábrica. NADA viene aprobado: la primera vez el código se muestra completo y la persona lo aprueba.
W("validar-ruts", {
  schema: "pradera.flow/1", id: "validar-ruts", name: "Código: validar los RUT de una planilla", version: 1,
  description: "Arrastra un Excel con una columna «rut»: un código JavaScript valida cada RUT chileno (módulo 11) y le da formato, y te avisa cuántos vienen mal. Ejemplo de la tarjeta «Código»: la primera vez te muestra el código completo y te pide aprobarlo; el código no puede leer archivos fuera de su carpeta, pero sí usar internet (no hay aislamiento de seguridad).",
  steps: [
    { id: "t", kind: "trigger", title: "Me sueltan un Excel", trigger: "drop" },
    { id: "s1", kind: "excel", title: "Leer la planilla", anim: "walk", op: "read", path: "{{trigger.file}}", saveAs: "filas" },
    { id: "s2", kind: "code", title: "Validar cada RUT", anim: "work", lang: "js", mode: "each", rows: "{{steps.filas}}", timeout: 30, saveAs: "revisados",
      code: String.raw`// Corre una vez por cada fila: input.item es la fila actual (Excel → columnas).
const crudo = String(input.item.rut ?? input.item.RUT ?? "");
const limpio = crudo.replace(/[^0-9kK]/g, "").toUpperCase();
const cuerpo = limpio.slice(0, -1), digito = limpio.slice(-1);
let suma = 0, mult = 2;
for (let i = cuerpo.length - 1; i >= 0; i--) { suma += Number(cuerpo[i]) * mult; mult = mult === 7 ? 2 : mult + 1; }
const r = 11 - (suma % 11);
const esperado = r === 11 ? "0" : r === 10 ? "K" : String(r);
return { ...input.item, rut_valido: cuerpo.length >= 7 && esperado === digito, rut_formateado: cuerpo.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "-" + digito };` },
    { id: "s3", kind: "code", title: "Contar los que fallan", anim: "work", lang: "js", mode: "once", timeout: 30, saveAs: "resumen",
      code: String.raw`const filas = input.steps.revisados || [];
const malos = filas.filter(f => !f.rut_valido);
return { total: filas.length, malos: malos.length, lista: malos.map(f => f.rut).slice(0, 20) };` },
    { id: "s4", kind: "notify", title: "Avisar", anim: "celebrate", message: "{{trigger.name}}: {{steps.resumen.malos}} RUT con problemas de {{steps.resumen.total}}" },
  ],
});

W("webhook-iva", {
  schema: "pradera.flow/1", id: "webhook-iva", name: "Código: webhook → calcular el IVA y guardar", version: 1,
  description: "Otro programa le envía al bot un POST con {\"concepto\": \"…\", \"bruto\": 11900} (o \"neto\"): un código JavaScript calcula neto, IVA 19 % y bruto, y el bot lo guarda en una tabla. Como llega por webhook (desatendido), el código NO corre hasta que lo apruebes en el editor; el dato del webhook entra por «input.trigger.body» y nunca se pega dentro del código.",
  vars: { TABLA: { description: "Tabla donde se guardan las boletas (se crea sola)", default: "boletas_iva" } },
  steps: [
    { id: "t", kind: "trigger", title: "Llega un webhook", trigger: "webhook" },
    { id: "s1", kind: "code", title: "Calcular el IVA", anim: "work", lang: "js", mode: "once", timeout: 10, saveAs: "boleta",
      code: String.raw`const cuerpo = input.trigger.body || {};
const IVA = 0.19;
const bruto0 = Number(cuerpo.bruto), neto0 = Number(cuerpo.neto);
if (!Number.isFinite(bruto0) && !Number.isFinite(neto0)) throw new Error("El webhook debe traer «bruto» o «neto» como número");
const neto = Number.isFinite(neto0) ? Math.round(neto0) : Math.round(bruto0 / (1 + IVA));
const bruto = Number.isFinite(bruto0) ? Math.round(bruto0) : Math.round(neto * (1 + IVA));
return { concepto: String(cuerpo.concepto ?? "sin concepto").slice(0, 120), neto, iva: bruto - neto, bruto };` },
    { id: "s2", kind: "db", title: "Guardar la boleta", anim: "work", op: "insert", connection: "pradera", table: "{{vars.TABLA}}", rows: "{{steps.boleta}}", mode: "insert", extra: { recibido_el: "{{now}}" }, writes: true, saveAs: "guardado" },
    { id: "s3", kind: "notify", title: "Avisar", anim: "celebrate", message: "Boleta guardada: {{steps.boleta.concepto}} · neto {{steps.boleta.neto}} + IVA {{steps.boleta.iva}} = {{steps.boleta.bruto}}" },
  ],
});

{
  const principal = [
    { id: "t", kind: "trigger", title: "Nueva entrada en el RSS", trigger: "rss", url: "{{vars.RSS}}", every: 15 },
    { id: "s1", kind: "logic", title: "¿De qué habla?", op: "switch", value: "{{trigger.item.titulo}} {{trigger.item.resumen}}",
      cases: [{ label: "Tema urgente", contains: "{{vars.PALABRA_URGENTE}}", to: "s2" }, { label: "Tema de interés", contains: "{{vars.PALABRA_INTERES}}", to: "s3" }], default: null },
    { id: "s2", kind: "notify", title: "Avisar ya", anim: "wave", level: "warn", message: "Ojo, salió algo sobre «{{vars.PALABRA_URGENTE}}»: {{trigger.item.titulo}}\n{{trigger.item.url}}", next: null },
    { id: "s3", kind: "notify", title: "Avisar para leer después", anim: "celebrate", message: "Para leer con calma: {{trigger.item.titulo}}\n{{trigger.item.url}}" },
  ];
  W("rss-a-aviso", {
    schema: "pradera.flow/1", id: "rss-a-aviso", name: "RSS nuevo → aviso según el tema", version: 1,
    description: "Revisa un sitio o su RSS cada 15 minutos. Por cada entrada nueva mira el título y el resumen: si trae tu palabra urgente te alerta de inmediato; si trae tu palabra de interés te avisa para leerla después; lo demás lo deja pasar. Si alguna tarjeta falla, otro flujo de la plantilla te avisa del error.",
    vars: {
      RSS: { description: "Sitio o canal RSS que se revisa", default: "https://simonwillison.net/atom/everything/" },
      PALABRA_URGENTE: { description: "Palabra que amerita un aviso inmediato", default: "Claude" },
      PALABRA_INTERES: { description: "Palabra que te interesa leer después", default: "agent" },
    },
    steps: principal,
    flows: [
      { id: "principal", name: "Revisar el RSS", steps: principal },
      { id: "si-falla", name: "Si algo falla", steps: [
        { id: "t", kind: "trigger", title: "Falló un flujo", trigger: "error" },
        { id: "s1", kind: "notify", title: "Avisar el error", anim: "wave", level: "error", message: "«{{trigger.flow}}» falló en la tarjeta «{{trigger.step}}»: {{trigger.error}}" },
      ] },
    ],
    onError: { flow: "si-falla" },
  });
}


// ---------- conectores: necesitan una cuenta (Tools y MCP → Cuentas); la cuenta se elige en la tarjeta o, si solo hay una, se usa sola
W("telegram-avisos", {
  schema: "pradera.flow/1", id: "telegram-avisos", name: "RSS nuevo → mensaje de Telegram", version: 1,
  description: "Revisa un sitio o su RSS cada 15 minutos y, por cada entrada nueva, te manda el título y el enlace por Telegram con tu bot. Antes crea la cuenta de Telegram en Tools y MCP → Cuentas (el token te lo da @BotFather) y escríbele algo a tu bot para poder recibir sus mensajes.",
  vars: {
    RSS: { description: "Sitio o canal RSS que se revisa", default: "https://simonwillison.net/atom/everything/" },
    TELEGRAM_CHAT: { description: "Id del chat que recibe el aviso (tu número de chat; los grupos llevan uno negativo)" },
  },
  steps: [
    { id: "t", kind: "trigger", title: "Nueva entrada en el RSS", trigger: "rss", url: "{{vars.RSS}}", every: 15 },
    { id: "s1", kind: "conn", title: "Avisar por Telegram", anim: "celebrate", op: "telegram.send", account: "", chat: "{{vars.TELEGRAM_CHAT}}", text: "Nueva entrada: {{trigger.item.titulo}}\n{{trigger.item.url}}", writes: true, saveAs: "telegram" },
  ],
});

{
  const principal = [
    { id: "t", kind: "trigger", title: "Llega un webhook", trigger: "webhook" },
    { id: "s1", kind: "conn", title: "Agregar la fila a la hoja", anim: "work", op: "sheets.append", account: "", sheet: "{{vars.PLANILLA}}", range: "{{vars.PESTANA}}", rows: "{{trigger.body}}", writes: true, saveAs: "agregado" },
    { id: "s2", kind: "notify", title: "Avisar", anim: "celebrate", message: "Anoté {{steps.agregado.agregadas}} fila(s) en la hoja «{{vars.PESTANA}}»" },
  ];
  W("sheets-registro", {
    schema: "pradera.flow/1", id: "sheets-registro", name: "Webhook → agregar fila en Google Sheets", version: 1,
    description: "Otro programa (un formulario, tu sistema de ventas, n8n…) le envía al bot un objeto JSON con un POST; el bot lo anota como una fila nueva al final de tu planilla de Google (cada dato va a la columna que se llama igual; si la hoja está vacía crea la cabecera) y te avisa. Antes crea la cuenta de Google en Tools y MCP → Cuentas y comparte la planilla, como Editor, con el correo de la cuenta de servicio. Si falla, te avisa el error.",
    vars: {
      PLANILLA: { description: "Dirección o id de la planilla de Google (compartida con la cuenta de servicio)" },
      PESTANA: { description: "Pestaña donde se anota", default: "Registro" },
    },
    steps: principal,
    flows: [
      { id: "principal", name: "Anotar en la hoja", steps: principal },
      { id: "si-falla", name: "Si algo falla", steps: [
        { id: "t", kind: "trigger", title: "Falló un flujo", trigger: "error" },
        { id: "s1", kind: "notify", title: "Avisar el error", anim: "wave", level: "error", message: "«{{trigger.flow}}» falló en la tarjeta «{{trigger.step}}»: {{trigger.error}}" },
      ] },
    ],
    onError: { flow: "si-falla" },
  });
}

for (const f of ["glue-watcher", "jira-filler", "pr-reviewer"]) fs.rmSync(`templates/${f}.flow.json`, { force: true });

// ---------- schema
const s = JSON.parse(fs.readFileSync("schemas/flow.schema.json", "utf8"));
const d = s.definitions, one = d.step.oneOf.filter(o => !["word", "web", "email"].includes(o.properties.kind.const));
const find = k => one.find(o => o.properties.kind.const === k);
const str = { type: "string" }, int = { type: "integer" };
d.anim.enum = ["idle", "walk", "work", "sleep", "celebrate", "wave"];
Object.assign(find("trigger").properties, { trigger: { enum: ["cron", "manual", "folder", "drop", "onSave", "webhook"] }, path: str, pattern: str });
find("fs").properties.op.enum = ["glob", "list", "read", "write", "copy", "move", "delete"];
find("llm").properties.engine = str; find("ai").properties.engine = str;
one.push({ properties: { kind: { const: "word" }, op: { enum: ["read", "create"] }, path: str, text: str, heading: str, saveAs: str }, required: ["op", "path"] });
one.push({ properties: { kind: { const: "web" }, op: { enum: ["text", "links", "select", "table"] }, url: str, selector: str, attr: str, limit: int, headers: { type: "object" }, saveAs: str }, required: ["op", "url"] });
one.push({ properties: { kind: { const: "email" }, op: { enum: ["list", "draft", "send", "markRead"] }, host: str, port: int, user: str, pass: str, smtpHost: str, smtpPort: int, mailbox: str, unseen: { type: "boolean" }, limit: int, messages: str, uids: str, draftsBox: str, saveAs: str }, required: ["op", "host", "user", "pass"] });
Object.assign(find("logic").properties, { op: { enum: ["if", "wait", "loop", "aggregate", "set", "filter"] }, cmp: { enum: ["<", "<=", ">", ">=", "==", "!=", "contains"] } });
Object.assign(find("notify").properties, { channel: { enum: ["ide", "whatsapp", "email"] }, to: str, subject: str });
for (const k of ["db", "image", "video", "voice", "kb"]) { const i = one.findIndex(o => o.properties.kind.const === k); if (i >= 0) one.splice(i, 1); }
find("logic").properties.op.enum = ["if", "wait", "loop", "aggregate", "set", "filter", "each", "endEach", "pick", "split"];
Object.assign(find("logic").properties, { onError: { enum: ["skip", "stop"] }, max: int, how: { enum: ["random", "first", "last"] }, sep: str });
find("notify").properties.channel = { enum: ["ide", "whatsapp", "email", "linkedin"] }; find("notify").properties.image = str;
find("web").properties.op.enum = ["text", "links", "select", "table", "products", "articles", "compose", "investigar"];
Object.assign(find("web").properties, { perfil: str, archivo: str, texto: str, selectorTexto: str, selectorArchivo: str, selectorPublicar: str, publicar: { enum: ["", "no", "si"] }, visible: { enum: ["", "si", "no"] } });
one.push({ properties: { kind: { const: "db" }, op: { enum: ["select", "query", "insert", "exec"] }, connection: str, table: str, where: {}, orderBy: str, limit: int, sql: str, params: {}, rows: str, key: str, mode: { enum: ["insert", "ignore", "upsert"] }, extra: {}, create: { type: "boolean" }, saveAs: str }, required: ["op"] });
one.push({ properties: { kind: { const: "image" }, prompt: str, connection: str, size: str, path: str, saveAs: str }, required: ["prompt", "path"] });
one.push({ properties: { kind: { const: "video" }, scene: str, file: str, params: {}, seconds: {}, fps: {}, width: {}, height: {}, path: str, saveAs: str, voice: {}, music: { enum: ["", "generada", "archivo"] }, mood: str, musicSeed: {}, musicFile: str, musicGain: {}, sfx: {}, guion: {}, narrarCon: str, estilo: str, formato: str, aspecto: { enum: ["", "9:16", "1:1", "4:5", "16:9"] }, musica: str, narrar: {} }, required: ["scene", "path"] });
one.push({ properties: { kind: { const: "voice" }, mode: { enum: ["lineas", "texto"] }, text: str, lines: {}, connection: str, voice: str, rate: {}, format: { enum: ["", "mp3", "wav"] }, path: str, saveAs: str }, required: ["path"] });
one.push({ properties: { kind: { const: "eleven" }, op: { enum: ["sfx", "musica", "partitura", "transcribir"] }, plan: {}, connection: str, text: str, seconds: {}, instrumental: { enum: ["", "si", "no"] }, file: str, language: str, model: str, path: str, saveAs: str }, required: ["op"] });
one.push({ properties: { kind: { const: "director" }, op: { enum: ["video", "historia"] }, engine: str, tema: str, datos: {}, objetivo: str, duracion: {}, aspecto: str, tono: str, presentador: str, premisa: str, elenco: str, maxImagenes: {}, semilla: {}, saveAs: str }, required: ["op"] });
one.push({ properties: { kind: { const: "kb" }, op: { enum: ["read", "chunk", "ingest", "search", "ask"] }, path: str, text: str, size: {}, overlap: {}, pattern: str, connection: str, base: str, max: {}, maxMb: {}, purge: {}, embed: {}, embedConnection: str, embedModel: str, query: str, question: str, limit: {}, engine: str, saveAs: str }, required: ["op"] });
// ---- control de flujo y datos
Object.assign(find("trigger").properties, { trigger: { enum: ["cron", "manual", "folder", "drop", "onSave", "webhook", "rss", "email", "error"] }, url: str, every: {}, host: str, user: str, pass: str, port: int, mailbox: str, limit: {} });
Object.assign(find("trigger").properties, { trigger: { enum: ["cron", "manual", "folder", "drop", "onSave", "webhook", "rss", "email", "telegram", "error"] }, account: str, chat: str, chats: str, prefix: str });
// ---- OCR (PDF escaneados e imágenes): auto lee solo lo que no trae texto, never nunca, always también las páginas que ya traen texto
const ocrEnum = { enum: ["auto", "never", "always"], description: "OCR en español e inglés: auto (por defecto) solo lo que no trae texto, never nunca, always también las páginas con texto" };
find("pdf").properties.ocr = ocrEnum; find("kb").properties.ocr = ocrEnum;
one.push({ properties: { kind: { const: "conn" }, op: { enum: ["telegram.send", "telegram.file", "slack.send", "discord.send", "sheets.read", "sheets.append", "sheets.update", "drive.list", "drive.download", "drive.upload", "notion.read", "notion.create", "github.issues", "github.create", "github.comment", "s3.upload", "s3.download", "s3.list", "facebook.publicar", "facebook.reel", "facebook.publicaciones", "facebook.comentarios", "facebook.responder_comentario", "facebook.ocultar_comentario", "facebook.conversaciones", "facebook.mensajes", "facebook.responder_mensaje", "instagram.publicar", "instagram.publicaciones", "instagram.comentarios", "instagram.responder_comentario", "instagram.ocultar_comentario", "instagram.conversaciones", "instagram.responder_mensaje"], description: "<servicio>.<acción>" }, account: { type: "string", description: "Nombre o id de una cuenta de Tools y MCP → Cuentas (vacío = la única de ese servicio). Nunca lleva claves." }, saveAs: str }, required: ["op"] });
const dest = { type: ["string", "null"] };
find("logic").properties.op.enum = ["if", "wait", "loop", "aggregate", "set", "filter", "each", "endEach", "pick", "split", "switch", "call", "return", "approve", "sort", "unique", "limit", "fields", "merge", "date", "plan-dia"];
delete find("logic").properties.onError;      // ahora lo define la base (vale para toda tarjeta)
Object.assign(find("logic").properties, {
  then: dest, else: dest, default: dest,
  cases: { type: "array", minItems: 1, items: { type: "object", properties: { label: str, equals: {}, contains: str, cmp: { enum: ["<", "<=", ">", ">=", "==", "!=", "contains"] }, value: {}, to: dest } } },
  flow: str, input: {}, message: str, timeout: {},
  dir: { enum: ["asc", "desc"] }, as: { enum: ["auto", "number", "date", "text"] }, count: {}, from: { enum: ["first", "last"] }, skip: {},
  keep: {}, drop: {}, rename: {}, add: {}, with: str, mode: { enum: ["concat", "lookup"] }, on: str, onWith: str,
  action: { enum: ["add", "format", "diff"] }, days: {}, hours: {}, format: str, to: str, unit: { enum: ["days", "hours", "minutes"] },
});
Object.assign(d.base.properties, { onError: { enum: ["stop", "continue", "goto", "skip"], description: "Si la tarjeta falla: stop (detener), continue (seguir), goto (ir a onErrorTo). En «Por cada fila»: skip o stop." }, onErrorTo: str });
const errFlow = { type: "object", required: ["flow"], properties: { flow: { type: "string", description: "id del flujo que se ejecuta cuando otro falla" } } };
s.properties.onError = errFlow;
// ---- tarjetas «Código» y «Ejecutar programa» (aprobación por huella en el host; el código nunca se interpola)
const envObj = { type: "object", additionalProperties: str, description: "NOMBRE → valor ('{{vars.X}}' para un secreto). Única vía de los secretos; el proceso no hereda el entorno del IDE." };
one.push({ properties: { kind: { const: "code" }, lang: { enum: ["js", "ts", "python", "powershell", "bash", "cmd"] }, code: { type: "string", description: "El texto del código es literal: {{…}} NO se interpola; los datos entran por el objeto input" }, source: { enum: ["inline"] }, mode: { enum: ["once", "each"] }, rows: str, env: envObj, cwd: str, timeout: {}, testable: {}, saveAs: str }, required: ["lang", "code"] });
one.push({ properties: { kind: { const: "program" }, program: str, args: { type: ["array", "string"], items: { type: "string" }, description: "Cada argumento aparte, sin shell" }, cwd: str, env: envObj, timeout: {}, testable: {}, saveAs: str }, required: ["program"] });
// ---- 0.20: IA con sistema propio, herramientas y memoria por red; tarjetas «Crear / Renombrar variables»
{
  const tool = { type: "object", required: ["type"], properties: { type: { enum: ["mcp", "http", "flow", "kb", "table"] }, name: str, description: str, server: str, tool: str, method: { enum: ["GET", "POST", "PUT", "PATCH", "DELETE"] }, url: str, headers: { type: "object", additionalProperties: str }, flow: str, base: str, table: str, writes: { type: "boolean", description: "Obligatorio en la herramienta que escribe o envía (http que no es GET, MCP que cambia cosas, flujo con tarjetas que escriben)" } } };
  const ai = find("ai"); Object.assign(ai.properties, { model: str, system: str, tools: { type: ["array", "string"], items: tool }, maxToolCalls: {}, toolSeconds: {} });
  ai.properties.memory.properties.store = { type: "string", description: "Vacío o «local»: archivo en este equipo. El id de una base de datos: memoria por red en la tabla pradera_memoria." };
  Object.assign(find("llm").properties, { model: str, system: str });
}
one.push({ properties: { kind: { const: "vars" }, op: { enum: ["define", "rename"] }, values: { type: ["object", "string"], description: "define: nombre → valor (texto, número, lista, objeto; aceptan {{…}})" }, map: { type: ["object", "string"], description: "rename: nombre viejo → nombre nuevo" }, keep: { type: ["boolean", "string"] }, saveAs: str }, required: ["op"] });
// ---- 0.22: sonidos libres (Openverse) y «Escuchar audio»
one.push({ properties: { kind: { const: "sound" }, op: { enum: ["buscar", "descargar", "creditos"] }, q: str, tipo: { enum: ["", "efecto", "musica"] }, licencia: { enum: ["", "comercial", "cc0", "cualquiera"] }, duracionMax: {}, limit: {}, sonido: str, url: str, path: str, carpeta: str, archivos: {}, account: str, saveAs: str }, required: ["op"] });
one.push({ properties: { kind: { const: "listen" }, op: { enum: ["medir", "imagen", "transcribir", "resumen", "cortes", "sincronia", "planos", "colocar"] }, file: str, path: str, connection: str, language: str, cada: { enum: ["", "golpe", "compas", "seccion"] }, min: {}, max: {}, cortes: {}, medida: {}, sensibilidad: {}, efectos: {}, palabras: {}, saveAs: str }, required: ["op"] });
d.step.oneOf = one;
// una plantilla puede traer varios flujos (cada uno con su disparador); `steps` repite el primero
s.properties.categoria = { type: "string", maxLength: 40, description: "Categoría del cajón Plantillas (opcional). Si falta, se deduce de las tarjetas." };
s.properties.subcategoria = { type: "string", maxLength: 40, description: "Subcategoría dentro de la categoría (opcional)." };
// 0.24.1: tipo, etiqueta, grupo y demás de cada entrada (TemplateVar). La plantilla de fábrica ya NO se regenera desde este script (se edita a mano en templates/), pero el esquema sí.
Object.assign(s.properties.vars.additionalProperties.properties, {
  tipo: { enum: ["texto", "texto-largo", "numero", "si-no", "opcion", "conexion", "voz", "modelo", "cuenta", "perfil-navegador", "carpeta", "archivo", "url", "pagina-meta", "base-de-datos"], description: "Qué es la entrada: el panel del bot dibuja el control justo (lista de conexiones por nombre, voces, cuentas, botón Elegir carpeta…). Sin tipo = texto." },
  etiqueta: { type: "string", maxLength: 60, description: "Nombre legible de la entrada (el nombre técnico se muestra chico debajo)" },
  grupo: { type: "string", maxLength: 60, description: "Grupo plegable del panel: Fuentes · Voz y música · Publicación · Avanzado (las obligatorias van arriba)" },
  orden: { type: "number", description: "Orden dentro del panel (menor primero)" },
  opciones: { type: "array", minItems: 1, items: { anyOf: [{ type: "string" }, { type: "object", required: ["valor"], properties: { valor: { type: "string" }, etiqueta: { type: "string" } } }] }, description: "tipo opcion: las alternativas" },
  clase: { enum: ["texto", "voz", "musica", "imagen", "eleven"], description: "tipo conexion: qué clase de conexión se ofrece" },
  de: { type: "string", description: "tipo voz/modelo/pagina-meta: nombre de la entrada de la que depende (la conexión de la que salen las voces, la cuenta de la que salen las páginas)" },
  servicio: { type: "string", description: "tipo cuenta: servicio de las cuentas que se ofrecen (telegram, meta, google…)" },
  vacio: { type: "string", maxLength: 60, description: "Rótulo de la opción vacía de la lista (p. ej. «La voz del equipo»)" },
  mismaQue: { type: "string", description: "tipo conexion: nombre de otra entrada de conexión; el panel ofrece «usar la misma»" },
  avanzada: { type: "boolean", description: "Va plegada en «Avanzado»" },
});
s.properties.flows = { type: "array", minItems: 1, items: { type: "object", required: ["id", "name", "steps"], properties: { id: str, name: str, steps: { type: "array", minItems: 1, items: { $ref: "#/definitions/step" } }, onError: errFlow } } };
fs.writeFileSync("schemas/flow.schema.json", JSON.stringify(s, null, 1) + "\n");

const b = JSON.parse(fs.readFileSync("schemas/bot.schema.json", "utf8"));
if (b.properties) {
  b.properties.engine = { type: "string", description: "Id de la conexión de IA" };
  Object.assign(b.properties, { color: { type: "string" }, asleep: { type: "boolean" }, idleAnim: { enum: ["auto", "idle", "work", "sleep", "celebrate", "wave"] } });
  fs.writeFileSync("schemas/bot.schema.json", JSON.stringify(b, null, 1) + "\n");
}
console.log("plantillas:", fs.readdirSync("templates").join(", "));
