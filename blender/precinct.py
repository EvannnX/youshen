"""The precinct round the hall: paving, the wall, the gateway, bell and drum towers, the pagoda, stone lanterns.

Positions follow temple-precinct.js, temple-grounds.js and temple-surroundings.js.
Everything is built standing on y = 0 and lowered to the garden's level at the end.
"""
import math
from mathutils import Vector

from kit import B, MeshBuilder, bars, box, capture, copies, grid, lathe, prism, shift, spread, steps, sweep
from roof import HIP_PROFILE, Side, eave_level, eave_timber, place_bracket, roof_tier, storey, swallowtail_ridge, tier_y, tile_rows

GROUND_Y = -3.72
LAWN = {'half': 240, 'near': -90, 'far': 200}
PATH = {'half': 4.2, 'cross_z': 46, 'cross_width': 4, 'kerb': .3}
APRON = {'half': 37, 'front': 33, 'terrace_front': 24.5, 'terrace_back': -24, 'terrace_half': 33, 'surround': 4}
WALL = {'half': 66, 'back': -30, 'front': 72, 'height': 4.6, 'gate_half': 16, 'thick': .6}
WALL_CAP = [(-.65, 0), (0, .5), (.65, 0), (.65, .09), (0, .6), (-.65, .09)]  # section of the tiled coping and of each tile rib on it
GATE = {'z': 72, 'radius': .5, 'threshold': (17, 8), 'columns': [(5.4, 12), (14.5, 9)],
        'roofs': [(0, 7.4, 11.9, [-5.4, -3.6, -1.8, 0, 1.8, 3.6, 5.4]), (10.55, 5.15, 8.9, [-3.35, -1.55, .25, 2.05, 3.95]),
                  (-10.55, 5.15, 8.9, [3.35, 1.55, -.25, -2.05, -3.95])],
        'bracket': .5, 'eave': .25, 'ridge': 1.9, 'depth': 2.6, 'lift': 1.1, 'sag': .3}
TOWER = {'x': 46, 'z': 46, 'pad': 13, 'half': 4.5, 'plinth': 1.2, 'storey': 5.4, 'rise': 4.0, 'eave': 6.2, 'bracket': (.55, .4)}
PAGODA = {'x': 47, 'z': -6, 'pad': 21, 'tiers': 11, 'tier': 4.3, 'base': 5.6, 'top': 3.1, 'sides': 8, 'rolls': 5}
# On the lawn beside the main path, clear of its kerb and of the cross path (z 44 to 48).
LANTERN = {'x': 5.9, 'inside': [64.5, 57.5, 50.5, 41.5, 36], 'outside': [91, 104, 117]}
LANTERN_STONE = [(.55, 0), (.55, .18), (.42, .22), (.46, .36), (.3, .46), (.19, .52), (.17, 1.4), (.3, 1.48), (.42, 1.52), (.42, 1.64), (.3, 1.64)]
LANTERN_ROOF = [(.3, 2.18), (.8, 2.2), (.74, 2.28), (.42, 2.45), (.2, 2.62), (.1, 2.66), (.16, 2.76), (.1, 2.86), (.02, 2.9)]


