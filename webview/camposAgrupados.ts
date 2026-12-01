import type { Field } from "../src/catalog";

export function grupoCampo(c: Field): string {
  if (/connection|^engine$|^model$/.test(c.key)) return "Conexiones";
  if (/voice|voz|voces|audio|musica|efectos|volumen|speed|tono/.test(c.key)) return "Voz y sonido";
  if (/image|imagen|camara|camera|scene|escena|color|aspecto|fondo|transicion/.test(c.key)) return "Imagen y movimiento";
  if (c.type === "saveAs" || /path|archivo|carpeta|destino|output/.test(c.key)) return "Archivos y resultados";
  return "Contenido y ajustes";
}

export function camposAgrupados(fields: Field[], render: (field:Field)=>string, abiertos: Record<string,boolean> = {}): string {
  if (fields.length < 8) return fields.map(render).join("");
  const groups = new Map<string,Field[]>();
  for (const field of fields) {
    const group = grupoCampo(field);
    if (!groups.has(group)) groups.set(group,[]);
    groups.get(group)!.push(field);
  }
  return [...groups].map(([name,items],i)=>`<details class="fm-section" data-section="${name}" ${(abiertos[name] ?? (i===0 || items.some(f=>f.required)))?"open":""}><summary>${name}</summary>${items.map(render).join("")}</details>`).join("");
}
