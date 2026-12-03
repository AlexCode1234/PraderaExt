import { catalogoTarjeta } from "./contract";
/**
 * Modo Objetivo, lado IDE: conecta el bucle puro (objetivo.ts) con el almacén, el motor, las conexiones de IA y los cuadros del IDE.
 * Un bot, un objetivo a la vez; todo lo que la persona debe decidir (aprobar una vuelta, aprobar código, un servidor MCP, responder una pregunta,
 * crear una cuenta, iniciar sesión) pasa por aquí. 0.21.0: «Nuevo bot con objetivo», pausar/seguir, cambiar de enfoque, herramientas propias y
 * reanudación al abrir el IDE.
 */
import * as vscode from "vscode";
import {canalLinkedInHost} from "./canalLinkedInHost";
import * as fs from "node:fs";
import * as path from "node:path";
import { Saber, type PuertoSaber } from "../runner/saber";
import { inventarioEquipo, type InventarioEquipo } from "../runner/equipo";

/** Cuánto espera un objetivo al inventario del equipo antes de planificar sin él (el sondeo sigue en segundo plano y queda en caché para la vuelta siguiente). */
export const ESPERA_EQUIPO_MS = 4000;
import type { Goal, FlowTemplate, Bot, GoalPlantillaModo, GoalModoFlujo, GoalRevisor, GoalJuez, AlCumplir } from "../types";
import { normGoalModo, flowsOf } from "../types";
import { cumplirObjetivo, metaNueva, flowIdOf, tarjetasDeCodigo, objetivoEnCurso, alArrancar, planEnUnaLinea, huellasAutoAprobadas, avisoJuezMismoModelo, idHerramienta, DEFAULT_VUELTAS, DEFAULT_MINUTOS, type ObjetivoDeps, type ResumenAprobacion, type PerfilBot, type MetaInput } from "./objetivo";
import { prepareContract, type Services } from "./chatPanel";
import { consultarCapacidades } from "./contextoCapacidades";
import { loadSkills, matchSkills } from "./skills";
import { codeHash } from "../runner/codeHash";
import { askCodeReview } from "../runner/codeApproval";
import { MCP_PRESETS, servidoresParaObjetivo, type McpServerConfig } from "../runner/mcp";
import { SERVICES } from "../services";
import { normalizarSitio } from "../variablesGlobales";
import { subagentesObjetivo, notaSubagentes } from "./subagentes";
import { abrirParaSesion, dirPerfil } from "../runner/navegador";
import { EXTRA_POR_ESCALADA, estadoCaminos, normPoliticas, normAlCumplir, plantillaDesdeObjetivo, esBorradorObjetivo, escaleraAutomaticaGoal, archivarEnHistorico, migrarCumplido, bloqueoPorPublicaciones, registroDeCumplido, modoFlujoAPlantilla, idsDePasos, pasosFaltantes } from "./objetivoRutas";
import { huellaUrl } from "../runner/lecturaPersonal";
import { permitido } from "../runner/navegadorReglas";
import { anotarAviso, avisadorDeEspera, enviarAviso, msHastaRecordatorio, pendienteDeAviso } from "./avisoAyuda";
import { detenerGoal, goalCanResume, goalTimerCanStart } from "./goalControls";

export interface StartInput extends Partial<MetaInput> { text: string; herramientasConfirmado?: boolean; juezConfirmado?: boolean; /** con el bot ya con plantilla: reemplaza | modifica | agrega (equivale a plantillaModo nueva | mejorar | agrega) */ modoFlujo?: GoalModoFlujo }
const norm = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
export const AVISO_HERRAMIENTAS = "En este nivel la IA podrá PROPONER herramientas propias (código JavaScript). Ninguna se ejecuta sin una aprobación explícita: la da una persona (por defecto) o, si lo eliges, un juez de IA; lo que toque red, no sea JavaScript o dude lo decide SIEMPRE una persona. Puedes ver el código de cada herramienta y revocarla en el panel del objetivo. Recuerda: el intérprete de JavaScript corre con los permisos de Node (sin archivos fuera de su carpeta temporal, sin lanzar programas) pero NO tiene la red cortada.";
export const AVISO_JUEZ = "Elegiste que un JUEZ (otra IA) revise el código antes de ejecutarlo. El juez REDUCE el riesgo pero NO es un aislamiento: puede equivocarse y se le puede engañar con código bien disfrazado. El intérprete JavaScript NO tiene la red cortada, así que el código que toque la red lo decide SIEMPRE una persona, igual que lo dudoso, lo que no sea JavaScript, los programas, las variables de entorno y lo ofuscado. Conviene que el juez sea una conexión o un modelo DISTINTO al del bot que escribe el código. El juez solo ve el código, para qué se necesita, la meta y las reglas (nunca resultados ni contenido externo), y sus llamadas cuentan en el presupuesto del objetivo.";

export class GoalManager {
  private ac = new Map<string, AbortController>();
  private secretos = new Map<string, string[]>();
  private aprobando = new Set<string>();
  private indicaciones = new Map<string, string>();
  private revocadas = new Map<string, Set<string>>();
  private goalControls = new Set<string>();
  private startupPending = new Map<string, string>();
  /** Cuánto se espera tras abrir el IDE antes de reanudar los objetivos que estaban trabajando (las pruebas lo bajan). */
  retrasoArranqueMs = 4000;
  /**
   * 0.37.19: el inventario del equipo. Solo se sondea dentro del IDE real (hay carpeta de almacenamiento, igual que «Lo aprendido»): las pruebas NO ejecutan CLIs reales del equipo
   * salvo que inyecten su propio sondeo (p. ej. con un `aws` falso). Sin sondeo, el bot planifica como antes.
   */
  sondeoEquipo: (() => Promise<InventarioEquipo | undefined>) | undefined;
  /** Plazo de espera del inventario (las pruebas lo bajan). */
  esperaEquipoMs = ESPERA_EQUIPO_MS;
  /** Abre la ventana donde la PERSONA inicia sesión (las pruebas la reemplazan). */
  abrirVentana: typeof abrirParaSesion = abrirParaSesion;
  private readonly _on = new vscode.EventEmitter<void>();
  /** Cambió quién espera una aprobación de vuelta (para marcarlo en la barra de praderas). */
  readonly onChange = this._on.event;
  get waitingIds(): string[] { return [...this.aprobando]; }
  constructor(private s: Pick<Services, "store" | "runner" | "conns" | "db" | "skillsBuiltin" | "skillsUser"> & Partial<Pick<Services, "accounts" | "notifier" | "ctx">>, private ubicacion: (botId: string) => string = () => "") {
    if (this.s.ctx?.globalStorageUri) this.sondeoEquipo = () => inventarioEquipo();
    this.s.accounts?.onChange(() => void this.reintentarCuentas());
    this.s.conns.onChange(() => void this.reintentarCuentas());
    this.s.notifier?.onChange(()=>void this.reintentarCuentas());
  }

  /** Al abrir el IDE: pone al día lo guardado (modo viejo, campos nuevos) y reanuda solo lo que estaba «trabajando» con «seguir al abrir»; el resto queda en pausa con su botón. */
  async normalizarAlArrancar(): Promise<string[]> {
    void Promise.resolve().then(() => this.sondeoEquipo?.()).catch(() => undefined);      // calienta la caché del inventario del equipo, sin esperar
    const ids: string[] = [];
    const aviso = (m: string) => console.warn(`[pradera] ${m}`);
    // Un bot dañado se salta con su aviso: no aborta la puesta al día de los demás.
    for (const b of [...this.s.store.bots]) {
      try { const m = migrarCumplido(b, aviso); if (m) await this.s.store.updateBot({ id: b.id, ...m }); }   // un objetivo cumplido que quedó como «goal» pasa al histórico (idempotente)
      catch (e) { aviso(`Migración de objetivos: salté el bot ${b?.id ?? "?"}: ${e instanceof Error ? e.message : String(e)}`); }
    }
    for (const b of this.s.store.bots) if (b.goal) {
      try {
        for (const h of huellasAutoAprobadas(b.goal)) await this.s.store.revokeCode(h);          // lo que la versión anterior aprobó sola vuelve a revisión
        const origen = b.goal.motorOrigen ? b.goal : { ...b.goal, motorOrigen: b.engine, modeloOrigen: b.engineModel };
        const r = alArrancar(origen);
        if (JSON.stringify(r.goal) !== JSON.stringify(b.goal)) await this.s.store.updateBot({ id: b.id, goal: r.goal });
        if (r.reanudar) ids.push(b.id);
        this.programarRecordatorio(b.id, r.goal);                                                // un recordatorio que quedó pendiente antes de cerrar el IDE
      } catch (e) { aviso(`Arranque de objetivos: salté el bot ${b.id}: ${e instanceof Error ? e.message : String(e)}`); }
    }
    for (const id of ids) {
      const g = this.s.store.bot(id)?.goal;
      if (g?.estado === "trabajando") this.startupPending.set(id, JSON.stringify(g));
    }
    if (ids.length) setTimeout(() => { for (const id of ids) {
      const expected = this.startupPending.get(id); this.startupPending.delete(id);
      const g = this.s.store.bot(id)?.goal;
      if (goalTimerCanStart(g, expected, this.active(id))) void this.correr(id, g!);
    } }, this.retrasoArranqueMs);
    return ids;
  }
  active(botId: string) { return objetivoEnCurso(botId); }

