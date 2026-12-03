import { catalogoTarjeta } from "./contract";
import { explorar as explorarPerfil } from "../runner/navegador";
import * as vscode from "vscode";
import {canalLinkedInHost} from "./canalLinkedInHost";
import type { Store } from "../store";
import type { FlowRunner } from "../runner/engine";
import type { Connections } from "../runner/llm";
import type { AgentDb, ChatMsg, MemoryFact, Conversation } from "../db";
import { buildContract, parseReply } from "./contract";
import { consultarCapacidades, skillsParaPaso } from "./contextoCapacidades";
import { loadSkills, matchSkills } from "./skills";
import type { ConnectionInfo, FlowTemplate } from "../types";
import type { Notifier } from "../runner/notify";
import type { Accounts } from "../runner/accounts";
import type { Databases } from "../runner/db";
import { Turnos } from "./agenteTurnos";
import { abrirParaSesion } from "../runner/navegador";
import { globalesFaltantes } from "../variablesGlobales";
import { chatHtml } from "./chatHtml";
import { ChatConvs } from "./chatConvs";
import { capacidadesActuales } from "./capacidades";
import { VersionAviso, recargarVentana, versionEnEjecucion } from "../versionHost";

export interface Services {
  ctx: vscode.ExtensionContext; store: Store; runner: FlowRunner; conns: Connections; db: AgentDb; notifier: Notifier; dbs: Databases; accounts: Accounts;
  skillsBuiltin: string; skillsUser: string;
  goals?: import("./objetivoHost").GoalManager;
}


/**
 * El contrato del agente para un pedido: MCP marcados (con sus tools reales), skills que calzan, memoria durable, plantillas y bots.
 * Lo comparten el chat y el modo Objetivo (src/agent/objetivoHost.ts) para no duplicar la preparación.
 */
export async function prepareContract(s: Services, userText: string, servers: string[], recentText = "", herramientas = false, anotarSkills?: (ids: string[]) => void): Promise<string> {
  const configs = s.runner.mcp.configs();
  const mcpLines = servers.filter(n => !!configs[n]).map(name => `- ${name}${configs[name].description ? ": " + configs[name].description!.slice(0, 200) : ""} — consultar capacidades para sus herramientas`);
  const skills = await loadSkills(s.skillsBuiltin, s.skillsUser);
  const seleccionadas = skillsParaPaso(skills, userText, recentText);
  anotarSkills?.(seleccionadas.map(k => k.id));
  const praderas = s.store.praderas;                                     // el chat y el contrato conocen las cajas: un bot nuevo cae en la activa
  return buildContract({
    mcpLines,
    skills: seleccionadas.map(k => ({ name: k.name, description: k.description, body: k.body })),
    facts: s.db.facts().map(f => f.text), context: s.db.context(),
    templates: s.store.latestTemplates.map(t => ({ id: t.id, name: t.name, version: t.version, description: t.description })),
    bots: s.store.bots.map(b => ({ name: b.name, kind: b.kind, template: b.template?.id, pradera: praderas.length > 1 ? s.store.praderaOf(b).name : undefined })),
    praderaActiva: praderas.length > 1 ? s.store.praderaActiva.name : undefined,
    variables: s.store.variablesParaIA?.() ?? [],                       // 0.22.0: de una secreta el agente solo sabe que existe
    herramientas,                                                        // 0.23.0: con las herramientas de Pradera por MCP el contrato las prefiere a los bloques
  });
}

type ToChat =
  | { type: "init"; connections: ConnectionInfo[]; connection: string; servers: Array<{ name: string; on: boolean }>; bots: Array<{ id: string; name: string }>; history: ChatMsg[]; conversations: Conversation[]; conv: number; facts: MemoryFact[]; skills: Array<{ name: string; description: string }> }
  | { type: "conns"; connections: ConnectionInfo[]; connection: string }
  | { type: "conv"; conv: number; conversations: Conversation[]; history?: ChatMsg[] }
  | { type: "fin"; op: string; ok: boolean; error?: string }
  | { type: "pong"; v: string } | { type: "version"; actual: string; nueva?: string }
  | { type: "message"; msg: ChatMsg } | { type: "busy"; busy: boolean; label?: string } | { type: "proceso"; estado: "vivo" | "arrancando" } | { type: "note"; text: string; level?: "ok" | "warn" }
  | { type: "facts"; facts: MemoryFact[] } | { type: "contract"; text: string } | { type: "prefill"; text: string } | { type: "foco"; foco: { botId: string; bot: string; plantillaId: string; plantilla: string; deFabrica: boolean; sugerencias: string[] } }
  | { type: "pedirHecho"; id: number; estado: "guardado" | "omitido"; resumen?: string };
