import { z } from "zod";
import type { Director } from "./produccion/biblia";

/**
 * VEREDICTO ÚNICO de los jueces (crítico ciego del animatic y juez del montaje final), 2026-11-27. Un juez que rechaza dice DÓNDE falló (escena, instante,
 * campo), QUÉ falló y CÓMO corregirlo; el motor decide a QUIÉN va (`enrutar`, estructural), le arma la nota concreta con su trabajo previo
 * (`textoParaResponsable`) y al volver el juez dice, falla por falla, si quedó resuelta (`verificar`). Lo que sigue abierto se muestra a una persona
 * (`redactarAbiertas`). Este archivo no importa nada pesado: lo usan también el juez del montaje (que corre suelto en su unitario) y el animador.
 */
/**
 * REGLA DE NEGOCIO (el autor, 2026-11-28): mientras el juez deje observaciones, la pieza vuelve a corregirse sola COMO MÁXIMO 4 veces; agotadas, se le muestra a la
 * persona para que decida (aceptar y publicar igual, rechazar o editar). Son 4 correcciones del JUEZ DEL MONTAJE por pieza (automáticas + manuales: «Devolver al juez» /
 * «Enviar ajustes del juez» de la ficha): UN solo tope por pieza (src/runner/cicloJuez.ts lo cuenta y lo persiste). ANTES, el crítico del animatic tiene hasta 2 vueltas
 * propias (MAX_VUELTAS_CRITICO_ANIMATIC, episodio.ts); lo que deje abierto entra como falla previa obligatoria al primer juicio del montaje y cuenta en estas 4.
 * Ninguna plantilla trae hoy un campo propio para cambiarlo.
 */
export const MAX_CORRECCIONES_JUEZ = 4;
/** Motivo que ve la persona cuando la pieza ya gastó todas sus correcciones. */
export const motivoCorreccionesAgotadas = (max: number = MAX_CORRECCIONES_JUEZ): string => `Se agotaron las ${max} correcciones`;
export const CAMPOS_FALLA = ["visual", "voz", "subtitulo", "audio", "guion", "composicion"] as const;
export type CampoFalla = (typeof CAMPOS_FALLA)[number];
/** Quién corrige: el animador (dibuja la escena) o uno de los cinco directores de la cadena (corrige su sección de la biblia). */
export const RESPONSABLES = ["animador", "historia", "escenas", "arte", "camara", "sonido"] as const;
export type Responsable = (typeof RESPONSABLES)[number];
export const esResponsable = (r: unknown): r is Responsable => typeof r === "string" && (RESPONSABLES as readonly string[]).includes(r);
export const esDirector = (r: unknown): r is Director => typeof r === "string" && r !== "animador" && (RESPONSABLES as readonly string[]).includes(r);

export interface Falla {
  id: string;
  donde: { escena?: number; t?: number; campo: CampoFalla };
  que: string;
  como_corregir: string;
  responsable: Responsable;
}
export interface Veredicto { estado: "apto" | "corregir"; fallas: Falla[] }
/** Qué dijo el juez de cada falla previa cuando volvió a mirar. */
export interface Confirmacion { id: string; resuelta: boolean; motivo?: string }

/** Quién PUEDE corregir cada campo (el primero es el predeterminado). ÚNICO mapa campo→responsable: `ROL_DE_FALLA` de director.ts se DERIVA de aquí (por `enrutar`), no lo repite. Lo que se ve es del animador/arte, la voz y el guion de las escenas, lo que suena del sonido. */
export const COMPATIBLES: Record<CampoFalla, readonly Responsable[]> = {
  visual: ["animador", "arte", "camara", "escenas"],
  composicion: ["animador", "arte", "camara"],
  voz: ["escenas", "sonido", "historia"],
  subtitulo: ["escenas", "arte"],
  audio: ["sonido"],
  guion: ["escenas", "historia"],
};
const NOMBRE_CAMPO: Record<CampoFalla, string> = { visual: "visual", voz: "voz", subtitulo: "subtítulo", audio: "audio", guion: "guion", composicion: "composición" };
const palabras = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/** Responsable de una falla: el que declara el juez si puede corregir ese campo; si no, el predeterminado del campo (con un guion sin escena, la historia). */
export function enrutar(f: Pick<Falla, "donde"> & { responsable?: unknown }): Responsable {
  const ok = COMPATIBLES[f.donde.campo];
  if (esResponsable(f.responsable) && ok.includes(f.responsable)) return f.responsable;
  if (f.donde.campo === "guion" && f.donde.escena === undefined) return "historia";
  return ok[0];
}

const zFalla = z.object({
  id: z.string().trim().min(1).optional(),
  donde: z.object({ escena: z.number().int().min(1).optional(), t: z.number().min(0).optional(), campo: z.enum(CAMPOS_FALLA) }),
  que: z.string().refine(s => palabras(s) >= 3, "«que» debe decir qué falló (3 palabras o más)"),
  como_corregir: z.string().refine(s => palabras(s) >= 3, "«como_corregir» debe decir cómo corregirlo (3 palabras o más)"),
  /** Cualquier texto: un responsable inventado («root») no invalida el veredicto; `enrutar` lo descarta y asigna el del campo. */
  responsable: z.unknown().optional(),
});

