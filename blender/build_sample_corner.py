"""Sample corner of the great hall's lower eave (front-right), built from scratch.

Run:  Blender --background --python blender/build_sample_corner.py
Writes blender/sample-corner.blend and blender/renders/*.png.

Coordinates below are the web project's (x, y up, z toward the visitor), in
metres; B() converts them to Blender's (x, -z, y).
"""
import math
import os
import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'blender')
TEXTURES = os.path.join(ROOT, 'assets', 'temple-textures')

# Lower roof tier and porch, as in temple-facade.js.
TOP = {'x': 23.4, 'z': 13.2, 'y': 14.3}
EAVE = {'x': 32.0, 'z': 21.8, 'y': 10.45}
RUN = EAVE['x'] - TOP['x']
LIFT, SAG = 1.5, .5
PORCH_Z, CORNER_X = 18.0, 27.1
COLUMN_TOP = 8.95
SAMPLE_MIN = {'x': 12.0, 'z': 6.0}  # the sample is cut off here

TILE = {'pitch': .40, 'roll': .12, 'bed': .05, 'length': .5}
RAFTER = {'radius': .085, 'spacing': .34, 'drop': .30, 'end': 20.8}
FLYING = {'half': .07, 'drop': .13, 'start': 19.7, 'end': 21.62}
BOARD_DROP = {'inner': .215, 'outer': .06}
BRACKET = {'base': 9.15, 'squash': .9, 'reach': 1.38, 'top': 1.19}
PURLIN = {'radius': .2}
FAN_CONVERGE = .8  # how far up the hip beam the fanned corner rafters' inner ends spread
CURL = {'radius': 1.25, 'degrees': 80}  # the hip ridge's upswept tip
TILE_TONE = {'spread': .5, 'joint': .07}  # tile-to-tile brightness range; joint line as a fraction of a tile
WEAR = {'height': 1.8, 'color': (.11, .06, .05), 'roughness': .85}
PURLIN_Y = BRACKET['base'] + BRACKET['top'] + PURLIN['radius'] - .02


def B(x, y, z):
    return Vector((x, -z, y))


def roof_y(x, z):
    """Height of the tile bed above a plan position, on whichever slope covers it."""
    v_front, v_right = (z - TOP['z']) / RUN, (x - TOP['x']) / RUN
    if v_right > v_front:
        v, u = v_right, z / (TOP['z'] + RUN * v_right)
    else:
        v, u = v_front, x / (TOP['x'] + RUN * v_front)
    u = min(abs(u), 1.15)
    return TOP['y'] + (EAVE['y'] - TOP['y']) * v - SAG * math.sin(math.pi * max(0, min(1, v))) + LIFT * u ** 3 * v * v


def hip_z(x):
    return TOP['z'] + max(0, x - TOP['x'])


def hip_x(z):
    return TOP['x'] + max(0, z - TOP['z'])


def steps(start, end, step):
    count = int((end - start) / step + 1e-6)
    return [start + i * step for i in range(count + 1)]


def spread(start, end, count):
    return [start + (end - start) * i / count for i in range(count + 1)]


class MeshBuilder:
    def __init__(self):
        self.verts, self.faces, self.smooth, self.dist, self.tone = [], [], [], [], []

    def vert(self, position, dist=0.0, tone=0.0):
        self.verts.append(position)
        self.dist.append(dist)
        self.tone.append(tone)
        return len(self.verts) - 1

    def face(self, indices, smooth=False):
        self.faces.append(indices)
        self.smooth.append(smooth)

    def build(self, name, material):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts, [], self.faces)
        mesh.polygons.foreach_set('use_smooth', self.smooth)
        mesh.attributes.new('dist', 'FLOAT', 'POINT').data.foreach_set('value', self.dist)
        mesh.attributes.new('tone', 'FLOAT', 'POINT').data.foreach_set('value', self.tone)
        mesh.materials.append(material)
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        return obj


def frames(points, hint):
    """Tangent, side and up at each point; side stays as close to `hint` as it can."""
    result = []
    for i, _ in enumerate(points):
        tangent = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        side = (hint - tangent * hint.dot(tangent)).normalized()
        up = tangent.cross(side)
        if up.z < 0:
            up = -up
        result.append((tangent, side, up))
    return result


