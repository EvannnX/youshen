"""Roofs and the timber under their eaves: tiles, rafters, ridges, bracket rows.

A tier is a band of slopes between a top rectangle and a wider eave rectangle,
centred on the origin. Build a structure that stands elsewhere at the origin
and move its objects afterwards (kit.capture, kit.shift).
"""
import math
import bpy
from mathutils import Vector

from kit import B, BRACKET, MeshBuilder, TILE, box, frames, grid, spread, steps, sweep

ALL_SIDES = ('front', 'rear', 'right', 'left')
CORNERS = [(sx, sz) for sx in (-1, 1) for sz in (-1, 1)]
RAFTER = {'radius': .085, 'spacing': .34, 'drop': .30}
FLYING = {'half': .07, 'drop': .13}
BOARD_DROP = {'inner': .215, 'outer': .06}
PURLIN_RADIUS = .2
FAN_CONVERGE = .8
CURL = {'radius': 1.25, 'degrees': 80}
RIDGE_PROFILE = [(-.3, 0), (.3, 0), (.3, .35), (.2, .35), (.2, .85), (.27, .85), (.27, 1), (-.27, 1), (-.27, .85), (-.2, .85), (-.2, .35), (-.3, .35)]
HIP_PROFILE = [(-.18, -.05), (.18, -.05), (.18, .38), (.10, .38), (.07, .45), (0, .48), (-.07, .45), (-.10, .38), (-.18, .38)]
PART_MATERIALS = {'rolls': 'tile', 'troughs': 'tile_dark', 'ends': 'tile_end', 'boards': 'vermilion', 'rafters': 'jade', 'flying': 'jade',
                  'fascia': 'timber', 'ridges': 'ridge', 'timber': 'timber', 'panels': 'timber'}


def place_bracket(meshes, x, y, z, turn, wide, tall):
    """One 斗拱 set as instances of the shared block and arm meshes."""
    for label, mesh in zip(('Blocks', 'Arms'), meshes):
        obj = bpy.data.objects.new(f'Bracket_{label}', mesh)
        obj.location, obj.rotation_euler.z, obj.scale = B(x, y, z), turn, (wide, wide, tall)
        bpy.context.scene.collection.objects.link(obj)


def swallowtail_ridge(parts, half, bottom, height, rise, tail, wide=1.0):
    """正脊: taller toward its ends, which run on past the gables as forked swallowtails.

    Returns the ridge's height as a function of x.
    """
    def tall(x):
        return height + rise * (abs(x) / half) ** 3

    xs = spread(-half, half, 48 if half > 10 else 16)
    sweep(parts['ridges'], [B(x, bottom, 0) for x in xs], RIDGE_PROFILE, Vector((0, 1, 0)), caps=True, scales=[(wide, tall(x)) for x in xs])
    end_height, end_slope = tall(half), rise * 3 / half
    for sx in (-1, 1):
        for fork in (-1, 1):
            points, scales = [], []
            for k in spread(0, 1, 10):
                top = bottom + end_height + end_slope * tail * k + .55 * tail * k * k
                blade = end_height * (1 - .93 * k)
                points.append(B(sx * (half + tail * k), top - blade, fork * .2 * wide * k))
                scales.append((wide * (1 - .66 * k), blade))
            sweep(parts['ridges'], points, RIDGE_PROFILE, Vector((0, 1, 0)), caps=True, scales=scales)
    return tall


def tier_y(tier, x, z):
    """Height of a tier's tile bed above a plan position, on whichever slope covers it."""
    ax, az = abs(x), abs(z)
    run_x, run_z = tier['eaveX'] - tier['topX'], tier['eaveZ'] - tier['topZ']
    v_front = (az - tier['topZ']) / run_z
    v_side = (ax - tier['topX']) / run_x if run_x else -math.inf
    if v_side > v_front:
        v, u = v_side, az / (tier['topZ'] + run_z * v_side)
    else:
        v, u = v_front, ax / (tier['topX'] + run_x * v_front)
    u = min(u, 1.15)
    return tier['topY'] + (tier['eaveY'] - tier['topY']) * v - tier['sag'] * math.sin(math.pi * max(0, min(1, v))) + tier['lift'] * u ** 3 * v * v


