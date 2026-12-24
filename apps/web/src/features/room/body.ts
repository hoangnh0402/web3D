import * as THREE from 'three';

// Hình dáng thật của thân và đùi, đo từ chính lưới của từng nhân vật (kể cả quần áo) để tay đặt lên trên bề mặt
// thay vì lún vào trong. Mỗi phần là một ống quanh trục xương: bán kính thay đổi theo chiều dài và theo góc.

const RINGS = 14, SECTORS = 20;
const TAU = Math.PI * 2;
const v = new THREE.Vector3(), rel = new THREE.Vector3();

export class Tube {
  private a = new THREE.Vector3();
  private u = new THREE.Vector3();
  private e1 = new THREE.Vector3();
  private e2 = new THREE.Vector3();
  private len = 1;
  private r = new Float32Array(RINGS * SECTORS);
  /** Hướng thoát ra ngoài ở lần gọi depth() gần nhất */
  readonly normal = new THREE.Vector3();

  // from, to: đoạn ống được đo, theo tỷ lệ chiều dài trục
  constructor(private from: number, private to: number) {}

  setAxis(a: THREE.Vector3, b: THREE.Vector3, side: THREE.Vector3) {
    this.a.copy(a);
    this.u.copy(b).sub(a);
    this.len = Math.max(this.u.length(), 1e-4);
    this.u.divideScalar(this.len);
    this.e1.copy(side).addScaledVector(this.u, -side.dot(this.u)).normalize();
    this.e2.crossVectors(this.u, this.e1);
  }

  /** Đo lại bán kính từ các đỉnh lưới (tọa độ thế giới, 3 số mỗi đỉnh) */
  fit(points: Float32Array) {
    const r = this.r.fill(0);
    for (let i = 0; i < points.length; i += 3) {
      rel.set(points[i], points[i + 1], points[i + 2]).sub(this.a);
      const ring = Math.round(((rel.dot(this.u) / this.len - this.from) / (this.to - this.from)) * (RINGS - 1));
      if (ring < 0 || ring >= RINGS) continue;
      const x = rel.dot(this.e1), y = rel.dot(this.e2);
      const at = ring * SECTORS + (Math.round((Math.atan2(y, x) / TAU + 1) * SECTORS) % SECTORS);
      r[at] = Math.max(r[at], Math.hypot(x, y));
    }
    // Ô không có đỉnh nào lấy trung bình các ô lân cận, lan dần cho tới khi kín
    for (let pass = 0; pass < RINGS; pass++) {
      const src = r.slice();
      let empty = false;
      for (let i = 0; i < RINGS; i++) for (let j = 0; j < SECTORS; j++) {
        if (src[i * SECTORS + j] > 0) continue;
        let sum = 0, n = 0;
        for (const k of [i * SECTORS + ((j + 1) % SECTORS), i * SECTORS + ((j + SECTORS - 1) % SECTORS), i > 0 ? (i - 1) * SECTORS + j : -1, i < RINGS - 1 ? (i + 1) * SECTORS + j : -1]) {
          if (k >= 0 && src[k] > 0) { sum += src[k]; n++; }
        }
        if (n) r[i * SECTORS + j] = sum / n; else empty = true;
      }
      if (!empty) break;
    }
  }

  /** Độ lún của quả cầu bán kính rad đặt tại p: dương là đang lún, âm là còn cách bề mặt. -Infinity khi nằm ngoài hai đầu ống. */
  depth(p: THREE.Vector3, rad: number) {
    rel.copy(p).sub(this.a);
    const t = (rel.dot(this.u) / this.len - this.from) / (this.to - this.from);
    if (t < 0 || t > 1) return -Infinity;
    const x = rel.dot(this.e1), y = rel.dot(this.e2), dist = Math.hypot(x, y);
    const ring = Math.min(t * (RINGS - 1), RINGS - 1.001), i = Math.floor(ring), fi = ring - i;
    const sector = ((Math.atan2(y, x) / TAU + 1) % 1) * SECTORS, j = Math.floor(sector) % SECTORS, fj = sector - Math.floor(sector), j1 = (j + 1) % SECTORS;
    const at = (q: number) => this.r[q * SECTORS + j] * (1 - fj) + this.r[q * SECTORS + j1] * fj;
    if (dist > 1e-5) this.normal.copy(this.e1).multiplyScalar(x / dist).addScaledVector(this.e2, y / dist);
    else this.normal.copy(this.e1);
    return at(i) * (1 - fi) + at(i + 1) * fi + rad - dist;
  }
}

