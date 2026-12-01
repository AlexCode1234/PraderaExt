import * as fs from "node:fs";
import * as path from "node:path";
import { escribirAtomico } from "../bibliotecaVideo";
import type { Rasterizador } from "../rasterizar";
import type { PersonajeBib, SerieBib, TipoBiblioteca, PiezaBib } from "./biblioteca";
import { ErrorTira, altoParaTramos, fichaDeBiblioteca, htmlHojaContacto, htmlTramo, leerFichas, medidasHoja, pedidosDeImagen, planificarTira, ALTO_MAX_TRAMO, type FichaPersonaje, type PedidoImagen, type PlanTira } from "./webtoon";

/**
 * Producción de UNA tira: guion → plan → una imagen por viñeta (motor de imagen local, inyectado) → tramos PNG (navegador local, inyectado) → hoja de contacto.
 * Todo lo externo entra por `DepsTira`: el mismo camino corre en la tarjeta «Tira vertical» y en las pruebas, sin modelos ni navegador.
 */
/** Lo único que la tira necesita de la biblioteca de producción (la clase `BibliotecaProduccion` lo cumple). */
export interface LecturaBiblioteca { leer<T extends PiezaBib>(tipo: TipoBiblioteca, id: string): T | undefined }
export interface EntradaTira {
  guion: unknown;
  /** JSON de fichas, o «biblioteca:<serie>» = los personajes de esa serie de la biblioteca de producción. */ fichas?: unknown;
  estilo?: string; altoMaxTramo?: number | string; canaleta?: string; carpeta: string; prefijo?: string;
  /** Tope de tramos (p. ej. 10 para un carrusel de Instagram): si la tira no cabe, se detiene ANTES de gastar GPU, con el motivo y el alto que sí cabría. */ maxTramos?: number | string;
  biblioteca?: LecturaBiblioteca;
}
export interface DepsTira {
  /** Dibuja la viñeta con el motor de imagen local y la deja en `archivo` (PNG). */
  generar: (p: PedidoImagen, archivo: string) => Promise<{ archivo: string }>;
  /** Rasteriza un HTML de `ancho`×`alto` a un PNG. */
  rasterizar: (html: string, ancho: number, alto: number, archivo: string) => Promise<void>;
  log?: (l: string) => void;
}
export interface ResultadoTira {
  carpeta: string; episodio: string; vinetas: number; altoTotal: number; plan: string; hoja: string; avisos: string[]; /** Los avisos en una línea, para el mensaje de aprobación. */ aviso: string;
  tramos: Array<{ n: number; archivo: string; ancho: number; alto: number }>; archivos: string[];
  /** Las rutas de los tramos separadas por salto de línea: lo que espera `archivos` de una tarjeta de publicación de carrusel. */ lista: string;
}
const dataUri = (f: string) => `data:image/png;base64,${fs.readFileSync(f).toString("base64")}`;

/** Un archivo SIEMPRE dentro de `base`: lo que resuelva fuera (por un id raro del modelo) es un error, no una escritura. */
export function rutaDentro(base: string, ...partes: string[]): string {
  const raiz = path.resolve(base), ruta = path.resolve(raiz, ...partes);
  if (ruta !== raiz && !ruta.startsWith(raiz + path.sep)) throw new ErrorTira(`La ruta «${partes.join("/")}» sale de la carpeta de la tira: no se escribe.`);
  return ruta;
}
/** Adaptador: un rasterizador de navegador (rasterizar.ts) → la dependencia de archivos de la tira. */
export const rasterizarAArchivo = (r: Rasterizador): DepsTira["rasterizar"] => async (html, ancho, alto, archivo) => { fs.mkdirSync(path.dirname(archivo), { recursive: true }); escribirAtomico(archivo, await r.png(html, { ancho, alto })); };

