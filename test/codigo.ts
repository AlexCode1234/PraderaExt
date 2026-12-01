/**
 * Pruebas del lote «Código seguro»: tarjeta «Código» (js, ts, python, powershell, bash, cmd), «Ejecutar programa» y la aprobación por huella.
 * Todo corre de verdad: procesos reales con el intérprete del equipo. Los lenguajes que no están instalados se OMITEN con un aviso (nunca fallan).
 * Ojo con lo que NO se prueba aquí y por qué: no hay aislamiento de seguridad que probar (js bajo --permission es contención de errores y
 * no corta la red; los demás lenguajes corren con todos los permisos), así que las pruebas de permisos lo dicen en su nombre.
 */
import * as fs from "node:fs/promises";
import * as fsSync from "node:fs";
import * as path from "node:path";
import { createHash } from "node:crypto";
import { runCode, runProgram, probeNodeRuntime, detectInterpreters, findInterpreter, resetInterpreterCache, codeStats, minimalEnv, MAX_PROCS, whichAll, CodeError } from "../src/runner/code";
import { sha256, codeHash, codeProblem, maskDeep, maskSecrets, isCodeStep } from "../src/runner/codeHash";
import { describeCode } from "../src/runner/codeApproval";
import { FlowRunner } from "../src/runner/engine";
import { Store } from "../src/store";
import { validateFlow, parseReply, MODULE_CATALOG } from "../src/agent/contract";
import { CARDS, cardOf, newStep } from "../src/catalog";
import { SNIPPETS, STARTER } from "../src/codeSnippets";
import { EventEmitter, shown, hooks, config } from "./vscode-stub";
import type { Bot, FlowTemplate, RunRecord, Step, CodeStep, ProgramStep } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const rejects = async (p: Promise<unknown>) => { try { await p; return ""; } catch (e) { return e instanceof Error ? e.message : String(e); } };
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

