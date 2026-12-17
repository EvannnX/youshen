"""Prepare a temple figure for the deity-chat page, and make the views used to fit its jaw.

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B -b --python blender/chat_figure.py -- survey <name> [--centre X,Y,Z] [--size S]
      A front view (orthographic, the figure's own bind pose) with a labelled grid, of the
      square of side S centred at that point; without --centre, the top third of the figure.
      Writes blender/review/chat/<id>/survey-<n>.png and prints what the grid means.
  $B -b --python blender/chat_figure.py -- probe <name> H,Y [H,Y ...]
      Shoots a ray from the front at each point (H: the horizontal coordinate the survey labels,
      Y: height) and prints the surface point hit, in file space.
  $B -b --python blender/chat_figure.py -- preview <name> --mouth X,Y,Z --half-width W [--droop D]
        [--chin A,B] [--side A,B] [--behind A,B] [--hinge A,B] [--taper A,B] [--degrees N]
      The page's jaw (src/chat/jaw.js), shut and fully open side by side, close on the mouth:
      writes blender/review/chat/<id>/preview-<n>.png.
  $B -b --python blender/chat_figure.py -- build <name> --mouth X,Y,Z --half-width W
      Writes assets/deity-chat/<id>.glb: reduced away from the face, made finer around the mouth,
      Draco-compressed, skeleton kept.

File space is the glTF file's own: the space of the mesh's position attribute, +Y up. The page
rigs the jaw there (src/chat/jaw.js). Blender holds the same mesh as (x, -z, y).
"""
import json
import math
import os
import struct
import subprocess
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCES = os.path.join(ROOT, 'assets', '神殿模型')
OUT_DIR = os.path.join(ROOT, 'assets', 'deity-chat')
REVIEW = os.path.join(ROOT, 'blender', 'review', 'chat')

# forward: the way the figure faces, in file space. Scans face +X; Tripo exports face +Z.
FIGURES = {
    '保长公': ('baozhang-gong', '+x'), '马夫': ('mafu', '+x'), '张大世子': ('zhang-da-shizi', '+x'),
    '张二世子': ('zhang-er-shizi', '+x'), '七爷': ('qi-ye', '+x'),
    '华光大世子': ('huaguang-da-shizi', '+z'), '金龙太子': ('jinlong-taizi', '+z'), '长郡主': ('zhang-junzhu', '+z'),
    '孩儿弟': ('haier-di', '+z'), '哪吒': ('nezha', '+z'), '小太子': ('xiao-taizi', '+z'), '文状元': ('wen-zhuangyuan', '+z'),
    '八爷': ('ba-ye', '+z'), '马元帅': ('ma-yuanshuai', '+z'), '温元帅': ('wen-yuanshuai', '+z'), '康元帅': ('kang-yuanshuai', '+z'),
    '关帝': ('guandi', '+z'), '白马尊王': ('baima-zunwang', '+z'), '福州城隍': ('fuzhou-chenghuang', '+z'),
    '五福大帝群像': ('wufu-dadi', '+z'),
}
SURVEY_PIXELS = 1200
GRID_LINES = 10            # lines across the frame, labelled with their coordinate
WEB_FACES = 260_000        # scans are reduced to about this many faces
REDUCE_ABOVE = 400_000     # only meshes larger than this are reduced
DETAIL_RADIUS = 6.0        # in half-widths of the mouth: within it every triangle is kept
FINE_RADIUS = 2.4          # within it, edges are split until no longer than
FINE_EDGE = 1 / 12         # this share of the half-width
FINE_PASSES = 4
TEXTURE_LIMIT = 4096


# ---- file space <-> Blender's mesh space ----
def to_blender(p):
    x, y, z = p
    return Vector((x, -z, y))


def to_file(v):
    return (v.x, v.z, -v.y)