class Side:
    """One slope of a tier: positions are (along the eave, out from the centre)."""
    PLANS = {'front': lambda a, o: (a, o), 'rear': lambda a, o: (a, -o), 'right': lambda a, o: (o, a), 'left': lambda a, o: (-o, a)}
    OUTWARD = {'front': Vector((0, -1, 0)), 'rear': Vector((0, 1, 0)), 'right': Vector((1, 0, 0)), 'left': Vector((-1, 0, 0))}
    TURN = {'front': 0, 'rear': math.pi, 'right': math.pi / 2, 'left': -math.pi / 2}

    def __init__(self, tier, name):
        self.tier, self.name, self.plan, self.outward = tier, name, self.PLANS[name], self.OUTWARD[name]
        runs_x = name in ('front', 'rear')
        self.along_hint = Vector((1, 0, 0)) if runs_x else Vector((0, -1, 0))
        a, o = ('X', 'Z') if runs_x else ('Z', 'X')
        self.top_along, self.eave_along, self.top_out, self.eave_out = tier['top' + a], tier['eave' + a], tier['top' + o], tier['eave' + o]

    def limit(self, out):
        """Half-length of the slope at a distance out: where its hips are."""
        return self.top_along + (out - self.top_out) * (self.eave_along - self.top_along) / (self.eave_out - self.top_out)

    def hip_out(self, along):
        return self.top_out + max(0, abs(along) - self.top_along) * (self.eave_out - self.top_out) / max(1e-6, self.eave_along - self.top_along)

    def at(self, along, out, drop=0):
        x, z = self.plan(along, out)
        return B(x, tier_y(self.tier, x, z) - drop, z)


def mirrored(values):
    return [sign * value for value in values for sign in (-1, 1)]


def bracket_positions(columns):
    """Every column, plus one set midway in each bay."""
    line = sorted(mirrored(columns))
    return line + [(a + b) / 2 for a, b in zip(line, line[1:])]


def tile_rows(parts, side, gap=0, has_ends=True, start_inset=.1, segments=10):
    r, bed = TILE['roll'], TILE['bed']
    roll = [(r * math.cos(a), bed + r * math.sin(a)) for a in spread(0, math.pi, 5)]
    trough = [(.12, bed), (.16, .02), (.20, .008), (.24, .02), (.28, bed)]
    drip = trough + [(.265, -.07), (.2, -.19), (.135, -.07)]
    for along in mirrored(steps(TILE['pitch'] / 2, side.eave_along - .3, TILE['pitch'])):
        hip = side.hip_out(along)
        start = max(side.top_out + start_inset, hip + .3 if hip > side.top_out else 0)
        if abs(along) < gap or side.eave_out - start < .6:
            continue
        points = [side.at(along, out) for out in spread(start, side.eave_out, segments)]
        parts['row'] += 2
        sweep(parts['rolls'], points, roll, side.along_hint, closed=False, smooth=True, tone=parts['row'])
        sweep(parts['troughs'], points, trough, side.along_hint, closed=False, smooth=True, tone=parts['row'] + 1)
        if not has_ends:
            continue
        tangent, across, up = frames(points, side.along_hint)[-1]
        end, ends = points[-1], parts['ends']
        # 瓦当: a disc closing the roll's end. 滴水: a pointed lip under the trough's end.
        centre = ends.vert(end + up * (bed + .01) + tangent * .05)
        rim = [ends.vert(end + across * .13 * math.cos(a) + up * (bed + .01 + .13 * math.sin(a)) + tangent * .02)
               for a in spread(0, math.tau, 10)[:-1]]
        for j in range(10):
            ends.face([centre, rim[j], rim[(j + 1) % 10]])
        ends.face([ends.vert(end + across * a + up * b + tangent * .03) for a, b in drip])


def eave_boards(parts, side, gap, board_edge):
    """望板: inner boarding on the common rafters, a raised strip over the flying rafters."""
    spans = [(-1, 1)] if not gap else [(-1, -gap), (gap, 1)]
    for low, high in spans:
        def along_at(s, out):
            ends = [value * side.limit(out) if abs(value) == 1 else value for value in (low, high)]
            return ends[0] + (ends[1] - ends[0]) * s
        columns = 40 if not gap else 14
        for out0, out1, drop, rows in ((side.top_out, board_edge, BOARD_DROP['inner'], 6), (board_edge, side.eave_out - .05, BOARD_DROP['outer'], 2)):
            grid(parts['boards'], lambda s, t: side.at(along_at(s, out0 + (out1 - out0) * t), out0 + (out1 - out0) * t, drop), columns, rows)
        grid(parts['boards'], lambda s, t: side.at(along_at(s, board_edge), board_edge,
                                                   BOARD_DROP['inner'] + (BOARD_DROP['outer'] - BOARD_DROP['inner']) * t), columns, 1)
        # 大连檐 along the eave edge, under the tile ends.
        edge = [side.at(along_at(s, side.eave_out) * .998, side.eave_out - .1) for s in spread(0, 1, 60 if not gap else 20)]
        sweep(parts['fascia'], edge, [(-.07, -.22), (.07, -.22), (.07, -.02), (-.07, -.02)], side.outward, caps=True)


