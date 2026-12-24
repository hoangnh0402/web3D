"""Dựng các phòng tham vấn bằng Blender Cycles thành ảnh nền và đầu dò ánh sáng cho cảnh 3D trên web.

Dùng:
  <blender> -b --factory-startup --python tools/blender/bake-counsel.py -- <thư_mục_raw> <thư_mục_ra> [preview] [garden|library|school|evening ...]

- <thư_mục_raw>: tải bằng tools/blender/fetch-counsel-assets.py
- Máy quay và chỗ ngồi trùng với phòng tham vấn gốc (src/features/room/layout.ts), nên mọi nhân vật ngồi khớp mà không phải chỉnh lại.
  Ghế nào cũng phải có mặt ngồi cao 0,42 m và mặt tựa cách tâm ghế 0,3 m về phía sau.
- Trong ứng dụng, khung hình chỉ thấy mảng tường sau lưng nhân vật (x từ -1,5 tới 2,1, cao tới 2,1 m), nên phần đáng nhìn đặt ở đó.
"""
import importlib.util
import math
import os
import random
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('classroom_kit', os.path.join(HERE, 'bake-classroom.py'))
kit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(kit)
V, box, flat, surface, asset, text = kit.V, kit.box, kit.flat, kit.surface, kit.asset, kit.text

# Trùng src/features/room/layout.ts
SOFA = dict(x=.42, z=-1.46, yaw=-.2)
L, R, B, F, H = -3.2, 3.2, -2.6, 4.1, 2.8


def on_sofa(side, front):
    c, s = math.cos(SOFA['yaw']), math.sin(SOFA['yaw'])
    return SOFA['x'] + side * c + front * s, SOFA['z'] - side * s + front * c


SEAT = dict(zip('xz', on_sofa(-.26, -.1)), yaw=SOFA['yaw'])
PLACE = dict(cam=(-.72, 1.14, 1.5), look=(.03, 1.0, -1.6), seat=SEAT, chairScale=.82)


# ---------- đồ vật tự dựng ----------

def soft(o, radius, segments=4):
    m = o.modifiers.new('bevel', 'BEVEL')
    m.width, m.segments = radius, segments
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def sofa(fabric, legs, seats=3, width=2.05, arm_h=.6, back_h=.82):
    """Sofa vải hiện đại; mặt ngồi cao 0,42 m"""
    yaw = SOFA['yaw']

    def part(side, y, front, size, mat, r):
        x, z = on_sofa(side, front)
        return soft(box('sofa', (x, y, z), size, mat, rot=yaw), r)
    inner = width - .32
    part(0, .21, -.05, (width, .2, .84), fabric, .035)
    for k in (-1, 1):
        part(k * (width / 2 - .08), arm_h / 2 + .06, -.05, (.17, arm_h - .1, .86), fabric, .06)
        for front in (-.4, .3):
            part(k * (width / 2 - .12), .06, front, (.045, .12, .045), legs, .008)
    part(0, back_h / 2 + .06, -.45, (width, back_h - .12, .14), fabric, .05)
    w = inner / seats
    for i in range(seats):
        x = -inner / 2 + w * (i + .5)
        part(x, .355, .02, (w - .012, .13, .7), fabric, .045)
        c = part(x, .62, -.36, (w - .02, .42, .13), fabric, .055)
        c.rotation_euler.x = math.radians(-6)


def pillow(side, front, mat, tilt=.25, size=.42, turn=0.0):
    x, z = on_sofa(side, front)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=1, location=V(x, .42 + size * .47, z))
    o = bpy.context.object
    # Gối vuông phồng giữa, mép mỏng: siêu elip từ hình cầu
    for v in o.data.vertices:
        a, b_ = v.co.x, v.co.z
        edge = min(1.0, max(abs(a), abs(b_)))
        n = math.hypot(a, b_) or 1
        # Cạnh hơi võng vào giữa, bốn góc nhọn ra như gối thật
        k = (n / (max(abs(a), abs(b_)) or 1)) ** 1.12 * .9
        v.co.x, v.co.z = a * k * size / 2, b_ * k * size / 2
        v.co.y *= .1 * (1 - edge * .25)
    bpy.ops.object.shade_smooth()
    o.rotation_euler = (-tilt, 0, SOFA['yaw'] + turn)
    o.data.materials.append(mat)
    return o