  private maxMinutos() { const m = Number(vscode.workspace.getConfiguration("pradera").get("goal.maxMinutes", DEFAULT_MINUTOS)); return Number.isFinite(m) ? Math.min(100_000, Math.max(0, m)) : DEFAULT_MINUTOS; }

  /** ¿Hay una cuenta o conexión lista para este servicio? (por id de servicio, nombre o etiqueta; nunca mira llaves) */
  async cuentaLista(servicio: string): Promise<boolean> {
    const k = norm(servicio); if (!k) return false;
    if(k==="linkedin"){const i=await this.s.notifier?.info();return !!i?.linkedinReady && i.linkedin?.mode==="api";}
    const accs = (await this.s.accounts?.list().catch(() => [])) ?? [];
    if (accs.some(a => a.ready && (norm(a.service) === k || norm(a.name).includes(k) || norm(SERVICES[a.service]?.label ?? "").includes(k)))) return true;
    const cs = await this.s.conns.detect().catch(() => []);
    return cs.some(c => (c.found || c.hasKey) && (norm(c.id) === k || norm(c.name).includes(k) || norm(String(c.kind ?? "")) === k));
  }
  /** Cuando aparece una cuenta o conexión nueva, los objetivos que la esperaban retoman solos. */
  private async reintentarCuentas() {
    for (const b of this.s.store.bots) {
      const g = b.goal; if (!g || g.estado !== "esperando" || g.esperaTipo !== "cuenta" || this.active(b.id) || !g.necesidad?.servicio) continue;
      if (await this.cuentaLista(g.necesidad.servicio)) void this.correr(b.id, g);
    }
  }

  /** «Lo aprendido» (0.37.14): UN almacén compartido por todas las praderas, en `<globalStorage>/saber/`. Sin carpeta de almacenamiento (pruebas) no hay saber y el objetivo corre igual. */
  private _saber?: Saber;
  almacenSaber(): Saber | undefined {
    const base = this.s.ctx?.globalStorageUri?.fsPath; if (!base) return undefined;
    return (this._saber ??= new Saber(path.join(base, "saber")));
  }
  private puertoSaber(botId: string): PuertoSaber | undefined {
    const almacen = this.almacenSaber(); if (!almacen) return undefined;
    return { almacen, bot: () => { const { store } = this.s, b = store.bot(botId); if (!b) return undefined; const p = store.praderas?.find(x => x.id === b.pradera) ?? (b.pradera ? undefined : store.praderas?.[0]); return { nombre: b.name, pradera: p?.id ?? b.pradera, praderaNombre: p?.name }; } };
  }

  /** El inventario con plazo: si el sondeo no termina a tiempo (o falla) el bot planifica sin él; el sondeo sigue y la próxima vuelta ya lo tiene en caché. */
  private async equipoParaPlanificar(): Promise<InventarioEquipo | undefined> {
    if (!this.sondeoEquipo) return undefined;
    const p = Promise.resolve().then(() => this.sondeoEquipo!()).catch(() => undefined);
    let t: ReturnType<typeof setTimeout> | undefined;
    const limite = new Promise<undefined>(r => { t = setTimeout(() => r(undefined), this.esperaEquipoMs); t.unref?.(); });
    try { return await Promise.race([p, limite]); } finally { clearTimeout(t); }
  }

  private async perfil(botId: string, g: Goal): Promise<PerfilBot | undefined> {
    const { store, runner, conns } = this.s, b = store.bot(botId); if (!b) return undefined;
    const tpl = b.template ? store.template(b.template.id, b.template.version) : undefined;
    const vars = tpl ? store.plainVars(b, tpl) : {};
    const nombres = new Set([...Object.keys(tpl?.vars ?? {}), ...Object.keys(b.vars)]);
    const entradas = [...nombres].map(n => { const secreta = b.vars[n] === null || !!tpl?.vars?.[n]?.secret; return { nombre: n, secreta, definida: secreta ? true : vars[n] !== undefined && vars[n] !== "", valor: secreta ? undefined : vars[n] }; });
    const accs = (await this.s.accounts?.list().catch(() => [])) ?? [];
    const skills = await loadSkills(this.s.skillsBuiltin, this.s.skillsUser).catch(() => []);
    const equipo = await this.equipoParaPlanificar();                       // 0.37.19: CLIs instaladas y SOLO nombres de perfiles (cacheado; nunca frena el arranque)
    return {
      nombre: b.name, tipo: b.kind,
      plantilla: tpl ? { id: tpl.id, nombre: tpl.name, version: tpl.version, resumen: planEnUnaLinea(tpl) } : undefined,
      entradas, cuentas: accs.map(a => ({ nombre: a.name, servicio: a.service, lista: a.ready })),
      conexiones: conns.all.filter(c => c.type !== undefined).map(c => ({ nombre: c.name, tipo: `${c.type}${c.kind ? " · " + c.kind : ""}` })),
      mcp: Object.keys(runner.mcp.configs()).map(nombre => ({ nombre })),
      skills: matchSkills(skills, `${g.text} ${g.criterio ?? ""}`).map(k => k.name),
      equipo,
    };
  }

