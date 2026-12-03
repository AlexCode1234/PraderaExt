/**
 * Inventario del equipo (0.37.19), SOLO LECTURA: qué CLIs hay instaladas y utilizables (aws, gh, az, gcloud, docker, kubectl, git, python, node…), su versión y,
 * para las que tienen perfiles o sesiones, ÚNICAMENTE LOS NOMBRES (`aws configure list-profiles`, la cuenta activa de `gh auth status`).
 *
 * Reglas (de seguridad):
 *  - Jamás se lee un archivo de credenciales ni se guarda la salida cruda de un comando: cada sondeo se REDUCE a un nombre validado (`nombreSeguro`) o a un número de versión.
 *    Una línea que parezca una llave, un token o un par «clave = valor» se descarta, aunque la CLI la haya impreso.
 *  - Los comandos del sondeo son constantes de este archivo (sin efectos, sin red salvo lo que la propia CLI haga); corren con el entorno mínimo de `code.ts` más las
 *    variables que solo dicen DÓNDE está la configuración (AWS_CONFIG_FILE, KUBECONFIG…), con tiempo límite corto y la muerte de TODO el árbol de procesos.
 *  - Una CLI que no responde en el plazo se anota en `sinResponder` y no frena nada. Con caché (por sesión del IDE) para no sondear en cada vuelta.
 * Sin dependencias de VS Code: se prueba solo.
 */
import * as path from "node:path";
import { minimalEnv, spawnLimited, whichAll } from "./code";

const win = process.platform === "win32";

export interface CliDef {
  /** Nombre del programa en el PATH (la primera alternativa que responda). */
  cli: string; alternativas?: string[];
  /** Cómo preguntar la versión (sin efectos). */
  version: string[];
  /** Perfiles / sesiones / contextos: el comando y cómo sacar SOLO nombres de su salida. */
  perfiles?: { args: string[]; etiqueta: string; leer: "lineas" | "gh"; /** si el comando falla, ¿es «sin sesión» (true) o «no se pudo saber» (false)? */ falloEsSinSesion?: boolean };
  /** Palabras (en el nombre del servicio que pide la IA) que esta CLI cubre. */
  servicios: string[];
  /** Un ejemplo de lectura que se le muestra a la IA para que arme una tarjeta de código. */
  ejemplo?: string;
  /** Variables de entorno que solo indican DÓNDE vive la configuración de esta CLI (nunca valores secretos). */
  envRutas?: string[];
  /** ¿Esta CLI se usa con una cuenta/sesión? Si sí, para «cubrir» un servicio debe haber al menos un perfil o sesión. */
  necesitaSesion: boolean;
}

