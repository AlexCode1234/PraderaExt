import type { CardDef } from "./catalog";
const save={key:"saveAs",label:"Guardar resultado como",type:"text" as const};
const texto={key:"texto",label:"Texto de la publicación",type:"textarea" as const};
export const REDES_CARDS:CardDef[]=[
  ...(["instagram","threads","tiktok"] as const).flatMap<CardDef>(red=>{
    const nombre={instagram:"Instagram",threads:"Threads",tiktok:"TikTok"}[red];
    const cuenta={key:"account",label:`Cuenta de ${nombre}`,type:"account" as const,service:red,required:true};
    return [
      {kind:"conn" as const,op:`${red}.cuenta`,opKey:"op",label:`${nombre}: comprobar cuenta`,group:"Conectores",hint:"Comprueba la identidad autorizada sin publicar. TikTok también entrega opciones de privacidad y permisos del creador.",fields:[cuenta,save],defaults:{title:`Comprobar ${nombre}`,saveAs:"cuentaRed"}},
      {kind:"conn" as const,op:red==="instagram"?"instagram.publicar_directo":`${red}.publicar`,opKey:"op",label:`${nombre}: publicar video`,group:"Conectores",writes:true,hint:red==="tiktok"?"Direct Post: consulta al creador, sube y confirma el estado. Público requiere auditoría de TikTok.":"Crea el contenedor, espera su procesamiento y publica. El archivo debe estar disponible mediante una URL HTTPS pública.",output:"{id, url?, estado, publicado, motivo?, continuacion?}",fields:[cuenta,...(red==="tiktok"?[
        {key:"video",label:"MP4 local",type:"text" as const,required:true},
        {key:"privacidad",label:"Privacidad elegida (de Creator Info)",type:"text" as const,required:true},
        {key:"comentarios",label:"Permitir comentarios",type:"select" as const,options:[["si","Sí"],["no","No"]] as [string,string][]},
        {key:"duetos",label:"Permitir duetos",type:"select" as const,options:[["si","Sí"],["no","No"]] as [string,string][]},
        {key:"stitch",label:"Permitir Stitch",type:"select" as const,options:[["si","Sí"],["no","No"]] as [string,string][]},
      ]:[{key:"video",label:"Copia local del video para revisión",type:"text" as const,required:true},{key:"videoUrl",label:"URL HTTPS del MP4 (si ya está alojado)",type:"text" as const},{key:"s3",label:"Almacenamiento de medios (si la marca no tiene uno)",type:"account" as const,service:"s3" as const}]),texto,{key:"generadoIA",label:"Contenido generado con IA",type:"select" as const,options:[["si","Sí"],["no","No"]] as [string,string][]},save],defaults:{title:`Revisar video para ${nombre}`,writes:true,saveAs:"publicacionRed"}},
      {kind:"conn" as const,op:`${red}.estado`,opKey:"op",label:`${nombre}: estado de publicación`,group:"Conectores",hint:"Consulta el mismo envío sin subir ni crear otro. Usa el ID de continuación devuelto por el primer intento.",fields:[cuenta,{key:"publicacion",label:"ID de publicación o continuación",type:"text" as const,required:true},save],defaults:{title:`Estado de ${nombre}`,saveAs:"estadoRed"}},
    ];
  }),
];
