import { esRedMarca, marcaDeCuenta, problemaNombre, type GrupoCuentas } from "./gruposCuentas";
import { copiarBotAMarca, type CopiaBot } from "./copiarBot";
import { copiaPropiaDeBot, firmaPaso, pasosIguales, origenDeCopia } from "./plantillaBot";
import { apagarDestinosDeFabrica, destinosDeBotNuevo, type RedVideo } from "./publicaciones";
import * as vscode from "vscode";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { renameSeguro } from "./fsSeguro";
import { ANIM_FAUNA, PERSONAJES } from "./personajes";
import { matchingViews, sourceOf, updateView, vistasEfectivas, type ViewStates } from "./resultViews";
import { acumularLlm } from "./llmAcum";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Bot, FlowTemplate, LastRun, LlmTotal, LlmUsage, RegistroCumplido, RunRecord } from "./types";
import { agregarCumplido } from "./agent/objetivoRutas";
import { idLibre, repararIds } from "./botsIds";
import { posicionLibre, separarEncimados } from "./posicionesBots";
import { validateFlow } from "./agent/contract";
import { confirmarSinLlaves } from "./seguridadCompartir";
import { flowsOf } from "./types";
import { isCodeStep } from "./runner/codeHash";
import { MAX_RUNS } from "./runner/traza";
import { migrarEntradas } from "./runner/entradas";
import { GlobalVars, globalesUsadas, globalesFaltantes, normalizarSitio, validarValor, type Alcance, type CampoPedido, type PedirPedido } from "./variablesGlobales";
import { ordenar, praderaDe, migrar, validarNombre, idNuevo, eliminar as eliminarPradera, reordenar, ubicacion, marcaDePradera, atarMarca, limpiarMarca, marcaParaBotNuevo, botsSinMarca, parcheMover, type Pradera } from "./praderas";

/**
 * Persistencia: bots y plantillas viven en globalState (JSON plano) y se
 * importan/exportan como .bot.json / .flow.json / bundle. Los secretos se guardan en
 * SecretStorage bajo `pradera:<botId>:<VAR>` y NUNCA se exportan.
 */
const NAMES: Record<string, string[]> = {
  samoyedo: ["Lia", "Nieve", "Mochi", "Shiro", "Kuma"],
  gata: ["Homura", "Mishi", "Rei", "Luna", "Kuro"],
  robot: [PERSONAJES.robot.nombre, "Bolt", "Tako", "Pascal", "Momo", "Nori"],
  zorro: [PERSONAJES.zorro.nombre, "Canelo", "Ámbar", "Fuego", "Tilo"],
  mapache: [PERSONAJES.mapache.nombre, "Bruno", "Trufa", "Mota", "Sombra"],
};
export const MODEL_ANIMS = ["idle", "walk", "work", "sleep", "celebrate", "wave"] as const;

export class Store {
  private readonly _onChange = new vscode.EventEmitter<void>();
  readonly onChange = this._onChange.event;

  constructor(private ctx: vscode.ExtensionContext) { this.globals = new GlobalVars(ctx); this.globals.onChange(() => this._onChange.fire()); }