def grounds(mats):
    lawn, paving, kerbs = MeshBuilder(), MeshBuilder(), MeshBuilder()
    box(lawn, -LAWN['half'], LAWN['half'], -.3, 0, LAWN['near'], LAWN['far'])
    a, path, half = APRON, PATH['half'], PATH['cross_width'] / 2
    reach = TOWER['x'] - TOWER['pad'] / 2
    areas = [(-path, path, a['front'], LAWN['far']), (-a['half'], a['half'], a['terrace_front'], a['front']),
             (-a['half'], a['half'], a['terrace_back'] - a['surround'], a['terrace_back']),
             (-GATE['threshold'][0], GATE['threshold'][0], GATE['z'] - GATE['threshold'][1] / 2, GATE['z'] + GATE['threshold'][1] / 2),
             (PAGODA['x'] - PAGODA['pad'] / 2, PAGODA['x'] + PAGODA['pad'] / 2, PAGODA['z'] - PAGODA['pad'] / 2, PAGODA['z'] + PAGODA['pad'] / 2)]
    for sx in (-1, 1):
        areas.append((*sorted((sx * a['terrace_half'], sx * a['half'])), a['terrace_back'], a['terrace_front']))
        areas.append((*sorted((sx * path, sx * reach)), PATH['cross_z'] - half, PATH['cross_z'] + half))
        areas.append((sx * TOWER['x'] - TOWER['pad'] / 2, sx * TOWER['x'] + TOWER['pad'] / 2, TOWER['z'] - TOWER['pad'] / 2, TOWER['z'] + TOWER['pad'] / 2))
        for z0, z1 in ((a['front'], PATH['cross_z'] - half), (PATH['cross_z'] + half, GATE['z'] - GATE['threshold'][1] / 2),
                       (GATE['z'] + GATE['threshold'][1] / 2, LAWN['far'])):
            box(kerbs, *sorted((sx * path, sx * (path + PATH['kerb']))), 0, .2, z0, z1)
    for x0, x1, z0, z1 in areas:
        box(paving, x0, x1, 0, .06, z0, z1)
    lawn.build('Lawn', mats['lawn'])
    paving.build('Paving', mats['paving'])
    kerbs.build('Kerbs', mats['stone'])


def wall_run(parts, start, end, fixed, runs_x):
    """One straight length of the precinct wall, with a stone footing and a tiled coping."""
    wall, stone, coping = parts
    thick, height = WALL['thick'] / 2, WALL['height']

    def slab(mb, low, high, half):
        if runs_x:
            box(mb, start, end, low, high, fixed - half, fixed + half)
        else:
            box(mb, fixed - half, fixed + half, low, high, start, end)

    slab(stone, 0, .55, thick + .08)
    slab(wall, .55, height, thick)
    across = Vector((0, -1, 0)) if runs_x else Vector((1, 0, 0))
    middle = (start + end) / 2
    centre = B(middle, height, fixed) if runs_x else B(fixed, height, middle)
    prism(coping, WALL_CAP[:3] + [(.65, -.06), (-.65, -.06)], centre, across, abs(end - start))
    for along in steps(min(start, end) + .2, max(start, end) - .1, .4):  # tile ribs over the coping
        prism(coping, WALL_CAP, B(along, height + .02, fixed) if runs_x else B(fixed, height + .02, along), across, .16)


def precinct_wall(mats):
    parts = (MeshBuilder(), MeshBuilder(), MeshBuilder())
    for sx in (-1, 1):
        wall_run(parts, sx * WALL['gate_half'], sx * WALL['half'], WALL['front'], True)
        wall_run(parts, WALL['back'], WALL['front'], sx * WALL['half'], False)
        pier = sx * WALL['gate_half']
        box(parts[1], pier - .55, pier + .55, 0, WALL['height'] + .7, WALL['front'] - .55, WALL['front'] + .55)
        lathe(parts[1], pier, WALL['front'], [(.5, WALL['height'] + .7), (.62, WALL['height'] + .85), (.3, WALL['height'] + 1.25), (.05, WALL['height'] + 1.5)], segments=4)
    parts[0].build('Precinct_Wall', mats['wall'])
    parts[1].build('Precinct_Wall_Stone', mats['stone'])
    parts[2].build('Precinct_Wall_Coping', mats['tile_end'])


def post(shafts, stone, x, z, height, radius):
    """A lacquered column on a drum base."""
    lathe(stone, x, z, [(radius * 1.25, 0), (radius * 1.45, .12), (radius * 1.5, .45), (radius * 1.38, .8), (radius * 1.12, .95), (radius * 1.08, 1.02)], segments=16)
    lathe(shafts, x, z, [(radius, 1.02), (radius, height * .4), (radius * .93, height * .85), (radius * .86, height)], segments=16)