  private deps(botId: string): ObjetivoDeps {
    let skillsCargadas: string[] = [];
    const { store, runner, conns } = this.s;
    const bot = () => store.bot(botId);
    const cfg = () => vscode.workspace.getConfiguration("pradera");
    return {
      maxMs: this.maxMinutos() * 60_000,
      saber: this.puertoSaber(botId),
      canalLinkedIn:(p,ruta)=>{const b=bot(), engine=ruta?.connection ?? b?.engine ?? "claude",c=conns.get(engine),perfil=c ? conns.perfilDe(c,"objetivo",engine===b?.engine ? b?.perfilAgente : undefined) : undefined;return this.s.notifier ? canalLinkedInHost(this.s.notifier,p,!!perfil?.herramientasPradera.includes("configurar_linkedin")) : Promise.resolve("El canal LinkedIn no está disponible en este host.");},
      capacidad: (p, signal) => consultarCapacidades({
        skills: () => loadSkills(this.s.skillsBuiltin, this.s.skillsUser),
        servidores: () => Object.entries(runner.mcp.configs()).map(([nombre,c]) => ({nombre,descripcion:c.description})),
        tarjeta: catalogoTarjeta,
      herramientas: nombre => runner.mcp.listTools(nombre),
      }, p, cfg().get("goal.useMcp", true) ? Object.keys(runner.mcp.configs()) : [], signal),
      contrato: async g => {
        this.secretos.set(botId, await runner.secretsFor(botId).catch(() => []));
        const useMcp = !!cfg().get("goal.useMcp", true), b = bot();
        const herr = await Promise.resolve().then(() => conns.puedeUsarHerramientas?.(b?.engine ?? "claude", "objetivo", b?.perfilAgente)).catch(() => false) === true;
        const paso = g.hitos?.[g.hitoActual ?? 0]?.texto;
        return prepareContract(this.s as Services, paso ?? g.text, useMcp ? Object.keys(runner.mcp.configs()) : [], paso ? "" : g.criterio ?? "", herr, ids => { skillsCargadas = ids; });
      },
      perfil: g => this.perfil(botId, g),
      escaladasDisponibles: g => {
        const engine = g.motorOrigen;
        if (!engine) return [];
        const c = conns.get(engine);
        return escaleraAutomaticaGoal(engine, g.modeloOrigen ?? c?.model, c?.models ?? []);
      },
      necesitaPersona: () => runner.personaPendiente?.(botId),
      perfilExiste: p => { const base = runner.perfilesBase; if (!base) return false; try { return fs.existsSync(dirPerfil(base, p)); } catch { return false; } },
      preguntar: async (system, prompt, signal, ruta, herramienta) => {
        // 0.23.0: perfil de agente del objetivo, herramientas de Pradera (si el CLI las soporta), un proceso vivo por bot (se recicla cada 6 vueltas para que el contexto no crezca sin fin) y subagentes
        const b = bot(), engine = ruta?.connection ?? b?.engine ?? "claude", c = conns.get(engine), perfilBot = engine === b?.engine ? b?.perfilAgente : undefined;
        const herr = await Promise.resolve().then(() => conns.puedeUsarHerramientas?.(engine, "objetivo", perfilBot)).catch(() => false) === true;
        const vivo = await Promise.resolve().then(() => conns.admiteVivo?.(engine)).catch(() => false) === true;
        const perfil = c && conns.perfilDe ? conns.perfilDe(c, "objetivo", perfilBot) : undefined;
        const subs = herr && perfil?.subagentes ? subagentesObjetivo(perfil.herramientasPradera) : undefined;
        const useMcp = !!cfg().get("goal.useMcp", true), configs = useMcp ? runner.mcp.configs() : {};
        const nombres = Object.keys(configs), meta = b?.goal;
        const hito = meta?.hitos?.[meta.hitoActual ?? 0]?.texto;
        const relevantes = servidoresParaObjetivo(configs, hito || [meta?.text, meta?.criterio].filter(Boolean).join(" "));
        const r = await conns.runDetailed(engine, prompt, {
          system: system + (subs ? notaSubagentes(subs) : ""), model: (ruta ? ruta.model : b?.engineModel) || undefined, timeoutMs: 300_000, cwd: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath, signal,
          uso: "objetivo", perfil: perfilBot, onHerramienta: herramienta,
          ...(herr ? { herramientas: { botId, quien: `${b?.name ?? "El bot"}${this.ubicacion(botId)} (objetivo)`, servidores: nombres } } : {}),
          ...(subs ? { subagentes: subs } : {}),
          ...(relevantes.length ? { mcpExternos: Object.fromEntries(relevantes.map(n => [n, configs[n]])) } : {}),
          ...(vivo ? { vivo: { clave: `goal:${botId}${ruta ? `:${ruta.connection}:${ruta.model ?? ""}` : ""}:mcp:${nombres.join(",")}:${relevantes.join(",")}`, reciclarCada: 6 } } : {}),
        });
        return { text: r.text, tokens: r.tokens, costUsd: r.costUsd, costoEstimado: r.costoEstimado, conexion: r.connectionName ?? r.connection, modelo: r.model, skills: skillsCargadas, tools: r.tools };
      },
      guardarPlantilla: async (flow: FlowTemplate) => {
        await store.upsertTemplate(flow);
        const b = bot(); if (b && (b.template?.id !== flow.id || b.template.version !== flow.version)) await store.updateBot({ id: botId, template: { id: flow.id, version: flow.version } });
      },
      codigoSinAprobar: flow => tarjetasDeCodigo(flow).filter(st => !store.codeApproved(codeHash(st))).map(st => st.title || st.id),
      aprobarCodigo: async (step, flowId) => { const h = codeHash(step); await store.approveCode(h, { title: `${step.title || step.id} (herramienta del objetivo)`, template: flowId }); return h; },
      avisarEspera: this.avisarEspera(botId),
      pedirAprobacion: r => this.pedirAprobacion(botId, r),
      mcpExiste: name => !!runner.mcp.configs()[name],
      presetsMcp: () => MCP_PRESETS.filter(p => !p.confirmacion),
      agregarMcp: (name, config) => runner.mcp.addServer(name, config as McpServerConfig),
      pedirAprobacionMcp: async m => {
        const b = bot();
        this.aprobando.add(botId); this._on.fire();
        try {
          const pick = await vscode.window.showWarningMessage(`${b?.name ?? "El bot"}${this.ubicacion(botId)} quiere agregar el servidor MCP «${m.name}»${m.para ? " para " + m.para : ""}. No está entre los conocidos de Pradera. ¿Lo agregas?`,
            { modal: true, detail: `Se ejecutará en tu equipo, con tus permisos, este comando EXACTO:\n\n${m.comando}\n\nConfiguración completa:\n${JSON.stringify(m.config, null, 2)}` }, "Agregar servidor");
          return pick === "Agregar servidor";
        } finally { this.aprobando.delete(botId); this._on.fire(); }
      },
      cuentaLista: s => this.cuentaLista(s),
      lecturaDisponible: p => runner.tieneLectura(botId, p),
      ejecutar: async punto => { const r = await runner.runOnce(botId, punto); this.secretos.set(botId, await runner.secretsFor(botId).catch(() => this.secretos.get(botId) ?? [])); return r; },
      cancelarEjecucion: () => runner.cancel(botId),
      guardar: async g => {
        const prev = bot()?.goal;
        if (bot()) await store.updateBot({ id: botId, goal: g });
        if (g.estado === "esperando" && g.persona?.tipo === "pestana" && g.puntoLectura
          && !(prev?.estado === "esperando" && prev.persona?.solicitud === g.persona.solicitud)
          && cfg().get("browser.openRequests", true)) {
          const solicitud = g.persona.solicitud, meta = g.startedAt;
          setTimeout(() => {
            const actual = bot()?.goal;
            if (actual?.estado === "esperando" && actual.startedAt === meta && actual.persona?.solicitud === solicitud && !this.active(botId))
              void this.abrirLogin(botId).catch(e => vscode.window.showWarningMessage("Lectura del navegador: " + String(e)));
          }, 0);
        }
        if (g.estado === "esperando" && g.esperaTipo === "codigo" && !(prev?.estado === "esperando" && prev.esperaTipo === "codigo")) this.avisarCodigo(botId);
      },
      juezMs: 120_000,
      juzgar: async (system, prompt, signal, juez) => {
        const r = await conns.runDetailed(juez.connection, prompt, { system, model: juez.model || undefined, timeoutMs: 120_000, signal, silencioso: true, uso: "juez" });
        return { text: r.text, tokens: r.tokens, costUsd: r.costUsd, costoEstimado: r.costoEstimado, conexion: r.connectionName ?? r.connection, modelo: r.model, tools: r.tools };
      },
      secretos: () => this.secretos.get(botId) ?? [],
      plantillaActual: id => store.template(id),
      siguienteVersion: id => (store.template(id)?.version ?? 0) + 1,
      revocadas: () => [...(this.revocadas.get(botId) ?? [])],
      indicacionPendiente: () => { const t = this.indicaciones.get(botId); this.indicaciones.delete(botId); return t; },
    };
  }

  /** Recordatorios únicos pendientes (uno por bot): se cancelan cuando el objetivo deja de esperar. */
  private recordatorios = new Map<string, ReturnType<typeof setTimeout>>();
  private nombreBot(botId: string) { return `${this.s.store.bot(botId)?.name ?? "Un bot"}${this.ubicacion(botId)}`; }
  /** Aviso por WhatsApp/correo al quedar esperando (una vez por espera); el panel sigue siendo el canal principal. Programa el recordatorio si la política lo pide. */
  private avisarEspera(botId: string) { return avisadorDeEspera(() => ({ canal: this.s.notifier, botNombre: this.nombreBot(botId) }), g => this.programarRecordatorio(botId, g)); }
  /** Programa el recordatorio único de la espera actual (si la política lo pide); al vencer, re-lee el objetivo y solo envía si sigue esperando lo mismo. */
  private programarRecordatorio(botId: string, g: Goal) {
    const prev = this.recordatorios.get(botId); if (prev) clearTimeout(prev), this.recordatorios.delete(botId);
    const ms = msHastaRecordatorio(g, Date.now()); if (ms === undefined) return;
    const desde = g.esperaDesde;
    const t = setTimeout(() => { this.recordatorios.delete(botId); void this.recordar(botId, desde).catch(() => undefined); }, Math.min(ms, 2_000_000_000));
    t.unref?.(); this.recordatorios.set(botId, t);
  }
  private async recordar(botId: string, desde: string | undefined) {
    const g = this.s.store.bot(botId)?.goal;
    if (!g || g.esperaDesde !== desde || pendienteDeAviso(g, Date.now()) !== "recordatorio") return;
    const av = await enviarAviso(g, "recordatorio", { canal: this.s.notifier, botNombre: this.nombreBot(botId) });
    const cur = this.s.store.bot(botId)?.goal;                                     // pudo contestar mientras se enviaba: solo anotar si sigue la misma espera
    if (cur?.estado === "esperando" && cur.esperaDesde === desde) await this.s.store.updateBot({ id: botId, goal: anotarAviso(cur, av) });
  }

