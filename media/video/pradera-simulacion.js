/*
 * Pradera · formato «simulacion»: una recreación por código del MECANISMO de la noticia (el gancho del video).
 *
 * El código lo escribe un modelo de IA, así que NUNCA corre en la página del video. Corre en una caja:
 *   página del video ── postMessage ──► <iframe sandbox="allow-scripts" srcdoc> (origen opaco, CSP default-src 'none', sin 'unsafe-eval')
 *                                          └── Worker (blob:, hereda la CSP) ── OffscreenCanvas ──► ImageBitmap (transferido) ──► página
 *   · sin red (CSP + página sin red), sin eval/Function (CSP), sin importScripts, sin DOM ni almacenamiento del padre (origen opaco), sin Math.random ni Date;
 *   · tope por cuadro (lo mide el Worker) y tope de espera (lo mide la página: un bucle infinito no la cuelga, la caja se tira con su Worker);
 *   · pre-chequeo de tokens (fetch, eval, import, document., window.parent…) ANTES de crear la caja: defensa extra, no la única.
 *
 * Contrato del código (CUERPO de una función pura, el cuadro sale solo de sus argumentos):
 *   2d: dibujar(ctx, t, w, h, paleta, azar)                       ctx = CanvasRenderingContext2D en unidades lógicas (w x h: 1080x1920 en 9:16)
 *   3d: dibujar(THREE, escena, camara, t, w, h, paleta, azar)     escena y cámara nuevas en cada cuadro (PerspectiveCamera 40°, en [0,0,10] mirando al origen)
 *   t = segundos desde el inicio de la escena · paleta = {fondo, texto, acento, acento2, tenue, tarjeta} del estilo del video · azar() = PRNG con semilla
 *   (la MISMA secuencia en cada cuadro: sirve para posiciones iniciales estables).
 *
 * Carga en Node (module.exports: pre-chequeo, PRNG, fuentes de la caja) y en la página (window.PraderaSimulacion + PV.formatos.simulacion).
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.PraderaSimulacion = api;
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";

  /** Topes. msCuadro = lo que puede tardar el código en dibujar un cuadro (medido dentro del Worker). */
  var LIMITES = { msCuadro: 50, msEspera: 3000, msArranque: 6000, msTotal: 12000, cuadrosPrueba: 5, varianzaMin: 20, cambioMin: 0.001, maxCaracteres: 8000, previasPorSeg: 10, maxPrevias: 80, anchoPrevia: 270, zonaMax: 0.3, movDt: 0.2, movMin: 0.012, movPares: 0.5 };       // movMin: pre-chequeo más suave que la hoja (MOV.umbral 0,02): atrapa lo claramente lento; la hoja es el juez final y devuelve al animador. Probado 2026-11-27 con 0,02: el ejemplo canónico del pong deja de pasar (4 de 5 instantes), y la hoja tolera hasta 30 % del video quieto: se queda en 0,012.
  /** Tope extra de arranque cuando la caja recibe activos del kit (modelos GLB de varios MB que se decodifican dentro). */
  var MS_ACTIVOS = 20000;

  /** Tokens que el código no puede traer (regex, motivo). Defensa extra: la caja ya bloquea todo esto aunque el código lo esconda. */
  var PROHIBIDOS = [
    [/\bfetch\b/, "fetch (red)"], [/\bXMLHttpRequest\b/, "XMLHttpRequest (red)"], [/\bWebSocket\b/, "WebSocket (red)"], [/\bEventSource\b/, "EventSource (red)"],
    [/\bimportScripts\b/, "importScripts"], [/\bimport\b/, "import"], [/\brequire\s*\(/, "require("], [/\bprocess\b/, "process"],
    [/\beval\b/, "eval"], [/\bFunction\s*\(/, "Function("], [/\bconstructor\s*\(/, "constructor( (otro camino a eval)"], [/\bdocument\s*\./, "document."], [/\bwindow\b/, "window"],
    [/\bparent\s*\./, "parent."], [/\btop\s*\./, "top."], [/\bself\s*\./, "self."], [/\bglobalThis\b/, "globalThis"], [/\blocalStorage\b/, "localStorage"], [/\bsessionStorage\b/, "sessionStorage"],
    [/\bindexedDB\b/, "indexedDB"], [/\bpostMessage\b/, "postMessage"], [/\bonmessage\b/, "onmessage"], [/\bWorker\b/, "Worker"], [/\bsetTimeout\b|\bsetInterval\b|\brequestAnimationFrame\b/, "relojes (setTimeout, setInterval, requestAnimationFrame)"],
    [/\bMath\s*\.\s*random\b/, "Math.random (usa azar())"], [/\bDate\b/, "Date (el cuadro depende solo de t)"], [/\bperformance\b/, "performance (el cuadro depende solo de t)"], [/\bnavigator\b/, "navigator"], [/\blocation\b/, "location"],
  ];
  /** Errores del pre-chequeo (lista vacía = pasa). Mira el código sin comentarios para no rechazar un «// sin fetch». */
  function prechequeo(codigo) {
    var er = [], src = String(codigo == null ? "" : codigo);
    if (!src.trim()) return ["Falta «codigo»: el cuerpo de dibujar(ctx, t, w, h, paleta, azar)."];
    if (src.length > LIMITES.maxCaracteres) er.push("El código tiene " + src.length + " caracteres y el máximo es " + LIMITES.maxCaracteres + ".");
    var limpio = src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:\\])\/\/[^\n]*/g, "$1 ");
    PROHIBIDOS.forEach(function (p) { if (p[0].test(limpio)) er.push("El código usa «" + p[1] + "», que no está permitido."); });
    return er;
  }

  /** PRNG mulberry32 con semilla (número o texto). Mismo (semilla) = misma secuencia, en Node y en el navegador. */
  function semillaDe(x) {
    if (typeof x === "number" && isFinite(x)) return x >>> 0;
    var h = 0x811c9dc5, s = String(x == null ? "" : x);
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }
  function azarDe(semilla) {
    var a = semillaDe(semilla) || 0x9e3779b9;
    return function () { a = (a + 0x6d2b79f5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  /** Fuente del Worker: preludio (cierra lo peligroso que la CSP no cubre), la función del usuario y el despachador de cuadros. */
  function fuenteWorker(codigo, o) {
    o = o || {};
    var es3d = o.estilo === "3d";
    return [
      "'use strict';",
      es3d ? "var window = self;\n" + String(o.three || "") + "\n;var __THREE = self.PraderaThree && self.PraderaThree.THREE; window = undefined;" : "",
      // kit de animación (PK, media/video/pradera-kit.js): misma caja, se carga antes de cerrar la red; el código del animador lo usa como `PK`
      o.kit ? "var PK = (function () { var module, exports;\n" + String(o.kit) + "\n;return self.PraderaKit; })();" : "var PK = undefined;",
      // PRODUCCIÓN (2026-11-28): reparto, paleta, escenario, capítulo, franja del subtítulo y cortes de plano los fija el host antes del código del animador
      o.kit && o.produccion ? "if (PK && PK.__produccion) PK.__produccion(" + JSON.stringify(o.produccion) + ");" : "",
      "var __post = self.postMessage.bind(self), __on = self.addEventListener.bind(self), __ahora = performance.now.bind(performance), __OC = OffscreenCanvas;",
      "var __azarDe = (function () { " + semillaDe.toString() + ";\n" + azarDe.toString() + ";\nreturn azarDe; })();",
      "var __rnd = __azarDe(1); Math.random = function () { return __rnd(); };",       // el código no puede nombrarlo (pre-chequeo); three.js lo usa para sus uuid: con semilla y reiniciado en cada cuadro, sigue siendo determinista
      "['fetch','XMLHttpRequest','WebSocket','EventSource','importScripts','indexedDB','caches','BroadcastChannel','Worker','SharedWorker','postMessage','close','navigator','location','performance','Date','setTimeout','setInterval'].forEach(function (k) { try { Object.defineProperty(self, k, { value: undefined, writable: false, configurable: false }); } catch (e) { try { self[k] = undefined; } catch (e2) { /* nada */ } } });",
      es3d ? "function __dibujar(THREE, escena, camara, t, w, h, paleta, azar) {\n" + codigo + "\n}" : "function __dibujar(ctx, t, w, h, paleta, azar) {\n" + codigo + "\n}",
      "var __gl = null;",
      "function __liberar(o) { o.traverse(function (x) { if (x.isLight && x.shadow && x.shadow.dispose) x.shadow.dispose(); if (x.userData && x.userData.pkCompartido) return; if (x.geometry) x.geometry.dispose(); var m = x.material; if (m) (Array.isArray(m) ? m : [m]).forEach(function (q) { q.dispose(); }); }); }",
      // ACABADO 3D (lo pide la escena con PK.q3d.acabado → escena.userData.acabado): contorno de tinta (OutlineEffect), resplandor de las zonas claras y viñeta.
      // El resplandor y la viñeta se componen en 2D sobre el cuadro ya renderizado (a 1/4 de resolución el desenfoque): baratos y deterministas.
      "function __acabar(gl, ac, W, H) {",
      "  if (!ac || !(ac.resplandor > 0 || ac.vineta > 0)) return gl.c.transferToImageBitmap();",
      "  var c2 = gl.c2 || (gl.c2 = new __OC(W, H)), g = c2.getContext('2d'); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.filter = 'none'; g.drawImage(gl.c, 0, 0);",
      "  if (ac.resplandor > 0) { var q = 4, cw = Math.max(2, Math.round(W / q)), ch = Math.max(2, Math.round(H / q)), c3 = gl.c3 || (gl.c3 = new __OC(cw, ch)), g3 = c3.getContext('2d');",
      "    g3.globalCompositeOperation = 'copy'; g3.filter = 'brightness(' + (ac.umbral === undefined ? 0.62 : ac.umbral) + ') contrast(3.2) blur(' + Math.max(1, Math.round((ac.radio === undefined ? 0.022 : ac.radio) * H / q)) + 'px)'; g3.drawImage(gl.c, 0, 0, cw, ch); g3.filter = 'none';",
      "    g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, ac.resplandor); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(c3, 0, 0, W, H); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }",
      "  if (ac.vineta > 0) { var gr = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.sqrt(W * W + H * H) / 2); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,' + Math.min(0.9, ac.vineta) + ')'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }",
      "  return c2.transferToImageBitmap();",
      "}",
      "__on('message', function (e) {",
      "  var m = e.data; if (m && m.tipo === 'activos') { if (!PK) { __post({ tipo: 'activos', error: 'la caja no trae el kit' }); return; } PK.__cargarActivos(m.activos).then(function (r) { __post({ tipo: 'activos', error: r.ok ? undefined : r.errores.join(' | ') }); }, function (er) { __post({ tipo: 'activos', error: String(er && er.message || er) }); }); return; }",
      "  if (!m || m.tipo !== 'cuadro') return;",
      "  try {",
      "    var W = Math.max(2, Math.round(m.w * m.k)), H = Math.max(2, Math.round(m.h * m.k)), pal = Object.freeze(Object.assign({}, m.paleta)), az = __azarDe(m.semilla), t0, ms, bmp; __rnd = __azarDe(m.semilla ^ 0x5bd1e995);",
      es3d
        ? "    if (!__THREE) throw new Error('three.js no está disponible en la caja'); if (!__gl || __gl.W !== W || __gl.H !== H) { var c3 = new __OC(W, H); __gl = { W: W, H: H, c: c3, r: new __THREE.WebGLRenderer({ canvas: c3, antialias: true, preserveDrawingBuffer: true }) }; __gl.r.setSize(W, H, false); __gl.r.shadowMap.enabled = true; __gl.r.shadowMap.type = __THREE.PCFSoftShadowMap; }\n" +
          "    var esc = new __THREE.Scene(), cam = new __THREE.PerspectiveCamera(40, m.w / m.h, 0.1, 500); cam.position.set(0, 0, 10); cam.lookAt(0, 0, 0); esc.background = new __THREE.Color(pal.fondo || '#000000');\n" +
          "    t0 = __ahora(); __dibujar(__THREE, esc, cam, m.t, m.w, m.h, pal, az); var ac = esc.userData && esc.userData.acabado || null;\n" +
          "    __gl.r.toneMapping = ac && ac.exposicion ? __THREE.ACESFilmicToneMapping : __THREE.NoToneMapping; __gl.r.toneMappingExposure = ac && ac.exposicion || 1;\n" +
          "    if (ac && ac.contorno > 0 && self.PraderaThree.OutlineEffect) { var fk = ac.contorno + '|' + (ac.tinta || ''); if (!__gl.fx || __gl.fxK !== fk) { __gl.fxK = fk; __gl.fx = new self.PraderaThree.OutlineEffect(__gl.r, { defaultThickness: 0.0035 * ac.contorno, defaultColor: new __THREE.Color(ac.tinta || '#141414').toArray(), defaultAlpha: 1 }); } __gl.fx.render(esc, cam); } else __gl.r.render(esc, cam);\n" +
          "    bmp = __acabar(__gl, ac, W, H); ms = __ahora() - t0; __liberar(esc);"
        : "    var c = new __OC(W, H), g = c.getContext('2d'), prod = PK && PK.produccion ? PK.produccion() : null, reg = null; if (prod && prod.paletaSim) pal = Object.freeze(Object.assign({}, pal, prod.paletaSim));\n" +
          "    g.setTransform(m.k, 0, 0, m.k, 0, 0); g.fillStyle = (prod && prod.fondo) || pal.fondo || '#000000'; g.fillRect(0, 0, m.w, m.h);\n" +
          "    if (prod) PK.__antes(g, m.t, m.w, m.h, m.k);\n" +
          "    t0 = __ahora(); if (!m.soloFondo) __dibujar(g, m.t, m.w, m.h, pal, az); else if (prod) { PK.cuadro(g, m.t, m.w, m.h, pal); if (prod.visual === 'limpio') PK.limpio.escenario(); }\n" +
          "    ms = __ahora() - t0; if (prod) reg = PK.__despues(g); bmp = c.transferToImageBitmap();",
      "    __post({ tipo: 'cuadro', id: m.id, bmp: bmp, ms: ms, reg: typeof reg === 'undefined' ? null : reg }, [bmp]);",
      "  } catch (err) { __post({ tipo: 'error', id: m.id, error: String(err && err.message || err).slice(0, 300) }); }",
      "});",
      "__post({ tipo: 'listo' });",
    ].join("\n");
  }

  /** Documento de la caja (srcdoc del iframe): CSP sin red ni eval; solo reenvía mensajes entre la página y su Worker. */
  function htmlCaja() {
    var harness = "(function(){var W=null;" +
      "function fin(){if(W){try{W.terminate()}catch(e){}W=null}}" +
      "addEventListener('message',function(ev){if(ev.source!==parent)return;var m=ev.data;if(!m)return;" +
      "if(m.tipo==='iniciar'){try{W=new Worker(URL.createObjectURL(new Blob([String(m.src)],{type:'text/javascript'})));" +
      "W.onmessage=function(e){var d=e.data;if(!d||typeof d!=='object')return;parent.postMessage({tipo:String(d.tipo),id:d.id,ms:Number(d.ms),error:d.error===undefined?undefined:String(d.error),bmp:d.bmp,reg:d.reg&&typeof d.reg==='object'?JSON.parse(JSON.stringify(d.reg)):null},'*',d.bmp?[d.bmp]:[])};" +
      "W.onerror=function(e){e.preventDefault();parent.postMessage({tipo:'error',error:String(e.message||'el código no compila')},'*');fin()}}" +
      "catch(err){parent.postMessage({tipo:'error',error:'no pude crear la caja: '+err.message},'*')}}" +
      "else if(m.tipo==='fin')fin();else if(W)W.postMessage(m)});parent.postMessage({tipo:'caja'},'*')})();";
    return "<!doctype html><meta charset=\"utf-8\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:\"><script>" + harness + "<\/script>";
  }

  /** Una caja viva: iframe sandbox + Worker. cuadro(t, …) → Promise<{bmp, ms}>; cerrar() tira el iframe (y su Worker). */
  /** Activos del kit en bytes: {nombre: {tipo, b64} | {tipo, datos: ArrayBuffer}} → {nombre: {tipo, datos}} (la caja los decodifica sin red). */
  function activosEnBytes(lista) {
    var out = {}, n = 0;
    Object.keys(lista || {}).forEach(function (k) {
      var a = lista[k]; if (!a || !a.tipo) return;
      var datos = a.datos;
      if (!datos && typeof a.b64 === "string") { var bin = root.atob(a.b64), u8 = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); datos = u8.buffer; }
      if (datos) { out[k] = { tipo: String(a.tipo), datos: datos }; n++; }
    });
    return n ? out : null;
  }
  /** Una caja viva. o: {estilo, three, kit (fuente de PK; por defecto window.PRADERA_KIT_SRC), activos (por defecto window.PRADERA_KIT_ACTIVOS), msEspera, msArranque}. */
  function crearCaja(codigo, o) {
    o = Object.assign({}, o || {});
    if (o.kit === undefined) o.kit = root.PRADERA_KIT_SRC || "";
    var activos = activosEnBytes(o.activos || root.PRADERA_KIT_ACTIVOS);
    var doc = root.document;
    if (!doc) return Promise.reject(new Error("La caja de la simulación solo corre en un navegador."));
    var pre = prechequeo(codigo);
    if (pre.length) return Promise.reject(new Error(pre.join(" ")));
    return new Promise(function (resolve, reject) {
      var f = doc.createElement("iframe"), sig = 1, pend = {}, viva = true, lista = false;
      f.setAttribute("sandbox", "allow-scripts"); f.setAttribute("aria-hidden", "true"); f.style.cssText = "position:absolute;width:1px;height:1px;left:-10px;top:-10px;border:0;visibility:hidden";
      var caja = {
        error: null,
        cuadro: function (t, p) {
          if (!viva) return Promise.reject(new Error(caja.error || "La caja de la simulación está cerrada."));
          var id = sig++;
          return new Promise(function (res, rej) {
            var tm = setTimeout(function () { delete pend[id]; morir("el cuadro en t=" + Number(t).toFixed(2) + " s no respondió en " + (o.msEspera || LIMITES.msEspera) + " ms (¿un bucle sin fin?)"); rej(new Error(caja.error)); }, o.msEspera || LIMITES.msEspera);
            pend[id] = { res: res, rej: rej, tm: tm };
            f.contentWindow.postMessage({ tipo: "cuadro", id: id, t: t, w: p.w, h: p.h, k: p.k || 1, paleta: p.paleta || {}, semilla: p.semilla === undefined ? 1 : p.semilla, soloFondo: !!p.soloFondo }, "*");
          });
        },
        cerrar: function () { morir(null); },
        viva: function () { return viva; },
      };
      function morir(motivo) {
        if (!viva) return; viva = false; if (motivo) caja.error = motivo;
        root.removeEventListener("message", onMsg);
        try { f.contentWindow && f.contentWindow.postMessage({ tipo: "fin" }, "*"); } catch (e) { /* ya no estaba */ }
        if (f.parentNode) f.parentNode.removeChild(f);
        Object.keys(pend).forEach(function (k) { clearTimeout(pend[k].tm); pend[k].rej(new Error(caja.error || "La caja se cerró.")); delete pend[k]; });
        if (!lista) { clearTimeout(arr); reject(new Error(caja.error || "La caja se cerró antes de arrancar.")); }
      }
      function onMsg(ev) {
        if (ev.source !== f.contentWindow) return;
        var m = ev.data; if (!m || typeof m !== "object") return;
        if (m.tipo === "caja") { f.contentWindow.postMessage({ tipo: "iniciar", src: fuenteWorker(codigo, o) }, "*"); return; }
        if (m.tipo === "listo") {
          if (lista) return;
          if (activos && o.kit) { f.contentWindow.postMessage({ tipo: "activos", activos: activos }, "*"); activos = null; return; }       // primero los modelos e imágenes del kit; resuelve cuando la caja contesta
          lista = true; clearTimeout(arr); resolve(caja); return;
        }
        if (m.tipo === "activos") { if (lista) return; if (m.error) { morir("los activos del kit no cargaron: " + String(m.error).slice(0, 400)); return; } lista = true; clearTimeout(arr); resolve(caja); return; }
        var q = m.id !== undefined ? pend[m.id] : null;
        if (m.tipo === "cuadro" && q && m.bmp) { clearTimeout(q.tm); delete pend[m.id]; q.res({ bmp: m.bmp, ms: Number(m.ms) || 0, reg: m.reg && typeof m.reg === "object" ? m.reg : null }); return; }
        if (m.tipo === "error") {
          var msg = String(m.error || "error desconocido");
          if (q) { clearTimeout(q.tm); delete pend[m.id]; q.rej(new Error("el código lanzó una excepción: " + msg)); return; }
          morir("el código no arranca: " + msg);
        }
      }
      var msArr = (o.msArranque || LIMITES.msArranque) + (activos ? MS_ACTIVOS : 0), arr = setTimeout(function () { morir("la caja no arrancó en " + msArr + " ms"); }, msArr);
      root.addEventListener("message", onMsg);
      f.srcdoc = htmlCaja();
      (doc.body || doc.documentElement).appendChild(f);
    });
  }

  /** Luminancia reducida de un cuadro (mw de ancho) para medir varianza y cambio. */
  function luminancia(bmp, mw) {
    var c = root.document.createElement("canvas"), w = mw || 96, h = Math.max(2, Math.round(w * bmp.height / bmp.width));
    c.width = w; c.height = h;
    var g = c.getContext("2d", { willReadFrequently: true }); g.imageSmoothingQuality = "high"; g.drawImage(bmp, 0, 0, w, h);
    var d = g.getImageData(0, 0, w, h).data, out = new Float32Array(w * h), hsh = 0x811c9dc5;
    for (var i = 0, j = 0; i < d.length; i += 4, j++) { out[j] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; hsh ^= (d[i] ^ (d[i + 1] << 8) ^ (d[i + 2] << 16)); hsh = Math.imul(hsh, 0x01000193); }
    return { v: out, firma: (hsh >>> 0).toString(16) };
  }
  /** La MISMA miniatura de la hoja de contacto (pradera-analisis.js, miniSuave): se achica a la mitad varias veces con suavizado alto, luminancia 0-255. */
  function lumSuave(bmp, mw) {
    var src = bmp, sw = bmp.width, sh = bmp.height, mh = Math.max(8, Math.round(mw * bmp.height / bmp.width));
    while (sw / 2 >= mw * 1.5) { var c = root.document.createElement("canvas"); c.width = Math.round(sw / 2); c.height = Math.round(sh / 2); var x = c.getContext("2d"); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high"; x.drawImage(src, 0, 0, c.width, c.height); src = c; sw = c.width; sh = c.height; }
    var k = root.document.createElement("canvas"); k.width = mw; k.height = mh; var g = k.getContext("2d", { willReadFrequently: true }); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, mw, mh);
    var d = g.getImageData(0, 0, mw, mh).data, out = new Float32Array(mw * mh);
    for (var i = 0, j = 0; i < d.length; i += 4, j++) out[j] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    return out;
  }
  function varianza(v) { var s = 0, s2 = 0; for (var i = 0; i < v.length; i++) { s += v[i]; s2 += v[i] * v[i]; } var m = s / v.length; return s2 / v.length - m * m; }
  function cambio(a, b) { var n = 0; for (var i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 8) n++; return n / a.length; }
  /** Cambio PERCEPTIBLE (el mismo umbral de luminancia que «movimiento-real» de la hoja: 30 de 255). */
  function cambioFuerte(a, b) { var n = 0; for (var i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 30) n++; return n / a.length; }
  var r2 = function (x) { return Math.round(x * 100) / 100; };

  /**
   * ZONAS LIBRES de una escena animada (2026-11-21, animador por escena): el texto de la escena (titular, dato o rótulo) va como CAPA encima de la animación,
   * en una franja fija arriba de la zona segura; abajo va el subtítulo. El animador recibe estas cajas y no dibuja lo importante ahí (la prueba lo mide).
   * L = { W, H, seguro:{x,y,w,h} } (unidades lógicas, como PV.layout). Misma función en Node (el prompt) y en la página (el dibujo).
   */
  function zonasLibres(L) {
    var sg = L.seguro, vert = L.H >= L.W, ht = Math.round(L.H * (vert ? 0.17 : 0.22)), hs = Math.round(L.H * (vert ? 0.2 : 0.24));
    return {
      texto: { x: Math.round(sg.x + 20), y: Math.round(sg.y + 12), w: Math.round(sg.w - 40), h: ht },
      subtitulos: { x: Math.round(sg.x), y: Math.round(sg.y + sg.h - hs), w: Math.round(sg.w), h: hs },
    };
  }
  /** Luminancia (0-255) de un color CSS #rgb / #rrggbb; null si no se entiende. */
  function lumHex(c) {
    var m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c || "").trim()); if (!m) return null;
    var h = m[1].length === 3 ? m[1].replace(/(.)/g, "$1$1") : m[1], n = parseInt(h, 16);
    return 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  }
  /** Fracción de una caja (unidades lógicas) de una miniatura de luminancia (mw de ancho) que NO es el fondo: lo que la animación dibuja ahí. */
  function ocupacion(v, mw, w, h, caja, fondo) {
    var mh = Math.round(v.length / mw), x0 = Math.max(0, Math.floor(caja.x / w * mw)), x1 = Math.min(mw, Math.ceil((caja.x + caja.w) / w * mw)), y0 = Math.max(0, Math.floor(caja.y / h * mh)), y1 = Math.min(mh, Math.ceil((caja.y + caja.h) / h * mh)), n = 0, oc = 0;
    for (var y = y0; y < y1; y++) for (var x = x0; x < x1; x++) { n++; if (Math.abs(v[y * mw + x] - fondo) > 28) oc++; }
    return n ? oc / n : 0;
  }

  /** Instantes de prueba: repartidos en la escena (sin los bordes). */
  function tiemposPrueba(len, n) { var out = []; for (var i = 0; i < n; i++) out.push(Math.round(len * (0.06 + 0.88 * i / Math.max(1, n - 1)) * 1000) / 1000); return out; }

  /**
   * Render de prueba (lo que decide si la escena se acepta): ~5 cuadros sin excepción, cada uno dentro del tope, no vacíos (varianza) y que cambian entre sí.
   * spec = { codigo, estilo?, semilla?, w?, h?, len?, paleta?, k? } → { ok, errores, medidas:{ ms[], varianza[], cambio[], firmas[], total } }.
   */
  async function validar(spec, o) {
    o = Object.assign({}, LIMITES, o || {});
    var er = prechequeo(spec && spec.codigo), med = { ms: [], varianza: [], cambio: [], firmas: [], total: 0 };
    if (er.length) return { ok: false, errores: er, medidas: med };
    var w = Number(spec.w) || 1080, h = Number(spec.h) || 1920, len = Number(spec.len) || 4, t0 = Date.now(), caja = null, lums = [];
    var paleta = spec.paleta || { fondo: "#101418", texto: "#f5f5f5", acento: "#ffb703", acento2: "#e63946", tenue: "#8d99ae", tarjeta: "#1d2430" };
    try { caja = await crearCaja(spec.codigo, { estilo: spec.estilo, three: spec.three || root.PRADERA_THREE_SRC, kit: spec.kit, activos: spec.kitActivos, msEspera: o.msEspera, msArranque: o.msArranque, produccion: produccionDeCaja(spec) }); }
    catch (e) { return { ok: false, errores: [String(e.message || e)], medidas: med }; }
    t0 = Date.now();       // el tope total cuenta desde que la caja está lista (cargar modelos del kit no es dibujar)
    try {
      var ts = tiemposPrueba(len, o.cuadrosPrueba);
      // calentamiento (JIT, fuentes, sombreadores): no se mide. Dos cuadros: el acabado 3D (contorno, resplandor) termina de preparar la GPU en el segundo (medido: 65–520 ms una sola vez por proceso).
      for (var wi = 0; wi < 2; wi++) { try { var w0 = await caja.cuadro(ts[0], { w: w, h: h, k: spec.k || 1, paleta: paleta, semilla: spec.semilla }); w0.bmp.close(); } catch (e0) { /* el error se repite y se informa abajo */ } }
      var activos = 0, pares = 0, regs = [];
      for (var i = 0; i < ts.length; i++) {
        var r;
        try { r = await caja.cuadro(ts[i], { w: w, h: h, k: spec.k || 1, paleta: paleta, semilla: spec.semilla }); }
        catch (e) { er.push("t=" + ts[i] + " s: " + String(e.message || e)); break; }
        // Un cuadro lento puede ser preparación única de la GPU (un material o una sombra que aparece por primera vez a mitad de escena: medido 202 ms una vez y 10 ms después).
        // Se repite el mismo instante y vale el menor: el tope mide el costo estable de dibujar, no la compilación.
        if (r.ms > o.msCuadro) { try { var rr = await caja.cuadro(ts[i], { w: w, h: h, k: spec.k || 1, paleta: paleta, semilla: spec.semilla }); if (rr.ms < r.ms) { try { r.bmp.close(); } catch (e5) { /* nada */ } r = rr; } else { try { rr.bmp.close(); } catch (e6) { /* nada */ } } } catch (e7) { /* vale la primera medida */ } }
        // movimiento a escala de 0,2 s (lo que mide la hoja: «movimiento-real»): ¿cambia al menos movMin del cuadro entre t y t + movDt?
        if (o.movPares > 0 && ts[i] + o.movDt <= len) {
          try { var rB = await caja.cuadro(ts[i] + o.movDt, { w: w, h: h, k: spec.k || 1, paleta: paleta, semilla: spec.semilla }), l2 = lumSuave(rB.bmp, 64); try { rB.bmp.close(); } catch (e3) { /* nada */ } var l1 = lumSuave(r.bmp, 64); pares++; var cf = cambioFuerte(l1, l2); (med.movCambio = med.movCambio || []).push(Math.round(cf * 10000) / 10000); if (cf >= o.movMin) activos++; } catch (e4) { /* el error de ese cuadro se informa con su t */ }
        }
        if (r.reg) regs.push({ t: ts[i], reg: r.reg });
        med.ms.push(r2(r.ms));
        if (r.ms > o.msCuadro) er.push("El cuadro en t=" + ts[i] + " s tardó " + Math.round(r.ms) + " ms y el tope es " + o.msCuadro + " ms: simplifica (menos partículas, sin bucles largos, estado con fórmula cerrada).");
        var L = luminancia(r.bmp, 96); try { r.bmp.close(); } catch (e2) { /* nada */ }
        lums.push(L.v); med.firmas.push(L.firma); med.varianza.push(r2(varianza(L.v)));
        if (Date.now() - t0 > o.msTotal) { er.push("La prueba tardó más de " + o.msTotal + " ms en total."); break; }
      }
      if (!er.length) {
        for (var j = 1; j < lums.length; j++) med.cambio.push(Math.round(cambio(lums[j - 1], lums[j]) * 10000) / 10000);
        var vac = med.varianza.map(function (v, k) { return v < o.varianzaMin ? ts[k] : null; }).filter(function (x) { return x !== null; });
        if (vac.length) er.push("Dibuja un cuadro vacío (sin contraste) en t=" + vac.join(", ") + " s: dibuja los elementos grandes y con colores de la paleta que contrasten con el fondo.");
        var quieta = Math.max.apply(null, med.cambio.concat([0])) < o.cambioMin;
        if (quieta) er.push("La simulación está quieta: los cuadros en t=" + ts.join(", ") + " s son iguales. Lo que se dibuja debe cambiar con t.");
        // (2026-11-29): EJECUTA = corre sin excepción, dentro de los topes de tiempo, sin cuadros vacíos y con algo que cambia. Lo que sigue (movimiento fino, registro de
        // caras/textos tapados, zonas libres) es ESTILO: el host puede montar ese intento como «mejor intento» con avisos en vez de caer al respaldo.
        med.ejecuta = !er.length;
        if (!quieta && pares && activos / pares < o.movPares) er.push("Se mueve muy poco: en " + (pares - activos) + " de " + pares + " instantes cambia menos del " + Math.round(o.movMin * 100) + " % del cuadro en " + o.movDt + " s (la hoja lo cuenta como escena quieta, «movimiento-real»). Haz el sujeto más GRANDE y que se mueva TODO el tiempo (no solo un punto chico que avanza o una barra que crece lento): partes que giran, se desplazan, pulsan o se arman a la vez.");
        med.movimiento = pares ? Math.round(activos / pares * 100) / 100 : null;
        if (regs.length) { med.registro = resumenRegistro(regs); erroresRegistro(med.registro).forEach(function (x) { er.push(x); }); var avs = avisosRegistro(med.registro); if (avs.length) med.avisos = avs; }
        // zona libre (la capa de texto y el subtítulo van ahí): en promedio, a lo más ZONA_MAX de la caja con dibujo
        var fl = lumHex(paleta.fondo);
        if (fl !== null && Array.isArray(spec.zonaLibre)) spec.zonaLibre.forEach(function (z, zi) {
          if (!z || !(z.w > 0 && z.h > 0)) return;
          var oc = lums.reduce(function (a, v) { return a + ocupacion(v, 96, w, h, z, fl); }, 0) / Math.max(1, lums.length);
          med.zona = med.zona || []; med.zona.push(Math.round(oc * 1000) / 1000);
          if (oc > o.zonaMax) er.push("Dibujas encima de la zona " + (z.nombre || "libre " + (zi + 1)) + " (x " + Math.round(z.x) + "–" + Math.round(z.x + z.w) + ", y " + Math.round(z.y) + "–" + Math.round(z.y + z.h) + "): ocupas el " + Math.round(oc * 100) + " % y el máximo es " + Math.round(o.zonaMax * 100) + " %. Ahí va el texto de la escena: mueve el sujeto fuera de esa franja.");
        });
      }
    } finally { med.total = Date.now() - t0; caja.cerrar(); }
    return { ok: !er.length, errores: er, medidas: med };
  }

  /**
   * OJO DEL ANIMADOR: renderiza `cuadros` (5) instantes de la escena en la caja, los pone en una hoja (PNG) con las zonas libres marcadas (línea discontinua) y
   * mide cada instante: cuánto del cuadro cambia en movDt (0,2 s) y cuánto ocupa cada zona. Es lo que el animador «ve» para corregir su propia escena.
   * spec = { codigo, estilo?, semilla?, w?, h?, len?, paleta?, zonaLibre? } → { png (data:URL), medidas:[{ t, mov, zonas:[0-1] }], ancho, alto }
   */
  async function hojaOjo(spec, o) {
    o = Object.assign({ cuadros: 5, ancho: 216 }, LIMITES, o || {});
    var w = Number(spec.w) || 1080, h = Number(spec.h) || 1920, len = Number(spec.len) || 5, k = o.ancho / w, tw = o.ancho, th = Math.round(h * k), pad = 10;
    var paleta = spec.paleta || { fondo: "#101418", texto: "#f5f5f5", acento: "#ffb703", acento2: "#e63946", tenue: "#8d99ae", tarjeta: "#1d2430" }, fl = lumHex(paleta.fondo);
    var ts = tiemposPrueba(len, o.cuadros), zonas = Array.isArray(spec.zonaLibre) ? spec.zonaLibre : [];
    var c = root.document.createElement("canvas"); c.width = pad + (tw + pad) * ts.length; c.height = th + 2 * pad + 34;
    var g = c.getContext("2d"); g.fillStyle = "#111"; g.fillRect(0, 0, c.width, c.height); g.font = "18px sans-serif"; g.textBaseline = "top";
    var caja = await crearCaja(spec.codigo, { estilo: spec.estilo, three: spec.three || root.PRADERA_THREE_SRC, kit: spec.kit, activos: spec.kitActivos, produccion: produccionDeCaja(spec) }), medidas = [];
    try {
      for (var i = 0; i < ts.length; i++) {
        var p = { w: w, h: h, k: k, paleta: paleta, semilla: spec.semilla }, a = await caja.cuadro(ts[i], p), x0 = pad + i * (tw + pad);
        g.drawImage(a.bmp, x0, pad, tw, th);
        var la = lumSuave(a.bmp, 64), mov = null;
        if (ts[i] + o.movDt <= len) { var b = await caja.cuadro(ts[i] + o.movDt, p); mov = Math.round(cambioFuerte(la, lumSuave(b.bmp, 64)) * 10000) / 10000; try { b.bmp.close(); } catch (e1) { /* nada */ } }
        medidas.push({ t: ts[i], mov: mov, zonas: zonas.map(function (z) { return fl === null ? 0 : Math.round(ocupacion(la, 64, w, h, z, fl) * 1000) / 1000; }) });
        try { a.bmp.close(); } catch (e2) { /* nada */ }
        g.save(); g.setLineDash([6, 4]); g.lineWidth = 2; g.strokeStyle = "#ff3b3b";
        zonas.forEach(function (z) { g.strokeRect(x0 + z.x * k, pad + z.y * k, z.w * k, z.h * k); });
        g.restore(); g.fillStyle = "#eee"; g.fillText(ts[i].toFixed(2) + " s", x0 + 2, pad + th + 8);
      }
    } finally { caja.cerrar(); }
    return { png: c.toDataURL("image/png"), medidas: medidas, ancho: c.width, alto: c.height };
  }

  /** La producción de una caja: la del pedido con sus cortes de plano del host (deterministas: dependen de la duración y del código). */
  function produccionDeCaja(spec) {
    var p = spec && spec.produccion; if (!p || typeof p !== "object") return undefined;
    var len = Number(spec.len) || 5, out = Object.assign({}, p);
    if (p.cortes) out.planos = planosHost(len, spec.codigo, p, Number(spec.w) || 1080);
    return out;
  }
  /**
   * CORTES DE PLANO DEL HOST (2026-11-28): el ritmo pide un corte cada ~2,5 s, pero el corte es un cambio de ENCUADRE de lo que ya existe (acercar 12 % sobre
   * el piso de la escena), no algo nuevo que aparece. Si el código ya maneja sus propios planos (L.plano, PK.camara o una variable «plano»), el host no corta.
   */
  function planosHost(len, codigo, p, w) {
    if (/\bplano\b|L\.plano\s*\(|PK\.camara\s*\(/.test(String(codigo || ""))) return [];
    var n = len > 3.2 ? Math.max(2, Math.round(len / 2.5)) : 1, out = [{ de: 0, z: 1 }];
    for (var i = 1; i < n; i++) out.push({ de: Math.round(i * len / n * 100) / 100, z: i % 2 ? 1.12 : 1, cx: Math.round((w || 1080) / 2), cy: Math.round(p.suelo || (p.banda ? p.banda - 60 : 1400)) });
    return out;
  }
  /** Resumen del registro de varios cuadros: lo que la regla de la caja revisa (cada falla con sus instantes, cajas y QUIÉN tapa a quién). */
  function resumenRegistro(regs) {
    var r = { caras: [], textos: [], sobreCara: [], enSubtitulo: [], invade: [], cortados: [], banda: null };
    regs.forEach(function (x) {
      var g = x.reg || {}, t = x.t;
      if (g.banda) r.banda = g.banda;
      (g.personajes || []).forEach(function (p) {
        if (p.tapada) r.caras.push({ t: t, id: p.id, cara: p.cara, por: p.tapadaPor });
        if (p.enSubtitulo) r.enSubtitulo.push({ t: t, id: p.id, px: p.enSubtitulo, caja: p.caja, alto: p.caja ? p.caja.y1 - p.caja.y0 : 0 });
      });
      (g.textos || []).forEach(function (q) {
        var caja = { x0: q.x, y0: q.y, x1: q.x + q.w, y1: q.y + q.h };
        if (q.tapado) r.textos.push({ t: t, texto: q.t, caja: caja, por: q.tapadoPor });
        if (q.sobreCara) r.sobreCara.push({ t: t, texto: q.t, ids: q.sobreCara });
        if (q.cortado) r.cortados.push({ t: t, texto: q.t, px: q.cortado, caja: caja });
      });
      if (g.invade) r.invade.push({ t: t, n: g.invade.n, area: g.invade.area, y0: g.invade.y0, caja: g.invade.caja });
    });
    return r;
  }
  /** un personaje del reparto que baja a la franja del subtítulo solo se RECHAZA si el recorte del host se come más de esta fracción de su alto; lo demás es aviso. */
  var CORTE_PERSONAJE_MAX = 0.15;
  var cj = function (c) { return c ? "x " + c.x0 + "–" + c.x1 + ", y " + c.y0 + "–" + c.y1 : "caja desconocida"; };
  var quien = function (por) { return !por ? "otro elemento" : por.de === "personaje" ? "el personaje «" + por.id + "» (" + cj(por.caja) + ")" : por.de === "pieza" ? "la pieza «" + por.id + "» (" + cj(por.caja) + ")" : "un dibujo suelto (" + cj(por.caja) + ")"; };
  var primeros = function (xs, key, max) { var vistos = {}, out = []; xs.forEach(function (x) { var k = key(x); if (!vistos[k]) { vistos[k] = 1; out.push(x); } }); return out.slice(0, max); };
  var ts = function (xs) { return xs.map(function (x) { return x.t; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).slice(0, 4).join(", "); };
  /** RECHAZOS: cada uno dice qué elemento, en qué caja, qué lo causa, en qué cuadro y qué límite (la corrección es de una vuelta). */
  function erroresRegistro(r) {
    var er = [], banda = r.banda || 1176;
    primeros(r.caras, function (x) { return x.id; }, 3).forEach(function (x) {
      var mismos = r.caras.filter(function (y) { return y.id === x.id; });
      er.push("La cara de «" + x.id + "» (" + cj(x.cara) + ") queda tapada por " + quien(x.por) + " en t=" + ts(mismos) + " s: lo que pasa por delante de un personaje no puede cubrir su cara; saca esa pieza de esa caja o usa personaje.sostener(...), que topa el tamaño.");
    });
    primeros(r.textos, function (x) { return x.texto; }, 3).forEach(function (x) {
      var mismos = r.textos.filter(function (y) { return y.texto === x.texto; });
      er.push("El texto «" + x.texto + "» (" + cj(x.caja) + ") queda tapado por " + quien(x.por) + " en t=" + ts(mismos) + " s: dibuja el texto DESPUÉS de lo que lo tapa o saca esa pieza de esa caja.");
    });
    primeros(r.cortados, function (x) { return x.texto; }, 3).forEach(function (x) {
      var mismos = r.cortados.filter(function (y) { return y.texto === x.texto; });
      er.push("El texto «" + x.texto + "» (" + cj(x.caja) + ") cruza la franja del subtítulo (y ≥ " + banda + ") y el motor lo corta " + x.px + " px en t=" + ts(mismos) + " s: súbelo para que termine antes de y=" + banda + ".");
    });
    primeros(r.enSubtitulo.filter(function (x) { return x.alto > 0 && x.px / x.alto > CORTE_PERSONAJE_MAX; }), function (x) { return x.id; }, 3).forEach(function (x) {
      var mismos = r.enSubtitulo.filter(function (y) { return y.id === x.id; });
      er.push("El personaje «" + x.id + "» (" + cj(x.caja) + ", alto " + Math.round(x.alto) + " px) baja " + x.px + " px bajo la franja del subtítulo (y ≥ " + banda + "): el motor le corta " + Math.round(100 * x.px / x.alto) + " % de su alto (máximo " + Math.round(100 * CORTE_PERSONAJE_MAX) + " %) en t=" + ts(mismos) + " s: apóyalo en el piso F.suelo, nunca más abajo.");
    });
    return er;
  }
  /** AVISOS (no rechazan): el host ya recorta todo lo que cae bajo la franja del subtítulo; queda en el log y en las notas del ojo con la caja mayor. */
  function avisosRegistro(r) {
    var av = [], banda = r.banda || 1176;
    if (r.invade.length) {
      var mayor = r.invade.reduce(function (a, b) { return !a || (b.area || 0) > (a.area || 0) ? b : a; }, null);
      av.push("Dibujas bajo la franja del subtítulo (y ≥ " + banda + "): el motor lo recorta, no se ve. La pieza mayor: " + cj(mayor && mayor.caja) + " (" + mayor.n + " pieza(s)) en t=" + ts(r.invade) + " s.");
    }
    primeros(r.enSubtitulo.filter(function (x) { return !(x.alto > 0 && x.px / x.alto > CORTE_PERSONAJE_MAX); }), function (x) { return x.id; }, 3).forEach(function (x) {
      av.push("El personaje «" + x.id + "» baja " + x.px + " px bajo la franja (y ≥ " + banda + "): el motor lo recorta (menos del " + Math.round(100 * CORTE_PERSONAJE_MAX) + " % de su alto).");
    });
    return av;
  }

  var api = { hojaOjo: hojaOjo, LIMITES: LIMITES, planosHost: planosHost, produccionDeCaja: produccionDeCaja, resumenRegistro: resumenRegistro, erroresRegistro: erroresRegistro, avisosRegistro: avisosRegistro, CORTE_PERSONAJE_MAX: CORTE_PERSONAJE_MAX, PROHIBIDOS: PROHIBIDOS, prechequeo: prechequeo, semillaDe: semillaDe, azarDe: azarDe, fuenteWorker: fuenteWorker, htmlCaja: htmlCaja, crearCaja: crearCaja, validar: validar, tiemposPrueba: tiemposPrueba, zonasLibres: zonasLibres, lumHex: lumHex, ocupacion: ocupacion };

  // ---------------------------------------------------------------- formato del guion (solo en la página del video)
  var PV = root.PraderaVideo;
  if (!PV || !PV.formatos || !PV.fmt || PV.formatos.simulacion) return api;
  var SIM = PV.simulacion = { cajas: {}, escenas: [] };
  var claveDe = function (d, prod) { return semillaDe(String(d.estilo || "2d") + "|" + String(d.codigo || "") + "|" + (prod ? JSON.stringify(prod) : "")).toString(36); };
  /** Producción de la escena j del guion: la de la corrida + su capítulo (n/total lo pone el pipeline) + sus cortes de plano. */
  function produccionEscena(gu, j, e) {
    var p = gu && gu.produccion; if (!p || !e || !e.datos || (e.datos.estilo || "2d") !== "2d") return undefined;
    var total = (gu.escenas || []).filter(function (x) { return x.formato === "simulacion" && !x.cierre; }).length, n = 0;
    for (var q = 0; q <= j; q++) if (gu.escenas[q].formato === "simulacion" && !gu.escenas[q].cierre) n++;
    return produccionDeCaja({ produccion: Object.assign({}, p, { capitulo: { n: n, total: total } }), len: Number(e.dur) || 5, codigo: e.datos.codigo, w: 1080 });
  }
  SIM.produccionEscena = produccionEscena;

  /** Abre una caja por código distinto del guion (antes de `cargar`, que es síncrono). Las que no arrancan quedan con su error: la escena cae al respaldo. */
  SIM.abrir = async function (gu) {
    var quiero = {}; SIM.gu = gu || null;
    (gu && gu.escenas || []).forEach(function (e, j) { if (e.formato === "simulacion" && e.datos && e.datos.codigo) { var pr = produccionEscena(gu, j, e); quiero[claveDe(e.datos, pr)] = { d: e.datos, prod: pr }; } });
    Object.keys(SIM.cajas).forEach(function (k) { if (!quiero[k]) { var c = SIM.cajas[k]; if (c && c.caja) c.caja.cerrar(); delete SIM.cajas[k]; } });
    for (var k in quiero) {
      if (SIM.cajas[k]) continue;
      var d = quiero[k].d;
      try { SIM.cajas[k] = { caja: await crearCaja(d.codigo, { estilo: d.estilo, three: root.PRADERA_THREE_SRC, produccion: quiero[k].prod }) }; }
      catch (e) { SIM.cajas[k] = { error: String(e.message || e) }; }
    }
  };
  /** Después de `cargar`: cada escena hace su prueba y sus cuadros de muestra (los usan la hoja de contacto y el análisis, que dibujan sin esperar). */
  SIM.precalentar = async function () { for (var i = 0; i < SIM.escenas.length; i++) await SIM.escenas[i].precalentar(); };

  function nearest(lista, tl) { var best = null; for (var i = 0; i < lista.length; i++) if (!best || Math.abs(lista[i].tl - tl) < Math.abs(best.tl - tl)) best = lista[i]; return best; }

  var cl01 = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
  /** Palabra tipo sticker: sombra dura oscura, relleno y contorno blanco (la clave) o texto con contorno del fondo (el resto). */
  function sticker(g, S, txt, x, y, size, clave, align) {
    if (clave) {
      S.txt(g, txt, { x: x + size * 0.07, y: y + size * 0.07, size: size, role: "display", align: align, color: "#111111", stroke: { w: size * 0.34, color: "#111111" }, crit: false });
      S.txt(g, txt, { x: x, y: y, size: size, role: "display", align: align, color: "#ffffff", stroke: { w: size * 0.3, color: "#ffffff" }, crit: false });       // halo blanco del sticker
      S.txt(g, txt, { x: x, y: y, size: size, role: "display", align: align, color: S.color("acento"), stroke: { w: size * 0.16, color: "#111111" } });       // contorno oscuro: la cifra contrasta con el halo y con cualquier fondo
    } else S.txt(g, txt, { x: x, y: y, size: size, role: "display", align: align, color: S.color("texto"), stroke: { w: size * 0.2, color: S.color("fondo") } });
  }
  /** Titular cinético: cada palabra entra en su turno con un pop; la *palabra* resaltada va como sticker. Todo dentro de la franja libre de arriba. */
  function titularCapa(g, S, lay, zc, tl) {
    var top = zc.y + (zc.h - lay.h) / 2, left = zc.x + 20;
    lay.words.forEach(function (w, i) {
      var e = cl01((tl - 0.2 - i * 0.11) / 0.16); if (e <= 0) return;
      var sc = 0.7 + 0.3 * PV.ease.outBack(e), x = left + w.x, y = top + w.y, cx = x + w.w / 2, cy = y - lay.size * 0.35;
      g.save(); g.globalAlpha *= Math.min(1, e * 3); g.translate(cx, cy); g.scale(sc, sc); g.translate(-cx, -cy);
      sticker(g, S, w.t, x, y, lay.size, !!w.hi, "left");
      g.restore();
    });
  }
  /** Dato tipo sticker: la cifra GRANDE cuenta hasta su valor (si es un número) con un golpe de escala; la etiqueta (rotulo) chica debajo. */
  function datoCapa(g, S, d, zc) {
    var valor = String(d.valor).trim(), m = /^([^\d]*)(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)(.*)$/.exec(valor);
    var miles = m && /^\d{1,3}(?:[.,]\d{3})+$/.test(m[2]), sep = miles ? m[2].replace(/\d/g, "").charAt(0) : "", dec = m && !miles && /[.,]/.test(m[2]) ? m[2].split(/[.,]/)[1].length : 0;
    var num = m ? Number(miles ? m[2].replace(/[.,]/g, "") : m[2].replace(",", ".")) : NaN, marca = m && !miles && m[2].indexOf(",") >= 0 ? "," : ".";
    var fmt = function (x) {
      if (!m || !isFinite(num)) return valor;
      var s2 = dec ? x.toFixed(dec).replace(".", marca) : String(Math.round(x));
      if (miles) s2 = s2.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
      return m[1] + s2 + m[3];
    };
    var etq = d.rotulo ? String(d.rotulo).replace(/\*/g, "") : "", se = etq ? Math.max(30, Math.min(52, Math.round(zc.h * 0.16))) : 0;
    var big = Math.round(Math.min(zc.h - se * 1.6 - 20, zc.h * 0.62)), w0 = S.medir(g, valor, big, "display"), size = Math.max(40, Math.floor(big * Math.min(1, (zc.w - big * 0.4) / Math.max(1, w0 * 1.08))));
    var cx = zc.x + zc.w / 2, yv = zc.y + 12 + size * 0.95, ye = yv + se * 1.35;
    return {
      draw: function (g2, tl) {
        var e = cl01((tl - 0.15) / 0.9), x = isFinite(num) ? num * (1 - Math.pow(1 - e, 3)) : num, sc = tl < 0.15 ? 0 : PV.ease.spring(tl - 0.15, 0.42, 17);
        g2.save(); g2.globalAlpha *= cl01((tl - 0.15) / 0.08); g2.translate(cx, yv - size * 0.35); g2.scale(Math.max(0.05, sc), Math.max(0.05, sc)); g2.translate(-cx, -(yv - size * 0.35));
        sticker(g2, S, fmt(e >= 1 ? num : x), cx, yv, size, true, "center");
        g2.restore();
        if (etq) { g2.save(); g2.globalAlpha *= cl01((tl - 0.6) / 0.3); S.txt(g2, etq, { x: cx, y: ye, size: se, role: "sans", weight: 800, align: "center", color: S.color("texto"), stroke: { w: se * 0.22, color: S.color("fondo") }, maxW: zc.w }); g2.restore(); }
      },
    };
  }

  PV.formatos.simulacion = function (g, d, S, L, len, ctx) {
    var gu = SIM.gu || null, jEsc = gu ? gu.escenas.findIndex(function (x) { return x.datos === d; }) : -1, prodE = gu && jEsc >= 0 ? produccionEscena(gu, jEsc, gu.escenas[jEsc]) : undefined;
    var E = PV.fmt.EV(), fps = ctx.fps || 30, sg = PV.fmt.inset(L.seguro), k = PV.k || 1, ent = SIM.cajas[claveDe(d, prodE)] || null;
    var paleta = { fondo: S.color("fondo"), texto: S.color("texto"), acento: S.color("acento"), acento2: S.color("acento2"), tenue: S.color("tenue"), tarjeta: S.color("tarjeta") };
    var semilla = d.semilla !== undefined ? d.semilla : (ctx.semilla || 7) + semillaDe(String(d.idea || "")) % 1000;
    var st = { fallo: !d.codigo ? "la escena no trae código" : ent && ent.error ? ent.error : !ent ? "la caja no se abrió" : null, previas: [], actual: null, errores: 0, ms: 0 };
    var fb = PV.formatos.bloque(g, { texto: d.rotulo || d.idea || "Así funciona" }, S, L, len);
    // capa de texto (la escena animada lleva su texto ENCIMA, en la franja libre de arriba): rótulo en caja, titular cinético o dato tipo sticker
    var zc = zonasLibres(L).texto, capa = d.capa === "titular" || d.capa === "dato" ? d.capa : "rotulo";
    if (capa === "dato" && !String(d.valor || "").trim()) capa = d.rotulo ? "titular" : "rotulo";
    var rot = capa === "rotulo" && d.rotulo ? S.flujo(g, d.rotulo, { maxW: Math.min(sg.w - 80, zc.w), maxH: Math.min(190, zc.h - 40), max: 64, min: 34, role: "sans", weight: 800, lh: 1.12, upper: false }) : null;
    var tit = capa === "titular" && d.rotulo ? S.flujo(g, d.rotulo, { maxW: zc.w - 40, maxH: zc.h - 30, max: Math.round(L.H * 0.06), min: 40, role: "display", weight: 800, lh: 1.04, upper: true }) : null;
    var dato = capa === "dato" ? datoCapa(g, S, d, zc) : null;
    E.add(0.02, "entrada", 0.8);
    var pedir = function (tl, kk) { return ent.caja.cuadro(tl, { w: L.W, h: L.H, k: kk, paleta: paleta, semilla: semilla }); };
    var obj = {
      ev: E.l,
      precalentar: async function () {
        if (st.fallo) return;
        var kp = Math.min(k, LIMITES.anchoPrevia / L.W), ts = tiemposPrueba(len, Math.min(LIMITES.maxPrevias, Math.max(8, Math.ceil(len * LIMITES.previasPorSeg)))), lums = [];
        try {
          for (var i = 0; i < ts.length; i++) {
            var r = await pedir(ts[i], kp); st.previas.push({ tl: ts[i], bmp: r.bmp, reg: r.reg || null }); st.ms = Math.max(st.ms, r.ms);
            lums.push(luminancia(r.bmp, 64).v);
          }
          if (lums.every(function (v) { return varianza(v) < LIMITES.varianzaMin; })) st.fallo = "la simulación dibuja cuadros vacíos";
          else { var mx = 0; for (var j = 1; j < lums.length; j++) mx = Math.max(mx, cambio(lums[j - 1], lums[j])); if (mx < LIMITES.cambioMin) st.fallo = "la simulación está quieta"; }
        } catch (e) { st.fallo = String(e.message || e); }
        if (st.fallo && ent.caja) ent.caja.cerrar();
      },
      /** Antes de dibujar el cuadro del video: pide a la caja el cuadro de este instante a resolución completa (solo guarda el último). */
      asegurar: async function (tl) {
        if (st.fallo || !ent.caja.viva()) return;
        var q = Math.round(tl * fps * 1000) / 1000;
        if (st.actual && st.actual.q === q) return;
        try { var r = await pedir(tl, k); if (st.actual) try { st.actual.bmp.close(); } catch (e) { /* nada */ } st.actual = { q: q, tl: tl, bmp: r.bmp, reg: r.reg || null }; st.ms = Math.max(st.ms, r.ms); }
        catch (e) { st.errores++; }       // se queda el último cuadro bueno: un tropiezo no rompe el video
      },
      draw: function (g2, tl) {
        if (st.fallo) { S.fondo(g2, tl, L); fb.draw(g2, tl); return; }
        var q = Math.round(tl * fps * 1000) / 1000, c = st.actual && st.actual.q === q ? st.actual : (nearest(st.previas, tl) || st.actual);
        if (c) { g2.save(); g2.imageSmoothingEnabled = true; g2.imageSmoothingQuality = "high"; g2.drawImage(c.bmp, 0, 0, L.W, L.H); g2.restore(); }
        else { g2.fillStyle = paleta.fondo; g2.fillRect(0, 0, L.W, L.H); }
        // MEDIDOR (2026-11-28): el texto de una escena animada vive dentro del cuadro de la caja; su registro entra a PV.rects para que la hoja lo mida (cortado, zona segura, subtítulo)
        if (c && c.reg && PV.recording) { (c.reg.textos || []).forEach(function (t) { PV.rects.push({ x: t.x, y: t.y, w: t.w, h: t.h, t: t.t, a: 1, sim: true, tapado: !!t.tapado, sobreCara: t.sobreCara || null }); }); PV.regSim = c.reg; }
        if (tit) titularCapa(g2, S, tit, zc, tl);
        if (dato) dato.draw(g2, tl);
        if (rot) {
          var a = Math.max(0, Math.min(1, (tl - 0.25) / 0.35)), h = rot.h + 40, w = rot.w + 72, bx = zc.x + (zc.w - w) / 2, by = zc.y + 12;
          g2.save(); g2.globalAlpha *= a;
          S.caja(g2, { x: bx, y: by, w: w, h: h }, { fill: S.color("fondo", 0.84), radio: Math.min(S.caja.radio, 26), borde: 0, sombra: false });
          var dx = (Math.min(sg.w - 80, zc.w) - rot.w) / 2;
          rot.words.forEach(function (q2) { S.txt(g2, q2.t, { x: bx + 36 + q2.x - dx, y: by + 20 + q2.y, size: rot.size, role: "sans", weight: 800, color: q2.hi ? S.color("acento") : S.color("texto") }); });
          g2.restore();
        }
      },
      info: function (tl) { return { simulacion: true, capa: capa, zona: zc, estilo: d.estilo || "2d", fallo: st.fallo, errores: st.errores, ms: Math.round(st.ms * 10) / 10, previas: st.previas.length, tl: tl }; },
    };
    SIM.escenas.push(obj);
    return obj;
  };
  return api;
});