def axes(forward):
    """forward, up and horizontal (as the survey labels it) in file space, and the label's name."""
    up = Vector((0, 1, 0))
    f = Vector((1, 0, 0)) if forward == '+x' else Vector((0, 0, 1))
    # The page's jaw axis is up x forward; the survey's horizontal is the file axis along it.
    across = up.cross(f)
    name = 'z' if forward == '+x' else 'x'
    sign = 1 if (across.z if name == 'z' else across.x) > 0 else -1
    return f, up, name, sign


# ---- loading ----
def file_positions(path):
    """The mesh's POSITION attribute exactly as the file stores it (one mesh, one primitive)."""
    with open(path, 'rb') as fh:
        fh.read(12)
        json_length = struct.unpack('<I', fh.read(4))[0]
        fh.read(4)
        gltf = json.loads(fh.read(json_length))
        fh.read(8)
        binary = fh.read()
    accessor = gltf['accessors'][gltf['meshes'][0]['primitives'][0]['attributes']['POSITION']]
    view = gltf['bufferViews'][accessor['bufferView']]
    start = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
    count = accessor['count']
    return np.frombuffer(binary, np.float32, count * 3, start).reshape(-1, 3)


def load(name):
    """The figure as its file stores it. Blender moves a skinned mesh into its skeleton's space on
    import, so for those the file's own positions are written back and the skeleton switched off:
    every coordinate here is then the file's, the space the page rigs the jaw in."""
    path = os.path.join(SOURCES, f'{name}.glb')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    meshes = sorted((o for o in bpy.data.objects if o.type == 'MESH'), key=lambda o: len(o.data.vertices))
    figure = meshes[-1]
    for other in meshes[:-1] + [o for o in bpy.data.objects if o.type == 'EMPTY']:
        bpy.data.objects.remove(other, do_unlink=True)  # bone shapes and twist helpers
    skinned = any(m.type == 'ARMATURE' for m in figure.modifiers)
    if skinned:
        stored = file_positions(path)
        if len(stored) != len(figure.data.vertices):
            raise RuntimeError(f'{name}: Blender made {len(figure.data.vertices)} vertices of the file\'s {len(stored)}')
        blender_co = np.stack([stored[:, 0], -stored[:, 2], stored[:, 1]], axis=1).astype(np.float32)
        figure.data.vertices.foreach_set('co', blender_co.ravel())
        figure.data.update()
        for modifier in figure.modifiers:
            if modifier.type == 'ARMATURE':
                modifier.show_viewport = modifier.show_render = False
        figure.parent = None
        figure.matrix_world = Matrix.Identity(4)
    bpy.context.view_layer.update()
    return figure, skinned


def file_bounds(figure):
    co = np.empty(len(figure.data.vertices) * 3, np.float32)
    figure.data.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    file_co = np.stack([co[:, 0], co[:, 2], -co[:, 1]], axis=1)
    return file_co.min(axis=0), file_co.max(axis=0)


# ---- survey ----
def stage(figure, centre, size, forward):
    f, up, _, _ = axes(forward)
    world = figure.matrix_world
    eye_local = to_blender(tuple(np.array(centre) + np.array(f) * 2.0))
    target_local = to_blender(centre)
    eye, target = world @ eye_local, world @ target_local
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = scene.render.resolution_y = SURVEY_PIXELS
    scene.view_settings.view_transform = 'Standard'
    world_data = bpy.data.worlds.new('survey')
    world_data.use_nodes = True
    world_data.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.9
    scene.world = world_data
    camera = bpy.data.cameras.new('front')
    camera.type = 'ORTHO'
    camera.ortho_scale = size * world.to_scale().x
    camera.clip_start, camera.clip_end = 0.001, 10
    cam = bpy.data.objects.new('front', camera)
    cam.location = eye
    direction = (target - eye).normalized()
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()  # looks down its -Z, its Y up
    scene.collection.objects.link(cam)
    scene.camera = cam
    light = bpy.data.lights.new('key', 'SUN')
    light.energy = 2.5
    sun = bpy.data.objects.new('key', light)
    sun.rotation_euler = (eye - target + Vector((0, 0, 0.8))).normalized().to_track_quat('Z', 'Y').to_euler()
    scene.collection.objects.link(sun)


