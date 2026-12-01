/**
 * CICLO DE CORRECCIONES DEL JUEZ POR PIEZA (2026-11-28, regla del autor): «mientras el juez tenga observaciones, que se ajuste solo 4 veces como máximo; si no,
 * que me lo muestre para decidir». Vale dentro de la corrida y para «Devolver al juez» / «Enviar ajustes del juez» de la ficha. Dobles de modelo, juez, voz y música;
 * el contador es el REAL (cicloJuez.ts) sobre una carpeta temporal y se relee desde OTRA instancia.
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { guionAnimatic, producir, type MotorVideo, type MontajePrevio, type Falla, type Biblia, type Secciones } from "../src/runner/produccion";
import { CiclosJuez, CorrectorPiezas, archivoCiclos, resumenCiclo, type DepsCorrector, type PedidoCorreccion } from "../src/runner/cicloJuez";
import { MAX_CORRECCIONES_JUEZ, motivoCorreccionesAgotadas } from "../src/runner/veredicto";
import { MAX_CORRECCIONES_MONTAJE } from "../src/runner/produccion/juezMontaje";
import { agruparPublicaciones } from "../webview/fichaPublicacion";
import { fichaHtml, indicadorCorreccion } from "../webview/publicaciones";
import type { PublicacionVista } from "../src/publicaciones";
import { bibliaLista } from "./fixtures-produccion";

const tmp = (p = "pradera-ciclo-") => fs.mkdtempSync(path.join(os.tmpdir(), p));
const GENERICA = { id: "obs-1", escena: 1, aplica: false, evidencia: "todo legible", edicion: "" };
const idDe = (x: string | { id: string }, i: number) => (typeof x === "string" ? `obs-${i + 2}` : x.id);
const editorial = (): Biblia & Secciones => { const b = bibliaLista(); b.serie = "homura-noticias"; return b; };
/** Motor doble: cuenta los cortes renderizados; la hoja mide movimiento y composición bien (lo único que decide es el juez). */
const motor = (renders: string[]): MotorVideo => ({ render: async (_g, archivo) => { renders.push(archivo); return { archivo, bytes: 100 }; }, hoja: async (_g, archivo) => ({ hoja: archivo, metricas: { movimiento: { ok: true }, reglas: [{ id: "composicion", ok: true }] } as never }) });
/** Juez doble: `observa(corte)` dice si ese corte sigue con la taza cortada en la escena 1 (falla del animador). */
const juezQue = (observa: (corte: number) => boolean, cortes: { n: number }) => async (archivo: string, _d: number[], notas: ReadonlyArray<string | { id: string }>) => {
  const corte = ++cortes.n, base = { archivo, sha256: `corte-${corte}` };
  if (!observa(corte)) return { ...base, estado: "apto" as const, hallazgos: [GENERICA, ...notas.map((x, i) => ({ id: idDe(x, i), escena: 1, aplica: false, evidencia: "ya se ve bien", edicion: "" }))] };
  return { ...base, estado: "editar" as const, hallazgos: [GENERICA, ...notas.map((x, i) => ({ id: idDe(x, i), escena: 1, aplica: true, campo: "composicion" as const, evidencia: "la taza sigue cortada contra el borde", que: "la taza sigue cortada contra el borde izquierdo", como_corregir: "mueve la taza al centro del cuadro", edicion: "mueve la taza al centro del cuadro" })),
    ...(notas.length ? [] : [{ id: "nuevo-1", escena: 1, aplica: true, campo: "composicion" as const, evidencia: "la taza queda cortada contra el borde", que: "la taza queda cortada contra el borde izquierdo", como_corregir: "mueve la taza al centro del cuadro", edicion: "mueve la taza al centro del cuadro" }])] };
};
const animador = (vistos: Array<{ escena?: number; corregir?: string[] }>) => async (spec: { escena?: number; corregir?: string[] }) => { vistos.push({ escena: spec.escena, corregir: spec.corregir }); return { ok: true, llamadas: 1, errores: [], codigo: `// escena ${spec.escena} v${vistos.length}` }; };

