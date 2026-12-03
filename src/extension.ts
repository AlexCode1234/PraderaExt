import { configurarRedes } from "./runner/configurarRedes";
import { actualizarLeccionesLunita, actualizarDireccionLunita, actualizarSuministroLunita, actualizarFuenteLunita, actualizarNoticiasLunita, actualizarLaminasLunita } from "./leccionesLunita";
import { destinoPorDefecto } from "./archivarPublicaciones";
import { planMigracionCadencia, MIGRACION_CADENCIA_HECHA, MIGRACION_CADENCIA_REPARADA, MIGRACION_CADENCIA_REPARADA_V2 } from "./cadencia";
import { reaplicarEditorialTuCanal, actualizarEditorialTuCanal, PLANTILLAS_DE_IDEA } from "./editorialTuCanal";
import { repararCopiasIdenticas, migrarCopias } from "./copiasPlantilla";
import { registrarBibliotecaVideo } from "./bibliotecaVideoCmd";
import { distribuirHomura } from "./homuraRedes";
import { actualizarTallerBruno } from "./brunoTalleres";
import * as vscode from "vscode";
import { otrasPraderas, textoDobleInstalacion } from "./dobleInstalacion";
import { mostrarLoAprendido } from "./saberVista";
import { PERSONAJES, PERSONA_IDS } from "./personajes";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { Store } from "./store";
import { FlowRunner } from "./runner/engine";
import { Connections } from "./runner/llm";
import { Notifier } from "./runner/notify";
import { Databases } from "./runner/db";
import { Accounts } from "./runner/accounts";
import { AgentDb } from "./db";
import { PraderaPanel } from "./panel";
import { hostVideoColors, hostVideoPaleta } from "./themeHost";
import { AgentChatPanel, type Services } from "./agent/chatPanel";
import { GoalManager } from "./agent/objetivoHost";
import { validateFlow } from "./agent/contract";
import { iniciarHerramientas } from "./mcpPraderaHost";
import { crearClaveLector, clavePublicaLector, firmarPedidoLectura } from "./runner/firmaLectura";
import { agregarPistaLocal, ANIMOS_MUSICA, atribucionPara, detectarAusencias, guardarIndiceMusica, importarCarpeta, leerIndiceMusica, resumenAusencias, resumenImportacion } from "./runner/produccion/bibliotecaMusica";
import { medirAudio } from "./runner/oido";
import type { Bot, FlowTemplate, TriggerStep } from "./types";
import { flowsOf } from "./types";

let db: AgentDb | undefined;
let conexiones: Connections | undefined;
let herramientas: { cerrar(): Promise<void> } | undefined;

