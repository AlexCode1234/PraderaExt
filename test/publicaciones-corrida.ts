import { test } from "node:test";
import { strict as a } from "node:assert";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { createHash } from "node:crypto";
import { RevisionesPublicacion, RevisionPendiente, archivoRevisiones, type ArchivoRevisiones } from "../src/runner/publicaciones";
import { leerPunto, dirDeBot } from "../src/runner/retomar";
import { estadoDeRed, textoDeCanal, tieneCuerpo, type BorradorPublicacion, type Publicacion } from "../src/publicaciones";
import { agruparPublicaciones } from "../webview/fichaPublicacion";
import { canalesDeFicha, fichaHtml, planPublicarTodos } from "../webview/publicaciones";

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
function mundo(inicial: Publicacion[] = []) {
  let guardado = clone(inicial);
  const io: ArchivoRevisiones = { leer: async () => clone(guardado), guardar: async x => { guardado = clone(x); }, hash: async () => "h".repeat(64), copiar: async (m, id, i) => `C:/rev/${id}/${i}.mp4`, borrar: async () => undefined };
  return { r: new RevisionesPublicacion(io), io, get guardado() { return guardado; } };
}
const REDES = ["LinkedIn", "Instagram", "TikTok", "Threads", "YouTube"] as const;
const borrador = (red: string, runId = "corrida-1"): BorradorPublicacion => ({ botId: "canelo", bot: "Canelo", runId, stepId: "principal/li-" + red.toLowerCase(), tarjeta: "Publicar en " + red, red, destino: "Perfil", texto: "Texto completo de la pieza para " + red + " con cuerpo suficiente", titulo: "Kubernetes v1.38", carga: { video: "C:/media/v.mp4", texto: "x" }, medios: [{ campo: "video", archivo: "C:/media/v.mp4", tipo: "video", hash: "h".repeat(64) }] } as unknown as BorradorPublicacion);
/** Una corrida con redes en paralelo: cada una deja SU revisión pendiente (el motor captura solo una). */
async function corridaParalela(m: ReturnType<typeof mundo>, redes: readonly string[] = REDES, runId = "corrida-1") { for (const red of redes) await a.rejects(m.r.preparar(borrador(red, runId)), RevisionPendiente); }

