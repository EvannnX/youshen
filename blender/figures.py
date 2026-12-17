"""The deity figures, placed as the web page places them. They are reference
and render dressing only: kept in their own collection and never exported with the building.

Placement follows temple_assets_manifest.json; the relaxed arm pose follows temple-pose.js.
"""
import json
import math
import os
import bpy
import numpy
from mathutils import Matrix, Vector

from kit import ROOT, capture

MANIFEST = os.path.join(ROOT, 'temple_assets_manifest.json')
COLLECTION = 'Figures'
# Raw scans that face sideways as authored.
TURNED = {'保长公', '马夫', '赵世子', '张大世子', '张二世子', '七爷'}
# Arm clearance per figure: (upper-arm spread, forearm spread, forearm forward).
POSES = {'哪吒': (.26, .12, .13), '华光大世子': (.26, .12, .13), '金龙太子': (.43, .42, .18), '长郡主': (.43, .42, .18),
         '孩儿弟': (.5, .5, .18), '小太子': (.5, .5, .18), '七爷': (.43, .42, .18), '八爷': (.46, .46, .18),
         '文状元': (.46, .46, .18), '马元帅': (.44, .42, .2), '温元帅': (.44, .42, .2), '康元帅': (.44, .42, .2)}
DEFAULT_POSE = (.55, .65, .18)
# HALL_SCANS=source builds with the original scans instead of the copies reduced for the page. The
# reduced copies lose detail, and some lose their faces. These keep the reduced copy, because only it
# can lower its arms: the original of 七爷 has no rig, and the others' originals are bound to the
# root bone alone, so their arm bones move nothing.
RIGGED_ONLY_WHEN_REDUCED = {'七爷', '华光大世子', '金龙太子', '长郡主', '哪吒', '小太子'}


def model_path(figure):
    wants_scan = os.environ.get('HALL_SCANS') == 'source' and figure['name'] not in RIGGED_ONLY_WHEN_REDUCED
    return os.path.join(ROOT, figure['sourceModel'] if wants_scan else figure['files']['hall']['path'])


def manifest():
    with open(MANIFEST, encoding='utf-8') as file:
        return json.load(file)


def altar_pedestal_top(data):
    return next(figure for figure in data['figures'] if figure['isAltar'])['bounds']['min'][1]


def aim(armature, bone, end, target):
    """Swing a pose bone about its head so that it points along `target` (armature space)."""
    direction = (end.head - bone.head).normalized()
    turn = direction.rotation_difference(target.normalized()).to_matrix().to_4x4()
    bone.matrix = Matrix.Translation(bone.head) @ turn @ Matrix.Translation(-bone.head) @ bone.matrix
    bpy.context.view_layer.update()


def at_rest(objects):
    """Drop any animation a scan came with and return its rig to the rest pose it was bound in."""
    for armature in (obj for obj in objects if obj.type == 'ARMATURE'):
        armature.animation_data_clear()
        for bone in armature.pose.bones:
            bone.location, bone.scale = (0, 0, 0), (1, 1, 1)
            bone.rotation_mode = 'QUATERNION'
            bone.rotation_quaternion = (1, 0, 0, 0)
    bpy.context.view_layer.update()


def relax(objects, name):
    """Lower a T-posed figure's arms to its sides. Returns how many arms were found."""
    arms = 0
    spread, forearm_spread, forward = POSES.get(name, DEFAULT_POSE)
    for armature in (obj for obj in objects if obj.type == 'ARMATURE'):
        bones = {''.join(c for c in bone.name.lower() if c.isalnum()): bone for bone in armature.pose.bones}
        to_armature = armature.matrix_world.inverted().to_3x3()
        for prefix, sign in (('l', 1), ('r', -1)):
            upper, lower, hand = (bones.get(prefix + part) for part in ('upperarm', 'forearm', 'hand'))
            if not (upper and lower and hand):
                continue
            # Web (x, y up, z forward) to Blender (x, -z, y).
            aim(armature, upper, lower, to_armature @ Vector((sign * spread, -.035, -1)))
            aim(armature, lower, hand, to_armature @ Vector((sign * forearm_spread, -forward, -1)))
            arms += 1
    return arms


def bounds(objects):
    """World-space box round the figures' meshes as currently posed."""
    graph = bpy.context.evaluated_depsgraph_get()
    low, high = numpy.full(3, numpy.inf), numpy.full(3, -numpy.inf)
    for obj in (obj for obj in objects if obj.type == 'MESH'):
        posed = obj.evaluated_get(graph)
        mesh = posed.to_mesh()
        points = numpy.empty(len(mesh.vertices) * 3)
        mesh.vertices.foreach_get('co', points)
        world = points.reshape(-1, 3) @ numpy.array(posed.matrix_world.to_3x3()).T + numpy.array(posed.matrix_world.translation)
        low, high = numpy.minimum(low, world.min(axis=0)), numpy.maximum(high, world.max(axis=0))
        posed.to_mesh_clear()
    return low, high


def without_bone_shapes(objects):
    """The importer adds a mesh to draw each rig's bones with; it is not part of the figure."""
    shapes = set()
    for armature in (obj for obj in objects if obj.type == 'ARMATURE'):
        for bone in armature.pose.bones:
            if bone.custom_shape:
                shapes.add(bone.custom_shape)
                bone.custom_shape = None
    kept = [obj for obj in objects if obj not in shapes]  # listed before the shapes are freed
    for shape in shapes:
        bpy.data.objects.remove(shape)
    return kept


def place(figure, collection):
    path = model_path(figure)
    objects = without_bone_shapes(capture(lambda: bpy.ops.import_scene.gltf(filepath=path)))
    at_rest(objects)
    arms = relax(objects, figure['name'])
    holder = bpy.data.objects.new(f"Figure_{figure['index']:02d}", None)
    bpy.context.scene.collection.objects.link(holder)
    for obj in objects:
        if obj.parent is None:
            obj.parent = holder
    target = figure['bounds']
    holder.rotation_euler.z = math.radians(figure['station']['yawDegrees'] - (90 if figure['name'] in TURNED else 0))
    bpy.context.view_layer.update()
    low, high = bounds(objects)
    holder.scale = (target['size'][1] / (high[2] - low[2]),) * 3
    bpy.context.view_layer.update()
    low, high = bounds(objects)
    centre = [(target['min'][axis] + target['max'][axis]) / 2 for axis in (0, 2)]
    holder.location = Vector((centre[0] - (low[0] + high[0]) / 2, -centre[1] - (low[1] + high[1]) / 2, target['min'][1] - low[2]))
    for obj in [holder, *objects]:
        for owner in list(obj.users_collection):
            owner.objects.unlink(obj)
        collection.objects.link(obj)
    return arms


def build(data):
    collection = bpy.data.collections.new(COLLECTION)
    bpy.context.scene.collection.children.link(collection)
    for figure in data['figures']:
        arms = place(figure, collection)
        print(f"FIGURE {figure['index']:2d} {figure['name']}: bones {figure['bones']}, arms lowered {arms}")
