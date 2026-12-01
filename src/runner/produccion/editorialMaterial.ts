/**
 * EDITORIAL · material REAL que el laboratorio le entrega al director (capturas del juego, fragmentos de código que corrieron, números medidos) y cómo se usa en el plan.
 * El director elige QUÉ mostrar con referencias (`{"clip":"juego","desde":2,"hasta":5}`, `{"fragmento":2}`); el host pone las líneas reales: el código de pantalla nunca es una
 * reescritura del modelo. Lo que no calza se corrige solo y queda anotado como observación (no bloquea).
 */
import type { Medicion } from "./editorialLab";
import type { PlanEditorial, PlanEscena } from "./editorialGuion";
import type { Fragmento } from "./editorialSandbox";

/** Secuencia de cuadros capturada del juego corriendo (JPEG en data URL). */
export interface Clip { fps: number; w: number; h: number; segundos: number; cuadros: string[] }
export interface MaterialLab {
  tipo: "juego" | "construccion"; titulo: string; resumen: string; /** Reto o cierre accionable («cámbiale X»). */ reto: string;
  /** Texto de la «fuente principal» del video: lo que el laboratorio hizo y midió. */ texto: string; medicion: Medicion;
  clips: Record<string, Clip>; fragmentos: Fragmento[]; codigo: string; observaciones: string[];
}
const r1 = (n: number) => Math.round(n * 10) / 10;
/** Lo que el director puede usar: qué clips hay (y cuándo se ve cada paso), qué fragmentos reales hay y cómo referirlos. Va en el pedido del director. */
export function descripcionMaterial(m: MaterialLab): string {
  const clips = Object.entries(m.clips).map(([id, c]) => `- clip «${id}»: ${c.segundos} s del juego corriendo (${c.w}x${c.h}). Úsalo con el visual «captura»: {"clip":"${id}","desde":S,"hasta":S}; al mostrarse corre en tiempo real desde «desde».${m.fragmentos.filter(f => f.ventana).map(f => `\n    · el efecto del paso ${f.n} («${f.titulo}») se ve entre ${f.ventana![0]} y ${f.ventana![1]} s`).join("")}`);
  const frs = m.fragmentos.map(f => `- fragmento ${f.n} «${f.titulo}» (${f.lineas.length} líneas reales): ${f.explicacion}\n${f.lineas.map(l => "    | " + l).join("\n")}`);
  return [
    "MATERIAL REAL DEL LABORATORIO (lo único que puedes mostrar como juego o como código; el host pone las líneas exactas):",
    ...(clips.length ? ["CAPTURAS:", ...clips] : []),
    "CÓDIGO REAL: usa el visual «codigo» con {\"fragmento\":N} (N = número del paso) y NO escribas líneas de código propias; o el visual «captura» con {\"clip\":\"juego\",\"desde\":S,\"hasta\":S,\"fragmento\":N} para ver el juego y su código a la vez.",
    ...frs,
    `RETO FINAL: ${m.reto}`,
  ].join("\n");
}
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
/** ¿Estas líneas son (casi) las de un fragmento real? Devuelve el fragmento si ≥ 80 % de las líneas escritas están en él. */
export function fragmentoQueCalza(lineas: string[], frs: Fragmento[]): Fragmento | undefined {
  const L = lineas.map(norm).filter(Boolean); if (!L.length) return undefined;
  return frs.find(f => { const real = new Set(f.lineas.map(norm)); return L.filter(x => real.has(x)).length / L.length >= 0.8; });
}
export interface ResolucionMaterial { plan: PlanEditorial; observaciones: string[]; /** Indicaciones para el director (no impiden dibujar). */ corregir: string[]; errores: string[] }
/**
 * Convierte las referencias del director en material real: «codigo» con `fragmento` (o con líneas propias) → líneas reales del paso; «captura» → clip existente con ventana
 * dentro de su duración y, si lleva `fragmento`, el código real debajo; las escenas con material real quedan marcadas `lab` (el rótulo honesto de «prueba propia» lo pone el host).
 * Un «codigo» cuyas líneas no son de ningún fragmento real se sustituye por el fragmento del mismo orden y se anota. Pura (no muta el plan).
 */
export function resolverMaterial(plan: PlanEditorial, m: MaterialLab | undefined): ResolucionMaterial {
  const obs: string[] = [], corregir: string[] = [], errores: string[] = []; let usado = 0;
  const escenas = plan.escenas.map((e, i): PlanEscena => {
    const n = `escena ${i + 1} (${e.id})`, p = { ...(e.visual.p ?? {}) } as Record<string, any>;
    if (e.visual.tipo === "captura") {
      if (!m || !Object.keys(m.clips).length) { errores.push(`${n}: el visual «captura» necesita una captura real y este video no tiene ninguna`); return e; }
      const id = typeof p.clip === "string" && m.clips[p.clip] ? p.clip : Object.keys(m.clips)[0], c = m.clips[id];
      if (p.clip !== id) obs.push(`${n}: la captura «${p.clip}» no existe; se usó «${id}»`);
      let desde = Number(p.desde), hasta = Number(p.hasta);
      if (!Number.isFinite(desde) || desde < 0) desde = 0; if (!Number.isFinite(hasta) || hasta <= desde) hasta = Math.min(c.segundos, desde + 4);
      if (desde >= c.segundos) { obs.push(`${n}: «desde» ${desde} s pasa del final de la captura (${c.segundos} s): se usó el inicio`); desde = 0; hasta = Math.min(c.segundos, 4); }
      hasta = Math.min(hasta, c.segundos);
      const out: Record<string, any> = { ...p, clip: id, desde: r1(desde), hasta: r1(hasta), marco: p.marco === "consola" ? "consola" : "pantalla" };
      const fr = m.fragmentos.find(f => f.n === Number(p.fragmento));
      if (fr) { out.codigo = { titulo: fr.titulo, lineas: fr.lineas.slice(0, 6) }; usado++; } else delete out.codigo;
      delete out.fragmento;
      return { ...e, lab: true, visual: { tipo: "captura", p: out } };
    }
    if (e.visual.tipo === "codigo" && m?.fragmentos.length) {
      const pedido = m.fragmentos.find(f => f.n === Number(p.fragmento)), propias = Array.isArray(p.lineas) ? p.lineas.map(String) : [];
      let fr = pedido ?? fragmentoQueCalza(propias, m.fragmentos);
      if (!fr) { fr = m.fragmentos[Math.min(usado, m.fragmentos.length - 1)]; obs.push(`${n}: el código escrito no era de ningún paso real: el host puso el fragmento ${fr.n} («${fr.titulo}») que sí corrió`); }
      usado++;
      const resaltar = Array.isArray(p.resaltar) ? p.resaltar.filter((k: unknown) => Number.isInteger(k) && (k as number) >= 0 && (k as number) < fr!.lineas.length) : [];
      return { ...e, lab: true, visual: { tipo: "codigo", p: { titulo: `${fr.titulo.toLowerCase()} · paso ${fr.n}`, lineas: fr.lineas.slice(0, 12), /* el código real se empieza a tipear al entrar la escena y termina antes de que acabe: no espera al golpe de la voz */ inicio: 0.5, ...(resaltar.length ? { resaltar } : {}) } } };
    }
    return e;
  });
  return { plan: { ...plan, escenas }, observaciones: obs, corregir, errores };
}