export async function activate(ctx: vscode.ExtensionContext) {
  const out = vscode.window.createOutputChannel("Pradera");
  // dos Pradera con otro id (datos separados, bots duplicados en pantalla): aviso una vez por sesión, sin esperar ni bloquear el arranque
  try {
    const otras = otrasPraderas(vscode.extensions.all, ctx.extension.id);
    if (otras.length) {
      out.appendLine(`[aviso] ${textoDobleInstalacion(ctx.extension.id, otras)}`);
      void Promise.resolve(vscode.window.showWarningMessage(textoDobleInstalacion(ctx.extension.id, otras), "Abrir Extensiones"))
        .then(r => { if (r === "Abrir Extensiones") void vscode.commands.executeCommand("workbench.view.extensions", { query: "pradera" }); }, () => undefined);
    }
  } catch { /* el aviso nunca debe impedir el arranque */ }
  const storage = ctx.globalStorageUri.fsPath;
  const editDir = path.join(storage, "plantillas");
  const skillsUser = path.join(storage, "skills");
  await Promise.all([editDir, skillsUser].map(d => fs.mkdir(d, { recursive: true })));

  await fs.cp(path.join(ctx.extensionPath, "browser-share"), path.join(storage, "lector-navegador"), { recursive: true });
  let firmaLector = await ctx.secrets.get("lector.firma");
  if (!firmaLector) { firmaLector = crearClaveLector(); await ctx.secrets.store("lector.firma", firmaLector); }
  const claveLector = firmaLector;
  await fs.writeFile(path.join(storage, "lector-navegador", "trust.json"), JSON.stringify({clave:clavePublicaLector(claveLector)}), "utf8");
  const store = new Store(ctx);
  await seed(ctx, store);
  const lunita = store.template("lunita-ia-explicada");
  const lecciones = lunita && actualizarLeccionesLunita(lunita);
  if (lecciones) await store.upsertTemplate(lecciones);
  const lunitaActual = store.template("lunita-ia-explicada"), direccionLunita = lunitaActual && actualizarDireccionLunita(lunitaActual);
  if (direccionLunita) await store.upsertTemplate(direccionLunita);
  // lunita cada mañana (07:00, antes del cupo de las 08:30); sin novedad produce una lección práctica. upsertTemplate pasa a sus bots a la versión nueva
  // por id de plantilla, conservando variables, cadencia y marca del bot.
  const lunitaDireccion = store.template("lunita-ia-explicada"), suministro = lunitaDireccion && actualizarSuministroLunita(lunitaDireccion);
  if (suministro) await store.upsertTemplate(suministro);
  // el post de lunita cierra con «Fuente: <url>»; la ficha interna de verificación queda en el .md de la corrida
  const lunitaFuente = store.template("lunita-ia-explicada"), fuente = lunitaFuente && actualizarFuenteLunita(lunitaFuente);
  if (fuente) await store.upsertTemplate(fuente);
  const lunitaNoticias = store.template("lunita-ia-explicada"), noticias = lunitaNoticias && actualizarNoticiasLunita(lunitaNoticias);
  if (noticias) await store.upsertTemplate(noticias);
  const lunitaLaminas = store.template("lunita-ia-explicada"), laminas = lunitaLaminas && actualizarLaminasLunita(lunitaLaminas);
  if (laminas) await store.upsertTemplate(laminas);
  const homura = store.template("video-diario-tecnologia");
  const distribuida = homura && distribuirHomura(homura);
  if (distribuida) await store.upsertTemplate(distribuida);
  const bruno = store.template("bruno-taller");
  const taller = bruno && actualizarTallerBruno(bruno);
  if (taller) await store.upsertTemplate(taller);
  // idempotente; se repite antes de cada corrida (deps.reaplicarPlantillas) porque otra ventana pudo reescribir el estado compartido
  // las plantillas de IDEA de fábrica (Código Arcade, TuCanalDev) reemplazan por id a las instaladas del molde de noticias; se leen del paquete de la extensión
  const deFabrica = async (): Promise<FlowTemplate[]> => { const r: FlowTemplate[] = []; for (const id of PLANTILLAS_DE_IDEA) { try { const t = JSON.parse(await fs.readFile(path.join(ctx.extensionPath, "templates", `${id}.flow.json`), "utf8")) as FlowTemplate; if (!validateFlow(t)) r.push(t); } catch { /* sin plantilla de fábrica: no se migra */ } } return r; };
  const reaplicarPlantillas = async () => { for (const l of await reaplicarEditorialTuCanal(store, await deFabrica())) out.appendLine(`[plantillas] ${l}`);
    // las copias propias de los bots siguen a su plantilla de origen: la idéntica vuelve a la original; las demás reciben las mismas actualizaciones en lo que la persona no tocó
    for (const l of await repararCopiasIdenticas(store)) out.appendLine(`[plantillas] ${l}`);
    for (const l of await migrarCopias(store, [actualizarLeccionesLunita, actualizarDireccionLunita, actualizarSuministroLunita, actualizarFuenteLunita, actualizarNoticiasLunita, actualizarLaminasLunita, distribuirHomura, actualizarTallerBruno, actualizarEditorialTuCanal])) out.appendLine(`[plantillas] ${l}`); };
  await reaplicarPlantillas();
  for (const c of await store.repararBots()) out.appendLine(`[bots] id repetido: «${c.nombre}» recibió el id ${c.a}`);   // dos bots con el mismo id se veían como uno solo en la escena
  for (const c of await store.repararPosiciones()) out.appendLine(`[bots] «${c.nombre}» estaba encima de otro bot: pasó a ${c.a.map(n => n.toFixed(1)).join(", ")}`);
  await store.migrarPraderas();          // store viejo → «Pradera 1» con todo lo que ya había
  { const ids = await store.apagarDestinosDeFabricaUnaVez(); if (ids.length) out.appendLine(`[bots] Instagram queda apagado de fábrica en ${ids.length} ${ids.length === 1 ? "bot" : "bots"} (se enciende a mano en «Destinos activos»)`); }
  const conns = new Connections(ctx);
  conns.onLog = line => out.appendLine(line);               // las líneas propias del inicio de sesión (nunca lo que escribe el programa)
  conns.onRegistro = line => out.appendLine(line);          // 0.23.0: modo de aislamiento, procesos vivos, herramientas de Pradera
  conexiones = conns;
  const notifier = new Notifier(ctx);
  const dbs = new Databases(ctx, path.join(ctx.extensionPath, "dist"));
  const accounts = new Accounts(ctx, {}, notifier);
  if (!ctx.globalState.get("grupoHomuraInicializado")) {
    const bot = store.bots.find(b => b.name.toLowerCase() === "homura" && b.template?.id === "video-diario-tecnologia");
    const tpl = bot?.template && store.template(bot.template.id, bot.template.version);
    if (bot && tpl && !bot.grupoCuentas && !store.gruposCuentas.some(g => g.nombre.toLowerCase() === "tucanal")) {
      const vars = store.plainVars(bot, tpl);
      const disponibles = await accounts.list();
      const porRed = {instagram:"IG_CUENTA", threads:"THREADS_CUENTA", youtube:"YT_CUENTA", tiktok:"TIKTOK_CUENTA", linkedin:"LI_CUENTA"};
      const miembros = disponibles.filter(a => Object.entries(porRed).some(([red,k]) => (red === a.service || (red === "instagram" && a.service === "meta")) && vars[k] === a.id));
      if (miembros.length) {
        const grupo = await store.guardarGrupo("TuCanal", Object.fromEntries(miembros.map(a => [a.service,a.id])));
        await store.updateBot({id:bot.id, grupoCuentas:grupo.id});
      }
    }
    await ctx.globalState.update("grupoHomuraInicializado", true);
  }
  const runner = new FlowRunner(store, conns, out, storage, notifier, dbs, { reaplicarPlantillas, firmarLectura: p => firmarPedidoLectura(claveLector, p), skillsBuiltin: path.join(ctx.extensionPath, "skills"), carpetaLector: path.join(storage, "lector-navegador"), videoColors: () => hostVideoColors(ctx.extensionPath), videoPaleta: () => hostVideoPaleta(ctx.extensionPath) }, accounts);
  // Cadencia inicial (src/cadencia.ts): lo que DA corre UNA sola vez (marca en globalState) y SOLO por id de plantilla titular (nunca por nombre ni por cuenta);
  // las reparaciones (quitar la cadencia intacta de migración a un bot que no es de esas plantillas: 0.36.25 y r4) corren UNA sola vez cada una con su propia marca:
  // después nunca borran lo que la persona dejó.
  { const plan = planMigracionCadencia(store.bots, { dado: !!ctx.globalState.get(MIGRACION_CADENCIA_HECHA), reparado: !!ctx.globalState.get(MIGRACION_CADENCIA_REPARADA), reparadoV2: !!ctx.globalState.get(MIGRACION_CADENCIA_REPARADA_V2) });
    for (const p of plan.cambios) { await store.updateBot(p); out.appendLine(`[cadencia] ${store.bot(p.id)?.name ?? p.id}: ${p.cadencia ? "recibe la cadencia inicial de LinkedIn" : "se le quita la cadencia de migración (no es de las plantillas titulares)"}`); }
    await ctx.globalState.update(MIGRACION_CADENCIA_HECHA, true); await ctx.globalState.update(MIGRACION_CADENCIA_REPARADA, true); await ctx.globalState.update(MIGRACION_CADENCIA_REPARADA_V2, true); }
  db = await AgentDb.open(path.join(storage, "pradera.sqlite"), path.join(ctx.extensionPath, "dist"));
  const s: Services = { ctx, store, runner, conns, db, notifier, dbs, accounts, skillsBuiltin: path.join(ctx.extensionPath, "skills"), skillsUser };
  s.goals = new GoalManager(s, id => { const b = store.bot(id); return b ? store.praderaLabel(b) : ""; });
  await s.goals.normalizarAlArrancar();
  herramientas = await iniciarHerramientas(s, l => out.appendLine(l));          // 0.23.0: servidor MCP propio (127.0.0.1, token por proceso)
  void conns.activarVivos().catch(() => undefined);                               // mata los procesos vivos que dejó una sesión anterior (solo los nuestros)
  const tree = new BotTree(store, runner);
  ctx.subscriptions.push(out, runner, notifier, accounts, { dispose: () => conns.cancelarTodos() }, vscode.window.registerTreeDataProvider("pradera.bots", tree));

  const cmd = (id: string, fn: (...a: any[]) => unknown) => ctx.subscriptions.push(vscode.commands.registerCommand(id, fn));
  const botId = async (item?: { bot?: Bot } | string) => (typeof item === "string" ? item : item?.bot?.id ?? (await pickBot(store))?.id);

  cmd("pradera.redes.probar", async () => {
    out.show(true);
    out.appendLine("[redes] Comprobando cuentas con las API de publicación…");
    const cuentas = await configurarRedes(accounts, {accion:"probar"});
    for (const cuenta of cuentas) {
      if ("prueba" in cuenta) out.appendLine(`[redes] ${cuenta.nombre} · ${cuenta.cuenta ?? "sin cuenta"} · ${cuenta.prueba}`);
    }
  });
  cmd("pradera.open", () => PraderaPanel.show(s));
  // biblioteca de música con licencia (<datos>/musica/indice.json): importar una carpeta de pistas generadas (ACE-Step, entran como «propia») y revisar lo que falta
  cmd("pradera.musica.importar", async () => {
    const carpeta = (await vscode.window.showOpenDialog({ title: "Carpeta con las pistas generadas (ACE-Step)", canSelectFiles: false, canSelectFolders: true, canSelectMany: false, openLabel: "Importar esta carpeta" }))?.[0]?.fsPath;
    if (!carpeta) return;
    const r = importarCarpeta(storage, carpeta, leerIndiceMusica(storage));
    if (r.importadas.length) guardarIndiceMusica(storage, r.indice);
    const texto = resumenImportacion(r);
    out.appendLine(`[musica] ${carpeta}\n${texto}`);
    void (r.pendientes.length || r.omitidas.length ? vscode.window.showWarningMessage(texto) : vscode.window.showInformationMessage(texto));
  });
  // una pista que ya descargaste (Pixabay, Incompetech): eliges el audio y completas su procedencia; la duración y el tempo se miden con el analizador de audio del repo (si no se puede, se piden). Sin descargas de red.
  cmd("pradera.musica.agregar", async () => {
    const origen = (await vscode.window.showOpenDialog({ title: "Audio de la pista (ya descargado)", canSelectMany: false, filters: { Audio: ["mp3", "wav", "ogg", "m4a", "flac"] }, openLabel: "Elegir pista" }))?.[0]?.fsPath;
    if (!origen) return;
    const fuente = await vscode.window.showQuickPick([{ label: "Pixabay Music", fuente: "pixabay", licencia: "pixabay-content" }, { label: "Incompetech (CC BY 4.0: exige atribución)", fuente: "incompetech", licencia: "cc-by-4.0" }], { title: "Fuente de la pista" });
    if (!fuente) return;
    const titulo = await vscode.window.showInputBox({ title: "Título de la pista", value: path.basename(origen, path.extname(origen)), validateInput: v => (v.trim() ? undefined : "Falta el título") });
    if (titulo === undefined) return;
    const autor = await vscode.window.showInputBox({ title: "Autor", validateInput: v => (fuente.licencia === "cc-by-4.0" && !v.trim() ? "CC BY 4.0 exige el autor" : undefined) });
    if (autor === undefined) return;
    const urlOrigen = await vscode.window.showInputBox({ title: "URL de origen (la página de la pista)", placeHolder: "https://…" });
    if (urlOrigen === undefined) return;
    const animos = await vscode.window.showQuickPick(ANIMOS_MUSICA.map(label => ({ label })), { canPickMany: true, title: "Ánimo (uno o más)" });
    if (!animos) return;
    const medida = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "Midiendo la duración y el tempo…" }, () => medirAudio(origen).catch(() => undefined));
    const numero = (v: string) => (!v.trim() || (Number.isFinite(Number(v)) && Number(v) > 0) ? undefined : "Un número mayor que 0 (o vacío)");
    const tempoTxt = await vscode.window.showInputBox({ title: "Tempo (bpm)", value: medida?.tempo.fiable && medida.tempo.bpm ? String(Math.round(medida.tempo.bpm)) : "", placeHolder: "vacío = desconocido", validateInput: numero });
    if (tempoTxt === undefined) return;
    const durTxt = medida?.duracion ? String(Math.round(medida.duracion)) : await vscode.window.showInputBox({ title: "Duración en segundos (no se pudo medir)", validateInput: v => (v.trim() && !numero(v) ? undefined : "Un número mayor que 0") });
    if (durTxt === undefined) return;
    try {
      const r = agregarPistaLocal(storage, leerIndiceMusica(storage), origen, { titulo, autor, fuente: fuente.fuente, licencia: fuente.licencia, urlOrigen, animo: animos.map(a => a.label), ...(tempoTxt.trim() ? { tempo: Number(tempoTxt) } : {}), duracion: Number(durTxt) });
      guardarIndiceMusica(storage, r.indice);
      const a = atribucionPara(r.pista);
      out.appendLine(`[musica] pista agregada: ${r.pista.id}${a ? ` · atribución: ${a}` : ""}`);
      void vscode.window.showInformationMessage(`Pista «${r.pista.titulo}» agregada a la biblioteca.${a ? ` Saldrá en los textos de publicación: ${a}` : ""}`);
    } catch (e) { void vscode.window.showErrorMessage((e as Error).message); }
  });
  cmd("pradera.musica.revisar", async () => {
    const ind = leerIndiceMusica(storage), texto = resumenAusencias(detectarAusencias(storage, ind), ind.pistas.length);
    out.appendLine(`[musica] revisión de la biblioteca\n${texto}`);
    void vscode.window.showInformationMessage(texto);
  });
  cmd("pradera.saber.ver", () => mostrarLoAprendido(s.goals?.almacenSaber()));            // 0.37.14: «Lo aprendido» (lista de solo lectura; marcar obsoleta / borrar)
  cmd("pradera.juez.activar", async () => {
    const id = await botId(); if (!id) return;
    await store.updateBot({id,publicacion:"juez"});
    void vscode.window.showInformationMessage("Los montajes aprobados por el juez se enviarán a las redes configuradas del bot.");
  });
  cmd("pradera.juez.reeditar", async () => {
    const file = (await vscode.window.showOpenDialog({title:"Elige el MP4 corregido en la carpeta del episodio", filters:{Video:["mp4"]}, canSelectMany:false}))?.[0];
    if (!file) return;
    const texto = await vscode.window.showInputBox({title:"Texto para las redes de esta publicación",ignoreFocusOut:true});
    if (!texto?.trim()) return;
    try {
      const resumen = await vscode.window.withProgress({location:vscode.ProgressLocation.Notification,title:"El juez revisa el montaje corregido"},()=>runner.revisarEdicionVisual(file.fsPath,texto.trim()));
      out.appendLine(resumen); void vscode.window.showInformationMessage(resumen.slice(0,350));
    } catch(err) { void vscode.window.showErrorMessage((err as Error).message); }
  });
  registrarBibliotecaVideo(ctx, cmd);                                              // biblioteca de plantillas de video: importar / exportar .json
  cmd("pradera.goal.start", async (item?: { bot?: Bot } | string) => {
    const id = await botId(item); if (!id) return;
    const text = await vscode.window.showInputBox({ title: "Objetivo para el bot", prompt: "¿Qué quieres que logre? Escríbelo como se lo dirías a una persona (puedes afinarlo después en el panel del bot).", ignoreFocusOut: true });
    if (!text?.trim()) return;
    const modo = await vscode.window.showQuickPick([{ label: "Autónomo", description: "se ejecuta solo; pide permiso si envía datos a terceros o para un MCP fuera de los presets", modo: "autonomo" }, { label: "Guiado", description: "apruebo cada vuelta antes de que se ejecute", modo: "guiado" }, { label: "Autónomo con herramientas propias", description: "además puede proponer herramientas propias; todo código lo revisa una persona o un juez", modo: "herramientas" }], { placeHolder: "¿Cuánta autonomía le das?" });
    if (!modo) return;
    PraderaPanel.show(s);
    s.goals!.start(id, { text, modo: modo.modo }).catch(e => vscode.window.showWarningMessage(`Objetivo: ${e instanceof Error ? e.message : e}`));
  });
  cmd("pradera.goal.newBot", () => { PraderaPanel.show(s); return s.goals!.nuevoBot().catch(e => vscode.window.showWarningMessage(`Objetivo: ${e instanceof Error ? e.message : e}`)); });
  cmd("pradera.goal.stop", async (item?: { bot?: Bot } | string) => {
    const busy = store.bots.filter(b => s.goals!.active(b.id));
    if (!busy.length) return void vscode.window.showInformationMessage("Ningún bot está cumpliendo un objetivo.");
    const id = typeof item === "string" ? item : item?.bot?.id ?? (busy.length === 1 ? busy[0].id : (await vscode.window.showQuickPick(busy.map(b => ({ label: b.name, id: b.id })), { placeHolder: "¿A quién detengo?" }))?.id);
    if (id) s.goals!.stop(id);
  });
  cmd("pradera.agent", (prompt?: string) => AgentChatPanel.show(s, typeof prompt === "string" ? prompt : undefined));
  cmd("pradera.addBot", async () => {
    const kind = await vscode.window.showQuickPick(PERSONA_IDS.map(model => ({
      label: PERSONAJES[model].nombre, description: PERSONAJES[model].especie, model,
    })), { placeHolder: "¿Quién se suma a la pradera?" });
    if (kind) { await store.addBot({ kind: kind.model }); PraderaPanel.show(s); }
  });
  // lo que el equipo hizo a mano el 2026-11-28, dentro de la extensión y con lápidas para que otra ventana no lo resucite
  cmd("pradera.publicaciones.archivar", async () => {
    const cfg = vscode.workspace.getConfiguration("pradera");
    const sugerido = destinoPorDefecto(cfg.get<string>("publicaciones.respaldoVideos", ""), storage, new Date());
    const destino = (await vscode.window.showInputBox({ title: "Archivar publicaciones y partir de cero", prompt: "Carpeta nueva (o vacía) para el respaldo: registro de la bandeja, carpetas de las piezas y contador del juez", value: sugerido, ignoreFocusOut: true }))?.trim();
    if (!destino) return;
    const ok = await vscode.window.showWarningMessage(`¿Archivar TODA la bandeja de Publicaciones en ${destino} y partir de cero? Las piezas salen de la bandeja (quedan en el respaldo) y no vuelven aunque otra ventana las tenga abiertas. No se tocan bots, marcas, cuentas, plantillas, la cola de cupos ni la memoria de temas.`, { modal: true }, "Archivar y partir de cero");
    if (ok !== "Archivar y partir de cero") return;
    try { const r = await runner.archivarPublicaciones(destino); void vscode.window.showInformationMessage(`Listo: ${r.piezas} piezas, ${r.contadores} contadores del juez y ${r.carpetas} carpetas quedaron en ${r.destino}.`); }
    catch (e) { void vscode.window.showErrorMessage(`No se archivó: ${e instanceof Error ? e.message : e}`); }
  });
  cmd("pradera.runBot", async (item?: { bot?: Bot } | string) => { const id = await botId(item); if (id) runner.run(id, { type: "manual" }); });
  cmd("pradera.runBotWithFile", async (item?: { bot?: Bot } | string | vscode.Uri) => {
    // desde el explorador llega la Uri del archivo; desde el árbol o la pradera, el bot
    let file = item instanceof vscode.Uri ? item.fsPath : undefined;
    const id = item instanceof vscode.Uri ? (await pickBot(store, true))?.id : await botId(item);
    if (!id) return;
    if (!file) file = (await vscode.window.showOpenDialog({ canSelectMany: false, openLabel: "Dárselo al bot" }))?.[0]?.fsPath;
    if (file) runner.run(id, { type: "drop", file });
  });
  cmd("pradera.importBot", () => importFiles(store, { "Pradera": ["json"] }));
  cmd("pradera.importTemplate", () => importFiles(store, { "Plantilla Pradera": ["json"] }));
  cmd("pradera.exportAll", async (ids?: string[]) => {
    const target = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file(path.join(vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? require("node:os").homedir(), "pradera.bundle.json")), filters: { JSON: ["json"] } });
    if (!target) return;
    const r = await store.exportBundle(target, Array.isArray(ids) ? ids : undefined, path.join(ctx.extensionPath, "media", "models"), !Array.isArray(ids));
    if (r.cancelado) { vscode.window.showInformationMessage("Exportación cancelada: no se escribió ningún archivo."); return; }
    vscode.window.showInformationMessage(`Exportado: ${r.bots} bots y ${r.templates} plantillas (sin secretos).`);
  });
  cmd("pradera.openTemplate", async (id: string) => {
    const t = store.template(id); if (!t) return;
    const file = path.join(editDir, `${t.id}.flow.json`);
    await fs.writeFile(file, JSON.stringify(t, null, 2));
    await vscode.window.showTextDocument(vscode.Uri.file(file), { preview: false, viewColumn: vscode.ViewColumn.Beside });
    vscode.window.setStatusBarMessage("Pradera: edita el flujo y guarda (Ctrl+S); se valida y se aplica solo.", 6000);
  });
  cmd("pradera.openSkills", async () => {
    const readme = path.join(skillsUser, "LEEME.md");
    try { await fs.access(readme); } catch {
      await fs.writeFile(readme, "# Skills del agente de Pradera\n\nCada archivo `.md` de esta carpeta es una receta que el agente carga cuando el pedido calza con sus `triggers`.\nCopia este formato en un archivo nuevo (por ejemplo `mi-erp.md`):\n\n```\n---\nname: Mi ERP\ndescription: Cómo sacar reportes del ERP de la empresa\ntriggers: erp, reporte de ventas, inventario\n---\nPasos, rutas, formatos y reglas que el agente debe seguir…\n```\n\nUna skill tuya con el mismo nombre de archivo que una de fábrica la reemplaza.\n");
    }
    await vscode.window.showTextDocument(vscode.Uri.file(readme), { preview: false });
    vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(readme));
  });
  cmd("pradera.detectEngines", async () => {
    const [c, mcp] = await Promise.all([conns.detect(), runner.mcp.info(true)]);
    const lines = [...c.map(x => `${x.found ? "✓" : "✗"} ${x.name}${x.version ? " " + x.version : ""}`), ...mcp.map(x => `${x.state === "ok" ? "✓" : "✗"} MCP ${x.name}${x.tools ? ` (${x.tools.length} tools)` : x.error ? ": " + x.error : ""}`)];
    out.appendLine("[conexiones]\n" + lines.join("\n"));
    vscode.window.showInformationMessage(lines.join(" · "), "Ver detalle").then(p => p && out.show());
  });

  ctx.subscriptions.push(vscode.workspace.onDidSaveTextDocument(async doc => {
    // 1) plantilla abierta para editar desde la pradera: validar y aplicar
    if (path.dirname(doc.uri.fsPath).toLowerCase() === editDir.toLowerCase() && doc.uri.fsPath.endsWith(".flow.json")) {
      try {
        const j = JSON.parse(doc.getText());
        const err = validateFlow(j);
        if (err) return void vscode.window.showErrorMessage(`Plantilla no aplicada: ${err}`);
        await store.upsertTemplate(j as FlowTemplate);
        vscode.window.setStatusBarMessage(`Pradera: "${j.name}" v${j.version} aplicada`, 4000);
      } catch (e) { vscode.window.showErrorMessage(`Plantilla no aplicada: JSON inválido (${(e as Error).message})`); }
      return;
    }
    // 2) trigger onSave: plantillas cuyo paso 0 sea onSave con glob que calce
    for (const bot of store.bots) {
      const tpl = bot.template && store.template(bot.template.id, bot.template.version);
      for (const flow of tpl ? flowsOf(tpl) : []) {
        const trig = flow.steps[0] as TriggerStep | undefined;
        if (trig?.kind === "trigger" && trig.trigger === "onSave" && (!trig.glob || vscode.languages.match({ pattern: trig.glob }, doc) > 0)) runner.run(bot.id, { type: "onSave", file: doc.uri.fsPath }, flow.id).catch(() => {});
      }
    }
  }));

  // 0.22.2: al recargar la ventana o reiniciarse el anfitrión, VS Code reconstruye los paneles con el HTML y el JS de la versión que corre ahora (antes quedaban muertos)
  ctx.subscriptions.push(
    vscode.window.registerWebviewPanelSerializer("pradera", { deserializeWebviewPanel: async (panel: vscode.WebviewPanel) => { PraderaPanel.restaurar(s, panel); } }),
    vscode.window.registerWebviewPanelSerializer("pradera.agent", { deserializeWebviewPanel: async (panel: vscode.WebviewPanel) => { AgentChatPanel.restaurar(s, panel); } }),
  );
  if (!ctx.globalState.get("welcomed")) { await ctx.globalState.update("welcomed", true); PraderaPanel.show(s); }
}

