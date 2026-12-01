/**
 * Fixture REALISTA de Publicaciones a escala (2026-11-29, «si tenemos 200 bots voy a estar bajando eternamente»): 200 bots en 40 praderas y 600 piezas
 * (180 por autorizar, 30 con ajustes del juez, 390 publicadas). Títulos largos, algunas sin miniatura, algunas sin título (sale de la primera línea del texto)
 * y láminas cuyo archivo se llama «0.png» (nunca debe verse como título). Determinista: mismo `ahora` → mismos datos. Lo usan los unitarios y las capturas.
 */
import type { PublicacionVista, RedVideo } from "../../src/publicaciones";
import type { FilaAgenda } from "../../src/cadencia";
import type { EstadoConfianza } from "../../src/confianza";

export interface Fixture200 {
  items: PublicacionVista[];
  praderaDe: Record<string, { id: string; nombre: string }>;
  redesDe: Record<string, RedVideo[]>;
  agenda: FilaAgenda[];
  confianza: EstadoConfianza;
  bots: Array<{ id: string; nombre: string; pradera: string }>;
}
const PRADERAS = ["Costa Norte", "Valle Central", "MiApp Ventas", "TuCanal", "Lunita Ciencia", "Bodega Sur", "Patagonia Viva", "Atacama Digital", "Ruta del Vino", "Isla de Pascua",
  "Mercado Santiago", "Cordillera", "Pymes Biobío", "Turismo Chiloé", "Cafetería Austral", "Gimnasio Ñuñoa", "Ferretería Maipú", "Panadería Talca", "Librería Valpo", "Óptica Temuco",
  "Clínica Dental", "Veterinaria Puente", "Inmobiliaria Sur", "Agro Ñuble", "Moda Providencia", "Viñedos Colchagua", "Surf Pichilemu", "Taller Mecánico", "Academia Música", "Florería Viña",
  "Constructora Andes", "Seguros Rancagua", "Coworking Centro", "Mascotas Felices", "Heladería Frutillar", "Vinos Elqui", "Pesca Coquimbo", "Ciclismo Urbano", "Arte Barrio Italia", "Tecnología Pyme"];
const NOMBRES = ["Homura", "Canelo", "Bruno", "lunita", "Lia", "Nieve", "Alba", "Bruma", "Cielo", "Duna", "Eco", "Faro", "Gema", "Hoja", "Isla", "Jade", "Kiwi", "Lago", "Mar", "Nube"];
const TEMAS = ["Cómo elegir el primer computador para tu pyme sin gastar de más y sin quedar corto en dos años",
  "Tres errores que cometen los almacenes de barrio al fijar precios en temporada alta (y cómo evitarlos)",
  "¿Qué es un token y por qué tu asistente de IA cobra por cada palabra que lee y escribe?",
  "Guía rápida: boleta electrónica del SII en 5 pasos para emprendedores que recién parten",
  "El día que el líder del equipo no responde: protocolo simple para que el negocio siga funcionando",
  "Recetas de temporada con productos de la feria: tres ideas para el menú del fin de semana largo",
  "Ruta de 4 días por la Carretera Austral: dónde cargar combustible, dormir y comer sin reservas",
  "Por qué tu Instagram no crece: frecuencia, ganchos de los primeros 2 segundos y el horario real de tu público",
  "Mantención del auto antes del invierno: frenos, neumáticos y la batería que siempre falla en junio",
  "Cinco preguntas que tu cliente se hace antes de comprar por WhatsApp y cómo responderlas antes de que pregunte"];
