// 0.24.1 · Tipo, etiqueta, grupo y descripción en lenguaje llano de las ENTRADAS de cada plantilla de fábrica (templates/*.flow.json).
// Uso: node scripts/meta-entradas.mjs     (idempotente: se puede correr las veces que haga falta; solo toca `vars`, nunca las tarjetas).
// Las plantillas de fábrica se editan a mano en templates/; este archivo es la fuente de lo que el panel del bot dibuja (listas de conexiones, voces, carpetas…).
// El esquema de lo permitido está en src/runner/entradas.ts (problemaDeTipo) y en schemas/flow.schema.json.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SI_NO = { tipo: "si-no" };
const ASPECTOS = [{ valor: "9:16", etiqueta: "Vertical 9:16 (reels, shorts)" }, { valor: "1:1", etiqueta: "Cuadrado 1:1" }, { valor: "4:5", etiqueta: "Retrato 4:5" }, { valor: "16:9", etiqueta: "Horizontal 16:9" }];
const VARIANTES = [{ valor: "6", etiqueta: "6 segundos" }, { valor: "15", etiqueta: "15 segundos" }, { valor: "30", etiqueta: "30 segundos" }];
const VOZ = { tipo: "conexion", clase: "voz", etiqueta: "Voz de la narración", grupo: "Voz y música", vacio: "La voz del equipo", description: "Quién narra: elige tu conexión de voz (por ejemplo ElevenLabs). Si no eliges ninguna, narra la voz del equipo, gratis y sin internet." };
const VOZ_ID = { tipo: "voz", de: "VOZ", etiqueta: "Qué voz usa", grupo: "Voz y música", vacio: "La de la conexión", description: "Qué voz usa: una de las voces de la conexión elegida arriba. Si no eliges ninguna, usa la voz que esa conexión trae por defecto." };
const ELEVEN_MUSICA = { tipo: "conexion", clase: "musica", mismaQue: "VOZ", etiqueta: "Música de fondo", grupo: "Voz y música", vacio: "Música generada por Pradera", description: "Música de fondo: tu conexión ElevenLabs para componerla, o déjalo vacío y Pradera la genera." };
const TONO = (d) => ({ etiqueta: "Tono", description: d });

