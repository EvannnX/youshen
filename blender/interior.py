"""Inside the hall: the long nave with its columns and beam frames, coffered ceiling,
murals, a pedestal and offering table for each deity, and the main altar under an octagonal dome.

Dimensions follow temple-layout.js and temple-architecture.js. Figures stand at
x = ±STATION_X on pedestals 1.08 high; visitors keep to |x| < 5 and z > altar + 8.
"""
import math
import os
import bpy
from mathutils import Vector

from kit import B, MeshBuilder, TEXTURES, box, capture, copies, lathe, prism, shift, spread, steps, sweep
from roof import eave_level, roof_tier, storey

HALL = {'front': 11.7, 'back': -123.2, 'wall': 15.52, 'column': 5.89, 'aisle_ceiling': 10.65, 'ceiling': 13.1, 'altar': -116.0}
ROWS = [9, -3.32, -14.2, -25.08, -35.96, -46.84, -57.72, -68.6, -79.48, -90.36, -103.4]  # column rows
STATION_ROWS = [2.84, -8.76, -19.64, -30.52, -41.4, -52.28, -63.16, -74.04, -84.92, -96.88]
STATION_X = 11.14
FLOOR_TOP = .03  # the hall's paving lies just over the terrace it stands on
RUNNER = {'half': 2.6, 'border': .16}
COLUMN = {'radius': .4, 'top': 9.3, 'cap': 9.6}
RAIL = {'bottom': 9.6, 'top': 10.3}  # the beam running the hall's length over each column line
# Beam frame at every column row: (half-length, underside, depth) from the great beam up.
FRAME = [(5.89, 10.45, .75), (4.0, 11.5, .6), (2.2, 12.35, .5)]
BRACE = [(0, 0), (1.5, 0), (1.45, -.1), (1.1, -.22), (.7, -.45), (.38, -.68), (0, -.8)]
COFFERS = {'across': 3, 'along': 3, 'rib': .14, 'drop': .26}
DOME = {'radius': 5.0, 'profile': [(5.0, 13.1), (5.0, 13.55), (4.4, 13.55), (4.4, 14.0), (3.7, 14.45), (3.7, 14.8), (2.8, 15.35), (1.6, 15.95), (.45, 16.25)], 'cover': 16.6}
PEDESTAL = {'half_x': 1.9, 'half_z': 2.1, 'tiers': [(0, .22, .2), (.22, .4, .08), (.4, .78, -.1), (.78, .94, .08), (.94, 1.08, .18)]}
TABLE = {'x': -3.45, 'half_x': .5, 'half_z': 1.3, 'top': 1.3}
ALTAR = {'half': 11, 'front': -112.5, 'back': -119.5, 'top': 1.2, 'steps': 3, 'posts_x': 6.2, 'posts_z': (-113.4, -119.2), 'beam': 8.3}
LIGHTS = {'station': 260, 'nave': 110, 'altar': 900, 'color': (1, .62, .34)}


def lamp(name, position, watts, radius=.3):
    light = bpy.data.objects.new(name, bpy.data.lights.new(name, 'POINT'))
    light.data.energy, light.data.color, light.data.shadow_soft_size = watts, LIGHTS['color'], radius
    light.location = B(*position)
    bpy.context.scene.collection.objects.link(light)
    return light


