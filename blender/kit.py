"""Shared modelling helpers for the temple build scripts.

Coordinates are the web project's (x, y up, z toward the visitor), in metres;
B() converts them to Blender's (x, -z, y).
"""
import math
import os
import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEXTURES = os.path.join(ROOT, 'assets', 'temple-textures')

TILE = {'pitch': .40, 'roll': .12, 'bed': .05, 'length': .5}
TILE_TONE = {'spread': .5, 'joint': .07}  # tile-to-tile brightness range; joint line as a fraction of a tile
CHIPS = {'fine': 11, 'coarse': 1.7, 'threshold': .37, 'range': .17}  # noise scales; where paint is lost
CRACKLE = {'scale': 42, 'width': .022}
GRIME_HEIGHT = 1.6  # metres over which dirt at the foot of a wall fades out
WEAR = {'height': 1.8, 'color': (.11, .06, .05), 'roughness': .85}
BRACKET = {'squash': .9, 'reach': 1.38, 'top': 1.19}  # one 斗拱 set at full size


def B(x, y, z):
    return Vector((x, -z, y))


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


def frames(points, hint, steady=False):
    """Tangent, side and up at each point; side stays as close to `hint` (one vector, or one per point) as it can."""
    result = []
    hints = hint if isinstance(hint, list) else [hint] * len(points)
    for i, hint in enumerate(hints):
        tangent = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        side = (hint - tangent * hint.dot(tangent)).normalized()
        up = tangent.cross(side)
        if up.z < 0 and not steady:  # `steady` keeps one handedness, for paths that loop or coil
            up = -up
        result.append((tangent, side, up))
    return result


def sweep(mb, points, profile, hint, closed=True, smooth=False, caps=False, scales=None, tone=0.0, steady=False):
    """Run a profile along a path. `scales` holds one (width, height) factor per point."""
    rings, travelled = [], 0.0
    for i, (point, (_, side, up)) in enumerate(zip(points, frames(points, hint, steady))):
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


def lathe(mb, x, z, profile, segments=24, smooth=True):
    rings = []
    for radius, y in profile:
        rings.append([mb.vert(B(x + radius * math.cos(a), y, z + radius * math.sin(a)))
                      for a in spread(0, math.tau, segments)[:-1]])
    for ring, following in zip(rings, rings[1:]):
        for j in range(segments):
            k = (j + 1) % segments
            mb.face([ring[j], ring[k], following[k], following[j]], smooth)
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