export async function deactivate() { await conexiones?.vivos.apagar().catch(() => undefined); await herramientas?.cerrar().catch(() => undefined); await db?.dispose(); }

// ---------------------------------------------------------------- helpers
async function importFiles(store: Store, filters: Record<string, string[]>) {
  const uris = await vscode.window.showOpenDialog({ canSelectMany: true, filters });
  for (const u of uris ?? []) {
    try { vscode.window.showInformationMessage(await store.importFile(u)); }
    catch (e) { vscode.window.showErrorMessage(`${path.basename(u.fsPath)}: ${e instanceof Error ? e.message : e}`); }
  }
}
async function pickBot(store: Store, withTemplate = false) {
  const bots = store.bots.filter(b => !withTemplate || b.template);
  if (!bots.length) { vscode.window.showWarningMessage(withTemplate ? "Ningún bot tiene plantilla asignada todavía." : "No hay bots en la pradera."); return; }
  const p = await vscode.window.showQuickPick(bots.map(b => ({ label: b.name, description: store.template(b.template?.id ?? "")?.name ?? "sin plantilla", bot: b })), { placeHolder: "¿Qué bot?" });
  return p?.bot;
}

/** Primera vez: carga las plantillas de ejemplo y suelta a Lia y Homura. En actualizaciones agrega las plantillas nuevas. */
async function seed(ctx: vscode.ExtensionContext, store: Store) {
  const dir = path.join(ctx.extensionPath, "templates");
  const first = !ctx.globalState.get("seeded");
  for (const f of await fs.readdir(dir).catch(() => [] as string[])) {
    if (!f.endsWith(".flow.json")) continue;
    try {
      const t = JSON.parse(await fs.readFile(path.join(dir, f), "utf8")) as FlowTemplate;
      if (first || !store.template(t.id)) { if (!validateFlow(t)) await store.upsertTemplate(t); }
      else { const cur = store.template(t.id); if (cur && !cur.categoria && t.categoria && !validateFlow(t)) await store.setCategoria(t.id, t.categoria, t.subcategoria ?? "");
        if (cur && t.vars && !validateFlow(t)) await store.migrarEntradas(t.id, t); }   // 0.24.1: tipo, etiqueta, grupo y obligatorias (0.23.3) · 0.23.1: las plantillas de fábrica ya guardadas reciben su categoría (solo si la persona no eligió una)
    } catch { /* plantilla de fábrica ilegible: se omite */ }
  }
  if (!first) return;
  await store.addBot({ kind: "samoyedo", name: "Lia", position: [-1.4, 1.2] });
  await store.addBot({ kind: "gata", name: "Homura", position: [1.5, 0.4] });
  await ctx.globalState.update("seeded", true);
}

class BotTree implements vscode.TreeDataProvider<Bot> {
  private _e = new vscode.EventEmitter<void>(); onDidChangeTreeData = this._e.event;
  constructor(private store: Store, private runner: FlowRunner) { store.onChange(() => this._e.fire()); runner.onEvent(() => this._e.fire()); }
  getChildren() { return this.store.bots; }
  getTreeItem(b: Bot): vscode.TreeItem {
    const t = b.template && this.store.template(b.template.id);
    const running = this.runner.isRunning(b.id);
    const item = new vscode.TreeItem(b.name, vscode.TreeItemCollapsibleState.None);
    item.description = `${this.store.praderas.length > 1 ? this.store.praderaOf(b).name + " · " : ""}${t ? t.name : "sin plantilla"}${b.schedule ? " · " + b.schedule : ""}${running ? " · trabajando" : b.asleep ? " · durmiendo" : ""}`;
    item.iconPath = new vscode.ThemeIcon(running ? "sync~spin" : b.asleep ? "circle-slash" : b.kind === "robot" ? "hubot" : "heart");
    item.contextValue = "bot";
    item.command = { command: "pradera.open", title: "Abrir" };
    (item as vscode.TreeItem & { bot: Bot }).bot = b;
    return item;
  }
}
