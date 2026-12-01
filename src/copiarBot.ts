import { cadenciaDeCopia } from "./cadencia";
import type { Bot } from "./types";
import { NOMBRES_REDES_VIDEO, type RedVideo, type DestinosBot } from "./publicaciones";
import { cuentasDeMarcaEnRed, type GrupoCuentas } from "./gruposCuentas";

/** Una red que la copia deja apagada porque la marca destino no tiene cuenta para ella. */
export interface RedApagada { red: RedVideo; nombre: string; motivo: string }
export interface CopiaBot {
  bot: Bot;
  apagadas: RedApagada[];
  /** Variables de la copia que guardaban una cuenta de la marca origen: quedan vacías y hay que configurarlas para la marca nueva. */
  porConfigurar: string[];
}

/**
 * Copia un bot a otra marca (HU-4): conserva flujo (plantilla), configuración, vistas propias y destinos; el bot nuevo trae id nuevo,
 * nombre «<nombre> · <marca>» y grupoCuentas = marca destino. NO arrastra objetivo, histórico de objetivos ni decisión pendiente
 * (corridas, gasto, publicaciones y puntos de control viven fuera del Bot y nunca se copian). Copia profunda: no comparte nada con el original.
 * La copia nace DORMIDA (`asleep`, sin horario) y con publicación en revisión: nada sale solo hacia los canales del cliente nuevo hasta que la persona la active.
 * Las variables que guardaban una cuenta de la marca origen se vacían y se devuelven en `porConfigurar`.
 * `redes` = las redes que usa el flujo (por defecto todas): las que la marca destino no tiene conectadas quedan apagadas y se devuelven con su motivo.
 */
export function copiarBotAMarca(bot: Bot, marcaDestino: string, grupos: readonly GrupoCuentas[], idNuevo: string, redes?: readonly RedVideo[]): CopiaBot {
  const marca = grupos.find(g => g.id === marcaDestino);
  if (!marca) throw new Error("La marca destino ya no existe.");
  if (marca.id === bot.grupoCuentas) throw new Error("El bot ya está en la marca «" + marca.nombre + "». Elige otra.");
  if (!idNuevo || idNuevo === bot.id) throw new Error("La copia necesita un id nuevo.");
  const { goal: _g, goalHistory: _h, decisionCumplido: _d, ...resto } = structuredClone(bot);
  const cuentasOrigen = new Set(Object.values(grupos.find(g => g.id === bot.grupoCuentas)?.cuentas ?? {}));
  const porConfigurar: string[] = [];
  for (const [nombre, valor] of Object.entries(resto.vars ?? {})) if (valor && cuentasOrigen.has(valor)) { resto.vars[nombre] = ""; porConfigurar.push(nombre); }
  const destinos: DestinosBot = { ...(resto.destinos ?? {}) };
  const apagadas: RedApagada[] = [];
  for (const red of redes ?? (Object.keys(NOMBRES_REDES_VIDEO) as RedVideo[])) {
    // misma regla que el envío: Instagram sale por su cuenta o por la cuenta Meta; Facebook, por Meta (cuentasDeMarcaEnRed)
    if (cuentasDeMarcaEnRed(marca, red).length) continue;
    const nombre = NOMBRES_REDES_VIDEO[red];
    if (destinos[red] !== false) apagadas.push({ red, nombre, motivo: "La marca «" + marca.nombre + "» no tiene cuenta de " + nombre + "." });
    destinos[red] = false;
  }
  const copia: Bot = { ...resto, id: idNuevo, name: bot.name + " · " + marca.nombre, grupoCuentas: marca.id, asleep: true, publicacion: "revision" };
  delete copia.schedule;
  // la cadencia NO se hereda (etiqueta de cuenta compartida, turnos, enlace de destino): la copia nace sin cupos
  if (copia.cadencia) copia.cadencia = cadenciaDeCopia();
  if (Object.keys(destinos).length) copia.destinos = destinos; else delete copia.destinos;
  if (copia.position) copia.position = [copia.position[0] + 0.8, copia.position[1] + 0.8];
  return { bot: copia, apagadas, porConfigurar };
}
