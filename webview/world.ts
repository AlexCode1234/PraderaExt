/**
 * Mundo 3D de la Pradera: escena estilo anime (toon de 3 tonos + contorno por casco invertido),
 * actores (bots) con máquina de estados simple y anclas leídas de scene.glb.
 * No sabe nada de VS Code: main.ts le pasa bots/eventos y escucha sus callbacks.
 */
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Bot, RunEvent, ThemeWorld } from "../src/types";
import { BUILTIN_THEME, recolorFor } from "../src/theme";
import { ParticleField, BloomStage, ACTOR_LAYER } from "./effects";
import { PixelStage } from "./pixel";
import { Ambiente, cordillera } from "./ambiente";
import { makePaisaje, type Paisaje } from "./entornos";
import { playProps, type PlayProp } from "./faunaProps";
import { giroModelo } from "../src/personajes";
import { horasMarea, limiteAgua, MAREA_HORAS, minutosFloracion, FLORACION_MINUTOS, sueloEntorno, TRAVESIAS_AUCAR, type Entorno } from "../src/entornos";
import { layoutChips, type ChipBox } from "./chipLayout";
import { smoothRamp } from "../src/themeRender";
import { Marcha, MapaNav, partesDe, obstaculosDe, obstaculosDeBloques, acercamiento, puestosAlrededor, perfilDe, radioDe, sdf, type Obstaculo, type Prim, type Vecino, type EventoMarcha, type DatosEvento } from "./navegacion";

type Mode = "free" | "working" | "sleeping";
type FaunaAction =
  | { kind: "pet"; actor: Actor; partner: Actor; phase: "approach" | "pet"; until: number }
  | { kind: "prop"; actor: Actor; prop: PlayProp; phase: "approach" | "scan" | "lift" | "carry" | "place" | "pause"; back: boolean;
      start: number; until: number; from: THREE.Vector3; to: THREE.Vector3 };
export interface Actor {
  bot: Bot; root: THREE.Group; model: THREE.Object3D; mixer: THREE.AnimationMixer; actions: Record<string, THREE.AnimationAction>;
  current?: THREE.AnimationAction; anim?: string; chip: HTMLElement; height: number;
  mode: Mode; target: THREE.Vector3 | null; onArrive: string; idleUntil: number; dropping: boolean; vy: number; speed: number;
  tints: THREE.MeshToonMaterial[]; baseTint: THREE.Color[]; slot: number; busyUntil: number; faceTo: THREE.Vector3 | null; walking: number;
  nextFauna: number; uprightUntil: number; faunaChoice: number; nextExplore: number;
  gait: number;                 // multiplicador de velocidad (1 = paseo; >1.4 = corre)
  side: 1 | -1;                 // lado por el que rodea los obstáculos
  rescue: boolean;              // está saliendo de un lugar donde no debería estar (agua)
  freeAnim: string | null;      // qué hace al llegar cuando anda libre (regar…)
  hold: number;                 // segundos que se queda haciéndolo
  nextWater: number; watering: number; emit: number;
  label: THREE.Object3D;
  torso?: THREE.Object3D;
  chipSize: { w: number; h: number; wMini: number; hMini: number } | null; chipK: string;   // tamaño medido de la etiqueta (completa y compacta) y para qué contenido
  mini: boolean; lift: number;                                               // reparto de etiquetas: compacta y cuánto sube
  nav: Marcha;                  // el caminante: ruta, saltos, giro y detector de atasco (webview/navegacion.ts)
  gy: number;                   // altura del suelo suavizada bajo el bot
  arrived: boolean;             // el caminante avisó que llegó
  detour: boolean;              // desvío por atasco: al llegar al punto nuevo reintenta su tarea
  pend: boolean;                // tiene una tarea esperando a que baje de donde está
  act: { tipo: "posar"; fase: "subiendo" | "arriba" | "bajando"; hasta: number; obj: Obstaculo } | null;
  nextAct: number;              // cuándo puede intentar su próxima gracia (olfatear, subirse a una piedra)
  perchObj: Obstaculo | null;
}

/** Estado del brillo (bloom) para la interfaz: ¿el tema lo pide?, ¿está encendido? y, si no, por qué. */
export interface BloomInfo { available: boolean; on: boolean; reason: "" | "usuario" | "auto" | "movimiento" }
/** Todo lo visual del mundo (paletas de día y noche, rampa toon, contorno, recoloreado, partículas) sale del tema: ver src/theme.ts y media/themes. */
const DEFAULT_WORLD = BUILTIN_THEME.world as unknown as ThemeWorld;
interface Reg { m: THREE.MeshToonMaterial; base: THREE.Color; name: string; own: boolean; actor: boolean }

/** Escena mínima cuando no hay scene.glb: un prado plano (nombre «terrain…» para que la navegación y las alturas la usen) y nada más. */
function escenaDeRespaldo(): GLTF {
  const scene = new THREE.Group();
  const suelo = new THREE.Mesh(new THREE.CircleGeometry(24, 48), new THREE.MeshStandardMaterial({ color: 0x7fbf6a, name: "pasto" }));
  suelo.name = "terrain_respaldo"; suelo.rotation.x = -Math.PI / 2; scene.add(suelo);
  return { scene, scenes: [scene], animations: [], cameras: [], asset: {}, parser: null, userData: {} } as unknown as GLTF;
}

export class World {
  readonly actors = new Map<string, Actor>();
  onSelect: (id: string | null) => void = () => {};
  onChip: (a: Actor) => void = () => {};
  onLog: (html: string) => void = () => {};
  onBloom: (i: BloomInfo) => void = () => {};

