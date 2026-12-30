"""
Builds the cottage: models/cottage.blend, public/models/cottage.glb and the wood texture.

    blender -b --factory-startup -P models/cottage.py

Written in the game's own axes: metres, Y up, porch towards +Z, origin at ground level in the middle
of the house. The glb has one mesh per material and no pictures: src/world/cottage.js puts the
game's materials on them by name. UVs are in metres, except the door's (one picture of a whole door).
Vertex colours hold soft shadow in the corners, moss, and the difference between one stone and the next.
"""
import math
import os
import random

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rnd = random.Random(11)
TAU = math.tau
STONE_TILE = 1.7  # metres in one copy of stone_roof.webp, as in surfaces.js

parts = {}  # material -> [(points, uvs, colour)]


def face(material, points, uvs, colour=(1, 1, 1)):
    parts.setdefault(material, []).append(([Vector(p) for p in points], uvs, colour))


def tone(low=0.8, high=1.1, moss=0.0):
    v = rnd.uniform(low, high)
    return (v * (1 - 0.3 * moss), v * (1 + 0.02 * moss), v * (1 - 0.5 * moss))


# --- Boxes: beams and stones ---
def rounded(size, bevel, rough=0.0):
    """Faces of a box about the origin, edges cut off, corners knocked about by `rough` metres."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector(v.co[i] * size[i] + rnd.uniform(-rough, rough) for i in range(3))
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect='EDGES')
    bm.normal_update()
    faces = [([v.co.copy() for v in f.verts], f.normal.copy()) for f in bm.faces]
    bm.free()
    return faces


def beam(size, at, turn=(0, 0, 0), material='timber', bevel=0.012, rough=0.004, colour=None, warp=None):
    """Wood, or iron. The grain runs along its longest side."""
    long = max(range(3), key=lambda i: size[i])
    matrix = Matrix.Translation(at) @ Euler(turn).to_matrix().to_4x4()
    shift = (rnd.random(), rnd.random())
    colour = colour or tone(0.7, 1.1)
    for points, normal in rounded(size, bevel, rough):
        flat = max((i for i in range(3) if i != long), key=lambda i: abs(normal[i]))
        across = 3 - long - flat
        if abs(normal[long]) > 0.8:  # sawn end
            uvs = [(p[flat] * 0.4 + shift[0], p[across] + shift[1]) for p in points]
        else:
            uvs = [(p[long] + shift[0], p[across] + shift[1]) for p in points]
        points = [matrix @ p for p in points]
        face(material, [warp(p) for p in points] if warp else points, uvs, colour)


def between(a, b, width, depth, **options):
    """A beam from a to b. depth: how thick it is up and down, as far as it can be."""
    a, b = Vector(a), Vector(b)
    along = (b - a).normalized()
    side = along.cross(Vector((0, 1, 0)))
    side = side.normalized() if side.length > 0.01 else Vector((1, 0, 0))
    up = side.cross(along)
    turn = Matrix((along, up, side)).transposed().to_euler()
    beam(((b - a).length, depth, width), (a + b) / 2, turn, **options)


def stone(size, at, turn=(0, 0, 0), bevel=0.0, rough=0.012, colour=None, warp=None, flat=1):
    """One block, showing one of the blocks in stone_roof.webp. flat: the axis its broad face looks along."""
    row, column = rnd.randrange(8), rnd.randrange(4)
    u0, v0 = column * 0.2 + (0.102 if row % 2 else 0) + 0.02, 1 - (row + 1) * 0.125 + 0.018
    wide, high = 0.158, 0.09
    axes = [i for i in range(3) if i != flat]
    matrix = Matrix.Translation(at) @ Euler(turn).to_matrix().to_4x4()
    colour = colour or tone()
    for points, normal in rounded(size, bevel, rough):
        a, b = axes
        if abs(normal[flat]) < 0.7:  # the narrow sides
            a, b = (axes[1], flat) if abs(normal[axes[0]]) > abs(normal[axes[1]]) else (axes[0], flat)
        uvs = [((u0 + wide * min(max(p[a] / size[a] + 0.5, 0), 1)) * STONE_TILE,
                (v0 + high * min(max(p[b] / size[b] + 0.5, 0), 1) * (0.25 if b == flat else 1)) * STONE_TILE) for p in points]
        points = [matrix @ p for p in points]
        face('stone', [warp(p) for p in points] if warp else points, uvs, colour)


def course(start, end, y, height, depth, long=(0.3, 0.55), moss=0.0):
    """A row of stones along a line on the ground."""
    start, end = Vector((start[0], y, start[1])), Vector((end[0], y, end[1]))
    line = end - start
    count = max(round(line.length / sum(long) * 2), 1)
    cuts = [0] + [(i + rnd.uniform(-0.22, 0.22)) / count for i in range(1, count)] + [1]
    yaw = math.atan2(-line.z, line.x)
    for a, b in zip(cuts, cuts[1:]):
        high = height * rnd.uniform(0.87, 1.04)
        size = ((b - a) * line.length - 0.012, high, depth + rnd.uniform(-0.04, 0.03))
        stone(size, start + line * (a + b) / 2 + Vector((0, high / 2, 0)), (rnd.uniform(-0.03, 0.03), yaw + rnd.uniform(-0.025, 0.025), rnd.uniform(-0.015, 0.015)),
              bevel=0.032, rough=0.016,
              colour=tone(0.85, 1.2, moss * rnd.random()), flat=2)


# --- Brick walls, with holes in them ---
WALL_TOP = 2.96
ROOF = lambda z: 4.8 - abs(z) * 2.1 / 2.74  # underside of the roof


def steps(low, high, cuts, size=0.5):
    marks = sorted({low, high, *[c for c in cuts if low < c < high]})
    out = [low]
    for a, b in zip(marks, marks[1:]):
        n = max(math.ceil((b - a) / size), 1)
        out += [a + (b - a) * (i + 1) / n for i in range(n)]
    return out


def wall(place, half, holes, top, deep=0.2):
    """place(a, y, inwards) -> point; a runs to the right as seen from outside. holes: (a0, a1, y0, y1)."""
    columns = steps(-half, half, [0, *[a for h in holes for a in h[:2]]])
    rows = steps(0.22, 2.7, [y for h in holes for y in h[2:]])
    for a0, a1 in zip(columns, columns[1:]):
        for y0, y1 in zip(rows, rows[1:]):
            middle = ((a0 + a1) / 2, (y0 + y1) / 2)
            if any(h[0] < middle[0] < h[1] and h[2] < middle[1] < h[3] for h in holes):
                continue
            corners = [(a0, y0), (a1, y0), (a1, y1), (a0, y1)]
            face('brick', [place(a, y, 0) for a, y in corners], corners)
        levels = 4 if max(top(a0), top(a1)) > 3.2 else 1  # tall gable pieces shade badly whole
        for k in range(levels):
            high = lambda a, k: 2.7 + (top(a) - 2.7) * k / levels
            corners = [(a0, high(a0, k)), (a1, high(a1, k)), (a1, high(a1, k + 1)), (a0, high(a0, k + 1))]
            face('brick', [place(a, y, 0) for a, y in corners], corners)
    for a0, a1, y0, y1 in holes:  # the thickness of the wall
        for (a, y), (b, z) in [((a0, y0), (a0, y1)), ((a0, y1), (a1, y1)), ((a1, y1), (a1, y0)), ((a1, y0), (a0, y0))]:
            uvs = [(a, y), (b, z), (b, z), (a, y)]
            uvs = [(u + d if a == b else u, v + d if a != b else v) for (u, v), d in zip(uvs, (0, 0, deep, deep))]
            face('brick', [place(a, y, 0), place(b, z, 0), place(b, z, deep), place(a, y, deep)][::-1], uvs[::-1])


FRONT = lambda a, y, d: (a, y, 2.4 - d)
BACK = lambda a, y, d: (-a, y, -2.4 + d)
RIGHT = lambda a, y, d: (3.4 - d, y, -a)
LEFT = lambda a, y, d: (-3.4 + d, y, a)


def window(place, a, y, wide, high, shutters=True):
    """Fills a hole in a wall: lit glass, bars, frame, sill, lintel and shutters. a: its middle; y: its foot."""
    def box(da, dy, w, h, inwards, thick, **options):
        p = Vector(place(a + da, y + dy, inwards))
        depth_is_x = abs(Vector(place(0, 0, 1)).x - Vector(place(0, 0, 0)).x) > 0.5
        beam((thick, h, w) if depth_is_x else (w, h, thick), p, **options)
    corners = [(-wide / 2, 0), (wide / 2, 0), (wide / 2, high), (-wide / 2, high)]
    face('glow', [place(a + u, y + v, 0.15) for u, v in corners], corners)
    for s in (-1, 1):
        box(s * (wide / 2 - 0.035), high / 2, 0.07, high, 0.1, 0.1)
        box(0, high / 2 + s * (high / 2 - 0.035), wide, 0.07, 0.1, 0.1)
    box(0, high / 2, 0.05, high - 0.1, 0.12, 0.05, bevel=0.006)
    for t in (1, 2):
        box(0, high * t / 3, wide - 0.1, 0.03, 0.125, 0.035, bevel=0.005)
    box(0, -0.05, wide + 0.24, 0.1, 0.0, 0.26)
    box(0, high + 0.09, wide + 0.36, 0.18, 0.06, 0.2)
    if not shutters:
        return
    for s in (-1, 1):
        colour = tone(0.65, 0.85)
        for i in range(3):
            box(s * (wide / 2 + 0.11 + i * 0.145), high / 2, 0.138, high - rnd.uniform(0, 0.03), -0.035, 0.035, bevel=0.006,
                colour=tuple(c * rnd.uniform(0.85, 1.15) for c in colour))
        for h in (0.2, 0.8):
            box(s * (wide / 2 + 0.255), high * h, 0.41, 0.09, -0.065, 0.03, bevel=0.006, colour=colour)
            box(s * (wide / 2 + 0.14), high * h, 0.24, 0.03, -0.084, 0.01, material='iron', bevel=0, rough=0)


# Foundation: two rows of stones, sunk in the ground
for y, height, out in ((-0.42, 0.36, 0.05), (-0.06, 0.32, 0.02)):
    x, z = 3.4 + out - 0.1, 2.4 + out - 0.1
    for start, end in (((-x, z), (x, z)), ((x, -z), (-x, -z)), ((x, z), (x, -z)), ((-x, -z), (-x, z))):
        course(start, end, y, height, 0.3, moss=1.0)
# dark fill behind the stones, so the joints never show daylight
for (ax, az), (bx, bz) in (((-3.3, 2.3), (3.3, 2.3)), ((3.3, 2.3), (3.3, -2.3)), ((3.3, -2.3), (-3.3, -2.3)), ((-3.3, -2.3), (-3.3, 2.3))):
    face('stone', [(ax, -0.4, az), (bx, -0.4, bz), (bx, 0.23, bz), (ax, 0.23, az)], [(0, 0), (1, 0), (1, 0.1), (0, 0.1)], (0.2, 0.2, 0.18))

DOOR = (-1.4, -0.4, 0.25, 2.25)
wall(FRONT, 3.4, [DOOR, (1.0, 2.2, 1.1, 2.1)], lambda a: WALL_TOP)
wall(BACK, 3.4, [(-1.6, -0.6, 1.2, 2.1)], lambda a: WALL_TOP)
wall(RIGHT, 2.4, [(-0.45, 0.45, 1.1, 2.1)], ROOF)
wall(LEFT, 2.4, [(0.55, 1.35, 1.1, 2.1)], ROOF)
window(FRONT, 1.6, 1.1, 1.2, 1.0)
window(BACK, -1.1, 1.2, 1.0, 0.9)
window(RIGHT, 0, 1.1, 0.9, 1.0)
window(LEFT, 0.95, 1.1, 0.8, 1.0, shutters=False)

# Door
x0, x1, y0, y1 = DOOR
face('door', [(x0, y0, 2.29), (x1, y0, 2.29), (x1, y1, 2.29), (x0, y1, 2.29)], [(0, 0), (1, 0), (1, 1), (0, 1)])
for x in (x0 - 0.02, x1 + 0.02):
    beam((0.16, 2.0, 0.22), (x, 1.25, 2.37))
beam((1.5, 0.2, 0.26), (-0.9, 2.33, 2.38))
beam((1.0, 0.06, 0.24), (-0.9, 0.27, 2.38), colour=(0.6, 0.6, 0.6))
for y in (0.6, 1.9):
    beam((0.72, 0.06, 0.02), (-0.98, y, 2.3), material='iron', bevel=0.004, rough=0.002)
    for i in range(4):
        beam((0.03, 0.03, 0.03), (-1.28 + i * 0.2, y, 2.31), material='iron', bevel=0.008, rough=0)
beam((0.07, 0.2, 0.02), (-0.53, 1.24, 2.3), material='iron', bevel=0.004, rough=0)
for i in range(10):  # ring
    a, b = i / 10 * TAU, (i + 1) / 10 * TAU
    between((-0.53 + 0.055 * math.sin(a), 1.2 + 0.055 * math.cos(a), 2.325), (-0.53 + 0.055 * math.sin(b), 1.2 + 0.055 * math.cos(b), 2.325),
            0.018, 0.018, material='iron', bevel=0, rough=0)

# --- Main roof ---
SLOPE = math.atan2(2.3, 3.0)
LENGTH = math.hypot(2.3, 3.0)


def sag(p):
    """An old roof: the ridge hangs a little between the gables."""
    high = min(max((p.y - 2.5) / 1.5, 0), 1)
    lift = 0.17 * max(1 - (p.x / 3.7) ** 2, 0) * high
    wave = 0.022 * math.sin(p.x * 2.3 + (1.7 if p.z < 0 else 0)) * math.sin(math.pi * high)
    return Vector((p.x, p.y - lift + wave, p.z))


def on_roof(side, x, down, out):
    """down: metres from the ridge along the slope; out: metres off the surface."""
    return Vector((x, 5.0 - down * math.sin(SLOPE) + out * math.cos(SLOPE), side * (down * math.cos(SLOPE) + out * math.sin(SLOPE))))


for side in (1, -1):
    for i in range(6):  # boards under the stones
        beam((1.3, 0.07, LENGTH - 0.04), on_roof(side, -3.25 + i * 1.3, LENGTH / 2, -0.125), (side * SLOPE, 0, 0), bevel=0, rough=0, colour=(0.6, 0.6, 0.6), warp=sag)
    rows = 11
    show = (LENGTH + 0.04) / rows
    for row in range(rows):
        down = LENGTH + 0.06 - (row + 0.5) * show
        x = -3.95 - (rnd.uniform(0.1, 0.3) if row % 2 else 0)
        while x < 3.93:
            wide = rnd.uniform(0.27, 0.62)
            a, b = max(x, -3.95), min(x + wide, 3.95)
            x += wide
            if b - a < 0.1:
                continue
            moss = max(rnd.random() * 1.5 - 0.6 - row * 0.03, 0) * (1.1 if side < 0 else 0.8)
            stone((b - a - 0.014, rnd.uniform(0.038, 0.07), show + rnd.uniform(0.11, 0.19)), on_roof(side, (a + b) / 2, down - 0.03 + rnd.uniform(-0.035, 0.03), -0.045 + rnd.uniform(0, 0.016)),
                  (side * (SLOPE - 0.075) + rnd.uniform(-0.018, 0.018), rnd.uniform(-0.05, 0.05), rnd.uniform(-0.028, 0.028)),
                  rough=0.014, colour=tone(0.72, 1.18, min(moss, 1)), warp=sag)
    x = -3.97
    while x < 3.9:  # ridge
        wide = min(rnd.uniform(0.42, 0.55), 3.97 - x)
        stone((wide - 0.01, 0.05, 0.3), on_roof(side, x + wide / 2, 0.13, 0.03), (side * SLOPE, 0, 0), rough=0.008, colour=tone(0.85, 1.15), warp=sag)
        x += wide
    for x in (-3.86, 3.86):  # boards along the gables
        between(on_roof(side, x, 0.02, -0.2), on_roof(side, x, LENGTH - 0.03, -0.2), 0.06, 0.2)
    for i in range(12):  # rafter tails
        x = -3.55 + i * 7.1 / 11
        if side > 0 and -2.9 < x < 1.1:
            continue  # the porch is there
        between(on_roof(side, x, 2.7, -0.22), on_roof(side, x, LENGTH - 0.1, -0.22), 0.09, 0.12)

# Timber in the gables, and the beams the roof rests on
for s in (-1, 1):
    x = s * 3.43
    beam((0.14, 0.2, 5.1), (x, 2.72, 0))
    beam((0.12, 1.78, 0.18), (x, 3.7, 0))
    for side in (-1, 1):
        between((x, 2.82, side * 1.5), (x, 3.75, side * 0.12), 0.1, 0.15)
    for z in (-2.3, 2.3):
        beam((0.34, 0.14, 0.18), (s * 3.62, 2.72, z))
beam((6.9, 0.2, 0.14), (0, 2.6, -2.44))
beam((2.3, 0.2, 0.14), (2.3, 2.6, 2.44))
beam((0.7, 0.2, 0.14), (-3.1, 2.6, 2.44))

# Corner posts
for x in (-3.4, 3.4):
    for z in (-2.4, 2.4):
        beam((0.17, 2.4, 0.17), (x, 1.46, z), bevel=0.022, rough=0.007)

# --- Chimney, 1 x 1.1 m ---
CX, CZ = -2.7, -1.0


def shaft(w, d, low, high):
    levels = steps(low, high, [], 0.6)
    for (x0, z0), (x1, z1), u in [((-w, d), (w, d), 0), ((w, d), (w, -d), 1), ((w, -d), (-w, -d), 2), ((-w, -d), (-w, d), 3)]:
        run = math.hypot(x1 - x0, z1 - z0)
        for a, b in zip(levels, levels[1:]):
            face('brick', [(CX + x0, a, CZ + z0), (CX + x1, a, CZ + z1), (CX + x1, b, CZ + z1), (CX + x0, b, CZ + z0)],
                 [(u * 1.05, a), (u * 1.05 + run, a), (u * 1.05 + run, b), (u * 1.05, b)])


shaft(0.5, 0.55, 3.0, 5.0)
shaft(0.42, 0.47, 5.0, 5.72)
for y, w, d, h in ((5.0, 0.52, 0.57, 0.1), (5.7, 0.5, 0.55, 0.1), (5.8, 0.57, 0.62, 0.16)):
    t = 0.26
    for s in (-1, 1):
        for i in (-1, 1):
            stone((w - 0.008, h, t), (CX + i * w / 2, y + h / 2, CZ + s * (d - t / 2)), bevel=0.012, rough=0.006)
        stone((t, h, 2 * (d - t) - 0.01), (CX + s * (w - t / 2), y + h / 2, CZ), bevel=0.012, rough=0.006)
face('flue', [(CX - 0.35, 5.86, CZ + 0.4), (CX + 0.35, 5.86, CZ + 0.4), (CX + 0.35, 5.86, CZ - 0.4), (CX - 0.35, 5.86, CZ - 0.4)], [(0, 0), (1, 0), (1, 1), (0, 1)])

# --- Porch: its floor is at 0.25, which is what the player stands on ---
for (start, end) in (((-2.55, 3.98), (0.75, 3.98)), ((0.68, 4.05), (0.68, 2.5)), ((-2.48, 2.5), (-2.48, 4.05))):
    course(start, end, -0.3, 0.49, 0.2, moss=1.0)
x = -2.6
while x < 0.79:
    wide = min(rnd.uniform(0.17, 0.25), 0.8 - x)
    beam((wide - 0.008, 0.055, 1.66 + rnd.uniform(-0.03, 0.02)), (x + wide / 2, 0.222, 3.31), bevel=0.007, rough=0.002)
    x += wide
stone((1.3, 0.2, 0.42), (-0.9, 0.02, 4.34), bevel=0.025, rough=0.02, colour=tone(1, 1.1, 0.3))
for x in (-2.4, 0.6):
    beam((0.15, 1.95, 0.15), (x, 1.2, 3.95), bevel=0.02)
    beam((0.22, 0.1, 0.22), (x, 0.3, 3.95))
    inwards = 1 if x < -0.9 else -1
    between((x + inwards * 0.05, 1.68, 3.95), (x + inwards * 0.5, 2.12, 3.95), 0.08, 0.1)
    between((x, 1.72, 3.9), (x, 2.2, 3.4), 0.08, 0.1)
    between((x, 2.42, 2.42), (x, 2.17, 4.12), 0.1, 0.12)
beam((3.7, 0.15, 0.14), (-0.9, 2.18, 3.95), bevel=0.018)
TILT = 0.16
porch = lambda x, along, out: Vector((x, 2.48 - along * math.sin(TILT) + out, 3.25 + along * math.cos(TILT)))
beam((3.76, 0.04, 1.9), porch(-0.9, 0, -0.06), (TILT, 0, 0), bevel=0, rough=0, colour=(0.6, 0.6, 0.6))
for row in range(5):
    along = 0.85 - row * 0.4
    x = -2.84 - (0.2 if row % 2 else 0)
    while x < 1.02:
        wide = rnd.uniform(0.36, 0.56)
        a, b = max(x, -2.84), min(x + wide, 1.04)
        x += wide
        if b - a > 0.1:
            stone((b - a - 0.012, 0.045, 0.5), porch((a + b) / 2, along, rnd.uniform(0, 0.01)), (TILT - 0.06, rnd.uniform(-0.025, 0.025), rnd.uniform(-0.012, 0.012)),
                  rough=0.009, colour=tone(0.75, 1.15, max(rnd.random() * 1.4 - 0.6, 0)))

# Lantern round the porch light in landmarks.js, whose flame is at (0.35, 1.9, 3.7)
iron = dict(material='iron', bevel=0.004, rough=0)
beam((0.012, 0.28, 0.012), (0.35, 2.21, 3.7), material='iron', bevel=0, rough=0)
beam((0.05, 0.05, 0.05), (0.35, 2.155, 3.7), **iron)
tip = Vector((0.35, 2.15, 3.7))
eaves = [Vector((0.35 + i * 0.15, 2.045, 3.7 + j * 0.15)) for i, j in ((-1, 1), (1, 1), (1, -1), (-1, -1))]
for i in range(4):
    face('iron', [eaves[i], eaves[(i + 1) % 4], tip], [(0, 0), (0.3, 0), (0.15, 0.18)])
face('iron', eaves[::-1], [(0, 0), (0.3, 0), (0.3, 0.3), (0, 0.3)])
beam((0.1, 0.03, 0.1), (0.35, 1.713, 3.7), **iron)
beam((0.24, 0.025, 0.24), (0.35, 1.74, 3.7), **iron)
for i in (-1, 1):
    for j in (-1, 1):
        beam((0.022, 0.3, 0.022), (0.35 + i * 0.105, 1.895, 3.7 + j * 0.105), material='iron', bevel=0, rough=0)

# Firewood under the front window: whole and split logs, sawn ends out
for row, count in enumerate((8, 7, 5)):
    for i in range(count):
        r = rnd.uniform(0.064, 0.088)
        at = Vector((1.0 + (i + row * 0.5) * 0.17 + rnd.uniform(-0.012, 0.012), 0.062 + row * 0.14 + rnd.uniform(-0.008, 0.008), 2.68 + rnd.uniform(-0.008, 0.008)))
        colour = tone(0.65, 1.0)
        turn, shift = rnd.random() * TAU, rnd.random()
        sides = rnd.choice((3, 4, 7, 7))
        r *= 1.15 if sides < 7 else 1
        ring = [Vector((r * math.cos(k / sides * TAU + turn) * rnd.uniform(0.85, 1.05), r * math.sin(k / sides * TAU + turn) * rnd.uniform(0.85, 1.05), 0)) for k in range(sides)]
        half = Vector((0, 0, rnd.uniform(0.15, 0.172)))
        for k in range(sides):
            p, q = ring[k], ring[(k + 1) % sides]
            v = k * 0.11 + shift
            face('timber', [at + p + half, at + p - half, at + q - half, at + q + half], [(0.34, v), (0, v), (0, v + 0.11), (0.34, v + 0.11)], tuple(c * 0.55 for c in colour))
        pale = (colour[0] * 1.9, colour[1] * 1.7, colour[2] * 1.4)
        face('timber', [at + p + half for p in ring], [(p.x * 0.3 + shift, p.y + turn) for p in ring], pale)


# --- Soft shadow: how much of the sky each corner sees ---
def weather(p):
    """Old brick: broad patches, damp and green near the ground."""
    v = 1 + 0.28 * noise.noise(p * 0.9) + 0.14 * noise.noise(p * 2.3 + Vector((7, 3, 1)))
    damp = min(max((1.0 - p.y + 0.4 * noise.noise(p * 1.7)) / 0.75, 0), 1)
    return (v * (1 - 0.42 * damp), v * (1 - 0.3 * damp), v * (1 - 0.4 * damp))


def shade():
    points, polygons = [], []
    for material, faces in parts.items():
        for corners, _, _ in faces:
            polygons.append(range(len(points), len(points) + len(corners)))
            points += corners
    polygons.append(range(len(points), len(points) + 4))
    points += [Vector(p) for p in ((-20, 0, 20), (20, 0, 20), (20, 0, -20), (-20, 0, -20))]
    tree = BVHTree.FromPolygons(points, [tuple(p) for p in polygons])
    rays = []
    for i in range(56):
        r, a = math.sqrt((i + 0.5) / 56), i * 2.39996
        rays.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r))))
    seen = {}

    def light(point, normal, middle):
        start = point.lerp(middle, 0.04) + normal * 0.012
        key = (*(round(c, 2) for c in start), *(round(c, 1) for c in normal))
        if key not in seen:
            turn = normal.to_track_quat('Z', 'Y')
            total = 0
            for ray in rays:
                hit = tree.ray_cast(start, turn @ ray, 1.4)
                total += 1 if hit[0] is None else min(hit[3] / 1.4, 1) ** 1.2 * 0.8
            seen[key] = 0.3 + 0.7 * total / len(rays)
        return seen[key]
    return light


light = shade()


# --- Wood texture: 1 x 1 m, grain along U ---
def make_wood(size=512):
    noise = np.random.default_rng(5)
    fx, fy = np.meshgrid(np.fft.fftfreq(size) * size, np.fft.fftfreq(size) * size)

    def grain(long, fine):
        spectrum = np.fft.fft2(noise.normal(size=(size, size))) * np.exp(-(fx / long) ** 2 - (fy / fine) ** 2)
        field = np.real(np.fft.ifft2(spectrum))
        return field / field.std()
    broad, fibre, fuzz, bend = grain(2.5, 14), grain(4, 70), grain(30, 200), grain(2.2, 5)
    across = np.arange(size)[:, None] / size
    lines = (0.5 + 0.5 * np.sin(TAU * (34 * across + 0.9 * bend + 0.12 * broad))) ** 4
    # checks: thin splits running with the grain, only here and there
    cracks = np.clip(1 - np.abs(grain(2.2, 22)) / 0.11, 0, 1) * np.clip((grain(3.5, 16) - 0.35) * 1.6, 0, 1)
    height = 0.2 * broad + 0.3 * fibre + 0.15 * fuzz - 0.7 * lines - 2.4 * cracks
    t = np.clip(0.55 + 0.11 * broad + 0.14 * fibre + 0.08 * fuzz - 0.26 * lines, 0, 1)[..., None]
    colour = (1 - t) * np.array([0.17, 0.125, 0.09]) + t * np.array([0.49, 0.405, 0.305])
    silver = np.clip(0.45 * grain(3, 9) - 0.05, 0, 0.65)[..., None]
    colour = colour * (1 - silver) + silver * colour.mean(-1, keepdims=True) * np.array([1.08, 1.06, 1.02])
    colour *= 1 - 0.65 * cracks[..., None]
    colour = np.clip(colour, 0, 1)
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * 0.35
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * 0.35
    normal = np.stack([-dx, -dy, np.ones_like(dx)], -1)
    normal = normal / np.linalg.norm(normal, axis=-1, keepdims=True) * 0.5 + 0.5
    scene = bpy.context.scene
    scene.view_settings.view_transform = 'Standard'
    settings = scene.render.image_settings
    settings.file_format, settings.color_mode, settings.quality = 'WEBP', 'RGB', 82
    for name, pixels in (('timber', colour), ('timber_normal', normal)):
        image = bpy.data.images.new(name, size, size)
        image.pixels.foreach_set(np.concatenate([pixels, np.ones((size, size, 1))], -1).astype('f').ravel())
        path = os.path.join(ROOT, 'public/textures', f'{name}.webp')
        image.filepath_raw, image.file_format = path, 'WEBP'
        image.save(quality=82)


# --- Meshes ---
bpy.ops.wm.read_factory_settings(use_empty=True)
make_wood()
LOOK = {  # only for looking at it in Blender
    'brick': ((0.35, 0.13, 0.08), 'red_brick', 1.5), 'stone': ((0.2, 0.2, 0.18), 'stone_roof', STONE_TILE),
    'timber': ((0.2, 0.14, 0.09), 'timber', 1), 'door': ((0.2, 0.08, 0.03), 'door', 1),
    'iron': ((0.02, 0.02, 0.025), None, 1), 'glow': ((1, 0.45, 0.1), None, 1), 'flue': ((0, 0, 0), None, 1),
}
objects = []
for name, faces in parts.items():
    points, polygons, uvs, colours = [], [], [], []
    for corners, uv, colour in faces:
        normal = (corners[1] - corners[0]).cross(corners[2] - corners[1])
        if normal.length < 1e-9:
            normal = (corners[2] - corners[0]).cross(corners[-1] - corners[0])
        normal.normalize()
        middle = sum(corners, Vector()) / len(corners)
        polygons.append(tuple(range(len(points), len(points) + len(corners))))
        points += [(p.x, -p.z, p.y) for p in corners]
        uvs += uv
        for p in corners:
            level = 1 if name in ('glow', 'flue') else light(p, normal, middle)
            patch = weather(p) if name == 'brick' else (1, 1, 1)
            colours += [*(c * level * w for c, w in zip(colour, patch)), 1]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], polygons)
    mesh.uv_layers.new(name='UVMap').data.foreach_set('uv', [c for uv in uvs for c in uv])
    mesh.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', colours)
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    plain, picture, tile = LOOK[name]
    shader.inputs['Base Color'].default_value = (*plain, 1)
    shader.inputs['Roughness'].default_value = 0.9
    if picture:
        image = nodes.new('ShaderNodeTexImage')
        image.image = bpy.data.images.load(os.path.join(ROOT, 'public/textures', f'{picture}.webp'), check_existing=True)
        place, scale = nodes.new('ShaderNodeUVMap'), nodes.new('ShaderNodeVectorMath')
        scale.operation = 'SCALE'
        scale.inputs['Scale'].default_value = 1 / tile
        links.new(place.outputs[0], scale.inputs[0])
        links.new(scale.outputs[0], image.inputs[0])
        tint, mix = nodes.new('ShaderNodeVertexColor'), nodes.new('ShaderNodeVectorMath')
        tint.layer_name, mix.operation = 'Color', 'MULTIPLY'
        links.new(image.outputs[0], mix.inputs[0])
        links.new(tint.outputs[0], mix.inputs[1])
        links.new(mix.outputs[0], shader.inputs['Base Color'])
    if name == 'glow':
        shader.inputs['Emission Color'].default_value = (1, 0.4, 0.08, 1)
        shader.inputs['Emission Strength'].default_value = 2
    mesh.materials.append(material)
    thing = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(thing)
    objects.append(thing)
    mesh.calc_loop_triangles()
    print('PART', name, len(mesh.loop_triangles), 'triangles')

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'models/cottage.blend'), relative_remap=True)
# the glb keeps the materials' names but none of their pictures
for material in bpy.data.materials:
    for node in [n for n in material.node_tree.nodes if n.type == 'TEX_IMAGE']:
        material.node_tree.nodes.remove(node)
bpy.ops.export_scene.gltf(
    filepath=os.path.join(ROOT, 'public/models/cottage.glb'), export_format='GLB', export_yup=True, export_animations=False,
    export_materials='EXPORT', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_tangents=False)