def rafter_lines(side, fan_from, line_out, board_edge):
    """Plan lines of the rafters on one half of a side, as ((along, out), (along, out)).

    Up to the corner column they run straight down the slope; beyond it they fan
    (翼角), their inner ends gathered along the hip beam.
    """
    lines = []
    for along in steps(RAFTER['spacing'] / 2, fan_from, RAFTER['spacing']):
        hip = side.hip_out(along)
        lines.append(((along, max(side.top_out + .1, hip + .45 if hip > side.top_out else 0)), (along, board_edge)))
    beam_slope = (side.eave_out - line_out) / (side.eave_along - fan_from)
    beam_reach = fan_from + (board_edge - line_out) / beam_slope
    fanned = int((beam_reach - .3 - fan_from) / RAFTER['spacing'])
    for i in range(1, fanned + 1):
        inner = fan_from + (beam_reach - fan_from) * FAN_CONVERGE * i / (fanned + 1)
        lines.append(((inner, line_out + (inner - fan_from) * beam_slope + .28), (fan_from + i * RAFTER['spacing'], board_edge)))
    return lines


def eave_timber(parts, side, fan_from, line_out, gap=0):
    """Boards, 檐椽, 飞椽 and fascia under one side's eave."""
    circle = [(RAFTER['radius'] * math.cos(a), RAFTER['radius'] * math.sin(a)) for a in spread(0, math.tau, 6)[:-1]]
    h = FLYING['half']
    square = [(-h, -h), (h, -h), (h, h), (-h, h)]
    board_edge, fly_start, fly_end = side.eave_out - 1.0, side.eave_out - 2.1, side.eave_out - .18
    eave_boards(parts, side, gap, board_edge)
    for (along0, out0), (along1, out1) in rafter_lines(side, fan_from, line_out, board_edge):
        if along1 < gap:
            continue
        for sign in (-1, 1):
            def on_line(out, drop):
                return side.at(sign * (along0 + (along1 - along0) * (out - out0) / (out1 - out0)), out, drop)
            if out1 - out0 > .5:
                sweep(parts['rafters'], [on_line(out, RAFTER['drop']) for out in spread(out0, out1, 3)], circle, side.along_hint, smooth=True, caps=True)
            start = max(fly_start, out0)
            if fly_end - start > .9:  # shorter stubs beside the hip beam are left out
                sweep(parts['flying'], [on_line(out, FLYING['drop'] - .05 * ((out - fly_start) / 2) ** 2) for out in spread(start, fly_end, 2)],
                      square, side.along_hint, caps=True)


def hip_ridges(parts, tier, corners=CORNERS):
    """戗脊 down each hip, sweeping up past the eave corner into a thinning blade (翘角)."""
    for sx, sz in corners:
        points, scales = [], []
        for t in spread(0, 1, 14):
            x, z = tier['topX'] + (tier['eaveX'] - tier['topX']) * t, tier['topZ'] + (tier['eaveZ'] - tier['topZ']) * t
            points.append(B(sx * x, tier_y(tier, x, z) + .02, sz * z))
            scales.append((1, 1))
        corner_y = tier_y(tier, tier['eaveX'], tier['eaveZ'])
        for k in spread(0, 1, 12)[1:]:
            angle = math.radians(CURL['degrees']) * k
            reach = CURL['radius'] * math.sin(angle) / math.sqrt(2)
            points.append(B(sx * (tier['eaveX'] + reach), corner_y + .02 + CURL['radius'] * (1 - math.cos(angle)), sz * (tier['eaveZ'] + reach)))
            scales.append((1 - .62 * k, 1 - .7 * k))
        sweep(parts['ridges'], points, HIP_PROFILE, Vector((sx, sz, 0)).normalized(), caps=True, scales=scales)


def roof_tier(parts, tier, fan, sides=ALL_SIDES, rear_gap=0):
    """Tiles, eave timber and hip ridges for a ring of slopes. `fan` = (corner column x, z)."""
    for name in sides:
        side = Side(tier, name)
        gap = rear_gap if name == 'rear' else 0
        fan_from, line_out = fan if name in ('front', 'rear') else fan[::-1]
        tile_rows(parts, side, gap)
        eave_timber(parts, side, fan_from, line_out, gap)
    hip_ridges(parts, tier)


