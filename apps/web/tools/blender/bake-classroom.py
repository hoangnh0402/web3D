"""Dựng phòng học bằng Blender rồi tính sẵn ánh sáng (Cycles) thành ảnh nền và đầu dò ánh sáng cho cảnh 3D trên web.

Dùng:
  <blender> -b --python tools/blender/bake-classroom.py -- <thư_mục_raw> <thư_mục_ra> [preview] [classroom|corner ...]

- <thư_mục_raw>: nội thất Poly Haven (CC0) tải bằng tools/blender/fetch-classroom-assets.py
- <thư_mục_ra>: thường là public/3d. Mỗi góc nhìn cho ra <tên>-plate.webp và <tên>-probe.bin
- preview: ảnh nhỏ, ít mẫu để chỉnh bố cục nhanh; draft: nửa cỡ, ghi đúng tên tệp để thử trong ứng dụng

Bố cục (máy quay, chỗ ngồi) đọc từ src/features/room/places.json, cùng tệp mà cảnh web dùng,
nên ảnh nền luôn khớp phối cảnh với nhân vật. Tọa độ trong tệp là của three.js (y hướng lên).
"""
import bpy
import json
import math
import os
import sys

import mathutils
import numpy as np

ARGS = sys.argv[sys.argv.index('--') + 1:]
RAW, OUT = ARGS[0], os.path.abspath(ARGS[1])
PREVIEW = 'preview' in ARGS
# draft: ảnh nền nửa cỡ, ít mẫu, ghi đúng tên tệp để thử nhanh trong ứng dụng
DRAFT = 'draft' in ARGS
ONLY = [a for a in ARGS[2:] if a not in ('preview', 'draft')]
HERE = os.path.dirname(os.path.abspath(__file__))
PLACES = json.load(open(os.path.join(HERE, '../../src/features/room/places.json'), encoding='utf-8'))

# Ảnh nền rộng hơn mọi góc xoay của máy quay trên web (Scene.tsx)
HFOV, VFOV = 86, 76
PLATE_W = 2800
PLATE_H = round(PLATE_W * math.tan(math.radians(VFOV / 2)) / math.tan(math.radians(HFOV / 2)))
PROBE_W, PROBE_H = 256, 128

ROOM = dict(left=-4.0, right=4.0, back=-5.0, front=4.2, height=3.3)
DADO = 1.2


def V(x, y, z):
    """Tọa độ three.js (y lên, z về phía trước) sang Blender (z lên)."""
    return mathutils.Vector((x, -z, y))


# ---------- vật liệu ----------

def node_mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    return m, nt, nt.nodes['Principled BSDF']


def flat(name, color, rough=.6, metal=0.0, emit=None, strength=0.0):
    m, nt, p = node_mat(name)
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if emit:
        p.inputs['Emission Color'].default_value = (*emit, 1)
        p.inputs['Emission Strength'].default_value = strength
    return m


