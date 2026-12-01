"""
Pradera - icono de la extension (samoyedo Lia de frente sobre badge verde pradera).
Uso:  blender -b --factory-startup -P blender/icono.py
Salida: media/icon.png (256) y media/icon-512.png. Render 1024 RGBA del glb + composicion con numpy
(degrade, esquinas redondeadas, contorno oscuro del perro, sombra), reducido por promedio (supermuestreo).
Variables: PRADERA_ICON_DEBUG=1 deja ademas el render crudo en blender/previews/icono_raw.png.
"""
import bpy, math, os
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
GLB = os.path.join(ROOT, "media", "models", "samoyedo.glb")
N = 1024


def hexc(h):
    h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], dtype=np.float32)


# ------------------------------------------------------------------ render del perro (RGBA, fondo transparente)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
sc = bpy.context.scene
for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT', 'BLENDER_WORKBENCH'):
    try:
        sc.render.engine = eng; break
    except TypeError:
        continue
sc.render.resolution_x = sc.render.resolution_y = N
sc.render.film_transparent = True
sc.render.image_settings.file_format = 'PNG'
sc.render.image_settings.color_mode = 'RGBA'
sc.view_settings.view_transform = 'Standard'
try:
    sc.eevee.taa_render_samples = 32
except Exception:
    pass
w = bpy.data.worlds.new("W"); sc.world = w
try:
    w.use_nodes = True
except Exception:
    pass
bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs['Color'].default_value = (0.80, 0.84, 0.95, 1); bg.inputs["Strength"].default_value = 0.55
# luz frontal suave, un poco desde arriba-izquierda para que se lean las facetas
sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", 'SUN'))
sun.data.energy = 1.5; sun.data.angle = 0.35
sun.rotation_euler = (math.radians(62), math.radians(0), math.radians(200))   # apunta hacia -Y (cara) desde +Y/arriba, leve izq
sc.collection.objects.link(sun)
for m in bpy.data.materials:                      # vista plana, sin especular (como el resto de previews)
    if m.node_tree:
        for n in m.node_tree.nodes:
            if n.type == 'BSDF_PRINCIPLED':
                for k in ('Specular IOR Level', 'Specular'):
                    if k in n.inputs:
                        n.inputs[k].default_value = 0.0
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
ad = arm.animation_data
if ad:
    for t in list(ad.nla_tracks):
        ad.nla_tracks.remove(t)                   # pose de reposo (idle limpio)
# la cola enrollada asoma sobre la cabeza en vista frontal y ensucia el encuadre: se quita (solo en este render)
import bmesh
for ob in [o for o in bpy.data.objects if o.type == 'MESH']:
    vg = ob.vertex_groups.get("tail")
    if not vg:
        continue
    bm = bmesh.new(); bm.from_mesh(ob.data); lay = bm.verts.layers.deform.verify()
    kill = [v for v in bm.verts if v[lay].get(vg.index, 0) > 0.5]
    bmesh.ops.delete(bm, geom=kill, context='VERTS'); bm.to_mesh(ob.data); bm.free()
    print("cola: vertices quitados", len(kill))
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam")); sc.collection.objects.link(cam)
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 1.2
tgt = Vector((0, 0.6, 0.74)); cam.location = tgt + Vector((0, 4.0, 0.0))
cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
cam.data.clip_end = 50
sc.camera = cam
raw = os.path.join(ROOT, "blender", "previews", "icono_raw.png") if os.environ.get("PRADERA_ICON_DEBUG") else os.path.join(bpy.app.tempdir or ROOT, "icono_raw.png")
sc.render.filepath = raw
bpy.ops.render.render(write_still=True)
img = bpy.data.images.load(raw)
dog = np.empty(N * N * 4, dtype=np.float32); img.pixels.foreach_get(dog)
dog = dog.reshape(N, N, 4)                         # origen abajo-izq, igual que las coordenadas de abajo
a = dog[..., 3]
rgb = np.where(a[..., None] > 1e-4, dog[..., :3] / np.maximum(a[..., None], 1e-4), 0)   # des-premultiplicar

