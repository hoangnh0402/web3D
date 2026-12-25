"""Chỉnh các chi tiết xấu của nhân vật ngay trên tệp .glb.gz đã xuất, không cần Blender hay MPFB.

- Học sinh tiểu học: dựng lại khăn quàng đỏ bám theo mép cổ áo và mặt ngực áo, lấy trọng số xương của chính mặt áo
  bên dưới nên khăn không chìm vào áo và không hở ra khi nhân vật cử động.
- Mọi học sinh: nâng đầu trong của lông mày để mặt lúc bình thường không như đang cau.
- Mọi học sinh: bớt đỏ ở mũi trên ảnh da.
- f08 (thân chủ c): xóa hình in trên ngực áo, nhìn từ xa giống vết bẩn.

Chạy sau build-students.py (từ thư mục apps/web): python tools/retouch-characters.py public/3d
Tệp đã chỉnh có dấu asset.extras.retouched nên chạy lại không chỉnh hai lần. Cần numpy và Pillow.
"""
import gzip
import io
import json
import math
import os
import struct
import sys

import numpy as np
from PIL import Image, ImageFilter

OUT = sys.argv[1]
TYPES = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
DTYPES = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}


class Glb:
    def __init__(self, path):
        self.path = path
        data = gzip.open(path).read()
        n = struct.unpack_from('<I', data, 12)[0]
        self.doc = json.loads(data[20:20 + n])
        self.bin = bytearray(data[28 + n:])

    def read(self, i):
        a = self.doc['accessors'][i]
        v = self.doc['bufferViews'][a['bufferView']]
        assert 'byteStride' not in v, 'chỉ đọc dữ liệu không xen kẽ'
        c = TYPES[a['type']]
        start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        out = np.frombuffer(bytes(self.bin), DTYPES[a['componentType']], a['count'] * c, start)
        return out.reshape(-1, c).copy() if c > 1 else out.copy()

    def view(self, raw, target=None):
        self.bin += b'\0' * (-len(self.bin) % 4)
        v = {'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(raw)}
        if target:
            v['target'] = target
        self.bin += raw
        self.doc['bufferViews'].append(v)
        return len(self.doc['bufferViews']) - 1

    def add(self, arr, comp, kind):
        arr = np.asarray(arr, DTYPES[comp])
        a = {'bufferView': self.view(arr.tobytes(), 34963 if kind == 'SCALAR' else 34962), 'componentType': comp, 'count': len(arr), 'type': kind}
        if kind == 'VEC3':
            a['min'], a['max'] = arr.min(0).tolist(), arr.max(0).tolist()
        self.doc['accessors'].append(a)
        return len(self.doc['accessors']) - 1

    def prims(self, needle):
        """Các mảnh lưới có vật liệu chứa needle, kèm khung xương của nút mang nó"""
        for node in self.doc['nodes']:
            if 'mesh' in node:
                for p in self.doc['meshes'][node['mesh']]['primitives']:
                    if needle in self.doc['materials'][p['material']]['name']:
                        yield p, node.get('skin')

    def compact(self):
        """Bỏ các đoạn dữ liệu không còn được dùng (khăn cũ, ảnh cũ)"""
        doc = self.doc
        used = set()
        for m in doc['meshes']:
            for p in m['primitives']:
                used |= set(p['attributes'].values()) | {p['indices']}
                for t in p.get('targets', []):
                    used |= set(t.values())
        used |= {s['inverseBindMatrices'] for s in doc.get('skins', [])}
        used |= {i for a in doc.get('animations', []) for s in a['samplers'] for i in (s['input'], s['output'])}
        amap = {o: n for n, o in enumerate(sorted(used))}
        doc['accessors'] = [doc['accessors'][o] for o in sorted(used)]
        for m in doc['meshes']:
            for p in m['primitives']:
                p['attributes'] = {k: amap[v] for k, v in p['attributes'].items()}
                p['indices'] = amap[p['indices']]
                for t in p.get('targets', []):
                    for k in t:
                        t[k] = amap[t[k]]
        for s in doc.get('skins', []):
            s['inverseBindMatrices'] = amap[s['inverseBindMatrices']]
        for a in doc.get('animations', []):
            for s in a['samplers']:
                s['input'], s['output'] = amap[s['input']], amap[s['output']]
        views = set()
        holders = [*doc['accessors'], *doc.get('images', [])]
        for h in holders:
            views.add(h.get('bufferView'))
            for part in ('indices', 'values'):
                if 'sparse' in h:
                    views.add(h['sparse'][part]['bufferView'])
        views.discard(None)
        vmap, blob, new = {}, bytearray(), []
        for o in sorted(views):
            v = dict(doc['bufferViews'][o])
            start = v.get('byteOffset', 0)
            blob += b'\0' * (-len(blob) % 4)
            v['byteOffset'] = len(blob)
            blob += self.bin[start:start + v['byteLength']]
            vmap[o] = len(new)
            new.append(v)
        for h in holders:
            if 'bufferView' in h:
                h['bufferView'] = vmap[h['bufferView']]
            if 'sparse' in h:
                for part in ('indices', 'values'):
                    h['sparse'][part]['bufferView'] = vmap[h['sparse'][part]['bufferView']]
        doc['bufferViews'], self.bin = new, blob

    def save(self):
        self.doc['asset'].setdefault('extras', {})['retouched'] = 1
        self.compact()
        self.bin += b'\0' * (-len(self.bin) % 4)
        self.doc['buffers'][0]['byteLength'] = len(self.bin)
        js = json.dumps(self.doc, separators=(',', ':'), ensure_ascii=False).encode()
        js += b' ' * (-len(js) % 4)
        glb = struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(self.bin)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(self.bin), 0x004E4942) + bytes(self.bin)
        # mtime=0 để dựng lại cho ra đúng tệp cũ, git không báo đổi
        with open(self.path, 'wb') as f:
            f.write(gzip.compress(glb, 9, mtime=0))
        print('XONG', os.path.basename(self.path), round(os.path.getsize(self.path) / 1024), 'KB')