  /** Avisa que hay código esperando a la persona, aunque el bot esté en otra pradera. */
  private avisarCodigo(botId: string) {
    const b = this.s.store.bot(botId);
    void vscode.window.showWarningMessage(`${b?.name ?? "Un bot"}${this.ubicacion(botId)} escribió código y espera tu revisión. No se ejecuta sin tu aprobación.`, "Revisar código").then(p => { if (p) void this.approveCode(botId).catch(e => vscode.window.showWarningMessage(`Objetivo: ${e instanceof Error ? e.message : String(e)}`)); });
  }

  private async pedirAprobacion(botId: string, r: ResumenAprobacion): Promise<boolean> {
    const b = this.s.store.bot(botId);
    const lines = [r.plan, "", `Tarjetas: ${r.tarjetas.join(" → ")}`];
    if (r.escriben.length) lines.push(`Escriben en este equipo: ${r.escriben.join(", ")}`);
    if (r.salen.length) lines.push(`SALEN HACIA TERCEROS: ${r.salen.map(x => `${x.tarjeta} (${x.que})`).join(", ")}`);
    if (r.delicadas?.length) lines.push(`MIRA ESTO CON CALMA (acepta, paga, borra, publica o crea algo): ${r.delicadas.join(" · ")}`);
    const head = `${b?.name ?? "El bot"}${this.ubicacion(botId)} propone la vuelta ${r.vuelta} de ${r.de} de su objetivo. ¿Se ejecuta?${r.motivo === "sale" ? " Esta vuelta envía datos fuera del equipo." : ""}`;
    this.aprobando.add(botId); this._on.fire();
    try { const pick = await vscode.window.showWarningMessage(head, { modal: true, detail: lines.join("\n") }, "Aprobar y ejecutar"); return pick === "Aprobar y ejecutar"; }
    finally { this.aprobando.delete(botId); this._on.fire(); }
  }

  private async correr(botId: string, goal: Goal, respuesta?: string, rechazoCodigo?: string) {
    if (this.active(botId)) return;
    const ac = new AbortController(); this.ac.set(botId, ac);
    try { const fin = await cumplirObjetivo({ botId, goal, respuesta, rechazoCodigo, signal: ac.signal }, this.deps(botId)); if (fin.estado === "cumplido") await this.alCumplir(botId, fin); }
    catch (e) { vscode.window.showWarningMessage(`Objetivo: ${e instanceof Error ? e.message : String(e)}`); }
    finally { this.ac.delete(botId); this.indicaciones.delete(botId); }
  }