test("corrida con 4 revisiones paralelas: las 4 quedan enlazadas al mismo punto; las de otra corrida no", async () => {
  const m = mundo(); await corridaParalela(m, ["Instagram", "TikTok", "Threads", "YouTube"]); await corridaParalela(m, ["TikTok"], "otra-corrida");
  const primera = m.r.lista().find(p => p.red === "Instagram")!; await m.r.vincular(primera.id, true, "punto-A");          // lo que hacía el motor: solo la capturada
  a.deepEqual(m.r.lista().filter(p => p.retomable).map(p => p.red), ["Instagram"], "antes: solo Instagram");
  const ids = await m.r.vincularCorrida("canelo", "corrida-1", true, "punto-A");
  a.equal(ids.length, 4); for (const p of m.r.lista().filter(p => p.runId === "corrida-1")) a.deepEqual([p.retomable, p.puntoId], [true, "punto-A"], p.red);
  const ajena = m.r.lista().find(p => p.runId === "otra-corrida")!; a.equal(ajena.retomable, undefined); a.equal(ajena.puntoId, undefined);
  for (const p of m.r.lista().filter(p => p.runId === "corrida-1")) await m.r.decidir(p.id, true);   // ya se pueden aprobar todas
});
test("aprobar una red no borra el punto mientras otras de la corrida sigan vivas; sin vivas ya se puede borrar", async () => {
  const m = mundo(); await corridaParalela(m, ["Instagram", "TikTok", "Threads"]); await m.r.vincularCorrida("canelo", "corrida-1", true, "punto-A");
  const tt = m.r.lista().find(p => p.red === "TikTok")!;
  a.equal(m.r.hayVivasConPunto("canelo", "punto-A"), true);
  await m.r.decidir(tt.id, true); await m.r.terminar(tt.id, undefined, '{"url":"https://t.test/1"}');
  a.equal(m.r.hayVivasConPunto("canelo", "punto-A"), true, "quedan Instagram y Threads: el punto se conserva (engine.ts no lo borra)");
  for (const p of m.r.lista().filter(p => p.estado === "pendiente")) await m.r.decidir(p.id, false);
  a.equal(m.r.hayVivasConPunto("canelo", "punto-A"), false); a.equal(m.r.hayVivasConPunto("otro-bot", "punto-A"), false);
});
test("tras retomar, la corrida vuelve a quedar pendiente en las demás redes y TODAS pasan al punto nuevo", async () => {
  const m = mundo(); await corridaParalela(m, ["Instagram", "TikTok", "Threads"]); await m.r.vincularCorrida("canelo", "corrida-1", true, "punto-A");
  const tt = m.r.lista().find(p => p.red === "TikTok")!; await m.r.decidir(tt.id, true); await m.r.terminar(tt.id, undefined, "{}");
  const ids = await m.r.vincularCorrida("canelo", "corrida-1", true, "punto-B");        // la retomada falló de nuevo con las otras pendientes: punto nuevo
  a.equal(ids.length, 2); a.deepEqual(m.r.lista().filter(p => p.estado === "pendiente").map(p => p.puntoId), ["punto-B", "punto-B"]); a.equal(m.r.lista().find(p => p.red === "TikTok")!.estado, "publicada");
  await m.r.vincularCorrida("canelo", "corrida-1", false);
  a.match(m.r.lista().find(p => p.red === "Instagram")!.motivo!, /no pudo guardar dónde iba/);
});
test("reparación al cargar: una pendiente sin punto se enlaza al de su hermana si ese punto existe; si no existe, no", async () => {
  const m = mundo(); await corridaParalela(m, ["Instagram", "TikTok", "YouTube"]); await corridaParalela(m, ["TikTok", "Instagram"], "vieja");
  await m.r.vincular(m.r.lista().find(p => p.red === "Instagram" && p.runId === "corrida-1")!.id, true, "punto-A");
  await m.r.vincular(m.r.lista().find(p => p.red === "Instagram" && p.runId === "vieja")!.id, true, "punto-borrado");
  const hechos = await m.r.repararEnlaces(async (_b, p) => p === "punto-A");
  a.equal(hechos.length, 2); a.deepEqual(m.r.lista().filter(p => p.runId === "corrida-1").map(p => [p.red, p.retomable, p.puntoId]), [["Instagram", true, "punto-A"], ["TikTok", true, "punto-A"], ["YouTube", true, "punto-A"]]);
  a.equal(m.r.lista().find(p => p.red === "TikTok" && p.runId === "vieja")!.retomable, undefined, "su punto ya no existe: no se inventa un enlace");
  a.deepEqual(await m.r.repararEnlaces(async (_b, p) => p === "punto-A"), [], "idempotente");
});
test("pieza sin punto de control (corrida vieja): el canal ofrece «Publicar igual», no un botón mudo; reciente sigue esperando", async () => {
  const m = mundo(); await corridaParalela(m, ["Instagram", "TikTok"]);
  const lista = m.r.lista().map(p => ({ ...p, at: new Date(Date.now() - 3 * 3600_000).toISOString() }));
  const tt = estadoDeRed(lista, "tiktok"); a.deepEqual([tt.estado, tt.puedePublicar, tt.sinPunto], ["libre", true, true]); a.match(tt.motivo!, /no dejó guardado dónde iba/); a.match(tt.motivo!, /video y el texto de la pieza/);
  const fresca = estadoDeRed(m.r.lista(), "tiktok"); a.deepEqual([fresca.estado, fresca.puedePublicar, fresca.sinPunto], ["pendiente", false, undefined]);
  const html = fichaHtml(agruparPublicaciones(lista as never)[0]);
  a.match(html, /Publicar igual en TikTok/); a.doesNotMatch(html, /Esperando el punto de control/);
  const plan = planPublicarTodos(canalesDeFicha(agruparPublicaciones(lista as never)[0]));
  a.ok(plan.pasos.some(p => p.red === "tiktok" && p.via === "directo"), "«Aceptar y publicar en todos» incluye la red sin punto por el camino manual");
  a.ok(!plan.fuera.some(f => /revisión pendiente de esta red/.test(f.motivo)), JSON.stringify(plan.fuera));
});
test("cerrarSinPunto: la revisión sin punto cuya red salió igual por el camino manual queda cerrada; una con punto no se toca", async () => {
  const m = mundo(); await corridaParalela(m, ["TikTok", "Threads"]); await m.r.vincular(m.r.lista().find(p => p.red === "Threads")!.id, true, "p");
  await m.r.cerrarSinPunto(m.r.lista().find(p => p.red === "TikTok")!.id, "Se publicó igual"); await m.r.cerrarSinPunto(m.r.lista().find(p => p.red === "Threads")!.id, "no debe");
  a.deepEqual(m.r.lista().map(p => [p.red, p.estado]), [["TikTok", "rechazada"], ["Threads", "pendiente"]]);
});
test("texto por canal: si el texto de la red solo trae hashtags y «Fuentes:» se usa el de la pieza; nunca cuerpo vacío", () => {
  const pieza = { texto: "El nodo inicia y el kubelet pregunta al runtime qué controlador utiliza.\n\nFuentes:\n- Kubernetes: https://k8s.io/x", textos: { tiktok: "#TuCanal\n\nFuentes:" } } as unknown as Publicacion;
  a.match(textoDeCanal(pieza, "tiktok"), /^El nodo inicia/); a.equal(tieneCuerpo("#TuCanal\n\nFuentes:\n- Medio: https://x.test"), false); a.equal(tieneCuerpo("Un texto con cuerpo real. #TuCanal"), true);
  a.equal(textoDeCanal({ texto: "", textos: { tiktok: "#TuCanal\n\nFuentes:" } } as unknown as Publicacion, "tiktok"), "#TuCanal\n\nFuentes:", "sin otra cosa, no se pierde el único texto que hay");
  a.equal(textoDeCanal({ texto: "pieza", textos: { tiktok: "Texto propio de TikTok con cuerpo." } } as unknown as Publicacion, "tiktok"), "Texto propio de TikTok con cuerpo.");
});

