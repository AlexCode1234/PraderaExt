import { flowsOf, withFlows, type Connection, type FlowTemplate } from "./types";
import { resolverIdVoz } from "./voces";
import { ELEVEN_MUSICA_MODELO } from "./runner/eleven";
import { revisionAntesDePublicar } from "./publicaciones";

export const TONO_TECNICO = "técnico y explicativo, claro y preciso en español: qué cambia, cómo funciona, ejemplo concreto y límites; distingue promesas y mediciones; la fuente solo en el texto del post";

/** Cambia solo el perfil multimedia de una copia; conserva los pasos y ajustes ajenos. No ejecuta ni llama proveedores. */
export function idPerfilMultimedia(plantilla: string, bot: string): string {
  return plantilla.replace(/--perfil-[\w-]+$/, "") + "--perfil-" + bot.replace(/[^\w-]/g, "_");
}

export function perfilMultimedia(t: FlowTemplate, valores: Record<string, string | null | undefined>, conexiones: readonly Connection[], destino: { botId: string; botName?: string; version: number }) {
  if (!t.vars?.VOZ || !t.vars.ELEVEN) throw new Error("Esta plantilla no tiene entradas de voz y música ElevenLabs.");
  const valor = (k: string) => String(valores[k] || t.vars?.[k]?.default || "").trim();
  const conexion = conexiones.find(c => c.id === valor("VOZ"));
  if (!conexion || conexion.kind !== "elevenlabs") throw new Error("Elige tu conexión ElevenLabs en «Voz de la narración» y una voz guardada.");
  const voz = resolverIdVoz(conexion, valor("VOZ_ID"));
  const musica = conexiones.find(c => c.id === (valor("ELEVEN") || conexion.id));
  if (!musica || musica.kind !== "elevenlabs") throw new Error("Elige una conexión ElevenLabs para la música.");
  const refs = valor("VOCES") || (conexion.savedVoices ?? []).map(v => v.id).join(",") || voz;
  const voces = refs.split(",").map(v => v.trim()).filter(Boolean).map(v => resolverIdVoz(conexion, v));
  const vars = { VOZ: conexion.id, VOZ_ID: voz, VOCES: [...new Set(voces)].join(","), ELEVEN: musica.id, TONO: TONO_TECNICO, ENFOQUE: "tecnico" };
  const template = structuredClone(t);
  template.id = idPerfilMultimedia(t.id, destino.botId);
  template.version = destino.version;
  if (template.id !== t.id) template.name = `${t.name} · Perfil de ${destino.botName || "bot"}`;
  for (const [k, v] of Object.entries(vars)) if (template.vars?.[k]) template.vars[k] = { ...template.vars[k], default: v };
  template.vars!.ENFOQUE = { ...template.vars?.ENFOQUE, default: "tecnico", tipo: "opcion", etiqueta: "Enfoque del contenido", grupo: "Fuentes", opciones: [{ valor: "tecnico", etiqueta: "Técnico y explicativo" }, { valor: "creativo", etiqueta: "Rotación creativa" }] };
  if (template.vars?.VOCES) template.vars.VOCES = { ...template.vars.VOCES, tipo: "voces", de: "VOZ", grupo: "Voz y música" };
  for (const flow of flowsOf(template)) for (const s of flow.steps) {
    if (s.kind === "logic" && s.op === "approve" && revisionAntesDePublicar(flow.steps, s.id, t.id)) s.revisionPublicacion = true;
    if (s.kind === "logic" && s.op === "plan-dia" && s.modo !== "legible") s.enfoque = "{{vars.ENFOQUE}}";
    if (s.kind === "eleven" && s.op === "musica") {
      s.model = ELEVEN_MUSICA_MODELO;
      // El error debe conservar la elección explícita de proveedor, incluso con continuar global.
      s.onError = "stop"; delete s.onErrorTo;
    }
  }
  return { template: withFlows(template, flowsOf(template)), vars };
}