export async function codigoTests(ok: Ok, eq: Eq, tmp: string, root: string) {
  const storage = path.join(tmp, "storage-codigo");
  await fs.mkdir(storage, { recursive: true });
  const left = () => fs.readdir(path.join(storage, "code")).catch(() => [] as string[]);
  const base = { storageDir: storage, timeoutMs: 30_000, input: { trigger: {}, steps: {}, vars: {} } as Record<string, unknown> };
  const info = await detectInterpreters();
  const has = (l: string) => !!info[l]?.found;
  const skip = (what: string) => console.log(`  omitida   ${what}: no está instalado en este equipo`);

  // ================================================================ huella (SHA-256 puro) y reglas comunes
  console.log("código: huella de aprobación y validación");
  {
    const samples = ["", "a", "abc", "x".repeat(55), "x".repeat(56), "x".repeat(63), "x".repeat(64), "x".repeat(119), "x".repeat(1000), "áéíóú ñ — «código» 日本語 🙂"];
    eq("sha256 puro = el de Node en 10 textos (bordes de bloque y Unicode)", samples.map(s => sha256(s) === createHash("sha256").update(s).digest("hex")), samples.map(() => true));
  }
  const cs = (extra: Partial<CodeStep> = {}): CodeStep => ({ id: "c", kind: "code", title: "Calcular", lang: "js", code: "return 1;", ...extra });
  const h0 = codeHash(cs());
  eq("la huella cambia con 1 carácter del código, el lenguaje, las variables, la carpeta, el tiempo, el modo y «probable»", [
    codeHash(cs({ code: "return 2;" })) !== h0, codeHash(cs({ lang: "ts" })) !== h0, codeHash(cs({ env: { A: "{{vars.A}}" } })) !== h0, codeHash(cs({ cwd: "workspace" })) !== h0,
    codeHash(cs({ timeout: 31 })) !== h0, codeHash(cs({ mode: "each" })) !== h0, codeHash(cs({ testable: true })) !== h0,
  ], [true, true, true, true, true, true, true]);
  eq("la huella NO cambia con el título, el «guardar como», el id ni el orden de las variables", [
    codeHash(cs({ title: "otro", saveAs: "x", id: "z" })) === h0, codeHash(cs({ env: { A: "1", B: "2" } })) === codeHash(cs({ env: { B: "2", A: "1" } })),
  ], [true, true]);
  eq("la huella separa mayúsculas de lenguaje y 'tiempo por defecto' explícito", [codeHash(cs({ lang: "JS" as never })) === h0, codeHash(cs({ timeout: 30, cwd: "temp", mode: "once" })) === h0], [true, true]);
  const ps = (extra: Partial<ProgramStep> = {}): ProgramStep => ({ id: "p", kind: "program", title: "Prog", program: "git", args: ["status"], ...extra });
  eq("programa: cambiar un argumento, el programa o el entorno cambia la huella; un argumento extra también", [codeHash(ps({ args: ["status", "-s"] })) !== codeHash(ps()), codeHash(ps({ program: "git2" })) !== codeHash(ps()), codeHash(ps({ env: { T: "{{vars.T}}" } })) !== codeHash(ps()), codeHash(ps({ args: ["a b"] })) !== codeHash(ps({ args: ["a", "b"] }))], [true, true, true, true]);
  eq("código y programa nunca comparten huella", codeHash(cs({ code: "git" })) === codeHash(ps({ program: "git", args: [] })), false);

  const vf = (s: Record<string, unknown>) => validateFlow({ schema: "pradera.flow/1", id: "x", name: "X", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "s", kind: "code", title: "c", lang: "js", code: "return 1", ...s }] });
  eq("contrato: acepta la tarjeta de código en cada lenguaje", ["js", "ts", "python", "powershell", "bash", "cmd"].map(lang => vf({ lang })), [null, null, null, null, null, null]);
  ok("contrato: lenguaje desconocido se rechaza diciendo cuáles hay", /lenguaje desconocido "ruby".*js, ts, python/.test(vf({ lang: "ruby" }) ?? ""));
  ok("contrato: sin código (o vacío) se rechaza", /le falta "code"/.test(vf({ code: undefined }) ?? "") && /le falta el código/.test(vf({ code: "  " }) ?? ""));
  ok("contrato: código desde un archivo no existe en esta versión", /solo admite el código dentro de la tarjeta/.test(vf({ source: "file", file: "x.js" }) ?? ""));
  ok("contrato: variable de entorno con valor que no es texto, con nombre inválido o reservada", /debe ser texto/.test(vf({ env: { A: 5 } }) ?? "") && /no es válida/.test(vf({ env: { "1A": "x" } }) ?? "") && /reservada/.test(vf({ env: { NODE_OPTIONS: "x" } }) ?? ""));
  ok("contrato: «una vez por fila» exige la lista; tiempo fuera de rango se rechaza", /le falta la lista/.test(vf({ mode: "each" }) ?? "") && /entre 1 y 600/.test(vf({ timeout: 9999 }) ?? "") && vf({ mode: "each", rows: "{{steps.f}}", timeout: "{{vars.T}}" }) === null);
  const vp = (s: Record<string, unknown>) => validateFlow({ schema: "pradera.flow/1", id: "x", name: "X", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "s", kind: "program", title: "p", program: "git", ...s }] });
  eq("contrato: programa con lista de argumentos válida; sin programa o con argumentos que no son lista, no", [vp({ args: ["a", "b c"] }), /le falta el programa/.test(vp({ program: "" }) ?? "") || /le falta "program"/.test(vp({ program: undefined }) ?? ""), /lista de textos/.test(vp({ args: "git status" }) ?? "")], [null, true, true]);
  eq("contrato: los argumentos pueden venir de un dato ({{steps.x}}) como un solo valor", vp({ args: "{{steps.lista}}" }), null);
  eq("agente: el catálogo explica la tarjeta, que {{…}} no se interpola y que llega SIN APROBAR", [/\{lang:"js"/.test(MODULE_CATALOG), /NUNCA lleva \{\{…\}\}/.test(MODULE_CATALOG), /SIN APROBAR/.test(MODULE_CATALOG), /SIN shell/.test(MODULE_CATALOG)], [true, true, true, true]);
  const cardCode = CARDS.find(c => c.kind === "code")!, cardProg = CARDS.find(c => c.kind === "program")!;
  eq("catálogo: «Código» y «Ejecutar programa» están en el grupo Código y se reconocen por su tipo", [cardCode.group, cardProg.group, cardOf(newStep(cardCode, "s1"))?.label, cardOf(newStep(cardProg, "s2"))?.label], ["Código", "Código", "Código", "Ejecutar programa"]);
  eq("catálogo: los pasos nuevos de ambas tarjetas validan", [vf({ ...newStep(cardCode, "s9") }), vp({ program: "git" })], [null, null]);
  eq("catálogo: campo de código, aprobación, variables de entorno, carpeta y tiempo", [cardCode.fields.map(f => f.key), cardCode.fields.find(f => f.key === "code")?.type, cardCode.fields.find(f => f.key === "approval")?.type], [["lang", "code", "approval", "mode", "rows", "env", "cwd", "timeout", "testable", "saveAs"], "code", "approval"]);
  ok("la ayuda no promete aislamiento: dice que la red no se corta y que los demás lenguajes tienen todos los permisos", /NO tiene la red cortada/.test(describeCode(cs()).facts.join(" ")) && /NO es un aislamiento/.test(describeCode(cs()).facts.join(" ")) && /TODOS tus permisos/.test(describeCode(cs({ lang: "python" })).facts.join(" ")) && /Nada lo aísla/.test(describeCode(cs({ lang: "bash" })).facts.join(" ")) && /TODOS tus permisos/.test(describeCode(ps()).facts.join(" ")));
  eq("secretos: maskSecrets y maskDeep tapan el valor (≥ 4 caracteres) en textos y datos anidados", [maskSecrets("clave=abcd1234 fin", ["abcd1234"]), maskDeep({ a: ["x abcd1234", { b: "abcd1234" }], "abcd1234": 1 }, ["abcd1234"]), maskSecrets("ab", ["ab"])], ["clave=•••• fin", { a: ["x ••••", { b: "••••" }], "••••": 1 }, "ab"]);

  // ================================================================ ejemplos (cada uno corre)
  console.log("código: los ejemplos del menú corren");
  const sample = { trigger: { body: { rut: "12.345.678-5", bruto: 11900 } }, vars: { RUT: "12.345.678-5" },
    steps: { filas: [{ categoria: "a", monto: 1500, rut: "12.345.678-5", neto: 100, bruto: 119 }, { categoria: "a", monto: 500, rut: "12345678-5" }, { categoria: "b", monto: 20000, rut: "1-9" }], texto: "nombre;monto\nAna;1000\nLuis;2500 y $ 9.990" } };
  for (const sn of SNIPPETS.js) {
    const each = sn.id === "filtrar";
    const msg = await rejects(runCode({ ...base, lang: "js", code: sn.code, input: sample, mode: each ? "each" : "once", rows: each ? sample.steps.filas : undefined }));
    ok(`ejemplo js «${sn.label}» corre`, msg === "", msg);
  }
  {
    const r = await runCode({ ...base, lang: "js", code: SNIPPETS.js.find(s => s.id === "rut")!.code, input: sample });
    eq("ejemplo RUT: 12.345.678-5 es válido y se formatea; 12.345.678-9 no", [(r.result as { valido: boolean; formateado: string }).valido, (r.result as { formateado: string }).formateado, ((await runCode({ ...base, lang: "js", code: SNIPPETS.js.find(s => s.id === "rut")!.code, input: { ...sample, vars: { RUT: "12.345.678-9" } } })).result as { valido: boolean }).valido], [true, "12.345.678-5", false]);
    const iva = (await runCode({ ...base, lang: "js", code: SNIPPETS.js.find(s => s.id === "iva")!.code, input: { ...sample, steps: { filas: [{ bruto: 11900 }] } } })).result as Array<{ neto: number; iva: number; bruto: number }>;
    eq("ejemplo IVA 19 %: bruto 11.900 → neto 10.000 + IVA 1.900", [iva[0].neto, iva[0].iva, iva[0].bruto], [10000, 1900, 11900]);
    const m = (await runCode({ ...base, lang: "js", code: SNIPPETS.js.find(s => s.id === "montos")!.code, input: { ...sample, steps: { texto: "Total $ 9.990 y neto $8.395" } } })).result as { montos: number[]; suma: number };
    eq("ejemplo montos: «$ 9.990» es 9990", [m.montos, m.suma], [[9990, 8395], 18385]);
  }
  ok("el código de partida no menciona {{…}} (no se interpola, y el editor lo confundiría con una referencia)", Object.values(STARTER).every(s => !s.includes("{{")));
  eq("cada lenguaje tiene un código de partida y ejemplos", [Object.keys(STARTER).sort(), Object.keys(SNIPPETS).sort()], [["bash", "cmd", "js", "powershell", "python", "ts"], ["bash", "cmd", "js", "powershell", "python", "ts"]]);
  for (const sn of SNIPPETS.python) { if (!has("python")) { skip("ejemplos de Python"); break; } const msg = await rejects(runCode({ ...base, lang: "python", code: sn.code, input: sample })); ok(`ejemplo python «${sn.label}» corre`, msg === "", msg); }
  for (const sn of SNIPPETS.powershell) { if (!has("powershell")) { skip("ejemplos de PowerShell"); break; } const msg = await rejects(runCode({ ...base, lang: "powershell", code: sn.code, input: sample })); ok(`ejemplo powershell «${sn.label}» corre`, msg === "", msg); }
  for (const sn of SNIPPETS.bash) { if (!has("bash")) { skip("ejemplos de bash"); break; } const msg = await rejects(runCode({ ...base, lang: "bash", code: sn.code, input: sample })); ok(`ejemplo bash «${sn.label}» corre`, msg === "", msg); }
  for (const sn of SNIPPETS.cmd) { if (!has("cmd")) { skip("ejemplos de cmd"); break; } const msg = await rejects(runCode({ ...base, lang: "cmd", code: sn.code, input: sample })); ok(`ejemplo cmd «${sn.label}» corre`, msg === "", msg); }
  {
    const ts = await runCode({ ...base, lang: "ts", code: STARTER.ts });
    eq("el código de partida de TypeScript corre y los tipos se ignoran", ts.result, { ok: true });
  }

  // ================================================================ contrato de entrada y salida (js)
  console.log("código: contrato de entrada y salida");
  {
    const r = await runCode({ ...base, lang: "js", input: { trigger: {}, steps: { x: [1, 2, 3] }, vars: {} }, code: `console.log("hola registro"); return input.steps.x.length;` });
    eq("js «una vez»: devuelve el valor; console.log va al registro, no al resultado", [r.result, r.log.trim()], [3, "hola registro"]);
    const e = await runCode({ ...base, lang: "js", mode: "each", rows: [1, 2, 3], code: `return input.item * 2;` });
    eq("js «por fila»: [1,2,3] → [2,4,6]", e.result, [2, 4, 6]);
    const f = await runCode({ ...base, lang: "js", mode: "each", rows: [1, 2, 3, 4], code: `return input.item % 2 ? undefined : { n: input.item, i: input.index };` });
    eq("js «por fila»: devolver undefined descarta la fila (filtro)", f.result, [{ n: 2, i: 1 }, { n: 4, i: 3 }]);
    const o = await runCode({ ...base, lang: "js", rows: [10, 20], code: `return input.items;` });
    eq("js «una vez» con lista: llega entera como input.items", o.result, [10, 20]);
    const u = await runCode({ ...base, lang: "js", code: `return undefined;` });
    eq("devolver undefined = vacío (null)", u.result, null);
    const a = await runCode({ ...base, lang: "js", code: `await new Promise(r => setTimeout(r, 30)); const c = require("node:crypto"); return c.createHash("sha256").update("a").digest("hex").length;` });
    eq("js: await y require de módulos de Node funcionan", a.result, 64);
    ok("error del código: el mensaje dice qué falló", /boom adrede/.test(await rejects(runCode({ ...base, lang: "js", code: `throw new Error("boom adrede");` }))));
    const se = await rejects(runCode({ ...base, lang: "js", code: `retun 1 +;` }));
    ok("error de sintaxis: se avisa, con la línea", /SyntaxError|Unexpected/.test(se), se);
    const bi = await rejects(runCode({ ...base, lang: "js", code: `return { n: 10n };` }));
    ok("salida inválida (BigInt): error claro de JSON", /no se puede convertir a JSON/.test(bi), bi);
    const ci = await rejects(runCode({ ...base, lang: "js", code: `const o = {}; o.o = o; return o;` }));
    ok("salida inválida (referencia circular): error claro de JSON", /no se puede convertir a JSON/.test(ci), ci);
    const big = await rejects(runCode({ ...base, lang: "js", maxResult: 2000, code: `return "x".repeat(5000);` }));
    ok("salida demasiado grande: error con el tamaño (el tope real es de 8 MB)", /demasiado grande/.test(big), big);
    const ex = await rejects(runCode({ ...base, lang: "js", code: `process.exit(0);` }));
    ok("si el código termina con process.exit() sin devolver, lo dice", /sin devolver un resultado/.test(ex), ex);
    const bigIn = await rejects(runCode({ ...base, lang: "js", code: `return 1;`, input: { steps: { gigante: "x".repeat(17_000_000) } } }));
    ok("entrada de más de 16 MB: error claro", /máximo son 16 MB/.test(bigIn), bigIn);
    const ts = await runCode({ ...base, lang: "ts", code: `const f = (n: number): number => n + 1; return f(input.vars.n as number);`, input: { trigger: {}, steps: {}, vars: { n: 41 } } });
    eq("TypeScript: los tipos se ignoran y corre", ts.result, 42);
    const ucode = await runCode({ ...base, lang: "js", code: `return "ñandú — 日本語";` });
    eq("Unicode ida y vuelta", ucode.result, "ñandú — 日本語");
  }
  // {{…}} NO se interpola; el dato llega solo por input
  {
    const nasty = `"; process.exit(1); //' \`\${x}\``;
    const r = await runCode({ ...base, lang: "js", input: { trigger: { body: nasty }, steps: {}, vars: {} }, code: `return { literal: "{{trigger.body}}", dato: input.trigger.body };` });
    eq("el texto «{{trigger.body}}» del código queda literal y el dato (con comillas y process.exit) llega intacto por input", r.result, { literal: "{{trigger.body}}", dato: nasty });
  }

  // ================================================================ otros lenguajes
  console.log("código: python, powershell, bash y cmd");
  if (has("python")) {
    const r = await runCode({ ...base, lang: "python", input: { trigger: {}, steps: { x: [1, 2, 3] }, vars: {} }, code: `def main(entrada):\n    print("py!")\n    return {"n": len(entrada["steps"]["x"]), "t": "ñ á"}\n` });
    eq("python: def main(entrada) devuelve un objeto; print va al registro", [r.result, r.log.trim()], [{ n: 3, t: "ñ á" }, "py!"]);
    eq("python por fila: descarta None", (await runCode({ ...base, lang: "python", mode: "each", rows: [1, 2, 3], code: `def main(e):\n    return None if e["item"] == 2 else e["item"] * 10\n` })).result, [10, 30]);
    ok("python: sin main, el error lo explica", /falta definir/.test(await rejects(runCode({ ...base, lang: "python", code: `x = 1\n` }))));
    ok("python: una excepción trae el mensaje", /ValueError: feo/.test(await rejects(runCode({ ...base, lang: "python", code: `def main(e):\n    raise ValueError("feo")\n` }))));
  } else skip("Python");
  if (has("powershell")) {
    const r = await runCode({ ...base, lang: "powershell", input: { trigger: {}, steps: { x: [1, 2, 3] }, vars: {} }, code: `Write-Host "ps!"\n@{ n = @($entrada.steps.x).Count; t = "ñ á" }` });
    eq("powershell: $entrada trae los datos; lo que emite el script es el resultado; Write-Host va al registro", [(r.result as { n: number }).n, (r.result as { t: string }).t, r.log.trim()], [3, "ñ á", "ps!"]);
    ok("powershell: un error del script se informa", /boom ps/.test(await rejects(runCode({ ...base, lang: "powershell", code: `throw "boom ps"` }))));
    eq("powershell por fila", (await runCode({ ...base, lang: "powershell", mode: "each", rows: [1, 2], code: `$entrada.item * 3` })).result, [3, 6]);
  } else skip("PowerShell");
  if (has("bash")) {
    eq("bash: escribe JSON en PRADERA_OUTPUT", (await runCode({ ...base, lang: "bash", code: `printf '{"a": 1}' > "$PRADERA_OUTPUT"` })).result, { a: 1 });
    eq("bash sin archivo de salida: lo que imprime en stdout como texto", (await runCode({ ...base, lang: "bash", code: `echo hola` })).result, "hola");
    eq("bash sin archivo de salida: stdout que es JSON se entrega ya convertido", (await runCode({ ...base, lang: "bash", code: `echo '{"b": [1,2]}'` })).result, { b: [1, 2] });
    const e = await runCode({ ...base, lang: "bash", input: { trigger: {}, steps: { n: 7 }, vars: {} }, code: `grep -o '"n":[0-9]*' "$PRADERA_INPUT"` });
    eq("bash: PRADERA_INPUT apunta al JSON con los datos del flujo", e.result, '"n":7');
    ok("bash: código de salida distinto de 0 es un error", /código 3/.test(await rejects(runCode({ ...base, lang: "bash", code: `echo mal >&2; exit 3` }))));
  } else skip("bash");
  if (has("cmd")) {
    eq("cmd: lo que imprime es el resultado", (await runCode({ ...base, lang: "cmd", code: `echo hola cmd` })).result, "hola cmd");
    eq("cmd: escribe JSON en PRADERA_OUTPUT", (await runCode({ ...base, lang: "cmd", code: `echo {"ok": true} > "%PRADERA_OUTPUT%"` })).result, { ok: true });
  } else skip("cmd (solo existe en Windows)");

  // ================================================================ intérprete ausente / python falso de la Microsoft Store
  console.log("código: detección de intérpretes");
  {
    const realPath = process.env.PATH ?? "", empty = await fs.mkdtemp(path.join(tmp, "sin-nada-"));
    process.env.PATH = empty; resetInterpreterCache();
    try {
      const msg = await rejects(runCode({ ...base, lang: "python", code: `def main(e): return 1\n` }));
      ok("Python ausente: error claro que dice qué instalar y que Pradera no instala nada", /Python 3/.test(msg) && /python\.org/.test(msg) && /no instala nada/.test(msg), msg);
      eq("detectInterpreters informa Python ausente con la pista", [(await detectInterpreters(true)).python.found, /python\.org/.test((await detectInterpreters()).python.hint ?? "")], [false, true]);
    } finally { process.env.PATH = realPath; resetInterpreterCache(); }
    if (has("python")) {
      // un «python» que no dice «Python 3.x» (como el de la Microsoft Store) se descarta y se sigue buscando
      const fake = await fs.mkdtemp(path.join(tmp, "falso-")), ext = process.platform === "win32" ? ".exe" : "";
      for (const n of ["python", "python3"]) { try { await fs.link(process.execPath, path.join(fake, n + ext)); } catch { await fs.copyFile(process.execPath, path.join(fake, n + ext)); } }
      const realPy = (await findInterpreter("python", true))!;
      process.env.PATH = [fake, path.dirname(realPy.cmd)].join(path.delimiter); resetInterpreterCache();
      try {
        const got = await findInterpreter("python", true);
        ok("un «python» falso (no imprime «Python 3.x») se descarta y se usa el verdadero que viene después", !!got && path.dirname(got.cmd) !== fake && /^3\./.test(got.version), JSON.stringify(got));
      } finally { process.env.PATH = realPath; resetInterpreterCache(); }
    } else skip("prueba del Python falso");
    const nr = await probeNodeRuntime([{ cmd: path.join(tmp, "no-existe", "node"), label: "falso" }, { cmd: process.execPath, label: "bueno" }]);
    eq("JS con permisos: si el primer ejecutable no arranca, usa el siguiente (respaldo a «node» del PATH)", [nr.label, /permission/.test(nr.permFlag)], ["bueno", true]);
    const none = await rejects(probeNodeRuntime([{ cmd: path.join(tmp, "no-existe", "node"), label: "falso" }]));
    ok("JS sin ningún Node que sirva: error claro, nunca corre sin permisos", /Node 20 o superior/.test(none) && /no corre código sin esa contención/.test(none), none);
  }

  // ================================================================ entorno mínimo y secretos
  console.log("código: entorno mínimo y secretos");
  {
    process.env.PRADERA_TEST_FUGA = "1";
    try {
      const r = await runCode({ ...base, lang: "js", env: { MI_VAR: "declarada" }, code: `return { fuga: process.env.PRADERA_TEST_FUGA ?? null, declarada: process.env.MI_VAR, path: typeof process.env.PATH, nombres: Object.keys(process.env).filter(k => /^PRADERA_/.test(k)).sort() };` });
      const v = r.result as { fuga: string | null; declarada: string; path: string; nombres: string[] };
      eq("una variable del host (PRADERA_TEST_FUGA) NO llega al código; la declarada sí; PATH sí", [v.fuga, v.declarada, v.path], [null, "declarada", "string"]);
      ok("solo existen las variables internas PRADERA_INPUT/OUTPUT/USER", v.nombres.every(n => ["PRADERA_INPUT", "PRADERA_OUTPUT", "PRADERA_USER", "PRADERA_ROWS"].includes(n)), JSON.stringify(v.nombres));
      ok("minimalEnv no copia process.env", !("PRADERA_TEST_FUGA" in minimalEnv()) && Object.keys(minimalEnv()).length < 40);
      if (has("bash")) eq("bash tampoco hereda el entorno del IDE", (await runCode({ ...base, lang: "bash", code: `echo "<$PRADERA_TEST_FUGA>"` })).result, "<>");
      if (has("python")) eq("python tampoco hereda el entorno del IDE", (await runCode({ ...base, lang: "python", code: `import os\ndef main(e):\n    return os.environ.get("PRADERA_TEST_FUGA")\n` })).result, null);
    } finally { delete process.env.PRADERA_TEST_FUGA; }
    const SECRET = "sk-PRUEBA-live-SECRETO-0123456789";
    const lines: string[] = [];
    const r = await runCode({ ...base, lang: "js", secrets: [SECRET], env: { API_KEY: SECRET }, onLog: l => lines.push(l),
      code: `const t = require("node:fs").readFileSync(process.env.PRADERA_INPUT, "utf8"); console.log("clave: " + process.env.API_KEY); console.error("err " + process.env.API_KEY); return { ve: process.env.API_KEY === ${JSON.stringify(SECRET)}, enArchivo: t.includes(${JSON.stringify(SECRET)}), devuelve: process.env.API_KEY };` });
    const v = r.result as { ve: boolean; enArchivo: boolean; devuelve: string };
    eq("el proceso ve el secreto por su variable declarada y NO está en el archivo de entrada", [v.ve, v.enArchivo], [true, false]);
    ok("el secreto sale tapado en el resultado, el registro y las líneas que van al canal de salida", v.devuelve === "••••" && !r.log.includes(SECRET) && r.log.includes("clave: ••••") && lines.length === 2 && lines.every(l => !l.includes(SECRET)), JSON.stringify({ v, log: r.log, lines }));
    const err = await runCode({ ...base, lang: "js", secrets: [SECRET], env: { API_KEY: SECRET }, code: `throw new Error("falló con " + process.env.API_KEY);` }).then(() => null, (e: CodeError) => e);
    ok("el secreto sale tapado también en los errores y en el registro del error", !!err && !err.message.includes(SECRET) && err.message.includes("••••") && !err.log.includes(SECRET), err?.message);
  }

  // ================================================================ permisos de Node (contención, NO aislamiento)
  console.log("código: contención de js bajo permisos (no es un sandbox: la red sigue abierta)");
  {
    const outside = path.join(tmp, "fuera.txt"); await fs.writeFile(outside, "secreto");
    const r = await runCode({ ...base, lang: "js", env: { FUERA: outside }, code: `
      const fs = require("node:fs"), out = {};
      try { fs.readFileSync(process.env.FUERA); out.leer = "LEYO"; } catch (e) { out.leer = e.code; }
      try { fs.writeFileSync(process.env.FUERA + ".nuevo", "x"); out.escribir = "ESCRIBIO"; } catch (e) { out.escribir = e.code; }
      try { require("node:child_process").execSync("echo hola"); out.proceso = "LANZO"; } catch (e) { out.proceso = e.code; }
      try { new (require("node:worker_threads").Worker)("1", { eval: true }); out.hilo = "LANZO"; } catch (e) { out.hilo = e.code; }
      out.fetch = typeof fetch;
      return out;` });
    eq("js: leer, escribir fuera de su carpeta y lanzar procesos o hilos se deniega (ERR_ACCESS_DENIED); fetch sigue existiendo (la red NO se corta)", r.result, { leer: "ERR_ACCESS_DENIED", escribir: "ERR_ACCESS_DENIED", proceso: "ERR_ACCESS_DENIED", hilo: "ERR_ACCESS_DENIED", fetch: "function" });
    ok("lo denegado no dejó nada escrito", !fsSync.existsSync(outside + ".nuevo"));
    const work = await fs.mkdtemp(path.join(tmp, "trabajo-")); await fs.writeFile(path.join(work, "dato.txt"), "dentro");
    const w = await runCode({ ...base, lang: "js", cwd: work, code: `const fs = require("node:fs"); fs.writeFileSync("salida.txt", "escrito"); return fs.readFileSync("dato.txt", "utf8");` });
    eq("la carpeta de trabajo declarada sí se puede leer y escribir", [w.result, await fs.readFile(path.join(work, "salida.txt"), "utf8")], ["dentro", "escrito"]);
    ok("una carpeta de trabajo que no existe se rechaza antes de correr", /no existe/.test(await rejects(runCode({ ...base, lang: "js", cwd: path.join(tmp, "nada-de-nada"), code: `return 1;` }))));
  }

  // ================================================================ tiempo, salida, carpeta temporal y concurrencia
  console.log("código: tiempo, salida, limpieza y concurrencia");
  {
    const t0 = Date.now();
    const msg = await rejects(runCode({ ...base, timeoutMs: 1500, lang: "js", code: `while (true) {}` }));
    ok("bucle infinito: se corta a los 1,5 s con un mensaje legible", /tardó más de 2 s y se detuvo/.test(msg) && Date.now() - t0 < 20_000, `${msg} (${Date.now() - t0} ms)`);
    const big = await runCode({ ...base, lang: "js", code: `const l = "x".repeat(99) + "\\n"; for (let i = 0; i < 50000; i++) process.stdout.write(l); return "listo";` });
    ok("salida de ~5 MB: el flujo no revienta, el registro se corta en 1 MB (queda la cola) y se marca", big.result === "listo" && big.log.length <= 1_000_000 && big.log.length > 900_000 && big.truncated, `${big.log.length} ${big.truncated}`);
    ok("la carpeta temporal se borró en los casos que fallaron y en los que terminaron bien", (await left()).length === 0, (await left()).join(","));
    await rejects(runCode({ ...base, lang: "js", code: `throw new Error("x");` }));
    await rejects(runCode({ ...base, timeoutMs: 1200, lang: "js", code: `await new Promise(() => setInterval(() => {}, 1000));` }));
    ok("tampoco quedan carpetas tras un error ni tras vencer el tiempo", (await left()).length === 0, (await left()).join(","));
    eq("no queda ningún proceso vivo", codeStats.live, 0);
  }
  {
    // árbol de procesos: un programa que lanza un hijo; al vencer el tiempo mueren los dos
    const dir = await fs.mkdtemp(path.join(tmp, "arbol-")), pidFile = path.join(dir, "nieto.pid"), script = path.join(dir, "padre.js");
    await fs.writeFile(script, `const { spawn } = require("child_process");
spawn(process.execPath, ["-e", "require('fs').writeFileSync(process.argv[1], String(process.pid)); setInterval(() => {}, 1000)", ${JSON.stringify(pidFile)}], { stdio: "ignore" });
setInterval(() => {}, 1000);`);
    const msg = await rejects(runProgram({ program: process.execPath, args: [script], timeoutMs: 2500, storageDir: storage }));
    ok("programa que lanza otro: al vencer el tiempo se informa", /tardó más de/.test(msg), msg);
    const nieto = Number(await fs.readFile(pidFile, "utf8").catch(() => "0"));
    let dead = false; for (let i = 0; i < 50 && nieto; i++) { if (!alive(nieto)) { dead = true; break; } await sleep(100); }
    ok("y el árbol completo muere (el proceso nieto ya no está)", nieto > 0 && dead, `pid ${nieto}`);
  }
  {
    const dir = await fs.mkdtemp(path.join(tmp, "conc-")), script = path.join(dir, "duerme.js");
    await fs.writeFile(script, `setTimeout(() => console.log("listo"), 700);`);
    codeStats.peak = 0;
    const res = await Promise.all(Array.from({ length: 6 }, () => runProgram({ program: process.execPath, args: [script], timeoutMs: 20_000, storageDir: storage })));
    eq("6 ejecuciones a la vez: todas terminan, y nunca hay más de 4 procesos vivos", [res.every(r => r.result.codigo === 0 && r.result.salida.trim() === "listo"), codeStats.peak <= MAX_PROCS, codeStats.peak >= 2], [true, true, true]);
  }

  // ================================================================ ejecutar programa: sin shell
  console.log("programa: argumentos sin shell");
  {
    const dir = await fs.mkdtemp(path.join(tmp, "prog-")), script = path.join(dir, "argv.js");
    await fs.writeFile(script, `console.log(JSON.stringify(process.argv.slice(2)));`);
    const weird = ["a b", `"comillas"`, "x; echo PWNED", "$(echo hi)", "%PATH%", "ñandú — 日本語", "", "--flag=a&b|c>d", "`x`", "'simple'", "\\\\ruta\\\\con barras\\\\", "línea1\nlínea2"];
    const r = await runProgram({ program: process.execPath, args: [script, ...weird], timeoutMs: 20_000, storageDir: storage });
    eq("cada argumento llega al programa tal cual, con espacios, comillas, ; $() % & | > y vacío (sin pasar por ningún shell)", JSON.parse(r.result.salida), weird);
    const code3 = await runProgram({ program: process.execPath, args: ["-e", "process.stderr.write('mal'); process.exit(3)"], timeoutMs: 20_000, storageDir: storage });
    eq("un programa que termina con error entrega {codigo, salida, error} sin lanzar", [code3.result.codigo, code3.result.salida, code3.result.error], [3, "", "mal"]);
    ok("un programa que no existe: error claro", /no encuentro el programa «programa-que-no-existe-xyz»/.test(await rejects(runProgram({ program: "programa-que-no-existe-xyz", args: [], timeoutMs: 5000, storageDir: storage }))));
    if (process.platform === "win32") {
      const cmdFile = path.join(dir, "x.cmd"); await fs.writeFile(cmdFile, "@echo hola\r\n");
      ok("Windows: un .cmd/.bat se rechaza (necesita un shell que reinterpreta los argumentos)", /\.cmd\/\.bat/.test(await rejects(runProgram({ program: cmdFile, args: [], timeoutMs: 5000, storageDir: storage }))));
    }
    const sec = await runProgram({ program: process.execPath, args: ["-e", "console.log(process.env.TOK); console.log(process.env.PRADERA_TEST_FUGA)"], env: { TOK: "token-SECRETO-99999" }, secrets: ["token-SECRETO-99999"], timeoutMs: 20_000, storageDir: storage });
    eq("programa: ve solo lo declarado y el secreto sale tapado", sec.result.salida.trim().split(/\r?\n/), ["••••", "undefined"]);
  }

  // ================================================================ compuerta de aprobación (motor)
  console.log("código: aprobación por huella en el motor");
  const mk = (steps: Step[], o: { vars?: Record<string, string>; secretNames?: string[]; secrets?: string[]; approve?: (s: Step) => boolean; real?: boolean; id?: string } = {}) => {
    const tpl: FlowTemplate = { schema: "pradera.flow/1", id: o.id ?? "cod", name: "Cód", version: 1, vars: Object.fromEntries((o.secretNames ?? []).map(n => [n, { secret: true }])), steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, ...steps] };
    const bot: Bot = { schema: "pradera.bot/1", id: "c1", name: "Codi", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "fake", vars: Object.fromEntries((o.secretNames ?? []).map(n => [n, null])), template: { id: tpl.id, version: 1 } };
    const vars = o.vars ?? {}, approved = new Set<string>(), asked: string[] = [], recs: RunRecord[] = [], outLines: string[] = [], ch = new EventEmitter<void>();
    const store = { get bots() { return [bot]; }, bot: (id: string) => (id === bot.id ? bot : undefined), template: () => tpl, onChange: ch.event, plainVars: () => vars, resolveVars: async () => vars, setLastRun: async () => {},
      addRun: async (r: RunRecord) => { recs.push(r); }, secretValues: () => o.secrets ?? [], webhookToken: async () => undefined,
      codeApproved: (h: string) => approved.has(h), approveCode: async (h: string) => { approved.add(h); } };
    const deps = o.real ? { autoPoll: false } : { autoPoll: false, approveCode: async (s: Step) => { asked.push(s.id); const yes = (o.approve ?? (() => true))(s); if (yes) approved.add(codeHash(s)); return yes; } };
    const runner = new FlowRunner(store as never, { run: async () => "[]" } as never, { appendLine: (l: string) => outLines.push(l), append: () => {}, show: () => {} } as never, storage, undefined, undefined, deps);
    return { tpl, runner, approved, asked, recs, outLines, store, run: async (type: string, extra: Record<string, unknown> = {}) => { const n = recs.length; await runner.run("c1", { type: type as never, ...extra }); return recs[n]; } };
  };
  const stepA: CodeStep = { id: "s1", kind: "code", title: "Calcular", lang: "js", code: `return input.trigger.body ?? "sin dato";`, saveAs: "res" };
  {
    const g = mk([stepA]);
    const spawned0 = codeStats.spawned;
    const r1 = await g.run("manual");
    ok("a mano y sin aprobar: se le muestra a la persona y, al aprobar, corre y queda recordada la huella", r1.ok && r1.steps[1].output === "sin dato" && g.asked.length === 1 && g.approved.has(codeHash(stepA)), JSON.stringify(r1));
    await g.run("manual");
    eq("la segunda vez ya está aprobada: no se vuelve a preguntar", g.asked.length, 1);
    const no = mk([stepA], { approve: () => false }), sp = codeStats.spawned;
    const r2 = await no.run("manual");
    ok("si la persona no aprueba: no corre (ningún proceso nuevo) y el error lo dice", !r2.ok && /no fue aprobado/.test(r2.error ?? "") && codeStats.spawned === sp && no.approved.size === 0, JSON.stringify(r2));
    const mut = mk([stepA]); await mut.run("manual"); mut.tpl.steps[1] = { ...stepA, code: stepA.code + " " };
    const rr = await mut.run("manual");
    eq("cambiar un solo carácter del código invalida la aprobación y se pide de nuevo", [mut.asked.length, rr.ok], [2, true]);
    ok("las ejecuciones aprobadas sí lanzaron procesos", codeStats.spawned > spawned0);
  }
  {
    // desatendido: nadie ve un cuadro, así que NO corre y falla con un aviso claro
    const g = mk([{ ...stepA, code: `return "no debe correr";` }]);
    const sp = codeStats.spawned, before = shown.length;
    const res: RunRecord[] = [];
    for (const kind of ["cron", "folder", "onSave", "webhook", "rss", "email", "telegram", "error"]) res.push(await g.run(kind, kind === "webhook" ? { body: { x: 1 } } : {}));
    ok("horario, carpeta, guardar, webhook, RSS, correo, Telegram y flujo de error: ninguno corre código sin aprobar", res.every(r => !r.ok && /Código sin aprobar en «Calcular»/.test(r.error ?? "") && /nunca aprueban solas/.test(r.error ?? "")), JSON.stringify(res.map(r => r.error)));
    ok("sin abrir cuadros que nadie vería: no se preguntó nada y no se lanzó ningún proceso", g.asked.length === 0 && codeStats.spawned === sp && !shown.slice(before).some(s => /Apruebas|aprueba este código/.test(s)), shown.slice(before).join("|"));
    await g.store.approveCode(codeHash(g.tpl.steps[1]), { title: "x" });
    const w = await g.run("webhook", { body: "dato" });
    ok("tras aprobar la huella, el mismo webhook sí corre", w.ok && w.steps[1].output === "no debe correr", JSON.stringify(w));
  }
  {
    // plantilla importada / del agente: nada viene aprobado
    const memento = new Map<string, unknown>(), gs = { get: (k: string, d?: unknown) => (memento.has(k) ? memento.get(k) : d), update: async (k: string, v: unknown) => { memento.set(k, v); } };
    const ctx = { globalState: gs, secrets: { get: async () => undefined, store: async () => {}, delete: async () => {} }, globalStorageUri: { fsPath: path.join(tmp, "gs") } };
    const store = new Store(ctx as never);
    const tpl: FlowTemplate = { schema: "pradera.flow/1", id: "importada", name: "Importada", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "webhook" }, { ...stepA, approved: true, aprobado: true } as never] };
    const file = path.join(tmp, "importada.flow.json"); await fs.writeFile(file, JSON.stringify(tpl));
    const msg = await store.importFile({ fsPath: file } as never);
    ok("importar una plantilla con código avisa cuántas tarjetas vienen SIN aprobar", /1 tarjeta de código SIN aprobar/.test(msg), msg);
    eq("importada (aunque traiga «approved: true» escrito): la huella NO está aprobada", [store.codeApproved(codeHash(tpl.steps[1])), store.approvedHashes()], [false, []]);
    const bundle = path.join(tmp, "bundle.json"); await fs.writeFile(bundle, JSON.stringify({ schema: "pradera.bundle/1", bots: [], templates: [{ ...tpl, id: "otra" }] }));
    ok("un bundle también avisa", /1 tarjeta de código viene SIN aprobar/.test(await store.importFile({ fsPath: bundle } as never)));
    await store.approveCode(codeHash(tpl.steps[1]), { title: "Calcular", template: "importada" });
    eq("aprobada por la persona: queda guardada en el host y sobrevive a reabrir el store", [store.codeApproved(codeHash(tpl.steps[1])), new Store(ctx as never).codeApproved(codeHash(tpl.steps[1]))], [true, true]);
    const exp = path.join(tmp, "exp.json"); await store.exportBundle({ fsPath: exp } as never, undefined, undefined, true);
    ok("las aprobaciones no viajan en las exportaciones (el que importa decide)", !(await fs.readFile(exp, "utf8")).includes(codeHash(tpl.steps[1])));
    for (let i = 0; i < 1003; i++) await store.approveCode(sha256("h" + i), { title: "t" });
    ok("el registro de aprobaciones está acotado (máx. 1000: salen las más viejas)", store.approvedHashes().length <= 1000 && store.codeApproved(sha256("h1002")), String(store.approvedHashes().length));
    // el agente: no tiene cómo aprobar y lo que escribe llega sin aprobar
    const reply = parseReply("Listo.\n```flow\n" + JSON.stringify({ ...tpl, id: "del-agente", steps: [tpl.steps[0], { ...stepA, id: "s9", code: "return 'agente';", approved: true } as never] }) + "\n```");
    const fresh = new Store({ ...ctx, globalState: { get: (_k: string, d?: unknown) => d, update: async () => {} } } as never);
    ok("una plantilla del agente con código llega SIN aprobar, aunque diga approved: true", !!reply.flow && !reply.error && !fresh.codeApproved(codeHash(reply.flow.steps[1])));
    const chat = await fs.readFile(path.join(root, "src", "agent", "chatPanel.ts"), "utf8");
    ok("el chat del agente no tiene ningún camino para aprobar (no usa approveCode, askCodeApproval ni code:approve)", !/approveCode|askCodeApproval|code:approve/.test(chat) && !/code:approve/.test(MODULE_CATALOG));
    const gF = mk([stepA]); gF.tpl.steps[1] = { ...stepA, code: "return 'x';", approved: true } as never;
    const rf = await gF.run("webhook");
    ok("y por webhook esa tarjeta del agente no corre hasta que una persona la apruebe", !rf.ok && /sin aprobar/.test(rf.error ?? ""));
  }
  {
    // sin doble confirmación: pradera.confirmWrites no se aplica a estas dos tarjetas
    config.confirmWrites = true;
    try {
      const g = mk([{ ...stepA, writes: true } as CodeStep]); await g.store.approveCode(codeHash(g.tpl.steps[1]), { title: "x" });
      const before = shown.length; const r = await g.run("manual");
      ok("con confirmWrites activo, una tarjeta de código ya aprobada corre sin preguntar otra vez (aunque diga writes)", r.ok && !shown.slice(before).some(s => /escribe o envía/.test(s)), shown.slice(before).join("|"));
    } finally { delete config.confirmWrites; }
  }
  {
    // el cuadro REAL del IDE (sin doble de prueba): muestra el código completo, no promete aislamiento, y solo aprueba con un clic de la persona
    const dialogs: Array<{ msg: string; detail: string; buttons: string[] }> = [];
    hooks.answer = (_l, msg, items) => { const o = items.find(i => typeof i === "object") as { detail?: string } | undefined; const buttons = items.filter(i => typeof i === "string") as string[]; dialogs.push({ msg, detail: o?.detail ?? "", buttons }); return buttons.includes("Ver código completo") ? "Ver código completo" : buttons.includes("Aprobar") ? "Aprobar" : undefined; };
    try {
      const g = mk([{ ...stepA, code: `// cálculo corto\nreturn 41 + 1;`, env: { API_KEY: "{{vars.API_KEY}}" } }], { real: true });
      const r = await g.run("manual");
      ok("cuadro del IDE: muestra el código completo, las variables que recibe y que NO hay aislamiento; al aprobar corre", r.ok && r.steps[1].output === "42" && dialogs.length === 1 && dialogs[0].detail.includes("return 41 + 1;") && /API_KEY ← \{\{vars\.API_KEY\}\}/.test(dialogs[0].detail) && /NO es un aislamiento/.test(dialogs[0].detail) && dialogs[0].buttons.join() === "Aprobar", JSON.stringify(dialogs));
      dialogs.length = 0;
      const largo = mk([{ ...stepA, code: "// " + "x".repeat(2000) + "\nreturn 1;" }], { real: true });
      const rl = await largo.run("manual");
      ok("código largo: primero se ofrece verlo completo y solo después aprobar (2 cuadros)", rl.ok && dialogs.length === 2 && dialogs[0].buttons.join() === "Ver código completo" && dialogs[1].buttons.join() === "Aprobar", JSON.stringify(dialogs.map(d => d.buttons)));
      hooks.answer = () => undefined;
      const cerrado = mk([stepA], { real: true }); const rc = await cerrado.run("manual");
      ok("cerrar el cuadro sin responder = no aprueba", !rc.ok && /no fue aprobado/.test(rc.error ?? "") && cerrado.approved.size === 0, JSON.stringify(rc));
    } finally { delete hooks.answer; }
  }

  // ================================================================ interpolación, vars, secretos y registro (motor)
  console.log("código: datos, secretos y registro en el motor");
  {
    const nasty = `"; process.exit(1); //`;
    const g = mk([
      { id: "s1", kind: "code", title: "Literal", lang: "js", code: `return "{{trigger.body}}";`, saveAs: "lit" },
      { id: "s2", kind: "code", title: "Dato", lang: "js", code: `console.log("visto", typeof input.trigger.body); return input.trigger.body;`, saveAs: "dato" },
      { id: "s3", kind: "code", title: "Entorno", lang: "js", env: { A: "{{trigger.body}}", B: "{{vars.PUB}}", C: "fijo" }, code: `return [process.env.A, process.env.B, process.env.C];`, saveAs: "envv" },
    ], { vars: { PUB: "publico" } });
    for (const s of g.tpl.steps.slice(1)) await g.store.approveCode(codeHash(s), { title: "x" });
    const r = await g.run("webhook", { body: nasty });
    eq("webhook con comillas y process.exit(): el texto del código queda literal y el dato llega por input", [r.ok, r.steps[1].output, r.steps[2].output], [true, "{{trigger.body}}", nasty]);
    eq("las variables de entorno solo interpolan {{vars.X}}: un dato del flujo NO entra por ahí", JSON.parse(r.steps[3].output!), ["", "publico", "fijo"]);
    ok("lo que escribió el código queda en el historial (log) y en el canal de salida", r.steps[2].log === "visto string" && g.outLines.some(l => /\[código\] Dato: visto string/.test(l)), JSON.stringify(r.steps[2]));
  }
  {
    const SECRET = "sk-PRUEBA-live-SECRETO-ABCDEF123456";
    const mkS = (code: string) => mk([{ id: "s1", kind: "code", title: "Con secreto", lang: "js", env: { API_KEY: "{{vars.API_KEY}}" }, code, saveAs: "r" }, { id: "s2", kind: "notify", title: "avisar", message: "ok" }], { vars: { API_KEY: SECRET, PUB: "visible" }, secretNames: ["API_KEY"], secrets: [SECRET] });
    const g = mkS(`console.log("la clave es " + process.env.API_KEY); console.error("y " + process.env.API_KEY); return { clave: process.env.API_KEY, vars: input.vars, enInput: JSON.stringify(input).includes(${JSON.stringify(SECRET)}) };`);
    await g.store.approveCode(codeHash(g.tpl.steps[1]), { title: "x" });
    const r = await g.run("manual");
    const all = JSON.stringify(r) + g.outLines.join("\n") + shown.join("\n");
    ok("el secreto NO aparece en el historial, el registro, el canal de salida ni los avisos", r.ok && !all.includes(SECRET) && r.steps[1].output!.includes("••••") && (r.steps[1].log ?? "").includes("la clave es ••••"), all.slice(0, 600));
    const v = JSON.parse(r.steps[1].output!);
    eq("el código nunca recibe el secreto en input (ni en vars ni en ningún dato); las entradas públicas sí", [v.enInput, v.vars], [false, { PUB: "visible" }]);
    const bad = mkS(`throw new Error("fallo con " + process.env.API_KEY);`); await bad.store.approveCode(codeHash(bad.tpl.steps[1]), { title: "x" });
    const rb = await bad.run("manual");
    ok("un error que menciona el secreto también sale tapado (error, historial y registro)", !rb.ok && !JSON.stringify(rb).includes(SECRET) && /••••/.test(rb.error ?? "") && !bad.outLines.join("").includes(SECRET), JSON.stringify(rb).slice(0, 400));
  }
  {
    // reintentos: cada intento mata su proceso; no quedan huérfanos ni carpetas
    const g = mk([{ id: "s1", kind: "code", title: "Se cuelga", lang: "js", timeout: 1, retries: 1, code: `await new Promise(() => setInterval(() => {}, 100));` }]);
    await g.store.approveCode(codeHash(g.tpl.steps[1]), { title: "x" });
    const t0 = Date.now(), r = await g.run("manual");
    ok("retries con tiempo vencido: falla con el mensaje de tiempo, sin procesos vivos ni carpetas temporales", !r.ok && /tardó más de 1 s/.test(r.error ?? "") && codeStats.live === 0 && (await left()).length === 0 && Date.now() - t0 < 30_000, `${r.error} live=${codeStats.live} ${(await left()).join(",")}`);
  }

  // ================================================================ modo «Probar»
  console.log("código: modo «Probar» del editor");
  {
    const pyStep: CodeStep = { id: "s2", kind: "code", title: "Python", lang: "python", code: `def main(e):\n    return 5\n`, saveAs: "py" };
    const cmdStep: ProgramStep = { id: "s3", kind: "program", title: "Prog", program: process.execPath, args: ["-e", "console.log(7)"], saveAs: "pg" };
    const eachStep: CodeStep = { id: "s4", kind: "code", title: "Por fila", lang: "js", mode: "each", rows: "{{steps.filas}}", code: `return input.item;`, saveAs: "porfila" };
    const filas: Step = { id: "s0", kind: "logic", title: "filas", op: "set", value: [1, 2, 3, 4, 5], saveAs: "filas" };
    const g = mk([filas, stepA, pyStep, cmdStep, eachStep]);
    const unapproved = await g.runner.test(g.tpl, undefined, undefined, "c1");
    const n1 = g.asked.length;
    ok("«Probar» con JS sin aprobar: pide aprobación (no corre código de terceros solo por abrir el editor)", g.asked.includes("s1") && g.asked.includes("s4") && !g.asked.includes("s2") && !g.asked.includes("s3") && unapproved.steps.find(s => s.id === "s1")?.status === "ok", JSON.stringify([g.asked, unapproved.steps.map(s => [s.id, s.status])]));
    const st = (r: typeof unapproved, id: string) => r.steps.find(x => x.id === id)!;
    eq("Python y programa sin «probable» se saltan como una escritura, aunque estén aprobados", [st(unapproved, "s2").skipped, st(unapproved, "s3").skipped], [true, true]);
    for (const s of g.tpl.steps.slice(1)) await g.store.approveCode(codeHash(s), { title: "x" });
    const a = await g.runner.test(g.tpl, undefined, undefined, "c1");
    eq("JS aprobado corre de verdad en «Probar» y «por fila» toma solo las 2 primeras filas", [st(a, "s1").output, JSON.parse(st(a, "s4").output!)], ["sin dato", [1, 2]]);
    ok("ya aprobado: no se pregunta de nuevo", g.asked.length === n1);
    if (has("python")) {
      g.tpl.steps[3] = { ...pyStep, testable: true }; g.tpl.steps[4] = { ...cmdStep, testable: true };
      const sinAprobar = await g.runner.test(g.tpl, undefined, undefined, "c1");
      ok("marcar «probable» cambia la huella: pide aprobar de nuevo antes de correr en la prueba", g.asked.length === n1 + 2 && st(sinAprobar, "s2").status === "ok" && !st(sinAprobar, "s2").skipped && st(sinAprobar, "s2").output === "5" && st(sinAprobar, "s3").output!.includes("7"), JSON.stringify([g.asked, st(sinAprobar, "s2"), st(sinAprobar, "s3")]));
    } else skip("Python «probable» en la prueba");
  }

  // ================================================================ intérpretes: resumen
  console.log(`  intérpretes en este equipo: ${Object.entries(info).map(([k, v]) => `${k}=${v.found ? "sí" : "no"}`).join(" ")}`);
  eq("todo proceso terminó y no quedan carpetas temporales", [codeStats.live, (await left()).length, isCodeStep(stepA), whichAll("node").length > 0], [0, 0, true, true]);
}
