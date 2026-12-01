import type { Bot, FlowTemplate } from "../types";
import type { Pradera } from "../praderas";

/**
 * ORDEN EXTERNA DE ALTA (2026-11-30, 0.37.1): un agente que no puede pulsar la interfaz deja `<globalStorage>/ordenes/v<version>/<id>.json` con
 * `{"tipo":"alta","praderas":[{"clave","nombre","marca?"}],"bots":[{"clave","nombre","pradera","plantilla","variables?"}]}` y la extensión da de alta lo que falte.
 *  - Usa las MISMAS funciones del panel: `store.addPradera`, `store.atarMarcaPradera` (`pradera:marca`), `store.addBot` (`bot:add`, que aplica `marcaParaBotNuevo`).
 *  - SOLO AGREGA: nunca modifica ni borra praderas, bots ni plantillas existentes. Una pradera de nombre ya usado sin esa clave NO se adopta (se informa, no se crea).
 *  - Idempotente por `clave` estable guardada en el objeto (`Pradera.clave`, `Bot.clave`): repetir la orden devuelve los ids ya existentes.
 *  - El bot nace dormido (no corre por horario), sin cadencia, con todas las redes apagadas y publicación por revisión: no corre solo ni publica hasta que la persona lo active.
 *  - Variables con pinta de secreto (por nombre o por valor) se ignoran y se avisa en el resultado (solo el nombre de la clave). Solo se aceptan variables que la plantilla declara.
 */
export const CLAVE_ALTA = /^[a-z0-9][a-z0-9._-]{0,59}$/;
export const MAX_PRADERAS_ALTA = 20, MAX_BOTS_ALTA = 50;
const NOMBRE_SECRETO = /(secret|token|passw|passwd|api[_-]?key|apikey|llave|clave|credencial|bearer|private|authorization|cookie|sk[_-])/i;
const VALOR_SECRETO = /(^sk[-_][A-Za-z0-9_-]{10,}|^eyJ[A-Za-z0-9_-]{20,}|^[A-Za-z0-9+/_-]{40,}={0,2}$|^(ghp|gho|xox[bap])[-_A-Za-z0-9]{10,})/;
export const REDES_APAGADAS = { linkedin: false, instagram: false, tiktok: false, threads: false, youtube: false, facebook: false } as const;
const MODELOS = ["samoyedo", "gata", "robot", "zorro", "mapache"];

export interface AltaPradera { clave: string; nombre: string; marca?: string }
export interface AltaBot { clave: string; nombre: string; pradera: string; plantilla: string; variables?: Record<string, unknown>; modelo?: string }
export interface OrdenAlta { tipo: "alta"; praderas: AltaPradera[]; bots: AltaBot[] }
export interface ItemAlta { clave: string; id?: string; estado: "creada" | "existente" | "error"; error?: string; aviso?: string }
export interface ResultadoAlta { estado: "ok" | "parcial" | "invalida"; praderas: ItemAlta[]; bots: ItemAlta[]; avisos: string[]; error?: string }

/** Lo que la alta necesita del Store (el Store real lo cumple; los unitarios usan un doble que guarda en memoria). */
export interface AltaStore {
  readonly praderas: Pradera[]; readonly bots: Bot[]; readonly gruposCuentas: ReadonlyArray<{ id: string; nombre?: string; archivada?: boolean }>;
  template(id: string): FlowTemplate | undefined;
  addPradera(raw: unknown, clave?: string): Promise<Pradera>;
  atarMarcaPradera(id: string, marcaId: string | undefined): Promise<void>;
  addBot(partial: Partial<Bot> & { kind: string }): Promise<Bot>;
}

/** Valida la forma de la orden (pura). Devuelve la orden limpia o el motivo del rechazo. */
export function leerAlta(j: unknown): { alta?: OrdenAlta; motivo?: string } {
  if (!j || typeof j !== "object" || Array.isArray(j)) return { motivo: "La orden debe ser un objeto JSON." };
  const o = j as Record<string, unknown>;
  if (o.tipo !== "alta") return { motivo: "No es una orden de alta (tipo ≠ «alta»)." };
  const lista = (v: unknown, n: string, tope: number) => v === undefined ? [] : Array.isArray(v) && v.length <= tope ? v as unknown[] : undefined;
  const ps = lista(o.praderas, "praderas", MAX_PRADERAS_ALTA), bs = lista(o.bots, "bots", MAX_BOTS_ALTA);
  if (!ps) return { motivo: `«praderas» debe ser una lista de hasta ${MAX_PRADERAS_ALTA}.` };
  if (!bs) return { motivo: `«bots» debe ser una lista de hasta ${MAX_BOTS_ALTA}.` };
  if (!ps.length && !bs.length) return { motivo: "La orden de alta no trae praderas ni bots." };
  const claves = new Set<string>(), praderas: AltaPradera[] = [], bots: AltaBot[] = [];
  for (const x of ps) {
    const p = x as Record<string, unknown>;
    if (!p || typeof p.clave !== "string" || !CLAVE_ALTA.test(p.clave)) return { motivo: "Cada pradera lleva una «clave» estable (minúsculas, números, punto, guion; máximo 60)." };
    if (typeof p.nombre !== "string" || !p.nombre.trim()) return { motivo: `La pradera «${p.clave}» no trae «nombre».` };
    if (claves.has("p:" + p.clave)) return { motivo: `La clave de pradera «${p.clave}» está repetida en la orden.` };
    claves.add("p:" + p.clave);
    praderas.push({ clave: p.clave, nombre: p.nombre, ...(typeof p.marca === "string" && p.marca ? { marca: p.marca } : {}) });
  }
  for (const x of bs) {
    const b = x as Record<string, unknown>;
    if (!b || typeof b.clave !== "string" || !CLAVE_ALTA.test(b.clave)) return { motivo: "Cada bot lleva una «clave» estable (minúsculas, números, punto, guion; máximo 60)." };
    if (typeof b.nombre !== "string" || !b.nombre.trim()) return { motivo: `El bot «${b.clave}» no trae «nombre».` };
    if (typeof b.pradera !== "string" || !b.pradera) return { motivo: `El bot «${b.clave}» no trae «pradera» (la clave de su pradera).` };
    if (typeof b.plantilla !== "string" || !b.plantilla) return { motivo: `El bot «${b.clave}» no trae «plantilla» (el id de la plantilla).` };
    if (b.variables !== undefined && (typeof b.variables !== "object" || b.variables === null || Array.isArray(b.variables))) return { motivo: `«variables» del bot «${b.clave}» debe ser un objeto.` };
    if (claves.has("b:" + b.clave)) return { motivo: `La clave de bot «${b.clave}» está repetida en la orden.` };
    claves.add("b:" + b.clave);
    bots.push({ clave: b.clave, nombre: b.nombre.trim().slice(0, 40), pradera: b.pradera, plantilla: b.plantilla, ...(b.variables ? { variables: b.variables as Record<string, unknown> } : {}), ...(typeof b.modelo === "string" ? { modelo: b.modelo } : {}) });
  }
  return { alta: { tipo: "alta", praderas, bots } };
}

