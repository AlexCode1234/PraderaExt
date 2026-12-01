import type { FlowTemplate, Step } from "./types";

/** Documentación inicial para proponer problemas nuevos cuando el feed no aporta un tema. */
const talleres = [
  ["Un correo de confirmación con Amazon SES y .NET", "https://docs.aws.amazon.com/ses/latest/dg/send-an-email-from-console.html", "Crea un caso en VS Code. Explica SES, identidad verificada, región, sandbox y AWSSDK.SimpleEmailV2. Distingue una prueba local con un cliente simulado del envío opcional al simulador de SES."],
  ["Menos llamadas a Claude Code con un script de validación", "https://code.claude.com/docs/en/hooks-guide", "Idea un chequeo frecuente con una entrada fija y código de salida reproducible. Compara cuándo el script resuelve el problema y cuándo conviene consultar al agente. Cuenta llamadas y separa cuotas o tokens sin medir."],
  ["Cuándo pedirle a Codex que explique un fallo de CI", "https://developers.openai.com/codex/noninteractive/", "Diseña un script local que valide una fixture. Ante éxito termina. Ante fallo prepara un diagnóstico mínimo para codex exec. Muestra ambas ramas sin afirmar ahorro medido."],
  ["Validaciones repetibles desde un hook de Kiro", "https://kiro.dev/docs/hooks/", "Inventa un cambio en frontend o backend y un comando local idempotente para verificarlo. Explica el disparador y cómo evitar ejecutar dos veces la misma tarea."],
  ["Probar un contrato JSON entre backend y frontend", "https://nodejs.org/api/test.html", "Genera dos fixtures con una diferencia sutil. Usa node:test para mostrar qué cambio rompe el contrato y cómo lo detectarías antes del despliegue."],
].map(([titulo, url, resumen]) => ({ titulo, url, resumen, fuente: new URL(url).hostname, origen: "taller propio" }));

export function actualizarTallerBruno(actual: FlowTemplate): FlowTemplate | undefined {
  if (actual.id !== "bruno-taller" || actual.version !== 1 || !actual.flows?.some(f => f.id === "principal")) return;
  const t = structuredClone(actual);
  for (const f of t.flows!) {
    const elegir = f.steps.find(s => s.id === "e1");
    if (elegir?.kind !== "ai") continue;
    elegir.prompt = "Elige una lección práctica nueva de cloud, backend, frontend, skills o MCP. Lista de candidatos: {{steps.lista}}. Historial: {{steps.historial}}. Devuelve solo un objeto JSON mínimo con url copiada exactamente de una fila. Si no hay candidato pertinente devuelve {}.";
    elegir.onError = "goto"; elegir.onErrorTo = "taller-propio";
    for (const s of f.steps) {
      if (s.id === "n4" && s.kind === "web") s.alVerificar = "omitir";
      if (s.id === "url-valida" && s.kind === "logic") s.else = "taller-propio";
      if (s.id === "e2" && s.kind === "logic") s.else = "taller-propio";
      if (s.id === "n5") s.next = "hay-fuentes";
      if (s.id === "n9" && s.kind === "logic") { s.keep = ["titulo","url","fecha","fuente"]; s.next = "hay-candidatas"; }
      if (s.id === "url-origen" && s.kind === "logic") s.rows = "{{steps.sinTitulosCubiertos}}";
      if (s.id === "e3" && s.kind === "var") s.value = { ...s.value as object, tema: "{{steps.elegida.titulo}}", origen: "{{steps.elegida.origen?}}" };
      if (s.id === "x4" && s.kind === "ai") s.prompt += " Si el origen es taller propio, diseña un ejercicio original distinto de estos episodios: {{steps.historial}}. Elige una entrada, un requisito y un fallo concretos. Identifícalo como taller, cita documentación oficial y explica el resultado esperado y el observado por separado. No lo presentes como un lanzamiento del proveedor.";
      if (s.id === "t1" && s.kind === "ai") s.prompt += " Si la guía es propia, preséntala como taller de TuCanal y publica el caso que diseñaste. La documentación es fuente de consulta.";
    }
    const decisiones: Step[] = [
      {id:"hay-fuentes", kind:"logic", op:"if", title:"¿Llegaron artículos?", expr:"{{steps.todas.length?}} > 0", then:"n6", else:"taller-propio"},
      {id:"hay-candidatas", kind:"logic", op:"if", title:"¿Quedan temas nuevos?", expr:"{{steps.lista.length?}} > 0", then:"e1", else:"taller-propio"},
      {id:"taller-propio", kind:"logic", op:"pick", title:"Rotar la base documental del taller", rows:JSON.stringify(talleres), with:"{{steps.historial}}", how:"leastRecent", field:"url", saveAs:"baseTaller", next:"idear-taller"},
      {id:"idear-taller", kind:"ai", title:"Inventar un ejercicio original", memory:{name:"bruno-ideas-taller",mode:"new"}, prompt:"Inventa un problema de programación pequeño y concreto basado en {{steps.baseTaller}}. Busca un ángulo diferente de los ya tratados en {{steps.historial}}. Pon a prueba una entrada repetible, explica un fallo y cómo verificar el resultado. Claude Code, Codex o Kiro pueden ayudar a construir el ejemplo si resultan pertinentes. Devuelve solo JSON con titulo (máximo 85 caracteres) y ejercicio (máximo 400).", saveAs:"propuesta", next:"hay-propuesta", onError:"goto", onErrorTo:"usar-base"},
      {id:"hay-propuesta", kind:"logic", op:"if", title:"¿Hay un ejercicio con título?", expr:"{{steps.propuesta.titulo?}}", then:"usar-propuesta", else:"usar-base"},
      {id:"usar-propuesta", kind:"logic", op:"set", title:"Vincular el ejercicio a su fuente oficial", value:{titulo:"{{steps.propuesta.titulo}}", resumen:"{{steps.baseTaller.resumen}} Ejercicio: {{steps.propuesta.ejercicio?}}", url:"{{steps.baseTaller.url}}", fuente:"{{steps.baseTaller.fuente}}", origen:"taller propio"}, saveAs:"elegida", next:"e3"},
      {id:"usar-base", kind:"logic", op:"set", title:"Usar el ejercicio base documentado", value:"{{steps.baseTaller}}", saveAs:"elegida", next:"e3"},
    ];
    const fin = f.steps.findIndex(s => s.id === "z1");
    if (fin < 0) throw new Error("La plantilla de Bruno no contiene el cierre de selección.");
    f.steps.splice(fin, 1, ...decisiones);
  }
  t.steps = t.flows!.find(f => f.id === "principal")!.steps;
  t.version++;
  return t;
}
