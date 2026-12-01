import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import { BibliotecaVideo, usarBiblioteca } from "./runner/bibliotecaVideo";
import { catalogo } from "./runner/guion";

/** Comandos mínimos de la biblioteca de plantillas de video: importar (valida el formato) y exportar un .json. La siembra de Pradera se hace al abrirla. */
export function abrirBiblioteca(ctx: vscode.ExtensionContext): BibliotecaVideo {
  const b = usarBiblioteca(path.join(ctx.globalStorageUri.fsPath, "biblioteca-video"));
  try { b.sembrar(catalogo(path.join(ctx.extensionPath, "media", "video"))); } catch { /* sin catálogo no hay semilla; la biblioteca sigue sirviendo */ }
  return b;
}

export function registrarBibliotecaVideo(ctx: vscode.ExtensionContext, cmd: (id: string, fn: (...a: any[]) => unknown) => void): void {
  cmd("pradera.biblioteca.importar", async () => {
    const b = abrirBiblioteca(ctx);
    const f = await vscode.window.showOpenDialog({ canSelectMany: false, filters: { "Plantilla de video": ["json"] }, openLabel: "Importar plantilla" });
    if (!f?.[0]) return;
    const r = b.importar(fs.readFileSync(f[0].fsPath, "utf8"));
    const resumen = `${r.guardadas.length} nueva(s), ${r.duplicadas.length} ya existía(n)${r.errores.length ? `, ${r.errores.length} con error` : ""}.`;
    if (r.errores.length) vscode.window.showWarningMessage(`Biblioteca de video: ${resumen} ${r.errores.slice(0, 3).join(" · ")}`);
    else vscode.window.showInformationMessage(`Biblioteca de video: ${resumen}`);
  });
  cmd("pradera.biblioteca.exportar", async () => {
    const b = abrirBiblioteca(ctx), todas = b.listar();
    if (!todas.length) return void vscode.window.showInformationMessage("La biblioteca de video está vacía.");
    const pick = await vscode.window.showQuickPick(todas.map(p => ({ label: p.nombre, description: `${p.motor} · ${p.id}`, id: p.id })), { placeHolder: "¿Qué plantilla exporto?" });
    if (!pick) return;
    const dest = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file(`${pick.id}.videotpl.json`), filters: { JSON: ["json"] } });
    if (!dest) return;
    fs.writeFileSync(dest.fsPath, b.exportar(pick.id), "utf8");
    vscode.window.showInformationMessage(`Plantilla exportada: ${dest.fsPath}`);
  });
}