def closest(p, tri):
    """Điểm gần p nhất trên từng tam giác (toạ độ tâm tỉ cự), rồi lấy tam giác gần nhất"""
    a, b, c = tri[:, 0], tri[:, 1], tri[:, 2]
    ab, ac, ap = b - a, c - a, p - a
    dot = lambda x, y: np.einsum('ij,ij->i', x, y)
    d00, d01, d11, d20, d21 = dot(ab, ab), dot(ab, ac), dot(ac, ac), dot(ap, ab), dot(ap, ac)
    den = np.maximum(d00 * d11 - d01 * d01, 1e-18)
    v, w = (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den
    inside = (v >= 0) & (w >= 0) & (v + w <= 1)
    # Ngoài tam giác thì lấy điểm gần nhất trên ba cạnh
    s1 = np.clip(d20 / np.maximum(d00, 1e-18), 0, 1)
    s2 = np.clip(d21 / np.maximum(d11, 1e-18), 0, 1)
    bc = c - b
    s3 = np.clip(dot(p - b, bc) / np.maximum(dot(bc, bc), 1e-18), 0, 1)
    z = np.zeros_like(s1)
    cand = np.stack([np.stack([1 - s1, s1, z], 1), np.stack([1 - s2, z, s2], 1), np.stack([z, 1 - s3, s3], 1), np.stack([1 - v - w, v, w], 1)])
    dist = np.linalg.norm(np.einsum('kij,ijc->kic', cand, tri) - p, axis=2)
    dist[3, ~inside] = np.inf
    k, i = np.unravel_index(np.argmin(dist), dist.shape)
    return i, cand[k, i]


def rebuild_scarf(g):
    (cloth, skin), = g.prims('uniform_top')
    (scarf, scarf_skin), = g.prims('scarf_red')
    assert skin == scarf_skin, 'khăn và áo phải chung khung xương'
    at = cloth['attributes']
    P, N, J, W = (g.read(at[k]) for k in ('POSITION', 'NORMAL', 'JOINTS_0', 'WEIGHTS_0'))
    F = g.read(cloth['indices']).reshape(-1, 3)
    tri = P[F]
    # Mép cổ áo: vòng cạnh chỉ thuộc một tam giác, nằm cao nhất
    keys = {}
    weld = np.array([keys.setdefault(tuple(k), i) for i, k in enumerate(np.round(P * 1e5).astype(int).tolist())])
    edges = {}
    for f in weld[F]:
        for a, b in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])):
            e = (min(a, b), max(a, b))
            edges[e] = edges.get(e, 0) + 1
    near = {}
    for (a, b), n in edges.items():
        if n == 1:
            near.setdefault(a, []).append(b)
            near.setdefault(b, []).append(a)
    loops, seen = [], set()
    for s in near:
        if s in seen:
            continue
        stack, loop = [s], []
        seen.add(s)
        while stack:
            v = stack.pop()
            loop.append(v)
            for u in near[v]:
                if u not in seen:
                    seen.add(u)
                    stack.append(u)
        loops.append(loop)
    hem = P[max((l for l in loops if len(l) > 12 and abs(P[l][:, 0].mean()) < .02), key=lambda l: P[l][:, 1].mean())]
    mid = np.array([0, 0, (hem[:, 2].min() + hem[:, 2].max()) / 2])
    # Góc 0 là phía trước (+z). Nội suy mép áo theo góc cho đều.
    ang = np.arctan2(hem[:, 0] - mid[0], hem[:, 2] - mid[2])
    order = np.argsort(ang)
    ang, hem = ang[order], hem[order]
    rim = lambda a: np.array([np.interp(a, ang, hem[:, c], period=2 * math.pi) for c in range(3)])
    k = P[:, 1].max() / 1.02

    pos, joints, weights, faces = [], [], [], []

    def put(point, lift):
        """Đặt một đỉnh lên mặt áo tại chỗ gần point nhất, nhô ra ngoài lift mét, đi theo đúng xương của áo ở đó"""
        i, bary = closest(np.asarray(point, np.float64), tri.astype(np.float64))
        n = bary @ N[F[i]]
        acc = {}
        for c in range(3):
            for q in range(4):
                acc[int(J[F[i, c], q])] = acc.get(int(J[F[i, c], q]), 0) + float(W[F[i, c], q]) * bary[c]
        top = sorted(acc.items(), key=lambda x: -x[1])[:4]
        top += [(0, 0.)] * (4 - len(top))
        s = sum(w for _, w in top)
        pos.append(bary @ tri[i] + n / np.linalg.norm(n) * lift)
        joints.append([j for j, _ in top])
        weights.append([w / s for _, w in top])
        return len(pos) - 1

    def grid(rows, close=False):
        for r in range(len(rows) if close else len(rows) - 1):
            a, b = rows[r], rows[(r + 1) % len(rows)]
            for c in range(len(a) - 1):
                faces.extend([(a[c], a[c + 1], b[c + 1]), (a[c], b[c + 1], b[c])])

    # Vòng khăn: dải vải phủ lên mép cổ áo, phía trước rộng dần xuống nút thắt. Mép ngoài gập sát mặt áo để không thấy khe.
    rows = []
    for a in np.linspace(-math.pi, math.pi, 72, endpoint=False):
        r = rim(a)
        front = max(0, math.cos(a)) ** 3
        out = np.array([math.sin(a), 0, math.cos(a)])
        way = out * (.75 - .35 * front) - np.array([0, .55 + .4 * front, 0])
        way /= np.linalg.norm(way)
        width = (.017 + .009 * front) * k
        rows.append([put(r + way * width * t, h * k) for t, h in ((0, .001), (.02, .0045), (.35, .0065), (.72, .006), (.97, .004), (1.05, -.001))])
    grid(rows, close=True)

    knot = rim(0) + np.array([0, -.024 * k, .004])
    front_tri = tri[N[F].mean(1)[:, 2] > 0].astype(np.float64)

    def on_chest(x, y):
        """Điểm trên mặt trước của áo tại (x, y), chiếu thẳng từ phía trước"""
        a, b, c = front_tri[:, 0, :2], front_tri[:, 1, :2], front_tri[:, 2, :2]
        den = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1])
        den = np.where(np.abs(den) < 1e-12, 1e-12, den)
        u = ((b[:, 1] - c[:, 1]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (y - c[:, 1])) / den
        v = ((c[:, 1] - a[:, 1]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (y - c[:, 1])) / den
        hit = np.where((u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6))[0]
        z = u[hit] * front_tri[hit, 0, 2] + v[hit] * front_tri[hit, 1, 2] + (1 - u[hit] - v[hit]) * front_tri[hit, 2, 2]
        return np.array([x, y, z.max()])

    # Hai dải khăn thả trước ngực: rộng dần rồi vát nhọn ở đuôi, giữa dải hơi phồng, hai mép gập sát áo
    for side in (-1, 1):
        rows = []
        for t in np.linspace(0, 1, 15):
            y = knot[1] + .010 * k - t * .141 * k
            cx = side * (.0045 + .0315 * t + .008 * t * t) * k
            half = (.007 + .014 * math.sin(min(t, .72) / .72 * math.pi / 2)) * k * (1 - max(0, t - .72) / .28 * .93)
            lean = side * .014 * k * t
            rows.append([put(on_chest(cx + half * s, y - lean * s), h * k) for s, h in ((-1.06, -.001), (-.97, .0035), (-.5, .006), (0, .0072), (.5, .006), (.97, .0035), (1.06, -.001))])
        grid(rows)

    # Nút thắt: khối bầu dẹt gắn cứng theo mặt áo tại chỗ thắt
    seat = put(on_chest(0, knot[1]), .007 * k)
    c0, bones, w0 = pos[seat].copy(), joints[seat], weights[seat]
    rows = []
    for i in range(11):
        th = math.pi * i / 10
        row = []
        for q in range(17):
            ph = 2 * math.pi * q / 16
            row.append(len(pos))
            pos.append(c0 + np.array([.0155 * math.sin(th) * math.cos(ph), .0145 * math.cos(th), .0085 * math.sin(th) * math.sin(ph)]) * k)
            joints.append(bones)
            weights.append(w0)
        rows.append(row)
    grid(rows)

    pos, faces = np.array(pos), np.array(faces)
    # Mặt nào quay vào trong thì lật lại, rồi tính pháp tuyến trơn
    fn = np.cross(pos[faces[:, 1]] - pos[faces[:, 0]], pos[faces[:, 2]] - pos[faces[:, 0]])
    centre = pos[faces].mean(1)
    outward = np.where((np.linalg.norm(centre - c0, axis=1) < .013 * k)[:, None], centre - c0, 0)
    for i, c in enumerate(centre):
        if not outward[i].any():
            j, bary = closest(c, tri.astype(np.float64))
            outward[i] = bary @ N[F[j]]
    flip = np.einsum('ij,ij->i', fn, outward) < 0
    faces[flip] = faces[flip][:, ::-1]
    fn[flip] *= -1
    nor = np.zeros_like(pos)
    for c in range(3):
        np.add.at(nor, faces[:, c], fn)
    nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-12)
    scarf['attributes'] = {'POSITION': g.add(pos, 5126, 'VEC3'), 'NORMAL': g.add(nor, 5126, 'VEC3'),
                           'JOINTS_0': g.add(joints, 5123, 'VEC4'), 'WEIGHTS_0': g.add(weights, 5126, 'VEC4')}
    scarf['indices'] = g.add(faces.ravel(), 5123, 'SCALAR')


def relax_brows(g, lift):
    (p, _), = g.prims('eyebrow')
    P = g.read(p['attributes']['POSITION'])
    x = np.abs(P[:, 0])
    t = (x - x.min()) / (x.max() - x.min())
    # Đầu trong nâng lên, đuôi hạ nhẹ, cả dải nhích ra trước để không lẫn vào da
    P[:, 1] += lift * (1 - t) ** 1.5 - lift * .35 * t
    P[:, 2] += .0006
    p['attributes']['POSITION'] = g.add(P, 5126, 'VEC3')


def load_image(g, material):
    mat = next(m for m in g.doc['materials'] if m['name'] == material)
    tex = g.doc['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]
    image = g.doc['images'][tex['extensions']['EXT_texture_webp']['source']]
    v = g.doc['bufferViews'][image['bufferView']]
    return image, Image.open(io.BytesIO(bytes(g.bin[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]))).convert('RGB')


def store_image(g, image, a):
    buf = io.BytesIO()
    Image.fromarray(a.clip(0, 255).astype(np.uint8)).save(buf, 'WEBP', quality=90, method=6)
    image['bufferView'] = g.view(buf.getvalue())


def cool_nose(g, strength):
    """Ảnh da gốc có mũi đỏ như đang cảm lạnh. Kéo sắc da quanh mũi về gần sắc da trán, giữ nguyên độ sáng và vân da."""
    (p, _), = g.prims('Human.body')
    P, UV = g.read(p['attributes']['POSITION']), g.read(p['attributes']['TEXCOORD_0'])
    image, img = load_image(g, 'Human.body')
    a = np.asarray(img).astype(np.float32)
    h, w = a.shape[:2]
    (eye, _), = g.prims('high-poly')
    E = g.read(eye['attributes']['POSITION'])
    ey, k = E[:, 1].mean(), np.abs(E[:, 0]).mean() / .03
    face = (np.abs(P[:, 0]) < .008 * k) & (P[:, 1] < ey) & (P[:, 1] > ey - .05 * k)
    tip = P[face][np.argmax(P[face][:, 2])]
    centre = tip + np.array([0, .008 * k, -.006 * k])
    # Tô theo từng tam giác trên ảnh da: trọng số giảm dần theo khoảng cách thật tới mũi
    d = np.linalg.norm((P - centre) / np.array([1.15, 1.25, 1.4]), axis=1)
    wt = np.exp(-(d / (.019 * k)) ** 4)
    from PIL import ImageDraw
    mask = Image.new('L', (w, h))
    draw = ImageDraw.Draw(mask)
    for f in g.read(p['indices']).reshape(-1, 3):
        m = wt[f].mean()
        if m > .01:
            draw.polygon([(float(UV[i, 0]) * w, float(UV[i, 1]) * h) for i in f], fill=int(m * 255))
    mask = np.asarray(mask.filter(ImageFilter.GaussianBlur(w / 170))).astype(np.float32)[..., None] / 255 * strength
    brow = np.where((np.abs(P[:, 0]) < .02 * k) & (P[:, 1] > ey + .028 * k) & (P[:, 1] < ey + .045 * k) & (P[:, 2] > centre[2] - .05 * k))[0]
    ref = np.median([a[min(h - 1, int(UV[i, 1] * h)), min(w - 1, int(UV[i, 0] * w))] for i in brow], axis=0)
    soft = np.asarray(img.filter(ImageFilter.GaussianBlur(w / 200))).astype(np.float32)
    lum = lambda c: c @ np.array([.3, .59, .11], np.float32)
    want = ref / lum(ref) * lum(soft)[..., None]
    store_image(g, image, a + (want - soft) * mask)


def clean_shirt(g):
    image, img = load_image(g, 'body')
    a = np.asarray(img).astype(np.float32)
    # Vùng hình in trên ảnh 1024 px. Lấp bằng cách nối mượt từ vải xung quanh, rồi phủ lại vân vải lấy từ vùng ngay dưới.
    x0, y0, x1, y1 = 436, 478, 584, 640
    fill = a[y0:y1, x0:x1].copy()
    for _ in range(4000):
        fill[1:-1, 1:-1] = (fill[:-2, 1:-1] + fill[2:, 1:-1] + fill[1:-1, :-2] + fill[1:-1, 2:]) / 4
    h = y1 - y0
    smooth = np.asarray(img.filter(ImageFilter.GaussianBlur(10))).astype(np.float32)
    a[y0:y1, x0:x1] = fill + (a - smooth)[y0 + h:y1 + h, x0:x1] * .8 if y1 + h < 760 else fill
    store_image(g, image, a)


JOBS = {
    'mpfb-k1m': (rebuild_scarf, lambda g: relax_brows(g, .003), lambda g: cool_nose(g, .85)),
    'mpfb-k1f': (rebuild_scarf, lambda g: relax_brows(g, .004), lambda g: cool_nose(g, .7)),
    'mpfb-k2m': (lambda g: relax_brows(g, .003), lambda g: cool_nose(g, .85)),
    'mpfb-k2f': (lambda g: relax_brows(g, .004), lambda g: cool_nose(g, .7)),
    'mpfb-k3m': (lambda g: relax_brows(g, .003), lambda g: cool_nose(g, .85)),
    'mpfb-k3f': (lambda g: relax_brows(g, .004), lambda g: cool_nose(g, .7)),
    'f08': (clean_shirt,),
}
for name, steps in JOBS.items():
    glb = Glb(os.path.join(OUT, f'{name}.glb.gz'))
    if glb.doc['asset'].get('extras', {}).get('retouched'):
        print('BỎ QUA', name)
        continue
    for step in steps:
        step(glb)
    glb.save()
