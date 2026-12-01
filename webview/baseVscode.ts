/**
 * Base de estilo de los webviews de Pradera (0.23.1): VS Code inyecta en todo webview una hoja por defecto (`code`, `kbd`, `a`, `blockquote`, `hr`, `table`, barras de desplazamiento, `::selection`)
 * pintada con las variables --vscode-* del tema del EDITOR. Si Pradera está en otro tema (claro dentro de un IDE oscuro, o al revés), el texto de un tema caía sobre el fondo del otro («fondo negro»).
 * Aquí cada uno de esos elementos se define con variables del tema de Pradera, así NINGUNO depende de --vscode-*.
 * Fuente única para el chat (se inserta en su <style>); media/webview.css lleva la MISMA copia entre los marcadores BASE-VSCODE (una prueba exige que sean idénticas).
 */
export const BASE_VSCODE_CSS = `code,kbd,samp,tt{color:var(--vio-ink,var(--ink));background:var(--vio-soft,var(--surface2,transparent));font-family:var(--mono,ui-monospace,Consolas,monospace)}
kbd{border:1px solid var(--line);border-bottom-width:2px;padding:0 4px;border-radius:calc(4px * var(--rk,1))}
pre{color:var(--ink);background:var(--surface2,var(--surface));font-family:var(--mono,ui-monospace,Consolas,monospace)}
pre code,pre samp,pre kbd{color:inherit;background:transparent;border:0;padding:0}
a{color:var(--ink);text-decoration:underline;text-decoration-color:var(--vio,currentColor);text-underline-offset:2px}a:hover,a:focus-visible{text-decoration-thickness:2px}
blockquote{color:var(--ink);background:var(--surface2,var(--surface));border-left:4px solid var(--vio-line,var(--line));margin:8px 0;padding:4px 10px}
hr{border:0;border-top:1px solid var(--line);height:0}
table{border-collapse:collapse;color:var(--ink)}th,td{border:1px solid var(--line);padding:3px 8px;color:var(--ink)}th{background:var(--surface2,var(--surface))}
mark{color:var(--acc-ink,var(--ink));background:var(--acc-bg,transparent)}
::selection{color:var(--ink);background:var(--vio-soft2,var(--vio-soft))}
*{scrollbar-color:var(--stroke2,var(--mute)) transparent}
::-webkit-scrollbar{width:10px;height:10px;background:transparent}::-webkit-scrollbar-thumb{background:var(--stroke2,var(--mute));border-radius:calc(5px * var(--rk,1))}::-webkit-scrollbar-corner{background:transparent}
input,select,textarea,button{color:var(--ink);font-family:inherit}
input::placeholder,textarea::placeholder{color:var(--mute);opacity:1}`;
