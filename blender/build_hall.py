"""The great hall's exterior, rebuilt with the sample corner's methods.

Run:  Blender --background --python blender/build_hall.py
Writes blender/hall.blend and blender/renders/hall-*.png.
Set HALL_VIEWS=01-front,03-roof to render only some views.

Dimensions follow temple-facade.js. Coordinates are the web project's
(x, y up, z toward the visitor); kit.B() converts them to Blender's.
"""
import math
import os
import sys
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import details  # noqa: E402
import dragon  # noqa: E402
import figures  # noqa: E402
import garden  # noqa: E402
import interior  # noqa: E402
import precinct  # noqa: E402
from kit import B, MeshBuilder, bars, bracket_meshes, embossed, box, grid, lathe, material, prism, spread, steps, sweep  # noqa: E402
from roof import (HIP_PROFILE, Side, eave_level, mirrored, ring_ridge, roof_tier, storey, swallowtail_ridge,  # noqa: E402
                  tier_y, tile_rows)

OUT_DIR = os.path.dirname(os.path.abspath(__file__))

# Roof tiers: a band of slopes between a top rectangle and a wider eave rectangle.
LOWER = dict(topX=23.4, topZ=13.2, eaveX=32, eaveZ=21.8, topY=14.3, eaveY=10.45, lift=1.5, sag=.5)
SKIRT = dict(topX=20, topZ=10, eaveX=29, eaveZ=19, topY=20.95, eaveY=18.35, lift=1.7, sag=.5)
GABLE = dict(topX=20, topZ=0, eaveX=20, eaveZ=10, topY=27.8, eaveY=20.95, lift=0, sag=1.3)

HALL_WALL_X = 15.52  # the visitor's hall runs back through the middle of the building
REAR_GAP = HALL_WALL_X + .7  # so the lower eave's rear slope exists only on the wings
TERRACE = {'half': 33, 'front': 24.5, 'back': -24, 'ground': -3.72}
STAIR = {'half': 8.5, 'steps': 12, 'run': .62}
BODY = {'x': 23.15, 'front': 12.2, 'back': -13.0}
DOOR = {'half': 3.9, 'height': 8}
SOOT = (5.5, 13.0, .55)  # indoors, lamp smoke darkens everything from head height up to the ceiling
WALL_POSTS_X = [6.0, 14.9, 22.8]  # clear of the windows at 9.6 and 20.2
WALL_POSTS_Z = [-10.8, -3.6, 3.6, 10.8]
WALL_RAILS = (6.85, 8.45)  # heights of the lower and upper rail
DRAGON_COLUMNS_X = 4.7  # the pair of carved stone columns flanking the doorway
PORCH = {'z': 18, 'columnsX': [4.7, 10.3, 15.9, 21.5, 27.1], 'sideZ': [3.6, 10.8, 18], 'columnTop': 8.95, 'bracketBase': 9.15}
UPPER = {'z': 13.35, 'bottom': 13.4, 'beamBottom': 17.2, 'top': 17.65, 'columnsX': [2.9, 9.7, 16.5, 23.3], 'sideZ': [4.45, 13.35],
         'wallX': 22.7, 'wallZ': 12.7}
RIDGE = {'half': 19.6, 'bottom': 27.72, 'height': 1.0, 'rise': 1.5, 'tail': 2.4}
SHAFT = [(.44, .68), (.44, 3.4), (.425, 6.0), (.40, 8.0), (.39, 8.65), (.37, 8.85), (.33, 8.95)]
DRUM = [(.54, .12), (.60, .17), (.63, .30), (.635, .38), (.61, .52), (.55, .60), (.49, .63), (.48, .68)]
BRACE = [(0, 0), (1.4, 0), (1.36, -.1), (1.05, -.2), (.7, -.4), (.38, -.6), (0, -.7)]


# ---------------------------------------------------------------- roof