/** Valida las fallas de un juez (ya parseadas). Asigna ids faltantes, exige ids únicos y, con `exigirEscena`, que cada falla diga en qué escena. */
export function validarFallas(raw: unknown, o: { escenas?: number; exigirEscena?: boolean } = {}): { ok: boolean; errores: string[]; fallas: Falla[] } {
  if (!Array.isArray(raw)) return { ok: false, errores: ["«fallas» debe ser una lista de {id, donde:{escena, campo}, que, como_corregir}."], fallas: [] };
  const errores: string[] = [], fallas: Falla[] = [], vistos = new Set<string>();
  raw.slice(0, 32).forEach((x, i) => {
    const p = zFalla.safeParse(x);
    if (!p.success) { errores.push(`fallas[${i}]: ${p.error.issues.map(e => `${e.path.join(".") || "falla"} ${e.message}`).join("; ")}`); return; }
    const v = p.data, id = v.id ?? `f${i + 1}`;
    if (vistos.has(id)) { errores.push(`fallas[${i}]: el id «${id}» está repetido.`); return; }
    if (o.exigirEscena && v.donde.escena === undefined) { errores.push(`fallas[${i}]: falta «donde.escena» (en qué escena falló).`); return; }
    if (v.donde.escena !== undefined && o.escenas !== undefined && v.donde.escena > o.escenas) { errores.push(`fallas[${i}]: la escena ${v.donde.escena} no existe (hay ${o.escenas}).`); return; }
    vistos.add(id);
    const donde = { campo: v.donde.campo, ...(v.donde.escena !== undefined ? { escena: v.donde.escena } : {}), ...(v.donde.t !== undefined ? { t: v.donde.t } : {}) };
    fallas.push({ id, donde, que: v.que.trim(), como_corregir: v.como_corregir.trim(), responsable: enrutar({ donde, responsable: esResponsable(v.responsable) ? v.responsable : undefined }) });
  });
  return { ok: !errores.length, errores, fallas };
}

/** Valida un veredicto completo `{estado?, fallas}`. «corregir» exige al menos una falla localizada; «apto» no lleva ninguna. Sin `estado`, se deduce de las fallas. */
export function validarVeredicto(raw: unknown, o: { escenas?: number; exigirEscena?: boolean } = {}): { ok: boolean; errores: string[]; valor?: Veredicto } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, errores: ["El veredicto debe ser un objeto {estado, fallas}."] };
  const r = raw as Record<string, unknown>, f = validarFallas(r.fallas ?? [], o);
  if (!f.ok) return { ok: false, errores: f.errores };
  if (r.estado !== undefined && r.estado !== "apto" && r.estado !== "corregir") return { ok: false, errores: ["«estado» es «apto» o «corregir»."] };
  const estado = r.estado ?? (f.fallas.length ? "corregir" : "apto");
  if (estado === "corregir" && !f.fallas.length) return { ok: false, errores: ["Un veredicto «corregir» debe traer al menos una falla localizada en «fallas»."] };
  if (estado === "apto" && f.fallas.length) return { ok: false, errores: ["Un veredicto «apto» no lleva fallas."] };
  return { ok: true, errores: [], valor: { estado, fallas: f.fallas } };
}

const clave = (f: Pick<Falla, "donde">) => `${f.donde.escena ?? "-"}|${f.donde.campo}`;
/**
 * Compara las fallas previas con lo que el juez ve ahora. Si el juez confirmó falla por falla (`confirmadas`), manda su palabra y la que no contestó
 * sigue abierta; si no, una previa sigue abierta cuando reaparece con el mismo id o en la misma escena y campo. `surgidas` = fallas nuevas.
 */
