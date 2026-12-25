"""Dựng nhân vật học sinh cho phần Tình huống sư phạm bằng Blender và MPFB (MakeHuman Plugin For Blender).

Thân người, da, tóc, mắt, lông mày, quần áo lấy từ gói "MakeHuman system assets" (CC0).
Biểu cảm khuôn mặt ARKit (faceunits01) và khẩu hình (visemes01) lấy từ kho extra-targets (CC0).
Đồng phục: áo và quần dài của gói CC0 được tách vùng rồi tô lại màu đồng phục, giữ sắc độ nếp vải của ảnh gốc,
áo sơ vin; khăn quàng đỏ dựng bằng lưới riêng, hai dải bám theo mặt áo.
Khuôn mặt làm mềm bằng các target của MakeHuman (bảng STYLE) để học sinh dễ nhìn, không rơi vào vùng "gần giống người";
da tô thêm má ửng hồng, lông mày và mép tóc cắt theo ngưỡng thấp cho dày, mềm.

Dùng (từ thư mục apps/web):
  <blender> -b --python tools/blender/build-students.py -- public/3d [k2m k2f ...]

Dựng xong thì chạy tiếp tools/retouch-characters.py để có khăn quàng, lông mày và màu mũi như bản đang dùng.

Cần Blender 5.2 LTS đã cài MPFB 2.0.18 và các gói tài sản trên (xem COPYRIGHT.md mục 3).
Chỉ chạy trên máy dựng. Ứng dụng web chỉ nạp tệp .glb.gz đã xuất ra.
"""
import colorsys
import gzip
import math
import os
import shutil
import sys
import tempfile

import bpy
import bmesh
from mathutils import Matrix, Vector

from bl_ext.user_default.mpfb.services.exportservice import ExportService
from bl_ext.user_default.mpfb.services.faceservice import FaceService
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.locationservice import LocationService
from bl_ext.user_default.mpfb.services.targetservice import TargetService

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(ARGS[0] if ARGS else '.')
ONLY = set(ARGS[1:])
DATA = LocationService.get_user_data()
SYSTEM_TARGETS = LocationService.get_mpfb_data('targets')


def asset(kind, name, ext='mhclo'):
    return os.path.join(DATA, kind, name, f'{name}.{ext}')


def age_value(years):
    """Thanh tuổi của MakeHuman: 0 là 1 tuổi, 0.1875 là 11 tuổi, 0.5 là 25 tuổi, 1 là 90 tuổi."""
    if years < 11:
        return (years - 1) / 10 * .1875
    if years < 25:
        return .1875 + (years - 11) / 14 * .3125
    return .5 + (years - 25) / 65 * .5


WHITE, NAVY, DARK = (.86, .86, .83), (.018, .026, .062), (.05, .055, .07)
# Mỗi học sinh: giới tính, tuổi, tóc, lông mày, đồng phục.
# top_of(h, s, v) cho biết điểm ảnh của bộ quần áo gốc thuộc áo (True) hay quần, váy (False).
SUITS = {
    # Áo phông và quần jean là hai mảnh lưới riêng: chia theo màu từng mảnh
    'boy': ('male_casualsuit06', lambda h, s, v: not (.5 < h < .7 and s > .18)),
    # Không dùng chân váy: ở tư thế ngồi, váy liền bám theo hai đùi bị kéo nhọn xuống giữa hai chân.
    # Quần jean nữ (female_casualsuit01) có lỗ rách thật trên lưới, nên nữ cũng mặc bộ áo quần của nam, khớp theo dáng người.
    'girl': ('male_casualsuit06', lambda h, s, v: not (.5 < h < .7 and s > .18)),
}
CAST = {
    'k1m': dict(male=True, years=8, hair='short02', brows='eyebrow001', suit='boy', scarf=True),
    'k1f': dict(male=False, years=8, hair='ponytail01', brows='eyebrow010', suit='girl', scarf=True),
    'k2m': dict(male=True, years=13, hair='short02', brows='eyebrow001', suit='boy', scarf=False),
    'k2f': dict(male=False, years=13, hair='long01', brows='eyebrow010', suit='girl', scarf=False),
    'k3m': dict(male=True, years=16, hair='short02', brows='eyebrow002', suit='boy', scarf=False),
    'k3f': dict(male=False, years=16, hair='long01', brows='eyebrow010', suit='girl', scarf=False),
}
HAIR_COLOR = (.035, .028, .024)