def shell(mats):
    """Floor, walls and ceilings: the closed volume of the hall."""
    floor, runner, kerb, wall, stone, ceiling, timber = (MeshBuilder() for _ in range(7))
    front, back, x = HALL['front'], HALL['back'], HALL['wall']
    box(floor, -x, x, 0, FLOOR_TOP, back, front)
    box(runner, -RUNNER['half'], RUNNER['half'], 0, FLOOR_TOP + .012, HALL['altar'] + 5.5, front)
    box(wall, -x - .4, x + .4, 0, DOME['cover'], back - .4, back)
    dome_front, dome_back = HALL['altar'] + DOME['radius'] + .4, HALL['altar'] - DOME['radius'] - .4
    column, top = HALL['column'], HALL['ceiling']
    box(ceiling, -column, column, top, top + .15, dome_front, front)
    box(ceiling, -column, column, top, top + .15, back, dome_back)
    box(ceiling, -column - .2, column + .2, DOME['cover'], DOME['cover'] + .15, dome_back - .2, dome_front + .2)
    for z in (dome_front, dome_back):  # walls of the well the dome sits in
        box(wall, -column, column, top, DOME['cover'], z - .1, z + .1)
    for sx in (-1, 1):
        box(kerb, *sorted((sx * RUNNER['half'], sx * (RUNNER['half'] + RUNNER['border']))), 0, FLOOR_TOP + .016, HALL['altar'] + 5.5, front)
        box(wall, *sorted((sx * x, sx * (x + .4))), 0, HALL['aisle_ceiling'] + .9, back, front)
        box(stone, *sorted((sx * (x - .12), sx * x)), 0, 1.3, back, front)
        box(ceiling, *sorted((sx * column, sx * x)), HALL['aisle_ceiling'], HALL['aisle_ceiling'] + .15, back, front)
        box(wall, *sorted((sx * (column - .14), sx * (column + .14))), RAIL['top'], DOME['cover'], back, front)  # the nave's upper wall
        for z in steps(back + .8, front - .5, 1.36):  # joists under the aisle ceiling
            box(timber, *sorted((sx * (column + .2), sx * x)), HALL['aisle_ceiling'] - .16, HALL['aisle_ceiling'], z - .07, z + .07)
    for name, builder, mat in (('Hall_Floor', floor, 'floor'), ('Hall_Runner', runner, 'paving'), ('Hall_Runner_Border', kerb, 'bluestone'),
                               ('Hall_Walls', wall, 'wall'), ('Hall_Dado', stone, 'hall_stone'), ('Hall_Ceilings', ceiling, 'ceiling'), ('Hall_Joists', timber, 'hall_timber')):
        builder.build(name, mats[mat])


def moon_beam(mb, half, underside, depth, z, thick):
    """月梁: a beam with a cambered back and a belly cut up between its shoulders."""
    outline = [(half, 0), (half - .5, 0), (half - 1.1, .14), (0, .2), (-half + 1.1, .14), (-half + .5, 0), (-half, 0),
               (-half, depth), (-half * .5, depth + .09), (0, depth + .12), (half * .5, depth + .09), (half, depth)]
    prism(mb, outline, B(0, underside, z), Vector((1, 0, 0)), thick)


def frame(mats):
    """Columns, the rails over them, and at every row a stack of three beams on struts across the nave."""
    shafts, stone, gilt, caps, beams, struts, rails = (MeshBuilder() for _ in range(7))
    radius, x = COLUMN['radius'], HALL['column']
    for sx in (-1, 1):
        box(rails, sx * x - .2, sx * x + .2, RAIL['bottom'], RAIL['top'], HALL['back'], HALL['front'])
        for y in (RAIL['bottom'] + .08, RAIL['top'] - .12):
            for face in (-1, 1):
                box(gilt, *sorted((sx * x + face * .2, sx * x + face * .215)), y, y + .04, HALL['back'], HALL['front'])
    for z in ROWS:
        for sx in (-1, 1):
            lathe(stone, sx * x, z, [(radius * 1.3, 0), (radius * 1.5, .12), (radius * 1.55, .42), (radius * 1.4, .62), (radius * 1.12, .7), (radius * 1.06, .76)], segments=16)
            lathe(shafts, sx * x, z, [(radius, .76), (radius, 4.0), (radius * .95, 7.6), (radius * .88, COLUMN['top'])], segments=16)
            for low, high in ((.78, .88), (8.8, 8.95)):
                lathe(gilt, sx * x, z, [(radius + .012, low), (radius + .012, high)], segments=16)
            box(caps, sx * x - .55, sx * x + .55, COLUMN['top'], COLUMN['cap'], z - .55, z + .55)
            box(beams, *sorted((sx * x, sx * HALL['wall'])), 9.95, 10.4, z - .2, z + .2)  # tie beam over the aisle
            for toward, start in ((-sx, x - .42), (sx, x + .42)):  # braces under the great beam and the tie beam
                prism(struts, BRACE, B(sx * start, 10.45 if toward == -sx else 9.95, z), Vector((toward, 0, 0)), .16)
        for (half, underside, depth), following in zip(FRAME, FRAME[1:] + [None]):
            moon_beam(beams, half, underside, depth, z, .5)
            if following:  # 驼峰: a block under each end of the next beam up
                for sx in (-1, 1):
                    seat = sx * (following[0] - .5)
                    prism(struts, [(-.55, 0), (.55, 0), (.3, following[1] - underside - depth), (-.3, following[1] - underside - depth)],
                          B(seat, underside + depth, z), Vector((1, 0, 0)), .36)
        box(struts, -.18, .18, FRAME[-1][1] + FRAME[-1][2], HALL['ceiling'], z - .18, z + .18)
    for name, builder, mat in (('Hall_Columns', shafts, 'hall_lacquer'), ('Hall_Column_Bases', stone, 'hall_stone'), ('Hall_Gilt', gilt, 'hall_gold'),
                               ('Hall_Column_Caps', caps, 'hall_jade'), ('Hall_Beams', beams, 'hall_vermilion'), ('Hall_Struts', struts, 'hall_jade'), ('Hall_Rails', rails, 'hall_jade')):
        builder.build(name, mats[mat])