def curtain(x0, x1, y0, y1, z, mat, folds=7, depth=.05):
    n, verts, faces = folds * 16, [], []
    for i in range(n + 1):
        t = i / n
        wave = math.sin(t * folds * math.tau) * depth + math.sin(t * folds * 2.3 * math.tau) * depth * .25
        x = x0 + (x1 - x0) * t
        verts += [V(x, y1, z + wave * .6), V(x, (y0 + y1) / 2, z + wave * .85), V(x, y0, z + wave)]
    for i in range(n):
        for k in range(2):
            a = i * 3 + k
            faces.append((a, a + 1, a + 4, a + 3))
    me = bpy.data.meshes.new('curtain')
    me.from_pydata(verts, [], faces)
    me.materials.append(mat)
    o = bpy.data.objects.new('curtain', me)
    bpy.context.scene.collection.objects.link(o)
    for p in me.polygons:
        p.use_smooth = True
    m = o.modifiers.new('s', 'SOLIDIFY')
    m.thickness = .004


def sheer(name, color, through=.45):
    """Vải mỏng cho ánh sáng đi qua"""
    m, nt, p = kit.node_mat(name)
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = .95
    tr = nt.nodes.new('ShaderNodeBsdfTranslucent')
    tr.inputs['Color'].default_value = (*color, 1)
    mix = nt.nodes.new('ShaderNodeMixShader')
    mix.inputs[0].default_value = through
    nt.links.new(p.outputs[0], mix.inputs[1])
    nt.links.new(tr.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], nt.nodes['Material Output'].inputs['Surface'])
    return m


def cylinder(c, r, h, mat, top=None):
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=r, radius2=r if top is None else top, depth=h, location=V(*c))
    o = bpy.context.object
    bpy.ops.object.shade_smooth_by_angle(angle=.6)
    o.data.materials.append(mat)
    return o


def shade(c, r0, r1, h, color, strength):
    """Chao đèn vải hở hai đầu, sáng đều, kèm bóng đèn chiếu ra phòng"""
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=r0, radius2=r1, depth=h, end_fill_type='NOTHING', location=V(*c))
    o = bpy.context.object
    bpy.ops.object.shade_smooth()
    o.data.materials.append(flat('shade', (.9, .82, .7), .9, emit=color, strength=strength))
    lamp('POINT', c, color, strength * 9, .07)


def lamp(kind, c, color, power, size, aim=None):
    data = bpy.data.lights.new('lamp', kind)
    data.color, data.energy = color, power
    if kind == 'AREA':
        data.size = size
    else:
        data.shadow_soft_size = size
    o = bpy.data.objects.new('lamp', data)
    o.location = V(*c)
    if aim:
        o.rotation_euler = (V(*aim) - V(*c)).to_track_quat('-Z', 'Y').to_euler()
    o.visible_camera = False
    bpy.context.scene.collection.objects.link(o)


def floor_lamp(x, z, color=(1, .72, .42), strength=5, h=1.62):
    metal = flat('lampmetal', (.35, .25, .13), .3, 1)
    cylinder((x, .015, z), .15, .03, metal)
    cylinder((x, h / 2, z), .011, h, metal)
    shade((x, h, z), .2, .14, .26, color, strength)


