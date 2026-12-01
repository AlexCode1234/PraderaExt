/* Visuales 3D del motor editorial (Three, vendor/pradera-three.js ya cargado): el objeto del concepto con luz clave / relleno / contra,
 * sombra suave en el piso y cámara lenta. Se renderiza en un canvas WebGL aparte y se copia al canvas 2D del cuadro. Todo es función de t. */
(function (root) {
"use strict";
var V3 = {}, rigs = {}, TH = root.PraderaThree && root.PraderaThree.THREE;
function hexc(h) { return new TH.Color(h); }
function rig(key, w, h, C) {
  if (rigs[key]) return rigs[key];
  var cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  var r = new TH.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.setSize(w, h, false); r.setClearColor(0x000000, 0); r.shadowMap.enabled = true; r.shadowMap.type = TH.PCFSoftShadowMap; r.toneMapping = TH.ACESFilmicToneMapping; r.toneMappingExposure = 1.15;
  var sc = new TH.Scene(), cam = new TH.PerspectiveCamera(32, w / h, .1, 100);
  // luz clave (cálida, con sombra), relleno (fría, suave) y contra (color de acento, por detrás)
  var key1 = new TH.DirectionalLight(0xfff1de, 3.1); key1.position.set(5, 9, 6); key1.castShadow = true; key1.shadow.mapSize.set(1024, 1024); key1.shadow.radius = 6; key1.shadow.bias = -.0004;
  var s = key1.shadow.camera; s.left = -8; s.right = 8; s.top = 8; s.bottom = -8; s.near = 1; s.far = 30; sc.add(key1);
  var fill = new TH.DirectionalLight(0x9fc4ff, .9); fill.position.set(-7, 4, 3); sc.add(fill);
  var rim = new TH.DirectionalLight(hexc(C.acento), 2.6); rim.position.set(-2, 5, -8); sc.add(rim);
  sc.add(new TH.AmbientLight(0xffffff, .28));
  var piso = new TH.Mesh(new TH.PlaneGeometry(40, 40), new TH.ShadowMaterial({ opacity: .42 })); piso.rotation.x = -Math.PI / 2; piso.receiveShadow = true; sc.add(piso);
  return (rigs[key] = { cv: cv, r: r, sc: sc, cam: cam, w: w, h: h, key: key1, rim: rim, fill: fill });
}
function pintar(c, R, ancho) { // copia el render al canvas 2D, centrado en el área útil
  var u = c.uso, k = Math.min(u.w / R.w, u.h / R.h) * (ancho || 1), w = R.w * k, h = R.h * k; c.g.drawImage(R.cv, u.x + (u.w - w) / 2, u.y + (u.h - h) / 2, w, h);
}
function orbita(R, t, rad, alt, base, vel, mirar) { var a = base + t * vel; R.cam.position.set(Math.sin(a) * rad, alt, Math.cos(a) * rad); R.cam.lookAt(mirar[0], mirar[1], mirar[2]); }
function material(col, o) { o = o || {}; return new TH.MeshStandardMaterial({ color: hexc(col), metalness: o.m == null ? .35 : o.m, roughness: o.r == null ? .45 : o.r, emissive: hexc(o.em || "#000000"), emissiveIntensity: o.ei || 0 }); }
function caja(sc, w, h, d, mat, x, y, z) { var m = new TH.Mesh(new TH.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; sc.add(m); return m; }

/* chip: GPU con disipador; el calor sube con la palabra del golpe y se lee como % del límite térmico */
V3["chip3d"] = {
  dibujar: function (c) {
    var C = c.C, E = c.E, p = c.p, R = rig("chip", 900, 860, C), sc = R.sc;
    if (!R.listo) {
      R.listo = true; R.fins = []; R.hbm = [];
      R.placa = caja(sc, 6.2, .22, 6.2, material("#0f1a22", { m: .6, r: .5 }), 0, .11, 0);
      R.die = caja(sc, 2.5, .3, 2.5, material("#3b4a57", { m: .85, r: .3 }), 0, .37, 0);
      R.tapa = caja(sc, 3.0, .22, 3.0, material("#8a97a3", { m: .95, r: .22 }), 0, .63, 0);
      for (var i = 0; i < 14; i++) R.fins.push(caja(sc, 2.7, 1.0, .07, material("#aeb9c4", { m: .9, r: .28 }), 0, 1.24, -1.3 + i * .2));
      [[-2.1, -2.1], [2.1, -2.1], [-2.1, 2.1], [2.1, 2.1]].forEach(function (q) { R.hbm.push(caja(sc, 1.0, .3, 1.0, material("#243543", { m: .7, r: .35 }), q[0], .37, q[1])); });
      for (var k = 0; k < 18; k++) caja(sc, .12, .05, .34, material("#c9a45a", { m: 1, r: .3 }), -2.7 + k * .31, .26, 2.95);
      R.nucleo = caja(sc, 1.4, .06, 1.4, material("#ffffff", { em: "#ffffff", ei: 1, m: 0, r: 1 }), 0, .53, 0);
    }
    var de = p.calor && p.calor.length ? p.calor[0] : .3, a = p.calor && p.calor.length > 1 ? p.calor[1] : de, tb = E.beat(c, 0), x = E.ease((c.t - (tb - .05)) / .7), calor = E.mix(de, a, x);
    var fr = c.t < tb - .1 ? calor : calor + .03 * Math.sin(c.t * 6), col = new TH.Color(C.acento2).lerp(new TH.Color(C.alerta), Math.max(0, Math.min(1.2, fr)));
    R.nucleo.material.color.copy(col); R.nucleo.material.emissive.copy(col); R.nucleo.material.emissiveIntensity = .5 + 2.4 * fr;
    R.fins.forEach(function (f, i) { f.material.emissive.copy(col); f.material.emissiveIntensity = Math.max(0, fr - .55) * 1.3 * (.6 + .4 * Math.sin(c.t * 5 + i)); });
    R.rim.color.copy(col);
    var ap = E.ease((c.t - c.sc.start) / .8), vz = 1.0 + .22 * x; // la cámara se acerca despacio al chip cuando sube el calor
    orbita(R, c.t, 17.5 / vz, 9.2 - 2 * x, -.5 + ap * .2, .11, [0, .5, 0]); R.r.render(sc, R.cam);
    c.g.save(); c.g.globalAlpha = E.sat(ap * 1.6); pintar(c, R, 1.05); c.g.restore();
    var u = c.uso, pn = E.pop(c.t, tb, .3), lect = p.lectura || ""; if (pn > 0 && lect) { c.g.save(); c.g.translate(u.x + u.w / 2, u.y + u.h - 58); var k2 = E.mix(.7, 1, E.sat(pn)) * E.punch(c.t, tb, .1); c.g.scale(k2, k2); c.g.globalAlpha = E.sat(pn * 1.4); E.rect(-260, -52, 520, 104, E.rgba(C.bg, .88), x > .5 ? C.alerta : C.acento, 24, 4); E.text(lect, 0, 16, 56, x > .5 ? C.alerta : C.acento, { heavy: true, fam: "titulo", align: "center", width: 480 }); c.g.restore(); }
    if (p.etiqueta) E.text(p.etiqueta, u.x + 16, u.y + 28, 24, C.muted, { mono: true, heavy: true, width: 600 });
  }
};

/* bloques: objetos inmutables que se guardan a la vez, en cualquier orden; solo el puntero (referencia) necesita acuerdo */
V3["bloques3d"] = {
  dibujar: function (c) {
    var C = c.C, E = c.E, p = c.p, R = rig("bloques", 900, 860, C), sc = R.sc, N = Math.max(4, Math.min(12, p.bloques || 9)), cols = 3;
    if (!R.listo) {
      R.listo = true; R.bl = []; var tonos = ["#33485a", "#3e566b", "#2c4052", "#46627a"];
      for (var i = 0; i < 12; i++) { var m = caja(sc, 1.5, .62, 1.5, material(tonos[i % 4], { m: .5, r: .38 }), 0, 0, 0); m.userData.i = i; R.bl.push(m); }
      var mp = material(C.acento, { em: C.acento, ei: 1.3, m: .1, r: .3 }); R.pun = caja(sc, .34, 3.2, .34, mp, 0, 2, 0); R.cab = new TH.Mesh(new TH.ConeGeometry(.5, .9, 4), mp); R.cab.castShadow = true; sc.add(R.cab);
    }
    var t0 = E.beat(c, 0), t1 = E.beat(c, 1);
    R.bl.forEach(function (m, i) {
      m.visible = i < N; if (i >= N) return; var col = i % cols, row = Math.floor(i / cols) % 3, lay = Math.floor(i / 9), orden = (i * 7) % N, ti = t0 - .1 + orden * .1, k = E.ease((c.t - ti) / .45), caida = (1 - k) * 7;
      m.position.set((col - 1) * 1.75, .31 + lay * .65 + caida, (row - 1) * 1.75); m.rotation.y = (1 - k) * (i % 2 ? .6 : -.6); m.visible = c.t > ti - .05;
      var hot = c.t > ti && c.t < ti + .5 ? 1 - (c.t - ti) / .5 : 0; m.material.emissive.set(C.acento); m.material.emissiveIntensity = .5 * hot;
    });
    var kp = E.back((c.t - (t1 - .05)) / .5), vis = c.t > t1 - .06, top = (N > 9 ? 1.3 : .62) + 3.2; R.pun.visible = R.cab.visible = vis; R.pun.scale.y = Math.max(.01, kp); R.pun.position.set(0, .62 + 1.6 * kp + (N > 9 ? .65 : 0), 0); R.cab.position.set(0, .62 + 3.2 * kp + .45 + (N > 9 ? .65 : 0) + .15 * Math.sin(c.t * 3), 0); R.cab.rotation.set(Math.PI, c.t * 1.2, 0);
    orbita(R, c.t, 12.5, 7.6, .6, .12, [0, 1.3, 0]); R.r.render(sc, R.cam); c.g.save(); c.g.globalAlpha = E.sat((c.t - c.sc.start) / .7 * 1.5); pintar(c, R, 1.05); c.g.restore();
    var u = c.uso, g = c.g; E.text(p.etiqueta || "OBJETOS", u.x + 16, u.y + 28, 24, C.muted, { mono: true, heavy: true, width: 600 });
    if (vis) { g.save(); g.globalAlpha = E.sat(E.pop(c.t, t1, .3)); E.rect(u.x + u.w - 360, u.y + u.h - 96, 340, 76, E.rgba(C.bg, .88), C.acento, 18, 3); E.text(p.puntero || "REFERENCIA", u.x + u.w - 190, u.y + u.h - 46, 34, C.acento, { heavy: true, align: "center", width: 300, mono: true }); g.restore(); }
  }
};
V3.disponible = !!TH;
root.V3 = V3;
})(window);