def gable_roof(parts, mats):
    """The upper roof above the skirt: two slopes, end walls (山花), barge boards, ridges."""
    def gable_y(z):
        return tier_y(GABLE, 0, z)

    for name in ('front', 'rear'):
        tile_rows(parts, Side(GABLE, name), has_ends=False, start_inset=.15, segments=12)
    half, wall_x = GABLE['topX'], GABLE['topX'] - .45
    walls, trim = MeshBuilder(), MeshBuilder()
    for sx in (-1, 1):
        zs = spread(-GABLE['eaveZ'], GABLE['eaveZ'], 28)
        grid(walls, lambda s, t: B(sx * wall_x, GABLE['eaveY'] + (gable_y(zs[round(s * 28)]) - .1 - GABLE['eaveY']) * t, zs[round(s * 28)]), 28, 1, smooth=False)
        # 博风板 under the tiles' edge, 悬鱼 hanging from the apex.
        edge = [B(sx * (half - .02), gable_y(z) - .02, z) for z in spread(-GABLE['eaveZ'] - .2, GABLE['eaveZ'] + .2, 28)]
        sweep(parts['fascia'], edge, [(-.07, -.68), (.07, -.68), (.07, 0), (-.07, 0)], Vector((sx, 0, 0)), caps=True)
        fish = [(0, 0), (.5, -.3), (.32, -.75), (.55, -1.15), (.2, -1.55), (0, -1.95), (-.2, -1.55), (-.55, -1.15), (-.32, -.75), (-.5, -.3)]
        prism(trim, fish, B(sx * (half + .1), GABLE['topY'] - .45, 0), Vector((0, -1, 0)), .1)
        # 垂脊 down the roof's edges, 博脊 where the end wall stands on the skirt.
        for sz in (-1, 1):
            sweep(parts['ridges'], [B(sx * (half - .3), gable_y(z) + .02, sz * z) for z in spread(.3, GABLE['eaveZ'] + .15, 12)],
                  HIP_PROFILE, Vector((1, 0, 0)), caps=True)
        box(parts['ridges'], *sorted((sx * (half - .5), sx * (half - .05))), SKIRT['topY'] - .05, SKIRT['topY'] + .5, -GABLE['eaveZ'], GABLE['eaveZ'])
    walls.build('Gable_Walls', mats['gable'])
    trim.build('Gable_Fish', mats['gold'])


def main_ridge(parts, mats):
    """正脊 with its finial, painted panels and the pair of dragons."""
    half, bottom = RIDGE['half'], RIDGE['bottom']
    height = swallowtail_ridge(parts, half, bottom, RIDGE['height'], RIDGE['rise'], RIDGE['tail'])
    finial = MeshBuilder()
    top = bottom + RIDGE['height']
    lathe(finial, 0, 0, [(r, top + y) for r, y in ((.46, 0), (.5, .15), (.3, .35), (.42, .6), (.5, .8), (.3, 1.05), (.3, 1.15),
                                                    (.38, 1.35), (.2, 1.6), (.08, 1.9), (.02, 2.3))], segments=16)
    finial.build('Ridge_Finial', mats['gold'])
    details.ridge_panels(mats, half, bottom, height)
    dragon.ridge_pair(mats, lambda x: bottom + height(x))


# ---------------------------------------------------------------- columns, beams, walls (below)


# ---------------------------------------------------------------- columns, beams, walls