  // ---------- lectura
  get bots(): Bot[] { return this.ctx.globalState.get<Bot[]>("bots", []); }
  get templates(): FlowTemplate[] { return this.ctx.globalState.get<FlowTemplate[]>("templates", []); }
  get lastRuns(): Record<string, LastRun> { return this.ctx.globalState.get<Record<string, LastRun>>("lastRuns", {}); }
  bot(id: string) { return this.bots.find(b => b.id === id); }
  template(id: string, version?: number) {
    const all = this.templates.filter(t => t.id === id).sort((a, b) => b.version - a.version);
    return (version != null ? all.find(t => t.version === version) : undefined) ?? all[0];
  }
  /** Última versión de cada plantilla. */
  get latestTemplates(): FlowTemplate[] {
    const m = new Map<string, FlowTemplate>();
    for (const t of this.templates) if ((m.get(t.id)?.version ?? 0) < t.version) m.set(t.id, t);
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  // ---------- praderas (cajas de bots: organización visual; no cambian nada de cómo corren los bots)
  get praderas(): Pradera[] { return ordenar(this.ctx.globalState.get<Pradera[]>("praderas", [])); }
  /** La pradera que se está mirando (la última que se abrió; si ya no existe, la primera). */
  get praderaActiva(): Pradera { const l = this.praderas, id = this.ctx.globalState.get<string>("praderaActiva", ""); return l.find(p => p.id === id) ?? l[0]; }
  praderaOf(bot: Pick<Bot, "pradera">): Pradera { return praderaDe(this.praderas, bot); }
  /** « (pradera «X»)» si hay más de una; para los avisos de aprobación. */
  praderaLabel(bot: Pick<Bot, "pradera">): string { return ubicacion(this.praderas, bot); }
  /** Store viejo → praderas: queda «Pradera 1» con todos los bots que ya existían, sin perder nada. Se llama una vez al activar. */
  /** Bots con el mismo id (o sin id) se separan: el primero conserva el suyo y los demás reciben uno nuevo. Se llama una vez al activar. Devuelve los cambios. */
  async repararBots() {
    const r = repararIds(this.bots, () => randomUUID().slice(0, 8));
    if (r.cambios.length) await this.saveBots(r.bots);
    return r.cambios;
  }
  /** Bots encimados (misma pradera, a menos de ~1,4 de otro) se separan por id; no cambia nada más. Se llama una vez al activar. */
  async repararPosiciones() {
    const r = separarEncimados(this.bots);
    if (r.cambios.length) await this.saveBots(r.bots);
    return r.cambios;
  }
  /** 2026-12-02: Instagram queda fuera. UNA vez, los bots que ya existen parten con ese destino apagado (por id, nunca por nombre); si la persona lo enciende después, no se vuelve a apagar. Devuelve los ids cambiados. */
  async apagarDestinosDeFabricaUnaVez(): Promise<string[]> {
    const clave = "migracion.destinosDeFabrica.2026-12-02";
    if (this.ctx.globalState.get<boolean>(clave, false)) return [];
    const r = apagarDestinosDeFabrica(this.bots);
    if (r.ids.length) await this.saveBots(r.bots);
    await this.ctx.globalState.update(clave, true);
    return r.ids;
  }
  async migrarPraderas() {
    const before = this.bots, m = migrar(this.ctx.globalState.get<Pradera[]>("praderas", []), before);
    if (!m.cambio) return;
    await this.ctx.globalState.update("praderas", m.praderas);
    if (m.bots.some((b, i) => b.pradera !== before[i].pradera)) await this.saveBots(m.bots); else this._onChange.fire();
  }
  private async savePraderas(l: Pradera[]) { await this.ctx.globalState.update("praderas", l); this._onChange.fire(); }
  async setPraderaActiva(id: string) { if (!this.praderas.some(p => p.id === id)) throw new Error("Esa pradera no existe."); await this.ctx.globalState.update("praderaActiva", id); this._onChange.fire(); }
  async addPradera(raw: unknown, clave?: string): Promise<Pradera> {
    const l = this.praderas, v = validarNombre(l, raw); if (!v.ok) throw new Error(v.error);
    const p: Pradera = { id: idNuevo(l), name: v.name, orden: l.length, ...(clave ? { clave } : {}) };
    await this.savePraderas([...l, p]); return p;
  }
  async renamePradera(id: string, raw: unknown) {
    const l = this.praderas, v = validarNombre(l, raw, id); if (!v.ok) throw new Error(v.error);
    if (!l.some(p => p.id === id)) throw new Error("Esa pradera no existe.");
    await this.savePraderas(l.map(p => (p.id === id ? { ...p, name: v.name } : p)));
  }
  async configurarEntorno(id: string, patch: Pick<Partial<Pradera>, "entorno" | "mareaHoras" | "floracionMin">) {
    const list = this.praderas;
    if (!list.some(p => p.id === id)) throw new Error("Esa pradera no existe.");
    await this.savePraderas(list.map(p => p.id === id ? { ...p, ...patch } : p));
  }
  async reordenarPradera(id: string, dir: -1 | 1) { await this.savePraderas(reordenar(this.praderas, id, dir)); }
  /** Elimina una pradera. Con bots adentro exige `destino` y los mueve ahí: nunca se borra un bot por borrar la caja. La última no se elimina. */
  async removePradera(id: string, destino?: string) {
    const r = eliminarPradera(this.praderas, this.bots, id, destino); if (!r.ok) throw new Error(r.error);
    const activa = this.praderaActiva.id;
    await this.ctx.globalState.update("praderas", r.praderas);
    await this.ctx.globalState.update("bots", r.bots);
    if (activa === id) await this.ctx.globalState.update("praderaActiva", destino && r.praderas.some(p => p.id === destino) ? destino : r.praderas[0].id);
    this._onChange.fire();
  }
  /**
   * Mueve un bot a otra pradera. Por sí solo NUNCA cambia su marca ni sus cuentas: `salida: "pasar"` (la eligió la persona) lo pasa a la marca de la pradera destino.
   */
  async moveBot(botId: string, praderaId: string, salida: "conservar" | "pasar" = "conservar") {
    if (!this.praderas.some(p => p.id === praderaId)) throw new Error("Esa pradera no existe.");
    if (!this.bot(botId)) throw new Error("Bot no encontrado.");
    const marca = marcaDePradera(this.praderas, praderaId, this.gruposCuentas);
    if (salida === "pasar" && !marca) throw new Error("La pradera destino no tiene marca.");
    await this.updateBot({ id: botId, ...parcheMover(praderaId, salida, marca?.id) });
  }
  /** Ata (o suelta, con `undefined`) la marca de una pradera. No toca a los bots: ponerles la marca es una acción aparte, con confirmación. */
  async atarMarcaPradera(id: string, marcaId: string | undefined) { await this.savePraderas(atarMarca(this.praderas, id, marcaId, this.gruposCuentas)); }
  /** «Ponerles la marca de la pradera» a los bots que siguen sin marca (los `ids` que la persona confirmó, y solo si todavía no tienen marca). Devuelve cuántos cambió. */
  async ponerMarcaDePraderaA(praderaId: string, ids: string[]): Promise<number> {
    const marca = marcaParaBotNuevo(this.praderas, praderaId, this.gruposCuentas);
    if (!marca) throw new Error("La pradera no tiene una marca activa.");
    const validos = new Set(botsSinMarca(this.praderas, this.bots, praderaId, this.gruposCuentas).map(b => b.id).filter(id => ids.includes(id)));
    if (!validos.size) return 0;
    await this.saveBots(this.bots.map(b => (validos.has(b.id) ? { ...b, grupoCuentas: marca } : b)));
    return validos.size;
  }

  // ---------- escritura
  async saveBots(bots: Bot[]) { await this.ctx.globalState.update("bots", bots); this._onChange.fire(); }
  async saveTemplates(ts: FlowTemplate[]) { await this.ctx.globalState.update("templates", ts); this._onChange.fire(); }
  async setLastRun(botId: string, run: LastRun) { await this.ctx.globalState.update("lastRuns", { ...this.lastRuns, [botId]: run }); this._onChange.fire(); }

  async addBot(partial: Partial<Bot> & { kind: string }): Promise<Bot> {
    const kind = partial.kind;
    const used = new Set(this.bots.map(b => b.name));
    const pool = NAMES[kind] ?? ["Bot"];
    // nombres propios mientras alcancen; después "Lia 2", "Lia 3"… (nunca el nombre del modelo repetido)
    const numbered = () => { for (let i = 2; ; i++) for (const n of pool) if (!used.has(`${n} ${i}`)) return `${n} ${i}`; };
    const name = partial.name ?? pool.find(n => !used.has(n)) ?? numbered();
    const bot: Bot = {
      schema: "pradera.bot/1", id: idLibre(new Set(this.bots.map(b => b.id)), () => randomUUID().slice(0, 8)), name,
      model: { file: `${kind}.glb`, anims: [...MODEL_ANIMS, ...(ANIM_FAUNA[kind] ?? [])] },
      engine: vscode.workspace.getConfiguration("pradera").get<string>("agent.connection", "claude"), vars: {},
      pradera: this.praderaActiva.id,                       // un bot nuevo cae en la pradera que se está mirando
      ...partial, kind,
    };
    bot.destinos = destinosDeBotNuevo(bot.destinos);                       // 2026-12-02: Instagram parte apagado (se enciende a mano en «Destinos activos»)
    // un bot nuevo (normal o con objetivo) nace en un punto libre de SU pradera, nunca encima de otro
    bot.position = posicionLibre(this.bots.filter(b => (b.pradera ?? "") === (bot.pradera ?? "")).map(b => b.position ?? [0, 0]), Math.random, partial.position);
    if (!bot.id || this.bots.some(b => b.id === bot.id)) bot.id = idLibre(new Set(this.bots.map(b => b.id)), () => randomUUID().slice(0, 8));   // un `id` que viene en el pedido tampoco puede repetir el de otro bot
    // un bot nuevo en una pradera con marca nace con esa marca (sus cuentas); una marca que ya viene en el pedido manda
    if (partial.grupoCuentas === undefined) { const m = marcaParaBotNuevo(this.praderas, bot.pradera ?? this.praderaActiva.id, this.gruposCuentas); if (m) bot.grupoCuentas = m; }
    await this.saveBots([...this.bots, bot]);
    return bot;
  }
  get gruposCuentas(): GrupoCuentas[] { return this.ctx.globalState.get<GrupoCuentas[]>("gruposCuentas", []); }

  /** Crea o actualiza una marca con sus cuentas (alta inicial de Homura). Mismas reglas que la pantalla Marcas: nombre y cuenta de una sola marca. */
  async guardarGrupo(nombre: string, cuentas: GrupoCuentas["cuentas"], id?: string) {
    const grupos = this.gruposCuentas;
    const p = problemaNombre(grupos, nombre, id); if (p) throw new Error(p);
    if (id && !grupos.some(g => g.id === id)) throw new Error("La marca ya no existe.");
    for (const cuentaId of Object.values(cuentas)) { const dueña = marcaDeCuenta(grupos, cuentaId, id); if (dueña) throw new Error("Esa cuenta ya es de la marca «" + dueña.nombre + "».") }
    const grupo = { ...grupos.find(g => g.id === id), id: id || randomUUID(), nombre: nombre.trim(), cuentas };   // conserva archivada/nota
    await this.ctx.globalState.update("gruposCuentas", [...grupos.filter(g => g.id !== id), grupo]);
    this._onChange.fire();
    return grupo;
  }

  /** Pantalla Marcas: guarda la lista ya calculada por las funciones puras de gruposCuentas.ts. */
  async guardarMarcas(grupos: GrupoCuentas[]) {
    await this.ctx.globalState.update("gruposCuentas", grupos);
    // una marca borrada no puede quedar atada a una pradera
    const colgadas = this.praderas.filter(p => p.marcaId && !grupos.some(g => g.id === p.marcaId));
    if (colgadas.length) await this.ctx.globalState.update("praderas", colgadas.reduce((l, p) => limpiarMarca(l, p.marcaId!), this.praderas));
    this._onChange.fire();
  }

  /** HU-4: copia un bot a otra marca y la persiste. Sin corridas, gasto, publicaciones ni objetivos: solo el flujo y su configuración. */
  async copiarBotAMarca(id: string, marca: string, redes?: readonly RedVideo[]): Promise<CopiaBot> {
    const origen = this.bots.find(b => b.id === id);
    if (!origen) throw new Error("El bot ya no existe.");
    const copia = copiarBotAMarca(origen, marca, this.gruposCuentas, randomUUID().slice(0, 8), redes);
    await this.saveBots([...this.bots, copia.bot]);
    return copia;
  }

  /** Bots efímeros que ya cumplieron su objetivo y desaparecieron (más recientes primero, tope 50). Viven en el globalState de la extensión. */
  get cumplidos(): RegistroCumplido[] { return this.ctx.globalState.get<RegistroCumplido[]>("botsCumplidos", []); }
  async registrarCumplido(r: RegistroCumplido) { await this.ctx.globalState.update("botsCumplidos", agregarCumplido(this.cumplidos, r)); this._onChange.fire(); }
  async updateBot(patch: Partial<Bot> & { id: string }) {
    if (patch.grupoCuentas && !this.gruposCuentas.some(g => g.id === patch.grupoCuentas)) throw new Error("Esa marca ya no existe.");
    if (patch.name !== undefined) { patch.name = patch.name.trim().slice(0, 24); if (!patch.name) delete patch.name; }
    await this.saveBots(this.bots.map(b => (b.id === patch.id ? { ...b, ...patch } : b)));
  }
  async removeBot(id: string) {
    await this.clearRuns(id).catch(() => {});
    await this.ctx.secrets.delete(this.webhookKey(id));
    const { [id]: _, ...rest } = this.lastRuns;
    await this.ctx.globalState.update("lastRuns", rest);
    await this.saveBots(this.bots.filter(b => b.id !== id));
    await this.ctx.globalState.update(this.chatKey(id), undefined);
    const viewPrefix = "result-views:" + JSON.stringify([id]).slice(0, -1) + ",";
    for (const key of this.ctx.globalState.keys?.() ?? []) {
      if (key.startsWith(viewPrefix)) await this.ctx.globalState.update(key, undefined);
    }
  }
  async upsertTemplate(t: FlowTemplate, o: { actualizarBots?: boolean } = {}) {
    const rest = this.templates.filter(x => !(x.id === t.id && x.version === t.version));
    await this.saveTemplates([...rest, t]);
    // los bots que usan esta plantilla pasan a la versión más nueva
    const latest = this.template(t.id)!;
    if (o.actualizarBots !== false && this.bots.some(b => b.template?.id === t.id && b.template.version !== latest.version))
      await this.saveBots(this.bots.map(b => (b.template?.id === t.id ? { ...b, template: { id: t.id, version: latest.version } } : b)));
  }
  /** «Mover a…»: fija (o, vacío, quita) la categoría que eligió la persona; manda sobre la deducida y viaja al exportar. No cambia la versión ni las tarjetas. */
  async setCategoria(id: string, categoria: string, subcategoria: string) {
    const t = this.template(id); if (!t) throw new Error("Esa plantilla ya no existe.");
    const limpio = (v: string) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 40);
    const { categoria: _c, subcategoria: _s, ...resto } = t as FlowTemplate;
    const c = limpio(categoria), sc = limpio(subcategoria);
    await this.upsertTemplate({ ...resto, ...(c ? { categoria: c, ...(sc ? { subcategoria: sc } : {}) } : {}) } as FlowTemplate);
  }
  /**
   * 0.24.1: las plantillas de fábrica ya instaladas reciben `required`, tipo, etiqueta, grupo y orden nuevos (ver `migrarEntradas`): nunca pisan lo que la persona fijó ni los valores de sus bots.
   * No cambia la versión ni las tarjetas.
   */
  async migrarEntradas(id: string, fabrica: FlowTemplate) {
    const t = this.template(id); if (!t?.vars) return;
    const vars = migrarEntradas(t.vars, fabrica.vars, (t.version ?? 1) <= (fabrica.version ?? 1)); if (!vars) return;
    await this.upsertTemplate({ ...t, vars } as FlowTemplate);
  }
  async deleteTemplate(id: string) {
    await this.ctx.globalState.update("templates", this.templates.filter(t => t.id !== id));
    await this.saveBots(this.bots.map(b => (b.template?.id === id ? { ...b, template: undefined } : b)));
  }
  /**
   * Editar la plantilla de un bot que es de fábrica: se le entrega la copia propia de trabajo (la de fábrica no se toca). 0.37.11: abrir «Editar» NO guarda nada ni cambia la plantilla del bot:
   * la copia se crea al GUARDAR un cambio real (`guardarDesdeEditor`). Devuelve la copia y si es nueva (todavía sin guardar).
   */
  async plantillaPropiaDeBot(botId: string): Promise<{ template: FlowTemplate; nueva: boolean }> {
    const bot = this.bot(botId); if (!bot) throw new Error("Bot no encontrado.");
    const base = bot.template ? this.template(bot.template.id) : undefined; if (!base) throw new Error("Este bot no tiene plantilla: elige una antes de editarla.");
    const copia = copiaPropiaDeBot(base, bot), existente = this.template(copia.id);
    return { template: existente ?? copia, nueva: !existente };
  }
  /**
   * Guardar desde el editor. Con `botId` y una copia propia que aún no existe, solo se crea si los pasos o las entradas cambiaron de verdad respecto de su origen;
   * si no, el bot sigue con la plantilla original. Al crearla, el bot pasa a ella. Devuelve si se guardó.
   */
  async guardarDesdeEditor(t: FlowTemplate, botId?: string): Promise<{ guardada: boolean }> {
    const bot = botId ? this.bot(botId) : undefined, nueva = !this.template(t.id);
    if (bot && t.origen && nueva) {
      const iguales = this.templates.filter(x => x.id === t.origen!.id).some(v => pasosIguales(t, v) && JSON.stringify(firmaPaso(v.vars ?? {})) === JSON.stringify(firmaPaso(t.vars ?? {})));
      if (iguales) return { guardada: false };
    }
    await this.upsertTemplate(t);
    if (bot && t.origen && bot.template?.id !== t.id) await this.updateBot({ id: bot.id, template: { id: t.id, version: t.version } });
    return { guardada: true };
  }
  /** 0.37.11: «Volver a la plantilla original»: el bot deja su copia propia y usa la última versión de la plantilla de la que salió. La copia no se borra. */
  async volverAPlantillaOriginal(botId: string): Promise<{ mensaje: string }> {
    const bot = this.bot(botId); if (!bot?.template) throw new Error("Bot sin plantilla.");
    const t = this.template(bot.template.id), o = t && origenDeCopia(t, bot.id), origen = o && this.template(o.id);
    if (!t || !o || !origen) throw new Error("La plantilla de este bot no es una copia propia, o la original ya no está instalada.");
    await this.updateBot({ id: bot.id, template: { id: origen.id, version: origen.version } });
    return { mensaje: `${bot.name} volvió a la plantilla original «${origen.name}» v${origen.version}. Su copia propia (${t.name}) sigue en Plantillas.` };
  }
  async duplicateTemplate(id: string): Promise<FlowTemplate | undefined> {
    const t = this.template(id); if (!t) return;
    let nid = `${t.id}-copia`, n = 2; while (this.template(nid)) nid = `${t.id}-copia-${n++}`;
    const copy: FlowTemplate = { ...structuredClone(t), id: nid, name: `${t.name} (copia)`, version: 1 };
    await this.upsertTemplate(copy);
    return copy;
  }

