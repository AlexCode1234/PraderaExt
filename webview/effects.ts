/**
 * Efectos del mundo que dependen del tema: partículas baratas (hojas, nieve, pétalos, motas) y brillo (bloom) opcional.
 * Nada de geometría nueva: las partículas son un solo THREE.Points de hasta 300 puntos; el brillo es un pase extra que el mundo apaga
 * solo si los cuadros caen o si la persona pidió menos movimiento (prefers-reduced-motion).
 */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import type { ThemeParticles, ThemePost } from "../src/types";

const MAX = 300;
const SPREAD = 14, TOP = 12;

/** Sprite de 32 px dibujado en un canvas (sin archivos). */
function sprite(kind: ThemeParticles["kind"]): THREE.Texture {
  const c = document.createElement("canvas"); c.width = c.height = 32;
  const g = c.getContext("2d")!; g.fillStyle = "#fff";
  if (kind === "nieve" || kind === "motas") {
    const r = g.createRadialGradient(16, 16, 1, 16, 16, 15); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(kind === "motas" ? 0.3 : 0.55, "rgba(255,255,255,.9)"); r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r; g.fillRect(0, 0, 32, 32);
  } else if (kind === "petalos") {
    g.translate(16, 16); g.rotate(-0.6); g.beginPath(); g.ellipse(0, 0, 13, 7, 0, 0, Math.PI * 2); g.fill();
  } else {
    g.translate(16, 16); g.rotate(0.7); g.beginPath(); g.moveTo(-14, 0); g.quadraticCurveTo(0, -11, 14, 0); g.quadraticCurveTo(0, 11, -14, 0); g.fill();
    g.strokeStyle = "rgba(0,0,0,.25)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-12, 0); g.lineTo(11, 0); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class ParticleField {
  private geo = new THREE.BufferGeometry();
  private pos = new Float32Array(MAX * 3); private col = new Float32Array(MAX * 3); private spd = new Float32Array(MAX); private ph = new Float32Array(MAX);
  private mat = new THREE.PointsMaterial({ size: 0.15, sizeAttenuation: true, vertexColors: true, transparent: true, depthWrite: false, fog: false, alphaTest: 0.02 });
  readonly points: THREE.Points;
  private cfg: ThemeParticles | null = null; private count = 0; private kind: ThemeParticles["kind"] = "none";
  private maps = new Map<string, THREE.Texture>();
  constructor(scene: THREE.Scene) {
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); this.geo.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(this.geo, this.mat); this.points.frustumCulled = false; this.points.visible = false; this.points.renderOrder = 3; scene.add(this.points);
  }
  /** `still` = movimiento reducido: no hay partículas. */
  configure(p: ThemeParticles, still: boolean) {
    this.cfg = p; this.kind = p.kind;
    this.count = still || p.kind === "none" ? 0 : Math.min(MAX, Math.max(0, Math.round(p.count)));
    this.points.visible = this.count > 0;
    if (!this.count) return;
    let map = this.maps.get(p.kind); if (!map) { map = sprite(p.kind); this.maps.set(p.kind, map); }
    this.mat.map = map; this.mat.size = p.size * 0.034; this.mat.blending = p.kind === "motas" ? THREE.AdditiveBlending : THREE.NormalBlending; this.mat.needsUpdate = true;
    const cols = (p.colors.length ? p.colors : ["#ffffff"]).map(c => new THREE.Color(c));
    for (let i = 0; i < MAX; i++) {
      const c = cols[i % cols.length]; this.col.set([c.r, c.g, c.b], i * 3);
      this.pos.set([(Math.random() * 2 - 1) * SPREAD, Math.random() * TOP, (Math.random() * 2 - 1) * SPREAD], i * 3);
      this.spd[i] = 0.6 + Math.random() * 0.8; this.ph[i] = Math.random() * 6.283;
    }
    this.geo.setDrawRange(0, this.count);
    (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true; (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
  update(dt: number, t: number) {
    if (!this.count || !this.cfg) return;
    const { fall, sway } = this.cfg, p = this.pos, k = this.kind;
    for (let i = 0; i < this.count; i++) {
      const o = i * 3, ph = this.ph[i];
      p[o + 1] -= fall * this.spd[i] * dt * (k === "hojas" ? 0.9 + Math.sin(t * 1.3 + ph) * 0.4 : 1);
      p[o] += Math.sin(t * 0.7 + ph) * sway * dt * (k === "nieve" ? 0.5 : 1);
      p[o + 2] += Math.cos(t * 0.6 + ph * 1.3) * sway * dt * 0.7;
      if (k === "motas") p[o + 1] += Math.sin(t * 0.9 + ph) * 0.12 * dt;
      if (p[o + 1] < 0.05) { p[o] = (Math.random() * 2 - 1) * SPREAD; p[o + 1] = TOP; p[o + 2] = (Math.random() * 2 - 1) * SPREAD; }
      else if (p[o + 1] > TOP + 0.5) p[o + 1] = 0.3;
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
  get active() { return this.count; }
}

/** Capa donde viven los bots para poder dibujarlos en un pase aparte (después del brillo). */
export const ACTOR_LAYER = 1;
/** Pase de escena con un par de ganchos: capa propia de la cámara, antes/después y sombras congeladas (se reutilizan las del pase anterior). */
class ScenePass extends RenderPass {
  constructor(scene: THREE.Scene, camera: THREE.Camera, private o: { layer?: number; before?: () => void; after?: () => void; frozenShadow?: boolean }) { super(scene, camera); }
  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, dt: number, mask: boolean) {
    const cam = this.camera as THREE.Camera, old = cam.layers.mask, auto = renderer.shadowMap.autoUpdate;
    if (this.o.layer !== undefined) cam.layers.set(this.o.layer);
    if (this.o.frozenShadow) renderer.shadowMap.autoUpdate = false;
    this.o.before?.();
    super.render(renderer, writeBuffer, readBuffer, dt, mask);
    this.o.after?.();
    cam.layers.mask = old; renderer.shadowMap.autoUpdate = auto;
  }
}

/**
 * Brillo (bloom) a pantalla completa: un EffectComposer que se crea la primera vez que hace falta.
 * Con `actorsOver` los bots se dibujan DESPUÉS del brillo: primero el mundo (los bots solo escriben profundidad y sombra, sin color), luego el
 * resplandor, y por último los bots encima con su propio color y contorno. Así el halo del mundo nunca los baña ni los vuelve translúcidos.
 */
export class BloomStage {
  private composer: EffectComposer; private bloom: UnrealBloomPass; private actors: ScenePass; private over = false;
  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, w: number, h: number, private colorWrite: (on: boolean) => void) {
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new ScenePass(scene, camera, { before: () => { if (this.over) this.colorWrite(false); }, after: () => { if (this.over) this.colorWrite(true); } }));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.8, 0.5, 0.3);
    this.composer.addPass(this.bloom);
    this.actors = new ScenePass(scene, camera, { layer: ACTOR_LAYER, frozenShadow: true }); this.actors.clear = false; this.actors.enabled = false;
    this.composer.addPass(this.actors); this.composer.addPass(new OutputPass());
  }
  set(p: ThemePost, actorsOver = false) {
    this.bloom.strength = p.strength; this.bloom.radius = p.radius; this.bloom.threshold = p.threshold;
    this.over = actorsOver; this.actors.enabled = actorsOver;
  }
  resize(w: number, h: number) { this.composer.setSize(w, h); }
  render() { this.composer.render(); }
  dispose() { this.composer.dispose(); }
}