def porch(mats):
    shafts, stone, beams, boards, plates, gilt = (MeshBuilder() for _ in range(6))
    corner_x, z0 = PORCH['columnsX'][-1], PORCH['z']
    front = [(x, z0) for x in mirrored(PORCH['columnsX'])]
    flank = [(sx * corner_x, z) for sx in (-1, 1) for z in mirrored(PORCH['sideZ']) if z != z0]
    for x, z in front + flank:
        if z == z0 and abs(x) == DRAGON_COLUMNS_X:
            dragon.column(mats, x, z, mirror=1 if x > 0 else -1)
            continue
        lathe(shafts, x, z, SHAFT)
        lathe(stone, x, z, DRUM)
        box(stone, x - .75, x + .75, 0, .12, z - .75, z + .75)
    details.beam_paint(mats, sorted(mirrored(PORCH['columnsX'])), z0, 8.0, 8.7, z0 + .175)
    top, base = PORCH['columnTop'], PORCH['bracketBase']
    box(beams, -corner_x - .8, corner_x + .8, 8.0, 8.7, z0 - .16, z0 + .16)  # 额枋
    box(boards, -corner_x, corner_x, 8.7, top, z0 - .05, z0 + .05)  # 垫板
    box(plates, -corner_x - .45, corner_x + .45, top, base, z0 - .32, z0 + .32)  # 平板枋
    for y in (8.07, 8.61):
        box(gilt, -corner_x - .8, corner_x + .8, y, y + .04, z0 + .16, z0 + .175)
    for sx in (-1, 1):
        x = sx * corner_x
        box(beams, x - .16, x + .16, 8.0, 8.7, -z0 - .8, z0 + .8)
        box(boards, x - .05, x + .05, 8.7, top, -z0, z0)
        box(plates, x - .32, x + .32, top, base, -z0 - .45, z0 + .45)
        for y in (8.07, 8.61):
            box(gilt, *sorted((x + sx * .16, x + sx * .175)), y, y + .04, -z0 - .8, z0 + .8)
    # 雀替 toward each neighbouring column on the same beam.
    for line, axis in ((front, 0), (flank + [(sx * corner_x, z0) for sx in (-1, 1)], 1)):
        for x, z in line:
            for direction in (-1, 1):
                step = (direction, 0) if axis == 0 else (0, direction)
                has_neighbour = any((other[1 - axis] == (x, z)[1 - axis]) and (other[axis] - (x, z)[axis]) * direction > 0 for other in line)
                if has_neighbour:
                    prism(beams, BRACE, B(x + step[0] * .4, 8.0, z + step[1] * .4), Vector((step[0], -step[1], 0)), .14)
    for name, builder, mat in (('Column_Shafts', shafts, 'vermilion_gloss'), ('Column_Bases', stone, 'stone'), ('Beams', beams, 'jade'),
                               ('Beam_Boards', boards, 'vermilion'), ('Beam_Plates', plates, 'timber'), ('Beam_Gilt', gilt, 'gold')):
        builder.build(name, mats[mat])


def body(mats):
    """The walled body inside the colonnade: placeholder walls, doors and windows."""
    wall, stone, timber, doors, lit = (MeshBuilder() for _ in range(5))
    x, front, back = BODY['x'], BODY['front'], BODY['back']
    # The visitor's hall runs through the middle: the body is two wings and a front wall pierced by the doorway.
    inner, jamb = HALL_WALL_X + .4, DOOR['half'] + .4
    box(wall, -jamb, jamb, DOOR['height'] + .4, LOWER['topY'], front - .5, front)
    for sx in (-1, 1):
        box(wall, *sorted((sx * inner, sx * x)), 0, LOWER['topY'], back, front)
        box(wall, *sorted((sx * jamb, sx * inner)), 0, LOWER['topY'], front - .5, front)
    for sx in (-1, 1):
        box(stone, *sorted((sx * DOOR['half'], sx * (x + .25))), 0, 1.3, front, front + .15)
        box(stone, *sorted((sx * x, sx * (x + .25))), 0, 1.3, back, front + .15)
        box(doors, *sorted((sx * .02, sx * DOOR['half'])), .1, DOOR['height'], front + .2, front + .3)
        for centre in (9.6, 20.2):
            box(lit, sx * centre - 2.2, sx * centre + 2.2, 2.5, 6.3, front, front + .04)
            details.lattice(timber, sx * centre - 2.2, sx * centre + 2.2, 2.5, 6.3, front + .04, front + .11)
            details.window_aprons(timber, sx * centre - 2.34, sx * centre + 2.34, 1.35, 2.36, front)
    # The door frame: two jambs and a lintel round an open doorway. The leaves hang in it.
    for sx in (-1, 1):
        box(timber, *sorted((sx * DOOR['half'], sx * (DOOR['half'] + .4))), 0, DOOR['height'] + .4, front, front + .2)
    box(timber, -DOOR['half'], DOOR['half'], DOOR['height'], DOOR['height'] + .4, front, front + .2)
    for name, builder, mat in (('Body_Wall', wall, 'wall'), ('Body_Dado', stone, 'stone'), ('Body_Timber', timber, 'timber'),
                               ('Doors', doors, 'vermilion_gloss'), ('Light_Windows', lit, 'window')):
        builder.build(name, mats[mat])
    details.door_fittings(mats, front + .3, DOOR['half'], DOOR['height'])
    details.door_rings(mats, front + .3, DOOR['height'])


