/**
 * Pruebas del lote «OCR»: texto desde imágenes y PDF escaneados (español e inglés), tarjeta pdf y base de conocimiento.
 * Las imágenes de prueba se dibujan con el Chrome/Edge instalado (texto real, con tildes): si no hay navegador, esas pruebas se OMITEN
 * con un mensaje. NADA sale a internet: los datos de idioma y el motor viajan con la extensión.
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { PDFDocument } from "pdf-lib";
import { findBrowser, launchBrowser, closeBrowser } from "../src/runner/video";
import { ocrMode, ocrImage, ocrPdf, fillPdfWithOcr, closeOcr, OCR_LANGS } from "../src/runner/ocr";
import { runPdf, type ModuleEnv } from "../src/runner/modules";
import { runKb, type KbEnv, type KbDoc, type IngestResult } from "../src/runner/kb";
import { Databases } from "../src/runner/db";
import { validateFlow, buildContract, MODULE_CATALOG, catalogoTarjeta } from "../src/agent/contract";
import { loadSkills } from "../src/agent/skills";
import { CARDS } from "../src/catalog";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const reject = async (p: Promise<unknown>) => p.then(() => "", e => String((e as Error).message));

export async function ocrTests(ok: Ok, eq: Eq, tmp: string, root: string) {
  console.log("OCR (imágenes y PDF escaneados)");
  const dir = path.join(tmp, "ocr"); await fs.mkdir(dir, { recursive: true });
  const logs: string[] = [];
  const env: ModuleEnv = { storageDir: path.join(tmp, "ocr-store"), log: l => logs.push(l), llm: async () => "" };

  // ---- modo y contrato (no necesitan navegador)
  eq("modo: vacío = auto; sinónimos en español", [ocrMode(""), ocrMode(undefined), ocrMode("Nunca"), ocrMode("siempre"), ocrMode("AUTO"), ocrMode(false)], ["auto", "auto", "never", "always", "auto", "never"]);
  ok("modo: un valor raro da error claro", /auto, never o always/.test(await reject((async () => ocrMode("tal vez"))())));
  eq("idiomas del OCR: español e inglés", OCR_LANGS, "spa+eng");
  const pdfCard = CARDS.find(c => c.kind === "pdf" && c.op === "extract")!, ingCard = CARDS.find(c => c.kind === "kb" && c.op === "ingest")!, readCard = CARDS.find(c => c.kind === "kb" && c.op === "read")!;
  const sel = (c: typeof pdfCard) => c.fields.find(f => f.key === "ocr");
  eq("catálogo: «Leer PDF», «Ingestar carpeta» y «Leer documento» traen la opción de OCR con auto / nunca / siempre", [pdfCard, ingCard, readCard].map(c => [sel(c)?.type, sel(c)?.options?.map(o => o[0]).join("/"), c.defaults.ocr]), Array(3).fill(["select", "auto/never/always", "auto"]));
  const vf = (step: Record<string, unknown>) => validateFlow({ schema: "pradera.flow/1", id: "x", name: "X", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "s", title: "s", ...step }] });
  eq("contrato: ocr válido pasa; valor raro se rechaza con el campo en el mensaje", [vf({ kind: "pdf", op: "extract", path: "a.pdf", ocr: "never" }), vf({ kind: "kb", op: "read", path: "a.png", ocr: "always" }), /"ocr" de s debe ser auto, never o always/.test(vf({ kind: "pdf", op: "extract", path: "a.pdf", ocr: "tal vez" }) ?? ""), /"ocr" de s/.test(vf({ kind: "kb", op: "ingest", path: "~/d", ocr: "x" }) ?? "")], [null, null, true, true]);
  const contract = buildContract({ mcpLines: [], skills: [], facts: [], context: {}, templates: [], bots: [] });
  ok("contrato del agente explica el OCR", /ocr\?:"auto"\|"never"\|"always"/.test(MODULE_CATALOG) && /OCR/.test(MODULE_CATALOG) && /never/.test(catalogoTarjeta("pdf")));
  const skills = await loadSkills(path.join(root, "skills"), path.join(tmp, "no-existe-skills"));
  eq("skills: conocimiento y documentos hablan del OCR", ["conocimiento", "documentos"].map(id => /OCR/.test(skills.find(s => s.id === id)?.body ?? "")), [true, true]);

  // ---- datos de idioma ausentes y navegador ausente: errores claros (sin Chrome)
  const png0 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  ok("sin datos de idioma: error claro que dice que vienen incluidos", /datos de idioma/.test(await reject(ocrImage(png0, { langDir: path.join(tmp, "no-hay-lang") }))));
  ok("PDF sin navegador: error claro (y las imágenes no lo necesitan)", /Chrome o Microsoft Edge/.test(await reject(ocrPdf(Buffer.from("%PDF-1.4"), undefined, { browser: path.join(tmp, "no-hay-chrome.exe") }))));
  const blank = await PDFDocument.create(); blank.addPage([200, 200]);
  const blankBuf = Buffer.from(await blank.save());
  const nb = { browser: path.join(tmp, "no-hay-chrome.exe"), log: (l: string) => logs.push(l) };
  const auto = await fillPdfWithOcr(blankBuf, [""], "auto", nb);
  ok("auto sin navegador: no revienta, deja la página vacía y avisa", auto.pages[0] === "" && /no pude aplicar OCR/.test(auto.aviso ?? ""), JSON.stringify(auto));
  ok("always sin navegador: lanza el error claro", /Chrome o Microsoft Edge/.test(await reject(fillPdfWithOcr(blankBuf, ["hola"], "always", nb))));
  eq("never no toca nada", await fillPdfWithOcr(blankBuf, [""], "never", nb), { pages: [""], ocr: 0 });
  eq("auto con todas las páginas con texto no abre el navegador", await fillPdfWithOcr(blankBuf, ["ya tiene texto"], "auto", nb), { pages: ["ya tiene texto"], ocr: 0 });

  if (!findBrowser()) { console.log("  omitidas  OCR con imágenes reales: no hay Chrome ni Edge en este equipo"); await closeOcr(); return; }

  // ---- imágenes con texto real (dibujadas por el navegador)
  const live: { browser?: Awaited<ReturnType<typeof launchBrowser>>; profile?: string } = {};
  const br = await launchBrowser(findBrowser()!, live, () => false);
  const shot = async (html: string, w = 900, h = 300): Promise<Buffer> => { const p = await br.newPage(); await p.setViewport({ width: w, height: h }); await p.setContent(`<body style="margin:0;background:#fff;color:#000">${html}</body>`); const b = Buffer.from(await p.screenshot({ type: "png" })); await p.close(); return b; };
  const style = "font:44px Arial;padding:20px";
  const png = await shot(`<div style="${style}">Factura 4521 plazo de pago treinta días<br>Camión refrigerado garantía 24 meses</div>`);
  const pngEn = await shot(`<div style="${style}">Delivery within thirty days<br>after the invoice is received</div>`);
  const pngBlank = await shot("<div></div>", 400, 200);
  await closeBrowser(br);
  const pdfOf = async (imgs: Array<Buffer | string>) => {
    const d = await PDFDocument.create();
    for (const im of imgs) {
      const p = d.addPage([595, 842]);
      if (typeof im === "string") p.drawText(im, { x: 50, y: 700, size: 14 });
      else { const e = await d.embedPng(im); p.drawImage(e, { x: 20, y: 560, width: 540, height: 180 }); }
    }
    return Buffer.from(await d.save());
  };

  let t = await ocrImage(png);
  ok("imagen en español: reconoce frases, tildes y números", /plazo de pago treinta días/.test(t) && /Camión refrigerado/.test(t) && /4521/.test(t), JSON.stringify(t));
  t = await ocrImage(pngEn);
  ok("imagen en inglés: reconoce el texto", /Delivery within thirty days/.test(t) && /invoice is received/.test(t), JSON.stringify(t));
  eq("imagen en blanco: texto vacío (no error)", await ocrImage(pngBlank), "");

  // ---- tarjeta pdf
  const scan = path.join(dir, "escaneado.pdf"), mixto = path.join(dir, "mixto.pdf"), conTexto = path.join(dir, "con-texto.pdf");
  await fs.writeFile(scan, await pdfOf([png, pngEn]));
  await fs.writeFile(mixto, await pdfOf(["Pagina con texto digital: hola mundo", png]));
  await runPdf({ id: "p", kind: "pdf", title: "", op: "create", path: conTexto, text: "Este documento ya trae texto digital." } as never, env);
  const ex = (file: string, ocr?: string) => runPdf({ id: "p", kind: "pdf", title: "", op: "extract", path: file, ...(ocr ? { ocr } : {}) } as never, env) as Promise<string>;
  logs.length = 0;
  let txt = await ex(scan);
  ok("pdf.extract de un PDF escaneado (auto): lee las 2 páginas por OCR", /plazo de pago treinta días/.test(txt) && /Delivery within thirty days/.test(txt) && txt.indexOf("plazo") < txt.indexOf("Delivery"), JSON.stringify(txt));
  ok("pdf.extract deja constancia en el log", logs.some(l => /OCR en 2 página\(s\) de 2/.test(l)), logs.join("|"));
  eq("pdf.extract con ocr «never»: texto vacío, como antes", (await ex(scan, "never")).trim(), "");
  logs.length = 0;
  txt = await ex(mixto);
  ok("PDF mixto (auto): conserva la página con texto y reconoce solo la escaneada", /hola mundo/.test(txt) && /plazo de pago/.test(txt) && logs.some(l => /OCR en 1 página\(s\) de 2/.test(l)), JSON.stringify(txt) + logs.join("|"));
  logs.length = 0;
  txt = await ex(mixto, "always");
  ok("PDF mixto (always): también pasa por OCR la página que ya traía texto", /hola mundo/i.test(txt) && /plazo de pago/.test(txt) && logs.some(l => /OCR en 2 página\(s\) de 2/.test(l)), JSON.stringify(txt) + logs.join("|"));
  logs.length = 0;
  ok("PDF con texto (auto): no usa OCR", /ya trae texto digital/.test(await ex(conTexto)) && !logs.some(l => /OCR/.test(l)), logs.join("|"));
  ok("ocr con valor inválido: error claro", /auto, never o always/.test(await reject(ex(scan, "quizás"))));

  // ---- base de conocimiento
  const kdir = path.join(dir, "docs"); await fs.mkdir(kdir, { recursive: true });
  await fs.copyFile(scan, path.join(kdir, "escaneado.pdf")); await fs.writeFile(path.join(kdir, "foto-ingles.png"), pngEn);
  await fs.writeFile(path.join(kdir, "logo-en-blanco.png"), pngBlank); await fs.writeFile(path.join(kdir, "nota.txt"), "La bodega abre a las ocho de la mañana.");
  const mem = new Map<string, unknown>(), sec = new Map<string, string>();
  const kctx = { globalStorageUri: { fsPath: path.join(tmp, "ocr-kbstore") }, globalState: { get: (k: string, d: unknown) => (mem.has(k) ? mem.get(k) : d), update: async (k: string, v: unknown) => void mem.set(k, v) }, secrets: { get: async (k: string) => sec.get(k), store: async (k: string, v: string) => void sec.set(k, v), delete: async (k: string) => void sec.delete(k) } };
  const kenv: KbEnv = { ...env, dbs: new Databases(kctx as never, path.join(root, "node_modules", "sql.js", "dist")), llm: async () => "ok" };
  const kb = (s: Record<string, unknown>) => runKb({ id: "k", kind: "kb", title: "", ...s } as never, kenv);

  const d1 = await kb({ op: "read", path: path.join(kdir, "escaneado.pdf") }) as KbDoc;
  ok("kb.read de un PDF escaneado: texto por OCR, 2 páginas, sin aviso, ocr = 2", /plazo de pago/.test(d1.texto) && d1.paginas === 2 && !d1.aviso && d1.ocr === 2 && d1.inicio_paginas?.length === 2, JSON.stringify(d1).slice(0, 300));
  const d2 = await kb({ op: "read", path: path.join(kdir, "foto-ingles.png") }) as KbDoc;
  ok("kb.read de una imagen: texto por OCR y tipo png", d2.tipo === "png" && /Delivery within thirty days/.test(d2.texto) && !d2.aviso, JSON.stringify(d2).slice(0, 300));
  const d3 = await kb({ op: "read", path: path.join(kdir, "foto-ingles.png"), ocr: "never" }) as KbDoc;
  eq("kb.read de una imagen con OCR en «never»: sin texto y aviso", [d3.texto, /OCR está en «nunca»/.test(d3.aviso ?? "")], ["", true]);
  const d4 = await kb({ op: "read", path: path.join(kdir, "logo-en-blanco.png") }) as KbDoc;
  eq("imagen sin texto reconocible: aviso, no error", [d4.texto, d4.aviso], ["", "sin texto: el OCR no reconoció texto en la imagen"]);
  const d5 = await kb({ op: "read", path: path.join(kdir, "escaneado.pdf"), ocr: "never" }) as KbDoc;
  eq("kb.read de PDF escaneado con «never»: el aviso de siempre", [d5.texto, d5.aviso], ["", "sin texto: parece escaneado (necesita OCR)"]);
  const blankFile = path.join(kdir, "hoja-en-blanco.pdf"); await fs.writeFile(blankFile, blankBuf);
  const d6 = await kb({ op: "read", path: blankFile }) as KbDoc;
  eq("PDF en blanco con OCR: aviso de que se aplicó y no hubo texto", [d6.texto, d6.aviso], ["", "sin texto: se aplicó OCR y no se reconoció texto"]);
  await fs.rm(blankFile);

  const ing = await kb({ op: "ingest", path: kdir, base: "ocr", size: 600, overlap: 50 }) as IngestResult;
  eq("ingesta: PDF escaneado, imágenes y texto entran juntos", [ing.revisados, ing.nuevos, ing.errores.length, ing.sin_texto], [4, 4, 0, 1]);
  const hits = await kb({ op: "search", query: "plazo de pago treinta dias", base: "ocr" }) as Array<{ documento: string; pagina: number | null }>;
  ok("se busca en lo leído por OCR y trae la página (sin tildes)", hits[0]?.documento === "escaneado.pdf" && hits[0]?.pagina === 1, JSON.stringify(hits[0]));
  const hits2 = await kb({ op: "search", query: "delivery thirty days", base: "ocr" }) as Array<{ documento: string }>;
  ok("también la imagen suelta en inglés", hits2.some(h => h.documento === "foto-ingles.png"), JSON.stringify(hits2.map(h => h.documento)));
  const again = await kb({ op: "ingest", path: kdir, base: "ocr", size: 600, overlap: 50 }) as IngestResult;
  eq("segunda pasada: nada cambió, no se repite el OCR", [again.nuevos, again.actualizados, again.sin_cambios], [0, 0, 4]);
  const never = await kb({ op: "ingest", path: kdir, base: "ocr2", size: 600, overlap: 50, ocr: "never" }) as IngestResult;
  eq("ingesta con «never»: PDF escaneado e imágenes quedan sin texto (3), como antes del OCR", [never.nuevos, never.sin_texto], [4, 3]);

  await closeOcr();
}
