/** Solo transforma operaciones conocidas: el resultado remoto nunca elige una cuenta ni ejecuta herramientas. */
export function cargaParaContinuar(carga: Record<string, unknown>, anterior?: unknown): Record<string, unknown> {
  if (!anterior || typeof anterior !== "object") return carga;
  const r = anterior as Record<string, unknown>, id = String(r.id ?? "").trim();
  if (!id || !/^[A-Za-z0-9_.:-]{5,240}$/.test(id)) return carga;
  const op = String(carga.op ?? "");
  if (op === "youtube.publicar" || op === "youtube.publicar_existente") return { ...carga, op: "youtube.publicar_existente", video: id };
  if (op === "threads.publicar" || op === "instagram.publicar_directo") return { ...carga, publicacion: id };
  if (op === "tiktok.publicar") return { ...carga, op: "tiktok.estado", publicacion: id };
  return carga;
}

export function publicacionIncompleta(resultado: unknown): { motivo: string } | undefined {
  if (!resultado || typeof resultado !== "object") return;
  const r = resultado as Record<string, unknown>;
  if (r.publicado !== false && r.estado !== "parcial") return;
  return { motivo: typeof r.motivo === "string" && r.motivo ? r.motivo : typeof r.nota === "string" && r.nota ? r.nota : "El archivo está subido, pero todavía no se confirmó su publicación. Continúa esta revisión para comprobar el mismo video sin volver a subirlo." };
}
