/**
 * Operaciones PURAS del lienzo sobre la lista de tarjetas de un flujo (sin DOM, sin VS Code): agregar una tarjeta delante, detrás, o como rama en paralelo
 * arriba/abajo de otra, y editar las ramas de un «En paralelo» (renombrar, quitar, cambiar dónde empiezan).
 * Cada operación recibe la lista y devuelve una COPIA nueva (nunca toca la original) o `{ ok:false, error }` en español; si el resultado dejaría un «En paralelo»
 * inválido (lo decide `validarParalelos`, el mismo validador del motor y del guardado), no se hace y el error dice por qué.
 *
 * Convención de las ramas (ver src/runner/paralelo.ts): se escriben una debajo de otra en la lista (`P, A1, A2, B1, B2, L`); la última tarjeta de cada rama no lleva `next`:
 * el «siguiente por posición» que cae en el comienzo de otra rama o en `luego` la cierra.
 */
import type { Step } from "../src/types";
import { alcanceRama, esParalelo, luegoDe, ramasDe, validarParalelos, type Rama } from "../src/runner/paralelo";

type Rec = Record<string, unknown>;
const R = (s: Step) => s as unknown as Rec;
const opDe = (s: Step | undefined) => (s && s.kind === "logic" ? String(R(s).op ?? "") : "");
/** Tarjetas con varios caminos de salida: «delante» y «envolver» no tienen un único «siguiente» en ellas. */
const REPARTE = new Set(["if", "switch", "approve"]);

export type Dir = "fwd" | "back" | "up" | "down";
export type Accion = { id: string; dir: Dir };
export type Res = { ok: true; steps: Step[]; nuevo: string; paralelo?: string; nota: string } | { ok: false; error: string };
const fallo = (error: string): Res => ({ ok: false, error });
const titulo = (s: Step | undefined) => `«${s?.title || s?.id || "?"}»`;

/** Primer id libre «sN» (como los de las tarjetas que crea el editor), sin contar los `extra` ya reservados. */
export function idLibre(steps: Step[], extra: string[] = []): string {
  let n = 0; for (const id of [...steps.map(s => s.id), ...extra]) { const m = /^s(\d+)$/.exec(id); if (m) n = Math.max(n, +m[1]); }
  return "s" + (n + 1);
}

/** Pone las ramas como lista (la tarjeta puede traerlas como texto JSON, como las deja el textarea avanzado). */
function ramasLista(p: Step): Rama[] { const l = ramasDe(p).map(r => ({ ...r })); R(p).ramas = l; return l; }

/**
 * Cambia a dónde apuntan TODAS las referencias explícitas a `de` (next, Sí/No, casos, «si no», aprobada/rechazada, «si falla», `luego` y comienzos de rama) por `a`.
 * `solo`: si se da, únicamente las tarjetas de ese conjunto cambian. La referencia «por posición» (la tarjeta de arriba cae en esta) no es explícita y no se toca.
 */
export function redirigir(steps: Step[], de: string, a: string, solo?: Set<string>): number {
  let n = 0; const fix = (o: Rec, k: string) => { if (o[k] === de) { o[k] = a; n++; } };
  for (const s of steps) {
    if (solo && !solo.has(s.id)) continue;
    const r = R(s);
    for (const k of ["next", "then", "else", "default", "onErrorTo", "luego"]) fix(r, k);
    if (Array.isArray(r.cases)) for (const c of r.cases as Rec[]) if (c && typeof c === "object") fix(c, "to");
    if (esParalelo(s)) for (const x of ramasLista(s) as unknown as Rec[]) fix(x, "desde");
  }
  return n;
}
/** Primera tarjeta (fuera de `ids`) que apunta de forma explícita a alguna de `ids`. */
function quienApunta(steps: Step[], ids: Set<string>): Step | undefined {
  for (const s of steps) {
    if (ids.has(s.id)) continue;
    const r = R(s), refs = [r.next, r.then, r.else, r.default, r.onErrorTo, r.luego, ...(Array.isArray(r.cases) ? (r.cases as Rec[]).map(c => c?.to) : []), ...(esParalelo(s) ? ramasDe(s).map(x => x.desde) : [])];
    if (refs.some(v => typeof v === "string" && ids.has(v))) return s;
  }
  return undefined;
}

