// Empaqueta los modelos CC0 del kit de animación (media/models/{quaternius,kaykit}) desde los zips oficiales ya descomprimidos.
//   node scripts/empaquetar-modelos-kit.mjs <carpeta-ubc-godot-ue> <UAL1_Standard.glb> <UAL2_Standard.glb> <carpeta-kaykit>
// Qué hace (sin red, sin ejecutar nada de terceros: solo lee JSON y binarios):
//   · UBC (.gltf + .bin + .png sueltos) → GLB con SOLO las texturas de color base (sin normal ni rugosidad: el look del kit es toon y pesan 4 MB c/u).
//   · UAL1/UAL2 (.glb) y KayKit (.glb) se copian tal cual (ya traen todo embebido).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [ubc, ual1, ual2, kk] = process.argv.slice(2);
if (!ubc || !ual1 || !ual2 || !kk) { console.error("uso: node scripts/empaquetar-modelos-kit.mjs <ubc> <UAL1.glb> <UAL2.glb> <kaykit>"); process.exit(2); }
const pad4 = (n) => (n + 3) & ~3;

/** .gltf con buffer externo e imágenes sueltas → GLB con solo las texturas baseColor embebidas. */
function gltfAGlb(archivoGltf) {
  const dir = path.dirname(archivoGltf), j = JSON.parse(fs.readFileSync(archivoGltf, "utf8"));
  if (j.buffers.length !== 1 || !j.buffers[0].uri) throw new Error("se esperaba un único buffer externo");
  const bin = fs.readFileSync(path.join(dir, decodeURIComponent(j.buffers[0].uri)));
  // texturas que se quedan: las de color base
  const usadas = new Set();
  for (const m of j.materials ?? []) {
    delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture;
    const p = m.pbrMetallicRoughness ?? {}; delete p.metallicRoughnessTexture;
    if (p.baseColorTexture) usadas.add(p.baseColorTexture.index);
  }
  const texNueva = new Map(), imgNueva = new Map(), texturas = [], imagenes = [], vistas = j.bufferViews.slice(), trozos = [bin];
  let largo = pad4(bin.length);
  for (const ti of [...usadas].sort((a, b) => a - b)) {
    const t = j.textures[ti];
    if (!imgNueva.has(t.source)) {
      const im = j.images[t.source], png = fs.readFileSync(path.join(dir, decodeURIComponent(im.uri)));
      trozos.push(Buffer.alloc(largo - trozos.reduce((n, b) => n + b.length, 0)));      // relleno a 4
      vistas.push({ buffer: 0, byteOffset: largo, byteLength: png.length });
      trozos.push(png); largo = pad4(largo + png.length);
      imgNueva.set(t.source, imagenes.length); imagenes.push({ name: im.name ?? path.basename(im.uri, ".png"), mimeType: "image/png", bufferView: vistas.length - 1 });
    }
    texNueva.set(ti, texturas.length); texturas.push({ ...t, source: imgNueva.get(t.source) });
  }
  for (const m of j.materials ?? []) { const p = m.pbrMetallicRoughness; if (p?.baseColorTexture) p.baseColorTexture.index = texNueva.get(p.baseColorTexture.index); }
  j.textures = texturas; j.images = imagenes; j.bufferViews = vistas;
  const cuerpo = Buffer.concat([...trozos, Buffer.alloc(largo - trozos.reduce((n, b) => n + b.length, 0))]);
  j.buffers = [{ byteLength: cuerpo.length }];
  let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length) - js.length, 0x20)]);
  const h = Buffer.alloc(12); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + cuerpo.length, 8);
  const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.writeUInt32LE(0x4e4f534a, 4);
  const c2 = Buffer.alloc(8); c2.writeUInt32LE(cuerpo.length, 0); c2.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([h, c1, js, c2, cuerpo]);
}

const Q = path.join(raiz, "media", "models", "quaternius"), K = path.join(raiz, "media", "models", "kaykit");
fs.mkdirSync(Q, { recursive: true }); fs.mkdirSync(K, { recursive: true });
const out = [];
const guardar = (f, b) => { fs.writeFileSync(f, b); out.push(`${path.relative(raiz, f)}  ${(b.length / 1048576).toFixed(2)} MB`); };
guardar(path.join(Q, "hombre.glb"), gltfAGlb(path.join(ubc, "Superhero_Male_FullBody.gltf")));
guardar(path.join(Q, "mujer.glb"), gltfAGlb(path.join(ubc, "Superhero_Female_FullBody.gltf")));
guardar(path.join(Q, "animaciones.glb"), fs.readFileSync(ual1));
guardar(path.join(Q, "animaciones2.glb"), fs.readFileSync(ual2));
for (const [de, a] of [["Knight.glb", "caballero.glb"], ["Mage.glb", "maga.glb"], ["Rogue.glb", "picara.glb"], ["Rig_Medium_MovementBasic.glb", "animaciones-movimiento.glb"], ["Rig_Medium_General.glb", "animaciones-general.glb"]]) guardar(path.join(K, a), fs.readFileSync(path.join(kk, de)));
console.log(out.join("\n"));
