/**
 * Modo de render «pixel» (declarado por el tema en world.render): la escena se dibuja a baja resolución y se amplía sin suavizado
 * (vecino más cercano), con paleta cerrada y tramado ordenado. Solo el lienzo 3D se pixela: las etiquetas y la interfaz son HTML y siguen nítidas.
 * La matemática de la paleta y del tramado es la de src/themeRender.ts (probada); aquí vive su versión en shader.
 */
import * as THREE from "three";
import type { ThemeRender } from "../src/types";
import { paletteRgb, lowRes } from "../src/themeRender";
import { MAX_PALETTE } from "../src/theme";

const FRAG = `
precision highp float;
uniform sampler2D tex; uniform vec3 pal[${MAX_PALETTE}]; uniform int n; uniform float dither; uniform vec2 low;
varying vec2 vUv;
const float B[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
vec3 toSrgb(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main(){
  vec3 c = toSrgb(texture2D(tex, vUv).rgb);
  if (n > 0) {
    vec2 p = floor(vUv * low);
    int bi = int(mod(p.y, 4.0)) * 4 + int(mod(p.x, 4.0));
    float o = ((B[bi] + 0.5) / 16.0 - 0.5) * dither * 0.25;
    vec3 q = c + vec3(o);
    float bd = 1e9; vec3 best = c;
    for (int i = 0; i < ${MAX_PALETTE}; i++) {
      if (i >= n) break;
      vec3 d = q - pal[i];
      float dd = d.r * d.r * 0.3 + d.g * d.g * 0.59 + d.b * d.b * 0.11;
      if (dd < bd) { bd = dd; best = pal[i]; }
    }
    c = best;
  }
  gl_FragColor = vec4(c, 1.0);
}`;

export class PixelStage {
  private rt: THREE.WebGLRenderTarget;
  private mat: THREE.ShaderMaterial;
  private quad: THREE.Mesh; private scn = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private cfg: ThemeRender; private w = 1; private h = 1;
  constructor(private renderer: THREE.WebGLRenderer, cfg: ThemeRender, w: number, h: number) {
    this.cfg = cfg;
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, samples: 0 });
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tex: { value: this.rt.texture }, pal: { value: Array.from({ length: MAX_PALETTE }, () => new THREE.Vector3()) }, n: { value: 0 }, dither: { value: 0 }, low: { value: new THREE.Vector2(1, 1) } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: FRAG, depthTest: false, depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false; this.scn.add(this.quad);
    this.set(cfg); this.resize(w, h);
  }
  /** Tamaño del lienzo en píxeles CSS. */
  resize(w: number, h: number) {
    this.w = w; this.h = h;
    const l = lowRes(w, h, this.cfg.pixel);
    this.rt.setSize(l.w, l.h); this.mat.uniforms.low.value.set(l.w, l.h);
  }
  set(cfg: ThemeRender) {
    const changed = cfg.pixel !== this.cfg.pixel; this.cfg = cfg;
    const pal = paletteRgb(cfg.palette).slice(0, MAX_PALETTE), u = this.mat.uniforms;
    (u.pal.value as THREE.Vector3[]).forEach((v, i) => { const c = pal[i]; v.set(c ? c[0] / 255 : 0, c ? c[1] / 255 : 0, c ? c[2] / 255 : 0); });
    u.n.value = pal.length; u.dither.value = cfg.dither;
    if (changed) this.resize(this.w, this.h);
  }
  render(scene: THREE.Scene, camera: THREE.Camera) {
    const r = this.renderer;
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, camera);
    r.setRenderTarget(null); r.render(this.scn, this.cam);
  }
  dispose() { this.rt.dispose(); this.mat.dispose(); (this.quad.geometry as THREE.BufferGeometry).dispose(); }
}
