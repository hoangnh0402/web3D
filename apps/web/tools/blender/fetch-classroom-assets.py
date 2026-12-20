"""Tải nội thất và vật liệu Poly Haven (CC0) cho phòng học về thư mục ngoài repo.
Dùng: python tools/blender/fetch-classroom-assets.py <thư_mục_raw>
Chỉ dùng lúc dựng ảnh nền trên máy dựng; ứng dụng web không tải gì từ ngoài.
"""
import json
import os
import sys
import urllib.request as u
from concurrent.futures import ThreadPoolExecutor

RAW = sys.argv[1]
HEADERS = {'User-Agent': 'lab-fourt-tools'}
MODELS = ['SchoolDesk_01', 'SchoolChair_01', 'ceiling_fan', 'mounted_fluorescent_lights', 'metal_office_desk', 'wall_clock',
          'painted_wooden_cabinet', 'book_encyclopedia_set_01', 'binder_notebook', 'office_notepads', 'stationery_supplies',
          'potted_plant_02', 'metal_trash_can', 'hanging_picture_frame_01', 'fire_alarm', 'modern_arm_chair_01',
          'coffee_table_round_01', 'potted_plant_04']
SURFACES = ['painted_plaster_wall', 'floor_tiles_06']


def get(url, dest):
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return
    for attempt in range(4):
        try:
            with u.urlopen(u.Request(url, headers=HEADERS), timeout=120) as r, open(dest + '.part', 'wb') as f:
                f.write(r.read())
            os.replace(dest + '.part', dest)
            return
        except OSError:
            if attempt == 3:
                raise


jobs = []
for m in MODELS:
    files = json.load(u.urlopen(u.Request(f'https://api.polyhaven.com/files/{m}', headers=HEADERS), timeout=30))
    if 'gltf' not in files:
        print('bỏ qua (không có gltf):', m)
        continue
    info = files['gltf']['1k']['gltf']
    jobs.append((info['url'], f'{RAW}/models/{m}/{m}.gltf'))
    for rel, inc in info['include'].items():
        jobs.append((inc['url'], f'{RAW}/models/{m}/{rel}'))
for s in SURFACES:
    info = json.load(u.urlopen(u.Request(f'https://api.polyhaven.com/files/{s}', headers=HEADERS), timeout=30))
    for key, out in [('Diffuse', 'diff'), ('nor_gl', 'nor'), ('Rough', 'rough')]:
        jobs.append((info[key]['1k']['jpg']['url'], f'{RAW}/surfaces/{s}_{out}.jpg'))

with ThreadPoolExecutor(8) as pool:
    list(pool.map(lambda j: get(*j), jobs))
print('files', len(jobs))
