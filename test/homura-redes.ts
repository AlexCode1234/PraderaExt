import { strict as a } from "node:assert";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import type { FlowTemplate, NotifyStep } from "../src/types";
import type { AccountInfo } from "../src/services";
import { prepararRedesHomura } from "../src/homuraRedes";

const factory = JSON.parse(readFileSync("templates/video-diario-tecnologia.flow.json", "utf8")) as FlowTemplate;
const account = (id: string, service: AccountInfo["service"], ready: boolean): AccountInfo => ({ id, name: id, service, ready, fields: {}, secretsSet: {} });
const readyAccounts = [
  account("ig-old", "instagram", false), account("ig-ready", "instagram", true),
  account("threads-ready", "threads", true), account("tt-ready", "tiktok", true), account("yt-ready", "youtube", true),
];
const step = (template: FlowTemplate, flowId: string, stepId: string) => template.flows?.find(flow => flow.id === flowId)?.steps.find(item => item.id === stepId) as NotifyStep | undefined;

test("solo prepara la plantilla Homura y no toca la entrada", () => {
  const before = structuredClone(factory);
  a.equal(prepararRedesHomura({ ...factory, id: "otra-plantilla" }, readyAccounts), undefined);
  const result = prepararRedesHomura(factory, readyAccounts)!;
  a.ok(result);
  a.deepEqual(factory, before);
  a.equal(result.id, "video-diario-tecnologia");
  a.equal(result.version, factory.version + 1);
});

test("agrega destinos al notify de publicación y conserva guion, música, pasos y otros flujos", () => {
  const actual = structuredClone(factory);
  const produccion = {
    id: "probar-produccion-homura", name: "Prueba editorial", steps: [
      { id: "t", kind: "trigger", title: "Entrada" },
      { id: "texto-ig", kind: "fs", op: "write", content: "IG: {{steps.elegida.titulo}}" },
      { id: "texto-tt", kind: "fs", op: "write", content: "TT: {{steps.elegida.titulo}}" },
      { id: "li", kind: "notify", channel: "linkedin", title: "Revisar", message: "Texto: {{steps.elegida.titulo}}", video: "{{steps.video}}", next: "local", saveAs: "publicado" },
      { id: "local", kind: "notify", message: "Siguiente" },
    ],
  } as NonNullable<FlowTemplate["flows"]>[number];
  actual.flows!.push(produccion);
  const untouched = structuredClone(actual.flows!.find(flow => flow.id === "principal")!.steps.filter(item => item.id !== "p2"));
  const testFlowUntouched = structuredClone(produccion.steps.filter(item => item.id !== "li"));
  const result = prepararRedesHomura(actual, readyAccounts)!;
  const principal = step(result, "principal", "p2")!;
  const li = step(result, "probar-produccion-homura", "li")!;
  a.equal(principal.channel, "linkedin"); a.equal(principal.next, "u1");
  a.deepEqual(result.flows!.find(flow => flow.id === "principal")!.steps.filter(item => item.id !== "p2"), untouched);
  a.deepEqual(result.flows!.find(flow => flow.id === "probar-produccion-homura")!.steps.filter(item => item.id !== "li"), testFlowUntouched);
  a.deepEqual(result.steps, result.flows!.find(flow => flow.id === "principal")!.steps);
  a.equal(li.redesVideo?.instagram, "IG: {{steps.elegida.titulo}}");
  a.equal(li.redesVideo?.tiktok, "TT: {{steps.elegida.titulo}}");
  a.equal(li.redesVideo?.youtube, "Texto: {{steps.elegida.titulo}}");
  a.equal(li.redesVideo?.threads, "{{steps.elegida.titulo}}\n\n{{steps.elegida.url}}\n#TuCanal");
});

test("añade entradas cuenta tipadas con cuenta lista preferida y URL/perfil sin datos de secretos", () => {
  const result = prepararRedesHomura(factory, readyAccounts)!;
  a.deepEqual(Object.fromEntries(["IG_CUENTA", "THREADS_CUENTA", "TIKTOK_CUENTA", "YT_CUENTA"].map(key => [key, result.vars?.[key]?.default])), {
    IG_CUENTA: "", THREADS_CUENTA: "threads-ready", TIKTOK_CUENTA: "tt-ready", YT_CUENTA: "yt-ready",
  });
  for (const [key, service] of [["IG_CUENTA", "instagram"], ["THREADS_CUENTA", "threads"], ["TIKTOK_CUENTA", "tiktok"], ["YT_CUENTA", "youtube"]]) {
    a.equal(result.vars?.[key]?.tipo, "cuenta"); a.equal(result.vars?.[key]?.servicio, service);
  }
  a.equal(result.vars?.VIDEO_URL_PUBLICA?.tipo, "url");
  a.equal(result.vars?.VIDEO_URL_PUBLICA?.default, "");
  a.equal(result.vars?.PERFIL_HOMURA?.default, "TuCanal");
  a.equal(result.vars?.TIKTOK_PRIVACIDAD?.default, "");
  a.equal(result.vars?.TIKTOK_PRIVACIDAD?.description?.includes("Creator Info"), true);
  a.equal(JSON.stringify(result.vars).includes("secretsSet"), false);
});

