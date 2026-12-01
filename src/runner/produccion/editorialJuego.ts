/**
 * EDITORIAL · laboratorio de Código Arcade: el modelo escribe UN minijuego (JavaScript sobre un canvas 480x360), el host lo envuelve en una página DETERMINISTA
 * (tiempo por cuadro, RNG con semilla, teclas simuladas por un guion para que «se juegue solo»), lo corre en el navegador sin cabeza y captura 12 s de cuadros.
 * Si falla (error, lienzo vacío, nada se mueve) el error se le devuelve al modelo (hasta 3 intentos); si aun así no corre, la corrida sigue con una observación clara.
 * Los fragmentos de código que el video muestra son los REALES, entre marcas `// >>> PASO n | título | ventana | explicación` y `// <<<`.
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import type { Medicion } from "./editorialLab";
import { bloqueDeCodigo, campoDe, correrEnPagina, escribirArchivo, fragmentosDe, MAX_LINEA, MAX_LINEAS_FRAGMENTO, type Fragmento } from "./editorialSandbox";
import type { Clip, MaterialLab } from "./editorialMaterial";

export const JUEGO = { w: 480, h: 360, fps: 15, segundos: 12, dt: 1 / 60, intentos: 3 } as const;
export const LABORATORIO_JUEGO = "juego-arcade";

/** Página determinista que envuelve el código del modelo. `tiempoReal` = versión que se puede abrir y ver (corre el guion de teclas a 60 cuadros por segundo). */
export function htmlJuego(codigo: string, tiempoReal = false): string {
  const seguro = codigo.replace(/<\/script/gi, "<\\/script");
  return `<!doctype html><html lang="es"><meta charset="utf-8"><title>Código Arcade · juego</title>
<style>body{margin:0;background:#120915;display:flex;justify-content:center}canvas{display:block;image-rendering:pixelated;max-width:100vw}</style>
<canvas id="c" width="${JUEGO.w}" height="${JUEGO.h}"></canvas>
<script>
window.__errores=[];window.addEventListener("error",function(e){window.__errores.push(String(e.message)+(e.lineno?" (línea "+(e.lineno-8)+" del código)":""))});
(function(){var s=20261130;function m(){s|=0;s=(s+0x6D2B79F5)|0;var t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296}
window.__R={t:0};window.rng=m;Math.random=m;Date.now=function(){return 1.7e12+window.__R.t*1000};performance.now=function(){return window.__R.t*1000};
window.canvas=document.getElementById("c");window.ctx=window.canvas.getContext("2d");window.W=${JUEGO.w};window.H=${JUEGO.h};
window.teclas={izq:false,der:false,arriba:false,abajo:false,espacio:false};})();
</script>
<script>
${seguro}
</script>
<script>
(function(){var R=window.__R,DT=${JUEGO.dt},G=(typeof GUION_TECLAS!=="undefined"&&Array.isArray(GUION_TECLAS))?GUION_TECLAS:[],K={izq:"ArrowLeft",der:"ArrowRight",arriba:"ArrowUp",abajo:"ArrowDown",espacio:" "};
function ev(tipo,k){var e=new KeyboardEvent(tipo,{key:K[k],code:K[k]===" "?"Space":K[k],bubbles:true});document.dispatchEvent(e);window.dispatchEvent(e)}
try{if(typeof iniciar==="function")iniciar()}catch(e){window.__errores.push("iniciar: "+e.message)}
window.__paso=function(){var t=R.t,prev=Object.assign({},teclas);for(var k in teclas)teclas[k]=false;G.forEach(function(g){if(t>=g.desde&&t<g.hasta&&g.tecla in teclas)teclas[g.tecla]=true});
for(var k2 in teclas){if(teclas[k2]&&!prev[k2])ev("keydown",k2);if(!teclas[k2]&&prev[k2])ev("keyup",k2)}
try{actualizar(DT)}catch(e){window.__errores.push("actualizar: "+e.message)}R.t+=DT;try{dibujar()}catch(e){window.__errores.push("dibujar: "+e.message)}};
try{if(typeof dibujar==="function")dibujar()}catch(e){window.__errores.push("dibujar: "+e.message)}
${tiempoReal ? `var ult=0,acu=0;function bucle(ts){acu+=Math.min(.1,(ts-ult)/1000);ult=ts;while(acu>=DT){window.__paso();acu-=DT}requestAnimationFrame(bucle)}requestAnimationFrame(function(ts){ult=ts;bucle(ts)});` : ""}
})();
</script></html>`;
}
/** Texto de la función que corre en la página: avanza 12 s de juego y devuelve los cuadros (JPEG) y una firma de cada uno. */
const CORRIDA = `async () => {
  const R = window.__R, c = document.getElementById("c"), g = c.getContext("2d"), frames = [], firmas = [], FPS = ${JUEGO.fps}, SEG = ${JUEGO.segundos}, cada = Math.round(60 / FPS);
  if (typeof actualizar !== "function") window.__errores.push("falta definir function actualizar(dt)");
  if (typeof dibujar !== "function") window.__errores.push("falta definir function dibujar()");
  if (window.__errores.length) return null;
  let colores = 0;
  for (let i = 0; i < FPS * SEG; i++) {
    for (let k = 0; k < cada; k++) window.__paso();
    if (window.__errores.length) return null;
    frames.push(c.toDataURL("image/jpeg", 0.82));
    const d = g.getImageData(0, 0, c.width, c.height).data; let h = 0; const vistos = new Set();
    for (let p = 0; p < d.length; p += 97) { h = (h * 31 + d[p] + d[p + 1] * 3 + d[p + 2] * 7) >>> 0; if (vistos.size < 6) vistos.add(d[p] + "," + d[p + 1] + "," + d[p + 2]); }
    firmas.push(h); colores = Math.max(colores, vistos.size);
  }
  return { frames, firmas, colores, segundos: R.t };
}`;

