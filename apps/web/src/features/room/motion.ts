import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

// Chuyển động ghi từ người thật của Microsoft Rocketbox (MIT, cùng bộ clip ngồi của Tuấn Kiệt, Mai Phương) cho các nhân vật
// không có động tác riêng (VALID, MPFB). Không chép nguyên tư thế, vì khung xương và dáng ngồi khác nhau:
// chỉ lấy độ lệch xoay của từng xương so với dáng trung bình của clip (thở, đổi trọng tâm, nghiêng đầu, nhún vai)
// rồi chồng lên tư thế ngồi dựng bằng IK. Tay vẫn đặt trên đùi, thân và đầu sống động như người thật.

export const MOTION_BONES = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'L_Clavicle', 'R_Clavicle'] as const;
type MotionBone = (typeof MOTION_BONES)[number];
// Mức chồng chuyển động lên từng xương: đầu đã có hướng nhìn riêng nên nhận ít hơn
const GAIN: Record<MotionBone, number> = { Pelvis: .5, Spine: .8, Spine1: .8, Spine2: .8, Neck: .6, Head: .5, L_Clavicle: .7, R_Clavicle: .7 };
const SAMPLES = 32;

interface Mean { local: THREE.Quaternion; parent: THREE.Quaternion }

const accumulate = (sum: THREE.Vector4, q: THREE.Quaternion, w: number) => {
  // Quaternion q và -q là cùng một phép xoay: lật dấu cho cùng phía trước khi cộng
  const sign = sum.lengthSq() > 0 && sum.x * q.x + sum.y * q.y + sum.z * q.z + sum.w * q.w < 0 ? -1 : 1;
  sum.x += q.x * w * sign; sum.y += q.y * w * sign; sum.z += q.z * w * sign; sum.w += q.w * w * sign;
};
const toQuat = (v: THREE.Vector4, out: THREE.Quaternion) => out.set(v.x, v.y, v.z, v.w).normalize();

export class Motion {
  private root: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private actions: Record<string, THREE.AnimationAction> = {};
  private means: Record<string, Record<string, Mean>> = {};
  private bones: Partial<Record<MotionBone, THREE.Object3D>> = {};
  private clip = '';
  private q = new THREE.Quaternion();
  private m = new THREE.Quaternion();
  private p = new THREE.Quaternion();

  constructor(skeleton: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.root = cloneSkinned(skeleton);
    this.root.traverse(o => {
      const name = o.name.replace(/^Bip01_/, '') as MotionBone;
      if (o.name.startsWith('Bip01_') && (MOTION_BONES as readonly string[]).includes(name)) this.bones[name] = o;
    });
    this.mixer = new THREE.AnimationMixer(this.root);
    clips.forEach(clip => {
      const action = this.mixer.clipAction(clip);
      this.actions[clip.name] = action;
      // Dáng trung bình của clip: lấy mẫu đều suốt chiều dài clip
      const sums = Object.fromEntries(MOTION_BONES.map(n => [n, { local: new THREE.Vector4(0, 0, 0, 0), parent: new THREE.Vector4(0, 0, 0, 0) }]));
      action.play();
      for (let i = 0; i < SAMPLES; i++) {
        this.mixer.setTime((clip.duration * i) / SAMPLES);
        this.root.updateMatrixWorld(true);
        MOTION_BONES.forEach(n => {
          const bone = this.bones[n];
          if (!bone?.parent) return;
          accumulate(sums[n].local, bone.quaternion, 1);
          accumulate(sums[n].parent, bone.parent.getWorldQuaternion(this.q), 1);
        });
      }
      action.stop();
      this.means[clip.name] = Object.fromEntries(MOTION_BONES.map(n => [n, { local: toQuat(sums[n].local, new THREE.Quaternion()), parent: toQuat(sums[n].parent, new THREE.Quaternion()) }]));
    });
    this.mixer.setTime(0);
  }

  play(name: string) {
    if (this.clip === name || !this.actions[name]) return;
    const next = this.actions[name], prev = this.actions[this.clip];
    next.reset().setLoop(THREE.LoopPingPong, Infinity).fadeIn(1.2).play();
    prev?.fadeOut(1.2);
    this.clip = name;
  }

  update(dt: number) {
    this.mixer.update(dt);
    this.root.updateMatrixWorld(true);
  }

  /** Độ lệch xoay của xương so với dáng trung bình, theo trục thế giới của khung xương nguồn (nhân vật quay về +z) */
  delta(name: MotionBone, out: THREE.Quaternion): THREE.Quaternion {
    const bone = this.bones[name];
    out.identity();
    if (!bone) return out;
    // Đang chuyển giữa hai clip thì dáng trung bình cũng pha theo trọng số của từng clip
    const local = new THREE.Vector4(0, 0, 0, 0), parent = new THREE.Vector4(0, 0, 0, 0);
    let total = 0;
    Object.entries(this.actions).forEach(([clip, action]) => {
      const w = action.isRunning() ? action.getEffectiveWeight() : 0;
      if (w <= 0) return;
      accumulate(local, this.means[clip][name].local, w);
      accumulate(parent, this.means[clip][name].parent, w);
      total += w;
    });
    if (total <= 0) return out;
    toQuat(local, this.m);
    toQuat(parent, this.p);
    // q = d * m trong hệ của xương cha, đổi d sang trục thế giới tại dáng trung bình
    const d = this.q.copy(bone.quaternion).multiply(this.m.invert());
    out.copy(this.p).multiply(d).multiply(this.p.invert());
    return out.slerp(new THREE.Quaternion(), 1 - GAIN[name]);
  }

  dispose() {
    this.mixer.stopAllAction();
  }
}
