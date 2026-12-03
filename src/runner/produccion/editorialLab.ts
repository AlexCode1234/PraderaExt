/**
 * EDITORIAL · laboratorio como fuente de aporte (autorizado por el autor, 2026-11-29).
 * Cuando el tema se puede comprobar gratis y en local, el bot hace la prueba y el video cuenta SU resultado («lo probamos: …»), rotulado con honestidad.
 * Límites duros, comprobados por el host antes de ejecutar: solo binarios de una lista cerrada, solo rutas dentro de la carpeta del laboratorio,
 * ninguna URL ni host remoto, ninguna credencial; nada que cree recursos en una nube. Sin prueba posible, el aporte viene de la investigación y se dice «según <fuente>».
 * Precedente: ARTEX (medir.py + inventario-ficticio.csv + medicion.json). Cada corrida deja `medicion.json` + `como-se-midio.md` en su carpeta.
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { FuenteExtra } from "./editorialFuente";

export interface Medicion {
  laboratorio: string; titulo: string;
  /** Rótulo honesto que va en pantalla: dónde y con qué se midió. */ declaracion: string;
  entorno: { so: string; cpus: number; git?: string; fecha: string };
  pruebas: number; resultados: Record<string, number | string>; comoSeMidio: string[];
  /** Frases con las cifras medidas, para validar lo que llega a pantalla. */ extractos: string[];
}
export interface Laboratorio { id: string; titulo: string; /** ¿Sirve este tema? */ aplica: (tema: string, texto: string) => boolean; binarios: string[]; ejecutar: (dir: string, o?: { log?: (s: string) => void }) => Promise<Medicion> }

const PROHIBIDO_EN_ARGS = /(https?:|ssh:|git@|ftp:|:\/\/|--upload-pack|--exec|\baws\b|\bgcloud\b|\baz\b|\bterraform\b|credential|token|password)/i;
/** Límite duro: ¿se puede ejecutar este comando en el laboratorio? */
export function comandoPermitido(bin: string, args: string[], cwd: string, dirLab: string, permitidos: string[]): { ok: boolean; motivo?: string } {
  if (!permitidos.includes(path.basename(bin).replace(/\.exe$/i, ""))) return { ok: false, motivo: `el binario «${bin}» no está en la lista del laboratorio` };
  if (args.some(a => PROHIBIDO_EN_ARGS.test(a))) return { ok: false, motivo: "el laboratorio es local: nada de URLs, nubes ni credenciales" };
  const raiz = path.resolve(dirLab).toLowerCase(), dentro = (p: string) => path.resolve(p).toLowerCase().startsWith(raiz);
  if (!dentro(cwd)) return { ok: false, motivo: "el comando sale de la carpeta del laboratorio" };
  for (const a of args) if (/^[a-z]:[\\/]/i.test(a) && !dentro(a)) return { ok: false, motivo: `la ruta ${a} está fuera del laboratorio` };
  return { ok: true };
}
function correr(bin: string, args: string[], cwd: string, dirLab: string, permitidos: string[]): Promise<{ code: number; out: string; err: string }> {
  const ok = comandoPermitido(bin, args, cwd, dirLab, permitidos); if (!ok.ok) return Promise.reject(new Error("Laboratorio: " + ok.motivo));
  return new Promise(res => execFile(bin, args, { cwd, windowsHide: true, timeout: 60_000, maxBuffer: 4_000_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_GLOBAL: path.join(dirLab, "gitconfig"), GIT_CONFIG_NOSYSTEM: "1" } }, (e, out, err) => res({ code: e ? (typeof (e as { code?: unknown }).code === "number" ? (e as { code: number }).code : 1) : 0, out: String(out), err: String(err) })));
}
const pct = (xs: number[], q: number): number => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0; };