def grid(raw, centre, size, forward):
    """Labelled lines: verticals at the horizontal file coordinate, horizontals at the height."""
    _, _, name, sign = axes(forward)
    h0 = centre[0] if name == 'x' else centre[2]
    step = size / GRID_LINES
    # Image x grows to the viewer's right, the figure's own left, which is along the jaw axis
    # (up x forward): +x for figures facing +z, -z for those facing +x.
    spec = {
        'lines': GRID_LINES, 'hname': name,
        'h': [float(h0 + sign * (i * step - size / 2)) for i in range(GRID_LINES + 1)],
        'y': [float(centre[1] + size / 2 - i * step) for i in range(GRID_LINES + 1)],
    }
    out = raw.replace('.raw.png', '.png')
    script = os.path.join(ROOT, 'blender', 'survey_grid.py')
    subprocess.run(['/usr/bin/env', 'python3', '-I', script, raw, out, json.dumps(spec)], check=True)
    os.remove(raw)
    return out


def survey(name, centre=None, size=None):
    ident, forward = FIGURES[name]
    figure, _ = load(name)
    low, high = file_bounds(figure)
    if centre is None:
        height = high[1] - low[1]
        size = size or height / 3
        mid = (low + high) / 2
        centre = (mid[0], high[1] - size / 2, mid[2])
    size = size or 0.06
    stage(figure, centre, size, forward)
    folder = os.path.join(REVIEW, ident)
    os.makedirs(folder, exist_ok=True)
    count = len([f for f in os.listdir(folder) if f.startswith('survey-')])
    raw = os.path.join(folder, f'survey-{count + 1}.raw.png')
    bpy.context.scene.render.filepath = raw
    bpy.ops.render.render(write_still=True)
    out = grid(raw, centre, size, forward)
    _, _, hname, _ = axes(forward)
    print(f'SURVEY {out}\n  figure faces {forward}; file bounds {np.round(low, 4).tolist()} .. {np.round(high, 4).tolist()}'
          f'\n  centre {tuple(round(c, 4) for c in centre)}, side {size:.4f}; grid lines every {size / GRID_LINES:.4f};'
          f' verticals labelled with file {hname}, horizontals with file y. Image left is the figure\'s right.')


# ---- probe ----
def probe(name, points):
    _, forward = FIGURES[name]
    figure, _ = load(name)
    f, _, hname, _ = axes(forward)
    low, high = file_bounds(figure)
    front = float(high[0] if forward == '+x' else high[2]) + 0.05
    for h, y in points:
        start = (front, y, h) if hname == 'z' else (h, y, front)
        origin = to_blender(start)
        direction = to_blender(tuple(-c for c in f)) - to_blender((0, 0, 0))
        hit, location, normal, _ = figure.ray_cast(origin, direction.normalized())
        if hit:
            p = to_file(location)
            n = to_file(normal)
            print(f'PROBE {hname}={h:.4f} y={y:.4f} -> file ({p[0]:.4f}, {p[1]:.4f}, {p[2]:.4f})'
                  f' normal ({n[0]:.2f}, {n[1]:.2f}, {n[2]:.2f})')
        else:
            print(f'PROBE {hname}={h:.4f} y={y:.4f} -> no surface')


# ---- build ----
def mesh_co(figure):
    co = np.empty(len(figure.data.vertices) * 3, np.float32)
    figure.data.vertices.foreach_get('co', co)
    return co.reshape(-1, 3)


