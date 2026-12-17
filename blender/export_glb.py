"""Export the built temple for the web page.

Run:  Blender --background blender/hall.blend --python blender/export_glb.py
Writes assets/temple-built/temple.glb and the fresco texture the page lays on the mural walls.

The page gives every surface its material by name (temple-built.js), mapped by
world metres as the rest of the site's materials are, so nothing is baked here:
the file carries geometry, instancing, material names, the mural's UVs, and a
per-tile tone on the roof tiles as vertex colour.
"""
import os
import bpy
import numpy

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'temple-built', 'temple.glb')
MURAL_IN = os.path.join(ROOT, 'assets', 'temple-textures', 'taoist-mural-aged-v1.jpg')
MURAL_OUT = os.path.join(ROOT, 'assets', 'temple-textures', 'taoist-mural-fresco-v1.jpg')
# The page hangs its own animated door leaves in the doorway.
LEFT_TO_THE_PAGE = ('Doors', 'Door_Studs', 'Door_Rings')
TILE_MATERIALS = ('Tile', 'Tile_Dark')
TILE = {'length': .5, 'spread': .5}
FRESCO = {'plaster': (.56, .5, .41), 'loss': .57, 'foot': .3, 'foot_height': .3, 'seed': 7}


def strip_scene():
    """Leave only the building: no figures, lights, cameras, or parts the page supplies."""
    figures = bpy.data.collections.get('Figures')
    doomed = set(figures.all_objects) if figures else set()
    for obj in bpy.data.objects:
        base = obj.name.split('.')[0]
        if obj.type != 'MESH' or base in LEFT_TO_THE_PAGE or obj.hide_render:
            doomed.add(obj)  # hidden from render: what the film's dressing replaced
    for obj in doomed:
        bpy.data.objects.remove(obj)


def tile_tones():
    """Give each roof tile its own brightness, as vertex colour the page multiplies in."""
    for mesh in bpy.data.meshes:
        if not mesh.materials or mesh.materials[0] is None or mesh.materials[0].name not in TILE_MATERIALS:
            continue
        if 'dist' not in mesh.attributes or 'tone' not in mesh.attributes:
            continue
        count = len(mesh.vertices)
        along, row = numpy.empty(count, dtype=numpy.float32), numpy.empty(count, dtype=numpy.float32)
        mesh.attributes['dist'].data.foreach_get('value', along)
        mesh.attributes['tone'].data.foreach_get('value', row)
        # A cheap hash of (tile along the row, row): the same tile always gets the same tone.
        cell = numpy.floor(along / TILE['length']) * 12.9898 + row * 78.233
        random = numpy.modf(numpy.abs(numpy.sin(cell) * 43758.5453))[0]
        tone = 1 - TILE['spread'] / 2 + TILE['spread'] * random
        colours = numpy.column_stack([tone, tone, tone, numpy.ones(count)]).astype(numpy.float32)
        layer = mesh.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        layer.data.foreach_set('color', colours.ravel())
        mesh.color_attributes.active_color = layer
        mesh.color_attributes.render_color_index = mesh.color_attributes.find('Color')


def cloud(shape, cells, random):
    """Smooth noise: a coarse random grid stretched to `shape` with linear blending."""
    grid = random.random((cells[0] + 1, cells[1] + 1))
    ys, xs = numpy.linspace(0, cells[0], shape[0], endpoint=False), numpy.linspace(0, cells[1], shape[1], endpoint=False)
    y0, x0 = ys.astype(int), xs.astype(int)
    fy, fx = (ys - y0)[:, None], (xs - x0)[None, :]
    top = grid[y0][:, x0] * (1 - fx) + grid[y0][:, x0 + 1] * fx
    bottom = grid[y0 + 1][:, x0] * (1 - fx) + grid[y0 + 1][:, x0 + 1] * fx
    return top * (1 - fy) + bottom * fy


def fresco():
    """The mural as old wall painting: paint flaked off to bare plaster, most of it near the floor."""
    image = bpy.data.images.load(MURAL_IN)
    width, height = image.size
    pixels = numpy.empty(width * height * 4, dtype=numpy.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(height, width, 4)  # row 0 is the bottom of the picture
    random = numpy.random.default_rng(FRESCO['seed'])
    patches = cloud((height, width), (5, 8), random) * cloud((height, width), (90, 140), random) + cloud((height, width), (300, 460), random) * .12
    foot = numpy.clip(1 - numpy.arange(height) / (height * FRESCO['foot_height']), 0, 1)[:, None] * FRESCO['foot']
    lost = (patches + foot) > FRESCO['loss']
    plaster = numpy.array(FRESCO['plaster']) * (0.85 + 0.3 * cloud((height, width), (40, 60), random))[:, :, None]
    pixels[:, :, :3] = numpy.where(lost[:, :, None], plaster, pixels[:, :, :3])
    image.pixels.foreach_set(pixels.ravel())
    image.filepath_raw, image.file_format = MURAL_OUT, 'JPEG'
    image.save()


def export():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT, export_format='GLB', export_apply=True, export_yup=True,
        export_gpu_instances=True, export_materials='EXPORT', export_image_format='NONE',
        export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
        export_extras=True, export_cameras=False, export_lights=False, export_animations=False, export_skins=False, export_morph=False,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14, export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=14, export_draco_color_quantization=8)
    print(f'EXPORTED {OUT}: {os.path.getsize(OUT) / 1e6:.1f} MB')


strip_scene()
tile_tones()
fresco()
export()