export const SISTEMA_JUEGO = [
  "Eres programador de minijuegos para «Código Arcade»: videojuegos hechos con código, paso a paso y en un minuto. Escribes UN minijuego en JavaScript puro que se vea bien en un video vertical.",
  `CONTRATO (el host envuelve tu código en una página con un canvas de ${JUEGO.w}x${JUEGO.h}; devuelve SOLO JavaScript, sin HTML):`,
  `- Ya existen estos globales (NO los declares): canvas, ctx (contexto 2D), W (${JUEGO.w}), H (${JUEGO.h}), teclas ({izq, der, arriba, abajo, espacio}: true mientras esa tecla se pulsa) y rng() (número entre 0 y 1 con semilla fija).`,
  `- Define function actualizar(dt) (dt = 1/60 s) y function dibujar() (dibuja TODO el cuadro: limpia el fondo y pinta). Opcional: function iniciar(). Nada de requestAnimationFrame, setTimeout, setInterval, Date, performance.now ni Math.random (usa rng()): el host avanza el tiempo cuadro a cuadro para que el resultado sea idéntico cada vez.`,
  `- Para que «se juegue solo» define const GUION_TECLAS = [{desde: 0.5, hasta: 1.4, tecla: "izq"}, …] (segundos y teclas simuladas) o deja la entrada vacía si el juego se mueve solo. Durante ${JUEGO.segundos} s algo tiene que moverse en TODOS los cuadros y la mecánica de la idea tiene que verse en acción al menos dos veces.`,
  "- Sin librerías, sin imágenes ni sonidos externos: todo con ctx (rectángulos, círculos, texto ≥ 16 px). Estilo arcade nítido: fondo oscuro (#120915), colores planos y vivos (#d86bff, #cff25f, #35b6ff, #ff7a66), puntaje o contador en pantalla. Máximo 140 líneas en total.",
  `- Marca 3 o 4 PASOS con comentarios: «// >>> PASO 1 | título corto | 0.5-3.0 | qué hace este fragmento y qué se ve» y cierra cada uno con «// <<<». La ventana (segundos de la corrida, entre 0 y ${JUEGO.segundos}) es donde se ve el efecto de ESE paso. Cada fragmento es código REAL que corre, no pseudocódigo: lo esencial del paso (la línea que hace la gracia), de ${MAX_LINEAS_FRAGMENTO} líneas como máximo y de ${MAX_LINEA} caracteres por línea como máximo (parte las líneas largas). Los pasos van en orden de menos a más: primero lo básico que se mueve, al final lo que lo hace interesante.`,
  "RESPONDE con este formato exacto y nada más:",
  "TITULO: nombre corto del juego (máx 28 letras)\nRESUMEN: una frase que diga qué se VE en el juego\nRETO: una modificación concreta que el espectador puede probar («cámbiale X por Y y …»)\n```javascript\n// el código completo\n```",
].join("\n");
export const promptJuego = (idea: string, previo?: { codigo: string; errores: string[] }): string => [
  `IDEA: ${idea}`,
  previo ? `TU INTENTO ANTERIOR NO PASÓ. Corrige exactamente esto y devuelve el código COMPLETO de nuevo, con el mismo formato:\n- ${previo.errores.join("\n- ")}\n\nCÓDIGO ANTERIOR:\n\`\`\`javascript\n${previo.codigo}\n\`\`\`` : "Escribe el minijuego.",
].join("\n\n");