def surface(name, tex, scale, tint=None, low_tint=None, rough_mul=1.0, sat=1.0, grain=1.0):
    """Vật liệu Poly Haven trải theo tọa độ thế giới, có thể nhuộm màu sơn tường (trên/dưới gờ chân tường)."""
    m, nt, p = node_mat(name)
    n, ln = nt.nodes, nt.links
    tc = n.new('ShaderNodeTexCoord')
    mp = n.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / scale, 1 / scale, 1 / scale)
    ln.new(tc.outputs['Object'], mp.inputs['Vector'])

    def img(kind, non_color):
        t = n.new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(f'{RAW}/surfaces/{tex}_{kind}.jpg', check_existing=True)
        t.image.colorspace_settings.name = 'Non-Color' if non_color else 'sRGB'
        t.projection = 'BOX'
        t.projection_blend = .2
        ln.new(mp.outputs['Vector'], t.inputs['Vector'])
        return t

    diff, nor, rough = img('diff', False), img('nor', True), img('rough', True)
    col = diff.outputs['Color']
    if tint:
        # Lấy vân bề mặt của ảnh, bỏ màu gốc, rồi nhuộm theo màu sơn
        hs = n.new('ShaderNodeHueSaturation')
        hs.inputs['Saturation'].default_value = 0
        hs.inputs['Value'].default_value = 1.25
        ln.new(col, hs.inputs['Color'])
        # grain < 1 làm dịu vân và vết loang của ảnh gốc: tường sơn mới, sàn gạch sạch
        soft = n.new('ShaderNodeMix')
        soft.data_type = 'RGBA'
        soft.inputs['Factor'].default_value = grain
        soft.inputs['A'].default_value = (1, 1, 1, 1)
        ln.new(hs.outputs['Color'], soft.inputs['B'])
        paint = n.new('ShaderNodeMix')
        paint.data_type = 'RGBA'
        paint.inputs['A'].default_value = (*tint, 1)
        paint.inputs['B'].default_value = (*(low_tint or tint), 1)
        if low_tint:
            geo = n.new('ShaderNodeNewGeometry')
            sep = n.new('ShaderNodeSeparateXYZ')
            lt = n.new('ShaderNodeMath')
            lt.operation = 'LESS_THAN'
            lt.inputs[1].default_value = DADO
            ln.new(geo.outputs['Position'], sep.inputs[0])
            ln.new(sep.outputs['Z'], lt.inputs[0])
            ln.new(lt.outputs[0], paint.inputs['Factor'])
        else:
            paint.inputs['Factor'].default_value = 0
        mul = n.new('ShaderNodeMix')
        mul.data_type = 'RGBA'
        mul.blend_type = 'MULTIPLY'
        mul.inputs['Factor'].default_value = 1
        ln.new(paint.outputs['Result'], mul.inputs['A'])
        ln.new(soft.outputs['Result'], mul.inputs['B'])
        col = mul.outputs['Result']
    elif sat != 1.0:
        hs = n.new('ShaderNodeHueSaturation')
        hs.inputs['Saturation'].default_value = sat
        ln.new(col, hs.inputs['Color'])
        col = hs.outputs['Color']
    ln.new(col, p.inputs['Base Color'])
    rm = n.new('ShaderNodeMath')
    rm.operation = 'MULTIPLY'
    rm.inputs[1].default_value = rough_mul
    ln.new(rough.outputs['Color'], rm.inputs[0])
    ln.new(rm.outputs[0], p.inputs['Roughness'])
    nm = n.new('ShaderNodeNormalMap')
    nm.inputs['Strength'].default_value = .6
    ln.new(nor.outputs['Color'], nm.inputs['Color'])
    ln.new(nm.outputs['Normal'], p.inputs['Normal'])
    return m


# ---------- hình khối ----------