def wall_with_hole(axis, at, span, hole, mat, thick=.2):
    """Tường có một ô cửa. axis 'z': tường sau (span theo x); 'x': tường bên (span theo z). hole = (từ, tới, bậu, đỉnh)"""
    a, b_ = span
    h0, h1, y0, y1 = hole

    def piece(u0, u1, v0, v1):
        if u1 - u0 < .001 or v1 - v0 < .001:
            return
        c, s = ((u0 + u1) / 2, (v0 + v1) / 2), (u1 - u0, v1 - v0)
        if axis == 'z':
            box('wall', (c[0], c[1], at), (s[0], s[1], thick), mat)
        else:
            box('wall', (at, c[1], c[0]), (thick, s[1], s[0]), mat)
    piece(a, h0, 0, H)
    piece(h1, b_, 0, H)
    piece(h0, h1, 0, y0)
    piece(h0, h1, y1, H)


def window_frame(axis, at, hole, mat, cols=2, rows=(), bar=.05):
    h0, h1, y0, y1 = hole
    items = [((h0 + (h1 - h0) * i / cols), (y0 + y1) / 2, bar, y1 - y0) for i in range(cols + 1)]
    items += [((h0 + h1) / 2, y, h1 - h0, bar) for y in (y0, y1, *rows)]
    for u, v, su, sv in items:
        if axis == 'z':
            box('frame', (u, v, at), (su, sv, .06 if su < sv else .052), mat)
        else:
            box('frame', (at, v, u), (.06 if su < sv else .052, sv, su), mat)


def shell(back, floor, side=None, back_hole=None, left_hole=(-1.4, 1.8, .7, 2.45), ceiling=(.86, .85, .82), trim=(.85, .84, .8)):
    """Vỏ phòng: sàn, trần, bốn tường, chân tường. Cửa sổ bên trái luôn có để lấy sáng như phòng gốc."""
    side = side or back
    W, D = R - L + .4, F - B + .4
    cz = (F + B) / 2
    box('floor', (0, -.05, cz), (W, .1, D), floor)
    box('ceiling', (0, H + .05, cz), (W, .1, D), flat('ceiling', ceiling, .9))
    tr = flat('trim', trim, .45)
    if back_hole:
        wall_with_hole('z', B - .1, (L - .2, R + .2), back_hole, back)
    else:
        box('wall', (0, H / 2, B - .1), (W, H, .2), back)
    box('wall', (0, H / 2, F + .1), (W, H, .2), side)
    box('wall', (R + .1, H / 2, cz), (.2, H, D), side)
    wall_with_hole('x', L - .1, (B - .2, F + .2), left_hole, side)
    window_frame('x', L - .08, left_hole, tr, cols=3)
    box('skirt', (0, .05, B + .008), (R - L, .1, .016), tr)
    box('skirt', (R - .008, .05, cz), (.016, .1, F - B), tr)
    return tr


def rug(c, size, mat, rot=0.0):
    soft(box('rug', (c[0], .008, c[1]), (size[0], .016, size[1]), mat, rot=rot), .006, 2)


