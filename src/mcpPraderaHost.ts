import { destinoDeGuardado, origenDeCopia } from "./plantillaBot";
import { catalogoTarjeta } from "./agent/contract";
/**
 * Lado IDE del servidor de herramientas de Pradera (0.23.0): conecta `ServidorHerramientas` (src/mcpPradera.ts, sin IDE) con el almacén, el motor, las cuentas, el chat y los
 * cuadros de aprobación. Cada herramienta llega aquí ya con sus barreras puestas por el servidor; este archivo solo dice CÓMO se hace cada cosa en el IDE.
 */
import * as vscode from "vscode";
import { canalLinkedInHost } from "./agent/canalLinkedInHost";
import { gestionarRedesHost } from "./runner/redesHost";
import { ServidorHerramientas, type DepsHerramientas, type ResumenEjecucion } from "./mcpPradera";
import { AgentChatPanel, type Services } from "./agent/chatPanel";
import { consultarCapacidades } from "./agent/contextoCapacidades";
import { guardarBorradorSkill, loadSkills } from "./agent/skills";
import { MODULE_CATALOG, validateFlow } from "./agent/contract";
import { explorar as explorarReal, informeComoTexto } from "./runner/navegador";
import { taparSecretos } from "./agent/tapar";
import { codeHash } from "./runner/codeHash";
import { flowIdOf, tarjetasDeCodigo } from "./agent/objetivo";
import type { FlowTemplate, RunRecord } from "./types";
import type { SesionHerramientas } from "./runner/perfilAgente";

const resumen = (r: Pick<RunRecord, "ok" | "error" | "steps" | "ms">): ResumenEjecucion => ({ ok: r.ok, error: r.error, steps: r.steps as unknown as Array<Record<string, unknown>>, ms: r.ms });

/** El permiso por dominio para explorar (el mismo del chat): «Permitir siempre este sitio» se recuerda. */
export async function permitirExplorarIDE(s: Pick<Services, "ctx">, i: { host: string; url: string; perfil: string }, quien = "El agente"): Promise<boolean> {
  const lista = s.ctx.globalState.get<string[]>("exploreAllowed", []);
  if (lista.includes(i.host)) return true;
  const pick = await vscode.window.showInformationMessage(`${quien} quiere mirar ${i.host} para armar el flujo (solo lectura: no hace clic ni escribe).`,
    { modal: true, detail: `Dirección: ${i.url}\nPerfil de navegador: ${i.perfil}\nVe el texto de la página, sus botones y la forma de los datos que carga. No ve tus contraseñas ni tus cookies.` }, "Permitir", "Permitir siempre este sitio");
  if (pick === "Permitir siempre este sitio") await s.ctx.globalState.update("exploreAllowed", [...lista, i.host]);
  return pick === "Permitir" || pick === "Permitir siempre este sitio";
}

