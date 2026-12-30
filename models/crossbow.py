"""
Builds the first boss's arm crossbow: models/crossbow.blend and public/models/crossbow.glb.

    blender -b --factory-startup -P models/crossbow.py

Written in the game's own axes: metres, Y up, shooting towards +Z, +Y away from the arm, origin in the
middle of the stock's underside. The forearm it is strapped to is a cylinder of radius 0.062 along Z,
centred on y = -0.055. Meshes and materials: wood, iron, leather, string, bolt. The bolt is its own
object (origin in its middle, lying along +Z) so the game can reuse it as the projectile.
Vertex colours hold soft shadow and wear; on the bolt they are its actual colours. No pictures.
"""
import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rnd = random.Random(7)
TAU = math.tau
WOOD_SCALE = 3  # timber.webp covers 1 m: shrink its grain to fit something this small
ARM_Y, ARM_R = -0.055, 0.062
BOLT_AT = Vector((0, 0.047, 0.095))

parts = {}  # material -> [(points, uvs, colour)]


def solid(material, points, faces, colour=(1, 1, 1), grain=2, uv=None):
    """A closed lump. Faces are turned outwards here. uv(point, normal) overrides the box projection."""
    bm = bmesh.new()
    verts = [bm.verts.new(p) for p in points]
    for f in faces:
        bm.faces.new([verts[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.normal_update()
    shift = (rnd.random(), rnd.random())
    scale = WOOD_SCALE if material == 'wood' else 1
    for f in bm.faces:
        corners = [v.co.copy() for v in f.verts]
        n = f.normal
        if uv:
            uvs = [uv(p, n) for p in corners]
        else:
            flat = max(range(3), key=lambda i: abs(n[i]))
            u = grain if flat != grain else (grain + 1) % 3
            v = 3 - flat - u
            uvs = [(p[u] * scale + shift[0], p[v] * scale + shift[1]) for p in corners]
        worn = 1.0
        if max(abs(c) for c in n) < 0.93 and material in ('wood', 'iron'):
            worn = 1.3 if material == 'wood' else 1.6  # edges rubbed bright
        parts.setdefault(material, []).append((corners, uvs, tuple(c * worn for c in colour)))
    bm.free()


def box(material, size, at, turn=(0, 0, 0), bevel=0, colour=(1, 1, 1), grain=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector(v.co[i] * size[i] for i in range(3))
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect='EDGES')
    matrix = Matrix.Translation(at) @ Matrix.Rotation(turn[2], 4, 'Z') @ Matrix.Rotation(turn[1], 4, 'Y') @ Matrix.Rotation(turn[0], 4, 'X')
    bm.verts.index_update()
    points = [matrix @ v.co for v in bm.verts]
    faces = [[v.index for v in f.verts] for f in bm.faces]
    bm.free()
    solid(material, points, faces, colour, max(range(3), key=lambda i: size[i]) if grain is None else grain)


def loft(material, rings, colour=(1, 1, 1), grain=2, uv=None, caps=True):
    n = len(rings[0])
    points = [Vector(p) for ring in rings for p in ring]
    faces = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i)
             for k in range(len(rings) - 1) for i in range(n)]
    if caps:
        faces += [tuple(range(n)), tuple(range((len(rings) - 1) * n, len(rings) * n))]
    solid(material, points, faces, colour, grain, uv)


def rod(material, a, b, radius, sides=6, colour=(1, 1, 1), end=None):
    """A round bar from a to b."""
    a, b = Vector(a), Vector(b)
    turn = (b - a).to_track_quat('Z', 'Y')
    rings = [[p + turn @ Vector((math.cos(i / sides * TAU) * r, math.sin(i / sides * TAU) * r, 0)) for i in range(sides)]
             for p, r in ((a, radius), (b, radius if end is None else end))]
    loft(material, rings, colour)


def rivet(at, out, r=0.0045):
    """A domed nail head, sunk a little into whatever it holds."""
    at, out = Vector(at), Vector(out)
    rod('iron', at - out * 0.002, at + out * 0.003, r, 5, (1.5, 1.45, 1.4), end=r * 0.55)


# --- Stock (tiller): a groove for the bolt along the top ---
def section(z, half, low, high):
    c = 0.007
    return [(-half, low + c, z), (-half + c, low, z), (half - c, low, z), (half, low + c, z),
            (half, high - c, z), (half - c, high, z), (0.008, high, z), (0, high - 0.006, z),
            (-0.008, high, z), (-half + c, high, z), (-half, high - c, z)]


loft('wood', [section(*s) for s in (
    (-0.170, 0.021, 0.010, 0.040), (-0.155, 0.027, 0.000, 0.045), (-0.085, 0.027, 0.000, 0.045),
    (-0.060, 0.0225, 0.000, 0.045), (0.085, 0.0225, 0.000, 0.045), (0.140, 0.028, 0.000, 0.045),
    (0.190, 0.028, 0.000, 0.045), (0.200, 0.024, 0.006, 0.043))])

# --- Magazine: a flat wooden box on iron posts, the bolt and string pass under it ---
box('wood', (0.050, 0.046, 0.158), (0, 0.080, 0.064), bevel=0.004, colour=(0.85, 0.82, 0.8), grain=2)
box('wood', (0.042, 0.007, 0.146), (0, 0.1055, 0.064), bevel=0.002, colour=(1.1, 1.05, 1.0), grain=2)  # lid
for z in (0.014, 0.124):
    for s in (-1, 1):
        box('iron', (0.007, 0.060, 0.016), (s * 0.0245, 0.058, z))  # post
        rivet((s * 0.028, 0.034, z), (s, 0, 0))
    box('iron', (0.055, 0.006, 0.013), (0, 0.104, z))  # band over the top
box('iron', (0.052, 0.050, 0.006), (0, 0.080, 0.144), colour=(0.8, 0.8, 0.8))  # front plate

# --- Lever that works the magazine: two bars up from the stock, joined by a grip ---
for s in (-1, 1):
    a, b = Vector((s * 0.031, 0.022, -0.100)), Vector((s * 0.031, 0.110, -0.034))
    d = b - a
    box('iron', (0.008, d.length, 0.013), (a + b) / 2, (math.atan2(d.z, d.y), 0, 0), bevel=0.002)
    rivet((s * 0.035, 0.022, -0.100), (s, 0, 0), 0.008)
    box('iron', (0.008, 0.010, 0.050), (s * 0.028, 0.099, -0.026))  # link to the magazine
rod('wood', (-0.040, 0.110, -0.034), (0.040, 0.110, -0.034), 0.0095, 8, (0.7, 0.65, 0.62))
for s in (-1, 1):
    rod('iron', (s * 0.038, 0.110, -0.034), (s * 0.045, 0.110, -0.034), 0.011, 8)

# --- Nut that holds the drawn string, and its plates ---
NUT_Z = -0.043
for s in (-1, 1):
    box('iron', (0.006, 0.032, 0.046), (s * 0.0232, 0.028, NUT_Z), bevel=0.0018)
    rivet((s * 0.026, 0.028, NUT_Z), (s, 0, 0), 0.008)
    box('iron', (0.006, 0.018, 0.010), (s * 0.008, 0.049, NUT_Z - 0.001))  # claw
rod('iron', (-0.012, 0.038, NUT_Z), (0.012, 0.038, NUT_Z), 0.0095, 8)

# --- Iron on the stock: nose bands, butt cap ---
for s in (-1, 1):
    box('iron', (0.005, 0.040, 0.022), (s * 0.0285, 0.022, 0.187))
    rivet((s * 0.031, 0.022, 0.187), (s, 0, 0))
    box('iron', (0.005, 0.037, 0.018), (s * 0.0272, 0.022, -0.135))
    rivet((s * 0.030, 0.022, -0.135), (s, 0, 0))
box('iron', (0.050, 0.034, 0.008), (0, 0.023, -0.170), bevel=0.002)
box('iron', (0.056, 0.008, 0.046), (0, 0.039, 0.155))  # plate clamping the prod, under the bolt
for s in (-1, 1):
    box('iron', (0.009, 0.046, 0.040), (s * 0.031, 0.024, 0.167), bevel=0.0025)
    rivet((s * 0.0355, 0.036, 0.155), (s, 0, 0))
    rivet((s * 0.0355, 0.012, 0.180), (s, 0, 0))

# --- Prod: thick in the middle, tapering, swept back with the tips flicking forward again ---
# (x, y, z, height, thickness) for the right arm; mirrored for the left
ARM = [(0.000, 0.022, 0.172, 0.025, 0.017), (0.040, 0.022, 0.172, 0.025, 0.017), (0.085, 0.026, 0.168, 0.022, 0.0145),
       (0.130, 0.033, 0.156, 0.019, 0.012), (0.175, 0.041, 0.137, 0.017, 0.010), (0.212, 0.046, 0.118, 0.015, 0.009),
       (0.232, 0.047, 0.114, 0.012, 0.008), (0.246, 0.047, 0.119, 0.008, 0.006)]
path = [(-x, y, z, h, t) for x, y, z, h, t in ARM[:0:-1]] + ARM
rings = []
for i, (x, y, z, h, t) in enumerate(path):
    a, b = path[max(i - 1, 0)], path[min(i + 1, len(path) - 1)]
    along = Vector((b[0] - a[0], 0, b[2] - a[2])).normalized()
    fore = Vector((-along.z, 0, along.x))  # towards +Z
    mid = Vector((x, y, z))
    rings.append([mid + fore * (t / 2 * u) + Vector((0, h / 2 * v, 0))
                  for u, v in ((-1, -0.6), (-0.5, -1), (0.5, -1), (1, -0.6), (1, 0.6), (0.5, 1), (-0.5, 1), (-1, 0.6))])
loft('iron', rings, (1.15, 1.15, 1.2), grain=0)
NOCK = Vector((0.229, 0.047, 0.114))
for s in (-1, 1):
    box('iron', (0.008, 0.019, 0.016), (s * NOCK.x, NOCK.y, NOCK.z - 0.0005), (0, s * 0.25, 0), colour=(0.6, 0.55, 0.5))

# --- String, drawn back to the nut ---
for s in (-1, 1):
    tip = Vector((s * NOCK.x, 0.047, NOCK.z - 0.0065))
    rod('string', tip, (s * 0.006, 0.047, NUT_Z + 0.004), 0.0028, 5)
rod('string', (-0.0075, 0.047, NUT_Z + 0.004), (0.0075, 0.047, NUT_Z + 0.004), 0.0034, 5, (0.7, 0.65, 0.6))
for s in (-1, 1):  # serving wrapped round the ends
    tip = Vector((s * NOCK.x, 0.047, NOCK.z - 0.0065))
    rod('string', tip, tip.lerp(Vector((s * 0.006, 0.047, NUT_Z + 0.004)), 0.12), 0.0042, 5, (0.55, 0.45, 0.35))


# --- Straps round the forearm, with buckles ---
def round_arm(angle, radius, z):
    return Vector((radius * math.cos(angle), ARM_Y + radius * math.sin(angle), z))


GAP = math.radians(21)  # the ends are nailed under the stock
for z in (-0.10, 0.05):
    start, sweep, steps = math.pi / 2 + GAP, TAU - 2 * GAP, 18
    rings, lengths = [], []
    for i in range(steps + 1):
        a = start + sweep * i / steps
        wear = 1 + 0.02 * math.sin(i * 2.1 + z * 40)
        rings.append([round_arm(a, ARM_R, z - 0.0145 * wear), round_arm(a, ARM_R + 0.0045, z - 0.016 * wear),
                      round_arm(a, ARM_R + 0.0065, z - 0.011 * wear), round_arm(a, ARM_R + 0.0065, z + 0.011 * wear),
                      round_arm(a, ARM_R + 0.0045, z + 0.016 * wear), round_arm(a, ARM_R, z + 0.0145 * wear)])
    loft('leather', rings, uv=lambda p, n: (((math.atan2(p.y - ARM_Y, p.x) - math.pi / 2) % TAU) * ARM_R, p.z))
    for s in (-1, 1):  # tab where the strap is nailed to the stock
        box('leather', (0.020, 0.006, 0.032), (s * 0.019, -0.0015, z), colour=(0.85, 0.85, 0.85))
    # buckle on the outer side, high enough to be seen
    a = math.radians(5)
    out = Vector((math.cos(a), math.sin(a), 0))
    along = Vector((-math.sin(a), math.cos(a), 0))
    mid = round_arm(a, ARM_R + 0.0095, z)
    turn = (0, 0, a)  # x: out from the arm, y: along the strap
    for s in (-1, 1):
        box('iron', (0.007, 0.007, 0.046), mid + along * s * 0.016, turn, colour=(1.3, 1.2, 1.05))
        box('iron', (0.007, 0.039, 0.007), mid + Vector((0, 0, s * 0.020)), turn, colour=(1.3, 1.2, 1.05))
    box('iron', (0.005, 0.036, 0.005), mid + out * 0.003 - along * 0.001, turn, colour=(1.5, 1.4, 1.25))  # tongue
    # loose end of the strap, hanging past the buckle
    b = math.radians(-27)
    box('leather', (0.005, 0.042, 0.025), round_arm(b, ARM_R + 0.0082, z), (0, 0, b), colour=(1.2, 1.15, 1.1))

# pad between the arm and the stock
box('leather', (0.040, 0.007, 0.200), (0, -0.0015, -0.025), colour=(0.8, 0.8, 0.8))

# --- Bolt, about its own middle, along +Z ---
SHAFT = (0.20, 0.105, 0.045)  # the bolt's colours are whole, not tints
STEEL = (0.23, 0.24, 0.26)
FLIGHT = (0.30, 0.045, 0.03)
rod('bolt', (0, 0, -0.128), (0, 0, 0.096), 0.006, 8, SHAFT)
rod('bolt', (0, 0, -0.130), (0, 0, -0.120), 0.0072, 8, (0.05, 0.03, 0.02))  # nock
rod('bolt', (0, 0, 0.084), (0, 0, 0.100), 0.0078, 8, STEEL)  # socket
solid('bolt', [(0, 0, 0.130), (0.012, 0, 0.101), (0, 0.0062, 0.101), (-0.012, 0, 0.101), (0, -0.0062, 0.101), (0, 0, 0.090)],
      [(0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 1), (5, 2, 1), (5, 3, 2), (5, 4, 3), (5, 1, 4)], (0.36, 0.38, 0.41))
for angle in (0, math.pi / 2, math.pi):  # two flat, one up: nothing to drag in the groove
    out = Vector((math.cos(angle), math.sin(angle), 0))
    thick = Vector((-math.sin(angle), math.cos(angle), 0)) * 0.0009
    outline = [(0.004, -0.058), (0.004, -0.119), (0.018, -0.121), (0.017, -0.098)]
    loft('bolt', [[out * r + Vector((0, 0, z)) + thick * s for r, z in outline] for s in (-1, 1)], FLIGHT)


# --- Soft shadow and wear ---
def shade(materials):
    points, polygons = [], []
    for material in materials:
        for corners, _, _ in parts[material]:
            polygons.append(tuple(range(len(points), len(points) + len(corners))))
            points += corners
    tree = BVHTree.FromPolygons(points, polygons)
    rays = []
    for i in range(48):
        r, a = math.sqrt((i + 0.5) / 48), i * 2.39996
        rays.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r))))

    def light(point, normal, middle):
        start = point.lerp(middle, 0.08) + normal * 0.0008
        turn = normal.to_track_quat('Z', 'Y')
        total = 0
        for ray in rays:
            hit = tree.ray_cast(start, turn @ ray, 0.05)
            total += 1 if hit[0] is None else min(hit[3] / 0.05, 1) * 0.7
        return 0.35 + 0.65 * total / len(rays)
    return light


