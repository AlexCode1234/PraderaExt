/**
 * Ejemplos de la tarjeta «Código», por lenguaje (menú «Ejemplos» del editor). Sin dependencias: los usa el webview.
 * Los de js/ts son el CUERPO de una función async (reciben `input` y terminan con `return`); los de Python definen `main(entrada)`;
 * los de PowerShell usan `$entrada`; los de bash y cmd leen PRADERA_INPUT y pueden escribir JSON en PRADERA_OUTPUT.
 * Ninguno toca la red ni escribe archivos. Todos se prueban en test/codigo.ts.
 */
export interface Snippet { id: string; label: string; code: string }

const JS: Snippet[] = [
  { id: "leer", label: "Leer los datos del flujo (input)", code: `// input.trigger = datos del disparador (p. ej. input.trigger.body de un webhook)
// input.steps   = lo que dejaron las tarjetas anteriores, por su «Guardar como»
// input.vars    = las entradas del bot que NO son secretas
const filas = input.steps.filas || [];
return { cantidad: filas.length, primera: filas[0] ?? null };` },
  { id: "sumar", label: "Sumar una columna por grupo", code: `const filas = input.steps.filas || [];
const porGrupo = {};
for (const f of filas) porGrupo[f.categoria] = (porGrupo[f.categoria] || 0) + Number(f.monto || 0);
return Object.entries(porGrupo).map(([categoria, total]) => ({ categoria, total }));` },
  { id: "dup-rut", label: "Quitar duplicados por RUT", code: `const filas = input.steps.filas || [];
const limpio = r => String(r ?? "").replace(/[^0-9kK]/g, "").toUpperCase();
const visto = new Set();
return filas.filter(f => { const k = limpio(f.rut); if (!k || visto.has(k)) return false; visto.add(k); return true; });` },
  { id: "rut", label: "Validar y formatear un RUT chileno", code: `const rut = String(input.vars.RUT ?? input.trigger.body?.rut ?? "12.345.678-5");
const limpio = rut.replace(/[^0-9kK]/g, "").toUpperCase();
const cuerpo = limpio.slice(0, -1), digito = limpio.slice(-1);
let suma = 0, mult = 2;
for (let i = cuerpo.length - 1; i >= 0; i--) { suma += Number(cuerpo[i]) * mult; mult = mult === 7 ? 2 : mult + 1; }
const r = 11 - (suma % 11);
const esperado = r === 11 ? "0" : r === 10 ? "K" : String(r);
return { valido: cuerpo.length >= 7 && esperado === digito, formateado: cuerpo.replace(/\\B(?=(\\d{3})+(?!\\d))/g, ".") + "-" + digito };` },
  { id: "iva", label: "IVA 19 %: neto ↔ bruto", code: `const IVA = 0.19;
const filas = input.steps.filas || [];
return filas.map(f => {
  const neto = f.neto != null ? Number(f.neto) : Math.round(Number(f.bruto) / (1 + IVA));
  const bruto = f.bruto != null ? Number(f.bruto) : Math.round(neto * (1 + IVA));
  return { ...f, neto, iva: bruto - neto, bruto };
});` },
  { id: "csv", label: "Texto CSV pegado → filas", code: `const texto = String(input.steps.texto ?? input.trigger.body ?? "nombre;monto\\nAna;1000\\nLuis;2500");
const sep = texto.split("\\n")[0].includes(";") ? ";" : ",";
const partir = l => { const out = []; let cur = "", q = false; for (const c of l) { if (c === '"') q = !q; else if (c === sep && !q) { out.push(cur); cur = ""; } else cur += c; } out.push(cur); return out; };
const [cab, ...resto] = texto.split(/\\r?\\n/).filter(l => l.trim()).map(partir);
return resto.map(c => Object.fromEntries(cab.map((h, i) => [h.trim(), (c[i] ?? "").trim()])));` },
  { id: "montos", label: "Sacar montos «$ 9.990» de un texto", code: `const texto = String(input.steps.texto ?? input.trigger.body ?? "Total $ 9.990 y neto $8.395");
const montos = [...texto.matchAll(/\\$\\s?(\\d{1,3}(?:\\.\\d{3})*(?:,\\d+)?)/g)].map(m => Number(m[1].replace(/\\./g, "").replace(",", ".")));
return { montos, suma: montos.reduce((a, b) => a + b, 0) };` },
  { id: "fechas", label: "Fechas en la hora de Chile", code: `const ahora = new Date();
const fmt = (o) => new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", ...o }).format(ahora);
return { fecha: fmt({ year: "numeric", month: "2-digit", day: "2-digit" }), hora: fmt({ hour: "2-digit", minute: "2-digit", hour12: false }), dia: fmt({ weekday: "long" }) };` },
  { id: "html", label: "Armar el HTML de un informe", code: `const filas = input.steps.filas || [];
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const cols = Object.keys(filas[0] ?? {});
return "<h1>Informe</h1><table border=1 cellpadding=4><tr>" + cols.map(c => "<th>" + esc(c) + "</th>").join("") + "</tr>"
  + filas.map(f => "<tr>" + cols.map(c => "<td>" + esc(f[c]) + "</td>").join("") + "</tr>").join("") + "</table>";` },
  { id: "filtrar", label: "«Una vez por fila»: dejar solo algunas", code: `// En el modo «una vez por cada fila», input.item es la fila actual.
// Si devuelves undefined, esa fila se descarta (sirve de filtro).
if (Number(input.item.monto) < 1000) return undefined;
return { ...input.item, nivel: Number(input.item.monto) >= 10000 ? "alto" : "normal" };` },
];

