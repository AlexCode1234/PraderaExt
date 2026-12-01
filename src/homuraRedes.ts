import { flowsOf, type FlowTemplate, type NotifyStep, type TemplateVar } from "./types";
import { LINKEDIN_CANAL, type AccountInfo } from "./services";
import { NOMBRES_REDES_VIDEO, type RedVideo } from "./publicaciones";
import type { Step, ConnStep } from "./types";

const ID_HOMURA = "video-diario-tecnologia";
const FLOWS_HOMURA = new Set(["principal", "probar-produccion-homura"]);
type RedesVideo = NonNullable<NotifyStep["redesVideo"]>;
type RedKey = keyof RedesVideo;

function defaultAccount(accounts: readonly AccountInfo[], service: string): string {
  const matches = accounts.filter(account => account.service === service && !!account.id);
  return matches.find(account => account.name.toLowerCase() === "tucanal")?.id ?? (matches.length === 1 ? matches[0].id : "");
}

function variableCuenta(label: string, service: string, accounts: readonly AccountInfo[]) {
  return {
    description: `Cuenta de ${label} de TuCanal en Tools y MCP → Cuentas.`,
    default: defaultAccount(accounts, service), tipo: "cuenta" as const, servicio: service,
    etiqueta: `Cuenta ${label}`, grupo: "Publicación",
  };
}

function anchor(flow: ReturnType<typeof flowsOf>[number]): NotifyStep | undefined {
  const notify = flow.steps.filter((step): step is NotifyStep => step.kind === "notify");
  return notify.find(step => !!step.redesVideo)
    ?? notify.find(step => step.id === "li")
    ?? (flow.id === "principal" ? notify.find(step => step.id === "p2" && step.channel === "linkedin") : undefined);
}

function textoDesde(flow: ReturnType<typeof flowsOf>[number], id: string): string | undefined {
  const step = flow.steps.find(item => item.id === id) as (typeof flow.steps)[number] & { content?: unknown } | undefined;
  return typeof step?.content === "string" && step.content.trim() ? step.content : undefined;
}

function definirSiFalta(redes: RedesVideo, key: RedKey, value: RedesVideo[RedKey]): boolean {
  if (Object.prototype.hasOwnProperty.call(redes, key)) return false;
  (redes as unknown as Record<string, unknown>)[key] = value;
  return true;
}

/** Completa la configuración de redes de Homura sin escribir cuentas, bot vars ni contenido editorial. */
export function prepararRedesHomura(template: FlowTemplate, cuentas: AccountInfo[]): FlowTemplate | undefined {
  if (template.id !== ID_HOMURA) return undefined;
  const baseFlows = flowsOf(template);
  const objetivos = baseFlows.filter(flow => FLOWS_HOMURA.has(flow.id));
  const anclas = objetivos.map(flow => ({ flow, step: anchor(flow) })).filter((item): item is { flow: typeof objetivos[number]; step: NotifyStep } => !!item.step);
  if (!anclas.length) return undefined;

  const next = structuredClone(template);
  const vars = next.vars ?? (next.vars = {});
  const instagram=cuentas.find(a=>a.id===vars.IG_CUENTA?.default&&["meta","instagram"].includes(a.service))
    ??cuentas.find(a=>a.service==="instagram"&&a.ready)??cuentas.find(a=>a.service==="meta"&&a.ready)
    ??cuentas.find(a=>a.service==="instagram")??cuentas.find(a=>a.service==="meta");
  const additions: Record<string, TemplateVar> = {
    IG_CUENTA: variableCuenta("Instagram", instagram?.service??"instagram", cuentas),
    THREADS_CUENTA: variableCuenta("Threads", "threads", cuentas),
    TIKTOK_CUENTA: variableCuenta("TikTok", "tiktok", cuentas),
    YT_CUENTA: variableCuenta("YouTube", "youtube", cuentas),
    VIDEO_URL_PUBLICA: { description: "URL HTTPS pública del MP4, descargable por Instagram y Threads.", default: "", tipo: "url", etiqueta: "URL pública del video", grupo: "Publicación" },
    PERFIL_HOMURA: { description: "Perfil local de navegador de TuCanal para publicaciones manuales.", default: "TuCanal", tipo: "texto", etiqueta: "Perfil TuCanal", grupo: "Publicación" },
    TIKTOK_PRIVACIDAD: { description: "Elige un valor vigente de `privacy_level_options` devuelto por TikTok Creator Info. No se selecciona ninguno automáticamente.", default: "", tipo: "texto", etiqueta: "Privacidad TikTok", grupo: "Publicación" },
  };
  let changed = false;
  for (const [key, definition] of Object.entries(additions)) {
    if (!Object.prototype.hasOwnProperty.call(vars, key)) {
      vars[key] = definition;
      changed = true;
    }
  }

  // Las cuentas antiguas usaban texto libre: mejorar el control sin borrar elecciones.
  for(const key of ["IG_CUENTA","THREADS_CUENTA","TIKTOK_CUENTA","YT_CUENTA"]){
    const actual=vars[key],choice=additions[key];
    if(actual&&(actual.tipo!=="cuenta"||actual.servicio!==choice.servicio||!actual.default&&!!choice.default)){
      vars[key]={...actual,tipo:"cuenta",servicio:choice.servicio,...(actual.default?{}:{default:choice.default})};changed=true;
    }
  }

  const selectedIds = new Map(anclas.map(item => [item.flow.id, item.step.id]));
  const flows = flowsOf(next).map(flow => {
    const selectedId = selectedIds.get(flow.id);
    if (!selectedId) return flow;
    const step = flow.steps.find(item => item.id === selectedId && item.kind === "notify") as NotifyStep;
    const redes = { ...(step.redesVideo ?? {}) } as RedesVideo;
    let flowChanged = false;
    const put = (key: RedKey, value: RedesVideo[RedKey]) => { flowChanged = definirSiFalta(redes, key, value) || flowChanged; };
    const texto = step.message || "{{steps.elegida.titulo}}\n\n{{steps.elegida.url}}\n#TuCanal";
    put("instagram", textoDesde(flow, "texto-ig") ?? texto);
    put("tiktok", textoDesde(flow, "texto-tt") ?? texto);
    put("threads", "{{steps.elegida.titulo}}\n\n{{steps.elegida.url}}\n#TuCanal");
    put("youtube", texto);
    put("cuentaInstagram", "{{vars.IG_CUENTA?}}");
    put("cuentaThreads", "{{vars.THREADS_CUENTA?}}");
    put("cuentaTiktok", "{{vars.TIKTOK_CUENTA?}}");
    put("cuentaYoutube", "{{vars.YT_CUENTA?}}");
    put("videoUrl", "{{vars.VIDEO_URL_PUBLICA?}}");
    put("perfil", "{{vars.PERFIL_HOMURA?}}");
    put("privacidadYoutube", "public");
    put("paraNinos", false);
    put("privacidadTiktok", "{{vars.TIKTOK_PRIVACIDAD?}}");
    put("comentariosTiktok", false);
    put("duetosTiktok", false);
    put("stitchTiktok", false);
    if (!flowChanged) return flow;
    changed = true;
    return { ...flow, steps: flow.steps.map(item => item.id === step.id ? { ...item, redesVideo: redes } : item) };
  });

  if (!changed) return undefined;
  next.version = template.version + 1;
  next.steps = flows[0]?.steps ?? [];
  if (template.flows) next.flows = flows;
  return next;
}

