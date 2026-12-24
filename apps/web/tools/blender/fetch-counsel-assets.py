"""Tải nội thất, vật liệu và ảnh trời Poly Haven (CC0) cho các phòng tham vấn về thư mục ngoài repo.
Dùng: python tools/blender/fetch-counsel-assets.py <thư_mục_raw>
Chỉ dùng lúc dựng ảnh nền trên máy dựng; ứng dụng web không tải gì từ ngoài.
"""
import json
import os
import sys
import urllib.request as u
from concurrent.futures import ThreadPoolExecutor

sys.stdout.reconfigure(encoding='utf-8')
RAW = sys.argv[1]
HEADERS = {'User-Agent': 'lab-fourt-tools'}
MODELS = ['side_table_01', 'side_table_tall_01', 'potted_plant_01', 'potted_plant_02', 'potted_plant_04', 'wall_clock',
          'ceramic_vase_01', 'ceramic_vase_03', 'brass_vase_01', 'tea_set_01', 'mantel_clock_01']
SURFACES = ['painted_plaster_wall', 'oak_wood_planks', 'herringbone_parquet', 'laminate_floor_02', 'diagonal_parquet', 'brick_wall_006',
            'poly_wool_herringbone']
SKIES = {'roof_garden': '4k', 'modern_buildings_night': '4k', 'residential_garden': '2k', 'suburban_garden': '2k'}


def api(path):
    for attempt in range(4):
        try:
            return json.load(u.urlopen(u.Request(f'https://api.polyhaven.com/files/{path}', headers=HEADERS), timeout=30))
        except OSError:
            if attempt == 3:
                raise


def get(url, dest):
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return
    for attempt in range(4):
        try:
            with u.urlopen(u.Request(url, headers=HEADERS), timeout=180) as r, open(dest + '.part', 'wb') as f:
                f.write(r.read())
            os.replace(dest + '.part', dest)
            return
        except OSError:
            if attempt == 3:
                raise


jobs = []
with ThreadPoolExecutor(8) as pool:
    models, surfaces, skies = (list(pool.map(api, names)) for names in (MODELS, SURFACES, SKIES))
for m, files in zip(MODELS, models):
    if 'gltf' not in files:
        print('bỏ qua (không có gltf):', m)
        continue
    info = files['gltf']['1k']['gltf']
    jobs.append((info['url'], f'{RAW}/models/{m}/{m}.gltf'))
    jobs += [(inc['url'], f'{RAW}/models/{m}/{rel}') for rel, inc in info['include'].items()]
for s, info in zip(SURFACES, surfaces):
    for key, out in [('Diffuse', 'diff'), ('nor_gl', 'nor'), ('Rough', 'rough')]:
        jobs.append((info[key]['1k']['jpg']['url'], f'{RAW}/surfaces/{s}_{out}.jpg'))
for (s, size), info in zip(SKIES.items(), skies):
    jobs.append((info['hdri'][size]['hdr']['url'], f'{RAW}/skies/{s}.hdr'))

with ThreadPoolExecutor(8) as pool:
    list(pool.map(lambda j: get(*j), jobs))
print('files', len(jobs))
