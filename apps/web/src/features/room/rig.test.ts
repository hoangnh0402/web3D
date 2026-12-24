// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { EMOTIONS, type Emotion } from '@lab-fourt/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CAST, SOURCES, type Variant } from './assets';
import { hideCoveredSkin } from './cloth';
import { Motion } from './motion';
import { PLACES } from './places';
import { Rig } from './rig';
import { smoothValid } from './smooth';

// Đo trực tiếp trên lưới của từng nhân vật: tay không được lún vào thân, đùi hay vào nhau.
// Cách đo độc lập với phần tính va chạm trong rig.ts: tìm đỉnh cơ thể gần nhất rồi xét phía trong hay ngoài theo pháp tuyến.

const loadGlb = async (key: keyof typeof SOURCES) => {
  const raw = readFileSync(join(process.cwd(), 'public', SOURCES[key]));
  const glb = raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw;
  const jsonLength = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8'));
  // Node không giải mã được ảnh, mà phép đo chỉ cần hình khối
  delete json.textures; delete json.images; delete json.samplers;
  json.materials = json.materials?.map((m: { name?: string }) => ({ name: m.name }));
  json.extensionsUsed = json.extensionsUsed?.filter((e: string) => e !== 'EXT_texture_webp');
  json.extensionsRequired = json.extensionsRequired?.filter((e: string) => e !== 'EXT_texture_webp');
  const text = Buffer.from(JSON.stringify(json));
  const chunk = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(20);
  glb.copy(head, 0, 0, 20);
  const rest = glb.subarray(20 + jsonLength);
  head.writeUInt32LE(20 + chunk.length + rest.length, 8);
  head.writeUInt32LE(chunk.length, 12);
  const out = Buffer.concat([head, chunk, rest]);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader.parseAsync(out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer, '');
};

type Part = 'body' | 'armL' | 'armR' | 'handL' | 'handR' | 'other';
const partOf = (bone: THREE.Object3D): Part => {
  for (let o: THREE.Object3D | null = bone; o; o = o.parent) {
    const n = o.name;
    const side = /^(Left|L_)|^Bip01_L|L$/.test(n) ? 'L' : 'R';
    if (/^(Left|Right)Hand|^Bip01_[LR]_(Hand|Finger)|^(wrist|finger|metacarpal)/.test(n)) return `hand${side}`;
    if (/^(Left|Right)ForeArm|^Bip01_[LR]_Forearm|^lowerarm/.test(n)) return `arm${side}`;
    if (/Shoulder|^(Left|Right)Arm|Clavicle|UpperArm|^upperarm|^shoulder|^clavicle|Neck|^neck|Head|^head/.test(n)) return 'other';
    if (/^(Left|Right)(Leg|Foot)|Calf|Foot|^lowerleg|^foot/.test(n)) return 'other';
    if (/Hips|Spine|UpLeg|Pelvis|Thigh|^root$|^spine|^upperleg|^pelvis/.test(n)) return 'body';
  }
  return 'other';
};

interface Cloud { mesh: THREE.SkinnedMesh; ids: number[] }
const collect = (root: THREE.Object3D) => {
  const clouds: Record<Part, Cloud[]> = { body: [], armL: [], armR: [], handL: [], handR: [], other: [] };
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const parts = mesh.skeleton.bones.map(partOf), J = mesh.geometry.attributes.skinIndex, W = mesh.geometry.attributes.skinWeight;
    const byPart: Record<Part, number[]> = { body: [], armL: [], armR: [], handL: [], handR: [], other: [] };
    for (let i = 0; i < J.count; i++) {
      const sum: Partial<Record<Part, number>> = {};
      for (let k = 0; k < 4; k++) { const p = parts[J.getComponent(i, k)]; sum[p] = (sum[p] ?? 0) + W.getComponent(i, k); }
      const [part, w] = Object.entries(sum).sort((x, y) => y[1] - x[1])[0] as [Part, number];
      if (w > .55) byPart[part].push(i);
    }
    (Object.keys(byPart) as Part[]).forEach((p) => { if (byPart[p].length) clouds[p].push({ mesh, ids: byPart[p] }); });
  });
  return clouds;
};

/** Vị trí và pháp tuyến đã uốn theo xương, 6 số cho mỗi đỉnh */
const skinned = (clouds: Cloud[], limit: number) => {
  const total = clouds.reduce((n, c) => n + c.ids.length, 0), stride = Math.max(1, total / limit), out: number[] = [];
  const v = new THREE.Vector3(), n = new THREE.Vector3(), base = new THREE.Vector3();
  clouds.forEach(({ mesh, ids }) => {
    for (let s = 0; s < ids.length; s += stride) {
      const i = ids[Math.floor(s)];
      base.fromBufferAttribute(mesh.geometry.attributes.position, i);
      n.fromBufferAttribute(mesh.geometry.attributes.normal, i);
      // Pháp tuyến uốn theo xương: lấy hiệu của hai điểm rất gần nhau
      const eps = mesh.geometry.boundingSphere ? mesh.geometry.boundingSphere.radius * 1e-3 : 1e-3;
      v.copy(base); mesh.applyBoneTransform(i, v); v.applyMatrix4(mesh.matrixWorld);
      n.multiplyScalar(eps).add(base); mesh.applyBoneTransform(i, n); n.applyMatrix4(mesh.matrixWorld).sub(v).normalize();
      out.push(v.x, v.y, v.z, n.x, n.y, n.z);
    }
  });
  return out;
};