  private viewKey(bot: string, template: string) { return "result-views:" + JSON.stringify([bot, template]); }

  resultViews(bot: string, template: FlowTemplate): ViewStates {
    const stored = this.ctx.globalState.get<ViewStates>(this.viewKey(bot, template.id), {});
    return Object.fromEntries(vistasEfectivas(this.bot(bot), template).flatMap(v => {      // la vista propia del bot (override) manda sobre la de la plantilla
      const saved = stored[v.id];
      return saved?.source === sourceOf(v) ? [[v.id, saved]] : [];
    }));
  }

  async recordViews(bot: string, template: FlowTemplate, flow: string, at: string, ok: boolean, steps: Record<string, unknown>, secrets: string[]) {
    const views = matchingViews({ ...template, views: vistasEfectivas(this.bot(bot), template) }, flow);
    if (!views.length || !this.bot(bot)) return;
    const state = this.resultViews(bot, template);
    for (const view of views) {
      const raw = Object.prototype.hasOwnProperty.call(steps, view.step) ? steps[view.step] : undefined;
      state[view.id] = updateView(view, state[view.id], at, ok, raw, secrets);
    }
    await this.ctx.globalState.update(this.viewKey(bot, template.id), state);
  }

  /** Guarda lecturas ya calculadas (p. ej. al cambiar la spec desde el chat visual: se repinta con la última corrida sin esperar otra). */
  async saveViewStates(bot: string, template: string, states: ViewStates) { await this.ctx.globalState.update(this.viewKey(bot, template), states); }