def gate_roof(mats, meshes, centre, half, base):
    """One of the gateway's roofs: two tiled slopes on brackets, built at x = 0 and then moved."""
    spec = GATE
    tier = dict(topX=half, topZ=0, eaveX=half, eaveZ=spec['depth'], topY=base + spec['ridge'], eaveY=base + spec['eave'], lift=spec['lift'], sag=spec['sag'])

    def build(parts):
        for name in ('front', 'rear'):
            side = Side(tier, name)
            tile_rows(parts, side, start_inset=.12, segments=6)
            eave_timber(parts, side, half - .01, .3)
        swallowtail_ridge(parts, half - .5, tier['topY'] - .1, .5, .45, 1.2, wide=.65)
        for sx in (-1, 1):
            zs = spread(-spec['depth'], spec['depth'], 12)
            grid(parts['panels'], lambda s, t: B(sx * (half - .12), tier['eaveY'] - .25 + (tier_y(tier, sx * half, zs[round(s * 12)]) - tier['eaveY'] + .2) * t,
                                                 zs[round(s * 12)]), 12, 1, smooth=False)
            for sz in (-1, 1):  # 垂脊 down the gable edges
                edge = [B(sx * (half - .15), tier_y(tier, half, z) + .02, sz * z) for z in spread(.2, spec['depth'], 8)]
                sweep(parts['ridges'], edge, HIP_PROFILE, Vector((1, 0, 0)), caps=True, scales=[(.6, .6)] * 9)

    return shift(capture(lambda: storey(mats, meshes, 'Gateway', build)), x=centre)


def gateway(mats, meshes):
    """牌楼, three bays: a tall roof on the inner columns and a lower one over each side bay."""
    shafts, stone, timber, jade, gilt = (MeshBuilder() for _ in range(5))
    drum = [(.7 * math.cos(a), 1.55 + .7 * math.sin(a)) for a in spread(0, math.tau, 16)[:-1]]
    for sx in (-1, 1):
        for x, height in GATE['columns']:
            post(shafts, stone, sx * x, 0, height, GATE['radius'])
            for sz in (-1, 1):  # 抱鼓石: a slab and a drum bracing the column's foot on each face
                box(stone, sx * x - .3, sx * x + .3, 0, .95, *sorted((sz * .7, sz * 2.1)))
                prism(stone, drum, B(sx * x, 0, sz * 1.35), Vector((0, -1, 0)), .44)
    for centre, half, beam_top, brackets in GATE['roofs']:
        width = half - .3
        box(timber, centre - width, centre + width, beam_top - .6, beam_top, -.35, .35)  # 额枋
        box(jade, centre - width + .5, centre + width - .5, beam_top - 1.6, beam_top - .9, -.25, .25)  # painted board beneath it
        for y in (beam_top - 1.55, beam_top - .99):
            for face in (-1, 1):
                box(gilt, centre - width + .5, centre + width - .5, y, y + .05, *sorted((face * .25, face * .27)))
        for turn, mirror in ((0, 1), (math.pi, -1)):
            for along in brackets:
                place_bracket(meshes, centre + along * mirror, beam_top, 0, turn, GATE['bracket'], GATE['bracket'])
        gate_roof(mats, meshes, centre, half, beam_top)
    for name, builder, mat in (('Gateway_Columns', shafts, 'vermilion_gloss'), ('Gateway_Stone', stone, 'stone'), ('Gateway_Beams', timber, 'timber'),
                               ('Gateway_Boards', jade, 'jade'), ('Gateway_Gilt', gilt, 'gold')):
        builder.build(name, mats[mat])


