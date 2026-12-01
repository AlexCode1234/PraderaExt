/** Plan musical que comparten el editor, el validador y la petición a Eleven Music v2. */
export interface SeccionMusical {
  text: string;
  duration_ms: number;
  positive_styles: string[];
  negative_styles?: string[];
  context_adherence?: "low" | "medium" | "high";
}

export function leerPartitura(valor: unknown): { chunks: SeccionMusical[] } {
  let plan = valor;
  if (typeof plan === "string") {
    try { plan = JSON.parse(plan); }
    catch { throw new Error("El plan musical debe ser JSON válido."); }
  }
  const chunks = (plan as {chunks?: unknown} | null)?.chunks;
  if (!Array.isArray(chunks) || !chunks.length) throw new Error("Agrega una sección a chunks en el plan musical.");
  let duracion = 0;
  const estilos = (x: unknown): x is string[] => Array.isArray(x) && x.length <= 50 && x.every(t => typeof t === "string" && t.trim());
  const secciones = chunks.map((c, i): SeccionMusical => {
    const donde = `Sección musical ${i + 1}`;
    if (typeof c?.text !== "string" || !c.text.trim()) throw new Error(`${donde}: indica el nombre o la letra en text.`);
    if (!Number.isInteger(c.duration_ms) || c.duration_ms < 3000 || c.duration_ms > 120000)
      throw new Error(`${donde}: duration_ms debe estar entre 3000 y 120000 milisegundos.`);
    if (!estilos(c.positive_styles) || (c.negative_styles !== undefined && !estilos(c.negative_styles)))
      throw new Error(`${donde}: los estilos deben ser listas de textos, hasta 50 por lista.`);
    if (c.context_adherence !== undefined && !["low","medium","high"].includes(c.context_adherence))
      throw new Error(`${donde}: context_adherence debe ser low, medium o high.`);
    duracion += c.duration_ms;
    return { text: c.text, duration_ms: c.duration_ms, positive_styles: c.positive_styles,
      ...(c.negative_styles !== undefined && {negative_styles: c.negative_styles}),
      ...(c.context_adherence !== undefined && {context_adherence: c.context_adherence}) };
  });
  if (duracion > 600000) throw new Error("El plan musical supera los diez minutos.");
  return { chunks: secciones };
}