/** El paralelo MÁS CERCANO cuya rama contiene la tarjeta (el de menos tarjetas), con la posición de esa rama; o undefined si no está en ninguno. */
export function paraleloDe(steps: Step[], id: string): { p: Step; rama: number } | undefined {
  let mejor: { p: Step; rama: number; tam: number } | undefined;
  for (const p of steps) {
    if (!esParalelo(p)) continue;
    ramasDe(p).forEach((r, k) => {
      if (!r.desde) return;
      const a = alcanceRama(steps, p, r); if (!a.ids.has(id)) return;
      if (!mejor || a.ids.size < mejor.tam) mejor = { p, rama: k, tam: a.ids.size };
    });
  }
  return mejor && { p: mejor.p, rama: mejor.rama };
}

/** Deja la lista como estaba si `despues` rompe un «En paralelo» que antes estaba bien (o rompe otro distinto). */
function conValidacion(antes: Step[], despues: Step[], ok: Omit<Extract<Res, { ok: true }>, "ok" | "steps">): Res {
  const eA = validarParalelos(antes), eD = validarParalelos(despues);
  if (eD && eD !== eA) return fallo(`No se puede: ${eD}.`);
  return { ok: true, steps: despues, ...ok };
}

/** Si la tarjeta `nId` (última de su rama) cae por posición en algo que no cierra la rama, le pone `next` = `luego` para que cierre. */
function cerrarRama(steps: Step[], nId: string, p: Step) {
  const i = steps.findIndex(s => s.id === nId), sig = steps[i + 1]?.id, l = luegoDe(p);
  const cierra = !sig || sig === l || ramasDe(p).some(r => r.desde === sig);
  if (!cierra && R(steps[i]).next === undefined) R(steps[i]).next = l;
}

// ================================================================ delante y detrás
/** Agrega `nuevo` DESPUÉS de la tarjeta `id` en su camino: la tarjeta apunta a la nueva y la nueva sigue a donde seguía ella. */
export function agregarDelante(steps0: Step[], id: string, nuevo: Step): Res {
  const steps = structuredClone(steps0), i = steps.findIndex(s => s.id === id);
  if (i < 0) return fallo("Esa tarjeta ya no existe.");
  const x = steps[i], op = opDe(x);
  if (op === "return") return fallo(`${titulo(x)} termina el flujo («Devolver»): no hay camino después de ella.`);
  if (op === "paralelo") {                                   // después del paralelo = después de que se juntan las ramas: la nueva pasa a ser la que junta
    const l = luegoDe(x), j = steps.findIndex(s => s.id === l);
    if (j < 0) return fallo(`A ${titulo(x)} le falta dónde se juntan las ramas («luego»): elígelo primero.`);
    return agregarDetras(steps0, l, nuevo, `Agregada entre las ramas y ${titulo(steps[j])}: corre cuando terminan todas las ramas de ${titulo(x)}`);
  }
  const after = steps[i + 1], r = R(x);
  if (typeof r.next === "string" && r.next && r.next !== after?.id) R(nuevo).next = r.next; else if (r.next === null) R(nuevo).next = null;
  delete r.next;
  if (after) {                                                // en un «Si…», «Según el valor» o «Aprobar» que iba a la de abajo, ese camino pasa por la nueva
    for (const k of ["then", "else", "default"]) if (r[k] === after.id) r[k] = nuevo.id;
    if (Array.isArray(r.cases)) for (const c of r.cases as Rec[]) if (c && c.to === after.id) c.to = nuevo.id;
  }
  steps.splice(i + 1, 0, nuevo);
  return conValidacion(steps0, steps, { nuevo: nuevo.id, nota: `Agregada después de ${titulo(x)}${REPARTE.has(op) ? " (en el camino que seguía a la tarjeta de abajo)" : ""}` });
}

/** Agrega `nuevo` ANTES de la tarjeta `id`: todo lo que llegaba a ella ahora llega a la nueva, y la nueva sigue en ella. */
export function agregarDetras(steps0: Step[], id: string, nuevo: Step, nota?: string): Res {
  const steps = structuredClone(steps0), i = steps.findIndex(s => s.id === id);
  if (i < 0) return fallo("Esa tarjeta ya no existe.");
  if (i === 0) return fallo("Nada va antes del disparador: es donde empieza el flujo.");
  const x = steps[i];
  redirigir(steps, id, nuevo.id);
  delete R(nuevo).next;
  steps.splice(i, 0, nuevo);
  return conValidacion(steps0, steps, { nuevo: nuevo.id, nota: nota ?? `Agregada antes de ${titulo(x)}: lo que llegaba a ella ahora pasa por la nueva` });
}

