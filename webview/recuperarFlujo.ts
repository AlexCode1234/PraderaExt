import { esc } from "./inspector";

export function accionesRecuperacion(botId: string, retoma: string | undefined, ocupado: boolean, esperaRevision = false): string {
  if (!retoma || esperaRevision) return "";
  const id = esc(botId);
  const disabled = ocupado ? " disabled" : "";
  return `<div class="recuperar-flujo" role="group" aria-label="Recuperar la última ejecución">
    <button class="btn" id="pRetomar" data-op="run:resume:${id}"${disabled}>Retomar desde donde falló</button>
    <button class="btn" id="pReparar" data-op="run:repair:${id}"${disabled} title="Usa el modelo del bot para corregir la instrucción de una tarjeta, guardar una copia propia y retomar">Reparar con IA y retomar</button>
  </div>`;
}
