// Renderiza videos de muestra del lote «estilos de video» (uno por formato de anuncio más un titular narrado, variando estilo, aspecto y música)
// a docs/muestras/video/, para revisarlos a ojo. Después: node scripts/video-frames.mjs <mp4> <carpeta> <t1,t2,t3> para sacar cuadros.
//   node scripts/render-muestras.mjs [carpeta=docs/muestras/video]
import * as esbuild from "esbuild";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const dir = path.resolve(process.argv[2] || "docs/muestras/video");
fs.mkdirSync(dir, { recursive: true });
await esbuild.build({ entryPoints: ["src/runner/video.ts"], bundle: true, platform: "node", format: "cjs", target: "node18", outfile: path.resolve("test/.out/video-cli.cjs"), logLevel: "silent" });
await esbuild.build({ entryPoints: ["src/runner/guion.ts"], bundle: true, platform: "node", format: "cjs", target: "node18", outfile: path.resolve("test/.out/guion-mod.cjs"), logLevel: "silent" });
await esbuild.build({ entryPoints: ["src/runner/voice.ts"], bundle: true, platform: "node", format: "cjs", target: "node18", outfile: path.resolve("test/.out/voice-mod.cjs"), logLevel: "silent" });
const { renderVideoDetailed } = require(path.resolve("test/.out/video-cli.cjs"));
const G = require(path.resolve("test/.out/guion-mod.cjs"));
const V = require(path.resolve("test/.out/voice-mod.cjs"));

