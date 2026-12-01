import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { Publicacion } from "../publicaciones";

function segmento(s: string) {
  const limpio = s.normalize("NFKC").replace(/[<>:"/\\|?*\x00-\x1f]/g,"_").replace(/[ .]+$/g,"").slice(0,60);
  return !limpio || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(limpio) ? "_" + limpio : limpio;
}
async function hashArchivo(archivo: string) {
  const hash = createHash("sha256");
  for await (const bytes of createReadStream(archivo)) hash.update(bytes);
  return hash.digest("hex");
}
export async function respaldarVideo(raiz: string, p: Publicacion) {
  if (!raiz || p.estado !== "publicada") return;
  if (!path.isAbsolute(raiz)) throw Error("El respaldo de videos requiere una carpeta absoluta.");
  const fecha = new Date(p.publicadaEn ?? p.at);
  const dia = new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Santiago"}).format(fecha);
  const carpeta = path.join(raiz, segmento(p.bot) + "-" + segmento(p.botId), dia);
  for (const [i,m] of p.medios.entries()) {
    if (m.tipo !== "video") continue;
    await fs.mkdir(carpeta,{recursive:true});
    const hash = m.hash || await hashArchivo(m.archivo);
    if (!/^[a-f0-9]{64}$/i.test(hash)) throw Error("Huella de video inválida.");
    const extension = path.extname(m.archivo).toLowerCase();
    const nombre = hash + (/^\.[a-z0-9]{1,5}$/.test(extension) ? extension : ".video");
    const destino = path.join(carpeta,nombre);
    const recibo = path.join(carpeta,segmento(p.id) + "-" + i + ".json");
    const existe = (f:string)=>fs.stat(f).then(st=>st.isFile(),e=>{if(e.code==="ENOENT")return false;throw e;});
    if (await existe(destino) && await existe(recibo)) continue;
    if (!await existe(destino)) {
      const tmp = destino+"."+randomUUID()+".tmp";
      try {
        await fs.copyFile(m.archivo,tmp);
        if (await hashArchivo(tmp) !== hash) throw Error("El respaldo no coincide con el video aprobado.");
        await fs.rename(tmp,destino);
      } finally { await fs.rm(tmp,{force:true}); }
    } else if (await hashArchivo(destino) !== hash) throw Error("El video de respaldo tiene una huella distinta.");
    const datos = {video:nombre,sha256:hash,bot:p.bot,botId:p.botId,red:p.redElegida||p.red,destino:p.destino,
      titulo:p.titulo,texto:p.texto,fecha:p.publicadaEn??p.at,fechaDe:p.publicadaEn?"publicación":"registro histórico",runId:p.runId};
    const tmp = recibo+"."+randomUUID()+".tmp";
    try {await fs.writeFile(tmp,JSON.stringify(datos,null,2));await fs.rename(tmp,recibo);}
    finally {await fs.rm(tmp,{force:true});}
  }
}