// ================================================================ ramas en paralelo
function etiquetaLibre(ramas: Rama[]): string { let n = ramas.length + 1; while (ramas.some(r => r.label === `Rama ${n}`)) n++; return `Rama ${n}`; }

/** Envuelve la tarjeta en un «En paralelo» NUEVO: ella es una rama, `nuevo` la otra (arriba = la nueva va primero), y `luego` es la que seguía. */
function envolver(steps0: Step[], id: string, dir: "up" | "down", nuevo: Step): Res {
  const steps = structuredClone(steps0), i = steps.findIndex(s => s.id === id);
  if (i < 0) return fallo("Esa tarjeta ya no existe.");
  if (i === 0) return fallo("El disparador no puede ir en un paralelo: es donde empieza el flujo.");
  const x = steps[i], op = opDe(x), r = R(x);
  if (op === "each" || op === "endEach") return fallo(`${titulo(x)} es parte de un ciclo: no se puede poner sola en una rama. Pon dentro del paralelo las tarjetas que se repiten, o el ciclo entero.`);
  if (op === "return") return fallo(`${titulo(x)} termina el flujo («Devolver»): no puede ser una rama que se junta después.`);
  if (op === "paralelo") return fallo(`${titulo(x)} ya es un paralelo. Para agregar otra rama, usa «+» arriba o abajo de una tarjeta de adentro de sus ramas, o «Agregar rama» en su formulario.`);
  if (REPARTE.has(op)) return fallo(`${titulo(x)} reparte el flujo en varios caminos: no se puede envolver sola. Usa «+» arriba o abajo de una tarjeta con un solo camino de salida.`);
  const luego = typeof r.next === "string" && r.next ? r.next : r.next === null ? "" : steps[i + 1]?.id ?? "";
  if (!luego) return fallo(`${titulo(x)} es la última del flujo: agrega una tarjeta después para que las ramas se junten ahí, y vuelve a intentarlo.`);
  const pid = idLibre(steps, [nuevo.id]), a = "Rama 1", b = "Rama 2";
  const p = { id: pid, kind: "logic", op: "paralelo", title: "En paralelo", ramas: (dir === "up" ? [{ label: a, desde: nuevo.id }, { label: b, desde: id }] : [{ label: a, desde: id }, { label: b, desde: nuevo.id }]), luego, max: 4, alFallar: "detener" } as unknown as Step;
  redirigir(steps, id, pid);                                   // lo que llegaba a la tarjeta llega al paralelo
  delete R(nuevo).next;
  if (dir === "up") steps.splice(i, 0, p, nuevo);               // P, nueva, esta: la nueva cae por posición en el comienzo de la otra rama
  else { steps.splice(i, 0, p); steps.splice(i + 2, 0, nuevo); } // P, esta, nueva
  cerrarRama(steps, dir === "up" ? id : nuevo.id, p);
  cerrarRama(steps, dir === "up" ? nuevo.id : id, p);
  return conValidacion(steps0, steps, { nuevo: nuevo.id, paralelo: pid, nota: `${titulo(x)} ahora es una rama de un «En paralelo» nuevo; la nueva tarjeta es la otra rama (se juntan en ${titulo(steps.find(s => s.id === luego))})` });
}

/** Agrega una rama nueva (con `nuevo`) arriba o abajo de la rama `k` del paralelo `pid`. */
export function agregarRama(steps0: Step[], pid: string, k: number, dir: "up" | "down", nuevo: Step): Res {
  const steps = structuredClone(steps0), pi = steps.findIndex(s => s.id === pid);
  if (pi < 0 || !esParalelo(steps[pi])) return fallo("Ese «En paralelo» ya no existe.");
  const p = steps[pi], ramas = ramasLista(p), rk = ramas[k];
  if (!rk) return fallo("Esa rama ya no existe.");
  const idx = new Map(steps.map((s, i) => [s.id, i] as const)), a = alcanceRama(steps, p, rk), pos = [...a.ids].map(id => idx.get(id)!).filter(v => v !== undefined);
  if (!pos.length) return fallo(`La rama «${rk.label}» no tiene tarjetas todavía: elige primero dónde empieza.`);
  const label = etiquetaLibre(ramas);
  delete R(nuevo).next;
  if (dir === "up") { steps.splice(Math.min(...pos), 0, nuevo); ramas.splice(k, 0, { label, desde: nuevo.id }); }
  else { steps.splice(Math.max(...pos) + 1, 0, nuevo); ramas.splice(k + 1, 0, { label, desde: nuevo.id }); }
  cerrarRama(steps, nuevo.id, p);
  return conValidacion(steps0, steps, { nuevo: nuevo.id, paralelo: pid, nota: `Rama «${label}» agregada ${dir === "up" ? "arriba" : "abajo"} de «${rk.label}» en ${titulo(p)}` });
}
/** Agrega una rama al final de las del paralelo (el botón «Agregar rama» del formulario). */
export function agregarRamaAlFinal(steps0: Step[], pid: string, nuevo: Step): Res {
  const p = steps0.find(s => s.id === pid); if (!p || !esParalelo(p)) return fallo("Ese «En paralelo» ya no existe.");
  const n = ramasDe(p).length; if (!n) return fallo("Este «En paralelo» no tiene ramas: edítalas en la vista avanzada (JSON).");
  return agregarRama(steps0, pid, n - 1, "down", nuevo);
}

