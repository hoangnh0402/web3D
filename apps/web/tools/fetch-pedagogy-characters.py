"""Tải nhân vật người lớn cho phần Tình huống sư phạm từ thư viện VALID (MIT, UCF và Google) bản glTF,
chỉnh ảnh bề mặt giống Hà Linh (da bớt cam, môi về hồng đất) rồi nén gzip vào public/3d.

Dùng (từ thư mục apps/web): python tools/fetch-pedagogy-characters.py public/3d

Nguồn: https://github.com/xrtlab/Validated-Avatar-Library-for-Inclusion-and-Diversity---VALID
Bản glTF: https://github.com/c-frame/valid-avatars-glb
Chỉ chạy lúc chuẩn bị tài sản trên máy dựng. Ứng dụng không tải gì từ ngoài khi chạy.
"""
import gzip, io, json, os, struct, sys, urllib.request as u
import numpy as np
from PIL import Image, ImageFilter

OUT = sys.argv[1]
BASE = 'https://raw.githubusercontent.com/c-frame/valid-avatars-glb/main/avatars'
# Vùng môi trên ảnh bề mặt 2048 px, mọi nhân vật VALID dùng chung bố cục UV
LIPS = (520, 660, 820, 800)
# Khóa nhân vật trong app -> tệp gốc
CAST = {
    'valid-paf': 'Asian/Asian_F_2_Casual.glb',  # phụ huynh nữ: áo len đỏ, quần jean
    'valid-pam': 'Asian/Asian_M_3_Casual.glb',  # phụ huynh nam: áo kaki, quần xám
    'valid-cof': 'Asian/Asian_F_1_Busi.glb',  # đồng nghiệp nữ: vest nâu, tóc búi
    'valid-com': 'Asian/Asian_M_1_Busi.glb',  # đồng nghiệp nam: vest, cà vạt
}


def read_glb(data):
    json_len = struct.unpack_from('<I', data, 12)[0]
    doc = json.loads(data[20:20 + json_len])
    bin_len = struct.unpack_from('<I', data, 20 + json_len)[0]
    return doc, bytearray(data[28 + json_len:28 + json_len + bin_len])


def write_glb(doc, binary):
    js = json.dumps(doc, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    binary += b'\0' * (-len(binary) % 4)
    total = 12 + 8 + len(js) + 8 + len(binary)
    return struct.pack('<III', 0x46546C67, 2, total) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(binary), 0x004E4942) + bytes(binary)


def retouch(img, lips):
    """Da bớt cam và sáng hơn một chút, môi từ đỏ son về hồng đất. Quần áo, mắt và giày giữ nguyên."""
    rgb = np.asarray(img.convert('RGB')).astype(np.float32)
    hsv = np.asarray(img.convert('RGB').convert('HSV')).astype(np.float32)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    H, W = h.shape
    skin = ((h > 5) & (h < 23) & (s > 50) & (s < 215) & (v > 70)).astype(np.float32)
    x0, y0, x1, y1 = lips
    box = np.zeros((H, W), np.float32)
    box[y0:y1, x0:x1] = 1
    red = ((h < 8) | (h > 232)) & (s > 70)
    lip = (red * box).astype(np.float32)
    soft = lambda m, r: np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255
    skin, lip = soft(skin, 1.5), soft(lip, 4)
    skin *= 1 - lip
    s2 = s * (1 - .24 * skin - .26 * lip)
    v2 = np.minimum(255, v * (1 + .06 * skin + .14 * lip))
    h2 = np.where(lip > 0, (h + ((7 - ((h + 128) % 256 - 128)) * lip)) % 256, h)
    out = Image.fromarray(np.dstack([h2, s2, v2]).clip(0, 255).astype(np.uint8), 'HSV').convert('RGB')
    mask = np.clip(skin + lip, 0, 1)[..., None]
    res = rgb * (1 - mask) + np.asarray(out).astype(np.float32) * mask
    return Image.fromarray(res.clip(0, 255).astype(np.uint8))


def body_image(doc):
    body = next(m for m in doc['materials'] if m['name'] == '_Body')
    tex = doc['textures'][body['pbrMetallicRoughness']['baseColorTexture']['index']]
    src = tex['extensions']['EXT_texture_webp']['source'] if 'extensions' in tex else tex['source']
    return doc['images'][src]


for key, path in CAST.items():
    with u.urlopen(u.Request(f'{BASE}/{path}', headers={'User-Agent': 'lab-fourt-tools'}), timeout=120) as r:
        data = r.read()
    doc, binary = read_glb(data)
    image = body_image(doc)
    view = doc['bufferViews'][image['bufferView']]
    start = view.get('byteOffset', 0)
    src = Image.open(io.BytesIO(bytes(binary[start:start + view['byteLength']])))
    buf = io.BytesIO()
    retouch(src, LIPS).save(buf, 'WEBP', quality=90, method=6)
    # Ảnh mới nối vào cuối vùng nhị phân, ảnh cũ được bỏ qua
    binary += b'\0' * (-len(binary) % 4)
    doc['bufferViews'].append({'buffer': 0, 'byteOffset': len(binary), 'byteLength': len(buf.getvalue())})
    image['bufferView'] = len(doc['bufferViews']) - 1
    image['mimeType'] = 'image/webp'
    binary += buf.getvalue()
    doc['buffers'][0]['byteLength'] = len(binary)
    dest = f'{OUT}/{key}.glb.gz'
    with gzip.open(dest, 'wb', compresslevel=9) as f:
        f.write(write_glb(doc, binary))
    print(key, round(os.path.getsize(dest) / 1024), 'KB')
