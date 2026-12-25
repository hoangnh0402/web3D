import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { hideCoveredSkin } from './cloth';
import { smoothSteps } from './smooth';

// a, b, c: ba thân chủ tham vấn. pam, paf, com, cof: phụ huynh và đồng nghiệp của phần Tình huống sư phạm,
// cũng lấy từ VALID (xem tools/fetch-pedagogy-characters.py), ngồi trong cùng căn phòng dựng sẵn ánh sáng.
export type Variant = 'a' | 'b' | 'c' | 'pam' | 'paf' | 'com' | 'cof' | 'k1m' | 'k1f' | 'k2m' | 'k2f' | 'k3m' | 'k3f';

// rocketbox: khung xương Bip01 tính bằng cm, có động tác ngồi dựng sẵn.
// valid: thư viện VALID (MIT), khung xương HumanIK, 65 biểu cảm khuôn mặt, tư thế ngồi dựng hoàn toàn bằng IK.
export type Kit = 'rocketbox' | 'valid' | 'mpfb';
// Tài sản nằm trong public/3d, Next.js phục vụ dạng tệp tĩnh
export const SOURCES = {
  f08: '/3d/f08.glb.gz',
  m10: '/3d/m10.glb.gz',
  clipsF: '/3d/clips-f.glb.gz',
  clipsM: '/3d/clips-m.glb.gz',
  validA: '/3d/valid-a.glb.gz',
  validPam: '/3d/valid-pam.glb.gz',
  validPaf: '/3d/valid-paf.glb.gz',
  validCom: '/3d/valid-com.glb.gz',
  validCof: '/3d/valid-cof.glb.gz',
  // Học sinh: MakeHuman qua MPFB, dựng bằng tools/blender/build-students.py
  k1m: '/3d/mpfb-k1m.glb.gz',
  k1f: '/3d/mpfb-k1f.glb.gz',
  k2m: '/3d/mpfb-k2m.glb.gz',
  k2f: '/3d/mpfb-k2f.glb.gz',
  k3m: '/3d/mpfb-k3m.glb.gz',
  k3f: '/3d/mpfb-k3f.glb.gz',
};
// motion: bộ clip ngồi Rocketbox (nam hoặc nữ) mượn phần thân và đầu cho nhân vật VALID, MPFB (xem motion.ts)
export const CAST: Record<Variant, { model: keyof typeof SOURCES; clips?: keyof typeof SOURCES; motion?: keyof typeof SOURCES; height: number; kit: Kit }> = {
  a: { model: 'validA', height: 1.58, motion: 'clipsF', kit: 'valid' },
  b: { model: 'm10', clips: 'clipsM', height: 1.7, kit: 'rocketbox' },
  c: { model: 'f08', clips: 'clipsF', height: 1.6, kit: 'rocketbox' },
  pam: { model: 'validPam', height: 1.7, motion: 'clipsM', kit: 'valid' },
  paf: { model: 'validPaf', height: 1.57, motion: 'clipsF', kit: 'valid' },
  com: { model: 'validCom', height: 1.72, motion: 'clipsM', kit: 'valid' },
  cof: { model: 'validCof', height: 1.6, motion: 'clipsF', kit: 'valid' },
  k1m: { model: 'k1m', height: 1.3, motion: 'clipsM', kit: 'mpfb' },
  k1f: { model: 'k1f', height: 1.28, motion: 'clipsF', kit: 'mpfb' },
  k2m: { model: 'k2m', height: 1.55, motion: 'clipsM', kit: 'mpfb' },
  k2f: { model: 'k2f', height: 1.52, motion: 'clipsF', kit: 'mpfb' },
  k3m: { model: 'k3m', height: 1.68, motion: 'clipsM', kit: 'mpfb' },
  k3f: { model: 'k3f', height: 1.58, motion: 'clipsF', kit: 'mpfb' },
};

// Tài sản là gzip, giải nén bằng API sẵn có của trình duyệt nên không cần WebAssembly hay CDN.
const unzip = async (src: string) => {
  const res = await fetch(src);
  if (!res.ok) throw new Error(`Không tải được ${src}: ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // Máy chủ có thể đã tự giải nén (Content-Encoding: gzip); chỉ giải nén khi còn chữ ký gzip 1F 8B.
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
};

const loader = new GLTFLoader();
// GLTFLoader mặc định giải mã ảnh bằng ImageBitmap ở luồng nền. Đừng đổi sang thẻ ảnh: ảnh sẽ được giải mã
// ngay trên luồng chính lúc nạp lên GPU, làm phòng khựng vài trăm mili giây.
loader.setMeshoptDecoder(MeshoptDecoder);

// Trình duyệt giữ tài sản 3D bảy ngày theo địa chỉ. Đổi nội dung tệp nhân vật thì tăng số này để người dùng nhận bản mới ngay.
const REVISION = 2;
const cache = new Map<string, Promise<GLTF>>();
const load = (key: keyof typeof SOURCES) => {
  if (!cache.has(key)) cache.set(key, unzip(`${SOURCES[key]}?v=${REVISION}`).then(buf => loader.parseAsync(buf, '')));
  return cache.get(key)!;
};

/** Nhường cho trình duyệt vẽ một khung hình. Tab ẩn không có khung hình nên có hẹn giờ dự phòng. */
export const nextFrame = () => new Promise<void>(done => {
  const timer = setTimeout(done, 100);
  requestAnimationFrame(() => { clearTimeout(timer); setTimeout(done); });
});

// Mỗi lượt chỉ chiếm luồng chính chừng này mili giây
const SLICE = 8;
const sliced = async (steps: Generator<void>) => {
  let start = performance.now();
  while (!steps.next().done) if (performance.now() - start > SLICE) { await nextFrame(); start = performance.now(); }
};

// Lưới dùng chung vật liệu nhưng khác số biểu cảm thì cần shader khác nhau. Dùng chung một vật liệu sẽ khiến
// three.js chọn lại shader ở mọi khung hình, nên mỗi loại lưới có một bản sao vật liệu (ảnh vẫn dùng chung).
const separateMaterials = (root: THREE.Object3D) => {
  const seen = new Map<string, Map<number, THREE.Material>>();
  root.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const m = mesh.material, morphs = mesh.geometry.morphAttributes.position?.length ?? 0;
    let s = seen.get(m.uuid);
    if (!s) seen.set(m.uuid, s = new Map([[morphs, m]]));
    if (!s.has(morphs)) s.set(morphs, m.clone());
    mesh.material = s.get(morphs)!;
  });
};

// Xử lý lưới đúng một lần cho mỗi mô hình, kể cả khi hai nơi cùng gọi (tải sẵn ở trang chuẩn bị rồi vào phòng)
const ready = new Map<string, Promise<void>>();
const refine = (model: string, scene: THREE.Object3D, kit: Kit) => {
  if (!ready.has(model)) ready.set(model, (async () => {
    if (kit === 'valid') await sliced(smoothSteps(scene));
    if (kit === 'mpfb') hideCoveredSkin(scene);
    separateMaterials(scene);
  })());
  return ready.get(model)!;
};

export const loadCast = async (v: Variant) => {
  const { model, clips, motion, height, kit } = CAST[v];
  const [m, c, mo] = await Promise.all([load(model), clips ? load(clips) : null, motion ? load(motion) : null]);
  await refine(model, m.scene, kit);
  return { scene: m.scene, clips: c?.animations ?? [], motion: mo ? { skeleton: mo.scene, clips: mo.animations } : null, height, kit };
};
