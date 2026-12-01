/**
 * Pruebas del lote 0.18.0 (las llama test/harness.ts): «Imagen local» (con un ejecutable FALSO; la prueba contra el sd-cli real es opcional),
 * Variable guardada, Convertir datos, Comprimir/descomprimir (zip-slip y bombas) y Cifrado y firmas.
 * Nada sale a internet ni se instala nada.
 */
import * as fs from "node:fs/promises";
import * as fsSync from "node:fs";
import * as path from "node:path";
import * as crypto from "node:crypto";
import * as http from "node:http";
import JSZip from "jszip";
import { validateFlow, MODULE_CATALOG } from "../src/agent/contract";
import { CARDS, newStep } from "../src/catalog";
import { generateLocalImage, normalizeLocalImage, buildArgs, missingLocalImage, cfgFromSettings, imageStats, PRESETS, type LocalImageCfg } from "../src/runner/imagelocal";
import { runVar } from "../src/runner/almacen";
import { csvToJson, jsonToCsv, xmlToJson, yamlToJson, jsonToYaml, convertir, sniffDelimiter } from "../src/runner/convertir";
import { zipFiles, unzip, unsafeEntryName } from "../src/runner/comprimir";
import { hashOf, hmacOf, sameSignature, b64enc, b64dec, encryptText, decryptText, encryptBytes, decryptBytes, DECRYPT_FAIL } from "../src/runner/cripto";
import { FlowRunner } from "../src/runner/engine";
import { Accounts } from "../src/runner/accounts";
import { WebhookServer, hookUrl, type HookRequest } from "../src/runner/webhook";
import { SERVICES } from "../src/services";
import { validarGuion, catalogo } from "../src/runner/guion";
import { EventEmitter, config } from "./vscode-stub";
import type { Bot, FlowTemplate, RunRecord, Step } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const rej = async (p: Promise<unknown>) => { try { await p; return ""; } catch (e) { return e instanceof Error ? e.message : String(e); } };
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const IA_LOCAL = process.env.PRADERA_IA_LOCAL ?? path.join(require("node:os").homedir(), "ia-local");
const REAL_EXE = path.join(IA_LOCAL, "sd", "sd-cli.exe");

// un guion de Node que hace de sd-cli: revisa los argumentos y escribe un PNG
const FAKE_SD = `
const fs = require("node:fs"), path = require("node:path");
const a = process.argv.slice(2), get = k => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
const out = get("-o"), prompt = get("-p") || "", dir = path.dirname(out);
fs.writeFileSync(path.join(dir, "argv.json"), JSON.stringify(a));
fs.appendFileSync(path.join(dir, "orden.log"), "inicio " + Date.now() + "\\n");
const png = () => Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]), Buffer.alloc(120, 7)]);
const done = (code) => { fs.appendFileSync(path.join(dir, "orden.log"), "fin " + Date.now() + "\\n"); process.exit(code); };
if (!get("--diffusion-model") || !get("--llm") || !get("--vae")) { console.error("faltan modelos"); process.exit(9); }
if (prompt.includes("FALLA")) { console.error("CUDA error: out of memory (simulado)"); process.exit(3); }
if (prompt.includes("NOARCHIVO")) { console.log("listo (pero no escribo nada)"); done(0); }
else if (prompt.includes("CUELGA")) { setInterval(() => {}, 1000); }
else if (prompt.includes("#00ff00")) { fs.writeFileSync(out, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAADAAAAAoCAYAAAC4h3lxAAAAVElEQVR42u3RQQlAIQBEQfHgwRA/hNg/gRjCEF6/HbyIOAsvwLAxzfzfXAyXDwAAAAAAAADgNKCVbzsPAAAAAAAAAAAAPA6ofWznAQAAAAAAAICDW1mejkGvBmIoAAAAAElFTkSuQmCC", "base64")); done(0); }   // collage: sujeto rojo sobre verde plano (PNG real)
else { console.log("generando..."); setTimeout(() => { fs.writeFileSync(out, png()); console.log("guardado"); done(0); }, prompt.includes("LENTO") ? 450 : 20); }
`;

// un zip escrito a mano (método «store») para poder darle nombres que ninguna biblioteca dejaría crear
function crcTable() { const t: number[] = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; }
const CRC = crcTable();
const crc32 = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function rawZip(entries: Array<{ name: string; data?: Buffer }>): Buffer {
  const parts: Buffer[] = [], central: Buffer[] = []; let off = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, "utf8"), data = e.data ?? Buffer.alloc(0), crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26);
    parts.push(lh, name, data);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(off, 42);
    central.push(ch, name); off += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