# Hơi hoạt hình hóa khuôn mặt: mắt to và mở hơn, má đầy, cằm và gò má mềm, đầu tròn và lớn hơn một chút.
# Khuôn mặt người thật hóa chưa đủ chi tiết dễ rơi vào vùng "gần giống người" gây sợ; nét mềm của tuổi học trò thì dễ nhìn.
# Mức áp dụng giảm dần theo tuổi: tiểu học rõ nhất, THPT nhẹ nhất. Đường dẫn tính từ thư mục targets của MPFB.
STYLE = {
    # Mắt chỉ to hơn vừa phải: mắt quá to và mở rộng lộ nhiều lòng trắng, trông như đang nhìn trừng trừng
    'eyes/l-eye-scale-incr': .28, 'eyes/r-eye-scale-incr': .28,
    'eyes/l-eye-height2-incr': .12, 'eyes/r-eye-height2-incr': .12,
    'cheek/l-cheek-volume-incr': .2, 'cheek/r-cheek-volume-incr': .2,
    'cheek/l-cheek-bones-decr': .35, 'cheek/r-cheek-bones-decr': .35,
    'chin/chin-width-decr': .25, 'chin/chin-prominent-decr': .25,
    'head/head-round': .4, 'head/head-fat-incr': .2,
    'head/head-scale-horiz-incr': .12, 'head/head-scale-vert-incr': .12, 'head/head-scale-depth-incr': .12,
    'nose/nose-flaring-decr': .3,
}


def reset():
    # Không dùng read_factory_settings vì lệnh đó tắt luôn phần mở rộng MPFB
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.armatures, bpy.data.node_groups):
        for item in list(coll):
            if item.users == 0:
                coll.remove(item)


def objects_of(basemesh):
    rig = basemesh.parent
    return [o for o in bpy.data.objects if o == basemesh or o.parent in (basemesh, rig) or o == rig]


def child_by(basemesh, needle):
    for o in objects_of(basemesh):
        if o.type == 'MESH' and needle in o.name.lower():
            return o
    return None


