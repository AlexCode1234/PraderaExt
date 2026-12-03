interface CorridaEditorial {
  template?: string;
  ok?: boolean;
  steps: ReadonlyArray<{ id: string; status: string; skipped?: boolean; output?: string }>;
}

export function resultadoPublicacionRun(run: CorridaEditorial) {
  if (run.ok !== true || run.template !== "lunita-ia-explicada") return;

  // Las versiones instaladas de la plantilla ya registran esta salida en
  // el historial, incluso cuando se ejecuta dentro del flujo de lecciones.
  const aviso = run.steps.find(s => s.id === "sin-evidencia" && s.status === "ok" && !s.skipped);
  if (aviso) return {
    etiqueta: "Sin borrador",
    detalle: aviso.output?.trim() || "Lunita no encontró evidencia suficiente para preparar un borrador.",
    stepId: aviso.id,
  };
}