def coffers(mats):
    """天花: a grid of ribs under the nave ceiling, each cell holding a gilt lotus in an octagonal ring."""
    ribs, panels, gilt = MeshBuilder(), MeshBuilder(), MeshBuilder()
    x, top, rib, drop = HALL['column'] - .14, HALL['ceiling'], COFFERS['rib'], COFFERS['drop']
    edges = spread(-x, x, COFFERS['across'])
    stop = HALL['altar'] + DOME['radius'] + .5
    for edge in edges:
        box(ribs, edge - rib, edge + rib, top - drop, top, stop, HALL['front'])
    for near, far in zip(ROWS, ROWS[1:]):
        lines = spread(near, far, COFFERS['along'])
        for line in lines[:-1]:
            box(ribs, -x, x, top - drop, top, line - rib, line + rib)
        for z0, z1 in zip(lines, lines[1:]):
            for x0, x1 in zip(edges, edges[1:]):
                cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
                box(panels, x0 + rib, x1 - rib, top - .03, top, min(z0, z1) + rib, max(z0, z1) - rib)
                lathe(gilt, cx, cz, [(1.15, top - .06), (1.15, top - .14), (1.0, top - .14), (1.0, top - .06)], segments=8, smooth=False)
                lathe(gilt, cx, cz, [(.62, top - .05), (.55, top - .16), (.3, top - .2), (.08, top - .17)], segments=12)
    ribs.build('Ceiling_Ribs', mats['hall_vermilion'])
    panels.build('Ceiling_Panels', mats['hall_jade'])
    gilt.build('Ceiling_Lotus', mats['hall_gold'])


def dome(mats):
    """斗八藻井 over the main altar: an octagonal well stepping inward to a gilt boss."""
    well, gilt = MeshBuilder(), MeshBuilder()
    z = HALL['altar']
    lathe(well, 0, z, DOME['profile'], segments=8, smooth=False)
    rib = [(.09 * math.cos(a), .09 * math.sin(a)) for a in spread(0, math.tau, 6)[:-1]]
    for corner in range(8):
        angle = corner * math.tau / 8
        line = [B(r * math.cos(angle), y - .04, z + r * math.sin(angle)) for r, y in DOME['profile'][2:]]
        sweep(gilt, line, rib, Vector((-math.sin(angle), -math.cos(angle), 0)), smooth=True, caps=True, steady=True)
    top = DOME['profile'][-1][1]
    lathe(gilt, 0, z, [(.9, top), (.8, top - .25), (.45, top - .4), (.1, top - .32)], segments=16)
    for radius, y in ((5.0, 13.12), (4.4, 13.57), (3.7, 14.47)):
        lathe(gilt, 0, z, [(radius, y), (radius - .12, y), (radius - .12, y + .1), (radius, y + .1)], segments=8, smooth=False)
    well.build('Dome', mats['hall_jade'])
    gilt.build('Dome_Gilt', mats['hall_gold'])