def principled(name, color, rough=.8, normal_img=None, base_img=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    if base_img:
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = base_img
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = 0
    if normal_img:
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = normal_img
        tex.image.colorspace_settings.name = 'Non-Color'
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(tex.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def first_image(mat, hint):
    if not mat or not mat.use_nodes:
        return None
    for n in mat.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image and hint in n.image.name.lower():
            return n.image
    return None


def blur(a, r):
    """Làm mờ ảnh xám (mảng numpy 2 chiều) bằng ba lượt lọc hộp, gần với lọc Gauss, không cần scipy"""
    import numpy as np
    for _ in range(3):
        for axis in (0, 1):
            pad = [(0, 0), (0, 0)]
            pad[axis] = (r + 1, r)
            c = np.cumsum(np.pad(a, pad, mode='edge'), axis=axis)
            a = (np.take(c, range(2 * r + 1, c.shape[axis]), axis=axis) - np.take(c, range(0, c.shape[axis] - 2 * r - 1), axis=axis)) / (2 * r + 1)
    return a


def shaded_fabric(src, color, name):
    """Ảnh vải mới mang màu đồng phục nhưng giữ sắc độ của ảnh gốc: nếp gấp, đường may, bóng đổ trong nếp vải.
    Lấy độ sáng chia cho độ sáng trung bình vùng lân cận nên màu nền của bộ đồ gốc (áo xám, quần jean xanh) không ảnh hưởng."""
    import numpy as np
    w, h = src.size
    px = np.empty(w * h * 4, np.float32)
    src.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    lum = px[..., :3] @ np.array([.3, .59, .11], np.float32)
    # Làm mờ nhẹ trước để xoá nét mảnh (chữ, logo in trên áo gốc), chỉ giữ mảng sáng tối rộng của nếp vải
    lum = blur(lum, max(2, w // 300))
    shade = np.clip(lum / np.maximum(blur(lum, max(8, w // 40)), 1e-3), .6, 1.25)
    # Nếp vải trên áo trắng nhạt hơn trên quần tối màu, nếu không áo trông bẩn
    shade = 1 + (shade - 1) * (.75 if sum(color) > 1.5 else 1.1)
    out = bpy.data.images.new(name, w, h)
    rgb = np.clip(shade[..., None] * np.array(color, np.float32), 0, 1)
    # Màu đồng phục khai báo ở không gian tuyến tính, còn ảnh 8 bit lưu theo sRGB
    rgb = np.where(rgb <= .0031308, rgb * 12.92, 1.055 * np.power(rgb, 1 / 2.4) - .055)
    out.pixels.foreach_set(np.concatenate([rgb, np.ones((h, w, 1), np.float32)], axis=2).ravel())
    out.pack()
    return out


def recolor_uniform(clothes, top_of, waist_z, belt_z):
    """Tách bộ quần áo gốc thành áo và quần (hoặc váy) theo màu ảnh tại tâm từng mặt, rồi gán màu đồng phục.
    Giữ ảnh pháp tuyến và sắc độ của ảnh gốc để còn nếp vải. Áo sơ vin: phần vạt áo dưới thắt lưng tô màu quần,
    vì ở tư thế ngồi vạt áo bị hai đùi kéo thành mép răng cưa."""
    src = clothes.active_material
    diffuse = first_image(src, 'diffuse') or first_image(src, '')
    normal = first_image(src, 'normal')
    w, h = diffuse.size
    px = list(diffuse.pixels)
    top = principled('uniform_top', WHITE, .8, normal, shaded_fabric(diffuse, WHITE, 'uniform_top'))
    bottom = principled('uniform_bottom', NAVY, .74, normal, shaded_fabric(diffuse, NAVY, 'uniform_bottom'))
    clothes.data.materials.clear()
    clothes.data.materials.append(top)
    clothes.data.materials.append(bottom)
    if top_of is None:
        for poly in clothes.data.polygons:
            poly.material_index = 0 if poly.center.z > waist_z else 1
        return
    # Bỏ phiếu theo từng mảnh vải liền khối: chỉ khâu, miếng vá trên ảnh không làm lẫn áo với quần
    uv = clothes.data.uv_layers.active.data
    bm = bmesh.new()
    bm.from_mesh(clothes.data)
    bm.faces.ensure_lookup_table()
    seen = set()
    for face in bm.faces:
        if face.index in seen:
            continue
        island, stack = [], [face]
        seen.add(face.index)
        while stack:
            f = stack.pop()
            island.append(f.index)
            for e in f.edges:
                for g in e.link_faces:
                    if g.index not in seen:
                        seen.add(g.index)
                        stack.append(g)
        votes = 0
        for fi in island:
            poly = clothes.data.polygons[fi]
            if top_of == 'height':
                votes += 1 if poly.center.z > waist_z else -1
                continue
            u = sum(uv[i].uv[0] for i in poly.loop_indices) / poly.loop_total
            v = sum(uv[i].uv[1] for i in poly.loop_indices) / poly.loop_total
            x, y = min(w - 1, max(0, int(u * w))), min(h - 1, max(0, int(v * h)))
            k = (y * w + x) * 4
            votes += 1 if top_of(*colorsys.rgb_to_hsv(px[k], px[k + 1], px[k + 2])) else -1
        for fi in island:
            clothes.data.polygons[fi].material_index = 0 if votes >= 0 else 1
    # Mảnh vụn nhỏ ở ống quần (chỉ khâu, nếp gấu) và vạt áo dưới thắt lưng (áo sơ vin) luôn thuộc quần
    for poly in clothes.data.polygons:
        if poly.center.z < waist_z * .75 or poly.center.z < belt_z:
            poly.material_index = 1
    bm.free()


def add_scarf(basemesh, rig, height, clothes):
    """Khăn quàng đỏ: dải vải mỏng ôm theo cổ áo, nút thắt nhỏ dưới cằm, hai dải buông chéo trước ngực
    bám theo mặt ngực (không chĩa thẳng như hai tấm bìa). Gắn vào xương cổ, cột sống bằng trọng số skin
    để đi theo khi nhân vật cúi, quay đầu, thở."""
    neck = 'neck01'
    base = rig.matrix_world @ rig.data.bones[neck].head_local
    mw = basemesh.matrix_world
    # Lưới đã áp các khóa dáng người (tuổi, giới tính); v.co của lưới gốc vẫn là dáng người lớn mặc định
    ev = basemesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
    body = [mw @ v.co for v in ev.to_mesh().vertices]
    ev.to_mesh_clear()
    near = [c for c in body if abs(c.z - base.z) < .012 and abs(c.x - base.x) < .03 and c.y < base.y]
    y_front = min(c.y for c in near)

    ec = clothes.evaluated_get(bpy.context.evaluated_depsgraph_get())
    shirt = [clothes.matrix_world @ v.co for v in ec.to_mesh().vertices]
    ec.to_mesh_clear()

    def chest_y(x, z):
        """Mặt trước của áo tại độ cao z (phía trước là -y): dải khăn nằm trên mặt áo, không chìm vào trong"""
        pts = [c.y for c in shirt if abs(c.z - z) < .01 and abs(c.x - x) < .015 and c.y < base.y]
        return (min(pts) if pts else y_front - .012) - .004

    k = height / 1.3
    mesh = bpy.data.meshes.new('scarf')
    bm = bmesh.new()
    # Vòng khăn sát cổ áo, không phồng ra sau gáy
    ry = abs(y_front - base.y) * 1.1
    rx = ry * 1.04
    z0 = base.z - .014 * k
    ring = []
    n = 32
    for i in range(n + 1):
        a = math.pi * 2 * i / n
        x, y = math.sin(a) * rx, -math.cos(a) * ry
        # Phía trước buông thấp xuống ngực; sau gáy nằm thấp, khuất dưới cổ áo, không nhô lên sau vai
        dz = .022 * k * max(math.cos(a), 0) - .02 * k * max(-math.cos(a), 0)
        # Mép trong ôm sát cổ, mép ngoài hạ xuống và toả nhẹ: dải vải nằm nghiêng trên cổ áo
        # Chỉ phía trước toả rộng; hai bên và sau gáy dải khăn hẹp, nằm khuất trong cổ áo
        fan = max(math.cos(a), 0)
        ring.append((bm.verts.new((base.x + x, base.y + y, z0 - dz + .01 * k)),
                     bm.verts.new((base.x + x * (1.02 + .1 * fan), base.y + y * (1.02 + .08 * fan), z0 - dz - (.003 + .004 * fan) * k))))
    for i in range(n):
        bm.faces.new((ring[i][0], ring[i + 1][0], ring[i + 1][1], ring[i][1]))
    knot = Vector((base.x, base.y - ry * 1.12, z0 - .028 * k))
    # Hai dải khăn: mỗi dải 8 đoạn, rộng dần rồi thuôn nhọn ở đuôi, hơi cong ra ngoài và ôm theo ngực
    for side in (-1, 1):
        rows = []
        for j in range(9):
            t = j / 8
            z = knot.z - .006 * k - t * .15 * k
            cx = knot.x + side * (.01 + t * .036 + t * t * .008) * k
            half = (.011 + .01 * math.sin(min(t, .7) / .7 * math.pi / 2)) * k * (1 - max(0, t - .7) / .3 * .92)
            y = min(chest_y(cx, z), knot.y + .004)
            # Mép dải hơi nghiêng theo hướng buông, không nằm ngang
            lean = side * .008 * k * t
            rows.append((bm.verts.new((cx - half, y, z + lean)), bm.verts.new((cx + half, y, z - lean))))
        for j in range(8):
            bm.faces.new((rows[j][0], rows[j][1], rows[j + 1][1], rows[j + 1][0]))
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=.011 * k,
                              matrix=Matrix.Translation(knot + Vector((0, -.004, 0))) @ Matrix.Diagonal((1.3, .65, 1.05, 1)))
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new('scarf', mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(principled('scarf_red', (.55, .028, .03), .82))
    solid = obj.modifiers.new('solid', 'SOLIDIFY')
    solid.thickness = .0018
    # Vòng khăn theo cổ, hai dải theo ngực
    upper = obj.vertex_groups.new(name=neck)
    chest = obj.vertex_groups.new(name='spine01')
    for v in mesh.vertices:
        w = min(1, max(0, (base.z - .02 * k - v.co.z) / (.06 * k)))
        upper.add([v.index], 1 - w, 'REPLACE')
        chest.add([v.index], w, 'REPLACE')
    obj.parent = rig
    arm = obj.modifiers.new('rig', 'ARMATURE')
    arm.object = rig
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier='solid')
    return obj


def bake_macro_keys(basemesh):
    """Khóa hình $md... là thông số dáng người (tuổi, giới tính, cơ, cân nặng). Nén thẳng vào lưới gốc,
    chỉ giữ biểu cảm và khẩu hình làm morph target trên web."""
    keys = basemesh.data.shape_keys
    if not keys:
        return
    blocks = keys.key_blocks
    basis = blocks[0]
    macro = [k for k in blocks[1:] if k.name.startswith(('$md', 'style-'))]
    n = len(basemesh.data.vertices)
    delta = [Vector((0, 0, 0)) for _ in range(n)]
    for k in macro:
        if k.value == 0:
            continue
        for i in range(n):
            delta[i] += (k.data[i].co - basis.data[i].co) * k.value
    for k in blocks:
        if k.name.startswith(('$md', 'style-')):
            continue
        for i in range(n):
            k.data[i].co += delta[i]
    for k in macro:
        basemesh.shape_key_remove(k)
    for i in range(n):
        basemesh.data.vertices[i].co = basis.data[i].co


def tint_image(img, color, strength=1.0):
    """Tô lại ảnh theo độ sáng: giữ sợi tóc, đổi màu về đen nâu"""
    import numpy as np
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    lum = (px[:, 0] * .3 + px[:, 1] * .59 + px[:, 2] * .11)[:, None]
    target = np.clip(lum / max(lum.mean(), 1e-3), 0, 2.2) * np.array(color, np.float32)
    px[:, :3] = px[:, :3] * (1 - strength) + target * strength
    img.pixels.foreach_set(px.ravel())
    img.update()
    img.pack()


def set_alpha_modes(basemesh):
    """Da, mắt, răng, quần áo đặc hoàn toàn. Tóc, lông mày, lông mi cắt theo ngưỡng (glTF MASK) chứ không pha trộn,
    nếu không trình duyệt xếp lớp sai: mảng tóc sau gáy vẽ đè lên mặt."""
    cut = ('eyebrow', 'eyelash', 'hair', 'short', 'long', 'bob', 'ponytail', 'braid', 'high-poly')
    for o in objects_of(basemesh):
        if o.type != 'MESH':
            continue
        for mat in o.data.materials:
            if not mat or not mat.use_nodes:
                continue
            nt = mat.node_tree
            bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if not bsdf:
                continue
            alpha = bsdf.inputs['Alpha']
            source = alpha.links[0].from_socket if alpha.links else None
            for l in list(alpha.links):
                nt.links.remove(l)
            if any(c in o.name.lower() for c in cut) and source is not None:
                gt = nt.nodes.new('ShaderNodeMath')
                gt.operation = 'GREATER_THAN'
                # Ảnh lông mày, lông mi có viền mờ rộng: ngưỡng cao chỉ giữ lại lõi đậm thành nét kẻ chì mảnh.
                # Tóc để ngưỡng vừa phải cho mép tóc dày, liền hơn.
                name = o.name.lower()
                gt.inputs[1].default_value = .14 if 'eyebrow' in name else .3 if 'eyelash' in name else .45 if 'high-poly' in name else .32
                nt.links.new(source, gt.inputs[0])
                nt.links.new(gt.outputs[0], alpha)
                mat.surface_render_method = 'DITHERED'
            else:
                alpha.default_value = 1.0
                mat.surface_render_method = 'DITHERED'


def fix_eye_image(img):
    """Ảnh mắt nâu của MakeHuman có tròng ngả đỏ và lòng trắng nhiều gân hồng, nhìn như mắt đỏ.
    Đổi tròng sang nâu đen của người Việt, lòng trắng trong và hơi xám."""
    import numpy as np
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    rgb = px[:, :3]
    mx, mn = rgb.max(1), rgb.min(1)
    sat = (mx - mn) / np.maximum(mx, 1e-4)
    lum = rgb @ np.array([.3, .59, .11], np.float32)
    iris = np.clip((sat - .3) / .2, 0, 1)[:, None]
    dark = (np.clip(lum / .35, 0, 1.4)[:, None] * np.array([.16, .1, .065], np.float32))
    clean = np.clip(lum[:, None] * 1.08, 0, .92) * np.array([.97, .97, .99], np.float32)
    px[:, :3] = clean * (1 - iris) + dark * iris
    img.pixels.foreach_set(px.ravel())
    img.update()
    img.pack()


def paint_blush(basemesh, rig, img, strength):
    """Má ửng hồng nhẹ: da trẻ em có vùng má hồng hơn phần còn lại; da một màu đều trông như búp bê nhựa.
    Tìm điểm gò má dưới mỗi mắt trên lưới 3D, rồi tô vào ảnh da tại toạ độ UV của các đỉnh xung quanh."""
    import numpy as np
    ev = basemesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = ev.to_mesh()
    mw = basemesh.matrix_world
    co = np.array([tuple(mw @ v.co) for v in mesh.vertices], np.float32)
    w, h = img.size
    grid = np.zeros((h, w), np.float32)
    uv = mesh.uv_layers.active.data
    loops_of = {}
    for loop in mesh.loops:
        loops_of.setdefault(loop.vertex_index, []).append(loop.index)
    eye_l = rig.matrix_world @ rig.data.bones['eye.L'].head_local
    k = abs(eye_l.x) / .024
    for side in (1, -1):
        ex, ez = eye_l.x * side, eye_l.z
        # Gò má: thấp hơn mắt khoảng 2,4 cm, lệch ra ngoài một chút; lấy đỉnh nhô ra trước nhất (phía trước là -y)
        near = np.where((np.abs(co[:, 0] - (ex + side * .005 * k)) < .006 * k) & (np.abs(co[:, 2] - (ez - .024 * k)) < .006 * k))[0]
        if len(near) == 0:
            continue
        p = co[near[np.argmin(co[near, 1])]]
        r = .017 * k
        d = np.linalg.norm(co - p, axis=1)
        for vi in np.where((d < 2.2 * r) & (co[:, 1] < p[1] + .02 * k))[0]:
            wgt = math.exp(-(d[vi] / r) ** 2)
            for li in loops_of.get(int(vi), []):
                u, v = uv[li].uv
                x, y = min(w - 1, max(0, int(u * w))), min(h - 1, max(0, int(v * h)))
                grid[y, x] = max(grid[y, x], wgt)
    ev.to_mesh_clear()
    if grid.max() <= 0:
        return
    # Các đỉnh nằm thưa trên ảnh: làm mờ để nối thành vệt liền, rồi đưa đỉnh về 1
    grid = blur(grid, max(3, w // 120))
    grid = np.clip(grid / max(grid.max(), 1e-4), 0, 1) ** 1.2 * strength
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    tint = np.array([1.0, .8, .78], np.float32)
    px[..., :3] *= 1 - grid[..., None] * (1 - tint)
    img.pixels.foreach_set(px.ravel())
    img.update()
    img.pack()


def warm_image(img, mul):
    import numpy as np
    px = np.empty(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    px[:, :3] *= np.array(mul, np.float32)
    img.pixels.foreach_set(px.ravel())
    img.update()
    img.pack()


def shrink_images(limit=1024):
    for img in bpy.data.images:
        if img.size[0] > limit:
            img.scale(limit, limit * img.size[1] // img.size[0])


def build(key, spec):
    reset()
    macro = TargetService.get_default_macro_info_dict()
    macro['gender'] = 1.0 if spec['male'] else 0.0
    macro['age'] = age_value(spec['years'])
    macro['muscle'] = .5
    macro['weight'] = .45
    macro['proportions'] = .6
    macro['race'] = {'asian': 1.0, 'african': 0.0, 'caucasian': 0.0}
    basemesh = HumanService.create_human(macro_detail_dict=macro, scale=.1)
    # Nét mặt mềm nạp trước khi gắn khung xương, để xương mắt, đầu khớp với khuôn mặt mới
    soft = 1.0 if spec['years'] < 11 else .8 if spec['years'] < 15 else .6
    for rel, w in STYLE.items():
        path = os.path.join(SYSTEM_TARGETS, rel + '.target.gz')
        TargetService.load_target(basemesh, path, weight=w * soft, name='style-' + rel.replace('/', '-'))
    FaceService.load_targets(basemesh, load_microsoft_visemes=True, load_arkit_faceunits=True)
    skin = 'young_asian_male' if spec['male'] else 'young_asian_female'
    HumanService.set_character_skin(asset('skins', skin, 'mhmat'), basemesh, skin_type='GAMEENGINE')
    rig = HumanService.add_builtin_rig(basemesh, 'default_no_toes')
    # Da ấm hơn bản gốc (ảnh da sáng của MakeHuman), gần màu da người Việt nhưng không ngả cam dưới đèn ấm,
    # kèm má ửng hồng. Làm trước khi mặc quần áo vì quần áo thêm bộ lọc che bớt đỉnh của thân.
    body_img = first_image(basemesh.active_material, 'diffuse') or first_image(basemesh.active_material, '')
    if body_img:
        warm_image(body_img, (.98, .94, .9))
        paint_blush(basemesh, rig, body_img, .5 if spec['years'] < 11 else .38 if spec['years'] < 15 else .28)

    add = lambda kind, name, t: HumanService.add_mhclo_asset(asset(kind, name), basemesh, asset_type=t, subdiv_levels=0, material_type='GAMEENGINE')
    add('eyes', 'high-poly', 'Eyes')
    add('eyebrows', spec['brows'], 'Eyebrows')
    add('eyelashes', 'eyelashes01', 'Eyelashes')
    add('teeth', 'teeth_base', 'Teeth')
    add('tongue', 'tongue01', 'Tongue')
    add('hair', spec['hair'], 'Hair')
    suit, top_of = SUITS[spec['suit']]
    add('clothes', suit, 'Clothes')
    # Giày shoes04 có tất cao cổ xuyên qua ống quần dài, nên cả nam và nữ đều dùng giày da shoes06
    add('clothes', 'shoes06', 'Clothes')

    # Mắt nâu sẫm, tóc đen ánh nâu như học sinh Việt Nam
    eyes = child_by(basemesh, 'high-poly')
    if eyes:
        brown = bpy.data.images.load(asset('eyes', 'materials', 'png').replace('materials.png', 'brown_eye.png'))
        for n in eyes.active_material.node_tree.nodes:
            if n.type == 'TEX_IMAGE':
                n.image = brown
        fix_eye_image(brown)
    hair = child_by(basemesh, spec['hair'])
    if hair:
        img = first_image(hair.active_material, 'diffuse') or first_image(hair.active_material, '')
        if img:
            tint_image(img, HAIR_COLOR)
    bones = rig.data.bones
    recolor_uniform(child_by(basemesh, suit), top_of, bones['spine04'].head_local.z, bones['spine04'].head_local.z)
    if spec['scarf']:
        add_scarf(basemesh, rig, spec['years'] * .045 + .94, child_by(basemesh, suit))

    bake_macro_keys(basemesh)
    set_alpha_modes(basemesh)
    ExportService.bake_modifiers_remove_helpers(basemesh, bake_masks=True, bake_subdiv=False, remove_helpers=True)
    shrink_images()
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects_of(basemesh):
        o.select_set(True)
    tmp = os.path.join(tempfile.mkdtemp(), f'{key}.glb')
    bpy.ops.export_scene.gltf(
        filepath=tmp, use_selection=True, export_format='GLB', export_apply=False, export_animations=False,
        export_skins=True, export_morph=True, export_morph_normal=False, export_image_format='WEBP',
        export_image_quality=86, export_yup=True,
    )
    dest = os.path.join(OUT, f'mpfb-{key}.glb.gz')
    with open(tmp, 'rb') as src, gzip.open(dest, 'wb', compresslevel=9) as out:
        shutil.copyfileobj(src, out)
    print('BUILT', key, round(os.path.getsize(dest) / 1024), 'KB')


for key, spec in CAST.items():
    if not ONLY or key in ONLY:
        build(key, spec)
