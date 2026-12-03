/**
 * RETOMAR una ejecución que se cayó a medias (0.23.3). Módulo sin VS Code: lo usa el motor (`FlowRunner.retomar`) y lo prueban las baterías.
 *
 * Al fallar una ejecución real el motor guarda un PUNTO DE CONTROL: lo que dejó cada tarjeta ya terminada (los valores reales de `steps`, no el resumen recortado del historial),
 * el disparador, las entradas usadas (los secretos solo como referencia), la versión de la plantilla con la huella de cada tarjeta, y en qué tarjeta (y vuelta de ciclo) falló.
 *  - Un archivo por ejecución bajo `<almacenamiento>/retomar/<bot>/<ejecución>.json`, escrito de forma atómica (`src/fsSeguro.ts`).
 *  - Tope de tamaño: un valor grande se guarda como referencia a su archivo si YA es un archivo; si no, se marca «no retomable desde aquí» y se retoma desde la tarjeta que lo produjo.
 *  - Caduca a los 7 días o pasadas 20 ejecuciones por bot. Ningún secreto queda escrito (ni como valor ni dentro de lo que dejó una tarjeta).
 *  - Al retomar se compara con la plantilla de hoy: las tarjetas anteriores que no cambiaron conservan su resultado; si cambió una anterior se avisa cuáles quedan obsoletas;
 *    si la tarjeta que falló ya no existe se ofrece ejecutar completo; las que ya salieron a terceros (correo, publicación…) no se repiten sin confirmación.
 */
import { promises as fs } from "node:fs";
import * as path from "node:path";
import { createHash } from "node:crypto";
import { renameSeguro } from "../fsSeguro";
import { flowsOf, type Flow, type FlowTemplate, type Step } from "../types";

export const MAX_VALOR = 256 * 1024, MAX_TOTAL = 3 * 1024 * 1024, DIAS_VIGENCIA = 7, MAX_POR_BOT = 20;
export interface FrameSnap { eachId: string; endId: string; rows: unknown[]; total: number; i: number; acc: unknown[]; failed: boolean; errors: number }
/**
 * 2026-11-21 «En paralelo»: si falló dentro de un paralelo, el punto de control queda EN la tarjeta paralelo y recuerda cada rama:
 * `hecha` = terminó bien (al retomar NO se vuelve a correr: su resultado ya está en `steps`) · si no, `desde` = la tarjeta en que quedó
 * (la que falló, o la que iba a correr cuando se cortó) con sus ciclos abiertos y, si ahí había otro paralelo, el de adentro.
 * Una rama que ni empezó no trae `desde` (se corre desde su comienzo).
 */
export interface ParaleloSnap { stepId: string; ramas: Array<{ label: string; hecha: boolean; desde?: string; frames?: FrameSnap[]; paralelo?: ParaleloSnap }> }
export interface PuntoControl {
  v: 1; id: string; botId: string; at: string;
  tplId: string; tplVersion: number; flowId: string; flowName: string;
  /** Disparador de la ejecución (ya sin secretos). */ trigger: Record<string, unknown>;
  /** Entradas usadas: el valor, o `{ secreto: true }` (solo la referencia). */ vars: Record<string, string | { secreto: true }>;
  /** Huella de cada tarjeta del flujo en ese momento (para saber cuáles cambiaron después). */ huellas: Record<string, string>;
  /** Tarjetas terminadas bien, en el orden en que corrieron. */ hechas: string[];
  /** Por tarjeta terminada, las claves de `steps` que dejó. */ claves: Record<string, string[]>;
  /** Lo que había en `steps` (valores reales, ya sin secretos). Un valor puede ser `{ __archivo: ruta }`. */ steps: Record<string, unknown>;
  last?: unknown;
  /** Claves de `steps` demasiado grandes que no se guardaron. */ noRetomables: string[];
  fallo: { stepId: string; titulo: string; mensaje: string; vuelta?: number[] };
  /** Ciclos abiertos al fallar: la vuelta en que quedó cada uno y lo que llevaba acumulado. */ frames?: FrameSnap[];
  /** Falló dentro de un «En paralelo» (`fallo.stepId` es la tarjeta paralelo): qué ramas terminaron y dónde quedó cada una. */ paralelo?: ParaleloSnap;
}