/** Fichas: «biblioteca:<serie>» carga el reparto de la serie con `fichaDeBiblioteca`; cualquier otra cosa es el JSON de fichas. */
export function resolverFichas(raw: unknown, bib?: LecturaBiblioteca): FichaPersonaje[] {
  const m = typeof raw === "string" ? /^\s*biblioteca:\s*(\S+)\s*$/i.exec(raw) : null;
  if (!m) return leerFichas(raw);
  const id = m[1];
  if (!bib) throw new ErrorTira("La biblioteca de producción no está disponible en este entorno: pon las fichas en JSON en la variable FICHAS.");
  const serie = bib.leer<SerieBib>("series", id);
  if (!serie) throw new ErrorTira(`La serie «${id}» no existe en la biblioteca de producción. Créala produciendo un episodio con la tarjeta «Producción de video» con serie = ${id} (guarda ahí a su reparto), o pon las fichas en JSON en la variable FICHAS (la plantilla usa «biblioteca:${id}» por defecto).`);
  const fichas = serie.reparto.map(pid => bib.leer<PersonajeBib>("personajes", pid)).filter((p): p is PersonajeBib => !!p && p.tipo === "personaje").map(p => fichaDeBiblioteca(p));
  if (!fichas.length) throw new ErrorTira(`La serie «${id}» existe pero no tiene personajes en su reparto: produce un episodio con ella o pon las fichas en JSON en la variable FICHAS.`);
  return fichas;
}

export async function producirTira(e: EntradaTira, d: DepsTira): Promise<ResultadoTira> {
  const carpeta = e.carpeta?.trim();
  if (!carpeta) throw new ErrorTira("Falta la carpeta donde guardar la tira.");
  const altoMax = e.altoMaxTramo === undefined || e.altoMaxTramo === "" ? ALTO_MAX_TRAMO : Number(e.altoMaxTramo);
  const plan: PlanTira = planificarTira(e.guion, { altoMaxTramo: altoMax, canaleta: e.canaleta === "clara" ? "clara" : "oscura" });
  const tope = e.maxTramos === undefined || e.maxTramos === "" ? 0 : Number(e.maxTramos);
  if (tope > 0 && plan.tramos.length > tope) {
    const sug = altoParaTramos(plan, tope);
    throw new ErrorTira(`La tira sale en ${plan.tramos.length} tramos de hasta ${altoMax} px y el tope es ${tope} (un carrusel de Instagram admite 10). ${sug ? `Sube el alto máximo del tramo (ALTO_TRAMO) a ${sug} px, o parte` : "Ni con 4096 px cabe: parte"} el episodio en dos. No se dibujó nada.`);
  }
  const pedidos = pedidosDeImagen(plan, resolverFichas(e.fichas, e.biblioteca), e.estilo?.trim() || undefined);
  const pre = (e.prefijo?.trim() || "tira").replace(/[^\w-]+/g, "-");
  fs.mkdirSync(rutaDentro(carpeta, "vinetas"), { recursive: true });
  const imagenes: Record<number, string> = {}, avisos: string[] = [];
  for (const p of pedidos) {
    const archivo = rutaDentro(carpeta, "vinetas", `${pre}-${p.id}.png`);
    d.log?.(`viñeta ${p.n}/${pedidos.length}: ${p.ancho}×${p.alto} · semilla ${p.semilla}${p.personajes.length ? ` · ${p.personajes.join(", ")}` : ""}`);
    const r = await d.generar(p, archivo);
    imagenes[p.n] = dataUri(r.archivo);
  }
  const tramos: ResultadoTira["tramos"] = [];
  for (const t of plan.tramos) {
    const archivo = rutaDentro(carpeta, `${pre}-${String(t.n).padStart(2, "0")}.png`);
    await d.rasterizar(htmlTramo(plan, t, imagenes), plan.ancho, t.alto, archivo);
    tramos.push({ n: t.n, archivo, ancho: plan.ancho, alto: t.alto });
  }
  const hoja = rutaDentro(carpeta, `${pre}-hoja-de-contacto.png`), m = medidasHoja(plan);
  await d.rasterizar(htmlHojaContacto(plan, imagenes), m.ancho, m.alto, hoja);
  const planArchivo = rutaDentro(carpeta, `${pre}-plan.json`);
  escribirAtomico(planArchivo, JSON.stringify({ plan, pedidos }, null, 2));
  if (tramos.length > 10) avisos.push(`La tira quedó en ${tramos.length} tramos y un carrusel de Instagram admite 10: sube ALTO_TRAMO o parte el episodio.`);
  return { carpeta, episodio: plan.episodio, vinetas: plan.vinetas.length, altoTotal: plan.alto, plan: planArchivo, hoja, avisos, aviso: avisos.join(" "), tramos, archivos: tramos.map(t => t.archivo), lista: tramos.map(t => t.archivo).join("\n") };
}
