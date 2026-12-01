import { createHash } from "node:crypto";
import { CAMPOS_FALLA, enrutar, type CampoFalla, type Falla } from "./veredicto";

/**
 * «Enviar ajustes del juez»: lo que dejó el juez NO vuelve a él como si fuera una nota de persona. Entra a la próxima corrida como FALLAS
 * (escena, campo, qué, cómo corregir) que el juez del montaje verifica y que se enrutan al director o animador responsable (`enrutar`).
 * Formato de entrada (el mismo de la ficha): «Escena 3 (visual): …», «General (voz): …» o «Escena 3: …»; sin ese formato, una falla general.
 */
const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const campoDe = (s?: string): CampoFalla => (CAMPOS_FALLA as readonly string[]).includes(sinTildes(s ?? "")) ? sinTildes(s ?? "") as CampoFalla : "visual";
const idDe = (t: string) => "ajuste-" + createHash("sha256").update(t).digest("hex").slice(0, 10);

export function fallasDeAjustes(textos: readonly string[]): Falla[] {
  const out: Falla[] = [];
  for (const texto of textos) {
    const partes = texto.trim().split(/\s+(?=(?:Escena \d+|General)(?: \(|:))/).map(x => x.trim()).filter(Boolean);
    for (const parte of partes.length ? partes : [texto.trim()]) {
      if (!parte) continue;
      const m = /^(?:Escena (\d+)|General)(?: \(([^)]*)\))?:\s*([\s\S]*)$/.exec(parte);
      const escena = m?.[1] ? Number(m[1]) : undefined, que = (m ? m[3] : parte).trim().slice(0, 400);
      if (!que) continue;
      const donde = { ...(escena !== undefined ? { escena } : {}), campo: campoDe(m?.[2]) };
      const f: Falla = { id: idDe(parte), donde, que, como_corregir: `Corrige lo que señaló el juez: ${que}`.slice(0, 400), responsable: enrutar({ donde }) };
      if (!out.some(x => x.id === f.id)) out.push(f);
    }
  }
  return out;
}