export interface ResultadoCorrida { ok: boolean; errores: string[]; avisos: string[]; clip?: Clip; movimiento?: number }
/** Corre el juego (detrás de `html`) y evalúa que realmente se vea: sin errores, con colores y con cambios entre cuadros. */
export async function correrJuego(dir: string, codigo: string, o: { navegador?: string } = {}): Promise<ResultadoCorrida> {
  const html = escribirArchivo(dir, "juego-captura.html", htmlJuego(codigo));
  const r = await correrEnPagina<{ frames: string[]; firmas: number[]; colores: number; segundos: number } | null>({ html, fn: CORRIDA, navegador: o.navegador, anchoVista: JUEGO.w, altoVista: JUEGO.h });
  if (!r.ok || !r.valor) return { ok: false, errores: r.errores.length ? r.errores : ["el juego no devolvió cuadros"], avisos: [] };
  const { frames, firmas, colores } = r.valor, cambios = firmas.slice(1).filter((f, i) => f !== firmas[i]).length, movimiento = cambios / Math.max(1, firmas.length - 1);
  const errores: string[] = [];
  if (colores < 3) errores.push("el lienzo se ve vacío o de un solo color: dibujar() tiene que pintar el fondo y los objetos en cada cuadro");
  if (movimiento < 0.6) errores.push(`el juego casi no se mueve (cambian ${Math.round(movimiento * 100)} % de los cuadros): algo tiene que moverse en todos los cuadros; revisa GUION_TECLAS y que actualizar(dt) use dt`);
  return { ok: !errores.length, errores, avisos: [], movimiento, clip: { fps: JUEGO.fps, w: JUEGO.w, h: JUEGO.h, segundos: JUEGO.segundos, cuadros: frames } };
}
/** Revisión de forma de la respuesta del modelo y de sus fragmentos (observaciones para el modelo; no impiden mostrar el juego si corre). */
export function revisarJuego(codigo: string): { fragmentos: Fragmento[]; avisos: string[]; errores: string[] } {
  const { fragmentos, avisos } = fragmentosDe(codigo), errores: string[] = [];
  if (/\b(requestAnimationFrame|setTimeout|setInterval)\b/.test(codigo)) errores.push("el código usa requestAnimationFrame/setTimeout/setInterval: el host avanza el tiempo; mueve todo en actualizar(dt)");
  if (/\b(fetch|XMLHttpRequest|WebSocket|import\s*\()|\bimport\s+[\w{]/.test(codigo)) errores.push("el código pide recursos externos o usa import: el juego es un solo script sin red");
  fragmentos.forEach(f => { if (f.ventana && (f.ventana[0] < 0 || f.ventana[1] > JUEGO.segundos + 0.01 || f.ventana[0] >= f.ventana[1])) avisos.push(`el paso ${f.n}: la ventana ${f.ventana.join("-")} no cabe en 0-${JUEGO.segundos} s`); });
  return { fragmentos, avisos, errores };
}

/** Texto de «fuente principal» del video: lo que de verdad hizo el laboratorio (idea, resumen, pasos con su código real). */
export function textoDeJuego(m: { idea: string; titulo: string; resumen: string; reto: string; fragmentos: Fragmento[] }): string {
  return [`${m.titulo}`, `Idea del episodio: ${m.idea}.`, `Lo que se ve en el juego: ${m.resumen}.`, ...m.fragmentos.map(f => `Paso ${f.n} · ${f.titulo}: ${f.explicacion}\nCódigo real del paso ${f.n}:\n${f.lineas.join("\n")}`), `Reto para quien mira: ${m.reto}`].join("\n\n");
}

/**
 * Laboratorio completo: hasta `JUEGO.intentos` vueltas modelo → página → revisión. `ia(system, prompt, "laboratorio")` es el mismo modelo director del bot.
 * Reutiliza lo ya hecho en `dir` (lab-juego.json) si es la misma idea: repetir la corrida no vuelve a gastar al modelo.
 */
export async function laboratorioJuego(o: { idea: string; dir: string; ia: (system: string, prompt: string, fase: "laboratorio") => Promise<string>; navegador?: string; log?: (s: string) => void }): Promise<{ ok: boolean; material?: MaterialLab; observaciones: string[]; intentos: number }> {
  const log = o.log ?? (() => undefined), obs: string[] = [], previoF = path.join(o.dir, "lab-juego.json");
  if (fs.existsSync(previoF)) { try { const p = JSON.parse(fs.readFileSync(previoF, "utf8")) as MaterialLab & { idea?: string }; const cf = path.join(o.dir, "clip-juego.json"); if (p.idea === o.idea && fs.existsSync(cf)) { log(`  [editorial] juego reutilizado de ${previoF}`); return { ok: true, material: { ...p, clips: { juego: JSON.parse(fs.readFileSync(cf, "utf8")) as Clip } }, observaciones: [], intentos: 0 }; } } catch { /* se vuelve a escribir */ } }
  fs.mkdirSync(o.dir, { recursive: true });
  let previo: { codigo: string; errores: string[] } | undefined, ultimoError = "", mejor: { n: number; txt: string; codigo: string; corrida: ResultadoCorrida; rev: ReturnType<typeof revisarJuego> } | undefined;
  for (let n = 1; n <= JUEGO.intentos; n++) {
    log(`  [editorial] laboratorio del juego · intento ${n}/${JUEGO.intentos}…`);
    let txt = ""; try { txt = await o.ia(SISTEMA_JUEGO, promptJuego(o.idea, previo), "laboratorio"); } catch (x) { obs.push(`intento ${n}: el modelo falló al escribir el juego (${(x as Error).message})`); ultimoError = (x as Error).message; continue; }
    const codigo = bloqueDeCodigo(txt); fs.writeFileSync(path.join(o.dir, `juego-intento-${n}.js`), codigo, "utf8");
    if (codigo.length < 200) { previo = { codigo, errores: ["la respuesta no trae el código (usa el bloque ```javascript)"] }; obs.push(`intento ${n}: ${previo.errores[0]}`); continue; }
    const rev = revisarJuego(codigo), corrida: ResultadoCorrida = rev.errores.length ? { ok: false, errores: rev.errores, avisos: [] } : await correrJuego(o.dir, codigo, { navegador: o.navegador });
    if (!corrida.ok) { previo = { codigo, errores: corrida.errores }; ultimoError = corrida.errores[0]; obs.push(`intento ${n}: el juego no pasó: ${corrida.errores.slice(0, 2).join("; ")}`); continue; }
    // corre: lo cosmético (pasos sin cerrar, líneas largas) se le devuelve mientras queden intentos, pero un juego que corre nunca se pierde
    if (!mejor || rev.avisos.length <= mejor.rev.avisos.length) mejor = { n, txt, codigo, corrida, rev };
    if (rev.avisos.length && n < JUEGO.intentos) { previo = { codigo, errores: rev.avisos }; obs.push(`intento ${n}: el juego corre pero ${rev.avisos.slice(0, 2).join("; ")}`); continue; }
    break;
  }
  if (mejor) return cierre(o, mejor.n, mejor.txt, mejor.codigo, mejor.corrida, mejor.rev, mejor.rev.avisos, obs);
  obs.push(`el juego no corrió tras ${JUEGO.intentos} intentos (último error: ${ultimoError || "sin detalle"}): la corrida sigue sin video; los intentos quedaron en ${o.dir}`);
  return { ok: false, observaciones: obs, intentos: JUEGO.intentos };
}
function cierre(o: { idea: string; dir: string }, n: number, txt: string, codigo: string, corrida: ResultadoCorrida, rev: ReturnType<typeof revisarJuego>, problemas: string[], obs: string[]): { ok: boolean; material?: MaterialLab; observaciones: string[]; intentos: number } {
  const titulo = campoDe(txt, "TITULO").slice(0, 40) || o.idea.slice(0, 40), resumen = campoDe(txt, "RESUMEN") || o.idea, reto = campoDe(txt, "RETO") || "Cámbiale una constante del código y mira qué pasa.";
  obs.push(...problemas.map(p => `juego: ${p}`));
  const fragmentos = rev.fragmentos, clip = corrida.clip!, pasos = fragmentos.length;
  const med: Medicion = {
    laboratorio: LABORATORIO_JUEGO, titulo: `Minijuego: ${titulo}`, declaracion: `JUEGO REAL · HTML + canvas · corre en este equipo · ${JUEGO.segundos} s a ${JUEGO.fps} cuadros/s`, entorno: { so: `${os.platform()} ${os.release()}`, cpus: os.cpus().length, fecha: new Date().toISOString() }, pruebas: n,
    resultados: { intentos: n, cuadros: clip.cuadros.length, segundos: JUEGO.segundos, lineasDeCodigo: codigo.split("\n").length, pasos, cuadrosConMovimientoPorCiento: Math.round((corrida.movimiento ?? 0) * 100) },
    comoSeMidio: [`El modelo escribió el juego (intento ${n} de ${JUEGO.intentos}); el host lo corrió en un navegador sin red, con tiempo por cuadro (1/60 s), números al azar con semilla fija y teclas simuladas por un guion.`, `Se capturaron ${clip.cuadros.length} cuadros (${JUEGO.fps} por segundo, ${JUEGO.segundos} s) y se comprobó que el lienzo no está vacío y que cambia entre cuadros.`, "El código que se muestra en el video son los fragmentos reales marcados dentro del juego, sin reescribir."],
    extractos: [`Juego real propio (${titulo}): ${resumen}`, ...fragmentos.map(f => `Paso ${f.n}, ${f.titulo}: ${f.explicacion}`)],
  };
  const texto = textoDeJuego({ idea: o.idea, titulo, resumen, reto, fragmentos });
  const material: MaterialLab & { idea: string } = { idea: o.idea, tipo: "juego", titulo, resumen, reto, texto, medicion: med, clips: { juego: clip }, fragmentos, codigo, observaciones: problemas };
  fs.writeFileSync(path.join(o.dir, "juego.js"), codigo, "utf8"); fs.writeFileSync(path.join(o.dir, "juego.html"), htmlJuego(codigo, true), "utf8");
  fs.writeFileSync(path.join(o.dir, "medicion.json"), JSON.stringify(med, null, 2)); fs.writeFileSync(path.join(o.dir, "clip-juego.json"), JSON.stringify(clip));
  const { clips: _c, ...ligero } = material; void _c; fs.writeFileSync(path.join(o.dir, "lab-juego.json"), JSON.stringify(ligero, null, 2));
  fs.writeFileSync(path.join(o.dir, "como-se-midio.md"), `# ${med.titulo}\n\n${med.declaracion}\n\n${med.comoSeMidio.map(x => "- " + x).join("\n")}\n\nAbre juego.html en un navegador para ver el juego corriendo.\n`);
  return { ok: true, material, observaciones: obs, intentos: n };
}