def tower(mats, meshes):
    """A bell or drum tower: stone plinth, one lit storey, a pyramidal roof (攒尖) with a finial."""
    spec = TOWER
    stone, wall, beams, shafts, timber, glow, gilt = (MeshBuilder() for _ in range(7))
    half, floor = spec['half'], spec['plinth']
    top = floor + spec['storey']
    for y0, y1, out in ((0, .45, 1.3), (.45, floor - .2, .9), (floor - .2, floor, 1.1)):
        box(stone, -half - out, half + out, y0, y1, -half - out, half + out)
    box(wall, -half, half, floor, top, -half, half)
    for sign in (-1, 1):
        box(beams, -half - .2, half + .2, top - .45, top, *sorted((sign * (half - .1), sign * (half + .22))))
        box(beams, *sorted((sign * (half - .1), sign * (half + .22))), top - .45, top, -half - .2, half + .2)
        box(glow, -1.7, 1.7, floor + 1.6, floor + 4.0, *sorted((sign * half, sign * (half + .04))))
        box(glow, *sorted((sign * half, sign * (half + .04))), floor + 1.6, floor + 4.0, -1.7, 1.7)
        bars(timber, -1.7, 1.7, floor + 1.6, floor + 4.0, *sorted((sign * (half + .04), sign * (half + .12))), .34)
        bars(timber, -1.7, 1.7, floor + 1.6, floor + 4.0, *sorted((sign * (half + .04), sign * (half + .12))), .34, runs_x=False)
        for other in (-1, 1):
            lathe(shafts, sign * half, other * half, [(.3, floor), (.3, top * .7), (.27, top - .45)], segments=12)
    tier = dict(topX=.4, topZ=.4, eaveX=spec['eave'], eaveZ=spec['eave'], topY=top + .9 + spec['rise'], eaveY=top + .9, lift=1.0, sag=.6)

    def build(parts):
        roof_tier(parts, tier, (half, half))
        eave_level(parts, meshes, tier, [1.5, half], [1.5, half], top, scale=spec['bracket'])

    storey(mats, meshes, 'Tower', build)
    lathe(gilt, 0, 0, [(r, tier['topY'] - .1 + y) for r, y in ((.6, 0), (.66, .2), (.35, .45), (.5, .75), (.55, .95), (.3, 1.2), (.38, 1.45), (.16, 1.75), (.03, 2.3))], segments=12)
    for name, builder, mat in (('Tower_Plinth', stone, 'stone'), ('Tower_Wall', wall, 'wall'), ('Tower_Beams', beams, 'jade'), ('Tower_Columns', shafts, 'vermilion'),
                               ('Tower_Lattice', timber, 'timber'), ('Light_Tower_Windows', glow, 'glow'), ('Tower_Finial', gilt, 'gold')):
        builder.build(name, mats[mat])