type FromChat = { op?: string } & (
  | { type: "ready" } | { type: "ping" } | { type: "version" } | { type: "recargar" } | { type: "reabrir" } | { type: "listarMem" } | { type: "listarConvs" }
  | { type: "send"; text: string; connection: string; servers: string[]; model?: string }
  | { type: "import"; id: number; assignTo?: string } | { type: "showJson"; id: number } | { type: "dryRun"; id: number } | { type: "addMcp"; id: number }
  | { type: "showContract"; servers: string[] } | { type: "forget"; id: number } | { type: "remember"; text: string }
  | { type: "newConv" } | { type: "openConv"; id: number } | { type: "deleteConv"; id: number } | { type: "connection"; id: string }
  | { type: "pedirGuardar"; id: number; valores: Record<string, string>; alcances: Record<string, string>; sitios: Record<string, string>; connection: string; servers: string[]; model?: string }
  | { type: "pedirOmitir"; id: number; connection: string; servers: string[]; model?: string }
  | { type: "abrirSesion"; id: number });

/**
 * Panel "Pradera · Agente": un agente de automatización que conversa por la conexión elegida
 * (CLI o cloud). Recuerda: el hilo y los hechos durables viven en SQLite; las skills se cargan
 * según el pedido. Las respuestas con bloque ```flow se validan y se importan con un click.
 *
 * 0.22.2: crear, abrir y eliminar una conversación mandan solo lo que cambia (src/agent/chatConvs.ts); las conexiones se sondean una vez (Connections.detect con vigencia) y el
 * panel se pinta con lo que ya hay mientras se confirma en segundo plano; cada acción del webview recibe un `fin` (con su error si falló) y hay latido contra un anfitrión caído.
 */
export class AgentChatPanel {
  static current: AgentChatPanel | undefined;
  private conv: number;
  private turnos: Turnos;
  private convs: ChatConvs;
  private version: VersionAviso;
  private skillsCache: Array<{ name: string; description: string }> | undefined;
  private disposables: vscode.Disposable[] = [];
  private sesiones = new Set<{ cerrar(): Promise<void> }>();

  static show(s: Services, prompt?: string, foco?: Extract<ToChat, { type: "foco" }>["foco"]) {
    if (AgentChatPanel.current) { AgentChatPanel.current.panel.reveal(); if (foco) AgentChatPanel.current.post({ type: "foco", foco }); if (prompt) AgentChatPanel.current.post({ type: "prefill", text: prompt }); return; }
    const panel = vscode.window.createWebviewPanel("pradera.agent", "Pradera · Agente", vscode.ViewColumn.Beside, AgentChatPanel.opciones(s));
    panel.iconPath = vscode.Uri.joinPath(s.ctx.extensionUri, "media", "icon.svg");
    AgentChatPanel.current = new AgentChatPanel(panel, s, prompt, foco);
  }
  static opciones(s: Services) { return { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [vscode.Uri.joinPath(s.ctx.extensionUri, "dist")] }; }
  /** VS Code reconstruye el panel al recargar la ventana o reiniciarse el anfitrión: se le pone el HTML y el JS de la versión que corre ahora, ya conectado. */
  static restaurar(s: Services, panel: vscode.WebviewPanel) {
    AgentChatPanel.current?.panel.dispose();
    panel.webview.options = AgentChatPanel.opciones(s);
    panel.iconPath = vscode.Uri.joinPath(s.ctx.extensionUri, "media", "icon.svg");
    AgentChatPanel.current = new AgentChatPanel(panel, s);
  }

