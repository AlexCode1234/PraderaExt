/**
 * EDITORIAL · texto de publicación PROPIO de cada red (2026-11-30, corrida real de Canelo: Instagram salió con el texto largo de LinkedIn, con markdown, flechas y una frase de proceso interno).
 * Lo arma el host con el plan del director (gancho, líneas, pregunta, hashtags) + el bloque «Fuentes:»; sin markdown ni frases de proceso interno en NINGUNA red.
 *  - Instagram / TikTok: gancho de una línea, 2-3 líneas simples, pregunta, hashtags del canal y «Fuentes:» (enlaces en texto plano).
 *  - Threads (≤ 500): lo mismo en corto; «Fuentes:» solo con lo que quepa.
 *  - YouTube Shorts: descripción con las fuentes completas.
 *  - LinkedIn: algo más largo, pero sin markdown que la red no renderiza.
 */
import type { PlanEditorial } from "./editorialGuion";
import { bloqueFuentes } from "./editorialGuion";
import type { FuenteEditorial, FuenteExtra } from "./editorialFuente";

export interface TextosRedes { linkedin: string; instagram: string; tiktok: string; threads: string; youtube: string; /** Título corto para YouTube/redes que lo piden. */ titulo: string }
export const HASHTAGS_CANAL: Record<string, string[]> = {
  "video-diario-tecnologia": ["#TuCanal", "#IA", "#Tecnología"],
  "canelo-arquitectura": ["#TuCanal", "#Arquitectura", "#Software"],
  "bruno-taller": ["#TuCanal", "#Programación", "#Taller"],
  "software-construccion": ["#TuCanalDev", "#Chile", "#Software"],
  "codigo-arcade-un-minuto": ["#CódigoArcade", "#Gamedev", "#Programación"],
};
export const LIMITE_RED = { threads: 500, instagram: 2200, tiktok: 2200, youtube: 5000, linkedin: 3000 } as const;
/** Frases de proceso interno que el público no debe leer («no hay una prueba ejecutada ni mediciones propias en este caso»). */
const PROCESO_INTERNO = /(no hay (una )?prueba|sin prueba|no se (ejecut|midi|hizo)|mediciones? propias?|no hubo (prueba|medici)|notas? de rigor|dossier|el director|la fuente principal es)/i;
/** Quita marcas de markdown, listas numeradas, diagramas con flechas, enlaces en formato markdown y frases de proceso interno. Pura. */
export function textoLimpio(t: string): string {
  const lineas = String(t ?? "").replace(/\r/g, "").split("\n").map(l => l
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, "$1 $2").replace(/[`*~]/g, "").replace(/^\s*#{1,6}\s+/, "").replace(/^\s*(?:\d+[.)]|[-•–])\s+/, "").replace(/[ \t]+/g, " ").trim())
    .filter(l => !/(→|->|=>)/.test(l));
  const sinInterno = lineas.map(l => l.split(/(?<=[.!?])\s+/).filter(f => !PROCESO_INTERNO.test(f)).join(" ").trim());
  return sinInterno.filter((l, i, a) => l || (i > 0 && a[i - 1])).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
const frases = (t: string): string[] => textoLimpio(t).split(/(?<=[.!?])\s+/).map(x => x.trim()).filter(Boolean);
const corta = (s: string, n: number) => { const t = s.trim(); return t.length <= n ? t : t.slice(0, n - 1).replace(/\s+\S*$/, "") + "…"; };

type RedTexto = { gancho?: string; lineas?: string[]; pregunta?: string; hashtags?: string[] };
/** Redacción: «por qué que…» (el modelo a veces duplica) y espacios antes de la puntuación. */
const pulir = (t: string): string => t.replace(/\b(por qué|porque|cómo|cuándo|dónde)\s+que\b/gi, "$1").replace(/\s+([,.;:?!])/g, "$1").replace(/\s{2,}/g, " ").trim();
export function textosPorRed(o: { plan: PlanEditorial; tema: string; plantillaId: string; aporte?: string; fuente: Pick<FuenteEditorial, "medio" | "url">; extras: FuenteExtra[]; /** Dónde ver o copiar el código (solo si la plantilla lo tiene configurado; jamás se inventa un enlace). */ dondeCodigo?: string }): TextosRedes {
  const redes = (o.plan.redes ?? {}) as RedTexto & Partial<Record<"instagram" | "tiktok" | "threads" | "youtube" | "linkedin", RedTexto>>;
  const voz = o.plan.escenas.map(e => e.voz.split(/\s+/).map(w => w.replace(/#\w*/, "").split("|")[0].replace(/_/g, " ")).join(" "));
  const hashtagsDe = (r: RedTexto, n: number) => (r.hashtags?.length ? r.hashtags.map(h => "#" + String(h).replace(/[^\p{L}\p{N}_]/gu, "")).filter(h => h.length > 1) : HASHTAGS_CANAL[o.plantillaId] ?? ["#TuCanal"]).slice(0, n).join(" ");
  const aporte = frases(o.aporte ?? o.plan.aporte ?? ""), ultimaPregunta = [...voz].reverse().flatMap(v => frases(v)).find(f => f.endsWith("?")) ?? "";
  // el contenido de CADA red lo escribe el modelo una vez (`redes.<red>`); sin eso, de `redes` plano o del aporte del plan. El host valida forma y arma fuentes y hashtags.
  const de = (red: "instagram" | "tiktok" | "threads" | "youtube" | "linkedin") => {
    const r: RedTexto = { ...(redes.gancho || redes.lineas || redes.pregunta ? { gancho: redes.gancho, lineas: redes.lineas, pregunta: redes.pregunta, hashtags: redes.hashtags } : {}), ...(redes[red] ?? {}) };
    return { r, gancho: pulir(corta(textoLimpio(r.gancho ?? "") || textoLimpio(o.plan.titulo ?? "") || textoLimpio(o.tema), 110).split("\n")[0]), lineas: (r.lineas?.length ? r.lineas : aporte).map(x => pulir(textoLimpio(x))).filter(Boolean), pregunta: pulir(textoLimpio(r.pregunta ?? "") || ultimaPregunta) };
  };
  const nombres = [o.fuente.medio, ...o.extras.map(x => x.medio)].map(x => (x ?? "").trim()).filter((x, i, a) => x && a.indexOf(x) === i && !/^laboratorio/i.test(x));
  const bloqueUrl = bloqueFuentes(o.fuente, o.extras);
  const sinUrl = nombres.length ? `Fuentes: ${nombres.join(" · ")}. Enlaces en el perfil.` : "";
  const cabe = (partes: string[], max: number): string => { let t = partes.filter(Boolean).join("\n\n"); if (t.length > max) t = corta(t, max); return t; };
  const conLineas = (red: Parameters<typeof de>[0], n: number, max: number, hashN: number, pie: string, hasPregunta = true): string => {
    const d = de(red); for (let k = n; k >= 0; k--) { const t = [d.gancho, d.lineas.slice(0, k).join("\n"), hasPregunta ? d.pregunta : "", hashtagsDe(d.r, hashN), pie].filter(Boolean).join("\n\n"); if (t.length <= max || k === 0) return cabe([d.gancho, d.lineas.slice(0, k).join("\n"), hasPregunta ? d.pregunta : "", hashtagsDe(d.r, hashN), pie], max); }
    return "";
  };
  const dc = textoLimpio(o.dondeCodigo ?? ""), conCodigo = (t: string, max: number) => (dc && (t + "\n\n" + dc).length <= max ? t + "\n\n" + dc : t);
  return {
    titulo: corta(de("youtube").gancho, 95),
    instagram: conCodigo(conLineas("instagram", 2, LIMITE_RED.instagram, 3, sinUrl), LIMITE_RED.instagram),               // sin URL: no se pueden pulsar
    tiktok: conCodigo(conLineas("tiktok", 1, LIMITE_RED.tiktok, 3, sinUrl), LIMITE_RED.tiktok),
    threads: conLineas("threads", 1, LIMITE_RED.threads, 2, ""),                          // una idea y su pregunta; sin bloque de fuentes
    youtube: conCodigo(conLineas("youtube", 3, LIMITE_RED.youtube, 3, bloqueUrl), LIMITE_RED.youtube),                   // descripción con las fuentes y su URL
    linkedin: conCodigo(conLineas("linkedin", 3, LIMITE_RED.linkedin, 3, bloqueUrl), LIMITE_RED.linkedin),
  };
}

/** Marca de contenido generado con IA en el texto de CADA red (las redes la exigen): se agrega al final y, si no cabe, se recorta el cuerpo para que la marca no se pierda. */
export function conEtiquetaIA(t: TextosRedes, etiqueta = "Contenido generado con IA: parte de las imágenes de este video fue creada con inteligencia artificial."): TextosRedes {
  const poner = (texto: string, max: number): string => {
    if (texto.includes(etiqueta)) return texto;
    const cola = "\n\n" + etiqueta, cuerpo = texto.length + cola.length > max ? corta(texto, Math.max(0, max - cola.length)) : texto;
    return cuerpo + cola;
  };
  return { ...t, linkedin: poner(t.linkedin, LIMITE_RED.linkedin), instagram: poner(t.instagram, LIMITE_RED.instagram), tiktok: poner(t.tiktok, LIMITE_RED.tiktok), threads: poner(t.threads, LIMITE_RED.threads), youtube: poner(t.youtube, LIMITE_RED.youtube) };
}