def pagoda(mats):
    """An eleven-storey octagonal pagoda: each storey a drum, a tiled eave with ribs, lit openings."""
    spec = PAGODA
    body, eaves, ribs, glow, stone, gilt = (MeshBuilder() for _ in range(6))
    sides, step = spec['sides'], math.tau / spec['sides']
    roll = [(.11 * math.cos(a), .11 * math.sin(a)) for a in spread(0, math.pi, 4)]
    for index in range(spec['tiers']):
        radius = spec['base'] + (spec['top'] - spec['base']) * index / (spec['tiers'] - 1)
        base, wall_top = index * spec['tier'], index * spec['tier'] + spec['tier'] * .72
        lathe(stone, 0, 0, [(radius * 1.13, base - .12), (radius * 1.13, base + .08)], segments=sides, smooth=False)
        lathe(body, 0, 0, [(radius, base), (radius * .97, wall_top)], segments=sides, smooth=False)

        def eave(s):  # radius and height down the eave, s from its top to its edge
            return radius * (.98 + .6 * s), wall_top + spec['tier'] * .3 * (1 - s) - .16 * math.sin(math.pi * s) + .22 * s ** 3

        lathe(eaves, 0, 0, [eave(s) for s in spread(0, 1, 5)], segments=sides, smooth=False)
        for face in range(sides):
            corner, middle = face * step, (face + .5) * step
            # A hip rib at each corner, turning up past the edge.
            edge = [B(math.cos(corner) * r, y + .05, math.sin(corner) * r) for r, y in (eave(s) for s in spread(0, 1, 5))]
            tip_r, tip_y = eave(1)
            edge.append(B(math.cos(corner) * (tip_r + .5), tip_y + .45, math.sin(corner) * (tip_r + .5)))
            sweep(ribs, edge, [(.13 * math.cos(a), .13 * math.sin(a)) for a in spread(0, math.tau, 6)[:-1]], Vector((-math.sin(corner), -math.cos(corner), 0)),
                  smooth=True, caps=True, scales=[(1, 1)] * (len(edge) - 1) + [(.4, .4)])
            tangent = (-math.sin(middle), math.cos(middle))
            for column in range(spec['rolls']):  # tile rolls down the face
                offset = (column - (spec['rolls'] - 1) / 2) / spec['rolls'] * 2
                line = []
                for s in spread(0, 1, 4):
                    r, y = eave(s)
                    apothem, half_width = r * math.cos(step / 2), r * math.sin(step / 2)
                    line.append(B(math.cos(middle) * apothem + tangent[0] * offset * half_width * .9, y + .02,
                                  math.sin(middle) * apothem + tangent[1] * offset * half_width * .9))
                sweep(ribs, line, roll, Vector((tangent[0], -tangent[1], 0)), closed=False, smooth=True)
            if face % 2 == 0:  # a lit opening on every other face
                reach = radius * .985 * math.cos(step / 2) + .04
                centre_y = base + spec['tier'] * .36
                glow.face([glow.vert(B(math.cos(middle) * reach + tangent[0] * a, centre_y + b, math.sin(middle) * reach + tangent[1] * a))
                           for a, b in ((-.4, -.8), (.4, -.8), (.4, .6), (0, .95), (-.4, .6))])
    top = spec['tiers'] * spec['tier']
    rings = [(.9, 0), (.95, .3), (.3, .5)]
    for i in range(7):
        y = .9 + i * .62
        rings += [(.28, y), (.75 - i * .07, y + .1), (.75 - i * .07, y + .32), (.28, y + .42)]
    lathe(gilt, 0, 0, [(r, top - .2 + y) for r, y in rings + [(.2, 5.5), (.32, 5.9), (.12, 6.3), (.02, 7.4)]], segments=12)
    for name, builder, mat in (('Pagoda_Body', body, 'wall'), ('Pagoda_Eaves', eaves, 'tile_end'), ('Pagoda_Ribs', ribs, 'tile_end'),
                               ('Light_Pagoda_Windows', glow, 'glow'), ('Pagoda_Balconies', stone, 'stone'), ('Pagoda_Spire', gilt, 'gold')):
        builder.build(name, mats[mat])


def stone_lanterns(mats):
    """石灯: hexagonal, a lit fire box between a lotus base and an upswept roof. One mesh, instanced."""
    stone, glow = MeshBuilder(), MeshBuilder()
    lathe(stone, 0, 0, LANTERN_STONE, segments=6, smooth=False)
    lathe(stone, 0, 0, LANTERN_ROOF, segments=6, smooth=False)
    lathe(glow, 0, 0, [(.27, 1.64), (.27, 2.18)], segments=6, smooth=False)
    for corner in range(6):
        angle = corner * math.tau / 6
        x, z = .32 * math.cos(angle), .32 * math.sin(angle)
        box(stone, x - .045, x + .045, 1.64, 2.18, z - .045, z + .045)
    first = [stone.build('Stone_Lantern', mats['stone']), glow.build('Light_Stone_Lantern', mats['glow'])]
    spots = [(sx * LANTERN['x'], z) for z in LANTERN['inside'] + LANTERN['outside'] for sx in (-1, 1)]
    shift(first, x=spots[0][0], z=spots[0][1])
    for x, z in spots[1:]:
        copies(first, x=x - spots[0][0], z=z - spots[0][1])


def build(mats, meshes):
    """Everything outside the hall's terrace, set down at the garden's level."""
    def everything():
        grounds(mats)
        precinct_wall(mats)
        shift(capture(lambda: gateway(mats, meshes)), z=GATE['z'])
        first = shift(capture(lambda: tower(mats, meshes)), x=TOWER['x'], z=TOWER['z'])
        copies(first, x=-2 * TOWER['x'])
        shift(capture(lambda: pagoda(mats)), x=PAGODA['x'], z=PAGODA['z'])
        stone_lanterns(mats)

    shift(capture(everything), y=GROUND_Y)
