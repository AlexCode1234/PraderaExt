/**
 * Cuadro donde la PERSONA aprueba el código de una tarjeta. Vive solo en el host: el webview y el agente de chat no pueden aprobar nada
 * (el webview solo PIDE el cuadro con `code:approve`; el host calcula la huella él mismo con lo que muestra aquí).
 * El cuadro enseña el código COMPLETO: si es largo, primero se abre en una pestaña y recién después se ofrece aprobar.
 */
import * as vscode from "vscode";
import type { Step } from "../types";
import { codeHash, CODE_LANG_LABEL, isNodeLang, isCodeStep, DEFAULT_TIMEOUT_S } from "./codeHash";

export interface ApprovalSink { approveCode(hash: string, info: { title: string; template?: string }): Promise<void> }
const SHORT_CHARS = 1800, SHORT_LINES = 45;
type Rec = Record<string, unknown>;

/** Lo que se le muestra a la persona de una tarjeta de código o programa. */
export function describeCode(step: Step): { head: string; facts: string[]; body: string; language: string } {
  const s = step as unknown as Rec;
  const env = s.env && typeof s.env === "object" ? Object.entries(s.env as Rec).map(([k, v]) => `${k} ← ${String(v)}`) : [];
  const facts: string[] = [];
  const cwd = String(s.cwd ?? "temp");
  const t = s.timeout ?? DEFAULT_TIMEOUT_S;
  if (s.kind === "program") {
    const args = Array.isArray(s.args) ? s.args.map(String) : s.args ? [String(s.args)] : [];
    facts.push("Ejecuta un programa de tu equipo, sin shell, con TODOS tus permisos (archivos, red, otros programas). Nada lo aísla.");
    facts.push(`Carpeta de trabajo: ${cwd === "temp" ? "una carpeta temporal que se borra al terminar" : cwd === "workspace" ? "la carpeta abierta en el IDE" : cwd} · tiempo máximo: ${t} s`);
    facts.push(env.length ? `Variables de entorno que recibe: ${env.join(", ")}` : "No recibe variables de entorno declaradas (el entorno del IDE no se hereda).");
    return { head: `Programa: ${String(s.program ?? "")}`, facts, body: [String(s.program ?? ""), ...args.map((a, i) => `arg ${i + 1}: ${a}`)].join("\n"), language: "plaintext" };
  }
  const lang = String(s.lang ?? "");
  facts.push(isNodeLang(lang)
    ? "Corre en un proceso aparte con los permisos de Node: no puede leer ni escribir fuera de su carpeta de trabajo ni lanzar programas, pero NO tiene la red cortada y esto NO es un aislamiento de seguridad."
    : `Corre con TODOS tus permisos (archivos, red, programas): ${CODE_LANG_LABEL[lang] ?? lang} no tiene ninguna restricción aquí. Nada lo aísla.`);
  facts.push(`Carpeta de trabajo: ${cwd === "temp" ? "una carpeta temporal que se borra al terminar" : cwd === "workspace" ? "la carpeta abierta en el IDE" : cwd} · tiempo máximo: ${t} s · modo: ${s.mode === "each" ? "una vez por cada fila" : "una vez"}`);
  facts.push(env.length ? `Variables de entorno que recibe (aquí van los secretos): ${env.join(", ")}` : "No recibe variables de entorno declaradas (el entorno del IDE no se hereda).");
  return { head: `Código ${CODE_LANG_LABEL[lang] ?? lang}`, facts, body: String(s.code ?? ""), language: lang === "js" ? "javascript" : lang === "ts" ? "typescript" : lang === "python" ? "python" : lang === "powershell" ? "powershell" : lang === "bash" ? "shellscript" : "bat" };
}

/**
 * Pregunta y, si la persona acepta, guarda la aprobación de ESTA huella. true = aprobado.
 * El mensaje de aviso del IDE no se puede cerrar por error sin que se note: cerrar = no aprobar.
 */