/** ¿Esta variable parece un secreto? Por el nombre de la clave o por la forma del valor. */
export const pareceSecreto = (nombre: string, valor: unknown): boolean => NOMBRE_SECRETO.test(nombre) || (typeof valor === "string" && VALOR_SECRETO.test(valor.trim()));

export async function aplicarAlta(store: AltaStore, alta: OrdenAlta): Promise<ResultadoAlta> {
  const r: ResultadoAlta = { estado: "ok", praderas: [], bots: [], avisos: [] };
  const idDePradera = new Map<string, string>();
  for (const p of alta.praderas) {
    const ya = store.praderas.find(x => x.clave === p.clave);
    if (ya) { idDePradera.set(p.clave, ya.id); r.praderas.push({ clave: p.clave, id: ya.id, estado: "existente" }); continue; }
    try {
      const nueva = await store.addPradera(p.nombre, p.clave);
      idDePradera.set(p.clave, nueva.id);
      const item: ItemAlta = { clave: p.clave, id: nueva.id, estado: "creada" };
      if (p.marca) {
        try { await store.atarMarcaPradera(nueva.id, p.marca); } catch (e) { item.aviso = `La pradera se creó sin marca: ${e instanceof Error ? e.message : String(e)}`; r.avisos.push(`${p.clave}: ${item.aviso}`); }
      }
      r.praderas.push(item);
    } catch (e) { r.praderas.push({ clave: p.clave, estado: "error", error: e instanceof Error ? e.message : String(e) }); }
  }
  for (const b of alta.bots) {
    const ya = store.bots.find(x => x.clave === b.clave);
    if (ya) { r.bots.push({ clave: b.clave, id: ya.id, estado: "existente" }); continue; }
    const praderaId = idDePradera.get(b.pradera) ?? store.praderas.find(x => x.clave === b.pradera)?.id;
    if (!praderaId) { r.bots.push({ clave: b.clave, estado: "error", error: `No hay una pradera con la clave «${b.pradera}» (créala en la misma orden o antes).` }); continue; }
    const t = store.template(b.plantilla);
    if (!t) { r.bots.push({ clave: b.clave, estado: "error", error: `No existe la plantilla «${b.plantilla}».` }); continue; }
    const vars: Record<string, string> = {}, ignoradas: string[] = [];
    for (const [k, v] of Object.entries(b.variables ?? {})) {
      if (pareceSecreto(k, v)) { ignoradas.push(k); r.avisos.push(`${b.clave}: la variable «${k}» parece un secreto y se ignoró (los secretos no viajan en una orden).`); continue; }
      if (!t.vars || !(k in t.vars)) { r.avisos.push(`${b.clave}: la plantilla «${t.id}» no declara la variable «${k}»: se ignoró.`); continue; }
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") vars[k] = String(v); else r.avisos.push(`${b.clave}: la variable «${k}» debe ser texto o número: se ignoró.`);
    }
    try {
      const bot = await store.addBot({
        kind: MODELOS.includes(b.modelo ?? "") ? b.modelo! : "robot", name: b.nombre, pradera: praderaId, template: { id: t.id, version: t.version }, vars, clave: b.clave,
        asleep: true, publicacion: "revision", destinos: { ...REDES_APAGADAS },
      });
      r.bots.push({ clave: b.clave, id: bot.id, estado: "creada", ...(ignoradas.length ? { aviso: `variables ignoradas: ${ignoradas.join(", ")}` } : {}) });
    } catch (e) { r.bots.push({ clave: b.clave, estado: "error", error: e instanceof Error ? e.message : String(e) }); }
  }
  if ([...r.praderas, ...r.bots].some(x => x.estado === "error")) r.estado = "parcial";
  return r;
}