// una imagen "del usuario" para la ficha de producto (generada aquí: Pradera no trae imágenes de terceros)
const img = path.join(os.homedir(), "Pradera", "muestra-producto.png");
fs.mkdirSync(path.dirname(img), { recursive: true });
fs.writeFileSync(img, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAJ0lEQVR42mP8z8Dwn4EIwDiqEC8oAH4S8GYUWxhGP6Aa8P8/A8N/AEMgBBbuQvbEAAAAAElFTkSuQmCC", "base64"));

const gen = {
  "01-anuncio-gancho-6s": () => G.construirAnuncio("anuncio-gancho", 6, { frase: "¿Pagas de más por *tu café*?", promesa: "Hay una forma mejor", accion: "Ver el menú", donde: "tutienda.cl", textoCta: "Pruébalo *hoy*" }, { estilo: "neobrutalista", aspecto: "9:16", red: "reels", musica: "percusion-anuncio" }),
  "02-anuncio-oferta-15s": () => G.construirAnuncio("anuncio-oferta", 15, { frase: "Se acaba el *domingo*", producto: "Café de grano 1 kg", atributos: ["Tostado local", "Sin aditivos", "Molienda a tu gusto"], precioAntes: 14990, precioAhora: 9990, hasta: "domingo 23:59", condiciones: "Stock limitado. Precio final con IVA incluido.", cuenta: "47:59:59", accion: "Ver la oferta", donde: "tutienda.cl" }, { estilo: "oferta-cuenta", aspecto: "9:16", red: "tiktok", musica: "percusion-anuncio" }),
  "03-anuncio-antes-despues-15s": () => G.construirAnuncio("anuncio-antes-despues", 15, { frase: "¿Y si el informe se hiciera *solo*?", antes: { titulo: "Antes", valor: "6 horas", texto: "armando el informe a mano" }, despues: { titulo: "Después", valor: "10 min", texto: "con un bot que lo hace solo" }, resultado: "Ahorras una mañana entera", accion: "Pruébalo", donde: "example.com" }, { estilo: "antes-despues", aspecto: "1:1", musica: "corporativo" }),
  "04-anuncio-beneficios-15s": () => G.construirAnuncio("anuncio-beneficios", 15, { frase: "Automatiza lo *repetido*", titulo: "Por qué automatizar", items: ["Menos tareas repetidas", "Menos errores de digitación", "Más tiempo para pensar"], accion: "Empieza gratis", donde: "example.com" }, { estilo: "suizo", aspecto: "4:5", red: "linkedin", musica: "corporativo" }),
  "05-anuncio-cta-15s": () => G.construirAnuncio("anuncio-cta", 15, { mensaje: "Un bot que trabaja por ti mientras descansas", textoCta: "Pídelo *hoy*", accion: "Ver la oferta", donde: "tutienda.cl" }, { estilo: "bloque-grande", aspecto: "16:9", musica: "lofi" }),
  "06-noticia-titular-narrada": null,
  "07-ficha-producto-4x5": () => ({ version: 1, aspecto: "4:5", estilo: "ficha-producto", red: "linkedin", audio: { sfx: "auto", musica: { genero: "lofi", semilla: 3 } }, escenas: [{ formato: "ficha-producto", dur: 5, datos: { nombre: "Taza de cerámica artesanal", precio: 12990, precioAntes: 15990, atributos: ["Hecha a mano", "Apta para microondas", "350 ml"], insignia: "Nuevo", imagen: img } }, { formato: "cta", dur: 3, datos: { texto: "Llévatela *hoy*", accion: "Comprar", donde: "tutienda.cl" } }] }),
  "08-subtitulo-viral-9x16": () => ({ version: 1, aspecto: "9:16", estilo: "subtitulo-viral", audio: { sfx: "auto", musica: { genero: "lofi", semilla: 11 } }, escenas: [{ formato: "subtitulo", dur: "auto", datos: { texto: "Lo *importante* no es la velocidad sino la dirección que eliges cada día", palabrasPorGrupo: 2, resalte: "caja" } }] }),
  // ---- lote 2 (0.16.0): un video por formato nuevo, variando estilo y aspecto (los datos son de muestra, no reales)
  "09-grafico-barras-editorial-4x5": () => ({ version: 1, aspecto: "4:5", estilo: "editorial", red: "linkedin", audio: { sfx: "auto", musica: { genero: "lofi", semilla: 4 } }, escenas: [{ formato: "grafico-barras", dur: 6, datos: { titulo: "Ventas por trimestre", etiquetas: ["T1", "T2", "T3", "T4"], valores: [120, 150, 180, 240], prefijo: "$", unidad: "M", resalta: 4, fuente: "Datos de muestra, no reales" } }] }),
  "10-grafico-linea-neon-9x16": () => ({ version: 1, aspecto: "9:16", estilo: "neon", red: "reels", audio: { sfx: "auto", musica: { genero: "percusion-anuncio", semilla: 6 } }, escenas: [{ formato: "grafico-linea", dur: 6, datos: { titulo: "Visitas semanales", etiquetas: ["Ene", "Feb", "Mar", "Abr", "May", "Jun"], valores: [12, 15, 14, 19, 24, 31], unidad: "mil", fuente: "Datos de muestra, no reales" } }] }),
  "11-carrera-barras-vidrio-16x9": () => ({ version: 1, aspecto: "16:9", estilo: "vidrio", audio: { sfx: "auto", musica: { genero: "lofi", semilla: 8 } }, escenas: [{ formato: "carrera-barras", dur: 9, datos: { titulo: "Quién lidera cada año", periodos: ["2021", "2022", "2023", "2024"], series: [{ nombre: "Alfa", valores: [40, 55, 70, 95] }, { nombre: "Beta", valores: [60, 62, 64, 66] }, { nombre: "Gamma", valores: [20, 50, 85, 90] }, { nombre: "Delta", valores: [75, 60, 45, 30] }, { nombre: "Épsilon", valores: [10, 25, 40, 58] }], unidad: "pts", fuente: "Datos de muestra, no reales" } }] }),
  "12-bento-vidrio-1x1": () => ({ version: 1, aspecto: "1:1", estilo: "vidrio", audio: { sfx: "auto", musica: { genero: "corporativo", semilla: 2 } }, escenas: [{ formato: "bento", dur: 6, datos: { titulo: "Todo en un solo lugar", celdas: [{ titulo: "Ahorro de tiempo", valor: "-30 %", texto: "menos horas en tareas repetidas" }, { titulo: "Pedidos", valor: "24/7" }, { titulo: "Sin instalar nada", texto: "funciona desde el navegador" }, { titulo: "Soporte", valor: "1 h", texto: "tiempo de respuesta" }, { titulo: "Prueba gratis", texto: "sin tarjeta de crédito" }] } }] }),
  "13-anuncio-problema-solucion-15s": () => G.construirAnuncio("anuncio-problema-solucion", 15, { frase: "¿Aún lo haces *a mano*?", problema: "Pierdes horas copiando datos a mano", solucion: "Un bot lo hace solo en segundos", prueba: "Sin errores de digitación", textoCta: "Empieza *hoy*", accion: "Probar gratis", donde: "tutienda.cl" }, { estilo: "neobrutalista", aspecto: "9:16", red: "reels", semilla: 3 }),
  "14-anuncio-testimonio-15s-periodico-4x5": () => G.construirAnuncio("anuncio-testimonio", 15, { frase: "Lo que dicen *quienes ya lo usan*", cita: "Con la plantilla armé mi informe en minutos y ya no copio datos a mano.", autor: "Persona de ejemplo", cargo: "Cargo de ejemplo · Empresa ficticia", resultado: "6 h → 20 min", estrellas: 5, textoCta: "Súmate *hoy*", accion: "Ver cómo funciona", donde: "tutienda.cl" }, { aspecto: "4:5", red: "linkedin", semilla: 9 }),
  "15-anuncio-lanzamiento-15s-vhs": () => G.construirAnuncio("anuncio-lanzamiento", 15, { frase: "Algo *grande* viene en camino", producto: "Línea *Aurora*", eslogan: "Llega algo nuevo", atributos: ["Diseño renovado", "Más rápido", "Precio de lanzamiento"], fecha: "Desde el 15 de marzo", cuenta: 3, textoCta: "No te lo pierdas", accion: "Avísame", donde: "tutienda.cl" }, { aspecto: "9:16", red: "reels", semilla: 5 }),
  "16-grafico-narrado-srt-1x1": null,
};
const solo = (process.argv[3] || "").split(",").filter(Boolean);
const results = [];
if (solo.length && fs.existsSync(path.join(dir, "resultado.json"))) for (const r of JSON.parse(fs.readFileSync(path.join(dir, "resultado.json"), "utf8"))) if (!solo.some(p => r.name.startsWith(p))) results.push(r);
for (const [name, mk] of Object.entries(gen)) {
  if (solo.length && !solo.some(p => name.startsWith(p))) continue;
  const out = path.join(dir, name + ".mp4");
  let params, audio, srtDe;
  if (name.startsWith("06")) {
    // noticia con titular narrada con la voz del equipo, subtítulos por frase sincronizados
    const g = { version: 1, aspecto: "9:16", estilo: "titular-cinta", red: "reels", subtitulos: { modo: "frase" }, audio: { sfx: "auto", musica: { genero: "corporativo", semilla: 5, ganancia: 0.35 } },
      escenas: [
        { formato: "titular", dur: "auto", voz: "Los bots de la pradera ya ejecutan flujos solos. Un editor, un chat y una pradera en tres dimensiones para automatizar tareas.", datos: { etiqueta: "Última hora", titular: "Los bots de la pradera ya *ejecutan* flujos solos", bajada: "Un editor, un chat y una pradera 3D para automatizar tareas sin escribir código.", cinta: ["Excel", "PDF", "Correo", "Voz", "Video"], fuente: "Pradera", fecha: "16 nov" } },
        { formato: "dato", dur: "auto", voz: "Hoy se atendieron mil doscientos ochenta pedidos, un dieciocho por ciento más que el mes anterior.", datos: { titular: "Pedidos atendidos este mes", valor: 1280, unidad: "pedidos", serie: [6, 8, 7, 11, 13], etiqueta: "un 18 % más que el mes anterior", pie: "Datos de ejemplo" } },
        { formato: "cta", dur: 3, datos: { texto: "Pruébalo *hoy*", accion: "Abrir Pradera", donde: "example.com" } },
      ] };
    const v = G.validarGuion(g); if (!v.ok) throw new Error(v.errores.join(" "));
    const lines = G.lineasDeVoz(v.guion);
    const vr = await V.synthesizeVoice({ lines, out: path.join(dir, "06-voz") });
    console.log("voz:", vr.proveedor, vr.voz, vr.idioma, vr.duraciones.join(","), vr.aviso || "");
    params = { guion: v.guion, vozSeg: vr.duraciones }; audio = { voice: vr.archivos.map(f => ({ file: f, at: 0 })) };
  } else if (name.startsWith("16")) {
    // gráfico narrado con subtítulos por frase: además del MP4 se guarda el .srt con los mismos tiempos
    const g = { version: 1, aspecto: "1:1", estilo: "periodico", subtitulos: { modo: "frase" }, audio: { sfx: "auto", musica: { genero: "corporativo", semilla: 5, ganancia: 0.3 } },
      escenas: [{ formato: "grafico-barras", dur: "auto", voz: "Las ventas crecieron en cada trimestre del año, y el último fue el mejor de todos.", datos: { titulo: "Ventas por trimestre", etiquetas: ["T1", "T2", "T3", "T4"], valores: [120, 150, 180, 240], prefijo: "$", unidad: "M", resalta: 4, fuente: "Datos de muestra, no reales" } }] };
    const v = G.validarGuion(g); if (!v.ok) throw new Error(v.errores.join(" "));
    const vr = await V.synthesizeVoice({ lines: G.lineasDeVoz(v.guion), out: path.join(dir, "16-voz") });
    console.log("voz:", vr.proveedor, vr.voz, vr.idioma, vr.duraciones.join(","), vr.aviso || "");
    params = { guion: v.guion, vozSeg: vr.duraciones }; audio = { voice: vr.archivos.map(f => ({ file: f, at: 0 })) }; srtDe = { g: v.guion, voz: vr.duraciones };
  } else params = { guion: mk() };
  const t0 = Date.now();
  const r = await renderVideoDetailed({ scene: "guion", out, params, audio, width: name.startsWith("05") || name.endsWith("16x9") ? 960 : 720 });
  if (srtDe) console.log("srt:", G.escribirSrt(srtDe.g, srtDe.voz, out));
  results.push({ name, ms: Date.now() - t0, w: r.width, h: r.height, s: r.seconds, mb: Math.round(r.bytes / 1024) + " KB", audio: r.audio ? `${r.audio.codec} pico ${r.audio.peak} sfx ${r.audio.sfx} · ${r.audio.music}` : "SIN AUDIO", mode: r.mode });
  console.log(JSON.stringify(results.at(-1)));
}
fs.writeFileSync(path.join(dir, "resultado.json"), JSON.stringify(results, null, 1));