/**
 * Lo que hace «+ arriba» o «+ abajo» de una tarjeta: si ya está en un paralelo, agrega una rama nueva arriba o abajo de la suya;
 * si no, la envuelve en un «En paralelo» nuevo (ella = rama 1, la nueva = rama 2, `luego` = la que seguía).
 */
export function agregarParalela(steps: Step[], id: string, dir: "up" | "down", nuevo: Step): Res {
  const en = paraleloDe(steps, id);
  return en ? agregarRama(steps, en.p.id, en.rama, dir, nuevo) : envolver(steps, id, dir, nuevo);
}

/** Despacha la acción de una manija «+». */
export function aplicar(steps: Step[], a: Accion, nuevo: Step): Res {
  if (opDe(nuevo) === "paralelo") return fallo("Un «En paralelo» nuevo no se puede agregar así: ponlo en fila y luego envuelve una de sus tarjetas, o agrega una rama a uno que ya existe.");
  if (a.dir === "fwd") return agregarDelante(steps, a.id, nuevo);
  if (a.dir === "back") return agregarDetras(steps, a.id, nuevo);
  return agregarParalela(steps, a.id, a.dir, nuevo);
}

/** Salidas editables de la tarjeta. Los controles de ciclo tienen sus propias conexiones estructurales. */
export function salidasDivisibles(s: Step): { key: string; label: string }[] {
  const op = opDe(s);
  if (["each", "endEach", "loop", "return", "paralelo"].includes(op)) return [];
  if (op === "if" || op === "approve") return [{ key: "then", label: "Sí" }, { key: "else", label: "No" }];
  if (op === "switch") return [...((s as { cases?: { label?: string }[] }).cases ?? []).map((c, i) => ({ key: String(i), label: c.label || `Caso ${i + 1}` })), { key: "default", label: "Otro caso" }];
  return [{ key: "next", label: "" }];
}
export function dividirSalida(original: Step[], id: string, key: string, primera: Step, segunda: Step): Res {
  const steps = structuredClone(original), i = steps.findIndex(s => s.id === id), origen = steps[i];
  if (!origen || !salidasDivisibles(origen).some(x => x.key === key)) return fallo("La salida elegida ya no está disponible.");
  const r = R(origen), posicion = steps[i + 1]?.id ?? null, exterior = paraleloDe(steps, id);
  // Materializar la continuación implícita antes de insertar para preservar las demás salidas.
  const siguiente = exterior && ramasDe(exterior.p).some(b => b.desde === posicion) ? luegoDe(exterior.p) : posicion;
  const normal = origen.next === undefined ? siguiente : origen.next;
  const caso = /^\d+$/.test(key), target = caso ? (r.cases as Rec[])[Number(key)] : r;
  const campo = caso ? "to" : key, antes = target[campo];
  const destino = antes === undefined || antes === "" ? (opDe(origen) === "approve" && key === "else" ? null : normal) : antes;
  const a = structuredClone(primera), b = structuredClone(segunda), pid = idLibre(steps, [a.id, b.id]);
  const union = idLibre(steps, [a.id, b.id, pid]);
  const puente: Step = { kind: "logic", op: "set", id: union, title: "Reunir resultados", value: `{{steps.${pid}}}`, next: typeof destino === "string" ? destino : null };
  const p: Step = { kind: "logic", id: pid, op: "paralelo", title: "En paralelo", ramas: [{label:"Rama 1", desde:a.id}, {label:"Rama 2", desde:b.id}], luego: union };
  if (key !== "next") origen.next = normal;
  target[campo] = pid;
  steps.splice(i + 1, 0, p, a, b, puente);
  return conValidacion(original, steps, { nuevo: pid, paralelo: pid, nota: `Dos caminos después de ${titulo(origen)}. «Reunir resultados» espera a ambos.` });
}

