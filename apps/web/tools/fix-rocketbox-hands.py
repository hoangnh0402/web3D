"""Vá ảnh bàn tay của nhân vật Rocketbox m10 (Tuấn Kiệt).

Ảnh quần áo m10_body gốc có các mảng xanh lơ loang trong vùng bàn tay (góc dưới hai bên ảnh), lên hình
thành đốm xanh trên ngón tay. Script tìm các điểm ảnh ngả xanh trong vùng da tay rồi tô lại bằng màu da
của các điểm lân cận (lan dần từ ngoài vào), ghi đè ảnh trong tệp GLB.
Chỉ chạy một lần trên tệp gốc: ảnh được nén lại dạng WebP nên chạy lần nữa sẽ vá thêm vài điểm ở ngưỡng.

Chạy từ apps/web:  python tools/fix-rocketbox-hands.py
Cần Pillow và numpy.
"""

import gzip
import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

GLB = Path(__file__).resolve().parent.parent / "public" / "3d" / "m10.glb.gz"
IMAGE = "m10_body"
# Vùng bàn tay trên ảnh 1024x1024: (x0, y0, x1, y1). Bỏ qua cổ tay áo phía trên và phần giày ở giữa.
HANDS = [(0, 868, 235, 1024), (790, 868, 1024, 1024)]


def is_skin(px: np.ndarray) -> np.ndarray:
    r, b = px[..., 0].astype(int), px[..., 2].astype(int)
    # Da tay ngả cam rõ: lam thấp hơn đỏ nhiều. Điểm xanh lơ và quầng be nhạt quanh vết loang đều không đạt.
    return (r - b > r * 0.38) & (r > 120)


def is_bad(px: np.ndarray) -> np.ndarray:
    # Mọi điểm trong hình bàn tay (không phải nền đen) mà không phải da tốt
    return ~is_skin(px) & (px.astype(int).sum(-1) > 90)


def blur(a: np.ndarray, radius: float) -> np.ndarray:
    img = Image.fromarray(np.clip(a * 255 / max(a.max(), 1e-6), 0, 255).astype(np.uint8))
    return np.asarray(img.filter(ImageFilter.GaussianBlur(radius))).astype(np.float32) * max(a.max(), 1e-6) / 255


def heal(region: np.ndarray) -> tuple[np.ndarray, int]:
    good = is_skin(region)
    inside = region.astype(int).sum(-1) > 90
    # Nới vùng hỏng thêm 2 điểm ảnh để xóa luôn viền nhạt quanh vết loang
    bad = np.asarray(Image.fromarray((is_bad(region) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 0
    bad &= inside
    out = region.astype(np.float32)
    # Màu da tại mỗi điểm = trung bình mờ của riêng các điểm da tốt xung quanh; chỗ thưa thì lấy bán kính rộng hơn
    weight = good.astype(np.float32)
    for radius in (6, 24):
        w = blur(weight, radius)
        fill = bad & (w > 0.02)
        for ch in range(3):
            out[..., ch][fill] = (blur(out[..., ch] * weight, radius) / np.maximum(w, 1e-6))[fill]
        weight = weight + fill * 1.0
        good = good | fill
        bad = bad & ~fill
    return out.clip(0, 255).astype(np.uint8), int((~is_skin(region) & inside).sum())


def main() -> None:
    data = gzip.decompress(GLB.read_bytes())
    json_len = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20 : 20 + json_len])
    bin_start = 20 + json_len + 8
    blob = bytearray(data[bin_start : bin_start + gltf["buffers"][0]["byteLength"]])

    image = next(i for i in gltf["images"] if i.get("name") == IMAGE)
    view = gltf["bufferViews"][image["bufferView"]]
    offset, length = view.get("byteOffset", 0), view["byteLength"]
    pixels = np.asarray(Image.open(io.BytesIO(blob[offset : offset + length])).convert("RGB")).copy()

    total = 0
    for x0, y0, x1, y1 in HANDS:
        pixels[y0:y1, x0:x1], count = heal(pixels[y0:y1, x0:x1])
        total += count
    if total == 0:
        print("Không còn điểm ảnh xanh trong vùng bàn tay, giữ nguyên tệp.")
        return

    encoded = io.BytesIO()
    Image.fromarray(pixels).save(encoded, "WEBP", quality=90, method=6)
    new = encoded.getvalue()
    new += b"\0" * (-len(new) % 4)
    delta = len(new) - length

    # Thay ảnh trong khối nhị phân rồi dời các bufferView nằm sau nó
    blob[offset : offset + length] = new
    view["byteLength"] = len(new)
    for other in gltf["bufferViews"]:
        if other is not view and other.get("byteOffset", 0) > offset:
            other["byteOffset"] += delta
    gltf["buffers"][0]["byteLength"] = len(blob)
    blob += b"\0" * (-len(blob) % 4)

    text = json.dumps(gltf, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    body = struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(blob), 0x004E4942) + bytes(blob)
    glb = struct.pack("<III", 0x46546C67, 2, 12 + len(body)) + body
    GLB.write_bytes(gzip.compress(glb, 9))
    print(f"Đã vá {total} điểm ảnh trong {IMAGE}, ghi {GLB.name}")


if __name__ == "__main__":
    main()
