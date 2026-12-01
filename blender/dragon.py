"""A Chinese dragon built along a path: for the carved stone columns and the main ridge.

All positions here are Blender vectors. A dragon is described by its spine: at
each point a tangent T (toward the head), a crest C (the dorsal direction) and
a flank F. Sizes are in units of the body radius unless a name says metres.
"""
import math
from mathutils import Vector

from kit import B, MeshBuilder, lathe, spread, sweep

COLUMN = {'shaft': .42, 'body': .17, 'sink': .4, 'turns': 2.25, 'from': 1.5, 'to': 6.9, 'top': 8.95, 'clouds': 9}
NECK = {'turn': 1.0, 'swing': .8, 'rise': .45, 'reach': 1.2}  # radians short of the front; metres
OCTAGON_BASE = [(.78, 0), (.78, .2), (.62, .3), (.62, .62), (.72, .72), (.72, .84), (.5, .92)]
RIDGE = {'body': .22, 'tail': 8.4, 'head': 2.0, 'clearance': .36, 'wave': .42, 'rear': 1.25}
BODY_SIDES = 12
OVAL = 1.12  # the body is a little taller than it is wide
SHINGLE = .08  # every other ring of the body stands this much proud, like rows of overlapping scales
HEAD_SCALE = 1.1  # head unit relative to the body radius
HEAD_BOXINESS = 2.6  # superellipse exponent of the skull's section: 2 is round, higher is squarer
# Upper head, tail-side first: (distance forward, lift, width, height).
SKULL = [(-.3, 0, .9, .95), (.5, .08, 1.25, 1.15), (1.3, .25, 1.5, 1.3), (2.0, .38, 1.45, 1.25), (2.6, .22, 1.15, .95),
         (3.4, .1, .92, .72), (4.3, .05, .88, .64), (5.0, .1, 1.05, .7), (5.5, .12, .95, .6), (5.9, .02, .6, .36)]
JAW = [(0, 1.05, .42), (1.2, 1.0, .42), (2.6, .82, .34), (3.5, .7, .3), (3.9, .4, .2)]  # (distance along the jaw, width, height)
JAW_HINGE = (1.5, -.55)
JAW_OPEN = math.radians(22)
LEGS_AT = (.3, .66)  # fractions of the spine


def circle(radius, sides):
    return [(radius * math.cos(a), radius * math.sin(a)) for a in spread(0, math.tau, sides)[:-1]]


def squircle(radius, sides, exponent):
    """A section between a circle and a rounded box."""
    def bend(value):
        return math.copysign(abs(value) ** (2 / exponent), value)
    return [(radius * bend(math.cos(a)), radius * bend(math.sin(a))) for a in spread(0, math.tau, sides)[:-1]]


def girth(t):
    """Body thickness along the spine: a thin tail, a full middle, a narrower neck."""
    tail = .2 + .8 * min(1, t / .3) ** .8
    neck = 1 - .18 * max(0, (t - .82) / .18)
    return tail * neck * (1 + .06 * math.sin(t * 20))


def spine(points, crests):
    frames = []
    last = len(points) - 1
    for i, point in enumerate(points):
        tangent = (points[min(i + 1, last)] - points[max(i - 1, 0)]).normalized()
        crest = (crests[i] - tangent * crests[i].dot(tangent)).normalized()
        frames.append((point, tangent, crest, tangent.cross(crest)))
    return frames


def tube(mb, points, radii, ref, sides=6):
    """A round, tapering limb through `points`; `ref` must not lie along it."""
    sweep(mb, points, circle(1, sides), ref, smooth=True, caps=True, scales=[(r, r) for r in radii], steady=True)


def flame(mb, root, tip, bulge, wide, across):
    """A flat, pointed lock of mane: root to tip, bowed by `bulge`, `wide` metres across."""
    middle = (root + tip) / 2 + bulge
    sweep(mb, [root, middle, tip], [(-wide, 0), (0, wide * .28), (wide, 0), (0, -wide * .28)], across, caps=True,
          scales=[(1, 1), (.7, .7), (.04, .04)], steady=True)


def ball(mb, centre, radius, rings=5, sides=8):
    index = [[mb.vert(centre + radius * Vector((math.sin(p) * math.cos(a), math.sin(p) * math.sin(a), math.cos(p))))
              for a in spread(0, math.tau, sides)[:-1]] for p in spread(.02, math.pi - .02, rings)]
    for ring, following in zip(index, index[1:]):
        for j in range(sides):
            k = (j + 1) % sides
            mb.face([ring[j], ring[k], following[k], following[j]], True)
    mb.face(index[0][::-1])
    mb.face(index[-1])