MURAL = {'bottom': 1.3, 'top': 10.5, 'file': 'taoist-mural-aged-v1.jpg', 'aspect': 1536 / 1024, 'tint': (.66, .58, .49), 'plaster': (.5, .45, .37)}
MURAL_AGE = {'flaking': .38, 'foot': (1.3, 3.6, .17), 'cracks': (5, .012), 'soot': (7.5, 10.5, .5)}


def painted_wall(name, corners, repeats, material):
    """A wall face carrying the mural: four corners from the lower left, the painting repeated `repeats` times along it."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(corners, [], [(0, 1, 2, 3)])
    layer = mesh.uv_layers.new()
    for loop, uv in zip(layer.data, ((0, 0), (repeats, 0), (repeats, 1), (0, 1))):
        loop.uv = uv
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def mural_material():
    """The painting as a fresco: on plaster, flaked most near the floor, cracked, and smoked dark toward the ceiling."""
    material = bpy.data.materials.new('Mural')
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = next(node for node in nodes if node.type == 'BSDF_PRINCIPLED')
    shader.inputs['Roughness'].default_value = 1
    coords = nodes.new('ShaderNodeTexCoord')
    height = nodes.new('ShaderNodeSeparateXYZ')
    links.new(coords.outputs['Object'], height.inputs[0])

    def new(kind, **inputs):
        node = nodes.new(kind)
        for key, value in inputs.items():
            node.inputs[key].default_value = value
        return node

    def math_node(operation, first, second):
        node = nodes.new('ShaderNodeMath')
        node.operation = operation
        for value, socket in zip((first, second), node.inputs):
            if isinstance(value, (int, float)):
                socket.default_value = value
            else:
                links.new(value, socket)
        return node.outputs[0]

    def ramp(low, high, from_value, to_value):
        node = new('ShaderNodeMapRange')
        node.inputs['From Min'].default_value, node.inputs['From Max'].default_value = low, high
        node.inputs['To Min'].default_value, node.inputs['To Max'].default_value = from_value, to_value
        links.new(height.outputs['Z'], node.inputs['Value'])
        return node.outputs[0]

    def mix(blend, factor, first, second):
        node = nodes.new('ShaderNodeMix')
        node.data_type, node.blend_type = 'RGBA', blend
        for value, socket in ((factor, node.inputs[0]), (first, node.inputs[6]), (second, node.inputs[7])):
            if isinstance(value, (int, float, tuple)):
                socket.default_value = value
            else:
                links.new(value, socket)
        return node.outputs[2]

    image = nodes.new('ShaderNodeTexImage')
    image.image = bpy.data.images.load(os.path.join(TEXTURES, MURAL['file']), check_existing=True)
    image.extension = 'MIRROR'  # each repeat is flipped, so the painting has no seams
    surface = mix('MULTIPLY', 1, image.outputs['Color'], (*MURAL['tint'], 1))
    # Paint lost to bare plaster: scattered everywhere, far more toward the floor.
    fine, coarse = new('ShaderNodeTexNoise', Scale=7, Detail=8), new('ShaderNodeTexNoise', Scale=.9, Detail=3)
    for source in (fine, coarse):
        links.new(coords.outputs['Object'], source.inputs['Vector'])
    foot = MURAL_AGE['foot']
    loss = math_node('ADD', math_node('MULTIPLY', fine.outputs[0], coarse.outputs[0]), ramp(foot[0], foot[1], foot[2], 0))
    surface = mix('MIX', math_node('GREATER_THAN', loss, MURAL_AGE['flaking']), surface, (*MURAL['plaster'], 1))
    cracks = nodes.new('ShaderNodeTexVoronoi')
    cracks.feature = 'DISTANCE_TO_EDGE'
    cracks.inputs['Scale'].default_value = MURAL_AGE['cracks'][0]
    links.new(coords.outputs['Object'], cracks.inputs['Vector'])
    surface = mix('MULTIPLY', math_node('LESS_THAN', cracks.outputs['Distance'], MURAL_AGE['cracks'][1]), surface, (.3, .26, .22, 1))
    soot = MURAL_AGE['soot']
    surface = mix('MULTIPLY', 1, surface, ramp(soot[0], soot[1], 1, 1 - soot[2]))
    links.new(surface, shader.inputs['Base Color'])
    # The plaster's own surface under the paint.
    placing = new('ShaderNodeMapping', Scale=(1 / 3,) * 3)
    plaster = nodes.new('ShaderNodeTexImage')
    plaster.image = bpy.data.images.load(os.path.join(TEXTURES, 'plastered_wall-normal.jpg'), check_existing=True)
    plaster.image.colorspace_settings.name = 'Non-Color'
    plaster.projection, plaster.projection_blend = 'BOX', .25
    tangent = new('ShaderNodeNormalMap', Strength=1.2)
    links.new(coords.outputs['Object'], placing.inputs['Vector'])
    links.new(placing.outputs[0], plaster.inputs['Vector'])
    links.new(plaster.outputs['Color'], tangent.inputs['Color'])
    links.new(tangent.outputs[0], shader.inputs['Normal'])
    return material


def murals(mats):
    """The mural painted straight onto both side walls and the back wall, from the dado to the ceiling."""
    painting = mural_material()
    low, high = MURAL['bottom'], MURAL['top']
    tile = (high - low) * MURAL['aspect']
    front, back = HALL['front'], HALL['back']
    for sx in (-1, 1):
        x = sx * (HALL['wall'] - .01)
        ends = (front, back) if sx > 0 else (back, front)  # the painting reads left to right from the nave
        painted_wall('Mural_Side', [B(x, low, ends[0]), B(x, low, ends[1]), B(x, high, ends[1]), B(x, high, ends[0])], (front - back) / tile, painting)
    half = HALL['wall']
    painted_wall('Mural_Back', [B(-half, low, back + .01), B(half, low, back + .01), B(half, high, back + .01), B(-half, high, back + .01)], 2 * half / tile, painting)


def altar_set(bronze, gilt, wax, flame, x, top, z_spread):
    """五供 laid along a table: a censer between two candlesticks and two vases."""
    lathe(bronze, x, 0, [(.1, top), (.2, top + .03), (.26, top + .16), (.24, top + .3), (.19, top + .34), (.24, top + .37), (.22, top + .4)], segments=48)
    for sign in (-1, 1):
        z = sign * z_spread
        lathe(gilt, x, z, [(.13, top), (.05, top + .05), (.04, top + .3), (.11, top + .33), (.03, top + .36)], segments=40)
        lathe(wax, x, z, [(.035, top + .36), (.035, top + .72)], segments=24)
        lathe(flame, x, z, [(.01, top + .72), (.04, top + .78), (.03, top + .86), (.004, top + .95)], segments=12)
        lathe(bronze, x, z * 1.75, [(.08, top), (.1, top + .03), (.07, top + .1), (.14, top + .3), (.11, top + .46), (.06, top + .52), (.1, top + .58)], segments=40)


def station(mats):
    """One deity's bay, built round the origin facing -x: a pedestal and an offering table."""
    base, gilt, cloth, timber, bronze, wax, flame = (MeshBuilder() for _ in range(7))
    spec = PEDESTAL
    for low, high, out in spec['tiers']:
        box(base, -spec['half_x'] - out, spec['half_x'] + out, low, high, -spec['half_z'] - out, spec['half_z'] + out)
    for y in (.4, .76):
        box(gilt, -spec['half_x'] + .08, spec['half_x'] - .08, y, y + .025, -spec['half_z'] + .08, spec['half_z'] - .08)
    table = TABLE
    box(timber, table['x'] - table['half_x'], table['x'] + table['half_x'], table['top'] - .1, table['top'], -table['half_z'], table['half_z'])
    box(timber, table['x'] - table['half_x'] + .06, table['x'] + table['half_x'] - .06, table['top'] - .34, table['top'] - .1, -table['half_z'] + .08, table['half_z'] - .08)
    for sx in (-1, 1):
        for sz in (-1, 1):
            leg_x, leg_z = table['x'] + sx * (table['half_x'] - .1), sz * (table['half_z'] - .12)
            box(timber, leg_x - .06, leg_x + .06, 0, table['top'] - .1, leg_z - .06, leg_z + .06)
    # 桌围: an embroidered frontal on the side facing the nave.
    box(cloth, table['x'] - table['half_x'] - .02, table['x'] - table['half_x'], .12, table['top'] - .1, -table['half_z'] + .04, table['half_z'] - .04)
    box(gilt, table['x'] - table['half_x'] - .03, table['x'] - table['half_x'] - .02, table['top'] - .42, table['top'] - .34, -table['half_z'] + .04, table['half_z'] - .04)
    altar_set(bronze, gilt, wax, flame, table['x'], table['top'], .5)
    return [builder.build(name, mats[mat]) for name, builder, mat in (
        ('Station_Pedestal', base, 'hall_vermilion'), ('Station_Gilt', gilt, 'hall_gold'), ('Station_Table_Frontal', cloth, 'cloth'), ('Station_Timber', timber, 'hall_timber'),
        ('Station_Bronze', bronze, 'bronze'), ('Station_Candles', wax, 'cloth'), ('Light_Station_Flames', flame, 'flame'))]