/** Cambia el nombre de la rama `k` (sin repetir el de otra). */
export function renombrarRama(steps0: Step[], pid: string, k: number, label: string): Res {
  const steps = structuredClone(steps0), p = steps.find(s => s.id === pid);
  if (!p || !esParalelo(p)) return fallo("Ese «En paralelo» ya no existe.");
  const ramas = ramasLista(p), l = label.trim();
  if (!ramas[k]) return fallo("Esa rama ya no existe.");
  if (!l) return fallo("La rama necesita un nombre.");
  if (ramas.some((r, j) => j !== k && r.label === l)) return fallo(`Ya hay otra rama llamada «${l}»: cada una necesita un nombre distinto.`);
  ramas[k].label = l;
  return { ok: true, steps, nuevo: p.id, paralelo: pid, nota: `Rama renombrada a «${l}»` };
}
/** Cambia en qué tarjeta empieza la rama `k` (la validación avisa si las ramas quedarían mezcladas). */
export function cambiarDesde(steps0: Step[], pid: string, k: number, desde: string): Res {
  const steps = structuredClone(steps0), p = steps.find(s => s.id === pid);
  if (!p || !esParalelo(p)) return fallo("Ese «En paralelo» ya no existe.");
  const ramas = ramasLista(p); if (!ramas[k]) return fallo("Esa rama ya no existe.");
  ramas[k].desde = desde;
  return conValidacion(steps0, steps, { nuevo: p.id, paralelo: pid, nota: `La rama «${ramas[k].label}» ahora empieza en ${titulo(steps.find(s => s.id === desde))}` });
}
/** Quita la rama `k` con las tarjetas que son solo suyas. Un paralelo necesita al menos 2: con 2 no se quita (se borra la tarjeta «En paralelo» y las demás quedan en fila). */
export function quitarRama(steps0: Step[], pid: string, k: number): Res {
  const steps = structuredClone(steps0), p = steps.find(s => s.id === pid);
  if (!p || !esParalelo(p)) return fallo("Ese «En paralelo» ya no existe.");
  const ramas = ramasLista(p), r = ramas[k];
  if (!r) return fallo("Esa rama ya no existe.");
  if (ramas.length <= 2) return fallo(`Un «En paralelo» necesita al menos 2 ramas. Para dejar de paralelizar, elimina la tarjeta ${titulo(p)}: las tarjetas de las ramas quedan en fila.`);
  const ids = alcanceRama(steps, p, r).ids;
  const ext = quienApunta(steps.filter(s => s !== p), ids);
  if (ext) return fallo(`${titulo(ext)} apunta a una tarjeta de la rama «${r.label}»: cámbiale el destino antes de quitarla.`);
  ramas.splice(k, 1);
  const quedan = steps.filter(s => !ids.has(s.id));
  return conValidacion(steps0, quedan, { nuevo: p.id, paralelo: pid, nota: `Rama «${r.label}» quitada${ids.size ? ` con ${ids.size} ${ids.size === 1 ? "tarjeta" : "tarjetas"}` : ""}` });
}
/** Reemplaza todas las ramas desde el texto JSON de la vista avanzada. */
export function ramasDeJson(steps0: Step[], pid: string, texto: string): Res {
  const steps = structuredClone(steps0), p = steps.find(s => s.id === pid);
  if (!p || !esParalelo(p)) return fallo("Ese «En paralelo» ya no existe.");
  let v: unknown; try { v = JSON.parse(texto); } catch (e) { return fallo(`El JSON de las ramas no es válido (${(e as Error).message.slice(0, 80)}).`); }
  if (!Array.isArray(v) || v.some(x => !x || typeof x !== "object" || Array.isArray(x))) return fallo('Las ramas deben ser una lista: [{"label":"…","desde":"<id de tarjeta>"}].');
  R(p).ramas = (v as Rec[]).map(x => ({ label: String(x.label ?? "").trim(), desde: String(x.desde ?? "").trim() }));
  return { ok: true, steps, nuevo: p.id, paralelo: pid, nota: "Ramas actualizadas desde el JSON" };
}