const REDES: RedVideo[] = ["linkedin", "instagram", "tiktok", "youtube", "threads", "facebook"];
const NOMBRE_RED: Record<RedVideo, string> = { linkedin: "LinkedIn", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", threads: "Threads", facebook: "Facebook" };
/** Generador pseudoaleatorio determinista (mulberry32). */
function azar(seed: number) { return () => { seed |= 0; seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const COLORES = [["#ff8a3d", "#7a5cff"], ["#0a66c2", "#00c2a8"], ["#d62976", "#feda75"], ["#2b2440", "#8fcdf7"], ["#1877f2", "#ffe6ee"], ["#3a7d44", "#f4d35e"]];
/** Miniatura liviana (SVG en data URI): una lámina con su número, como las de lunita. */
const lamina = (n: number, i: number) => { const [a, b] = COLORES[i % COLORES.length]; return `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="400" height="500" fill="url(#g)"/><circle cx="320" cy="90" r="60" fill="#fff" opacity=".25"/><rect x="40" y="300" width="320" height="26" rx="8" fill="#fff" opacity=".85"/><rect x="40" y="342" width="220" height="20" rx="8" fill="#fff" opacity=".6"/><text x="40" y="250" font-family="sans-serif" font-size="96" font-weight="800" fill="#fff">${n}</text></svg>`)}`; };

export function fixture200(ahora = Date.parse("2026-11-29T15:00:00Z")): Fixture200 {
  const r = azar(1129), hace = (h: number) => new Date(ahora - h * 3_600_000).toISOString();
  const bots = Array.from({ length: 200 }, (_, i) => ({ id: `bot${String(i + 1).padStart(3, "0")}`, nombre: i < NOMBRES.length ? NOMBRES[i] : `${NOMBRES[i % NOMBRES.length]} ${Math.floor(i / NOMBRES.length) + 1}`, pradera: `pr${String(i % 40 + 1).padStart(2, "0")}` }));
  const praderaDe = Object.fromEntries(bots.map(b => [b.id, { id: b.pradera, nombre: PRADERAS[Number(b.pradera.slice(2)) - 1] }]));
  const redesDe = Object.fromEntries(bots.map((b, i) => [b.id, REDES.filter((_, k) => (i + k) % 3 !== 0 || k === 1)]));
  // reparto sesgado de lo pendiente: pocos bots con mucho (Homura 14, Canelo 9…), muchos con 1 o 2
  const pesoPendiente = (i: number) => i === 0 ? 14 : i === 1 ? 9 : i === 2 ? 7 : i < 10 ? 4 : i < 40 ? 2 : i < 90 ? 1 : 0;
  const pendientesPorBot: string[] = [];
  bots.forEach((b, i) => { for (let k = 0; k < pesoPendiente(i); k++) pendientesPorBot.push(b.id); });
  while (pendientesPorBot.length > 180) pendientesPorBot.pop();
  while (pendientesPorBot.length < 180) pendientesPorBot.push(bots[90 + pendientesPorBot.length % 100].id);
  const items: PublicacionVista[] = [];
  let n = 0;
  const base = (botId: string, runId: string, o: Partial<PublicacionVista>): PublicacionVista => {
    const b = bots.find(x => x.id === botId)!;
    return { id: `p${++n}`, botId, bot: b.nombre, runId, stepId: `principal/${n}`, tarjeta: "Publicar", red: "Instagram", destino: `Cuenta de ${b.nombre}`, texto: "", at: hace(1), estado: "pendiente", medios: [], ...o };
  };
  const tituloDe = (i: number) => `${TEMAS[i % TEMAS.length]}${i % 4 === 0 ? ` — parte ${1 + i % 5}` : ""}`;
  const medio = (i: number, tipo: "imagen" | "video" | "texto") => tipo === "imagen" ? [{ campo: "image", archivo: `C:/pradera/salidas/${i}/0.png`, nombre: "0.png", tipo: "imagen" as const, hash: `${i}`.padStart(64, "a"), src: lamina(i % 9 + 1, i) }]
    : tipo === "video" ? [{ campo: "video", archivo: `C:/pradera/salidas/${i}/final.mp4`, nombre: "final.mp4", tipo: "video" as const, hash: `${i}`.padStart(64, "b") }] : [];
  // 180 por autorizar: 120 de la bandeja (video o lámina, uno a tres canales) y 60 láminas que esperan su cupo de LinkedIn
  pendientesPorBot.forEach((botId, i) => {
    const runId = `run-pend-${i}`, edad = 0.2 + r() * 70, tipo = i % 5 === 0 ? "texto" : i % 3 === 0 ? "video" : "imagen";
    const conTitulo = i % 7 !== 3;                                   // algunas sin título: la fila usa la primera línea del texto
    const texto = `${tituloDe(i)}\n\nEn este post te contamos lo esencial en 60 segundos. Guarda la publicación para cuando la necesites.\n#pyme #chile #emprendimiento`;
    if (i < 120) {
      // un post de solo texto no tiene archivo que lo una entre canales: va a un canal
      const redes = [REDES[1 + i % 3], ...(i % 2 && tipo !== "texto" ? [REDES[(i + 2) % 6]] : [])].filter((x, k, a) => a.indexOf(x) === k);
      for (const red of redes) items.push(base(botId, runId, { red: NOMBRE_RED[red], redElegida: red, texto, ...(conTitulo ? { titulo: tituloDe(i) } : {}), at: hace(edad), estado: "pendiente", retomable: true, medios: medio(i, tipo as "imagen") }));
    } else {
      items.push(base(botId, runId, { id: `cupo:c${i}`, red: "LinkedIn", redElegida: "linkedin", destino: "Cola de cupos de LinkedIn", texto, ...(conTitulo ? { titulo: tituloDe(i) } : {}), at: hace(edad), estado: "pendiente", medios: medio(i, "imagen"),
        cupo: { id: `c${i}`, red: "linkedin", estado: "por-aprobar", hora: i % 2 ? "08:30" : "20:30", hasta: i % 2 ? "10:00" : "22:00", manana: i % 3 === 0 } }));
    }
  });
  // 30 con ajustes del juez (vuelta 1-3 de 4; algunas sin revisión visual)
  for (let i = 0; i < 30; i++) {
    const botId = bots[(i * 7) % 60].id, runId = `run-aj-${i}`;
    const fallas = [`Escena ${1 + i % 6} (visual): el subtítulo tapa la cara del personaje. Corrección pedida: subir el subtítulo.`, `General (ritmo): el final se corta antes del logo. Corrección pedida: alargar 1 s.`];
    items.push(base(botId, runId, { red: "Producción", destino: "Montaje", titulo: `Video: ${tituloDe(i + 3)}`, texto: "Montaje en revisión", at: hace(1 + r() * 30), estado: "ajustes", motivo: i % 6 === 0 ? `Sin revisión visual. ${fallas.join(" ")}` : fallas.join(" "), medios: medio(1000 + i, "video"),
      ciclo: { usadas: 1 + i % 3, max: 4, estado: "corrigiendo", siguiente: 2 + i % 3, enCola: false, corriendo: i % 10 === 0, fallas } }));
  }
  // 390 publicadas en los últimos 10 días, con su enlace por canal y quién las soltó
  for (let i = 0; i < 390; i++) {
    const botId = bots[i % 200].id, runId = `run-pub-${i}`, t = 0.5 + r() * 240, origen = i % 5 === 0 ? "auto" : i % 3 === 0 ? "bot" : "persona";
    const redes = REDES.filter((_, k) => (i + k) % 4 === 0 || k === i % 6).slice(0, 3);
    for (const red of redes) items.push(base(botId, runId, { red: NOMBRE_RED[red], redElegida: red, titulo: tituloDe(i + 5), texto: tituloDe(i + 5), at: hace(t + 0.3), publicadaEn: hace(t), estado: "publicada", origen,
      resultado: JSON.stringify({ urlVideo: `https://example.test/${red}/${i}` }), medios: medio(2000 + i, i % 4 === 0 ? "video" : "imagen") }));
  }
  // agenda de hoy: dos cupos por bot de las 12 primeras praderas (huecos, enviados, esperando tu aprobación)
  const agenda: FilaAgenda[] = [];
  bots.slice(0, 36).forEach((b, i) => {
    for (const hora of ["08:30", "20:30"]) {
      const estado: FilaAgenda["estado"] = hora === "08:30" ? (i % 12 === 5 ? "hueco" : "enviado") : i % 4 === 0 ? "esperando-aprobacion" : i % 9 === 2 ? "fallido" : "pendiente";
      agenda.push({ clave: `${b.id}:${hora}`, botId: b.id, bot: b.nombre, red: "linkedin", hora, estado, texto: estado === "hueco" ? "Hueco: sin pieza aprobada para este cupo." : estado === "enviado" ? "Salió a su hora." : estado === "fallido" ? "LinkedIn respondió 429: demasiadas solicitudes." : estado === "esperando-aprobacion" ? "La pieza espera tu aprobación." : "Pieza aprobada, sale a su hora.", ...(estado === "enviado" ? { enlace: `https://example.test/linkedin/agenda-${i}` } : {}), ...(estado === "esperando-aprobacion" && i < 60 ? { piezaId: `c${120 + i}` } : {}), titulo: tituloDe(i) });
    }
  });
  // confianza: Homura con 3 seguidas (ofrece automático), Canelo en automático en LinkedIn, varios en automático
  const confianza: EstadoConfianza = { bots: {}, auditoria: [] };
  confianza.bots[bots[0].id] = { canales: { instagram: { seguidas: 3 }, tiktok: { seguidas: 3 }, linkedin: { seguidas: 1 } }, auto: {} };
  confianza.bots[bots[1].id] = { canales: { linkedin: { seguidas: 5 } }, auto: { linkedin: { desde: hace(72), por: "el autor", racha: 4 } } };
  for (const k of [12, 25, 33, 47, 58, 77, 101]) confianza.bots[bots[k].id] = { canales: { instagram: { seguidas: 4 } }, auto: { instagram: { desde: hace(100 + k), por: "el autor", racha: 3 } } };
  return { items, praderaDe, redesDe, agenda, confianza, bots };
}