def wall_frame(mats):
    """Timber framing shown on the body's walls: posts and two rails, so the plaster reads as panels."""
    posts, rails = MeshBuilder(), MeshBuilder()
    x, front, back = BODY['x'], BODY['front'], BODY['back']
    low, high = WALL_RAILS
    box(rails, -x, x, high, high + .45, front, front + .14)
    for sx in (-1, 1):
        box(rails, *sorted((sx * (DOOR['half'] + .4), sx * x)), low, low + .4, front, front + .12)
        for post_x in WALL_POSTS_X:
            box(posts, sx * post_x - .28, sx * post_x + .28, 0, high, front, front + .16)
        side = sorted((sx * x, sx * (x + .14)))
        box(rails, *side, low, low + .4, back, front)
        box(rails, *side, high, high + .45, back, front)
        for post_z in WALL_POSTS_Z:
            box(posts, *sorted((sx * x, sx * (x + .16))), 0, high, post_z - .28, post_z + .28)
    posts.build('Wall_Posts', mats['vermilion'])
    rails.build('Wall_Rails', mats['jade'])


def upper_storey(mats):
    wall, beams, shafts, timber, dark = (MeshBuilder() for _ in range(5))
    x, z, corner_x, line_z = UPPER['wallX'], UPPER['wallZ'], UPPER['columnsX'][-1], UPPER['z']
    box(wall, -x, x, UPPER['bottom'], UPPER['top'] + 1.4, -z, z)  # stops under the skirt roof's boarding
    low, high = LOWER['topY'] + .7, UPPER['beamBottom']
    for sign in (-1, 1):
        box(beams, -corner_x - .3, corner_x + .3, UPPER['beamBottom'], UPPER['top'], *sorted((sign * (line_z - .25), sign * (line_z + .25))))
        box(beams, *sorted((sign * (corner_x - .25), sign * (corner_x + .25))), UPPER['beamBottom'], UPPER['top'], -line_z - .3, line_z + .3)
        box(dark, -x, x, low, high, *sorted((sign * z, sign * (z + .05))))
        box(dark, *sorted((sign * x, sign * (x + .05))), low, high, -z, z)
        bars(timber, -x, x, low, high, *sorted((sign * (z + .05), sign * (z + .13))), .42)
        bars(timber, -z, z, low, high, *sorted((sign * (x + .05), sign * (x + .13))), .42, runs_x=False)
    columns = [(cx, sz * line_z) for cx in mirrored(UPPER['columnsX']) for sz in (-1, 1)]
    columns += [(sx * corner_x, cz) for sx in (-1, 1) for cz in mirrored(UPPER['sideZ'][:-1])]
    for cx, cz in columns:
        lathe(shafts, cx, cz, [(.26, UPPER['bottom']), (.26, 16.4), (.24, UPPER['beamBottom'])], segments=16)
    for name, builder, mat in (('Upper_Wall', wall, 'wall'), ('Upper_Beams', beams, 'jade'), ('Upper_Columns', shafts, 'vermilion'),
                               ('Upper_Lattice', timber, 'timber'), ('Light_Upper_Windows', dark, 'window')):
        builder.build(name, mats[mat])


def terrace(mats):
    stone = MeshBuilder()
    half, front, back, low = TERRACE['half'], TERRACE['front'], TERRACE['back'], TERRACE['ground']
    box(stone, -half, half, low, 0, back, front)
    rise = -low / STAIR['steps']
    for i in range(STAIR['steps']):
        box(stone, -STAIR['half'], STAIR['half'], low, -i * rise, front + i * STAIR['run'], front + (i + 1) * STAIR['run'])
    details.terrace_stone(stone, half, front, back, low, STAIR['half'], STAIR['steps'] * STAIR['run'])
    stone.build('Terrace', mats['stone'])