/* ------------------------------ laboratorio: pushes concurrentes a un repo bare local ------------------------------ */
/** Frases con las cifras medidas (en las unidades que salen en pantalla) para validar el video contra la medición. */
export function extractosGit(r: Record<string, number | string>): string[] {
  const K = r.agentes, R = r.rondas, T = r.pushesPorEscenario, sA = Math.round(Number(r.ramaPropia_msPorRonda) / 100) / 10, sB = Math.round(Number(r.mismaRama_msPorRonda) / 1000);
  return [
    `Prueba local propia: con ${K} agentes empujando a la vez a ramas distintas entraron ${r.ramaPropia_exitosAlPrimerIntento} de ${T} pushes al primer intento; cada ronda tardó ${sA} s (${r.ramaPropia_msPorRonda} ms).`,
    `Prueba local propia: con ${K} agentes empujando a la misma rama main entraron ${r.mismaRama_exitosAlPrimerIntento} de ${T} pushes al primer intento; hicieron falta ${r.mismaRama_intentosMedios} intentos de media (máximo ${r.mismaRama_intentosMax}) y cada ronda tardó ${sB} s (${r.mismaRama_msPorRonda} ms), ${r.mismaRama_veces_mas_lento} veces más.`,
    `Prueba local propia: ${r.mismaRama_rechazos} pushes rechazados y ${r.mismaRama_bloqueosDeReferencia} bloqueos de referencia en el escenario de la misma rama; ${R} rondas, ${K} agentes.`,
  ];
}
export const labGitPush: Laboratorio = {
  id: "git-push-concurrente", titulo: "Pushes concurrentes a un repositorio local", binarios: ["git"],
  aplica: (tema, texto) => /\bgit\b/i.test(tema + " " + texto.slice(0, 400)) && /(push|storage|repositor|reference|ref\b)/i.test(tema + " " + texto.slice(0, 1500)),
  async ejecutar(dir, o = {}) {
    const log = o.log ?? (() => undefined), G = (args: string[], cwd: string) => correr("git", args, cwd, dir, ["git"]);
    const K = 24, RONDAS = 5; fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "gitconfig"), "[user]\n\tname = lab\n\temail = lab@local.invalid\n[init]\n\tdefaultBranch = main\n[commit]\n\tgpgsign = false\n[gc]\n\tauto = 0\n[core]\n\tautocrlf = false\n");
    const remoto = path.join(dir, "remoto.git"), semilla = path.join(dir, "semilla");
    await G(["init", "--bare", remoto], dir); await G(["init", semilla], dir);
    fs.writeFileSync(path.join(semilla, "LEEME.txt"), "laboratorio local\n"); await G(["add", "."], semilla); await G(["commit", "-m", "base"], semilla);
    await G(["remote", "add", "origin", remoto], semilla); await G(["push", "origin", "HEAD:main"], semilla);
    const clones: string[] = [];
    for (let i = 0; i < K; i++) { const c = path.join(dir, "agente-" + i); await G(["clone", "-q", remoto, c], dir); clones.push(c); }
    const commit = async (c: string, i: number, r: number) => { fs.writeFileSync(path.join(c, `a${i}-r${r}.txt`), `agente ${i} ronda ${r}\n${"x".repeat(200 + i)}\n`); await G(["add", "."], c); await G(["commit", "-q", "-m", `a${i} r${r}`], c); };
    // A: una rama por agente (cada push mueve SU referencia)
    const tA: number[] = []; let okA = 0, totalA = 0;
    for (let r = 0; r < RONDAS; r++) {
      await Promise.all(clones.map((c, i) => commit(c, i, r)));
      const t0 = performance.now(); const rs = await Promise.all(clones.map((c, i) => G(["push", "-q", "origin", `HEAD:refs/heads/agente-${i}`], c))); tA.push(performance.now() - t0);
      okA += rs.filter(x => x.code === 0).length; totalA += rs.length; log(`  [lab] A ronda ${r + 1}: ${rs.filter(x => x.code === 0).length}/${rs.length} en ${Math.round(tA.at(-1)!)} ms`);
    }
    // B: todos a la misma referencia (main): empujar; si lo rechazan, traer, reaplicar y reintentar
    const tB: number[] = [], intentos: number[] = []; let primeraOk = 0, totalB = 0, rechazos = 0, locks = 0;
    for (let r = 0; r < RONDAS; r++) {
      await Promise.all(clones.map(async (c, i) => { await G(["fetch", "-q", "origin"], c); await G(["reset", "-q", "--hard", "origin/main"], c); await commit(c, i, 100 + r); }));
      const t0 = performance.now();
      const res = await Promise.all(clones.map(async c => {
        let n = 0, primera = false;
        for (; n < 80;) {
          n++; const p = await G(["push", "-q", "origin", "HEAD:main"], c);
          if (p.code === 0) { primera = n === 1; break; }
          if (/cannot lock ref|unable to lock|failed to lock/i.test(p.err)) locks++; else rechazos++;
          await G(["fetch", "-q", "origin"], c); await G(["rebase", "-q", "origin/main"], c);
        }
        return { n, primera, hecho: n < 80 };
      }));
      tB.push(performance.now() - t0); primeraOk += res.filter(x => x.primera).length; totalB += res.length; intentos.push(...res.map(x => x.n));
      log(`  [lab] B ronda ${r + 1}: ${res.filter(x => x.primera).length}/${res.length} al primer intento, ${Math.round(tB.at(-1)!)} ms`);
    }
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length), ver = (await G(["--version"], dir)).out.trim();
    const mA = Math.round(mean(tA)), mB = Math.round(mean(tB)), media = Math.round(mean(intentos) * 10) / 10;
    const resultados = { agentes: K, rondas: RONDAS, pushesPorEscenario: totalA, ramaPropia_exitosAlPrimerIntento: okA, ramaPropia_msPorRonda: mA, mismaRama_exitosAlPrimerIntento: primeraOk, mismaRama_msPorRonda: mB, mismaRama_intentosMedios: media, mismaRama_intentosMax: Math.max(...intentos), mismaRama_rechazos: rechazos, mismaRama_bloqueosDeReferencia: locks, mismaRama_veces_mas_lento: Math.round((mB / Math.max(1, mA)) * 10) / 10 };
    const decl = `PRUEBA LOCAL · ${K} agentes · ${RONDAS} rondas · repo bare en este equipo · ${ver}`;
    const med: Medicion = {
      laboratorio: "git-push-concurrente", titulo: labGitPush.titulo, declaracion: decl, entorno: { so: `${os.platform()} ${os.release()}`, cpus: os.cpus().length, git: ver, fecha: new Date().toISOString() }, pruebas: totalA + totalB, resultados,
      comoSeMidio: [
        `Se creó un repositorio bare local y ${K} clones. Cada ronda, cada agente hace un commit nuevo y todos empujan a la vez (procesos git simultáneos).`,
        `Escenario A: cada agente empuja a su propia rama. Escenario B: los ${K} empujan a main; si el servidor rechaza, hacen fetch, rebase y reintentan (tope 80).`,
        `${RONDAS} rondas por escenario; se mide el tiempo hasta que los ${K} pushes terminan y cuántos entraron al primer intento. Sin red, sin cuentas, sin servicios externos.`,
        "Es un repo bare local en disco: sirve para ver el efecto de compartir una referencia, no para comparar con la infraestructura de GitHub.",
      ],
      extractos: extractosGit(resultados),
    };
    fs.writeFileSync(path.join(dir, "medicion.json"), JSON.stringify(med, null, 2));
    fs.writeFileSync(path.join(dir, "como-se-midio.md"), `# ${med.titulo}\n\n${med.declaracion}\n\n${med.comoSeMidio.map(x => "- " + x).join("\n")}\n\n## Resultados\n\n${Object.entries(resultados).map(([k, v]) => `- ${k}: ${v}`).join("\n")}\n`);
    void pct;
    return med;
  },
};
/* ------------------------------ simulación local: el promedio de una instancia con 8 GPU esconde GPU ociosas ------------------------------ */
/** Datos SINTÉTICOS (no se toca AWS): 8 series de utilización de 60 muestras por minuto, una GPU ocupada y siete casi ociosas. Se declara en pantalla. */
export const labPromedioGpu: Laboratorio = {
  id: "simulacion-gpu-promedio", titulo: "El promedio de utilización de una instancia con 8 GPU", binarios: [],
  aplica: (tema, texto) => /\bGPU\b/.test(tema + " " + texto.slice(0, 3000)) && /(utili[sz]ation|utilizaci|monitoring|metrics?)/i.test(tema + " " + texto.slice(0, 3000)),
  async ejecutar(dir) {
    fs.mkdirSync(dir, { recursive: true }); let s = 20261129; const rnd = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const GPUS = 8, MIN = 60, series = Array.from({ length: GPUS }, (_, g) => Array.from({ length: MIN }, () => (g === 0 ? 85 + rnd() * 12 : rnd() * 4)));
    const media = series.map(x => x.reduce((a, b) => a + b, 0) / MIN), prom = media.reduce((a, b) => a + b, 0) / GPUS, ociosas = media.filter(m => m < 5).length;
    const alarmaPromedio = prom < 10 ? "salta" : "no salta", alarmaPorGpu = ociosas > 0 ? "salta" : "no salta", r1 = (x: number) => Math.round(x * 10) / 10;
    fs.writeFileSync(path.join(dir, "series-sinteticas.csv"), ["minuto," + series.map((_, g) => "gpu" + g).join(","), ...Array.from({ length: MIN }, (_, i) => i + "," + series.map(x => r1(x[i])).join(","))].join("\n"));
    const res = { gpus: GPUS, minutos: MIN, gpu_ocupada_media: r1(media[0]), gpus_ociosas_menos_de_5: ociosas, promedio_instancia: r1(prom), alarma_ocio_si_promedio_menor_de_10: alarmaPromedio, alarma_ocio_por_gpu_menor_de_5: alarmaPorGpu };
    const med: Medicion = {
      laboratorio: "simulacion-gpu-promedio", titulo: labPromedioGpu.titulo, declaracion: `SIMULACIÓN LOCAL · datos sintéticos · ${GPUS} GPU · ${MIN} min`, entorno: { so: `${os.platform()} ${os.release()}`, cpus: os.cpus().length, fecha: new Date().toISOString() }, pruebas: GPUS * MIN, resultados: res,
      comoSeMidio: [`Se generaron ${GPUS} series de ${MIN} muestras (una por minuto) con semilla fija: una GPU entre 85 % y 97 % y siete entre 0 % y 4 %.`, "Se calculó el promedio de la instancia y la media de cada GPU; se probaron dos alarmas de ocio: «promedio < 10 %» y «alguna GPU < 5 %».", "No se usó AWS ni ningún servicio: son números inventados para mostrar el efecto de promediar, no una medición de hardware real."],
      extractos: [`Simulación local con datos sintéticos: con ${GPUS} GPU, una al ${r1(media[0])} % y siete casi ociosas, el promedio de la instancia da ${r1(prom)} %.`, `Simulación local: la alarma «promedio menor de 10 %» ${alarmaPromedio}; la alarma por GPU (menor de 5 %) ${alarmaPorGpu} para ${ociosas} de ${GPUS} GPU.`],
    };
    fs.writeFileSync(path.join(dir, "medicion.json"), JSON.stringify(med, null, 2)); fs.writeFileSync(path.join(dir, "como-se-midio.md"), `# ${med.titulo}\n\n${med.declaracion}\n\n${med.comoSeMidio.map(x => "- " + x).join("\n")}\n\n## Resultados\n\n${Object.entries(res).map(([k, v]) => `- ${k}: ${v}`).join("\n")}\n`);
    return med;
  },
};