// ---------------------------------------------------------------- (a) y (b): el ciclo dentro de la corrida
test("(a) juez con observaciones 5 veces seguidas: exactamente 4 correcciones, «necesita tu revisión» con las fallas, nada listo para publicar", async () => {
  const dir = tmp(), ciclos = new CiclosJuez(archivoCiclos(dir)); await ciclos.cargar();
  const renders: string[] = [], vistos: Array<{ escena?: number }> = [], cortes = { n: 0 };
  assert.equal(MAX_CORRECCIONES_MONTAJE, MAX_CORRECCIONES_JUEZ, "un solo tope: el del montaje ES el de la pieza");
  const r = await producir(editorial(), guionAnimatic(editorial()), {
    out: path.join(dir, "video.mp4"), modelo: [], juez: { ve: true, nombre: "doble", llamar: async () => "" }, motor: motor(renders), animar: animador(vistos), juzgar: juezQue(() => true, cortes),
    correcciones: { usadas: 0, max: MAX_CORRECCIONES_JUEZ, alCorregir: async () => (await ciclos.contarAutomatica("can", "run-a")) !== undefined },
  });
  assert.equal(cortes.n, 5, "5 dictámenes con observaciones: el corte inicial y uno por cada corrección");
  assert.equal(vistos.length - 5, 4, "exactamente 4 correcciones del animador (las 5 primeras son la animación inicial)");
  assert.deepEqual(r.correcciones, { usadas: 4, max: 4, agotadas: true });
  assert.match(r.ajustesPendientes ?? "", /^Se agotaron las 4 correcciones: necesita tu revisión\. .*Fallas abiertas — Escena 1 \(composición\)/);
  assert.equal(r.fallasAbiertas?.length, 1); assert.equal(r.fallasAbiertas![0].donde.escena, 1); assert.equal(r.fallasAbiertas![0].donde.campo, "composicion");
  // el motor (engine.produccionEpisodio) cierra el ciclo así; con ajustesPendientes listoRevision=false: la pieza NO sigue a publicar
  await ciclos.cerrar("can", "run-a", "necesita-revision", r.fallasAbiertas);
  const res = ciclos.resumen("can", "run-a");
  assert.deepEqual([res.usadas, res.max, res.estado, res.siguiente, res.bloqueo], [4, 4, "necesita-revision", 5, undefined], "agotado el juez AUTÓNOMO, la persona sigue pudiendo devolver la pieza (2026-11-30)");
  assert.match(res.fallas[0], /^Escena 1 \(composición\): la taza/);
  // la ficha: «Corrección 4 de 4», devolución deshabilitada con el motivo, decisión de la persona y ningún canal publicable
  const vista: PublicacionVista = { id: "aj", bot: "Canelo", botId: "can", runId: "run-a", stepId: "principal/producir", tarjeta: "Producir", red: "Producción", destino: "Vista previa de la corrida", texto: "", titulo: "Pieza", at: "2026-11-28T10:00:00Z", estado: "ajustes", motivo: r.ajustesPendientes, medios: [{ tipo: "video", campo: "video", archivo: "v.mp4", src: "v.mp4", hash: "a".repeat(64) }], ciclo: res };
  const html = fichaHtml(agruparPublicaciones([vista])[0]);
  assert.match(html, /Vuelta 4 de 4 del juez · necesita tu revisión/);
  assert.match(html, /data-pub-juez-abrir="[^"]+"[^>]*>Devolver al juez<\/button>/, "la persona SIEMPRE puede devolver la pieza al juez");
  assert.match(html, /data-pub-ajustes-abrir="[^"]+"[^>]*>Enviar ajustes propuestos por el juez \(1\)<\/button>/);
  assert.match(html, /Dictamen del juez/); assert.doesNotMatch(html, /hasta que el juez la apruebe/);
  assert.match(html, /Aceptar y publicar igual/); assert.match(html, /Editar el video/); assert.match(html, /data-pub-reject-ficha="aj">Rechazar/);
  assert.doesNotMatch(html, /data-pub-todos=/, "los canales sueltos no se ofrecen: se publica con «Aceptar y publicar igual»");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("(b) juez limpio a la segunda: 1 corrección y sigue el flujo normal (sin ajustes pendientes)", async () => {
  const dir = tmp(), ciclos = new CiclosJuez(archivoCiclos(dir)); await ciclos.cargar();
  const vistos: Array<{ escena?: number }> = [], cortes = { n: 0 };
  const r = await producir(editorial(), guionAnimatic(editorial()), {
    out: path.join(dir, "video.mp4"), modelo: [], juez: { ve: true, nombre: "doble", llamar: async () => "" }, motor: motor([]), animar: animador(vistos), juzgar: juezQue(c => c === 1, cortes),
    correcciones: { alCorregir: async () => (await ciclos.contarAutomatica("can", "run-b")) !== undefined },
  });
  assert.equal(cortes.n, 2); assert.equal(vistos.length - 5, 1);
  assert.equal(r.ajustesPendientes, undefined); assert.deepEqual(r.correcciones, { usadas: 1, max: 4, agotadas: false }); assert.equal(r.fallasAbiertas, undefined);
  assert.equal(ciclos.ver("can", "run-b")?.usadas, 1);
  assert.equal(indicadorCorreccion(resumenCiclo(ciclos.ver("can", "run-b"))).includes("Vuelta 1 de 4 del juez"), true);
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---------------------------------------------------------------- (c), (d), (g), (h): relanzar desde la ficha
function corrector(ciclos: CiclosJuez, o: Partial<DepsCorrector> & { corriendo?: () => boolean } = {}) {
  const lanzadas: PedidoCorreccion[] = []; let soltar: () => void = () => undefined;
  const deps: DepsCorrector = { corriendo: o.corriendo ?? (() => false), bloqueo: o.bloqueo ?? (() => undefined), retomable: o.retomable ?? (async () => undefined),
    lanzar: o.lanzar ?? (p => { lanzadas.push(p); return new Promise<void>(res => { soltar = res; }); }) };
  // las relanzadas parten DESPUÉS de una escritura al disco (ciclos.marcar): se anota cada escritura para esperarla, no un tiempo fijo
  const marcar = ciclos.marcar.bind(ciclos);
  (ciclos as { marcar: typeof marcar }).marcar = (...a: Parameters<typeof marcar>) => { const p = marcar(...a); escrituras.push(p); return p; };
  return { c: new CorrectorPiezas(ciclos, deps), lanzadas, terminar: () => soltar() };
}
const escrituras: Promise<unknown>[] = [];
/** Espera DETERMINISTA: todas las escrituras del contador en curso y lo que encadenan (vaciado de microtareas), hasta que no aparezcan nuevas. */
const espera = async () => { for (;;) { const n = escrituras.length; await Promise.allSettled(escrituras); await new Promise(r => setImmediate(r)); if (escrituras.length === n) return; } };

test("(c) devolución manual relanza UNA vez; el doble clic (dos mensajes a la vez) no duplica ni descuenta dos veces", async () => {
  const dir = tmp(), ciclos = new CiclosJuez(archivoCiclos(dir)); await ciclos.cargar();
  const { c, lanzadas, terminar } = corrector(ciclos);
  const pedido = { botId: "can", runId: "run-c", origen: "persona" as const, texto: "en la escena 3 el subtítulo tapa la cara" };
  const n = ciclos.resumen("can", "run-c").siguiente!;
  const [a, b] = await Promise.all([c.pedir({ ...pedido, n }), c.pedir({ ...pedido, n })]);
  assert.deepEqual([a.estado, b.estado].sort(), ["duplicada", "lanzada"]);
  assert.equal(lanzadas.length, 1); assert.equal(lanzadas[0].texto, pedido.texto); assert.equal(lanzadas[0].n, 1);
  assert.equal(ciclos.ver("can", "run-c")?.usadas, 1, "un clic = una vuelta");
  assert.match(ciclos.resumen("can", "run-c").bloqueo ?? "", /en curso/, "mientras corre, la ficha deshabilita la devolución");
  assert.equal(ciclos.resumen("can", "run-c").siguiente, undefined, "con la relanzada en curso la ficha (y runner.pedirCorreccion) no tienen número que pedir: un tercer clic se rechaza");
  assert.equal(lanzadas.length, 1);
  terminar(); await espera();
  assert.equal(ciclos.ver("can", "run-c")?.vueltas[0].estado, "hecha"); assert.equal(ciclos.resumen("can", "run-c").siguiente, 2);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("(d) la quinta devolución de la PERSONA se atiende: el tope de 4 acota al juez autónomo, no al autor (2026-11-30)", async () => {
  const dir = tmp(), ciclos = new CiclosJuez(archivoCiclos(dir)); await ciclos.cargar();
  for (let i = 0; i < 3; i++) await ciclos.contarAutomatica("can", "run-d");        // 3 automáticas dentro de la corrida
  const { c, lanzadas, terminar } = corrector(ciclos);
  const cuarta = await c.pedir({ botId: "can", runId: "run-d", n: 4, origen: "juez", texto: "Escena 2 (visual): el cable sale del cuadro." });
  assert.equal(cuarta.estado, "lanzada"); terminar(); await espera();
  assert.equal(await ciclos.contarAutomatica("can", "run-d"), undefined, "el juez AUTÓNOMO no pasa de 4");
  const quinta = await c.pedir({ botId: "can", runId: "run-d", n: 5, origen: "persona", texto: "otra vez" });
  assert.equal(quinta.estado, "lanzada"); assert.equal(lanzadas.length, 2); assert.equal(ciclos.ver("can", "run-d")?.usadas, 5);
  assert.equal(ciclos.resumen("can", "run-d").bloqueo, "Hay una corrección en curso.", "solo se apaga mientras corre la devolución, y la ficha lo dice");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("(e) el contador sobrevive a recrear las instancias: se relee desde OTRA instancia; lo que corría queda interrumpido y se reintenta sin descontar", async () => {
  const dir = tmp(), uno = new CiclosJuez(archivoCiclos(dir)); await uno.cargar();
  await uno.contarAutomatica("can", "run-e"); await uno.contarAutomatica("can", "run-e");
  const p = await uno.pedirManual({ botId: "can", runId: "run-e", n: 3, origen: "juez", texto: "Escena 2 (visual): corte." });
  assert.deepEqual(p, { ok: true, n: 3, reintento: false });
  // «reinicio de VS Code»: otra instancia lee el archivo
  const crudo = JSON.parse(fs.readFileSync(path.join(dir, "ciclos-juez.json"), "utf8"));
  assert.equal(crudo[0].usadas, 3); assert.equal(crudo[0].vueltas[2].estado, "corriendo");
  const dos = new CiclosJuez(archivoCiclos(dir)); await dos.cargar();
  const visto = dos.ver("can", "run-e")!;
  assert.equal(visto.usadas, 3, "no se pierde"); assert.deepEqual(visto.vueltas.map(v => [v.n, v.origen, v.estado]), [[1, "auto", "hecha"], [2, "auto", "hecha"], [3, "juez", "interrumpida"]]);
  assert.equal(dos.resumen("can", "run-e").siguiente, 3, "la ficha ofrece reintentar la vuelta interrumpida con SU número");
  assert.deepEqual(await dos.pedirManual({ botId: "can", runId: "run-e", n: 3, origen: "juez", texto: "Escena 2 (visual): corte." }), { ok: true, n: 3, reintento: true });
  const tres = new CiclosJuez(archivoCiclos(dir)); await tres.cargar();
  assert.equal(tres.ver("can", "run-e")!.usadas, 3, "el reintento no descontó otra vuelta (releído desde una tercera instancia)");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("(g) con el bot corriendo se encola UNA sola relanzada; al terminar parte; detener el bot cancela la cola y devuelve el cupo", async () => {
  const dir = tmp(), ciclos = new CiclosJuez(archivoCiclos(dir)); await ciclos.cargar();
  let ocupado = true;
  const { c, lanzadas, terminar } = corrector(ciclos, { corriendo: () => ocupado });
  const a = await c.pedir({ botId: "can", runId: "run-g", n: 1, origen: "persona", texto: "revisa el final" });
  assert.equal(a.estado, "en-cola"); assert.match(a.motivo, /queda en cola/);
  const b = await c.pedir({ botId: "can", runId: "run-g", n: 2, origen: "persona", texto: "y el ritmo" });
  assert.equal(b.estado, "duplicada"); assert.equal(ciclos.ver("can", "run-g")?.usadas, 1, "la segunda no descuenta");
  assert.equal(lanzadas.length, 0);
  ocupado = false; c.alTerminar("can"); await espera();
  assert.equal(lanzadas.length, 1); assert.equal(lanzadas[0].texto, "revisa el final");
  terminar(); await espera();
  // cancelar: otra en cola y la persona detiene el bot → no gasta
  ocupado = true;
  const d = await c.pedir({ botId: "can", runId: "run-g", n: 2, origen: "persona", texto: "otra" });
  assert.equal(d.estado, "en-cola"); assert.equal(ciclos.ver("can", "run-g")?.usadas, 2);
  assert.equal(await c.cancelar("can"), true);
  assert.equal(ciclos.ver("can", "run-g")?.usadas, 1, "la vuelta cancelada en cola devuelve su cupo");
  ocupado = false; c.alTerminar("can"); await espera(); assert.equal(lanzadas.length, 1, "la cola cancelada no parte");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("(h) sin artefactos para retomar: respaldo (no relanza ni descuenta); marca archivada corta antes de gastar", async () => {
  const dir = tmp(), ciclos = new CiclosJuez(archivoCiclos(dir)); await ciclos.cargar();
  const sin = corrector(ciclos, { retomable: async () => "Se borraron artefactos de la corrida (montaje-previo.json)." });
  const r = await sin.c.pedir({ botId: "can", runId: "run-h", n: 1, origen: "juez", texto: "Escena 2 (visual): corte." });
  assert.equal(r.estado, "respaldo"); assert.match(r.motivo, /montaje-previo\.json/);
  assert.equal(sin.lanzadas.length, 0); assert.equal(ciclos.ver("can", "run-h")?.usadas ?? 0, 0);
  let retomableLlamado = false;
  const arch = corrector(ciclos, { bloqueo: () => "La marca «Acme» está archivada: no se corrige la pieza.", retomable: async () => { retomableLlamado = true; return undefined; } });
  const x = await arch.c.pedir({ botId: "can", runId: "run-h", n: 1, origen: "persona", texto: "nota" });
  assert.equal(x.estado, "rechazada"); assert.match(x.motivo, /archivada/); assert.equal(retomableLlamado, false, "corta antes de mirar o gastar nada");
  assert.equal(arch.lanzadas.length, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---------------------------------------------------------------- (f): retomar rehace solo lo señalado
test("(f) retomar con los ajustes del juez: no resintetiza voces sin cambio, no recompone la música, solo re-anima la escena señalada y el juez verifica UNA vez", async () => {
  const dir = tmp(), b = editorial();
  const sintetizadas: string[] = [], cacheVoz = new Map<string, number>(); let musica = 0; const memoPartituras = new Set<string>();
  const audio = {
    voz: async (lineas: Array<{ texto: string; voz?: string }>) => {
      // doble de voice.ts con caché por línea: solo paga la línea cuyo texto y voz no están en la caché
      let nuevas = 0, reusadas = 0;
      const duraciones = lineas.map(l => { const k = `${l.voz ?? ""}|${l.texto}`; if (!cacheVoz.has(k)) { cacheVoz.set(k, 1 + l.texto.length / 40); sintetizadas.push(l.texto); nuevas++; } else reusadas++; return cacheVoz.get(k)!; });
      return { archivos: lineas.map((_, i) => path.join(dir, `voz-${i}.wav`)), duraciones, sintetizadas: nuevas, reutilizadas: reusadas };
    },
    musica: async (p: { partitura: { chunks: unknown } }) => { const k = JSON.stringify(p.partitura.chunks); if (!memoPartituras.has(k)) { memoPartituras.add(k); musica++; } return { archivo: path.join(dir, "musica.mp3") }; },
  };
  // corrida original: el juez observa la escena 2 (visual) y ya no queda presupuesto para juzgar otra corrección → la pieza queda con ajustes
  const juezOriginal = async (archivo: string) => ({ archivo, sha256: "original", estado: "editar" as const, hallazgos: [GENERICA, { id: "nuevo-1", escena: 2, aplica: true, campo: "visual" as const, evidencia: "el cable sale del cuadro", que: "el cable sale del cuadro a los 6 s", como_corregir: "mete el cable dentro del cuadro", edicion: "mete el cable dentro del cuadro" }] });
  const vistos1: Array<{ escena?: number }> = [];
  const r1 = await producir(b, guionAnimatic(b), { out: path.join(dir, "video.mp4"), modelo: [], audio: audio as never, juez: { ve: true, nombre: "doble", llamar: async () => "" }, motor: motor([]), animar: animador(vistos1), juzgar: juezOriginal as never, puedeJuzgar: () => false });
  assert.match(r1.ajustesPendientes ?? "", /presupuesto para juzgar/); assert.equal(vistos1.length, 5);
  const N = b.escenas.escenas.length, sintetizadasOriginal = sintetizadas.length, musicaOriginal = musica;
  assert.equal(sintetizadasOriginal, N); assert.equal(musicaOriginal, 1);
  // el motor guarda el montaje junto a la biblia; la relanzada lo LEE del disco (ciclo completo: guardar → releer → retomar)
  fs.writeFileSync(path.join(dir, "montaje-previo.json"), JSON.stringify(r1.montajePrevio));
  const previo = JSON.parse(fs.readFileSync(path.join(dir, "montaje-previo.json"), "utf8")) as MontajePrevio;
  assert.equal(previo.firmas.length, N); assert.equal(previo.escenas.length, N);
  const fallas: Falla[] = r1.fallasAbiertas!;
  assert.deepEqual(fallas.map(f => [f.donde.escena, f.donde.campo, f.responsable]), [[2, "visual", "animador"]]);
  // relanzada: «Enviar ajustes del juez» (vuelta 1, ya descontada por el clic)
  const vistos2: Array<{ escena?: number; corregir?: string[] }> = [], renders: string[] = [], juzgados: string[] = [];
  const r2 = await producir(b, guionAnimatic(b), {
    out: path.join(dir, "video.mp4"), modelo: [], audio: audio as never, juez: { ve: true, nombre: "doble", llamar: async () => "" }, motor: motor(renders), animar: animador(vistos2),
    juzgar: (async (archivo: string, _d: number[], notas: ReadonlyArray<string | { id: string }>) => { juzgados.push(archivo); return { archivo, sha256: "corregido", estado: "apto", hallazgos: [GENERICA, ...notas.map((x, i) => ({ id: idDe(x, i), escena: 2, aplica: false, evidencia: "el cable ya está dentro", edicion: "" }))] }; }) as never,
    fallasPendientes: fallas, saltarPrimerJuicio: true, previo, correcciones: { usadas: 0, max: MAX_CORRECCIONES_JUEZ, primeraPagada: true, alCorregir: () => { throw new Error("la primera vuelta ya la pagó el clic"); } },
  });
  assert.deepEqual(vistos2.map(v => v.escena), [2], "solo la escena señalada vuelve al animador; las otras 4 se reutilizan del montaje anterior");
  assert.deepEqual(vistos2[0].corregir, ["mete el cable dentro del cuadro"]);
  assert.equal(sintetizadas.length, sintetizadasOriginal, "ninguna línea de voz se resintetiza (el texto no cambió)");
  assert.equal(musica, musicaOriginal, "la música no se recompone");
  assert.equal(juzgados.length, 1, "el juez no vuelve a juzgar el montaje viejo: verifica solo el corte corregido");
  assert.deepEqual(renders.map(x => path.basename(x)), ["video-v2.mp4"], "el corte nuevo no pisa el video original");
  assert.equal(r2.ajustesPendientes, undefined); assert.deepEqual(r2.correcciones, { usadas: 1, max: 4, agotadas: false }); assert.equal(r2.fallasResueltas, 1);
  assert.ok(r2.audio.cache && r2.audio.cache.voz.sintetizadas === 0, JSON.stringify(r2.audio.cache));
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---------------------------------------------------------------- 2026-11-28 ronda 2 (QA): el contador falla SEGURO
test("(f) contador corrupto: se aparta (no se pisa), se avisa una vez y las piezas con veredictos previos quedan «necesita tu revisión», sin vueltas de regalo", async () => {
  const dir = tmp(), uno = new CiclosJuez(archivoCiclos(dir)); await uno.cargar();
  await uno.contarAutomatica("can", "run-f"); await uno.contarAutomatica("can", "run-f");   // 2 gastadas…
  const file = path.join(dir, "ciclos-juez.json"); fs.writeFileSync(file, fs.readFileSync(file, "utf8").slice(0, 40));   // …y el archivo queda a medias
  const avisos: string[] = [];
  const dos = new CiclosJuez(archivoCiclos(dir, () => new Date("2026-11-28T10:20:30.456Z")), {
    aviso: t => avisos.push(t),
    piezasConHistorial: async () => [{ botId: "can", runId: "run-f", enAjustes: true }, { botId: "can", runId: "run-f", enAjustes: true }, { botId: "otro", runId: "run-g", enAjustes: true }, { botId: "can", runId: "run-publicada" }],
  });
  await dos.cargar();
  const aparte = path.join(dir, "ciclos-juez.corrupto-2026-11-28T10-20-30-456Z.json");
  assert.ok(fs.existsSync(aparte), "el archivo dañado se guarda aparte con la fecha"); assert.equal(fs.readFileSync(aparte, "utf8").length, 40, "intacto: no se pisó");
  assert.equal(avisos.length, 1, "se avisa UNA vez"); assert.match(avisos[0], /dañado[\s\S]*ciclos-juez\.corrupto-2026-11-28T10-20-30-456Z\.json[\s\S]*2 pieza\(s\)[\s\S]*necesita tu revisión/);
  for (const [b, r] of [["can", "run-f"], ["otro", "run-g"]]) {
    const res = dos.resumen(b, r);
    assert.deepEqual([res.usadas, res.max, res.estado, res.siguiente, res.bloqueo], [4, 4, "necesita-revision", 5, undefined], "agotado el juez AUTÓNOMO, la persona sigue pudiendo devolver la pieza (2026-11-30)");
    assert.equal(await dos.contarAutomatica(b, r), undefined, "ninguna vuelta automática de regalo");
    const m = await dos.pedirManual({ botId: b, runId: r, n: 5, origen: "persona", texto: "otra" });
    assert.equal(m.ok, true, "la persona sí puede devolverla: el contador perdido no la bloquea");
  }
  assert.equal(dos.resumen("can", "run-publicada").siguiente, 1, "una pieza que no espera ajustes no queda agotada");
  // una pieza NUEVA (sin veredictos previos) sí parte de cero
  assert.equal(await dos.contarAutomatica("can", "run-nueva"), 1);
  // lo persistido se relee desde OTRA instancia: sigue agotada
  const tres = new CiclosJuez(archivoCiclos(dir)); await tres.cargar();
  assert.equal(tres.resumen("can", "run-f").estado, "corrigiendo", "la devolución de la persona (vuelta 5) quedó en curso y persistida"); assert.equal(tres.resumen("can", "run-f").siguiente, 5); assert.equal(tres.ver("can", "run-nueva")!.usadas, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("(g) archivo ausente: instalación nueva = 0 normal (sin aviso); borrado con piezas ya juzgadas = perdido (agotadas)", async () => {
  const nueva = tmp(), avisos: string[] = [];
  const a = new CiclosJuez(archivoCiclos(nueva), { aviso: t => avisos.push(t), piezasConHistorial: async () => [] }); await a.cargar();
  assert.deepEqual(avisos, []); assert.equal(a.resumen("can", "run-1").siguiente, 1); assert.equal(await a.contarAutomatica("can", "run-1"), 1);
  const borrada = tmp(), b = new CiclosJuez(archivoCiclos(borrada), { aviso: t => avisos.push(t), piezasConHistorial: async () => [{ botId: "can", runId: "run-vieja", enAjustes: true }] }); await b.cargar();
  assert.equal(avisos.length, 1); assert.equal(b.resumen("can", "run-vieja").siguiente, 5); assert.equal(await b.contarAutomatica("can", "run-vieja"), undefined);
  assert.equal(await b.contarAutomatica("can", "run-otra"), 1, "una pieza sin historial sigue normal");
  for (const d of [nueva, borrada]) fs.rmSync(d, { recursive: true, force: true });
});

test("(g2) actualizar desde una versión sin contador no agota la bandeja, y repara las agotadas sintéticas que dejó la versión anterior", async () => {
  const dir = tmp(), avisos: string[] = [];
  const bandeja = [{ botId: "hom", runId: "publicada" }, { botId: "hom", runId: "pendiente" }, { botId: "hom", runId: "en-ajustes", enAjustes: true }];
  const a = new CiclosJuez(archivoCiclos(dir), { aviso: t => avisos.push(t), piezasConHistorial: async () => bandeja }); await a.cargar();
  assert.equal(a.resumen("hom", "publicada").siguiente, 1); assert.equal(a.resumen("hom", "pendiente").siguiente, 1);
  assert.equal(a.resumen("hom", "en-ajustes").estado, "necesita-revision"); assert.equal(avisos.length, 1); assert.match(avisos[0], /1 pieza\(s\) que esperaban ajustes/);
  // lo que dejó 0.36.22: TODA la bandeja agotada, sin vueltas ni carpeta
  const sintetica = (runId: string) => ({ pieza: "hom|" + runId, botId: "hom", runId, usadas: 4, max: 4, vueltas: [], estado: "necesita-revision", fallas: [], at: "2026-11-28T00:00:00.000Z" });
  const real = { ...sintetica("con-vueltas"), vueltas: [{ n: 1, origen: "auto", at: "2026-11-28T00:00:00.000Z", estado: "hecha" }, { n: 2, origen: "auto", at: "x", estado: "hecha" }, { n: 3, origen: "auto", at: "x", estado: "hecha" }, { n: 4, origen: "auto", at: "x", estado: "hecha" }] };
  fs.writeFileSync(path.join(dir, "ciclos-juez.json"), JSON.stringify([sintetica("publicada"), sintetica("pendiente"), sintetica("en-ajustes"), real]));
  const b = new CiclosJuez(archivoCiclos(dir), { aviso: t => avisos.push(t), piezasConHistorial: async () => bandeja }); await b.cargar();
  assert.equal(b.ver("hom", "publicada"), undefined, "reparada"); assert.equal(b.ver("hom", "pendiente"), undefined, "reparada");
  assert.equal(b.resumen("hom", "en-ajustes").estado, "necesita-revision", "la que espera ajustes sigue agotada");
  assert.equal(b.resumen("hom", "con-vueltas").usadas, 4, "una agotada REAL (con vueltas) no se toca"); assert.equal(avisos.length, 1, "reparar no avisa de nuevo");
  // releído desde otra instancia
  const c = new CiclosJuez(archivoCiclos(dir)); await c.cargar();
  assert.equal(c.ver("hom", "publicada"), undefined); assert.equal(c.ver("hom", "con-vueltas")!.usadas, 4);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("(h) escritura atómica: un temporal a medias nunca reemplaza al archivo y no queda basura tras guardar", async () => {
  const dir = tmp(), io = archivoCiclos(dir), ciclos = new CiclosJuez(io); await ciclos.cargar();
  await ciclos.contarAutomatica("can", "run-h");
  fs.writeFileSync(path.join(dir, `ciclos-juez.json.${process.pid}.tmp`), "{basura a medi");   // un cierre de VS Code a medias dejó un temporal
  const otra = new CiclosJuez(archivoCiclos(dir)); await otra.cargar();
  assert.equal(otra.ver("can", "run-h")!.usadas, 1, "se lee el archivo bueno, no el temporal");
  await otra.contarAutomatica("can", "run-h");
  assert.deepEqual(fs.readdirSync(dir).sort(), ["ciclos-juez.json"], "el temporal se consumió en el rename");
  assert.equal((await io.leer()).items[0].usadas, 2);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("N1: «Editar el video» cierra el ciclo de la pieza: lo interrumpido deja de reintentarse gratis y queda el estado y lo que el juez sigue observando", async () => {
  const dir = tmp(), uno = new CiclosJuez(archivoCiclos(dir)); await uno.cargar();
  await uno.contarAutomatica("can", "run-n1"); await uno.pedirManual({ botId: "can", runId: "run-n1", n: 2, origen: "juez", texto: "Escena 2 (visual): corte." });   // la 2 queda corriendo…
  const dos = new CiclosJuez(archivoCiclos(dir)); await dos.cargar();                                                                                         // …y se cierra el IDE: interrumpida
  assert.equal(dos.resumen("can", "run-n1").siguiente, 2, "antes: se reintenta la 2 sin descontar");
  const falla: Falla = { id: "f1", donde: { escena: 2, campo: "visual" }, que: "el cable sale del cuadro", como_corregir: "mételo", responsable: "animador" };
  await dos.cerrarPorEdicion("can", "run-n1", "corrigiendo", [falla]);
  const tres = new CiclosJuez(archivoCiclos(dir)); await tres.cargar();      // releído desde OTRA instancia
  const v = tres.ver("can", "run-n1")!;
  assert.deepEqual(v.vueltas.map(x => [x.n, x.estado]), [[1, "hecha"], [2, "hecha"]]); assert.equal(v.usadas, 2, "no gasta vuelta: el corte lo trajo la persona");
  assert.equal(tres.resumen("can", "run-n1").siguiente, 3, "ya no hay vuelta interrumpida que reintentar gratis");
  assert.match(tres.resumen("can", "run-n1").fallas[0], /^Escena 2 \(visual\): el cable sale del cuadro/);
  assert.equal((await tres.pedirManual({ botId: "can", runId: "run-n1", n: 2, origen: "juez", texto: "x" })).ok, false, "reintentar la 2 gratis ya no se puede");
  await tres.cerrarPorEdicion("can", "run-n1", "limpia", []); assert.deepEqual([tres.resumen("can", "run-n1").estado, tres.resumen("can", "run-n1").fallas], ["limpia", []]);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("(h) estado → botones habilitados (2026-11-30): una pieza en ajustes SIEMPRE se puede aceptar igual, rechazar y devolver al juez; solo se apaga la devolución mientras corre otra", () => {
  const vista = (ciclo?: PublicacionVista["ciclo"]): PublicacionVista => ({ id: "aj", bot: "Canelo", botId: "can", runId: "run-h", stepId: "principal/producir", tarjeta: "Producir", red: "Producción", destino: "Vista previa de la corrida", texto: "", titulo: "Pieza", at: "2026-11-30T10:00:00Z", estado: "ajustes", motivo: "Evidencia visual insuficiente: no se ve el orden temporal.", medios: [{ campo: "video", tipo: "video", archivo: "v.mp4", src: "v.mp4", hash: "a".repeat(64) }], ...(ciclo ? { ciclo } : {}) });
  const base = { usadas: 0, max: 4, estado: "corrigiendo" as const, enCola: false, corriendo: false, fallas: [] as string[], vueltas: [] as Array<{ n: number; origen: string; estado: string }> };
  const botones = (html: string) => Object.fromEntries([...html.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)].map(m => [m[2].trim(), !/\bdisabled\b/.test(m[1])]));
  const casos: Array<[string, PublicacionVista["ciclo"] | undefined, { juez: boolean }]> = [
    ["sin contador (pieza de una versión anterior)", undefined, { juez: true }],
    ["agotada por el juez autónomo (4 de 4)", { ...base, usadas: 4, estado: "necesita-revision", siguiente: 5, vueltas: [{ n: 1, origen: "auto", estado: "hecha" }, { n: 2, origen: "auto", estado: "hecha" }] }, { juez: true }],
    ["devolución en curso", { ...base, usadas: 5, corriendo: true, bloqueo: "Hay una corrección en curso." }, { juez: false }],
  ];
  for (const [nombre, ciclo, esperado] of casos) {
    const html = fichaHtml(agruparPublicaciones([vista(ciclo)])[0]), b = botones(html);
    assert.equal(b["Aceptar y publicar igual"], true, nombre + ": aceptar igual"); assert.equal(b["Rechazar"], true, nombre + ": rechazar"); assert.equal(b["Devolver al juez"], esperado.juez, nombre + ": devolver al juez");
    assert.doesNotMatch(html, /hasta que el juez la apruebe/, nombre); assert.match(html, /Dictamen del juez/, nombre);
  }
  const html = fichaHtml(agruparPublicaciones([vista(casos[1][1])])[0]); assert.match(html, /El juez corrigió 4 veces: vuelta 1 \(automática, terminó\); vuelta 2 \(automática, terminó\)/); assert.match(html, /Evidencia visual insuficiente/);
  assert.match(fichaHtml(agruparPublicaciones([vista({ ...base, usadas: 5, corriendo: true, bloqueo: "Hay una corrección en curso." })])[0]), /Vuelta 5 de 4 del juez · corrección en curso/, "la ficha dice que la devolución está en curso");
});