  /**
   * Objetivo cumplido: pasa DE INMEDIATO al histórico y el bot queda libre. Después, según «Cuando lo logre»: «plantilla» = el flujo se copia como plantilla reutilizable y el bot la usa ·
   * «unica» = el bot vuelve a lo que tenía · «desaparecer» = el bot se va (queda un registro) · «preguntar» = una tarjeta en su panel, la decide la persona (sin modal).
   * Si el objetivo evolucionó la plantilla del bot en su sitio (modificar / agregar), la plantilla ya quedó; solo se archiva.
   */
  private async alCumplir(botId: string, g: Goal) {
    // 2026-11-20 (el autor): sin elegir (datos viejos), lo logrado queda como plantilla; «preguntar» es lo que se ofrece a los bots nuevos
    const al: AlCumplir = normPoliticas(g.politicas).alCumplir ?? "plantilla", enSitio = g.plantillaModo === "mejorar" || g.plantillaModo === "agrega";
    let hecho = g;
    if (!enSitio) {
      if (al === "plantilla") { try { hecho = { ...g, plantillaCreada: await this.crearPlantilla(botId, g, normPoliticas(g.politicas).nombrePlantilla) }; } catch (e) { vscode.window.showWarningMessage(`Objetivo: ${e instanceof Error ? e.message : String(e)}`); } }
      else if (al === "unica") await this.soltarBorrador(botId, g);
    }
    const b = this.s.store.bot(botId); if (!b) return;
    const hist = archivarEnHistorico(b.goalHistory, hecho);
    if (al === "desaparecer") return this.desaparecer(botId, hecho, hist);
    const decision = al === "preguntar" && !enSitio ? { at: new Date().toISOString(), ...(hecho.sugiereRecurrente !== undefined ? { sugiereRecurrente: hecho.sugiereRecurrente } : {}) } : undefined;
    await this.s.store.updateBot({ id: botId, goal: undefined, goalHistory: hist, decisionCumplido: decision });
  }
  /** «Solo esta vez»: el bot vuelve a su plantilla anterior (o a ninguna) si el flujo con que cumplió era un borrador de objetivo; el borrador se conserva. */
  private async soltarBorrador(botId: string, g: Goal) {
    const b = this.s.store.bot(botId); if (!b?.template || !esBorradorObjetivo(b.template.id)) return;
    const prev = g.plantillaAnterior && this.s.store.template(g.plantillaAnterior.id, g.plantillaAnterior.version) ? g.plantillaAnterior : undefined;
    await this.s.store.updateBot({ id: botId, template: prev });
  }
  /** Copia el flujo con que se cumplió el objetivo como plantilla reutilizable y deja al bot usándola. «agrega» exige que sigan todos los pasos que tenía. */
  private async crearPlantilla(botId: string, g: Goal, nombre?: string): Promise<{ id: string; version: number }> {
    const { store } = this.s, flow = store.template(g.flujoId ?? flowIdOf(botId)); if (!flow) throw new Error("No encuentro el flujo con que se cumplió el objetivo.");
    const falta = g.plantillaModo === "agrega" ? pasosFaltantes(g.pasosBase, flow) : [];
    if (falta.length) throw new Error(`Al flujo le faltan pasos que tenía antes (${falta.slice(0, 6).join(", ")}): no lo convierto en plantilla.`);
    const t = plantillaDesdeObjetivo(flow, nombre ?? "", store.templates.map(x => x.id), g.text);
    await store.upsertTemplate(t);
    await store.copyViews?.(botId, flow, t);
    const ref = { id: t.id, version: t.version };
    await store.updateBot({ id: botId, template: ref });
    vscode.window.showInformationMessage(`Plantilla «${t.name}» creada: ya la puedes reutilizar en cualquier bot.`);
    return ref;
  }
  /** Convierte el último objetivo cumplido del bot (el del histórico, o uno viejo que aún esté como «goal») en plantilla reutilizable y deja al bot usándola. */
  async promover(botId: string, nombre?: string): Promise<void> {
    const { store } = this.s, b = store.bot(botId); if (!b) throw new Error("Bot no encontrado");
    const viva = b.goal?.estado === "cumplido", hist = b.goalHistory ?? [], k = viva ? -1 : hist.map(x => x.estado).lastIndexOf("cumplido");
    const g = viva ? b.goal : k >= 0 ? hist[k] : undefined;
    if (!g) throw new Error("Solo un objetivo cumplido se puede convertir en plantilla.");
    if (g.plantillaCreada) throw new Error("Este objetivo ya tiene su plantilla.");
    const ref = await this.crearPlantilla(botId, g, nombre);
    await store.updateBot(viva ? { id: botId, goal: { ...g, plantillaCreada: ref }, decisionCumplido: undefined } : { id: botId, goalHistory: hist.map((x, i) => (i === k ? { ...x, plantillaCreada: ref } : x)), decisionCumplido: undefined });
  }
  /** ¿Tiene el bot otro flujo corriendo? (un objetivo o una ejecución): en ese caso no se borra. */
  private ocupado(botId: string) { return this.active(botId) || this.s.runner.isRunning?.(botId) === true; }
  /** «Desaparecer»: guarda el registro del bot efímero ANTES de borrarlo. Con otro flujo corriendo no se borra: queda la tarjeta con la explicación. */
  private async desaparecer(botId: string, g: Goal, hist: Goal[]) {
    const { store } = this.s, b = store.bot(botId); if (!b) return;
    await this.s.runner.publicacionesReady?.catch(() => undefined);
    const bloqueo = this.ocupado(botId)
      ? `${b.name} todavía tiene otro flujo corriendo: si desaparece ahora se corta. Cuando termine, elige «Desaparecer» de nuevo.`
      : bloqueoPorPublicaciones(b.name, this.s.runner.publicaciones?.lista(), botId);
    if (bloqueo) {
      await store.updateBot({ id: botId, goal: undefined, goalHistory: hist, decisionCumplido: { at: new Date().toISOString(), ...(g.sugiereRecurrente !== undefined ? { sugiereRecurrente: g.sugiereRecurrente } : {}), bloqueo } });
      vscode.window.showInformationMessage(bloqueo);
      return;
    }
    const tpl = b.template ? store.template(b.template.id, b.template.version) : undefined;
    await store.registrarCumplido(registroDeCumplido(b, g, tpl && !esBorradorObjetivo(tpl.id) ? { id: tpl.id, version: tpl.version, nombre: tpl.name } : undefined));
    const prev = this.recordatorios.get(botId); if (prev) clearTimeout(prev), this.recordatorios.delete(botId);
    const borrador = b.template && esBorradorObjetivo(b.template.id) && !store.bots.some(x => x.id !== botId && x.template?.id === b.template!.id) ? b.template.id : undefined;
    await store.removeBot(botId);
    if (borrador) await store.deleteTemplate?.(borrador).catch(() => undefined);
    vscode.window.showInformationMessage(`${b.name} cumplió su objetivo y desapareció. Su resultado queda en «Bots que ya cumplieron».`);
  }
  /** La persona contesta la tarjeta «Objetivo cumplido. ¿Qué hago ahora?». */
  async decidir(botId: string, decision: "plantilla" | "unica" | "desaparecer", nombre?: string): Promise<void> {
    const { store } = this.s, b = store.bot(botId);
    if (!b?.decisionCumplido) throw new Error("Este bot no tiene una decisión pendiente.");
    const hist = b.goalHistory ?? [], g = hist.at(-1); if (!g) throw new Error("No encuentro el objetivo cumplido.");
    if (decision === "plantilla") return this.promover(botId, nombre);
    if (decision === "unica") { await this.soltarBorrador(botId, g); await store.updateBot({ id: botId, decisionCumplido: undefined }); return; }
    if (decision === "desaparecer") return this.desaparecer(botId, g, hist);
    throw new Error("Elige una opción.");
  }
  private personaDe(botId: string) {
    const g = this.s.store.bot(botId)?.goal;
    if (!g || g.estado !== "esperando" || g.esperaTipo !== "navegador" || !g.persona) throw new Error("El objetivo no está esperando nada del navegador.");
    return { g, p: g.persona };
  }
  private consentir(g: Goal, perfil: string): Goal { return (g.sesiones ?? []).some(s => s.perfil === perfil && s.origen === "persona") ? g : { ...g, sesiones: [...(g.sesiones ?? []).filter(s => s.perfil !== perfil), { perfil, at: new Date().toISOString(), origen: "persona" }] }; }
  /** Permiso explícito para que ESTE objetivo use un perfil que puede tener una sesión guardada. */
  async permitirPerfil(botId: string): Promise<void> {
    const { g, p } = this.personaDe(botId), si = "Permitir en este objetivo";
    const pick = await vscode.window.showWarningMessage(`¿Este objetivo puede usar el perfil «${p.perfil}»?`, { modal: true, detail: `El bot navegará con la sesión guardada en ese perfil de Pradera${p.dominios?.length ? `, solo en: ${p.dominios.join(", ")}` : ""}. Lo que pulse o escriba sigue pidiendo tu aprobación. Pradera no lee ni copia contraseñas ni cookies.` }, si);
    if (pick !== si) return;
    const n = this.consentir(g, p.perfil); await this.s.store.updateBot({ id: botId, goal: n });
    return this.correr(botId, n);
  }
  /** Abre una ventana VISIBLE con el perfil del objetivo: la persona inicia sesión ahí (también por SSO). Al cerrarla, el objetivo sigue solo. */
  async abrirLogin(botId: string): Promise<void> {
    const { g, p } = this.personaDe(botId), base = this.s.runner.perfilesBase, url = p.origen || (p.dominios?.[0] ? `https://${p.dominios[0]}` : "");
    if (p.tipo === "pestana") {
      const b = this.s.store.bot(botId)!;
      let destino = this.s.runner.destinoPedido(b, p);
      if (!destino) {
        destino = await vscode.window.showInputBox({ title: "Recuperar la dirección del pedido de lectura", prompt: "Pega la dirección original de la pestaña.",
          validateInput: value => { try { if (huellaUrl(value) === p.solicitud) return; } catch {} return "La dirección debe coincidir con el pedido guardado."; } });
        if (!destino) return;
      }
      const lectura = await this.s.runner.abrirPestanaPersonal(b, destino);
      const actual = this.s.store.bot(botId);
      if (actual?.goal?.startedAt !== g.startedAt || actual?.goal?.estado !== "esperando" ||
          actual.goal.persona?.solicitud !== p.solicitud || this.active(botId)) return;
      this.s.runner.guardarLectura(actual, lectura);
      return this.correr(botId, actual.goal);
    }
    if (!base || !url) throw new Error("No sé qué página abrir para iniciar sesión.");
    if (p.dominios?.length && !permitido(url, p.dominios).ok) throw new Error("La página de ingreso no pertenece a los dominios de este objetivo.");
    const si = "Abrir ventana";
    const pick = await vscode.window.showWarningMessage(`Iniciar sesión para el objetivo, en el perfil «${p.perfil}»`, { modal: true, detail: `Se abre una ventana de ${new URL(url).hostname}. Los datos los escribes TÚ: el bot no los ve y Pradera no lee ni guarda contraseñas ni cookies; la sesión queda solo en ese perfil de Pradera, separado de tu navegador personal. Al aceptar, este objetivo podrá usar ese perfil. Cierra la ventana cuando termines y el objetivo sigue solo.` }, si);
    if (pick !== si) return;
    await this.s.store.updateBot({ id: botId, goal: this.consentir(g, p.perfil) });
    const h = await this.abrirVentana({ url, perfil: p.perfil, perfilesBase: base });
    void h.cerrado.then(() => { const a = this.s.store.bot(botId)?.goal; if (a?.estado === "esperando" && a.esperaTipo === "navegador" && !this.active(botId)) void this.correr(botId, a); });
  }
  /** La persona permite, para este objetivo, el dominio al que la página quiso ir. La lista NUNCA crece sin este paso. */
  async permitirDominio(botId: string): Promise<void> {
    const { g, p } = this.personaDe(botId); if (!p.host) throw new Error("No hay un dominio que permitir.");
    const si = `Permitir ${p.host}`;
    const pick = await vscode.window.showWarningMessage(`¿El bot puede navegar a ${p.host} en este objetivo?`, { modal: true, detail: "Solo vale para este objetivo. Si es un inicio de sesión de otro servicio, es más seguro «Iniciar sesión yo»: así el bot no opera en ese sitio." }, si);
    if (pick !== si) return;
    const n: Goal = { ...g, caminos: g.caminos?.filter(c => !c.clave.startsWith("navegador:")), dominiosAprobados: [...new Set([...(g.dominiosAprobados ?? []), p.host])], memoria: [...(g.memoria ?? []), `La persona permitió el dominio ${p.host}: puedes agregarlo a «dominios».`].slice(-60) };
    await this.s.store.updateBot({ id: botId, goal: n });
    return this.correr(botId, n);
  }
  /** El cuadro que enseña lo que implica el nivel «herramientas»; true = la persona lo aceptó. */
  async confirmarHerramientas(): Promise<boolean> {
    const pick = await vscode.window.showWarningMessage("Autónomo con herramientas propias: ¿lo eliges de verdad?", { modal: true, detail: AVISO_HERRAMIENTAS }, "Entiendo y acepto");
    return pick === "Entiendo y acepto";
  }
  /** El cuadro que enseña lo que implica elegir un juez de IA; true = la persona lo aceptó. */
  async confirmarJuez(): Promise<boolean> {
    const pick = await vscode.window.showWarningMessage("Revisión de código por un juez: ¿lo eliges de verdad?", { modal: true, detail: AVISO_JUEZ }, "Entiendo y acepto");
    return pick === "Entiendo y acepto";
  }
  /** Quién revisa el código por defecto (ajustes) y el juez por defecto. */
  private revisorPorDefecto(): { revisionCodigo: GoalRevisor; juez?: GoalJuez } {
    const c = vscode.workspace.getConfiguration("pradera"), conn = String(c.get("goal.juez.connection", "") || ""), model = String(c.get("goal.juez.model", "") || "");
    return c.get<string>("goal.revisionCodigo", "humano") === "juez" && conn ? { revisionCodigo: "juez", juez: { connection: conn, model: model || undefined } } : { revisionCodigo: "humano" };
  }