export const CATALOGO_CLI: readonly CliDef[] = [
  { cli: "aws", version: ["--version"], perfiles: { args: ["configure", "list-profiles"], etiqueta: "perfiles", leer: "lineas" }, necesitaSesion: true, envRutas: ["AWS_CONFIG_FILE", "AWS_SHARED_CREDENTIALS_FILE", "AWS_DEFAULT_REGION", "AWS_REGION"],
    servicios: ["aws", "amazon", "amazon web services", "cloudwatch", "cloudwatch logs", "logs insights", "s3", "ec2", "lambda", "iam", "dynamodb", "sqs", "sns", "rds", "ecs", "eks", "cloudformation", "route53", "sts"],
    ejemplo: "aws logs describe-log-groups --profile <perfil> --region <región>" },
  { cli: "gh", version: ["--version"], perfiles: { args: ["auth", "status"], etiqueta: "cuentas con sesión", leer: "gh", falloEsSinSesion: true }, necesitaSesion: true, envRutas: ["GH_CONFIG_DIR", "GH_HOST"],
    servicios: ["gh", "github", "github cli"], ejemplo: "gh repo list --limit 30" },
  { cli: "az", version: ["--version"], perfiles: { args: ["account", "list", "--query", "[].name", "-o", "tsv"], etiqueta: "suscripciones", leer: "lineas", falloEsSinSesion: true }, necesitaSesion: true, envRutas: ["AZURE_CONFIG_DIR"],
    servicios: ["az", "azure", "microsoft azure", "azure cli"], ejemplo: "az group list --subscription <suscripción>" },
  { cli: "gcloud", version: ["--version"], perfiles: { args: ["config", "configurations", "list", "--format=value(name)"], etiqueta: "configuraciones", leer: "lineas" }, necesitaSesion: true, envRutas: ["CLOUDSDK_CONFIG", "CLOUDSDK_ACTIVE_CONFIG_NAME"],
    servicios: ["gcloud", "gcp", "google cloud", "google cloud platform", "bigquery", "gke", "cloud run", "cloud logging"], ejemplo: "gcloud logging read \"severity>=ERROR\" --limit 20 --configuration <configuración>" },
  { cli: "kubectl", version: ["version", "--client"], perfiles: { args: ["config", "get-contexts", "-o", "name"], etiqueta: "contextos", leer: "lineas" }, necesitaSesion: true, envRutas: ["KUBECONFIG"],
    servicios: ["kubectl", "kubernetes", "k8s"], ejemplo: "kubectl get pods --context <contexto>" },
  { cli: "docker", version: ["--version"], perfiles: { args: ["context", "ls", "--format", "{{.Name}}"], etiqueta: "contextos", leer: "lineas" }, necesitaSesion: false, envRutas: ["DOCKER_CONFIG", "DOCKER_CONTEXT", "DOCKER_HOST"],
    servicios: ["docker"], ejemplo: "docker ps --context <contexto>" },
  { cli: "wrangler", version: ["--version"], necesitaSesion: false, servicios: ["wrangler", "cloudflare", "cloudflare workers"], ejemplo: "wrangler whoami" },
  { cli: "terraform", version: ["version"], necesitaSesion: false, servicios: ["terraform"], ejemplo: "terraform plan" },
  { cli: "git", version: ["--version"], necesitaSesion: false, servicios: ["git"] },
  { cli: "python", alternativas: win ? ["python3", "py"] : ["python3"], version: ["--version"], necesitaSesion: false, servicios: ["python"] },
  { cli: "node", version: ["--version"], necesitaSesion: false, servicios: ["node", "nodejs"] },
  { cli: "npm", version: ["--version"], necesitaSesion: false, servicios: ["npm"] },
  { cli: "ffmpeg", version: ["-version"], necesitaSesion: false, servicios: ["ffmpeg"] },
];

export interface CliEquipo {
  cli: string; version?: string;
  /** En Windows: es un .cmd/.bat (npm): va en una tarjeta de código `cmd` o `powershell`, no en «Ejecutar programa». */
  esCmd: boolean;
  /** Solo NOMBRES (validados) de perfiles, cuentas, contextos. Ausente = esta CLI no tiene el concepto o no se pudo saber. */
  perfiles?: string[];
  perfilesEtiqueta?: string;
}
export interface InventarioEquipo { cuando: number; plataforma: string; clis: CliEquipo[]; /** Instaladas pero que no respondieron a tiempo o fallaron: se anotan y no frenan nada. */ sinResponder: string[] }

