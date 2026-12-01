---
name: Personajes 3D Quaternius y KayKit (kit PK)
description: Escena 3D en la caja con personajes CC0 (Quaternius y KayKit) animados por clips en toon, y el oficio 3D por código que sí corre en la caja — luz principal, relleno y contraluz, sombras proyectadas, acabado (contorno de tinta, resplandor, viñeta), niebla de profundidad, caminata que frena sin patinar, cámara con lente y recorrido corto, cortes de plano, giro con inercia y fundido de clips sin patinar
triggers: 3d, quaternius, kaykit, personaje 3d, caminar 3d, clip, animacion 3d, camara 3d, toon, ik 3d, luz 3d, niebla, contraluz, sombras, contorno, resplandor, bloom
---
Solo con `"estilo": "3d"`. Cuerpo de `dibujar(THREE, escena, camara, t, w, h, paleta, azar)`; escena y cámara (40°, en [0, 0, 10]) son NUEVAS cada cuadro. Primera línea `PK.cuadro(null, t, w, h, paleta);`. No tocas el renderer: sombras y acabado se piden con el kit.

## Modelos (id LITERAL en el código: el motor lee solo esos archivos)
- Quaternius (~1,8 m): `"quaternius/hombre"`, `"quaternius/mujer"` (tíñelos con `tinte`). Clips: `Idle_Loop`, `Walk_Loop`, `Jog_Fwd_Loop`, `Idle_Talking_Loop`, `Interact`, `PickUp_Table`, `Push_Loop`, `Dance_Loop`, `Jump_Start/Loop/Land`, `Sitting_Idle_Loop`, `Punch_Jab`, `Yes`, `Idle_No_Loop`, `Walk_Carry_Loop`, `OverhandThrow` (todos: `PK.q3d.clips(id)`).
- KayKit (chibi): `"kaykit/caballero"`, `"kaykit/maga"`, `"kaykit/picara"`; clips `Idle_A`, `Walking_A`, `Running_A`, `Interact`, `PickUp`, `Throw`, `Use_Item`, `Hit_A`.

## Escena base: tres luces con sombra, niebla, caminata que frena, acabado y corte
```js
PK.cuadro(null, t, w, h, paleta);
escena.background = new THREE.Color(paleta.fondo);
escena.fog = new THREE.Fog(paleta.fondo, 9, 28);                                   // profundidad
var c = PK.q3d.camino([[-3, 2.5], [0, 0], [2, -1.5]], t, -0.5, 4.3, { frenado: 0.2 }); // t0 < 0: entra ya caminando; dobla en curva y llega frenando
PK.q3d.luces(THREE, escena, paleta, { dir: [4, 6, 3], sol: 2.4, ambiente: 1.1, centro: c.pos }); // principal (proyecta sombras alrededor de centro) + relleno
var rim = new THREE.DirectionalLight(paleta.acento, 2.5); rim.position.set(-3, 4, -6); escena.add(rim);
PK.q3d.suelo(THREE, escena, paleta.tenue, 40);
PK.q3d.personaje(THREE, escena, "quaternius/hombre", { clip: "Walk_Loop", t: c.paso, pos: c.pos, rotY: c.rotY, mezcla: [{ clip: "Idle_Loop", t: t, peso: c.quieto }] }); // c.paso: pies sin patinar; c.quieto: funde a Idle al frenar
PK.q3d.malla(THREE, escena, new THREE.BoxGeometry(0.9, 0.9, 0.9), paleta.acento, { pos: [1.2, 0.45, 0.6], rot: [0, t, 0] });
PK.q3d.malla(THREE, escena, new THREE.SphereGeometry(0.28, 24, 16), paleta.acento2, { pos: [-1.2, 1.8, -0.5], brillo: 1.6, sombra: false });
PK.q3d.acabado(escena, { contorno: 1, resplandor: 0.5, vineta: 0.3 });           // tinta, halo de lo claro y viñeta
var plano = t < 2.5 ? 0 : 1;                                                       // corte seco, ≥ 30° de cambio
PK.q3d.seguir(camara, c.pos, plano ? { dist: 3.2, alto: 1.3, angulo: 0.4, altoMira: 1.2, fov: 30 } : { dist: 6, alto: 2, angulo: 1.3, altoMira: 0.9, fov: 45 });
```
- `personaje`: `clip`, `t` (s del clip), `unaVez`, `mezcla: [{ clip, t, peso }]` (pesos normalizados), `escala`, `clave` (dos copias), `toon` (`false` = materiales originales), `tinte: { "MI_Superhero_Male": "#4c6fb5" }`.
- `camino(puntos, t, t0, t1, { arranque, frenado, giro })` devuelve `pos`, `rotY`, `vel`, `paso` y `quieto`. Para trotar: `t: c.paso * 1.4 / 3`. Un clip `unaVez` parte 4-6 cuadros antes del contacto para que el golpe caiga a tiempo.
- IK: `PK.q3d.alcanzar(THREE, obj, ["hand_r", "lowerarm_r", "upperarm_r"], [x, y, z])` (KayKit: `hand.r`…); en la mano: `PK.q3d.sostener(THREE, obj, "hand_r", malla)`; hueso: `PK.q3d.hueso(THREE, obj, "Head")`.

## Luz y material
- Principal a 30-60° del eje de cámara, desde arriba; contraluz detrás del sujeto, opuesto a la cámara; relleno = la hemisférica. La principal desde la cámara aplana.
- Sombras proyectadas: las dan `luces` (área de 7 m alrededor de `centro`; `area` la cambia, `sombras: false` las apaga), los personajes y `PK.q3d.malla`; las recibe `suelo` (y una malla con `recibe: true`). En mallas propias: `m.castShadow = true`. `PK.q3d.sombra` (disco de contacto) sirve de refuerzo bajo algo que flota.
- Objetos: `PK.q3d.malla(THREE, escena, geometria, color, { pos, rot, escala, brillo, recibe })`; pantallas y luces con `brillo` 1-2.
- `PK.q3d.acabado(escena, { contorno: 0-2, tinta: "#hex", resplandor: 0-1, vineta: 0-0.6, exposicion })`: contorno en personajes y mallas; resplandor solo con fondo oscuro (con fondo claro lava la imagen); `exposicion` (0,8-1,4) da curva de cine y cambia un poco la paleta.

## Movimiento por código
- Giro con inercia: `obj.rotation.y = PK.mover(1, 0, Math.PI / 2, PK.RESORTE.pesado)`. Aparece: `var k = PK.mover(t0, 0.001, 1, PK.RESORTE.jugueton); obj.scale.set(k, k * (2 - k), k)`.
- Lo mecánico gira lineal; lo que cae, en parábola, y aplasta al tocar suelo. El sujeto ocupa ≥ 40 % del alto útil (`dist` 3-4,5 en plano medio).

## Cámara
- Lente: `fov` 25-32 aísla (detalle, emoción), 38-45 normal, 55-65 espacio y escala.
- Recorrido corto con motivo: 0,5-1,5 m u órbita ≤ 15°/s, en 2-3 s con `PK.EZ.io(PK.seg(t, a, b))`, luego quieta ≥ 1 s; nunca órbita, avance y `fov` a la vez. Mira al pecho o la cabeza (`altoMira` 1-1,4).
- Fija: `PK.q3d.camara(camara, { pos, mira, fov })`; con dos personajes, mira entre ambos.
- 50 ms por cuadro: dos personajes y ~30 mallas simples. Si falta un modelo o clip, `PK.avisos()` lo dice.