export async function lote018Tests(ok: Ok, eq: Eq, tmp: string, _root: string) {
  const dir = path.join(tmp, "lote018"); await fs.mkdir(dir, { recursive: true });
  const flow = (...s: Array<Record<string, unknown>>) => ({ schema: "pradera.flow/1", id: "l", name: "L", version: 1, steps: [{ id: "s0", kind: "trigger", title: "i", trigger: "manual" }, ...s.map((x, i) => ({ id: `s${i + 1}`, title: "x", ...x }))] });

  // ================================================================ IMAGEN LOCAL
  console.log("imagen local: ejecutable falso");
  const sd = path.join(dir, "sd"); await fs.mkdir(sd, { recursive: true });
  const script = path.join(sd, "falso-sd.cjs"); await fs.writeFile(script, FAKE_SD);
  const m1 = path.join(sd, "m.gguf"), m2 = path.join(sd, "q.gguf"), m3 = path.join(sd, "v.safetensors");
  for (const f of [m1, m2, m3]) await fs.writeFile(f, "x");
  const cfg: LocalImageCfg = { exe: process.execPath, model: m1, llm: m2, vae: m3, prefixArgs: [script], timeoutS: 30 };
  const out1 = path.join(dir, "img", "uno.png");
  const evil = `a cat"; echo PWNED > "${path.join(dir, "inyectado.txt").replace(/\\/g, "/")}"; & calc.exe $(whoami) --steps 99 -o C:\\pwn.png`;
  const norm = (o: Parameters<typeof normalizeLocalImage>[0]) => normalizeLocalImage(o);
  {
    const n = norm({ prompt: evil, preset: "9:16", seed: 42 });
    const r = await generateLocalImage(cfg, { ...n, out: out1 });
    const argv = JSON.parse(await fs.readFile(path.join(dir, "img", "argv.json"), "utf8")) as string[];
    const rest = argv;                                         // lo que recibió sd-cli (el guion falso ya no cuenta la ruta del propio guion)
    const tmpOut = rest[rest.indexOf("-o") + 1];
    eq("argumentos exactos de sd-cli (formato 9:16 = 720x1280, 4 pasos, cfg 1, extras por defecto)", rest.slice(0, rest.indexOf("-o")), ["--diffusion-model", m1, "--llm", m2, "--vae", m3, "--steps", "4", "--cfg-scale", "1", "-W", "720", "-H", "1280", "-s", "42", "--offload-to-cpu", "--vae-tiling", "-p", evil]);
    ok("el prompt llega como UN solo argumento, sin interpretar: no se creó el archivo «inyectado», no hay un segundo -o ni pasos cambiados", !fsSync.existsSync(path.join(dir, "inyectado.txt")) && rest.filter(x => x === "-o").length === 1 && rest.filter(x => x === "--steps").length === 1);
    ok("escribe a un temporal junto al destino y solo entonces lo renombra: el PNG final existe y el temporal no", fsSync.existsSync(out1) && path.dirname(tmpOut) === path.dirname(out1) && !fsSync.existsSync(tmpOut) && /\.tmp\.png$/.test(tmpOut));
    eq("resultado: archivo, semilla, medidas y pasos", [r.archivo, r.semilla, r.ancho, r.alto, r.pasos, r.ms >= 0], [out1, 42, 720, 1280, 4, true]);
    const r2 = await generateLocalImage(cfg, { ...norm({ prompt: "otra", preset: "1:1" }), out: path.join(dir, "img", "sin-extension") });
    ok("sin semilla elige una al azar y la informa; sin .png se lo agrega", Number.isInteger(r2.semilla) && r2.semilla >= 0 && r2.archivo.endsWith("sin-extension.png") && fsSync.existsSync(r2.archivo));
    eq("presets", Object.entries(PRESETS), [["9:16", [720, 1280]], ["4:5", [864, 1088]], ["1:1", [1024, 1024]], ["16:9", [1280, 720]]]);
    const ex = buildArgs({ ...cfg, prefixArgs: [], extraArgs: ["--clip-on-cpu"] }, { ...n, out: "x.png" });
    ok("las opciones extra de la configuración reemplazan a las de fábrica", ex.includes("--clip-on-cpu") && !ex.includes("--offload-to-cpu"));
  }
  {
    // validaciones: dicen qué campo y qué rango
    const bad = (o: Parameters<typeof normalizeLocalImage>[0]) => { try { norm(o); return ""; } catch (e) { return (e as Error).message; } };
    ok("ancho que no es múltiplo de 16, fuera de rango, pasos 0 o 99, semilla inválida, prompt vacío o gigante, formato desconocido", /múltiplo de 16/.test(bad({ prompt: "x", preset: "custom", width: 770, height: 1024 })) && /entre 256 y 2048/.test(bad({ prompt: "x", preset: "custom", width: 4096, height: 1024 })) && /entre 1 y 50/.test(bad({ prompt: "x", steps: 0 })) && /entre 1 y 50/.test(bad({ prompt: "x", steps: 99 })) && /semilla/.test(bad({ prompt: "x", seed: 1.5 })) && /Falta describir/.test(bad({ prompt: "  " })) && /demasiado larga/.test(bad({ prompt: "x".repeat(5000) })) && /Formato desconocido/.test(bad({ prompt: "x", preset: "3:2" })));
    eq("medidas propias válidas", (({ width, height }) => [width, height])(norm({ prompt: "x", preset: "custom", width: 768, height: 1024 })), [768, 1024]);
    const ext = await rej(generateLocalImage({ ...cfg, extraArgs: ["-p", "otro"] }, { ...norm({ prompt: "x" }), out: path.join(dir, "img", "e.png") }));
    ok("una opción extra que repite una de Pradera (-p) se rechaza antes de lanzar nada", /ya la pone Pradera/.test(ext), ext);
  }
  {
    const c0 = { exe: "", model: "", llm: "", vae: "" };
    const m0 = missingLocalImage(c0);
    ok("configuración vacía: dice las 4 cosas que faltan, con el ajuste de cada una", m0.length === 4 && m0.every(x => /pradera\.localImage\./.test(x)), m0.join("|"));
    const e = await rej(generateLocalImage({ ...cfg, exe: path.join(dir, "no-existe", "sd-cli.exe") }, { ...norm({ prompt: "x" }), out: path.join(dir, "img", "f.png") }));
    ok("falta el ejecutable: error en español que dice qué falta y remite a docs/generacion-local.md", /no encuentro el programa sd-cli/.test(e) && /pradera\.localImage\.exe/.test(e) && /docs\/generacion-local\.md/.test(e), e);
    const e2 = await rej(generateLocalImage({ ...cfg, llm: path.join(dir, "falta.gguf") }, { ...norm({ prompt: "x" }), out: path.join(dir, "img", "f.png") }));
    ok("falta un modelo: lo nombra", /modelo de texto/.test(e2) && /pradera\.localImage\.llm/.test(e2) && !/programa sd-cli/.test(e2), e2);
    eq("cfgFromSettings lee solo los ajustes", cfgFromSettings(k => ({ "localImage.exe": " a ", "localImage.model": "b", "localImage.extraArgs": ["--x"], "localImage.timeoutSeconds": 99 } as Record<string, unknown>)[k]), { exe: "a", model: "b", llm: "", vae: "", extraArgs: ["--x"], timeoutS: 99 });
  }
  {
    const f = await rej(generateLocalImage(cfg, { ...norm({ prompt: "FALLA" }), out: path.join(dir, "img", "fallo.png") }));
    ok("el programa termina con error: se informa el código y lo que escribió, y no queda archivo", /código 3/.test(f) && /out of memory/.test(f) && !fsSync.existsSync(path.join(dir, "img", "fallo.png")), f);
    const g = await rej(generateLocalImage(cfg, { ...norm({ prompt: "NOARCHIVO" }), out: path.join(dir, "img", "nada.png") }));
    ok("termina bien pero sin imagen: error claro", /sin crear una imagen PNG válida/.test(g), g);
    const t0 = Date.now(), tm = await rej(generateLocalImage({ ...cfg, timeoutS: 1 }, { ...norm({ prompt: "CUELGA" }), out: path.join(dir, "img", "cuelga.png") }));
    ok("tiempo máximo: se corta el proceso colgado y el error lo dice", /tardó más de 1 s/.test(tm) && Date.now() - t0 < 20_000, `${tm} ${Date.now() - t0}`);
    const sobras = (await fs.readdir(path.join(dir, "img"))).filter(x => x.endsWith(".tmp.png"));
    eq("no quedan temporales tras los fallos", sobras, []);
  }
  {
    // cola: una a la vez
    const base = path.join(dir, "cola"); await fs.mkdir(base, { recursive: true });
    imageStats.peak = 0;
    const jobs = [1, 2, 3, 4].map(i => generateLocalImage(cfg, { ...norm({ prompt: "LENTO " + i }), out: path.join(base, `c${i}.png`) }));
    await Promise.all(jobs);
    const lines = (await fs.readFile(path.join(base, "orden.log"), "utf8")).trim().split("\n").map(l => l.split(" "));
    const seq = lines.map(l => l[0]).join(",");
    ok("cuatro generaciones pedidas a la vez corren de a una (inicio/fin alternados, nunca dos vivas)", seq === "inicio,fin,inicio,fin,inicio,fin,inicio,fin" && imageStats.peak === 1, `${seq} peak=${imageStats.peak}`);
    ok("y los cuatro PNG existen", [1, 2, 3, 4].every(i => fsSync.existsSync(path.join(base, `c${i}.png`))));
  }

  // la prueba contra el programa real: solo si existe y si la persona la pide
  if (fsSync.existsSync(REAL_EXE) && process.env.PRADERA_PRUEBA_GPU) {
    console.log("imagen local: sd-cli REAL (PRADERA_PRUEBA_GPU)");
    const real: LocalImageCfg = { exe: REAL_EXE, model: path.join(IA_LOCAL, "modelos", "flux-2-klein-4b-Q4_0.gguf"), llm: path.join(IA_LOCAL, "modelos", "Qwen3-4B-Q4_K_M.gguf"), vae: path.join(IA_LOCAL, "modelos", "flux2-vae.safetensors"), timeoutS: 600 };
    const faltan = missingLocalImage(real);
    if (faltan.length) console.log(`  omitida   sd-cli real: ${faltan.join("; ")}`);
    else {
      const o = path.join(dir, "real", "gato.png"), t0 = Date.now();
      const r = await generateLocalImage(real, { ...norm({ prompt: "a small ceramic coffee cup on a wooden table, soft window light, photo", preset: "custom", width: 512, height: 512, seed: 7 }), out: o });
      const head = fsSync.readFileSync(o).subarray(0, 8);
      ok(`sd-cli real: genera un PNG válido (${Math.round((Date.now() - t0) / 1000)} s)`, head.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && fsSync.statSync(o).size > 10_000 && r.semilla === 7, JSON.stringify(r));
    }
  } else console.log("  omitida   sd-cli real: falta ~/ia-local/sd/sd-cli.exe (o PRADERA_IA_LOCAL) o la variable PRADERA_PRUEBA_GPU");

  // ================================================================ VARIABLE GUARDADA
  console.log("variable guardada");
  {
    const st = path.join(dir, "vars");
    const V = (bot: string, r: Parameters<typeof runVar>[2]) => runVar(st, bot, r);
    eq("leer una variable que no existe → null o el valor por defecto", [await V("a", { op: "get", key: "x" }), await V("a", { op: "get", key: "x", default: "0" }), await V("a", { op: "get", key: "x", default: "[1]" })], [null, "0", [1]]);
    eq("guardar y leer (texto, número y JSON)", [await V("a", { op: "set", key: "t", value: "hola" }), await V("a", { op: "set", key: "n", value: 5 }), await V("a", { op: "set", key: "o", value: '{"a":1}' }), await V("a", { op: "get", key: "o" })], ["hola", 5, { a: 1 }, { a: 1 }]);
    eq("sumar: parte de 0, acepta negativos y decimales sin errores de punto flotante", [await V("a", { op: "add", key: "c" }), await V("a", { op: "add", key: "c", amount: 2 }), await V("a", { op: "add", key: "c", amount: -0.5 }), await V("a", { op: "add", key: "f", amount: 0.1 }), await V("a", { op: "add", key: "f", amount: 0.2 })], [1, 3, 2.5, 0.1, 0.3]);
    eq("agregar a una lista: sin repetidos y con tope (salen los más viejos)", [await V("a", { op: "push", key: "l", value: "x", unique: true }), await V("a", { op: "push", key: "l", value: "x", unique: true }), await V("a", { op: "push", key: "l", value: "y", max: 2 }), await V("a", { op: "push", key: "l", value: "z", max: 2 })], [["x"], ["x"], ["x", "y"], ["y", "z"]]);
    eq("borrar devuelve si había algo", [await V("a", { op: "delete", key: "t" }), await V("a", { op: "delete", key: "t" }), await V("a", { op: "get", key: "t" })], [true, false, null]);
    eq("cada bot tiene las suyas", [await V("b", { op: "get", key: "c" }), await V("a", { op: "get", key: "c" })], [null, 2.5]);
    ok("persisten en disco: un archivo por bot, fuera de las plantillas", fsSync.existsSync(path.join(st, "variables", "a.json")) && JSON.parse(await fs.readFile(path.join(st, "variables", "a.json"), "utf8")).c === 2.5);
    ok("nombre inválido, nombre reservado, sumar a un texto, agregar a un número, operación desconocida, falta el valor", /no sirve/.test(await rej(V("a", { op: "get", key: "a b" }))) && /reservado/.test(await rej(V("a", { op: "set", key: "__proto__", value: 1 }))) && /no es un número/.test(await rej(V("a", { op: "add", key: "o" }))) && /no es una lista/.test(await rej(V("a", { op: "push", key: "n", value: 1 }))) && /desconocida/.test(await rej(V("a", { op: "x", key: "k" }))) && /Falta el valor/.test(await rej(V("a", { op: "set", key: "k" }))));
    ok("valor demasiado grande se rechaza", /demasiado grande/.test(await rej(V("a", { op: "set", key: "grande", value: "x".repeat(70_000) }))));
    await Promise.all(Array.from({ length: 25 }, () => V("c", { op: "add", key: "par" })));
    eq("25 sumas simultáneas del mismo bot no se pisan", await V("c", { op: "get", key: "par" }), 25);
    await fs.mkdir(path.join(st, "variables"), { recursive: true }); await fs.writeFile(path.join(st, "variables", "roto.json"), "{no es json");
    ok("un archivo dañado no se reemplaza solo: error claro", /dañado/.test(await rej(V("roto", { op: "set", key: "k", value: 1 }))) && (await fs.readFile(path.join(st, "variables", "roto.json"), "utf8")) === "{no es json");
  }

  // ================================================================ CONVERTIR DATOS
  console.log("convertir datos");
  {
    const csv = 'nombre;monto;nota\r\n"Pérez, Ana";1.500;"dijo ""hola""\ny se fue"\r\nLuis;20;\r\n';
    eq("CSV con «;» detectado, comillas, comillas dobles y salto de línea dentro de una celda", csvToJson(csv), [{ nombre: "Pérez, Ana", monto: "1.500", nota: 'dijo "hola"\ny se fue' }, { nombre: "Luis", monto: "20", nota: "" }]);
    eq("detecta separador", [sniffDelimiter("a,b,c\n1,2,3"), sniffDelimiter("a;b\n1;2"), sniffDelimiter("a\tb\n1\t2"), sniffDelimiter('"a;b",c\n1,2'), sniffDelimiter("solo")], [",", ";", "\t", ",", ","]);
    eq("sin encabezado devuelve listas; con números convierte solo los que lo son (no 007)", [csvToJson("a,b\n1,2", { header: false }), csvToJson("n,r\n12,007\n4.5,x", { numbers: true })], [[["a", "b"], ["1", "2"]], [{ n: 12, r: "007" }, { n: 4.5, r: "x" }]]);
    eq("BOM, columnas repetidas o vacías, filas cortas", csvToJson("\uFEFFa,a,\n1,2,3\n4"), [{ a: "1", a_2: "2", columna_3: "3" }, { a: "4", a_2: "", columna_3: "" }]);
    ok("comilla sin cerrar → error en vez de datos a medias", /nunca se cierran/.test(await rej(Promise.resolve().then(() => csvToJson('a,b\n"x,1')))));
    eq("JSON → CSV: columnas = unión de claves, comillas cuando hacen falta", jsonToCsv([{ a: 1, b: 'x,"y"' }, { a: 2, c: null }]), 'a,b,c\n1,"x,""y""",\n2,,\n');
    eq("JSON → CSV con punto y coma y listas de listas", [jsonToCsv([{ a: 1, b: "x;y" }], { delimiter: ";" }), jsonToCsv([[1, 2], [3, 4]])], ['a;b\n1;"x;y"\n', "1,2\n3,4\n"]);
    eq("JSON → CSV protege las fórmulas de Excel (=, +, -, @) pero no los números negativos", jsonToCsv([{ a: "=1+1", b: "+56 9", c: "-5", d: "@x", e: "normal" }]), "a,b,c,d,e\n'=1+1,'+56 9,-5,'@x,normal\n");
    eq("y se puede apagar la protección", jsonToCsv([{ a: "=1+1" }], { protect: false }), "a\n=1+1\n");
    ok("ida y vuelta CSV → JSON → CSV", jsonToCsv(csvToJson("x,y\n1,hola\n2,\"a,b\"\n")) === 'x,y\n1,hola\n2,"a,b"\n');
    ok("pasar a CSV algo que no es lista, o con elementos que no son objetos: error", /una lista/.test(await rej(Promise.resolve().then(() => jsonToCsv({ a: 1 })))) && /objeto/.test(await rej(Promise.resolve().then(() => jsonToCsv([1, 2])))));
    const xml = '<?xml version="1.0" encoding="ISO-8859-1"?><DTE version="1.0"><Documento ID="F60T33"><Encabezado><Emisor><RUTEmisor>76.543.210-3</RUTEmisor></Emisor><Totales><MntTotal>11900</MntTotal></Totales></Encabezado><Detalle><NmbItem>Café &amp; té</NmbItem></Detalle><Detalle><NmbItem>Pan</NmbItem></Detalle></Documento></DTE>';
    const j = xmlToJson(xml) as { DTE: { "@_version": string; Documento: { "@_ID": string; Encabezado: { Totales: { MntTotal: string } }; Detalle: Array<{ NmbItem: string }> } } };
    eq("XML → JSON (como el DTE del SII): atributos con @_, textos como texto (sin perder ceros ni puntos), entidades decodificadas, repetidos en lista", [j.DTE["@_version"], j.DTE.Documento["@_ID"], j.DTE.Documento.Encabezado.Totales.MntTotal, j.DTE.Documento.Detalle.map(d => d.NmbItem)], ["1.0", "F60T33", "11900", ["Café & té", "Pan"]]);
    ok("XML con DOCTYPE/ENTITY se rechaza (entidades externas, «billion laughs»)", /DOCTYPE\/ENTITY/.test(await rej(Promise.resolve().then(() => xmlToJson('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;">]><x>&b;</x>')))) && /DOCTYPE/.test(await rej(Promise.resolve().then(() => xmlToJson('<!DOCTYPE foo SYSTEM "file:///etc/passwd"><foo/>')))));
    ok("XML mal formado o vacío: error con el motivo", /no es válido/.test(await rej(Promise.resolve().then(() => xmlToJson("<a><b></a>")))) && /vacío/.test(await rej(Promise.resolve().then(() => xmlToJson("  ")))));
    eq("YAML → JSON", yamlToJson("nombre: Pradera\nversion: 1\nlista:\n  - a\n  - b: 2\nactivo: true\nnada: ~\ntexto: '007'\n"), { nombre: "Pradera", version: 1, lista: ["a", { b: 2 }], activo: true, nada: null, texto: "007" });
    eq("JSON → YAML y de vuelta", yamlToJson(jsonToYaml({ a: [1, 2, { b: "x: y" }], c: "línea\nsegunda" })), { a: [1, 2, { b: "x: y" }], c: "línea\nsegunda" });
    ok("YAML inválido y varios documentos: error en español; una bomba de alias se frena", /no es válido/.test(await rej(Promise.resolve().then(() => yamlToJson("a: [1, 2\nb: {")))) && /varios documentos/.test(await rej(Promise.resolve().then(() => yamlToJson("a: 1\n---\nb: 2")))) && (await rej(Promise.resolve().then(() => yamlToJson("a: &a [x,x,x,x,x,x,x,x,x,x]\n" + Array.from({ length: 80 }, (_, i) => `b${i}: *a`).join("\n"))))) !== "");
    ok("convertir: operación desconocida, datos vacíos, JSON roto", /desconocida/.test(await rej(Promise.resolve().then(() => convertir("pdf-json", "x")))) && /nada que convertir/.test(await rej(Promise.resolve().then(() => convertir("csv-json", undefined)))) && /JSON válido/.test(await rej(Promise.resolve().then(() => convertir("json-csv", "{roto")))));
    ok("un archivo gigante se rechaza con un mensaje, no cuelga", /demasiado grande/.test(await rej(Promise.resolve().then(() => csvToJson("a\n" + "x".repeat(50_000_100))))));
  }

  // ================================================================ ZIP
  console.log("comprimir / descomprimir");
  {
    const zd = path.join(dir, "zip"), src = path.join(zd, "origen"); await fs.mkdir(path.join(src, "sub", "hondo"), { recursive: true });
    const bin = crypto.randomBytes(5000), TOT = Buffer.byteLength("hola ñandú") + 5000 + 8;
    await fs.writeFile(path.join(src, "a.txt"), "hola ñandú"); await fs.writeFile(path.join(src, "sub", "b.bin"), bin); await fs.writeFile(path.join(src, "sub", "hondo", "c.txt"), "profundo");
    const z = await zipFiles([src, path.join(src, "a.txt")].slice(0, 1), path.join(zd, "salida", "resp"));
    ok("comprime una carpeta: devuelve archivo, entradas y bytes; agrega .zip", z.archivo.endsWith("resp.zip") && z.entradas === 3 && z.bytes === TOT && z.tamano > 0 && fsSync.existsSync(z.archivo), JSON.stringify(z));
    const names = Object.keys((await JSZip.loadAsync(await fs.readFile(z.archivo))).files).sort();
    eq("el zip guarda las rutas relativas con / (carpeta raíz incluida)", names.filter(n => !n.endsWith("/")), ["origen/a.txt", "origen/sub/b.bin", "origen/sub/hondo/c.txt"]);
    const dest = path.join(zd, "abierto");
    const u = await unzip(z.archivo, dest);
    ok("descomprime: contenido idéntico byte a byte", u.entradas >= 3 && (await fs.readFile(path.join(dest, "origen", "a.txt"), "utf8")) === "hola ñandú" && (await fs.readFile(path.join(dest, "origen", "sub", "b.bin"))).equals(bin) && u.archivos.length === 3 && u.bytes === TOT, JSON.stringify(u));
    ok("no sobrescribe sin pedirlo (y no deja medio escrito) y con overwrite sí", /Ya existe/.test(await rej(unzip(z.archivo, dest))) && (await unzip(z.archivo, dest, { overwrite: true })).bytes === TOT);
    ok("lo que no existe o no es un zip: errores claros", /No existe/.test(await rej(unzip(path.join(zd, "nada.zip"), dest))) && /no es un zip válido/.test(await rej(unzip(path.join(src, "a.txt"), path.join(zd, "x")))) && /No existe/.test(await rej(zipFiles([path.join(zd, "fantasma")], path.join(zd, "f.zip")))) && /No hay archivos|Falta qué/.test(await rej(zipFiles([], path.join(zd, "f.zip")))));
    // zip-slip y rutas peligrosas: se rechaza TODO sin escribir nada
    const victim = path.join(zd, "victima.txt");
    const slip = async (name: string, data = Buffer.from("PWNED")) => {
      const d = path.join(zd, "slip-" + crypto.randomBytes(3).toString("hex")), f = path.join(zd, "s.zip");
      await fs.writeFile(f, rawZip([{ name: "bueno.txt", data: Buffer.from("ok") }, { name, data }]));
      const msg = await rej(unzip(f, d));
      const files = fsSync.existsSync(d) ? (await fs.readdir(d, { recursive: true })).length : 0;
      return { msg, files };
    };
    const cases = ["../victima.txt", "..\\victima.txt", "sub/../../victima.txt", "/etc/passwd", "\\\\servidor\\share\\x.txt", "C:\\Windows\\x.txt", "C:/x.txt", "a/b:stream", "con.txt", "x/aux", "nombre.", "a<b.txt"];
    const res: Array<{ n: string; msg: string; files: number }> = [];
    for (const c of cases) res.push({ n: c, ...(await slip(c)) });
    ok("zip-slip y rutas peligrosas (../, ..\\, absolutas, UNC, unidad, flujos «:», nombres reservados de Windows): TODO se rechaza y la carpeta queda vacía", res.every(r => r.msg !== "" && r.files === 0), JSON.stringify(res.filter(r => r.msg === "" || r.files)));
    ok("el archivo de la víctima nunca se creó fuera de la carpeta", !fsSync.existsSync(victim) && !fsSync.existsSync(path.join(zd, "..", "victima.txt")));
    ok("los nombres sanos pasan: sub/dir/x.txt, ñandú.txt, .oculto", ["sub/dir/x.txt", "ñandú.txt", ".oculto", "a b/c d.txt", "carpeta/"].every(n => unsafeEntryName(n) === ""));
    // entradas repetidas
    await fs.writeFile(path.join(zd, "dup.zip"), rawZip([{ name: "x.txt", data: Buffer.from("1") }, { name: "X.TXT", data: Buffer.from("2") }]));
    ok("dos entradas con el mismo nombre (sin distinguir mayúsculas) se rechazan", /dos veces/.test(await rej(unzip(path.join(zd, "dup.zip"), path.join(zd, "dupd")))));
    // bomba de descompresión: 40 MB de ceros caben en ~40 KB de zip
    const zb = new JSZip(); zb.file("bomba.bin", Buffer.alloc(40 * 1024 * 1024)); zb.file("otra.bin", Buffer.alloc(40 * 1024 * 1024));
    const bombPath = path.join(zd, "bomba.zip"); await fs.writeFile(bombPath, await zb.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
    ok("la bomba pesa muy poco comprimida (lo que la hace peligrosa)", (await fs.stat(bombPath)).size < 200_000);
    const bd = path.join(zd, "bomba-destino");
    const b1 = await rej(unzip(bombPath, bd, { maxMb: 50 }));
    ok("bomba por total: se detiene al pasar el tope, lo dice y borra lo que ya había escrito", /bomba de descompresión/.test(b1) && (!fsSync.existsSync(bd) || (await fs.readdir(bd, { recursive: true })).length === 0), b1);
    const b2 = await rej(unzip(bombPath, path.join(zd, "bomba-destino2"), { maxMb: 100, maxEntryMb: 20 }));
    ok("bomba por archivo: tope por entrada", /bomba de descompresión/.test(b2), b2);
    ok("con el tope en regla sí se abre", (await unzip(bombPath, path.join(zd, "bomba-ok"), { maxMb: 100 })).bytes === 80 * 1024 * 1024);
    const many = new JSZip(); for (let i = 0; i < 50; i++) many.file(`f${i}.txt`, "x");
    await fs.writeFile(path.join(zd, "muchos.zip"), await many.generateAsync({ type: "nodebuffer" }));
    ok("tope de entradas: 50 entradas con máximo 10 se rechaza sin escribir nada", /50 entradas/.test(await rej(unzip(path.join(zd, "muchos.zip"), path.join(zd, "muchos-d"), { maxEntries: 10 }))) && !fsSync.existsSync(path.join(zd, "muchos-d")));
    ok("comprimir también tiene tope de peso y no se mete a sí mismo", /pesa/.test(await rej(zipFiles([src], path.join(zd, "t.zip"), { maxMb: 0.001 }))) && (await zipFiles([src], path.join(src, "dentro.zip"))).entradas === 3 && (await zipFiles([src], path.join(src, "dentro.zip"))).entradas === 3);
  }

  // ================================================================ CIFRADO Y FIRMAS
  console.log("cifrado y firmas");
  {
    eq("sha256 y md5 con vectores conocidos", [hashOf("abc"), hashOf("abc", "md5"), hashOf("abc", "sha256", "base64")], ["ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", "900150983cd24fb0d6963f7d28e17f72", "ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0="]);
    ok("algoritmo desconocido: error", /desconocido/.test(await rej(Promise.resolve().then(() => hashOf("x", "rot13")))));
    const K = "claveDePruebaWebhook123", body = '{"evento": "pago",  "monto":1500}';
    const mine = crypto.createHmac("sha256", K).update(body).digest("hex");
    eq("HMAC-SHA256 = el de node:crypto; sha512 y base64 también", [hmacOf(body, K), hmacOf(body, K, "sha512").length, hmacOf(body, K, "sha256", "base64")], [mine, 128, crypto.createHmac("sha256", K).update(body).digest("base64")]);
    ok("verificar: acepta el prefijo sha256= y las mayúsculas; rechaza otra firma, otro cuerpo y vacíos", sameSignature("sha256=" + mine.toUpperCase(), mine) && !sameSignature(mine.slice(0, -1) + "0", mine) && !sameSignature(hmacOf(body + " ", K), mine) && !sameSignature("", mine) && !sameSignature("x", mine));
    eq("la clave puede venir como base64 o hex", [hmacOf("x", Buffer.from("clave-secreta-larga").toString("base64"), "sha256", "hex", "base64"), hmacOf("x", Buffer.from("clave-secreta-larga").toString("hex"), "sha256", "hex", "hex")], [crypto.createHmac("sha256", "clave-secreta-larga").update("x").digest("hex"), crypto.createHmac("sha256", "clave-secreta-larga").update("x").digest("hex")]);
    ok("clave corta o con formato inválido: error", /muy corta/.test(await rej(Promise.resolve().then(() => hmacOf("x", "abc")))) && /hexadecimal/.test(await rej(Promise.resolve().then(() => hmacOf("x", "zzzzzzzzzz", "sha256", "hex", "hex")))));
    eq("base64: ida y vuelta, url-safe y acentos", [b64dec(b64enc("¡hola, ñandú! ✓")).toString("utf8"), b64enc(Buffer.from([251, 255, 254]), true), b64enc(Buffer.from([251, 255, 254]))], ["¡hola, ñandú! ✓", "-__-", "+//+"]);
    ok("base64 inválido: error", /base64 válido/.test(await rej(Promise.resolve().then(() => b64dec("%%%no%%%")))));
    const P = "una frase larga y propia 2026";
    const c1 = encryptText("secreto ñ", P), c2 = encryptText("secreto ñ", P);
    ok("AES-GCM: ida y vuelta; cada cifrado es distinto (sal e IV nuevos); el texto no se ve", decryptText(c1, P) === "secreto ñ" && c1 !== c2 && !b64dec(c1).toString("latin1").includes("secreto") && b64dec(c1).subarray(0, 4).toString() === "PRC1");
    const blob = encryptBytes(Buffer.from("datos"), P), tampered = Buffer.from(blob); tampered[tampered.length - 1] ^= 1;
    const tag = Buffer.from(blob); tag[4 + 16 + 12 + 3] ^= 1;
    eq("clave equivocada, un byte alterado, la etiqueta alterada y basura dan el MISMO error genérico", [await rej(Promise.resolve().then(() => decryptBytes(blob, "otra frase larga distinta"))), await rej(Promise.resolve().then(() => decryptBytes(tampered, P))), await rej(Promise.resolve().then(() => decryptBytes(tag, P))), await rej(Promise.resolve().then(() => decryptBytes(Buffer.from("no soy un cifrado de nadie, nada"), P)))], [DECRYPT_FAIL, DECRYPT_FAIL, DECRYPT_FAIL, DECRYPT_FAIL]);
    ok("una frase corta no sirve para cifrar", /muy corta/.test(await rej(Promise.resolve().then(() => encryptText("x", "corta")))));
  }

  // ================================================================ catálogo, contrato, esquema
  console.log("lote 0.18: catálogo, contrato y esquema");
  {
    const kinds = ["localimage", "var", "convert", "zip", "crypto"];
    ok("catálogo: las 5 tarjetas existen, con «Guardar resultado como» y newStep las crea", kinds.every(k => { const c = CARDS.find(x => x.kind === k); return c && c.fields.some(f => f.type === "saveAs") && (newStep(c, "s9") as { kind: string }).kind === k; }));
    ok("catálogo: las que escriben archivos piden confirmación (writes) y las de solo lectura no", CARDS.find(c => c.kind === "localimage")!.writes === true && CARDS.find(c => c.kind === "zip")!.writes === true && !CARDS.find(c => c.kind === "var")!.writes && !CARDS.find(c => c.kind === "crypto")!.writes);
    ok("catálogo: ningún campo de ruta del programa o de modelos en la tarjeta de imagen local (solo en los ajustes)", !CARDS.find(c => c.kind === "localimage")!.fields.some(f => /exe|model|llm|vae|binary|programa/i.test(f.key)));
    ok("catálogo: la clave solo se elige por cuenta (account de «cifrado»); no hay campo de clave ni contraseña", (() => { const f = CARDS.find(c => c.kind === "crypto")!.fields; return f.some(x => x.type === "account" && x.service === "cifrado") && !f.some(x => /^(key|clave|secret|password|pass)$/i.test(x.key)); })());
    ok("el servicio de cuentas «cifrado» existe, es secreto y exige longitud", SERVICES.cifrado.fields[0].secret === true && !!SERVICES.cifrado.check?.("clave", "corta") && SERVICES.cifrado.check?.("clave", "una clave larga") === null);
    eq("contrato: describe las 5 tarjetas", kinds.map(k => MODULE_CATALOG.includes(`- ${k}`)), [true, true, true, true, true]);
    ok("contrato: dice que la clave nunca va en la tarjeta y que los ajustes los pone la persona", /LA CLAVE NUNCA|La CLAVE nunca/i.test(MODULE_CATALOG) && /NUNCA los pidas ni los escribas/.test(MODULE_CATALOG));
    eq("valida: pasos correctos", [validateFlow(flow({ kind: "localimage", prompt: "gato", preset: "9:16", path: "~/a.png" })), validateFlow(flow({ kind: "var", op: "set", key: "ultimo", value: "x" })), validateFlow(flow({ kind: "convert", op: "csv-json", data: "a,b" })), validateFlow(flow({ kind: "zip", op: "unzip", file: "~/a.zip", dest: "~/d" })), validateFlow(flow({ kind: "crypto", op: "hmac", text: "{{trigger.raw}}", account: "pagos", expected: "{{trigger.headers.x}}" }))], [null, null, null, null, null]);
    const v = (s: Record<string, unknown>) => validateFlow(flow(s)) ?? "";
    ok("valida: lo roto dice qué falló", /formato desconocido/.test(v({ kind: "localimage", prompt: "x", preset: "3:2", path: "a" })) && /múltiplo de 16/.test(v({ kind: "localimage", prompt: "x", preset: "custom", width: 770, height: 1024, path: "a" })) && /entre 1 y 50/.test(v({ kind: "localimage", prompt: "x", steps: 99, path: "a" })) && /le falta "prompt"|falta/.test(v({ kind: "localimage", path: "a" })) && /desconocida/.test(v({ kind: "var", op: "mul", key: "k" })) && /no sirve/.test(v({ kind: "var", op: "get", key: "a b" })) && /valor/.test(v({ kind: "var", op: "set", key: "k" })) && /desconocida/.test(v({ kind: "convert", op: "pdf-json", data: "x" })) && /"data" o "file"/.test(v({ kind: "convert", op: "csv-json" })) && /"sources" y "path"/.test(v({ kind: "zip", op: "zip" })) && /"file" y "dest"/.test(v({ kind: "zip", op: "unzip" })) && /desconocida/.test(v({ kind: "zip", op: "tar" })) && /"text" o "file"/.test(v({ kind: "crypto", op: "hash" })) && /algoritmo desconocido/.test(v({ kind: "crypto", op: "hmac", text: "x", algorithm: "rot13" })) && /dónde guardar/.test(v({ kind: "crypto", op: "encrypt", file: "~/a" })) && /recorte desconocido/.test(v({ kind: "localimage", prompt: "x", path: "a", recorte: "magia" })));
    ok("valida: una tarjeta de cifrado con la clave escrita dentro se rechaza (en cualquier nombre)", ["key", "clave", "secret", "password", "pass"].every(k => /no puede llevar/.test(v({ kind: "crypto", op: "hmac", text: "x", [k]: "mi-clave-secreta" }))));
    const sch = JSON.parse(await fs.readFile(path.join(_root, "schemas", "flow.schema.json"), "utf8")) as { definitions: { step: { oneOf: Array<{ properties: { kind: { const: string } } }> } } };
    ok("el esquema JSON conoce las 5 tarjetas", kinds.every(k => sch.definitions.step.oneOf.some(o => o.properties.kind.const === k)));
    const tpl = JSON.parse(await fs.readFile(path.join(_root, "templates", "imagen-local-video.flow.json"), "utf8"));
    eq("la plantilla «imagen local → video» valida y encadena el archivo de la imagen al formato imagen-fondo", [validateFlow(tpl), tpl.steps[1].kind, tpl.steps[2].guion.escenas[0].formato, tpl.steps[2].guion.escenas[0].datos.imagen], [null, "localimage", "imagen-fondo", "{{steps.fondo.archivo}}"]);
    const cat = catalogo(), g = JSON.parse(JSON.stringify(tpl.steps[2].guion).replace("{{steps.fondo.archivo}}", "~/Pradera/imagenes/f.png").replace(/\{\{vars\.(\w+)\}\}/g, (_m: string, k: string) => tpl.vars[k].default));
    const vg = validarGuion(g, cat);
    ok("y el guion de esa plantilla es válido para el motor de video (con la imagen y los textos de ejemplo)", vg.ok, JSON.stringify((vg as { errores?: unknown }).errores ?? vg).slice(0, 300));
  }

  // ================================================================ webhook: cuerpo exacto
  console.log("webhook: {{trigger.raw}} (cuerpo exacto, para verificar firmas)");
  {
    const got: HookRequest[] = [];
    const srv = new WebhookServer({ token: async () => "tok-" + "y".repeat(40), accept: (_b, _f, req) => { got.push(req); return { status: 202, run: "r" }; }, log: () => {} });
    await srv.start(0);
    try {
      const raw = '{"evento": "pago",  "monto":1500}\n';
      const r = await fetch(hookUrl(srv.port, "b1", "f"), { method: "POST", body: raw, headers: { "x-pradera-token": "tok-" + "y".repeat(40), "content-type": "application/json" } });
      ok("el webhook entrega el cuerpo tal cual llegó (con sus espacios) además del JSON ya convertido", r.status === 202 && got[0]?.raw === raw && JSON.stringify(got[0]?.body) === '{"evento":"pago","monto":1500}', JSON.stringify(got[0]));
      ok("y la firma calculada sobre ese texto coincide con la que mandó el servicio (no con el JSON reconvertido)", sameSignature(hmacOf(got[0].raw!, "claveDePrueba123"), hmacOf(raw, "claveDePrueba123")) && !sameSignature(hmacOf(JSON.stringify(got[0].body), "claveDePrueba123"), hmacOf(raw, "claveDePrueba123")));
    } finally { await srv.stop(); }
  }

  // ================================================================ el motor, de punta a punta
  console.log("lote 0.18: motor de punta a punta");
  {
    const mem = new Map<string, unknown>(), sec = new Map<string, string>();
    const ctx = { globalStorageUri: { fsPath: "" }, globalState: { get: (k: string, d: unknown) => (mem.has(k) ? mem.get(k) : d), update: async (k: string, v: unknown) => void mem.set(k, v) }, secrets: { get: async (k: string) => sec.get(k), store: async (k: string, v: string) => void sec.set(k, v), delete: async (k: string) => void sec.delete(k) } };
    const acc = new Accounts(ctx as never);
    const KEY = "frase-secreta-MUY-privada-9876";
    await acc.add({ name: "Pagos", service: "cifrado" }); await acc.setSecret("cifrado-pagos", "clave", KEY);
    ok("la clave queda solo en SecretStorage (no en globalState ni en el listado de cuentas)", sec.get("pradera:account:cifrado-pagos:clave") === KEY && !JSON.stringify([...mem.values()]).includes(KEY) && !JSON.stringify(await acc.list()).includes(KEY));
    const mk = (steps: Array<Record<string, unknown>>, trig: Record<string, unknown> = {}) => {
      const tpl = { schema: "pradera.flow/1", id: "x18", name: "X18", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, ...steps.map((s, i) => ({ id: s.id ?? `s${i + 1}`, title: s.id ?? `paso ${i + 1}`, ...s }))] } as unknown as FlowTemplate;
      const bot: Bot = { schema: "pradera.bot/1", id: "b18", name: "Lote18", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "fake", vars: {}, template: { id: tpl.id, version: 1 } };
      const recs: RunRecord[] = [], lines: string[] = [];
      const store = { get bots() { return [bot]; }, bot: (id: string) => (id === bot.id ? bot : undefined), template: () => tpl, onChange: new EventEmitter<void>().event, plainVars: () => ({}), resolveVars: async () => ({}), setLastRun: async () => {}, addRun: async (r: RunRecord) => { recs.push(r); }, secretValues: () => [], webhookToken: async () => undefined };
      const fakeCfg = () => cfg;
      const runner = new FlowRunner(store as never, { run: async () => "[]" } as never, { appendLine: (l: string) => lines.push(l), append: () => {}, show: () => {} } as never, path.join(dir, "storage-motor"), undefined, undefined, { autoPoll: false, localImageCfg: fakeCfg }, acc);
      return { tpl, lines, run: async (extra: Record<string, unknown> = {}) => { const n = recs.length; await runner.run("b18", { type: (trig.type as never) ?? "manual", ...trig, ...extra } as never); return recs[n]; }, test: () => runner.test(tpl, undefined, undefined, "b18") };
    };
    const D = path.join(dir, "motor"); await fs.mkdir(D, { recursive: true });
    await fs.writeFile(path.join(D, "cartola.csv"), "fecha;monto\n2026-11-01;1500\n2026-11-02;2500\n");
    const g = mk([
      { id: "csv", kind: "convert", op: "csv-json", file: path.join(D, "cartola.csv"), numbers: true, saveAs: "filas" },
      { id: "cuenta", kind: "var", op: "add", key: "corridas", amount: 1, saveAs: "n" },
      { id: "lista", kind: "var", op: "push", key: "montos", value: "{{steps.filas.1.monto}}", saveAs: "montos" },
      { id: "yaml", kind: "convert", op: "json-yaml", data: "{{steps.filas}}", path: path.join(D, "salida.yaml"), saveAs: "yml" },
      { id: "zip", kind: "zip", op: "zip", sources: `${path.join(D, "cartola.csv")}\n${path.join(D, "salida.yaml")}`, path: path.join(D, "r.zip"), saveAs: "z" },
      { id: "abrir", kind: "zip", op: "unzip", file: "{{steps.z.archivo}}", dest: path.join(D, "abierto"), saveAs: "u" },
      { id: "h", kind: "crypto", op: "hash", file: path.join(D, "cartola.csv"), saveAs: "huella" },
      { id: "enc", kind: "crypto", op: "encrypt", text: "plata 1500", account: "Pagos", saveAs: "cifrado" },
      { id: "dec", kind: "crypto", op: "decrypt", text: "{{steps.cifrado}}", account: "cifrado-pagos", saveAs: "claro" },
      { id: "img", kind: "localimage", prompt: "una taza", preset: "4:5", seed: 3, path: path.join(D, "taza.png"), saveAs: "imagen" },
      { id: "rec", kind: "localimage", prompt: "a red tomato", preset: "1:1", seed: 4, recorte: "clave", path: path.join(D, "tomate.png"), saveAs: "tomate" },
    ]);
    ok("todas las tarjetas nuevas validan dentro de una plantilla", validateFlow(g.tpl) === null, String(validateFlow(g.tpl)));
    const r = await g.run();
    const o = (id: string) => { const s = r.steps.find(x => x.id === id); return s?.output ?? ""; };
    ok("el flujo corre completo", r.ok, JSON.stringify(r).slice(0, 500));
    { const t = JSON.parse(o("rec")), argv = JSON.parse(fsSync.readFileSync(path.join(D, "argv.json"), "utf8")) as string[], pr = argv[argv.indexOf("-p") + 1];
      ok("imagen local con «Recorte para collage»: pide el sujeto sobre verde plano y deja <nombre>-recorte.png con alfa, recortado al sujeto", /^a red tomato. Single subject.*#00ff00/.test(pr) && t.recorte.archivo === path.join(D, "tomate-recorte.png") && fsSync.existsSync(t.recorte.archivo) && t.recorte.caja.w < 48 && t.recorte.transparente > 0.8, JSON.stringify(t)); }
    eq("convertir CSV: números convertidos, salida como datos", JSON.parse(o("csv")), [{ fecha: "2026-11-01", monto: 1500 }, { fecha: "2026-11-02", monto: 2500 }]);
    eq("variable: sumó 1 y agregó el monto interpolado de otra tarjeta", [JSON.parse(o("cuenta")), JSON.parse(o("lista"))], [1, ["2500"]]);
    ok("convertir con ruta: además del resultado deja el archivo YAML", (await fs.readFile(path.join(D, "salida.yaml"), "utf8")).includes("monto: 2500"));
    ok("zip → unzip dentro del flujo, con el nombre del zip salido de la tarjeta anterior", JSON.parse(o("zip")).entradas === 2 && JSON.parse(o("abrir")).archivos.length === 2 && fsSync.existsSync(path.join(D, "abierto", "cartola.csv")));
    eq("hash de archivo = el de node:crypto", JSON.parse(o("h")).hash, crypto.createHash("sha256").update(await fs.readFile(path.join(D, "cartola.csv"))).digest("hex"));
    ok("cifrar con la cuenta (por nombre) y descifrar con ella (por id) devuelve el texto", o("dec") === "plata 1500", o("dec"));
    ok("imagen local en el motor: usa la configuración, deja el PNG y el resultado", JSON.parse(o("img")).semilla === 3 && JSON.parse(o("img")).ancho === 864 && fsSync.existsSync(path.join(D, "taza.png")));
    const all = JSON.stringify(r) + g.lines.join("\n");
    ok("la clave de la cuenta no aparece en el historial ni en el registro", !all.includes(KEY));
    const r2 = await g.run();
    eq("y la variable persiste entre ejecuciones (la segunda vez suma 2)", JSON.parse(r2.steps.find(x => x.id === "cuenta")!.output!), 2);

    // verificar la firma de un webhook de punta a punta
    const body = '{"evento": "pago",  "monto":1500}', sig = "sha256=" + crypto.createHmac("sha256", KEY).update(body).digest("hex");
    const w = mk([{ id: "firma", kind: "crypto", op: "hmac", text: "{{trigger.raw}}", account: "Pagos", expected: "{{trigger.headers.x-firma}}", saveAs: "f" }, { id: "si", kind: "logic", op: "if", expr: "{{steps.f.valida}}", then: "ok", else: "mala" }, { id: "ok", kind: "logic", op: "set", value: "firma buena", saveAs: "res", next: null }, { id: "mala", kind: "logic", op: "set", value: "FIRMA FALSA", saveAs: "res" }], { type: "webhook" });
    const good = await w.run({ body: JSON.parse(body), raw: body, headers: { "x-firma": sig }, query: {}, method: "POST" });
    const bad = await w.run({ body: JSON.parse(body), raw: body.replace("1500", "9999"), headers: { "x-firma": sig }, query: {}, method: "POST" });
    ok("webhook con firma buena → «valida: true» y sigue por el camino bueno", good.ok && JSON.parse(good.steps.find(x => x.id === "firma")!.output!).valida === true && good.steps.at(-1)!.output === "firma buena", JSON.stringify(good.steps.map(s => s.output)));
    ok("webhook con el cuerpo alterado → «valida: false» y toma el camino de rechazo", bad.ok && JSON.parse(bad.steps.find(x => x.id === "firma")!.output!).valida === false && bad.steps.at(-1)!.output === "FIRMA FALSA", JSON.stringify(bad.steps.map(s => s.output)));
    ok("la clave tampoco sale en el historial de la firma", !JSON.stringify([good, bad]).includes(KEY));
    const noAcc = mk([{ id: "h", kind: "crypto", op: "hmac", text: "x", account: "no-existe" }]); const rn = await noAcc.run();
    ok("una cuenta que no existe: error en español", !rn.ok && /No encuentro la cuenta/.test(rn.error ?? ""), rn.error);

    // «Probar» del editor: lo que escribe se salta; lo que solo lee corre
    const t = mk([{ id: "v", kind: "var", op: "add", key: "prueba", saveAs: "v" }, { id: "g", kind: "var", op: "get", key: "prueba", default: "0", saveAs: "g" }, { id: "i", kind: "localimage", prompt: "x", path: path.join(D, "no-debe-existir.png"), writes: true }, { id: "z", kind: "zip", op: "zip", sources: D, path: path.join(D, "no.zip"), writes: true }, { id: "h", kind: "crypto", op: "hash", text: "hola", saveAs: "hh" }]);
    const probe = await t.test();
    const st = (id: string) => probe.steps.find(x => x.id === id)!;
    eq("«Probar»: se saltan guardar variables, generar la imagen y comprimir; el hash y leer sí corren", [st("v").skipped, st("i").skipped, st("z").skipped, st("h").status, st("g").output], [true, true, true, "ok", "0"]);
    ok("y no se creó ningún archivo ni se tocó la variable", !fsSync.existsSync(path.join(D, "no-debe-existir.png")) && !fsSync.existsSync(path.join(D, "no.zip")) && (await runVar(path.join(dir, "storage-motor"), "b18", { op: "get", key: "prueba" })) === null);
    // la imagen local pide la configuración a los ajustes cuando nadie se la da
    const stubCfg = config as Record<string, unknown>; stubCfg["localImage.exe"] = path.join(dir, "no-existe.exe");
    try {
      const bots2: Bot[] = [{ schema: "pradera.bot/1", id: "b19", name: "B19", kind: "robot", model: { file: "r.glb", anims: [] }, engine: "x", vars: {}, template: { id: "x19", version: 1 } }];
      const tpl2 = { schema: "pradera.flow/1", id: "x19", name: "X19", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "i", kind: "localimage", title: "img", prompt: "x", path: path.join(D, "z.png") }] } as unknown as FlowTemplate;
      const recs2: RunRecord[] = [];
      const store2 = { get bots() { return bots2; }, bot: () => bots2[0], template: () => tpl2, onChange: new EventEmitter<void>().event, plainVars: () => ({}), resolveVars: async () => ({}), setLastRun: async () => {}, addRun: async (r: RunRecord) => { recs2.push(r); }, secretValues: () => [], webhookToken: async () => undefined };
      const run2 = new FlowRunner(store2 as never, { run: async () => "[]" } as never, { appendLine: () => {}, append: () => {}, show: () => {} } as never, path.join(dir, "storage-motor2"), undefined, undefined, { autoPoll: false });
      await run2.run("b19", { type: "manual" });
      ok("sin configuración propia, el motor lee los ajustes pradera.localImage.* y el error remite al documento", !recs2[0].ok && /pradera\.localImage\.exe/.test(recs2[0].error ?? "") && /docs\/generacion-local\.md/.test(recs2[0].error ?? ""), recs2[0].error);
    } finally { delete stubCfg["localImage.exe"]; }
  }
}
