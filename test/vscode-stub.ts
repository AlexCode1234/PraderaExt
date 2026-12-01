/** Doble mínimo de la API de VS Code para correr el motor fuera del IDE (test/harness.ts). */
export class EventEmitter<T> {
  private ls: Array<(e: T) => void> = [];
  event = (l: (e: T) => void) => { this.ls.push(l); return { dispose: () => { this.ls = this.ls.filter(x => x !== l); } }; };
  dispose() { this.ls = []; }
  fire(e: T) { for (const l of [...this.ls]) l(e); }
}
export const shown: string[] = [];
/**
 * Lo que "responde la persona" a un aviso con botones (p. ej. Aprobar / Rechazar). Por defecto nadie responde (undefined, como cerrar el aviso).
 * Una promesa que nunca termina simula a alguien que no contesta.
 */
export const hooks: { answer?: (level: string, msg: string, items: unknown[]) => unknown } = {};
const say = (level: string) => (msg: string, ...items: unknown[]) => { shown.push(`${level}: ${msg}`); return Promise.resolve(hooks.answer?.(level, msg, items)); };
/** Ajustes de `pradera.*` que una prueba quiere fijar (p. ej. "webhook.port"). */
export const config: Record<string, unknown> = {};
export const window = { showInformationMessage: say("info"), showWarningMessage: say("warn"), showErrorMessage: say("error"), state: { focused: false } };
export const workspace = {
  workspaceFolders: undefined,
  getConfiguration: () => ({ get: (k: string, d?: unknown) => (k in config ? config[k] : k === "confirmWrites" ? false : k === "mcpServers" ? {} : d), update: async () => {} }),
};
export const ConfigurationTarget = { Global: 1 };
export const ViewColumn = { One: 1, Beside: -2 };
export const Uri = { file: (p: string) => ({ fsPath: p }), parse: (u: string, _strict?: boolean) => ({ fsPath: u, toString: () => u }) };
/** Lo que "escribe o elige la persona" en los cuadros del IDE (cuentas): por defecto, nada (undefined = cancelar). `inputs` guarda cómo se pidió cada cuadro. */
export const inputs: Array<{ prompt?: string; password?: boolean }> = [];
export const prompts: { input?: (o: { prompt?: string; password?: boolean }) => string | undefined; pick?: (items: Array<{ label: string }>) => { label: string } | undefined; open?: () => Array<{ fsPath: string }> | undefined } = {};
Object.assign(window, {
  showInputBox: async (o: { prompt?: string; password?: boolean }) => { inputs.push({ prompt: o.prompt, password: o.password }); return prompts.input?.(o); },
  showQuickPick: async (items: Array<{ label: string }>) => prompts.pick?.(items),
  showOpenDialog: async () => prompts.open?.(),
});
/** Las terminales del IDE que el código abrió (espía de `window.createTerminal`): con qué entorno y qué texto se les mandó. */
export interface TerminalFalsa { name?: string; env?: Record<string, string | null | undefined>; sent: string[]; shown: boolean }
export const terminales: TerminalFalsa[] = [];
Object.assign(window, {
  createTerminal: (o: { name?: string; env?: Record<string, string | null | undefined> }) => {
    const t: TerminalFalsa = { name: o.name, env: o.env, sent: [], shown: false }; terminales.push(t);
    return { sendText: (x: string) => { t.sent.push(x); }, show: () => { t.shown = true; }, dispose: () => {} };
  },
});
/** Lo que el código pidió abrir en el navegador (espía de `env.openExternal`) y lo que copió al portapapeles (`env.clipboard.writeText`). `abrirExternoOk` = false simula que el IDE no pudo abrirlo. */
export const externos: string[] = [];
export const portapapeles: string[] = [];
export const entorno: { abrirExternoOk: boolean } = { abrirExternoOk: true };
export const env = {
  openExternal: async (u: { toString(): string }) => { if (entorno.abrirExternoOk) externos.push(u.toString()); return entorno.abrirExternoOk; },
  clipboard: { writeText: async (t: string) => { portapapeles.push(t); } },
};