  private constructor(readonly panel: vscode.WebviewPanel, private s: Services, private prefill?: string, private foco?: Extract<ToChat, { type: "foco" }>["foco"]) {
    this.conv = s.db.currentConversation({ version: versionEnEjecucion(s.ctx), caps: capacidadesActuales() });
    this.turnos = new Turnos({
      db: s.db, store: s.store, conns: s.conns as never, contrato: (t, sv, h) => this.contract(t, sv, h), canalLinkedIn:(p,id)=>{const c=s.conns.get(id), perfil=c ? s.conns.perfilDe(c,"chat") : undefined;return canalLinkedInHost(s.notifier,p,!!perfil?.herramientasPradera.includes("configurar_linkedin"));}, capacidad: (p, sv) => this.consultarCapacidad(p, sv), mcpExternos: sv => Object.fromEntries(Object.entries(s.runner.mcp.configs()).filter(([n]) => sv.includes(n))), post: m => this.panel.webview.postMessage(m),
      perfilesBase: s.ctx.globalStorageUri.fsPath, cwd: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath,
      compartePersonal: true,
      explorar: o => o.perfil ? explorarPerfil(o) : s.runner.explorarPersonal(o, { id: "chat:" + this.conv, name: "Asistente de Pradera" }),
      permitirExplorar: i => this.permitirExplorar(i), version: versionEnEjecucion(s.ctx),
    }, this.conv);
    this.convs = new ChatConvs({ db: s.db, post: m => this.panel.webview.postMessage(m), get: () => this.conv, set: id => { this.conv = id; }, meta: () => ({ version: versionEnEjecucion(s.ctx), caps: capacidadesActuales() }) });
    this.version = new VersionAviso(s.ctx, m => this.post(m));
    s.db.onSaveError = e => this.post({ type: "note", text: `No pude guardar la base del agente en disco: ${e instanceof Error ? e.message : e}. Los datos siguen en memoria y se reintenta en el próximo cambio.`, level: "warn" });
    panel.webview.html = this.html();
    panel.onDidDispose(() => { this.version.dispose(); AgentChatPanel.current = undefined; this.disposables.forEach(d => d.dispose()); for (const x of this.sesiones) void x.cerrar().catch(() => undefined); }, null, this.disposables);
    panel.onDidChangeViewState?.(() => { if (panel.visible) void this.version.enviar(); }, null, this.disposables);
    panel.webview.onDidReceiveMessage((m: FromChat) => void this.recibir(m), null, this.disposables);
  }
  private post(m: ToChat) { this.panel.webview.postMessage(m); }
  /** Las herramientas de Pradera (src/mcpPraderaHost.ts) piden al chat mirar una página o mostrar un formulario: pasan por las mismas barreras que los bloques de texto. */
  explorarParaHerramienta(ex: import("./contract").Explorar) { this.turnos.conv = this.conv; return this.turnos.explorarParaHerramienta(ex); }
  pedirDatosHerramienta(p: import("../variablesGlobales").PedirPedido) { this.turnos.conv = this.conv; return this.turnos.pedirDatosHerramienta(p); }

  /** Cada mensaje del webview que trae `op` recibe su `fin` (con el error si falló): ninguna acción queda en silencio. */
  private async recibir(m: FromChat) {
    try { await this.onMessage(m); if (m.op) this.post({ type: "fin", op: m.op, ok: true }); }
    catch (e) {
      const msg = String(e instanceof Error ? e.message : e);
      if (m.op) this.post({ type: "fin", op: m.op, ok: false, error: msg }); else this.post({ type: "note", text: msg, level: "warn" });
    }
  }

  /** Estado completo: SOLO al abrir el panel (y al agregar un servidor MCP). Pinta con lo que ya se sabe de las conexiones; si falta confirmar algún programa, lo hace en segundo plano. */
  private async init() {
    const cfg = vscode.workspace.getConfiguration("pradera");
    const visibles = (cs: ConnectionInfo[]) => cs.filter(c => c.kind !== "image" && c.kind !== "voice" && c.kind !== "elevenlabs" && c.kind !== "imagelocal");
    const elegir = (cs: ConnectionInfo[]) => { const c0 = cfg.get<string>("agent.connection", "claude"); return cs.find(c => c.id === c0)?.found ? c0 : cs.find(c => c.found)?.id ?? c0; };
    const connections = visibles(await this.s.conns.detectado());
    this.skillsCache ??= (await loadSkills(this.s.skillsBuiltin, this.s.skillsUser)).map(k => ({ name: k.name, description: k.description }));
    this.post({
      type: "init", connections, connection: elegir(connections),
      servers: Object.keys(this.s.runner.mcp.configs()).map(name => ({ name, on: false })),
      bots: this.s.store.bots.map(b => ({ id: b.id, name: b.name })),
      history: this.s.db.messages(this.conv), conversations: this.s.db.conversations(), conv: this.conv,
      facts: this.s.db.facts(), skills: this.skillsCache,
    });
    if (this.foco) { this.post({ type: "foco", foco: this.foco }); this.foco = undefined; }
    if (this.prefill) { this.post({ type: "prefill", text: this.prefill }); this.prefill = undefined; }
    void this.version.enviar();
    if ((connections as Array<{ sinConfirmar?: boolean }>).some(c => c.sinConfirmar)) {
      void this.s.conns.detect().then(cs => { const v = visibles(cs); this.post({ type: "conns", connections: v, connection: elegir(v) }); }).catch(() => undefined);
    }
  }