# ------------------------------------------------------------------ badge: cuadrado redondeado con degrade verde pradera
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
R, M = 0.22 * N, 0.0
cx = np.abs(xx + 0.5 - N / 2) - (N / 2 - R); cy = np.abs(yy + 0.5 - N / 2) - (N / 2 - R)
sd = np.hypot(np.maximum(cx, 0), np.maximum(cy, 0)) + np.minimum(np.maximum(cx, cy), 0) - R   # distancia con signo
badge_a = np.clip(0.5 - sd, 0, 1)
t = (1 - (yy + 0.5) / N) * 0.8 + (xx + 0.5) / N * 0.2           # 0 arriba -> 1 abajo (y crece hacia arriba)
top, bot = hexc("#D6F2B8"), hexc("#7FCB86")
col = top * (1 - t[..., None]) + bot * t[..., None]
# halo claro detras de la cabeza para separar el blanco del fondo
halo = np.exp(-(((xx - N / 2) / (0.42 * N)) ** 2 + ((yy - 0.52 * N) / (0.40 * N)) ** 2))
col = col * (1 - 0.18 * halo[..., None]) + hexc("#BFE8A8") * 0.18 * halo[..., None]


def shift(m, dx, dy):
    # desplazamiento SIN envolver (np.roll pegaba el contorno de los pies en el borde superior)
    o = np.zeros_like(m)
    ys, yd = (slice(0, N - dy), slice(dy, N)) if dy >= 0 else (slice(-dy, N), slice(0, N + dy))
    xs, xd = (slice(0, N - dx), slice(dx, N)) if dx >= 0 else (slice(-dx, N), slice(0, N + dx))
    o[yd, xd] = m[ys, xs]
    return o


def dilate(m, r):
    out = m.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            if dx * dx + dy * dy <= r * r:
                out = np.maximum(out, shift(m, dx, dy))
    return out


# sombra suave (elipse de contacto + sombra proyectada del perro)
sh = dilate((a > 0.5).astype(np.float32), 14)
for _ in range(3):
    sh = (sh + shift(sh, 6, 0) + shift(sh, -6, 0) + shift(sh, 0, 6) + shift(sh, 0, -6)) / 5
sh = shift(sh, 0, -16) * 0.26
col = col * (1 - sh[..., None]) + hexc("#2F6B4A") * sh[..., None]
# contorno oscuro (lavanda-gris del mismo estilo), ~9 px a 1024 => ~2 px a 256
solid = (a > 0.5).astype(np.float32)
ol = np.clip(dilate(solid, 9) - solid, 0, 1)
ol = np.clip((ol * 1.0 + 0), 0, 1)
col = col * (1 - ol[..., None]) + hexc("#4A4160") * ol[..., None]
# perro encima
col = col * (1 - a[..., None]) + rgb * a[..., None]
out = np.concatenate([col, badge_a[..., None]], axis=2)


def save(arr, size, path):
    k = N // size
    d = arr.reshape(size, k, size, k, 4)
    d = (d * np.concatenate([d[..., 3:4]] * 3 + [np.ones_like(d[..., 3:4])], axis=-1)).sum((1, 3)) / (k * k)   # premultiplicado
    al = d[..., 3:4]
    d[..., :3] = np.where(al > 1e-5, d[..., :3] / np.maximum(al, 1e-5), 0)
    im = bpy.data.images.new(os.path.basename(path), size, size, alpha=True)
    im.colorspace_settings.name = 'sRGB'
    im.pixels.foreach_set(np.clip(d, 0, 1).astype(np.float32).ravel())
    im.filepath_raw = path; im.file_format = 'PNG'; im.save()
    print("->", path, os.path.getsize(path), "bytes")


save(out, 512, os.path.join(ROOT, "media", "icon-512.png"))
save(out, 256, os.path.join(ROOT, "media", "icon.png"))
