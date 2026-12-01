/*
 * Pradera · capa 3D (three.js dentro de la página de render): escena 2.5D con cámara real y dos estilos, «anime» y «papel».
 * Necesita, ya cargados: vendor/pradera-three.js (window.PraderaThree), pradera-camara3d.js y pradera-estilos3d.js.
 *
 *   var esc = await PraderaEscena3D.crear(canvas, spec, { width, height, fps });   // spec: ver docs/capa-3d.md
 *   esc.frame(t, i);                                                                // dibuja el cuadro y ESPERA a que la GPU termine
 *   esc.info                                                                        // { gpu, software, samples, halfFloat }
 *
 * Contrato de determinismo: todo sale de (spec, t); sin Math.random ni relojes. Cada cuadro se dibuja en una textura (con MSAA y profundidad),
 * un solo pase de post-proceso lo pasa al lienzo (desenfoque por profundidad, líneas de velocidad, impact frame, grano, vineta, sRGB) y,
 * antes de volver, se hace gl.finish() + readPixels: el motor no captura el cuadro hasta que la GPU lo terminó.
 * Sin WebGL acelerado: se usa el WebGL por software del navegador con menos muestras y menos taps de desenfoque (más lento, mismo resultado visual).
 */
(function (root) {
  "use strict";
  var TH = root.PraderaThree, CAM = root.PraderaCamara3D, EST = root.PraderaEstilos3D;
  if (!TH || !CAM || !EST) throw new Error("Capa 3D: faltan vendor/pradera-three.js, pradera-camara3d.js o pradera-estilos3d.js.");
  var T = TH.THREE, RAD = Math.PI / 180, HV = 10;           // alto visible (en unidades) a la distancia del sujeto
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  // ------------------------------------------------------------------ shaders
  var GLSL_HASH = [
    "float h11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }",
    "float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }",
    "float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }",
    "float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 11.7; a *= .5; } return s; }",
  ].join("\n");

  var POST_VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }";
  var POST_FRAG = [
    "precision highp float;",
    "uniform sampler2D tColor; uniform sampler2D tDepth;",
    "uniform vec2 uRes; uniform float uNear, uFar, uFocus, uCoc, uTime, uSeed, uGrano, uVig, uZoom;",
    "uniform float uSpeed, uSpeedMode, uSpeedAng, uSpeedDens, uSpeedInk; uniform vec2 uSpeedC;",
    "uniform float uImpact, uImpactK;",
    "varying vec2 vUv;",
    GLSL_HASH,
    "float linD(float d){ float z = d * 2. - 1.; return 2. * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }",
    "float cocOf(float d){ return clamp(abs(d - uFocus) / max(d, .01) * uCoc, 0., uCoc); }",
    "vec3 enc(vec3 c){ c = clamp(c, 0., 1.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }",
    "float lines(vec2 uv, float fr){",
    "  vec2 p = (uv - uSpeedC) * vec2(uRes.x / uRes.y, 1.);",
    "  float m = 0.;",
    "  if (uSpeedMode < .5) {",                                     // radial: líneas que salen del centro
    "    float r = length(p), a = atan(p.y, p.x) / 6.2831853 + .5, N = 150.;",
    "    float id = floor(a * N), rnd = h11(id + fr * 7.13 + uSeed), on = step(1. - uSpeedDens, rnd);",
    "    float across = abs(fract(a * N) - .5) * 2., th = mix(.25, .95, h11(id * 1.7 + 3.1 + fr));",
    "    float r0 = mix(.55, .22, uSpeed), grow = clamp((r - r0) / (1.1 - r0), 0., 1.);",
    "    m = on * (1. - smoothstep(th * grow * .75, th * grow, across)) * smoothstep(r0, r0 + .12, r);",
    "  } else {",                                                   // lineal: rayas que cruzan el cuadro
    "    float c = cos(uSpeedAng * .0174533), s = sin(uSpeedAng * .0174533);",
    "    vec2 q = vec2(c * p.x + s * p.y, -s * p.x + c * p.y);",
    "    float N = 70., id = floor(q.y * N + 40.), rnd = h11(id + fr * 3.7 + uSeed), on = step(1. - uSpeedDens, rnd);",
    "    float across = abs(fract(q.y * N + 40.) - .5) * 2., th = mix(.2, .8, h11(id * 2.3 + fr));",
    "    float start = h11(id * 5.1 + fr) * 1.4 - .9, len = .5 + h11(id * 9.7) * .9;",
    "    float along = smoothstep(start, start + .12, q.x) * (1. - smoothstep(start + len - .15, start + len, q.x));",
    "    m = on * along * (1. - smoothstep(th * .7, th, across));",
    "  }",
    "  return m * uSpeed;",
    "}",
    "void main(){",
    "  vec2 uv = .5 + (vUv - .5) / uZoom;",
    "  vec3 col = texture2D(tColor, uv).rgb;",
    "  float dC = linD(texture2D(tDepth, uv).x), cc = uCoc > 0. ? cocOf(dC) : 0.;",
    "  if (cc > .6) {",
    "    vec3 acc = col; float ws = 1.;",
    "    for (int i = 0; i < TAPS; i++) {",
    "      float fi = float(i) + .5, r = sqrt(fi / float(TAPS)), a = fi * 2.39996323 + uSeed;",
    "      vec2 o = vec2(cos(a), sin(a)) * r * cc / uRes, u2 = uv + o;",
    "      float cT = cocOf(linD(texture2D(tDepth, u2).x)), w = clamp(cT - r * cc + 1., 0., 1.);",
    "      acc += texture2D(tColor, u2).rgb * w; ws += w;",
    "    }",
    "    col = acc / ws;",
    "  }",
    "  float fr = floor(uTime * 12.);",
    "  if (uSpeed > .001) { float m = lines(vUv, fr); col = mix(col, vec3(uSpeedInk), clamp(m, 0., 1.)); }",
    "  vec3 o = enc(col);",
    "  if (uImpact > .5) {",
    "    float lum = dot(o, vec3(.299, .587, .114)), ink = 0.;",
    "    uSpeedAng; ",                                               // (marcador; se reemplaza abajo)
    "  }",
    "  float g = h21(gl_FragCoord.xy + fr * 17.3 + uSeed) - .5; o += g * uGrano;",
    "  vec2 vp = vUv - .5; o *= 1. - uVig * dot(vp, vp) * 1.6;",
    "  gl_FragColor = vec4(clamp(o, 0., 1.), 1.);",
    "}",
  ].join("\n");

  /** Las líneas del impacto usan la misma función `lines` pero con valores fijos: se arma el bloque del impacto aparte. */
  POST_FRAG = POST_FRAG.replace("    uSpeedAng; ", [
    "    vec2 p = (vUv - .5) * vec2(uRes.x / uRes.y, 1.);",
    "    float r = length(p), a = atan(p.y, p.x) / 6.2831853 + .5, id = floor(a * 120.), rnd = h11(id + uSeed + uImpactK * 3.3), across = abs(fract(a * 120.) - .5) * 2.;",
    "    float rad = step(.55, rnd) * (1. - smoothstep(.2, .9, across)) * smoothstep(.08, .3, r);",
    "    float sub = step(dC, uFocus * 1.12);",                                                    // el sujeto y lo que está delante: más cerca que el plano de foco
    "    if (uImpact < 1.5) o = vec3(1. - step(.58, lum)) * (1. - .8 * rad);",                    // umbral invertido (conserva el detalle y el contorno)
    "    else if (uImpact < 2.5) o = vec3(1. - max(sub, rad));",                                  // blanco con silueta y líneas negras
    "    else if (uImpact < 3.5) o = vec3(max(sub, rad));",                                       // negro con silueta y líneas blancas
    "    else o = mix(vec3(1.), o, clamp(uImpactK * .45, 0., 1.));                                // flash blanco que se apaga",
  ].join("\n"));

  var PAPER_VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); }";
  var PAPER_FRAG = [
    "precision highp float;",
    "uniform sampler2D map; uniform float uSeed, uHard, uBump; uniform vec2 uScale;",
    "varying vec2 vUv;",
    GLSL_HASH,
    "void main(){",
    "  vec4 t = texture2D(map, vUv);",
    "  if (t.a < mix(.02, .5, uHard)) discard;",
    "  vec2 p = vUv * uScale + uSeed * 3.7;",
    "  float f = fbm(p * 5.), fa = fbm(vec2(p.x * 70., p.y * 5.)), fb = fbm(vec2(p.x * 5., p.y * 70.));",
    "  float h = f * .55 + (fa + fb) * .225;",
    "  vec3 n = normalize(vec3(-dFdx(h) * uBump, -dFdy(h) * uBump, 1.));",
    "  float lit = clamp(dot(n, normalize(vec3(-.45, .6, .65))), 0., 1.);",
    "  vec3 c = t.rgb * (.88 + .3 * h) * (.78 + .32 * lit);",
    "  c *= 1. - .06 * step(.988, h21(floor(p * 260.)));",
    "  gl_FragColor = vec4(c, t.a);",
    "}",
  ].join("\n");

  // ------------------------------------------------------------------ lienzos de 2D (las texturas de las capas se pintan por código)
  function canvasDe(w, h) { var c = document.createElement("canvas"); c.width = Math.max(2, Math.round(w)); c.height = Math.max(2, Math.round(h)); return c; }
  function texturaDe(cv) { var t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.needsUpdate = true; return t; }
  function cargarImagen(src) { return new Promise(function (res, rej) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { rej(new Error("No pude decodificar una imagen de la escena 3D.")); }; im.src = src; }); }

  /** Anillo del color del papel alrededor de la silueta (el borde blanco de un recorte). */
  function conBorde(src, px, color) {
    if (!(px > 0)) return src;
    var pad = Math.ceil(px) + 2, out = canvasDe(src.width + pad * 2, src.height + pad * 2), g = out.getContext("2d", { willReadFrequently: true });
    var sil = canvasDe(src.width, src.height), sg = sil.getContext("2d", { willReadFrequently: true });
    sg.drawImage(src, 0, 0); sg.globalCompositeOperation = "source-in"; sg.fillStyle = color; sg.fillRect(0, 0, sil.width, sil.height);
    for (var i = 0; i < 16; i++) { var a = i / 16 * Math.PI * 2; g.drawImage(sil, pad + Math.cos(a) * px, pad + Math.sin(a) * px); }
    g.drawImage(src, pad, pad);
    return out;
  }
  /** Silueta negra y desenfocada (la sombra del recorte). */
  function sombraDe(src, blur) {
    var pad = Math.ceil(blur * 3), out = canvasDe(src.width + pad * 2, src.height + pad * 2), g = out.getContext("2d", { willReadFrequently: true });
    var sil = canvasDe(src.width, src.height), sg = sil.getContext("2d", { willReadFrequently: true });
    sg.drawImage(src, 0, 0); sg.globalCompositeOperation = "source-in"; sg.fillStyle = "#000"; sg.fillRect(0, 0, sil.width, sil.height);
    g.filter = "blur(" + blur + "px)"; g.drawImage(sil, pad, pad);
    return { cv: out, pad: pad };
  }
  function trazarContorno(g, pts) { g.beginPath(); pts.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.closePath(); }

  /** Pinta una capa (forma, texto o imagen) en un lienzo; `px` = píxeles por unidad; `papel` = valor normalizado del estilo papel (o null). */
  function pintarCapa(c, px, papel, imagenes, seed) {
    var w = Math.max(8, c.ancho * px), h = Math.max(8, c.alto * px), cv, g;
    if (c.tipo === "imagen") {
      var im = imagenes[c.imagen]; if (!im) throw new Error("La capa pide la imagen «" + c.imagen + "» y no está en `imagenes`.");
      var k = Math.max(w / im.width, h / im.height); cv = canvasDe(w, h); g = cv.getContext("2d", { willReadFrequently: true });
      g.drawImage(im, (w - im.width * k) / 2, (h - im.height * k) / 2, im.width * k, im.height * k);
      return cv;
    }
    if (c.tipo === "texto") {
      var size = Math.round(h * 0.78), fam = c.fuente || "Impact, 'Arial Black', sans-serif", tmp = canvasDe(8, 8).getContext("2d", { willReadFrequently: true });
      var fnt = function (sz) { return c.fontFn ? c.fontFn(sz) : (c.peso || 800) + " " + sz + "px " + fam; };   // fontFn: la fuente del estilo del guion (empaquetada)
      tmp.font = fnt(size);
      var lineas = String(c.texto || "").split("\n"), tw = Math.max.apply(null, lineas.map(function (l) { return tmp.measureText(l).width; }));
      cv = canvasDe(tw + size * 0.3, size * 1.05 * lineas.length + size * 0.2); g = cv.getContext("2d", { willReadFrequently: true });
      g.font = fnt(size); g.textBaseline = "top"; g.fillStyle = c.color || "#fff";
      lineas.forEach(function (l, i) { g.fillText(l, size * 0.15, size * 0.1 + i * size * 1.05); });
      c.ancho = cv.width / px; c.alto = cv.height / px;
      return cv;
    }
    // forma
    cv = canvasDe(w, h); g = cv.getContext("2d", { willReadFrequently: true });
    var pts = EST.contornoPapel(c.forma, cv.width, cv.height, seed, papel ? papel.irregularidad : 0.004);
    trazarContorno(g, pts);
    if (c.color2) { var gr = g.createLinearGradient(0, 0, 0, cv.height); gr.addColorStop(0, c.color || "#fff"); gr.addColorStop(1, c.color2); g.fillStyle = gr; } else g.fillStyle = c.color || "#fff";
    g.fill();
    if (c.motivo) {
      g.save(); trazarContorno(g, pts); g.clip(); g.fillStyle = c.colorMotivo || "rgba(255,255,255,.35)";
      var rr = EST.mulberry(seed + 5), step = Math.max(14, cv.height / 14);
      if (c.motivo === "lunares") for (var yy = step / 2; yy < cv.height; yy += step) for (var xx = step / 2 + ((yy / step) % 2 ? step / 2 : 0); xx < cv.width; xx += step) { g.beginPath(); g.arc(xx, yy, step * (0.16 + rr() * 0.08), 0, 6.2832); g.fill(); }
      else if (c.motivo === "rayas") for (var x2 = 0; x2 < cv.width; x2 += step * 1.4) g.fillRect(x2, 0, step * 0.5, cv.height);
      g.restore();
    }
    return cv;
  }

  // ------------------------------------------------------------------ toma
  function aToon(model, tonos, grosor, tinte) {
    var d = new Uint8Array(tonos); for (var i = 0; i < tonos; i++) d[i] = Math.round(255 * (0.32 + 0.68 * i / Math.max(1, tonos - 1)));
    var grad = new T.DataTexture(d, tonos, 1, T.RedFormat); grad.minFilter = grad.magFilter = T.NearestFilter; grad.generateMipmaps = false; grad.needsUpdate = true;
    model.traverse(function (o) {
      if (!o.isMesh) return;
      var viejos = Array.isArray(o.material) ? o.material : [o.material];
      var nuevos = viejos.map(function (m) {
        var n = new T.MeshToonMaterial({ color: m.color ? m.color.clone() : new T.Color(0xffffff), map: m.map || null, gradientMap: grad, transparent: !!m.transparent, opacity: m.opacity === undefined ? 1 : m.opacity });
        if (m.emissive && m.emissive.getHex() !== 0) { n.emissive = m.emissive.clone(); n.emissiveIntensity = m.emissiveIntensity || 1; }
        n.userData.outlineParameters = { thickness: grosor, color: tinte, alpha: 1 };
        return n;
      });
      o.material = Array.isArray(o.material) ? nuevos : nuevos[0];
    });
  }

  function construirToma(toma, idx, ctx) {
    var est = EST.normalizarEstilo(toma.estilo, toma.estiloParams).valor, anime = toma.estilo === "anime", papel = toma.estilo === "papel", seed = (ctx.seed + idx * 101) | 0;
    var scene = new T.Scene(), fov = (toma.camara && toma.camara.base && toma.camara.base.fov) || 35, D = (HV / 2) / Math.tan(fov * RAD / 2), aspect = ctx.W / ctx.H;
    scene.background = new T.Color(toma.fondo || "#000000");
    var camera = new T.PerspectiveCamera(fov, aspect, D * 0.05, D * 6);
    var px = ctx.H / HV, grupos = [], modelos = [], textos = [];
    var capas = EST.planosAuto(toma.capas || []).map(function (c, i) { return Object.assign({ x: 0, y: 0 }, c, { i: i }); });
    capas.forEach(function (c) {
      var z = c.z * D, s = (D - z) / D, cs = seed + c.i * 17;
      if (c.cubrir) { c.alto = HV * 1.5; c.ancho = HV * Math.max(aspect, 1 / aspect) * 1.5; }
      else if (c.ancho === undefined && c.tipo !== "texto") c.ancho = c.alto * (c.proporcion || 1);
      var cv = pintarCapa(c, px, papel ? est : null, ctx.imagenes, cs);
      var cuerpo = cv, sombra = null;
      if (papel && !c.cubrir) {
        cuerpo = conBorde(cv, est.borde, c.tipo === "texto" ? "#fbf6ea" : (c.bordeColor || "#fbf6ea"));
        if (est.sombra.opacidad > 0) sombra = sombraDe(cuerpo, est.sombra.desenfoque);
      }
      var gW = cuerpo.width / px, gH = cuerpo.height / px, grupo = new T.Group();
      grupo.position.set(c.x * s, c.y * s, z); grupo.scale.setScalar(s);
      var tex = texturaDe(cuerpo), mat;
      if (!papel) { mat = new T.MeshBasicMaterial({ map: tex, alphaTest: 0.5, alphaToCoverage: !ctx.software, toneMapped: false }); mat.userData.outlineParameters = { visible: false }; }
      else mat = new T.ShaderMaterial({ vertexShader: PAPER_VERT, fragmentShader: PAPER_FRAG, uniforms: { map: { value: tex }, uSeed: { value: (cs % 97) / 7 }, uHard: { value: ctx.software ? 1 : 0 }, uBump: { value: 90 }, uScale: { value: new T.Vector2(gW / HV * 2.2, gH / HV * 2.2) } }, alphaToCoverage: !ctx.software });
      var mesh = new T.Mesh(new T.PlaneGeometry(gW, gH), mat); grupo.add(mesh);
      if (c.tipo === "texto") textos.push({ mesh: mesh, w: gW, h: gH, t: String(c.texto) });       // la hoja de contacto mide dónde cae cada texto
      if (sombra) {
        var sm = new T.Mesh(new T.PlaneGeometry(sombra.cv.width / px, sombra.cv.height / px), new T.MeshBasicMaterial({ map: texturaDe(sombra.cv), transparent: true, opacity: est.sombra.opacidad, depthWrite: false, toneMapped: false }));
        sm.position.set(est.sombra.dx * (1 + c.z), est.sombra.dy * (1 + c.z), -0.012 * D); grupo.add(sm);
      }
      grupos.push({ g: grupo, fase: (cs % 628) / 100, amp: c.balanceo === undefined ? (gW > HV * 1.6 ? 0.25 : 1) : Number(c.balanceo), x: c.x, y: c.y, flota: c.flota || 0 });
      scene.add(grupo);
    });
    // modelo 3D (el mismo camino de los personajes: GLB de media/models) en toon + contorno
    if (toma.modelo3d) {
      var m = toma.modelo3d, gl = ctx.gltf[m.id]; if (!gl) throw new Error("El modelo 3D «" + m.id + "» no está cargado (revisa `modelos`).");
      var mod = TH.SkeletonUtils.clone(gl.scene), box = new T.Box3().setFromObject(mod), sz = box.getSize(new T.Vector3()), ce = box.getCenter(new T.Vector3());
      var sc = (m.alto || 5) / Math.max(sz.y, 1e-4); mod.scale.setScalar(sc); mod.position.set(-ce.x * sc, -box.min.y * sc, -ce.z * sc);
      var piv = new T.Group(); piv.add(mod); var p = m.pos || [0, -2.5, 0.05]; piv.position.set(p[0], p[1], p[2] * D); piv.rotation.y = (m.giro === undefined ? 25 : m.giro) * RAD;
      if (anime) aToon(mod, est.tonos, est.contorno.grosor, est.contorno.color);
      scene.add(piv);
      var mixer = new T.AnimationMixer(mod), clip = gl.animations.filter(function (a) { return a.name === (m.clip || "idle"); })[0] || gl.animations[0], act = clip ? mixer.clipAction(clip) : null;
      if (act) act.play();
      modelos.push({ mixer: mixer, vel: m.velocidad || 1, piv: piv, base: p.slice() });
    }
    var luz = new T.DirectionalLight(0xffffff, anime ? 2.4 : 1.2); luz.position.set(-4, 6, 8); scene.add(luz); scene.add(new T.AmbientLight(0xffffff, anime ? 1.1 : 0.9));
    var obj = (toma.camara || {}).objetivo || [0, 0, 0];
    var rig = CAM.crear(Object.assign({}, toma.camara, { duracion: toma.dur, semilla: seed, base: { pos: [obj[0], obj[1], obj[2] + D], target: obj.slice(), fov: fov } }));
    return { toma: toma, est: est, anime: anime, papel: papel, scene: scene, camera: camera, rig: rig, D: D, grupos: grupos, modelos: modelos, textos: textos };
  }

  // ------------------------------------------------------------------ renderer compartido
  /**
   * Abre WebGL en `canvas` (acelerado; si no hay, por software) y deja listo todo lo que comparten las escenas del mismo tamaño: textura con
   * profundidad (MSAA), el pase de post y el contorno. Una página usa UN renderer: las escenas se dibujan una tras otra en el mismo lienzo.
   */
  function iniciarGL(canvas, W, H, o) {
    o = o || {};
    var soft = false, r = null, why = "";
    var attrs = { canvas: canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance", failIfMajorPerformanceCaveat: true };
    if (o.software) attrs.failIfMajorPerformanceCaveat = false;
    try { r = new T.WebGLRenderer(attrs); } catch (e) { why = String(e && e.message || e); }
    if (!r) { attrs.failIfMajorPerformanceCaveat = false; try { r = new T.WebGLRenderer(attrs); soft = true; } catch (e2) { throw new Error("Este navegador no pudo iniciar WebGL (" + why + " / " + (e2 && e2.message || e2) + "). Prueba con otro navegador o activa la aceleración por hardware."); } }
    var gl = r.getContext(), dbg = gl.getExtension("WEBGL_debug_renderer_info"), gpu = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    if (/swiftshader|llvmpipe|software|microsoft basic/i.test(gpu)) soft = true;
    r.setPixelRatio(1); r.setSize(W, H, false); r.autoClear = true; r.toneMapping = T.NoToneMapping;
    var half = r.extensions.has("EXT_color_buffer_float") || r.extensions.has("EXT_color_buffer_half_float");
    var samples = soft ? 0 : Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);
    var rt = new T.WebGLRenderTarget(W, H, { type: half ? T.HalfFloatType : T.UnsignedByteType, samples: samples, depthTexture: new T.DepthTexture(W, H), minFilter: T.LinearFilter, magFilter: T.LinearFilter, colorSpace: T.LinearSRGBColorSpace });
    var post = new T.ShaderMaterial({
      vertexShader: POST_VERT, fragmentShader: POST_FRAG, defines: { TAPS: soft ? 12 : 28 }, depthTest: false, depthWrite: false,
      uniforms: {
        tColor: { value: rt.texture }, tDepth: { value: rt.depthTexture }, uRes: { value: new T.Vector2(W, H) }, uNear: { value: 0.1 }, uFar: { value: 100 }, uFocus: { value: 10 }, uCoc: { value: 0 },
        uTime: { value: 0 }, uSeed: { value: 0 }, uGrano: { value: 0 }, uVig: { value: 0 }, uZoom: { value: 1 },
        uSpeed: { value: 0 }, uSpeedMode: { value: 0 }, uSpeedAng: { value: 0 }, uSpeedDens: { value: 0.55 }, uSpeedInk: { value: 1 }, uSpeedC: { value: new T.Vector2(0.5, 0.5) },
        uImpact: { value: 0 }, uImpactK: { value: 0 },
      },
    });
    var quad = new T.Mesh(new T.PlaneGeometry(2, 2), post), qscene = new T.Scene(), qcam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); qscene.add(quad); quad.frustumCulled = false;
    var outline = new TH.OutlineEffect(r, { defaultThickness: 0.004, defaultColor: [0, 0, 0], defaultAlpha: 1, defaultKeepAlive: true });
    return { canvas: canvas, W: W, H: H, r: r, gl: gl, rt: rt, post: post, qscene: qscene, qcam: qcam, outline: outline, soft: soft, info: { gpu: gpu, software: soft, samples: samples, halfFloat: half } };
  }

  // ------------------------------------------------------------------ escena (síncrona: los recursos ya vienen cargados)
  /**
   * Arma las tomas de `spec` sobre el renderer compartido G y devuelve { frame(t, i), info, duration }.
   * o: { fps, gltf: {id → GLTF ya leído}, imagenes: {clave → Image} }. Síncrona: úsala dentro de un formato del guion.
   */
  function construir(G, spec, o) {
    var W = G.W, H = G.H, fps = o.fps || 30, r = G.r, gl = G.gl, rt = G.rt, post = G.post, errs = EST.validarEscena(spec, CAM);
    if (errs.length) throw new Error("Escena 3D no válida: " + errs.join(" "));
    var ctx = { W: W, H: H, seed: CAM.semillaDe(spec.semilla === undefined ? 7 : spec.semilla), imagenes: o.imagenes || {}, gltf: o.gltf || {}, software: G.soft };
    var tomas = [], t0 = 0;
    spec.tomas.forEach(function (tm, n) { var b = construirToma(tm, n, ctx); b.t0 = t0; t0 += Number(tm.dur); tomas.push(b); });
    var total = t0, ultimosTextos = [];
    /** Dónde cae cada texto en pantalla (rectángulos normalizados 0..1) en el último cuadro: sirve para medir texto cortado o fuera de la zona segura. */
    function medirTextos(B) {
      var out = [], v = new T.Vector3();
      B.textos.forEach(function (q) {
        var x0 = 9, y0 = 9, x1 = -9, y1 = -9, ok = true;
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (c) {
          v.set(c[0] * q.w / 2, c[1] * q.h / 2, 0).applyMatrix4(q.mesh.matrixWorld).project(B.camera);
          if (!(v.z > -1 && v.z < 1)) ok = false;
          x0 = Math.min(x0, (v.x + 1) / 2); x1 = Math.max(x1, (v.x + 1) / 2); y0 = Math.min(y0, (1 - v.y) / 2); y1 = Math.max(y1, (1 - v.y) / 2);
        });
        if (ok) out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, t: q.t });
      });
      return out;
    }

    function tiempoAnim(t, v) {   // hit-stop: la animación se congela mientras dura el impact frame; «a doses» en anime
      var frozen = 0; (v.impactos || []).forEach(function (im) { if (t >= im.at) frozen += Math.min(t - im.at, im.cuadros / fps); });
      var ta = t - frozen; return v.dosesFps ? Math.floor(ta * v.dosesFps + 1e-6) / v.dosesFps : ta;
    }
    function esperarGpu() { gl.finish(); var px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }

    function frame(t, i) {
      var idx = 0; for (var q = tomas.length - 1; q >= 0; q--) if (t >= tomas[q].t0 - 1e-9) { idx = q; break; }
      var B = tomas[idx], tl = clamp(t - B.t0, 0, Number(B.toma.dur)), pose = B.rig.en(tl), v = B.est;
      B.camera.position.set(pose.pos[0], pose.pos[1], pose.pos[2]); B.camera.up.set(0, 1, 0); B.camera.fov = pose.fov; B.camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
      if (pose.roll) B.camera.rotateZ(pose.roll);
      B.camera.updateProjectionMatrix(); B.camera.updateMatrixWorld(true);
      // balanceo / stop-motion del papel; animación de los modelos (con hit-stop) en los otros estilos
      if (B.papel) {
        var tq = v.stopMotionFps ? Math.floor(tl * v.stopMotionFps + 1e-6) / v.stopMotionFps : tl;
        B.grupos.forEach(function (g) { g.g.rotation.z = Math.sin(tq * Math.PI * 2 * v.balanceo.hz + g.fase) * v.balanceo.grados * RAD * g.amp; g.g.position.y = g.y * g.g.scale.x + (g.flota ? Math.sin(tq * 1.7 + g.fase) * g.flota : 0); });
      }
      var ta = tiempoAnim(tl, { impactos: v.impactos, dosesFps: v.dosesFps });
      B.modelos.forEach(function (mm) { mm.mixer.setTime(Math.max(0, ta * mm.vel)); });
      // 1) escena → textura con profundidad
      r.setRenderTarget(rt);
      if (B.anime) G.outline.render(B.scene, B.camera); else r.render(B.scene, B.camera);
      r.setRenderTarget(null);
      // 2) post-proceso → lienzo
      var U = post.uniforms, imp = EST.faseImpacto(tl, fps, v.impactos), vel = v.velocidad, ve = vel ? EST.envolventeVelocidad(tl, vel) : 0;
      U.uNear.value = B.camera.near; U.uFar.value = B.camera.far; U.uFocus.value = pose.foco; U.uCoc.value = pose.apertura > 0 ? pose.apertura * 26 * (H / 1080) : 0;
      U.uTime.value = tl; U.uSeed.value = (B.t0 + 1) * 0.37 + idx; U.uGrano.value = v.grano; U.uVig.value = v.vineta;
      U.uSpeed.value = ve; if (vel) { U.uSpeedMode.value = vel.modo === "lineal" ? 1 : 0; U.uSpeedAng.value = vel.angulo; U.uSpeedDens.value = vel.densidad; U.uSpeedInk.value = vel.tinta === "negro" ? 0 : 1; U.uSpeedC.value.set(vel.centro[0], vel.centro[1]); }
      U.uImpact.value = imp.activa ? imp.k + 1 : 0; U.uImpactK.value = imp.activa ? imp.k : 0;
      U.uZoom.value = imp.activa ? 1 + 0.045 * (imp.n - imp.k) : 1;
      r.render(G.qscene, G.qcam);
      esperarGpu();
      ultimosTextos = medirTextos(B);
    }
    return { frame: frame, textos: function () { return ultimosTextos; }, info: G.info, duration: total, tomas: tomas.length };
  }

  /** Lee un GLB en base64 (el mismo camino de los personajes 3D). */
  function leerGLB(b64) {
    var bin = atob(b64), u8 = new Uint8Array(bin.length); for (var k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
    return new Promise(function (res, rej) { new TH.GLTFLoader().parse(u8.buffer, "", res, rej); });
  }
  /** Versión asíncrona para la escena de fábrica «capa3d»: abre WebGL en `canvas`, carga los recursos de `spec` (modelos, imágenes) y arma las tomas. */
  async function crear(canvas, spec, o) {
    var G = iniciarGL(canvas, o.width, o.height, o), gltf = {}, imagenes = {}, ids = Object.keys(spec.modelos || {}), imgs = Object.keys(spec.imagenes || {});
    for (var i = 0; i < ids.length; i++) gltf[ids[i]] = await leerGLB(spec.modelos[ids[i]]);
    for (var j = 0; j < imgs.length; j++) imagenes[imgs[j]] = await cargarImagen(spec.imagenes[imgs[j]]);
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    return construir(G, spec, { fps: o.fps, gltf: gltf, imagenes: imagenes });
  }

  root.PraderaEscena3D = { crear: crear, iniciarGL: iniciarGL, construir: construir, leerGLB: leerGLB, HV: HV };
})(typeof window !== "undefined" ? window : globalThis);
