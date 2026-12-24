import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { hideCoveredSkin } from './cloth';
import { smoothValid } from './smooth';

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
loader.setMeshoptDecoder(MeshoptDecoder);
// Dùng thẻ ảnh thay cho fetch để nạp texture, hoạt động cả trong khung xem bị giới hạn mạng.
loader.register(parser => {
  (parser as unknown as { textureLoader: THREE.Loader }).textureLoader = new THREE.TextureLoader(parser.options.manager);
  return { name: 'plain_image_textures' };
});

const cache = new Map<string, Promise<GLTF>>();
const load = (key: keyof typeof SOURCES) => {
  if (!cache.has(key)) cache.set(key, unzip(SOURCES[key]).then(buf => loader.parseAsync(buf, '')));
  return cache.get(key)!;
};

export const loadCast = async (v: Variant) => {
  const { model, clips, motion, height, kit } = CAST[v];
  const [m, c, mo] = await Promise.all([load(model), clips ? load(clips) : null, motion ? load(motion) : null]);
  if (kit === 'valid') smoothValid(m.scene);
  if (kit === 'mpfb') hideCoveredSkin(m.scene);
  return { scene: m.scene, clips: c?.animations ?? [], motion: mo ? { skeleton: mo.scene, clips: mo.animations } : null, height, kit };
};