test("YouTube queda público y TikTok conserva privacidad por elección, con interacciones iniciales desactivadas", () => {
  const result = prepararRedesHomura(factory, readyAccounts)!;
  const redes = step(result, "principal", "p2")!.redesVideo!;
  a.equal(redes.privacidadYoutube, "public");
  a.equal(redes.paraNinos, false);
  a.equal(redes.privacidadTiktok, "{{vars.TIKTOK_PRIVACIDAD?}}");
  a.equal(redes.comentariosTiktok, false);
  a.equal(redes.duetosTiktok, false);
  a.equal(redes.stitchTiktok, false);
});

test("respeta definiciones personalizadas y ajustes existentes; mejora selector legado de YouTube preservando contenido", () => {
  const actual = structuredClone(factory);
  actual.vars!.YT_CUENTA = { description: "Cuenta elegida por la persona", default: "youtube-propio", tipo: "texto", grupo: "Mi grupo" };
  actual.vars!.IG_CUENTA = { description: "Mi Instagram", default: "ig-propio", tipo: "texto", grupo: "Mi grupo" };
  actual.vars!.OTRA_ENTRADA = { description: "No tocar", default: "valor" };
  const p2 = actual.flows!.find(flow => flow.id === "principal")!.steps.find(item => item.id === "p2") as NotifyStep;
  p2.redesVideo = { instagram: "texto IG propio", tiktok: "texto TT propio", youtube: "texto YouTube propio", threads: "texto Threads propio", privacidadYoutube: "private", paraNinos: true, privacidadTiktok: "SELF_ONLY", comentariosTiktok: true };
  const result = prepararRedesHomura(actual, readyAccounts)!;
  a.equal(result.vars?.YT_CUENTA?.tipo, "cuenta");
  a.equal(result.vars?.YT_CUENTA?.servicio, "youtube");
  a.equal(result.vars?.YT_CUENTA?.default, "youtube-propio");
  a.equal(result.vars?.YT_CUENTA?.description, "Cuenta elegida por la persona");
  a.equal(result.vars?.IG_CUENTA?.default, "ig-propio");
  a.equal(result.vars?.IG_CUENTA?.description, "Mi Instagram");
  a.equal(result.vars?.IG_CUENTA?.tipo,"cuenta");
  a.deepEqual(result.vars?.OTRA_ENTRADA, actual.vars?.OTRA_ENTRADA);
  const redes = step(result, "principal", "p2")!.redesVideo!;
  a.equal(redes.instagram, "texto IG propio"); a.equal(redes.youtube, "texto YouTube propio");
  a.equal(redes.threads, "texto Threads propio"); a.equal(redes.privacidadYoutube, "private");
  a.equal(redes.paraNinos, true); a.equal(redes.privacidadTiktok, "SELF_ONLY"); a.equal(redes.comentariosTiktok, true);
});

test("es idempotente: sin cambios devuelve undefined y no sube versión", () => {
  const once = prepararRedesHomura(factory, readyAccounts)!;
  a.equal(prepararRedesHomura(once, readyAccounts), undefined);
  a.equal(once.version, factory.version + 1);
});
test("Instagram conserva la cuenta Meta existente al mejorar el selector",()=>{
  const actual=structuredClone(factory);actual.vars!.IG_CUENTA={tipo:"texto",default:"meta-propia"};
  const result=prepararRedesHomura(actual,[{id:"meta-propia",name:"Meta propia",service:"meta",ready:true,fields:{},secretsSet:{}}])!;
  a.equal(result.vars!.IG_CUENTA.tipo,"cuenta");a.equal(result.vars!.IG_CUENTA.servicio,"meta");a.equal(result.vars!.IG_CUENTA.default,"meta-propia");
});

test("sin notify de publicación apto no agrega entradas ni cambia la plantilla", () => {
  const actual = structuredClone(factory);
  actual.flows![0].steps = actual.flows![0].steps.filter(item => item.id !== "p2");
  actual.steps = actual.flows![0].steps;
  const before = structuredClone(actual);
  a.equal(prepararRedesHomura(actual, readyAccounts), undefined);
  a.deepEqual(actual, before);
});