/* ------------------------------ PRUEBA REAL: copia del estado instalado ------------------------------ */
const INSTALADO = path.join(process.env.APPDATA ?? "", "Code", "User", "globalStorage", "pradera.pradera");
test("PRUEBA REAL con una copia de publicaciones.json y retomar/ instalados: al cargar se desbloquean TikTok, YouTube y Threads de Canelo y Bruno", { skip: !fs.existsSync(path.join(INSTALADO, "publicaciones", "publicaciones.json")) }, async () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-copia-")), copia = path.join(raiz, "publicaciones");
  fs.mkdirSync(copia, { recursive: true }); fs.copyFileSync(path.join(INSTALADO, "publicaciones", "publicaciones.json"), path.join(copia, "publicaciones.json"));
  const datos = JSON.parse(fs.readFileSync(path.join(copia, "publicaciones.json"), "utf8")) as Publicacion[];
  for (const botId of new Set(datos.map(p => p.botId))) { const origen = dirDeBot(INSTALADO, botId); if (fs.existsSync(origen)) fs.cpSync(origen, dirDeBot(raiz, botId), { recursive: true }); }
  const io = archivoRevisiones(copia), r = new RevisionesPublicacion(io, () => undefined, () => undefined); await r.cargar();
  const pend = (runId: string) => r.lista().filter(p => p.runId === runId && p.estado === "pendiente");
  const CANELO = "ordenmx3ioc186uls", BRUNO = "mx3kpcocuccg";
  const antes = (id: string) => pend(id).map(p => `${p.red}:${p.retomable ? "enlazada" : "SIN enlace"}`);
  console.log("ANTES  Canelo:", antes(CANELO).join(" · ")); console.log("ANTES  Bruno :", antes(BRUNO).join(" · "));
  const hechos = await r.repararEnlaces(async (b, p) => !!(await leerPunto(raiz, b, p).catch(() => undefined)));
  console.log("reparadas:", hechos.length);
  console.log("DESPUÉS Canelo:", antes(CANELO).join(" · ")); console.log("DESPUÉS Bruno :", antes(BRUNO).join(" · "));
  for (const run of [CANELO, BRUNO]) { for (const p of pend(run)) a.equal(p.retomable, true, `${p.red} de ${run} debe quedar enlazada`); }
  // el HTML real de la ficha de Canelo
  const ficha = agruparPublicaciones(r.lista() as never).find(f => f.registros.some(p => p.runId === CANELO))!, html = fichaHtml(ficha);
  for (const red of ["tiktok", "youtube", "threads"]) {
    const reg = pend(CANELO).find(p => p.red.toLowerCase() === red)!, boton = new RegExp(`<button[^>]*data-pub-approve="${reg.id}"[^>]*>[^<]*Aprobar y publicar en [^<]*</button>`).exec(html)?.[0];
    a.ok(boton, `falta el botón de ${red}`); a.doesNotMatch(boton!, /disabled/, `el botón de ${red} sigue deshabilitado`); console.log("HTML", red, "→", boton);
  }
  a.doesNotMatch(html, /Esperando el punto de control/);
  const plan = planPublicarTodos(canalesDeFicha(ficha)); console.log("«Aceptar y publicar en todos» →", plan.pasos.map(p => `${p.red}:${p.via}`).join(", "), "| fuera:", JSON.stringify(plan.fuera));
  a.deepEqual(plan.pasos.filter(p => p.via === "aprobar").map(p => p.red).sort(), ["instagram", "threads", "tiktok", "youtube"]); a.ok(!plan.fuera.some(f => /revisión pendiente de esta red/.test(f.motivo)));
  const tt = pend(CANELO).find(p => p.red === "TikTok")!; a.ok(tieneCuerpo(textoDeCanal(tt, "tiktok")), "el texto del canal TikTok tiene cuerpo");
  fs.rmSync(raiz, { recursive: true, force: true });
});

