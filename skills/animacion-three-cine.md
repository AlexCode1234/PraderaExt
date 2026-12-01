---
name: Three.js con oficio de cine (kit PK.q3d)
description: Plano 3D con calidad de cine dentro de la caja — luz clave, relleno y contra con proporción medida, una sola sombra proyectada, niebla del color del fondo, material PBR o toon según el caso, travelling corto con lente, profundidad de campo simulada (la caja no tiene postproceso de desenfoque) y los topes de rendimiento por cuadro
triggers: three, three.js, producto 3d, objeto 3d, plano cinematográfico, iluminación 3d, tres puntos, pbr, travelling, dolly, profundidad de campo, arquitectura 3d, maqueta 3d
---
Solo con `"estilo": "3d"`. Cuerpo de `dibujar(THREE, escena, camara, t, w, h, paleta, azar)`; escena y cámara son NUEVAS cada cuadro (todo se arma en función de `t`). No tocas el renderer: sombras, curva de cine y acabado se piden con el kit. Personajes y clips: skill de Quaternius.

## 1. Luz: tres puntos con proporción (decide ANTES de modelar)
| Intención | clave `sol` | relleno `ambiente` | contra | Se ve |
|---|---|---|---|---|
| explicar, producto limpio (2:1) | 2,2 | 1,1 | 1,5 | sombras suaves, todo legible |
| drama, revelación (4:1) | 2,8 | 0,7 | 2,6 | volumen marcado |
| tensión, silueta (8:1) | 3,2 | 0,4 | 3,0 | medio sujeto en sombra |
- Clave: a 30-60° del eje de cámara y 35-50° de altura (`dir: [3.5, 5, 3]`). Desde la cámara aplana; cenital pura ahueca los ojos.
- Contra: detrás del sujeto, opuesta a la cámara, 1 a 1,2 veces la clave, con color de acento: despega la silueta del fondo.
- Temperatura: clave cálida `#ffd9b0` con contra fría `#9db8ff` (día interior) o al revés (noche). Una sola dominante por escena; no mezcles tres colores de luz.
- Luz práctica (pantalla, lámpara): `PointLight(color, 20-40, 6)` a 1-2 m del sujeto; su intensidad cae con el cuadrado de la distancia. Sin sombra propia: una luz puntual con sombra dibuja la escena 6 veces.
- UNA sola luz proyecta sombra (la clave de `PK.q3d.luces`, mapa de 1024 px sobre `area` metros). Ajusta `area` al sujeto (4-7): con 15 la sombra sale borrosa y escalonada.

## 2. Material
- Toon (`PK.q3d.malla`): personajes, iconos, diagramas. Admite contorno de tinta.
- PBR (`MeshStandardMaterial`): producto u objeto «real». Plástico `roughness` 0,4-0,6 y `metalness` 0; pintura satinada 0,3; goma 0,9. Sin mapa de entorno un metal puro (`metalness` 1) sale negro: no pases de 0,3. Con PBR usa `contorno: 0` y `exposicion` 1-1,1.
- Emisivo (`brillo` 1-2) solo en lo que de verdad emite; con fondo oscuro alimenta el resplandor.
- Máximo 3 colores de material por plano: fondo o tenue, acento y un neutro.

## 3. Profundidad sin desenfoque (la caja no desenfoca)
- Niebla lineal del MISMO color que el fondo: empieza 1-2 m detrás del sujeto y termina antes del horizonte (`Fog(fondo, 7, 22)`).
- Tres términos: algo grande y oscuro cerca de cámara que tape 8-15 % de un borde, el sujeto, y un fondo repetido que se achica y pierde contraste (mezcla su color 40-70 % hacia el fondo).
- Lente tele (`fov` 25-32) y sujeto a 3-4,5 m: comprime y aísla, que es lo que el ojo lee como «foco».

## 4. Cámara
- Lentes: `fov` 25-32 retrato o detalle · 38-45 normal · 55-65 espacio. No cambies `fov` dentro del plano salvo un único efecto vértigo.
- Travelling: UN movimiento por plano, 0,5-1,5 m en 2-3 s con curva de entrada y salida, y luego quieta ≥ 1 s. Avance para revelar, lateral con algo en primer término para dar paralaje, órbita ≤ 15°/s. Nunca avance, órbita y `fov` a la vez.
- La cámara no cuenta como movimiento para el juez: el sujeto debe cambiar de estado (gira, se abre, se arma, crece) todo el plano.
- Sujeto ≥ 40 % del alto útil; mira al centro de masa (`mira` 0,7-1,2 m). Corte de plano: cambia ≥ 30° o un paso de escala (general a detalle).

