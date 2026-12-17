"""Portraits of the 顶塔骨 figures for the page's deity picker.

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B -b --python blender/motion_previews.py -- [name ...]

Reads the figures from src/avatar/deityCatalog.js (all of them, or only the names given) and writes
assets/motion-previews/<name>.webp: the head alone, close and from the front, lit as the page lights
it (motion.js: a hemisphere light and one key light), on a transparent ground.

The head bone sits near the jaw, but how far the face is above it differs from rig to rig, so each
face's height is listed in HEADS, read off the renders. Add a new figure there after a first look.

The figure is turned the way the page turns it (src/avatar/avatarFacing.js): heel to toe is the
way it faces, or, without feet, square to the line between the shoulders.
"""
import math
import os
import re
import sys

import bpy
import numpy as np
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG = os.path.join(ROOT, 'src', 'avatar', 'deityCatalog.js')
OUT_DIR = os.path.join(ROOT, 'assets', 'motion-previews')

WIDTH = HEIGHT = 320               # shown at 160 CSS pixels square at most
HEAD_SIZE = 0.105                  # the square's side, in shares of the figure's height
FACE_LOW = 0.06                    # the face sits this share of the side below the square's centre
DEFAULT_FACE = 0.02                # for a figure not yet in HEADS
# name: (centre of the face above the head bone, in shares of the figure's height[, the square's side
# where the head is large for the body, as the children's are])
HEADS = {
    '七爷': (0.035,), '八爷': (0.014,), '武判官': (0.0275,), '马元帅': (0.0025,), '温元帅': (0.01,),
    '康元帅': (0.0025,), '文状元': (0.0175,), '孩儿弟': (0.02, 0.15), '华光大世子': (0.0115,),
    '金龙太子': (0.01,), '小太子': (0.009, 0.125), '哪吒': (0.0175,), '长郡主': (0.005,),
}
QUALITY = 84
UP = Vector((0, 0, 1))

# The page's lights (motion.js): sun of 3.5, hemisphere of 1.5 from white sky to dark red ground.
# three.js puts no factor of pi on either, so the world's radiance is the hemisphere's over pi.
KEY_STRENGTH = 3.5
KEY_FROM = (2.8, 4.8, 4.2)         # viewer's right, up, towards the viewer
SKY, GROUND = (1.0, 1.0, 1.0), (0x2b / 255, 0x08 / 255, 0.0)
HEMISPHERE = 1.5

BONES = {  # the aliases AvatarLoader.js matches, compared as it does: lower case, letters and digits
    'head': ['Head'],
    'leftFoot': ['LeftFoot', 'foot.L', 'L_Foot'],
    'rightFoot': ['RightFoot', 'foot.R', 'R_Foot'],
    'leftUpperArm': ['LeftArm', 'LeftUpperArm', 'upper_arm.L', 'Arm_L', 'L_UpperArm', 'L_Upperarm'],
    'rightUpperArm': ['RightArm', 'RightUpperArm', 'upper_arm.R', 'Arm_R', 'R_UpperArm', 'R_Upperarm'],
}


def catalog():
    """(name, model path) for every figure the picker lists, in its order."""
    text = open(CATALOG, encoding='utf-8').read()
    temple = re.search(r"const TEMPLE = '([^']+)'", text).group(1)
    entries = re.findall(r"name: '([^']+)'.*?modelUrl: (?:`\$\{TEMPLE\}/([^`]+)`|'([^']+)')", text)
    if not entries:
        raise RuntimeError(f'no figures found in {CATALOG}')
    return [(name, os.path.join(ROOT, f'{temple}/{in_temple}' if in_temple else plain))
            for name, in_temple, plain in entries]


def simple(name):
    return re.sub(r'[^a-z0-9]', '', name.lower())


def find_bones(armature):
    by_name = {simple(bone.name): bone for bone in armature.pose.bones}
    found = {}
    for role, aliases in BONES.items():
        found[role] = next((by_name[simple(a)] for a in aliases if simple(a) in by_name), None)
    return found


def at(armature, bone):
    return armature.matrix_world @ bone.head


def foot_forward(armature, foot):
    if foot is None or not foot.children:
        return None
    toe = next((c for c in foot.children if 'toe' in c.name.lower()), foot.children[0])
    direction = at(armature, toe) - at(armature, foot)
    direction.z = 0
    return direction.normalized() if direction.length_squared > 1e-8 else None


def facing(armature, bones):
    feet = [d for d in (foot_forward(armature, bones['leftFoot']), foot_forward(armature, bones['rightFoot'])) if d]
    if feet:
        return sum(feet, Vector()).normalized()
    left, right = bones['leftUpperArm'], bones['rightUpperArm']
    if left is None or right is None:
        raise RuntimeError('neither feet nor shoulders to tell which way the figure faces')
    left_to_right = at(armature, right) - at(armature, left)
    left_to_right.z = 0
    return UP.cross(left_to_right).normalized()