/** Sustituye la salida multired por ramas nativas, conservando sus referencias, su punto de entrada y su continuación. */
export function distribuirHomura(t: FlowTemplate): FlowTemplate | undefined {
  if (t.id !== ID_HOMURA) return;
  let changed = false;
  const flows = flowsOf(t).map(flow => {
    if (!["principal", "publicar-ahora-homura", "probar-produccion-homura"].includes(flow.id)) return flow;
    const steps = flow.steps.flatMap((s, i): Step[] => {
      if (s.kind !== "notify" || !s.redesVideo || !s.video) return [s];
      const r = s.redesVideo, luego = s.next === undefined ? flow.steps[i+1]?.id : s.next;
      if (!luego) return [s];
      const { redesVideo, saveAs, ...base } = s;
      const cards: Step[] = [];
      const ramas: {desde: string; label: string}[] = [];
      const add = (red: RedVideo, card: NotifyStep | ConnStep) => {
        const id = s.id + "-" + red;
        cards.push({...card, id, title: "Publicar en " + NOMBRES_REDES_VIDEO[red], next: luego});
        ramas.push({desde:id, label:NOMBRES_REDES_VIDEO[red]});
      };
      add("linkedin", {...base, account: s.account || "{{vars.LI_CUENTA}}"});
      const conn = { kind:"conn" as const, id:"", title:"", video:s.video, titulo:s.videoTitle, revisionObligatoria:s.revisionObligatoria };
      const meta = t.vars?.IG_CUENTA?.servicio === "meta";
      add("instagram", {...conn, op:meta?"instagram.publicar":"instagram.publicar_directo", account:r.cuentaInstagram, pagina:r.paginaInstagram, texto:r.instagram, videoUrl:r.videoUrl, tipo:"reel"});
      add("tiktok", {...conn, op:"tiktok.publicar", account:r.cuentaTiktok, texto:r.tiktok, privacidad:r.privacidadTiktok, comments_enabled:r.comentariosTiktok, duet_enabled:r.duetosTiktok, stitch_enabled:r.stitchTiktok, generadoIA:true});
      if (r.threads !== undefined) add("threads", {...conn, op:"threads.publicar", account:r.cuentaThreads, texto:r.threads, videoUrl:r.videoUrl});
      if (r.facebook !== undefined) add("facebook", {...conn, op:"facebook.reel", account:r.cuentaFacebook, pagina:r.paginaFacebook, texto:r.facebook, generadoIA:true});
      if (r.youtube !== undefined) add("youtube", {...conn, op:"youtube.publicar", account:r.cuentaYoutube, texto:r.youtube, privacidad:r.privacidadYoutube ?? "public", paraNinos:r.paraNinos ?? false});
      if (cards.some(c => flow.steps.some(x => x.id === c.id))) throw new Error("Un identificador de publicación ya se usa en " + flow.id);
      changed = true;
      return [{id:s.id, kind:"logic", op:"paralelo", title:"Publicar en redes", ramas, luego, max:cards.length, alFallar:"seguir", ...(saveAs?{saveAs}:{})}, ...cards];
    });
    return {...flow, steps};
  });
  if (!changed) return;
  const vars = {...t.vars};
  vars.LI_CUENTA ??= {tipo:"cuenta", servicio:"linkedin", default:LINKEDIN_CANAL, etiqueta:"Cuenta LinkedIn", grupo:"Publicación", description:"Perfil de LinkedIn que usa este bot."};
  return {...t, version:t.version+1, vars, steps:flows[0].steps, ...(t.flows?{flows}:{})};
}