  async consultarCapacidad(p: import("./contextoCapacidades").PedidoCapacidad, servers: string[]) {
    return consultarCapacidades({
      skills: () => loadSkills(this.s.skillsBuiltin, this.s.skillsUser),
      servidores: () => Object.entries(this.s.runner.mcp.configs()).map(([nombre,c]) => ({nombre,descripcion:c.description})),
      tarjeta: catalogoTarjeta,
      herramientas: nombre => this.s.runner.mcp.listTools(nombre),
    }, p, servers);
  }

  private async contract(userText: string, servers: string[], herramientas = false) {
    const recent = this.s.db.messages(this.conv, 4).filter(m => m.role === "user").map(m => m.text).join(" ");
    return prepareContract(this.s, userText, servers, recent, herramientas);
  }

  private async onMessage(m: FromChat) {
    const { db, store } = this.s;
    switch (m.type) {
      case "ready": return this.init();
      case "ping": return this.post({ type: "pong", v: this.version.actual });
      case "version": return this.version.enviar();
      case "recargar": return recargarVentana(this.s);
      case "reabrir": { const s = this.s; this.panel.dispose(); return void AgentChatPanel.show(s); }
      case "listarMem": return this.post({ type: "facts", facts: db.facts() });
      case "listarConvs": return this.post({ type: "conv", conv: this.conv, conversations: db.conversations() });
      case "send": this.turnos.conv = this.conv; return this.turnos.enviar(m.text, m.connection, m.servers, m.model);
      case "pedirGuardar": {
        this.turnos.conv = this.conv;
        const espera = this.turnos.hayEspera(m.id);                  // una herramienta (pedir_datos) esperaba este formulario: ella devuelve el resultado, no se manda otro mensaje
        const paraIA = await this.turnos.guardarFormulario(m.id, m.valores, m.alcances, m.sitios);       // si falla, el error llega al formulario por el `fin`
        this.post({ type: "note", text: "Datos guardados. Las claves quedaron cifradas en el IDE.", level: "ok" });
        if (espera) return;
        return this.turnos.enviar(`Guardé los datos que pediste:\n${paraIA}\nSigue con el pedido.`, m.connection, m.servers, m.model);
      }
      case "pedirOmitir": { this.turnos.conv = this.conv; const espera = this.turnos.hayEspera(m.id); this.turnos.omitirFormulario(m.id); if (espera) return; return this.turnos.enviar("Ahora no quiero darte esos datos. Sigue sin ellos o dime qué otra opción hay.", m.connection, m.servers, m.model); }
      case "abrirSesion": {
        const x = (db.message(m.id)?.extra as { sesion?: { url: string; perfil: string } } | undefined)?.sesion; if (!x) return;
        const h = await abrirParaSesion({ url: x.url, perfil: x.perfil, perfilesBase: this.s.ctx.globalStorageUri.fsPath }); this.sesiones.add(h); void h.cerrado.then(() => this.sesiones.delete(h));
        return this.post({ type: "note", text: `Se abrió una ventana con el perfil «${x.perfil}»: inicia sesión ahí y ciérrala. Pradera no escribe nada y no guarda tu clave; la sesión queda en el perfil.`, level: "ok" });
      }
      case "connection": return void vscode.workspace.getConfiguration("pradera").update("agent.connection", m.id, vscode.ConfigurationTarget.Global);
      case "showContract": return this.post({ type: "contract", text: `# Pradera v${this.version.actual}\n\n` + await this.contract("", m.servers) });
      case "remember": { if (db.remember(m.text, "usuario")) this.post({ type: "facts", facts: db.facts() }); return; }
      case "forget": { db.forget(m.id); return this.post({ type: "facts", facts: db.facts() }); }
      case "newConv": return this.convs.nueva(m.op);
      case "openConv": return this.convs.abrir(m.id, m.op);
      case "deleteConv": return this.convs.eliminar(m.id, m.op);
      case "showJson": {
        const f = db.message(m.id)?.flow; if (!f) return;
        const doc = await vscode.workspace.openTextDocument({ language: "json", content: JSON.stringify(f, null, 2) });
        return void vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.One, preview: true });
      }
      case "import": {
        const f = db.message(m.id)?.flow as FlowTemplate | undefined; if (!f) return;
        await store.upsertTemplate(f);
        db.setContext("última plantilla trabajada", `${f.id} v${f.version} — ${f.name}`);
        let assigned: string | undefined;
        if (m.assignTo === "__new__") { const b = await store.addBot({ kind: "robot", template: { id: f.id, version: f.version } }); assigned = b.name; }
        else if (m.assignTo) { await store.updateBot({ id: m.assignTo, template: { id: f.id, version: f.version } }); assigned = store.bot(m.assignTo)?.name; }
        const faltan = globalesFaltantes(f, store.globals.names());
        const botId = m.assignTo === "__new__" ? store.bots.find(b => b.name === assigned)?.id : m.assignTo;
        const aplicados = botId ? await store.aplicarPendientes(botId, f.id) : [];
        if (faltan.length) this.post({ type: "note", text: `La plantilla usa ${faltan.length === 1 ? "la variable global" : "las variables globales"} ${faltan.map(n => `«${n}»`).join(", ")} que no ${faltan.length === 1 ? "existe" : "existen"} todavía: créa${faltan.length === 1 ? "la" : "las"} en Tools y MCP → Variables o pídeselas al agente.`, level: "warn" });
        return this.post({ type: "note", text: `✓ "${f.name}" v${f.version} guardada en Plantillas${assigned ? ` y asignada a ${assigned}` : ""}${aplicados.length ? ` · datos aplicados al bot: ${aplicados.join(", ")}` : ""}`, level: "ok" });
      }
      case "dryRun": {
        const f = db.message(m.id)?.flow as FlowTemplate | undefined; if (!f) return;
        const lines = f.steps.map((s, i) => `${i + 1}. [${s.kind}${"op" in s && s.op ? "." + s.op : ""}] ${s.title}${s.writes ? "  ⚠ escribe" : ""}${"saveAs" in s && s.saveAs ? `  → steps.${s.saveAs}` : ""}`);
        return void vscode.window.showInformationMessage(`Plan de "${f.name}"`, { modal: true, detail: lines.join("\n") });
      }
      case "addMcp": {
        const p = db.message(m.id)?.mcp as { name: string; config: Record<string, unknown> } | undefined; if (!p) return;
        const ok = await vscode.window.showWarningMessage(`¿Agregar el servidor MCP "${p.name}"?`, { modal: true, detail: `Se ejecutará en tu equipo:\n${JSON.stringify(p.config, null, 2)}` }, "Agregar");
        if (ok !== "Agregar") return;
        await this.s.runner.mcp.addServer(p.name, p.config);
        this.post({ type: "note", text: `✓ Servidor MCP "${p.name}" agregado. Márcalo arriba para que el agente vea sus herramientas.`, level: "ok" });
        return this.init();
      }
    }
  }

  /** El agente quiere mirar un sitio (solo lectura): se le pregunta a la persona, con el dominio y el perfil. «Permitir siempre» lo recuerda por dominio. */
  private async permitirExplorar(i: { host: string; url: string; perfil: string }): Promise<boolean> {
    const lista = this.s.ctx.globalState.get<string[]>("exploreAllowed", []);
    if (lista.includes(i.host)) return true;
    const pick = await vscode.window.showInformationMessage(`El agente quiere mirar ${i.host} para armar el flujo (solo lectura: no hace clic ni escribe).`,
      { modal: true, detail: `Dirección: ${i.url}\nPerfil de navegador: ${i.perfil}\nVe el texto de la página, sus botones y la forma de los datos que carga. No ve tus contraseñas ni tus cookies.` }, "Permitir", "Permitir siempre este sitio");
    if (pick === "Permitir siempre este sitio") await this.s.ctx.globalState.update("exploreAllowed", [...lista, i.host]);
    return pick === "Permitir" || pick === "Permitir siempre este sitio";
  }

  private html() {
    const nonce = Array.from({ length: 24 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)]).join("");
    const dist = (f: string) => this.panel.webview.asWebviewUri(vscode.Uri.joinPath(this.s.ctx.extensionUri, "dist", f)).toString();
    return chatHtml({ nonce, cspSource: this.panel.webview.cspSource, pedirUri: dist("pedirDatos.js"), cargaUri: dist("chatLib.js"), version: this.version.actual });
  }
}