// ---------------------------------------------------------------- 0.37.7: revisiones «huérfanas» (sin video ni título; las creó el bug de Threads de la 0.37.5)
const ARCH = "C:/rev/ig-vieja/0.mp4", HASH_V = "h".repeat(64);
const conVideo = (id: string, red: string, estado: Publicacion["estado"], runId = "mx3", x: Partial<Publicacion> = {}): Publicacion => ({
  id, huella: "h" + id, botId: "bruno", bot: "Bruno", runId, stepId: "principal/li-" + red.toLowerCase(), tarjeta: "Publicar en " + red, red, destino: "TuCanal", titulo: "Exploring File Uploads and Downloads in MCP",
  texto: "Texto de " + red, carga: { kind: "conn", video: ARCH, titulo: "Exploring File Uploads and Downloads in MCP", texto: "Texto de " + red }, estado, at: new Date(Date.parse("2026-11-30T18:06:00Z") + id.length * 1000).toISOString(), retomable: true, puntoId: "p1",
  medios: [{ campo: "video", archivo: ARCH, tipo: "video", hash: HASH_V, nombre: "v.mp4" }], ...x });
const huerfana = (id: string, red: string, estado: Publicacion["estado"] = "pendiente", runId = "mx3", at = "2026-12-01T10:31:07Z"): Publicacion => ({
  id, huella: "h" + id, botId: "bruno", bot: "Bruno", runId, stepId: "principal/li-" + red.toLowerCase(), tarjeta: "Publicar en " + red, red, destino: "TuCanal", titulo: "", texto: "",
  carga: estado === "pendiente" ? { kind: "conn", video: "", titulo: "", texto: "" } : {}, medios: [], estado, at, retomable: estado === "pendiente" ? true : undefined, puntoId: estado === "pendiente" ? "p2" : undefined });

