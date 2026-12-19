"""Make the page's light copy of a deity scan: far fewer faces, with the scan's own relief kept as a normal map.

  Blender --background --python blender/reduce_scan.py -- <original.glb> <copy.glb>
Faces are merged where the surface is flattest; every remaining vertex keeps its place on the texture.
What the lost faces carved (eyelids, lips, embroidery, fringe) is then read back off the original scan
into a normal map, so the light copy catches the light the way the scan does.
REDUCE_FACES and REDUCE_TEXTURE set the size. Scans with a skeleton are refused: their copies carry the rig.
"""
import os
import sys
import bmesh
import bpy

FACES = int(os.environ.get('REDUCE_FACES', 100000))
TEXTURE = int(os.environ.get('REDUCE_TEXTURE', 2048))
WEBP_QUALITY = 88
WELD = 1e-6  # share of the figure's height within which vertices are one
RELIEF = {'samples': 4, 'cage': .004, 'reach': .02, 'margin': 8}  # cage and reach as shares of the figure's height


def light_copies(scans):
    copies = []
    for scan in scans:
        copy = scan.copy()
        copy.data = scan.data.copy()
        copy.name = f'{scan.name}_Light'
        bpy.context.scene.collection.objects.link(copy)
        copies.append(copy)
    return copies


def weld(meshes):
    """Join the vertices a glTF splits along each texture seam, or the seams crack open as faces go."""
    distance = height(meshes) * WELD
    for obj in meshes:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=distance)
        bm.to_mesh(obj.data)
        bm.free()


def reduce(meshes):
    total = sum(len(obj.data.polygons) for obj in meshes)
    ratio = min(1, FACES / total)
    for obj in meshes:
        modifier = obj.modifiers.new('Reduce', 'DECIMATE')
        modifier.decimate_type, modifier.ratio = 'COLLAPSE', ratio
        modifier.delimit = {'UV'}  # never merge across the edge of a texture island: that smears the painting
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    return total, sum(len(obj.data.polygons) for obj in meshes)


def height(objects):
    tops = [(obj.matrix_world @ vertex.co).z for obj in objects for vertex in obj.data.vertices]
    return max(tops) - min(tops)


def relief(scans, copies):
    """Bake each copy a normal map off the scans and wire it into the copy's own material."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device, scene.cycles.samples = 'CPU', RELIEF['samples']
    tall = height(scans)
    bake = scene.render.bake
    bake.use_selected_to_active, bake.cage_extrusion, bake.max_ray_distance, bake.margin = True, tall * RELIEF['cage'], tall * RELIEF['reach'], RELIEF['margin']
    for copy in copies:
        material = copy.data.materials[0].copy()  # its own, so the scan's material is left as it was
        copy.data.materials[0] = material
        nodes, links = material.node_tree.nodes, material.node_tree.links
        image = bpy.data.images.new(f'{copy.name}_Relief', TEXTURE, TEXTURE, alpha=False)
        image.colorspace_settings.name = 'Non-Color'
        picture = nodes.new('ShaderNodeTexImage')
        picture.image = image
        nodes.active = picture
        bpy.ops.object.select_all(action='DESELECT')
        for scan in scans:
            scan.select_set(True)
        copy.select_set(True)
        bpy.context.view_layer.objects.active = copy
        bpy.ops.object.bake(type='NORMAL')
        image.pack()
        bump = nodes.new('ShaderNodeNormalMap')
        shader = next(node for node in nodes if node.type == 'BSDF_PRINCIPLED')
        links.new(picture.outputs['Color'], bump.inputs['Color'])
        links.new(bump.outputs['Normal'], shader.inputs['Normal'])


def shrink_textures():
    for image in bpy.data.images:
        width, tall = image.size
        if max(width, tall) > TEXTURE:
            scale = TEXTURE / max(width, tall)
            image.scale(max(1, round(width * scale)), max(1, round(tall * scale)))


def main():
    source, target = sys.argv[-2], sys.argv[-1]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=source)
    if any(obj.type == 'ARMATURE' for obj in bpy.data.objects):
        raise SystemExit(f'{source} has a skeleton; its light copy must keep the rig, which this does not do')
    scans = [obj for obj in bpy.data.objects if obj.type == 'MESH' and obj.data.uv_layers]
    copies = light_copies(scans)
    weld(copies)
    before, after = reduce(copies)
    relief(scans, copies)
    for scan in scans:
        bpy.data.objects.remove(scan)
    shrink_textures()
    bpy.ops.export_scene.gltf(
        filepath=target, export_format='GLB', export_apply=False, export_yup=True, export_image_format='WEBP',
        export_image_quality=WEBP_QUALITY, export_animations=False, export_cameras=False, export_lights=False, export_tangents=False,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12)
    print(f'REDUCED {os.path.basename(source)}: {before} -> {after} faces, {os.path.getsize(target) / 1e6:.1f} MB', flush=True)


main()