def build_body(body, trim, frames, radius):
    count = len(frames)
    points = [frame[0] for frame in frames]

    def ring(i):
        size = girth(i / (count - 1)) * (1 + SHINGLE * (i % 2))
        return size, size * OVAL

    sweep(body, points, circle(radius, BODY_SIDES), [-frame[3] for frame in frames], smooth=True, caps=True,
          scales=[ring(i) for i in range(count)], steady=True)
    # 背鳍: a row of plates along the back, each raked toward the tail.
    for i in range(4, count - 2, 2):
        point, tangent, crest, flank = frames[i]
        size = radius * girth(i / (count - 1))
        length = (points[i + 1] - points[i - 1]).length * .9
        base = point + crest * size * OVAL * .92
        corners = (base - tangent * length * .5, base + tangent * length * .5, base + crest * size * .8 - tangent * length * .4)
        near = [trim.vert(corner + flank * .018) for corner in corners]
        far = [trim.vert(corner - flank * .018) for corner in corners]
        trim.face(near)
        trim.face(far[::-1])
        for j in range(3):
            k = (j + 1) % 3
            trim.face([near[j], far[j], far[k], near[k]])
    # Tail tuft.
    point, tangent, crest, flank = frames[0]
    for spread_out, lift in ((0, 0), (.7, .3), (-.7, .3), (0, .8)):
        tip = point + (-tangent * 3.4 + flank * spread_out * 1.6 + crest * lift * 1.4) * radius
        flame(trim, point, tip, crest * radius * .5, radius * .32, flank)


def build_head(head, trim, eyes, frame, radius):
    """Skull and jaw go into `head` (smoothed afterwards); horns, hair and teeth into `trim`."""
    point, tangent, crest, flank = frame
    unit = radius * HEAD_SCALE

    def at(forward, up, side=0):
        return point + (tangent * forward + crest * up + flank * side) * unit

    def on_jaw(along, up=0, side=0):
        return at(JAW_HINGE[0] + along * math.cos(JAW_OPEN), JAW_HINGE[1] - along * math.sin(JAW_OPEN) + up, side)

    section = squircle(unit, 12, HEAD_BOXINESS)
    sweep(head, [at(forward, lift) for forward, lift, _, _ in SKULL], section, -flank, smooth=True, caps=True,
          scales=[(wide, high) for _, _, wide, high in SKULL], steady=True)
    sweep(head, [on_jaw(along) for along, _, _ in JAW], squircle(unit, 10, HEAD_BOXINESS), -flank, smooth=True, caps=True,
          scales=[(wide, high) for _, wide, high in JAW], steady=True)
    ball(head, at(1.9, 1.0), unit * .5)  # the mound of the forehead
    ball(head, at(5.45, .52), unit * .34)  # 如意 nose
    chin = on_jaw(JAW[-1][0])
    tube(trim, [chin, chin + (-crest * 1.1 - tangent * .5) * unit, chin + (-crest * 1.9 - tangent * 1.4) * unit],
         [unit * .22, unit * .15, unit * .02], flank, sides=5)  # beard
    tube(trim, [at(2.4, -.75), at(4.0, -1.05), at(5.1, -.9), at(5.6, -.45)], [unit * r for r in (.24, .22, .15, .04)], flank, sides=5)  # tongue
    for sign in (-1, 1):
        ball(eyes, at(2.25, .74, sign * 1.02), unit * .3)
        ball(head, at(5.3, .4, sign * .5), unit * .27)  # nostril
        tube(head, [at(1.4, .95, sign * .85), at(2.3, 1.32, sign * 1.04), at(3.1, .95, sign * .8)], [unit * .22, unit * .3, unit * .15], flank, sides=6)  # brow ridge
        flame(trim, at(2.7, 1.25, sign * .95), at(.3, 2.0, sign * 1.6), crest * unit * .3, unit * .3, flank)  # eyebrow
        flame(trim, at(1.0, .8, sign * 1.25), at(-.9, 1.3, sign * 2.5), crest * unit * .25, unit * .42, tangent)  # ear
        # 鹿角: a main beam swept back, with two tines.
        beam = [at(1.2, 1.1, sign * .6), at(-.4, 2.6, sign * 1.1), at(-2.4, 3.3, sign * 1.5), at(-4.2, 4.6, sign * 1.7)]
        tube(trim, beam, [unit * .3, unit * .24, unit * .16, unit * .04], flank)
        tube(trim, [beam[1], at(-.2, 3.7, sign * 1.5), at(.3, 4.7, sign * 1.7)], [unit * .18, unit * .11, unit * .03], flank, sides=5)
        tube(trim, [beam[2], at(-2.9, 4.2, sign * 2.0), at(-3.0, 5.0, sign * 2.3)], [unit * .13, unit * .08, unit * .02], flank, sides=5)
        # 须: long barbels curling out and back from the snout.
        barbel = [at(5.2, .1, sign * .75), at(5.9, -.3, sign * 1.5), at(5.6, -1.2, sign * 2.4), at(4.4, -1.6, sign * 3.0),
                  at(3.0, -1.0, sign * 3.3), at(2.0, -.2, sign * 3.2)]
        tube(trim, barbel, [unit * r for r in (.13, .12, .1, .08, .05, .015)], crest, sides=5)
        # Teeth: a fang at the front of each row, smaller ones behind.
        for forward in spread(3.0, 5.2, 6):
            long = .62 if forward > 4.7 else .3
            root = at(forward, -.38, sign * .58)
            tube(trim, [root, root - crest * unit * long], [unit * .1, unit * .01], tangent, sides=4)
        for along in spread(1.5, 3.4, 5):
            long = .5 if along > 3.2 else .24
            root = on_jaw(along, .22, sign * .5)
            tube(trim, [root, root + crest * unit * long], [unit * .09, unit * .01], tangent, sides=4)
        # 鬃: locks sweeping back from the cheeks and the back of the skull.
        for lock in range(5):
            around = math.radians(35 + lock * 28)
            outward = crest * math.cos(around) + flank * sign * math.sin(around)
            root = at(.5, 0) + outward * unit * 1.15
            tip = root + (-tangent * (2.8 + .5 * lock) + outward * 1.5) * unit
            flame(trim, root, tip, outward * unit * .6, unit * .34, tangent.cross(outward))