interface Skin { mesh: THREE.SkinnedMesh; ids: number[] }
export type LimbPart = 'torso' | 'L_Thigh' | 'R_Thigh' | 'L_Forearm' | 'R_Forearm' | 'L_UpperArm' | 'R_UpperArm' | 'L_Hand' | 'R_Hand';
const PARTS: LimbPart[] = ['torso', 'L_Thigh', 'R_Thigh', 'L_Forearm', 'R_Forearm', 'L_UpperArm', 'R_UpperArm', 'L_Hand', 'R_Hand'];
const TORSO = new Set(['Pelvis', 'Spine', 'Spine1', 'Spine2']);
const LIMIT: Partial<Record<LimbPart, number>> = { torso: 1600, L_Thigh: 700, R_Thigh: 700 };

/** Chia đỉnh lưới theo phần cơ thể mà nó bám chặt vào, bỏ đỉnh ở chỗ giáp ranh (nách, cổ) */
const collect = (root: THREE.Object3D, nameOf: Map<THREE.Object3D, string>) => {
  const out = Object.fromEntries(PARTS.map((p) => [p, [] as Skin[]])) as Record<LimbPart, Skin[]>;
  const known = new Set<string>([...PARTS, ...TORSO, 'Neck', 'Head', 'L_Clavicle', 'R_Clavicle', 'L_Calf', 'R_Calf', 'L_Foot', 'R_Foot']);
  const partOf = (bone: THREE.Object3D): number => {
    // Xương phụ (xoắn cẳng tay, ngực, ngón tay) tính theo xương chính gần nhất phía trên
    for (let o: THREE.Object3D | null = bone; o; o = o.parent) {
      const n = nameOf.get(o);
      if (n && known.has(n)) return TORSO.has(n) ? 0 : PARTS.indexOf(n as LimbPart);
    }
    return -1;
  };
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const parts = mesh.skeleton.bones.map(partOf), J = mesh.geometry.attributes.skinIndex, W = mesh.geometry.attributes.skinWeight;
    const ids: number[][] = PARTS.map(() => []), sum = new Float32Array(PARTS.length);
    for (let i = 0; i < J.count; i++) {
      sum.fill(0);
      for (let k = 0; k < 4; k++) { const p = parts[J.getComponent(i, k)]; if (p >= 0) sum[p] += W.getComponent(i, k); }
      let best = 0;
      for (let p = 1; p < sum.length; p++) if (sum[p] > sum[best]) best = p;
      if (sum[best] > .5) ids[best].push(i);
    }
    ids.forEach((list, p) => { if (list.length) out[PARTS[p]].push({ mesh, ids: list }); });
  });
  PARTS.forEach((p) => {
    const limit = LIMIT[p] ?? 400, total = out[p].reduce((n, s) => n + s.ids.length, 0), stride = total / limit;
    if (stride > 1) out[p].forEach((s) => { s.ids = Array.from({ length: Math.floor(s.ids.length / stride) }, (_, i) => s.ids[Math.floor(i * stride)]); });
  });
  return out;
};

export class BodyShape {
  readonly torso = new Tube(-.25, 1);
  readonly thighs = { L: new Tube(-.05, 1.02), R: new Tube(-.05, 1.02) };
  private skins: Record<LimbPart, Skin[]>;
  private buffers = new Map<LimbPart, Float32Array>();
  private turn = -1;

