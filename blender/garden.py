"""The garden: banyans, cloud-pruned pines, clipped shrubs, rockeries and a pair of bronze censers.

Plants are built once per variety, standing at the origin, and placed as
linked copies. Positions follow temple-surroundings.js and temple-grounds.js.
"""
import math
import bmesh
from mathutils import Vector, noise

from kit import B, MeshBuilder, capture, copies, lathe, shift, spread, sweep

# Banyans: (x, z, size). None may stand on the hall's terrace or on a path.
BANYANS = [(-57, 20, 1), (-58, 36, 1.2), (-56, 58, .9), (57, 24, 1.1), (58, 60, 1), (-44, 2, 1.5), (-52, -14, 1.3), (-44, -30, 1.2),
           (42, -30, 1.2), (60, 8, 1.2), (-74, -8, 1.3), (76, -18, 1.2), (-84, 30, 1.5), (-88, 62, 1.3), (86, 40, 1.4), (84, 76, 1.2),
           (-36, 92, 1.2), (34, 96, 1.3), (-70, 96, 1.4), (72, 100, 1.2)]
PINES = [(-24, 39, 1), (24, 39, 1), (-30, 60, 1.15), (30, 60, 1.15), (-41, 30, .9), (41, 28, .9)]
SHRUBS = [(39.5, 35.5), (39.5, 18.5), (9.2, 35.5), (19.5, 68), (9.2, 51), (9.2, 41), (14, 58), (22, 50), (33, 56), (26, 34)]
ROCKERIES = [(18, 55, 1), (-18, 55, 1.1), (34, 40, .9), (-34, 40, 1), (52, 34, 1.2), (-52, 34, 1.1)]
CENSERS = {'x': 14, 'z': 29, 'scale': 1.5}
BANYAN = {'trunk': 5.2, 'radius': .95, 'branches': 6, 'spread': 6.2, 'crown': 3.3}
PINE = {'height': 5.4, 'pads': 6}
FOLIAGE = {'detail': 2, 'roughness': .24, 'frequency': 1.1}
CENSER_BODY = [(.3, .75), (.72, .82), (.98, 1.15), (1.0, 1.5), (.82, 1.78), (.7, 1.85), (.84, 1.95), (.84, 2.05), (.7, 2.05), (.66, 1.9)]
CENSER_LID = [(.74, 2.75), (.8, 2.8), (.5, 3.0), (.22, 3.12), (.26, 3.3), (.12, 3.45), (.03, 3.75)]


def seeded(seed):
    state = seed

    def random():
        nonlocal state
        state = (state * 1664525 + 1013904223) % 4294967296
        return state / 4294967296
    return random


def blob(mb, centre, radius, squash=1.0, detail=2, roughness=.25, frequency=.9, smooth=True):
    """A lumpy ball: an icosphere pushed in and out by noise. Foliage masses and rocks are made of these."""
    mesh = bmesh.new()
    bmesh.ops.create_icosphere(mesh, subdivisions=detail, radius=1)
    index = {}
    for vert in mesh.verts:
        swell = 1 + roughness * (noise.turbulence((vert.co + centre) * frequency, 3, False) * 2.4 - 1.1)  # lumps on lumps
        index[vert] = mb.vert(centre + Vector((vert.co.x, vert.co.y, vert.co.z * squash)) * radius * swell)
    for face in mesh.faces:
        mb.face([index[vert] for vert in face.verts], smooth)
    mesh.free()


def limb(mb, points, radii, sides=7):
    """A trunk or branch: a tapering tube through `points`."""
    profile = [(math.cos(a), math.sin(a)) for a in spread(0, math.tau, sides)[:-1]]
    sweep(mb, points, profile, Vector((1, .3, 0)).normalized(), smooth=True, caps=True, scales=[(r, r) for r in radii], steady=True)


def banyan(mats, seed):
    """榕树: a short, buttressed trunk, heavy spreading boughs, a broad crown and hanging roots."""
    wood, leaves = MeshBuilder(), MeshBuilder()
    random, spec = seeded(seed), BANYAN
    lean = Vector((random() - .5, random() - .5, 0)) * .8
    trunk = [Vector((0, 0, 0)) + lean * t * t + Vector((0, 0, spec['trunk'] * t)) for t in spread(0, 1, 4)]
    limb(wood, trunk, [spec['radius'] * r for r in (1.7, 1.15, 1.0, .92, .85)], sides=9)
    top = trunk[-1]
    blob(leaves, top + Vector((0, 0, spec['crown'] * .9)), spec['crown'] * 1.15, .62, **FOLIAGE)
    for i in range(spec['branches']):
        angle = i * math.tau / spec['branches'] + random()
        reach, rise = spec['spread'] * (.75 + .5 * random()), 1.2 + 2.2 * random()
        out = Vector((math.cos(angle), math.sin(angle), 0))
        elbow = top + out * reach * .45 + Vector((0, 0, rise * .75))
        tip = top + out * reach + Vector((0, 0, rise))
        limb(wood, [trunk[-2], elbow, tip], [spec['radius'] * r for r in (.5, .34, .16)])
        blob(leaves, tip + Vector((0, 0, .9)), spec['crown'] * (.72 + .3 * random()), .58, **FOLIAGE)
        if i % 2 == 0:  # an aerial root dropping from the bough to the ground
            foot = Vector((elbow.x * 1.05, elbow.y * 1.05, 0))
            limb(wood, [elbow, (elbow + foot) / 2 + out * .15, foot], [.09, .07, .11], sides=5)
    return [wood.build('Banyan_Wood', mats['bark']), leaves.build('Banyan_Leaves', mats['leaf'])]