def build_legs(body, trim, frames, radius, ground, stance):
    """Four legs with clawed feet set down `ground(point)` metres below the spine."""
    count = len(frames)
    for fraction in LEGS_AT:
        index = int(fraction * (count - 1))
        point, tangent, crest, flank = frames[index]
        size, drop = radius * girth(fraction), ground(point)
        for sign in (-1, 1):
            shoulder = point + flank * sign * size * .6 - crest * size * .2
            elbow = shoulder + flank * sign * radius * 1.5 * stance + crest * radius * .5 - tangent * radius * .7
            wrist = point + flank * sign * (size * .6 + radius * 1.9 * stance) - crest * (drop - radius * .35) + tangent * radius * .9
            paw = wrist + tangent * radius * .5 - crest * radius * .2
            tube(body, [shoulder, elbow, wrist, paw], [radius * r for r in (.55, .45, .33, .3)], tangent)
            flame(trim, elbow, elbow + (-tangent * 1.6 + crest * .7) * radius, crest * radius * .2, radius * .25, flank)  # elbow tuft
            for swing in (-40, 0, 40, 180):
                reach = tangent * math.cos(math.radians(swing)) + flank * sign * math.sin(math.radians(swing))
                tube(trim, [paw, paw + reach * radius * .9 + crest * radius * .25, paw + reach * radius * 1.5 - crest * radius * .15],
                     [radius * .16, radius * .12, radius * .02], crest, sides=5)


def dragon(parts, points, crests, radius, ground, stance=1.0):
    """Build one dragon along `points` (tail first) into parts['body'|'head'|'trim'|'eyes']."""
    frames = spine(points, crests)
    build_body(parts['body'], parts['trim'], frames, radius)
    build_head(parts['head'], parts['trim'], parts['eyes'], frames[-1], radius * girth(1))
    build_legs(parts['body'], parts['trim'], frames, radius, ground, stance)


def finish(parts, prefix, mats, names):
    """Turn the builders into objects; the head gets a subdivision level so it reads as carved."""
    for part, builder in parts.items():
        obj = builder.build(f'{prefix}_{part.capitalize()}', mats[names[part]])
        if part == 'head':
            smoothing = obj.modifiers.new('Smooth', 'SUBSURF')
            smoothing.levels = smoothing.render_levels = 1


def curl(mb, x, z, angle, height, size, shaft, hand=1):
    """One spiral of cloud in relief on a column's surface."""
    points, hints, radii = [], [], []
    for k in spread(0, 1, 14):
        reach, turn = size * (.12 + .88 * k), hand * k * 3.2 * math.pi
        around = angle + reach * math.cos(turn) / shaft
        points.append(B(x + (shaft + .015) * math.cos(around), height + reach * math.sin(turn) * .8, z + (shaft + .015) * math.sin(around)))
        hints.append(Vector((math.cos(around), -math.sin(around), 0)))
        radii.append(.06 * (1.1 - .7 * k))
    sweep(mb, points, circle(1, 5), hints, smooth=True, caps=True, scales=[(r, r) for r in radii], steady=True)