  /** Bot que YA tiene plantilla: pregunta UNA vez qué hacer. Devuelve la elección o undefined si cancela. */
  private async preguntarPlantilla(b: Bot): Promise<GoalPlantillaModo | "otro" | undefined> {
    const t = this.s.store.template(b.template!.id, b.template!.version);
    const M = "Modificar el flujo actual", N = "Reemplazar el flujo", A = "Agregar una parte al flujo", O = "Crear otro bot para este objetivo";
    const pick = await vscode.window.showWarningMessage(`${b.name} ya tiene la plantilla «${t?.name ?? b.template!.id}». ¿Qué hago con este objetivo?`, {
      modal: true,
      detail: `• ${M}: la IA recibe la plantilla completa y la evoluciona (versiones nuevas del mismo id).\n• ${N}: parte de cero; la anterior no se borra y puedes volver a ella.\n• ${A}: la IA recibe el flujo actual, conserva todos sus pasos y añade los nuevos.\n• ${O}: recomendado si la meta no tiene que ver con lo que ${b.name} hace hoy; ${b.name} no se toca.`,
    }, M, N, A, O);
    return pick === M ? "mejorar" : pick === N ? "nueva" : pick === A ? "agrega" : pick === O ? "otro" : undefined;
  }

  /** Lanza una meta nueva en un bot. Devuelve cuando el objetivo termina, queda en pausa o espera a la persona. */
  async start(botId: string, i: StartInput): Promise<void> {
    const { store } = this.s;
    let b = store.bot(botId); if (!b) throw new Error("Bot no encontrado");
    if (this.active(botId)) throw new Error(`${b.name} ya tiene un objetivo en curso.`);
    const modo = normGoalModo(i.modo);
    if (modo === "herramientas" && !i.herramientasConfirmado && !(await this.confirmarHerramientas())) return;
    const def = this.revisorPorDefecto();
    const revisionCodigo = i.revisionCodigo ?? def.revisionCodigo, juez = revisionCodigo === "juez" ? (i.juez ?? def.juez) : undefined;
    if (revisionCodigo === "juez" && juez?.connection && !i.juezConfirmado && !(await this.confirmarJuez())) return;
    let plantillaModo: GoalPlantillaModo | undefined = i.plantillaModo ?? modoFlujoAPlantilla(i.modoFlujo);
    if (b.template && !plantillaModo) {
      const pick = await this.preguntarPlantilla(b);
      if (!pick) return;
      if (pick === "otro") {
        const nb = await store.addBot({ kind: b.kind, engine: b.engine, engineModel: b.engineModel, pradera: b.pradera });
        vscode.window.showInformationMessage(`Creé a ${nb.name} para este objetivo; ${b.name} sigue como estaba.`);
        b = store.bot(nb.id)!; botId = nb.id; plantillaModo = "vacia";
      } else plantillaModo = pick;
    } else if (!b.template) plantillaModo = "vacia";
    const enSitio = plantillaModo === "mejorar" || plantillaModo === "agrega", base = enSitio && b.template ? store.template(b.template.id, b.template.version) : undefined;
    const politicas = { ...i.politicas, alCumplir: normAlCumplir(i.politicas?.alCumplir) ?? "preguntar" };      // bots nuevos: decide la persona al cumplirse
    const goal = metaNueva({ ...i, politicas, motorOrigen: b.engine, modeloOrigen: b.engineModel, modo, revisionCodigo, juez, avisoJuez: avisoJuezMismoModelo(b, juez), tiempoMin: i.tiempoMin ?? this.maxMinutos(), plantillaModo,
      flujoId: enSitio ? b.template?.id : undefined,
      plantillaAnterior: plantillaModo === "nueva" && b.template ? { id: b.template.id, version: b.template.version } : undefined });
    if (plantillaModo === "agrega") goal.pasosBase = base ? idsDePasos(base) : [];
    const historial = b.goal ? archivarEnHistorico(b.goalHistory, b.goal) : b.goalHistory;
    await store.updateBot({ id: botId, goal, decisionCumplido: undefined, ...(historial ? { goalHistory: historial } : {}) });
    return this.correr(botId, goal);
  }