export function depsHerramientasIDE(s: Services): DepsHerramientas {
  const { store, runner, conns } = s;
  const botDe = (se: SesionHerramientas, id?: string) => (se.botId ? store.bot(se.botId) : undefined) ?? (id ? store.bots.find(b => b.template?.id === id) : undefined);
  return {
    plantillas: () => store.latestTemplates.map(t => ({ id: t.id, name: t.name, version: t.version, description: t.description })),
    plantilla: (id, version) => store.template(id, version),
    guardarPlantilla: async (flow0, se) => {
      // 0.37.14: un objetivo no le agrega versiones a la plantilla de OTRO bot: si el id es ajeno, se guarda como copia propia (el aviso lo da mcpPradera al ver que el id cambió)
      const own = se.botId ? store.bot(se.botId) : undefined;
      const { flow } = destinoDeGuardado(flow0, { uso: se.uso, bot: own ? { id: own.id, name: own.name } : undefined, propios: own ? [flowIdOf(own.id), own.template?.id, own.goal?.flujoId].filter((x): x is string => !!x) : [], existe: id => store.template(id) });
      const f: FlowTemplate = { ...flow, version: (store.template(flow.id)?.version ?? 0) + 1 };            // la versión la pone Pradera: la última + 1
      // 0.37.11: una copia propia de un bot («<plantilla>-de-<bot>») guarda de cuál salió; así retomar y las actualizaciones por id la siguen
      const o = !f.origen && store.template(f.id)?.origen ? store.template(f.id)!.origen : !f.origen ? origenDeCopia(f, undefined) : undefined, base = o && store.template(o.id);
      if (base && o) f.origen = { id: base.id, version: o.version ?? base.version };
      await store.upsertTemplate(f);
      return f;
    },
    validar: validateFlow,
    catalogo: () => MODULE_CATALOG,
    canalLinkedIn: p=>canalLinkedInHost(s.notifier,p),
    proponerSkill: async (p, se) => {
      const secretos = await store.todosLosSecretos();
      const deBot = se.botId ? await runner.secretsFor(se.botId) : [];
      return guardarBorradorSkill(s.skillsUser, p, [...secretos, ...deBot]);
    },
    capacidades: (p, se) => consultarCapacidades({
      skills: () => loadSkills(s.skillsBuiltin, s.skillsUser),
      servidores: () => Object.entries(runner.mcp.configs()).map(([nombre,c]) => ({nombre,descripcion:c.description})),
      tarjeta: catalogoTarjeta,
      herramientas: nombre => runner.mcp.listTools(nombre),
    }, p, se.servidores ?? []),
    explorar: async (o, se) => {
      const chat = se.uso === "chat" ? AgentChatPanel.current : undefined;
      if (chat) return chat.explorarParaHerramienta(o);
      // objetivo (u otro uso sin panel): mismo permiso por dominio y mismo tapado
      const host = new URL(o.url).hostname.toLowerCase();
      if (o.perfil && !(await permitirExplorarIDE(s, { host, url: o.url, perfil: o.perfil }, se.quien ?? "El bot"))) return { texto: "", negado: true };
      const secretos = await store.todosLosSecretos().catch(() => [] as string[]);
      const inf = o.perfil ? await explorarReal({ ...o, perfilesBase: s.ctx.globalStorageUri.fsPath, secrets: secretos })
        : await runner.explorarPersonal(o, { id: se.botId ?? "explorar-mcp", name: se.quien ?? "Pradera" });
      return { texto: taparSecretos(informeComoTexto(inf), secretos).texto, pideSesion: inf.pideSesion };
    },
    pedirDatos: async (p, se) => {
      const chat = se.uso === "chat" ? AgentChatPanel.current : undefined;
      if (!chat) return { estado: "omitido" as const };                  // fuera del chat (objetivo) los datos se piden con «necesito: dato»
      return chat.pedirDatosHerramienta(p);
    },
    probar: async (flow, se) => { const r = await runner.test(flow, undefined, undefined, se.botId); return { ok: r.ok, error: r.error, steps: r.steps as unknown as Array<Record<string, unknown>>, ms: 0 }; },
    ejecutar: async (id, se) => {
      const b = botDe(se, id); if (!b) return undefined;
      if (b.template?.id !== id) return undefined;
      const r = await runner.runOnce(b.id); return r ? resumen(r) : undefined;
    },
    ultimaEjecucion: async (id, se) => { const b = botDe(se, id); if (!b) return undefined; const r = (await store.runs(b.id))[0]; return r ? resumen(r) : undefined; },
    aprobar: async r => {
      const lineas = [r.plan, "", ...(r.salen.length ? [`SALEN HACIA TERCEROS: ${r.salen.map(x => `${x.tarjeta} (${x.que})`).join(", ")}`] : []), ...(r.escriben.length ? [`Escriben en este equipo: ${r.escriben.join(", ")}`] : []), ...(r.codigo.length ? [`Tiene código (ya revisado por ti): ${r.codigo.join(", ")}`] : [])];
      const pick = await vscode.window.showWarningMessage(`${r.quien} quiere EJECUTAR «${r.flujo}» de verdad.${r.salen.length ? " Esto envía datos fuera del equipo." : ""} ¿Lo apruebas?`, { modal: true, detail: lineas.join("\n") }, "Aprobar y ejecutar");
      return pick === "Aprobar y ejecutar";
    },
    codigoSinAprobar: flow => tarjetasDeCodigo(flow).filter(st => !store.codeApproved(codeHash(st))).map(st => st.title || st.id),
    conexiones: () => conns.all.filter(c => c.type !== undefined).map(c => ({ nombre: c.name, tipo: `${c.type}${c.kind ? " · " + c.kind : ""}` })),
    cuentas: async () => (await s.accounts.list().catch(() => [])).map(a => ({ nombre: a.name, servicio: a.service, lista: a.ready })),
    redes: p => gestionarRedesHost(s,p),
    variables: () => store.variablesParaIA().map(v => ({ nombre: v.nombre, alcance: v.alcance, secreta: v.secreto, definida: true })),
    secretos: async se => { const g = await store.todosLosSecretos().catch(() => [] as string[]); const b = se.botId ? await runner.secretsFor(se.botId).catch(() => [] as string[]) : []; return [...new Set([...g, ...b])]; },
  };
}

/** Arranca el servidor de herramientas y se lo da a las conexiones. Si no puede abrir el puerto, el agente sigue con los bloques de texto. */
export async function iniciarHerramientas(s: Services, registro: (l: string) => void): Promise<ServidorHerramientas | undefined> {
  const srv = new ServidorHerramientas(depsHerramientasIDE(s));
  try { await srv.iniciar(); s.conns.herramientas = srv; registro(`[herramientas] servidor de herramientas de Pradera en ${srv.url} (solo este equipo; un token distinto por proceso).`); return srv; }
  catch (e) { registro(`[herramientas] no pude abrir el servidor de herramientas (${e instanceof Error ? e.message : e}): el agente usa los bloques de texto.`); return undefined; }
}
