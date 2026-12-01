/**
 * Resumen honesto de «Aceptar y publicar en todos los canales»: por canal, qué salió de verdad.
 * Pura (sin vscode): el panel junta un resultado por canal y aquí se decide el mensaje. «Enviado» solo si TODOS los canales salieron.
 */
import { estadoDeRed, NOMBRES_REDES_VIDEO, type Publicacion, type RedVideo } from "./publicaciones";

/** «en-cupo»: una pieza de la cola de cupos quedó aprobada y sale en su cupo (no ahora): la cadencia se respeta. */
export type EstadoCanalTodos = "publicado" | "en-cupo" | "fallido" | "omitido";
export interface ResultadoCanalTodos { red: RedVideo; estado: EstadoCanalTodos; motivo?: string }

const sinPunto = (t: string) => t.trim().replace(/[.\s]+$/, "");
const nombre = (r: ResultadoCanalTodos) => NOMBRES_REDES_VIDEO[r.red] ?? r.red;
const con = (r: ResultadoCanalTodos) => `${nombre(r)}${r.motivo ? ` (${sinPunto(r.motivo)})` : ""}`;

/** Mensaje y nivel del aviso. Con algo que no salió el aviso es «warn» y nombra cada canal con su motivo. */
export function resumenPublicarTodos(resultados: readonly ResultadoCanalTodos[]): { mensaje: string; nivel: "warn" | undefined; todosSalieron: boolean } {
  const de = (e: EstadoCanalTodos) => resultados.filter(r => r.estado === e);
  const hechos = de("publicado"), fallos = de("fallido"), omitidos = de("omitido"), cupo = de("en-cupo");
  const enCupo = cupo.length ? `Aprobado para su cupo: ${cupo.map(con).join(" · ")}.` : "";
  if (!resultados.length) return { mensaje: "No se envió nada: no había canales para publicar.", nivel: "warn", todosSalieron: false };
  if (!fallos.length && !omitidos.length) return { mensaje: [hechos.length ? `Enviado a ${hechos.map(nombre).join(", ")}.` : "", enCupo].filter(Boolean).join(" "), nivel: undefined, todosSalieron: !cupo.length };
  const partes = [
    hechos.length ? `Publicado en ${hechos.map(nombre).join(", ")}.` : cupo.length ? "" : "No se publicó en ningún canal.",
    enCupo,
    fallos.length ? `Falló: ${fallos.map(con).join(" · ")}.` : "",
    omitidos.length ? `Omitido: ${omitidos.map(con).join(" · ")}.` : "",
  ];
  return { mensaje: partes.filter(Boolean).join(" "), nivel: "warn", todosSalieron: false };
}

/**
 * Lo que de verdad pasó en una red tras aprobar su revisión (el bot se retoma y publica por su cuenta): se lee el registro de la pieza, no se supone.
 * `registros` = los de la misma pieza (mismo bot y mismo video). Publicada = salió; envío incierto o sin conexión = falló; cualquier otra cosa = no salió (omitido).
 */
export function resultadoTrasAprobar(registros: readonly Publicacion[], red: RedVideo): ResultadoCanalTodos {
  const e = estadoDeRed(registros, red);
  if (e.estado === "publicada") return { red, estado: "publicado" };
  const motivo = e.motivo ?? e.etiqueta;
  if (e.estado === "revisar" || e.estado === "sin-conexion") return { red, estado: "fallido", motivo };
  return { red, estado: "omitido", motivo: motivo || "no salió" };
}