// ---------------------------------------------------------------- reducción de la salida a nombres (nada crudo sale de aquí)
const MAX_NOMBRES = 20;
/** Un nombre de perfil/cuenta/contexto que se puede mostrar a la IA. Descarta lo que parezca una llave, un token o «clave = valor». */
export function nombreSeguro(raw: string): string | undefined {
  const t = raw.trim();
  if (!t || t.length > 80) return undefined;
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _.@:+\/()-]*$/u.test(t)) return undefined;      // sin «=», «,», comillas ni caracteres raros
  if (/[A-Za-z0-9+\/]{30,}/.test(t)) return undefined;                               // cadenas largas sin separadores: llaves y tokens
  if (/\b(?:AKIA|ASIA|AIDA|AGPA|AROA|ANPA)[A-Z0-9]{12,}\b/.test(t)) return undefined; // ids de llave de AWS
  if (/\b(?:gh[pousr]_|github_pat_|sk-|xox[abprs]-|eyJ)/i.test(t)) return undefined;  // prefijos conocidos de token
  if (/\b(?:secret|token|password|passwd|clave|llave|aws_access_key_id|aws_secret_access_key)\b/i.test(t)) return undefined;
  return t;
}
const unicos = (xs: string[]) => [...new Set(xs)];
/** Salida de una CLI → lista de nombres: una por línea, validados, sin repetir, con tope. */
export function nombresDeLineas(salida: string): string[] {
  return unicos(salida.split(/\r?\n/).map(l => nombreSeguro(l)).filter((x): x is string => !!x)).slice(0, MAX_NOMBRES);
}
/** `gh auth status`: SOLO el nombre de la cuenta («Logged in to github.com account NOMBRE» / «as NOMBRE»). Todo lo demás (token, alcances) se descarta sin mirarlo. */
export function cuentasDeGh(salida: string): string[] {
  const out: string[] = [];
  for (const l of salida.split(/\r?\n/)) {
    const m = /Logged in to \S+ (?:account|as) ([^\s(]+)/i.exec(l);
    const n = m ? nombreSeguro(m[1]) : undefined;
    if (n) out.push(n);
  }
  return unicos(out).slice(0, MAX_NOMBRES);
}
/** El número de versión de la primera línea que lo traiga («aws-cli/2.17.1 Python/3.11 …» → «2.17.1»). */
export function versionDe(salida: string): string | undefined {
  for (const l of salida.split(/\r?\n/)) { const m = /(\d+\.\d+(?:\.\d+)?(?:[-+.][0-9A-Za-z]+)?)/.exec(l); if (m) return m[1].slice(0, 30); }
  return undefined;
}

// ---------------------------------------------------------------- sondeo
export interface OpcionesEquipo { catalogo?: readonly CliDef[]; /** tiempo límite de cada comando (ms) */ timeoutMs?: number; force?: boolean; /** vigencia de la caché (ms) */ ttlMs?: number }
export const TIMEOUT_SONDEO_MS = 3500, TTL_EQUIPO_MS = 10 * 60_000;

const esCmdWin = (p: string) => win && /\.(cmd|bat)$/i.test(p);
/** Ejecuta un comando de SOLO LECTURA del catálogo con tiempo límite. En Windows un .cmd (npm, gcloud) va por `cmd /d /s /c` (los argumentos son constantes de este archivo). */
async function correr(ruta: string, args: string[], extraEnv: Record<string, string>, timeoutMs: number): Promise<{ ok: boolean; texto: string; timedOut: boolean }> {
  const env = minimalEnv({ CHECKPOINT_DISABLE: "1", NO_COLOR: "1", ...extraEnv });
  let cmd = ruta, argv = args, verbatim = false;
  if (esCmdWin(ruta)) {
    if (/["%^&|<>]/.test(ruta)) return { ok: false, texto: "", timedOut: false };        // una ruta rara no se pasa por cmd
    cmd = process.env.ComSpec || "cmd.exe"; verbatim = true;
    argv = ["/d", "/s", "/c", `"${[`"${ruta}"`, ...args.map(a => (/[\s()]/.test(a) ? `"${a}"` : a))].join(" ")}"`];
  }
  const r = await spawnLimited({ cmd, args: argv, cwd: path.dirname(ruta) || ".", env, timeoutMs, maxOutput: 20_000, verbatim });
  if (r.spawnError) return { ok: false, texto: "", timedOut: false };
  return { ok: r.code === 0 && !r.timedOut, texto: r.stdout + "\n" + r.stderr, timedOut: r.timedOut };
}

async function sondear(def: CliDef, timeoutMs: number): Promise<{ cli?: CliEquipo; sinResponder?: string }> {
  const nombres = [def.cli, ...(def.alternativas ?? [])];
  const rutas = unicos(nombres.flatMap(n => whichAll(n)));
  if (!rutas.length) return {};                                                          // no instalada: no se menciona
  const extra: Record<string, string> = {};
  for (const k of def.envRutas ?? []) { const v = process.env[k]; if (v !== undefined && !/secret|token|key|pass/i.test(k)) extra[k] = v; }
  let colgo = false;
  for (const ruta of rutas.slice(0, 3)) {
    const v = await correr(ruta, def.version, extra, timeoutMs);
    const ver = v.ok ? versionDe(v.texto) : undefined;
    if (!ver) { colgo ||= v.timedOut; continue; }
    const out: CliEquipo = { cli: def.cli, version: ver, esCmd: esCmdWin(ruta) };
    if (def.perfiles) {
      const p = await correr(ruta, def.perfiles.args, extra, timeoutMs);
      if (def.perfiles.leer === "gh") { out.perfiles = cuentasDeGh(p.texto); out.perfilesEtiqueta = def.perfiles.etiqueta; }
      else if (p.ok) { out.perfiles = nombresDeLineas(p.texto); out.perfilesEtiqueta = def.perfiles.etiqueta; }
      else if (def.perfiles.falloEsSinSesion && !p.timedOut) { out.perfiles = []; out.perfilesEtiqueta = def.perfiles.etiqueta; }
      // si el comando de perfiles falló o colgó: `perfiles` queda sin definir («no se pudo saber»), y la CLI sigue listada
    }
    return { cli: out };
  }
  return { sinResponder: `${def.cli}${colgo ? " (no respondió a tiempo)" : ""}` };
}

let cache: { clave: string; inv: InventarioEquipo } | undefined, enVuelo: { clave: string; p: Promise<InventarioEquipo> } | undefined;
export function reiniciarCacheEquipo() { cache = undefined; enVuelo = undefined; }
const claveCache = (cat: readonly CliDef[]) => `${process.env.PATH ?? process.env.Path ?? ""}|${cat.map(c => c.cli).join(",")}`;

/** El inventario del equipo. Cacheado (10 min por defecto); las CLIs se sondean en paralelo y ninguna puede frenar a las demás más allá de su plazo. */
export async function inventarioEquipo(o: OpcionesEquipo = {}): Promise<InventarioEquipo> {
  const cat = o.catalogo ?? CATALOGO_CLI, clave = claveCache(cat), ttl = o.ttlMs ?? TTL_EQUIPO_MS;
  if (!o.force && cache && cache.clave === clave && Date.now() - cache.inv.cuando < ttl) return cache.inv;
  if (!o.force && enVuelo?.clave === clave) return enVuelo.p;
  const p = (async () => {
    const rs = await Promise.all(cat.map(d => sondear(d, o.timeoutMs ?? TIMEOUT_SONDEO_MS).catch(() => ({ sinResponder: d.cli }) as { cli?: CliEquipo; sinResponder?: string })));
    const inv: InventarioEquipo = { cuando: Date.now(), plataforma: process.platform, clis: rs.map(r => r.cli).filter((x): x is CliEquipo => !!x), sinResponder: rs.map(r => r.sinResponder).filter((x): x is string => !!x) };
    cache = { clave, inv };
    return inv;
  })().finally(() => { if (enVuelo?.clave === clave) enVuelo = undefined; });
  enVuelo = { clave, p };
  return p;
}

// ---------------------------------------------------------------- lo que ve el planificador
const dato = (t: string) => t.replace(/<<<|>>>/g, m => (m === "<<<" ? "‹‹‹" : "›››"));
/** La sección del perfil: solo nombres y versiones. */
export function textoEquipo(inv: InventarioEquipo): string[] {
  const L: string[] = [`Equipo (CLIs ya instaladas en este ${inv.plataforma === "win32" ? "Windows" : inv.plataforma === "darwin" ? "macOS" : "Linux"}; solo nombres y versiones, JAMÁS ves llaves):`];
  if (!inv.clis.length) L.push("- (ninguna de la lista conocida)");
  for (const c of inv.clis) {
    const def = CATALOGO_CLI.find(d => d.cli === c.cli);
    const per = c.perfiles === undefined ? "" : c.perfiles.length ? ` · ${c.perfilesEtiqueta}: ${c.perfiles.map(dato).join(", ")}` : ` · sin ${c.perfilesEtiqueta}`;
    L.push(`- ${c.cli} ${c.version ?? ""}${per}${c.esCmd ? " · es .cmd: úsala en una tarjeta de código «cmd» o «powershell», NO en «Ejecutar programa»" : ""}${def?.ejemplo && c.perfiles?.length ? ` · ej.: ${def.ejemplo}` : ""}`);
  }
  if (inv.sinResponder.length) L.push(`- No respondieron (no cuentes con ellas): ${inv.sinResponder.join(", ")}`);
  return L;
}

// ---------------------------------------------------------------- ¿lo resuelve lo que ya hay?
const norm = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
/** La CLI del catálogo que cubre el servicio que pidió la IA (por palabras completas; «google» a secas NO es gcloud: puede ser Gmail). */
export function cliQueCubre(servicio: string, catalogo: readonly CliDef[] = CATALOGO_CLI): CliDef | undefined {
  const s = ` ${norm(servicio)} `; if (s.trim() === "") return undefined;
  return catalogo.find(d => d.servicios.some(x => s.includes(` ${norm(x)} `)));
}
export interface ResolucionEquipo { cli: CliEquipo; def?: CliDef; perfiles: string[] }
/** Determinista: ¿hay una CLI instalada, con perfil/sesión si la necesita, que cubra ese servicio? */
export function resolverConEquipo(inv: InventarioEquipo | undefined, servicio: string): ResolucionEquipo | undefined {
  if (!inv) return undefined;
  const def = cliQueCubre(servicio); if (!def) return undefined;
  const cli = inv.clis.find(c => c.cli === def.cli); if (!cli) return undefined;
  const perfiles = cli.perfiles ?? [];
  if (def.necesitaSesion && cli.perfiles !== undefined && !perfiles.length) return undefined;   // instalada pero sin ningún perfil/sesión: hay que configurarla (pregunta a la persona)
  return { cli, def, perfiles };
}
/** ¿La meta pide solo leer? */
export const pideSoloLectura = (texto: string) => /\bsin (?:realizar |hacer |aplicar )?(?:ningun[oa]s? )?(?:cambios?|modificaci\w+|escrituras?)|\bsolo (?:de )?lectura|\bread[- ]?only|\bsolo (?:leer|consultar|ver)\b|\bsin (?:modificar|escribir|borrar|crear)/i.test(texto);
/** Cuál de los perfiles menciona la meta (palabra completa). */
export function perfilMencionado(meta: string, perfiles: string[]): string | undefined {
  const m = ` ${norm(meta)} `;
  const hits = perfiles.filter(p => { const n = norm(p); return n.length >= 3 && m.includes(` ${n} `); });
  return hits.length === 1 ? hits[0] : undefined;
}
/** La indicación concreta que vuelve al planificador en vez de detener el objetivo. Solo nombres y versiones. */
export function indicacionDeEquipo(r: ResolucionEquipo, servicio: string, meta: string): string {
  const per = r.perfiles, elegido = perfilMencionado(meta, per);
  const L = [`No pidas una cuenta ni una conexión de «${dato(servicio)}»: ya está la CLI ${r.cli.cli}${r.cli.version ? " " + r.cli.version : ""} instalada en este equipo${per.length ? ` y configurada (${r.cli.perfilesEtiqueta ?? "perfiles"}: ${per.map(dato).join(", ")})` : ""}.`];
  if (elegido) L.push(`La meta menciona «${dato(elegido)}»: usa ese perfil.`);
  else if (per.length > 1) L.push("Si la meta no dice cuál, usa el que calce con su texto y anótalo en «decisiones»; pregunta solo si de verdad no se puede saber.");
  L.push(`Usa una tarjeta de código (${r.cli.esCmd ? "«cmd» o «powershell», es un .cmd" : "«bash», «powershell» o «cmd» según el equipo"}) que llame a la CLI${r.def?.ejemplo ? `, p. ej. «${r.def.ejemplo.replace(/<perfil>|<suscripción>|<configuración>|<contexto>/, elegido ?? per[0] ?? "$&")}»` : ""}. La tarjeta pasa por la aprobación de siempre; las llaves las lee la propia CLI, tú no las ves ni las escribes.`);
  if (pideSoloLectura(meta)) L.push("La meta dice «sin cambios»: usa solo comandos de lectura (list, describe, get, show, filter, start-query + get-query-results); nada que cree, modifique o borre.");
  return L.join(" ");
}
export interface OpcionEquipo { cli: string; perfil?: string; /** Lo que se le responde al bot si la persona elige esta opción. */ texto: string }
/** Opciones elegibles para la tarjeta «Necesita de ti»: la CLI que cubre el servicio (con cada perfil) o, si ninguna lo cubre, todo lo que tenga perfil o sesión. */
export function opcionesDeEquipo(inv: InventarioEquipo | undefined, servicio: string, meta = ""): OpcionEquipo[] {
  if (!inv) return [];
  const def = cliQueCubre(servicio);
  const clis = def ? inv.clis.filter(c => c.cli === def.cli) : inv.clis.filter(c => c.perfiles?.length);
  const out: OpcionEquipo[] = [];
  const solo = pideSoloLectura(meta) ? " Solo lectura: nada que cree, modifique o borre." : "";
  for (const c of clis) {
    const d = CATALOGO_CLI.find(x => x.cli === c.cli);
    if (c.perfiles?.length) for (const p of c.perfiles) out.push({ cli: c.cli, perfil: p, texto: `No crees una cuenta ni una conexión de «${servicio}»: usa la CLI ${c.cli} que ya está instalada, con el ${c.perfilesEtiqueta === "cuentas con sesión" ? "usuario" : c.perfilesEtiqueta?.replace(/s$/, "") ?? "perfil"} «${p}», desde una tarjeta de código${d?.ejemplo ? ` (p. ej. ${d.ejemplo.replace(/<[^>]+>/, p)})` : ""}.${solo}` });
    else if (def) out.push({ cli: c.cli, texto: `No crees una cuenta ni una conexión de «${servicio}»: usa la CLI ${c.cli} que ya está instalada en este equipo, desde una tarjeta de código.${solo}` });
  }
  return out.slice(0, 12);
}
