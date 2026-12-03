import { createHash, randomUUID } from "node:crypto";
import * as fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import * as path from "node:path";
import { ListaCompartida, archivoLista, type ArchivoLista } from "./listaCompartida";
import { clasificarFalloEnvio, MOTIVO_SIN_PUNTO, esMotivoSinPunto, NOMBRES_REDES_VIDEO, puedeEliminar, yaPublicadaEn, marcaEliminadaEn, huellaImagenes, esIdPublicacion, type BorradorPublicacion, type Publicacion, type MedioPublicacion, type RedVideo, type OrigenEnvio } from "../publicaciones";

export class RevisionPendiente extends Error {
  constructor(readonly id: string) { super("Publicación pendiente de revisión. Ábrela en Pradera → Publicaciones; se conserva lo ya generado."); }
}
export interface ArchivoRevisiones {
  leer(): Promise<Publicacion[]>; guardar(items: Publicacion[]): Promise<void>;
  hash(archivo: string): Promise<string>;
  copiar(m: MedioPublicacion, id: string, index: number): Promise<string>;
  /** Borra las copias de una publicación: solo dentro de su carpeta; `carpeta` pide quitar también la carpeta entera. Nunca toca el respaldo de videos. */
  borrar?(id: string, archivos: string[], carpeta: boolean): Promise<void>;
  /** la bandeja compartida entre ventanas (relee y fusiona antes de escribir, lápidas, candado). Sin ella (dobles de prueba) se guarda como antes. */
  lista?: ArchivoLista<Publicacion>;
}
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const clonar = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const ordenar=(x:unknown):unknown=>Array.isArray(x)?x.map(ordenar):x&&typeof x==="object"?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,ordenar(v)])):x;
const serializar=(x:unknown)=>JSON.stringify(ordenar(x));
function asignar(o: Record<string, unknown>, campo: string, v: string) {
  const keys=campo.split(".");let a: Record<string, unknown>=o;
  for(const k of keys.slice(0,-1)){if(!a[k] || typeof a[k]!=="object")throw new Error("Referencia de archivo de publicación inválida.");a=a[k] as Record<string, unknown>;}
  a[keys.at(-1)!]=v;
}


const VIVAS_RED: readonly string[] = ["pendiente", "aprobada", "incompleta", "publicando", "publicada", "preparada"];
/**
 * 2026-12-01 (0.37.7): una revisión «huérfana» nació SIN su video ni el título de su pieza (el retomar tras aprobar corrió con el contexto vacío y la tarjeta salió con `video: ""`).
 * Es de una corrida con otras revisiones que sí traen el video. Una tarjeta de texto (sin campo `video`) o una pieza con título nunca lo es.
 */
export const esHuerfana = (p: Pick<Publicacion, "eliminada" | "botId" | "runId" | "medios" | "titulo" | "estado" | "carga">): boolean =>
  !p.eliminada && !!p.botId && !!p.runId && p.runId !== "manual" && !p.medios.length && !p.titulo?.trim()
  && (p.estado === "sin-conexion" || p.estado === "pendiente" && !!p.carga && Object.prototype.hasOwnProperty.call(p.carga, "video") && p.carga.video === "");
const redDeRegistro = (p: Pick<Publicacion, "red" | "redElegida">) => p.redElegida ?? p.red;
/** Lo que una revisión sin video hereda de las demás de SU corrida (mismo bot y corrida): el video, el título y, de su misma red, el texto. */
export function herenciaDeCorrida(items: readonly Publicacion[], p: Pick<Publicacion, "botId" | "runId" | "stepId" | "red" | "redElegida">, ignorar?: Pick<Publicacion, "id">): { medio?: MedioPublicacion; /** TODOS los medios de la pieza, en su orden (una pieza puede traer N imágenes o N videos); `medio` es el primero. */ medios?: MedioPublicacion[]; titulo?: string; texto?: string } {
  const mias = items.filter(x => !x.eliminada && x.botId === p.botId && x.runId === p.runId && x.id !== ignorar?.id && !esHuerfana(x)).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const conVideo = mias.find(x => x.medios.some(m => m.tipo === "video" && m.hash && m.archivo));
  const lista = (conVideo?.medios ?? []).filter(m => m.tipo !== "subtitulos" && m.hash && m.archivo);
  const medio = lista.find(m => m.tipo === "video") ?? lista[0];
  const titulo = mias.find(x => x.titulo?.trim())?.titulo?.trim();
  const texto = mias.find(x => x.texto?.trim() && redDeRegistro(x) === redDeRegistro(p))?.texto;
  return { ...(medio ? { medio, medios: lista } : {}), ...(titulo ? { titulo } : {}), ...(texto ? { texto } : {}) };
}