export function verificar(previas: readonly Falla[], nuevas: readonly Falla[], confirmadas?: readonly Confirmacion[]): { resueltas: Falla[]; abiertas: Falla[]; surgidas: Falla[] } {
  const ids = new Set(nuevas.map(f => f.id)), claves = new Set(nuevas.map(clave));
  const dichas = confirmadas ? new Map(confirmadas.map(c => [c.id, c.resuelta])) : undefined;
  const sigue = (p: Falla) => (dichas ? dichas.get(p.id) !== true : ids.has(p.id) || (p.donde.escena !== undefined && claves.has(clave(p))));        // sin escena no hay lugar que comparar: solo cuenta el id
  const abiertas = previas.filter(sigue), resueltas = previas.filter(p => !sigue(p));
  const previasIds = new Set(previas.map(p => p.id)), previasClaves = new Set(previas.map(clave));
  return { resueltas, abiertas, surgidas: nuevas.filter(n => !previasIds.has(n.id) && (n.donde.escena === undefined || !previasClaves.has(clave(n)))) };
}
/** Valida las confirmaciones `[{id, resuelta}]` del juez: debe contestar TODAS las fallas previas. */
export function validarConfirmaciones(raw: unknown, previas: readonly Falla[]): { ok: boolean; errores: string[]; valor: Confirmacion[] } {
  if (!Array.isArray(raw)) return { ok: false, errores: [`Falta «previas»: para cada falla previa (${previas.map(p => p.id).join(", ")}) responde {"id","resuelta":true|false,"motivo"}.`], valor: [] };
  const out: Confirmacion[] = [];
  for (const x of raw) if (x && typeof x === "object" && typeof (x as Confirmacion).id === "string" && typeof (x as Confirmacion).resuelta === "boolean") out.push({ id: (x as Confirmacion).id, resuelta: (x as Confirmacion).resuelta, ...(typeof (x as Confirmacion).motivo === "string" ? { motivo: (x as Confirmacion).motivo } : {}) });
  const faltan = previas.filter(p => !out.some(c => c.id === p.id));
  return faltan.length ? { ok: false, errores: [`Falta decir si quedó resuelta: ${faltan.map(p => p.id).join(", ")}.`], valor: out } : { ok: true, errores: [], valor: out };
}

// ---------------------------------------------------------------- textos
const lugar = (f: Falla) => [f.donde.escena !== undefined ? `escena ${f.donde.escena}` : "", NOMBRE_CAMPO[f.donde.campo], f.donde.t !== undefined ? `${String(f.donde.t).replace(".", ",")} s` : ""].filter(Boolean).join(" · ");
/** Nota concreta para quien corrige: cada falla con su lugar, qué falló y cómo corregirla; con su trabajo anterior debajo. */
export function textoParaResponsable(fallas: readonly Falla[], trabajoPrevio?: string): string {
  const L = [`El juez encontró ${fallas.length === 1 ? "esta falla" : `estas ${fallas.length} fallas`} en tu trabajo. Corrige cada una y no cambies lo que no se menciona:`,
    ...fallas.map((f, i) => `${i + 1}. [${f.id}] ${lugar(f)} — Qué falló: ${f.que} — Cómo corregirla: ${f.como_corregir}`)];
  if (trabajoPrevio?.trim()) L.push(`TU TRABAJO ANTERIOR (corrígelo; no lo entregues igual):\n${trabajoPrevio.trim().slice(0, 6000)}`);
  return L.join("\n");
}
/** Segundo intento de quien no pudo atender la nota (`nota` = `textoParaResponsable(fallas)` o el texto de la nota): la falla, lo que entregó antes y por qué no sirvió. */
export function textoReforzado(nota: string, salidaAnterior: string, porQue: string): string {
  return [nota, `TU RESPUESTA ANTERIOR NO SIRVIÓ: ${porQue}`, `Lo que entregaste:\n${salidaAnterior.trim().slice(0, 3000) || "(nada utilizable)"}`, "Esta es tu última vuelta: cambia lo que cada falla pide y entrega el resultado completo."].join("\n\n");
}
/** Frase para una persona («Escena 3: …»): qué falló y qué se pidió. */
export const redactarFalla = (f: Falla): string => `${f.donde.escena !== undefined ? `Escena ${f.donde.escena}` : "General"} (${NOMBRE_CAMPO[f.donde.campo]}${f.donde.t !== undefined ? `, ${String(f.donde.t).replace(".", ",")} s` : ""}): ${f.que.replace(/[.\s]+$/, "")}. Corrección pedida: ${f.como_corregir.replace(/[.\s]+$/, "")}.`;
export const redactarAbiertas = (fallas: readonly Falla[]): string => fallas.map(redactarFalla).join(" ");
/** Resumen corto del veredicto (la «nota» del crítico se deriva de aquí). */
export const notaDeFallas = (fallas: readonly Falla[]): string => fallas.map(f => `${f.donde.escena !== undefined ? `escena ${f.donde.escena}` : "general"} (${NOMBRE_CAMPO[f.donde.campo]}): ${f.que.replace(/[.\s]+$/, "")} → ${f.como_corregir.replace(/[.\s]+$/, "")}`).join(" · ");

/** Una regla MEDIDA que falla (hoja de contacto, composición del animador) convertida en falla localizada. */
export function fallaDeRegla(r: { id: string; detalle: string; fallas?: readonly string[] }, escena?: number): Falla {
  const campo: CampoFalla = r.id === "composicion" ? "composicion" : "visual";
  const medido = r.fallas?.length ? r.fallas.join("; ") : r.detalle;
  const donde = { campo, ...(escena !== undefined ? { escena } : {}) };
  return { id: `regla-${r.id}${escena !== undefined ? `-e${escena}` : ""}`, donde, que: `La medición de «${r.id}» falla: ${medido}`.slice(0, 400), como_corregir: campo === "composicion" ? "Reencuadra para que ninguna pieza importante quede cortada contra un borde y reparte los elementos por los tercios del cuadro." : `Corrige lo medido: ${medido}`.slice(0, 400), responsable: enrutar({ donde }) };
}