const PY: Snippet[] = [
  { id: "leer", label: "Leer los datos del flujo (entrada)", code: `def main(entrada):
    # entrada["trigger"] = disparador · entrada["steps"] = tarjetas anteriores · entrada["vars"] = entradas no secretas
    filas = entrada["steps"].get("filas") or []
    return {"cantidad": len(filas), "primera": filas[0] if filas else None}
` },
  { id: "sumar", label: "Sumar una columna por grupo", code: `from collections import defaultdict

def main(entrada):
    por_grupo = defaultdict(float)
    for f in entrada["steps"].get("filas") or []:
        por_grupo[f.get("categoria")] += float(f.get("monto") or 0)
    return [{"categoria": k, "total": v} for k, v in por_grupo.items()]
` },
  { id: "rut", label: "Validar y formatear un RUT chileno", code: `import re

def main(entrada):
    rut = str(entrada["vars"].get("RUT") or "12.345.678-5")
    limpio = re.sub(r"[^0-9kK]", "", rut).upper()
    cuerpo, digito = limpio[:-1], limpio[-1:]
    suma, mult = 0, 2
    for c in reversed(cuerpo):
        suma += int(c) * mult
        mult = 2 if mult == 7 else mult + 1
    r = 11 - (suma % 11)
    esperado = "0" if r == 11 else "K" if r == 10 else str(r)
    return {"valido": len(cuerpo) >= 7 and esperado == digito, "formateado": f"{int(cuerpo):,}".replace(",", ".") + "-" + digito}
` },
  { id: "csv", label: "Texto CSV pegado → filas", code: `import csv, io

def main(entrada):
    texto = str(entrada["steps"].get("texto") or "nombre;monto\\nAna;1000\\nLuis;2500")
    sep = ";" if ";" in texto.splitlines()[0] else ","
    return list(csv.DictReader(io.StringIO(texto), delimiter=sep))
` },
  { id: "montos", label: "Sacar montos «$ 9.990» de un texto", code: `import re

def main(entrada):
    texto = str(entrada["steps"].get("texto") or "Total $ 9.990 y neto $8.395")
    montos = [float(m.replace(".", "").replace(",", ".")) for m in re.findall(r"\\$\\s?(\\d{1,3}(?:\\.\\d{3})*(?:,\\d+)?)", texto)]
    return {"montos": montos, "suma": sum(montos)}
` },
];

const PS: Snippet[] = [
  { id: "leer", label: "Leer los datos del flujo ($entrada)", code: `# $entrada.trigger · $entrada.steps · $entrada.vars ; lo que emites al final es el resultado
$filas = @($entrada.steps.filas)
[pscustomobject]@{ cantidad = $filas.Count }
` },
  { id: "sumar", label: "Sumar una columna por grupo", code: `@($entrada.steps.filas) | Group-Object categoria | ForEach-Object {
  [pscustomobject]@{ categoria = $_.Name; total = ($_.Group | Measure-Object -Property monto -Sum).Sum }
}
` },
  { id: "iva", label: "IVA 19 %: neto → bruto", code: `@($entrada.steps.filas) | ForEach-Object {
  [pscustomobject]@{ neto = $_.neto; bruto = [math]::Round([double]$_.neto * 1.19) }
}
` },
];

const SH: Snippet[] = [
  { id: "leer", label: "Dónde está el JSON de entrada", code: `# La ruta del JSON con los datos del flujo está en $PRADERA_INPUT.
# Para devolver un resultado, escribe JSON en $PRADERA_OUTPUT; si no, el resultado es lo que imprimes.
echo "entrada en: $PRADERA_INPUT"
` },
  { id: "json", label: "Devolver un resultado JSON", code: `printf '{"ok": true, "mensaje": "hola desde bash"}' > "$PRADERA_OUTPUT"
` },
];

const CMD: Snippet[] = [
  { id: "leer", label: "Dónde está el JSON de entrada", code: `rem La ruta del JSON con los datos del flujo esta en %PRADERA_INPUT%
rem Para devolver un resultado, escribe JSON en %PRADERA_OUTPUT%; si no, el resultado es lo que imprimes.
echo entrada en: %PRADERA_INPUT%
` },
  { id: "json", label: "Devolver un resultado JSON", code: `echo {"ok": true, "mensaje": "hola desde cmd"} > "%PRADERA_OUTPUT%"
` },
];

export const SNIPPETS: Record<string, Snippet[]> = { js: JS, ts: JS, python: PY, powershell: PS, bash: SH, cmd: CMD };
export const snippetsFor = (lang: string): Snippet[] => SNIPPETS[lang] ?? [];
/** Código con que nace una tarjeta nueva en cada lenguaje (corto y que corre tal cual). */
export const STARTER: Record<string, string> = {
  js: `// input = los datos del flujo: input.trigger, input.steps, input.vars
// Termina con return: lo que devuelvas queda como el resultado de esta tarjeta
return { ok: true };`,
  ts: `// input = los datos del flujo: input.trigger, input.steps, input.vars (TypeScript no se verifica, solo se ejecuta)
const resultado: { ok: boolean } = { ok: true };
return resultado;`,
  python: `def main(entrada):
    # entrada["trigger"], entrada["steps"], entrada["vars"]
    return {"ok": True}
`,
  powershell: `# $entrada.trigger, $entrada.steps, $entrada.vars ; lo que emites al final es el resultado
[pscustomobject]@{ ok = $true }
`,
  bash: `# PRADERA_INPUT = ruta del JSON de entrada · PRADERA_OUTPUT = donde escribir el resultado
printf '{"ok": true}' > "$PRADERA_OUTPUT"
`,
  cmd: `rem PRADERA_INPUT = ruta del JSON de entrada · PRADERA_OUTPUT = donde escribir el resultado
echo {"ok": true} > "%PRADERA_OUTPUT%"
`,
};