def material(name, color, roughness, metallic=0.0, mottle=.25, mottle_scale=1.5, image=None, image_metres=2.4, joints=False, wear=False, glow=0.0,
             relief=None, relief_strength=1.0, scan_roughness=True, streaks=0.0, grime=0.0,
             chips=0.0, undercoat=(.07, .045, .035), crackle=0.0, soot=None):
    """A Principled material. `image` and `relief` name scanned textures projected by the metre;
    `streaks` and `grime` (0-1) darken it with rain marks and with dirt toward the ground.
    `chips` (0-1) flakes the paint off to `undercoat`, `crackle` (0-1) draws fine cracks, and
    `soot` = (from height, to height, amount) darkens it upward, as lamp smoke does indoors."""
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
        texture.image = bpy.data.images.load(os.path.join(TEXTURES, image), check_existing=True)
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

    normal = None
    if relief:  # a scanned surface: its normal map, and its roughness unless the paint is meant to stay glossy
        placing = nodes.new('ShaderNodeMapping')
        placing.inputs['Scale'].default_value = (1 / image_metres,) * 3
        links.new(coords.outputs['Object'], placing.inputs['Vector'])

        def scan(part):
            node = nodes.new('ShaderNodeTexImage')
            node.image = bpy.data.images.load(os.path.join(TEXTURES, f'{relief}-{part}.jpg'), check_existing=True)
            node.image.colorspace_settings.name = 'Non-Color'
            node.projection, node.projection_blend = 'BOX', .25
            links.new(placing.outputs[0], node.inputs['Vector'])
            return node.outputs['Color']

        tangent = nodes.new('ShaderNodeNormalMap')
        tangent.inputs['Strength'].default_value = relief_strength
        links.new(scan('normal'), tangent.inputs['Color'])
        normal = tangent.outputs[0]
        if scan_roughness:
            links.new(math_node('MULTIPLY_ADD', scan('roughness'), .6, roughness * .5), shader.inputs['Roughness'])
    if streaks:  # rain marks: noise drawn out down the surface
        drawn = nodes.new('ShaderNodeMapping')
        drawn.inputs['Scale'].default_value = (2.2, 2.2, .12)
        marks = nodes.new('ShaderNodeTexNoise')
        marks.inputs['Scale'].default_value = 1
        marks.inputs['Detail'].default_value = 5
        links.new(coords.outputs['Object'], drawn.inputs['Vector'])
        links.new(drawn.outputs[0], marks.inputs['Vector'])
        multiply(1, math_node('MULTIPLY_ADD', marks.outputs[0], streaks * 2, 1 - streaks))
    if grime:  # splashed and damp toward the ground
        up = nodes.new('ShaderNodeSeparateXYZ')
        links.new(coords.outputs['Object'], up.inputs[0])
        foot = nodes.new('ShaderNodeMapRange')
        foot.inputs['From Max'].default_value = GRIME_HEIGHT
        foot.inputs['To Min'].default_value, foot.inputs['To Max'].default_value = 1 - grime, 1
        links.new(up.outputs['Z'], foot.inputs['Value'])
        multiply(1, foot.outputs[0])
    if chips:  # paint lost in hard-edged patches, gathered into worn areas
        fine, coarse = nodes.new('ShaderNodeTexNoise'), nodes.new('ShaderNodeTexNoise')
        fine.inputs['Scale'].default_value, fine.inputs['Detail'].default_value = CHIPS['fine'], 8
        coarse.inputs['Scale'].default_value = CHIPS['coarse']
        for source in (fine, coarse):
            links.new(coords.outputs['Object'], source.inputs['Vector'])
        lost = math_node('GREATER_THAN', math_node('MULTIPLY', fine.outputs[0], coarse.outputs[0]), CHIPS['threshold'] - chips * CHIPS['range'])
        bare = nodes.new('ShaderNodeMix')
        bare.data_type = 'RGBA'
        bare.inputs[7].default_value = (*undercoat, 1)
        links.new(lost, bare.inputs[0])
        links.new(surface, bare.inputs[6])
        surface = bare.outputs[2]
    if crackle:  # a net of fine cracks in old lacquer or plaster
        net = nodes.new('ShaderNodeTexVoronoi')
        net.feature = 'DISTANCE_TO_EDGE'
        net.inputs['Scale'].default_value = CRACKLE['scale']
        links.new(coords.outputs['Object'], net.inputs['Vector'])
        multiply(math_node('MULTIPLY', math_node('LESS_THAN', net.outputs['Distance'], CRACKLE['width']), crackle), (.25, .22, .2, 1))
    if soot:
        rising = nodes.new('ShaderNodeSeparateXYZ')
        links.new(coords.outputs['Object'], rising.inputs[0])
        smoked = nodes.new('ShaderNodeMapRange')
        smoked.inputs['From Min'].default_value, smoked.inputs['From Max'].default_value = soot[0], soot[1]
        smoked.inputs['To Min'].default_value, smoked.inputs['To Max'].default_value = 1, 1 - soot[2]
        links.new(rising.outputs['Z'], smoked.inputs['Value'])
        multiply(1, smoked.outputs[0])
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
        if normal:
            links.new(normal, bump.inputs['Normal'])
        normal = bump.outputs[0]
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
    if normal:
        links.new(normal, shader.inputs['Normal'])
    if glow:  # self-lit: lantern panes, windows
        shader.inputs['Emission Color'].default_value = (*color, 1)
        shader.inputs['Emission Strength'].default_value = glow
    return mat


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
    meshes = []
    for name, builder, mat in (('Bracket_Blocks', blocks, mats['timber']), ('Bracket_Arms', arms, mats['jade'])):
        obj = builder.build(name, mat)
        meshes.append(obj.data)
        bpy.data.objects.remove(obj)  # only the mesh is kept, to be instanced
    return meshes


def bars(mb, start, end, y0, y1, fixed0, fixed1, spacing, runs_x=True):
    """Vertical bars of a lattice, with a rail top and bottom."""
    def slab(a0, a1, low, high):
        if runs_x:
            box(mb, a0, a1, low, high, fixed0, fixed1)
        else:
            box(mb, fixed0, fixed1, low, high, a0, a1)
    for along in steps(start, end, spacing):
        slab(along - .035, along + .035, y0, y1)
    for y in (y0, y1, (y0 + y1) / 2):
        slab(start, end, y - .06, y + .06)


def capture(build):
    """Run `build` and return the objects it added to the scene."""
    before = set(bpy.data.objects)
    build()
    return [obj for obj in bpy.data.objects if obj not in before]


def shift(objects, x=0, y=0, z=0):
    """Move objects by an offset given in web coordinates."""
    for obj in objects:
        obj.location += B(x, y, z)
    return objects


def copies(objects, x=0, y=0, z=0):
    """Linked duplicates of objects, moved by an offset: the meshes are shared."""
    made = []
    for obj in objects:
        twin = bpy.data.objects.new(obj.name, obj.data)
        twin.location, twin.rotation_euler, twin.scale = obj.location + B(x, y, z), obj.rotation_euler, obj.scale
        bpy.context.scene.collection.objects.link(twin)
        made.append(twin)
    return made


def embossed(material, scale, distance):
    """Give a material a cellular relief: scales on a dragon, leaves on a tree, pits in a rock."""
    nodes, links = material.node_tree.nodes, material.node_tree.links
    coords = nodes.new('ShaderNodeTexCoord')
    cells = nodes.new('ShaderNodeTexVoronoi')
    cells.inputs['Scale'].default_value = scale
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Distance'].default_value = distance
    links.new(coords.outputs['Object'], cells.inputs['Vector'])
    links.new(cells.outputs['Distance'], bump.inputs['Height'])
    target = next(node for node in nodes if node.type == 'BSDF_PRINCIPLED').inputs['Normal']
    if target.links:  # keep any relief the material already has underneath
        links.new(target.links[0].from_socket, bump.inputs['Normal'])
    links.new(bump.outputs[0], target)
    return material