test("0.37.7 · agrupar: la huérfana de una red va DENTRO de la pieza de su corrida (nunca suelta con el nombre de la tarjeta)", () => {
  const items = [conVideo("aaaa", "Instagram", "rechazada", "mx3", { motivo: "El contenido cambió; lo sustituye una revisión nueva." }), conVideo("bbbbbb", "YouTube", "publicada"), huerfana("o1", "Instagram"), huerfana("o2", "Threads"), huerfana("o3", "TikTok", "sin-conexion")];
  const fichas = agruparPublicaciones(items as never);
  a.equal(fichas.length, 1, fichas.map(f => f.titulo).join(" | "));
  a.equal(fichas[0].titulo, "Exploring File Uploads and Downloads in MCP"); a.equal(fichas[0].registros.length, 5);
  a.ok(!fichas.some(f => /^Publicar en/.test(f.titulo)));
  // con dos piezas distintas en la corrida, la huérfana va con la de su mismo paso (o la más nueva): igual dentro de una
  const dos = agruparPublicaciones([conVideo("aaaa", "Instagram", "publicada"), conVideo("cccc", "TikTok", "publicada", "mx3", { titulo: "Otra pieza", medios: [{ campo: "video", archivo: "C:/otro.mp4", tipo: "video", hash: "9".repeat(64) }] }), huerfana("o1", "Instagram")] as never);
  a.equal(dos.length, 2); a.equal(dos.find(f => f.registros.some(r => r.id === "o1"))!.titulo, "Exploring File Uploads and Downloads in MCP", "con el de su mismo paso (Instagram)");
  // otra corrida no se mezcla
  a.equal(agruparPublicaciones([conVideo("aaaa", "Instagram", "publicada"), huerfana("o9", "Instagram", "pendiente", "otra")] as never).length, 2);
});
test("0.37.7 · reparación al cargar: la huérfana duplicada se retira; la única de su red se re-enlaza al video, título y texto de su corrida; es idempotente", async () => {
  const m = mundo([
    conVideo("aaaa", "Instagram", "rechazada", "mx3", { motivo: "El contenido cambió; lo sustituye una revisión nueva." }), conVideo("bbbbbb", "Threads", "rechazada", "mx3", { motivo: "El contenido cambió; lo sustituye una revisión nueva." }), conVideo("cccccc", "YouTube", "publicada"),
    huerfana("ig-h", "Instagram"), huerfana("th-h", "Threads"), huerfana("yt-h", "YouTube"), huerfana("tt-h", "TikTok", "sin-conexion"), { ...conVideo("tt-b", "TikTok", "sin-conexion", "mx3", { medios: [], carga: {} }) },
    // otra corrida: Instagram tiene su revisión viva con video, así que su huérfana es un duplicado
    conVideo("vivaaa", "Instagram", "pendiente", "mx4"), huerfana("ig-h4", "Instagram", "pendiente", "mx4"),
  ] as Publicacion[]);
  await m.r.cargar();
  const r = await m.r.repararHuerfanas();
  a.deepEqual(r.enlazadas.sort(), ["ig-h", "th-h"].sort(), "única de su red (la rechazada anterior no es «viva»): se re-enlazan");
  a.deepEqual(r.retiradas.sort(), ["ig-h4", "tt-h", "yt-h"].sort(), "duplicadas: YouTube ya publicó, TikTok ya tiene su bloqueo, Instagram de mx4 ya tiene revisión viva");
  const L = m.r.lista(), id = (x: string) => L.find(p => p.id === x)!;
  a.deepEqual([id("ig-h").medios.map(x => x.hash), id("ig-h").titulo, id("ig-h").texto, id("ig-h").carga.video, id("ig-h").estado], [[HASH_V], "Exploring File Uploads and Downloads in MCP", "Texto de Instagram", ARCH, "pendiente"]);
  a.equal(id("th-h").texto, "Texto de Threads", "el texto es el de SU red");
  a.deepEqual([id("yt-h").estado, id("yt-h").retirada], ["rechazada", true]); a.match(id("yt-h").motivo!, /duplicada.*sigue en su lugar/);
  a.equal(id("ig-h4").retirada, true); a.equal(id("vivaaa").estado, "pendiente", "la viva no se toca");
  // en la bandeja: una pieza por corrida, la retirada queda en el historial y no cuenta como entrega ni como estado de red
  const fichas = agruparPublicaciones(L as never); a.equal(fichas.length, 2);
  const f3 = fichas.find(f => f.registros.some(p => p.id === "ig-h"))!;
  a.ok(f3.registros.some(p => p.id === "yt-h") && !f3.entregas.some(p => p.id === "yt-h"), "retirada: en el historial, no en las entregas");
  a.equal(estadoDeRed(f3.registros, "youtube").estado, "publicada", "una retirada no tapa la publicación real");
  a.equal(estadoDeRed(f3.registros, "instagram").estado, "pendiente");
  const html = fichaHtml(f3); a.doesNotMatch(html, /Esta pieza no tiene un video/); a.match(html, /data-pub-approve="ig-h"/);
  a.deepEqual(await m.r.repararHuerfanas(), { retiradas: [], enlazadas: [] }, "idempotente");
  // lo que no es huérfano no se toca: una tarjeta de texto (sin campo video) sin título, o una pieza con título
  const t = mundo([conVideo("aaaa", "Instagram", "publicada"), { ...huerfana("txt", "LinkedIn"), carga: { kind: "notify", message: "solo texto" } }, { ...huerfana("tit", "Threads"), titulo: "Con título" }] as Publicacion[]); await t.r.cargar();
  a.deepEqual(await t.r.repararHuerfanas(), { retiradas: [], enlazadas: [] });
});
test("0.37.7 · preparar: una tarjeta de video que llega SIN su video no abre una revisión huérfana (manda la viva del paso; si no, hereda; si no hay de dónde, se detiene y lo dice)", async () => {
  const vacio = (red: string, runId: string): BorradorPublicacion => ({ botId: "bruno", bot: "Bruno", runId, stepId: "principal/li-" + red.toLowerCase(), tarjeta: "Publicar en " + red, red, destino: "TuCanal", texto: "", titulo: "", carga: { kind: "conn", video: "", titulo: "", texto: "" }, medios: [] });
  // 1) hay una revisión viva en ese paso con su video: se retoma ESA (no nace otra, no se rechaza la buena)
  const m = mundo([conVideo("viva", "Instagram", "pendiente", "mx3")]); await m.r.cargar();
  await a.rejects(m.r.preparar(vacio("Instagram", "mx3")), (e: unknown) => e instanceof RevisionPendiente && e.id === "viva");
  a.equal(m.r.lista().length, 1); a.equal(m.r.lista()[0].estado, "pendiente");
  // 1b) la aprobada se publica con SU video, texto y título guardados
  await m.r.decidir("viva", true); const r1 = await m.r.preparar(vacio("Instagram", "mx3")); a.equal(r1.id, "viva"); a.equal(r1.carga.video, ARCH);
  // 2) sin revisión viva en el paso pero con otra red de la corrida: hereda su video y título (nace completa)
  const n = mundo([conVideo("yt", "YouTube", "publicada", "mx3")]); await n.r.cargar();
  await a.rejects(n.r.preparar(vacio("Instagram", "mx3")), RevisionPendiente);
  const nueva = n.r.lista().find(p => p.red === "Instagram")!;
  a.deepEqual([nueva.medios.length, nueva.medios[0].hash, nueva.titulo, !!nueva.carga.video], [1, HASH_V, "Exploring File Uploads and Downloads in MCP", true]);
  a.ok(!n.r.lista().some(p => !p.medios.length && !p.titulo?.trim()), "no nace ninguna huérfana");
  // 3) ni video propio ni de la corrida: no se crea una revisión vacía y el mensaje dice qué hacer
  const z = mundo(); await z.r.cargar();
  await a.rejects(z.r.preparar(vacio("Instagram", "mx9")), /llegó sin el video de la pieza.*Vuelve a correr el bot/); a.equal(z.r.lista().length, 0);
  // una tarjeta de texto (sin campo video) sigue naciendo como siempre
  const t = mundo(); await t.r.cargar(); await a.rejects(t.r.preparar({ ...vacio("LinkedIn", "mx9"), carga: { kind: "notify", message: "solo texto" }, texto: "solo texto" }), RevisionPendiente); a.equal(t.r.lista().length, 1);
});

test("0.37.7 · una pieza con VARIOS medios: la huérfana hereda la lista completa y ordenada de su corrida (identidad = bot + corrida, no «el video»)", async () => {
  const dos = [{ campo: "video", archivo: "C:/rev/a/0.mp4", tipo: "video" as const, hash: "1".repeat(64) }, { campo: "video", archivo: "C:/rev/a/1.mp4", tipo: "video" as const, hash: "2".repeat(64) }];
  const m = mundo([conVideo("aaaa", "YouTube", "publicada", "mx3", { medios: dos }), huerfana("o1", "Instagram")] as Publicacion[]); await m.r.cargar();
  await m.r.repararHuerfanas();
  a.deepEqual(m.r.lista().find(p => p.id === "o1")!.medios.map(x => x.hash), ["1".repeat(64), "2".repeat(64)]);
});
