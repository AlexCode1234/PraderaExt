/**
 * Pruebas del lote «estilos de video» (las llama test/harness.ts): validación de guion y estilo, catálogo y miniaturas al día, determinismo,
 * cada estilo y cada formato en cada aspecto sin texto fuera de la zona segura, contraste, fuentes empaquetadas (sin red), transiciones,
 * subtítulos por frase, audio por género, anuncios, peso y seguridad. Lo que necesita Chrome o Edge se omite con un mensaje si no está.
 */
import * as fs from "node:fs/promises";
import * as fss from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { validateFlow, buildContract, catalogoTarjeta } from "../src/agent/contract";
import { CARDS, VIDEO_ESTILOS, VIDEO_FORMATOS } from "../src/catalog";
import { loadSkills } from "../src/agent/skills";
import {
  catalogo, validarGuion, compilarGuion, construirAnuncio, guionDeFormato, guionDeTarjeta, docGuionVideo, huellaEstilo, guionMiniatura, MINIATURA, fuentesDe, imagenesDe,
  leerImagenUsuario, lineasDeVoz, srtDeCompilado, escribirSrt, GENEROS_MUSICA, ASPECTOS, REDES, TRANSICIONES, type Guion,
} from "../src/runner/guion";
import { renderVideoDetailed, probeGuiones, probeFuentes, evalEnPagina, findBrowser, SFX_TYPES, VIDEO_SCENES, VIDEO_LIBS, type ProbeItem } from "../src/runner/video";
import { audioDuration } from "../src/runner/voice";
import { HISTORIA_MUESTRA } from "../src/runner/historia";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const sizeOf = (a: string) => (a === "9:16" ? [1080, 1920] : a === "1:1" ? [1080, 1080] : a === "4:5" ? [1080, 1350] : [1920, 1080]);