def stations(mats):
    first = station(mats)
    places = [(sx, z) for z in STATION_ROWS for sx in (1, -1)]
    for index, (sx, z) in enumerate(places):
        for obj in (first if index == 0 else copies(first)):
            obj.location, obj.rotation_euler.z = B(sx * STATION_X, 0, z), 0 if sx > 0 else math.pi
        lamp(f'Light_Station_{index:02d}', (sx * 7.4, 6.6, z), LIGHTS['station'])


def altar(mats, meshes, pedestal_top):
    """The main altar: a stepped dais, a roofed shrine on four columns, and the great offering table."""
    spec = ALTAR
    stone, base, gilt, shafts, beams, cloth, timber, bronze, wax, flame = (MeshBuilder() for _ in range(10))
    half, front, back, top = spec['half'], spec['front'], spec['back'], spec['top']
    for index in range(spec['steps']):  # steps up to the dais, then the dais in three courses
        height = top * (spec['steps'] - index) / (spec['steps'] + 1)
        box(stone, -half + index * .25, half - index * .25, 0, height, front + (spec['steps'] - index - 1) * .65, front + (spec['steps'] - index) * .65)
    for low, high, out in ((0, top * .3, .3), (top * .3, top * .85, 0), (top * .85, top, .15)):
        box(stone, -half - out, half + out, low, high, back - out, front + out)
    centre = HALL['altar'] - .7
    for low, high, out in ((top, top + .2, .25), (top + .2, pedestal_top - .16, 0), (pedestal_top - .16, pedestal_top, .2)):
        box(base, -3.6 - out, 3.6 + out, low, high, centre - 2.2 - out, centre + 2.2 + out)
    box(gilt, -3.52, 3.52, pedestal_top - .2, pedestal_top - .17, centre - 2.12, centre + 2.12)
    posts_x, (near, far) = spec['posts_x'], spec['posts_z']
    for sx in (-1, 1):
        for z in (near, far):
            lathe(stone, sx * posts_x, z, [(.45, top), (.52, top + .1), (.5, top + .4), (.36, top + .5)], segments=12)
            lathe(shafts, sx * posts_x, z, [(.32, top + .5), (.32, 5), (.28, spec['beam'])], segments=12)
        box(beams, sx * posts_x - .18, sx * posts_x + .18, spec['beam'] - .6, spec['beam'], far - .4, near + .4)
    for z in (near, far):
        box(beams, -posts_x - .4, posts_x + .4, spec['beam'] - .6, spec['beam'], z - .18, z + .18)
        for y in (spec['beam'] - .52, spec['beam'] - .12):
            box(gilt, -posts_x - .4, posts_x + .4, y, y + .04, z + .18, z + .195)
    # A gilt-framed screen behind the figure.
    box(base, -5.2, 5.2, top, 7.6, far - .25, far - .1)
    for x0, x1, y0, y1 in ((-5.3, 5.3, 7.6, 7.75), (-5.3, -5.2, top, 7.6), (5.2, 5.3, top, 7.6)):
        box(gilt, x0, x1, y0, y1, far - .28, far - .06)
    # The great offering table, below the steps.
    table_z, table_top = front + spec['steps'] * .65 + 1.0, 1.5
    box(timber, -3.0, 3.0, table_top - .12, table_top, table_z - .65, table_z + .65)
    box(timber, -2.9, 2.9, table_top - .42, table_top - .12, table_z - .56, table_z + .56)
    for sx in (-1, 1):
        for sz in (-1, 1):
            box(timber, sx * 2.8 - .08, sx * 2.8 + .08, 0, table_top - .12, table_z + sz * .5 - .08, table_z + sz * .5 + .08)
    box(cloth, -2.92, 2.92, .12, table_top - .12, table_z + .65, table_z + .67)
    box(gilt, -2.92, 2.92, table_top - .52, table_top - .44, table_z + .67, table_z + .68)
    for name, builder, mat in (('Altar_Dais', stone, 'hall_stone'), ('Altar_Pedestal', base, 'hall_vermilion'), ('Altar_Gilt', gilt, 'hall_gold'), ('Altar_Posts', shafts, 'hall_lacquer'),
                               ('Altar_Beams', beams, 'hall_jade'), ('Altar_Table_Frontal', cloth, 'cloth'), ('Altar_Table', timber, 'hall_timber')):
        builder.build(name, mats[mat])
    set_parts = [MeshBuilder() for _ in range(4)]
    altar_set(*set_parts, 0, table_top, .9)  # built along z; turned to lie along the table
    made = [builder.build(name, mats[mat]) for name, builder, mat in zip(
        ('Altar_Bronze', 'Altar_Candlesticks', 'Altar_Candles', 'Light_Altar_Flames'), set_parts, ('bronze', 'hall_gold', 'cloth', 'flame'))]
    for obj in made:
        obj.rotation_euler.z, obj.scale, obj.location = math.pi / 2, (1.5, 1.5, 1.5), B(0, -table_top * .5, table_z)
    # The shrine's roof: a tiled hip roof on brackets, standing on the four posts.
    tier = dict(topX=4.6, topZ=1.2, eaveX=posts_x + 2.0, eaveZ=(near - far) / 2 + 2.0, topY=spec['beam'] + 2.5, eaveY=spec['beam'] + .75, lift=.8, sag=.35)
    corner = (posts_x, (near - far) / 2)

    def build(parts):
        roof_tier(parts, tier, corner)
        eave_level(parts, meshes, tier, [2.1, corner[0]], [corner[1]], spec['beam'], scale=(.5, .38))
        box(parts['ridges'], -tier['topX'] - .2, tier['topX'] + .2, tier['topY'] - .1, tier['topY'] + .5, -tier['topZ'] - .2, tier['topZ'] + .2)

    shift(capture(lambda: storey(mats, meshes, 'Shrine', build)), z=(near + far) / 2)
    for position, watts in (((-4.5, 6.2, front + 2.4), LIGHTS['altar']), ((4.5, 6.2, front + 2.4), LIGHTS['altar']), ((0, 6.8, HALL['altar'] + 1.6), LIGHTS['altar'] * .7)):
        lamp('Light_Altar', position, watts, radius=.4)


def build(mats, meshes, altar_pedestal_top):
    shell(mats)
    frame(mats)
    coffers(mats)
    dome(mats)
    murals(mats)
    stations(mats)
    altar(mats, meshes, altar_pedestal_top)
    for index, (near, far) in enumerate(zip(ROWS, ROWS[1:])):
        lamp(f'Light_Nave_{index:02d}', (0, 9.2, (near + far) / 2), LIGHTS['nave'], radius=.6)
