// Escena de 5 s (3d): un personaje Quaternius camina por un sendero curvo; la cámara lo sigue orbitando y otra persona lo espera hablando. Toon de 3 tonos.
PK.cuadro(null, t, w, h, paleta);
escena.background = new THREE.Color("#bfe6ff");
PK.q3d.luces(THREE, escena, { texto: "#fff6e0", fondo: "#6a8a5a" });
PK.q3d.suelo(THREE, escena, "#8cc86a", 40);
var cam = [[-3.2, 2.6], [-0.4, 0.2], [2.2, -1.6]], pm = [3.3, 0, -2.6];
// sendero: un tramo de tierra por cada segmento del camino
for (var k = 0; k < cam.length - 1; k++) { var a = cam[k], b = cam[k + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) + 1.2, tramo = new THREE.Mesh(new THREE.PlaneGeometry(1.3, L), new THREE.MeshToonMaterial({ color: new THREE.Color("#e8d6a8") })); tramo.rotation.set(-Math.PI / 2, 0, Math.atan2(b[0] - a[0], b[1] - a[1])); tramo.position.set((a[0] + b[0]) / 2, 0.005 + k * 0.001, (a[1] + b[1]) / 2); escena.add(tramo); }
// árboles al fondo (detrás del camino, lejos de la cámara)
var Rg = PK.RNG("bosque");
for (var i = 0; i < 16; i++) {
  var ang = -2.9 + i * 0.17 + Rg.n(0.06), r = Rg.r(7, 11), x = Math.cos(ang) * r, z = Math.sin(ang) * r - 1;
  var tr = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.9, 6), new THREE.MeshToonMaterial({ color: new THREE.Color("#8a5a3a") })); tr.position.set(x, 0.45, z); escena.add(tr);
  var co = new THREE.Mesh(new THREE.ConeGeometry(0.8, 2.2, 7), new THREE.MeshToonMaterial({ color: new THREE.Color(i % 2 ? "#3d7c46" : "#5aa05a") })); co.position.set(x, 1.9, z); co.rotation.y = i; escena.add(co);
}
// el caminante: camino de 3 puntos, el clip de caminar y su rumbo
var c = PK.q3d.camino(cam, t, 0, 5);
var h1 = PK.q3d.personaje(THREE, escena, "quaternius/hombre", { clip: "Walk_Loop", t: t, pos: c.pos, rotY: c.rotY });
PK.q3d.sombra(THREE, escena, c.pos, 0.38);
// la que espera: habla y, cuando él llega cerca, asiente («Yes» de la biblioteca 2)
var cerca = t > 3.6;
PK.q3d.personaje(THREE, escena, "quaternius/mujer", { clip: cerca ? "Yes" : "Idle_Talking_Loop", t: cerca ? t - 3.6 : t, unaVez: cerca, pos: pm, rotY: -2.2 });
PK.q3d.sombra(THREE, escena, pm, 0.36);
// cámara: sigue al caminante, se abre y orbita lento
// cámara: sigue al caminante y, al final, encuadra a los dos (el punto de mira se corre hacia ella)
var u = PK.EZ.io(PK.seg(t, 2.6, 4.6)), mira = [PK.lerp(c.pos[0], (c.pos[0] + pm[0]) / 2, u), 0, PK.lerp(c.pos[2], (c.pos[2] + pm[2]) / 2, u)];
PK.q3d.seguir(camara, mira, { dist: 5.2 + u * 2.2, alto: 1.4 + u * 0.6, angulo: 1.25 - t * 0.12, altoMira: 0.95, fov: 40 });