def reduce_away_from_mouth(figure, mouth, half_width):
    before = len(figure.data.polygons)
    if before <= REDUCE_ABOVE:
        return
    distance = np.linalg.norm(mesh_co(figure) - np.array(mouth), axis=1)
    radius = DETAIL_RADIUS * half_width
    keep = 1.0 - np.clip((distance - radius * 0.6) / (radius * 0.4), 0, 1)
    group = figure.vertex_groups.new(name='Detail')
    for index in np.nonzero(keep > 0.001)[0]:
        group.add([int(index)], float(keep[index]), 'REPLACE')
    modifier = figure.modifiers.new('Web', 'DECIMATE')
    modifier.decimate_type = 'COLLAPSE'
    modifier.ratio = min(1.0, WEB_FACES / before)
    modifier.vertex_group = 'Detail'
    modifier.invert_vertex_group = True
    modifier.vertex_group_factor = 1000.0
    bpy.context.view_layer.objects.active = figure
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    figure.vertex_groups.remove(figure.vertex_groups['Detail'])
    print(f'reduced {before} -> {len(figure.data.polygons)} faces, keeping the face whole')


def refine_mouth(figure, mouth, half_width):
    """Split long edges near the mouth, so the parting can be followed closely."""
    limit = FINE_EDGE * half_width
    radius = FINE_RADIUS * half_width
    centre = Vector(mouth)
    bm = bmesh.new()
    bm.from_mesh(figure.data)
    for _ in range(FINE_PASSES):
        long_edges = [e for e in bm.edges
                      if e.calc_length() > limit and min((v.co - centre).length for v in e.verts) < radius]
        if not long_edges:
            break
        result = bmesh.ops.subdivide_edges(bm, edges=long_edges, cuts=1, use_grid_fill=False)
        faces = {f for e in result['geom'] if isinstance(e, bmesh.types.BMEdge) for f in e.link_faces}
        bmesh.ops.triangulate(bm, faces=list(faces))
    near = sum(1 for v in bm.verts if (v.co - centre).length < radius)
    bm.to_mesh(figure.data)
    bm.free()
    print(f'mouth refined: {near} vertices within {radius:.4f}; longest edge allowed {limit:.5f}')


def limit_textures():
    for image in bpy.data.images:
        w, h = image.size
        if max(w, h) > TEXTURE_LIMIT:
            scale = TEXTURE_LIMIT / max(w, h)
            image.scale(int(w * scale), int(h * scale))
            print(f'texture {image.name} {w}x{h} -> {image.size[0]}x{image.size[1]}')


def build(name, mouth_file, half_width):
    ident, _ = FIGURES[name]
    figure, skinned = load(name)
    if skinned:
        # Blender would rewrite the skeleton's bind matrices, which the page's relaxed pose reads.
        print(f'SKIPPED {name}: skinned; the page loads assets/神殿模型/{name}.glb itself and refines the mouth there')
        return
    mouth = to_blender(mouth_file)
    reduce_away_from_mouth(figure, mouth, half_width)
    refine_mouth(figure, mouth, half_width)
    limit_textures()
    os.makedirs(OUT_DIR, exist_ok=True)
    out = os.path.join(OUT_DIR, f'{ident}.glb')
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(
        filepath=out, export_format='GLB', use_selection=True,
        export_image_format='WEBP', export_image_quality=85,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
        export_draco_position_quantization=16, export_draco_normal_quantization=12,
        export_draco_texcoord_quantization=14,
        export_skins=True, export_animations=False, export_morph=False,
        export_yup=True, export_apply=False,
    )
    print(f'BUILT {out} ({os.path.getsize(out) / 1e6:.1f} MB), {len(figure.data.polygons)} faces')


# ---- preview: the page's shader jaw, applied to the mesh (src/chat/jaw.js; keep the two alike) ----
JAW_DEFAULTS = {'hinge': (2.8, 0.75), 'side': (0.95, 3.1), 'behind': (3.0, 1.0), 'chin': (1.8, 1.4),
                'taper': (0.22, 0.69), 'maxDegrees': 8.0}