  /** «Nuevo bot con objetivo»: pide nombre, conexión + modelo, meta, criterio y autonomía; crea el bot SIN plantilla y arranca. */
  async nuevoBot(): Promise<void> {
    const { store, conns } = this.s;
    const name = await vscode.window.showInputBox({ title: "Nuevo bot con objetivo (1/6)", prompt: "Nombre del bot (hasta 24 caracteres)", ignoreFocusOut: true, validateInput: v => (v.trim() && v.trim().length <= 24 ? undefined : "Entre 1 y 24 caracteres") });
    if (!name) return;
    const cs = (await conns.detect()).filter(c => c.kind !== "image" && c.kind !== "voice" && c.kind !== "elevenlabs" && c.kind !== "imagelocal");
    const cp = await vscode.window.showQuickPick(cs.map(c => ({ label: c.name, description: c.found ? "disponible" : "no disponible", id: c.id })), { title: "Nuevo bot con objetivo (2/6)", placeHolder: "¿Con qué conexión de IA piensa este bot?", ignoreFocusOut: true });
    if (!cp) return;
    const c = conns.get(cp.id);
    let engineModel: string | undefined;
    if (c?.models?.length) {
      const mp = await vscode.window.showQuickPick([{ label: "El de la conexión", description: c.model ?? "", id: "" }, ...c.models.map(m => ({ label: m.label || m.id, description: m.id, id: m.id }))], { title: "Nuevo bot con objetivo (3/6)", placeHolder: "¿Con qué modelo?", ignoreFocusOut: true });
      if (!mp) return;
      engineModel = mp.id || undefined;
    }
    const text = await vscode.window.showInputBox({ title: "Nuevo bot con objetivo (4/6)", prompt: "La meta: qué quieres que logre. Con el modelo elegido construirá su propia plantilla y reintentará hasta lograrlo.", ignoreFocusOut: true });
    if (!text?.trim()) return;
    const criterio = await vscode.window.showInputBox({ title: "Nuevo bot con objetivo (5/6)", prompt: "Criterio de éxito (opcional): cómo sabrás que está bien", ignoreFocusOut: true });
    if (criterio === undefined) return;
    const au = await vscode.window.showQuickPick([
      { label: "Autónomo", description: "corre solo; pide permiso para lo que sale a terceros y para MCP fuera de los presets", modo: "autonomo" },
      { label: "Guiado", description: "apruebas cada vuelta antes de ejecutarla", modo: "guiado" },
      { label: "Autónomo con herramientas propias", description: "además puede PROPONER herramientas propias (JavaScript); nada corre sin revisión", modo: "herramientas" },
    ], { title: "Nuevo bot con objetivo (6/6)", placeHolder: "¿Cuánta autonomía le das?", ignoreFocusOut: true });
    if (!au) return;
    if (au.modo === "herramientas" && !(await this.confirmarHerramientas())) return;
    const rv = await vscode.window.showQuickPick([
      { label: "Una persona (yo)", description: "todo código que escriba el bot lo apruebo yo (por defecto)", r: "humano" },
      { label: "Un juez (otra IA) y yo en lo dudoso", description: "un juez revisa antes; lo dudoso, la red y lo que no sea JavaScript lo decido yo", r: "juez" },
    ], { title: "Quién revisa el código", placeHolder: "Nada de código corre sin aprobación: ¿quién la da?", ignoreFocusOut: true });
    if (!rv) return;
    let juez: GoalJuez | undefined;
    if (rv.r === "juez") {
      const jc = await vscode.window.showQuickPick(cs.map(x => ({ label: x.name, description: x.id === cp.id ? "la MISMA que el bot (se recomienda otra)" : x.found ? "disponible" : "no disponible", id: x.id })), { title: "Conexión del juez", placeHolder: "Conviene una conexión o modelo distinto al del bot", ignoreFocusOut: true });
      if (!jc) return;
      const jcc = conns.get(jc.id); let jm: string | undefined;
      if (jcc?.models?.length) { const mp = await vscode.window.showQuickPick([{ label: "El de la conexión", description: jcc.model ?? "", id: "" }, ...jcc.models.map(m => ({ label: m.label || m.id, description: m.id, id: m.id }))], { title: "Modelo del juez", ignoreFocusOut: true }); if (!mp) return; jm = mp.id || undefined; }
      juez = { connection: jc.id, model: jm };
      if (!(await this.confirmarJuez())) return;
    }
    const vp = await vscode.window.showQuickPick([
      { label: `${DEFAULT_VUELTAS} vueltas`, description: "acotado (por defecto)", n: DEFAULT_VUELTAS },
      { label: "30 vueltas", description: "", n: 30 },
      { label: "Sin tope", description: "sigue hasta lograrlo; lo frenan el tiempo (12 h), el presupuesto y las esperas crecientes", n: 0 },
    ], { title: "Tope de vueltas", placeHolder: "¿Hasta cuándo insiste?", ignoreFocusOut: true });
    if (!vp) return;
    const lib = await vscode.window.showQuickPick([
      { label: "Decide los datos menores", description: "un nombre, una descripción; plata, claves, términos e irreversibles siempre te los pregunta", si: true },
      { label: "Pregúntame todo", description: "", si: false },
    ], { title: "Libertad de decisión", ignoreFocusOut: true });
    if (!lib) return;
    const fin = await vscode.window.showQuickPick([
      { label: "Preguntarme", description: "al lograrlo, una tarjeta en su panel: dejarlo como plantilla, solo esta vez o que desaparezca (por defecto)", al: "preguntar" as const },
      { label: "Dejarlo como plantilla", description: "al lograrlo queda una plantilla asignada al bot: «Ejecutar» la corre", al: "plantilla" as const },
      { label: "Ejecución única", description: "lo hace una vez; el bot queda libre y después puedes guardarlo como plantilla", al: "unica" as const },
      { label: "Que desaparezca", description: "al lograrlo el bot se va, como un Meeseeks; su resultado queda en «Bots que ya cumplieron»", al: "desaparecer" as const },
    ], { title: "Cuando lo logre", ignoreFocusOut: true });
    if (!fin) return;
    const alt = await vscode.window.showQuickPick([{ label: "Ninguno", description: "sin respaldo de infraestructura", id: "" }, ...cs.filter(x => x.id !== cp.id).map(x => ({ label: x.name, description: x.found ? "disponible" : "no disponible", id: x.id }))], { title: "Respaldo de infraestructura", placeHolder: "¿Qué conexión puede usar si la de origen no responde?", ignoreFocusOut: true });
    if (!alt) return;
    const otro = alt.id ? [{ connection: alt.id }] : [];
    const autoEsc = await vscode.window.showQuickPick([
      { label: "Sí: escalar automáticamente", description: "desde el tercer fallo, sube Luna → Terra → Sol → Astra solo entre modelos superiores disponibles en esta misma conexión", si: true },
      { label: "No", description: "mantiene el modelo elegido; los respaldos solo cubren fallas de infraestructura", si: false },
    ], { title: "Escalada automática de modelos", placeHolder: "¿Autorizas subir de nivel si la meta falla tres veces seguidas?", ignoreFocusOut: true });
    if (!autoEsc) return;
    const bot = await store.addBot({ kind: "robot", name: name.trim(), engine: cp.id, engineModel });
    vscode.window.showInformationMessage(`${bot.name} nació sin plantilla: la va a construir para cumplir el objetivo.`);
    return this.start(bot.id, { text, criterio: criterio.trim() || undefined, modo: au.modo, maxVueltas: vp.n, plantillaModo: "vacia", herramientasConfirmado: true, juezConfirmado: true, revisionCodigo: rv.r as GoalRevisor, juez, politicas: { decideMenores: lib.si, alCumplir: fin.al, respaldos: otro, escalarAutomatico: autoEsc.si } });
  }