  private chatKey(bot: string) { return "vchat-gasto:" + JSON.stringify([bot]); }
  /** Gasto del chat visual de un bot (llamadas sueltas al modelo que NO son corridas): llamadas, tokens y costo; lo no informado queda ausente. */
  gastoChat(bot: string): LlmTotal | undefined { return this.ctx.globalState.get<LlmTotal>(this.chatKey(bot)); }
  async registrarGastoChat(bot: string, r: { connection?: string; connectionName?: string; model?: string; tokens?: LlmUsage; costUsd?: number; ms?: number }) {
    if (!this.bot(bot)) return;
    const acc = acumularLlm({ total: this.gastoChat(bot) ?? { llamadas: 0, sinCosto: 0, ms: 0 }, porModelo: [] }, { connection: r.connection ?? "", ...(r.connectionName ? { connectionName: r.connectionName } : {}), ...(r.model ? { model: r.model } : {}), ...(r.tokens ? { tokens: r.tokens } : {}), ...(typeof r.costUsd === "number" ? { costUsd: r.costUsd, ...("costoEstimado" in r && r.costoEstimado === true ? { costoEstimado: true } : {}) } : {}), ms: r.ms ?? 0 }, 1);
    await this.ctx.globalState.update(this.chatKey(bot), acc.total);
  }