/** Cola durable. Las decisiones solo llegan del panel humano; ningún tool de agente expone aprobar. */
export class RevisionesPublicacion {
  private items: Publicacion[]=[];
  private serial: Promise<unknown>=Promise.resolve();
  /** Las marcas de lo eliminado no se listan: solo sirven para que nada se vuelva a enviar solo. */
  readonly lista = () => clonar(this.items.filter(p=>!p.eliminada));
  readonly marcas = () => this.items.filter(p=>p.eliminada).map(p=>({botId:p.botId,red:p.redElegida??p.red,hashes:p.medios.flatMap(m=>m.hash?[m.hash]:[]),...(p.cuentaId?{cuentaId:p.cuentaId}:{})}));
  /** ¿Esta pieza (por la huella de su video) ya salió a esa red y a esa cuenta? Sin cuenta, mira la red entera. Incluye lo que se eliminó de la bandeja. */
  readonly yaPublicada = (botId:string,red:RedVideo,hash:string,cuentaId?:string|readonly string[])=>yaPublicadaEn(this.items,botId,red,hash,cuentaId);
  private sync = new ListaCompartida<Publicacion>(p => p.id);
  constructor(private io: ArchivoRevisiones, private cambio: ()=>void = ()=>{}, private aviso: (msg:string)=>void = m=>console.warn(m)) {}
  /** La marca que deja una publicada eliminada: la misma pieza (huella del video) ya salió a esa red. */
  private marcaEliminada(botId:string,red:RedVideo,medios:readonly MedioPublicacion[],cuentaId?:string){const conjunto = huellaImagenes(medios); return conjunto ? marcaEliminadaEn(this.items,botId,red,conjunto,cuentaId) : medios.some(m=>!!m.hash&&marcaEliminadaEn(this.items,botId,red,m.hash,cuentaId));}
  async cargar() {
    const d=await this.io.lista?.leerEstado();
    this.items=d?this.sync.adoptar(d):await this.io.leer();
    for(const p of this.items){
      if(p.estado==="aprobada")p.estado=p.resultado?"incompleta":"pendiente";
      if(p.estado==="publicando"){p.estado="error";p.motivo="El IDE se cerró durante el envío. Comprueba la red antes de volver a publicar.";}
      if(p.estado==="error"&&p.sinSalida===undefined&&p.motivo){const c=clasificarFalloEnvio(p.motivo);if(c.sinSalida){p.sinSalida=true;p.reconectar=c.reconectar;}}   // registros anteriores: un 401/403 o un dato que faltaba era un NO seguro, no «incierto»
    }
    this.cambio();
  }
  // cada operación parte de lo que hay en disco (otra ventana pudo aprobar, publicar o archivar) y cada escritura fusiona antes de guardar
  private exclusivo<T>(f:()=>Promise<T>):Promise<T>{const job=this.serial.then(async()=>{await this.refrescar();return f();});this.serial=job.catch(()=>undefined);return job;}
  /** Trae a memoria lo que otras ventanas guardaron (sin escribir). Lo vaciado o archivado afuera se adopta: no se reescribe lo viejo. */
  private async refrescar(){
    if(!this.io.lista)return;
    const d=await this.io.lista.leerEstado().catch(()=>undefined);if(!d)return;
    this.sync.sellar(this.items);const r=this.sync.fusionar(this.items,d);
    const antes=JSON.stringify(this.items);this.items=r.items;this.sync.confirmar(r.items,r.lapidas,d.mtime);
    if(JSON.stringify(this.items)!==antes)this.cambio();
  }
  private async guardar(){
    if(!this.io.lista){await this.io.guardar(this.items);this.cambio();return;}
    this.sync.sellar(this.items);
    const r=await this.io.lista.transaccion(d=>this.sync.fusionar(this.items,d));
    this.items=r.items;this.sync.confirmar(r.items,r.lapidas,r.mtime);this.cambio();
  }
  /**
   * «Archivar publicaciones y partir de cero»: bajo el candado de la bandeja, entrega a `respaldar` el registro que hay en disco (fusionado con esta ventana),
   * deja una lápida por cada pieza (ninguna ventana la resucita) y la bandeja queda vacía. Devuelve las piezas archivadas.
   */
  /** relee el disco (otras ventanas) y avisa al panel si cambió algo. El motor la llama cada pocos segundos. */
  sincronizar():Promise<void>{return this.exclusivo(async()=>undefined);}
  async archivarTodo(respaldar:(items:Publicacion[])=>Promise<void>):Promise<Publicacion[]>{return this.exclusivo(async()=>{
    if(!this.io.lista)throw new Error("La bandeja no está en disco: no hay nada que archivar.");
    let archivadas:Publicacion[]=[];
    this.sync.sellar(this.items);
    const r=await this.io.lista.transaccion(async d=>{
      const f=this.sync.fusionar(this.items,d);archivadas=f.items;
      await respaldar(clonar(archivadas));                      // primero el respaldo: si falla, no se vacía nada
      const fecha=new Date().toISOString(),lapidas={...f.lapidas};for(const p of [...f.items,...d.items])lapidas[p.id]=fecha;
      return {items:[],lapidas};
    });
    this.items=[];this.sync.confirmar([],r.lapidas,r.mtime);this.cambio();
    return clonar(archivadas);
  });}
  async mostrarBloqueo(b: Pick<BorradorPublicacion, "botId" | "bot" | "runId" | "stepId" | "tarjeta" | "titulo" | "red" | "destino">, motivo: string): Promise<void> {
    await this.exclusivo(async () => {
      const huella = sha(serializar({ ...b, motivo }));
      if (this.items.some(p => p.estado === "sin-conexion" && p.huella === huella)) return;
      this.items.push({ ...b, id: randomUUID(), huella, estado: "sin-conexion", at: new Date().toISOString(), motivo, texto: "", carga: {}, medios: [] });
      await this.guardar();
    });
  }
  /** Conserva la vista previa de una corrida observada sin crear una autorización de envío. */
  async resolverAjuste(id:string, hash:string) {
    await this.exclusivo(async () => {
      const pub = this.items.find(p => p.id === id && p.estado === "ajustes");
      if (pub) { pub.estado = "corregida"; pub.hashAprobado = hash; await this.guardar(); }
    });
  }
  /** La persona rechaza una pieza que el juez sigue observando (agotó sus correcciones): su vista previa queda rechazada; no se publica nada. */
  async descartarAjustes(botId:string, runId:string) {
    await this.exclusivo(async () => {
      const ps = this.items.filter(p => p.botId === botId && p.runId === runId && !p.eliminada && (p.estado === "ajustes" || p.estado === "pendiente"));
      if (!ps.length) throw new Error("Esta pieza no tiene nada pendiente que rechazar.");
      for (const p of ps) { p.estado = "rechazada"; p.motivo = "Rechazada por ti con observaciones del juez: no se publicó nada."; }
      await this.guardar();
    });
  }
  async mostrarAjustes(b: Pick<BorradorPublicacion, "botId" | "bot" | "runId" | "stepId" | "tarjeta" | "titulo">, video: string, motivo: string): Promise<void> {
    await this.exclusivo(async () => {
      const hash = await this.io.hash(video);
      const huella = sha(serializar({ ...b, hash, motivo }));
      if (this.items.some(p => p.estado === "ajustes" && p.huella === huella)) return;
      const id = randomUUID();
      const medio: MedioPublicacion = { campo: "video", archivo: video, tipo: "video", hash };
      const archivo = await this.io.copiar(medio, id, 0);
      if (await this.io.hash(archivo) !== hash) throw new Error("El video cambió al guardar la vista previa.");
      this.items.push({
        ...b, id, huella, estado: "ajustes", at: new Date().toISOString(), motivo,
        red: "Producción", destino: "Vista previa de la corrida", texto: "", carga: {},
        medios: [{ ...medio, archivo, nombre: path.basename(video) }],
      });
      await this.guardar();
    });
  }
  /** `origen`: quién hace salir la pieza si sale directo (persona a mano, modo automático o el modo del bot); no entra en la huella. */
  async preparar(b: BorradorPublicacion,directo=false,origen?:OrigenEnvio,/** 0.37.13 «Publicar de nuevo» (envío a mano confirmado en el IDE): lo YA publicado de este paso no frena; un envío en curso o incierto sí. */ o:{duplicar?:boolean}={}): Promise<{ id: string; carga: Record<string, unknown>; redElegida?: RedVideo; resultadoAnterior?: unknown }> {
    return this.exclusivo(async()=>{
      if(this.items.some(p=>p.botId===b.botId&&p.runId===b.runId&&p.stepId===b.stepId&&p.estado==="error"&&!p.sinSalida))throw new Error("Hay un envío con resultado incierto. Abre Publicaciones y comprueba en la red si se publicó antes de repetirlo.");
      if(b.destinos&&this.items.some(p=>p.botId===b.botId&&p.runId===b.runId&&p.stepId===b.stepId&&(o.duplicar?["publicando"]:["publicando","publicada","preparada"]).includes(p.estado)))throw new Error("Esta revisión ya se procesó. Comprueba su estado en Publicaciones.");
      const medios:MedioPublicacion[]=[];
      for(const m of b.medios) {
        const hash = await this.io.hash(m.archivo);
        if (m.hash && hash !== m.hash) throw new Error("El archivo cambió desde el dictamen. Vuelve a evaluar el montaje.");
        medios.push({...m,hash});
      }
      if(!b.destinos){const red=(Object.keys(NOMBRES_REDES_VIDEO) as RedVideo[]).find(k=>NOMBRES_REDES_VIDEO[k]===b.red);
        if(red&&!o.duplicar&&this.marcaEliminada(b.botId,red,medios,b.cuentaId))throw new Error(`Esta pieza ya se publicó en ${b.red} (se eliminó su registro). No se vuelve a enviar sola.`);}
      const delPaso=(p:Publicacion)=>p.botId===b.botId && p.runId===b.runId && p.stepId===b.stepId && !p.eliminada && !(o.duplicar && p.estado==="publicada");
      // 0.37.7: una tarjeta de video que llega SIN su video (retomar tras aprobar con el contexto vacío) nunca abre una revisión huérfana: manda la revisión viva de este paso;
      // si no hay, hereda el video y el título de su corrida; si ni eso, se detiene y lo dice (antes nacía una revisión sin nada que revisar).
      const videoVacio=!medios.length&&Object.prototype.hasOwnProperty.call(b.carga,"video")&&b.carga.video==="";
      const vivaConVideo=videoVacio&&this.items.some(p=>delPaso(p)&&["pendiente","aprobada"].includes(p.estado)&&p.medios.length>0);
      if(videoVacio&&!vivaConVideo){
        const h=herenciaDeCorrida(this.items,b);
        const heredados=h.medios??[];
        if(!h.medio||!heredados.length||(await Promise.all(heredados.map(m=>this.io.hash(m.archivo).catch(()=>"")))).some((x,i)=>x!==heredados[i].hash))throw new Error(`La tarjeta de ${b.red||b.tarjeta} llegó sin el video de la pieza, así que no se crea una revisión vacía. Vuelve a correr el bot o abre la pieza en Publicaciones.`);
        medios.push(...heredados.map(m=>({...m})));
        b={...b,carga:clonar(b.carga),titulo:b.titulo?.trim()?b.titulo:h.titulo,texto:b.texto?.trim()?b.texto:h.texto??b.texto};
        if(typeof b.carga.titulo==="string"&&!b.carga.titulo&&b.titulo)b.carga.titulo=b.titulo;
        if(typeof b.carga.texto==="string"&&!b.carga.texto&&b.texto)b.carga.texto=b.texto;
      } else if(!b.titulo?.trim()){const h=herenciaDeCorrida(this.items,b);if(h.titulo)b={...b,titulo:h.titulo};}
      const efectiva=clonar(b.carga);
      for(const m of medios)asignar(efectiva,m.campo,`sha256:${m.hash}`);
      for(const k of ["id","title","kind","saveAs","anim","retries","onError","onErrorTo","writes"])delete efectiva[k];
      // Ni la huella ni el contenido llevan la cuenta del registro: así un envío incierto o incompleto de antes de guardarla se sigue reconociendo.
      const destinosSinCuenta=b.destinos?.map(({cuentaId:_i,cuentaNombre:_n,...d})=>d);
      const contenido=sha(serializar({red:b.red,destino:b.destino,texto:b.texto,titulo:b.titulo,enlace:b.enlace,destinos:destinosSinCuenta,carga:efectiva}));
      if(this.items.some(p=>p.botId===b.botId&&(p.contenido===contenido||!p.contenido)&&p.estado==="error"&&!p.sinSalida))throw new Error("Hay un envío equivalente con resultado incierto, incluso de una ejecución anterior. Comprueba en Publicaciones si llegó a publicarse antes de repetirlo.");
      const {cuentaId:_c,cuentaNombre:_cn,marcaId:_m,marcaNombre:_mn,...sinCuenta}=b;
      const huella=sha(serializar({...sinCuenta,...(b.destinos?{destinos:destinosSinCuenta}:{}),medios}));
      if(this.items.some(p=>p.botId===b.botId&&p.runId!==b.runId&&p.contenido===contenido&&p.estado==="incompleta"))throw new Error("Esta pieza ya tiene un envío incompleto. Continúa su revisión existente antes de iniciar otra subida.");
      // 2026-12-01 (Threads nunca publicaba): al retomar tras tu aprobación el texto por red se vuelve a calcular y casi nunca sale idéntico. Si el MISMO video ya tiene una revisión pendiente o aprobada
      // en este paso de esta corrida, esa revisión manda: se publica lo que la persona revisó (texto, destino y video guardados), no lo recalculado. Un video distinto sí abre una revisión nueva.
      const mismoVideo=(p:Publicacion)=>p.medios.length===medios.length&&medios.every(m=>p.medios.some(x=>x.campo===m.campo&&x.hash===m.hash));
      const previa=this.items.find(p=>delPaso(p) && (p.huella===huella || p.contenido===contenido&&(["incompleta","publicada","publicando","preparada"].includes(p.estado)||p.estado==="aprobada"&&!!p.resultado)) && ["pendiente","aprobada","rechazada","publicando","publicada","preparada","incompleta"].includes(p.estado))
        ?? this.items.find(p=>delPaso(p) && ["pendiente","aprobada"].includes(p.estado) && (mismoVideo(p) || vivaConVideo && p.medios.length>0));
      if(previa){
        if(previa.estado==="rechazada")throw new Error("Publicación rechazada por ti. Cambia la pieza o inicia una nueva ejecución para proponer otra.");
        if(previa.estado==="publicada"||previa.estado==="publicando")throw new Error("Esta publicación ya fue enviada o su envío está en curso. Comprueba la red antes de repetirla.");
        if(previa.estado!=="aprobada")throw new RevisionPendiente(previa.id);
        // La carga aprobada utiliza copias propias; verifica que nadie cambió esas copias.
        for(const m of previa.medios)if(await this.io.hash(m.archivo)!==m.hash)throw new Error("Cambió un archivo de la revisión. Genera una nueva revisión antes de publicar.");
        previa.estado="publicando";await this.guardar();
        let resultadoAnterior: unknown;
        if (previa.resultado) { try { resultadoAnterior = JSON.parse(previa.resultado); } catch { /* respuesta antigua no estructurada */ } }
        return {id:previa.id,carga:clonar(previa.carga),redElegida:previa.redElegida,resultadoAnterior};
      }
      for(const p of this.items)if(p.botId===b.botId&&p.runId===b.runId&&p.stepId===b.stepId&&["pendiente","aprobada"].includes(p.estado)){p.estado="rechazada";p.motivo="El contenido cambió; lo sustituye una revisión nueva.";}
      const id=randomUUID(), carga=clonar(b.carga), copias:MedioPublicacion[]=[];
      for(const [i,m] of medios.entries()){
        const archivo=await this.io.copiar(m,id,i);
        if(await this.io.hash(archivo)!==m.hash)throw new Error("El archivo cambió mientras se preparaba la revisión. Vuelve a intentarlo.");
        copias.push({...m,archivo,nombre:path.basename(m.archivo)});asignar(carga,m.campo,archivo);
      }
      const p:Publicacion={...clonar(b),carga,medios:copias,id,huella,contenido,estado:directo?"publicando":"pendiente",at:new Date().toISOString(),...(directo&&origen?{origen}:{})};
      this.items.push(p);await this.guardar();if(directo)return {id,carga:clonar(carga)};throw new RevisionPendiente(id);
    });
  }
  async vincular(id:string,retomable:boolean,puntoId?:string){return this.exclusivo(async()=>{const p=this.items.find(x=>x.id===id);if(p){p.retomable=retomable;p.puntoId=puntoId;if(!retomable)p.motivo=MOTIVO_SIN_PUNTO;await this.guardar();}});}
  /**
   * 2026-11-30 (el autor: TikTok, YouTube y Threads «Esperando el punto de control» para siempre): una corrida con redes en paralelo deja UNA revisión pendiente por red, pero el motor solo
   * enlazaba la primera al punto de control. Aquí se enlazan TODAS las revisiones `pendiente` de esa corrida (`botId` + `runId`) al mismo punto: aprobar cualquiera retoma ese punto
   * (las demás ramas vuelven a quedar pendientes sin enviarse). Devuelve los ids enlazados.
   */
  async vincularCorrida(botId:string,runId:string,retomable:boolean,puntoId?:string):Promise<string[]>{return this.exclusivo(async()=>{
    const ps=this.items.filter(x=>x.botId===botId&&x.runId===runId&&!x.eliminada&&x.estado==="pendiente");
    for(const p of ps){p.retomable=retomable;p.puntoId=puntoId;if(retomable){if(esMotivoSinPunto(p.motivo))delete p.motivo;}else p.motivo=MOTIVO_SIN_PUNTO;}
    if(ps.length)await this.guardar();
    return ps.map(p=>p.id);
  });}
  /** Una revisión pendiente SIN punto de control cuya red salió «igual» por el camino manual: queda cerrada (no se publicó dos veces) y dice por qué. */
  async cerrarSinPunto(id:string,motivo:string){return this.exclusivo(async()=>{const p=this.items.find(x=>x.id===id&&!x.eliminada);if(!p||p.estado!=="pendiente"||p.retomable)return;p.estado="rechazada";p.motivo=motivo;await this.guardar();});}
  /**
   * Aprobar una pendiente cuyo punto de control ya no calza con la plantilla de hoy: se publica con el video y el texto GUARDADOS en la pieza (camino manual).
   * La revisión sale de la espera mientras dura el envío; si falla, `reabrir` la devuelve a pendiente con el motivo exacto.
   */
  async abrirParaEnvioDirecto(id:string,motivo:string){return this.exclusivo(async()=>{const p=this.items.find(x=>x.id===id&&!x.eliminada);if(!p||p.estado!=="pendiente")throw new Error("Esta revisión ya no está pendiente. Actualiza la bandeja.");p.estado="rechazada";p.motivo=motivo;p.enEnvioDirecto=true;await this.guardar();});}
  async reabrir(id:string,motivo:string){return this.exclusivo(async()=>{const p=this.items.find(x=>x.id===id&&!x.eliminada);if(!p||!p.enEnvioDirecto)return;p.estado="pendiente";p.motivo=motivo;delete p.enEnvioDirecto;await this.guardar();});}
  /** El envío directo salió: la revisión queda cerrada con su porqué (no se vuelve a ofrecer). */
  async cerrarEnvioDirecto(id:string,motivo:string){return this.exclusivo(async()=>{const p=this.items.find(x=>x.id===id&&!x.eliminada);if(!p||!p.enEnvioDirecto)return;delete p.enEnvioDirecto;p.motivo=motivo;await this.guardar();});}
  /** ¿Queda alguna revisión viva (pendiente, aprobada o incompleta) de este bot atada a ese punto de control? Mientras quede, el punto no se borra. */
  hayVivasConPunto(botId:string,puntoId:string):boolean{return this.items.some(p=>p.botId===botId&&p.puntoId===puntoId&&!p.eliminada&&["pendiente","aprobada","incompleta"].includes(p.estado));}
  /**
   * Reparación al cargar (0.37.7, por id y sin tocar contenido útil): las revisiones «huérfanas» (sin video ni título; las creó el bug de Threads de la 0.37.5) se resuelven así:
   * si su red ya tiene otra revisión viva de la misma corrida, la huérfana es un duplicado y se RETIRA de la bandeja (queda como rechazada, con su motivo, en el historial de la pieza);
   * si es la única de su red, se RE-ENLAZA al video y al título de su corrida (y al texto de su red) para que se pueda revisar y aprobar. Devuelve lo hecho.
   */
  async repararHuerfanas():Promise<{retiradas:string[];enlazadas:string[]}>{return this.exclusivo(async()=>{
    const retiradas:string[]=[],enlazadas:string[]=[];
    const huerfanas=this.items.filter(esHuerfana).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
    const conservadas:Publicacion[]=[];
    for(const p of huerfanas){
      const red=redDeRegistro(p);
      const viva=[...this.items.filter(x=>!x.eliminada&&x.id!==p.id&&x.botId===p.botId&&x.runId===p.runId&&!esHuerfana(x)),...conservadas].some(x=>redDeRegistro(x)===red&&!x.retirada&&(VIVAS_RED.includes(x.estado)||p.estado==="sin-conexion"&&x.estado==="sin-conexion"));
      if(viva){
        p.estado="rechazada";p.retirada=true;p.retomable=false;delete p.enEnvioDirecto;
        p.motivo=`Revisión duplicada y sin video ni título (la creó un error de la 0.37.5). Se retiró de la bandeja: la revisión de ${p.red} de esta pieza sigue en su lugar.`;
        retiradas.push(p.id);continue;
      }
      const h=herenciaDeCorrida(this.items,p,p);
      if(!h.medio&&!h.titulo)continue;
      if(h.titulo)p.titulo=h.titulo;
      if(p.estado==="pendiente"){
        if(h.medio){p.medios=(h.medios??[h.medio]).map(m=>({...m}));if(p.carga&&typeof p.carga==="object")p.carga.video=h.medio.archivo;}
        if(h.texto&&!p.texto?.trim()){p.texto=h.texto;if(typeof p.carga?.texto==="string"&&!p.carga.texto)p.carga.texto=h.texto;}
        if(h.titulo&&typeof p.carga?.titulo==="string"&&!p.carga.titulo)p.carga.titulo=h.titulo;
      }
      conservadas.push(p);enlazadas.push(p.id);
    }
    if(retiradas.length||enlazadas.length)await this.guardar();
    return {retiradas,enlazadas};
  });}
  /**
   * Reparación al cargar (por id, sin tocar contenido): toda revisión `pendiente` sin punto de control cuya corrida tenga una hermana enlazada a un punto que EXISTE en disco queda enlazada a él.
   * Así las piezas que quedaron «esperando» por el enlace perdido se desbloquean. Devuelve los ids reparados.
   */
  async repararEnlaces(existePunto:(botId:string,puntoId:string)=>Promise<boolean>):Promise<string[]>{return this.exclusivo(async()=>{
    const hechos:string[]=[];
    for(const p of this.items){
      if(p.eliminada||p.estado!=="pendiente"||p.retomable||!p.botId||!p.runId)continue;
      const hermana=this.items.find(h=>h!==p&&!h.eliminada&&h.botId===p.botId&&h.runId===p.runId&&h.retomable&&h.puntoId);
      if(!hermana?.puntoId||!(await existePunto(p.botId,hermana.puntoId)))continue;
      p.retomable=true;p.puntoId=hermana.puntoId;if(esMotivoSinPunto(p.motivo))delete p.motivo;hechos.push(p.id);
    }
    if(hechos.length)await this.guardar();
    return hechos;
  });}
  async decidir(id:string,aprobar:boolean,red?:RedVideo):Promise<Publicacion>{return this.exclusivo(async()=>{
    const p=this.items.find(x=>x.id===id);if(!p||!["pendiente","incompleta"].includes(p.estado))throw new Error("Esta revisión ya no está pendiente. Actualiza la bandeja.");
    if(aprobar&&!p.retomable)throw new Error("El bot todavía está preparando esta aprobación. Espera unos segundos y vuelve a aprobar.");
    if(aprobar&&p.destinos&&p.estado==="incompleta") {
      if(red && red!==p.redElegida)throw new Error("Continúa en la misma red: el video ya está subido allí.");
    } else if(aprobar&&p.destinos){
      const destino=p.destinos.find(d=>d.id===red);
      if(!destino)throw new Error("Elige una red de esta revisión antes de aprobar.");
      if(this.marcaEliminada(p.botId,destino.id,p.medios,destino.cuentaId))throw new Error(`Esta pieza ya se publicó en ${NOMBRES_REDES_VIDEO[destino.id]} (se eliminó su registro). No se vuelve a enviar sola.`);
      p.redElegida=destino.id;p.red=NOMBRES_REDES_VIDEO[destino.id];p.destino=destino.destino;p.texto=destino.texto;
      // La cuenta del registro es la de la red elegida (una revisión de varias redes no tiene una sola).
      if(destino.cuentaId){p.cuentaId=destino.cuentaId;p.cuentaNombre=destino.cuentaNombre;}else{delete p.cuentaId;delete p.cuentaNombre;}
    }
    p.estado=aprobar?"aprobada":"rechazada";p.motivo=aprobar?undefined:"Rechazada: no se publicó nada.";if(aprobar)p.origen="persona";await this.guardar();return clonar(p);
  });}
  async terminar(id:string,error?:string,resultado?:string,manual=false){return this.exclusivo(async()=>{const p=this.items.find(x=>x.id===id);if(!p)return;p.estado=error?"error":manual?"preparada":"publicada";if(error){const c=clasificarFalloEnvio(error);if(c.sinSalida){p.sinSalida=true;p.reconectar=c.reconectar;}else{delete p.sinSalida;delete p.reconectar;}}else{delete p.sinSalida;delete p.reconectar;}if(p.estado==="publicada")p.publicadaEn=new Date().toISOString();p.motivo=error;p.resultado=resultado;await this.guardar();});}
  async incompleta(id:string,resultado:unknown,motivo:string){return this.exclusivo(async()=>{const p=this.items.find(x=>x.id===id);if(!p)return;p.estado="incompleta";p.resultado=JSON.stringify(resultado);p.motivo=motivo;await this.guardar();});}
  async devolver(id:string,motivo:string){return this.exclusivo(async()=>{const p=this.items.find(x=>x.id===id);if(p?.estado==="aprobada"){p.estado="pendiente";p.motivo=motivo;await this.guardar();}});}
  /**
   * Quita el registro, guarda y borra sus copias (y la pista `.audio.wav`) sin tocar el respaldo ni un archivo que otra publicación use.
   * Una `publicada` deja una marca mínima (huella del video + red) para que la protección contra doble envío siga valiendo.
   */
  async eliminar(id:string){return this.exclusivo(async()=>{
    const i=this.items.findIndex(x=>x.id===id&&!x.eliminada);if(i<0)throw new Error("No encontré esa publicación. Actualiza la bandeja.");
    const p=this.items[i],v=puedeEliminar(p);if(!v.ok)throw new Error(v.motivo);
    const ajenos=new Set(this.items.filter((_,j)=>j!==i).flatMap(x=>x.medios.map(m=>m.archivo)));
    const propios=p.medios.filter(m=>m.archivo&&!ajenos.has(m.archivo));
    const archivos=propios.flatMap(m=>m.tipo==="video"?[m.archivo,m.archivo+".audio.wav"]:[m.archivo]);
    if(p.estado==="publicada"){
      this.items[i]={id:p.id,huella:p.huella,botId:p.botId,bot:p.bot,runId:p.runId,stepId:p.stepId,tarjeta:p.tarjeta,red:p.red,redElegida:p.redElegida,destino:p.destino,texto:"",carga:{},contenido:p.contenido,estado:"publicada",at:p.at,publicadaEn:p.publicadaEn,eliminada:true,
        ...(p.cuentaId?{cuentaId:p.cuentaId}:{}),...(p.cuentaNombre?{cuentaNombre:p.cuentaNombre}:{}),...(p.marcaId?{marcaId:p.marcaId}:{}),...(p.marcaNombre?{marcaNombre:p.marcaNombre}:{}),
        medios:p.medios.filter(m=>m.hash).map(m=>({campo:m.campo,archivo:"",tipo:m.tipo,hash:m.hash}))};
    } else this.items.splice(i,1);
    await this.guardar();
    // El registro ya se quitó: un fallo al borrar las copias no lo deshace, pero queda dicho.
    try{await this.io.borrar?.(id,archivos,propios.length===p.medios.length);}
    catch(e){this.aviso(`[pradera] No pude borrar las copias de la publicación ${id}: ${e instanceof Error?e.message:String(e)}`);}
  });}
  /**
   * La persona revisó la red y resuelve un envío de resultado incierto (`error`, o `incompleta` sin punto de control para continuar).
   * «Sí se publicó» → `publicada` (con el enlace si lo dio). «No se publicó» → con punto de control vuelve a `pendiente` para revisar y aprobar;
   * sin él queda `rechazada`: eliminable y reintentable desde «Publicar en una red».
   */
  async resolverIncierta(id:string,publicada:boolean,enlace?:string){return this.exclusivo(async()=>{
    const p=this.items.find(x=>x.id===id&&!x.eliminada);
    if(!p||!["error","incompleta"].includes(p.estado))throw new Error("Ese envío ya no tiene un resultado pendiente de comprobar.");
    if(p.estado==="incompleta"&&p.retomable)throw new Error("Este envío se puede continuar: pulsa «Continuar publicación».");
    if(publicada){
      const url=enlaceValido(enlace);
      p.estado="publicada";p.publicadaEn=new Date().toISOString();p.motivo="Confirmaste en la red que sí se publicó.";
      if(url)p.resultado=JSON.stringify({enlace:url,confirmadaPorPersona:true});
    } else if(p.retomable){
      p.estado="pendiente";p.motivo="Confirmaste que no se publicó. Revisa otra vez la pieza antes de aprobar el reintento.";
    } else {
      p.estado="rechazada";p.motivo="Revisaste la red: no se publicó. Puedes eliminarla o volver a publicar la pieza desde «Publicar en una red».";
    }
    await this.guardar();
  });}
  confirmarNoPublicado(id:string){return this.resolverIncierta(id,false);}
  /** Texto de un canal editado en la ficha. Rige el envío manual a esa red; no toca la huella ni el contenido de la revisión. Vacío = vuelve al de la plantilla. */
  async guardarTexto(id:string,red:RedVideo,texto:string){return this.exclusivo(async()=>{
    const p=this.items.find(x=>x.id===id&&!x.eliminada);if(!p)throw new Error("No encontré esa publicación. Actualiza la bandeja.");
    if(!Object.prototype.hasOwnProperty.call(NOMBRES_REDES_VIDEO,red))throw new Error("Esa red no existe.");
    const t=String(texto??"").trim().slice(0,5000),textos={...p.textos};
    if(t)textos[red]=t;else delete textos[red];
    if(Object.keys(textos).length)p.textos=textos;else delete p.textos;
    await this.guardar();
  });}
  /**
   * La persona devuelve la pieza al juez: su nota (qué evaluar o qué vio) o las fallas que el juez dejó, para el ciclo de corrección.
   * Lo pendiente de revisión queda rechazado (no se publica nada); la nota queda en cada registro, POR BOT, pendiente hasta que un juez la recibe en una producción. No lanza ninguna corrida.
   */
  async devolverAlJuez(ids:readonly string[],texto:string,origen:"persona"|"juez"){return this.exclusivo(async()=>{
    const t=String(texto??"").trim().slice(0,2000);if(!t)throw new Error("Escribe qué quieres que evalúe el juez o qué viste.");
    const ps=[...new Set(ids)].map(id=>this.items.find(x=>x.id===id&&!x.eliminada));
    if(!ps.length||ps.some(p=>!p))throw new Error("No encontré esa publicación. Actualiza la bandeja.");
    const at=new Date().toISOString();
    for(const p of ps as Publicacion[]){
      if(p.estado==="pendiente"){p.estado="rechazada";p.motivo="Devuelta al juez: no se publicó.";}
      p.devuelta={at,texto:t,origen};   // una nota nueva reemplaza a la anterior de este registro y queda sin leer
    }
    await this.guardar();
  });}
  /**
   * Notas pendientes de ESTE bot (no de una corrida): lo que la persona pidió evaluar al juez (`notas`) y las fallas que dejó el juez
   * y la persona reenvió al ciclo (`fallas`). Siguen pendientes hasta que una producción las recibe (`marcarNotasLeidas`).
   */
  notasPendientes(botId:string):{ids:string[];idsNotas:string[];notas:string[];fallas:string[]}{
    const pend=this.items.filter(p=>p.botId===botId&&!p.eliminada&&p.devuelta&&!p.devuelta.leida).sort((a,b)=>Date.parse(b.devuelta!.at)-Date.parse(a.devuelta!.at));
    const de=(o:"persona"|"juez")=>[...new Set(pend.filter(p=>p.devuelta!.origen===o).map(p=>p.devuelta!.texto))];
    return {ids:pend.map(p=>p.id),idsNotas:pend.filter(p=>p.devuelta!.origen==="persona").map(p=>p.id),notas:de("persona"),fallas:de("juez")};
  }
  /** Compatibilidad: las notas de la persona pendientes del bot (el segundo parámetro, la corrida, ya no limita nada). */
  /** Las notas entregadas a un juez en esta corrida quedan leídas (con corrida y fecha): no se repiten en la siguiente. */
  async marcarNotasLeidas(ids:readonly string[],runId:string){return this.exclusivo(async()=>{
    const at=new Date().toISOString();let n=0;
    for(const p of this.items)if(ids.includes(p.id)&&p.devuelta&&!p.devuelta.leida){p.devuelta={...p.devuelta,leida:{runId,at}};n++;}
    if(n)await this.guardar();
  });}
}