## 5. Ejemplo: producto con 4:1, práctica, fondo en niebla y travelling
```js
PK.cuadro(null, t, w, h, paleta);
escena.background = new THREE.Color(paleta.fondo);
escena.fog = new THREE.Fog(paleta.fondo, 7, 22);
var foco = [0, 0.6, 0];
var clave = PK.q3d.luces(THREE, escena, paleta, { dir: [3.5, 5, 3], sol: 2.8, ambiente: 0.7, centro: foco, area: 5 }); // 4:1, única sombra
clave.color.set("#ffd9b0");
var contra = new THREE.DirectionalLight("#9db8ff", 2.6); contra.position.set(-3, 3.5, -5); escena.add(contra);
var practica = new THREE.PointLight(paleta.acento, 30, 6); practica.position.set(-1.6, 1.2, 0.8); escena.add(practica);
PK.q3d.suelo(THREE, escena, PK.tono(paleta.fondo, 0.12), 30);
var sube = PK.mover(0.2, 0, 0.6, PK.RESORTE.pesado), gira = t * 0.5;                                  // el sujeto cambia todo el plano
var cuerpo = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 1.2, 32), new THREE.MeshStandardMaterial({ color: paleta.acento, roughness: 0.45, metalness: 0.1 }));
cuerpo.position.set(0, sube + 0.6, 0); cuerpo.rotation.y = gira; cuerpo.castShadow = true; escena.add(cuerpo);
PK.q3d.malla(THREE, escena, new THREE.TorusGeometry(0.64, 0.05, 12, 48), paleta.texto, { pos: [0, sube + 0.95, 0], rot: [Math.PI / 2, 0, gira], brillo: 1.4, sombra: false });
for (var i = 0; i < 6; i++)                                                                           // fondo que se pierde en la niebla
  PK.q3d.malla(THREE, escena, new THREE.BoxGeometry(0.7, 2.4 + (i % 3) * 0.6, 0.7), PK.mezclaColor(paleta.tenue || paleta.texto, paleta.fondo, 0.4 + i * 0.06), { pos: [-5 + i * 2, 1.2, -5 - i * 1.6], sombra: false });
PK.q3d.malla(THREE, escena, new THREE.BoxGeometry(1.2, 3, 0.3), PK.tono(paleta.fondo, -0.4), { pos: [-1.9, 1.5, 3.4], sombra: false }); // primer término oscuro
PK.q3d.acabado(escena, { contorno: 0, resplandor: 0.35, vineta: 0.35, exposicion: 1.05 });
var u = PK.EZ.io(PK.seg(t, 0.4, 3.2));                                                                // travelling lateral con avance corto, luego quieta
PK.q3d.camara(camara, { pos: [PK.lerp(-1.1, 0.9, u), 1.1 + 0.2 * u, PK.lerp(5.2, 4.0, u)], mira: [0, 0.8, 0], fov: 30 });
```

## 6. Rendimiento (tope: 50 ms por cuadro, medido)
- La escena se rearma en cada cuadro: ≤ 40 mallas simples y ≤ 2 personajes; esferas de 24 × 16 segmentos, cilindros de 32, toros de 12 × 48. Nada de bucles de cientos de mallas: para una multitud usa un `InstancedMesh`.
- Una luz con sombra, ≤ 2 puntuales, sin texturas externas (no hay red). El resplandor cuesta: úsalo si hay algo emisivo y fondo oscuro.
- Si un cuadro pasa de 50 ms, primero baja mallas y segmentos, después apaga el resplandor, al final las sombras (`sombras: false` más `PK.q3d.sombra` de contacto).

## 7. No
Luz plana sin contra · sombras de dos luces · niebla de otro color que el fondo · metal sin entorno · cámara que orbita sin parar · sujeto chico en el centro con medio cuadro vacío · seis colores de material · mover la cámara en vez del sujeto.