def sky(name, strength, rot=0.0, seen=None):
    """Ảnh trời làm nguồn sáng qua cửa sổ; seen: độ sáng riêng cho phần máy quay nhìn thấy"""
    w = bpy.data.worlds.new('sky')
    bpy.context.scene.world = w
    w.use_nodes = True
    n, ln = w.node_tree.nodes, w.node_tree.links
    tc, mp, env = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeMapping'), n.new('ShaderNodeTexEnvironment')
    mp.inputs['Rotation'].default_value[2] = rot
    env.image = bpy.data.images.load(f'{kit.RAW}/skies/{name}.hdr')
    ln.new(tc.outputs['Generated'], mp.inputs['Vector'])
    ln.new(mp.outputs['Vector'], env.inputs['Vector'])
    bg = n['Background']
    ln.new(env.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = strength
    if seen is not None:
        lp, mix = n.new('ShaderNodeLightPath'), n.new('ShaderNodeMix')
        mix.inputs['A'].default_value, mix.inputs['B'].default_value = strength, seen
        ln.new(lp.outputs['Is Camera Ray'], mix.inputs['Factor'])
        ln.new(mix.outputs['Result'], bg.inputs['Strength'])


BOOKS = [(.42, .1, .07), (.08, .16, .28), (.1, .24, .17), (.62, .42, .16), (.75, .68, .55), (.28, .12, .2), (.16, .3, .36), (.5, .2, .1), (.82, .8, .74), (.13, .13, .15)]


def books(x0, x1, y, z, rng, mats, max_h=.27):
    """Một dãy sách gáy quay ra ngoài, cao thấp dày mỏng khác nhau"""
    x = x0
    while x < x1 - .02:
        w, h, d = rng.uniform(.016, .042), rng.uniform(.65, 1) * max_h, rng.uniform(.15, .2)
        if x + w > x1:
            break
        soft(box('book', (x + w / 2, y + h / 2, z - .02 + rng.uniform(-.008, .008)), (w - .0015, h, d), rng.choice(mats)), .003, 1)
        x += w


def painting(x, y, w, h, frame, bg, shapes):
    """Tranh trừu tượng đơn giản: nền phẳng và vài mảng tròn, chữ nhật"""
    box('pframe', (x, y, B + .015), (w + .05, h + .05, .03), frame)
    box('canvas', (x, y, B + .032), (w, h, .004), flat('canvas', bg, .85))
    for i, (kind, u, v, a, b_, color) in enumerate(shapes):
        m = flat(f'art{i}', color, .85)
        cz = B + .036 + i * .0012
        if kind == 'disc':
            o = cylinder((x + u * w, y + v * h, cz), a * w, .001, m)
            o.rotation_euler.x = math.pi / 2
        else:
            box('art', (x + u * w, y + v * h, cz), (a * w, b_ * h, .001), m)


# ---------- bốn phòng ----------

def garden():
    """Phòng vườn: tường trắng, mảng kính lớn nhìn ra vườn ngay sau lưng thân chủ, nhiều cây xanh, sofa vải be"""
    wall = surface('wall', 'painted_plaster_wall', 1.8, tint=(.86, .85, .8), grain=.25)
    oak = surface('floor', 'oak_wood_planks', 1.8, sat=.8)
    hole = (-1.75, 2.45, .5, 2.4)
    tr = shell(wall, oak, back_hole=hole)
    window_frame('z', B - .06, hole, flat('wf', (.8, .79, .75), .4), cols=4, rows=(2.0,), bar=.045)
    box('ledge', ((hole[0] + hole[1]) / 2, hole[2] - .01, B + .06), (hole[1] - hole[0] + .12, .04, .24), tr)
    white = sheer('sheer', (.92, .91, .87), .5)
    curtain(-2.35, -1.6, .03, 2.62, B + .22, white, folds=8)
    curtain(2.3, 3.05, .03, 2.62, B + .22, white, folds=8)
    rail = flat('rail', (.5, .36, .2), .4)
    o = cylinder((.35, 2.64, B + .22), .012, 5.6, rail)
    o.rotation_euler.y = math.pi / 2
    linen = surface('linen', 'poly_wool_herringbone', .35, tint=(.72, .64, .52), grain=.6)
    sofa(linen, flat('leg', (.42, .27, .14), .5))
    pillow(.62, -.2, surface('sage', 'poly_wool_herringbone', .3, tint=(.3, .42, .28), grain=.6), turn=-.15)
    pillow(-.78, -.2, surface('cream', 'poly_wool_herringbone', .3, tint=(.86, .82, .72), grain=.5), turn=.2, size=.38)
    asset('potted_plant_01', (1.95, 0, -2.0), scale=1.1)
    asset('potted_plant_02', (-1.15, 0, -2.1), rot=.8, scale=1.05)
    for x, r, s in ((-.55, .2, 1.1), (1.35, 1.4, 1.0), (1.62, 2.6, .85)):
        asset('potted_plant_04', (x, hole[2] + .01, B + .07), rot=r, scale=s)
    asset('side_table_01', (-1.02, 0, -1.35), rot=.15, scale=.95)
    asset('tea_set_01', (-1.02, .525, -1.35), rot=.4, scale=.5)
    rug((.2, -.2), (3.0, 2.3), surface('rug', 'poly_wool_herringbone', .5, tint=(.8, .76, .67), grain=.6), rot=-.1)
    sky('roof_garden', 2.0, rot=math.pi * 1.25, seen=1.7)
    # Nắng nhẹ xiên qua cửa sổ trái, đủ tạo vệt sáng trên sàn mà không chói lên sofa
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy, sun.angle, sun.color = 4, math.radians(3), (1, .93, .82)
    o = bpy.data.objects.new('sun', sun)
    o.rotation_euler = V(.8, -.75, .25).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(o)
    lamp('AREA', (-2.9, 1.7, .4), (1, .97, .92), 70, 2.2, (.2, .9, -1.6))
    return 1.4


def library():
    """Góc thư viện: kệ sách kín tường, tường xanh rêu đậm, đèn cây ấm, sofa xanh cổ vịt"""
    rng = random.Random(11)
    wall = surface('wall', 'painted_plaster_wall', 1.8, tint=(.17, .25, .2), grain=.3)
    floor = surface('floor', 'herringbone_parquet', 1.6)
    shell(wall, floor, trim=(.16, .23, .19), ceiling=(.8, .77, .7))
    wood = surface('shelfwood', 'oak_wood_planks', 1.4, tint=(.42, .25, .13), grain=.8)
    mats = [flat(f'book{i}', c, .65) for i, c in enumerate(BOOKS)]
    x0, x1, depth, z = -1.75, 2.85, .3, B + .16
    cols, tops = 5, [.42, .8, 1.16, 1.52, 1.88, 2.24]
    w = (x1 - x0) / cols
    box('shelfback', ((x0 + x1) / 2, 1.18, B + .012), (x1 - x0, 2.36, .02), wood)
    for i in range(cols + 1):
        box('upright', (x0 + i * w, 1.18, z), (.035, 2.36, depth), wood)
    for y in (.06, *tops, 2.36):
        box('shelf', ((x0 + x1) / 2, y, z), (x1 - x0 + .03, .028, depth - .012), wood)
    for i in range(cols):
        for j, y in enumerate((.06, *tops[:-1])):
            a, b_ = x0 + i * w + .03, x0 + (i + 1) * w - .03
            y += .014
            kind = (i * 7 + j * 5) % 6
            if kind == 0:
                books(a, a + w * .5, y, z, rng, mats)
                asset(('ceramic_vase_01', 'ceramic_vase_03', 'brass_vase_01')[(i + j) % 3], (b_ - .16, y, z), scale=(.62, .65, .42)[(i + j) % 3])
            elif kind == 3:
                books(a + w * .38, b_, y, z, rng, mats)
                asset('potted_plant_04', (a + .15, y, z), rot=i, scale=.95)
            elif kind == 5:
                books(a, a + w * .66, y, z, rng, mats)
                for k in range(4):
                    soft(box('stack', (b_ - .13, y + .017 + k * .034, z), (.2 - k * .012, .032, .16), rng.choice(mats), rot=rng.uniform(-.12, .12)), .003, 1)
            else:
                books(a, b_ - rng.uniform(0, .1), y, z, rng, mats)
    teal = surface('teal', 'poly_wool_herringbone', .35, tint=(.07, .2, .23), grain=.5)
    sofa(teal, flat('leg', (.25, .15, .08), .5), seats=2, width=1.85)
    pillow(.6, -.2, surface('mustard', 'poly_wool_herringbone', .3, tint=(.68, .42, .1), grain=.6), turn=-.2)
    floor_lamp(-.86, -1.98, strength=4.5)
    asset('side_table_tall_01', (1.68, 0, -1.7), scale=.8)
    asset('potted_plant_04', (1.68, .61, -1.7), scale=1.1)
    rug((.2, -.2), (3.0, 2.3), surface('rug', 'poly_wool_herringbone', .5, tint=(.45, .2, .13), grain=.7), rot=-.1)
    sky('residential_garden', 1.2)
    # Dải đèn ấm giấu dưới nẹp trên cùng của kệ
    for x in (-.8, .55, 1.9):
        lamp('AREA', (x, 2.55, -1.95), (1, .78, .52), 9, .5, (x, 1.1, B))
    lamp('AREA', (-2.9, 1.7, .4), (1, .95, .88), 75, 2.2, (.2, .9, -1.6))
    return 1.25


def school():
    """Phòng tham vấn học đường: tường xanh nhạt hai tông, bảng ghim lời nhắn, tủ thấp, sofa vàng cam, sáng đều"""
    kit.DADO = 1.05
    wall = surface('wall', 'painted_plaster_wall', 1.8, tint=(.86, .89, .87), low_tint=(.36, .56, .6), grain=.25)
    floor = surface('floor', 'laminate_floor_02', 1.7)
    tr = shell(wall, floor)
    box('dado', (0, 1.05, B + .006), (R - L, .03, .012), tr)
    wood = flat('boardwood', (.6, .42, .24), .5)
    cork = surface('cork', 'poly_wool_herringbone', .12, tint=(.66, .47, .28), grain=.7)
    ink = flat('ink', (.05, .1, .2), .7)
    white = flat('paperw', (.93, .92, .88), .85)
    # Bảng ghim lệch trái, nhìn thấy trọn bên cạnh đầu thân chủ
    bx, by, bw, bh = -.66, 1.53, 1.2, .8
    box('boardframe', (bx, by, B + .016), (bw + .07, bh + .07, .032), wood)
    box('board', (bx, by, B + .034), (bw, bh, .006), cork)
    text('GÓC LẮNG NGHE', (bx, by + bh / 2 - .1, B + .042), .085, flat('title', (.95, .94, .9), .8))
    notes = [((.95, .78, .3), 'Lắng nghe'), ((.55, .8, .66), 'Tôn trọng'), ((.95, .58, .5), 'Bảo mật'), ((.6, .76, .92), 'Thấu cảm'), ((.88, .7, .88), 'Kiên nhẫn'), ((.96, .93, .82), 'An toàn')]
    for i, (color, word) in enumerate(notes):
        x, y = bx + (i % 3 - 1) * .39, by + .06 - (i // 3) * .29
        tilt = (-.05, .04, -.02, .05, -.04, .03)[i]
        o = box('note', (x, y, B + .042), (.31, .23, .003), flat(f'note{i}', color, .85))
        o.rotation_euler.y = tilt
        t = text(word, (x, y, B + .046), .056, ink)
        t.rotation_euler.y = tilt
        cylinder((x, y + .095, B + .05), .009, .012, flat('pin', (.75, .12, .1), .3)).rotation_euler.x = math.pi / 2
    # Bên phải: tranh và kệ treo có sách, chậu cây
    painting(1.2, 1.66, .52, .66, wood, (.9, .86, .76), [('disc', .12, .16, .2, 0, (.93, .6, .25)), ('rect', 0, -.32, 1, .36, (.2, .42, .42)), ('disc', -.24, -.12, .24, 0, (.35, .56, .5))])
    box('wallshelf', (2.0, 1.42, B + .11), (.95, .03, .2), wood)
    rng = random.Random(4)
    mats = [flat(f'sb{i}', c, .6) for i, c in enumerate([(.9, .5, .2), (.2, .5, .6), (.85, .8, .7), (.75, .25, .22), (.35, .6, .4), (.2, .3, .5)])]
    books(1.6, 2.05, 1.435, B + .12, rng, mats, .24)
    asset('potted_plant_04', (2.27, 1.435, B + .12), scale=1.05)
    asset('wall_clock', (.36, 2.3, B + .02), scale=1.0)
    cab = flat('cab', (.82, .8, .74), .5)
    soft(box('cabinet', (-1.05, .4, B + .24), (1.2, .74, .42), cab), .012, 2)
    for k in (-1, 1):
        soft(box('door', (-1.05 + k * .295, .4, B + .455), (.57, .66, .018), flat('cabdoor', (.9, .88, .82), .45)), .006, 2)
        box('knob', (-1.05 + k * .05, .45, B + .47), (.018, .09, .018), wood)
    asset('potted_plant_02', (-1.3, .77, B + .25), rot=.5, scale=.55)
    soft(box('tissue', (-.72, .82, B + .28), (.24, .1, .13), flat('tissue', (.55, .74, .78), .6)), .01, 2)
    soft(box('tissue2', (-.72, .89, B + .28), (.1, .07, .012), white), .004, 2)
    asset('potted_plant_01', (2.35, 0, -1.95), scale=1.0)
    amber = surface('amber', 'poly_wool_herringbone', .35, tint=(.74, .4, .13), grain=.5)
    sofa(amber, flat('leg', (.55, .38, .2), .5))
    pillow(.68, -.2, surface('pw', 'poly_wool_herringbone', .3, tint=(.85, .83, .76), grain=.5), turn=-.15)
    rug((.2, -.2), (3.0, 2.3), surface('rug', 'poly_wool_herringbone', .5, tint=(.42, .55, .56), grain=.6), rot=-.1)
    sky('suburban_garden', 1.6)
    # Đèn trần ánh sáng trắng dịu
    for x in (-1.4, 1.4):
        for z in (-1.0, 1.8):
            box('panel', (x, H - .008, z), (1.15, .016, .3), flat('panel', (1, 1, 1), .5, emit=(1, .98, .94), strength=5))
    lamp('AREA', (-2.9, 1.7, .4), (1, .98, .95), 60, 2.2, (.2, .9, -1.6))
    return 1.4


def evening():
    """Buổi tối ấm cúng: tường gạch sơn, cửa sổ nhìn ra phố lên đèn, dây đèn nhỏ, sofa da tối"""
    brick = surface('wall', 'brick_wall_006', 1.9, tint=(.62, .4, .3), grain=.9)
    side = surface('side', 'painted_plaster_wall', 1.8, tint=(.52, .36, .28), grain=.3)
    floor = surface('floor', 'diagonal_parquet', 1.6, sat=.9)
    hole = (-1.55, -.1, .8, 2.25)
    dark = flat('darkframe', (.05, .045, .04), .4)
    shell(brick, floor, side=side, back_hole=hole, trim=(.2, .12, .08), ceiling=(.6, .52, .44))
    window_frame('z', B - .06, hole, dark, cols=3, rows=(1.75,), bar=.035)
    walnut = surface('walnut', 'oak_wood_planks', 1.4, tint=(.32, .18, .1), grain=.8)
    box('ledge', ((hole[0] + hole[1]) / 2, hole[2] - .015, B + .06), (hole[1] - hole[0] + .1, .04, .24), walnut)
    asset('potted_plant_04', (-1.3, .815, B + .08), scale=1.1)
    # Nến trên bậu cửa
    for x, h in ((-.38, .12), (-.5, .08)):
        cylinder((x, .81 + h / 2, B + .08), .03, h, flat('wax', (.9, .82, .66), .6, emit=(1, .5, .16), strength=.7))
        lamp('POINT', (x, .84 + h, B + .08), (1, .55, .2), .8, .01)
    curtain(-2.1, -1.5, .03, 2.55, B + .18, sheer('velvet', (.3, .1, .07), .1), folds=6)
    # Dây đèn võng dọc tường
    bulb = flat('bulb', (1, .8, .5), .4, emit=(1, .62, .26), strength=28)
    wire = flat('wire', (.03, .03, .03), .6)
    last = None
    for i in range(34):
        x = -1.9 + i * .145
        y = 2.52 - .17 * abs(math.sin((x + 1.9) / 1.6 * math.pi))
        if last:
            p, q = V(last[0], last[1], B + .05), V(x, y, B + .05)
            bpy.ops.mesh.primitive_cylinder_add(radius=.003, depth=(q - p).length, location=(p + q) / 2)
            o = bpy.context.object
            o.rotation_euler = (q - p).to_track_quat('Z', 'Y').to_euler()
            o.data.materials.append(wire)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.013, location=V(x, y - .022, B + .05))
        bpy.context.object.data.materials.append(bulb)
        last = (x, y)
    # Kệ treo và tranh bên phải
    rng = random.Random(8)
    mats = [flat(f'eb{i}', c, .65) for i, c in enumerate(BOOKS)]
    for y in (1.3, 1.72):
        box('wallshelf', (1.75, y, B + .11), (1.25, .035, .21), walnut)
    books(1.18, 1.72, 1.32, B + .12, rng, mats, .25)
    asset('ceramic_vase_01', (1.95, 1.318, B + .11), scale=.62)
    asset('mantel_clock_01', (1.42, 1.738, B + .11), scale=.75)
    books(1.75, 2.1, 1.738, B + .12, rng, mats, .25)
    asset('potted_plant_04', (2.24, 1.738, B + .11), rot=1.0, scale=1.0)
    leather = surface('leather', 'poly_wool_herringbone', 3.0, tint=(.2, .085, .04), grain=.12, rough_mul=.55)
    sofa(leather, dark, seats=2, width=1.9)
    pillow(.62, -.2, surface('rust', 'poly_wool_herringbone', .3, tint=(.75, .6, .42), grain=.6), turn=-.2)
    floor_lamp(1.72, -1.95, strength=6)
    asset('side_table_01', (-1.0, 0, -1.4), rot=.15, scale=.95)
    asset('tea_set_01', (-1.0, .525, -1.4), rot=.4, scale=.5)
    rug((.2, -.2), (3.0, 2.3), surface('rug', 'poly_wool_herringbone', .5, tint=(.4, .3, .22), grain=.7), rot=-.1)
    sky('modern_buildings_night', .03, rot=math.pi * .75, seen=1.2)
    lamp('AREA', (-2.6, 2.2, .8), (1, .8, .6), 60, 1.8, (.2, .9, -1.6))
    return 1.25


ROOMS = dict(garden=garden, library=library, school=school, evening=evening)


def main():
    os.makedirs(kit.OUT, exist_ok=True)
    for name, build in ROOMS.items():
        if kit.ONLY and name not in kit.ONLY:
            continue
        kit.reset()
        kit.CACHE.clear()
        kit.FONT = bpy.data.fonts.load(os.path.join(os.path.dirname(bpy.app.binary_path), f'{bpy.app.version[0]}.{bpy.app.version[1]}', 'datafiles', 'fonts', 'Inter.woff2'), check_existing=True)
        kit.EXPOSURE = build()
        body = kit.stand_in(PLACE)
        kit.setup_render()
        # Đèn phố và bóng đèn nhỏ tạo đốm sáng nhiễu trong đầu dò, chặn bớt
        bpy.context.scene.cycles.sample_clamp_direct = 60
        # Đã khử nhiễu bằng OpenImageDenoise nên không cần nhiều mẫu như ảnh lớp học; máy không có GPU vẫn dựng được
        kit.SAMPLES, kit.PLATE_W, kit.PLATE_H = 72, 2400, round(2400 * kit.PLATE_H / kit.PLATE_W)
        kit.render_plate(name, PLACE)
        kit.render_probe(name, PLACE, body)


if __name__ == '__main__':
    main()
