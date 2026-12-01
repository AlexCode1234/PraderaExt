/** Detecta si hay otra extensión Pradera instalada con otro id (p. ej. dos publicadores distintos): cada una guarda sus datos por separado y las dos se mezclan en pantalla. */
export interface ExtensionMin { id: string; packageJSON?: { name?: string } }

/** Ids de OTRAS extensiones Pradera (mismo `name`, id distinto del propio). Comparación sin distinguir mayúsculas. */
export function otrasPraderas(todas: readonly ExtensionMin[], propio: string): string[] {
  const yo = propio.toLowerCase();
  return todas.filter(e => e.packageJSON?.name === "pradera" && e.id.toLowerCase() !== yo).map(e => e.id);
}

export function textoDobleInstalacion(propio: string, otras: string[]): string {
  return `Hay dos Pradera instaladas (${propio} y ${otras.join(", ")}). Usan datos separados y se mezclan en pantalla: desinstala una y recarga la ventana.`;
}