const ordenado = (v: unknown): unknown => (Array.isArray(v) ? v.map(ordenado) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v as object).sort().map(k => [k, ordenado((v as Record<string, unknown>)[k])])) : v);
/** La huella de una tarjeta: su contenido sin su posición en el lienzo (que es solo visual). */
export function huellaDe(step: Step): string { const { pos: _p, ...resto } = step as Step & { pos?: unknown }; return createHash("sha1").update(JSON.stringify(ordenado(resto))).digest("hex").slice(0, 12); }
const tapar = (texto: string, secretos: string[]) => { let t = texto; for (const s of secretos) if (s && s.length >= 4) t = t.split(s).join("••••"); return t; };
const rutaExistente = (v: unknown): string | undefined => (typeof v === "string" && v.length < 400 && path.isAbsolute(v) && !/[\r\n]/.test(v) ? v : undefined);

export interface EntradaPunto {
  runId: string; botId: string; at?: string; tpl: FlowTemplate; flow: Flow; trigger: Record<string, unknown>;
  vars: Record<string, string>; nombresSecretos: string[]; secretos: string[];
  steps: Record<string, unknown>; last?: unknown; hechas: string[]; fallo: { stepId: string; titulo: string; mensaje: string; vuelta?: number[] }; frames?: FrameSnap[]; paralelo?: ParaleloSnap;
  /** ¿Ya existe ese archivo? (para guardar un valor grande como referencia). */ existeArchivo?: (ruta: string) => Promise<boolean>;
}
/** Arma el punto de control: copia los valores sin secretos, aplica el tope de tamaño y deja por escrito qué no es retomable. */
export async function construirPunto(o: EntradaPunto): Promise<PuntoControl> {
  const limpio = <T,>(x: T): T => { try { return JSON.parse(tapar(JSON.stringify(x) ?? "null", o.secretos)) as T; } catch { return undefined as T; } };
  const steps: Record<string, unknown> = {}, noRetomables: string[] = [];
  let total = 0;
  for (const [k, v] of Object.entries(o.steps)) {
    let texto: string; try { texto = JSON.stringify(v) ?? "null"; } catch { noRetomables.push(k); continue; }
    if (texto.length > MAX_VALOR || total + texto.length > MAX_TOTAL) {
      const ruta = rutaExistente(v);
      if (ruta && (await (o.existeArchivo ?? (async (r: string) => fs.stat(r).then(() => true, () => false)))(ruta))) { steps[k] = { __archivo: ruta }; continue; }
      noRetomables.push(k); continue;
    }
    total += texto.length; steps[k] = limpio(v);
  }
  const vars: PuntoControl["vars"] = {};
  for (const [k, v] of Object.entries(o.vars)) vars[k] = o.nombresSecretos.includes(k) ? { secreto: true } : tapar(String(v ?? ""), o.secretos);
  const claves: Record<string, string[]> = {}, porId = new Map(o.flow.steps.map(s => [s.id, s] as const));
  for (const id of o.hechas) { const s = porId.get(id); claves[id] = [...new Set([id, (s as { saveAs?: string } | undefined)?.saveAs].filter((x): x is string => !!x))]; }
  let last: unknown; try { const t = JSON.stringify(o.last) ?? ""; last = t.length <= MAX_VALOR ? limpio(o.last) : undefined; } catch { last = undefined; }
  return {
    v: 1, id: o.runId, botId: o.botId, at: o.at ?? new Date().toISOString(), tplId: o.tpl.id, tplVersion: o.tpl.version, flowId: o.flow.id, flowName: o.flow.name,
    trigger: limpio(o.trigger) ?? {}, vars, huellas: Object.fromEntries(o.flow.steps.map(s => [s.id, huellaDe(s)])), hechas: [...o.hechas], claves, steps, ...(last !== undefined ? { last } : {}), noRetomables,
    fallo: { stepId: o.fallo.stepId, titulo: tapar(o.fallo.titulo, o.secretos), mensaje: tapar(o.fallo.mensaje, o.secretos).slice(0, 600), ...(o.fallo.vuelta ? { vuelta: o.fallo.vuelta } : {}) },
    ...(o.frames?.length ? { frames: limpio(o.frames) } : {}),
    ...(o.paralelo && o.paralelo.stepId === o.fallo.stepId ? { paralelo: limpio(o.paralelo) } : {}),
  };
}