def cloud(mb, x, z, angle, height, size, shaft):
    """如意云: three curls gathered into a head, trailing a tapering tail."""
    step = size / shaft
    curl(mb, x, z, angle, height, size, shaft)
    curl(mb, x, z, angle + step * 1.25, height - size * .25, size * .68, shaft, hand=-1)
    curl(mb, x, z, angle - step * 1.1, height - size * .35, size * .55, shaft)
    points, hints = [], []
    for k in spread(0, 1, 8):
        around = angle + step * (.4 + 3.4 * k)
        points.append(B(x + (shaft + .01) * math.cos(around), height - size * (.95 + .5 * k + .18 * math.sin(k * 6)), z + (shaft + .01) * math.sin(around)))
        hints.append(Vector((math.cos(around), -math.sin(around), 0)))
    sweep(mb, points, circle(1, 5), hints, smooth=True, caps=True, scales=[(.075 * (1 - .9 * k),) * 2 for k in spread(0, 1, 8)], steady=True)


def column(mats, x, z, mirror=1):
    """蟠龙石柱: an octagonal base, a stone shaft, a dragon coiling up it among clouds."""
    stone, clouds = MeshBuilder(), MeshBuilder()
    parts = {name: MeshBuilder() for name in ('body', 'head', 'trim', 'eyes')}
    spec = COLUMN
    shaft, body = spec['shaft'], spec['body']
    lathe(stone, x, z, OCTAGON_BASE, segments=8)
    lathe(stone, x, z, [(shaft, .92), (shaft, 8.0), (shaft - .04, 8.7), (shaft - .1, spec['top'])], segments=16)
    points, crests = [], []
    coil = shaft + body * spec['sink']  # the body is sunk into the shaft, as carved relief
    for t in spread(0, 1, 96):  # the coil, ending on the side of the shaft with the neck heading for the front
        angle = math.pi / 2 - mirror * (math.tau * spec['turns'] * (1 - t) + NECK['turn'])
        points.append(B(x + coil * math.cos(angle), spec['from'] + (spec['to'] - spec['from']) * t ** .9, z + coil * math.sin(angle)))
        crests.append(Vector((math.cos(angle), -math.sin(angle), 0)))
    # The neck leaves the shaft and swings out over the visitor, the head level and facing forward.
    start, radial = points[-1], crests[-1]
    heading = Vector((-mirror * radial.y, mirror * radial.x, 0))
    control = start + heading * NECK['swing'] + Vector((0, 0, NECK['rise']))
    end = B(x, spec['to'] + NECK['rise'] * .6, z + shaft + NECK['reach'])
    for k in spread(0, 1, 16)[1:]:
        points.append(start * (1 - k) ** 2 + control * 2 * k * (1 - k) + end * k * k)
        crests.append(radial.lerp(Vector((0, 0, 1)), k).normalized())
    dragon(parts, points, crests, body, ground=lambda point: body * (spec['sink'] + .05), stance=1.0)
    for i in range(spec['clouds']):
        cloud(clouds, x, z, i * 2.4 + 1, 1.5 + (i * .618 % 1) * 6.2, .19 + .05 * (i % 3), shaft)
    stone.build('Dragon_Column_Shaft', mats['bluestone'])
    clouds.build('Dragon_Column_Clouds', mats['bluestone'])
    finish(parts, 'Dragon_Column', mats, {'body': 'dragon_stone', 'head': 'dragon_stone', 'trim': 'bluestone', 'eyes': 'bluestone'})


def ridge_pair(mats, ridge_top):
    """Two dragons on the main ridge, rearing toward the finial at its centre."""
    parts = {name: MeshBuilder() for name in ('body', 'head', 'trim', 'eyes')}
    spec = RIDGE
    for sx in (-1, 1):
        points = []
        for t in spread(0, 1, 90):
            x = spec['tail'] + (spec['head'] - spec['tail']) * t
            wave = spec['wave'] * (.5 + .5 * math.sin(t * math.tau * 2.1 - .6)) * (1 - .3 * t) + spec['rear'] * max(0, (t - .72) / .28) ** 2
            points.append(B(sx * x, ridge_top(x) + spec['clearance'] + wave, 0))
        up = [Vector((0, 0, 1))] * len(points)
        dragon(parts, points, up, spec['body'], ground=lambda point: point.z - ridge_top(abs(point.x)), stance=.45)
    finish(parts, 'Ridge_Dragon', mats, {'body': 'dragon_jade', 'head': 'dragon_jade', 'trim': 'gold', 'eyes': 'gold'})