  private renderer: THREE.WebGLRenderer;
  private labels = document.createElement("div");
  private viewport = { width: 1, height: 1 };
  private scene = new THREE.Scene();
  private ambiente = new Ambiente();
  private baseStage = new THREE.Group();
  private baseNavigation?: { terrain: THREE.Object3D[]; heights: Float32Array | null; work: THREE.Vector3[]; porch: THREE.Vector3[]; desk: THREE.Vector3;
    blocks: Array<{ c: THREE.Vector3; r: number }>; navMeshes: THREE.Mesh[]; waterSpots: Array<{ stand: THREE.Vector3; tree: THREE.Vector3 }>; waterY: number };
  private entorno: Entorno = "pradera";
  private mareaHoras = MAREA_HORAS;
  private floracionMin = FLORACION_MINUTOS;
  private ambienteDesde = 0;
  private paisajes = new Map<Exclude<Entorno, "pradera">, Paisaje>();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.1, 300);
  private controls: OrbitControls;
  private theme: ThemeWorld = DEFAULT_WORLD;
  private hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  private sun = new THREE.DirectionalLight(0xffffff, 1);
  private sky!: THREE.Mesh; private stars!: THREE.Points; private clouds = new THREE.Group();
  private ramp: THREE.DataTexture;
  private reg: Reg[] = [];
  private outlines: THREE.Mesh[] = [];
  private particles!: ParticleField; private post: BloomStage | null = null; private pixel: PixelStage | null = null;
  private actorMats = new Set<THREE.Material>();                      // materiales de los bots (el brillo los deja sin color en su pase)
  private tmpC = new THREE.Color(); private tmpV = new THREE.Vector3();
  private reduced = false; private bloomUser = true; private bloomAuto = false; private slow = 0; private warm = 0; private lastFrame = 0;
  /** Medir los cuadros y apagar el brillo si caen: desactivable solo para medir. */
  bloomGuard = true;
  private toonCache = new Map<string, THREE.MeshToonMaterial>();
  private glow: THREE.MeshToonMaterial[] = [];
  private outlineGeo = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
  private outlineMats = new Map<number, THREE.MeshBasicMaterial>();
  private loader = new GLTFLoader();
  private protos = new Map<string, Promise<GLTF>>();
  private modelBase = "";
  private terrain: THREE.Object3D[] = [];
  private work: THREE.Vector3[] = []; private porch: THREE.Vector3[] = []; private blocks: Array<{ c: THREE.Vector3; r: number }> = [];
  /** Mapa de obstáculos derivado de las mallas de la escena (webview/navegacion.ts). */
  private nav: MapaNav | null = null; private navSig = ""; private navMeshes: THREE.Mesh[] = [];
  private navDbg = false; private navDbgGroup: THREE.Group | null = null; private navPaths = new Map<string, THREE.Line>();
  private navStats = { saltos: 0, atascos: 0, rescates: 0, riegos: 0, olfateos: 0, posadas: 0 };
  /** Detiene la lógica (no el dibujo): las pruebas la mueven a mano con `simulate`. Se activa antes de arrancar con `window.__navFreeze`. */
  frozen = false;
  private now = 0;                                   // reloj de la simulación (avanza con `update`, también al simular sin dibujar)
  private vecinos: Vecino[] = [];
  private desk = new THREE.Vector3(-3.2, 0, -2.4);
  private waterSpots: Array<{ stand: THREE.Vector3; tree: THREE.Vector3 }> = [];
  private waterY = -Infinity;                       // altura del espejo de agua: bajo eso no se camina
  private heights: Float32Array | null = null;      // mapa de alturas del terreno (consulta O(1))
  private chase: { chaser: Actor; fleer: Actor; until: number; fleeAt: number; planAt: number } | null = null;
  private nextChase = 25;
  private lastFoxPartner: string | null = null;
  private lastPetPartner: string | null = null;
  private faunaAction: FaunaAction | null = null;
  private faunaProps: PlayProp[] = [];
  private faunaHand = new THREE.Vector3();
  private drops: Array<{ m: THREE.Mesh; v: THREE.Vector3; life: number }> = [];
  private ray = new THREE.Raycaster();
  private clock = new THREE.Clock();
  private tmp = new THREE.Vector3();
  private pointerBot: string | null = null;
  private ring: THREE.Mesh; private selected: string | null = null; private hover: string | null = null;
  private night = false;
  private booted = false;

  constructor(private canvas: HTMLCanvasElement) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
    this.labels.className = "bot-labels";
    canvas.after(this.labels);

    this.camera.position.set(7.5, 5.2, 11.5);
    const c = this.controls = new OrbitControls(this.camera, canvas);
    c.target.set(-0.6, 0.9, 0);
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.minPolarAngle = 0.12;
    c.maxPolarAngle = Math.PI * 0.47;
    c.minDistance = 4;
    c.maxDistance = 48;
    c.update();

    // rampa toon: sombra, medio tono, luz
    this.ramp = this.makeRamp(this.theme.ramp);
    const mq = matchMedia("(prefers-reduced-motion: reduce)"); this.reduced = mq.matches;
    mq.addEventListener?.("change", e => { this.reduced = e.matches; this.applyEffects(); for (const a of this.actors.values()) a.nav.setSalta(!this.reduced); });
    this.frozen = !!(globalThis as { __navFreeze?: boolean }).__navFreeze;
    try { if (/[?&]nav(&|=|$)/.test(location.search)) this.navDbg = true; if (/[?&](nav|test)(&|=|$)/.test(location.search)) (window as unknown as { __world: World }).__world = this; } catch { /* sin location */ }

    this.sun.position.set(9, 15, 7); this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 60 });
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.04; this.sun.shadow.radius = 2.5;
    this.scene.add(this.hemi, this.sun);
    this.buildSky();
    this.particles = new ParticleField(this.scene);

    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.74, 40), new THREE.MeshBasicMaterial({ color: this.theme.ring, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    this.ring.rotation.x = -Math.PI / 2; this.ring.visible = false; this.ring.renderOrder = 2; this.scene.add(this.ring);

    addEventListener("resize", () => this.resize());
    new ResizeObserver(() => this.resize()).observe(canvas);
    document.fonts.ready.then(() => this.invalidateChipSizes());
    this.resize();
    let down: { id: number; x: number; y: number } | null = null;
    canvas.addEventListener("pointerdown", e => {
      down = e.isPrimary && e.button === 0 && !e.shiftKey && !e.metaKey && !e.ctrlKey
        ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
    });
    const moved = (e: PointerEvent) => down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6;
    canvas.addEventListener("pointerup", e => {
      const clicked = down?.id === e.pointerId && !moved(e);
      down = null;
      if (clicked) this.onSelect(this.pick(e.clientX, e.clientY));
    });
    canvas.addEventListener("pointercancel", () => { down = null; this.pointAt(null); });
    canvas.addEventListener("pointerleave", () => this.pointAt(null));
    canvas.addEventListener("pointermove", e => {
      if (moved(e)) down = null;
      const id = e.buttons ? null : this.pick(e.clientX, e.clientY);
      canvas.style.cursor = id ? "pointer" : "";
      this.pointAt(id);
    });
  }

  setCameraPan(on: boolean) {
    this.controls.mouseButtons.LEFT = on ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    this.controls.touches.ONE = on ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
  }

  zoomCamera(factor: number) {
    const { target, minDistance, maxDistance } = this.controls;
    const offset = this.camera.position.clone().sub(target);
    offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, minDistance, maxDistance));
    this.camera.position.copy(target).add(offset);
    this.controls.update();
  }

  frameBots() {
    const bounds = new THREE.Box3();
    for (const { root, height, dropping, gy } of this.actors.values()) {
      const { x, y, z } = root.position;
      const base = dropping ? gy : y;
      bounds.expandByPoint(new THREE.Vector3(x - 0.8, base, z - 0.8));
      bounds.expandByPoint(new THREE.Vector3(x + 0.8, base + height + 0.5, z + 0.8));
    }
    const bots = bounds.getBoundingSphere(new THREE.Sphere());
    const center = bounds.isEmpty() ? new THREE.Vector3(-0.6, 0.9, 0) : bots.center;
    const vertical = THREE.MathUtils.degToRad(this.camera.fov) / 2;
    const horizontal = Math.atan(Math.tan(vertical) * this.camera.aspect);
    const distance = bounds.isEmpty() ? 15 : Math.max(8, bots.radius * 1.12 / Math.sin(Math.min(vertical, horizontal)));
    const c = this.controls;
    const damping = c.enableDamping;
    // Descarta el arrastre residual para que el encuadre quede fijo al hacer clic.
    c.enableDamping = false;
    c.update();
    c.maxDistance = Math.max(48, distance);
    c.target.copy(center);
    this.camera.position.copy(center).add(new THREE.Vector3(7, 6, 11.5).setLength(distance));
    c.update();
    c.enableDamping = damping;
  }

  // ------------------------------------------------------------ cielo
  private buildSky() {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(this.theme.day.sky.top) }, horizon: { value: new THREE.Color(this.theme.day.sky.horizon) }, galaxy: { value: 0 } },
      vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `
        uniform vec3 top,horizon;
        uniform float galaxy;
        varying vec3 vP;
        void main(){
          vec3 dir=normalize(vP);
          float h=clamp(dir.y*3.4+.04,0.,1.);
          vec3 c=mix(horizon,top,smoothstep(0.,1.,h));
          if(galaxy>.0){
            float ribbon=abs(dot(dir,vec3(-.199,.932,.303)));
            float dust=.60+.18*sin(dir.x*49.+dir.z*29.)+.14*sin(dir.y*88.+dir.x*77.);
            float band=exp(-ribbon*ribbon*138.)*smoothstep(.015,.12,dir.y);
            vec3 tone=mix(vec3(.065,.067,.12),vec3(.15,.08,.10),dust);
            c+=tone*band*dust*galaxy;
          }
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }
      `,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(140, 24, 12), mat); this.scene.add(this.sky);

    const pos: number[] = [];
    for (let i = 0; i < 260; i++) { const a = Math.random() * 6.283, y = 0.15 + Math.random() * 0.85, rr = Math.sqrt(1 - y * y); pos.push(Math.cos(a) * rr * 130, y * 130, Math.sin(a) * rr * 130); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xfff6d8, size: 1.5, sizeAttenuation: false, fog: false, transparent: true, opacity: 0 })); this.scene.add(this.stars);

    const cm = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, transparent: true, opacity: 0.95 });
    const puff = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 7; i++) {
      const g = new THREE.Group(), n = 3 + Math.floor(Math.random() * 3);
      for (let j = 0; j < n; j++) { const m = new THREE.Mesh(puff, cm); const s = 1.6 + Math.random() * 1.8; m.scale.set(s * 1.5, s * 0.62, s); m.position.set((j - n / 2) * 2.2, Math.random() * 0.7, Math.random() * 1.2); g.add(m); }
      const a = (i / 7) * 6.283 + Math.random() * 0.5, d = 46 + Math.random() * 26;
      g.position.set(Math.cos(a) * d, 15 + Math.random() * 11, Math.sin(a) * d); g.userData.speed = 0.25 + Math.random() * 0.35;
      this.clouds.add(g);
    }
    this.scene.add(this.clouds);
  }

  setNight(night: boolean) { this.night = night; this.applyPalette(); }
  get isNight() { return this.night; }

  /** Cielo, niebla, luces, estrellas y nubes de la paleta del tema (día o noche). */
  private applyPalette() {
    const palette = this.night ? this.theme.night : this.theme.day;
    const { light } = palette;
    const sky = { ...palette.sky };
    if (!this.night && this.entorno !== "pradera") {
      const colors = {
        playa: ["#6faee5", "#c7e7f2", "#add7e8"],
        desierto: ["#92b9dc", "#f7ceac", "#e2b38f"],
        chiloe: ["#759aa9", "#c9d8db", "#9db2b7"],
      }[this.entorno];
      [sky.top, sky.horizon, sky.fog] = colors;
      if (this.entorno === "desierto") sky.clouds = false;
    }
    if (this.night && this.entorno === "desierto") {
      sky.top = "#12192d"; sky.horizon = "#423a52"; sky.clouds = false; sky.stars = .9;
    }
    const u = (this.sky.material as THREE.ShaderMaterial).uniforms;
    (u.top.value as THREE.Color).set(sky.top); (u.horizon.value as THREE.Color).set(sky.horizon);
    u.galaxy.value = this.night && this.entorno === "desierto" ? 1 : 0;
    this.ambiente.paleta(sky.horizon);
    if (this.entorno !== "pradera") this.paisajes.get(this.entorno)?.setHorizon(sky.horizon);
    this.scene.fog = new THREE.Fog(sky.fog, sky.near ?? 26, sky.far ?? 75);
    this.hemi.color.set(light.hemiSky); this.hemi.groundColor.set(light.hemiGround); this.hemi.intensity = light.hemi;
    this.sun.color.set(light.sun); this.sun.intensity = light.sunI;
    (this.stars.material as THREE.PointsMaterial).opacity = sky.stars;
    this.clouds.visible = sky.clouds;
    this.clouds.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; if (m?.color) m.color.set(sky.cloud); });
    for (const m of this.glow) m.emissiveIntensity = light.glow;
  }

  // ------------------------------------------------------------ tema
  private makeRamp(tones: number[], smooth = false) {
    const t = smooth ? smoothRamp(tones, 32) : tones;
    const d = new Uint8Array(t.length * 4);
    t.forEach((v, i) => d.set([v, v, v, 255], i * 4));
    const tex = new THREE.DataTexture(d, t.length, 1, THREE.RGBAFormat);
    tex.minFilter = tex.magFilter = smooth ? THREE.LinearFilter : THREE.NearestFilter; tex.needsUpdate = true; return tex;
  }
  /** Aplica un tema ya resuelto SIN recargar nada: rampa, recoloreado y brillo de los materiales, contorno, paletas, partículas y brillo. */
  setTheme(w: ThemeWorld) {
    this.theme = w;
    const old = this.ramp; this.ramp = this.makeRamp(w.ramp, !!w.rampSmooth);
    for (const r of this.reg) { r.m.gradientMap = this.ramp; r.m.needsUpdate = true; this.styleMat(r); }
    old.dispose();
    (this.ring.material as THREE.MeshBasicMaterial).color.set(w.ring);
    this.applyShadow(); this.applyOutline(); this.applyPalette(); this.applyEffects();
    this.buildNav();                                          // si un tema moviera u ocultara algo, el mapa se recalcula (con el mismo mundo no hace nada)
  }
  /** Sombras: las de siempre o difuminadas (VSM) si el tema las pide. Cambiar de tipo obliga a recompilar los materiales. */
  private applyShadow() {
    const sh = this.theme.shadow ?? { soft: 0, intensity: 1 }, soft = sh.soft > 0, want = soft ? THREE.VSMShadowMap : THREE.PCFSoftShadowMap;
    if (this.renderer.shadowMap.type !== want) {
      this.renderer.shadowMap.type = want;
      this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; this.sun.shadow.mapPass?.dispose(); this.sun.shadow.mapPass = null;
      this.scene.traverse(o => { const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; if (Array.isArray(m)) m.forEach(x => (x.needsUpdate = true)); else if (m) m.needsUpdate = true; });
    }
    this.sun.shadow.radius = soft ? sh.soft : 2.5; this.sun.shadow.blurSamples = soft ? 16 : 8; this.sun.shadow.bias = soft ? -0.0003 : -0.0006; this.sun.shadow.intensity = sh.intensity;
  }
  /** Que los bots no se apaguen con luces oscuras o de color: cada material emite su propio color × fill y los casi negros suben a un piso. */
  private actorLook(m: THREE.MeshToonMaterial) {
    if (this.glow.includes(m)) return;
    const a = this.theme.actors; m.emissive.copy(m.color).multiplyScalar(a?.fill ?? 0); m.emissiveIntensity = 1;
    if (a?.floor && a.floor.k > 0) { const lum = 0.2126 * m.color.r + 0.7152 * m.color.g + 0.0722 * m.color.b; m.emissive.add(this.tmpC.set(a.floor.color).multiplyScalar(a.floor.k * Math.max(0, 1 - lum * 3))); }
  }
  private setActorColor(on: boolean) { for (const m of this.actorMats) m.colorWrite = on; }
  private styleMat(r: Reg) {
    const { m, base, name, own, actor } = r;
    if (own) { this.actorLook(m); return; }              // las partes que se tiñen por bot (tint_*) las maneja applyTint
    const c = base.clone();
    for (const rule of recolorFor(name, this.theme.recolor)) c.lerp(new THREE.Color(rule.color), rule.k ?? 1);
    m.color.copy(c);
    if (this.glow.includes(m)) { m.emissive.copy(c); return; }
    if (actor) { this.actorLook(m); return; }
    const em = this.theme.emissive.find(e => recolorFor(name, [{ match: e.match, color: e.color }]).length);
    if (em) { m.emissive.set(em.color); m.emissiveIntensity = em.i; } else { m.emissive.setScalar(0); m.emissiveIntensity = 1; }
  }
  private applyOutline() {
    const o = this.theme.outline, ao = this.theme.actors?.outline ?? o;
    for (const m of this.outlineMats.values()) { const k = m.userData.actor ? ao : o; m.color.set(k.color); const u = m.userData.u as { value: number } | undefined; if (u) u.value = (m.userData.base as number) * k.scale; }
    for (const mesh of this.outlines) mesh.visible = o.mode === "hull";
  }
  /** Partículas, pixelado y brillo: dependen del tema y de las preferencias de movimiento. */
  private applyEffects() {
    this.particles.configure(this.theme.particles, this.reduced);
    const px = (this.theme.render?.pixel ?? 0) > 0;
    if (px) { if (this.pixel) this.pixel.set(this.theme.render); else this.pixel = new PixelStage(this.renderer, this.theme.render, this.viewport.width, this.viewport.height); }
    else if (this.pixel) { this.pixel.dispose(); this.pixel = null; }
    const want = this.theme.post.length > 0 && !px;
    if (!want) { this.post?.dispose(); this.post = null; this.bloomAuto = false; }
    this.onBloom(this.bloomInfo);
  }
  get bloomInfo(): BloomInfo {
    const available = this.theme.post.length > 0 && !((this.theme.render?.pixel ?? 0) > 0);
    const reason = !available ? "" : this.reduced ? "movimiento" : !this.bloomUser ? "usuario" : this.bloomAuto ? "auto" : "";
    return { available, on: available && !reason, reason };
  }
  setBloomEnabled(on: boolean) { this.bloomUser = on; if (on) { this.bloomAuto = false; this.slow = 0; this.warm = 0; } this.onBloom(this.bloomInfo); }

  // ------------------------------------------------------------ materiales anime
  /** PBR del GLB → toon de 3 tonos. `tint_*` se clona por actor; `glow_*` emite. */
  private toon(src: THREE.Material, unique = false, actor = false): THREE.MeshToonMaterial {
    const key = src.uuid;
    if (!unique && this.toonCache.has(key)) return this.toonCache.get(key)!;
    const s = src as THREE.MeshStandardMaterial;
    const m = new THREE.MeshToonMaterial({ color: s.color?.clone() ?? new THREE.Color(0xffffff), gradientMap: this.ramp, vertexColors: s.vertexColors, transparent: s.transparent, opacity: s.opacity, side: s.side });
    m.name = s.name;
    if (/glow_/i.test(s.name)) { m.emissive = m.color.clone(); m.emissiveIntensity = (this.night ? this.theme.night : this.theme.day).light.glow; this.glow.push(m); }
    if (/water/i.test(s.name)) { m.transparent = true; m.opacity = 0.86; }
    if (!actor) this.ambiente.material(m, s.name);
    if (!unique) this.toonCache.set(key, m);
    if (actor) this.actorMats.add(m);
    const r: Reg = { m, base: m.color.clone(), name: s.name, own: unique && /tint_/i.test(s.name), actor }; this.reg.push(r); this.styleMat(r);
    return m;
  }

  private outlineMat(thickness: number, actor = false) {
    const key = Math.round(thickness * 1000) * 2 + (actor ? 1 : 0);
    let m = this.outlineMats.get(key);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color: this.theme.outline.color, side: THREE.BackSide });
      m.userData.base = thickness; m.userData.actor = actor;
      const mat = m;
      m.onBeforeCompile = sh => {
        sh.uniforms.uT = mat.userData.u = { value: thickness * this.theme.outline.scale };
        sh.vertexShader = "uniform float uT;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n  transformed += normalize(normal) * uT;");
      };
      m.customProgramCacheKey = () => `outline${key}`;
      this.outlineMats.set(key, m);
    }
    return m;
  }
  /** Casco invertido con normales suavizadas (el modelo puede ser facetado sin que el contorno se abra). */
  private addOutline(mesh: THREE.Mesh, thickness: number, actor = false) {
    let g = this.outlineGeo.get(mesh.geometry);
    if (!g) {
      g = mesh.geometry.clone();
      for (const n of Object.keys(g.attributes)) if (!["position", "skinIndex", "skinWeight"].includes(n)) g.deleteAttribute(n);
      g = mergeVertices(g, 1e-4); g.computeVertexNormals();
      this.outlineGeo.set(mesh.geometry, g);
    }
    const sk = mesh as THREE.SkinnedMesh;
    let o: THREE.Mesh;
    const om = this.outlineMat(thickness, actor); if (actor) this.actorMats.add(om);
    if (sk.isSkinnedMesh) { const so = new THREE.SkinnedMesh(g, om); so.bind(sk.skeleton, sk.bindMatrix); o = so; }
    else o = new THREE.Mesh(g, om);
    o.position.copy(mesh.position); o.quaternion.copy(mesh.quaternion); o.scale.copy(mesh.scale);
    o.frustumCulled = mesh.frustumCulled; o.userData.outline = true; o.raycast = () => {};
    o.visible = this.theme.outline.mode === "hull"; this.outlines.push(o);
    mesh.parent!.add(o);
  }

  // ------------------------------------------------------------ carga
  private load(u: string) { return new Promise<GLTF>((res, rej) => this.loader.load(u, res, undefined, rej)); }
  private proto(file: string) {
    const f = /^(https?:|vscode-|file:)/.test(file) ? file : `${this.modelBase}/${file}`;
    if (!this.protos.has(f)) this.protos.set(f, this.load(f).catch(e => { this.protos.delete(f); throw e; }));   // un fallo pasajero no se guarda: la próxima sync lo reintenta (antes ese personaje no volvía a aparecer jamás)
    return this.protos.get(f)!;
  }

  async boot(modelBase: string) {
    if (this.booted) return; this.booted = true;
    this.modelBase = modelBase;
    // Copia pública: si falta scene.glb (modelo sin procedencia confirmada) la pradera no se rompe: usa un prado plano de respaldo.
    const stage = await this.load(`${modelBase}/scene.glb`).catch(e => { console.warn("scene.glb no está: uso la escena de respaldo", e); return escenaDeRespaldo(); });
    stage.scene.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    stage.scene.traverse(o => {
      const wp = o.getWorldPosition(new THREE.Vector3());
      if (/^anchor_work/i.test(o.name)) this.work.push(wp);
      else if (/^anchor_porch/i.test(o.name)) this.porch.push(wp);
      else if (/^block_/i.test(o.name)) this.blocks.push({ c: wp, r: Math.max(0.5, o.getWorldScale(new THREE.Vector3()).x) });
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    });
    // arbolitos para regar: anchor_water_N (dónde se para el bot) + anchor_tree_N (hacia dónde mira)
    for (let i = 1; i < 20; i++) {
      const s = stage.scene.getObjectByName(`anchor_water_${i}`), tr = stage.scene.getObjectByName(`anchor_tree_${i}`);
      if (s && tr) this.waterSpots.push({ stand: s.getWorldPosition(new THREE.Vector3()), tree: tr.getWorldPosition(new THREE.Vector3()) });
    }
    for (const m of meshes) {
      const isTerrain = /^terrain/i.test(m.name) || /^terrain/i.test(m.parent?.name ?? "");
      const srcName = Array.isArray(m.material) ? m.material.map(x => x.name).join(" ") : m.material.name;
      if (srcName === "smoke") { this.ambiente.chimeneaDesde(m, this.baseStage); continue; }
      if (/water|agua/i.test(srcName) && !/water_?can|lily|nenuf/i.test(srcName)) {          // el espejo de agua define hasta dónde se puede pisar
        const top = new THREE.Box3().setFromObject(m).max.y;
        if (new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3()).x > 2) this.waterY = Math.max(this.waterY, top);
      }
      m.material = Array.isArray(m.material) ? m.material.map(x => this.toon(x)) : this.toon(m.material);
      m.receiveShadow = true; m.castShadow = !isTerrain;
      if (isTerrain) this.terrain.push(m); else this.navMeshes.push(m);
      const matName = Array.isArray(m.material) ? "" : m.material.name;
      if (!isTerrain && !/grass|pasto|flower|flor|petal|water|agua|leaf|hoja|glow_/i.test(`${m.name} ${matName}`)) this.addOutline(m, 0.028);
    }
    this.baseStage.add(stage.scene, cordillera());
    this.scene.add(this.baseStage);
    if (!this.work.length) this.work.push(new THREE.Vector3(-3.2, 0, -1.4), new THREE.Vector3(-2.4, 0, -1.6), new THREE.Vector3(-4, 0, -1.6));
    if (!this.porch.length) this.porch.push(new THREE.Vector3(-4.5, 0, -3), new THREE.Vector3(-5.2, 0, -2.6), new THREE.Vector3(-3.8, 0, -3.3));
    // el "escritorio" queda hacia donde miran los bots al trabajar: lejos del centro respecto a las anclas
    const deskNode = stage.scene.getObjectByName("anchor_desk");
    if (deskNode) deskNode.getWorldPosition(this.desk);
    else {
      const wc = this.work.reduce((a, b) => a.add(b.clone()), new THREE.Vector3()).multiplyScalar(1 / this.work.length);
      this.desk.copy(wc).add(wc.clone().setY(0).normalize().multiplyScalar(1.2));
    }
    this.buildHeights();
    this.baseNavigation = { terrain: this.terrain, heights: this.heights, work: this.work, porch: this.porch, desk: this.desk, blocks: this.blocks,
      navMeshes: this.navMeshes, waterSpots: this.waterSpots, waterY: this.waterY };
    this.buildNav(true);
    const dropGeo = new THREE.IcosahedronGeometry(0.04, 0), dropMat = new THREE.MeshBasicMaterial({ color: 0x7fd0ff });
    for (let i = 0; i < 18; i++) { const m = new THREE.Mesh(dropGeo, dropMat); m.visible = false; this.scene.add(m); this.drops.push({ m, v: new THREE.Vector3(), life: 0 }); }
    this.setTheme(this.theme);
    this.tick();
  }

  setEntorno(kind: Entorno, hours?: number, bloomMinutes?: number) {
    this.mareaHoras = horasMarea(hours);
    this.floracionMin = minutosFloracion(bloomMinutes);
    if (kind === this.entorno || !this.baseNavigation) return;
    this.stopFauna();
    this.entorno = kind; this.ambienteDesde = this.now;
    this.baseStage.visible = kind === "pradera";
    for (const [name, stage] of this.paisajes) stage.group.visible = name === kind;
    if (kind === "pradera") {
      Object.assign(this, this.baseNavigation);
      this.debugCamera(7.5, 5.2, 11.5, -.6, .9, 0);
    } else {
      let stage = this.paisajes.get(kind);
      if (!stage) {
        stage = makePaisaje(kind);
        this.paisajes.set(kind, stage); this.scene.add(stage.group);
      }
      this.terrain = []; this.heights = null; this.navMeshes = []; this.waterSpots = [];
      this.blocks = stage.blocks;
      this.waterY = limiteAgua(kind); // la navegación usa la pleamar como límite permanente
      this.work = [[-1.5,0], [0,-.8], [1.6,-.75]].map(([x,z]) => new THREE.Vector3(x,this.groundY(x,z),z));
      this.porch = [[1.7,1.3],[2.5,.3],[-.4,1.6]].map(([x,z]) => new THREE.Vector3(x,this.groundY(x,z),z));
      this.desk = new THREE.Vector3(0,1,-3);
      if (kind === "chiloe") this.debugCamera(13.9, 11.3, 7.8, .5, 1.45, 5.25);
      else if (kind === "playa") this.debugCamera(8.2, 6.7, 16, -1.3, 1.4, -3.45);
      else this.debugCamera(8.2, 4.6, 15.8, 0, 2.35, -1.7);
    }
    this.chase = null;
    for (const drop of this.drops) { drop.life = 0; drop.m.visible = false; }
    this.buildNav(true);
    for (const actor of this.actors.values()) {
      const [x,z] = this.placeOnLand(actor.bot, actor.nav.x, actor.nav.z);
      this.relocate(actor.bot.id, x, z);
      actor.dropping = false;
      actor.nextExplore = this.now + 8 + actor.nav.rng()*12;
      if (actor.mode !== "free") this.dutyTarget(actor, 0, true);
    }
    this.layoutFaunaProps(true);
    this.applyPalette();
  }

  private placeOnLand(bot: Bot, x: number, z: number): [number, number] {
    if (this.entorno === "pradera" || !this.nav) return [x,z];
    const map = this.nav, grid = map.grilla(perfilDe(bot.kind), !this.reduced);
    if (map.libre(grid,x,z)) return [x,z];
    const next = map.libreCercano(grid,x,z);
    return next ? [next.x,next.z] : [0,0];
  }

  /** Muestrea el terreno una vez a una grilla: después la altura (y saber si hay agua) es una lectura, no un raycast por bot y por cuadro. */
  private buildHeights() {
    const N = HN, h = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[j * N + i] = this.rayGround(-HSPAN + i * HSTEP, -HSPAN + j * HSTEP);
    this.heights = h;
  }
  private rayGround(x: number, z: number) {
    this.ray.set(this.tmp.set(x, 40, z), DOWN); this.ray.far = 80;
    const hit = this.ray.intersectObjects(this.terrain, false);
    return hit.length ? hit[0].point.y : 0;
  }

  groundY(x: number, z: number) {
    if (this.entorno !== "pradera") return sueloEntorno(this.entorno, x, z);
    const h = this.heights;
    if (h) {
      const fx = (x + HSPAN) / HSTEP, fz = (z + HSPAN) / HSTEP;
      if (fx >= 0 && fz >= 0 && fx < HN - 1 && fz < HN - 1) {
        const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * HN + i;
        return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + HN] * (1 - u) + h[k + HN + 1] * u) * v;
      }
    }
    return this.rayGround(x, z);
  }

  // ------------------------------------------------------------ actores
  /** Bots de la última sync que NO tienen figura en la escena (su modelo no cargó): la lista y la barra lo dicen en vez de callar. */
  sinFigura: ReadonlySet<string> = new Set();
  async sync(bots: Bot[], running: string[]) {
    const ids = new Set(bots.map(b => b.id));
    for (const id of [...this.actors.keys()]) if (!ids.has(id)) this.remove(id);
    const sin = new Set<string>();
    for (const b of bots) {
      const a = await this.ensure(b).catch(e => { console.error("modelo", b.model.file, e); return null; });
      if (!a) { sin.add(b.id); continue; }
      if (running.includes(b.id) && a.mode !== "working") this.startWork(a);
    }
    this.sinFigura = sin;
    try { this.layoutFaunaProps(); } catch (e) { console.error("fauna", e); }
    for (const a of this.actors.values()) { try { this.onChip(a); } catch (e) { console.error("etiqueta", a.bot.id, e); } }
  }

  private async ensure(bot: Bot): Promise<Actor> {
    const existing = this.actors.get(bot.id);
    if (existing) {
      const prev = existing.bot; existing.bot = bot;
      if (prev.color !== bot.color) this.applyTint(existing);
      if (!!prev.asleep !== !!bot.asleep && existing.mode !== "working") bot.asleep ? this.goSleep(existing) : this.wake(existing);
      if (prev.idleAnim !== bot.idleAnim && existing.mode === "free") { existing.target = null; existing.nav.detener(); existing.idleUntil = 0; if (bot.idleAnim && bot.idleAnim !== "auto") this.play(existing, bot.idleAnim); }
      return existing;
    }
    const g = await this.proto(bot.model.file);
    const again = this.actors.get(bot.id); if (again) return again;      // otra sync llegó mientras cargaba
    const model = SkeletonUtils.clone(g.scene); model.rotation.y = giroModelo(bot.model.file);
    const tints: THREE.MeshToonMaterial[] = [], baseTint: THREE.Color[] = [], tintMap = new Map<string, THREE.MeshToonMaterial>();
    const meshes: THREE.Mesh[] = [];
    model.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    for (const m of meshes) {
      const conv = (src: THREE.Material) => {
        if (!/tint_/i.test(src.name)) return this.toon(src, false, true);
        let t = tintMap.get(src.uuid);
        if (!t) { t = this.toon(src, true, true); tintMap.set(src.uuid, t); tints.push(t); baseTint.push(t.color.clone()); }
        return t;
      };
      m.material = Array.isArray(m.material) ? m.material.map(conv) : conv(m.material);
      m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      this.addOutline(m, 0.017, true);
    }
    model.traverse(o => o.layers.enable(ACTOR_LAYER));        // los bots también viven en su capa: se pueden dibujar después del brillo
    const box = new THREE.Box3().setFromObject(model);
    const height = Math.max(0.6, box.max.y - box.min.y);
    const [x, z] = this.placeOnLand(bot, ...(bot.position ?? [0, 0]));
    const root = new THREE.Group(); root.rotation.order = "YXZ"; root.add(model); root.position.set(x, this.groundY(x, z) + 7, z); this.scene.add(root);
    const mixer = new THREE.AnimationMixer(model);
    const actions: Record<string, THREE.AnimationAction> = {};
    for (const c of g.animations) actions[c.name] = mixer.clipAction(c);
    for (const name of ["celebrate", "wave", "scan", "lift", "place", "pet", "hide"]) {
      const action = actions[name];
      if (action) {
        action.setLoop(name === "celebrate" || name === "wave" ? THREE.LoopRepeat : THREE.LoopOnce, 2);
        action.clampWhenFinished = true;
      }
    }
    const chip = document.createElement("div"); chip.className = "chip"; chip.hidden = true;
    this.labels.appendChild(chip);
    const label = new THREE.Object3D();
    label.position.set(0, box.max.y + 0.1, 0);
    model.add(label);
    if (!this.nav) this.buildNav(true);
    const speed = ({ gata: 1.7, robot: 1.25, zorro: 2.2, mapache: 1.65 } as Record<string, number>)[bot.kind] ?? 1.9, nav = new Marcha(this.nav!, perfilDe(bot.kind), x, z, speed, hashStr(bot.id), bot.id);
    nav.setSalta(!this.reduced);
    const a: Actor = { bot, root, model, mixer, actions, chip, height, label, torso: actions.upright ? model.getObjectByName("Rig") : undefined, chipSize: null, chipK: "", mini: false, lift: 0, nav, gy: this.groundY(x, z), arrived: false, detour: false, pend: false, act: null, nextAct: this.now + 8 + Math.random() * 14, perchObj: null, mode: "free", target: null, onArrive: "idle", idleUntil: 0, dropping: true, vy: 0,
      speed, tints, baseTint, slot: this.actors.size, busyUntil: 0, faceTo: null, walking: 0,
      nextFauna: this.now + 12 + Math.random() * 11, uprightUntil: 0, faunaChoice: 0, nextExplore: this.now + 9 + nav.rng()*14, gait: 1, side: Math.random() < 0.5 ? 1 : -1, rescue: false, freeAnim: null, hold: 0, nextWater: this.now + 10 + Math.random() * 20, watering: 0, emit: 0 };
    this.actors.set(bot.id, a);
    nav.onEvento = (e, d) => this.onNav(a, e, d);
    nav.elegirOtro = () => this.otroDestino(a);
    this.applyTint(a); this.play(a, "idle");
    return a;
  }

  private applyTint(a: Actor) {
    a.tints.forEach((m, i) => {
      if (a.bot.color) m.color.set(a.bot.color); else m.color.copy(a.baseTint[i]);
      if (/glow_/i.test(m.name)) m.emissive.copy(m.color); else this.actorLook(m);
    });
  }

  /** Bots que se van (cumplieron su objetivo): suben, se encogen y sueltan chispas durante ~1,4 s; después se sacan de la escena. */
  private salidas: Array<{ root: THREE.Object3D; t: number; pts: THREE.Points; vel: Float32Array; s0: number }> = [];
  /** Salida del bot que desaparece: se desvanece hacia arriba con partículas. Con «reducir movimiento» se quita sin animación. */
  vanish(id: string) {
    const a = this.actors.get(id); if (!a) return;
    if (this.reduced) { this.remove(id); return; }
    const root = a.root, n = 28, pos = new Float32Array(n * 3), vel = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const ang = Math.random() * 6.283, r = Math.random() * 0.45; pos.set([root.position.x + Math.cos(ang) * r, root.position.y + 0.2 + Math.random() * Math.max(0.5, a.height), root.position.z + Math.sin(ang) * r], i * 3); vel.set([Math.cos(ang) * 0.25, 0.9 + Math.random() * 1.4, Math.sin(ang) * 0.25], i * 3); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xfff1b8, size: 0.16, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })); pts.frustumCulled = false; pts.renderOrder = 3; this.scene.add(pts);
    this.remove(id, true);
    this.salidas.push({ root, t: 0, pts, vel, s0: root.scale.x });
  }
  private animarSalidas(dt: number) {
    for (const s of this.salidas) {
      s.t += dt; const k = Math.min(1, s.t / 1.4);
      s.root.position.y += dt * (0.6 + 2.2 * k); s.root.scale.setScalar(Math.max(0.001, s.s0 * (1 - k * k)));
      const p = s.pts.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + s.vel[i * 3] * dt, p.getY(i) + s.vel[i * 3 + 1] * dt, p.getZ(i) + s.vel[i * 3 + 2] * dt);
      p.needsUpdate = true; (s.pts.material as THREE.PointsMaterial).opacity = 1 - k;
    }
    this.salidas = this.salidas.filter(s => {
      if (s.t < 1.4) return true;
      this.scene.remove(s.root); this.scene.remove(s.pts); s.pts.geometry.dispose(); (s.pts.material as THREE.Material).dispose(); return false;
    });
  }

  remove(id: string, conservarEscena = false) {
    const a = this.actors.get(id); if (!a) return;
    a.mixer.stopAllAction(); if (!conservarEscena) this.scene.remove(a.root); a.chip.remove(); this.actors.delete(id);
    this.navPaths.get(id)?.removeFromParent(); this.navPaths.delete(id);
    this.outlines = this.outlines.filter(o => { let p: THREE.Object3D | null = o; while (p && p !== a.root) p = p.parent; return p !== a.root; });
    this.reg = this.reg.filter(r => !a.tints.includes(r.m));
    if (this.selected === id) this.select(null);
  }

  play(a: Actor, name: string, fade = 0.25) {
    const next = a.actions[name] ?? a.actions.idle; if (!next || a.current === next) return;
    next.reset().setEffectiveWeight(1).fadeIn(fade).play(); a.current?.fadeOut(fade); a.current = next; a.anim = name;
  }
  /** Vista previa de un clip desde el panel: el bot se queda quieto unos segundos mostrándolo. */
  preview(id: string, name: string) { const a = this.actors.get(id); if (!a || a.mode === "working") return; if (this.inFauna(a)) this.stopFauna(); a.target = null; a.nav.detener(); a.busyUntil = this.now + 4; this.play(a, name); }
  clips(id: string) { return Object.keys(this.actors.get(id)?.actions ?? {}); }

  private spot(list: THREE.Vector3[], a: Actor) { return list[a.slot % list.length].clone().add(new THREE.Vector3((Math.floor(a.slot / list.length) % 3) * 0.5, 0, 0)); }
  private duty(a: Actor) { if (this.inFauna(a)) this.stopFauna(); a.uprightUntil = 0; a.gait = 1; a.freeAnim = null; a.hold = 0; a.watering = 0; a.walking = 0; a.rescue = false; a.detour = false; a.perchObj = null; if (a.act && a.nav.estado !== "posado" && !a.nav.enAire) a.act = null; }
  private startWork(a: Actor) { this.duty(a); a.mode = "working"; a.onArrive = "work"; this.dutyTarget(a); }
  private goSleep(a: Actor) { this.duty(a); a.mode = "sleeping"; a.onArrive = "sleep"; a.faceTo = null; this.dutyTarget(a); }
  /** Puesto de trabajo: EN FRENTE del escritorio (fuera de su huella, a la medida del cuerpo del bot), no dentro. Reparte los puestos y prefiere el lado de las anclas del modelo. */
  private workPlan(a: Actor, shift = 0): { p: THREE.Vector3; face: THREE.Vector3 } {
    const m = this.nav, desk = m?.solidos.find(o => o.usos.includes("trabajar"));
    if (!m || !desk) return { p: this.spot(this.work, a), face: this.desk };
    const pista = this.work.length ? { x: this.work.reduce((s, v) => s + v.x, 0) / this.work.length, z: this.work.reduce((s, v) => s + v.z, 0) / this.work.length } : null;
    const cands = puestosAlrededor(desk, 12, pista, Math.max(a.nav.perfil.radio, a.nav.perfil.alcance) + 0.1), g = a.nav.grilla;
    const ocupado = (x: number, z: number) => [...this.actors.values()].some(o => o !== a && o.mode === "working" && (o.target ? Math.hypot(o.target.x - x, o.target.z - z) : Math.hypot(o.nav.x - x, o.nav.z - z)) < 0.55);
    // primero la primera fila (junto a la mesa) y solo si no queda ninguno la segunda; dentro de cada fila, el puesto cuyo camino es más corto
    // contando a los bots ya quietos como obstáculo (así nadie queda detrás de otro sin poder pasar). `shift` toma el siguiente mejor si un desvío pide otro.
    for (const base of [0, 6]) for (let pass = 0; pass < 2; pass++) {
      const ok = Array.from({ length: 6 }, (_, k) => base + k).filter(i => m.destinoValido(g, cands[i].x, cands[i].z, 0) && (pass === 1 || !ocupado(cands[i].x, cands[i].z)))
        .map(i => ({ i, L: a.nav.largoA(cands[i].x, cands[i].z) })).filter(q => q.L < Infinity).sort((p, q) => p.L - q.L);
      if (ok.length) { const c = cands[ok[shift % ok.length].i]; return { p: new THREE.Vector3(c.x, 0, c.z), face: new THREE.Vector3(c.mx, 0, c.mz) }; }
    }
    const c = cands[a.slot % cands.length]; return { p: new THREE.Vector3(c.x, 0, c.z), face: new THREE.Vector3(c.mx, 0, c.mz) };
  }
  /** Va (otra vez) a su puesto según su tarea. Si está subido a una piedra, primero baja. */
  private dutyTarget(a: Actor, shift = 0, force = false) {
    if (!force && (a.nav.estado === "posado" || a.nav.alto > 0.05 || a.nav.enAire)) { a.pend = true; if (a.nav.estado === "posado") this.bajar(a); return; }
    if (a.mode === "working") {
      const w = this.workPlan(a, shift); a.faceTo = w.face;
      // llega por fuera y entra al puesto de frente a la mesa (perpendicular): así no cruza por el carril donde ya están parados los otros trabajadores
      const dx = w.p.x - w.face.x, dz = w.p.z - w.face.z, L = Math.hypot(dx, dz) || 1, pre = { x: w.p.x + (dx / L) * 1, z: w.p.z + (dz / L) * 1 };
      if (this.nav?.destinoValido(a.nav.grilla, pre.x, pre.z, 0) && this.go(a, new THREE.Vector3(pre.x, 0, pre.z), true)) { a.nav.extender([{ x: w.p.x, z: w.p.z }]); a.target = w.p; }
      else this.go(a, w.p, true);
    }
    else if (a.mode === "sleeping") this.go(a, this.spot(this.porch, a), true);
  }
  /** Fija el destino y planifica la ruta ahora (no cada cuadro). Falso si no hay camino: el bot se queda donde está. */
  private go(a: Actor, v: THREE.Vector3 | null, exact = false): boolean {
    a.walking = 0; a.arrived = false;
    if (!v) { a.target = null; a.nav.detener(); return false; }
    a.target = v;
    if (!a.nav.irA(v.x, v.z, exact)) { a.target = null; return false; }
    return true;
  }
  /** Otro destino cuando se atasca: un trabajador prueba otro puesto; los demás, uno al azar (lo decide el caminante). */
  private otroDestino(a: Actor): { x: number; z: number } | null {
    if (a.mode === "working") { const w = this.workPlan(a, 1 + Math.floor(Math.random() * 5)); a.faceTo = w.face; return { x: w.p.x, z: w.p.z }; }
    if (a.mode === "sleeping") { const q = this.spot(this.porch, a); return { x: q.x + (Math.random() - 0.5), z: q.z + (Math.random() - 0.5) }; }
    return null;
  }
  /** Lo que el caminante avisa: llegada, atasco, desvío, rescate, aterrizaje. */
  private onNav(a: Actor, e: EventoMarcha, d?: DatosEvento) {
    const t = this.now;
    if (e === "llegada") a.arrived = true;
    else if (e === "salto") this.navStats.saltos++;
    else if (e === "atasco") { this.navStats.atascos++; a.freeAnim = null; a.hold = 0; a.watering = 0; }
    else if (e === "desvio") {
      a.walking = 0;
      if (d?.x != null) { a.target = new THREE.Vector3(d.x, 0, d.z!); a.detour = a.mode !== "free" && !!d.lejos; if (a.mode === "free") { a.faceTo = null; a.freeAnim = null; } }
      else { a.target = null; if (a.mode === "free") a.idleUntil = t + 0.5; }
    }
    else if (e === "rescate") { this.navStats.rescates++; a.rescue = true; a.busyUntil = 0; a.freeAnim = null; a.watering = 0; if (a.mode === "free") { a.target = null; a.act = null; a.perchObj = null; } }
    else if (e === "rescatado") { a.rescue = false; if (a.mode !== "free") this.dutyTarget(a); else a.idleUntil = t + 0.4; }
    else if (e === "aterrizaje") {
      if (a.pend) { if (a.nav.alto > 0.05) this.bajar(a); else { a.pend = false; a.act = null; this.dutyTarget(a, 0, true); } return; }
      if (a.act?.tipo === "posar") {
        if (a.act.fase === "subiendo") { this.navStats.posadas++; a.act.fase = "arriba"; a.act.hasta = t + 6 + Math.random() * 4; this.play(a, "idle"); }
        else if (a.act.fase === "bajando") { a.act = null; a.perchObj = null; a.idleUntil = t + 1.5; a.nextAct = t + 25 + Math.random() * 35; }
      }
    }
  }
  /** ¿El modelo de este bot tiene partes que se recolorean? (el samoyedo sin accesorios, no) */
  hasTint(id: string) { return (this.actors.get(id)?.tints.length ?? 0) > 0; }
  private wake(a: Actor) { a.mode = "free"; a.target = null; a.nav.detener(); this.play(a, a.actions.wave ? "wave" : "celebrate"); a.busyUntil = this.now + 2.2; a.idleUntil = this.now + 2.2; }

  /** Eventos del runner → actuación. */
  event(e: RunEvent) {
    const a = this.actors.get(e.botId); if (!a) return;
    if (e.type === "run:start") this.startWork(a);
    if (e.type === "run:step" && e.status === "start") {
      a.onArrive = e.step.anim ?? (e.step.kind === "notify" ? "celebrate" : e.step.kind === "logic" ? "idle" : "work");
      if (a.onArrive === "walk" || a.onArrive === "sleep") a.onArrive = "work";       // ya está en su puesto: que se vea ocupado
      if (!a.target) this.play(a, a.onArrive);
    }
    if (e.type === "run:end") {
      a.target = null; a.faceTo = null; a.nav.detener();
      this.play(a, e.ok ? "celebrate" : "idle");
      a.busyUntil = this.now + 2.6; a.idleUntil = a.busyUntil;
      a.mode = a.bot.asleep ? "sleeping" : "free";
      if (a.bot.asleep) setTimeout(() => { if (a.mode === "sleeping") this.goSleep(a); }, 2600);
    }
    this.onChip(a);
  }

  // ------------------------------------------------------------ selección / picking
  /** Qué bot hay bajo el puntero: SIEMPRE por id del actor. 1) la etiqueta/globo bajo el puntero manda (es lo que la persona está mirando y apuntando); 2) si el rayo cruza varios cuerpos, gana el más cercano al punto del clic en pantalla, no «el más cercano a la cámara»; 3) sin cuerpo bajo el rayo, el más cercano al rayo dentro de un margen. */
  pick(cx: number, cy: number): string | null {
    const r = this.canvas.getBoundingClientRect();
    const deEtiqueta = this.pickEtiqueta(cx, cy); if (deEtiqueta) return deEtiqueta;
    this.ray.far = Infinity;
    this.ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), this.camera);
    const list = [...this.actors.values()];
    const hits = this.ray.intersectObjects(list.map(a => a.model), true);
    if (!hits.length) {
      // margen generoso: un bot chico es difícil de acertar, sobre todo arrastrando un archivo
      let best: Actor | null = null, bd = 0.75;
      for (const a of list) { const d = this.ray.ray.distanceToPoint(this.tmp.copy(a.root.position).setY(a.root.position.y + a.height / 2)); if (d < bd) { bd = d; best = a; } }
      return best?.bot.id ?? null;
    }
    const tocados: Actor[] = [];       // actores distintos que cruza el rayo, del más cercano a la cámara al más lejano
    for (const h of hits) { let o: THREE.Object3D | null = h.object; while (o && !list.some(a => a.model === o)) o = o.parent; const a = o && list.find(x => x.model === o); if (a && !tocados.includes(a)) tocados.push(a); }
    if (tocados.length < 2) return tocados[0]?.bot.id ?? null;
    let gana = tocados[0], mejor = Infinity;
    for (const a of tocados) { const d = this.distPantalla(a, cx, cy, r); if (d < mejor - 1e-6) { mejor = d; gana = a; } }
    return gana.bot.id;
  }
  /** Distancia en píxeles entre el clic y el centro del cuerpo del bot proyectado en pantalla. */
  private distPantalla(a: Actor, cx: number, cy: number, r: DOMRect) {
    const v = this.tmp.copy(a.root.position).setY(a.root.position.y + a.height / 2).project(this.camera);
    return Math.hypot(r.left + ((v.x + 1) / 2) * r.width - cx, r.top + ((1 - v.y) / 2) * r.height - cy);
  }
  /** Las etiquetas son HTML con pointer-events:none (no estorban al arrastrar la cámara): se prueban a mano. Si el puntero cae en la de un bot, es ese bot; con varias, la del centro más cercano. */
  private pickEtiqueta(cx: number, cy: number): string | null {
    let id: string | null = null, mejor = Infinity;
    for (const a of this.actors.values()) {
      const c = a.chip; if (c.hidden || c.classList.contains("off") || c.hasAttribute("data-crowded")) continue;
      const b = c.getBoundingClientRect(); if (b.width < 2 || b.height < 2 || cx < b.left || cx > b.right || cy < b.top || cy > b.bottom) continue;
      const d = Math.hypot(cx - (b.left + b.right) / 2, cy - (b.top + b.bottom) / 2);
      if (d < mejor) { mejor = d; id = a.bot.id; }
    }
    return id;
  }
  select(id: string | null) { this.selected = id; for (const a of this.actors.values()) this.onChip(a); }
  setHover(id: string | null) { this.hover = id; }
  get pointedBot() { return this.pointerBot; }

  private pointAt(id: string | null) {
    if (this.pointerBot === id) return;
    const previous = this.actors.get(this.pointerBot ?? "");
    this.pointerBot = id;
    const current = this.actors.get(id ?? "");
    if (previous) this.onChip(previous);
    if (current) this.onChip(current);
  }

  // ------------------------------------------------------------ navegación
  /** Tierra firme: por encima del espejo de agua. */
  private dry(x: number, z: number) { return this.groundY(x, z) > this.waterY + 0.05; }

  /** (Re)arma el mapa de obstáculos desde las mallas de la escena: piezas conexas → grupos → huella, altura y tipo (webview/navegacion.ts). Si nada cambió desde la última vez, no hace nada. */
  private buildNav(force = false) {
    const sig = this.navMeshes.map(m => (m.visible ? 1 : 0) + m.matrixWorld.elements.reduce((s, v) => s + v, 0)).join("|");
    if (!force && this.nav && sig === this.navSig) return;
    this.navSig = sig;
    const prims: Prim[] = [], v = new THREE.Vector3();
    for (const m of this.navMeshes) {
      const pa = m.geometry.getAttribute("position"); if (!pa || !m.visible || Array.isArray(m.material)) continue;
      m.updateWorldMatrix(true, false);
      const pos = new Float32Array(pa.count * 3);
      for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld); pos[3 * i] = v.x; pos[3 * i + 1] = v.y; pos[3 * i + 2] = v.z; }
      prims.push({ mat: m.material.name, pos, index: m.geometry.index?.array as ArrayLike<number> | undefined });
    }
    let obs = obstaculosDe(partesDe(prims), { sueloY: (x, z) => this.groundY(x, z) });
    if (!obs.some(o => o.fisico !== "ninguno")) obs = obstaculosDeBloques(this.blocks.map(b => ({ x: b.c.x, z: b.c.z, r: b.r })));      // escena ajena sin mallas clasificables: los círculos `block_*` de siempre
    this.nav = new MapaNav(obs, { seco: (x, z) => this.dry(x, z), radio: this.entorno === "chiloe" ? 18 : this.entorno === "pradera" ? 8.5 : 14 });
    for (const a of this.actors.values()) a.nav.setMapa(this.nav);
    this.drawNav();
  }

  /** Para depurar y probar (?nav): el mapa y, por bot, dónde está, si quedó dentro de algo sólido y qué hace. */
  navInfo() {
    const m = this.nav, cuenta: Record<string, number> = {}; for (const o of m?.obs ?? []) cuenta[o.tipo] = (cuenta[o.tipo] ?? 0) + 1;
    return {
      obstaculos: m?.obs.length ?? 0, solidos: m?.solidos.length ?? 0, tipos: cuenta, stats: { ...this.navStats },
      desk: m?.solidos.find(o => o.usos.includes("trabajar"))?.huella ?? null,
      bots: [...this.actors.values()].map(a => ({ id: a.bot.id, kind: a.bot.kind, x: a.nav.x, z: a.nav.z, dentro: !!m?.dentro(a.nav.x, a.nav.z), estado: a.nav.estado, modo: a.mode, atascos: a.nav.atascos, alto: a.nav.alto, dropping: a.dropping })),
    };
  }
  /** Simula `seconds` de la lógica (sin dibujar): para probar el recorrido de los bots sin esperar en tiempo real. */
  simulate(seconds: number, step = 1 / 30) { for (let s = 0; s < seconds; s += step) this.update(step); }
  /** Suelta un bot en otro punto (ratón, otra pradera): si queda dentro de algo, el caminante lo saca al punto libre más cercano. */
  relocate(id: string, x: number, z: number) {
    const a = this.actors.get(id); if (!a) return;
    a.target = null; a.act = null; a.perchObj = null; a.pend = false; a.nav.teleport(x, z);
    const gy = this.groundY(x, z); a.gy = gy; a.root.position.set(x, gy, z);
  }
  /** Cámara fija para capturas y pruebas. */
  debugCamera(px: number, py: number, pz: number, tx: number, ty: number, tz: number) { this.camera.position.set(px, py, pz); this.controls.target.set(tx, ty, tz); this.controls.update(); }

  /** Huellas y rutas dibujadas encima del mundo (solo con ?nav): amarillo = saltable, rojo = rodeable, cian = interactivo. */
  private drawNav() {
    this.navDbgGroup?.removeFromParent(); this.navDbgGroup = null;
    if (!this.navDbg || !this.nav) return;
    const pos: number[] = [], col: number[] = [], C: Record<string, number[]> = { saltable: [1, 0.85, 0.1], rodeable: [1, 0.2, 0.2], interactivo: [0.1, 0.95, 0.95] };
    for (const o of this.nav.solidos) {
      const h = o.huella, c = C[o.tipo] ?? C.rodeable, pts: Array<[number, number]> = [];
      if (h.k === "c") for (let i = 0; i < 28; i++) { const q = (i / 28) * Math.PI * 2; pts.push([h.x + Math.cos(q) * h.r, h.z + Math.sin(q) * h.r]); }
      else for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) { const lx = sx * h.hx, lz = sz * h.hz; pts.push([h.x + lx * h.c - lz * h.s, h.z + lx * h.s + lz * h.c]); }
      for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; pos.push(p[0], this.groundY(p[0], p[1]) + 0.08, p[1], q[0], this.groundY(q[0], q[1]) + 0.08, q[1]); col.push(...c, ...c); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true })); l.renderOrder = 10; l.frustumCulled = false;
    this.navDbgGroup = new THREE.Group(); this.navDbgGroup.add(l); this.scene.add(this.navDbgGroup);
  }
  private drawPaths() {
    for (const a of this.actors.values()) {
      let l = this.navPaths.get(a.bot.id);
      if (!l) { l = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: a.bot.kind === "gata" ? 0xff66cc : a.bot.kind === "robot" ? 0x66ff66 : 0xffffff, depthTest: false })); l.renderOrder = 11; l.frustumCulled = false; this.scene.add(l); this.navPaths.set(a.bot.id, l); }
      const pts: THREE.Vector3[] = [new THREE.Vector3(a.nav.x, a.root.position.y + 0.15, a.nav.z)];
      for (let i = a.nav.i; i < a.nav.ruta.length; i++) { const n = a.nav.ruta[i]; pts.push(new THREE.Vector3(n.x, this.groundY(n.x, n.z) + 0.15 + (n.salta ? 0.5 : 0), n.z)); }
      l.geometry.setFromPoints(pts);
    }
  }

  // ------------------------------------------------------------ gracias de cada bot (conscientes de lo que tienen alrededor)
  /** El robot riega el arbusto o arbolito más cercano; el perro olfatea y rodea un árbol; la gata se sube a una piedra o cerco bajo y se queda sentada. Falso si no encontró nada que hacer. */
  private startAct(a: Actor, t: number, que: "regar" | "gracia"): boolean {
    const m = this.nav; if (!m) return false;
    const me = { x: a.nav.x, z: a.nav.z }, g = a.nav.grilla, r = a.nav.perfil.radio, dentroPrado = (o: Obstaculo) => Math.hypot(o.huella.x, o.huella.z) < 7.2;
    const dist = (o: Obstaculo) => Math.hypot(o.huella.x - me.x, o.huella.z - me.z), V = (x: number, z: number) => new THREE.Vector3(x, 0, z);
    if (que === "regar") {
      const objs = m.conUso("regar", me).filter(o => dentroPrado(o) && dist(o) > 1);
      const o = objs[Math.floor(Math.random() * Math.min(3, objs.length))]; if (!o) return false;
      // se para del lado que marcó el diseño de la escena (anchor_water_N) si hay uno; si no, del lado por donde viene
      const hint = this.waterSpots.map(s => s.stand).find(s => Math.hypot(s.x - o.huella.x, s.z - o.huella.z) < radioDe(o.huella) + 1) ?? me;
      for (const desde of [hint, me, { x: 2 * o.huella.x - me.x, z: 2 * o.huella.z - me.z }]) {
        const ap = acercamiento(o, desde, r + 0.22);
        if (!m.destinoValido(g, ap.x, ap.z, 0)) continue;
        if (!this.go(a, V(ap.x, ap.z), true)) continue;
        a.faceTo = V(ap.mx, ap.mz); a.freeAnim = a.actions.water ? "water" : "work"; a.hold = 5.5; return true;
      }
      return false;
    }
    if (a.bot.kind === "samoyedo") {
      const objs = m.conUso("olfatear", me).filter(o => dentroPrado(o) && dist(o) > 1.2 && dist(o) < 6.5);
      const o = objs[Math.floor(Math.random() * Math.min(3, objs.length))]; if (!o) return false;
      const R = radioDe(o.huella) + r + 0.3, a0 = Math.atan2(me.z - o.huella.z, me.x - o.huella.x), dir = Math.random() < 0.5 ? 1 : -1, pts: Array<{ x: number; z: number }> = [];
      for (let i = 0; i < 5; i++) { const q = a0 + dir * i * 0.7, x = o.huella.x + Math.cos(q) * R, z = o.huella.z + Math.sin(q) * R; if (!m.destinoValido(g, x, z, 0)) break; pts.push({ x, z }); }
      if (pts.length < 2 || !this.go(a, V(pts[0].x, pts[0].z), false)) return false;
      a.nav.extender(pts.slice(1)); const last = pts[pts.length - 1]; a.target = V(last.x, last.z);
      a.faceTo = V(o.huella.x, o.huella.z); a.freeAnim = "idle"; a.hold = 2.4 + Math.random() * 1.6; return true;
    }
    if (a.bot.kind === "gata" && a.nav.salta) {
      const p = a.nav.perfil, rocas = m.solidos.filter(o => o.tipo === "saltable" && o.alto >= 0.25 && o.alto <= p.saltoAlto - 0.05 && dentroPrado(o) && dist(o) > 1.5 && dist(o) < 7);
      const o = rocas[Math.floor(Math.random() * rocas.length)]; if (!o) return false;
      for (const desde of [me, { x: 2 * o.huella.x - me.x, z: 2 * o.huella.z - me.z }]) {
        const ap = acercamiento(o, desde, r + 0.15);
        if (!m.destinoValido(g, ap.x, ap.z, 0) || !this.go(a, V(ap.x, ap.z), true)) continue;
        a.faceTo = V(ap.mx, ap.mz); a.freeAnim = "posar"; a.perchObj = o; return true;
      }
    }
    return false;
  }
  /** Llegó al pie de la piedra: salta hacia arriba y se queda posada (el aterrizaje lo avisa `onNav`). */
  private subir(a: Actor) {
    const o = a.perchObj; if (!o) return;
    a.act = { tipo: "posar", fase: "subiendo", hasta: 0, obj: o }; a.nav.saltarA(o.huella.x, o.huella.z, o.alto, "posado");
  }
  /** Baja de donde está posada al primer hueco libre alrededor. */
  private bajar(a: Actor) {
    const o = a.act?.obj ?? a.perchObj, m = this.nav, r = a.nav.perfil.radio;
    if (o && m) {
      const a0 = Math.random() * 6.283;
      for (let i = 0; i < 12; i++) {
        const q = a0 + i * 0.5236, ap = acercamiento(o, { x: o.huella.x + Math.cos(q) * 4, z: o.huella.z + Math.sin(q) * 4 }, r + 0.12);
        if (!m.destinoValido(a.nav.grilla, ap.x, ap.z, 0)) continue;
        a.nav.saltarA(ap.x, ap.z, 0, "quieto"); if (a.act) a.act.fase = "bajando"; else a.act = { tipo: "posar", fase: "bajando", hasta: 0, obj: o };
        return;
      }
    }
    a.nav.alto = 0; a.nav.estado = "quieto"; a.act = null; a.perchObj = null;                // sin hueco libre: baja en el sitio
    if (a.pend) { a.pend = false; this.dutyTarget(a); }
  }
  /** Destino de paseo: libre, alcanzable andando, lejos de donde ya van otros bots. */
  private pickDest(a: Actor, explorar = true) {
    const map = this.nav!;
    const evitar = [...this.actors.values()].filter(o => o !== a).map(o => ({ x: o.target?.x ?? o.nav.x, z: o.target?.z ?? o.nav.z, r: 1.1 }));
    if (this.entorno === "chiloe" && explorar && this.now >= a.nextExplore) {
      const destinations = a.nav.z > 7 ? TRAVESIAS_AUCAR.isla : TRAVESIAS_AUCAR.bosque;
      const start = Math.floor(a.nav.rng()*destinations.length);
      for (let k=0;k<destinations.length;k++) {
        const [x,z] = destinations[(start+k)%destinations.length];
        if (!map.destinoValido(a.nav.grilla,x,z,0) || evitar.some(o=>Math.hypot(o.x-x,o.z-z)<o.r)) continue;
        a.nextExplore = this.now + 28 + a.nav.rng()*24;
        return {x,z};
      }
      a.nextExplore = this.now + 5;
    }
    const rMundo = this.entorno === "pradera" ? 6.8 : this.entorno === "chiloe" ? 16.7 : 12.5;
    return map.destinoAlAzar(a.nav.grilla, a.nav.rng, a.nav, { min: 1.5, evitar, rMundo });
  }
  /** Llegó a donde iba: se queda en lo suyo (trabajar, dormir, regar, olfatear…) mirando hacia lo que corresponde. */
  private arrive(a: Actor, t: number) {
    a.walking = 0; a.rescue = false;
    if (a.detour) { a.detour = false; a.target = null; this.dutyTarget(a); return; }          // llegó al punto del desvío: reintenta su tarea
    a.target = null;
    if (a.faceTo) a.nav.mirarA(a.faceTo.x, a.faceTo.z);
    if (a.mode !== "free") { this.play(a, a.onArrive); return; }
    if (a.freeAnim === "posar") { a.freeAnim = null; this.subir(a); return; }
    this.play(a, a.freeAnim ?? "idle");
    if (a.freeAnim) { if (/water|work/.test(a.freeAnim)) this.navStats.riegos++; else if (a.freeAnim === "idle") this.navStats.olfateos++; a.busyUntil = t + a.hold; a.idleUntil = a.busyUntil + 0.5; if (/water|work/.test(a.freeAnim)) a.watering = a.busyUntil; }
    else a.idleUntil = t + 2 + Math.random() * 4;
    a.freeAnim = null; a.hold = 0; a.faceTo = null; a.gait = 1;
  }

  private canPlay(a: Actor, t: number) {
    return this.actors.get(a.bot.id) === a && a.mode === "free" && !a.dropping && !a.rescue && !a.freeAnim && !a.act && !a.pend
      && a.nav.estado !== "posado" && !a.nav.enAire && t >= a.busyUntil && (!a.bot.idleAnim || a.bot.idleAnim === "auto") && a.bot.id !== this.selected;
  }

  private inFauna(a: Actor) {
    const f = this.faunaAction;
    return !!f && (f.actor === a || (f.kind === "pet" && f.partner === a));
  }

  private stopFauna() {
    const f = this.faunaAction;
    if (!f) return;
    this.faunaAction = null;
    if (f.kind === "prop") f.prop.mesh.position.copy(f.prop.home);
    const actors = f.kind === "pet" ? [f.actor, f.partner] : [f.actor];
    for (const a of actors) {
      if (this.actors.get(a.bot.id) !== a || a.mode !== "free") continue;
      a.target = null; a.arrived = false; a.gait = 1; a.busyUntil = this.now;
      a.nextFauna = Math.max(a.nextFauna, this.now + 8);
      a.idleUntil = this.now + 1.15; a.nav.detener(); this.play(a, "idle");
    }
  }

  private layoutFaunaProps(terrainChanged = false) {
    const visible = [...this.actors.values()].some(a => a.bot.kind === "mapache" && !!a.actions.lift);
    if (!visible) { for (const prop of this.faunaProps) prop.mesh.visible = false; return; }
    if (!this.nav) return;
    if (!this.faunaProps.length) { this.faunaProps = playProps(this.scene); terrainChanged = true; }
    const map = this.nav, grid = map.grilla(perfilDe("mapache"), false);
    const sites = [[-2.8,2.6], [1.8,2.5], [3.35,.75]];
    this.faunaProps.forEach((prop, i) => {
      if (terrainChanged) {
        const [x,z] = sites[i], p = map.libreCercano(grid,x,z);
        if (p) { prop.home.set(p.x,this.groundY(p.x,p.z),p.z); prop.mesh.position.copy(prop.home); }
      }
      prop.mesh.visible = true;
    });
  }

  private approachFauna(a: Actor, x: number, z: number, distance: number) {
    const from = Math.atan2(a.nav.z-z, a.nav.x-x);
    for (const offset of [0,.72,-.72,1.4,-1.4,2.2,-2.2,Math.PI]) {
      const px = x + Math.cos(from+offset)*distance, pz = z + Math.sin(from+offset)*distance;
      if (this.nav?.libre(a.nav.grilla,px,pz) && this.go(a,new THREE.Vector3(px,0,pz),true)) return true;
    }
    return false;
  }

  private startFauna(a: Actor, t: number) {
    const choice = a.faunaChoice++ % 3;
    if (choice === 0) {
      const d = this.nav ? this.pickDest(a,false) : null;
      if (!d || !this.go(a,new THREE.Vector3(d.x,0,d.z))) return false;
      a.uprightUntil = t + 5; a.gait = .67;
      return true;
    }
    if (choice === 2) {
      const partners = [...this.actors.values()].filter(o => o !== a && this.canPlay(o,t) && !this.inChase(o))
        .sort((u,v) => Number(u.bot.id === this.lastPetPartner) - Number(v.bot.id === this.lastPetPartner)
          || u.root.position.distanceToSquared(a.root.position) - v.root.position.distanceToSquared(a.root.position));
      for (const partner of partners) {
        const gap = a.nav.perfil.radio + partner.nav.perfil.radio + .23;
        if (!this.approachFauna(a,partner.nav.x,partner.nav.z,gap)) continue;
        partner.target = null; partner.nav.detener(); partner.busyUntil = t + 9; this.play(partner,"idle");
        this.lastPetPartner = partner.bot.id;
        this.faunaAction = { kind:"pet", actor:a, partner, phase:"approach", until:t+9 };
        return true;
      }
    }
    for (let i=0; i<this.faunaProps.length; i++) {
      const prop = this.faunaProps[(i+Math.floor(a.faunaChoice/3))%this.faunaProps.length];
      if (!prop.mesh.visible || !this.approachFauna(a,prop.home.x,prop.home.z,.55)) continue;
      this.faunaAction = { kind:"prop", actor:a, prop, phase:"approach", back:false, start:t, until:t+10, from:prop.home.clone(), to:prop.home.clone() };
      return true;
    }
    return false;
  }

  private propPose(f: Extract<FaunaAction, {kind:"prop"}>, phase: "scan" | "lift" | "place", t: number, duration: number) {
    const a = f.actor;
    a.target = null; a.nav.detener(); a.busyUntil = t + duration;
    const p = phase === "place" ? f.to : f.from;
    a.nav.mirarA(p.x,p.z);
    f.phase = phase; f.start = t; f.until = a.busyUntil;
    this.play(a,phase,.16);
  }

  private updateFauna(t: number) {
    if (this.reduced) { this.stopFauna(); return; }
    const f = this.faunaAction;
    if (!f) {
      for (const a of this.actors.values()) {
        if (a.bot.kind !== "mapache" || !a.actions.upright || t < a.nextFauna || !this.canPlay(a,t) || this.inChase(a)) continue;
        a.nextFauna = t + (this.startFauna(a,t) ? 16 + a.nav.rng()*11 : 4);
        break;
      }
      return;
    }
    const a = f.actor;
    const unavailable = (o: Actor) => this.actors.get(o.bot.id) !== o || o.mode !== "free" || o.rescue
      || (o.bot.idleAnim !== undefined && o.bot.idleAnim !== "auto");
    if (unavailable(a) || (f.kind === "pet" && unavailable(f.partner))) { this.stopFauna(); return; }
    if (f.kind === "pet") {
      if (t >= f.until) { this.stopFauna(); return; }
      if (f.phase === "approach" && a.arrived) {
        a.arrived = false; a.target = null; a.nav.detener();
        if (a.root.position.distanceTo(f.partner.root.position) > 1.35) { this.stopFauna(); return; }
        a.nav.mirarA(f.partner.nav.x,f.partner.nav.z);
        f.partner.nav.mirarA(a.nav.x,a.nav.z);
        f.phase = "pet"; f.until = t + 2.08; a.busyUntil = f.partner.busyUntil = f.until;
        this.play(a,"pet",.13);
      }
      return;
    }

    if (f.phase === "lift" || f.phase === "carry" || f.phase === "place") {
      const hand = a.model.getObjectByName("Carga");
      if (!hand) { this.stopFauna(); return; }
      hand.getWorldPosition(this.faunaHand);
      const blend = THREE.MathUtils.smoothstep((t-f.start)/(f.until-f.start),.18,.85);
      if (f.phase === "lift") f.prop.mesh.position.copy(f.from).lerp(this.faunaHand,blend);
      else if (f.phase === "carry") f.prop.mesh.position.copy(this.faunaHand);
      else f.prop.mesh.position.copy(this.faunaHand).lerp(f.to,blend);
    }
    if (f.phase === "approach" || f.phase === "carry") {
      if (!a.arrived) { if (t >= f.until) this.stopFauna(); return; }
      a.arrived = false;
      const dest = f.phase === "approach" ? f.from : f.to;
      if (Math.hypot(a.nav.x-dest.x,a.nav.z-dest.z) > 1.45) { this.stopFauna(); return; }
      if (f.phase === "approach") this.propPose(f,"scan",t,1.7);
      else this.propPose(f,"place",t,1.1);
      return;
    }
    if (t < f.until) return;
    if (f.phase === "scan" || f.phase === "pause") { this.propPose(f,"lift",t,1.1); return; }
    if (f.phase === "lift") {
      const d = f.back ? f.prop.home : this.propDestination(a);
      if (!d || !this.approachFauna(a,d.x,d.z,.55)) { this.stopFauna(); return; }
      f.to = d.clone(); f.phase = "carry"; f.start = t; f.until = t + 11; a.gait = .64;
      return;
    }
    if (f.back) { this.stopFauna(); return; }
    f.prop.mesh.position.copy(f.to);
    f.from = f.to.clone(); f.back = true; f.phase = "pause"; f.start = t; f.until = t+5;
    a.busyUntil = f.until; this.play(a,"idle");
  }

  private propDestination(a: Actor) {
    if (!this.nav) return null;
    const d = this.nav.destinoAlAzar(a.nav.grilla,a.nav.rng,a.nav,{min:1.4,max:3.5});
    return d ? new THREE.Vector3(d.x,this.groundY(d.x,d.z),d.z) : null;
  }

  private inChase(a: Actor) { return this.chase?.chaser === a || this.chase?.fleer === a; }

  private hideFox(fox: Actor, viewer: { x: number; z: number }) {
    if (!fox.actions.hide || !this.nav) return false;
    const cover = this.nav.solidos.filter(o => o.alto >= .45).sort((a,b) =>
      Math.hypot(a.huella.x-fox.nav.x,a.huella.z-fox.nav.z) - Math.hypot(b.huella.x-fox.nav.x,b.huella.z-fox.nav.z));
    for (const obj of cover.slice(0,8)) {
      const h = obj.huella, x = h.x + (h.x-viewer.x), z = h.z + (h.z-viewer.z);
      const pos = acercamiento(obj,{x,z},fox.nav.perfil.radio+.27);
      if (!this.nav.destinoValido(fox.nav.grilla,pos.x,pos.z,0) || !this.go(fox,new THREE.Vector3(pos.x,0,pos.z),true)) continue;
      fox.busyUntil = this.now; fox.gait = 1.8; fox.freeAnim = "hide"; fox.hold = 3.5;
      fox.faceTo = new THREE.Vector3(viewer.x,0,viewer.z);
      return true;
    }
    return false;
  }

  /** De vez en cuando dos bots libres se persiguen un rato; el que huye esquiva y el otro lo sigue. */
  private updateChase(t: number) {
    const c = this.chase, V = (x: number, z: number) => new THREE.Vector3(x, 0, z);
    if (!c) {
      if (t < this.nextChase) return;
      this.nextChase = t + 30 + Math.random() * 50;
      if (this.reduced) return;
      const ok = (a: Actor) => this.canPlay(a,t) && !this.inFauna(a);
      const all = [...this.actors.values()], dogs = all.filter(a => a.bot.kind === "samoyedo" && ok(a)), cats = all.filter(a => a.bot.kind === "gata" && ok(a));
      const fox = all.find(a => a.bot.kind === "zorro" && ok(a));
      const companions = [...dogs,...cats].filter(a => !fox || Math.hypot(a.nav.x-fox.nav.x,a.nav.z-fox.nav.z) > .9);
      let chaser: Actor, fleer: Actor;
      if (fox && companions.length) {
        chaser = companions.find(a => a.bot.id !== this.lastFoxPartner) ?? companions[0];
        fleer = fox; this.lastFoxPartner = chaser.bot.id;
        this.nextChase = t + 24 + fox.nav.rng()*19;
      } else {
        if (!dogs.length || !cats.length) { this.nextChase = t + 8; return; }
        const dog = dogs[Math.floor(Math.random()*dogs.length)], cat = cats[Math.floor(Math.random()*cats.length)];
        [chaser,fleer] = Math.random() < .65 ? [dog,cat] : [cat,dog];
      }
      fleer.gait = 1.9; chaser.gait = (fleer.speed * fleer.gait * 1.07) / chaser.speed;     // el que persigue es apenas más rápido
      this.chase = { chaser, fleer, until: t + 9 + Math.random() * 5, fleeAt: 0, planAt: 0 };
      return;
    }
    const { chaser, fleer } = c, cp = chaser.root.position, fp = fleer.root.position;
    const alive = [chaser, fleer].every(a => this.actors.get(a.bot.id) === a && a.mode === "free" && !a.rescue && !a.act && !this.inFauna(a));
    const d = Math.hypot(cp.x - fp.x, cp.z - fp.z);
    if (!alive || this.reduced || t > c.until || d < 0.8) {
      for (const a of [chaser, fleer]) { a.gait = 1; if (a.mode === "free") { a.target = null; a.nav.detener(); a.busyUntil = t + 2.2; a.idleUntil = t + 2.4; } }
      if (alive) { this.play(chaser, "celebrate"); this.play(fleer, fleer.actions.wave ? "wave" : "idle"); fleer.nav.mirarA(cp.x, cp.z); }
      this.chase = null;
      if (alive && !this.reduced && fleer.bot.kind === "zorro") this.hideFox(fleer,chaser.nav);
      return;
    }
    if (t > c.planAt) { c.planAt = t + 0.4; if (!this.go(chaser, V(fp.x, fp.z), false)) c.until = 0; }          // el camino se vuelve a pensar cada 0,4 s, no cada cuadro
    if (t > c.fleeAt || !fleer.target) {
      c.fleeAt = t + 1.0;
      const away = Math.atan2(fp.z - cp.z, fp.x - cp.x);
      for (const off of [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2, Math.PI]) {
        const tx = fp.x + Math.cos(away + off * fleer.side) * 3.4, tz = fp.z + Math.sin(away + off * fleer.side) * 3.4;
        if (this.nav!.destinoValido(fleer.nav.grilla, tx, tz, 1) && Math.hypot(tx, tz) < 7 && this.go(fleer, V(tx, tz), false)) break;
      }
    }
  }

  /** Un paso de la lógica (sin dibujar): también lo usa `simulate`. */
  update(dt: number) {
    this.now += dt;
    const t = this.now, vec = this.vecinos; vec.length = 0;
    for (const o of this.actors.values()) vec.push({ id: o.bot.id, x: o.nav.x, z: o.nav.z, vx: o.nav.vx, vz: o.nav.vz, r: o.nav.perfil.radio });
    for (const a of this.actors.values()) {
      a.mixer.update(dt);
      const p = a.root.position, nav = a.nav, gy = this.groundY(p.x, p.z);
      if (a.dropping) {
        a.vy -= 20 * dt; p.y += a.vy * dt;
        if (p.y <= gy) { p.y = gy; a.gy = gy; a.dropping = false; nav.x = p.x; nav.z = p.z; this.play(a, a.actions.wave ? "wave" : "celebrate"); a.busyUntil = t + 2; a.idleUntil = t + 2; if (a.bot.asleep) setTimeout(() => this.goSleep(a), 2000); }
        continue;
      }
      a.gy += (gy - a.gy) * Math.min(1, dt * 12);
      const inChase = this.inChase(a), inFauna = this.inFauna(a);
      // el caminante decide el paso (ruta, giro, separación, salto, atasco, desatasco); aquí solo se aplica
      nav.vel = a.speed * a.gait * (a.mode === "working" ? 1.5 : 1); nav.pausa = t < a.busyUntil;
      if (!a.target && nav.estado === "andando") nav.detener();                  // alguien le quitó el destino: se detiene
      nav.update(dt, vec.filter(v => v.id !== a.bot.id));
      p.x = nav.x; p.z = nav.z; p.y = a.gy + nav.alto;
      a.root.rotation.set(-nav.cabeceo, nav.yaw, nav.ladeo);
      const sc = a.model.scale; if (sc.y !== nav.sy || sc.x !== nav.sxz) sc.set(nav.sxz, nav.sy, nav.sxz);
      const st = nav.estado;
      if ((st === "andando" && !nav.pausa) || st === "rescate") {
        const f = this.faunaAction;
        const carrying = f?.kind === "prop" && f.actor === a && f.phase === "carry";
        const gait = carrying ? "carry" : a.uprightUntil > t ? "upright" : a.gait > 1.4 && a.actions.run ? "run" : "walk";
        this.play(a,gait,.15);
        if (a.current && (a.anim === "walk" || a.anim === "run")) a.current.timeScale = a.anim === "walk" && a.gait > 1.4 ? 1.7 : 1;
      } else if (st === "salto") this.play(a, a.actions.run ? "run" : "walk", 0.1);
      else if (st === "prep" || st === "aterriza" || st === "gesto") this.play(a, "idle", 0.1);
      if (st === "andando" && !nav.pausa) { a.walking += dt; if (a.walking > 25) { nav.detener(); a.arrived = true; } } else if (st !== "andando") a.walking = 0;   // 25 s caminando: da por llegado
      if (!inFauna && a.arrived) { a.arrived = false; if (!inChase) this.arrive(a, t); }
      if (a.act?.tipo === "posar" && a.act.fase === "arriba" && t > a.act.hasta && nav.estado === "posado") this.bajar(a);

      if (a.mode === "free" && !inChase && !inFauna && !a.target && !a.act && !a.pend && !a.rescue && nav.estado === "quieto" && t > a.idleUntil && t > a.busyUntil) {
        const fixed = a.bot.idleAnim && a.bot.idleAnim !== "auto" ? a.bot.idleAnim : null;
        if (fixed) { this.play(a, fixed); a.idleUntil = t + 5; }
        else if (a.bot.kind === "robot" && t > a.nextWater && (this.nav?.conUso("regar").length || this.waterSpots.length)) {                 // el bot riega un arbolito o arbusto
          if (this.nav?.conUso("regar").length) { if (!this.startAct(a, t, "regar")) a.nextWater = t + 8; else a.nextWater = t + 30 + Math.random() * 45; }
          else { const s = this.waterSpots[Math.floor(Math.random() * this.waterSpots.length)]; this.go(a, s.stand.clone(), true); a.faceTo = s.tree; a.freeAnim = a.actions.water ? "water" : "work"; a.hold = 5.5; a.nextWater = t + 30 + Math.random() * 45; }
        }
        else if (t > a.nextAct && (a.bot.kind === "samoyedo" || a.bot.kind === "gata") && Math.random() < 0.6) { a.nextAct = t + 18 + Math.random() * 30; if (!this.startAct(a, t, "gracia")) a.idleUntil = t + 0.2; }
        else if (a.bot.kind === "zorro" && !this.reduced && t > a.nextAct) {
          a.nextAct = t + 23 + a.nav.rng()*19;
          if (!this.hideFox(a,a.nav)) a.idleUntil = t + .25;
        }
        else if (Math.random() < 0.12 && a.actions.wave) { this.play(a, "wave"); a.idleUntil = t + 2.4; }
        else { const d = this.nav ? this.pickDest(a) : null; if (!d || !this.go(a, new THREE.Vector3(d.x, 0, d.z))) a.idleUntil = t + 0.3; else if (a.bot.kind === "zorro" && !this.reduced) a.gait = a.nav.rng() < .65 ? 1.78 : 1; }
      } else if (!a.target && t > a.busyUntil && a.mode !== "free" && nav.estado === "quieto" && a.anim !== a.onArrive) this.play(a, a.onArrive);

      if (a.watering > t && !this.reduced) {                            // chorrito de agua desde la mano hacia el arbolito
        a.emit -= dt;
        if (a.emit <= 0) {
          a.emit = 0.06;
          const dr = this.drops.find(x => x.life <= 0);
          if (dr) {
            const fx = Math.sin(nav.yaw), fz = Math.cos(nav.yaw);
            dr.m.position.set(p.x + fx * 0.42 + (Math.random() - 0.5) * 0.06, p.y + a.height * 0.5, p.z + fz * 0.42 + (Math.random() - 0.5) * 0.06);
            dr.v.set(fx * (0.7 + Math.random() * 0.4), 0.9 + Math.random() * 0.4, fz * (0.7 + Math.random() * 0.4)); dr.life = 0.75; dr.m.visible = true;
          }
        }
      }
    }
    for (const dr of this.drops) {
      if (dr.life <= 0) continue;
      dr.life -= dt; dr.v.y -= 6 * dt; dr.m.position.addScaledVector(dr.v, dt);
      if (dr.life <= 0 || dr.m.position.y < this.groundY(dr.m.position.x, dr.m.position.z)) { dr.life = 0; dr.m.visible = false; }
    }
    this.updateFauna(t);
    this.updateChase(t);
    if (this.navDbg) this.drawPaths();
  }

  private tick = () => {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (!this.frozen) this.update(dt);
    const t = this.now;
    if (this.entorno === "pradera") this.ambiente.mover(t, this.reduced);
    else this.paisajes.get(this.entorno)?.move(t-this.ambienteDesde, Date.now(), this.mareaHoras, this.reduced, this.night, this.floracionMin);
    const focus = this.actors.get(this.hover ?? this.selected ?? "");
    this.ring.visible = !!focus && !focus.dropping;
    if (focus) {
      const s = (this.hover ? 1.25 + Math.sin(t * 8) * 0.12 : 1 + Math.sin(t * 3) * 0.04) * (focus.bot.kind === "gata" ? 0.75 : 1);
      this.ring.position.set(focus.root.position.x, focus.root.position.y + 0.04, focus.root.position.z); this.ring.scale.setScalar(s);
    }
    for (const c of this.clouds.children) { c.position.x += c.userData.speed * dt; if (c.position.x > 80) c.position.x = -80; }
    this.particles.update(dt, t);
    if (this.salidas.length) this.animarSalidas(dt);
    this.controls.update();
    const cam = this.camera.position;
    const floor = Math.max(this.groundY(cam.x, cam.z), this.entorno === "pradera" ? -Infinity : this.waterY) + 0.9;       // la cámara nunca se mete bajo una colina
    if (cam.y < floor) cam.y = floor;
    const now = performance.now(), fdt = now - this.lastFrame; this.lastFrame = now;
    if (this.pixel) { this.warm = 0; this.slow = 0; this.pixel.render(this.scene, this.camera); }
    else if (this.bloomInfo.on) {
      if (!this.post) { const pr = this.renderer.getPixelRatio(); this.post = new BloomStage(this.renderer, this.scene, this.camera, this.viewport.width * pr, this.viewport.height * pr, on => this.setActorColor(on)); }
      this.post.set(this.theme.post[0], !!this.theme.actors?.overPost); this.post.render();
      // si el equipo no da abasto el brillo se apaga solo (se ignoran los primeros cuadros; los de una pestaña oculta no cuentan)
      if (this.bloomGuard && fdt < 250) {
        if (++this.warm > 40) { this.slow = fdt > 28 ? this.slow + 1 : Math.max(0, this.slow - 1); if (this.slow > 50) { this.bloomAuto = true; this.slow = 0; this.onLog("El brillo se apagó solo para mantener la fluidez. Puedes volver a encenderlo desde el selector de tema."); this.onBloom(this.bloomInfo); } }
      }
    } else { this.warm = 0; this.slow = 0; this.renderer.render(this.scene, this.camera); }
    this.layoutLabels();
    requestAnimationFrame(this.tick);
  };

  /** Mide la etiqueta (completa y compacta). Solo cuando cambió su contenido: leer tamaños obliga al navegador a calcular el diseño. */
  private measureChip(a: Actor) {
    const el = a.chip; if (!el.offsetWidth) return;                       // oculta (cajón abierto, detrás de la cámara): se mide después
    const was = el.classList.contains("mini");
    el.classList.remove("mini"); const h = el.offsetHeight, w = el.offsetWidth;
    el.classList.add("mini"); const hMini = el.offsetHeight, wMini = el.offsetWidth;
    el.classList.toggle("mini", was);
    a.chipSize = { w, h, wMini: Math.min(w, wMini), hMini: Math.min(h, hMini) }; a.chipK = el.dataset.k ?? "";
  }
  /** Que las etiquetas de bots cercanos no se encimen: la más cercana se queda; las demás se compactan y, si aún chocan, suben con un hilito hasta su bot. */
  private layoutLabels() {
    const { width, height } = this.viewport;
    const boxes: ChipBox[] = [], v = this.tmpV;
    for (const a of this.actors.values()) {
      const el = a.chip;
      if (a.torso) a.label.position.y = a.height + .1 + Math.max(0, -a.torso.rotation.x * .23);
      a.label.getWorldPosition(v);
      const depth = a.bot.id === (this.hover ?? this.pointerBot) ? -2 : a.bot.id === this.selected ? -1 : v.distanceTo(this.camera.position);
      v.project(this.camera);
      el.hidden = a.dropping || Math.abs(v.z) > 1 || !Number.isFinite(v.z);
      if (el.hidden || el.classList.contains("off")) { this.placeChip(a, 0, false); continue; }
      if (!a.chipSize || a.chipK !== (el.dataset.k ?? "")) this.measureChip(a);
      if (!a.chipSize) continue;

      // El canvas y la capa HTML comparten superficie. La posición normalizada
      // permanece alineada con WebGL aunque el webview escale los píxeles CSS.
      const x = v.x * 0.5 + 0.5, y = -v.y * 0.5 + 0.5;
      el.style.left = `${x * 100}%`;
      el.style.top = `${y * 100}%`;
      const { w, h, wMini, hMini } = a.chipSize;
      const cx = x * width, bottom = y * height;
      if (cx + w / 2 >= 0 && cx - w / 2 <= width && bottom >= 0 && bottom - h <= height) {
        boxes.push({ id: a.bot.id, cx, bottom, w, h, wMini, hMini, depth, wasMini: a.mini });
      } else {
        el.removeAttribute("data-crowded");
        this.placeChip(a, 0, false);
      }
    }
    // Evita que el apilado en un panel angosto mande un nombre lejos del bot.
    const placements = layoutChips(boxes, MAX_CHIP_LIFT);
    for (const { id } of boxes) {
      this.actors.get(id)!.chip.toggleAttribute("data-crowded", !placements.has(id));
    }
    let z = placements.size;
    for (const [id, p] of placements) {
      const a = this.actors.get(id)!;
      a.chip.style.zIndex = String(z--);
      this.placeChip(a, Math.round(p.dy), p.mini);
    }
  }
  private placeChip(a: Actor, dy: number, mini: boolean) {
    if (a.mini !== mini) { a.mini = mini; a.chip.classList.toggle("mini", mini); }
    if (a.lift !== dy) { a.lift = dy; a.chip.style.setProperty("--lift", `${-dy}px`); a.chip.classList.toggle("lifted", dy !== 0); }
  }

  private invalidateChipSizes() {
    for (const a of this.actors.values()) a.chipSize = null;
  }

  private resize() {
    const width = this.canvas.clientWidth, height = this.canvas.clientHeight;
    if (!width || !height) return;
    const ratio = Math.min(devicePixelRatio, 2);
    if (ratio !== this.renderer.getPixelRatio()) this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.viewport = { width, height };
    this.invalidateChipSizes();
    this.pixel?.resize(width, height);
    this.camera.aspect = width / height;
    this.camera.fov = this.camera.aspect < 0.9 ? 58 : this.camera.aspect < 1.3 ? 48 : 40;   // paneles angostos: abrir el lente para no perder la escena
    this.camera.updateProjectionMatrix();
    this.post?.resize(width * ratio, height * ratio);
  }
}
const MAX_CHIP_LIFT = 64;
const DOWN = new THREE.Vector3(0, -1, 0);
const hashStr = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) || 1; };
const HSPAN = 18, HSTEP = 0.4, HN = Math.round((HSPAN * 2) / HSTEP) + 1;     // grilla del mapa de alturas: ±18 m cada 40 cm