/** Ambas alternativas consumen las mismas consultas, incluidas las que no encuentran un valor. */
export function compararMembresia(tamano: number, consultas: readonly number[]) {
  const lista = Array.from({ length: tamano }, (_, i) => i);
  const indice = new Set(lista);
  const probar = (tiene: (x: number) => boolean) => consultas.reduce((n, x) => n + Number(tiene(x)), 0);
  return { lista: () => probar(x => lista.includes(x)), indice: () => probar(x => indice.has(x)) };
}

const labMembresia: Laboratorio = {
  id: "js-includes-vs-set", titulo: "Búsqueda de pertenencia con Array.includes y Set.has", binarios: [],
  aplica: t => /\b(?:array\.)?includes\b/i.test(t) && /\bset\.has\b/i.test(t),
  async ejecutar(dir) {
    fs.mkdirSync(dir, { recursive: true });
    const tamano = 10_000, rondas = 7;
    const consultas = Array.from({ length: 2_000 }, (_, i) => (i * 7919) % (tamano * 2));
    const m = compararMembresia(tamano, consultas);
    const esperado = m.lista();
    if (esperado !== m.indice()) throw new Error("Las dos variantes no devuelven el mismo resultado.");
    const a: number[] = [], b: number[] = [];
    const tiempo = (fn: () => number) => {
      const t = performance.now();
      if (fn() !== esperado) throw new Error("La medición cambió la salida.");
      return performance.now() - t;
    };
    for (let i = 0; i < rondas; i++) {
      if (i % 2) { b.push(tiempo(m.indice)); a.push(tiempo(m.lista)); }
      else { a.push(tiempo(m.lista)); b.push(tiempo(m.indice)); }
    }
    const mediana = (xs: number[]) => Number(xs.slice().sort((x, y) => x - y)[Math.floor(xs.length / 2)].toFixed(3));
    const resultados = { tamano, consultas: consultas.length, coincidencias: esperado, includes_ms: mediana(a), set_has_ms: mediana(b) };
    const medida: Medicion = {
      laboratorio: "js-includes-vs-set", titulo: labMembresia.titulo,
      declaracion: "PRUEBA LOCAL · JavaScript · datos sintéticos",
      entorno: { so: os.platform() + " " + os.release(), cpus: os.cpus().length, fecha: new Date().toISOString() },
      pruebas: rondas, resultados,
      comoSeMidio: [
        "Siete rondas alternando el orden después de una pasada de calentamiento por variante.",
        consultas.length + " consultas reproducibles sobre " + tamano + " enteros en Node " + process.version + ". Se compara la mediana de consultas e igualdad de resultados.",
        "Los tiempos excluyen la construcción del array y del Set. Se comparan búsquedas repetidas con el índice ya construido.",
      ],
      extractos: [
        "En prueba local de " + consultas.length + " consultas, Array.includes mediana " + resultados.includes_ms + " ms y Set.has mediana " + resultados.set_has_ms + " ms con el Set ya construido.",
        "Ambos métodos encontraron " + esperado + " coincidencias. La construcción previa del Set quedó fuera del tiempo.",
      ],
    };
    fs.writeFileSync(path.join(dir, "medicion.json"), JSON.stringify(medida, null, 2));
    fs.writeFileSync(path.join(dir, "como-se-midio.md"), medida.comoSeMidio.join("\n"));
    return medida;
  },
};
export const LABORATORIOS: Laboratorio[] = [labGitPush, labPromedioGpu, labMembresia];
export function elegirLaboratorio(tema: string, texto: string): Laboratorio | undefined { return LABORATORIOS.find(l => l.aplica(tema, texto)); }

/** El navegador del laboratorio mide ejemplos de JavaScript que corren completos en el equipo. */
export function admiteComparacionLocal(tema: string): boolean {
  return /\b(?:javascript|typescript|node(?:\.js)?)\b/i.test(tema)
    && /\b(?:compar|rendimiento|benchmark|velocidad|latencia)|más r[áa]pid[oa]/i.test(tema)
    && !/\b(?:gpu|servidor|server|cloud|bedrock|modelo|producci[óo]n)\b/i.test(tema);
}
/** La medición entra como una fuente más (el lector la ve rotulada: «prueba propia, local»). */
export function fuenteDeMedicion(m: Medicion): FuenteExtra { return { medio: "Laboratorio local", url: "laboratorio://" + m.laboratorio, fecha: m.entorno.fecha.slice(0, 10), extractos: [m.declaracion, ...m.extractos] }; }