/** id de plantilla → entrada → lo que se le agrega (o cambia). */
export const META = {
  "conocimiento-carpeta": { CARPETA: { tipo: "carpeta", etiqueta: "Carpeta de documentos" }, BASE: { etiqueta: "Nombre de la base de conocimiento", grupo: "Avanzado" } },
  "conocimiento-preguntar": { PREGUNTA: { tipo: "texto-largo", etiqueta: "Tu pregunta" }, BASE: { etiqueta: "Base de conocimiento", grupo: "Avanzado" } },
  "correo-responder": {
    EMAIL_HOST: { etiqueta: "Servidor de correo (IMAP)", grupo: "Avanzado" }, EMAIL_USER: { etiqueta: "Tu correo" },
    EMAIL_PASS: { etiqueta: "Contraseña de aplicación", description: "Una contraseña de aplicación de tu correo (no la normal): se guarda cifrada en el IDE" }, FIRMA: { etiqueta: "Firma" },
  },
  "facturas-entrantes": { ENTRADA: { tipo: "carpeta", etiqueta: "Carpeta que se vigila" }, PROCESADOS: { tipo: "carpeta", etiqueta: "Carpeta de procesados" }, EXCEL: { tipo: "archivo", etiqueta: "Planilla Excel" } },
  "facturas-resumen": { CARPETA: { tipo: "carpeta", etiqueta: "Carpeta de facturas" }, SALIDA: { tipo: "carpeta", etiqueta: "Carpeta de informes" } },
  "historia-con-personajes": {
    PREMISA: { tipo: "texto-largo", etiqueta: "De qué trata la historia", grupo: "Fuentes" }, ELENCO: { tipo: "texto-largo", etiqueta: "Personajes", grupo: "Fuentes", description: "Los personajes, separados por punto y coma (opcional; originales, nunca de marcas ni de terceros)" },
    TONO: { etiqueta: "Tono", grupo: "Fuentes" }, DURACION: { tipo: "numero", etiqueta: "Duración (segundos)", grupo: "Fuentes", description: "Cuánto dura la historia, aproximadamente, en segundos" },
    VOZ, VOZ_ID, ELEVEN: ELEVEN_MUSICA,
  },
  "imagen-local-video": {
    DESCRIPCION: { tipo: "texto-largo", etiqueta: "Qué se ve de fondo", description: "Qué quieres ver de fondo (en inglés suele salir mejor; sin texto escrito dentro de la imagen)" },
    TEXTO: { etiqueta: "Frase grande" }, SUB: { etiqueta: "Línea chica" }, CIERRE: { etiqueta: "Frase de cierre" }, ACCION: { etiqueta: "Botón final" },
    SEMILLA: { tipo: "numero", etiqueta: "Semilla", grupo: "Avanzado", description: "Un número para repetir la misma imagen; vacío = una distinta cada vez" },
  },
  "meta-bandeja": {
    PAGINA: { tipo: "pagina-meta", etiqueta: "Página de Facebook" }, BORRADORES: { ...SI_NO, etiqueta: "Redactar respuestas sugeridas" }, TONO: { etiqueta: "Tono de las respuestas" },
    NEGOCIO: { tipo: "texto-largo", etiqueta: "Tu negocio" }, HORAS: { etiqueta: "Cuánto mirar hacia atrás", grupo: "Avanzado" },
  },
  "meta-publicar-video": {
    VIDEO: { tipo: "archivo", etiqueta: "Video (MP4)" }, TEXTO: { tipo: "texto-largo", etiqueta: "Texto del Reel" }, PAGINA: { tipo: "pagina-meta", etiqueta: "Página de Facebook" },
    APROBAR: { ...SI_NO, etiqueta: "Pedir aprobación antes de publicar", grupo: "Publicación" }, GENERADO_IA: { ...SI_NO, etiqueta: "Etiquetar como hecho con IA", grupo: "Publicación" },
  },
  "meta-responder": { PAGINA: { tipo: "pagina-meta", etiqueta: "Página de Facebook" }, AUTOMATICO: { ...SI_NO, etiqueta: "Responder solo las consultas simples" } },
  "noticia-ia-dirigida": {
    FUENTES: { tipo: "texto-largo", etiqueta: "Canales RSS", grupo: "Fuentes", description: "De dónde toma las noticias: canales RSS de IA, uno por línea o separados por coma" }, TONO: { etiqueta: "Tono", grupo: "Fuentes", description: "Cómo quieres que suene la publicación" },
    VOZ, VOZ_ID, PRESENTADOR: { tipo: "archivo", etiqueta: "Imagen del presentador", grupo: "Avanzado", description: "Opcional: la imagen de un presentador que aparece animado por el audio en las escenas narradas. Vacío = sin presentador" },
    PUBLICAR: { tipo: "opcion", opciones: [{ valor: "api", etiqueta: "Por la API de LinkedIn (sube el video)" }, { valor: "navegador", etiqueta: "Abrir el compositor de LinkedIn (tú pulsas Publicar)" }, { valor: "imagen", etiqueta: "Texto + imagen por la API" }], etiqueta: "Cómo publicar", grupo: "Publicación" },
    PERFIL: { tipo: "carpeta", etiqueta: "Perfil de navegador de LinkedIn", grupo: "Publicación", description: "Carpeta del perfil donde ya iniciaste sesión en LinkedIn (solo si publicas con el navegador)" },
  },
  "noticia-ia-video-linkedin": {
    FUENTES: { tipo: "texto-largo", etiqueta: "Canales RSS", grupo: "Fuentes", description: "De dónde toma las noticias: canales RSS de IA, uno por línea o separados por coma" }, TONO: { etiqueta: "Tono", grupo: "Fuentes", description: "Cómo quieres que suene la publicación" },
    VOZ,
    PUBLICAR: { tipo: "opcion", opciones: [{ valor: "api", etiqueta: "Por la API de LinkedIn (sube el video)" }, { valor: "navegador", etiqueta: "Abrir el compositor de LinkedIn (tú pulsas Publicar)" }, { valor: "imagen", etiqueta: "Texto + imagen por la API" }], etiqueta: "Cómo publicar", grupo: "Publicación" },
    PERFIL: { tipo: "carpeta", etiqueta: "Perfil de navegador de LinkedIn", grupo: "Publicación", description: "Carpeta del perfil donde ya iniciaste sesión en LinkedIn (solo si publicas con el navegador)" },
  },
  "noticias-ia-linkedin": { FUENTES: { tipo: "texto-largo", etiqueta: "Sitios o canales RSS", grupo: "Fuentes" }, TONO: { etiqueta: "Tono" } },
  "panel-revisar-pendientes": {
    URL: { tipo: "url", etiqueta: "Panel a revisar" }, PERFIL: { tipo: "perfil-navegador", etiqueta: "Perfil del navegador", vacio: "Ninguno" },
    PATRON_RED: { etiqueta: "Dirección del JSON del panel", grupo: "Avanzado" }, RUTA_LISTA: { etiqueta: "Campo con la lista", grupo: "Avanzado" }, CAMPO_ESTADO: { etiqueta: "Campo del estado", grupo: "Avanzado" },
    ESTADOS: { etiqueta: "Estados pendientes", grupo: "Avanzado" }, SELECTOR: { etiqueta: "Selector de cada pendiente", grupo: "Avanzado" },
  },
  "precios-anomalos": { URL: { tipo: "url", etiqueta: "Página de productos" }, UMBRAL: { tipo: "numero", etiqueta: "Precio mínimo normal" } },
  "promo-redes": {
    TEMA: { tipo: "texto-largo", etiqueta: "De qué trata la promoción" }, IMAGEN: { tipo: "archivo", etiqueta: "Imagen tuya", grupo: "Fuentes" }, CAPTURA: { tipo: "archivo", etiqueta: "Captura de pantalla tuya", grupo: "Fuentes" },
    TEXTO_FIJO: { tipo: "texto-largo", etiqueta: "Texto fijo de la publicación", grupo: "Fuentes" }, TONO: { etiqueta: "Tono", grupo: "Fuentes" },
    CONEXION_ELEVEN: { tipo: "conexion", clase: "eleven", etiqueta: "Conexión ElevenLabs (voz y música)", grupo: "Voz y música", vacio: "La primera de ElevenLabs", description: "Tu conexión ElevenLabs para la voz y la música; si no eliges ninguna, usa la primera que tengas" },
    PERFIL: { tipo: "carpeta", etiqueta: "Perfil de navegador", grupo: "Publicación" },
    URL_FACEBOOK: { tipo: "url", etiqueta: "Dirección de Facebook", grupo: "Avanzado" }, URL_INSTAGRAM: { tipo: "url", etiqueta: "Dirección de Instagram", grupo: "Avanzado" },
  },
  "rss-a-aviso": { RSS: { tipo: "url", etiqueta: "Canal RSS" }, PALABRA_URGENTE: { etiqueta: "Palabra urgente" }, PALABRA_INTERES: { etiqueta: "Palabra de interés" } },
  "sheets-registro": { PLANILLA: { etiqueta: "Planilla de Google" }, PESTANA: { etiqueta: "Pestaña" } },
  "sonido-para-video": {
    TEMA: { etiqueta: "Música que buscas", description: "Qué música buscas, en inglés rinde más (por ejemplo: upbeat corporate, calm piano, lofi)" },
    EFECTO: { etiqueta: "Efecto de sonido que buscas", description: "Qué efecto de sonido buscas, en inglés (por ejemplo: whoosh, pop, ding)" },
  },
  "telegram-avisos": { RSS: { tipo: "url", etiqueta: "Canal RSS" }, TELEGRAM_CHAT: { etiqueta: "Chat de Telegram" } },
  "video-anuncio-beneficios": { VARIANTE: { tipo: "opcion", opciones: VARIANTES, etiqueta: "Duración del anuncio" }, DONDE: { etiqueta: "Dónde encontrarte" }, ACCION: { etiqueta: "Botón final" } },
  "video-anuncio-lanzamiento": { VARIANTE: { tipo: "opcion", opciones: VARIANTES, etiqueta: "Duración del anuncio" }, DONDE: { etiqueta: "Dónde encontrarte" }, ACCION: { etiqueta: "Botón final" } },
  "video-anuncio-oferta": {
    VARIANTE: { tipo: "opcion", opciones: VARIANTES, etiqueta: "Duración del anuncio", description: "Cuánto dura el anuncio: 6, 15 o 30 segundos" }, ASPECTO: { tipo: "opcion", opciones: ASPECTOS, etiqueta: "Formato del video", description: "La forma del video según dónde lo vas a publicar" },
    PRECIO_ANTES: { tipo: "numero", etiqueta: "Precio anterior" }, PRECIO_AHORA: { tipo: "numero", etiqueta: "Precio de la oferta" }, DONDE: { etiqueta: "Dónde encontrarte" }, ACCION: { etiqueta: "Botón final" },
  },
  "video-anuncio-testimonio": { VARIANTE: { tipo: "opcion", opciones: VARIANTES, etiqueta: "Duración del anuncio" }, DONDE: { etiqueta: "Dónde encontrarte" }, ACCION: { etiqueta: "Botón final" }, CITA: { tipo: "texto-largo", etiqueta: "Lo que dijo tu cliente" } },
  "video-desde-una-idea": {
    IDEA: { tipo: "texto-largo", etiqueta: "La idea del video", grupo: "Fuentes" },
    OBJETIVO: { tipo: "opcion", opciones: [{ valor: "informar", etiqueta: "Informar" }, { valor: "vender", etiqueta: "Vender" }, { valor: "explicar", etiqueta: "Explicar" }], etiqueta: "Para qué es el video", grupo: "Fuentes", description: "Cambia el ritmo y la estructura del video" },
    DURACION: { tipo: "numero", etiqueta: "Duración (segundos)", grupo: "Fuentes", description: "Cuánto dura el video, aproximadamente, en segundos" }, ASPECTO: { tipo: "opcion", opciones: ASPECTOS, etiqueta: "Formato del video", grupo: "Fuentes", description: "La forma del video según dónde lo vas a publicar" },
    TONO: { etiqueta: "Tono", grupo: "Fuentes" }, VOZ, VOZ_ID,
  },
  "video-diario-tecnologia": {
    FUENTES: { tipo: "texto-largo", etiqueta: "Canales RSS", grupo: "Fuentes", description: "De dónde toma las noticias: canales RSS de tecnología e IA, uno por línea o separados por coma (ya vienen varios que responden y traen noticias del día)" },
    TONO: { etiqueta: "Tono", grupo: "Fuentes", description: "Cómo quieres que suene el video y la publicación" },
    DURACION: { tipo: "numero", etiqueta: "Duración (segundos)", grupo: "Fuentes", description: "Cuánto dura el video, aproximadamente, en segundos (de 30 a 45)" },
    ASPECTO: { tipo: "opcion", opciones: ASPECTOS, etiqueta: "Formato del video", grupo: "Fuentes", description: "La forma del video según dónde lo vas a publicar" },
    VOZ, VOZ_ID,
    VOCES: { etiqueta: "Voces de los personajes", grupo: "Avanzado", description: "Solo para los días de historia con personajes: los ids de voces de ElevenLabs, separados por coma, una por personaje. Vacío = la misma voz con una velocidad distinta por personaje" },
    ELEVEN: ELEVEN_MUSICA,
    EFECTOS: { ...SI_NO, etiqueta: "Efectos de sonido", grupo: "Voz y música", description: "«Sí»: busca un efecto de sonido libre (Openverse, licencia comercial) y lo suena en cada cambio de escena, guardando su crédito. «No»: sin efectos de archivo" },
    PRESENTADOR: { tipo: "archivo", etiqueta: "Imagen del presentador", grupo: "Avanzado", description: "Opcional: la imagen de un presentador. Solo los días de «explicación» la usan; vacío = sin presentador" },
    APROBAR: { ...SI_NO, etiqueta: "Pedir aprobación antes de publicar", grupo: "Publicación", description: "«Sí»: antes de publicar te pide aprobación (y si nadie responde, no publica). «No»: publica directo" },
    PUBLICAR: { tipo: "opcion", opciones: [{ valor: "api", etiqueta: "Por la API de LinkedIn (sube el video)" }, { valor: "navegador", etiqueta: "Abrir el compositor de LinkedIn (tú pulsas Publicar)" }, { valor: "ninguno", etiqueta: "Solo armar el video, el plan y la hoja" }], etiqueta: "Cómo publicar", grupo: "Publicación" },
    PERFIL: { tipo: "carpeta", etiqueta: "Perfil de navegador de LinkedIn", grupo: "Publicación", description: "Carpeta del perfil donde ya iniciaste sesión en LinkedIn (solo si publicas con el navegador)" },
    FECHA: { etiqueta: "Fecha de prueba", grupo: "Avanzado", description: "Solo para pruebas: una fecha AAAA-MM-DD con la que se calcula el plan de rotación. Vacío = hoy" },
  },
  "video-grafico-excel": { ESTILO: { etiqueta: "Estilo del video" }, ACCION: { etiqueta: "Botón final" } },
  "video-narrado": {
    TEMA: { tipo: "texto-largo", etiqueta: "De qué trata el video" }, TONO: { etiqueta: "Tono" },
    ANIMO: { tipo: "opcion", opciones: [{ valor: "tranquilo", etiqueta: "Tranquilo" }, { valor: "alegre", etiqueta: "Alegre" }, { valor: "tenso", etiqueta: "Tenso" }, { valor: "epico", etiqueta: "Épico" }], etiqueta: "Ánimo de la música", description: "Cómo suena la música de fondo" },
  },
  "video-noticia-titular": { NOTICIA: { tipo: "texto-largo", etiqueta: "La noticia" }, FUENTE: { etiqueta: "Quién la publicó" } },
  "video-noticia": { TEMA: { tipo: "texto-largo", etiqueta: "De qué trata el video" }, TONO: { etiqueta: "Tono" } },
  "video-terminal": { TEMA: { tipo: "texto-largo", etiqueta: "Qué hace el bot" } },
  "vigia-web": { URL: { tipo: "url", etiqueta: "Página a vigilar" }, QUE: { etiqueta: "Qué te interesa" } },
  "webhook-a-tabla": { TABLA: { etiqueta: "Tabla donde se guarda", grupo: "Avanzado" } },
  "webhook-iva": { TABLA: { etiqueta: "Tabla de boletas", grupo: "Avanzado" } },
};