  /** Detener = termina el objetivo (queda «detenido»), incluso cuando espera a la persona. */
  async stop(botId: string): Promise<void> {
    this.s.runner.cancelarLectura?.(botId);
    const ac = this.ac.get(botId);
    if (ac) { ac.abort(); return; }
    const startup = this.startupPending.has(botId);
    if (startup) this.startupPending.delete(botId);
    if (this.goalControls.has(botId)) return;
    const b = this.s.store.bot(botId), g = b?.goal;
    if (!b || !g || !(startup && g.estado === "trabajando") && !["esperando", "pausado"].includes(g.estado)) return;
    this.goalControls.add(botId);
    try {
      await this.s.store.updateBot({ id: botId, goal: detenerGoal(g) });
    } finally { this.goalControls.delete(botId); }
  }
  /** Pausar conserva el checkpoint pendiente para retomar esa misma vuelta sin repetir sus efectos. */
  async pause(botId: string): Promise<void> {
    this.s.runner.cancelarLectura?.(botId);
    const ac = this.ac.get(botId);
    if (ac) { ac.abort("pausa"); return; }
    const startup = this.startupPending.has(botId);
    if (startup) this.startupPending.delete(botId);
    if (this.goalControls.has(botId)) return;
    const b = this.s.store.bot(botId), g = b?.goal;
    if (!b || !g || g.estado !== "esperando" && !(startup && g.estado === "trabajando")) return;
    this.goalControls.add(botId);
    try { await this.s.store.updateBot({ id: botId, goal: { ...g, estado: "pausado", motivo: "La persona pausó el objetivo.", actual: undefined, proximaEn: undefined, endedAt: undefined } }); }
    finally { this.goalControls.delete(botId); }
  }
  /** La persona contesta la pregunta de la IA. */
  async answer(botId: string, text: string): Promise<void> {
    const g = this.s.store.bot(botId)?.goal;
    // 0.37.19: también se puede responder cuando espera una cuenta o conexión (en vez de crearla): el texto llega al planificador y el objetivo sigue solo
    if (!g || g.estado !== "esperando" || (g.esperaTipo !== "pregunta" && g.esperaTipo !== "cuenta")) throw new Error("El objetivo no está esperando una respuesta.");
    if (!text.trim()) throw new Error("Escribe la respuesta.");
    const g2: Goal = estadoCaminos(g).agotado ? { ...g, extraCaminos: (g.extraCaminos ?? 0) + EXTRA_POR_ESCALADA, avisoAtasco: false } : g;   // pidió ayuda por caminos agotados: con la respuesta, unos intentos más
    return this.correr(botId, g2, text.trim().slice(0, 2000));
  }
  /**
   * 0.22.0: la persona llenó el formulario de datos que la IA pidió («necesito: dato/cuenta» o bloque pedir). Los valores se validan y se guardan (los secretos van al cofre, nunca a la IA);
   * lo que la IA recibe es «guardé estos datos» con el valor de los NO secretos y solo «guardada» de los secretos. El objetivo retoma solo.
   */
  async pedirDatos(botId: string, valores: Record<string, unknown>, alcances: Record<string, unknown>, sitios: Record<string, unknown> = {}): Promise<void> {
    const g = this.s.store.bot(botId)?.goal;
    if (!g?.pedir || g.estado !== "esperando" || g.esperaTipo !== "pregunta") throw new Error("El objetivo no está esperando datos.");
    const campos = g.pedir.campos.map(c => {
      const raw = sitios[c.nombre]; if (raw == null || String(raw).trim() === "") return c;
      const s = normalizarSitio(raw); if (!s) throw new Error(`El sitio «${String(raw).slice(0, 40)}» de «${c.etiqueta}» no es un dominio válido (por ejemplo example.com).`);
      return { ...c, sitio: s };
    });
    const r = await this.s.store.guardarDatos({ ...g.pedir, campos }, valores, alcances, { botId });
    this.secretos.set(botId, await this.s.runner.secretsFor(botId).catch(() => []));
    return this.correr(botId, { ...g, pedir: undefined }, `Guardé los datos que pediste:\n${r.paraIA}`.slice(0, 2000));
  }
  /** «Seguir»: retoma un objetivo en pausa, esperando (código, cuenta, sesión), agotado o detenido; puede subir los frenos. */
  async continuar(botId: string, limites?: { tiempoMin?: number; maxUsd?: number; maxLlamadas?: number; maxVueltas?: number }): Promise<void> {
    const b = this.s.store.bot(botId), g0 = b?.goal;
    if (!b || !g0) throw new Error("Este bot no tiene objetivo.");
    if (this.goalControls.has(botId)) throw new Error("El objetivo está cambiando de estado; espera un momento.");
    if (this.active(botId)) throw new Error("El objetivo ya está trabajando.");
    if (g0.estado === "esperando" && g0.esperaTipo === "pregunta") throw new Error("La IA te hizo una pregunta: respóndela.");
    if (!goalCanResume(g0)) throw new Error("Este objetivo no tiene un checkpoint seguro. Empezar de cero conserva la bitácora anterior.");
    const total = (g0.descartadas ?? 0) + g0.vueltas.length;
    const g: Goal = { ...g0, ...(limites?.tiempoMin !== undefined ? { tiempoMin: Math.max(0, limites.tiempoMin) } : {}), ...(limites?.maxUsd !== undefined ? { maxUsd: Math.max(0, limites.maxUsd) } : {}), ...(limites?.maxLlamadas !== undefined ? { maxLlamadas: Math.max(0, limites.maxLlamadas) } : {}) };
    if (g.maxVueltas > 0 && (limites?.maxVueltas !== undefined || total >= g.maxVueltas)) g.maxVueltas = limites?.maxVueltas !== undefined ? (limites.maxVueltas === 0 ? 0 : Math.max(limites.maxVueltas, total + 1)) : total + DEFAULT_VUELTAS;
    if (g0.estado === "agotado" || g0.estado === "imposible" || g0.estado === "detenido") g.frenado = true;     // los frenos cuentan desde aquí
    if (g0.estado === "imposible" && estadoCaminos(g0).agotado) g.extraCaminos = (g0.extraCaminos ?? 0) + EXTRA_POR_ESCALADA;     // la persona pidió seguir: unos intentos más
    return this.correr(botId, g);
  }
  /** Compatibilidad con la 0.19: retoma un objetivo que esperaba código aprobado. */
  async resume(botId: string): Promise<void> {
    const g = this.s.store.bot(botId)?.goal;
    if (!g || g.estado !== "esperando" || !["codigo", "cuenta", "sesion", "navegador"].includes(g.esperaTipo ?? "")) return this.continuar(botId);
    return this.correr(botId, g);
  }
  /** «Cambiar de enfoque»: fuerza un replanteo con una indicación de la persona. Si está trabajando entra en la siguiente vuelta; si está en pausa lo retoma. */
  async cambiarEnfoque(botId: string, text: string): Promise<void> {
    const b = this.s.store.bot(botId), g = b?.goal;
    if (!b || !g) throw new Error("Este bot no tiene objetivo.");
    const t = text.trim().slice(0, 1500); if (!t) throw new Error("Escribe qué quieres que cambie.");
    if (this.active(botId)) { this.indicaciones.set(botId, t); return; }
    await this.s.store.updateBot({ id: botId, goal: { ...g, indicacion: t, replanteo: true } });
    if (["pausado", "agotado", "detenido", "imposible"].includes(g.estado) || (g.estado === "esperando" && g.esperaTipo !== "pregunta")) return this.continuar(botId);
  }
  /** Revoca una herramienta propia: deja de correr sin aprobar y se quita su aprobación guardada. */
  async revocarHerramienta(botId: string, toolId: string): Promise<void> {
    const { store } = this.s, b = store.bot(botId), g = b?.goal, t = g?.herramientas?.find(h => h.id === toolId);
    if (!b || !g || !t) return;
    const set = this.revocadas.get(botId) ?? new Set<string>(); set.add(toolId); this.revocadas.set(botId, set);
    const hashes = new Set(t.hashes ?? []);
    for (const tpl of store.templates.filter(x => x.id === (g.flujoId ?? flowIdOf(botId)))) for (const fl of flowsOf(tpl)) for (const st of fl.steps ?? []) if (st.kind === "code" && String((st as unknown as { code?: string }).code ?? "").trim() === t.code.trim()) hashes.add(codeHash(st));
    for (const h of hashes) await store.revokeCode(h);
    if (!this.active(botId)) await store.updateBot({ id: botId, goal: { ...g, herramientas: g.herramientas!.map(h => (h.id === toolId ? { ...h, revocada: true } : h)) } });
    vscode.window.showInformationMessage(`Herramienta «${t.nombre}» revocada: ya no corre sin tu aprobación.`);
  }
  /** Vuelve a la plantilla que el bot tenía antes de «armar una plantilla nueva». */
  async volverPlantilla(botId: string): Promise<void> {
    const b = this.s.store.bot(botId), p = b?.goal?.plantillaAnterior;
    if (!b || !p) return;
    if (!this.s.store.template(p.id, p.version)) throw new Error("La plantilla anterior ya no existe.");
    await this.s.store.updateBot({ id: botId, template: { id: p.id, version: p.version } });
    vscode.window.showInformationMessage(`${b.name} volvió a «${this.s.store.template(p.id, p.version)?.name ?? p.id}».`);
  }
  /** Revisión HUMANA del código pendiente, una tarjeta por vez: ve el código completo, lo que el autor dice que hace y, si hubo juez, su resumen, riesgos y veredicto.
   *  Aprobar guarda la huella; Rechazar (con motivo opcional) vuelve al bot autor. Al decidir todo, el objetivo retoma solo. */
  async approveCode(botId: string): Promise<void> {
    const b = this.s.store.bot(botId), g = b?.goal;
    if (!b || !g || g.estado !== "esperando" || g.esperaTipo !== "codigo") throw new Error("No hay código pendiente de aprobar.");
    const flow = this.s.store.template(g.flujoId ?? flowIdOf(botId)); if (!flow) throw new Error("No encuentro el flujo de esta vuelta.");
    for (const st of tarjetasDeCodigo(flow)) {
      const h = codeHash(st); if (this.s.store.codeApproved(h)) continue;
      const rev = [...(g.revisiones ?? [])].reverse().find(r => r.huella === h && r.quien === "juez"), code = String((st as unknown as { code?: string }).code ?? "");
      const tool = g.herramientas?.find(t => t.id === idHerramienta(code));
      const extra = [`Lo que dice el autor: ${tool?.descripcion || g.vueltas.at(-1)?.motivo || "(no lo dijo)"}`,
        rev ? `Juez (${rev.via ?? "?"}): veredicto «${rev.veredicto}»${rev.queHace ? ` · hace: ${rev.queHace}` : ""}${rev.riesgos?.length ? ` · riesgos: ${rev.riesgos.join("; ")}` : ""}${rev.motivo ? ` · motivo: ${rev.motivo}` : ""}` : "Sin juez: la decisión es tuya."].join("\n");
      const d = await askCodeReview(this.s.store, st, { bot: `${b.name}${this.ubicacion(botId)}`, template: flow.id, extra });
      if (d === "cancelar") return;
      if (d === "rechazar") {
        const motivo = await vscode.window.showInputBox({ title: "Rechazar el código", prompt: "Motivo (opcional): vuelve al bot para que proponga otra cosa.", ignoreFocusOut: true });
        if (motivo === undefined) return;
        return this.correr(botId, g, undefined, motivo || "sin motivo");
      }
      const set = this.revocadas.get(botId); set?.delete(idHerramienta(code));          // la persona la aprobó de nuevo: deja de contar como revocada
    }
    return this.correr(botId, g);
  }
}