def sweep(mb, points, profile, hint, closed=True, smooth=False, caps=False, scales=None, tone=0.0):
    """Run a profile along a path. `scales` holds one (width, height) factor per point."""
    rings, travelled = [], 0.0
    for i, (point, (_, side, up)) in enumerate(zip(points, frames(points, hint))):
        if i:
            travelled += (point - points[i - 1]).length
        wide, high = scales[i] if scales else (1, 1)
        rings.append([mb.vert(point + side * a * wide + up * b * high, travelled, tone) for a, b in profile])
    count = len(profile)
    for ring, following in zip(rings, rings[1:]):
        for j in range(count if closed else count - 1):
            k = (j + 1) % count
            mb.face([ring[j], ring[k], following[k], following[j]], smooth)
    if caps:
        mb.face(rings[0])
        mb.face(rings[-1])


def box(mb, x0, x1, y0, y1, z0, z1):
    v = [mb.vert(B(x, y, z)) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    for quad in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
        mb.face([v[i] for i in quad])


def lathe(mb, x, z, profile, segments=24):
    rings = []
    for radius, y in profile:
        rings.append([mb.vert(B(x + radius * math.cos(a), y, z + radius * math.sin(a)))
                      for a in spread(0, math.tau, segments)[:-1]])
    for ring, following in zip(rings, rings[1:]):
        for j in range(segments):
            k = (j + 1) % segments
            mb.face([ring[j], ring[k], following[k], following[j]], True)
    mb.face(rings[-1])


def prism(mb, outline, origin, along, thickness):
    """Extrude a 2D outline (distance along, height) sideways, centred on `origin`."""
    along = along.normalized()
    across = Vector((-along.y, along.x, 0)) * thickness / 2
    front = [mb.vert(origin + along * s + Vector((0, 0, h)) + across) for s, h in outline]
    back = [mb.vert(origin + along * s + Vector((0, 0, h)) - across) for s, h in outline]
    mb.face(front)
    mb.face(back[::-1])
    for j in range(len(outline)):
        k = (j + 1) % len(outline)
        mb.face([front[j], back[j], back[k], front[k]])


def grid(mb, point_at, columns, rows, smooth=True):
    index = [[mb.vert(point_at(i / columns, j / rows)) for i in range(columns + 1)] for j in range(rows + 1)]
    for j in range(rows):
        for i in range(columns):
            mb.face([index[j][i], index[j][i + 1], index[j + 1][i + 1], index[j + 1][i]], smooth)


# ---------------------------------------------------------------- materials

def material(name, color, roughness, metallic=0.0, mottle=.25, mottle_scale=1.5, image=None, image_metres=2.4, joints=False, wear=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = next(node for node in nodes if node.type == 'BSDF_PRINCIPLED')
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metallic
    coords = nodes.new('ShaderNodeTexCoord')
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = mottle_scale
    noise.inputs['Detail'].default_value = 6
    links.new(coords.outputs['Object'], noise.inputs['Vector'])
    mix = nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    links.new(noise.outputs[0], mix.inputs[0])
    mix.inputs[7].default_value = (1 - mottle * 2, 1 - mottle * 2, 1 - mottle * 2, 1)
    if image:
        texture = nodes.new('ShaderNodeTexImage')
        texture.image = bpy.data.images.load(os.path.join(TEXTURES, image))
        texture.projection, texture.projection_blend = 'BOX', .25
        mapping = nodes.new('ShaderNodeMapping')
        mapping.inputs['Scale'].default_value = (1 / image_metres,) * 3
        links.new(coords.outputs['Object'], mapping.inputs['Vector'])
        links.new(mapping.outputs[0], texture.inputs['Vector'])
        tint = nodes.new('ShaderNodeMix')
        tint.data_type, tint.blend_type = 'RGBA', 'MULTIPLY'
        tint.inputs[0].default_value = 1
        tint.inputs[7].default_value = (*color, 1)
        links.new(texture.outputs['Color'], tint.inputs[6])
        links.new(tint.outputs[2], mix.inputs[6])
    else:
        mix.inputs[6].default_value = (*color, 1)
    surface = mix.outputs[2]

    def multiply(factor, tint):
        nonlocal surface
        node = nodes.new('ShaderNodeMix')
        node.data_type, node.blend_type = 'RGBA', 'MULTIPLY'
        for value, socket in ((factor, node.inputs[0]), (tint, node.inputs[7])):
            if isinstance(value, (int, float, tuple)):
                socket.default_value = value
            else:
                links.new(value, socket)
        links.new(surface, node.inputs[6])
        surface = node.outputs[2]

    def math_node(operation, first, second=None, third=None):
        node = nodes.new('ShaderNodeMath')
        node.operation = operation
        for value, socket in zip((first, second, third), node.inputs):
            if value is None:
                continue
            if isinstance(value, (int, float)):
                socket.default_value = value
            else:
                links.new(value, socket)
        return node.outputs[0]

    if joints:  # separate tiles: each its own tone, a dark line and a step where it laps the next
        distance = nodes.new('ShaderNodeAttribute')
        distance.attribute_name = 'dist'
        row = nodes.new('ShaderNodeAttribute')
        row.attribute_name = 'tone'
        along = math_node('DIVIDE', distance.outputs['Fac'], TILE['length'])
        saw = math_node('FRACT', along)
        cell = nodes.new('ShaderNodeCombineXYZ')
        links.new(math_node('FLOOR', along), cell.inputs[0])
        links.new(row.outputs['Fac'], cell.inputs[1])
        random = nodes.new('ShaderNodeTexWhiteNoise')
        random.noise_dimensions = '2D'
        links.new(cell.outputs[0], random.inputs['Vector'])
        multiply(1, math_node('MULTIPLY_ADD', random.outputs['Value'], TILE_TONE['spread'], 1 - TILE_TONE['spread'] / 2))
        multiply(math_node('LESS_THAN', saw, TILE_TONE['joint']), (.35, .35, .35, 1))
        bump = nodes.new('ShaderNodeBump')
        bump.inputs['Distance'].default_value = .06
        links.new(saw, bump.inputs['Height'])
        links.new(bump.outputs[0], shader.inputs['Normal'])
    if wear:  # lacquer scuffed dull and dark toward the foot of a column
        height = nodes.new('ShaderNodeSeparateXYZ')
        links.new(coords.outputs['Object'], height.inputs[0])
        low = nodes.new('ShaderNodeMapRange')
        low.inputs['From Max'].default_value = WEAR['height']
        low.inputs['To Min'].default_value, low.inputs['To Max'].default_value = 1, 0
        links.new(height.outputs['Z'], low.inputs['Value'])
        patches = nodes.new('ShaderNodeTexNoise')
        patches.inputs['Scale'].default_value = 5
        patches.inputs['Detail'].default_value = 8
        links.new(coords.outputs['Object'], patches.inputs['Vector'])
        amount = math_node('MULTIPLY', low.outputs[0], patches.outputs[0])
        amount = math_node('MULTIPLY', amount, 1.9)
        nodes[-1].use_clamp = True
        worn = nodes.new('ShaderNodeMix')
        worn.data_type = 'RGBA'
        worn.inputs[7].default_value = (*WEAR['color'], 1)
        links.new(amount, worn.inputs[0])
        links.new(surface, worn.inputs[6])
        surface = worn.outputs[2]
        links.new(math_node('MULTIPLY_ADD', amount, WEAR['roughness'] - roughness, roughness), shader.inputs['Roughness'])
    links.new(surface, shader.inputs['Base Color'])
    return mat


# ---------------------------------------------------------------- roof

def tile_rows(mats):
    rolls, troughs, ends = MeshBuilder(), MeshBuilder(), MeshBuilder()
    r, bed = TILE['roll'], TILE['bed']
    roll = [(r * math.cos(a), bed + r * math.sin(a)) for a in spread(0, math.pi, 6)]
    trough = [(.12, bed), (.16, .02), (.20, .008), (.24, .02), (.28, bed)]
    drip = trough + [(.265, -.07), (.2, -.19), (.135, -.07)]
    rows = []
    for x in steps(SAMPLE_MIN['x'] + .2, EAVE['x'] - .4, TILE['pitch']):
        start = max(TOP['z'] + .1, hip_z(x) + .3)
        rows.append(([B(x, roof_y(x, z), z) for z in spread(start, EAVE['z'], 14)], Vector((1, 0, 0))))
    for z in steps(SAMPLE_MIN['z'] + .2, EAVE['z'] - .4, TILE['pitch']):
        start = max(TOP['x'] + .1, hip_x(z) + .3)
        rows.append(([B(x, roof_y(x, z), z) for x in spread(start, EAVE['x'], 14)], Vector((0, -1, 0))))
    for number, (points, hint) in enumerate(rows):
        if (points[-1] - points[0]).length < .6:
            continue
        sweep(rolls, points, roll, hint, closed=False, smooth=True, tone=number * 2)
        sweep(troughs, points, trough, hint, closed=False, smooth=True, tone=number * 2 + 1)
        tangent, side, up = frames(points, hint)[-1]
        end = points[-1]
        # 瓦当: a disc closing the roll's end. 滴水: a pointed lip under the trough's end.
        centre = ends.vert(end + up * (bed + .01) + tangent * .05)
        rim = [ends.vert(end + side * .13 * math.cos(a) + up * (bed + .01 + .13 * math.sin(a)) + tangent * .02)
               for a in spread(0, math.tau, 12)[:-1]]
        for j in range(12):
            ends.face([centre, rim[j], rim[(j + 1) % 12]])
        ends.face([ends.vert(end + side * a + up * b + tangent * .03) for a, b in drip])
    rolls.build('Tile_Rolls', mats['tile'])
    troughs.build('Tile_Troughs', mats['tile_dark'])
    ends.build('Tile_Ends', mats['tile_dark'])


def side_runs():
    """Each slope as (point(along, out), along range, hip limit, outward hint, along hint)."""
    return [
        (lambda a, o: (a, o), SAMPLE_MIN['x'], hip_x, TOP['z'], Vector((0, -1, 0)), Vector((1, 0, 0))),
        (lambda a, o: (o, a), SAMPLE_MIN['z'], hip_z, TOP['x'], Vector((1, 0, 0)), Vector((0, -1, 0))),
    ]


def eave_timber(mats):
    boards, rafters, flying, fascia = MeshBuilder(), MeshBuilder(), MeshBuilder(), MeshBuilder()
    circle = [(RAFTER['radius'] * math.cos(a), RAFTER['radius'] * math.sin(a)) for a in spread(0, math.tau, 6)[:-1]]
    h = FLYING['half']
    square = [(-h, -h), (h, -h), (h, h), (-h, h)]
    for to_plan, along_min, limit, top_out, outward, along_hint in side_runs():
        # `out` here is absolute: z for the front slope, x for the right one.
        eave_out = top_out + RUN
        board_edge = eave_out - 1.0  # where the common rafters stop and the flying rafters carry on
        fly_start, fly_end = eave_out - 2.1, eave_out - .18

        def at(along, out, drop):
            x, z = to_plan(along, out)
            return B(x, roof_y(x, z) - drop, z)

        # 望板: inner boarding on the common rafters, a raised strip over the flying rafters.
        for out0, out1, drop, rows in ((top_out, board_edge, BOARD_DROP['inner'], 8), (board_edge, eave_out - .05, BOARD_DROP['outer'], 2)):
            grid(boards, lambda s, t: at(along_min + (limit(out0 + (out1 - out0) * t) - along_min) * s,
                                         out0 + (out1 - out0) * t, drop), 28, rows)
        grid(boards, lambda s, t: at(along_min + (limit(board_edge) - along_min) * s, board_edge,
                                     BOARD_DROP['inner'] + (BOARD_DROP['outer'] - BOARD_DROP['inner']) * t), 28, 1)
        is_front = top_out == TOP['z']
        fan_from, line_out = (CORNER_X, PORCH_Z) if is_front else (PORCH_Z, CORNER_X)
        top_along, eave_along = (TOP['x'], EAVE['x']) if is_front else (TOP['z'], EAVE['z'])
        # The hip beam in plan, from the corner column to the eave corner.
        beam_slope = (eave_out - line_out) / (eave_along - fan_from)
        beam_reach = fan_from + (board_edge - line_out) / beam_slope
        # Up to the corner column the rafters run straight down the slope; beyond
        # it they fan (翼角), their inner ends gathered along the hip beam.
        lines = [((along, max(top_out + .1, top_out + max(0, along - top_along) + .45)), (along, board_edge))
                 for along in steps(along_min + .17, fan_from, RAFTER['spacing'])]
        fanned = int((beam_reach - .3 - fan_from) / RAFTER['spacing'])
        for i in range(1, fanned + 1):
            inner = fan_from + (beam_reach - fan_from) * FAN_CONVERGE * i / (fanned + 1)
            lines.append(((inner, line_out + (inner - fan_from) * beam_slope + .28), (fan_from + i * RAFTER['spacing'], board_edge)))
        for (along0, out0), (along1, out1) in lines:
            def on_line(out, drop):
                return at(along0 + (along1 - along0) * (out - out0) / (out1 - out0), out, drop)
            if out1 - out0 > .5:  # 檐椽
                sweep(rafters, [on_line(out, RAFTER['drop']) for out in spread(out0, out1, 5)], circle, along_hint, smooth=True, caps=True)
            start = max(fly_start, out0)
            if fly_end - start > .4:  # 飞椽, lifting a little toward its tip
                sweep(flying, [on_line(out, FLYING['drop'] - .05 * ((out - fly_start) / 2) ** 2) for out in spread(start, fly_end, 3)],
                      square, along_hint, caps=True)
        # 大连檐 along the eave edge, under the tile ends.
        edge = [at(along, eave_out - .1, 0) for along in spread(along_min, limit(eave_out) - .05, 48)]
        sweep(fascia, edge, [(-.07, -.22), (.07, -.22), (.07, -.02), (-.07, -.02)], outward, caps=True)
    boards.build('Eave_Boards', mats['vermilion'])
    rafters.build('Rafters', mats['jade'])
    flying.build('Flying_Rafters', mats['jade'])
    fascia.build('Eave_Fascia', mats['timber'])


def hip_ridge(mats):
    ridge = MeshBuilder()
    profile = [(-.18, -.05), (.18, -.05), (.18, .38), (.10, .38), (.07, .45), (0, .48), (-.07, .45), (-.10, .38), (-.18, .38)]
    points, scales = [], []
    for t in spread(0, 1, 16):
        x, z = TOP['x'] + RUN * t, TOP['z'] + RUN * t
        points.append(B(x, roof_y(x, z) + .02, z))
        scales.append((1, 1))
    corner_y = roof_y(EAVE['x'], EAVE['z'])
    for k in spread(0, 1, 14)[1:]:  # 翘角: an arc swept up past the eave corner, thinning to a blade
        angle = math.radians(CURL['degrees']) * k
        reach = CURL['radius'] * math.sin(angle) / math.sqrt(2)
        points.append(B(EAVE['x'] + reach, corner_y + .02 + CURL['radius'] * (1 - math.cos(angle)), EAVE['z'] + reach))
        scales.append((1 - .62 * k, 1 - .7 * k))
    sweep(ridge, points, profile, Vector((1, 1, 0)).normalized(), caps=True, scales=scales)
    # 围脊: the ridge where the eave meets the wall of the storey above.
    box(ridge, SAMPLE_MIN['x'], TOP['x'] + .2, TOP['y'] - .05, TOP['y'] + .55, TOP['z'] - .35, TOP['z'] + .12)
    box(ridge, TOP['x'] - .35, TOP['x'] + .12, TOP['y'] - .05, TOP['y'] + .55, SAMPLE_MIN['z'], TOP['z'] + .2)
    ridge.build('Ridges', mats['ridge'])


# ---------------------------------------------------------------- columns and beams

SHAFT = [(.44, .68), (.44, 3.4), (.425, 6.0), (.40, 8.0), (.39, 8.65), (.37, 8.85), (.33, COLUMN_TOP)]
DRUM = [(.54, .12), (.60, .17), (.63, .30), (.635, .38), (.61, .52), (.55, .60), (.49, .63), (.48, .68)]
COLUMNS = [(15.9, PORCH_Z), (21.5, PORCH_Z), (CORNER_X, PORCH_Z), (CORNER_X, 10.8)]
BRACE = [(0, 0), (1.4, 0), (1.36, -.1), (1.05, -.2), (.7, -.4), (.38, -.6), (0, -.7)]


def columns_and_beams(mats):
    shafts, stone, beams, boards, plates = MeshBuilder(), MeshBuilder(), MeshBuilder(), MeshBuilder(), MeshBuilder()
    for x, z in COLUMNS:
        lathe(shafts, x, z, SHAFT)
        lathe(stone, x, z, DRUM)
        box(stone, x - .75, x + .75, 0, .12, z - .75, z + .75)
    beam_end, plate_end = CORNER_X + .8, CORNER_X + .45
    box(beams, SAMPLE_MIN['x'], beam_end, 8.0, 8.7, PORCH_Z - .16, PORCH_Z + .16)  # 额枋
    box(beams, CORNER_X - .16, CORNER_X + .16, 8.0, 8.7, SAMPLE_MIN['z'], PORCH_Z + .8)
    box(boards, SAMPLE_MIN['x'], CORNER_X, 8.7, COLUMN_TOP, PORCH_Z - .05, PORCH_Z + .05)  # 垫板
    box(boards, CORNER_X - .05, CORNER_X + .05, 8.7, COLUMN_TOP, SAMPLE_MIN['z'], PORCH_Z)
    box(plates, SAMPLE_MIN['x'], plate_end, COLUMN_TOP, BRACKET['base'], PORCH_Z - .32, PORCH_Z + .32)  # 平板枋
    box(plates, CORNER_X - .32, CORNER_X + .32, COLUMN_TOP, BRACKET['base'], SAMPLE_MIN['z'], PORCH_Z + .45)
    braces = [(15.9, PORCH_Z, 1, 0), (15.9, PORCH_Z, -1, 0), (21.5, PORCH_Z, 1, 0), (21.5, PORCH_Z, -1, 0),
              (CORNER_X, PORCH_Z, -1, 0), (CORNER_X, PORCH_Z, 0, -1), (CORNER_X, 10.8, 0, 1), (CORNER_X, 10.8, 0, -1)]
    for x, z, dx, dz in braces:  # 雀替
        prism(beams, BRACE, B(x + dx * .4, 8.0, z + dz * .4), Vector((dx, -dz, 0)), .14)
    gilt = MeshBuilder()
    for y in (8.07, 8.61):
        box(gilt, SAMPLE_MIN['x'], beam_end, y, y + .04, PORCH_Z + .16, PORCH_Z + .175)
        box(gilt, CORNER_X + .16, CORNER_X + .175, y, y + .04, SAMPLE_MIN['z'], PORCH_Z + .8)
    gilt.build('Beam_Gilt', mats['gold'])
    shafts.build('Column_Shafts', mats['vermilion_gloss'])
    stone.build('Column_Bases', mats['stone'])
    beams.build('Beams', mats['jade'])
    boards.build('Beam_Boards', mats['vermilion'])
    plates.build('Beam_Plates', mats['timber'])


# ---------------------------------------------------------------- brackets

def bracket_meshes(mats):
    """One 斗拱 set. Local axes: x along the row, -y out toward the eave, z up."""
    blocks, arms = MeshBuilder(), MeshBuilder()
    squash = BRACKET['squash']

    def local(a, out, y):
        return Vector((a, -out, y * squash))

    def dou(a, out, y0, width, height):
        rings = [[local(a + sa * half, out + so * half, y) for sa, so in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                 for half, y in ((width * .36, y0), (width * .5, y0 + height * .4), (width * .5, y0 + height))]
        index = [[blocks.vert(p) for p in ring] for ring in rings]
        blocks.face(index[0][::-1])
        blocks.face(index[2])
        for lower, upper in zip(index, index[1:]):
            for j in range(4):
                k = (j + 1) % 4
                blocks.face([lower[j], lower[k], upper[k], upper[j]])

    def gong(axis, centre, cross, length, y0, height=.22, thickness=.2):
        half = length / 2
        outline = [(-half, height), (half, height), (half, height * .5), (half - .07, height * .22), (half - .17, height * .06),
                   (half - .3, 0), (-half + .3, 0), (-half + .17, height * .06), (-half + .07, height * .22), (-half, height * .5)]
        prism(arms, [(s, h * squash) for s, h in outline],
              local(centre, cross, y0) if axis == 'a' else local(cross, centre, y0),
              Vector((1, 0, 0)) if axis == 'a' else Vector((0, -1, 0)), thickness)

    reach = BRACKET['reach']
    dou(0, 0, 0, .62, .34)  # 栌斗
    gong('a', 0, 0, 1.6, .22)  # 泥道栱
    gong('o', .3, 0, 1.1, .22)  # 华栱
    for a, out in ((-.66, 0), (.66, 0), (0, .72)):
        dou(a, out, .44, .28, .2)
    gong('a', 0, 0, 2.3, .56)  # 慢栱
    gong('a', 0, .72, 1.4, .56)  # 瓜子栱
    gong('o', .625, 0, 1.75, .56)
    for a, out in ((-1, 0), (1, 0), (-.56, .72), (.56, .72), (0, reach)):
        dou(a, out, .78, .28, .2)
    gong('a', 0, reach, 1.5, .9)  # 令栱
    gong('o', 1.2, 0, 1.3, .9)  # 耍头
    for a in (-.6, 0, .6):
        dou(a, reach, 1.12, .28, .2)
    # 昂: a cantilever sloping down through the set, its beak under the eave.
    prism(arms, [(s, h * squash) for s, h in ((.35, .8), (.35, 1.0), (1.9, .44), (2.2, .22), (1.86, .27))], local(0, 0, 0), Vector((0, -1, 0)), .18)
    return blocks.build('Bracket_Blocks', mats['timber']).data, arms.build('Bracket_Arms', mats['jade']).data


def brackets(mats):
    block_mesh, arm_mesh = bracket_meshes(mats)
    for name in ('Bracket_Blocks', 'Bracket_Arms'):
        bpy.data.objects.remove(bpy.data.objects[name])
    reach = BRACKET['reach']
    places = [(x, PORCH_Z, 0, 1) for x in (13.1, 15.9, 18.7, 21.5, 24.3)]
    places += [(CORNER_X, z, math.pi / 2, 1) for z in (14.4, 10.8, 7.2)]
    places += [(CORNER_X, PORCH_Z, math.pi / 4, 1.38)]  # 角科, reaching out along the hip
    for i, (x, z, turn, stretch) in enumerate(places):
        for label, mesh in (('Blocks', block_mesh), ('Arms', arm_mesh)):
            obj = bpy.data.objects.new(f'Bracket_{label}_{i:02d}', mesh)
            obj.location, obj.rotation_euler.z, obj.scale = B(x, BRACKET['base'], z), turn, (stretch, stretch, 1)
            bpy.context.scene.collection.objects.link(obj)
    timber, panels = MeshBuilder(), MeshBuilder()
    circle = [(PURLIN['radius'] * math.cos(a), PURLIN['radius'] * math.sin(a)) for a in spread(0, math.tau, 12)[:-1]]
    purlin_z, purlin_x = PORCH_Z + reach, CORNER_X + reach
    runs = [  # (plan position from distance along, start, end, hint, column-line plan position)
        (lambda a: (a, purlin_z), SAMPLE_MIN['x'], purlin_x + .6, Vector((0, -1, 0)), lambda a: (a, PORCH_Z - .14), CORNER_X),
        (lambda a: (purlin_x, a), SAMPLE_MIN['z'], purlin_z + .6, Vector((1, 0, 0)), lambda a: (CORNER_X - .14, a), PORCH_Z),
    ]
    for plan, start, end, hint, line, line_end in runs:
        sweep(timber, [B(*plan(a)[:1], PURLIN_Y, plan(a)[1]) for a in (start, end)], circle, hint, smooth=True, caps=True)  # 挑檐檩
        # 枕头木: a wedge on the purlin that lifts the rafters toward the corner.
        seat = PURLIN_Y + PURLIN['radius'] - .03
        rings = []
        for a in spread(start, end - .6, 40):
            x, z = plan(a)
            top = max(seat, roof_y(x, z) - RAFTER['drop'] - RAFTER['radius'])
            rings.append([timber.vert(B(x, y, z) + hint * side) for side, y in ((-.09, seat), (-.09, top), (.09, top), (.09, seat))])
        for ring, following in zip(rings, rings[1:]):
            for j in range(3):
                timber.face([ring[j], ring[j + 1], following[j + 1], following[j]])
        # 拱眼壁: boards closing the band behind the sets, up to the roof boarding.
        grid(panels, lambda s, t: (lambda x, z: B(x, BRACKET['base'] + (roof_y(x, z) - BOARD_DROP['inner'] - BRACKET['base']) * t, z))(
            *line(start + (line_end - start) * s)), 30, 1, smooth=False)
    # 角梁: from the corner set out to the eave corner, under the hip.
    square = [(-.17, -.21), (.17, -.21), (.17, .21), (-.17, .21)]
    diagonal = Vector((1, 1, 0)).normalized()

    def on_hip(t, drop):
        x, z = CORNER_X + (EAVE['x'] - CORNER_X) * t, PORCH_Z + (EAVE['z'] - PORCH_Z) * t
        return B(x, roof_y(x, z) - drop, z)

    sweep(timber, [on_hip(t, .5) for t in spread(0, .86, 6)], square, diagonal, caps=True,
          scales=[(1, 1)] * 5 + [(.9, .8), (.8, .6)])
    sweep(timber, [on_hip(t, .26 - .3 * max(0, t - .7) ** 2 / .16) for t in spread(.6, 1.1, 6)], square, diagonal, caps=True,
          scales=[(.8 - .07 * i, .6 - .05 * i) for i in range(7)])
    timber.build('Purlins', mats['timber'])
    panels.build('Bracket_Panels', mats['timber'])


# ---------------------------------------------------------------- setting

def surroundings(mats):
    stone, wall, ground = MeshBuilder(), MeshBuilder(), MeshBuilder()
    box(stone, SAMPLE_MIN['x'] - 4, 33, -2, 0, SAMPLE_MIN['z'] - 4, 24.5)
    box(wall, SAMPLE_MIN['x'] - 4, TOP['x'] - .35, 0, 15.6, SAMPLE_MIN['z'] - 4, TOP['z'] - .35)
    box(ground, -20, 80, -2.2, -2, -20, 80)
    stone.build('Terrace', mats['stone'])
    wall.build('Hall_Wall', mats['wall'])
    ground.build('Ground', mats['ground'])


def lights():
    world = bpy.context.scene.world or bpy.data.worlds.new('World')
    bpy.context.scene.world = world
    world.use_nodes = True
    background = world.node_tree.nodes['Background']
    background.inputs['Color'].default_value = (.045, .06, .12, 1)
    background.inputs['Strength'].default_value = .5
    moon = bpy.data.objects.new('Moon', bpy.data.lights.new('Moon', 'SUN'))
    moon.data.energy, moon.data.color, moon.data.angle = 3.0, (.62, .72, 1), math.radians(2)
    moon.rotation_euler = (B(0, 8, 12) - B(-40, 60, 90)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(moon)
    for i, (position, watts) in enumerate((((18.7, 4.8, 16.2), 1300), ((25.2, 4.8, 13.6), 1100), ((24.3, 3.2, 21.5), 500))):
        lamp = bpy.data.objects.new(f'Light_Lantern_{i}', bpy.data.lights.new(f'Light_Lantern_{i}', 'POINT'))
        lamp.data.energy, lamp.data.color, lamp.data.shadow_soft_size = watts, (1, .55, .28), .35
        lamp.location = B(*position)
        bpy.context.scene.collection.objects.link(lamp)


CAMERAS = {
    '01-corner': ((40, 4.5, 40), (24.5, 8.2, 17), 30),
    '02-under-eave': ((21.5, 2.6, 24.0), (28.2, 10.6, 19.2), 24),
    '03-column-base': ((24.2, 1.5, 21.2), (21.5, .9, 18), 35),
    '04-roof-above': ((42, 22, 36), (26.5, 11.6, 18), 35),
    '05-eave-edge': ((35.5, 9.2, 26.5), (30.5, 11.0, 21.4), 40),
    '06-corner-tip': ((37.5, 12.6, 19.5), (32.3, 11.5, 22.2), 40),
    '07-fan-rafters': ((30.6, 4.0, 21.0), (29.6, 10.6, 19.9), 22),
}


def render():
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples, scene.cycles.use_denoising = 64, True
    try:
        preferences = bpy.context.preferences.addons['cycles'].preferences
        preferences.compute_device_type = 'METAL'
        preferences.get_devices()
        for device in preferences.devices:
            device.use = True
        scene.cycles.device = 'GPU'
    except Exception as error:  # CPU rendering is slower but identical
        print('GPU unavailable, rendering on CPU:', error)
    scene.render.resolution_x, scene.render.resolution_y = 1600, 1000
    scene.view_settings.exposure = 1.2
    os.makedirs(os.path.join(OUT_DIR, 'renders'), exist_ok=True)
    only = os.environ.get('SAMPLE_VIEWS')
    for name, (position, target, lens) in CAMERAS.items():
        camera = bpy.data.objects.new(f'Camera_{name}', bpy.data.cameras.new(name))
        camera.data.lens = lens
        camera.location = B(*position)
        camera.rotation_euler = (B(*target) - B(*position)).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(camera)
        if only and name not in only.split(','):
            continue
        scene.camera = camera
        scene.render.filepath = os.path.join(OUT_DIR, 'renders', f'sample-{name}.png')
        bpy.ops.render.render(write_still=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = {
        'tile': material('Tile', (.47, .15, .07), .7, mottle=.3, mottle_scale=2.5, joints=True),
        'tile_dark': material('Tile_Dark', (.3, .1, .055), .8, mottle=.3, mottle_scale=2.5, joints=True),
        'ridge': material('Ridge', (.3, .27, .25), .85, mottle=.25, mottle_scale=1.2),
        'vermilion': material('Vermilion', (.36, .035, .025), .6, mottle=.2),
        'vermilion_gloss': material('Vermilion_Lacquer', (.4, .03, .022), .38, mottle=.22, mottle_scale=.8, wear=True),
        'gold': material('Gold', (.83, .58, .2), .35, metallic=1, mottle=.1),
        'jade': material('Jade', (.03, .2, .16), .55, mottle=.2),
        'timber': material('Timber', (.085, .05, .035), .65, mottle=.2),
        'stone': material('Stone', (.75, .73, .7), .8, mottle=.12, image='granite_tile-color.jpg'),
        'wall': material('Wall', (.3, .06, .045), .9, mottle=.2, mottle_scale=.6),
        'ground': material('Ground', (.05, .05, .05), 1),
    }
    tile_rows(mats)
    eave_timber(mats)
    hip_ridge(mats)
    columns_and_beams(mats)
    brackets(mats)
    surroundings(mats)
    lights()
    triangles = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
    print(f'SAMPLE TRIANGLES (instances expanded): {triangles}')
    render()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT_DIR, 'sample-corner.blend'))


main()
