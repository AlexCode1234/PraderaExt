/**
 * EDITORIAL · laboratorio de TuCanalDev («software hecho en Chile, mostrado por dentro»): el patrón de construcción se explica con un ejemplo MÍNIMO reproducido aquí,
 * con datos ficticios generados por el propio script, y se mide algo real: antes/después, sin y con el patrón. PROHIBIDO leer código privado de terceros ni usar datos de un negocio real:
 * el modelo escribe el script desde el patrón, no desde ningún repositorio. Corre en el navegador sin cabeza (sin red ni archivos), igual que el minijuego.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Medicion } from "./editorialLab";
import { bloqueDeCodigo, campoDe, correrEnPagina, escribirArchivo, fragmentosDe, MAX_LINEA, MAX_LINEAS_FRAGMENTO } from "./editorialSandbox";
import type { MaterialLab } from "./editorialMaterial";

export const LABORATORIO_CONSTRUCCION = "construccion-patron", INTENTOS_MEDICION = 3;
export interface FilaMedida { etiqueta: string; sin: number; con: number; unidad: string }
export interface SalidaMedicion { pregunta?: string; filas: FilaMedida[]; conclusion?: string; cuando_no?: string; hoy?: string }

export function htmlMedicion(codigo: string): string {
  return `<!doctype html><html lang="es"><meta charset="utf-8"><title>TuCanalDev · medición</title>
<script>window.__errores=[];window.addEventListener("error",function(e){window.__errores.push(String(e.message)+(e.lineno?" (línea "+(e.lineno-5)+" del código)":""))});
(function(){var s=20261130;function m(){s|=0;s=(s+0x6D2B79F5)|0;var t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296}window.rng=m;Math.random=m})();</script>
<script>
${codigo.replace(/<\/script/gi, "<\\/script")}
</script></html>`;
}
export const SISTEMA_CONSTRUCCION = [
  "Eres el ingeniero de «TuCanalDev»: software hecho en Chile, mostrado por dentro. Explicas CÓMO SE CONSTRUYE un sistema real (como un punto de venta con facturación y varias empresas) con un PATRÓN y lo demuestras con una prueba mínima que mides tú.",
  "REGLAS DURAS: NO tienes acceso al código ni a los datos de ningún producto real y no los inventas como si fueran reales; el ejemplo es genérico, con datos ficticios que genera el propio script. Nada de nombres de clientes, tablas reales ni cifras de negocio.",
  "CONTRATO (el host corre tu JavaScript en un navegador sin red, sin archivos y sin librerías; devuelve SOLO JavaScript):",
  "- Ya existe rng() (número 0-1 con semilla fija; Math.random también). performance.now() es real: puedes medir tiempos, pero PREFIERE contar cosas (filas que se cruzaron entre empresas, cobros duplicados, pedidos perdidos, bloqueos, reintentos) porque son más claras y repetibles que los milisegundos.",
  "- Define async function medir() que construya el ejemplo, lo corra SIN el patrón y CON el patrón, y devuelva {pregunta, filas, conclusion, cuando_no, hoy}: pregunta = el problema concreto en una frase; filas = [{etiqueta, sin, con, unidad}] (2 a 4 filas con números CALCULADOS por el script, nunca escritos a mano); conclusion = una frase con los números medidos; cuando_no = cuándo NO conviene usar el patrón (una frase); hoy = qué hacer hoy (una frase).",
  `- Marca 2 o 3 PASOS con comentarios: «// >>> PASO 1 | título corto | | qué hace este fragmento» y cierra cada uno con «// <<<». Son los fragmentos REALES que el video mostrará: el problema (sin el patrón) y el patrón (con él). ${MAX_LINEAS_FRAGMENTO} líneas como máximo por fragmento y ${MAX_LINEA} caracteres por línea como máximo (parte las líneas largas); el campo de la ventana va vacío.`,
  "- En un benchmark compara con entradas iguales, comprueba que ambas variantes produzcan la misma salida, alterna el orden y usa la mediana de al menos 5 rondas. Separa inicialización de ejecución e indica qué se excluyó. Si no puedes representar la comparación, explica el límite en vez de medir otra cosa.",
  "- Máximo 120 líneas, termina en menos de 10 segundos, sin import ni fetch ni setTimeout.",
  "RESPONDE con este formato exacto y nada más:",
  "TITULO: el patrón en pocas palabras (máx 40 letras)\n```javascript\n// el código completo\n```",
].join("\n");
export const promptConstruccion = (tema: string, previo?: { codigo: string; errores: string[] }): string => [
  `TEMA DE CONSTRUCCIÓN: ${tema}`,
  previo ? `TU INTENTO ANTERIOR NO PASÓ. Corrige exactamente esto y devuelve el código COMPLETO de nuevo, con el mismo formato:\n- ${previo.errores.join("\n- ")}\n\nCÓDIGO ANTERIOR:\n\`\`\`javascript\n${previo.codigo}\n\`\`\`` : "Escribe el ejemplo mínimo y su medición.",
].join("\n\n");
/** Revisa lo que devolvió medir(): filas con números finitos y frases. Los errores se le devuelven al modelo. */
export function revisarMedicion(s: SalidaMedicion | null | undefined): string[] {
  if (!s || typeof s !== "object") return ["medir() no devolvió un objeto {pregunta, filas, conclusion, cuando_no, hoy}"];
  const e: string[] = [];
  if (!Array.isArray(s.filas) || s.filas.length < 1) e.push("medir() debe devolver «filas»: [{etiqueta, sin, con, unidad}] con 2 a 4 filas");
  else s.filas.forEach((f, i) => { if (!f || typeof f.etiqueta !== "string" || !Number.isFinite(Number(f.sin)) || !Number.isFinite(Number(f.con))) e.push(`la fila ${i + 1} necesita etiqueta y números finitos en «sin» y «con»`); });
  for (const k of ["pregunta", "conclusion", "cuando_no", "hoy"] as const) if (typeof s[k] !== "string" || String(s[k]).trim().length < 10) e.push(`falta «${k}» (una frase)`);
  return e;
}
const fmtN = (n: number) => (Math.abs(n) >= 100 ? String(Math.round(n)) : String(Math.round(n * 100) / 100)).replace(".", ",");
export function frasesDeMedicion(filas: FilaMedida[]): string[] { return filas.map(f => `Prueba local propia: ${f.etiqueta}: sin el patrón ${fmtN(Number(f.sin))} ${f.unidad}; con el patrón ${fmtN(Number(f.con))} ${f.unidad}.`.replace(/\s+\./g, ".")); }