export async function askCodeApproval(sink: ApprovalSink, step: Step, opts: { bot?: string; template?: string } = {}): Promise<boolean> {
  if (!isCodeStep(step)) return false;
  const hash = codeHash(step), d = describeCode(step), title = step.title || "(sin título)";
  const lines = d.body.split("\n");
  const long = d.body.length > SHORT_CHARS || lines.length > SHORT_LINES;
  const detail = (full: boolean) => `${d.facts.join("\n")}\n\n${full ? d.body : [...lines.slice(0, 18), `… (${lines.length - 18} líneas más: ábrelas con «Ver código completo»)`].join("\n")}`;
  const head = `${opts.bot ? opts.bot + " quiere" : "Se va a"} ejecutar «${title}» (${d.head}). ¿Apruebas este código?`;
  let pick: string | undefined;
  if (long) {
    pick = await vscode.window.showWarningMessage(head, { modal: true, detail: detail(false) }, "Ver código completo");
    if (pick !== "Ver código completo") return false;
    try { const doc = await vscode.workspace.openTextDocument({ language: d.language, content: d.body }); await vscode.window.showTextDocument(doc, { preview: true, viewColumn: vscode.ViewColumn.Beside }); } catch { /* sin editor (pruebas) */ }
    pick = await vscode.window.showWarningMessage(`Ya lo viste completo: «${title}». ¿Lo apruebas?`, { modal: true, detail: d.facts.join("\n") }, "Aprobar");
  } else pick = await vscode.window.showWarningMessage(head, { modal: true, detail: detail(true) }, "Aprobar");
  if (pick !== "Aprobar") return false;
  await sink.approveCode(hash, { title, template: opts.template });
  return true;
}

/**
 * Revisión de código del modo Objetivo: como askCodeApproval pero con «Rechazar» y con un texto extra (lo que el autor dice que hace y, si hubo juez,
 * su resumen, riesgos y veredicto). Aprobar guarda la huella; rechazar o cerrar NO aprueban. Devuelve la decisión.
 */
export async function askCodeReview(sink: ApprovalSink, step: Step, opts: { bot?: string; template?: string; extra?: string } = {}): Promise<"aprobar" | "rechazar" | "cancelar"> {
  if (!isCodeStep(step)) return "cancelar";
  const hash = codeHash(step), d = describeCode(step), title = step.title || "(sin título)";
  const lines = d.body.split("\n"), long = d.body.length > SHORT_CHARS || lines.length > SHORT_LINES;
  const head = `${opts.bot ? opts.bot + " quiere" : "Se va a"} ejecutar «${title}» (${d.head}). Revisa el código: ¿lo apruebas?`;
  const detail = (full: boolean) => `${opts.extra ? opts.extra + "\n\n" : ""}${d.facts.join("\n")}\n\n${full ? d.body : [...lines.slice(0, 18), `… (${lines.length - 18} líneas más: ábrelas con «Ver código completo»)`].join("\n")}`;
  let pick: string | undefined;
  if (long) {
    pick = await vscode.window.showWarningMessage(head, { modal: true, detail: detail(false) }, "Ver código completo", "Rechazar");
    if (pick === "Rechazar") return "rechazar";
    if (pick !== "Ver código completo") return "cancelar";
    try { const doc = await vscode.workspace.openTextDocument({ language: d.language, content: d.body }); await vscode.window.showTextDocument(doc, { preview: true, viewColumn: vscode.ViewColumn.Beside }); } catch { /* sin editor (pruebas) */ }
    pick = await vscode.window.showWarningMessage(`Ya lo viste completo: «${title}». ¿Lo apruebas?`, { modal: true, detail: `${opts.extra ? opts.extra + "\n\n" : ""}${d.facts.join("\n")}` }, "Aprobar", "Rechazar");
  } else pick = await vscode.window.showWarningMessage(head, { modal: true, detail: detail(true) }, "Aprobar", "Rechazar");
  if (pick === "Rechazar") return "rechazar";
  if (pick !== "Aprobar") return "cancelar";
  await sink.approveCode(hash, { title, template: opts.template });
  return "aprobar";
}