WEAPON = [m for m in parts if m != 'bolt']
lights = {m: None for m in parts}
together, alone = shade(WEAPON), shade(['bolt'])

bpy.ops.wm.read_factory_settings(use_empty=True)
LOOK = {  # plain colour, roughness, metalness: only for looking at it
    'wood': ((0.075, 0.045, 0.026), 0.75, 0.0), 'iron': ((0.09, 0.092, 0.1), 0.45, 0.85),
    'leather': ((0.085, 0.040, 0.019), 0.7, 0.0), 'string': ((0.45, 0.37, 0.24), 0.8, 0.0),
    'bolt': ((1, 1, 1), 0.55, 0.15),
}
for name, faces in parts.items():
    light = alone if name == 'bolt' else together
    points, polygons, uvs, colours = [], [], [], []
    index = {}
    for corners, uv, colour in faces:
        normal = Vector()
        for i, p in enumerate(corners):  # Newell
            q = corners[(i + 1) % len(corners)]
            normal += p.cross(q)
        normal.normalize()
        middle = sum(corners, Vector()) / len(corners)
        polygon = []
        for p in corners:
            key = tuple(round(c, 6) for c in p)
            if key not in index:
                index[key] = len(points)
                points.append((p.x, -p.z, p.y))
            polygon.append(index[key])
            level = light(p, normal, middle)
            patch = 1 + 0.22 * noise.noise(p * 38) + 0.12 * noise.noise(p * 110 + Vector((3, 1, 7)))
            tint = [c * level * patch for c in colour]
            if name == 'iron':  # rust where the noise says
                rust = max(noise.noise(p * 55 + Vector((9, 2, 4))) * 1.6, 0)
                tint = [tint[0] * (1 + 0.5 * rust), tint[1] * (1 - 0.05 * rust), tint[2] * (1 - 0.35 * rust)]
            colours += [*tint, 1]
        polygons.append(tuple(polygon))
        uvs += uv
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], polygons)
    mesh.uv_layers.new(name='UVMap').data.foreach_set('uv', [c for uv in uvs for c in uv])
    mesh.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', colours)
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=math.radians(32))
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    plain, rough, metal = LOOK[name]
    shader.inputs['Roughness'].default_value = rough
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Base Color'].default_value = (*plain, 1)
    tint, mix = nodes.new('ShaderNodeVertexColor'), nodes.new('ShaderNodeMix')
    tint.layer_name = 'Color'
    mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1
    mix.inputs[6].default_value = (*plain, 1)
    links.new(tint.outputs[0], mix.inputs[7])
    links.new(mix.outputs[2], shader.inputs['Base Color'])
    mesh.materials.append(material)
    thing = bpy.data.objects.new(name, mesh)
    if name == 'bolt':
        thing.location = (BOLT_AT.x, -BOLT_AT.z, BOLT_AT.y)
    bpy.context.scene.collection.objects.link(thing)
    mesh.calc_loop_triangles()
    print('PART', name, len(mesh.loop_triangles), 'triangles')

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'models/crossbow.blend'))
bpy.ops.export_scene.gltf(
    filepath=os.path.join(ROOT, 'public/models/crossbow.glb'), export_format='GLB', export_yup=True, export_animations=False,
    export_materials='EXPORT', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_tangents=False)