/** El enlace que da la persona al confirmar: vacío = ninguno; si viene, debe ser http(s). */
function enlaceValido(v?:string):string|undefined{
  const t=v?.trim();if(!t)return undefined;
  try{const u=new URL(t);if(["https:","http:"].includes(u.protocol))return u.href;}catch{/* se informa abajo */}
  throw new Error("El enlace debe ser una dirección que empiece con http:// o https://.");
}
export async function hashArchivoPublicacion(archivo: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const bloque of createReadStream(archivo)) hash.update(bloque);
  return hash.digest("hex");
}

export function archivoRevisiones(dir: string): ArchivoRevisiones {
  const file=path.join(dir,"publicaciones.json");
  return {
    lista:archivoLista<Publicacion>(file,(x):x is Publicacion[]=>Array.isArray(x)&&x.every(p=>!!p&&typeof p==="object"&&typeof (p as Publicacion).id==="string")),
    async leer(){try{return JSON.parse(await fs.readFile(file,"utf8"));}catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return [];throw new Error("No pude leer las revisiones guardadas de publicaciones.");}},
    async guardar(items){await fs.mkdir(dir,{recursive:true});await fs.writeFile(file+".tmp",JSON.stringify(items));await fs.rename(file+".tmp",file);},
    hash: hashArchivoPublicacion,
    async borrar(id,archivos,carpeta){
      if(!esIdPublicacion(id))throw new Error(`Id de publicación inválido: no se borra nada (${JSON.stringify(String(id)).slice(0,60)}).`);
      const d=path.join(dir,id),dentro=(f:string)=>{const r=path.relative(d,f);return !!r&&!r.startsWith("..")&&!path.isAbsolute(r);};
      for(const f of archivos)if(dentro(f))await fs.rm(f,{force:true});
      if(carpeta)await fs.rm(d,{recursive:true,force:true});else await fs.rmdir(d).catch(()=>undefined);
    },
    async copiar(m,id,i){const ext=path.extname(m.archivo).toLowerCase();if(![".png",".jpg",".jpeg",".gif",".webp",".mp4",".webm",".mov",".m4v",".srt"].includes(ext))throw new Error("La revisión admite imágenes, videos y subtítulos SRT.");const d=path.join(dir,id);await fs.mkdir(d,{recursive:true});const dest=path.join(d,nombreCopiaPublicacion(m,i));await fs.copyFile(m.archivo,dest);return dest;}
  };
}
/** LinkedIn descubre los subtítulos al lado de 0.mp4; conserva esa relación al copiar. */
export const nombreCopiaPublicacion=(m:MedioPublicacion,i:number)=>`${m.tipo==="subtitulos"?0:i}${path.extname(m.archivo).toLowerCase()}`;