  async copyViews(bot: string, from: FlowTemplate, to: FlowTemplate) {
    const state = this.resultViews(bot, from);
    if (Object.keys(state).length) await this.ctx.globalState.update(this.viewKey(bot, to.id), state);
  }

  // ---------- aprobación de código (por huella; vive solo aquí, en el host: no viaja en las exportaciones ni la puede tocar el webview ni el agente)
  private readonly _onApprovals = new vscode.EventEmitter<void>();
  readonly onApprovals = this._onApprovals.event;
  get codeApprovals(): Record<string, { at: string; title: string; template?: string }> { return this.ctx.globalState.get("codeApproved", {}); }
  codeApproved(hash: string): boolean { return Object.prototype.hasOwnProperty.call(this.codeApprovals, hash); }
  approvedHashes(): string[] { return Object.keys(this.codeApprovals); }
  async approveCode(hash: string, info: { title: string; template?: string }) {
    const all = { ...this.codeApprovals, [hash]: { at: new Date().toISOString(), title: info.title.slice(0, 80), ...(info.template ? { template: info.template } : {}) } };
    const keys = Object.keys(all);
    if (keys.length > 1000) for (const k of keys.sort((a, b) => all[a].at.localeCompare(all[b].at)).slice(0, keys.length - 1000)) delete all[k];     // las más viejas salen primero
    await this.ctx.globalState.update("codeApproved", all);
    this._onApprovals.fire();
  }
  /** Quita la aprobación de una huella (0.21.0: revocar una herramienta propia del modo Objetivo). */
  async revokeCode(hash: string) {
    if (!this.codeApproved(hash)) return;
    const { [hash]: _, ...rest } = this.codeApprovals;
    await this.ctx.globalState.update("codeApproved", rest);
    this._onApprovals.fire();
  }
  /** Cuántas tarjetas de código o programa trae una plantilla (todas llegan SIN aprobar: se aprueban una por una, en el editor o al ejecutar a mano). */
  static codeCards(t: Pick<FlowTemplate, "name" | "steps" | "flows">): number {
    return flowsOf(t).reduce((n, fl) => n + (fl.steps ?? []).filter(isCodeStep).length, 0);
  }

  // ---------- historial de ejecuciones (últimas 30 por bot, un JSON por bot en el almacenamiento de la extensión)
  private readonly _onRuns = new vscode.EventEmitter<string>();
  readonly onRuns = this._onRuns.event;
  private runsFile(botId: string) { return path.join(this.ctx.globalStorageUri.fsPath, "ejecuciones", `${botId.replace(/[^\w-]/g, "_")}.json`); }
  async runs(botId: string): Promise<RunRecord[]> { try { return JSON.parse(await fs.readFile(this.runsFile(botId), "utf8")); } catch { return []; } }
  private runsQueue: Promise<unknown> = Promise.resolve();
  /** De a una: dos ejecuciones que terminan casi juntas (cola de webhooks) no se pisan al leer y reescribir el archivo. */
  addRun(rec: RunRecord): Promise<void> {
    const job = this.runsQueue.then(async () => {
      const file = this.runsFile(rec.botId);
      await fs.mkdir(path.dirname(file), { recursive: true });
      // atómico: se escribe a un temporal y se renombra, así una lectura a mitad de escritura (panel, otro lector) nunca ve el archivo truncado y devuelve [] como si no hubiera historial
      const tmp = `${file}.${process.pid}.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}.tmp`;
      await fs.writeFile(tmp, JSON.stringify([rec, ...(await this.runs(rec.botId))].slice(0, MAX_RUNS)));
      await renameSeguro(tmp, file);
      this._onRuns.fire(rec.botId);
    });
    this.runsQueue = job.catch(() => {});
    return job;
  }
  async clearRuns(botId: string) { await fs.rm(this.runsFile(botId), { force: true }); this._onRuns.fire(botId); }
  /** Valores de las entradas secretas de este bot, para ocultarlos en el historial. */
  secretValues(bot: Bot, tpl: FlowTemplate, vars: Record<string, string>): string[] {
    return Object.keys(vars).filter(k => bot.vars[k] === null || tpl.vars?.[k]?.secret).map(k => vars[k]).filter(Boolean);
  }

