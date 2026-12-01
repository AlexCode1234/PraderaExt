import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { leerPng, escribirPng, type ImagenRGBA } from "./collageRecorte";

/** Añade un pie para la firma, dejando intactos todos los píxeles de la pieza. */
export function ponerFirma(imagen: ImagenRGBA, logo: ImagenRGBA): ImagenRGBA {
  const {ancho,alto}=imagen;
  const pie=Math.max(3,Math.round(Math.min(ancho,alto)*.13));
  const datos=Buffer.alloc(ancho*(alto+pie)*4);
  imagen.datos.copy(datos);
  datos.fill(Buffer.from([17,18,31,255]),imagen.datos.length);
  const escala=Math.min(ancho*.31/logo.ancho,pie*.74/logo.alto);
  const w=Math.max(1,Math.round(logo.ancho*escala)), h=Math.max(1,Math.round(logo.alto*escala));
  const margen=Math.round(Math.min(ancho,alto)*.035), x0=ancho-w-margen, y0=alto+Math.floor((pie-h)/2);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const sx=Math.min(logo.ancho-1,Math.floor((x+.5)*logo.ancho/w));
    const sy=Math.min(logo.alto-1,Math.floor((y+.5)*logo.alto/h));
    const l=(sy*logo.ancho+sx)*4,p=((y0+y)*ancho+x0+x)*4;
    const a=logo.datos[l+3]/255, b=(datos[p+3]/255)*(1-a), opacidad=a+b;
    if(!a)continue;
    for(let k=0;k<3;k++)datos[p+k]=Math.round((logo.datos[l+k]*a+datos[p+k]*b)/opacidad);
    datos[p+3]=Math.round(opacidad*255);
  }
  return {ancho,alto:alto+pie,datos};
}

export async function cargarFirma(archivo: string): Promise<ImagenRGBA>{
  try{
    const logo=leerPng(await readFile(archivo));
    if(!logo.datos.some((v,i)=>i%4===3&&v>0))throw new Error("el logo está vacío");
    return logo;
  }catch(e){throw new Error(`No pude leer la firma PNG «${archivo}»: ${e instanceof Error?e.message:String(e)}.`);}
}

export async function firmarArchivo(archivo:string,logo:ImagenRGBA):Promise<{archivo:string;ancho:number;alto:number}>{
  const destino=archivo.replace(/\.png$/i,"")+"-marca.png", tmp=destino+"."+randomUUID()+".tmp";
  try{
    const firma=ponerFirma(leerPng(await readFile(archivo)),logo);
    await writeFile(tmp,escribirPng(firma),{flag:"wx"});
    await rename(tmp,destino);
    return {archivo:destino,ancho:firma.ancho,alto:firma.alto};
  }finally{await rm(tmp,{force:true});}
}