def box(name, c, size, mat, rot=0.0):
    """Hộp đặt theo tâm c và kích thước (rộng x, cao y, sâu z) theo tọa độ three.js."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=V(*c))
    o = bpy.context.object
    o.name = name
    o.scale = (size[0], size[2], size[1])
    o.rotation_euler.z = rot
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(mat)
    return o


def text(body, c, size, mat, rot=0.0, depth=.002, align='CENTER'):
    """Chữ tiếng Việt dựng bằng font Inter (OFL) đi kèm Blender, dán sát tường."""
    cu = bpy.data.curves.new('t', 'FONT')
    cu.body = body
    cu.font = FONT
    cu.size = size
    cu.extrude = depth
    cu.align_x = align
    cu.align_y = 'CENTER'
    o = bpy.data.objects.new('text', cu)
    bpy.context.scene.collection.objects.link(o)
    o.location = V(*c)
    o.rotation_euler = (math.pi / 2, 0, rot)
    o.data.materials.append(mat)
    return o


def asset(name, c, rot=0.0, scale=1.0):
    """Nhập một mô hình Poly Haven, đặt gốc tại c (tọa độ three.js), xoay quanh trục đứng."""
    if name not in CACHE:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=f'{RAW}/models/{name}/{name}.gltf')
        new = [o for o in set(bpy.data.objects) - before]
        coll = bpy.data.collections.new(name)
        for o in new:
            for uc in o.users_collection:
                uc.objects.unlink(o)
            coll.objects.link(o)
        CACHE[name] = coll
    inst = bpy.data.objects.new(name, None)
    inst.instance_type = 'COLLECTION'
    inst.instance_collection = CACHE[name]
    inst.location = V(*c)
    inst.rotation_euler.z = rot
    inst.scale = (scale, scale, scale)
    bpy.context.scene.collection.objects.link(inst)
    return inst


# ---------- dựng phòng ----------

def reset():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for c in list(bpy.data.collections):
        bpy.data.collections.remove(c)


def build_room():
    L, R, B, F, H = ROOM['left'], ROOM['right'], ROOM['back'], ROOM['front'], ROOM['height']
    W, D = R - L, F - B
    cx, cz = (L + R) / 2, (B + F) / 2
    t = .2
    wall = surface('wall', 'painted_plaster_wall', 1.6, tint=(.95, .9, .74), low_tint=(.6, .78, .7), rough_mul=1.1, grain=.35)
    floor = surface('floor', 'floor_tiles_06', 1.2, tint=(.86, .8, .7), rough_mul=.8, grain=.3)
    ceiling = flat('ceiling', (.86, .86, .84), .9)
    strip = flat('strip', (.18, .36, .3), .5)
    white_frame = flat('frame', (.82, .83, .82), .35, .2)
    box('floor', (cx, -.05, cz), (W + 2 * t, .1, D + 2 * t), floor)
    box('ceiling', (cx, H + .05, cz), (W + 2 * t, .1, D + 2 * t), ceiling)
    box('back', (cx, H / 2, B - t / 2), (W + 2 * t, H, t), wall)
    box('front', (cx, H / 2, F + t / 2), (W + 2 * t, H, t), wall)
    box('right', (R + t / 2, H / 2, cz), (t, H, D), wall)
    # Viền sơn đậm ở mép gờ chân tường và chân tường, kiểu lớp học Việt Nam
    for (a, b, horiz) in [((cx, B + .004), W, True), ((cx, F - .004), W, True), ((R - .004, cz), D, False), ((L + .004, cz), D, False)]:
        size = (b, .035, .008) if horiz else (.008, .035, b)
        box('dado', (a[0], DADO, a[1]), size, strip)
        box('skirt', (a[0], .06, a[1]), (size[0], .12, size[2]), strip)

    # Tường trái có ba ô cửa sổ lớn nhìn ra sân trường
    sill, top, ww = .9, 2.6, 1.9
    centers = [-3.0, 0.0, 3.0]
    edges = [B] + [e for c in centers for e in (c - ww / 2, c + ww / 2)] + [F]
    for i in range(0, len(edges), 2):
        a, b = edges[i], edges[i + 1]
        box('left', (L - t / 2, H / 2, (a + b) / 2), (t, H, b - a), wall)
    for c in centers:
        box('sill', (L - t / 2, sill / 2, c), (t, sill, ww), wall)
        box('lintel', (L - t / 2, (top + H) / 2, c), (t, H - top, ww), wall)
        box('ledge', (L + .03, sill - .02, c), (.12, .04, ww + .08), white_frame)
        # Khung nhôm trắng: bốn cánh đứng và một thanh ngang phía trên
        for k in range(5):
            z = c - ww / 2 + k * ww / 4
            box('mullion', (L - .06, (sill + top) / 2, z), (.05, top - sill, .05), white_frame)
        for y in (sill + .02, 2.12, top - .02):
            box('transom', (L - .06, y, c), (.05, .05, ww), white_frame)
        # Song sắt bảo vệ mảnh
        for k in range(1, 12):
            box('bar', (L - .15, (sill + top) / 2, c - ww / 2 + k * ww / 12), (.012, top - sill, .012), flat('bar', (.75, .76, .74), .4, .5))

    # Ngoài cửa sổ: sân, hàng cây và dãy nhà đối diện, chỉ để ánh sáng và màu sắc qua cửa không trống trơn
    yard = flat('yard', (.42, .4, .36), .9)
    box('yard', (-14, -1.2, 0), (20, .1, 40), yard)
    leaves = flat('leaves', (.12, .24, .08), .8)
    for i, z in enumerate(range(-14, 15, 4)):
        x = -17 - (i % 2) * 2
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4, radius=2.8 + (i % 3) * .6, location=V(x, 5.2 + (i % 3) * .5, z))
        bpy.ops.object.shade_smooth()
        bpy.context.object.data.materials.append(leaves)
        box('trunk', (x, 1.5, z), (.4, 4, .4), flat('trunk', (.2, .14, .1), .9))
    box('building', (-28, 4, 0), (2, 10, 40), flat('building', (.86, .76, .5), .8))

    # Cửa ra vào ở tường phải, phía đầu lớp
    door = flat('door', (.42, .27, .16), .5)
    box('door', (R - .04, 1.05, 3.0), (.06, 2.1, .95), door)
    box('doorframe', (R - .03, 1.1, 3.0), (.05, 2.22, 1.1), white_frame)
    box('handle', (R - .09, 1.0, 2.65), (.04, .03, .14), flat('metal', (.8, .8, .78), .25, 1))


def build_boards():
    B, F, R = ROOM['back'], ROOM['front'], ROOM['right']
    green = flat('chalkboard', (.05, .16, .11), .75)
    chalk = flat('chalk', (.86, .88, .84), .9)
    alu = flat('alu', (.7, .71, .7), .3, .8)
    wood = flat('wood', (.38, .22, .12), .55)
    # Bảng đen phía trước
    box('board', (0, 1.55, F - .03), (3.8, 1.25, .03), green)
    box('boardframe', (0, 1.55, F - .015), (3.9, 1.35, .02), alu)
    box('tray', (0, .9, F - .06), (3.8, .03, .08), alu)
    text('Thứ Hai, ngày 14 tháng 12', (0, 2.0, F - .05), .14, chalk, rot=math.pi)
    text('Sinh hoạt lớp', (0, 1.6, F - .05), .2, chalk, rot=math.pi)

    # Tường sau: khẩu hiệu, bảng tin và góc học tập
    red = flat('banner', (.55, .03, .03), .6)
    gold = flat('gold', (.95, .78, .2), .45)
    box('banner', (.5, 2.42, B + .015), (3.6, .46, .02), red)
    text('LỚP HỌC HẠNH PHÚC', (.5, 2.42, B + .03), .24, gold)

    felt = flat('felt', (.16, .32, .52), .9)
    cork = flat('cork', (.7, .52, .32), .9)
    papers = [flat(f'paper{i}', c, .85) for i, c in enumerate([(.95, .93, .86), (.98, .85, .35), (.62, .85, .55), (.95, .6, .6), (.6, .78, .95)])]
    ink = flat('ink', (.08, .1, .2), .6)

    def board(x0, x1, y0, y1, bg, title, seed):
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        box('boardframe', (cx, cy, B + .015), (x1 - x0 + .08, y1 - y0 + .08, .03), wood)
        box('boardbg', (cx, cy, B + .032), (x1 - x0, y1 - y0, .006), bg)
        text(title, (cx, y1 - .1, B + .04), .085, gold if bg == felt else ink)
        rng = np.random.default_rng(seed)
        x = x0 + .1
        while x < x1 - .3:
            w = rng.uniform(.22, .36)
            for row in range(2):
                h = rng.uniform(.22, .3)
                y = y1 - .32 - row * .34 - rng.uniform(0, .05)
                if y - h / 2 < y0 + .04:
                    continue
                p = box('paper', (x + w / 2, y, B + .04), (w, h, .003), papers[int(rng.integers(len(papers)))])
                p.rotation_euler.y = rng.uniform(-.05, .05)
                # Vài dòng chữ viết tay giả bằng các vạch mảnh
                for k in range(3):
                    box('line', (x + w / 2, y + h / 4 - k * h / 5, B + .043), (w * rng.uniform(.5, .8), .008, .001), ink)
            x += w + rng.uniform(.05, .1)

    board(-2.8, -.55, 1.15, 2.05, felt, 'BẢNG TIN LỚP', 3)
    board(1.55, 3.4, 1.15, 2.05, cork, 'GÓC HỌC TẬP', 7)
    asset('wall_clock', (R - .03, 2.45, -.6), rot=math.pi / 2)
    asset('hanging_picture_frame_01', (R - .02, 1.75, -2.4), rot=math.pi / 2, scale=1.1)
    asset('hanging_picture_frame_01', (R - .02, 1.75, .9), rot=math.pi / 2, scale=1.1)
    asset('fire_alarm', (R - .02, 1.45, 2.2), rot=math.pi / 2)


def build_furniture():
    B, F, L = ROOM['back'], ROOM['front'], ROOM['left']
    skip_corner = lambda x, z: x < -1.6 and z < -2.3
    places = [p for p in PLACES.values()]
    # Bàn học sinh xếp ba dãy, mỗi dãy hai bàn đơn; bàn và ghế quay lên bảng
    for px in (-2.4, 0.0, 2.4):
        for dx in (-.375, .375):
            for z in (2.0, .85, -.3, -1.45, -2.6, -3.75):
                x = px + dx
                if skip_corner(x, z):
                    continue
                asset('SchoolDesk_01', (x, 0, z), scale=.82)
                cz = z - .5
                # Ghế của học sinh đang trò chuyện đã kéo ra lối đi
                if any(abs(x - p['seat']['x']) < .8 and abs(cz - p['seat']['z']) < .5 for p in places):
                    continue
                asset('SchoolChair_01', (x, 0, cz), scale=.82)
    # Bàn giáo viên và ghế ở đầu lớp
    asset('metal_office_desk', (-2.2, 0, 3.25), rot=math.pi, scale=.9)
    asset('SchoolChair_01', (-2.2, 0, 3.75), rot=math.pi)
    asset('stationery_supplies', (-1.6, .73, 3.2), rot=math.pi)
    asset('binder_notebook', (-2.5, .713, 3.2), rot=math.pi + .3)
    # Góc lớp phía sau: tủ sách, chậu cây
    asset('painted_wooden_cabinet', (-2.0, 0, B + .33))
    asset('book_encyclopedia_set_01', (-2.45, 1.18, B + .3), scale=1.0)
    asset('potted_plant_04', (-1.55, 1.18, B + .3))
    asset('potted_plant_02', (-3.55, 0, B + .45), rot=.6)
    asset('painted_wooden_cabinet', (2.6, 0, B + .33))
    asset('office_notepads', (2.6, 1.18, B + .3), scale=.6)
    asset('potted_plant_02', (L + .45, 0, 3.9), rot=2.1)
    # Đèn tuýp và quạt trần
    for x in (-2.4, 0.0, 2.4):
        for z in (-3.2, -.4, 2.4):
            asset('mounted_fluorescent_lights', (x, ROOM['height'], z), rot=math.pi / 2, scale=1.3)
    for x in (-1.2, 1.2):
        for z in (-2.6, 1.0):
            asset('ceiling_fan', (x, ROOM['height'], z), rot=x)


def light_room():
    """Nắng sáng chiếu xiên qua cửa sổ trái, trời xanh nhạt hắt sáng, đèn tuýp trên trần bật."""
    s = bpy.context.scene
    w = bpy.data.worlds.new('sky')
    s.world = w
    w.use_nodes = True
    n, ln = w.node_tree.nodes, w.node_tree.links
    bg = n['Background']
    grad = n.new('ShaderNodeTexGradient')
    tc = n.new('ShaderNodeTexCoord')
    sep = n.new('ShaderNodeSeparateXYZ')
    ramp = n.new('ShaderNodeValToRGB')
    ln.new(tc.outputs['Generated'], sep.inputs[0])
    ramp.color_ramp.elements[0].position = .5
    ramp.color_ramp.elements[0].color = (.75, .78, .78, 1)
    ramp.color_ramp.elements[1].position = .75
    ramp.color_ramp.elements[1].color = (.45, .62, .95, 1)
    ln.new(sep.outputs['Z'], ramp.inputs[0])
    ln.new(ramp.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 3.0
    del grad
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    s.collection.objects.link(sun)
    d = V(.72, -.5, -.48).normalized()
    sun.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sun.data.energy = 3.2
    sun.data.angle = math.radians(1.5)
    sun.data.color = (1, .95, .86)
    # Ống đèn tuýp: dải phát sáng mảnh trong mỗi máng đèn
    tube = flat('tube', (1, 1, 1), .5, emit=(1, .98, .94), strength=14)
    for x in (-2.4, 0.0, 2.4):
        for z in (-3.2, -.4, 2.4):
            for dz in (-.18, .18):
                box('tube', (x, ROOM['height'] - .035, z + dz), (1.1, .02, .03), tube)


def stand_in(place):
    """Thân người giản lược chỉ để đổ bóng lên ghế và sàn; máy quay không thấy, nhân vật thật vẽ đè lên trên."""
    seat, k = place['seat'], .86
    sy = .5 * place['chairScale']
    yaw = seat['yaw']
    body = flat('standin', (.3, .3, .3), .8)
    parts = []

    def to_world(x, y, z):
        c, s_ = math.cos(yaw), math.sin(yaw)
        return (seat['x'] + x * c + z * s_, y, seat['z'] - x * s_ + z * c)

    def capsule(a, b, r):
        a, b = V(*to_world(*a)), V(*to_world(*b))
        d = b - a
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d.length, location=(a + b) / 2)
        o = bpy.context.object
        o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
        parts.append(o)
        for p in (a, b):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=p)
            parts.append(bpy.context.object)

    hip = sy + .09 * k
    for sx in (-1, 1):
        capsule((sx * .09 * k, hip, -.02), (sx * .12 * k, hip + .02, .42 * k), .075 * k)
        capsule((sx * .12 * k, hip + .02, .42 * k), (sx * .12 * k, .1, .44 * k), .055 * k)
    capsule((0, hip + .02, -.05), (0, hip + .5 * k, -.03), .14 * k)
    capsule((-.18 * k, hip + .48 * k, -.03), (.18 * k, hip + .48 * k, -.03), .06 * k)
    for sx in (-1, 1):
        capsule((sx * .2 * k, hip + .46 * k, -.03), (sx * .17 * k, hip + .2 * k, .12 * k), .045 * k)
        capsule((sx * .17 * k, hip + .2 * k, .12 * k), (sx * .1 * k, hip + .06 * k, .32 * k), .04 * k)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.1 * k, location=V(*to_world(0, hip + .74 * k, 0)))
    parts.append(bpy.context.object)
    for o in parts:
        o.data.materials.append(body)
        o.visible_camera = False
        o.visible_glossy = False
        o.visible_transmission = False
        o['standin'] = 1
    return parts


def student_chair(place):
    seat = place['seat']
    yaw = seat['yaw']
    # Gốc mô hình ở giữa mặt ghế, hông người ngồi lùi về phía tựa lưng một chút
    off = .03
    c = (seat['x'] + off * math.sin(yaw), 0, seat['z'] + off * math.cos(yaw))
    return asset('SchoolChair_01', c, rot=yaw, scale=place['chairScale'])


# ---------- dựng ảnh ----------

def setup_render():
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in (os.environ.get('CYCLES_DEVICE', 'CUDA'), 'HIP', 'ONEAPI'):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == kind
                s.cycles.device = 'GPU'
                break
        except TypeError:
            continue
    s.cycles.use_denoising = True
    s.cycles.denoiser = 'OPENIMAGEDENOISE'
    s.cycles.max_bounces = 8
    s.cycles.diffuse_bounces = 5
    s.cycles.glossy_bounces = 3
    s.cycles.sample_clamp_indirect = 8
    s.cycles.film_exposure = EXPOSURE
    s.view_settings.view_transform = 'Khronos PBR Neutral'
    s.view_settings.look = 'None'
    s.view_settings.exposure = 0
    s.view_settings.gamma = 1


EXPOSURE = 2.8
SAMPLES = 512


def render_plate(name, place):
    s = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    s.collection.objects.link(cam)
    cam.location = V(*place['cam'])
    d = V(*place['look']) - V(*place['cam'])
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    cam.data.sensor_fit = 'HORIZONTAL'
    cam.data.angle = math.radians(HFOV)
    cam.data.clip_start = .05
    s.camera = cam
    scale = .25 if PREVIEW else .5 if DRAFT else 1
    s.render.resolution_x, s.render.resolution_y = round(PLATE_W * scale), round(PLATE_H * scale)
    s.render.resolution_percentage = 100
    s.cycles.samples = 48 if PREVIEW else 96 if DRAFT else SAMPLES
    s.render.image_settings.file_format = 'PNG' if PREVIEW else 'WEBP'
    s.render.image_settings.color_mode = 'RGB'
    s.render.image_settings.quality = 88
    s.render.filepath = os.path.join(OUT, f'{name}-plate' + ('-preview.png' if PREVIEW else '.webp'))
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)


def render_probe(name, place, hide):
    """Ánh sáng quanh chỗ ngồi, lưu như room-probe.bin: 256x128 equirect, Uint16 RGB mã hóa sqrt(v/64), hàng dưới trước."""
    s = bpy.context.scene
    for o in hide:
        o.hide_render = True
    cam = bpy.data.objects.new('probe', bpy.data.cameras.new('probe'))
    s.collection.objects.link(cam)
    cam.data.type = 'PANO'
    cam.data.panorama_type = 'EQUIRECTANGULAR'
    # Hướng này cho đúng quy ước equirect của three.js: +x ở giữa ảnh, +z ở 3/4 bề ngang
    cam.rotation_euler = (math.pi / 2, 0, -math.pi / 2)
    cam.location = V(place['seat']['x'], .95, place['seat']['z'])
    s.camera = cam
    s.render.resolution_x, s.render.resolution_y = PROBE_W, PROBE_H
    s.cycles.samples = 64 if PREVIEW or DRAFT else SAMPLES * 2
    s.render.image_settings.file_format = 'OPEN_EXR'
    s.render.image_settings.color_mode = 'RGB'
    s.render.image_settings.color_depth = '32'
    path = os.path.join(OUT, f'{name}-probe.exr')
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(PROBE_H, PROBE_W, 4)[:, :, :3]
    # Ảnh Blender đọc từ dưới lên, trùng thứ tự hàng của DataTexture trong three.js
    enc = np.round(np.sqrt(np.clip(px, 0, 64) / 64) * 65535).astype('<u2')
    enc.tofile(os.path.join(OUT, f'{name}-probe.bin'))
    print('PROBE', name, 'mean', px.mean(axis=(0, 1)), 'max', px.max())
    bpy.data.images.remove(img)
    os.remove(path)
    bpy.data.objects.remove(cam)
    for o in hide:
        o.hide_render = False


FONT = None
CACHE = {}


def main():
    global FONT
    os.makedirs(OUT, exist_ok=True)
    for name, place in PLACES.items():
        if ONLY and name not in ONLY:
            continue
        reset()
        CACHE.clear()
        FONT = bpy.data.fonts.load(os.path.join(os.path.dirname(bpy.app.binary_path), f'{bpy.app.version[0]}.{bpy.app.version[1]}', 'datafiles', 'fonts', 'Inter.woff2'), check_existing=True)
        build_room()
        build_boards()
        build_furniture()
        light_room()
        student_chair(place)
        body = stand_in(place)
        setup_render()
        render_plate(name, place)
        render_probe(name, place, body)


if __name__ == '__main__':
    main()