def pine(mats, seed):
    """造型松: a leaning, twisting trunk carrying flat pads of needles at the ends of short boughs."""
    wood, leaves = MeshBuilder(), MeshBuilder()
    random, spec = seeded(seed), PINE
    trunk = [Vector((math.sin(t * 3.2) * .9, math.cos(t * 2.1) * .5 - .5, spec['height'] * t)) for t in spread(0, 1, 7)]
    limb(wood, trunk, [.38 * (1.25 - .9 * t) for t in spread(0, 1, 7)], sides=7)
    blob(leaves, trunk[-1] + Vector((0, 0, .3)), 1.4, .5, detail=2, roughness=.17, frequency=1.5)
    for i in range(spec['pads']):
        base = trunk[2 + i % 4]
        angle = i * 2.4 + random()
        out = Vector((math.cos(angle), math.sin(angle), 0))
        tip = base + out * (1.6 + 1.3 * random()) + Vector((0, 0, .3 + .5 * random()))
        limb(wood, [base, (base + tip) / 2 + Vector((0, 0, .35)), tip], [.16, .11, .06], sides=5)
        blob(leaves, tip + Vector((0, 0, .3)), 1.05 + .4 * random(), .48, detail=2, roughness=.17, frequency=1.5)
    return [wood.build('Pine_Wood', mats['bark']), leaves.build('Pine_Needles', mats['needle'])]


def shrub(mats):
    leaves = MeshBuilder()
    blob(leaves, Vector((0, 0, .95)), 1.5, .68, detail=2, roughness=.14, frequency=1.4)
    return [leaves.build('Shrub', mats['leaf'])]


def rockery(mats, seed):
    """假山: a few tall, pitted stones leaning together."""
    stone = MeshBuilder()
    random = seeded(seed)
    for x, y, height, width in ((0, 0, 2.6, 1.0), (1.1, .4, 1.6, .8), (-.9, .5, 1.2, .9), (.3, -1.0, .8, .7)):
        centre = Vector((x + random() * .3, y + random() * .3, height * .5))
        blob(stone, centre, width, height / width / 1.6, detail=3, roughness=.2, frequency=1.1 + random() * .5)
    return [stone.build('Rockery', mats['rock'])]


def censer(mats):
    """香炉: a bronze tripod with a deep bowl, two upright handles and a roofed lid on four posts."""
    bronze, ash = MeshBuilder(), MeshBuilder()
    lathe(bronze, 0, 0, CENSER_BODY, segments=20)
    lathe(bronze, 0, 0, CENSER_LID, segments=20)
    lathe(ash, 0, 0, [(.68, 1.98), (.3, 2.06), (.02, 2.1)], segments=12)
    for i in range(3):  # legs, swelling at the knee
        angle = i * math.tau / 3 + .5
        out = Vector((math.cos(angle), math.sin(angle), 0))
        limb(bronze, [out * .55 + Vector((0, 0, 1.0)), out * .78 + Vector((0, 0, .55)), out * .7], [.2, .17, .13], sides=8)
    for i in range(4):  # posts carrying the lid
        angle = i * math.tau / 4 + math.pi / 4
        out = Vector((math.cos(angle), math.sin(angle), 0)) * .68
        limb(bronze, [out + Vector((0, 0, 2.03)), out + Vector((0, 0, 2.78))], [.05, .05], sides=6)
    for sign in (-1, 1):  # handles
        loop = [Vector((sign * (.84 + .28 * math.sin(a)), 0, 2.02 + .5 * (1 - math.cos(a)) * .9)) for a in spread(0, math.pi, 8)]
        sweep(bronze, loop, [(.06 * math.cos(a), .06 * math.sin(a)) for a in spread(0, math.tau, 6)[:-1]], Vector((0, 1, 0)), smooth=True, caps=True, steady=True)
    return [bronze.build('Censer', mats['bronze']), ash.build('Censer_Ash', mats['dark'])]


def scatter(first, spots):
    """Place a variety at each (x, z, size, turn): the original at the first spot, linked copies at the rest."""
    for index, (x, z, size, turn) in enumerate(spots):
        placed = first if index == 0 else copies(first)
        for obj in placed:
            obj.location = B(x, 0, z)
            obj.scale = (size, size, size)
            obj.rotation_euler.z = turn


def build(mats, ground_y):
    def everything():
        for variety in range(2):
            spots = [(x, z, size * 1.25, i * 1.7) for i, (x, z, size) in enumerate(BANYANS) if i % 2 == variety]
            scatter(banyan(mats, 11 + variety * 31), spots)
        scatter(pine(mats, 5), [(x, z, size * 1.3, i * 2.3) for i, (x, z, size) in enumerate(PINES)])
        scatter(shrub(mats), [(sx * x, z, .8 + (i % 3) * .18, i * 1.1) for i, (x, z) in enumerate(SHRUBS) for sx in (-1, 1)])
        scatter(rockery(mats, 3), [(x, z, size * 1.3, i * 1.9) for i, (x, z, size) in enumerate(ROCKERIES)])
        scatter(censer(mats), [(sx * CENSERS['x'], CENSERS['z'], CENSERS['scale'], 0) for sx in (-1, 1)])

    shift(capture(everything), y=ground_y)
