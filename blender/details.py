"""Decorative parts of the great hall: ridge panels, rails, windows, door fittings.

Coordinates are the web project's (x, y up, z toward the visitor); kit.B()
converts them to Blender's.
"""
import math
from mathutils import Vector

from kit import B, MeshBuilder, box, grid, lathe, prism, spread, steps, sweep

LATTICE = {'cell': .32, 'bar': .05, 'frame': .14}
RAIL = {'post': .14, 'height': 1.25, 'bay': 2.2}
POST_CAP = [(.12, 0), (.17, .08), (.15, .2), (.08, .3), (.02, .35)]
MOULDINGS = [(0, .52, .35), (.52, .78, .2), (-.78, -.52, .2), (-.52, 0, .35)]  # (from, to, projection); negatives count down from the top


def ridge_panels(mats, half, bottom, height):
    """Painted plaster panels (灰塑彩绘) set into the main ridge's middle band."""
    builders = [MeshBuilder(), MeshBuilder()]
    for i, x in enumerate(steps(-half + 1.4, half - 1.4, 2.2)):
        if abs(x) < 1.3:
            continue
        tall = height(x)
        box(builders[i % 2], x - .85, x + .85, bottom + tall * .4, bottom + tall * .8, -.225, .225)
    builders[0].build('Ridge_Panels_A', mats['jade'])
    builders[1].build('Ridge_Panels_B', mats['ochre'])


def rail_run(stone, start, end, fixed, runs_x):
    """望柱栏板 between two points: posts with bud caps, a panel and a hand rail in each bay."""
    def slab(a0, a1, y0, y1, half):
        if runs_x:
            box(stone, a0, a1, y0, y1, fixed - half, fixed + half)
        else:
            box(stone, fixed - half, fixed + half, y0, y1, a0, a1)

    bays = max(1, round(abs(end - start) / RAIL['bay']))
    posts = spread(start, end, bays)
    post, height = RAIL['post'], RAIL['height']
    for along in posts:
        x, z = (along, fixed) if runs_x else (fixed, along)
        box(stone, x - post, x + post, 0, height, z - post, z + post)
        lathe(stone, x, z, [(r, height + y) for r, y in POST_CAP], segments=8)
    for a0, a1 in zip(posts, posts[1:]):
        low, high = min(a0, a1) + post, max(a0, a1) - post
        slab(low, high, 0, .12, .1)  # 地栿
        slab(low, high, .12, .9, .055)  # 栏板
        slab(low + .18, high - .18, .28, .74, .075)  # its raised field
        slab(low, high, .98, 1.1, .08)  # 寻杖
        for along in (low + .35, high - .35):
            slab(along - .07, along + .07, .9, .98, .06)


def terrace_stone(stone, half, front, back, low, stair_half, stair_length):
    """须弥座 mouldings round the terrace, the stair's 垂带, and the rail on top."""
    for bottom, top, out in MOULDINGS:
        y0, y1 = (low + bottom, low + top) if bottom >= 0 and top > 0 else (bottom, top)
        box(stone, -half - out, half + out, y0, y1, back - out, front + out)
    slope = [(0, .18), (stair_length + .3, low + .18), (stair_length + .3, low), (0, low)]
    rail_z, rail_x = front - .3, half - .3
    for sx in (-1, 1):
        prism(stone, slope, B(sx * (stair_half + .3), 0, front), Vector((0, -1, 0)), .6)
        rail_run(stone, sx * (stair_half + .6), sx * rail_x, rail_z, True)
        rail_run(stone, rail_z, back + .3, sx * rail_x, False)


def door_fittings(mats, front, half, height):
    """门钉 on both leaves and 门簪 on the lintel."""
    gilt = MeshBuilder()
    for sx in (-1, 1):
        for column in range(5):
            for row in range(8):
                x, y = sx * (.5 + column * .72), 1 + row * .9
                centre = gilt.vert(B(x, y, front + .11))
                rim = [gilt.vert(B(x + .1 * math.cos(a), y + .1 * math.sin(a), front)) for a in spread(0, math.tau, 8)[:-1]]
                mid = [gilt.vert(B(x + .075 * math.cos(a), y + .075 * math.sin(a), front + .08)) for a in spread(0, math.tau, 8)[:-1]]
                for j in range(8):
                    k = (j + 1) % 8
                    gilt.face([rim[j], rim[k], mid[k], mid[j]], True)
                    gilt.face([mid[j], mid[k], centre], True)
    # 门簪: four hexagonal pegs on the lintel.
    peg = [(.2 * math.cos(a), .2 * math.sin(a)) for a in spread(0, math.tau, 6)[:-1]]
    for x in (-2.4, -.8, .8, 2.4):
        prism(gilt, peg, B(x, height + .22, front - .05), Vector((1, 0, 0)), .3)
    gilt.build('Door_Studs', mats['gold'])


def lattice(mb, x0, x1, y0, y1, z0, z1, cell=LATTICE['cell']):
    """A square-gridded window lattice (方格棂) in a frame, facing +z."""
    bar, frame = LATTICE['bar'] / 2, LATTICE['frame']
    for x in steps(x0 + cell, x1 - cell * .5, cell):
        box(mb, x - bar, x + bar, y0, y1, z0, z1)
    for y in steps(y0 + cell, y1 - cell * .5, cell):
        box(mb, x0, x1, y - bar, y + bar, z0, z1)
    for a0, a1, b0, b1 in ((x0 - frame, x1 + frame, y0 - frame, y0), (x0 - frame, x1 + frame, y1, y1 + frame),
                           (x0 - frame, x0, y0, y1), (x1, x1 + frame, y0, y1)):
        box(mb, a0, a1, b0, b1, z0, z1 + .05)


def window_aprons(mb, x0, x1, y0, y1, z):
    """裙板 under a window: a board with a raised field."""
    box(mb, x0, x1, y0, y1, z, z + .08)
    box(mb, x0 + .3, x1 - .3, y0 + .18, y1 - .18, z + .08, z + .11)


def beam_paint(mats, columns, z, y0, y1, face):
    """彩画 on the front beam: in each bay a long cartouche between gilt bands at the columns."""
    panels, bands = [MeshBuilder(), MeshBuilder()], MeshBuilder()
    for index, (left, right) in enumerate(zip(columns, columns[1:])):
        length, middle = right - left, (left + right) / 2
        box(panels[index % 2], middle - length * .24, middle + length * .24, y0 + .1, y1 - .1, face, face + .012)
        for x in (left + .55, left + .85, right - .85, right - .55):
            box(bands, x - .05, x + .05, y0 + .04, y1 - .04, face, face + .014)
    panels[0].build('Beam_Paint_A', mats['vermilion'])
    panels[1].build('Beam_Paint_B', mats['ochre'])
    bands.build('Beam_Paint_Bands', mats['gold'])


def door_rings(mats, front, height):
    """铺首: a boss and a ring on each leaf."""
    gilt = MeshBuilder()
    for sx in (-1, 1):
        x, y = sx * .55, height * .46
        lathe_like = [B(x + .12 * math.cos(a), y + .12 * math.sin(a), front + .06) for a in spread(0, math.tau, 10)[:-1]]
        gilt.face([gilt.vert(point) for point in lathe_like])
        ring = [B(x + .2 * math.cos(a), y - .22 + .2 * math.sin(a), front + .07) for a in spread(0, math.tau, 16)]
        sweep(gilt, ring, [(.028 * math.cos(a), .028 * math.sin(a)) for a in spread(0, math.tau, 6)[:-1]], B(0, 0, -1), smooth=True, steady=True)
    gilt.build('Door_Rings', mats['gold'])