  constructor(root: THREE.Object3D, private bones: Record<string, THREE.Object3D>) {
    this.skins = collect(root, new Map(Object.entries(bones).map(([n, o]) => [o, n])));
  }

  /** Vị trí hiện tại của các đỉnh mẫu, đã uốn theo xương. Cần cập nhật matrixWorld trước. */
  points(part: LimbPart) {
    const skins = this.skins[part];
    let out = this.buffers.get(part);
    if (!out) this.buffers.set(part, out = new Float32Array(skins.reduce((n, s) => n + s.ids.length, 0) * 3));
    let k = 0;
    for (const { mesh, ids } of skins) for (const i of ids) {
      v.fromBufferAttribute(mesh.geometry.attributes.position, i);
      mesh.applyBoneTransform(i, v);
      v.applyMatrix4(mesh.matrixWorld);
      out[k++] = v.x; out[k++] = v.y; out[k++] = v.z;
    }
    return out;
  }

  /** Trục đi theo xương ở mọi khung hình; bán kính đổi rất chậm nên mỗi khung hình chỉ đo lại một phần */
  update(side: THREE.Vector3) {
    const p = (n: string) => new THREE.Vector3().setFromMatrixPosition(this.bones[n].matrixWorld);
    this.torso.setAxis(p('Pelvis'), p('Neck'), side);
    this.thighs.L.setAxis(p('L_Thigh'), p('L_Calf'), side);
    this.thighs.R.setAxis(p('R_Thigh'), p('R_Calf'), side);
    const first = this.turn < 0;
    this.turn = (this.turn + 1) % 3;
    if (first || this.turn === 0) this.torso.fit(this.points('torso'));
    if (first || this.turn === 1) this.thighs.L.fit(this.points('L_Thigh'));
    if (first || this.turn === 2) this.thighs.R.fit(this.points('R_Thigh'));
  }

  /** Cần nhấc quả cầu tại p lên bao nhiêu để nằm vừa trên mặt đùi (âm là đang hở). -Infinity khi không ở phía trên đùi nào. */
  lift(p: THREE.Vector3, rad: number) {
    let best = -Infinity;
    for (const tube of [this.thighs.L, this.thighs.R]) {
      v.copy(p);
      let total = 0, ok = true;
      for (let i = 0; i < 4; i++) {
        const d = tube.depth(v, rad), ny = tube.normal.y;
        if (d === -Infinity || (d < 0 && ny < .35)) { ok = false; break; }
        const step = d / Math.max(ny, .4);
        v.y += step; total += step;
        if (Math.abs(step) < 5e-4) break;
      }
      // Lặp dở rồi trượt khỏi sườn đùi: phần đã nhấc vẫn cần thiết nếu lúc đầu đang lún
      if (ok || total > 0) best = Math.max(best, total);
    }
    return best;
  }

  /** Bán kính (kể cả tay áo) dọc theo một đoạn xương, đo ở tư thế hiện tại, chia đều thành 5 điểm từ gốc tới ngọn */
  profile(part: LimbPart, from: THREE.Vector3, to: THREE.Vector3) {
    const pts = this.points(part), axis = to.clone().sub(from), len = axis.length(), bins: number[][] = [[], [], [], [], []], q = new THREE.Vector3();
    axis.divideScalar(len);
    for (let i = 0; i < pts.length; i += 3) {
      q.set(pts[i], pts[i + 1], pts[i + 2]).sub(from);
      const t = q.dot(axis);
      const bin = Math.round((t / len) * 4);
      if (bin >= 0 && bin < 5) bins[bin].push(Math.sqrt(Math.max(q.lengthSq() - t * t, 0)));
    }
    const all = bins.flat().sort((x, y) => x - y), typical = all[Math.floor(all.length / 2)] ?? .035;
    return bins.map((b) => (b.length ? b.sort((x, y) => x - y)[Math.floor((b.length - 1) * .85)] : typical));
  }
}
