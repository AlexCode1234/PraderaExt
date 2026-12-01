"""
Pradera - generador procedural de personajes riggeados y escenario (Blender bpy).
Uso:  blender -b --factory-startup -P blender/gen.py
Salida: media/models/{samoyedo,gata,robot,scene}.glb  +  blender/previews/*.png
Estilo: anime low-poly facetado, pastel, chibi. Colores planos por material, sin UV/texturas.
Contrato (three.js): personajes miran +Y, pies en Z=0, 1 mesh + 1 armature, clips NLA
idle/walk/work/sleep/celebrate/wave; materiales tint_* (recoloreables) y glow_* (emisivos).
Escena: objeto "Terrain", empties anchor_* y block_* (escala = radio en m).
Variables de entorno: PRADERA_PREVIEW=0 omite renders; PRADERA_VERIFY=0 omite reimport.
"""
import bpy, bmesh, math, random, os, sys, json
from mathutils import Matrix, Vector, Euler, noise

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "media", "models")
PREV = os.path.join(HERE, "previews")
FPS = 24
PI = math.pi
os.makedirs(OUT, exist_ok=True)
os.makedirs(PREV, exist_ok=True)


# ---------------------------------------------------------------- utilidades
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS


def srgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)


def mat(name, hexcol, glow=False):
    """Material de color plano. glow=True -> emisivo del mismo color (glTF emissive)."""
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    col = srgb(hexcol)
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Roughness'].default_value = 1.0
    b.inputs['Metallic'].default_value = 0.0
    for k in ('Specular IOR Level', 'Specular'):
        if k in b.inputs:
            b.inputs[k].default_value = 0.0
    if glow:
        b.inputs['Emission Color'].default_value = (*col, 1)
        b.inputs['Emission Strength'].default_value = 1.0
    m.diffuse_color = (*col, 1)
    return m