# ---------------------------------------------------------------- scene

def lights():
    world = bpy.data.worlds.new('World')
    bpy.context.scene.world = world
    world.use_nodes = True
    background = world.node_tree.nodes['Background']
    background.inputs['Color'].default_value = (.045, .06, .12, 1)
    background.inputs['Strength'].default_value = .5
    moon = bpy.data.objects.new('Moon', bpy.data.lights.new('Moon', 'SUN'))
    moon.data.energy, moon.data.color, moon.data.angle = 3.0, (.62, .72, 1), math.radians(2)
    moon.rotation_euler = (B(0, 8, 12) - B(-40, 60, 90)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(moon)
    lamps = [((x, 5.5, 16), 650) for x in (-21, -12, -4, 4, 12, 21)] + [((sx * 25.3, 5.5, z), 500) for sx in (-1, 1) for z in (-10, 3)]
    for i, (position, watts) in enumerate(lamps):
        lamp = bpy.data.objects.new(f'Light_Lantern_{i:02d}', bpy.data.lights.new(f'Light_Lantern_{i:02d}', 'POINT'))
        lamp.data.energy, lamp.data.color, lamp.data.shadow_soft_size = watts, (1, .55, .28), .35
        lamp.location = B(*position)
        bpy.context.scene.collection.objects.link(lamp)


CAMERAS = {
    '01-front': ((0, 3, 100), (0, 12.5, 0), 35),
    '02-three-quarter': ((78, 10, 88), (2, 12, 0), 35),
    '03-roof': ((52, 34, 50), (10, 20, 2), 40),
    '04-gable-end': ((85, 20, 6), (20, 20, 0), 40),
    '05-porch': ((13, 2.5, 31), (-9, 9.5, 17), 22),
    '06-upper-corner': ((44, 16.5, 34), (26, 19.5, 16), 45),
    '07-ridge-end': ((36, 30, 22), (20.5, 28.5, 0), 55),
    '08-dragon-columns': ((0, 3.4, 29), (0, 4.8, 18), 24),
    '09-ridge-dragons': ((7, 31.5, 17), (0, 29.4, 0), 45),
    '12-ridge-dragon-head': ((-.6, 30.6, 5.2), (2.4, 30.5, 0), 50),
    '11-dragon-head': ((1.6, 5.6, 23.6), (4.7, 7.0, 19.2), 50),
    '13-precinct': ((105, 62, 165), (0, 4, 28), 32),
    '14-approach': ((0, -1.2, 118), (0, 9, 60), 26),
    '15-courtyard': ((-26, 1.2, 66), (6, 9, 20), 24),
    '16-garden-tower': ((14, -1.6, 62), (44, 3.5, 44), 28),
    '17-from-terrace': ((-12, 2.6, 23), (14, 1.5, 72), 22),
    '18-pagoda': ((22, -1, 38), (46, 20, -4), 24),
    '19-nave': ((0, 2.5, 6.5), (0, 6.2, -60), 20),
    '20-station': ((2.64, 2.5, -19.64), (11.14, 4.3, -19.64), 20),
    '21-altar': ((0, 2.7, -100), (0, 5.4, -116), 20),
    '22-ceiling': ((1.5, 2.5, -36), (0, 13, -50), 18),
    '23-dome': ((0, 2.5, -108.5), (0, 15.5, -115.5), 16),
    '24-aisle-stations': ((-3.2, 2.5, -28), (-11.5, 4.6, -52), 22),
    '25-column-foot': ((1.2, 1.5, -11), (5.89, 1.6, -14.2), 28),
    '26-mural': ((3.5, 2.5, -47), (15.5, 4.6, -52), 20),
    '10-balustrade': ((21, 2.3, 34), (14, .3, 24.5), 28),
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
    only = os.environ.get('HALL_VIEWS')
    for name, (position, target, lens) in CAMERAS.items():
        camera = bpy.data.objects.new(f'Camera_{name}', bpy.data.cameras.new(name))
        camera.data.lens, camera.data.clip_end = lens, 600
        camera.location = B(*position)
        camera.rotation_euler = (B(*target) - B(*position)).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(camera)
        if only and name not in only.split(','):
            continue
        scene.camera = camera
        scene.render.filepath = os.path.join(OUT_DIR, 'renders', f'hall-{name}.png')
        bpy.ops.render.render(write_still=True)


def materials():
    return {
        'tile': material('Tile', (.47, .15, .07), .7, mottle=.3, mottle_scale=2.5, joints=True, streaks=.2),
        'tile_dark': material('Tile_Dark', (.3, .1, .055), .8, mottle=.3, mottle_scale=2.5, joints=True, streaks=.2),
        'tile_end': material('Tile_End', (.3, .1, .055), .8, mottle=.3, mottle_scale=2.5),
        'ridge': material('Ridge', (.5, .48, .44), .85, mottle=.2, mottle_scale=1.2, relief='plastered_wall', image_metres=2, streaks=.35),
        'vermilion': material('Vermilion', (.36, .035, .025), .6, mottle=.2, relief='wood_peeling_paint_weathered', relief_strength=.5, image_metres=1.6),
        'vermilion_gloss': material('Vermilion_Lacquer', (.4, .03, .022), .38, mottle=.22, mottle_scale=.8, wear=True,
                                    relief='wood_peeling_paint_weathered', relief_strength=.3, image_metres=1.6, scan_roughness=False),
        'gold': material('Gold', (.83, .58, .2), .35, metallic=1, mottle=.1),
        'jade': material('Jade', (.03, .2, .16), .55, mottle=.2, relief='wood_peeling_paint_weathered', relief_strength=.5, image_metres=1.6),
        'timber': material('Timber', (.085, .05, .035), .65, mottle=.2, relief='dark_wood', relief_strength=.9, image_metres=1.5),
        'dark': material('Dark', (.02, .015, .012), .9),
        'stone': material('Stone', (.5, .49, .46), .8, mottle=.12, image='stone_tile_wall-color.jpg', relief='stone_tile_wall', streaks=.22, grime=.25),
        'wall': material('Wall', (.5, .1, .075), .9, mottle=.18, mottle_scale=.6, image='plastered_wall-color.jpg', relief='plastered_wall', image_metres=3,
                         streaks=.3, grime=.4),
        'gable': material('Gable', (.55, .14, .09), .9, mottle=.2, mottle_scale=.5, image='plastered_wall-color.jpg', relief='plastered_wall', image_metres=3, streaks=.3),
        'lawn': material('Lawn', (.5, .62, .4), 1, mottle=.2, mottle_scale=.15, image='leafy_grass-color.jpg', relief='leafy_grass', image_metres=3),
        'paving': material('Paving', (.62, .6, .57), .85, mottle=.12, mottle_scale=.4, image='granite_tile-color.jpg', relief='granite_tile'),
        'glow': material('Glow', (1, .5, .2), .5, glow=7),
        'window': material('Window', (1, .56, .24), .6, glow=1.6),
        'bark': material('Bark', (.1, .075, .055), .95, mottle=.3, mottle_scale=3, relief='dark_wood', relief_strength=1.6, image_metres=.9),
        'leaf': embossed(material('Leaf', (.07, .15, .035), .8, mottle=.4, mottle_scale=1.1), 2.6, .3),
        'needle': embossed(material('Needle', (.04, .11, .04), .85, mottle=.4, mottle_scale=1.6), 5, .15),
        'rock': embossed(material('Rock', (.5, .5, .47), .9, mottle=.3, mottle_scale=1.5, image='granite_tile-color.jpg', image_metres=4), 3, .12),
        'bronze': material('Bronze', (.2, .13, .06), .5, metallic=.9, mottle=.3, mottle_scale=3),
        'bluestone': material('Bluestone', (.42, .47, .46), .75, mottle=.15, image='granite_tile-color.jpg'),
        'dragon_stone': embossed(material('Dragon_Stone', (.42, .47, .46), .75, mottle=.15, image='granite_tile-color.jpg'), 24, .02),
        'dragon_jade': embossed(material('Dragon_Jade', (.03, .26, .2), .45, mottle=.2), 24, .02),
        'floor': material('Floor', (.5, .48, .45), .7, mottle=.3, mottle_scale=.25, image='slate_floor_03-color.jpg', relief='slate_floor_03', image_metres=2.4),
        'ceiling': material('Ceiling', (.06, .04, .03), .85, mottle=.3, relief='dark_wood', relief_strength=1.2, image_metres=2.5, streaks=.3),
        'cloth': material('Cloth', (.33, .025, .03), .95, mottle=.25, mottle_scale=4),
        'flame': material('Flame', (1, .62, .2), .5, glow=22),
        'hall_lacquer': material('Hall_Lacquer', (.36, .028, .02), .4, mottle=.25, mottle_scale=.8, wear=True, relief='wood_peeling_paint_weathered',
                                 relief_strength=.5, image_metres=1.6, scan_roughness=False, chips=.1, crackle=.3, soot=SOOT),
        'hall_vermilion': material('Hall_Vermilion', (.3, .03, .022), .65, mottle=.25, relief='wood_peeling_paint_weathered', relief_strength=.8, image_metres=1.6,
                                   chips=.25, crackle=.3, soot=SOOT),
        'hall_jade': material('Hall_Jade', (.03, .15, .12), .65, mottle=.25, relief='wood_peeling_paint_weathered', relief_strength=.8, image_metres=1.6,
                              chips=.28, crackle=.3, soot=SOOT),
        'hall_gold': material('Hall_Gold', (.6, .4, .13), .5, metallic=1, mottle=.3, mottle_scale=6, chips=.18, undercoat=(.12, .03, .02), soot=SOOT),
        'hall_timber': material('Hall_Timber', (.075, .045, .032), .75, mottle=.25, relief='dark_wood', relief_strength=1.1, image_metres=1.5, soot=SOOT),
        'hall_stone': material('Hall_Stone', (.42, .41, .38), .85, mottle=.2, image='stone_tile_wall-color.jpg', relief='stone_tile_wall', grime=.45),
        'ochre': material('Ochre', (.5, .3, .08), .7, mottle=.2),
    }


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = materials()
    meshes = bracket_meshes(mats)
    porch_corner = (PORCH['columnsX'][-1], PORCH['z'])
    upper_corner = (UPPER['columnsX'][-1], UPPER['z'])

    def lower(parts):
        roof_tier(parts, LOWER, porch_corner, rear_gap=REAR_GAP)
        ring_ridge(parts, LOWER)
        eave_level(parts, meshes, LOWER, PORCH['columnsX'], PORCH['sideZ'], PORCH['bracketBase'], row_sides=('front', 'right', 'left'))

    def upper(parts):
        roof_tier(parts, SKIRT, upper_corner)
        eave_level(parts, meshes, SKIRT, UPPER['columnsX'], UPPER['sideZ'], UPPER['top'] - .025, scale=(.85, .65))
        gable_roof(parts, mats)
        main_ridge(parts, mats)

    terrace(mats)
    body(mats)
    wall_frame(mats)
    porch(mats)
    storey(mats, meshes, 'Lower', lower)
    upper_storey(mats)
    storey(mats, meshes, 'Upper', upper)
    data = figures.manifest()
    interior.build(mats, meshes, figures.altar_pedestal_top(data))
    precinct.build(mats, meshes)
    garden.build(mats, precinct.GROUND_Y)
    lights()
    graph = bpy.context.evaluated_depsgraph_get()  # counts what modifiers produce, not just the base meshes; taken before the figures go in
    triangles = sum(sum(len(p.vertices) - 2 for p in o.evaluated_get(graph).data.polygons) for o in bpy.data.objects if o.type == 'MESH')
    print(f'HALL TRIANGLES (instances expanded): {triangles}')
    if os.environ.get('HALL_FIGURES', '1') != '0':
        figures.build(data)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT_DIR, os.environ.get('HALL_OUT', 'hall.blend')))
    render()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT_DIR, os.environ.get('HALL_OUT', 'hall.blend')))


main()