def ring_ridge(parts, tier):
    """围脊: where a ring of slopes meets the wall of the storey above."""
    x, z, y = tier['topX'], tier['topZ'], tier['topY']
    for sign in (-1, 1):
        box(parts['ridges'], -x - .2, x + .2, y - .05, y + .55, *sorted((sign * (z - .35), sign * (z + .12))))
        box(parts['ridges'], *sorted((sign * (x - .35), sign * (x + .12))), y - .05, y + .55, -z - .2, z + .2)


def eave_level(parts, meshes, tier, columns_x, columns_z, base, scale=(1, 1), row_sides=ALL_SIDES):
    """斗拱 rows on the column lines, a diagonal set and hip beam at each corner, purlins and boards."""
    wide, tall = scale
    corner_x, corner_z = columns_x[-1], columns_z[-1]
    reach = BRACKET['reach'] * wide
    purlin_y = base + BRACKET['top'] * tall + PURLIN_RADIUS - .02
    circle = [(PURLIN_RADIUS * math.cos(a), PURLIN_RADIUS * math.sin(a)) for a in spread(0, math.tau, 10)[:-1]]

    def place(x, z, turn, stretch):
        place_bracket(meshes, x, base, z, turn, wide * stretch, tall)

    for name in row_sides:
        side = Side(tier, name)
        columns, corner, line_out = (columns_x, corner_x, corner_z) if name in ('front', 'rear') else (columns_z, corner_z, corner_x)
        for along in bracket_positions(columns):
            if abs(along) < corner - .01:
                place(*side.plan(along, line_out), Side.TURN[name], 1)
        ends = corner + reach + .6
        sweep(parts['timber'], [B(x, purlin_y, z) for x, z in (side.plan(-ends, line_out + reach), side.plan(ends, line_out + reach))],
              circle, side.outward, smooth=True, caps=True)  # 挑檐檩
        # 枕头木: a wedge on the purlin that lifts the rafters toward the corners.
        seat, rings = purlin_y + PURLIN_RADIUS - .03, []
        for along in spread(-corner - reach, corner + reach, 80):
            x, z = side.plan(along, line_out + reach)
            top = max(seat, tier_y(tier, x, z) - RAFTER['drop'] - RAFTER['radius'])
            rings.append([parts['timber'].vert(B(x, y, z) + side.outward * offset) for offset, y in ((-.09, seat), (-.09, top), (.09, top), (.09, seat))])
        for ring, following in zip(rings, rings[1:]):
            for j in range(3):
                parts['timber'].face([ring[j], ring[j + 1], following[j + 1], following[j]])
        # 拱眼壁: boards closing the band behind the sets, up to the roof boarding.
        def panel(s, t):
            x, z = side.plan(-corner + 2 * corner * s, line_out - .14)
            return B(x, base + (tier_y(tier, x, z) - BOARD_DROP['inner'] - base) * t, z)
        grid(parts['panels'], panel, 60, 1, smooth=False)
    square = [(-.17, -.21), (.17, -.21), (.17, .21), (-.17, .21)]
    for sx, sz in CORNERS:
        if ('front' if sz > 0 else 'rear') not in row_sides and ('right' if sx > 0 else 'left') not in row_sides:
            continue
        place(sx * corner_x, sz * corner_z, math.atan2(sx, sz), 1.38)  # 角科, reaching out along the hip

        def on_hip(t, drop):
            x, z = corner_x + (tier['eaveX'] - corner_x) * t, corner_z + (tier['eaveZ'] - corner_z) * t
            return B(sx * x, tier_y(tier, x, z) - drop, sz * z)

        diagonal = Vector((sx, sz, 0)).normalized()
        # 老角梁 under the boards; 仔角梁 lying on it and reaching past the corner.
        sweep(parts['timber'], [on_hip(t, .5) for t in spread(0, .86, 6)], square, diagonal, caps=True, scales=[(1, 1)] * 5 + [(.9, .8), (.8, .6)])
        sweep(parts['timber'], [on_hip(t, .26 - .3 * max(0, t - .7) ** 2 / .16) for t in spread(.6, 1.1, 6)], square, diagonal, caps=True,
              scales=[(.8 - .07 * i, .6 - .05 * i) for i in range(7)])


def storey(mats, meshes, label, build):
    """Collect one storey's roof and eave parts, then turn each into an object."""
    parts = {name: MeshBuilder() for name in PART_MATERIALS}
    parts['row'] = 0
    build(parts)
    for name, mat in PART_MATERIALS.items():
        if parts[name].verts:
            parts[name].build(f'{label}_{name.capitalize()}', mats[mat])