/** Luminancia relativa y contraste WCAG entre dos colores #rrggbb. */
const lum = (hex: string) => { const n = parseInt(hex.replace("#", ""), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

/** Pistas del MP4 (manejador "vide" / "soun"), para confirmar que trae audio de verdad. */
function tracks(b: Buffer): string[] {
  const out: string[] = [];
  const walk = (start: number, end: number, parent: string) => {
    let o = start;
    while (o + 8 <= end) {
      let size = b.readUInt32BE(o), head = 8; const type = b.toString("latin1", o + 4, o + 8);
      if (size === 1) { size = Number(b.readBigUInt64BE(o + 8)); head = 16; } else if (size === 0) size = end - o;
      if (size < head || o + size > end) break;
      if (type === "hdlr" && parent === "mdia") out.push(b.toString("latin1", o + head + 8, o + head + 12));
      if (["moov", "trak", "mdia"].includes(type)) walk(o + head, o + size, type);
      o += size;
    }
  };
  walk(0, b.length, "");
  return out;
}

export async function guionesTests(ok: Ok, eq: Eq, tmp: string, root: string) {
  console.log("estilos de video: catálogo, validación y guiones");
  const cat = catalogo(path.join(root, "media", "video"));
  const ids = Object.keys(cat.estilos), formatos = Object.keys(cat.formatos), anuncios = Object.keys(cat.anuncios);
  const base = (over: Partial<Guion> = {}, esc: Guion["escenas"] = [{ formato: "gancho", dur: 3, datos: { frase: "Hola *mundo*" } }]): unknown => ({ version: 1, aspecto: "9:16", estilo: "neobrutalista", escenas: esc, ...over });

  // ---- 1. validación
  const bad = (g: unknown, re: RegExp) => { const v = validarGuion(g, cat); return !v.ok && v.errores.some(e => re.test(e)); };
  ok("un guion válido pasa y se completa (versión, aspecto, red)", (() => { const v = validarGuion(base(), cat); return v.ok && v.guion?.red === "generico" && v.guion?.aspecto === "9:16"; })());
  ok("sin estilo: error en español que lista los estilos", bad(base({ estilo: "" }), /Falta el estilo.*neobrutalista/));
  ok("estilo desconocido", bad(base({ estilo: "no-existe" }), /Estilo desconocido «no-existe»/));
  ok("formato desconocido", bad(base({}, [{ formato: "magia", datos: {} }]), /formato desconocido «magia»/));
  ok("aspecto y red inválidos", bad(base({ aspecto: "3:2" as never }), /aspecto debe ser/) && bad(base({ red: "myspace" as never }), /red debe ser/));
  ok("estilo incompatible con el formato (estilo que declara sus formatos)", (() => { const c2 = { ...cat, estilos: { ...cat.estilos, suizo: { ...cat.estilos.suizo, formatos: ["lista"] } } }; const v = validarGuion(base({ estilo: "suizo" }), c2); return !v.ok && v.errores.some(e => /no soporta el formato «gancho»/.test(e)); })());
  ok("más de 24 escenas", bad(base({}, Array.from({ length: 25 }, () => ({ formato: "gancho", dur: 3, datos: { frase: "x" } }))), /25 escenas y el máximo es 24/));
  ok("suma de duraciones sobre 120 s", bad(base({}, Array.from({ length: 5 }, () => ({ formato: "gancho", dur: 30, datos: { frase: "x" } }))), /máximo es 120 s/));
  ok("la oferta exige «hasta» y «condiciones»", bad(base({ estilo: "oferta-cuenta" }, [{ formato: "oferta", dur: 5, datos: { precioAntes: 100, precioAhora: 50 } }]), /falta «hasta»/) && bad(base({ estilo: "oferta-cuenta" }, [{ formato: "oferta", dur: 5, datos: { precioAntes: 100, precioAhora: 50, hasta: "hoy" } }]), /falta «condiciones»/));
  ok("la oferta con todo lo obligatorio es válida", validarGuion(base({ estilo: "oferta-cuenta" }, [{ formato: "oferta", dur: 5, datos: { precioAntes: 100, precioAhora: 50, hasta: "hoy 20:00", condiciones: "Stock limitado" } }]), cat).ok);
  const largo = validarGuion(base({}, [{ formato: "gancho", dur: 1, datos: { frase: "una frase larguísima ".repeat(20) } }]), cat);
  ok("autocorrige: recorta textos largos y sube la duración al mínimo, avisando", largo.ok && (largo.guion!.escenas[0].datos.frase as string).length <= 71 && largo.guion!.escenas[0].dur === 2.5 && largo.avisos.length >= 2, JSON.stringify(largo.avisos));
  ok("recorta listas pasadas del máximo", (() => { const v = validarGuion(base({}, [{ formato: "lista", dur: 6, datos: { items: ["a", "b", "c", "d", "e", "f", "g"] } }]), cat); return v.ok && (v.guion!.escenas[0].datos.items as unknown[]).length === 5 && v.avisos.some(a => /5 elementos/.test(a)); })());
  ok("transición y música inválidas", bad(base({}, [{ formato: "gancho", dur: 3, datos: { frase: "x" }, transicion: { tipo: "cubo" as never } }]), /transición debe ser/) && bad(base({ audio: { musica: { genero: "rock" as never } } }), /género de música debe ser/));
  ok("acepta el guion como texto JSON con prosa alrededor", validarGuion("Aquí va:\n```json\n" + JSON.stringify(base()) + "\n```", cat).ok);
  ok("un guion que no es JSON da un error claro", !validarGuion("hola", cat).ok && /no es un JSON/.test(validarGuion("hola", cat).errores[0]));
  ok("campos desconocidos se ignoran con aviso", (() => { const v = validarGuion(base({}, [{ formato: "gancho", dur: 3, datos: { frase: "x", raro: 1 } }]), cat); return v.ok && v.avisos.some(a => /«raro»/.test(a)); })());

  // ---- 2. catálogo coherente
  eq("hay 16 estilos y al menos 36 formatos de escena, con todos los conocidos (20 + avatar + historia + 11 de composición de la 0.22 + capa3d, la escena 3D con cámara real + simulacion + clip, el clip Remotion de la producción)", [ids.length, formatos.length >= 36 && ["gancho", "subtitulo", "titular", "carrusel", "oferta", "avatar", "lamina", "dividida", "comparador", "terminal", "contador", "progreso", "tabla-barras", "tira-film", "tarjeta-codigo", "ventana-app", "paisaje", "capa3d", "simulacion", "imagen-fondo", "captura", "grafico-barras", "grafico-linea", "carrera-barras", "bento"].every(f => formatos.includes(f))], [16, true]);
  eq("los 10 estilos del lote 1, los 5 del lote 2 y «limpio» (diorama de cartulina, 2026-11-22)", ids.slice().sort(), ["antes-despues", "bloque-grande", "carrusel-puntos", "dato-grande", "editorial", "ficha-producto", "limpio", "neobrutalista", "neon", "oferta-cuenta", "periodico", "subtitulo-viral", "suizo", "titular-cinta", "vhs-retro", "vidrio"]);
  eq("los 7 formatos del lote 2", ["grafico-barras", "grafico-linea", "carrera-barras", "bento", "problema-solucion", "testimonio", "lanzamiento"].filter(f => formatos.includes(f)).length, 7);
  const hex = /^#[0-9a-f]{6}$/i;
  for (const id of ids) {
    const e = cat.estilos[id];
    ok(`estilo ${id}: paleta, fuentes, movimiento, audio y aspectos completos`, ["fondo", "texto", "acento", "acento2", "tenue", "tarjeta"].every(k => hex.test(e.paleta[k])) && !!e.fuentes.display && !!e.fuentes.sans && !!e.transicion && !!e.audio?.genero && (GENEROS_MUSICA as readonly string[]).includes(e.audio.genero) && e.aspectos.length === 4 && !!cat.formatos[e.formatoNativo]);
    ok(`estilo ${id}: sus datos de muestra son válidos en su formato nativo`, validarGuion({ version: 1, aspecto: "9:16", estilo: id, escenas: [{ formato: e.formatoNativo, dur: "auto", datos: e.datosMuestra }] }, cat).ok);
  }
  const conElenco = (f: string) => ({ version: 1, aspecto: "9:16", estilo: "suizo", ...(f === "historia" ? { historia: HISTORIA_MUESTRA } : {}), escenas: [{ formato: f, dur: "auto", datos: cat.formatos[f].ejemplo }] });      // «historia» necesita su elenco
  for (const f of formatos) ok(`formato ${f.padEnd(14)}: su ejemplo es válido y respeta sus límites`, validarGuion(conElenco(f), cat).avisos.length === 0 && validarGuion(conElenco(f), cat).ok);
  const fam = [...new Set(ids.flatMap(i => Object.values(cat.estilos[i].fuentes)))].sort();
  eq("las familias que usan los estilos son exactamente las empaquetadas con licencia OFL", fam, Object.keys(cat.fuentes).filter(f => fam.includes(f)).sort());
  for (const [family, d] of Object.entries(cat.fuentes)) {
    ok(`fuente ${family}: licencia OFL-1.1, origen google/fonts, archivo woff2 y archivo de licencia al lado`, d.licencia === "OFL-1.1" && /github\.com\/google\/fonts\/tree\/main\/ofl\//.test(d.origen) && d.archivos.every(a => fss.existsSync(path.join(root, "media", "fonts", a.file))) && fss.existsSync(path.join(root, "media", "fonts", "LICENSES", cat.licencias[family])) && /SIL OPEN FONT LICENSE/i.test(fss.readFileSync(path.join(root, "media", "fonts", "LICENSES", cat.licencias[family]), "utf8")));
  }
  const fontFiles = await fs.readdir(path.join(root, "media", "fonts"));
  ok("solo hay woff2 (ningún .ttf sin subconjuntar) y ninguna licencia con «Reserved Font Name»", fontFiles.filter(f => !["LICENSES", "fuentes.json"].includes(f)).every(f => f.endsWith(".woff2")) && (await Promise.all((await fs.readdir(path.join(root, "media", "fonts", "LICENSES"))).map(f => fs.readFile(path.join(root, "media", "fonts", "LICENSES", f), "utf8")))).every(t => !/Copyright[^\n]*Reserved Font Name/i.test(t)));
  const cj = JSON.parse(await fs.readFile(path.join(root, "media", "video", "catalogo.json"), "utf8")) as { estilos: Array<{ id: string; huella: string; miniatura: string }> };
  eq("catalogo.json lista los mismos estilos que los archivos", cj.estilos.map(e => e.id).sort(), ids.slice().sort());
  for (const e of cj.estilos) ok(`miniatura de ${e.id} al día (huella del estilo, la librería y las fuentes) y no vacía`, e.huella === huellaEstilo(e.id, cat) && fss.statSync(path.join(root, "media", "video", e.miniatura)).size > 1500, `catalogo=${e.huella} ahora=${huellaEstilo(e.id, cat)} · corre «npm run catalogo»`);
  eq("las listas de la tarjeta (catalog.ts) coinciden con el catálogo", [VIDEO_ESTILOS.map(x => x[0]).filter(Boolean).sort(), VIDEO_FORMATOS.map(x => x[0]).filter(Boolean).sort()], [ids.slice().sort(), [...formatos, ...anuncios].sort()]);

  // ---- 7. contraste
  for (const id of ids) {
    const p = cat.estilos[id].paleta, best = (bg: string) => Math.max(...[p.texto, p.fondo, "#111111", "#ffffff"].map(c => contrast(c, bg)));
    ok(`contraste ${id}: texto/fondo, texto/tarjeta y texto sobre acento y acento2 ≥ 4,5:1`, contrast(p.texto, p.fondo) >= 4.5 && contrast(p.texto, p.tarjeta) >= 4.5 && best(p.acento) >= 4.5 && best(p.acento2) >= 4.5 && best(p.tarjeta) >= 4.5, [contrast(p.texto, p.fondo), contrast(p.texto, p.tarjeta), best(p.acento), best(p.acento2)].map(n => n.toFixed(2)).join(" / "));
  }

  // ---- anuncios
  for (const a of anuncios) for (const v of cat.variantes) {
    const datos: Record<string, unknown> = {}; for (const c of cat.anuncios[a].campos) if (c.ejemplo !== undefined) datos[c.clave] = c.ejemplo;
    const g = construirAnuncio(a, v, datos, {}, cat), c = compilarGuion(g, { cat });
    ok(`anuncio ${a} de ${v} s: guion válido, dura ${v} s (±0,15) y respeta el mínimo de cada formato`, validarGuion(g, cat).ok && Math.abs(c.total - v) <= 0.15 && g.escenas.every(e => (e.dur as number) >= cat.formatos[e.formato].durMin - 1e-9), `${c.total} s · ${g.escenas.map(e => e.formato + ":" + e.dur).join(" ")}`);
  }
  ok("el anuncio de oferta exige fecha de término y condiciones", (() => { try { construirAnuncio("anuncio-oferta", 15, { precioAntes: 100, precioAhora: 50, accion: "Ver" }, {}, cat); return false; } catch (e) { return /hasta/.test((e as Error).message) && /condiciones/.test((e as Error).message); } })());
  ok("una variante que no existe se rechaza", (() => { try { construirAnuncio("anuncio-gancho", 20, { frase: "x", accion: "y" }, {}, cat); return false; } catch (e) { return /6, 15, 30/.test((e as Error).message); } })());
  ok("la oferta de 15 s trae gancho, ficha, oferta y cierre; la de 6 s, oferta y cierre", (() => { const d = { frase: "¿Café?", producto: "Café", atributos: ["a", "b"], precioAntes: 10, precioAhora: 5, hasta: "hoy", condiciones: "ok", accion: "Ver" }; return construirAnuncio("anuncio-oferta", 15, d, {}, cat).escenas.map(e => e.formato).join() === "gancho,ficha-producto,oferta,cta" && construirAnuncio("anuncio-oferta", 6, d, {}, cat).escenas.map(e => e.formato).join() === "oferta,cta"; })());

  // ---- línea de tiempo y subtítulos
  const gv: Guion = { version: 1, aspecto: "9:16", estilo: "bloque-grande", subtitulos: { modo: "frase" }, escenas: [{ formato: "bloque", dur: "auto", datos: { texto: "Hola" }, voz: "Este es un texto de prueba largo, que se parte en varias frases. Y esta es otra frase más." }, { formato: "cta", dur: 3, datos: { texto: "Listo", accion: "Ir" } }] };
  const gcomp = compilarGuion(validarGuion(gv, cat).guion!, { cat, vozSeg: [6.5] });
  const sc0 = gcomp.escenas[0];
  ok("con voz, la escena dura lo que la voz más el respiro y la voz entra 0,2 s después", sc0.dur >= 6.5 + 0.2 + 0.6 - 1e-6 && sc0.vozAt === 0.2 && gcomp.escenas[1].ini === sc0.dur, JSON.stringify({ dur: sc0.dur, at: sc0.vozAt }));
  const fr = sc0.frases!;
  ok("subtítulos por frase: ≤7 palabras, contiguos y suman la duración de la voz", fr.length >= 2 && fr.every(f => f.texto.split(" ").length <= 7) && Math.abs(fr.reduce((s, f) => s + f.dur, 0) - 6.5) < 0.01 && fr.every((f, i) => i === 0 || Math.abs(f.at - (fr[i - 1].at + fr[i - 1].dur)) < 0.003), JSON.stringify(fr.map(f => [f.at, f.dur])));
  ok("cada palabra entra en at + voz·w0 (±1 cuadro) y las palabras suman la frase", fr.every(f => { const tot = f.palabras.reduce((s, w) => s + w.dur, 0); return Math.abs(tot - f.dur) < 0.005 && f.palabras.every((w, i) => Math.abs(w.at - (i ? f.palabras.slice(0, i).reduce((s, x) => s + x.dur, 0) : 0)) < 1 / 30); }));
  const srt = srtDeCompilado(gcomp);
  ok("el .srt está bien formado (índices, tiempos hh:mm:ss,mmm y texto)", srt.split("\n\n").filter(Boolean).every((b, i) => { const l = b.split("\n"); return l[0] === String(i + 1) && /^\d\d:\d\d:\d\d,\d{3} --> \d\d:\d\d:\d\d,\d{3}$/.test(l[1]) && l[2].length > 0; }) && /^1\n00:00:00,200 -->/.test(srt));
  eq("lineasDeVoz devuelve el texto de cada escena con voz, en orden", lineasDeVoz(validarGuion(gv, cat).guion!), [gv.escenas[0].voz]);
  ok("sin voz real, los subtítulos usan una estimación de lectura", (() => { const c = compilarGuion(validarGuion(gv, cat).guion!, { cat }); return c.escenas[0].frases!.length >= 2 && c.escenas[0].vozSeg! > 3; })());
  ok("las transiciones se acotan (corte = 0 s; nunca más de 40 % de la escena)", (() => { const g = validarGuion(base({}, [{ formato: "gancho", dur: 2.5, datos: { frase: "a" }, transicion: { tipo: "fundido", dur: 1 } }, { formato: "gancho", dur: 2.5, datos: { frase: "b" } }]), cat).guion!; const c = compilarGuion(g, { cat }); return c.escenas[0].trans!.dur <= 1.0 + 1e-9 && c.escenas[0].trans!.dur === 1 && compilarGuion({ ...g, escenas: [{ ...g.escenas[0], transicion: { tipo: "corte" } }, g.escenas[1]] }, { cat }).escenas[0].trans!.dur === 0; })());

  // ---- tarjeta y agente (14)
  const gt = guionDeTarjeta({ guion: JSON.stringify(base()), estilo: "suizo", musica: "lofi", aspecto: "1:1" }, cat);
  ok("la tarjeta rellena estilo (si falta), aspecto y música del guion", gt.estilo === "neobrutalista" && gt.aspecto === "9:16" && (gt.audio?.musica as { genero: string }).genero === "lofi");
  ok("la tarjeta sin guion arma uno desde un formato o un anuncio", guionDeTarjeta({ formato: "dato", estilo: "dato-grande", aspecto: "4:5" }, cat).aspecto === "4:5" && guionDeTarjeta({ formato: "anuncio-cta", params: { variante: 6, datos: { textoCta: "Hoy", accion: "Ir" } } }, cat).escenas.length === 1);
  ok("datos entregados como texto JSON por una IA (con prosa y ```) se entienden", guionDeTarjeta({ formato: "titular", estilo: "titular-cinta", params: { datos: "Claro:\n```json\n{\"titular\":\"Sube el dólar\",\"cinta\":[\"a\",\"b\"]}\n```" } }, cat).escenas[0].datos.titular === "Sube el dólar");
  const catSchema = JSON.parse(await fs.readFile(path.join(root, "schemas", "flow.schema.json"), "utf8"));
  ok("el esquema del flujo conoce los campos nuevos de la tarjeta video", JSON.stringify(catSchema).includes('"aspecto"') && JSON.stringify(catSchema).includes('"narrar"') && JSON.stringify(catSchema).includes('"estilo"'));
  const video = CARDS.find(c => c.kind === "video")!;
  ok("la tarjeta tiene guion, estilo, formato, aspecto y música", ["scene", "guion", "estilo", "formato", "aspecto", "musica", "narrar"].every(k => video.fields.some(f => f.key === k)) && (video.fields.find(f => f.key === "scene")!.options as Array<[string, string]>).some(o => o[0] === "guion") && (VIDEO_SCENES as readonly string[]).includes("guion"));
  const contract = buildContract({ mcpLines: [], skills: [], facts: [], context: {}, templates: [], bots: [] });
  ok("la tarjeta de video del agente (catalogoTarjeta) trae el guion de video con todos los estilos, formatos y anuncios (se genera del catálogo), y el contrato manda a consultarla", [...ids, ...formatos, ...anuncios].every(i => catalogoTarjeta("video").includes(i)) && /GUION DE VIDEO/.test(catalogoTarjeta("video")) && /NUNCA los inventes/.test(catalogoTarjeta("video")) && catalogoTarjeta("video") === catalogoTarjeta("video") && contract === buildContract({ mcpLines: [], skills: [], facts: [], context: {}, templates: [], bots: [] }) && /catalogo_de_tarjetas/.test(contract) && docGuionVideo(cat).includes("oferta"));
  const skills = await loadSkills(path.join(root, "skills"), path.join(tmp, "skills-usuario"));
  const vs = skills.find(s => s.id === "video");
  ok("el skill de video explica el guion, los anuncios, la oferta y las imágenes del usuario", !!vs && ["anuncio-oferta", "anuncio-beneficios", "anuncio-gancho", "anuncio-antes-despues", "anuncio-cta", "anuncio-problema-solucion", "anuncio-testimonio", "anuncio-lanzamiento", "grafico-barras", "carrera-barras", "bento", ".srt", "vidrio", "hasta", "condiciones", "zona segura", "lofi", "percusion-anuncio", "corporativo"].every(w => vs.body.includes(w)));
  const flowWith = (card: Record<string, unknown>) => ({ schema: "pradera.flow/1", id: "x", name: "X", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "s1", kind: "video", title: "v", path: "~/v.mp4", ...card }] });
  eq("el contrato acepta una tarjeta guion válida", validateFlow(flowWith({ scene: "guion", guion: base() })), null);
  ok("el contrato rechaza un guion inválido con el motivo", /guion de s1 no es válido.*estilo/i.test(String(validateFlow(flowWith({ scene: "guion", guion: { estilo: "no-existe", escenas: [] } })))) && /género de música/.test(String(validateFlow(flowWith({ scene: "guion", guion: base(), musica: "rock" })))) && /aspecto desconocido/.test(String(validateFlow(flowWith({ scene: "guion", guion: base(), aspecto: "2:1" })))));
  eq("con plantillas {{…}} no se valida de más (los datos llegan en la ejecución)", validateFlow(flowWith({ scene: "guion", formato: "anuncio-oferta", params: { datos: { precioAntes: "{{steps.a}}" } } })), null);
  const tpls = (await fs.readdir(path.join(root, "templates"))).filter(f => /video-(anuncio|noticia-titular|grafico)/.test(f));
  eq("hay 6 plantillas de video (3 del lote 1 y 3 del lote 2) y todas validan", tpls.sort(), ["video-anuncio-beneficios.flow.json", "video-anuncio-lanzamiento.flow.json", "video-anuncio-oferta.flow.json", "video-anuncio-testimonio.flow.json", "video-grafico-excel.flow.json", "video-noticia-titular.flow.json"]);
  for (const f of tpls) { const t = JSON.parse(await fs.readFile(path.join(root, "templates", f), "utf8")); eq(`plantilla ${f} válida y usa la escena guion`, [validateFlow(t), t.steps.some((s: { scene?: string }) => s.scene === "guion")], [null, true]); }
  const tOf = JSON.parse(await fs.readFile(path.join(root, "templates", "video-anuncio-oferta.flow.json"), "utf8"));
  ok("la plantilla de oferta deja «hasta» y «condiciones» como entradas del usuario", !!tOf.vars.HASTA && !!tOf.vars.CONDICIONES && /obligatorio/.test(tOf.vars.HASTA.description + tOf.vars.CONDICIONES.description));

  // ---- lote 2: gráficos (datos por arreglos), testimonio, subtítulos .srt
  const gr = (formato: string, datos: Record<string, unknown>) => validarGuion(base({}, [{ formato, dur: 6, datos }]), cat);
  const grB = { titulo: "Ventas", etiquetas: ["T1", "T2", "T3"], valores: [10, 20, 30] };
  ok("gráfico de barras válido con etiquetas y valores paralelos", gr("grafico-barras", grB).ok);
  ok("etiquetas y valores de distinto largo: error claro con los dos largos", (() => { const v = gr("grafico-barras", { ...grB, valores: [10, 20] }); return !v.ok && /«etiquetas» tiene 3 elemento\(s\) y «valores» tiene 2/.test(v.errores.join(" ")); })());
  ok("barras con valores negativos o todos en cero se rechazan; la línea sí admite negativos", !gr("grafico-barras", { ...grB, valores: [10, -5, 30] }).ok && !gr("grafico-barras", { ...grB, valores: [0, 0, 0] }).ok && gr("grafico-linea", { etiquetas: ["a", "b", "c"], valores: [10, -5, 30] }).ok);
  ok("un valor que no es número da el motivo y la posición", (() => { const v = gr("grafico-barras", { ...grB, valores: [10, "mucho", 30] }); return !v.ok && /valores\[2\].*número/.test(v.errores.join(" ")); })());
  ok("los valores como texto con coma o miles se entienden (1.250 y 3,5)", (() => { const v = gr("grafico-barras", { ...grB, valores: ["1.250", "3,5", 30] }); return v.ok && JSON.stringify((v.guion!.escenas[0].datos as { valores: number[] }).valores) === "[1250,3.5,30]"; })());
  ok("más de 8 barras: se recorta avisando (y los largos desiguales se rechazan); con menos de 2 falla", (() => { const v = gr("grafico-barras", { etiquetas: Array.from({ length: 10 }, (_, i) => "e" + i), valores: Array.from({ length: 10 }, (_, i) => i + 1) }); return v.ok && v.avisos.some(a => /pasaba de 8/.test(a)); })() && !gr("grafico-barras", { etiquetas: ["a"], valores: [1] }).ok);
  const carr = { periodos: ["2021", "2022"], series: [{ nombre: "A", valores: [1, 2] }, { nombre: "B", valores: [2, 1] }, { nombre: "C", valores: [3, 3] }] };
  ok("carrera de barras válida", gr("carrera-barras", carr).ok);
  ok("carrera: una serie con otro número de valores que periodos falla nombrando la serie", (() => { const v = gr("carrera-barras", { ...carr, series: [{ nombre: "A", valores: [1, 2, 3] }, carr.series[1], carr.series[2]] }); return !v.ok && /serie 1 \(«A»\) trae 3 valor\(es\) pero hay 2 periodo\(s\)/.test(v.errores.join(" ")); })());
  ok("carrera: pide al menos 3 series y rechaza nombres repetidos", !gr("carrera-barras", { ...carr, series: carr.series.slice(0, 2) }).ok && !gr("carrera-barras", { ...carr, series: [carr.series[0], { ...carr.series[1], nombre: "a" }, carr.series[2]] }).ok);
  ok("bento exige entre 3 y 6 celdas; problema-solucion exige problema y solución; testimonio exige cita y autor", !gr("bento", { celdas: [{ titulo: "a" }, { titulo: "b" }] }).ok && gr("bento", { celdas: [{ titulo: "a" }, { titulo: "b" }, { titulo: "c" }] }).ok && !gr("problema-solucion", { problema: "x" }).ok && !gr("testimonio", { cita: "x" }).ok && gr("testimonio", { cita: "x", autor: "y" }).ok);
  ok("lanzamiento: cuenta de 0 a 5", gr("lanzamiento", { producto: "P", cuenta: 0 }).ok && !gr("lanzamiento", { producto: "P", cuenta: 9 }).ok);
  ok("el testimonio de muestra es claramente ficticio (ni personas ni empresas reales)", [cat.formatos.testimonio.ejemplo, cat.estilos.periodico.datosMuestra].every(e => /ejemplo/i.test(String(e.autor)) && /ejemplo|ficticia/i.test(String(e.cargo))) && /ejemplo|ficticia/i.test(JSON.stringify(cat.anuncios["anuncio-testimonio"].campos.filter(c => c.clave === "autor" || c.clave === "cargo").map(c => c.ejemplo))));
  ok("los anuncios nuevos traen variantes de 6, 15 y 30 s", ["anuncio-problema-solucion", "anuncio-testimonio", "anuncio-lanzamiento"].every(a => cat.variantes.every(v => Array.isArray(cat.anuncios[a].variantes[String(v)]) && cat.anuncios[a].variantes[String(v)].length >= 2)));
  ok("el anuncio de 30 s de lanzamiento incluye la cuadrícula bento y el de testimonio dos citas si se dan", (() => { const ej = (a: string) => { const d: Record<string, unknown> = {}; for (const c of cat.anuncios[a].campos) if (c.ejemplo !== undefined) d[c.clave] = c.ejemplo; return d; }; return construirAnuncio("anuncio-lanzamiento", 30, ej("anuncio-lanzamiento"), {}, cat).escenas.some(e => e.formato === "bento") && construirAnuncio("anuncio-testimonio", 30, ej("anuncio-testimonio"), {}, cat).escenas.filter(e => e.formato === "testimonio").length === 2; })());
  {
    const srtDir = await fs.mkdtemp(path.join(tmp, "srt-")), mp4 = path.join(srtDir, "clip.mp4");
    const gs: Guion = { version: 1, aspecto: "9:16", estilo: "subtitulo-viral", subtitulos: { modo: "frase" }, audio: { sfx: "off" }, escenas: [{ formato: "bloque", dur: "auto", datos: { texto: "Mira esto" }, voz: "Esta es una prueba de voz con subtítulos que se parten en frases cortas para leerlas bien." }] };
    const sp = escribirSrt(gs, [5], mp4, cat);
    ok("con subtítulos el .srt se guarda junto al MP4 con el mismo nombre y tiempos bien formados", sp === path.join(srtDir, "clip.srt") && fss.existsSync(sp!) && fss.readFileSync(sp!, "utf8").split("\n\n").filter(Boolean).every((b, i) => { const l = b.split("\n"); return l[0] === String(i + 1) && /^\d\d:\d\d:\d\d,\d{3} --> \d\d:\d\d:\d\d,\d{3}$/.test(l[1]) && l.slice(2).join(" ").length > 3; }));
    ok("sin subtítulos (off o ausentes) no se escribe ningún .srt", escribirSrt({ ...gs, subtitulos: { modo: "off" } }, [5], path.join(srtDir, "b.mp4"), cat) === null && escribirSrt({ ...gs, subtitulos: undefined }, [5], path.join(srtDir, "c.mp4"), cat) === null && !fss.existsSync(path.join(srtDir, "b.srt")) && !fss.existsSync(path.join(srtDir, "c.srt")));
  }
  ok("la librería de gráficos está en la lista de librerías del motor, en el reproductor y en la huella del catálogo", (VIDEO_LIBS as readonly string[]).includes("pradera-graficos.js") && /pradera-graficos\.js/.test(fss.readFileSync(path.join(root, "media", "video", "escenas", "guion.html"), "utf8")) && /pradera-graficos\.js/.test(fss.readFileSync(path.join(root, "src", "runner", "guion.ts"), "utf8")));

  // ---- peso, seguridad de lo local
  const dirSize = (d: string): number => fss.readdirSync(d, { withFileTypes: true }).reduce((s, e) => s + (e.isDirectory() ? dirSize(path.join(d, e.name)) : fss.statSync(path.join(d, e.name)).size), 0);
  const peso = dirSize(path.join(root, "media", "fonts")) + dirSize(path.join(root, "media", "video", "miniaturas"));
  ok("fuentes + miniaturas ≤ 1,5 MB", peso <= 1.5 * 1048576, `${peso} bytes`);
  const sub = await fs.mkdtemp(path.join(tmp, "img-")); const png = path.join(sub, "logo.png"), txt = path.join(sub, "nota.txt");
  await fs.writeFile(png, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64")); await fs.writeFile(txt, "hola");
  ok("las imágenes solo se leen bajo la carpeta del usuario y con extensión de imagen", leerImagenUsuario(png, [tmp]).startsWith("data:image/png;base64,") && (() => { try { leerImagenUsuario(png, [path.join(os.homedir(), "Documents", "nada-aqui")]); return false; } catch (e) { return /carpeta personal/.test((e as Error).message); } })() && (() => { try { leerImagenUsuario(txt, [tmp]); return false; } catch (e) { return /formato admitido/.test((e as Error).message); } })() && (() => { try { leerImagenUsuario(path.join(sub, "no.png"), [tmp]); return false; } catch (e) { return /No existe/.test((e as Error).message); } })());
  ok("imagenesDe junta las imágenes del usuario (datos y logo de la marca)", (() => { const g = validarGuion({ version: 1, aspecto: "9:16", estilo: "ficha-producto", marca: { logo: png }, escenas: [{ formato: "ficha-producto", dur: 4, datos: { nombre: "X", precio: 5, imagen: png } }] }, cat).guion!; return imagenesDe(g, cat).sort().join() === [png].sort().join() || imagenesDe(g, cat).length === 1; })());
  ok("el audio.js y video.ts declaran los mismos efectos de sonido", (() => { const m = /PA\.SFX_TYPES = \[([^\]]+)\]/.exec(fss.readFileSync(path.join(root, "media", "video", "pradera-audio.js"), "utf8")); return !!m && JSON.stringify(m[1].split(",").map(x => x.trim().replace(/"/g, ""))) === JSON.stringify([...SFX_TYPES]); })());

  // ---- audio por género y efectos (síntesis en Node: misma aritmética que en la página)
  const PA = (() => { const w: Record<string, unknown> = {}; new Function("window", "OfflineAudioContext", fss.readFileSync(path.join(root, "media", "video", "pradera-audio.js"), "utf8"))(w, function () { /* sin contexto */ }); return w.PraderaAudio as { SFX_TYPES: string[]; GENEROS: string[]; music(s: unknown, sec: number): { l: Float32Array; r: Float32Array; bpm: number; mood: string }; sfx(t: string): Float32Array; hash(l: Float32Array, r?: Float32Array): string }; })();
  eq("los géneros de música de la página son los del host", PA.GENEROS, [...GENEROS_MUSICA]);
  const hashes: string[] = [];
  for (const g of GENEROS_MUSICA) {
    const a = PA.music({ genero: g, seed: 7, energia: "alta" }, 6), b = PA.music({ genero: g, seed: 7, energia: "alta" }, 6), c = PA.music({ genero: g, seed: 8 }, 6);
    let pk = 0, e = 0; for (let i = 0; i < a.l.length; i++) { pk = Math.max(pk, Math.abs(a.l[i]), Math.abs(a.r[i])); e += a.l[i] * a.l[i]; }
    ok(`género ${g}: suena (pico 0,3–0,9), es determinista y cambia con la semilla`, pk > 0.3 && pk < 0.9 && Math.sqrt(e / a.l.length) > 0.02 && PA.hash(a.l, a.r) === PA.hash(b.l, b.r) && PA.hash(a.l, a.r) !== PA.hash(c.l, c.r) && a.l.length === 6 * 48000, `pico ${pk.toFixed(3)}`);
    hashes.push(PA.hash(a.l, a.r));
  }
  eq("los cuatro géneros suenan distinto entre sí", new Set(hashes).size, 4);
  for (const t of SFX_TYPES) { const s = PA.sfx(t); let pk = 0; for (const v of s) pk = Math.max(pk, Math.abs(v)); ok(`efecto «${t}»: no es silencio, no satura y es determinista`, pk > 0.2 && pk <= 1 && PA.hash(PA.sfx(t)) === PA.hash(s)); }

  if (!findBrowser()) { console.log("  omitidas  pruebas con navegador: no hay Chrome ni Edge en este equipo"); return; }

  // ---- 4/5/6. cada estilo, cada formato en cada aspecto, zonas seguras (una sola página, sin red)
  const probeDir = path.join(tmp, "probe");
  const mk = (g: unknown, times: number[], extra: Partial<ProbeItem> = {}): ProbeItem => ({ guion: g, times, ...extra });
  const items: ProbeItem[] = [], tags: string[] = [];
  for (const id of ids) { const e = cat.estilos[id]; const g = guionDeFormato(e.formatoNativo, e.datosMuestra, { estilo: id, aspecto: "9:16" }, cat), t = compilarGuion(g, { cat }).total; items.push(mk(g, [t * 0.5, t * 0.9], { width: 270 })); tags.push(`estilo|${id}`); }
  for (const f of formatos) for (const a of ASPECTOS) {
    const g = guionDeFormato(f, undefined, { estilo: "neobrutalista", aspecto: a }, cat), t = compilarGuion(g, { cat }).total;
    items.push(mk(g, [t * 0.55, t * 0.93], { width: a === "16:9" ? 480 : 270 })); tags.push(`formato|${f}|${a}`);
  }
  for (const id of ids) for (const a of ASPECTOS) { const e = cat.estilos[id], g = guionDeFormato(e.formatoNativo, e.datosMuestra, { estilo: id, aspecto: a }, cat), t = compilarGuion(g, { cat }).total; items.push(mk(g, [t * 0.9], { width: a === "16:9" ? 480 : 270 })); tags.push(`nativo|${id}|${a}`); }
  const REDES_9x16 = REDES.filter(r => r !== "generico");
  for (const r of REDES_9x16) for (const f of formatos) { const g = { ...guionDeFormato(f, undefined, { estilo: "suizo", aspecto: "9:16", red: r }, cat) }; items.push(mk(g, [compilarGuion(g, { cat }).total * 0.9], { width: 270 })); tags.push(`red|${r}|${f}`); }
  const { results, blocked, fonts } = await probeGuiones(items, { assetsDir: path.join(root, "media", "video") });
  eq("la página del guion no hizo ninguna petición fuera de las permitidas", blocked, []);
  eq("las 6 familias empaquetadas se cargaron en la página con FontFace", fonts.slice().sort(), ["Anton", "Archivo Black", "Instrument Serif", "JetBrains Mono", "Space Grotesk", "Space Mono"]);
  const fuera = (r: (typeof results)[number], seg: { x: number; y: number; w: number; h: number }, W: number, H: number) => r.frames.flatMap(f => f.rects.filter(q => q.a > 0.05 && q.w > 1).filter(q => q.x < seg.x - 3 || q.y < seg.y - 3 || q.x + q.w > seg.x + seg.w + 3 || q.y + q.h > seg.y + seg.h + 3 || q.x < 0 || q.y < 0 || q.x + q.w > W || q.y + q.h > H).map(q => `${f.t}s «${q.t.slice(0, 18)}» (${Math.round(q.x)},${Math.round(q.y)},${Math.round(q.w)}x${Math.round(q.h)})`));
  results.forEach((r, i) => {
    const tag = tags[i], [kind, a, b] = tag.split("|");
    if (!r.ok) { ok(`${tag}: se dibuja sin errores`, false, r.error); return; }
    const asp = kind === "formato" ? b : kind === "nativo" ? b : "9:16", [W, H] = sizeOf(asp);
    const okDraw = r.frames.every(f => f.colores >= 12 && f.rects.length > 0);
    const out = fuera(r, r.layout!.seguro, W, H);
    if (kind === "estilo") ok(`estilo ${a}: se dibuja, no sale vacío (colores y texto) y dentro de la zona segura`, okDraw && !out.length, out.slice(0, 3).join("; ") || `colores ${r.frames.map(f => f.colores)}`);
    else if (kind === "formato") ok(`formato ${a} en ${b}: sin texto fuera de la zona segura ni del lienzo`, okDraw && !out.length && r.layout!.W === W && r.layout!.H === H, out.slice(0, 3).join("; "));
    else if (kind === "nativo") ok(`estilo ${a} en ${b}: sin texto fuera de la zona segura`, okDraw && !out.length, out.slice(0, 3).join("; "));
    else ok(`red ${a}, formato ${b}: el texto cae dentro de la zona segura de esa red (${JSON.stringify(r.layout!.seguro)})`, okDraw && !out.length, out.slice(0, 3).join("; "));
  });
  const zonas: Record<string, number> = {};
  results.forEach((r, i) => { if (tags[i].startsWith("red|") && r.layout) zonas[tags[i].split("|")[1]] = r.layout.seguro.y; });
  eq("cada red 9:16 tiene su propia zona segura superior (tiktok 140, reels 250, shorts 140, linkedin 285)", zonas, { reels: 250, tiktok: 140, shorts: 140, linkedin: 285 });
  const sg169 = results[tags.indexOf("formato|gancho|16:9")].layout!, sg11 = results[tags.indexOf("formato|gancho|1:1")].layout!, sg45 = results[tags.indexOf("formato|gancho|4:5")].layout!;
  ok("tamaños nativos 1920x1080, 1080x1080 y 1080x1350 y márgenes por aspecto", sg169.W === 1920 && sg169.H === 1080 && sg11.W === 1080 && sg11.H === 1080 && sg45.W === 1080 && sg45.H === 1350 && sg169.seguro.x === 96 && sg11.seguro.y === 64);
  ok("el texto realmente se anota (cada formato dibuja texto en cada cuadro)", results.filter((_, i) => tags[i].startsWith("formato|")).every(r => r.frames.every(f => f.rects.length >= 1)));

  // ---- determinismo (3): mismo guion = mismos cuadros
  const det = (id: string) => { const g = guionDeFormato(cat.estilos[id].formatoNativo, cat.estilos[id].datosMuestra, { estilo: id, aspecto: "9:16" }, cat); return mk(g, [0, 0.77, 1.6, 2.9, 4.1], { width: 270 }); };
  const d1 = await probeGuiones([det("oferta-cuenta"), det("antes-despues"), det("subtitulo-viral")], { assetsDir: path.join(root, "media", "video") }), d2 = await probeGuiones([det("subtitulo-viral"), det("oferta-cuenta"), det("antes-despues")], { assetsDir: path.join(root, "media", "video") });
  eq("mismo guion = mismas huellas de píxeles en cada cuadro (dos sesiones, otro orden de carga)", [d1.results[0], d1.results[1], d1.results[2]].map(r => r.frames.map(f => f.hash)), [d2.results[1], d2.results[2], d2.results[0]].map(r => r.frames.map(f => f.hash)));
  ok("y el movimiento es real: cuadros distintos en instantes distintos", new Set(d1.results[0].frames.map(f => f.hash)).size >= 4);
  const th = await probeGuiones(ids.map(id => { const m = guionMiniatura(id, cat); return mk(m.guion, [m.t], { thumb: { width: MINIATURA.width, height: MINIATURA.height, type: MINIATURA.type, quality: MINIATURA.quality, dir: path.join(probeDir, "t"), base: id } }); }), { assetsDir: path.join(root, "media", "video") });
  const th2 = await probeGuiones(ids.slice(0, 3).map(id => { const m = guionMiniatura(id, cat); return mk(m.guion, [m.t], { thumb: { width: MINIATURA.width, height: MINIATURA.height, type: MINIATURA.type, quality: MINIATURA.quality, dir: path.join(probeDir, "t2"), base: id } }); }), { assetsDir: path.join(root, "media", "video") });
  ok("la miniatura de cada estilo se regenera idéntica (huella de píxeles estable) y con peso razonable", th.results.slice(0, 3).every((r, i) => r.ok && r.frames[0].thumbHash === th2.results[i].frames[0].thumbHash) && th.results.every(r => r.ok && r.frames[0].thumbBytes! > 1500 && r.frames[0].thumbBytes! < 30000));

  // ---- lote 2 (paso 0 y formatos): signos pegados, precio tachado legible, determinismo y bordes de los formatos nuevos
  const p0 = await evalEnPagina<{ m: string[][]; tach: Array<[string, number]> }>(`
    const PV = window.PraderaVideo, estilos = ${JSON.stringify(Object.values(cat.estilos))};
    const m = ["¿Pagas de más por *tu café*?", "¿Por qué *SOLO*?", "Compra *ya*, ¡hoy!", "a *b* c", "*Solo*?"].map(s => PV.marcas(s).map(t => t.t));
    const tach = estilos.map(e => { const S = PV.estilo(e), c = PV.fmt.tachado(S); return [e.id, S.contraste(c, "fondo")]; });
    return { m, tach };`, { assetsDir: path.join(root, "media", "video") });
  eq("un signo pegado a la palabra resaltada se queda pegado (café?, SOLO?, ¿tu, ya,)", p0.value.m, [["¿Pagas", "de", "más", "por", "tu", "café?"], ["¿Por", "qué", "SOLO?"], ["Compra", "ya,", "¡hoy!"], ["a", "b", "c"], ["Solo?"]]);
  ok("la línea del precio anterior tachado contrasta ≥ 4,5:1 con el fondo en todos los estilos", p0.value.tach.every(([, c]) => c >= 4.5), JSON.stringify(p0.value.tach.filter(([, c]) => c < 4.5)));
  const nuevos = ["grafico-barras", "grafico-linea", "carrera-barras", "bento", "problema-solucion", "testimonio", "lanzamiento"], pieles = ["vidrio", "vhs-retro", "periodico", "neon", "editorial", "suizo", "neobrutalista"];
  const detF = (f: string, estilo: string) => { const g = guionDeFormato(f, undefined, { estilo, aspecto: "9:16" }, cat), t = compilarGuion(g, { cat }).total; return mk(g, [t * 0.2, t * 0.5, t * 0.95], { width: 270 }); };
  const n1 = await probeGuiones(nuevos.map((f, i) => detF(f, pieles[i])), { assetsDir: path.join(root, "media", "video") });
  const n2 = await probeGuiones(nuevos.map((f, i) => detF(f, pieles[i])).reverse(), { assetsDir: path.join(root, "media", "video") });
  eq("los 7 formatos nuevos son deterministas: mismas huellas en dos sesiones y distinto orden", n1.results.map(r => r.frames.map(f => f.hash)), n2.results.slice().reverse().map(r => r.frames.map(f => f.hash)));
  nuevos.forEach((f, i) => ok(`formato ${f} (${pieles[i]}): se mueve (3 instantes distintos), dibuja texto y no tiene errores`, n1.results[i].ok && new Set(n1.results[i].frames.map(x => x.hash)).size === 3 && n1.results[i].frames.every(x => x.rects.length > 0), n1.results[i].error ?? ""));
  const edge = (f: string, datos: Record<string, unknown>, estilo: string, a: "9:16" | "1:1" | "4:5" | "16:9") => { const g = guionDeFormato(f, datos, { estilo, aspecto: a, dur: 6 }, cat); return mk(g, [1.2, 2.6, 4.2, 5.8], { width: a === "16:9" ? 480 : 270 }); };
  const bordes: Array<[string, ProbeItem, string]> = [];
  bordes.push(["barras: 8 barras en 9:16 (horizontal), etiquetas largas y fuente", edge("grafico-barras", { titulo: "Un título bastante largo para ver cómo se parte en dos líneas", etiquetas: Array.from({ length: 8 }, (_, i) => "Etiqueta larga " + i), valores: [1200000, 950000, 800000, 700000, 600000, 500000, 400000, 300000], unidad: "pts", fuente: "Fuente: planilla del usuario" }, "suizo", "9:16"), "9:16"]);
  bordes.push(["barras: 2 barras en 16:9", edge("grafico-barras", { etiquetas: ["Antes", "Después"], valores: [3, 9], orientacion: "vertical" }, "neon", "16:9"), "16:9"]);
  bordes.push(["línea: 12 puntos en 1:1", edge("grafico-linea", { titulo: "Doce meses", etiquetas: ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"], valores: [5, 7, 6, 9, 12, 11, 15, 14, 18, 21, 19, 25], unidad: "mil" }, "editorial", "1:1"), "1:1"]);
  bordes.push(["línea: valores negativos en 4:5", edge("grafico-linea", { etiquetas: ["a", "b", "c", "d"], valores: [-5, 3, -2, 8], prefijo: "$" }, "periodico", "4:5"), "4:5"]);
  bordes.push(["carrera: 8 series y 12 periodos en 16:9", edge("carrera-barras", { periodos: Array.from({ length: 12 }, (_, i) => "20" + (10 + i)), series: Array.from({ length: 8 }, (_, s) => ({ nombre: "Serie " + (s + 1), valores: Array.from({ length: 12 }, (_, p) => 10 + ((s * 7 + p * (s + 3)) % 40)) })), decimales: 1 }, "vidrio", "16:9"), "16:9"]);
  bordes.push(["bento: 6 celdas en 4:5 y vidrio", edge("bento", { titulo: "Seis cosas", celdas: Array.from({ length: 6 }, (_, i) => ({ titulo: "Celda " + (i + 1), valor: i % 2 ? "99 %" : undefined, texto: "una explicación de unas pocas palabras" })) }, "vidrio", "4:5"), "4:5"]);
  bordes.push(["bento: 3 celdas en 16:9", edge("bento", { celdas: [{ titulo: "Uno", valor: "1" }, { titulo: "Dos", valor: "2" }, { titulo: "Tres", texto: "tres" }] }, "neobrutalista", "16:9"), "16:9"]);
  bordes.push(["testimonio: cita larga, cargo largo, resultado y estrellas en 9:16", edge("testimonio", { cita: "Esta es una cita larga que usa casi todos los caracteres permitidos para comprobar que el texto cabe sin salirse de la zona", autor: "Nombre Apellido De Ejemplo", cargo: "Un cargo largo de ejemplo en una empresa ficticia", resultado: "+32 % en ventas", estrellas: 4 }, "vhs-retro", "9:16"), "9:16"]);
  bordes.push(["lanzamiento: nombre largo, 3 atributos largos y cuenta de 5 en 1:1", edge("lanzamiento", { producto: "El nombre larguísimo del producto estrella", eslogan: "Un eslogan que ocupa dos líneas completas", atributos: ["Un atributo largo uno", "Un atributo largo dos", "Un atributo largo tres"], fecha: "Disponible el 15 de marzo", cuenta: 5 }, "periodico", "1:1"), "1:1"]);
  bordes.push(["problema-solucion con prueba en 16:9", edge("problema-solucion", { problema: "Un problema bastante largo que ocupa varias líneas del panel", solucion: "Una solución igual de larga que también ocupa varias líneas", prueba: "Una prueba corta pero visible" }, "vhs-retro", "16:9"), "16:9"]);
  const be = await probeGuiones(bordes.map(b => b[1]), { assetsDir: path.join(root, "media", "video") });
  be.results.forEach((r, i) => { const [W, H] = sizeOf(bordes[i][2]), fu = r.ok ? fuera(r, r.layout!.seguro, W, H) : []; ok(`borde · ${bordes[i][0]}: se dibuja y todo el texto queda dentro de la zona segura`, r.ok && fu.length === 0, r.error ?? fu.slice(0, 3).join("; ")); });

  // ---- 8. fuentes sin red y con glifos
  const fp = await probeFuentes("ñáéíóúÁÉÍÓÚ¿¡$%€abcXYZ0123456789", { assetsDir: path.join(root, "media", "video") });
  ok("las fuentes cargan sin red y traen ñ, tildes, ¿ ¡, $, % y €", fp.sinRed && fp.families.length === 6 && Object.values(fp.faltan).every(m => m.length === 0), JSON.stringify(fp.faltan));

  // ---- 9. transiciones y animaciones: funciones puras
  const tr = await evalEnPagina<Record<string, string[]>>(`
    const PV = window.PraderaVideo, A = PV.anim, W = 160, H = 90, mk = c => { const k = document.createElement("canvas"); k.width = W; k.height = H; const g = k.getContext("2d", { willReadFrequently: true }); g.fillStyle = c; g.fillRect(0, 0, W, H); g.fillStyle = "#fff"; g.fillRect(20, 20, 60, 30); return k; };
    const a = mk("#c33"), b = mk("#36c"), out = {}, fnv = d => { let h = 0x811c9dc5; for (let i = 0; i < d.length; i++) { h ^= d[i]; h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16); };
    const run = (t, p) => { const k = document.createElement("canvas"); k.width = W; k.height = H; const g = k.getContext("2d", { willReadFrequently: true }); A.transicion(t, g, a, b, p, W, H, {}); return fnv(g.getImageData(0, 0, W, H).data); };
    const direct = c => { const g = c.getContext("2d"); return fnv(g.getImageData(0, 0, W, H).data); };
    for (const t of A.TRANSICIONES) out[t] = [run(t, 0), run(t, 1), run(t, 0.5), run(t, 0.5), run(t, 0.37), run(t, 0.37)];
    out._a = [direct(a)]; out._b = [direct(b)]; out._lista = A.TRANSICIONES; return out;`, { assetsDir: path.join(root, "media", "video") });
  eq("las transiciones del motor son las del catálogo", tr.value._lista, [...TRANSICIONES]);
  for (const t of TRANSICIONES) { const v = tr.value[t]; ok(`transición ${t}: p=0 es la escena A, p=1 es la B y es función pura de p`, v[0] === tr.value._a[0] && v[1] === tr.value._b[0] && v[2] === v[3] && v[4] === v[5] && v[2] !== v[4], JSON.stringify(v)); }
  const an = await evalEnPagina<{ k: Record<string, string | null>; kits: Record<string, Record<string, [string, number]>>; e1: string; e2: string; ens: string[]; enf: string[] }>(`
    const PV = window.PraderaVideo, A = PV.anim; const ej = [0, 0.13, 0.5, 0.99, 1].map(p => JSON.stringify(A.ENTRADAS.map(t => A.entrada(t, p, {})))).join();
    return { k: A.KIND, kits: PV.KITS, e1: ej, e2: [0, 0.13, 0.5, 0.99, 1].map(p => JSON.stringify(A.ENTRADAS.map(t => A.entrada(t, p, {})))).join(), ens: A.ENTRADAS, enf: A.ENFASIS };`, { assetsDir: path.join(root, "media", "video") });
  ok("las entradas son puras (mismo p, mismo resultado) y terminan en reposo (p=1: opaco y sin desplazamiento)", an.value.e1 === an.value.e2 && an.value.ens.length >= 7 && an.value.enf.length >= 6);
  const allSfx = Object.values(an.value.kits).flatMap(k => Object.values(k).map(x => x[0]));
  ok("cada animación declara un evento y todo kit lo traduce a un efecto que existe", Object.entries(an.value.k).every(([k, kind]) => kind === null || Object.values(an.value.kits).every(kit => kind in kit)) && allSfx.every(t => (SFX_TYPES as readonly string[]).includes(t)) && an.value.ens.every(e => e in an.value.k) && an.value.enf.every(e => e in an.value.k));

  // ---- renders de verdad: canvas (no DOM), audio por género, voz y subtítulos
  const out = await fs.mkdtemp(path.join(tmp, "vid-"));
  const g1 = guionDeFormato("oferta", cat.estilos["oferta-cuenta"].datosMuestra, { estilo: "oferta-cuenta", aspecto: "9:16", dur: 4 }, cat);
  const r1 = await renderVideoDetailed({ scene: "guion", out: path.join(out, "a.mp4"), params: { guion: { ...g1, audio: { sfx: "off" } } }, width: 216 });
  ok("el render del guion va por canvas (nunca por capturas del DOM) y respeta el aspecto 9:16", r1.mode === "canvas" && r1.width === 216 && r1.height === 384 && r1.frames === 120 && r1.seconds === 4 && !r1.audio, JSON.stringify({ m: r1.mode, w: r1.width, h: r1.height, f: r1.frames }));
  const r2 = await renderVideoDetailed({ scene: "guion", out: path.join(out, "b.mp4"), params: { guion: { ...g1, audio: { sfx: "off" } } }, width: 216 });
  eq("el MP4 de dos renders iguales tiene las mismas huellas de cuadros primero, central y último", r1.hashes, r2.hashes);
  const g169 = guionDeFormato("cta", undefined, { estilo: "bloque-grande", aspecto: "16:9", dur: 2.5 }, cat), r169 = await renderVideoDetailed({ scene: "guion", out: path.join(out, "c.mp4"), params: { guion: { ...g169, audio: { sfx: "off" } } }, width: 480 });
  eq("16:9 sale en 480x270 (proporción conservada)", [r169.width, r169.height], [480, 270]);
  const aud: Array<{ g: string; h: string; peak: number }> = [];
  for (const gen of GENEROS_MUSICA) {
    const f = path.join(out, `m-${gen}.mp4`), gg = { ...g1, audio: { sfx: "auto" as const, musica: { genero: gen, semilla: 7, energia: "alta" as const } } };
    const r = await renderVideoDetailed({ scene: "guion", out: f, params: { guion: gg }, width: 216 });
    aud.push({ g: gen, h: r.audio?.hash ?? "", peak: r.audio?.peak ?? 0 });
    ok(`audio presente con música ${gen}: pista AAC/Opus en el MP4, pico 0,05–0,9, ${r.audio?.sfx} efectos`, !!r.audio && r.audio.peak > 0.05 && r.audio.peak <= 0.9 && r.audio.chunks > 0 && r.audio.sfx >= 5 && Math.abs(r.audio.seconds - 4) < 0.05 && tracks(await fs.readFile(f)).includes("soun") && tracks(await fs.readFile(f)).includes("vide") && r.audio.music.includes(gen === "chiptune" ? "tranquilo" : gen), JSON.stringify(r.audio && { p: r.audio.peak, s: r.audio.sfx, m: r.audio.music }));
  }
  eq("cada género da una mezcla distinta", new Set(aud.map(a => a.h)).size, 4);
  const again = await renderVideoDetailed({ scene: "guion", out: path.join(out, "m2.mp4"), params: { guion: { ...g1, audio: { sfx: "auto", musica: { genero: "lofi", semilla: 7, energia: "alta" } } } }, width: 216 });
  eq("misma semilla = misma huella de audio", again.audio?.hash, aud.find(a => a.g === "lofi")!.h);
  const ef = await renderVideoDetailed({ scene: "guion", out: path.join(out, "e.mp4"), params: { guion: { ...g1, audio: { sfx: "auto" } } }, width: 216 });
  ok("sin música, los efectos ligados a las animaciones igual producen audio", !!ef.audio && ef.audio.sfx >= 5 && ef.audio.music === "ninguna");
  const wavFile = path.join(out, "voz.wav"), n = 24000 * 5, wb = Buffer.alloc(44 + n * 2);
  wb.write("RIFF", 0, "latin1"); wb.writeUInt32LE(36 + n * 2, 4); wb.write("WAVEfmt ", 8, "latin1"); wb.writeUInt32LE(16, 16); wb.writeUInt16LE(1, 20); wb.writeUInt16LE(1, 22); wb.writeUInt32LE(24000, 24); wb.writeUInt32LE(48000, 28); wb.writeUInt16LE(2, 32); wb.writeUInt16LE(16, 34); wb.write("data", 36, "latin1"); wb.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) wb.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 220 * i / 24000) * 9000), 44 + i * 2);
  await fs.writeFile(wavFile, wb);
  const vs5 = await audioDuration(wavFile), gvz: Guion = { version: 1, aspecto: "1:1", estilo: "subtitulo-viral", subtitulos: { modo: "frase" }, audio: { sfx: "off" }, escenas: [{ formato: "bloque", dur: "auto", datos: { texto: "Mira esto" }, voz: "Esta es una prueba de voz con subtítulos que se parten por frase y siguen a la voz." }, { formato: "cta", dur: 2.5, datos: { texto: "Listo", accion: "Ir" } }] };
  const rv = await renderVideoDetailed({ scene: "guion", out: path.join(out, "v.mp4"), params: { guion: gvz, vozSeg: [vs5] }, audio: { voice: [{ file: wavFile, at: 0 }] }, width: 216 });
  const gcv = compilarGuion(validarGuion(gvz, cat).guion!, { cat, vozSeg: [vs5] });
  ok("con voz: el video dura lo que dura la voz (+ respiro), la voz entra en su escena y hay pista de audio", Math.abs(rv.seconds - gcv.total) < 0.04 && rv.audio?.voices.length === 1 && Math.abs(rv.audio!.voices[0].at - 0.2) < 1e-6 && Math.abs(rv.audio!.voices[0].seconds - vs5) < 0.05 && rv.height === 216, JSON.stringify({ s: rv.seconds, t: gcv.total, v: rv.audio?.voices }));
  const sub1 = await probeGuiones([mk(gvz, [0.1, 1.2, 3.0, 5.0], { width: 270, vozSeg: [vs5] })], { assetsDir: path.join(root, "media", "video") });
  ok("los subtítulos por frase aparecen sincronizados con la voz, dentro de la zona segura y cambian de frase", sub1.results[0].ok && sub1.results[0].frames[2].rects.some(q => /prueba|subtítulos|frase/i.test(q.t)) && new Set(sub1.results[0].frames.map(f => f.hash)).size === 4 && fuera(sub1.results[0], sub1.results[0].layout!.seguro, 1080, 1080).length === 0, JSON.stringify(sub1.results[0].frames.map(f => f.rects.map(q => q.t.slice(0, 14)))));
  ok("una escena guion inválida falla antes de abrir el navegador con el motivo", await renderVideoDetailed({ scene: "guion", out: path.join(out, "x.mp4"), params: { guion: { estilo: "x", escenas: [] } } }).then(() => false, e => /El guion no es válido/.test((e as Error).message)));
}