/** Độ lún (mm) ở phân vị 98 của các đỉnh tay so với bề mặt gần nhất, và khoảng cách gần nhất */
const sink = (arm: number[], body: number[], near = Infinity) => {
  const depths: number[] = [];
  let gap = Infinity;
  for (let i = 0; i < arm.length; i += 6) {
    let best = Infinity, at = 0;
    for (let j = 0; j < body.length; j += 6) {
      const x = arm[i] - body[j], y = arm[i + 1] - body[j + 1], z = arm[i + 2] - body[j + 2], d = x * x + y * y + z * z;
      if (d < best) { best = d; at = j; }
    }
    const side = (arm[i] - body[at]) * body[at + 3] + (arm[i + 1] - body[at + 1]) * body[at + 4] + (arm[i + 2] - body[at + 2]) * body[at + 5];
    // Ở xa thì pháp tuyến của đỉnh gần nhất không nói lên phía trong hay ngoài
    depths.push(best < near * near ? Math.max(0, -side) : 0);
    // Lưới Rocketbox thưa, đỉnh gần nhất có thể ở xa dù tay đã chạm mặt vải: đo theo pháp tuyến
    if (best < .06 ** 2) gap = Math.min(gap, Math.max(side, 0));
  }
  depths.sort((x, y) => x - y);
  return { depth: depths[Math.floor(depths.length * .98)] * 1000, gap: gap * 1000 };
};

const GESTURES = ['clasp', 'rub', 'slide', 'open', 'chin', 'ear'] as const;
type Internals = { gesture: { kind: string | null; t: number; dur: number; next: number; side: number } };

const setup = async (variant: Variant) => {
  const { model, clips, motion, height, kit } = CAST[variant];
  const [m, c, mo] = await Promise.all([loadGlb(model), clips ? loadGlb(clips) : null, motion ? loadGlb(motion) : null]);
  if (kit === 'valid') smoothValid(m.scene);
  if (kit === 'mpfb') hideCoveredSkin(m.scene);
  const place = PLACES[kit === 'mpfb' ? 'classroom' : 'counsel'];
  const rig = new Rig(m.scene, c?.animations ?? [], height, place.hip(height), kit, place.legs(height), mo ? new Motion(mo.scene, mo.animations) : undefined, place.recline);
  const seat = new THREE.Group(), body = new THREE.Group();
  seat.position.set(place.seat.x, 0, place.seat.z); seat.rotation.y = place.seat.yaw;
  body.position.set(...rig.offset); body.scale.setScalar(rig.scale);
  seat.add(body); body.add(m.scene); seat.updateMatrixWorld(true);
  const camera = new THREE.Vector3(...place.cam), clouds = collect(m.scene);
  let t = 0;
  const run = (emotion: Emotion, gesture: string | null, seconds: number) => {
    const g = (rig as unknown as Internals).gesture;
    for (let i = 0; i < seconds * 15; i++) {
      if (gesture) { g.kind = gesture; g.t = 1; g.dur = 99; } else { g.kind = null; g.next = 99; }
      t += 1 / 15;
      rig.update(1 / 15, t, emotion, gesture === 'chin' ? 'thinking' : gesture === 'open' ? 'responding' : 'idle', seat, camera);
    }
    seat.updateMatrixWorld(true);
  };
  const measure = () => {
    const at = (p: Part, n: number) => skinned(clouds[p], n);
    const torso = at('body', 3500), handL = at('handL', 450), handR = at('handR', 450);
    const arms = sink([...at('armL', 160), ...at('armR', 160)], torso);
    const hl = sink(handL, torso), hr = sink(handR, torso), pair = sink(handR, handL, .03);
    return { arm: arms.depth, hand: Math.max(hl.depth, hr.depth), cross: pair.depth, gapL: hl.gap, gapR: Math.min(hr.gap, pair.gap) };
  };
  return { rig, run, measure };
};

const REPORT = !!process.env.RIG_REPORT;

describe.each(Object.keys(CAST) as Variant[])('Tay của nhân vật %s', (variant) => {
  beforeEach(() => { let s = 7; vi.spyOn(Math, 'random').mockImplementation(() => (s = (s * 16807) % 2147483647) / 2147483647); });

  it('không lún vào thân, đùi hay vào nhau', async () => {
    const { run, measure } = await setup(variant);
    const rows: Record<string, ReturnType<typeof measure>> = {};
    for (const e of EMOTIONS) { run(e, null, 5); rows[e] = measure(); }
    run('NEUTRAL', null, 4);
    for (const g of GESTURES) {
      if (g === 'ear' && CAST[variant].kit === 'mpfb') continue;
      run('NEUTRAL', g, 2); rows[g] = measure();
    }
    if (REPORT) {
      console.log(variant + '\n' + Object.entries(rows).map(([k, r]) => `  ${k.padEnd(9)} ${Object.entries(r).map(([n, v]) => `${n}=${v.toFixed(0)}`).join(' ')}`).join('\n'));
      return;
    }
    for (const [name, r] of Object.entries(rows)) {
      // Áo Mai Phương hở cổ: tay giơ qua vai thì đỉnh gần nhất nằm ở mép áo, phép đo trong hay ngoài không còn đúng. Đã kiểm tra bằng mắt.
      if (variant === 'c' && name === 'ear') continue;
      expect(r.arm, `${name}: cẳng tay lún vào người (mm)`).toBeLessThan(14);
      expect(r.hand, `${name}: bàn tay lún vào người (mm)`).toBeLessThan(14);
      expect(r.cross, `${name}: hai bàn tay lún vào nhau (mm)`).toBeLessThan(5);
      // Tay trái nằm trên đùi, tay phải nằm trên đùi hoặc trên tay trái
      if ((EMOTIONS as readonly string[]).includes(name)) expect(Math.max(r.gapL, r.gapR), `${name}: bàn tay lơ lửng (mm)`).toBeLessThan(15);
    }
  }, 60_000);
});