def mesh_bounds():
    depsgraph = bpy.context.evaluated_depsgraph_get()
    lows, highs = [], []
    for obj in (o for o in bpy.data.objects if o.type == 'MESH'):
        evaluated = obj.evaluated_get(depsgraph)
        mesh = evaluated.to_mesh()
        co = np.empty(len(mesh.vertices) * 3, np.float32)
        mesh.vertices.foreach_get('co', co)
        matrix = np.array(evaluated.matrix_world)
        points = co.reshape(-1, 3) @ matrix[:3, :3].T + matrix[:3, 3]
        evaluated.to_mesh_clear()
        if len(points):
            lows.append(points.min(axis=0))
            highs.append(points.max(axis=0))
    if not lows:
        raise RuntimeError('the file holds no mesh')
    return np.min(lows, axis=0), np.max(highs, axis=0)


def light(forward):
    right = (-forward).cross(UP).normalized()
    towards = (right * KEY_FROM[0] + UP * KEY_FROM[1] + forward * KEY_FROM[2]).normalized()
    sun_data = bpy.data.lights.new('key', 'SUN')
    sun_data.energy = KEY_STRENGTH
    sun_data.use_shadow = False
    sun = bpy.data.objects.new('key', sun_data)
    sun.rotation_euler = towards.to_track_quat('Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(sun)

    world = bpy.data.worlds.new('hemisphere')
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    coords = nodes.new('ShaderNodeTexCoord')
    split = nodes.new('ShaderNodeSeparateXYZ')
    height = nodes.new('ShaderNodeMapRange')
    height.inputs['From Min'].default_value = -1.0
    mix = nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.inputs['A'].default_value = (*GROUND, 1)
    mix.inputs['B'].default_value = (*SKY, 1)
    background = nodes['Background']
    background.inputs['Strength'].default_value = HEMISPHERE / math.pi
    links.new(coords.outputs['Generated'], split.inputs['Vector'])
    links.new(split.outputs['Z'], height.inputs['Value'])
    links.new(height.outputs['Result'], mix.inputs['Factor'])
    links.new(mix.outputs['Result'], background.inputs['Color'])
    bpy.context.scene.world = world


def frame(name, forward, head, low, high):
    figure_height = float(high[2] - low[2])
    face, size = (*HEADS.get(name, (DEFAULT_FACE,)), HEAD_SIZE)[:2]
    centre = Vector((head.x, head.y, head.z + (face + FACE_LOW * size) * figure_height))
    camera_data = bpy.data.cameras.new('portrait')
    camera_data.type = 'ORTHO'
    camera_data.sensor_fit = 'VERTICAL'
    camera_data.ortho_scale = size * figure_height
    camera_data.clip_start, camera_data.clip_end = 0.001, figure_height * 10
    camera = bpy.data.objects.new('portrait', camera_data)
    camera.location = centre + forward * figure_height * 3
    camera.rotation_euler = (-forward).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(camera)
    bpy.context.scene.camera = camera


def settings(path):
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x, scene.render.resolution_y = WIDTH, HEIGHT
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.view_settings.view_transform = 'Standard'
    image = scene.render.image_settings
    image.file_format = 'WEBP'
    image.color_mode = 'RGBA'
    image.quality = QUALITY
    scene.render.filepath = path


def portrait(name, model):
    if not os.path.exists(model):
        raise RuntimeError(f'{name}: no model at {model}')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=model)
    armature = next((o for o in bpy.data.objects if o.type == 'ARMATURE'), None)
    if armature is None:
        raise RuntimeError(f'{name}: no skeleton in {model}')
    bones = find_bones(armature)
    if bones['head'] is None:
        raise RuntimeError(f'{name}: no head bone')
    bpy.context.view_layer.update()
    forward = facing(armature, bones)
    low, high = mesh_bounds()
    frame(name, forward, at(armature, bones['head']), low, high)
    light(forward)
    out = os.path.join(OUT_DIR, f'{name}.webp')
    settings(out)
    bpy.ops.render.render(write_still=True)
    return out


def main():
    wanted = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    figures = [(n, m) for n, m in catalog() if not wanted or n in wanted]
    unknown = set(wanted) - {n for n, _ in figures}
    if unknown:
        raise SystemExit(f'not in the catalog: {", ".join(sorted(unknown))}')
    os.makedirs(OUT_DIR, exist_ok=True)
    for name, model in figures:
        print(f'wrote {portrait(name, model)}')


main()