def M(loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    return (Matrix.Translation(Vector(loc)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
            @ Matrix.Diagonal((*scale, 1.0)))


def basis4(p, xa, ya, za, radii=(1, 1, 1)):
    m = Matrix.Identity(4)
    for i, (ax, r) in enumerate(((xa, radii[0]), (ya, radii[1]), (za, radii[2]))):
        m[0][i] = ax.x * r; m[1][i] = ax.y * r; m[2][i] = ax.z * r
    m[0][3], m[1][3], m[2][3] = p.x, p.y, p.z
    return m


def smooth01(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


_ICO = {}


def ico_data(sub):
    """Icosfera geodesica propia (los verts que devuelve bmesh.ops.create_icosphere no son fiables)."""
    if sub in _ICO:
        return _ICO[sub]
    t = (1 + 5 ** 0.5) / 2
    V = [Vector(v).normalized() for v in ((-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t),
                                          (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1))]
    F = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6),
         (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    for _ in range(sub):
        cache = {}; NF = []

        def mid(a, b):
            k = (min(a, b), max(a, b))
            if k not in cache:
                V.append(((V[a] + V[b]) / 2).normalized()); cache[k] = len(V) - 1
            return cache[k]
        for a, b, c in F:
            ab, bc, ca = mid(a, b), mid(b, c), mid(c, a)
            NF += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        F = NF
    _ICO[sub] = (V, F)
    return _ICO[sub]


class Ell:
    """Elipsoide de referencia (para pegar ojos/visor/circuitos sobre superficies)."""
    def __init__(s, c, r):
        s.c = Vector(c); s.r = Vector(r)

    def pt(s, th, ph, k=1.0):
        p = Vector((s.r.x * math.cos(ph) * math.sin(th), s.r.y * math.cos(ph) * math.cos(th), s.r.z * math.sin(ph)))
        n = Vector((p.x / s.r.x ** 2, p.y / s.r.y ** 2, p.z / s.r.z ** 2)).normalized()
        return s.c + p * k, n

    def y_at(s, x, z, k=1.0):
        ux = (x - s.c.x) / (s.r.x * k); uz = (z - s.c.z) / (s.r.z * k)
        return s.c.y + s.r.y * k * math.sqrt(max(1 - ux * ux - uz * uz, 0.0))

    def normal_at(s, p):
        d = p - s.c
        return Vector((d.x / s.r.x ** 2, d.y / s.r.y ** 2, d.z / s.r.z ** 2)).normalized()


class Builder:
    """Acumula primitivas cerradas en un bmesh: material y hueso por pieza. xf = transformacion actual."""
    def __init__(s, name):
        s.name = name; s.bm = bmesh.new(); s.mats = []; s.parts = []
        s.xf = Matrix.Identity(4); s._stack = []; s._n0 = 0

    def push(s, m):
        s._stack.append(s.xf); s.xf = s.xf @ m

    def pop(s):
        s.xf = s._stack.pop()

    def _mi(s, m):
        if m not in s.mats:
            s.mats.append(m)
        return s.mats.index(m)

    def _reg(s, verts, m, bone, smooth=False):
        verts = [v for v in verts if v.is_valid]
        mi = s._mi(m)
        for f in {f for v in verts for f in v.link_faces}:
            f.material_index = mi; f.smooth = smooth
        s.parts.append((verts, mi, bone))
        return verts

    # --- primitivas
    def sph_mat(s, m, bone, mt, seg=12, rings=8, smooth=False):
        r = bmesh.ops.create_uvsphere(s.bm, u_segments=seg, v_segments=rings, radius=1.0, matrix=s.xf @ mt)
        return s._reg(r["verts"], m, bone, smooth)

    def sphere(s, m, bone, loc, r=1.0, scale=(1, 1, 1), seg=12, rings=8, rot=(0, 0, 0), smooth=False):
        return s.sph_mat(m, bone, M(loc, rot, (r * scale[0], r * scale[1], r * scale[2])), seg, rings, smooth)

    def ico(s, m, bone, loc, r=1.0, scale=(1, 1, 1), sub=1, rot=(0, 0, 0), smooth=False, spike=0.0, seed=0.0):
        V, F = ico_data(sub - 1)  # misma convencion que bmesh: sub=1 -> 20 caras, sub=2 -> 80
        mt = s.xf @ M(loc, rot, (r * scale[0], r * scale[1], r * scale[2]))
        if spike:   # picos de pelo integrados: vertices elegidos por ruido se empujan hacia afuera
            V = [v * (1 + spike * max(0.0, noise.noise(v * 2.3 + Vector((seed, seed * 0.7, 1.3))) * 2.2 - 0.25)) for v in V]
        vs = [s.bm.verts.new(mt @ v) for v in V]
        for a, b, c in F:
            s.bm.faces.new((vs[a], vs[b], vs[c]))
        return s._reg(vs, m, bone, smooth)

    def cone(s, m, bone, loc, r1, r2, depth, seg=8, rot=(0, 0, 0), scale=(1, 1, 1), smooth=False, caps=True):
        mt = s.xf @ M(loc, rot, scale)
        ret = bmesh.ops.create_cone(s.bm, cap_ends=caps, segments=seg, radius1=r1, radius2=r2, depth=depth, matrix=mt)
        return s._reg(ret["verts"], m, bone, smooth)

    def box(s, m, bone, loc, size=(1, 1, 1), rot=(0, 0, 0)):
        mt = s.xf @ M(loc, rot, (size[0] / 2, size[1] / 2, size[2] / 2))
        ret = bmesh.ops.create_cube(s.bm, size=2.0, matrix=mt)
        return s._reg(ret["verts"], m, bone)

    def tube(s, m, bone, p0, p1, r0, r1=None, seg=6, smooth=False):
        p0 = Vector(p0); p1 = Vector(p1); d = p1 - p0
        rm = Vector((0, 0, 1)).rotation_difference(d).to_matrix().to_4x4()
        mt = s.xf @ Matrix.Translation((p0 + p1) / 2) @ rm
        ret = bmesh.ops.create_cone(s.bm, cap_ends=True, segments=seg, radius1=r0, radius2=r0 if r1 is None else r1,
                                    depth=d.length, matrix=mt)
        return s._reg(ret["verts"], m, bone, smooth)

    def cyl_on(s, m, bone, p, n, r, top, sink, seg=10):
        """Disco/nodo sobre una superficie: base hundida 'sink', tope 'top' sobre p a lo largo de n."""
        n = Vector(n).normalized()
        rm = Vector((0, 0, 1)).rotation_difference(n).to_matrix().to_4x4()
        mt = s.xf @ Matrix.Translation(Vector(p) + n * (top - sink) / 2) @ rm
        ret = bmesh.ops.create_cone(s.bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=top + sink, matrix=mt)
        return s._reg(ret["verts"], m, bone)

    def sweep(s, m, bone, pts, radii, seg=10, spike=0.0, sx=1.0):
        """Tubo macizo de radio variable a lo largo de una polilinea en el plano YZ; picos alternados (pelo)."""
        bm = s.bm; rings = []; N = len(pts)
        for i, p in enumerate(pts):
            p = Vector(p); t = (Vector(pts[min(i + 1, N - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
            b1 = Vector((1, 0, 0)); b2 = t.cross(b1).normalized(); ring = []
            for k in range(seg):
                a = 2 * PI * k / seg; f = 1 + spike * ((k + i) % 2)
                ring.append(bm.verts.new(s.xf @ (p + (b1 * math.cos(a) * sx + b2 * math.sin(a)) * radii[i] * f)))
            rings.append(ring)
        for i in range(N - 1):
            for k in range(seg):
                bm.faces.new((rings[i][k], rings[i][(k + 1) % seg], rings[i + 1][(k + 1) % seg], rings[i + 1][k]))
        bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
        return s._reg([v for r in rings for v in r], m, bone)

    def rbox(s, m, bone, loc, size, ch=0.02, rot=(0, 0, 0)):
        """Caja biselada (chaflan ch): 26 caras."""
        mt = s.xf @ M(loc, rot)
        a, b, c = size[0] / 2, size[1] / 2, size[2] / 2
        h = (a, b, c); V = {}
        bm = s.bm
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    sg = (sx, sy, sz)
                    for ax in range(3):
                        co = [sg[i] * (h[i] if i == ax else h[i] - ch) for i in range(3)]
                        V[(sx, sy, sz, ax)] = bm.verts.new(mt @ Vector(co))
        for ax in range(3):
            o = [i for i in range(3) if i != ax]
            for sg_ax in (-1, 1):
                q = []
                for s1, s2 in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    sg = [0, 0, 0]; sg[ax] = sg_ax; sg[o[0]] = s1; sg[o[1]] = s2
                    q.append(V[(sg[0], sg[1], sg[2], ax)])
                bm.faces.new(q)
        for ke in range(3):  # aristas paralelas al eje ke
            o = [i for i in range(3) if i != ke]
            for s1 in (-1, 1):
                for s2 in (-1, 1):
                    q = []
                    for ske in (-1, 1):
                        sg = [0, 0, 0]; sg[ke] = ske; sg[o[0]] = s1; sg[o[1]] = s2
                        q.append((V[(sg[0], sg[1], sg[2], o[0])], V[(sg[0], sg[1], sg[2], o[1])]))
                    bm.faces.new([q[0][0], q[0][1], q[1][1], q[1][0]])
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    bm.faces.new([V[(sx, sy, sz, 0)], V[(sx, sy, sz, 1)], V[(sx, sy, sz, 2)]])
        return s._reg(list(V.values()), m, bone)

    def prism(s, m, bone, poly, thick, loc=(0, 0, 0), rot=(0, 0, 0)):
        """Poligono convexo en plano local XZ, extruido en Y."""
        mt = s.xf @ M(loc, rot); bm = s.bm
        f = [bm.verts.new(mt @ Vector((x, -thick / 2, z))) for x, z in poly]
        b = [bm.verts.new(mt @ Vector((x, thick / 2, z))) for x, z in poly]
        bm.faces.new(f); bm.faces.new(b[::-1]); n = len(poly)
        for i in range(n):
            bm.faces.new([f[i], f[(i + 1) % n], b[(i + 1) % n], b[i]])
        return s._reg(f + b, m, bone)

    def lathe(s, m, bone, prof, seg=16, loc=(0, 0, 0), closed=False, smooth=False):
        """Torno: prof = [(radio_apotema, z)...]; vertice 0 en +Y rotado media faceta (faceta mira a +Y)."""
        bm = s.bm; rings = []; k0 = 1 / math.cos(PI / seg)
        for r, z in prof:
            rings.append([bm.verts.new(s.xf @ Vector((loc[0] + r * k0 * math.sin(2 * PI * k / seg + PI / seg),
                                                       loc[1] + r * k0 * math.cos(2 * PI * k / seg + PI / seg),
                                                       loc[2] + z))) for k in range(seg)])
        n = len(rings)
        for i in range(n if closed else n - 1):
            a = rings[i]; b = rings[(i + 1) % n]
            for k in range(seg):
                bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
        if not closed:
            bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
        return s._reg([v for r in rings for v in r], m, bone, smooth)

    def ribbon(s, m, bone, pts, nrm, w=0.022, th=0.012, sink=0.02):
        """Cinta solida a lo largo de puntos sobre una superficie (seccion w x (th+sink))."""
        bm = s.bm; rings = []; N = len(pts)
        for i in range(N):
            p = pts[i]; n = nrm[i].normalized()
            t = (pts[min(i + 1, N - 1)] - pts[max(i - 1, 0)]).normalized()
            b = t.cross(n).normalized(); n2 = b.cross(t).normalized(); hw = w / 2
            c = [p - b * hw - n2 * sink, p + b * hw - n2 * sink, p + b * hw + n2 * th, p - b * hw + n2 * th]
            rings.append([bm.verts.new(s.xf @ v) for v in c])
        for i in range(N - 1):
            for j in range(4):
                bm.faces.new((rings[i][j], rings[i][(j + 1) % 4], rings[i + 1][(j + 1) % 4], rings[i + 1][j]))
        bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
        return s._reg([v for r in rings for v in r], m, bone)

    def finish(s, collection):
        bm = s.bm
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.verts.index_update()
        me = bpy.data.meshes.new(s.name)
        bm.to_mesh(me)
        for mm in s.mats:
            me.materials.append(mm)
        ob = bpy.data.objects.new(s.name, me)
        collection.objects.link(ob)
        owner = {}
        for verts, mi, bone in s.parts:
            for v in verts:
                if v.is_valid and bone is not None:
                    owner[v.index] = bone
        # vertices huerfanos (p.ej. apices fusionados por bmesh): heredan el hueso de un vecino
        for _ in range(4 if owner else 0):
            miss = [v for v in bm.verts if v.index not in owner]
            if not miss:
                break
            for v in miss:
                for e in v.link_edges:
                    o = e.other_vert(v)
                    if o.index in owner:
                        owner[v.index] = owner[o.index]; break
        groups = {}
        for i, bone in owner.items():
            groups.setdefault(bone, []).append(i)
        for bone, idx in groups.items():
            ob.vertex_groups.new(name=bone).add(idx, 1.0, 'REPLACE')
        bm.free()
        return ob


def make_armature(name, bones, collection):
    """bones: dict nombre -> (head, tail, parent). Roll 0."""
    arm = bpy.data.armatures.new(name + "_rig")
    ob = bpy.data.objects.new(name + "_rig", arm)
    collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for bname, (h, t, parent) in bones.items():
        b = arm.edit_bones.new(bname); b.head, b.tail = Vector(h), Vector(t); eb[bname] = b
    for bname, (h, t, parent) in bones.items():
        if parent:
            eb[bname].parent = eb[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in ob.pose.bones:
        pb.rotation_mode = 'XYZ'
    return ob


def bind(mesh_ob, arm_ob):
    mesh_ob.parent = arm_ob
    mod = mesh_ob.modifiers.new("Armature", 'ARMATURE')
    mod.object = arm_ob


# ---------------------------------------------------------------- animacion
def key(arm, bone, frame, rot=None, loc=None):
    pb = arm.pose.bones[bone]
    if rot is not None:
        pb.rotation_euler = Euler(rot, 'XYZ'); pb.keyframe_insert("rotation_euler", frame=frame)
    if loc is not None:
        pb.location = Vector(loc); pb.keyframe_insert("location", frame=frame)


def clip(arm, name, n, fn, step=2):
    """fn(t)->{hueso:{'r':(x,y,z),'l':(x,y,z)}} con t en [0,1]; t=1 repite t=0 (loop limpio).
    Crea accion + pista NLA con el nombre del clip. Frames 1..n+1."""
    if arm.animation_data is None:
        arm.animation_data_create()
    act = bpy.data.actions.new(name)
    arm.animation_data.action = act
    for pb in arm.pose.bones:
        pb.rotation_euler = (0, 0, 0); pb.location = (0, 0, 0)
    for f in range(1, n + 2, step):
        t = (f - 1) / n
        for bone, d in fn(t).items():
            key(arm, bone, f, rot=d.get('r'), loc=d.get('l'))
    slot = getattr(arm.animation_data, "action_slot", None)
    arm.animation_data.action = None
    track = arm.animation_data.nla_tracks.new(); track.name = name
    strip = track.strips.new(name, 1, act)
    try:
        if slot is not None:
            strip.action_slot = slot
    except Exception:
        pass
    for pb in arm.pose.bones:
        pb.rotation_euler = (0, 0, 0); pb.location = (0, 0, 0)


def env(t, ramp=0.2):
    """Envolvente 0->1->0 (arranca y termina en pose neutra)."""
    return smooth01(min(t, 1 - t) / ramp)


def quad_clips(arm, s, legs):
    FL, FR, BL, BR = legs; w = 2 * PI
    S = math.sin

    def idle(t):
        a = w * t
        return {'spine': {'l': (0, 0, 0.012 * s * S(a))},
                'head': {'r': (0.05 * S(a - 0.7), 0, 0.03 * S(a))},
                'tail': {'r': (0, 0, 0.35 * S(2 * a))}}

    def walk(t):
        a = w * t; A = 0.6
        d = {FL: {'r': (A * S(a), 0, 0)}, BR: {'r': (A * S(a), 0, 0)},
             FR: {'r': (-A * S(a), 0, 0)}, BL: {'r': (-A * S(a), 0, 0)},
             'spine': {'l': (0, 0, 0.03 * s * (1 - math.cos(2 * a)) / 2)},
             'head': {'r': (0.06 * S(2 * a), 0, 0.05 * S(a))},
             'tail': {'r': (0, 0, 0.4 * S(a + 0.5))}}
        return d

    def work(t):
        a = w * t
        return {'head': {'r': (-0.38 + 0.04 * S(2 * a), 0, 0)},
                FL: {'r': (0.5 + 0.38 * S(2 * a), 0, 0)}, FR: {'r': (0.5 - 0.38 * S(2 * a), 0, 0)},
                'spine': {'r': (-0.06, 0, 0)}, 'tail': {'r': (0, 0, 0.3 * S(a))}}

    def sleep(t):
        a = w * t
        return {'spine': {'l': (0, 0, -0.21 * s + 0.01 * s * S(a))},
                'head': {'r': (-0.3, 0.1, 0.3)},
                FL: {'r': (1.4, 0, 0.12)}, FR: {'r': (1.4, 0, -0.12)},
                BL: {'r': (1.25, 0, 0.2)}, BR: {'r': (1.25, 0, -0.2)},
                'tail': {'r': (-1.25 + 0.03 * S(a), 0, 0.5)}}

    def celebrate(t):
        a = w * t; e = math.sin(PI * t) ** 0.6
        return {'spine': {'l': (0, 0, 0.3 * s * abs(S(a)))},
                'head': {'r': (0.25 * e, 0, 0.18 * S(2 * a) * e)},
                FL: {'r': (0.9 * e, 0, 0)}, FR: {'r': (0.9 * e, 0, 0)},
                BL: {'r': (-0.35 * e, 0, 0)}, BR: {'r': (-0.35 * e, 0, 0)},
                'tail': {'r': (0, 0, 0.8 * S(4 * a) * e)}}

    def wave(t):
        a = w * t; e = env(t, 0.22)
        return {'spine': {'r': (0.12 * e, 0, 0)}, 'head': {'r': (0.1 * e, 0.12 * e, 0.15 * e)},
                FR: {'r': ((1.45 + 0.3 * S(3 * a)) * e, 0, 0)},
                'tail': {'r': (0, 0, 0.5 * S(2 * a) * e)}}

    def run(t):
        a = w * t; A = 0.95
        return {FL: {'r': (A * S(a), 0, 0)}, FR: {'r': (A * S(a - 0.25), 0, 0)},
                BL: {'r': (A * S(a + 2.2), 0, 0)}, BR: {'r': (A * S(a + 1.95), 0, 0)},
                'spine': {'l': (0, 0, 0.06 * s * (1 - math.cos(a)) / 2), 'r': (0.1 * S(a + 1.0), 0, 0)},
                'head': {'r': (0.12 * S(a + 0.4), 0, 0)}, 'tail': {'r': (0.2 + 0.1 * S(a), 0, 0.3 * S(2 * a))}}

    clip(arm, "idle", 48, idle); clip(arm, "walk", 24, walk); clip(arm, "work", 24, work)
    clip(arm, "sleep", 48, sleep); clip(arm, "celebrate", 36, celebrate); clip(arm, "wave", 48, wave)
    clip(arm, "run", 14, run)


def robot_clips(arm):
    w = 2 * PI; S = math.sin; C = math.cos

    def idle(t):
        a = w * t
        return {'spine': {'l': (0, 0.012 * S(a), 0)},
                'head': {'r': (0.04 * S(a - 0.8), 0.05 * S(a), 0.03 * S(a - 0.4))},
                'antenna': {'r': (0.14 * S(a - 1.3), 0, 0.12 * S(a - 0.5))},
                'arm_L': {'r': (0.05 * S(a - 0.5), 0, 0.05)}, 'arm_R': {'r': (0.05 * S(a - 0.5), 0, -0.05)}}

    def walk(t):
        a = w * t
        return {'leg_L': {'r': (0.5 * S(a), 0, 0)}, 'leg_R': {'r': (-0.5 * S(a), 0, 0)},
                'arm_L': {'r': (-0.38 * S(a), 0, 0.04)}, 'arm_R': {'r': (0.38 * S(a), 0, -0.04)},
                'spine': {'l': (0, 0.022 * (1 - C(2 * a)) / 2, 0), 'r': (0, 0.07 * S(a), 0.1 * S(a))},
                'head': {'r': (0.03 * S(2 * a), -0.05 * S(a), -0.07 * S(a))},
                'antenna': {'r': (0.16 * S(2 * a - 1), 0, 0.12 * S(a - 1))}}

    def work(t):
        a = w * t
        return {'spine': {'r': (-0.1, 0, 0), 'l': (0, 0.004 * S(2 * a), 0)},
                'head': {'r': (-0.28 + 0.03 * S(2 * a), 0, 0)},
                'arm_L': {'r': (1.3 + 0.2 * S(2 * a), 0, -0.06)}, 'arm_R': {'r': (1.3 - 0.2 * S(2 * a), 0, 0.06)},
                'antenna': {'r': (0.2 * S(a - 0.8), 0, 0.1 * S(a))}}

    def sleep(t):
        a = w * t
        return {'spine': {'l': (0, -0.26 + 0.008 * S(a), 0), 'r': (-0.12, 0, 0)},
                'head': {'r': (-0.55 + 0.02 * S(a), 0.1, 0.12)},
                'leg_L': {'r': (1.45, 0, 0.12)}, 'leg_R': {'r': (1.45, 0, -0.12)},
                'arm_L': {'r': (0.2, 0, 0.15)}, 'arm_R': {'r': (0.2, 0, -0.15)},
                'antenna': {'r': (-0.9 + 0.04 * S(a), 0, 0)}}

    def celebrate(t):
        a = w * t; e = smooth01(min(t, 1 - t) / 0.15)
        return {'spine': {'l': (0, 0.24 * abs(S(a)), 0)},
                'head': {'r': (0.2 * e, 0, 0.15 * S(2 * a) * e)},
                'arm_L': {'r': (0.15 * e, 0, (2.55 + 0.25 * S(4 * a)) * e)},
                'arm_R': {'r': (0.15 * e, 0, -(2.55 + 0.25 * S(4 * a)) * e)},
                'leg_L': {'r': (0.4 * S(2 * a) * e, 0, 0)}, 'leg_R': {'r': (-0.4 * S(2 * a) * e, 0, 0)},
                'antenna': {'r': (0.3 * S(4 * a) * e, 0, 0.3 * S(4 * a + 1) * e)}}

    def wave(t):
        a = w * t; e = env(t, 0.22)
        return {'arm_R': {'r': (0.2 * e, 0, -(2.2 + 0.3 * S(3 * a)) * e)},
                'head': {'r': (0, 0.1 * e, 0.12 * e)},
                'spine': {'r': (0, 0, -0.05 * e)},
                'antenna': {'r': (0.1 * S(3 * a) * e, 0, 0.2 * S(3 * a - 0.5) * e)}}

    def water(t):
        a = w * t
        return {'arm_R': {'r': (1.3 + 0.1 * S(2 * a), 0.3 * S(a), 0)},
                'head': {'r': (-0.3 + 0.02 * S(2 * a), -0.12 * S(a), 0)},
                'spine': {'r': (-0.06, 0, 0), 'l': (0, 0.004 * S(2 * a), 0)},
                'arm_L': {'r': (0.03, 0, 0.04)},
                'antenna': {'r': (0.12 * S(a - 0.9), 0, 0.08 * S(a))}}

    clip(arm, "idle", 48, idle); clip(arm, "walk", 24, walk); clip(arm, "work", 24, work)
    clip(arm, "sleep", 48, sleep); clip(arm, "celebrate", 36, celebrate); clip(arm, "wave", 48, wave)
    clip(arm, "water", 48, water)


# ---------------------------------------------------------------- ROBOT
def build_robot(col):
    white = mat("robot_body", "#F4F2F7"); gray = mat("robot_gray", "#C8C5D8"); foot = mat("robot_foot", "#DCDAE8")
    visor = mat("robot_visor", "#1D1A2C")
    circuit = mat("tint_circuit", "#FF8A1F"); fingers = mat("tint_fingers", "#FF8A1F")
    eyes = mat("tint_glow_eyes", "#FF8F2B", glow=True)
    b = Builder("Robot")

    # --- tronco barril (lathe facetado) + aros
    prof = [(0.265, 0.26), (0.305, 0.30), (0.335, 0.40), (0.345, 0.50), (0.335, 0.60), (0.315, 0.70), (0.285, 0.74)]

    def body_r(z):
        for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
            if z0 <= z <= z1:
                return r0 + (r1 - r0) * (z - z0) / (z1 - z0)
        return prof[-1][0]
    b.lathe(white, "spine", prof, seg=20)
    for zb in (0.355, 0.645):
        r = body_r(zb)
        b.lathe(gray, "spine", [(r - 0.02, zb - 0.022), (r + 0.012, zb - 0.022), (r + 0.019, zb),
                                (r + 0.012, zb + 0.022), (r - 0.02, zb + 0.022)], seg=20, closed=True)

    # --- circuitos del tronco: coordenadas (u = arco en m desde el frente, z)
    R0 = 0.33

    class Cyl:
        def pt(self, u, z):
            th = u / R0; r = body_r(z)
            return Vector((r * math.sin(th), r * math.cos(th), z)), Vector((math.sin(th), math.cos(th), 0))

    def circuit_paths(surf, paths, step, bone, w=0.022, th=0.012, nr=0.03, mpu=1.0):
        """Cintas rectas que se detienen a w/2 de cada nodo (sin solapes coplanares); nodos circulares elevados."""
        cnt = {}
        for path in paths:
            for i, (u, v) in enumerate(path):
                k = (round(u, 4), round(v, 4)); cnt[k] = cnt.get(k, 0) + 1
        for path in paths:
            for (u0, v0), (u1, v1) in zip(path, path[1:]):
                L = (surf.pt(u1, v1)[0] - surf.pt(u0, v0)[0]).length      # longitud fisica (cuerda), en m
                tr = (w * 0.85 / L) if L > 1e-9 else 0.0                  # recorte en fraccion
                if tr >= 0.5:
                    continue
                n = max(1, int(math.ceil(max(abs(u1 - u0), abs(v1 - v0)) / step)))
                pts, ns = [], []
                for k in range(n + 1):
                    f = tr + (1 - 2 * tr) * k / n
                    p, nn = surf.pt(u0 + (u1 - u0) * f, v0 + (v1 - v0) * f)
                    pts.append(p); ns.append(nn)
                # capas escalonadas: tramos 'horizontales' a th, 'verticales' 4 mm mas bajos (nunca coplanares en cruces)
                b.ribbon(circuit, bone, pts, ns, w, th if abs(u1 - u0) >= abs(v1 - v0) else th - 0.004)
        done = set()
        for path in paths:
            for i, (u, v) in enumerate(path):
                k = (round(u, 4), round(v, 4))
                if k in done:
                    continue
                done.add(k)
                p, nn = surf.pt(u, v)
                end_only = cnt[k] == 1 and i in (0, len(path) - 1)
                b.cyl_on(circuit, bone, p, nn, nr * (1.0 if end_only else 0.9), th + 0.004, 0.032)
    mir = lambda ps: [[(-u, v) for u, v in p] for p in ps]
    front = [[(0.0, 0.625), (0.0, 0.53), (0.13, 0.53), (0.13, 0.45)],
             [(0.13, 0.53), (0.27, 0.53)],
             [(0.0, 0.53), (-0.11, 0.53), (-0.11, 0.46), (-0.22, 0.46)]]
    sides = [[(0.43, 0.60), (0.43, 0.43), (0.33, 0.43)]]
    back = [[(0.80, 0.60), (0.80, 0.50), (0.97, 0.50), (0.97, 0.42)], [(0.97, 0.50), (1.12, 0.50), (1.12, 0.57)],
            [(1.05, 0.31), (1.05, 0.335)]]
    low = [[(0.2, 0.43), (0.2, 0.40)]]
    cy = Cyl()
    circuit_paths(cy, front + sides + mir(sides) + back + [[(-0.30, 0.285), (-0.18, 0.285), (-0.18, 0.31)],
                                                            [(0.30, 0.68), (0.14, 0.68)]], 0.03, "spine")

    # --- cabeza
    H = Ell((0, 0.02, 0.88), (0.40, 0.36, 0.25))
    b.sph_mat(white, "head", M(H.c, (0, 0, 0), H.r), seg=18, rings=10)

    # visor rectangular redondeado (parche sobre el elipsoide)
    def visor_patch(th_h, ph_h, ph_c, kout, kin, N=32, rings=(1.0, 0.72, 0.44, 0.16)):
        bm = b.bm

        def rp(sc):
            out = []
            for i in range(N):
                t = 2 * PI * i / N; c = math.cos(t); sn = math.sin(t)
                out.append((math.copysign(abs(c) ** 0.45, c) * th_h * sc, math.copysign(abs(sn) ** 0.45, sn) * ph_h * sc))
            return out
        outer = [[bm.verts.new(b.xf @ H.pt(th, ph_c + ph, kout)[0]) for th, ph in rp(sc)] for sc in rings]
        cen = bm.verts.new(b.xf @ H.pt(0, ph_c, kout)[0])
        inner = [bm.verts.new(b.xf @ H.pt(th, ph_c + ph, kin)[0]) for th, ph in rp(1.0)]
        for i in range(len(outer) - 1):
            for k in range(N):
                bm.faces.new((outer[i][k], outer[i][(k + 1) % N], outer[i + 1][(k + 1) % N], outer[i + 1][k]))
        for k in range(N):
            bm.faces.new((outer[-1][k], outer[-1][(k + 1) % N], cen))
            bm.faces.new((outer[0][k], outer[0][(k + 1) % N], inner[(k + 1) % N], inner[k]))
        bm.faces.new(inner[::-1])
        return b._reg([v for r in outer for v in r] + [cen] + inner, visor, "head")
    VPC, VK = 0.02, 1.05
    visor_patch(0.64, 0.30, VPC, VK, 0.97)

    # ojos naranjos emisivos (elipsoides finos sobre el visor)
    for sx in (-1, 1):
        th = sx * 0.27
        p, n = H.pt(th, VPC + 0.005, VK)
        xa = n.cross(Vector((0, 0, 1))).normalized(); za = xa.cross(n)
        b.sph_mat(eyes, "head", basis4(p - n * 0.004, xa, n, za, (0.045, 0.018, 0.062)), seg=12, rings=8, smooth=True)

    # circuitos de la cabeza (grados -> radianes)
    class HeadS:
        def pt(self, th, ph):
            return H.pt(math.radians(th), math.radians(ph), 1.0)
    hs = HeadS()
    hp = [[(44, 40), (44, 54), (70, 54), (70, 36)], [(70, 54), (88, 54)], [(78, 16), (98, 16), (98, 0)]]
    hb = [[(152, 14), (180, 14), (208, 14)], [(180, 14), (180, 38)], [(152, 14), (152, -2)], [(208, 14), (208, -2)]]
    circuit_paths(hs, hp + [[(-u, v) for u, v in p] for p in hp] + hb,
                  4.0, "head", w=0.02, th=0.011, nr=0.026, mpu=0.0062)

    # antena
    top = H.c + Vector((0, 0, 0.25))
    b.cone(gray, "antenna", (0, 0.02, 1.128), 0.05, 0.036, 0.05, 10)
    b.tube(gray, "antenna", (0, 0.02, 1.13), (0, 0.02, 1.2), 0.011, 0.011, 6)
    b.sphere(circuit, "antenna", (0, 0.02, 1.205), 0.04, seg=10, rings=7, smooth=True)

    # --- brazos: tubo redondeado + 3 dedos
    for sx, nm in ((-1, "arm_L"), (1, "arm_R")):
        x = sx * 0.395
        b.sphere(white, nm, (x, 0, 0.64), 0.078, seg=12, rings=8, smooth=True)
        b.tube(white, nm, (x, 0, 0.64), (x, 0, 0.31), 0.056, 0.05, 12)
        b.sphere(gray, nm, (x, 0, 0.31), 0.062, seg=12, rings=8, smooth=True)
        b.sphere(white, nm, (x, 0, 0.255), 0.075, seg=12, rings=8, smooth=True)
        for dx, ang in ((-0.05, -0.28), (0.0, 0.0), (0.05, 0.28)):
            base = Vector((x + dx * 1.2, 0.0, 0.225))
            tip = Vector((x + dx * 1.3 + 0.01 * ang, 0.0 if dx else 0.018, 0.145))
            if dx == 0.0:
                base = Vector((x, 0.03, 0.225)); tip = Vector((x, 0.045, 0.145))
            b.tube(fingers, nm, base, tip, 0.024, 0.017, 8)
            b.sphere(fingers, nm, tip, 0.027, seg=8, rings=5, smooth=True)

    # --- piernas cortas y pies cuadrados
    for sx, nm in ((-1, "leg_L"), (1, "leg_R")):
        x = sx * 0.14
        b.tube(gray, nm, (x, 0, 0.31), (x, 0, 0.10), 0.058, 0.058, 10)
        b.rbox(foot, nm, (x, 0.045, 0.045), (0.2, 0.3, 0.09), ch=0.022)
        b.rbox(gray, nm, (x, 0, 0.105), (0.13, 0.13, 0.05), ch=0.015)

    ob = b.finish(col)
    arm = make_armature("Robot", {
        "spine": ((0, 0, 0.26), (0, 0, 0.70), None),
        "head": ((0, 0, 0.70), (0, 0, 1.12), "spine"),
        "antenna": ((0, 0.02, 1.12), (0, 0.02, 1.24), "head"),
        "arm_L": ((-0.395, 0, 0.64), (-0.395, 0, 0.24), "spine"),
        "arm_R": ((0.395, 0, 0.64), (0.395, 0, 0.24), "spine"),
        "leg_L": ((-0.14, 0, 0.31), (-0.14, 0, 0.05), "spine"),
        "leg_R": ((0.14, 0, 0.31), (0.14, 0, 0.05), "spine"),
    }, col)
    bind(ob, arm)
    robot_clips(arm)
    return [ob, arm]


# ---------------------------------------------------------------- SAMOYEDO "Lia"
def mouth(b, mt, bone, ell, cx, cz, pts, r=0.0075, off=0.004, joint0=True):
    """Polilinea de tubos finos pegada a un elipsoide: pts en (dx, dz) respecto de (cx, cz)."""
    P = [Vector((cx + dx, ell.y_at(cx + dx, cz + dz) + off, cz + dz)) for dx, dz in pts]
    for a, c in zip(P, P[1:]):
        b.tube(mt, bone, a, c, r, r, 4)
    for i, p in enumerate(P):
        if i == 0 and not joint0:
            continue
        b.sphere(mt, bone, p, r * 1.3, seg=5, rings=3)


def almond(b, m, bone, ell, x, z, rx, rz, tilt, lift=0.0, thick=0.02, sunk=0.014, k=1.0):
    """Ojo almendrado plano, hundido al ras del pelaje (prisma sobre el elipsoide)."""
    y = ell.y_at(x, z, k); p = Vector((x, y, z)); n = ell.normal_at(p)
    xa = n.cross(Vector((0, 0, 1))).normalized(); za = xa.cross(n)
    R = Matrix.Rotation(tilt, 3, n); xa = R @ xa; za = R @ za
    poly = [(rx * math.cos(t), rz * math.sin(t) * (1.0 if math.cos(t) < 0.2 else 0.85)) for t in [i * PI / 4 for i in range(8)]]
    b.push(basis4(p + n * (lift - sunk + thick / 2), xa, n, za))
    b.prism(m, bone, poly, thick)
    b.pop()
    return p, n, xa, za


def build_samoyedo(col):
    """Lia v3: silueta maciza de planos grandes; pelo = picos integrados en las formas (sin conos sueltos, sin accesorios)."""
    fur, shade = mat("lia_fur", "#FFFDF9"), mat("lia_fur_shade", "#F1E8D8")
    dark, tongue, white = mat("lia_dark", "#25202D"), mat("lia_tongue", "#F4909F"), mat("lia_shine", "#FFFFFF")
    b = Builder("Lia")
    # cuerpo redondeado + vientre crema + melena (se funden en una sola nube)
    b.ico(shade, "spine", (0, -0.02, 0.36), 1, (0.22, 0.36, 0.14), sub=2)
    b.ico(fur, "spine", (0, -0.04, 0.54), 1, (0.31, 0.47, 0.31), sub=2, spike=0.10, seed=1.0)
    b.ico(fur, "spine", (0, 0.36, 0.60), 1, (0.30, 0.28, 0.34), sub=2, spike=0.16, seed=2.0)
    for sx in (-1, 1):                                                       # pantalones traseros
        b.ico(fur, "spine", (sx * 0.20, -0.30, 0.42), 1, (0.20, 0.25, 0.26), sub=2, spike=0.14, seed=3.0 + sx)
    # cabeza algo grande (chibi suave) con mejillas esponjosas fundidas
    HC = (0, 0.60, 0.80); HR = (0.245, 0.225, 0.225); H = Ell(HC, HR)
    b.ico(fur, "head", HC, 1, HR, sub=2)
    for sx in (-1, 1):
        b.ico(fur, "head", (sx * 0.17, 0.57, 0.70), 1, (0.12, 0.13, 0.12), sub=2, spike=0.2, seed=5.0 + sx)
    # hocico corto y afinado, nariz chica
    MZ = Ell((0, 0.80, 0.735), (0.085, 0.105, 0.07))
    b.ico(fur, "head", MZ.c, 1, MZ.r, sub=2)
    b.ico(dark, "head", (0, 0.90, 0.76), 0.026, (1.2, 0.85, 0.8), sub=1)
    # sonrisa simple + lengua chica
    mouth(b, dark, "head", MZ, 0, 0.70, [(0, 0.012), (0, 0.0)], 0.0055)
    mouth(b, dark, "head", MZ, 0, 0.70, [(0, 0.0), (-0.03, -0.012), (-0.06, -0.004), (-0.074, 0.016)], 0.0065, joint0=False)
    mouth(b, dark, "head", MZ, 0, 0.70, [(0, 0.0), (0.03, -0.012), (0.06, -0.004), (0.074, 0.016)], 0.0065, joint0=False)
    b.sphere(tongue, "head", (0, MZ.y_at(0, 0.677) + 0.002, 0.675), 1, (0.02, 0.012, 0.026), seg=8, rings=5, smooth=True)
    # ojos: dos ovalos negros chicos, levemente inclinados, al ras, con punto de brillo
    for sx in (-1, 1):
        x, z = sx * 0.105, 0.835
        y = H.y_at(x, z); p = Vector((x, y, z)); n = H.normal_at(p)
        xa = n.cross(Vector((0, 0, 1))).normalized(); za = xa.cross(n)
        R = Matrix.Rotation(-sx * 0.22, 3, n); xa = R @ xa; za = R @ za
        b.sph_mat(dark, "head", basis4(p + n * 0.005, xa, n, za, (0.023, 0.011, 0.031)), seg=10, rings=6, smooth=True)
        b.sphere(white, "head", p + n * 0.012 + xa * (-0.007 * sx) + za * 0.012, 0.0055, seg=6, rings=4, smooth=True)
    # orejas triangulares chicas, erguidas, hundidas en el pelo
    ear = [(-0.075, -0.09), (0.075, -0.09), (0.07, 0.04), (0.025, 0.145), (-0.025, 0.145), (-0.07, 0.04)]
    for sx in (-1, 1):
        b.prism(fur, "head", ear, 0.07, (sx * 0.15, 0.56, 0.985), (0.1, sx * 0.22, 0))
    # cola grande enrollada sobre el lomo: un solo barrido macizo con picos integrados
    tp = [(-0.45, 0.58), (-0.56, 0.68), (-0.60, 0.82), (-0.53, 0.95), (-0.39, 1.0), (-0.25, 0.96), (-0.18, 0.87)]
    tr = [0.08, 0.13, 0.17, 0.19, 0.18, 0.15, 0.11]
    b.sweep(fur, "tail", [(0, y, z) for y, z in tp], tr, seg=10, spike=0.22, sx=1.15)
    # patas cortas y gruesas, casi tapadas por pelo; patitas crema
    for nm, (x, y) in {"leg_FL": (-0.17, 0.27), "leg_FR": (0.17, 0.27), "leg_BL": (-0.2, -0.30), "leg_BR": (0.2, -0.30)}.items():
        b.cone(fur, nm, (x, y, 0.19), 0.125, 0.14, 0.38, 8)
        b.ico(fur, nm, (x, y - 0.01, 0.34), 0.155, (1, 1.1, 1.0), sub=2, spike=0.12, seed=7.0 + x)
        b.ico(shade, nm, (x, y + 0.03, 0.08), 0.12, (1, 1.25, 0.7), sub=1)
    ob = b.finish(col)
    arm = make_armature("Lia", {
        "spine": ((0, -0.3, 0.54), (0, 0.4, 0.54), None),
        "head": ((0, 0.38, 0.66), (0, 0.62, 1.0), "spine"),
        "tail": ((0, -0.42, 0.62), (0, -0.55, 1.0), "spine"),
        "leg_FL": ((-0.17, 0.27, 0.36), (-0.17, 0.27, 0.03), "spine"),
        "leg_FR": ((0.17, 0.27, 0.36), (0.17, 0.27, 0.03), "spine"),
        "leg_BL": ((-0.2, -0.30, 0.36), (-0.2, -0.30, 0.03), "spine"),
        "leg_BR": ((0.2, -0.30, 0.36), (0.2, -0.30, 0.03), "spine"),
    }, col)
    bind(ob, arm)
    quad_clips(arm, 1.0, ("leg_FL", "leg_FR", "leg_BL", "leg_BR"))
    return [ob, arm]


# ---------------------------------------------------------------- GATA
def build_gata(col):
    fur, white = mat("gata_fur", "#2B2838"), mat("gata_white", "#F8F4EF")
    amber, pupil = mat("gata_eye", "#FFB52E"), mat("gata_pupil", "#17121D")
    pink, shine = mat("gata_pink", "#F4A0B5"), mat("gata_shine", "#FFFFFF")
    collar, bell = mat("tint_collar", "#E9658A"), mat("tint_bell", "#F7C948")
    b = Builder("Gata")
    b.ico(fur, "spine", (0, -0.02, 0.33), 1, (0.2, 0.33, 0.185), sub=2)
    b.ico(white, "spine", (0, 0.19, 0.29), 0.14, (1, 1, 1.05), sub=2)               # pecho blanco
    HC = (0, 0.34, 0.55); HR = (0.27, 0.235, 0.225); H = Ell(HC, HR)
    b.ico(fur, "head", HC, 1, HR, sub=2)
    # cachetes/pelusa
    for sx in (-1, 1):
        b.cone(fur, "head", (sx * 0.225, 0.37, 0.49), 0.055, 0.0, 0.1, 5, rot=(0, sx * 1.3, 0))
    MZ = Ell((0, 0.545, 0.49), (0.08, 0.06, 0.055))
    b.ico(white, "head", MZ.c, 1, MZ.r, sub=2)
    b.ico(pink, "head", (0, 0.603, 0.512), 0.022, (1.2, 0.8, 0.8), sub=1)
    mouth(b, pupil, "head", MZ, 0, 0.49, [(0, 0.012), (0, -0.002)], 0.0045, 0.003)
    mouth(b, pupil, "head", MZ, 0, 0.49, [(0, -0.002), (-0.02, -0.012), (-0.042, -0.002)], 0.0045, 0.003, joint0=False)
    mouth(b, pupil, "head", MZ, 0, 0.49, [(0, -0.002), (0.02, -0.012), (0.042, -0.002)], 0.0045, 0.003, joint0=False)
    for sx in (-1, 1):
        p, n, xa, za = almond(b, amber, "head", H, sx * 0.105, 0.565, 0.056, 0.064, -sx * 0.22)
        almond(b, pupil, "head", H, sx * 0.105, 0.565, 0.015, 0.05, -sx * 0.22, lift=0.004)
        b.sphere(shine, "head", p + n * 0.012 + xa * (-0.018 * sx) + za * 0.026, 0.012, seg=8, rings=5, smooth=True)
        b.sphere(shine, "head", p + n * 0.01 + xa * (0.02 * sx) - za * 0.028, 0.006, seg=6, rings=4, smooth=True)
        # rubor
        q = Vector((sx * 0.165, H.y_at(sx * 0.165, 0.5), 0.5)); nq = H.normal_at(q)
        xq = nq.cross(Vector((0, 0, 1))).normalized(); zq = xq.cross(nq)
        b.sph_mat(pink, "head", basis4(q, xq, nq, zq, (0.04, 0.008, 0.022)), seg=8, rings=5, smooth=True)
        # orejas
        loc = (sx * 0.15, 0.31, 0.7); rot = (0.25, sx * 0.3, 0)
        b.prism(fur, "head", [(-0.095, -0.07), (0.095, -0.07), (0.095, 0), (0.0, 0.18), (-0.095, 0)], 0.06, loc, rot)
        b.push(M(loc, rot) @ Matrix.Translation((0, 0.011, 0)))
        b.prism(pink, "head", [(-0.052, 0.02), (0.052, 0.02), (0.0, 0.13)], 0.06)
        b.pop()
    # collar + cascabel
    b.cone(collar, "spine", (0, 0.27, 0.43), 0.205, 0.215, 0.05, 14, rot=(-0.55, 0, 0))
    b.sphere(bell, "spine", (0, 0.41, 0.335), 0.036, seg=8, rings=5, smooth=True)
    # cola larga curva
    path = [(0.345, -0.285), (0.36, -0.40), (0.45, -0.45), (0.56, -0.45), (0.66, -0.42), (0.74, -0.37), (0.80, -0.32)]
    rr = [0.055, 0.055, 0.052, 0.05, 0.05, 0.05, 0.052]
    pts = [Vector((0, y, z)) for z, y in path]
    for i in range(len(pts) - 1):
        k_ = 0.85 if i % 2 else 1.0
        b.tube(fur if i < 5 else white, "tail", pts[i], pts[i + 1], rr[i] * k_, rr[i + 1] * k_, 6)
    for i, p in enumerate(pts):
        b.ico(fur if i < 5 else white, "tail", p, rr[i] * 1.25, sub=1)
    # patas
    for nm, (x, y) in {"leg_FL": (-0.105, 0.2), "leg_FR": (0.105, 0.2), "leg_BL": (-0.11, -0.2), "leg_BR": (0.11, -0.2)}.items():
        b.cone(fur, nm, (x, y, 0.14), 0.052, 0.062, 0.24, 7)
        b.ico(white, nm, (x, y + 0.02, 0.05), 0.065, (1, 1.2, 0.72), sub=1)
    ob = b.finish(col)
    arm = make_armature("Gata", {
        "spine": ((0, -0.22, 0.33), (0, 0.3, 0.33), None),
        "head": ((0, 0.24, 0.42), (0, 0.38, 0.70), "spine"),
        "tail": ((0, -0.30, 0.32), (0, -0.33, 0.80), "spine"),
        "leg_FL": ((-0.105, 0.2, 0.25), (-0.105, 0.2, 0.02), "spine"),
        "leg_FR": ((0.105, 0.2, 0.25), (0.105, 0.2, 0.02), "spine"),
        "leg_BL": ((-0.11, -0.2, 0.25), (-0.11, -0.2, 0.02), "spine"),
        "leg_BR": ((0.11, -0.2, 0.25), (0.11, -0.2, 0.02), "spine"),
    }, col)
    bind(ob, arm)
    quad_clips(arm, 0.72, ("leg_FL", "leg_FR", "leg_BL", "leg_BR"))
    return [ob, arm]


# ---------------------------------------------------------------- ESCENARIO
CAB_POS = Vector((-6.0, 6.0, 0.0))
CAB_ROT = math.atan2(-0.8, -0.6)             # fachada (+Y local) mira a (0.8,-0.6)
MC = Matrix.Translation(CAB_POS) @ Matrix.Rotation(CAB_ROT, 4, 'Z')
POND = Vector((6.5, -5.0, 0.0))
TAB_POS = Vector((-5.2, 0.5, 0.0)); TAB_ROT = math.atan2(0.6, 0.8)
MT = Matrix.Translation(TAB_POS) @ Matrix.Rotation(TAB_ROT, 4, 'Z')
PATH_WP = [(-2.88, 3.66), (-1.5, 2.2), (-0.2, 0.6), (1.4, -0.5), (2.9, -1.8), (4.0, -3.5)]


def terrain_height(x, y):
    d = math.hypot(x, y)
    flat = smooth01((d - 5.2) / 6.0)
    n = noise.noise(Vector((x * 0.10, y * 0.10, 0.3))) * 1.5 + noise.noise(Vector((x * 0.32, y * 0.32, 1.7))) * 0.3
    h = (n * 0.8 + smooth01((d - 9.0) / 8.0) * 2.4) * flat
    dc = math.hypot(x - CAB_POS.x, y - CAB_POS.y)
    h *= smooth01((dc - 5.6) / 3.0)
    dp = math.hypot(x - POND.x, y - POND.y)
    h *= smooth01((dp - 2.8) / 1.6)
    if dp < 2.9:
        h += -0.7 * (1 - (dp / 2.9) ** 2)
    return h


def seg_dist(px, py, ax, ay, bx, by):
    vx, vy = bx - ax, by - ay
    t = max(0, min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)))
    return math.hypot(px - ax - t * vx, py - ay - t * vy)


CAM_XY = (7.5, -11.5); TGT_XY = (-0.6, -0.9)      # camara three (7.5,5.2,11.5) -> (-0.6,0.9,0) en ejes Blender


def fg_clear(x, y):
    """Primer plano de la camara libre de masas grandes (arboles, arbustos, rocas)."""
    if math.hypot(x - CAM_XY[0], y - CAM_XY[1]) < 9.5:
        return False
    return seg_dist(x, y, CAM_XY[0], CAM_XY[1], TGT_XY[0], TGT_XY[1]) > 4.5


def free(x, y, margin=0.0):
    c = MC.inverted() @ Vector((x, y, 0))
    if abs(c.x) < 4.6 + margin and -2.0 - margin < c.y < 4.6 + margin:
        return False
    if math.hypot(x - POND.x, y - POND.y) < 3.2 + margin:
        return False
    if math.hypot(x - TAB_POS.x, y - TAB_POS.y) < 2.2 + margin:
        return False
    for (ax, ay), (bx, by) in zip(PATH_WP, PATH_WP[1:]):
        if seg_dist(x, y, ax, ay, bx, by) < 0.55 + margin:
            return False
    return True


def build_cabin(b, wood, wood_d, deck, roof, roof_d, stone, brick, brick_d, door, knob, gwin, shut, gable, lant, flo, leaf, smoke):
    W, D, zb = 3.8, 3.0, 0.3
    zt = 2.4                      # tope de paredes
    b.push(MC)
    # base y paredes
    b.box(stone, None, (0, 0, 0.06), (W + 0.2, D + 0.2, 0.48))
    b.box(wood, None, (0, 0, (0.25 + zt) / 2), (W, D, zt - 0.25))
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box(wood_d, None, (sx * W / 2, sy * D / 2, (0.2 + 2.38) / 2), (0.17, 0.17, 2.18))
    # frontones (madera clara) bajo el techo
    for sx in (-1, 1):
        b.prism(gable, None, [(-1.49, 2.3), (1.49, 2.3), (1.49, zt), (0.0, 3.63), (-1.49, zt)], 0.2,
                (sx * (W / 2 - 0.07), 0, 0), (0, 0, PI / 2))
    # techo a dos aguas
    al = math.atan2(1.25, 1.5); zr = zt + 1.25; L = 2.54; Wr = W + 0.7
    for sy in (-1, 1):
        b.box(roof, None, (0, sy * 0.975, 2.84), (Wr, L, 0.12), (-sy * al, 0, 0))
    b.box(roof_d, None, (0, 0, zr + 0.06), (Wr + 0.02, 0.2, 0.2), (PI / 4, 0, 0))
    # chimenea + humo
    cxl, cyl = -1.2, 0.62
    b.box(brick, None, (cxl, cyl, 3.15), (0.52, 0.52, 1.6))
    b.box(brick_d, None, (cxl, cyl, 3.99), (0.66, 0.66, 0.12))
    for i, (dz, r) in enumerate(((0.35, 0.11), (0.68, 0.15), (1.05, 0.19))):
        b.ico(smoke, None, (cxl + 0.1 * i, cyl - 0.05 * i, 4.05 + dz), r, sub=2)

    def window(xc, zc, w, h, wd, boxflo=True):
        b.box(wood_d, None, (xc, wd + 0.015, zc), (w + 0.16, 0.05, h + 0.16))
        b.box(gwin, None, (xc, wd + 0.035, zc), (w, 0.05, h))
        b.box(wood_d, None, (xc, wd + 0.065, zc), (0.04, 0.03, h - 0.03))
        b.box(wood_d, None, (xc, wd + 0.065, zc), (w - 0.03, 0.03, 0.04))
        for sx in (-1, 1):
            b.box(shut, None, (xc + sx * (w / 2 + 0.08 + 0.15), wd + 0.015, zc), (0.28, 0.04, h + 0.16))
        if boxflo:
            b.box(wood_d, None, (xc, wd + 0.12, zc - h / 2 - 0.14), (w + 0.2, 0.22, 0.16))
            for i in range(4):
                fx = xc - w / 2 + 0.05 + i * (w - 0.1) / 3
                b.ico(flo[i % len(flo)], None, (fx, wd + 0.12, zc - h / 2 - 0.02), 0.06, sub=1)
            b.ico(leaf, None, (xc, wd + 0.1, zc - h / 2 - 0.05), 0.07, (3.2, 1, 0.8), sub=1)
    window(-1.2, 1.5, 0.72, 0.7, D / 2)
    window(1.2, 1.5, 0.72, 0.7, D / 2)
    b.push(Matrix.Rotation(-PI / 2, 4, 'Z'))            # pared +X (fronton)
    window(-0.85, 1.45, 0.6, 0.6, W / 2 + 0.03, boxflo=False)
    wd = W / 2 + 0.03
    b.cone(wood_d, None, (0.0, wd + 0.015, 3.0), 0.27, 0.27, 0.05, 14, rot=(PI / 2, 0, 0))
    b.cone(gwin, None, (0.0, wd + 0.035, 3.0), 0.2, 0.2, 0.05, 14, rot=(PI / 2, 0, 0))
    b.box(wood_d, None, (0.0, wd + 0.065, 3.0), (0.04, 0.03, 0.34)); b.box(wood_d, None, (0.0, wd + 0.065, 3.0), (0.34, 0.03, 0.04))
    b.pop()
    # puerta
    b.box(wood_d, None, (0, D / 2 + 0.015, 1.08), (1.08, 0.05, 1.64))
    b.box(door, None, (0, D / 2 + 0.035, 1.04), (0.9, 0.05, 1.52))
    b.cone(gwin, None, (0, D / 2 + 0.07, 1.45), 0.13, 0.13, 0.03, 12, rot=(PI / 2, 0, 0))
    b.sphere(knob, None, (0.31, D / 2 + 0.085, 0.98), 0.035, seg=8, rings=5, smooth=True)
    # porche: cubierta, escalones, postes, techito
    b.box(deck, None, (0, 1.95, 0.085), (2.5, 1.1, 0.47))
    b.box(deck, None, (0, 2.62, 0.05), (1.7, 0.7, 0.34))
    b.box(deck, None, (0, 3.0, 0.01), (1.9, 0.6, 0.2))
    for sx in (-1, 1):
        b.box(wood_d, None, (sx * 1.15, 2.42, 1.2), (0.11, 0.11, 1.84))
    b.box(roof, None, (0, 2.1, 2.15), (2.8, 1.4, 0.1), (-0.2, 0, 0))
    # farol colgante
    b.tube(wood_d, None, (0.85, 2.3, 2.07), (0.85, 2.3, 1.85), 0.008, 0.008, 4)
    b.box(wood_d, None, (0.85, 2.3, 1.84), (0.17, 0.17, 0.03))
    b.box(lant, None, (0.85, 2.3, 1.72), (0.13, 0.13, 0.2))
    b.box(wood_d, None, (0.85, 2.3, 1.59), (0.17, 0.17, 0.03))
    # cartel con poste
    b.cone(wood_d, None, (-2.1, 3.5, 0.45), 0.045, 0.05, 1.1, 6)
    b.prism(deck, None, [(-0.32, 0), (0.26, 0), (0.38, 0.16), (0.26, 0.32), (-0.32, 0.32)], 0.05, (-2.1, 3.5, 0.78), (0, 0, 0))
    # cerca corta
    for (x0, x1) in ((-4.3, -2.35), (2.5, 3.6)):
        n = int(round((x1 - x0) / 0.5))
        for i in range(n + 1):
            x = x0 + (x1 - x0) * i / n
            b.box(wood_d, None, (x, 3.0, 0.25), (0.08, 0.08, 0.7))
        for z in (0.22, 0.43):
            b.box(wood, None, ((x0 + x1) / 2, 3.0, z), (x1 - x0, 0.04, 0.06))
    b.pop()


def build_scene(col):
    rng = random.Random(11)
    # --- materiales
    g0, g1, g2 = mat("grass", "#86D06A"), mat("grass_light", "#A4DE82"), mat("grass_dark", "#6DBB63")
    sand = mat("sand", "#F0E2B8")
    bark = mat("bark", "#A57B5B"); bark_d = mat("bark_dark", "#8A6247")
    leaves = [mat("leaf_a", "#5FBF7A"), mat("leaf_b", "#7ED88B"), mat("leaf_c", "#46A872"), mat("leaf_d", "#9BE3A0")]
    cherry = [mat("cherry_a", "#FFB8D2"), mat("cherry_b", "#F58FB9"), mat("cherry_c", "#FFD3E3")]
    rock = [mat("rock_a", "#BDB8CE"), mat("rock_b", "#A9A4BD"), mat("rock_c", "#CFCADC")]
    water = mat("water", "#7FCBEA"); pad = mat("lilypad", "#5DBB77")
    petals = [mat("petal_pink", "#FF9EC4"), mat("petal_white", "#FFFFFF"), mat("petal_lilac", "#B9A4F5"),
              mat("petal_yellow", "#FFE27A")]
    stone = [mat("path_a", "#D8D2E4"), mat("path_b", "#C7C0D8"), mat("path_c", "#E4DEEC")]
    # cabana
    wood = mat("cabin_wood", "#F1D2A8"); wood_d = mat("cabin_wood_dark", "#C99B72"); deck = mat("cabin_deck", "#DDB98A")
    roof = mat("cabin_roof", "#9A86DB"); roof_d = mat("cabin_roof_dark", "#7867C2")
    cstone = mat("cabin_stone", "#CFC9DE"); brick = mat("cabin_brick", "#EAAFB0"); brick_d = mat("cabin_brick_dark", "#CC8E99")
    door = mat("cabin_door", "#EC7FA2"); knob = mat("cabin_knob", "#FFD166"); gwin = mat("glow_window", "#FFE59A", glow=True)
    shut = mat("cabin_shutter", "#F7B0C8"); gable = mat("cabin_gable", "#F8E2C2"); lant = mat("glow_lantern", "#FFD27A", glow=True)
    smoke = mat("smoke", "#FBF8FF")
    scr = mat("glow_screen", "#8FF3E8", glow=True); lap = mat("laptop", "#4A4660"); tabtop = mat("table_top", "#E8C79B")

    # --- terreno (malla polar facetada)
    bm = bmesh.new(); R, NR, NS = 17.5, 36, 72
    center = bm.verts.new((0, 0, terrain_height(0, 0)))
    rings = []
    for i in range(1, NR + 1):
        rr = R * i / NR
        rings.append([bm.verts.new((rr * math.cos(2 * PI * k / NS), rr * math.sin(2 * PI * k / NS),
                                    terrain_height(rr * math.cos(2 * PI * k / NS), rr * math.sin(2 * PI * k / NS)))) for k in range(NS)])
    faces = []
    for k in range(NS):
        faces.append(bm.faces.new((center, rings[0][(k + 1) % NS], rings[0][k])))
    for i in range(NR - 1):
        for k in range(NS):
            faces.append(bm.faces.new((rings[i][k], rings[i][(k + 1) % NS], rings[i + 1][(k + 1) % NS], rings[i + 1][k])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new("Terrain")
    sand_max = [0.0]
    for m_ in (g0, g1, g2, sand):
        me.materials.append(m_)
    for f in bm.faces:
        c = f.calc_center_median()
        nv = noise.noise(Vector((c.x * 0.33, c.y * 0.33, 5.0)))
        f.material_index = 1 if nv > 0.22 else (2 if nv < -0.24 else 0)
        if math.hypot(c.x - POND.x, c.y - POND.y) < 3.15:
            f.material_index = 3
            sand_max[0] = max(sand_max[0], max(math.hypot(v.co.x - POND.x, v.co.y - POND.y) for v in f.verts))
        f.smooth = False
    bm.to_mesh(me); bm.free()
    lo_, hi_ = 0.0, 2.9
    for _ in range(40):                                  # radio donde el terreno cruza el nivel del agua (-0.15)
        mid_ = (lo_ + hi_) / 2
        if terrain_height(POND.x + mid_, POND.y) < -0.15:
            lo_ = mid_
        else:
            hi_ = mid_
    print("@@POND@@", json.dumps({"centro": [POND.x, POND.y], "agua_visible_r": round(lo_, 2), "disco_agua_r": 2.75,
                                  "arena_r_max": round(sand_max[0], 2), "block_pond_r": 3.05, "nivel_agua_z": -0.15}))
    ter = bpy.data.objects.new("Terrain", me); col.objects.link(ter)

    # --- cabana
    cab = Builder("Cabin")
    build_cabin(cab, wood, wood_d, deck, roof, roof_d, cstone, brick, brick_d, door, knob, gwin, shut, gable, lant,
                petals, leaves[0], smoke)
    cab_ob = cab.finish(col)

    # --- props
    saplings = []
    d = Builder("Props")
    blocks = []                                    # (nombre, x, y, r)

    def gz(x, y):
        return terrain_height(x, y)

    # laguna: agua, orilla de rocas, nenufares y juncos
    d.cone(water, None, (POND.x, POND.y, -0.175), 2.75, 2.75, 0.05, 28)
    for i in range(16):
        a = 2 * PI * i / 16 + rng.uniform(-0.1, 0.1); rr = 2.85 + rng.uniform(-0.1, 0.25)
        x, y = POND.x + rr * math.cos(a), POND.y + rr * math.sin(a)
        r = rng.uniform(0.16, 0.3)
        d.ico(rng.choice(rock), None, (x, y, gz(x, y) + r * 0.3), r, (1, rng.uniform(.8, 1.2), 0.7), sub=1, rot=(0, 0, rng.uniform(0, 3)))
    for i, (dx, dy) in enumerate(((-0.8, 0.5), (0.6, -0.9), (1.2, 0.6), (-0.4, -1.3), (0.0, 0.3))):
        d.cone(pad, None, (POND.x + dx, POND.y + dy, -0.135), 0.26, 0.26, 0.02, 7, rot=(0, 0, rng.uniform(0, 3)))
    for dx, dy in ((0.6, -0.9), (-0.8, 0.5)):
        d.ico(petals[0], None, (POND.x + dx + 0.05, POND.y + dy, -0.08), 0.1, (1, 1, 0.7), sub=1)
    for i in range(7):
        a = 0.25 + i * 0.17; rr = 2.7 + 0.12 * (i % 2)
        x, y = POND.x - rr * math.cos(a), POND.y + rr * math.sin(a)
        h = rng.uniform(0.7, 1.1)
        d.cone(leaves[2], None, (x, y, gz(x, y) + h / 2), 0.025, 0.012, h, 4)
        d.cone(bark_d, None, (x, y, gz(x, y) + h + 0.04), 0.03, 0.03, 0.14, 6)
    blocks.append(("block_pond", POND.x, POND.y, 3.05))      # agua (disco 2.75) + 0.3 m

    # sendero de piedras: puerta -> centro -> laguna
    for (ax, ay), (bx, by) in zip(PATH_WP, PATH_WP[1:]):
        L = math.hypot(bx - ax, by - ay); n = max(1, int(L / 0.62))
        for i in range(n):
            t = (i + 0.5) / n; x = ax + (bx - ax) * t; y = ay + (by - ay) * t
            nx, ny = -(by - ay) / L, (bx - ax) / L; off = rng.uniform(-0.14, 0.14)
            x += nx * off; y += ny * off; r = rng.uniform(0.21, 0.29)
            d.cone(rng.choice(stone), None, (x, y, gz(x, y) + 0.015), r, r * 0.92, 0.07, 7, rot=(0, 0, rng.uniform(0, 3)),
                   scale=(1, rng.uniform(0.82, 1.0), 1))

    # puesto de trabajo: mesa sobre dos tocones + 3 laptops
    d.push(MT)
    for sx in (-1, 1):
        d.cone(bark, None, (sx * 0.85, 0, 0.26), 0.26, 0.22, 0.72, 9)
    d.box(tabtop, None, (0, 0, 0.64), (2.5, 0.78, 0.08))
    for xc in (-0.8, 0.0, 0.8):
        d.box(lap, None, (xc, 0.05, 0.69), (0.5, 0.34, 0.03))
        d.push(Matrix.Translation((xc, -0.12, 0.71)) @ Matrix.Rotation(0.32, 4, 'X'))
        d.box(lap, None, (0, 0, 0.17), (0.5, 0.025, 0.34))
        d.box(scr, None, (0, 0.0175, 0.17), (0.44, 0.02, 0.28))
        d.pop()
    d.pop()
    blocks += [("block_table_1", *(MT @ Vector((-0.6, 0, 0)))[:2], 0.65), ("block_table_2", *(MT @ Vector((0.6, 0, 0)))[:2], 0.65)]

    # arboles
    trees = []
    attempts = 0
    while len(trees) < 21 and attempts < 600:
        attempts += 1
        a = rng.uniform(0, 2 * PI); dd = rng.uniform(9.5, 15.0)
        x, y = math.cos(a) * dd, math.sin(a) * dd
        if not free(x, y, 1.5) or not fg_clear(x, y) or any(math.hypot(x - tx, y - ty) < 3.0 for tx, ty in trees):
            continue
        trees.append((x, y))
    forced = [(-8.8, 1.0), (8.6, 6.6), (-2.2, 10.6), (11.0, -1.5)]
    trees = [t for t in trees if all(math.hypot(t[0] - fx, t[1] - fy) > 3.0 for fx, fy in forced)] + forced
    for i, (x, y) in enumerate(trees):
        z = gz(x, y); th = rng.uniform(1.3, 2.0); is_ch = (i % 5 == 1) or (i >= len(trees) - len(forced))
        d.cone(bark, None, (x, y, z + th / 2), 0.2, 0.13, th + 0.1, 7)
        pal = cherry if is_ch else leaves
        lm = pal[0] if is_ch else rng.choice(leaves[:3])
        for j in range(3):
            ox, oy = rng.uniform(-0.45, 0.45), rng.uniform(-0.45, 0.45)
            r = rng.uniform(1.0, 1.4) if j == 0 else rng.uniform(0.7, 1.0)
            d.ico(lm if j != 2 else pal[1 if is_ch else min(3, 1 + i % 3)], None,
                  (x + ox, y + oy, z + th + (0.5 if j == 0 else 0.7 + 0.35 * j) + rng.uniform(0, 0.2)), r, (1, 1, 0.88), sub=2,
                  rot=(0.2 * j, 0.13 * j, 0.7 * j + 0.3))
    # arbustos y rocas: generador propio (copia del estado) para que no se muevan al agregar otras cosas
    rng_r = random.Random(); rng_r.setstate(rng.getstate())
    for _ in range(14):
        a = rng_r.uniform(0, 2 * PI); dd = rng_r.uniform(6.2, 10)
        x, y = math.cos(a) * dd, math.sin(a) * dd
        if not free(x, y, 0.7) or not fg_clear(x, y) or y < -2.5:
            continue
        r = rng_r.uniform(0.4, 0.7)
        d.ico(rng_r.choice(leaves), None, (x, y, gz(x, y) + r * 0.45), r, (1, 1, 0.72), sub=2)
        if dd < 8:
            blocks.append(("block_bush_%d" % len(blocks), x, y, r + 0.2))
    # rocas
    for _ in range(18):
        a = rng_r.uniform(0, 2 * PI); dd = rng_r.uniform(5.8, 13)
        x, y = math.cos(a) * dd, math.sin(a) * dd
        if not free(x, y, 0.5) or not fg_clear(x, y):
            continue
        r = rng_r.uniform(0.25, 0.75)
        d.ico(rng_r.choice(rock), None, (x, y, gz(x, y) + r * 0.3), r, (1, rng_r.uniform(0.75, 1.15), 0.62), sub=1, rot=(0, 0, rng_r.uniform(0, 3)))
        if r > 0.45 and dd < 8:
            blocks.append(("block_rock_%d" % len(blocks), x, y, r + 0.15))
    rng.setstate(rng_r.getstate())

    # arbolitos jovenes (para regar): tronco fino + copa chica + alcorque de tierra
    dirt_m = mat("dirt_ring", "#B58F66")
    SAPL = [(3.8, 3.4, 0, 0.9), (5.0, 0.3, 1, 1.05), (-1.2, -4.6, 0, 1.15), (1.4, 5.0, 1, 0.85)]   # x, y, cerezo?, altura
    sap = []
    for i, (x, y, ch, h) in enumerate(SAPL, 1):
        z0 = gz(x, y)
        d.cone(bark, None, (x, y, z0 + h * 0.3), 0.036, 0.024, h * 0.62, 7)
        cm = (cherry[0] if i == 2 else cherry[1]) if ch else (leaves[1] if i == 1 else leaves[0])
        d.ico(cm, None, (x, y, z0 + h * 0.66), h * 0.33, (1, 1, 0.9), sub=2, rot=(0.1 * i, 0.2, 0.5 * i))
        d.lathe(dirt_m, None, [(0.27, z0 - 0.03), (0.46, z0 - 0.03), (0.46, z0 + 0.045), (0.37, z0 + 0.075), (0.27, z0 + 0.05)],
                seg=14, loc=(x, y, 0), closed=True)
        d.cone(bark_d, None, (x, y, z0 - 0.01), 0.3, 0.3, 0.08, 14)
        sap.append((i, x, y))
    saplings.extend((x, y) for _, x, y in sap)

    # matas de pasto y flores (en grupitos)
    for _ in range(150):
        a = rng.uniform(0, 2 * PI); dd = rng.uniform(1.5, 15)
        cx, cy = math.cos(a) * dd, math.sin(a) * dd
        if not free(cx, cy, 0.2) or any(math.hypot(cx - tx, cy - ty) < 0.8 for tx, ty in trees + saplings):
            continue
        for k in range(3):
            ka = 2.094 * k + cx
            x, y = cx + 0.1 * math.cos(ka), cy + 0.1 * math.sin(ka)
            h = rng.uniform(0.2, 0.42)
            d.cone(rng.choice([g1, g2, leaves[1]]), None, (x, y, gz(x, y) + h / 2 - 0.02), rng.uniform(0.05, 0.085), 0.0, h, 4,
                   rot=(rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3), 0))
    fcs = []
    for _ in range(70):
        a = rng.uniform(0, 2 * PI); dd = rng.uniform(2.0, 13)
        cx, cy = math.cos(a) * dd, math.sin(a) * dd
        if not free(cx, cy, 0.2) or any(math.hypot(cx - fx, cy - fy) < 1.0 for fx, fy in fcs) or any(math.hypot(cx - tx, cy - ty) < 0.8 for tx, ty in trees + saplings):
            continue
        fcs.append((cx, cy))
        pm = rng.choice(petals)
        for k in range(rng.randint(2, 3)):
            ka = 2.094 * k + cx
            x, y = cx + 0.24 * math.cos(ka), cy + 0.24 * math.sin(ka); z = gz(x, y)
            d.cone(g2, None, (x, y, z + 0.13), 0.014, 0.014, 0.28, 4)
            d.ico(pm, None, (x, y, z + 0.3), 0.08, (1, 1, 0.75), sub=1)

    # bloqueos de la cabana y la cerca
    cb = MC @ Vector((0, -0.1, 0))
    blocks.append(("block_cabin", cb.x, cb.y, 2.55))
    f1 = MC @ Vector((-3.3, 3.0, 0)); f2 = MC @ Vector((3.05, 3.0, 0))
    blocks += [("block_fence_1", f1.x, f1.y, 1.1), ("block_fence_2", f2.x, f2.y, 0.7)]
    d_ob = d.finish(col)

    # --- empties (anclajes y bloques)
    empties = []

    def empty(name, x, y, z, sc=1.0, disp='SPHERE', size=0.25):
        o = bpy.data.objects.new(name, None)
        o.empty_display_type = disp; o.empty_display_size = size
        o.location = (x, y, z); o.scale = (sc, sc, sc)
        col.objects.link(o); empties.append(o); return o
    for i, xc in enumerate((-0.8, 0.0, 0.8), 1):
        p = MT @ Vector((xc, 0.7, 0))
        empty("anchor_work_%d" % i, p.x, p.y, gz(p.x, p.y))
    for i, (lx, ly, lz) in enumerate(((-0.7, 2.0, 0.32), (0.7, 2.0, 0.32), (-1.9, 2.4, 0.0)), 1):
        p = MC @ Vector((lx, ly, 0)); z = lz if lz else gz(p.x, p.y)
        empty("anchor_porch_%d" % i, p.x, p.y, z)
    p = MT @ Vector((0, 0, 0))
    empty("anchor_desk", p.x, p.y, gz(p.x, p.y))
    p = MC @ Vector((0, 3.75, 0))
    empty("anchor_door", p.x, p.y, gz(p.x, p.y))
    for n_, x, y, r in blocks:
        empty(n_, x, y, gz(x, y), r, 'CIRCLE', 1.0)
    for i, x, y in sap:
        dd_ = math.hypot(x, y)
        wx, wy = x - 0.75 * x / dd_, y - 0.75 * y / dd_             # a 0.75 m del tronco, del lado del origen
        empty("anchor_water_%d" % i, wx, wy, gz(wx, wy))
        empty("anchor_tree_%d" % i, x, y, gz(x, y))
        empty("block_sapling_%d" % i, x, y, gz(x, y), 0.35, 'CIRCLE', 1.0)
    return [ter, cab_ob, d_ob] + empties, {e.name: e for e in empties}


# ---------------------------------------------------------------- export / metricas
def export(objs, path):
    for o in bpy.data.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True,
        export_apply=True, export_yup=True, export_animations=True,
        export_animation_mode='NLA_TRACKS', export_force_sampling=True,
        export_optimize_animation_size=True, export_skins=True,
        export_morph=False, export_lights=False, export_cameras=False,
        export_texcoords=False, export_normals=True, export_extras=False)
    print("->", path, os.path.getsize(path) // 1024, "KB")


def tris_of(ob):
    me = ob.data
    return sum(len(p.vertices) - 2 for p in me.polygons)


# ---------------------------------------------------------------- previews y verificacion
def _setup_render(res):
    sc = bpy.context.scene
    for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT', 'BLENDER_WORKBENCH'):
        try:
            sc.render.engine = eng; break
        except TypeError:
            continue
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new("W"); sc.world = w
    try:
        w.use_nodes = True
    except Exception:
        pass
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (0.86, 0.84, 0.93, 1); bg.inputs['Strength'].default_value = 0.9
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", 'SUN'))
    sun.data.energy = 2.2; sun.data.angle = 0.2; sun.rotation_euler = (math.radians(50), math.radians(10), math.radians(135))
    sc.collection.objects.link(sun)
    try:
        sc.eevee.taa_render_samples = 24
    except Exception:
        pass
    return sc


def preview(glb, out, cam_loc, target, res=(900, 900), fov=None, lens=50, clip_name=None, frame=1, ortho_scale=None):
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=glb)
    sc = _setup_render(res)
    for m_ in bpy.data.materials:           # vista plana (toon real lo hace three.js): sin especular
        if m_.node_tree:
            for n_ in m_.node_tree.nodes:
                if n_.type == 'BSDF_PRINCIPLED':
                    for k in ('Specular IOR Level', 'Specular'):
                        if k in n_.inputs:
                            n_.inputs[k].default_value = 0.0
    arm = next((o for o in bpy.data.objects if o.type == 'ARMATURE'), None)
    if clip_name and arm:
        ad = arm.animation_data
        for t in list(ad.nla_tracks):
            ad.nla_tracks.remove(t)
        act = next(a for a in bpy.data.actions if a.name.endswith(clip_name))
        ad.action = act
        sc.frame_set(frame)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam")); sc.collection.objects.link(cam)
    cam.location = Vector(cam_loc)
    cam.rotation_euler = (Vector(target) - Vector(cam_loc)).to_track_quat('-Z', 'Y').to_euler()
    if fov:
        cam.data.sensor_fit = 'VERTICAL'; cam.data.angle = math.radians(fov)
    else:
        cam.data.lens = lens
    cam.data.clip_end = 200
    sc.camera = cam
    sc.render.filepath = out
    bpy.ops.render.render(write_still=True)


def verify(path):
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=path)
    info = {"file": os.path.basename(path), "KB": round(os.path.getsize(path) / 1024, 1)}
    info["tris"] = sum(tris_of(o) for o in bpy.data.objects if o.type == 'MESH')
    info["meshes"] = [o.name for o in bpy.data.objects if o.type == 'MESH']
    info["tris_by"] = {o.name: tris_of(o) for o in bpy.data.objects if o.type == 'MESH'}
    info["armatures"] = [o.name for o in bpy.data.objects if o.type == 'ARMATURE']
    info["bones"] = [bn.name for o in bpy.data.objects if o.type == 'ARMATURE' for bn in o.data.bones]
    info["actions"] = sorted(a.name for a in bpy.data.actions)
    info["materials"] = sorted(m.name for m in bpy.data.materials)
    em = [o for o in bpy.data.objects if o.type == 'EMPTY' and (o.name.startswith("anchor_") or o.name.startswith("block_"))]
    bpy.context.view_layer.update()
    info["empties"] = {o.name: [[round(v, 2) for v in o.matrix_world.translation], round(o.matrix_world.to_scale().x, 2)] for o in em}
    for o in bpy.data.objects:
        if o.type == 'MESH':
            bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
            info.setdefault("dims", {})[o.name] = [round(max(v[i] for v in bb) - min(v[i] for v in bb), 2) for i in range(3)]
            info.setdefault("zmin", {})[o.name] = round(min(v.z for v in bb), 3)
    return info


def main():
    only = os.environ.get("PRADERA_ONLY", "all").split(",")
    want = lambda n: "all" in only or n in only
    reset_scene()
    col = bpy.data.collections.new("Pradera"); bpy.context.scene.collection.children.link(col)
    files = {}
    if want("robot"):
        files["robot.glb"] = build_robot(col)
    if want("samoyedo"):
        files["samoyedo.glb"] = build_samoyedo(col)
    if want("gata"):
        files["gata.glb"] = build_gata(col)
    if want("scene"):
        files["scene.glb"] = build_scene(col)[0]
    for objs in files.values():
        if len(objs) == 2 and objs[1].type == 'ARMATURE':
            objs[1].animation_data.action = None
    for fn, objs in files.items():
        export(objs, os.path.join(OUT, fn))
    G = lambda n: os.path.join(OUT, n)
    P = lambda n: os.path.join(PREV, n)
    if os.environ.get("PRADERA_PREVIEW", "1") != "0":
        if "robot.glb" in files:
            preview(G("robot.glb"), P("robot_front.png"), (0, 3.4, 0.75), (0, 0, 0.64), lens=55)
            preview(G("robot.glb"), P("robot_34.png"), (2.3, 2.5, 1.05), (0, 0, 0.62), lens=55)
            preview(G("robot.glb"), P("robot_back.png"), (-1.6, -3.0, 1.0), (0, 0, 0.62), lens=55)
            preview(G("robot.glb"), P("robot_zoom.png"), (0.9, 1.5, 0.85), (0, 0, 0.62), lens=60)
            preview(G("robot.glb"), P("pose_robot_work.png"), (2.2, 2.4, 1.0), (0, 0.1, 0.6), clip_name="work", frame=4, lens=55)
            preview(G("robot.glb"), P("pose_robot_celebrate.png"), (2.2, 2.4, 1.1), (0, 0, 0.8), clip_name="celebrate", frame=10, lens=55)
            preview(G("robot.glb"), P("pose_robot_sleep.png"), (2.2, 2.4, 0.8), (0, 0.1, 0.45), clip_name="sleep", frame=1, lens=55)
            preview(G("robot.glb"), P("pose_robot_wave.png"), (1.5, 3.0, 1.0), (0, 0, 0.7), clip_name="wave", frame=22, lens=55)
        if "samoyedo.glb" in files:
            preview(G("samoyedo.glb"), P("samoyedo_34.png"), (2.6, 3.0, 1.25), (0, 0.1, 0.62), lens=55)
            preview(G("samoyedo.glb"), P("samoyedo_front.png"), (0, 3.6, 0.9), (0, 0.1, 0.62), lens=55)
            preview(G("samoyedo.glb"), P("samoyedo_side.png"), (3.8, 0.1, 0.8), (0, 0.1, 0.62), lens=55)
            preview(G("samoyedo.glb"), P("pose_samoyedo_sleep.png"), (2.6, 3.0, 1.0), (0, 0.1, 0.45), clip_name="sleep", frame=1, lens=55)
        if "gata.glb" in files:
            preview(G("gata.glb"), P("gata_34.png"), (1.9, 2.3, 0.95), (0, 0.05, 0.42), lens=55)
            preview(G("gata.glb"), P("pose_gata_wave.png"), (1.9, 2.3, 0.9), (0, 0.05, 0.42), clip_name="wave", frame=22, lens=55)
        if "scene.glb" in files:
            preview(G("scene.glb"), P("scene_cam.png"), (6, -10, 5.5), (0, 0, 0), res=(1280, 720), fov=45)
            preview(G("scene.glb"), P("scene_cam2.png"), (7.5, -11.5, 5.2), (-0.6, -0.9, 0), res=(1280, 720), fov=45)
            cp = MC @ Vector((5.0, 6.8, 2.1)); ct = MC @ Vector((-0.3, 1.8, 1.5))
            preview(G("scene.glb"), P("cabana_close.png"), tuple(cp), tuple(ct), res=(1100, 800), lens=30)
    if os.environ.get("PRADERA_VERIFY", "1") != "0":
        for fn in files:
            print("@@VERIFY@@", json.dumps(verify(os.path.join(OUT, fn))))


main()
