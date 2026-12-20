"""Chụp ảnh xem trước một tệp .glb.gz (toàn thân và cận mặt) để duyệt nhanh ngoại hình.
Dùng: <blender> -b --python tools/blender/preview.py -- <tệp.glb.gz> <ảnh_ra_không_đuôi>
"""
import gzip
import math
import os
import sys
import tempfile

import bpy
from mathutils import Vector

src, out = sys.argv[sys.argv.index('--') + 1:][:2]
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
tmp = os.path.join(tempfile.mkdtemp(), 'm.glb')
with gzip.open(src) as f, open(tmp, 'wb') as g:
    g.write(f.read())
bpy.ops.import_scene.gltf(filepath=tmp)
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
lo = Vector((min(min((o.matrix_world @ Vector(c)).z for c in o.bound_box) for o in meshes), 0, 0))
top = max(max((o.matrix_world @ Vector(c)).z for c in o.bound_box) for o in meshes)

scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'
scene.render.resolution_x, scene.render.resolution_y = 800, 1100
scene.view_settings.view_transform = 'AgX' if 'AgX' in [v.identifier for v in scene.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Filmic'
world = bpy.data.worlds.new('w')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (.75, .72, .68, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = .8
scene.world = world


def light(kind, loc, energy, size=1.0):
    data = bpy.data.lights.new(kind, kind)
    data.energy = energy
    if kind == 'AREA':
        data.size = size
    obj = bpy.data.objects.new(kind, data)
    obj.location = loc
    obj.rotation_euler = (Vector((0, 0, top * .7)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(obj)


light('AREA', (-1.5, -2.5, 2.2), 400, 2)
light('AREA', (1.8, -1.8, 1.4), 150, 2)
light('AREA', (0, 2, 2.5), 200, 2)

cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
scene.collection.objects.link(cam)
scene.camera = cam


def shoot(name, target_z, dist, lens):
    cam.data.lens = lens
    cam.location = (0, -dist, target_z)
    cam.rotation_euler = (math.pi / 2, 0, 0)
    scene.render.filepath = f'{out}-{name}.png'
    bpy.ops.render.render(write_still=True)


shoot('body', top / 2, top * 2.1, 50)
shoot('face', top - .11, .75, 85)
