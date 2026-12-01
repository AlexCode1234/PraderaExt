import type { Step } from "../src/types";

export function opcionesArchivoAudio(steps: Step[], antesDe: number): Array<{ referencia:string; nombre:string }> {
  return steps.slice(0,antesDe).filter(s => s.kind === "eleven" && ["sfx","musica","partitura"].includes(s.op)
    || s.kind === "sound" && s.op === "descargar").map(s => ({
    referencia:`{{steps.${(s as Step & {saveAs?:string}).saveAs || s.id}.archivo}}`,
    nombre:`${s.title || s.id} · ${s.kind === "eleven" ? "ElevenLabs" : "Openverse"}`,
  }));
}