FIELD = (-0.78, 0.31)
GIVE = (0.82, -0.078, -0.55)
AT_LIPS = (0.31, 0.7, (-0.63, -0.31))


def ease(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def jaw_weights(file_co, rig, forward):
    """Weight, side of the parting (1 above) and how much each point is lip: as the shader."""
    hw = rig['halfWidth']
    f = np.array([1.0, 0, 0]) if forward == '+x' else np.array([0, 0, 1.0])
    up = np.array([0, 1.0, 0])
    axis = np.cross(up, f)
    rel = file_co - np.array(rig['mouth'])
    u, h, d = rel @ axis / hw, rel @ up / hw, rel @ f / hw
    cu = np.minimum(np.abs(u), 1.0)
    v = h + rig.get('droop', 0.0) / hw * cu * cu
    field = 1.0 - ease(FIELD[0], FIELD[1], v)
    taper = rig['taper']
    opening = 1.0 - ease(taper[0], taper[1], np.abs(u))
    lower = v < 0
    give = GIVE[0] + (1 - GIVE[0]) * ease(GIVE[1], GIVE[2], v)
    taking = np.where(lower, field + (give - field) * opening, field * (1 - opening))
    at_lips = (1 - ease(AT_LIPS[0], AT_LIPS[1], np.abs(v))) * ease(AT_LIPS[2][0], AT_LIPS[2][1], d)
    vertical = field + (taking - field) * at_lips
    lateral = 1 - ease(rig['side'][0], rig['side'][1], np.abs(u))
    depth = ease(-rig['behind'][0], -rig['behind'][1], d)
    collar = ease(-rig['chin'][0], -rig['chin'][1], v)
    weight = np.clip(vertical * lateral * depth * collar, 0, 1)
    return weight, np.where(lower, 0.0, 1.0), at_lips * opening * lateral, axis, f, up


def rotate(points, axis, angles):
    c, s = np.cos(angles)[:, None], np.sin(angles)[:, None]
    return points * c + np.cross(axis, points) * s + axis * (points @ axis)[:, None] * (1 - c)


def mark_inside(figure, cut, lip, share):
    """Paint the opening as the page does: the parting's stretched triangles go dark red to black."""
    me = figure.data
    for name, values in (('JawCut', cut), ('JawLip', lip)):
        attribute = me.attributes.new(name, 'FLOAT', 'POINT')
        attribute.data.foreach_set('value', values.astype(np.float32))
    for material in me.materials:
        if not material or not material.use_nodes:
            continue
        nodes, links = material.node_tree.nodes, material.node_tree.links
        bsdf = next((n for n in nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if bsdf is None:
            continue
        base = bsdf.inputs['Base Color']
        source = base.links[0].from_socket if base.is_linked else None
        cut_node = nodes.new('ShaderNodeAttribute'); cut_node.attribute_name = 'JawCut'
        lip_node = nodes.new('ShaderNodeAttribute'); lip_node.attribute_name = 'JawLip'
        gap = nodes.new('ShaderNodeMath'); gap.operation = 'PINGPONG'; gap.inputs[1].default_value = 0.5
        links.new(cut_node.outputs['Fac'], gap.inputs[0])
        double = nodes.new('ShaderNodeMath'); double.operation = 'MULTIPLY'; double.inputs[1].default_value = 2.0
        links.new(gap.outputs[0], double.inputs[0])
        band = nodes.new('ShaderNodeMapRange'); band.inputs['From Max'].default_value = 0.25
        links.new(double.outputs[0], band.inputs['Value'])
        shown = nodes.new('ShaderNodeMapRange'); shown.inputs['From Max'].default_value = 0.3 / max(share, 1e-3)
        links.new(lip_node.outputs['Fac'], shown.inputs['Value'])
        amount = nodes.new('ShaderNodeMath'); amount.operation = 'MULTIPLY'
        links.new(band.outputs['Result'], amount.inputs[0]); links.new(shown.outputs['Result'], amount.inputs[1])
        mix = nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'
        links.new(amount.outputs[0], mix.inputs['Factor'])
        if source is not None:
            links.new(source, mix.inputs['A'])
        else:
            mix.inputs['A'].default_value = base.default_value
        mix.inputs['B'].default_value = (0.03, 0.004, 0.003, 1.0)
        links.new(mix.outputs['Result'], base)


def preview(name, rig):
    ident, forward = FIGURES[name]
    rig = {**JAW_DEFAULTS, **rig}
    folder = os.path.join(REVIEW, ident)
    os.makedirs(folder, exist_ok=True)
    count = len([f for f in os.listdir(folder) if f.startswith('preview-')])
    frames = []
    for share in (0.0, 1.0):
        figure, skinned = load(name)
        mouth_b = to_blender(rig['mouth'])
        if skinned:
            refine_mouth(figure, mouth_b, rig['halfWidth'])
        co = mesh_co(figure)
        file_co = np.stack([co[:, 0], co[:, 2], -co[:, 1]], axis=1)
        weight, cut, lip, axis, f, up = jaw_weights(file_co, rig, forward)
        pivot = np.array(rig['mouth']) - f * rig['hinge'][0] * rig['halfWidth'] + up * rig['hinge'][1] * rig['halfWidth']
        angles = np.radians(rig['maxDegrees'] * share) * weight
        moved = pivot + rotate(file_co - pivot, axis, angles)
        figure.data.vertices.foreach_set('co', np.stack([moved[:, 0], -moved[:, 2], moved[:, 1]], axis=1).astype(np.float32).ravel())
        figure.data.update()
        if share > 0:
            mark_inside(figure, cut, lip, share)
        stage(figure, tuple(rig['mouth']), rig['halfWidth'] * 9, forward)
        out = os.path.join(folder, f'preview-{count + 1}-{"open" if share else "shut"}.png')
        bpy.context.scene.render.filepath = out
        bpy.ops.render.render(write_still=True)
        frames.append(out)
    joined = os.path.join(folder, f'preview-{count + 1}.png')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', frames[0], '-i', frames[1], '-filter_complex', 'hstack', joined], check=True)
    for frame in frames:
        os.remove(frame)
    print(f'PREVIEW {joined}  (left shut, right open {rig["maxDegrees"]} degrees; side of frame {rig["halfWidth"] * 9:.4f})')


# ---- command line ----
def triple(text):
    return tuple(float(v) for v in text.split(','))


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if len(args) < 2 or args[1] not in FIGURES:
        raise SystemExit(f'usage: survey|probe|build <name>; names: {" ".join(FIGURES)}')
    command, name, rest = args[0], args[1], args[2:]
    options = {rest[i]: rest[i + 1] for i in range(len(rest) - 1) if rest[i].startswith('--')}
    if command == 'survey':
        centre = triple(options['--centre']) if '--centre' in options else None
        size = float(options['--size']) if '--size' in options else None
        survey(name, centre, size)
    elif command == 'probe':
        probe(name, [tuple(float(v) for v in p.split(',')) for p in rest if not p.startswith('--')])
    elif command == 'build':
        build(name, triple(options['--mouth']), float(options['--half-width']))
    elif command == 'preview':
        rig = {'mouth': triple(options['--mouth']), 'halfWidth': float(options['--half-width']),
               'droop': float(options.get('--droop', 0))}
        for key in ('hinge', 'side', 'behind', 'chin', 'taper'):
            if f'--{key}' in options:
                rig[key] = tuple(float(v) for v in options[f'--{key}'].split(','))
        if '--degrees' in options:
            rig['maxDegrees'] = float(options['--degrees'])
        preview(name, rig)
    else:
        raise SystemExit(f'unknown command {command}')


main()