// ---------------------------------------------------------------- archivo
const seguro = (s: string) => s.replace(/[^\w.-]/g, "_");
export const dirDeBot = (raiz: string, botId: string) => path.join(raiz, "retomar", seguro(botId));
const archivoDe = (raiz: string, botId: string, id: string) => path.join(dirDeBot(raiz, botId), `${seguro(id)}.json`);
/** Escritura atómica (temporal → destino) y poda (7 días / 20 por bot). Devuelve la ruta. */
export async function guardarPunto(raiz: string, p: PuntoControl): Promise<string> {
  const dir = dirDeBot(raiz, p.botId); await fs.mkdir(dir, { recursive: true });
  const f = archivoDe(raiz, p.botId, p.id), tmp = `${f}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(p), "utf8"); await renameSeguro(tmp, f);
  await podar(raiz, p.botId).catch(() => undefined);
  return f;
}
/** Lee un punto de control. Un archivo dañado, de otra forma o de otro bot da `undefined` (nunca rompe nada). */
export async function leerPunto(raiz: string, botId: string, id: string): Promise<PuntoControl | undefined> {
  try {
    const j = JSON.parse(await fs.readFile(archivoDe(raiz, botId, id), "utf8")) as Partial<PuntoControl>;
    if (!j || j.v !== 1 || j.botId !== botId || typeof j.id !== "string" || typeof j.tplId !== "string" || typeof j.flowId !== "string" || !Array.isArray(j.hechas) || !j.fallo || typeof j.fallo.stepId !== "string"
      || !j.steps || typeof j.steps !== "object" || !j.huellas || typeof j.huellas !== "object" || !j.claves || typeof j.claves !== "object") return undefined;
    return { ...j, noRetomables: Array.isArray(j.noRetomables) ? j.noRetomables : [], trigger: j.trigger && typeof j.trigger === "object" ? j.trigger : {}, vars: j.vars ?? {} } as PuntoControl;
  } catch { return undefined; }
}
/** Los puntos de control de un bot, el más nuevo primero (solo los vigentes y legibles). */
export async function listarPuntos(raiz: string, botId: string, ahora = Date.now()): Promise<PuntoControl[]> {
  const dir = dirDeBot(raiz, botId), out: PuntoControl[] = [];
  for (const f of await fs.readdir(dir).catch(() => [] as string[])) {
    if (!f.endsWith(".json")) continue;
    const p = await leerPunto(raiz, botId, f.slice(0, -5)); if (p && ahora - Date.parse(p.at) <= DIAS_VIGENCIA * 86_400_000) out.push(p);
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
/** Borra lo caducado (más de 7 días), lo ilegible y lo que pase de 20 por bot (se queda lo más nuevo). */
export async function podar(raiz: string, botId: string, ahora = Date.now()): Promise<number> {
  const dir = dirDeBot(raiz, botId); let borrados = 0;
  const vivos: Array<{ f: string; at: number }> = [];
  for (const f of await fs.readdir(dir).catch(() => [] as string[])) {
    const ruta = path.join(dir, f);
    if (f.endsWith(".tmp")) { const st = await fs.stat(ruta).catch(() => undefined); if (st && ahora - st.mtimeMs > 3_600_000) { await fs.rm(ruta, { force: true }); borrados++; } continue; }
    if (!f.endsWith(".json")) continue;
    const p = await leerPunto(raiz, botId, f.slice(0, -5)), at = p ? Date.parse(p.at) : NaN;
    if (!p || !Number.isFinite(at) || ahora - at > DIAS_VIGENCIA * 86_400_000) { await fs.rm(ruta, { force: true }); borrados++; continue; }
    vivos.push({ f: ruta, at });
  }
  vivos.sort((a, b) => b.at - a.at);
  for (const v of vivos.slice(MAX_POR_BOT)) { await fs.rm(v.f, { force: true }); borrados++; }
  return borrados;
}
export async function borrarPunto(raiz: string, botId: string, id: string) { await fs.rm(archivoDe(raiz, botId, id), { force: true }); }

// ---------------------------------------------------------------- planificar
export interface Plan {
  tipo: "ok" | "estructura" | "obsoleto" | "confirmar";
  /** Desde qué tarjeta se retoma (ya ajustada). */ desde: string;
  mensaje?: string;
  /** `obsoleto`: las tarjetas anteriores que cambiaron (sus resultados ya no valen). */ obsoletos?: Array<{ id: string; titulo: string }>;
  /** `obsoleto`: la primera que cambió (retomar desde ahí). */ primeraCambiada?: string;
  /** `confirmar`: tarjetas que ya salieron a terceros y se volverían a ejecutar. */ confirmar?: Array<{ id: string; titulo: string }>;
  /** Tarjetas ya terminadas que NO se repiten (conservan su resultado). */ conservadas: string[];
  /** Si la retomada se movió hacia atrás porque un resultado era demasiado grande. */ ajuste?: string;
}
export interface OpcionesPlan { desde?: string; aceptarObsoletos?: boolean; confirmado?: boolean; saleATerceros: (s: Step) => boolean }

export function esRetomaFallidaDeSubflujo(p: PuntoControl): boolean {
  return p.hechas.length === 0 && p.fallo.mensaje === "La tarjeta desde la que se quería retomar ya no está en el flujo";
}

/** Los reintentos del bug conservan el punto original. Recupera el anterior del mismo bot y tarjeta. */
export function recuperarPuntoDeRetomaFallida(p: PuntoControl, candidatos: readonly PuntoControl[]): PuntoControl {
  if (!esRetomaFallidaDeSubflujo(p)) return p;
  const huella = p.huellas[p.fallo.stepId];
  if (!huella) return p;
  const compatibles = candidatos.filter(c => c.at < p.at && !esRetomaFallidaDeSubflujo(c) &&
    c.botId === p.botId && c.tplId === p.tplId && c.tplVersion === p.tplVersion && c.flowId === p.flowId &&
    c.fallo.stepId === p.fallo.stepId && c.huellas[c.fallo.stepId] === huella);
  return compatibles.length === 1 ? compatibles[0] : p;
}

function subflujoConEfectos(flujos: readonly Flow[], paso: Step, saleATerceros: OpcionesPlan["saleATerceros"], vistos = new Set<string>()): boolean {
  if (paso.kind !== "logic" || paso.op !== "call") return false;
  const destino = flujos.find(f => f.id === paso.flow);
  if (!destino) return true;
  if (vistos.has(destino.id)) return false;
  vistos.add(destino.id);
  return destino.steps.some(s => s.writes || saleATerceros(s) || subflujoConEfectos(flujos, s, saleATerceros, vistos));
}
/** Compara el punto de control con la plantilla de HOY y decide: retomar tal cual, avisar de resultados obsoletos, pedir confirmación o proponer ejecutar completo. */
export function planificar(p: PuntoControl, tpl: FlowTemplate | undefined, o: OpcionesPlan): Plan {
  const flow = tpl ? flowsOf(tpl).find(f => f.id === p.flowId) : undefined;
  const dondeFallo = o.desde ?? p.fallo.stepId;
  if (!tpl || !flow) return { tipo: "estructura", desde: dondeFallo, conservadas: [], mensaje: "La plantilla o el flujo de esta ejecución ya no existe tal cual: no se puede retomar. Puedes ejecutar completo." };
  const porId = new Map(flow.steps.map(s => [s.id, s] as const)), titulo = (id: string) => porId.get(id)?.title ?? p.fallo.titulo ?? id;
  if (!porId.has(dondeFallo)) return { tipo: "estructura", desde: dondeFallo, conservadas: [], mensaje: `La tarjeta ${o.desde ? "elegida" : `que falló («${p.fallo.titulo}»)`} ya no está en el flujo: la estructura cambió y no se puede retomar desde ahí. Puedes ejecutar completo.` };
  let desde = dondeFallo, ajuste: string | undefined;
  // un resultado muy grande no se guardó: se retoma desde la tarjeta que lo produjo (la última retomable)
  const hechas = p.hechas.filter(id => Object.hasOwn(p.huellas, id));
  const producida = hechas.find(id => (p.claves[id] ?? []).some(k => p.noRetomables.includes(k)));
  const posDesde = (d: string) => (d === p.fallo.stepId ? -1 : hechas.indexOf(d));       // retomar desde la falla conserva TODO lo hecho (aunque esa tarjeta ya hubiera corrido bien en una vuelta anterior de un ciclo)
  if (producida && (posDesde(desde) < 0 || posDesde(desde) > posDesde(producida))) { desde = producida; ajuste = `El resultado de «${titulo(producida)}» era demasiado grande para guardarlo: se retoma desde esa tarjeta.`; }
  const pos = posDesde(desde), conservadas = pos >= 0 ? hechas.slice(0, pos) : hechas;
  // tarjetas conservadas que cambiaron (o ya no existen) → sus resultados quedan obsoletos
  const cambiadas = conservadas.filter(id => !porId.has(id) || huellaDe(porId.get(id)!) !== p.huellas[id]);
  if (cambiadas.length && !o.aceptarObsoletos) {
    return { tipo: "obsoleto", desde, conservadas, ...(ajuste ? { ajuste } : {}), obsoletos: cambiadas.map(id => ({ id, titulo: titulo(id) })), primeraCambiada: cambiadas[0],
      mensaje: `Cambiaste ${cambiadas.length === 1 ? "una tarjeta anterior" : `${cambiadas.length} tarjetas anteriores`} (${cambiadas.map(id => `«${titulo(id)}»`).join(", ")}): ${cambiadas.length === 1 ? "su resultado guardado quedó obsoleto" : "sus resultados guardados quedaron obsoletos"}. Puedes retomar desde la primera que cambió.` };
  }
  // tarjetas que ya salieron a terceros y se volverían a ejecutar (solo si se retoma desde antes de la falla)
  const pasoFalla = porId.get(p.fallo.stepId);
  if (pasoFalla && !o.confirmado && subflujoConEfectos(flowsOf(tpl), pasoFalla, o.saleATerceros)) {
    return { tipo: "confirmar", desde, conservadas, confirmar: [{ id: pasoFalla.id, titulo: pasoFalla.title }],
      mensaje: `Se retomará «${pasoFalla.title}» desde el inicio del subflujo. Sus tarjetas pueden volver a escribir, consumir créditos o enviar contenido. ¿Quieres continuar?` };
  }
  const repetidas = pos >= 0 ? hechas.slice(pos).filter(id => {
    const s = porId.get(id);
    return !!s && (s.writes === true || o.saleATerceros(s) || subflujoConEfectos(flowsOf(tpl), s, o.saleATerceros));
  }) : [];
  if (repetidas.length && !o.confirmado) {
    return { tipo: "confirmar", desde, conservadas, ...(ajuste ? { ajuste } : {}), confirmar: repetidas.map(id => ({ id, titulo: titulo(id) })),
      mensaje: `Esto volvería a ejecutar ${repetidas.length === 1 ? "una tarjeta que ya salió a terceros" : `${repetidas.length} tarjetas que ya salieron a terceros`}: ${repetidas.map(id => `«${titulo(id)}»`).join(", ")} (volvería a enviar o publicar). ¿Seguro?` };
  }
  return { tipo: "ok", desde, conservadas, ...(ajuste ? { ajuste } : {}) };
}

/** Lo que se restaura en `steps` para retomar desde `desde`: solo lo que dejaron las tarjetas conservadas. Los `{ __archivo }` se devuelven como la ruta. */
export function restaurar(p: PuntoControl, plan: Plan): { steps: Record<string, unknown>; last?: unknown; frames?: FrameSnap[]; paralelo?: ParaleloSnap; trigger: Record<string, unknown> } {
  const steps: Record<string, unknown> = {};
  for (const id of plan.conservadas) for (const k of p.claves[id] ?? []) if (k in p.steps) { const v = p.steps[k]; steps[k] = v && typeof v === "object" && "__archivo" in (v as object) ? (v as { __archivo: string }).__archivo : v; }
  const desdeLaFalla = plan.desde === p.fallo.stepId, ultima = plan.conservadas[plan.conservadas.length - 1];
  const last = ultima && (p.claves[ultima] ?? []).length ? steps[p.claves[ultima][p.claves[ultima].length - 1]] : undefined;
  return { steps, ...(last !== undefined ? { last } : desdeLaFalla && p.last !== undefined ? { last: p.last } : {}), ...(desdeLaFalla && p.frames?.length ? { frames: p.frames } : {}), ...(desdeLaFalla && p.paralelo ? { paralelo: p.paralelo } : {}), trigger: p.trigger };
}

// ---------------------------------------------------------------- explicar el fallo
export interface Explicacion { que: string; arreglo?: string; ir?: { destino: "entrada" | "conexiones" | "tarjeta"; id?: string } }
/** Qué falló, en palabras llanas, y cómo arreglarlo cuando el motor lo sabe. `tarjeta` = el título de la tarjeta que falló. */
export function explicarFallo(mensaje: string, tarjeta: string, stepId?: string): Explicacion {
  const m = String(mensaje ?? "");
  const falta = /Falta (?:el valor de|la entrada)\s+«?([A-Za-z_]\w*)/i.exec(m);
  if (falta) return { que: `Falta la entrada «${falta[1]}».`, arreglo: `Escríbela en el panel del bot (Entradas) y retoma.`, ir: { destino: "entrada", id: falta[1] } };
  if (/session expired|oauth|not logged in|no tiene la sesión|sesión (iniciada|vencid)|iniciar sesión|log ?in\b/i.test(m)) return { que: `La sesión de la conexión de IA venció o no está iniciada.`, arreglo: `Inicia sesión en Tools y MCP → Conexiones de IA → «Iniciar sesión» y retoma: no se repite lo que ya hizo.`, ir: { destino: "conexiones" } };
  if (/rechaz[oó] la (clave|llave)|API key|HTTP 40[13]\b|\b401\b|unauthorized|clave rechazada/i.test(m)) return { que: `La clave de «${tarjeta}» fue rechazada.`, arreglo: `Cámbiala en Tools y MCP → Conexiones («Clave»), prueba la conexión y retoma.`, ir: { destino: "conexiones" } };
  if (/ENOENT|no such file|no existe (el|la) (archivo|carpeta|ruta)|cannot find the (path|file)|no se encontr[oó] el archivo/i.test(m)) return { que: `No encontré un archivo o carpeta que «${tarjeta}» necesita.`, arreglo: `Revisa la ruta en la tarjeta (o crea el archivo) y retoma.`, ir: { destino: "tarjeta", id: stepId } };
  if (/duraci[oó]n|entre [\d.,]+ y [\d.,]+ segundos|fuera de rango|out of range/i.test(m)) return { que: `Un valor de «${tarjeta}» está fuera del rango permitido (por ejemplo una duración).`, arreglo: `Corrige el número en la tarjeta y retoma desde ahí.`, ir: { destino: "tarjeta", id: stepId } };
  if (/Detenido por la persona|cancelad/i.test(m)) return { que: `La ejecución se detuvo en «${tarjeta}».`, arreglo: `Puedes retomar desde ahí cuando quieras.` };
  return { que: `Falló «${tarjeta}»: ${m.replace(/\s+/g, " ").slice(0, 160)}`, arreglo: `Corrige lo que indica y retoma: lo ya hecho se conserva.`, ir: { destino: "tarjeta", id: stepId } };
}
