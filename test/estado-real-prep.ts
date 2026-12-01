/**
 * Prepara, en Node, lo que el banco del navegador (test/vista-estado-real.ts) muestra del ESTADO REAL copiado (respaldo de publicaciones.json + cadencia.json + estado mínimo):
 * carga la bandeja con la misma clase del host (RevisionesPublicacion, en memoria; nada se escribe), aplica la reparación al cargar SI esta versión la tiene (`repararHuerfanas`),
 * suma las piezas de la cola de cupos como las une el host (unificarPublicaciones) y guarda un JSON de vista: items + redes por bot + conexión de hoy (supuesto del banco).
 * Uso (lo lanza scripts/capturar-estado-real.mjs): node estado-real-prep.cjs <carpeta del respaldo> <estado-min.json> <salida.json>
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { RevisionesPublicacion, type ArchivoRevisiones } from "../src/runner/publicaciones";
import { unificarPublicaciones } from "../src/publicacionesUnificada";
import { redesDePlantilla, NOMBRES_REDES_VIDEO, type Publicacion, type RedVideo, type ConexionRed } from "../src/publicaciones";
import { flowsOf } from "../src/types";

async function main() {
  const [dir, minimo, salida] = process.argv.slice(2);
  const datos = JSON.parse(fs.readFileSync(path.join(dir, "publicaciones.json"), "utf8")) as Publicacion[];
  const cola = JSON.parse(fs.readFileSync(path.join(dir, "cadencia.json"), "utf8")) as { espera?: Array<Record<string, unknown>> };
  const est = JSON.parse(fs.readFileSync(minimo, "utf8")) as { templates: Array<{ id: string; version: number; name: string; steps: unknown[] }>; bots: Array<{ id: string; name: string; template?: { id: string; version: number } }> };
  let guardado = JSON.parse(JSON.stringify(datos)) as Publicacion[];
  const io: ArchivoRevisiones = { leer: async () => JSON.parse(JSON.stringify(guardado)), guardar: async x => { guardado = x; }, hash: async () => "h".repeat(64), copiar: async (_m, id, i) => `/${id}/${i}`, borrar: async () => undefined };
  const r = new RevisionesPublicacion(io, () => undefined, () => undefined);
  await r.cargar();
  const reparar = (r as unknown as { repararHuerfanas?: () => Promise<{ retiradas: string[]; enlazadas: string[] }> }).repararHuerfanas;
  const hecho = reparar ? await reparar.call(r) : undefined;
  const medio = (m: { archivo: string }) => `/__medio?f=${encodeURIComponent(m.archivo)}`;
  const items = r.lista().map(p => { const { carga: _c, huella: _h, ...v } = p as Publicacion; return { ...v, medios: v.medios.map(m => ({ ...m, src: m.archivo ? medio(m) : "" })) }; });
  const piezas = (cola.espera ?? []).filter(p => !["enviada", "descartada"].includes(String(p.estado))).map(p => ({ ...p, medios: ((p.medios as Array<{ archivo: string }>) ?? []).filter(m => m.archivo).map(m => ({ ...m, src: medio(m) })) }));
  const todos = unificarPublicaciones(items as never, piezas as never, () => ({ hora: "08:30", hasta: "09:30", manana: true }));
  const redes: Record<string, RedVideo[]> = {}, conexiones: Record<string, Partial<Record<RedVideo, ConexionRed>>> = {};
  for (const b of est.bots) {
    const t = est.templates.find(x => x.id === b.template?.id && x.version === b.template?.version);
    redes[b.id] = t ? redesDePlantilla(flowsOf(t as never).flatMap(f => f.steps)) : [];
    // SUPUESTO del banco (la conexión de HOY la calcula el host con las cuentas de la marca): todo conectado; TikTok de Bruno sin la privacidad elegida (su tarjeta no la trae)
    conexiones[b.id] = Object.fromEntries((Object.keys(NOMBRES_REDES_VIDEO) as RedVideo[]).map(red => [red, b.name === "Bruno" && red === "tiktok"
      ? { estado: "falta", motivo: "Falta la privacidad de TikTok en la tarjeta: elige una de las opciones que devuelve TikTok." } : { estado: "lista", cuenta: "TuCanal" }])) as never;
  }
  fs.writeFileSync(salida, JSON.stringify({ items: todos, redes, conexiones, reparacion: hecho ?? null, bots: est.bots.map(b => ({ id: b.id, nombre: b.name })) }));
  console.log(`${todos.length} registros (${piezas.length} de la cola) · reparación: ${hecho ? JSON.stringify(hecho) : "esta versión no la tiene"} → ${salida}`);
}
main().catch(e => { console.error(e); process.exit(1); });