/** Aplica la tabla a una plantilla (objeto). Devuelve true si cambió algo. Solo agrega o reemplaza los campos de la tabla en entradas que ya existen. */
export function aplicarMeta(t) {
  const m = META[t.id]; if (!m || !t.vars) return false;
  let cambio = false;
  for (const [k, meta] of Object.entries(m)) {
    if (!t.vars[k]) throw new Error(`${t.id}: la tabla habla de la entrada ${k} y la plantilla no la tiene`);
    const nuevo = { ...t.vars[k], ...meta };
    if (JSON.stringify(nuevo) !== JSON.stringify(t.vars[k])) { t.vars[k] = nuevo; cambio = true; }
  }
  return cambio;
}

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const real = f => { try { return fs.realpathSync(f).toLowerCase(); } catch { return path.resolve(f).toLowerCase(); } };
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  const dir = path.join(raiz, "templates"); let n = 0;
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith(".flow.json"))) {
    const p = path.join(dir, f), t = JSON.parse(fs.readFileSync(p, "utf8"));
    if (aplicarMeta(t)) { fs.writeFileSync(p, JSON.stringify(t, null, 2) + "\n"); n++; console.log("tipada:", f); }
  }
  const sin = Object.keys(META).filter(id => !fs.existsSync(path.join(dir, id + ".flow.json")));
  if (sin.length) { console.error("la tabla nombra plantillas que no existen:", sin.join(", ")); process.exit(1); }
  console.log(n ? `${n} plantilla(s) actualizada(s)` : "sin cambios");
}