export async function laboratorioConstruccion(o: { tema: string; dir: string; ia: (system: string, prompt: string, fase: "laboratorio") => Promise<string>; navegador?: string; log?: (s: string) => void }): Promise<{ ok: boolean; material?: MaterialLab; observaciones: string[]; intentos: number }> {
  const log = o.log ?? (() => undefined), obs: string[] = [], previoF = path.join(o.dir, "lab-construccion.json");
  if (fs.existsSync(previoF)) { try { const p = JSON.parse(fs.readFileSync(previoF, "utf8")) as MaterialLab & { tema?: string }; if (p.tema === o.tema) { log(`  [editorial] medición reutilizada de ${previoF}`); return { ok: true, material: { ...p, clips: {} }, observaciones: [], intentos: 0 }; } } catch { /* se vuelve a escribir */ } }
  fs.mkdirSync(o.dir, { recursive: true });
  let previo: { codigo: string; errores: string[] } | undefined, ultimo = "", mejor: { n: number; txt: string; codigo: string; salida: SalidaMedicion; avisos: string[] } | undefined;
  for (let n = 1; n <= INTENTOS_MEDICION; n++) {
    log(`  [editorial] laboratorio de construcción · intento ${n}/${INTENTOS_MEDICION}…`);
    let txt = ""; try { txt = await o.ia(SISTEMA_CONSTRUCCION, promptConstruccion(o.tema, previo), "laboratorio"); } catch (x) { obs.push(`intento ${n}: el modelo falló al escribir la medición (${(x as Error).message})`); ultimo = (x as Error).message; continue; }
    const codigo = bloqueDeCodigo(txt); fs.writeFileSync(path.join(o.dir, `medicion-intento-${n}.js`), codigo, "utf8");
    if (codigo.length < 150) { previo = { codigo, errores: ["la respuesta no trae el código (usa el bloque ```javascript)"] }; obs.push(`intento ${n}: ${previo.errores[0]}`); continue; }
    if (/\b(fetch|XMLHttpRequest|WebSocket|setTimeout|setInterval)\b|\bimport\b/.test(codigo)) { previo = { codigo, errores: ["el código usa fetch/import/setTimeout: el laboratorio es un solo script síncrono sin red"] }; obs.push(`intento ${n}: ${previo.errores[0]}`); continue; }
    const html = escribirArchivo(o.dir, "medicion.html", htmlMedicion(codigo));
    const r = await correrEnPagina<SalidaMedicion>({ html, fn: "async () => { if (typeof medir !== 'function') { window.__errores.push('falta definir async function medir()'); return null; } return await medir(); }", limiteMs: 25_000, navegador: o.navegador });
    const errs = r.ok ? revisarMedicion(r.valor) : r.errores;
    if (errs.length) { previo = { codigo, errores: errs }; ultimo = errs[0]; obs.push(`intento ${n}: la medición no pasó: ${errs.slice(0, 2).join("; ")}`); continue; }
    const { fragmentos, avisos } = fragmentosDe(codigo), cos = avisos.filter(a => !/hay \d+ paso/.test(a) || fragmentos.length < 2);
    if (!mejor || cos.length <= mejor.avisos.length) mejor = { n, txt, codigo, salida: r.valor!, avisos: cos };
    if (cos.length && n < INTENTOS_MEDICION) { previo = { codigo, errores: cos }; obs.push(`intento ${n}: la medición corre pero ${cos.slice(0, 2).join("; ")}`); continue; }
    break;
  }
  if (!mejor) { obs.push(`la medición no corrió tras ${INTENTOS_MEDICION} intentos (último error: ${ultimo || "sin detalle"}): la corrida sigue sin video; los intentos quedaron en ${o.dir}`); return { ok: false, observaciones: obs, intentos: INTENTOS_MEDICION }; }
  const { codigo, salida, n, txt } = mejor, { fragmentos } = fragmentosDe(codigo), filas = salida.filas.map(f => ({ etiqueta: String(f.etiqueta), sin: Number(f.sin), con: Number(f.con), unidad: String(f.unidad ?? "") }));
  obs.push(...mejor.avisos.map(a => `medición: ${a}`));
  const titulo = campoDe(txt, "TITULO").slice(0, 60) || o.tema.slice(0, 60);
  const resultados: Record<string, number | string> = { intentos: n, lineasDeCodigo: codigo.split("\n").length, pasos: fragmentos.length }; filas.forEach((f, i) => { resultados[`fila${i + 1}_${f.etiqueta.slice(0, 30)}_sin`] = f.sin; resultados[`fila${i + 1}_${f.etiqueta.slice(0, 30)}_con`] = f.con; });
  const med: Medicion = {
    laboratorio: LABORATORIO_CONSTRUCCION, titulo: `Patrón: ${titulo}`, declaracion: "PRUEBA LOCAL · ejemplo mínimo con datos ficticios · medido en este equipo", entorno: { so: `${os.platform()} ${os.release()}`, cpus: os.cpus().length, fecha: new Date().toISOString() }, pruebas: n, resultados,
    comoSeMidio: [`El modelo escribió un ejemplo mínimo del patrón (intento ${n} de ${INTENTOS_MEDICION}) con datos ficticios que genera el propio script; ningún código ni dato de un producto real.`, "El host lo corrió en un navegador sin red ni archivos, sin el patrón y con el patrón, y guardó los números que el script calculó.", "Es un ejemplo pequeño para ver el efecto del patrón, no una medición de un sistema de producción."],
    extractos: [...frasesDeMedicion(filas), `Prueba local propia: ${salida.conclusion}`],
  };
  const texto = [`${titulo}`, `Tema de construcción: ${o.tema}.`, `El problema: ${salida.pregunta}`, ...fragmentos.map(f => `Paso ${f.n} · ${f.titulo}: ${f.explicacion}\nCódigo real del paso ${f.n}:\n${f.lineas.join("\n")}`), `Resultado medido en la prueba local:\n${frasesDeMedicion(filas).join("\n")}\n${salida.conclusion}`, `Cuándo no usarlo: ${salida.cuando_no}`, `Qué hacer hoy: ${salida.hoy}`].join("\n\n");
  const material: MaterialLab & { tema: string } = { tema: o.tema, tipo: "construccion", titulo, resumen: String(salida.pregunta), reto: String(salida.hoy), texto, medicion: med, clips: {}, fragmentos, codigo, observaciones: mejor.avisos };
  fs.writeFileSync(path.join(o.dir, "medicion.json"), JSON.stringify(med, null, 2)); fs.writeFileSync(path.join(o.dir, "lab-construccion.json"), JSON.stringify({ ...material, salida }, null, 2)); fs.writeFileSync(path.join(o.dir, "medicion.js"), codigo, "utf8");
  fs.writeFileSync(path.join(o.dir, "como-se-midio.md"), `# ${med.titulo}\n\n${med.declaracion}\n\n${med.comoSeMidio.map(x => "- " + x).join("\n")}\n\n## Resultados\n\n${frasesDeMedicion(filas).map(x => "- " + x).join("\n")}\n\n${salida.conclusion}\n`);
  return { ok: true, material, observaciones: obs, intentos: n };
}
/** Texto de lo que cuenta el aporte del video: el problema, el patrón, el número medido, cuándo no usarlo y qué hacer hoy (para el ángulo y la estructura del director). */
export const resumenConstruccion = (m: MaterialLab): string => m.texto;
