/**
 * Capacidades del contrato del agente (0.22.2): los bloques que puede emitir y las tarjetas que conoce. Cada conversación guarda la lista con que se creó;
 * si luego el contrato ganó capacidades, el primer turno siguiente lleva una nota breve («lo que dijiste antes sobre no poder navegar ya no aplica»).
 * También: la lista (editable en un solo lugar) de modelos chicos, para sugerir uno mayor al armar flujos con navegador.
 */
import { MODULE_CATALOG } from "./contract";

/** Bloques de código que el agente puede emitir. */
export const BLOQUES = ["flow", "memory", "pedir", "explorar", "sesion", "mcp", "linkedin"] as const;
/** Cómo se nombra cada capacidad cuando se le avisa al agente (las que no están aquí se nombran por su id). */
export const NOMBRE_CAP: Record<string, string> = {
  "bloque:linkedin":"conectar y comprobar LinkedIn sin publicar (bloque linkedin)",
  "bloque:pedir": "el formulario de datos (bloque ```pedir)", "bloque:explorar": "explorar una página en solo lectura (bloque ```explorar)", "bloque:sesion": "el botón para iniciar sesión en un sitio (bloque ```sesion)",
  "tarjeta:browser": "la tarjeta «browser» (navegador con perfil de sesión)", "tarjeta:sound": "la tarjeta «sound» (sonidos libres)", "tarjeta:listen": "la tarjeta «listen» (escuchar audio)",
};
/** Las capacidades que existían ANTES de la 0.22: lo que se supone de una conversación guardada sin lista. */
export const CAPS_ANTERIORES_022 = ["bloque:pedir", "bloque:explorar", "bloque:sesion", "tarjeta:browser", "tarjeta:sound", "tarjeta:listen"];

/** Lista ordenada de capacidades del contrato de HOY: «bloque:x» y «tarjeta:x» (los tipos de tarjeta salen del catálogo de módulos). */
export function capacidadesActuales(): string[] {
  const tarjetas = new Set<string>();
  for (const m of MODULE_CATALOG.matchAll(/^- ([a-z]+)\s/gm)) tarjetas.add(m[1]);
  return [...BLOQUES.map(b => "bloque:" + b), ...[...tarjetas].sort().map(t => "tarjeta:" + t)];
}
/** Lo que se supone de una conversación sin lista guardada: todo lo de hoy menos lo que llegó en la 0.22. */
export const capacidadesSupuestas = (actuales = capacidadesActuales()) => actuales.filter(c => !CAPS_ANTERIORES_022.includes(c));

/** La nota para el modelo: qué capacidades hay hoy que la conversación no tenía. Vacía si no falta ninguna. */
export function notaCapacidadesNuevas(guardadas: string[] | null | undefined, actuales = capacidadesActuales()): string {
  const base = new Set(guardadas ?? capacidadesSupuestas(actuales));
  const nuevas = actuales.filter(c => !base.has(c));
  if (!nuevas.length) return "";
  const txt = nuevas.map(c => NOMBRE_CAP[c] ?? c.replace(/^(bloque|tarjeta):/, (_m, k) => (k === "bloque" ? "el bloque " : "la tarjeta "))).join("; ");
  return `Desde esta conversación se agregaron: ${txt}. Lo que dijiste antes sobre no poder navegar, explorar páginas o pedir datos ya no aplica: tu contrato de ahora las incluye y puedes usarlas.`;
}

/** Fragmentos de nombre de los modelos chicos. Editable aquí y en ningún otro lado. */
export const MODELOS_CHICOS = ["haiku", "mini", "nano", "flash", "small", "lite"];
export const esModeloChico = (modelo: string | undefined | null, lista: string[] = MODELOS_CHICOS): boolean => { const m = String(modelo ?? "").toLowerCase(); return !!m && lista.some(x => m.includes(x)); };
export const SUGERENCIA_MODELO = "Para armar flujos con navegador conviene un modelo mayor.";