  // ---------- variables y secretos
  secretKey(botId: string, name: string) { return `pradera:${botId}:${name}`; }
  /** Por bot: nombres de las entradas secretas de su plantilla que ya tienen valor guardado. */
  async secretsSet(): Promise<Record<string, string[]>> {
    const out: Record<string, string[]> = {};
    for (const bot of this.bots) {
      const tpl = bot.template && this.template(bot.template.id, bot.template.version);
      const names = new Set([...Object.entries(tpl?.vars ?? {}).filter(([, d]) => d.secret).map(([k]) => k), ...Object.entries(bot.vars).filter(([, v]) => v === null).map(([k]) => k)]);
      const have: string[] = [];
      for (const n of names) if (await this.ctx.secrets.get(this.secretKey(bot.id, n))) have.push(n);
      if (have.length) out[bot.id] = have;
    }
    return out;
  }
  /** Pide (o cambia) una entrada secreta en un cuadro enmascarado del IDE. */
  async askSecret(botId: string, name: string): Promise<boolean> {
    const bot = this.bot(botId); if (!bot) return false;
    const def = bot.template && this.template(bot.template.id, bot.template.version)?.vars?.[name];
    const v = await vscode.window.showInputBox({ title: `${bot.name} · ${name}`, prompt: `${def?.description ?? name} (se guarda cifrado en el IDE)`, password: true, ignoreFocusOut: true });
    if (!v) return false;
    await this.ctx.secrets.store(this.secretKey(botId, name), v);
    this._onChange.fire();
    return true;
  }
  // ---------- webhook: un token por bot, solo en SecretStorage (el guion no puede ser nombre de entrada: no choca con ellas)
  private webhookKey(botId: string) { return `pradera:${botId}:webhook-token`; }
  /** Token del webhook de un bot. Con `create` lo genera si aún no existe. */
  async webhookToken(botId: string, create = false): Promise<string | undefined> {
    const have = await this.ctx.secrets.get(this.webhookKey(botId));
    if (have || !create || !this.bot(botId)) return have;
    const token = randomBytes(24).toString("base64url");
    await this.ctx.secrets.store(this.webhookKey(botId), token);
    return token;
  }
  /** Reemplaza el token: el anterior deja de servir de inmediato. */
  async resetWebhookToken(botId: string): Promise<string> {
    const token = randomBytes(24).toString("base64url");
    await this.ctx.secrets.store(this.webhookKey(botId), token);
    return token;
  }
  /** Variables con los secretos ya guardados, SIN preguntar nada (revisiones en segundo plano). Lo que falte queda fuera. */
  async quietVars(bot: Bot, tpl: FlowTemplate): Promise<Record<string, string>> {
    const out = this.plainVars(bot, tpl);
    for (const k of new Set([...Object.keys(tpl.vars ?? {}), ...Object.keys(bot.vars)])) {
      if (bot.vars[k] === null || tpl.vars?.[k]?.secret) { const s = await this.ctx.secrets.get(this.secretKey(bot.id, k)); if (s) out[k] = s; }
    }
    return out;
  }
  /** Variables no secretas ya conocidas (defaults de la plantilla + las del bot). No pregunta nada. */
  plainVars(bot: Bot, tpl: FlowTemplate): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, def] of Object.entries(tpl.vars ?? {})) if (def.default != null) out[k] = def.default;
    for (const [k, v] of Object.entries(bot.vars)) if (v != null) out[k] = v;
    if (bot.grupoCuentas) {
      const grupo = this.gruposCuentas.find(g => g.id === bot.grupoCuentas);
      for (const [k, def] of Object.entries(tpl.vars ?? {})) {
        if (def.tipo === "cuenta" && esRedMarca(def.servicio)) out[k] = grupo?.cuentas[def.servicio] ?? "";
      }
    }
    return out;
  }
  /** Resuelve todas las variables del flujo; lo que falte (secreto o no) se pide UNA vez y queda guardado. */
  async resolveVars(bot: Bot, tpl: FlowTemplate): Promise<Record<string, string>> {
    const out = this.plainVars(bot, tpl);
    const names = new Set([...Object.keys(tpl.vars ?? {}), ...Object.keys(bot.vars)]);
    const learned: Record<string, string | null> = {};
    for (const k of names) {
      const def = tpl.vars?.[k];
      const secret = bot.vars[k] === null || !!def?.secret;
      if (secret) {
        let s = await this.ctx.secrets.get(this.secretKey(bot.id, k));
        if (!s) {
          s = await vscode.window.showInputBox({ title: `${bot.name} · ${tpl.name}`, prompt: `${k}${def?.description ? " — " + def.description : ""} (secreto, se guarda cifrado)`, password: true, ignoreFocusOut: true });
          if (!s) throw new Error(`Falta el secreto ${k}`);
          await this.ctx.secrets.store(this.secretKey(bot.id, k), s);
          learned[k] = null;
        }
        out[k] = s;
      } else if (out[k] == null) {
        const v = await vscode.window.showInputBox({ title: `${bot.name} · ${tpl.name}`, prompt: `${k}${def?.description ? " — " + def.description : ""}`, ignoreFocusOut: true });
        if (v == null || v === "") throw new Error(`Falta el valor de ${k}`);
        out[k] = v; learned[k] = v;
      }
    }
    if (Object.keys(learned).length) await this.updateBot({ id: bot.id, vars: { ...bot.vars, ...learned } });
    return out;
  }

  // ---------- variables globales y datos del formulario del agente (0.22.0)
  /** Variables globales: {{global.NOMBRE}} para todos los bots y plantillas. De las secretas solo se sabe que existen (el valor vive en SecretStorage). */
  readonly globals: GlobalVars;
  /** Qué plantillas (última versión de cada una) usan una variable global: lo que se ve en Tools y MCP → Variables. */
  plantillasQueUsan(nombre: string): string[] { return this.latestTemplates.filter(t => globalesUsadas(t).includes(nombre)).map(t => t.name); }
  /** Lo que el agente puede saber de las variables guardadas: de una secreta, solo que existe y su sitio. */
  variablesParaIA(): Array<{ nombre: string; alcance: "global" | "bot" | "plantilla"; secreto: boolean; sitio?: string; valor?: string; etiqueta?: string }> {
    return [
      ...this.globals.list().map(v => ({ nombre: v.nombre, alcance: "global" as const, secreto: v.secreto, sitio: v.sitio, etiqueta: v.etiqueta, ...(v.secreto ? {} : { valor: v.valor ?? "" }) })),
      ...this.globals.pendientes.map(p => ({ nombre: p.nombre, alcance: p.alcance, secreto: p.secreto, sitio: p.sitio, etiqueta: p.etiqueta, ...(p.secreto ? {} : { valor: p.valor ?? "" }) })),
    ];
  }
  /** Todos los valores secretos de variables (globales, pendientes y de cada bot): para taparlos en lo que sale hacia la IA, a la conversación o a un registro. */
  async todosLosSecretos(): Promise<string[]> {
    const out = await this.globals.todosLosSecretos();
    for (const b of this.bots) for (const [k, v] of Object.entries(b.vars)) if (v === null) { const s = await this.ctx.secrets.get(this.secretKey(b.id, k)); if (s) out.push(s); }
    return out;
  }
  /** «Este bot escribirá tu clave de X en ese sitio» ya confirmado (una vez por plantilla + dominio). Vive solo aquí, en el host. */
  loginApproved(plantilla: string, sitio: string): boolean { return Object.prototype.hasOwnProperty.call(this.ctx.globalState.get<Record<string, string>>("loginApproved", {}), `${plantilla}|${sitio}`); }
  async approveLogin(plantilla: string, sitio: string) { await this.ctx.globalState.update("loginApproved", { ...this.ctx.globalState.get<Record<string, string>>("loginApproved", {}), [`${plantilla}|${sitio}`]: new Date().toISOString() }); }
  /** Guarda en el bot (entrada `vars`, con su marca de secreta y sitio). Los secretos van a SecretStorage. */
  private async datoEnBot(botId: string, nombre: string, d: { valor: string; secreto: boolean; sitio?: string }) {
    const bot = this.bot(botId); if (!bot) throw new Error("Bot no encontrado.");
    if (d.secreto) await this.ctx.secrets.store(this.secretKey(botId, nombre), d.valor); else await this.ctx.secrets.delete(this.secretKey(botId, nombre));
    const sitios = { ...(bot.sitios ?? {}) }; if (d.secreto && d.sitio) sitios[nombre] = normalizarSitio(d.sitio); else delete sitios[nombre];
    await this.updateBot({ id: botId, vars: { ...bot.vars, [nombre]: d.secreto ? null : d.valor }, ...(Object.keys(sitios).length || bot.sitios ? { sitios } : {}) });
  }
  /**
   * Guarda lo que la persona escribió en el formulario del agente. Valida cada valor contra su campo; global → variables globales; bot/plantilla → las entradas del bot
   * (si todavía no hay bot, quedan pendientes y se aplican cuando el agente entrega la plantilla y la persona la asigna). Los secretos NUNCA salen de aquí hacia la IA:
   * `paraIA` es el texto que sí puede ver (valor de los no secretos; de los secretos, solo «guardada»).
   */
  async guardarDatos(pedido: PedirPedido, valores: Record<string, unknown>, alcances: Record<string, unknown> = {}, destino: { botId?: string } = {}): Promise<{ guardados: Array<{ nombre: string; alcance: Alcance; secreto: boolean }>; paraIA: string }> {
    const checked: Array<{ c: CampoPedido; valor: string; alcance: Alcance }> = [];
    for (const c of pedido.campos) {
      const r = validarValor(c, valores[c.nombre]); if (!r.ok) throw new Error(r.error);
      if (!r.valor) continue;
      const a = String(alcances[c.nombre] ?? c.alcance) as Alcance;
      if (!["global", "bot", "plantilla"].includes(a)) throw new Error(`El alcance de «${c.etiqueta}» no es válido.`);
      checked.push({ c, valor: r.valor, alcance: a });
    }
    const guardados: Array<{ nombre: string; alcance: Alcance; secreto: boolean }> = [], lineas: string[] = [];
    for (const { c, valor, alcance } of checked) {
      if (alcance === "global") await this.globals.set(c.nombre, { valor, secreto: c.secreto, sitio: c.sitio, etiqueta: c.etiqueta });
      else if (destino.botId) await this.datoEnBot(destino.botId, c.nombre, { valor, secreto: c.secreto, sitio: c.sitio });
      else await this.globals.guardarPendiente({ nombre: c.nombre, secreto: c.secreto, sitio: c.sitio, etiqueta: c.etiqueta, alcance, ...(c.secreto ? { valorSecreto: valor } : { valor }) });
      guardados.push({ nombre: c.nombre, alcance, secreto: c.secreto });
      const donde = alcance === "global" ? `global, se usa como {{global.${c.nombre}}}` : alcance === "bot" ? `del bot, se usa como {{vars.${c.nombre}}} (decláralo en "vars" de la plantilla)` : `de la plantilla, se usa como {{vars.${c.nombre}}} (decláralo en "vars")`;
      lineas.push(c.secreto ? `- ${c.nombre} (${donde}${c.sitio ? `, atada a ${c.sitio}` : ""}): SECRETA, guardada. No verás su valor.` : `- ${c.nombre} (${donde}) = ${valor}`);
    }
    return { guardados, paraIA: lineas.join("\n") };
  }
  /** Cuando la persona asigna una plantilla a un bot, los datos pendientes se aplican a ese bot. «bot»: se consumen; «plantilla»: quedan para los demás bots de la misma plantilla. */
  async aplicarPendientes(botId: string, plantilla: string): Promise<string[]> {
    const aplicados: string[] = [];
    for (const p of this.globals.pendientes) {
      if (p.alcance === "plantilla" && p.plantilla && p.plantilla !== plantilla) continue;
      const valor = p.secreto ? await this.globals.leerSecretoPendiente(p.nombre) : p.valor;
      if (valor === undefined || valor === "") continue;
      await this.datoEnBot(botId, p.nombre, { valor, secreto: p.secreto, sitio: p.sitio });
      aplicados.push(p.nombre);
      if (p.alcance === "bot") await this.globals.quitarPendiente(p.nombre);
      else if (!p.plantilla) await this.globals.guardarPendiente({ ...p, plantilla, ...(p.secreto ? { valorSecreto: valor } : {}) });
    }
    return aplicados;
  }

  // ---------- import / export
  /** Aviso (no bloqueo mudo) cuando lo que se comparte o se importa trae algo con forma de llave: la persona confirma o cancela. */
  private preguntarLlaves = async (mensaje: string, detalle: string, boton: string) => (await vscode.window.showWarningMessage(mensaje, { modal: true, detail: detalle }, boton)) === boton;
  async importFile(uri: vscode.Uri): Promise<string> {
    const raw = JSON.parse(await fs.readFile(uri.fsPath, "utf8"));
    if (!(await confirmarSinLlaves(raw, "importar", this.preguntarLlaves))) return "Importación cancelada: el archivo traía algo con forma de llave y no se importó nada.";
    if (raw.schema === "pradera.flow/1") {
      const err = validateFlow(raw); if (err) throw new Error(err);
      await this.upsertTemplate(raw as FlowTemplate);
      const nc = Store.codeCards(raw as FlowTemplate);
      const faltan = globalesFaltantes(raw, this.globals.names());
      return `Plantilla "${raw.name}" v${raw.version} importada${faltan.length ? ` · usa ${faltan.length === 1 ? "la variable global" : "las variables globales"} ${faltan.map(n => `«${n}»`).join(", ")} que aún no ${faltan.length === 1 ? "existe" : "existen"} aquí: créa${faltan.length === 1 ? "la" : "las"} en Tools y MCP → Variables` : ""}${nc ? ` · trae ${nc} ${nc === 1 ? "tarjeta de código" : "tarjetas de código"} SIN aprobar: no corren solas hasta que las revises y las apruebes` : ""}`;
    }
    if (raw.schema === "pradera.bot/1") { await this.importBot(raw as Bot); return `Bot "${raw.name}" importado`; }
    if (raw.schema === "pradera.bundle/1") {
      let nc = 0;
      for (const t of raw.templates ?? []) if (!validateFlow(t)) { await this.upsertTemplate(t); nc += Store.codeCards(t); }
      for (const b of raw.bots ?? []) await this.importBot(b);
      const faltan = globalesFaltantes(raw.templates ?? [], this.globals.names());
      return `Importado: ${raw.bots?.length ?? 0} bots, ${raw.templates?.length ?? 0} plantillas${faltan.length ? ` · faltan las variables globales ${faltan.map((n: string) => `«${n}»`).join(", ")}: créalas en Tools y MCP → Variables` : ""}${nc ? ` · ${nc} ${nc === 1 ? "tarjeta de código viene" : "tarjetas de código vienen"} SIN aprobar: no corren solas hasta que las apruebes` : ""}`;
    }
    throw new Error("Archivo no reconocido: se esperaba schema pradera.bot/1, pradera.flow/1 o pradera.bundle/1");
  }
  private async importBot(bot: Bot) {
    if (bot.model?.file && !path.isAbsolute(bot.model.file) && !bot.model.file.endsWith(".glb")) bot.model.file += ".glb";
    if (this.bot(bot.id)) bot.id = randomUUID().slice(0, 8);
    delete bot.goal; delete bot.publicacion; bot.pradera = this.praderaActiva.id;      // el modo directo se elige en este IDE
    await this.saveBots([...this.bots, bot]);
    if (bot.template && !this.template(bot.template.id)) vscode.window.showWarningMessage(`${bot.name} usa la plantilla "${bot.template.id}" que no tienes. Impórtala también.`);
  }

  /** Exporta bots + sus plantillas. Los secretos nunca salen (quedan en null y se piden al primer run). */
  async exportBundle(target: vscode.Uri, botIds?: string[], modelsDir?: string, allTemplates = false) {
    const bots = (botIds ? this.bots.filter(b => botIds.includes(b.id)) : this.bots).map(b => structuredClone(b));
    for (const b of bots) { delete b.goal; delete b.pradera; }      // la meta y su bitácora, y la caja donde vive, son de este equipo
    for (const b of bots) {
      if (modelsDir) { try { b.model.sha256 = createHash("sha256").update(await fs.readFile(path.join(modelsDir, b.model.file))).digest("hex").slice(0, 16); } catch { /* modelo externo */ } }
    }
    const tplIds = new Set(bots.map(b => b.template?.id).filter(Boolean));
    const templates = allTemplates ? this.latestTemplates : this.latestTemplates.filter(t => tplIds.has(t.id));
    const salida = { schema: "pradera.bundle/1", exportedAt: new Date().toISOString(), bots, templates, ...(globalesUsadas(templates).length ? { globales: globalesUsadas(templates) } : {}) };
    if (!(await confirmarSinLlaves(salida, "exportar", this.preguntarLlaves))) return { bots: 0, templates: 0, cancelado: true as const };
    await fs.writeFile(target.fsPath, JSON.stringify(salida, (k, v) => (k === "configDir" ? undefined : v), 2));
    return { bots: bots.length, templates: templates.length, cancelado: false as const };
  }
  /** false = la persona canceló el aviso de llaves y no se escribió nada. */
  async exportTemplate(t: FlowTemplate, target: vscode.Uri): Promise<boolean> {
    const salida = globalesUsadas(t).length ? { ...t, globales: globalesUsadas(t) } : t;
    if (!(await confirmarSinLlaves(salida, "exportar", this.preguntarLlaves))) return false;
    await fs.writeFile(target.fsPath, JSON.stringify(salida, (k, v) => (k === "configDir" ? undefined : v), 2));
    return true;
  }
}
