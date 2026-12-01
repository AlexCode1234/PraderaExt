import * as THREE from "three";

/** Dos crestas continuas. El macizo más alto queda al este. */
export function cordillera() {
  const grupo = new THREE.Group();
  grupo.name = "Cordillera nevada";
  const puntos = 160;
  for (const [capa, radio] of [47, 39].entries()) {
    const vertices: number[] = [], colores: number[] = [], indices: number[] = [];
    const roca = new THREE.Color(capa === 0 ? "#788da2" : "#6a7786");
    const nieve = new THREE.Color(capa === 0 ? "#f3f7fd" : "#e3eef6");
    const base = new THREE.Color(capa === 0 ? "#727f94" : "#6e788b");
    for (let i = 0; i <= puntos; ++i) {
      const a = (i % puntos) / puntos * Math.PI * 2;
      const alturaEste = Math.pow(0.5 + 0.5 * Math.cos(a), 2);
      const crestas = Math.abs(Math.sin(a * 9 + capa * 0.79)) * 0.55
        + Math.abs(Math.sin(a * 19 - capa)) * 0.28 + Math.abs(Math.sin(a * 31)) * 0.17;
      const altura = (4.6 + 11.2 * alturaEste + 4.9 * crestas) * (capa === 0 ? 1 : 0.68);
      const nieveDesde = altura * (0.58 + 0.20 * Math.sin(a * 12 + capa));
      const r = radio + Math.sin(a * 11 + capa) * 1.6;
      const tonos = [base, roca.clone().multiplyScalar(0.83 + 0.15 * crestas), nieve];
      for (const [j, y] of [-4, nieveDesde, altura].entries()) {
        const distancia = r - (2 - j) * 2.3;
        vertices.push(Math.cos(a) * distancia, y, Math.sin(a) * distancia);
        colores.push(tonos[j].r, tonos[j].g, tonos[j].b);
      }
      if (i > 0) for (let j = 0; j < 2; ++j) {
        const q = (i - 1) * 3 + j;
        indices.push(q, q + 3, q + 1, q + 3, q + 4, q + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(colores, 3));
    g.setIndex(indices);
    grupo.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  }
  return grupo;
}

const positionShader = "varying vec3 paisajePos;\nuniform float paisajeTiempo;\n";
const texturaShader = `
float paisajeGrano(vec3 p) {
  vec3 celda = floor(p);
  return fract(sin(dot(celda, vec3(12.9898, 57.13, 78.233))) * 43758.5453);
}
`;

export class Ambiente {
  private reloj = { value: 0 };
  private cielo = { value: new THREE.Color("#abd4f4") };
  private humo: THREE.Mesh<THREE.IcosahedronGeometry, THREE.MeshBasicMaterial>[] = [];
  private chimenea = new THREE.Vector3();

  material(m: THREE.MeshToonMaterial, nombre: string) {
    const pasto = /^grass/i.test(nombre);
    const corteza = /^bark/i.test(nombre);
    const follaje = /^(leaf|cherry)/i.test(nombre);
    const lago = /^water$/i.test(nombre);
    if (!pasto && !corteza && !follaje && !lago) return;
    m.customProgramCacheKey = () => `paisaje:${pasto}:${corteza}:${follaje}:${lago}`;
    m.onBeforeCompile = shader => {
      shader.uniforms.paisajeTiempo = this.reloj;
      shader.uniforms.paisajeCielo = this.cielo;
      shader.vertexShader = positionShader + shader.vertexShader.replace("#include <begin_vertex>", `
        #include <begin_vertex>
        paisajePos = position;
        ${follaje ? `
          float viento = sin(paisajeTiempo * 1.8 + position.x * .71 + position.z * .39);
          transformed.x += viento * smoothstep(.15, 4., position.y) * .076;
          transformed.z += viento * smoothstep(.15, 4., position.y) * .041;
        ` : ""}
      `);
      shader.fragmentShader = positionShader + "uniform vec3 paisajeCielo;\n" + texturaShader
        + shader.fragmentShader.replace("#include <color_fragment>", `
          #include <color_fragment>
          ${pasto ? `
            float hierba = paisajeGrano(vec3(paisajePos.x * 24., 0., paisajePos.z * 35.));
            float manchas = sin(paisajePos.x * 2.3 + sin(paisajePos.z * 1.35));
            diffuseColor.rgb *= .91 + hierba * .15 + manchas * .04;
          ` : ""}
          ${corteza ? `
            float veta = paisajeGrano(paisajePos * vec3(29., 2.2, 29.));
            diffuseColor.rgb *= .83 + veta * .28;
          ` : ""}
          ${follaje ? "diffuseColor.rgb *= .92 + paisajeGrano(paisajePos * 13.) * .17;" : ""}
          ${lago ? `
            float onda = sin(paisajePos.x * 5.1 + paisajePos.z * 7.2 - paisajeTiempo * 1.8
              + .9 * sin(paisajePos.z * 4.5 + paisajeTiempo * 0.76));
            float reflejo = pow(max(onda, 0.), 9.) * (.2 + .25 * sin(paisajePos.z * 3. + paisajePos.x));
            diffuseColor.rgb = mix(diffuseColor.rgb, paisajeCielo, .32 + onda * .08);
            diffuseColor.rgb += paisajeCielo * reflejo;
          ` : ""}
        `);
    };
  }

  chimeneaDesde(m: THREE.Mesh, scene: THREE.Object3D) {
    const caja = new THREE.Box3().setFromObject(m);
    caja.getCenter(this.chimenea);
    this.chimenea.y = caja.min.y;
    m.visible = false;
    const geo = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 7; ++i) {
      const nube = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: "#e2e4ea", transparent: true, depthWrite: false,
      }));
      this.humo.push(nube);
      scene.add(nube);
    }
    this.mover(0, true);
  }

  paleta(horizonte: THREE.ColorRepresentation) { this.cielo.value.set(horizonte); }

  mover(t: number, quieto: boolean) {
    const tiempo = quieto ? 0 : t;
    this.reloj.value = tiempo;
    this.humo.forEach((nube, i) => {
      const p = (tiempo * .31 + i / this.humo.length) % 1;
      const s = .13 + p * .27;
      nube.position.copy(this.chimenea);
      nube.position.x += p * p * 1.14 + Math.sin(p * 10 + i) * p * .09;
      nube.position.y += p * 1.73;
      nube.position.z += p * .41;
      nube.scale.set(s * 1.13, s * .78, s);
      nube.material.opacity = Math.sin(p * Math.PI) * .35;
    });
  }
}
