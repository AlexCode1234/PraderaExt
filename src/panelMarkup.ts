/**
 * Marcado del CUERPO del panel principal (0.23.0). Es la ÚNICA fuente: lo usa `src/panel.ts` (el webview real) y `test/compilar.mjs` genera de aquí el
 * `test/preview.html` que usan las pruebas, de modo que agregar un elemento al panel lo agrega a la página de pruebas sin tocar nada más.
 * Función pura: sin `vscode`, sin nonce, sin rutas (eso lo pone cada quien alrededor).
 */
export interface OpcionesCuerpo {
  /** Versión que se muestra junto al título (p. ej. «0.23.0»; en las pruebas, «prueba»). */
  version: string;
}

export function cuerpoPanel(o: OpcionesCuerpo): string {
  return /* html */ `<div id="world-stage"><canvas id="c" aria-label="Pradera 3D"></canvas></div>
<div id="load"><b>Pradera</b><span id="loadmsg">preparando la pradera…</span></div>
<div id="vnew" class="ui vnew" role="status" hidden><span id="vnewTxt"></span><button class="btn sm pri" id="bReload">Recargar ahora</button></div>
<div id="opline" class="ui opline" role="status" aria-live="polite" hidden></div>
<header id="top" class="ui">
  <div class="marca"><div class="titulo-fila"><h1>Pradera</h1><small id="ver" class="ver" title="Versión de Pradera que está corriendo">v${o.version}</small></div><small class="by">by Ivan Rojas</small></div>
  <nav>
    <button class="btn pri" id="bAdd" aria-haspopup="true" aria-expanded="false"><svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10"/></svg>Agregar bot</button>
    <button class="btn" id="bGoalBot" title="Un bot nuevo que construye su propia plantilla para cumplir una meta"><svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2.2"/></svg>Nuevo bot con objetivo</button>
    <button class="btn" id="bTpl"><svg viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="9" y="9" width="4.5" height="4.5" rx="1"/><path d="M7 4.8h3.2a1 1 0 0 1 1 1V9"/></svg>Plantillas</button>
    <button class="btn" id="bTools"><svg viewBox="0 0 16 16"><path d="M9.6 2.6a3.2 3.2 0 0 0-3.9 4.2L2.5 10l1 2.5L6 13.5l3.2-3.2a3.2 3.2 0 0 0 4.2-3.9l-2 2-1.8-.5-.5-1.8z"/></svg>Tools y MCP</button>
    <button class="btn" id="bMarcas"><svg viewBox="0 0 16 16"><path d="M2.5 3.5h6l5 5-4.5 4.5-5-5v-4.5z"/><circle cx="5.5" cy="6.2" r=".9"/></svg>Marcas</button>
    <button class="btn" id="bVid"><svg viewBox="0 0 16 16"><rect x="2" y="3.5" width="9" height="9" rx="1.5"/><path d="M11 7l3-2v6l-3-2z"/></svg>Videos</button>
    <button class="btn" id="bPublicaciones"><svg viewBox="0 0 16 16"><rect x="3" y="2" width="10" height="12" rx="2"/><path d="M5.5 6h5M5.5 9h5M5.5 12h3"/></svg>Publicaciones <span id="pubCount" hidden></span></button>
    <button class="btn" id="bAgent"><svg viewBox="0 0 16 16"><path d="M3 4.5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H8l-3 2.5V10.5a2 2 0 0 1-2-2z"/></svg>Chat con el agente</button>
  </nav>
  <button class="btn icon" id="bNight" title="Cambiar entre día y noche" aria-label="Cambiar entre día y noche"><svg viewBox="0 0 16 16"><path d="M12.5 9.8A5 5 0 0 1 6.2 3.5a5 5 0 1 0 6.3 6.3z"/></svg></button>
  <div id="cameraTools" role="group" aria-label="Cámara 3D">
    <button class="btn" id="camPan" aria-pressed="false" title="Alternar entre girar e inclinar la vista y desplazarla al arrastrar">Mover cámara</button>
    <button class="btn icon" id="camOut" aria-label="Alejar cámara" title="Alejar cámara">−</button>
    <button class="btn icon" id="camIn" aria-label="Acercar cámara" title="Acercar cámara">+</button>
    <button class="btn" id="camFrame" title="Encuadrar los bots de esta pradera">Ver bots</button>
  </div>
  <button class="btn icon" id="bLimpio" aria-pressed="false" aria-label="Modo limpio: ocultar los menús" title="Modo limpio: ocultar o mostrar los menús (H)"><svg viewBox="0 0 16 16"><path d="M1.5 8s2.3-4.5 6.5-4.5S14.5 8 14.5 8 12.2 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg></button>
  <span id="limpioPub" class="limpio-pub" hidden></span>
</header>
<div id="placeLabel" class="ui" hidden></div>
<div id="pbar" class="ui" aria-label="Praderas" hidden></div>
<div id="addPop" class="ui pop" role="menu" hidden></div>
<ul id="limpioBots" class="ui limpio-bots" aria-label="Estado de los bots" aria-live="polite" hidden></ul>
<aside id="roster" class="ui card" hidden aria-label="Bots"></aside>
<aside id="panel" class="ui card" hidden></aside>
<section id="drawer" class="ui card" hidden aria-live="polite"></section>
<div id="hint" class="ui">Arrastra para girar e inclinar · Mayús + arrastrar para desplazar · rueda o desliza con dos dedos para acercar o alejar</div>
<div id="log" class="ui" aria-live="polite"></div>
<section id="editor" class="ui" hidden aria-label="Editor de plantillas"></section>
<dialog id="resultViews" class="rv-dialog card" aria-labelledby="rvTitle"></dialog>
<section id="publicaciones" class="ui card" hidden role="dialog" aria-modal="true" aria-labelledby="pubTitle"></section>
<div id="drop" class="ui" hidden>Suelta el archivo sobre un bot</div>`;
}
