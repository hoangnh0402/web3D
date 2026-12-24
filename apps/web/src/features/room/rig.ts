import * as THREE from 'three';
import type { Emotion } from '@lab-fourt/shared';
import { BodyShape } from './body';
import { MOTION_BONES, type Motion } from './motion';

export type Activity = 'idle' | 'listening' | 'thinking' | 'responding';
type V3 = [number, number, number];

// Tư thế theo cảm xúc, tính trong hệ tọa độ của chỗ ngồi: x+ bên trái nhân vật, z+ phía trước, y tính từ sàn.
// Ngôn ngữ cơ thể mang phần lớn cảm xúc, nên mỗi trạng thái có chỗ đặt tay và độ nghiêng thân riêng.
// left, right chỉ còn dùng phần lệch ngang và trước sau; độ cao do mặt đùi thật quyết định (xem body.ts). Bàn tay đặt theo ba thông số:
// at: vị trí dọc đùi (0 sát hông, 1 đầu gối), lap: mức đưa hai tay vào giữa lòng đặt chồng lên nhau,
// grip: độ co ngón (1 là bàn tay thả lỏng tự nhiên, lớn hơn là bấu, nắm).
// back: mức ngồi tựa lưng ghế (0 ngồi mép ghế, 1 lùi sâu vào và ngả lưng), chỉ có tác dụng ở ghế có lưng tựa đủ sâu.
interface Pose { left: V3; right: V3; aimL: V3; aimR: V3; lean: number; shoulders: number; contact: number; away: [number, number]; at: number; lap: number; grip: number; tilt: number; back: number }
const OUT: V3 = [.28, -.1, 1], IN: V3 = [-.85, -.1, .5];
const mirror = ([x, y, z]: V3): V3 => [-x, y, z];
const POSES: Record<Emotion, Pose> = {
  NEUTRAL: { left: [.09, .575, .22], right: [-.03, .595, .25], aimL: IN, aimR: mirror(IN), lean: .03, shoulders: 0, contact: .72, away: [.3, .12], at: .44, lap: .65, grip: 1, tilt: .05, back: .6 },
  ANXIOUS: { left: [.04, .585, .25], right: [-.05, .605, .26], aimL: IN, aimR: mirror(IN), lean: .1, shoulders: .05, contact: .45, away: [.34, .28], at: .42, lap: 1, grip: 1.25, tilt: .02, back: 0 },
  SAD: { left: [.07, .57, .21], right: [-.08, .58, .21], aimL: IN, aimR: mirror(IN), lean: .24, shoulders: -.03, contact: .28, away: [.16, .42], at: .4, lap: .9, grip: .9, tilt: .07, back: .45 },
  TENSE: { left: [.17, .6, .34], right: [-.17, .6, .34], aimL: OUT, aimR: mirror(OUT), lean: .12, shoulders: .09, contact: .6, away: [.22, .08], at: .56, lap: 0, grip: 1.1, tilt: 0, back: 0 },
  RELIEVED: { left: [.1, .575, .22], right: [-.04, .59, .25], aimL: IN, aimR: mirror(IN), lean: -.07, shoulders: -.03, contact: .8, away: [.26, .1], at: .46, lap: .2, grip: .95, tilt: .07, back: 1 },
  HESITANT: { left: [.13, .58, .23], right: [.05, .6, .25], aimL: IN, aimR: mirror(IN), lean: .05, shoulders: .03, contact: .4, away: [.38, .2], at: .42, lap: .85, grip: 1.15, tilt: .08, back: .25 },
  ANGRY: { left: [.17, .6, .34], right: [-.17, .6, .34], aimL: OUT, aimR: mirror(OUT), lean: .14, shoulders: .1, contact: .7, away: [.2, .06], at: .58, lap: 0, grip: 1.2, tilt: -.01, back: 0 },
};
const THINK_AWAY: [number, number] = [.42, -.16];

// Cử chỉ nhỏ chen vào lúc ngồi, để người không bất động như ma-nơ-canh và không lặp lại một dáng suốt buổi.
// clasp: đan hai bàn tay, nắm chặt hơn; rub: xoa hai tay vào nhau; slide: vuốt tay dọc đùi; ear: đưa tay chạm tai, vén tóc;
// shift: đổi trọng tâm, nhích người; chin: chống cằm lúc suy nghĩ; open: ngửa bàn tay lúc đang nói.
type GestureKind = 'clasp' | 'rub' | 'slide' | 'ear' | 'shift' | 'chin' | 'open';
const GESTURES: Record<Emotion, Partial<Record<GestureKind, number>>> = {
  NEUTRAL: { slide: 2, shift: 2, clasp: 1, ear: 1 },
  ANXIOUS: { rub: 3, clasp: 3, ear: 1, shift: 1 },
  SAD: { clasp: 2, shift: 1, slide: 1 },
  TENSE: { rub: 2, shift: 2 },
  RELIEVED: { shift: 2, slide: 2, ear: 1 },
  HESITANT: { ear: 2, clasp: 2, rub: 1 },
  ANGRY: { shift: 2 },
};
// Thời gian giữ cử chỉ (giây) và độ co ngón của bàn tay làm cử chỉ
const GESTURE_HOLD: Record<GestureKind, [number, number]> = { clasp: [3.5, 1.45], rub: [2.6, 1.1], slide: [1.6, .9], ear: [1.5, .7], shift: [3, 1], chin: [4, 1.45], open: [1.8, .45] };
const pickGesture = (weights: Partial<Record<GestureKind, number>>): GestureKind | null => {
  const list = Object.entries(weights) as [GestureKind, number][];
  let r = Math.random() * list.reduce((n, [, w]) => n + w, 0);
  for (const [k, w] of list) if ((r -= w) <= 0) return k;
  return null;
};
const ease = (x: number) => { const c = THREE.MathUtils.clamp(x, 0, 1); return c * c * (3 - 2 * c); };

// Mỗi cảm xúc chọn một động tác ngồi có sẵn làm nền cho thân và đầu, phần tay do IK đảm nhiệm.
// Clip "relaxed" của Rocketbox khom vai, chống hai tay rộng lên đầu gối, trông như sắp đứng dậy; nhẹ nhõm thì ngồi thở đều và tựa lưng.
const CLIP: Record<Emotion, string> = { NEUTRAL: 'breathe', ANXIOUS: 'breathe', SAD: 'neutral', TENSE: 'waiting', RELIEVED: 'breathe', HESITANT: 'breathe', ANGRY: 'waiting' };
// Nhân vật mượn chuyển động Rocketbox chỉ nhận phần thân và đầu, nên dùng được cả clip bồn chồn (tay do IK giữ trên đùi)
const MOTION_CLIP: Record<Emotion, string> = { ...CLIP, ANXIOUS: 'anxious', HESITANT: 'thoughtful', RELIEVED: 'relaxed' };

const FACE: Record<Emotion, Record<string, number>> = {
  NEUTRAL: { MouthSmile: .06 },
  ANXIOUS: { BrowInnerUp: .6, MouthPress: .3, EyeWide: .18, MouthFrown: .08 },
  SAD: { BrowInnerUp: .85, MouthFrown: .5, EyeSquint: .22, CheekSquint: .08 },
  TENSE: { BrowDown: .5, MouthPress: .5, EyeSquint: .3 },
  RELIEVED: { MouthSmile: .5, CheekSquint: .3, EyeSquint: .15, BrowInnerUp: .12 },
  HESITANT: { BrowInnerUp: .4, MouthPress: .24, BrowOuterUp: .12, MouthDimple: .14 },
  ANGRY: { BrowDown: .75, MouthPress: .6, EyeSquint: .35, MouthFrown: .2 },
};
const FACE_KEYS = ['BrowInnerUp', 'BrowDown', 'BrowOuterUp', 'CheekSquint', 'EyeSquint', 'EyeWide', 'MouthPress', 'MouthFrown', 'MouthSmile', 'MouthDimple'];
// Khẩu hình tiếng Việt chủ yếu là các nguyên âm mở, xen phụ âm môi và răng.
const VISEMES = ['VI_10_aa', 'VI_11_E', 'VI_10_aa', 'VI_13_O', 'VI_08_nn', 'VI_12_I', 'VI_04_DD', 'VI_14_U', 'VI_01_PP', 'VI_10_aa', 'VI_07_SS', 'VI_11_E', 'VI_02_FF'];
const SYLLABLE = 1 / 5.2;

// Nhân vật VALID dùng khung xương HumanIK và bộ biểu cảm riêng, đổi về cùng tên với Rocketbox để dùng chung logic bên dưới.
const VALID_BONES: Record<string, string> = {
  Hips: 'Pelvis', Spine: 'Spine', Spine1: 'Spine1', Spine2: 'Spine2', Neck: 'Neck', Head: 'Head', RightEye: 'REye', LeftEye: 'LEye',
  ...Object.fromEntries((['Left', 'Right'] as const).flatMap(side => {
    const s = side[0];
    return [
      [`${side}Shoulder`, `${s}_Clavicle`], [`${side}Arm`, `${s}_UpperArm`], [`${side}ForeArm`, `${s}_Forearm`], [`${side}Hand`, `${s}_Hand`],
      [`${side}UpLeg`, `${s}_Thigh`], [`${side}Leg`, `${s}_Calf`], [`${side}Foot`, `${s}_Foot`], [`${side}ToeBase`, `${s}_Toe0`],
      [`${side}HandIndex1`, `${s}_Finger1`], [`${side}HandMiddle1`, `${s}_Finger2`], [`${side}HandPinky1`, `${s}_Finger4`],
    ];
  })),
};
// Tên biểu cảm VALID (bỏ hậu tố _h) -> tên dùng trong app, kèm hệ số vì độ mạnh của hai bộ khác nhau
const VALID_MORPHS: Record<string, [string, number][]> = {
  Rpityful: [['BrowInnerUp', .9]], Lpityful: [['BrowInnerUp', .9]],
  RbrowDown: [['BrowDown', 1]], LbrowDown: [['BrowDown', 1]],
  RRbrowUp: [['BrowOuterUp', 1]], LLbrowUp: [['BrowOuterUp', 1]],
  Rsquint: [['EyeSquint', .8], ['CheekSquint', .5]], Lsquint: [['EyeSquint', .8], ['CheekSquint', .5]],
  ReyeOpen: [['EyeWide', .8]], LeyeOpen: [['EyeWide', .8]],
  ReyeClose: [['EyeBlink', 1]], LeyeClose: [['EyeBlink', 1]],
  MPB_Down: [['MouthPress', .6]],
  RmouthSad: [['MouthFrown', .9]], LmouthSad: [['MouthFrown', .9]],
  RsmileClose: [['MouthSmile', .85]], LsmileClose: [['MouthSmile', .85]],
  RlipCorner: [['MouthDimple', .6]], LlipCorner: [['MouthDimple', .6]],
  AE_AA: [['VI_10_aa', .8]], Ax_E: [['VI_11_E', .8]], AO_a: [['VI_13_O', .8]], TD_I: [['VI_12_I', .8]], H_EST: [['VI_08_nn', .6], ['VI_04_DD', .7]],
  UW_U: [['VI_14_U', .8]], MPB_Up: [['VI_01_PP', .8]], S: [['VI_07_SS', .8]], FV: [['VI_02_FF', .8]],
  MouthOpen: [['JawOpen', 1]],
};
// Học sinh dựng bằng MPFB (MakeHuman): khung xương "default" của MPFB. GLTFLoader bỏ dấu chấm trong tên nút,
// nên "eye.L" thành "eyeL". Cột sống MPFB đánh số từ trên xuống: spine05 sát hông, spine01 sát cổ.
const MPFB_BONES: Record<string, string> = {
  root: 'Pelvis', spine05: 'Spine', spine03: 'Spine1', spine01: 'Spine2', neck01: 'Neck', head: 'Head', eyeR: 'REye', eyeL: 'LEye',
  ...Object.fromEntries((['L', 'R'] as const).flatMap(s => [
    [`shoulder01${s}`, `${s}_Clavicle`], [`upperarm01${s}`, `${s}_UpperArm`], [`lowerarm01${s}`, `${s}_Forearm`], [`wrist${s}`, `${s}_Hand`],
    [`upperleg01${s}`, `${s}_Thigh`], [`lowerleg01${s}`, `${s}_Calf`], [`foot${s}`, `${s}_Foot`], [`toe1-1${s}`, `${s}_Toe0`],
    [`finger2-1${s}`, `${s}_Finger1`], [`finger3-1${s}`, `${s}_Finger2`], [`finger5-1${s}`, `${s}_Finger4`],
  ])),
};
// Biểu cảm ARKit (faceunits01) và khẩu hình kiểu Microsoft (visemes01) của MakeHuman -> tên dùng trong app
const MPFB_MORPHS: Record<string, [string, number][]> = {
  browInnerUp: [['BrowInnerUp', .9]], browDownLeft: [['BrowDown', .9]], browDownRight: [['BrowDown', .9]],
  browOuterUpLeft: [['BrowOuterUp', 1]], browOuterUpRight: [['BrowOuterUp', 1]],
  cheekSquintLeft: [['CheekSquint', .7]], cheekSquintRight: [['CheekSquint', .7]],
  eyeSquintLeft: [['EyeSquint', .7]], eyeSquintRight: [['EyeSquint', .7]], eyeWideLeft: [['EyeWide', .8]], eyeWideRight: [['EyeWide', .8]],
  eyeBlinkLeft: [['EyeBlink', 1]], eyeBlinkRight: [['EyeBlink', 1]],
  mouthPressLeft: [['MouthPress', .7]], mouthPressRight: [['MouthPress', .7]], mouthFrownLeft: [['MouthFrown', .9]], mouthFrownRight: [['MouthFrown', .9]],
  mouthSmileLeft: [['MouthSmile', .8]], mouthSmileRight: [['MouthSmile', .8]], mouthDimpleLeft: [['MouthDimple', .6]], mouthDimpleRight: [['MouthDimple', .6]],
  jawOpen: [['JawOpen', 1]],
  aa_02: [['VI_10_aa', .8]], ey_eh_uh_04: [['VI_11_E', .8]], ow_08: [['VI_13_O', .8]], y_iy_ih_ix_06: [['VI_12_I', .8]], w_uw_07: [['VI_14_U', .8]],
  d_t_n_19: [['VI_08_nn', .6], ['VI_04_DD', .7]], p_b_m_21: [['VI_01_PP', .8]], s_z_15: [['VI_07_SS', .8]], f_v_18: [['VI_02_FF', .8]],
};
const MPFB_FINGERS: Record<string, string> = { 1: 'Thumb', 2: 'Index', 3: 'Middle', 4: 'Ring', 5: 'Pinky' };

// Bàn tay VALID ở tư thế chữ T, ngón duỗi thẳng; co nhẹ từng đốt cho bàn tay thả lỏng
const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'];
const CURL = [.32, .5, .36];
const FINGER_CURL_SIGN = -1;
// Ngón cái ở tư thế chữ T chĩa thẳng xuống, xoay ngược chiều co để đưa về sát ngón trỏ
const THUMB = [-.85, .15, .2];
// Bàn tay để hờ trên đùi: ngón chùng vừa phải, ôm theo mặt cong của đùi
const THIGH_CURL = .72;

// open: góc duỗi hết cỡ khi ngón chạm mặt đùi hoặc bàn tay kia
interface Finger { side: 'L' | 'R'; bone: THREE.Object3D; curl: number; open: number; name: string; seg: number; thumb?: boolean }
type Side = 'L' | 'R';
interface Ball { p: THREE.Vector3; r: number }
const ROCKETBOX_FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'];

const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), e = new THREE.Vector3(), f = new THREE.Vector3();
const damp = (rate: number, dt: number) => 1 - Math.exp(-dt * rate);
const pos = (o: THREE.Object3D, out: THREE.Vector3) => out.setFromMatrixPosition(o.matrixWorld);

// Xoay một xương theo trục thế giới, chồng lên động tác đang chạy
const rotateWorld = (bone: THREE.Object3D, q: THREE.Quaternion) => {
  bone.parent!.getWorldQuaternion(q1);
  q2.copy(q1).invert().multiply(q).multiply(q1);
  bone.quaternion.premultiply(q2);
};
const turn = (bone: THREE.Object3D, axis: THREE.Vector3, angle: number) => {
  rotateWorld(bone, new THREE.Quaternion().setFromAxisAngle(axis, angle));
};
const aim = (bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) => {
  rotateWorld(bone, new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize()));
  bone.updateMatrixWorld(true);
};

// IK hai đoạn cho tay và chân: khớp giữa nằm trên mặt phẳng hướng về điểm pole
const solve = (upper: THREE.Object3D, mid: THREE.Object3D, end: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3) => {
  pos(upper, a); pos(mid, b); pos(end, c);
  const l1 = a.distanceTo(b), l2 = b.distanceTo(c);
  const dir = d.copy(target).sub(a);
  const dist = THREE.MathUtils.clamp(dir.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
  dir.normalize();
  const x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(l1 * l1 - x * x, 0));
  const perp = e.copy(pole).sub(a);
  perp.addScaledVector(dir, -perp.dot(dir)).normalize();
  const joint = f.copy(a).addScaledVector(dir, x).addScaledVector(perp, h);
  aim(upper, b.clone().sub(a), joint.clone().sub(a));
  const reach = a.clone().addScaledVector(dir, dist);
  pos(mid, b); pos(end, c);
  aim(mid, c.clone().sub(b), reach.sub(b));
};

// Hai bàn chân lệch nhau một chút, ngồi đối xứng tuyệt đối trông như ma-nơ-canh
const FEET = { L: { x: .15, z: .44 }, R: { x: .09, z: .35 } };
const ANKLE = .095;
// Ngả hông về sau rồi bù lại ở cột sống tạo dáng ngồi thả lỏng trên sofa, hơi đổ trọng tâm sang một bên
const SLOUCH = .13, HIP_ROLL = .035;

export class Rig {
  readonly scale: number = 1;
  offset: V3 = [0, 0, 0];
  private mixer: THREE.AnimationMixer;
  private actions: Record<string, THREE.AnimationAction>;
  private clip = '';
  private bones: Record<string, THREE.Object3D> = {};
  private morphs: Record<string, [THREE.Mesh, number, number][]> = {};
  private fingers: Finger[] = [];
  private rest: THREE.Quaternion[] = [];
  private posed: boolean;
  // Độ hạ xương đòn lúc nghỉ. Trục xương đòn của VALID ngược chiều Rocketbox nên có thêm dấu riêng;
  // VALID hạ tay từ tư thế chữ T nên cần hạ vai sâu hơn, nếu không vai áo phồng như độn vai.
  private shoulderDrop = -.1;
  private clavicleSign = 1;
  // Nhân vật dựng tư thế hoàn toàn bằng IK, ngón tay bắt đầu từ tư thế chữ T nên phải khép và co lại
  private flatHands = false;
  // Hình dáng thân, đùi và độ dày cánh tay, bàn tay đo từ lưới thật, để tay nằm trên bề mặt chứ không lún vào
  private shape!: BodyShape;
  private arms!: Record<Side, { upper: number[]; fore: number[]; palm: number; finger: number }>;
  private chains: Record<Side, Record<string, THREE.Object3D[]>> = { L: {}, R: {} };
  // Góc xoay khuỷu quanh trục vai - cổ tay để tránh thân, làm mượt giữa các khung hình
  private swivel: Record<Side, number | null> = { L: null, R: null };
  // Ước lượng ban đầu của độ cao cổ tay trên trục đùi (m), sau đó chỉnh theo mặt đùi thật
  private thighTop = .088;
  // Nét cười nhẹ thêm vào các trạng thái không tiêu cực: học sinh trông hiền, dễ gần thay vì mặt đơ
  private warmth = 0;
  // Mí trên hạ sẵn một phần: mắt mở hết cỡ, lộ lòng trắng quanh tròng đen trông như đang nhìn trừng trừng.
  // Học sinh MPFB có mắt to hơn (nét mặt làm mềm) nên hạ nhiều hơn.
  private lid = 0;
  private face: Record<string, number> = {};
  private restHead = new THREE.Vector3();
  // Mỗi mắt một hướng gốc: nhân vật nam VALID có xương mắt trái, phải xoay khác nhau ở tư thế gốc
  private restEyeR = new THREE.Vector3();
  private restEyeL = new THREE.Vector3();
  private blink = { next: 2, t: 0, again: false };
  private hands = { l: new THREE.Vector3(), r: new THREE.Vector3(), aimL: new THREE.Vector3(), aimR: new THREE.Vector3(), lean: 0, shoulders: 0, at: .45, lap: 0, grip: 1, tilt: 0, back: 0 };
  // Cử chỉ đang làm: weight là độ đưa tay tới tư thế cử chỉ (0..1), side là bên đổi trọng tâm
  private gesture: { kind: GestureKind | null; t: number; dur: number; next: number; side: number; weight: number } = { kind: null, t: 0, dur: 0, next: 4 + Math.random() * 4, side: 1, weight: 0 };
  private rootZ = 0;
  // Tỷ lệ vóc người so với người lớn 1,7 m, để khoảng cách cử chỉ (tay tới cằm, tới tai) co theo trẻ em
  private body = 1;
  private noRaise = false;
  private gaze = { yaw: 0, pitch: 0, eyeYaw: 0, eyePitch: 0, wantYaw: 0, wantPitch: 0, next: 0, microYaw: 0, microPitch: 0, microNext: 0 };
  private speech = { t: 0, viseme: '', value: 0, nod: 0, nodNext: 3 };
  private placed = false;
  private touched: { bone: THREE.Object3D; pose: THREE.Quaternion }[] = [];

  // legs: tỷ lệ chân so với người lớn, để bàn chân trẻ em đặt gần ghế hơn và chạm sàn
  // motion: chuyển động Rocketbox mượn cho nhân vật không có động tác riêng (xem motion.ts)
  // recline: khoảng hông được lùi sâu vào ghế khi ngồi tựa lưng (m), 0 với ghế không có chỗ tựa
  constructor(private root: THREE.Object3D, clips: THREE.AnimationClip[], height: number, hip: V3, kit: 'rocketbox' | 'valid' | 'mpfb' = 'rocketbox', private legs = 1, private motion?: Motion, private recline = 0) {
    this.body = height / 1.7;
    this.rootZ = root.position.z;
    // VALID và MPFB đều tính bằng mét, không có động tác nền, tư thế ngồi dựng hoàn toàn bằng IK
    const valid = kit !== 'rocketbox';
    const mpfb = kit === 'mpfb';
    if (valid) { this.shoulderDrop = -.17; this.clavicleSign = -1; this.flatHands = true; this.lid = .1; }
    if (mpfb) { this.warmth = .16; this.lid = .2; this.noRaise = true; }
    this.posed = clips.length > 0;
    this.mixer = new THREE.AnimationMixer(root);
    this.actions = Object.fromEntries(clips.map(clip => [clip.name, this.mixer.clipAction(clip)]));
    const fingerBones: Record<string, THREE.Object3D> = {};
    root.traverse(o => {
      if (mpfb) {
        if (MPFB_BONES[o.name]) this.bones[MPFB_BONES[o.name]] = o;
        const m = o.name.match(/^finger([1-5])-([123])(L|R)$/);
        if (m) fingerBones[`${m[3]}${MPFB_FINGERS[m[1]]}${m[2]}`] = o;
      } else if (valid) {
        if (VALID_BONES[o.name]) this.bones[VALID_BONES[o.name]] = o;
        const m = o.name.match(/^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)([123])$/);
        if (m) fingerBones[`${m[1][0]}${m[2]}${m[3]}`] = o;
      } else if (o.name.startsWith('Bip01_')) {
        this.bones[o.name.slice(6)] = o;
        // Ngón Rocketbox: Finger2 là gốc ngón giữa, Finger21 và Finger22 là hai đốt sau
        const m = o.name.match(/^Bip01_([LR])_Finger([0-4])([12]?)$/);
        if (m) fingerBones[`${m[1]}${ROCKETBOX_FINGERS[+m[2]]}${m[3] ? +m[3] + 1 : 1}`] = o;
      }
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh.morphTargetDictionary) {
        Object.entries(mesh.morphTargetDictionary).forEach(([name, i]) => {
          if (mpfb) {
            MPFB_MORPHS[name]?.forEach(([k, w]) => { (this.morphs[k] ??= []).push([mesh, i, w]); });
          } else if (valid) {
            const key = name.replace(/^.*\./, '').replace(/_h$/, '');
            VALID_MORPHS[key]?.forEach(([k, w]) => { (this.morphs[k] ??= []).push([mesh, i, w]); });
          } else {
            [...FACE_KEYS, 'EyeBlink', ...VISEMES, 'JawOpen'].filter(k => name.includes(k)).forEach(k => { (this.morphs[k] ??= []).push([mesh, i, 1]); });
          }
        });
      }
    });
    (['L', 'R'] as const).forEach(side => ROCKETBOX_FINGERS.forEach(name => {
      const chain = [1, 2, 3].map(j => fingerBones[`${side}${name}${j}`]).filter(Boolean);
      if (chain.length) this.chains[side][name] = chain;
    }));
    if (!valid) {
      // Ngón tay Rocketbox đã có dáng trong clip, chỉ duỗi thêm khi chạm bề mặt
      (['L', 'R'] as const).forEach(side => Object.entries(this.chains[side]).forEach(([name, chain]) => chain.forEach((bone, j) => {
        this.fingers.push({ side, bone, curl: 0, open: name === 'Thumb' ? -.25 : [-.45, -.4, -.3][j], name, seg: j + 1, thumb: name === 'Thumb' });
      })));
    }
    if (valid) {
      (['L', 'R'] as const).forEach(side => FINGERS.forEach(f => CURL.forEach((curl, j) => {
        const bone = fingerBones[`${side}${f}${j + 1}`];
        if (bone) this.fingers.push({ side, bone, curl: curl * (f === 'Index' ? .8 : 1) * (f === 'Pinky' ? 1.15 : 1), open: -.06, name: f, seg: j + 1 });
      })));
      (['L', 'R'] as const).forEach(side => THUMB.forEach((curl, j) => {
        const bone = fingerBones[`${side}Thumb${j + 1}`];
        if (bone) this.fingers.push({ side, bone, curl, open: curl - .3, name: 'Thumb', seg: j + 1, thumb: true });
      }));
      // VALID tính bằng mét, đo chiều cao thật ở tư thế gốc để đưa về đúng chiều cao nhân vật
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      this.scale = height / Math.max(box.max.y - box.min.y, .1);
    } else this.scale = height / 1.74 * .01;

    const sides = ['Clavicle', 'UpperArm', 'Forearm', 'Hand', 'Thigh', 'Calf', 'Foot'].flatMap(n => [`L_${n}`, `R_${n}`]);
    this.touched = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'REye', 'LEye', ...sides].map(n => ({ bone: this.bones[n], pose: new THREE.Quaternion() }));
    // Không có động tác nền thì mỗi khung hình đều bắt đầu lại từ tư thế gốc
    this.fingers.forEach(f => this.touched.push({ bone: f.bone, pose: new THREE.Quaternion() }));
    this.rest = this.touched.map(({ bone }) => bone.quaternion.clone());

    // Hướng nhìn thẳng của đầu và mắt, đo một lần lúc model còn ở tư thế gốc, nhân vật quay về trục z
    if (!root.userData.rest) {
      root.updateMatrixWorld(true);
      const forward = new THREE.Vector3(0, 0, 1);
      root.userData.rest = {
        head: forward.clone().applyQuaternion(this.bones.Head.getWorldQuaternion(new THREE.Quaternion()).invert()),
        eyeR: forward.clone().applyQuaternion(this.bones.REye.getWorldQuaternion(new THREE.Quaternion()).invert()),
        eyeL: forward.clone().applyQuaternion(this.bones.LEye.getWorldQuaternion(new THREE.Quaternion()).invert()),
      };
    }
    this.restHead.copy(root.userData.rest.head);
    this.restEyeR.copy(root.userData.rest.eyeR);
    this.restEyeL.copy(root.userData.rest.eyeL);

    // Đặt hông đúng vào mặt đệm ghế theo tư thế ngồi
    const pose = this.actions.breathe;
    pose?.play();
    this.mixer.update(0);
    root.updateMatrixWorld(true);
    const pelvis = this.bones.Pelvis.getWorldPosition(new THREE.Vector3());
    this.offset = [hip[0] - pelvis.x * this.scale, hip[1] - pelvis.y * this.scale, hip[2] - pelvis.z * this.scale];
    pose?.stop();
    this.measureArms();
  }

  /** Đo thân, đùi và độ dày cánh tay, lòng bàn tay từ lưới, một lần lúc dựng */
  private measureArms() {
    const shape = this.shape = new BodyShape(this.root, this.bones), at = (n: string) => pos(this.bones[n], new THREE.Vector3());
    const measure = (side: Side) => {
      const wrist = at(`${side}_Hand`), dir = at(`${side}_Finger2`).sub(wrist), len = dir.length();
      dir.divideScalar(len);
      const across = at(`${side}_Finger4`).sub(at(`${side}_Finger1`));
      const back = dir.clone().cross(across).normalize().multiplyScalar(side === 'L' ? 1 : -1);
      // Độ dày lòng bàn tay tính từ xương xuống mặt da, chỉ lấy phần từ cổ tay tới gốc ngón
      const pts = shape.points(`${side}_Hand`), below: number[] = [], q = new THREE.Vector3();
      for (let i = 0; i < pts.length; i += 3) {
        q.set(pts[i], pts[i + 1], pts[i + 2]).sub(wrist);
        const t = q.dot(dir) / len;
        if (t > .15 && t < 1) below.push(-q.dot(back));
      }
      below.sort((x, y) => x - y);
      const toWorld = (list: number[]) => list.map(r => r * this.scale);
      return {
        upper: toWorld(shape.profile(`${side}_UpperArm`, at(`${side}_UpperArm`), at(`${side}_Forearm`))),
        fore: toWorld(shape.profile(`${side}_Forearm`, at(`${side}_Forearm`), wrist)),
        palm: THREE.MathUtils.clamp((below[Math.floor(below.length * .85)] ?? 0) * this.scale, .01, .024),
        finger: .0085 * Math.max(this.body, .8),
      };
    };
    this.arms = { L: measure('L'), R: measure('R') };
  }

  private setMorph(key: string, value: number) {
    this.morphs[key]?.forEach(([mesh, i, w]) => { mesh.morphTargetInfluences![i] = value * w; });
  }

  private play(name: string) {
    if (this.clip === name) return;
    const next = this.actions[name], prev = this.actions[this.clip];
    if (!next) return;
    next.reset().setLoop(THREE.LoopPingPong, Infinity).fadeIn(.9).play();
    prev?.fadeOut(.9);
    this.clip = name;
  }

  private animateFace(dt: number, emotion: Emotion, speaking: boolean) {
    const k = damp(4, dt), target = FACE[emotion];
    const warm = emotion === 'NEUTRAL' || emotion === 'RELIEVED' || emotion === 'HESITANT' ? this.warmth : 0;
    FACE_KEYS.forEach(n => {
      // Nét hiền: cười mỉm và đuôi lông mày hơi nhướng; lông mày nằm ngang, thấp trông như đang cau có
      const want = (target[n] ?? 0) + (n === 'MouthSmile' ? warm : n === 'BrowInnerUp' ? warm * .5 : n === 'CheekSquint' ? warm * .4 : 0);
      this.face[n] = (this.face[n] ?? 0) + (want - (this.face[n] ?? 0)) * k;
      // Khi đang nói, miệng do khẩu hình quyết định nên giảm các biểu cảm mím môi
      const mouth = speaking && (n === 'MouthPress' || n === 'MouthFrown') ? .35 : 1;
      this.setMorph(n, this.face[n] * mouth);
    });
    // Chớp mắt khoảng 15 đến 20 lần mỗi phút, thỉnh thoảng chớp đôi; lo âu chớp dày hơn
    const bl = this.blink;
    bl.next -= dt;
    if (bl.next < 0) {
      bl.t = .16;
      const often = emotion === 'ANXIOUS' || emotion === 'TENSE' ? .6 : 1;
      bl.again = !bl.again && Math.random() < .18;
      bl.next = bl.again ? .28 : (1.8 + Math.random() * 3.4) * often;
    }
    bl.t = Math.max(0, bl.t - dt);
    // Mí hạ sẵn nhường chỗ cho biểu cảm mở to mắt (lo lắng) và nheo mắt (cười, buồn)
    const lid = this.lid * Math.max(0, 1 - (this.face.EyeWide ?? 0) * 4 - (this.face.EyeSquint ?? 0) * 2);
    const closing = bl.t > 0 ? Math.sin((bl.t / .16) * Math.PI) : 0;
    this.setMorph('EyeBlink', lid + (1 - lid) * closing);
  }

  private animateSpeech(dt: number, speaking: boolean, audioLevel: number | null) {
    const s = this.speech;
    if (speaking && audioLevel !== null) {
      // Đồng bộ đóng mở miệng theo cường độ âm thanh thực từ Web Audio AnalyserNode
      const active = audioLevel > 0.035;
      s.t -= dt;
      if (s.t <= 0) {
        s.t = SYLLABLE * (.65 + Math.random() * .55);
        const nextViseme = active ? VISEMES[Math.floor(Math.random() * VISEMES.length)] : '';
        if (s.viseme !== nextViseme) {
          if (s.viseme) this.setMorph(s.viseme, 0);
          s.value *= 0.4;
        }
        s.viseme = nextViseme;
      }
      const target = active ? Math.min(1, 0.2 + audioLevel * 0.9) : 0;
      s.value += (target - s.value) * damp(26, dt);
      if (s.viseme) this.setMorph(s.viseme, s.value * 0.78);
      this.setMorph('JawOpen', active ? Math.min(0.42, audioLevel * 0.45) : s.value * 0.08);
      return;
    }

    s.t -= dt;
    if (s.t <= 0) {
      s.t = SYLLABLE * (.75 + Math.random() * .6);
      // Thỉnh thoảng ngắt nhịp như lúc lấy hơi giữa các cụm từ
      const nextViseme = speaking && Math.random() > .12 ? VISEMES[Math.floor(Math.random() * VISEMES.length)] : '';
      if (s.viseme !== nextViseme) { if (s.viseme) this.setMorph(s.viseme, 0); s.value = 0; }
      s.viseme = nextViseme;
    }
    s.value += ((s.viseme ? .72 : 0) - s.value) * damp(22, dt);
    if (s.viseme) this.setMorph(s.viseme, s.value);
    this.setMorph('JawOpen', speaking ? s.value * .12 : 0);
  }

  private animateGaze(dt: number, pose: Pose, activity: Activity) {
    const g = this.gaze;
    g.next -= dt;
    if (g.next <= 0) {
      const contact = activity === 'thinking' ? 0 : activity === 'listening' ? Math.max(pose.contact, .74) : pose.contact;
      const away = activity === 'thinking' ? THINK_AWAY : pose.away;
      const look = Math.random() < contact;
      g.wantYaw = look ? 0 : away[0] * (Math.random() > .3 ? 1 : -.7) * (.7 + Math.random() * .3);
      g.wantPitch = look ? 0 : away[1];
      g.next = look ? 2 + Math.random() * 3.4 : .8 + Math.random() * 1.6;
    }
    // Mắt người không bao giờ dán chặt một điểm: những cú giật rất nhỏ giữa hai mắt và miệng người đối diện
    g.microNext -= dt;
    if (g.microNext <= 0) {
      g.microYaw = (Math.random() - .5) * .035;
      g.microPitch = (Math.random() - .3) * .03;
      g.microNext = .35 + Math.random() * .9;
    }
    g.eyeYaw += (g.wantYaw + g.microYaw - g.eyeYaw) * damp(16, dt);
    g.eyePitch += (g.wantPitch + g.microPitch - g.eyePitch) * damp(16, dt);
    g.yaw += (g.wantYaw * .7 - g.yaw) * damp(3, dt);
    g.pitch += (g.wantPitch * .7 - g.pitch) * damp(3, dt);
  }

  private lookAt(bone: THREE.Object3D, rest: THREE.Vector3, target: THREE.Vector3, weight: number) {
    const facing = rest.clone().applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion())).normalize();
    const want = target.clone().sub(pos(bone, a)).normalize();
    rotateWorld(bone, new THREE.Quaternion().setFromUnitVectors(facing, facing.clone().lerp(want, weight).normalize()));
    bone.updateMatrixWorld(true);
  }

  private orientHand(hand: THREE.Object3D, index: THREE.Object3D, middle: THREE.Object3D, pinky: THREE.Object3D, dir: THREE.Vector3, across: THREE.Vector3) {
    pos(hand, a); pos(middle, b);
    aim(hand, b.clone().sub(a), dir);
    pos(index, a); pos(pinky, b);
    const axis = dir.clone().normalize();
    const cur = b.clone().sub(a); cur.addScaledVector(axis, -cur.dot(axis)).normalize();
    const want = across.clone(); want.addScaledVector(axis, -want.dot(axis)).normalize();
    turn(hand, axis, Math.atan2(cur.clone().cross(want).dot(axis), cur.dot(want)));
    hand.updateMatrixWorld(true);
  }

  /** Các quả cầu bao bàn tay ở tư thế hiện tại. palm: chỉ lấy cổ tay và lòng bàn tay, chưa tính ngón */
  private handBalls(side: Side, only?: 'palm' | string): Ball[] {
    const out: Ball[] = [], arm = this.arms[side], wrist = pos(this.bones[`${side}_Hand`], new THREE.Vector3());
    const chains = this.chains[side];
    if (!only || only === 'palm') {
      out.push({ p: wrist, r: arm.palm });
      FINGERS.forEach(name => {
        const k = chains[name]?.[0];
        if (!k) return;
        const knuckle = pos(k, new THREE.Vector3());
        out.push({ p: wrist.clone().lerp(knuckle, .5), r: arm.palm }, { p: knuckle, r: arm.palm * .9 });
      });
      if (only) return out;
    }
    Object.entries(chains).forEach(([name, chain]) => {
      if (only && only !== name) return;
      const j = chain.map(o => pos(o, new THREE.Vector3()));
      if (j.length < 2) return;
      const tip = j[j.length - 1].clone().lerp(j[j.length - 2], -.8);
      [...j.slice(1), tip].forEach((p, i) => { out.push({ p: p.clone().lerp(j[i], .5), r: arm.finger }, { p, r: arm.finger }); });
    });
    return out;
  }

  /** Cần nhấc điểm p lên bao nhiêu để nằm trên mặt đùi và trên các quả cầu của bàn tay kia */
  private liftOf(b: Ball, under: Ball[]) {
    let need = this.shape.lift(b.p, b.r);
    for (const o of under) {
      const R = b.r + o.r, dx = b.p.x - o.p.x, dz = b.p.z - o.p.z, h2 = R * R - dx * dx - dz * dz;
      if (h2 > 0) need = Math.max(need, o.p.y + Math.sqrt(h2) - b.p.y);
    }
    return need;
  }

  /** Chọn góc khuỷu gần dáng tự nhiên nhất mà cánh tay không chạm thân và đùi, rồi giải IK. Trả về độ lún còn lại của cẳng tay. */
  private bendArm(side: Side, target: THREE.Vector3, pole: THREE.Vector3, k: number) {
    const [upper, fore, hand] = ['UpperArm', 'Forearm', 'Hand'].map(n => this.bones[`${side}_${n}`]);
    const S = pos(upper, new THREE.Vector3()), E = pos(fore, new THREE.Vector3()), H = pos(hand, new THREE.Vector3());
    const l1 = S.distanceTo(E), l2 = E.distanceTo(H), dir = target.clone().sub(S);
    const dist = THREE.MathUtils.clamp(dir.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
    dir.normalize();
    const x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(l1 * l1 - x * x, 0));
    const W = S.clone().addScaledVector(dir, dist), mid = S.clone().addScaledVector(dir, x);
    const e1 = pole.clone().sub(S);
    e1.addScaledVector(dir, -e1.dot(dir)).normalize();
    const e2 = dir.clone().cross(e1), joint = new THREE.Vector3(), p = new THREE.Vector3(), arm = this.arms[side], { torso, thighs } = this.shape;
    const elbowAt = (phi: number) => joint.copy(mid).addScaledVector(e1, Math.cos(phi) * h).addScaledVector(e2, Math.sin(phi) * h);
    const cost = (phi: number) => {
      elbowAt(phi);
      let sum = 0;
      // Nách luôn chạm thân nên bắp tay chỉ xét từ giữa trở xuống
      for (let i = 2; i < 5; i++) sum += Math.max(0, torso.depth(p.copy(S).lerp(joint, i / 4), arm.upper[i] + .004)) ** 2;
      for (let i = 0; i < 5; i++) {
        p.copy(joint).lerp(W, i / 4);
        sum += Math.max(0, torso.depth(p, arm.fore[i] + .006)) ** 2;
        if (i < 4) sum += Math.max(0, thighs.L.depth(p, arm.fore[i]), thighs.R.depth(p, arm.fore[i])) ** 2;
      }
      return sum * 900 + phi * phi * .012;
    };
    let best = 0, low = Infinity;
    for (let i = -8; i <= 8; i++) { const c = cost(i * .2); if (c < low) { low = c; best = i * .2; } }
    for (let step = .1; step > .01; step /= 2) for (const phi of [best - step, best + step]) { const c = cost(phi); if (c < low) { low = c; best = phi; } }
    const prev = this.swivel[side];
    const phi = prev === null ? best : prev + (best - prev) * k;
    solve(upper, fore, hand, target, elbowAt(phi).clone());
    let push = 0;
    elbowAt(phi);
    // Phần cẳng tay còn chạm bụng: đưa cổ tay ra trước đủ để điểm đó thoát ra, điểm càng gần khuỷu càng cần đưa nhiều
    for (let i = 1; i < 5; i++) {
      const d = torso.depth(p.copy(joint).lerp(W, i / 4), arm.fore[i] + .004);
      if (d > 0) push = Math.max(push, d / Math.max(i / 4, .5));
    }
    return { push, phi };
  }

  // Tư thế gốc chữ T xòe rộng các ngón. Khép ngón trỏ, áp út, út về phía ngón giữa (quay quanh pháp tuyến lòng bàn tay),
  // nếu không bàn tay đặt trên đùi trông như móng vuốt
  private closeFingers(fingers: Finger[], palm: THREE.Vector3) {
    const base = (name: string) => fingers.find(f => f.name === name && f.seg === 1);
    const middle = base('Middle');
    if (!middle?.bone.children[0]) return;
    const flat = (v: THREE.Vector3) => v.addScaledVector(palm, -v.dot(palm)).normalize();
    const want = flat(pos(middle.bone.children[0], b).clone().sub(pos(middle.bone, a)));
    ['Index', 'Ring', 'Pinky'].forEach(name => {
      const f = base(name);
      if (!f?.bone.children[0]) return;
      const cur = flat(pos(f.bone.children[0], b).clone().sub(pos(f.bone, a)));
      const angle = Math.atan2(cur.clone().cross(want).dot(palm), cur.dot(want));
      // Giữ lại một chút khoảng hở tự nhiên giữa các ngón, ngón út vẫn hơi tách ra
      turn(f.bone, palm, angle * (name === 'Pinky' ? .6 : .75));
      f.bone.updateMatrixWorld(true);
    });
  }

  update(dt: number, t: number, emotion: Emotion, activity: Activity, seat: THREE.Object3D, camera: THREE.Vector3, audioLevel: number | null = null) {
    const speaking = activity === 'responding';
    this.play(activity === 'thinking' ? 'thoughtful' : CLIP[emotion]);
    // Mixer bỏ qua việc ghi lại khi giá trị clip không đổi, nên phải trả xương về đúng pose của clip trước khi cập nhật.
    // Nếu không, các phép xoay chồng thêm sẽ cộng dồn qua từng khung hình và nhân vật gập người dần.
    if (!this.posed) {
      this.touched.forEach(({ bone }, i) => bone.quaternion.copy(this.rest[i]));
      if (this.motion) {
        this.motion.play(activity === 'thinking' ? 'thoughtful' : MOTION_CLIP[emotion]);
        this.motion.update(Math.min(dt, .1));
        // Khung xương nguồn quay về +z; đổi trục xoay sang hướng của chỗ ngồi rồi chồng lên từng xương, từ hông lên đầu
        const facing = seat.getWorldQuaternion(new THREE.Quaternion()), back = facing.clone().invert(), delta = new THREE.Quaternion();
        MOTION_BONES.forEach(n => {
          const bone = this.bones[n];
          if (!bone) return;
          rotateWorld(bone, this.motion!.delta(n, delta).premultiply(facing).multiply(back));
          bone.updateMatrixWorld(true);
        });
      }
    } else {
      if (this.placed) this.touched.forEach(({ bone, pose }) => bone.quaternion.copy(pose));
      this.mixer.update(Math.min(dt, .1));
      this.touched.forEach(({ bone, pose }) => pose.copy(bone.quaternion));
    }
    this.root.updateMatrixWorld(true);

    const pose = POSES[emotion], bones = this.bones, h = this.hands;
    const toWorld = (p: V3 | THREE.Vector3) => seat.localToWorld(Array.isArray(p) ? new THREE.Vector3(...p) : p.clone());
    const toDir = (v: THREE.Vector3) => v.clone().transformDirection(seat.matrixWorld);
    if (!this.placed) {
      h.l.set(...pose.left); h.r.set(...pose.right); h.aimL.set(...pose.aimL); h.aimR.set(...pose.aimR); h.lean = pose.lean; h.shoulders = pose.shoulders;
      h.at = pose.at; h.lap = pose.lap; h.grip = pose.grip; h.tilt = pose.tilt; h.back = pose.back;
      this.placed = true;
    }
    const k = damp(2.6, dt);
    h.l.lerp(a.set(...pose.left), k); h.r.lerp(a.set(...pose.right), k);
    h.aimL.lerp(a.set(...pose.aimL), k); h.aimR.lerp(a.set(...pose.aimR), k);
    h.lean += (pose.lean + (activity === 'listening' ? .05 : 0) - h.lean) * k;
    h.shoulders += (pose.shoulders - h.shoulders) * k;
    // Đổi chỗ đặt tay chậm hơn đổi nét mặt: người thật dời tay sau khi cảm xúc đã hiện trên mặt
    const kh = damp(1.6, dt);
    h.at += (pose.at - h.at) * kh; h.lap += (pose.lap - h.lap) * kh; h.grip += (pose.grip - h.grip) * kh;
    // Đầu nghiêng nhẹ khi lắng nghe là dấu hiệu đang chú ý, cảm thông
    h.tilt += (pose.tilt + (activity === 'listening' ? .04 : 0) - h.tilt) * damp(1.2, dt);
    // Lùi vào tựa lưng hay nhích ra mép ghế là thay đổi cả người, chậm hơn mọi thứ khác
    h.back += (pose.back - h.back) * damp(.7, dt);
    const back = h.back * this.recline;
    // Hông lùi theo trục z của chỗ ngồi; root nằm trong nhóm đã thu phóng nên đổi về đơn vị của mô hình
    this.root.position.z = this.rootZ - back / this.scale;

    // Cử chỉ: chờ một lúc rồi chọn theo cảm xúc và việc đang làm, đưa tay tới, giữ, rồi trả về
    const gs = this.gesture;
    if (gs.kind) {
      gs.t += dt;
      // Đổi sang suy nghĩ hoặc đang nói thì kết thúc sớm cử chỉ không hợp
      const misfit = (activity === 'thinking') !== (gs.kind === 'chin') || (gs.kind === 'open' && !speaking);
      if (misfit) gs.dur = Math.min(gs.dur, gs.t + .8);
      if (gs.t >= gs.dur) { gs.kind = null; gs.next = activity === 'thinking' ? .6 : speaking ? 1.2 + Math.random() * 2.5 : 5 + Math.random() * 9; }
    } else if ((gs.next -= dt) <= 0) {
      gs.kind = activity === 'thinking' ? 'chin' : speaking && Math.random() < .6 ? 'open' : pickGesture(GESTURES[emotion]);
      // Áo học sinh MPFB rách lưới ở vai khi giơ tay cao, nên học sinh vuốt đùi thay cho chạm tai
      if (gs.kind === 'ear' && this.noRaise) gs.kind = 'slide';
      gs.t = 0;
      gs.dur = gs.kind ? GESTURE_HOLD[gs.kind][0] * (.8 + Math.random() * .5) + 1.4 : 0;
      gs.side = Math.random() < .5 ? 1 : -1;
      if (!gs.kind) gs.next = 3;
    }
    // Đưa tay tới trong 0,7 giây, trả về trong 0,8 giây, có tăng tốc và giảm tốc như cử động thật
    gs.weight = gs.kind ? ease(gs.t / .7) * ease((gs.dur - gs.t) / .8) : 0;
    const gw = gs.weight, gk = gs.kind;
    const shiftW = gk === 'shift' ? gw * gs.side : 0;

    const right = toDir(new THREE.Vector3(-1, 0, 0)), forward = toDir(new THREE.Vector3(0, 0, 1)), up = new THREE.Vector3(0, 1, 0);

    // Thân: nghiêng theo cảm xúc và nhịp thở
    // Nhịp thở khoảng 15 lần mỗi phút, lo âu thì nhanh và nông hơn. Thân người thật không bao giờ đứng yên tuyệt đối:
    // ngực phồng xẹp, vai nhấc theo hơi thở và trọng tâm dồn qua lại rất chậm.
    const rate = emotion === 'ANXIOUS' || emotion === 'TENSE' ? 2.1 : emotion === 'SAD' ? 1.3 : 1.6;
    const depth = emotion === 'ANXIOUS' || emotion === 'TENSE' ? .75 : emotion === 'RELIEVED' ? 1.25 : 1;
    const breath = Math.sin(t * rate) * depth, shift = Math.sin(t * .23) * .6 + Math.sin(t * .37 + 1) * .4;
    // Tựa lưng: xương chậu ngả thêm về sau, cột sống không bù lại hết nên cả thân dựa vào lưng ghế
    const recl = h.back * (this.recline > 0 ? 1 : 0);
    turn(bones.Pelvis, right, -SLOUCH - recl * .16);
    turn(bones.Pelvis, forward, HIP_ROLL + shiftW * .06);
    bones.Pelvis.updateMatrixWorld(true);
    turn(bones.Spine, right, SLOUCH * .45 + h.lean * .4 + recl * .05);
    turn(bones.Spine1, right, SLOUCH * .3 + h.lean * .35 + recl * .03 + Math.abs(shiftW) * .03);
    turn(bones.Spine1, forward, -HIP_ROLL * 1.6 + shift * .014 - shiftW * .09);
    turn(bones.Spine1, up, shift * .012);
    turn(bones.Spine2, right, h.lean * .25 - breath * .022);
    bones.Spine.updateMatrixWorld(true);

    // Hai chân: bàn chân đặt trên sàn, đầu gối hơi mở
    (['L', 'R'] as const).forEach(side => {
      const sign = side === 'L' ? 1 : -1;
      const ankle = toWorld([sign * FEET[side].x * this.legs, ANKLE * this.legs, FEET[side].z * this.legs]);
      const knee = toWorld([sign * .2, 1.1, .9]);
      solve(bones[`${side}_Thigh`], bones[`${side}_Calf`], bones[`${side}_Foot`], ankle, knee);
      const toe = bones[`${side}_Toe0`], foot = bones[`${side}_Foot`];
      const along = pos(toe, b).clone().sub(pos(foot, a));
      aim(foot, along, forward.clone().multiplyScalar(.9).addScaledVector(up, -.42).addScaledVector(right, -sign * .12));
    });

    // Đầu và mắt hướng về người tham vấn, kèm các nhịp liếc đi theo trạng thái.
    // Phải xong trước hai tay: xương đòn Rocketbox gắn vào cổ, quay đầu sau khi đặt tay sẽ kéo tay lệch khỏi đùi.
    this.animateGaze(dt, pose, activity);
    const s = this.speech;
    s.nodNext -= dt;
    if (activity === 'listening' && s.nodNext < 0) { s.nod = 1; s.nodNext = 2.6 + Math.random() * 2.4; }
    s.nod = Math.max(0, s.nod - dt * 1.5);
    const talkBob = speaking ? Math.sin(t * 3.1) * .018 + Math.sin(t * 1.3) * .012 : 0;
    const nod = Math.sin(s.nod * Math.PI) * .07;
    const g = this.gaze;
    const headTarget = camera.clone().addScaledVector(right, g.yaw * 2.6).addScaledVector(up, -g.pitch * 2.6);
    this.lookAt(bones.Neck, this.restHead.clone().applyQuaternion(q1.copy(bones.Neck.getWorldQuaternion(new THREE.Quaternion())).invert().multiply(bones.Head.getWorldQuaternion(new THREE.Quaternion()))), headTarget, .35);
    this.lookAt(bones.Head, this.restHead, headTarget, .62);
    turn(bones.Head, right, nod + talkBob + Math.sin(t * .4) * .01);
    turn(bones.Head, up, Math.sin(t * .31) * .012);
    turn(bones.Head, forward, h.tilt + Math.sin(t * .23) * .012);
    bones.Head.updateMatrixWorld(true);
    const eyeTarget = camera.clone().addScaledVector(right, g.eyeYaw * 2.6).addScaledVector(up, -g.eyePitch * 2.6);
    this.lookAt(bones.REye, this.restEyeR, eyeTarget, .9);
    this.lookAt(bones.LEye, this.restEyeL, eyeTarget, .9);

    // Điểm giữa lòng: giữa mặt trên hai đùi, hơi thấp xuống vì hai bàn tay đặt chồng nằm võng giữa hai đùi
    const thighPoint = (side: 'L' | 'R', at: number) => {
      const hip = pos(bones[`${side}_Thigh`], new THREE.Vector3()), knee = pos(bones[`${side}_Calf`], new THREE.Vector3());
      const along = knee.clone().sub(hip);
      const surface = up.clone().sub(along.clone().normalize().multiplyScalar(up.dot(along) / along.length())).normalize();
      return { hip, along, surface, point: hip.clone().addScaledVector(along, at).addScaledVector(surface, this.thighTop + (.7 - at) * .08) };
    };
    const lapAt = THREE.MathUtils.clamp(h.at - .02, .36, .5);
    const lap = thighPoint('L', lapAt).point.add(thighPoint('R', lapAt).point).multiplyScalar(.5).addScaledVector(up, -.012);
    this.root.updateMatrixWorld(true);
    this.shape.update(right);
    // Tay trái đặt trước, tay phải đặt sau và nằm trên tay trái ở chỗ chồng nhau
    let under: Ball[] = [];

    // Hai tay: vai thả lỏng rồi đặt bàn tay vào vị trí của tư thế
    (['L', 'R'] as const).forEach(side => {
      const sign = side === 'L' ? 1 : -1;
      turn(bones[`${side}_Clavicle`], forward, sign * this.clavicleSign * (this.shoulderDrop + h.shoulders + breath * .012) * -1);
      bones[`${side}_Clavicle`].updateMatrixWorld(true);
      const sway = (side === 'L' ? Math.sin(t * .7) : Math.cos(t * .6)) * .004 + (emotion === 'ANXIOUS' ? Math.sin(t * 2.6 + sign) * .007 : 0);
      const p = side === 'L' ? h.l : h.r, aimP = side === 'L' ? h.aimL : h.aimR;
      // Đặt bàn tay lên chính mặt trên của đùi, tính từ xương nên luôn khớp với dáng chân thật sự.
      // Bàn tay để ở nửa trong của đùi, gần hông hơn đầu gối: khuỷu tay gập, cánh tay buông sát thân.
      // Chống tay thẳng lên đầu gối trông như ngồi nghiêm, gồng cứng.
      const outward = toDir(new THREE.Vector3(sign, 0, 0));
      const at = THREE.MathUtils.clamp(h.at + (p.z - .22) * .4, .36, .66);
      const { along, surface, point } = thighPoint(side, at);
      const side_ = THREE.MathUtils.clamp((p.x * sign - .1) * .25 + .004, -.008, .018);
      const onThigh = point.addScaledVector(outward, side_);
      // Ngón chếch vào trong khoảng 35 độ và rủ theo mặt cong của đùi, như bàn tay để hờ chứ không úp phẳng
      const inward = .55 + THREE.MathUtils.clamp(aimP.x * sign, -.85, .3) * .25;
      const thighDir = along.clone().normalize().addScaledVector(outward, -inward).addScaledVector(surface, -.18).normalize();
      // Hai tay đặt chồng giữa lòng: tay trái nằm dưới, tay phải đặt lên trên, ngón hướng sang phía bên kia
      const top = side === 'R';
      const inLap = lap.clone().addScaledVector(outward, top ? .018 : .05).addScaledVector(up, top ? .022 : 0).addScaledVector(forward, top ? .03 : 0);
      const lapDir = outward.clone().multiplyScalar(-.62).addScaledVector(forward, top ? .62 : .78).addScaledVector(up, -.12).normalize();
      const target = onThigh.lerp(inLap, h.lap).addScaledVector(outward, sway * sign).addScaledVector(forward, sway * .6).addScaledVector(up, breath * .002);
      const dir = thighDir.lerp(lapDir, h.lap).normalize();
      const elbow = toWorld([sign * .4, .48, -.12 - back]);
      const across = up.clone().cross(dir).normalize().multiplyScalar(sign);
      // Cử chỉ: tay phải làm động tác, riêng xoa tay thì cả hai tay cùng làm
      const acting = gk && gk !== 'shift' && (side === 'R' || gk === 'rub' || gk === 'clasp') ? gw : 0;
      if (acting > 0) {
        const outward = toDir(new THREE.Vector3(sign, 0, 0)), s_ = this.body;
        const head = pos(bones.Head, new THREE.Vector3());
        let goal: THREE.Vector3 | null = null, goalDir: THREE.Vector3 | null = null, goalAcross: THREE.Vector3 | null = null;
        if (gk === 'clasp' || gk === 'rub') {
          // Hai bàn tay khép vào nhau giữa lòng; xoa tay thì tay phải xát qua lại
          const rub = gk === 'rub' && side === 'R' ? Math.sin(t * 6.5) * .014 * s_ : 0;
          goal = target.clone().addScaledVector(outward, -.035 * s_ + rub).addScaledVector(up, .015);
        } else if (gk === 'slide') {
          // Vuốt dọc đùi về phía đầu gối rồi kéo về
          goal = target.clone().addScaledVector(forward, .09 * s_).addScaledVector(up, -.012 * s_);
        } else if (gk === 'open') {
          // Lật ngửa bàn tay, nhấc lên trước bụng như đang giải thích
          goal = target.clone().addScaledVector(up, .1 * s_).addScaledVector(forward, .08 * s_).addScaledVector(outward, .03 * s_);
          goalDir = forward.clone().addScaledVector(outward, -.25).addScaledVector(up, .12).normalize();
          goalAcross = across.clone().multiplyScalar(-1).addScaledVector(up, .35).normalize();
        } else if (gk === 'chin') {
          // Chống cằm: mu ngón tay đỡ dưới cằm, khuỷu buông thấp phía trước
          goal = head.clone().addScaledVector(forward, .085 * s_).addScaledVector(up, -.16 * s_).addScaledVector(outward, .015);
          goalDir = up.clone().addScaledVector(forward, .25).addScaledVector(outward, -.25).normalize();
          goalAcross = outward.clone().multiplyScalar(sign);
        } else if (gk === 'ear') {
          // Chạm sau tai, như vén tóc hay gãi nhẹ
          goal = head.clone().addScaledVector(outward, .105 * s_).addScaledVector(up, .025 * s_).addScaledVector(forward, .05 * s_);
          goalDir = up.clone().addScaledVector(forward, -.35).addScaledVector(outward, -.2).normalize();
          goalAcross = forward.clone().multiplyScalar(-sign);
        }
        if (goal) target.lerp(goal, acting);
        if (goalDir) dir.lerp(goalDir, acting).normalize();
        if (goalAcross) across.lerp(goalAcross, acting).normalize();
        if (gk === 'chin' || gk === 'ear') {
          // Tay đưa lên mặt thì khuỷu ra phía trước và sang bên, không gập ngược ra sau
          elbow.lerp(toWorld(gk === 'chin' ? [sign * .3, .55, .45] : [sign * .55, .55, .3]), acting);
        }
      }
      const fidget = emotion === 'ANXIOUS' || emotion === 'HESITANT' ? .14 : .05;
      const own = this.fingers.filter(f => f.side === side), hand = bones[`${side}_Hand`];
      // Cử chỉ đưa tay lên khỏi đùi thì chỉ tránh va chạm, không kéo tay xuống mặt đùi
      const airborne = gk === 'open' || gk === 'chin' || gk === 'ear' ? acting : 0;
      const kSwivel = damp(9, dt);
      let phi = this.swivel[side] ?? 0, pushed = 0;
      const joint = pos(bones[`${side}_Forearm`], new THREE.Vector3());
      const comfort = .9 * (joint.distanceTo(pos(bones[`${side}_UpperArm`], a)) + joint.distanceTo(pos(hand, b)));
      const place = () => {
        const bent = this.bendArm(side, target, elbow, kSwivel);
        phi = bent.phi;
        // Hướng ngang của bàn tay phải vuông góc với hướng ngón
        const flat = across.clone().addScaledVector(dir, -across.dot(dir)).normalize();
        this.orientHand(hand, bones[`${side}_Finger1`], bones[`${side}_Finger2`], bones[`${side}_Finger4`], dir, flat);
        return bent.push;
      };
      const settle = (lift: number) => { if (lift > -Infinity) target.y += lift > 0 ? lift : lift * (1 - airborne); };
      for (let pass = 0; pass < 4; pass++) {
        const push = Math.min(place(), .16 - pushed);
        if (push > 0) {
          // Đưa ra trước nhưng không quá tầm với thoải mái: tay duỗi thẳng thì khuỷu không còn chỗ mở ra để tránh thân.
          // Phần còn thiếu thì tách hai tay sang hai bên.
          const S = pos(bones[`${side}_UpperArm`], new THREE.Vector3()), before = target.clone();
          target.addScaledVector(forward, push);
          if (target.distanceTo(S) > comfort) {
            target.copy(before);
            if (before.distanceTo(S) < comfort) target.addScaledVector(forward, push * .4);
            target.addScaledVector(toDir(new THREE.Vector3(sign, 0, 0)), push * .8);
          }
          pushed += push;
        }
        // Đặt cổ tay và gốc ngón lên bề mặt, bàn tay nghiêng theo độ dốc của đùi
        const palm = this.handBalls(side, 'palm');
        let low = -Infinity, high = -Infinity;
        palm.forEach((b, i) => {
          const need = this.liftOf(b, under);
          if (i === 0 || i % 2) low = Math.max(low, need); else high = Math.max(high, need);
        });
        if (airborne < 1 && low > -Infinity && high > -Infinity) {
          const reach = palm[0].p.distanceTo(palm[palm.length - 1].p);
          dir.addScaledVector(up, THREE.MathUtils.clamp((high - low) / reach, -.3, .3) * (1 - airborne) * .7);
          dir.y = THREE.MathUtils.clamp(dir.y, -.5, .5 + airborne);
          dir.normalize();
        }
        settle(Math.max(low, high));
      }
      place();
      // Co ngón quanh trục ngang bàn tay, về phía lòng bàn tay
      across.addScaledVector(dir, -across.dot(dir)).normalize();
      const curlAxis = across.clone().multiplyScalar(-sign * FINGER_CURL_SIGN);
      if (this.flatHands) this.closeFingers(own, dir.clone().cross(across).normalize());
      // Bàn tay thả lỏng thì các ngón co dần từ ngón trỏ tới ngón út; đặt hờ trên đùi co ít hơn
      const rest_ = THREE.MathUtils.lerp(THIGH_CURL, 1, h.lap) * h.grip;
      const relax = acting > 0 && gk ? THREE.MathUtils.lerp(rest_, GESTURE_HOLD[gk][1], acting) : rest_;
      ROCKETBOX_FINGERS.forEach(name => {
        const chain = own.filter(f => f.name === name), base = chain.map(f => f.bone.quaternion.clone());
        // bend: 1 là co như ý muốn, 0 là duỗi hết để nằm trên bề mặt
        const curl = (bend: number) => chain.forEach((f, j) => {
          const i = own.indexOf(f);
          // Ngón tay không bao giờ bất động: co duỗi rất nhẹ lệch nhịp nhau, lo âu thì mân mê rõ hơn
          const move = f.thumb ? 0 : Math.sin(t * (.9 + (i % 4) * .23) + i * 1.7 + sign) * fidget * Math.max(0, Math.sin(t * .35 + sign * 1.3));
          const cascade = f.thumb ? 1 : 1 + (FINGERS.indexOf(f.name) * .12);
          f.bone.quaternion.copy(base[j]);
          turn(f.bone, curlAxis, THREE.MathUtils.lerp(f.open, f.curl * (f.thumb ? 1 : relax * cascade) + move, bend));
          f.bone.updateMatrixWorld(true);
        });
        const sunk = () => this.handBalls(side, name).some(b => this.liftOf(b, under) > .001);
        curl(1);
        if (!sunk()) return;
        let lo = 0, hi = 1;
        for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; curl(m); if (sunk()) hi = m; else lo = m; }
        curl(lo);
      });
      // Ngón đã duỗi hết mà vẫn chạm thì nhấc cả bàn tay
      for (let i = 0; i < 3; i++) {
        const over = this.handBalls(side).reduce((n, b) => Math.max(n, this.liftOf(b, under)), 0);
        if (over <= .001) break;
        target.y += over;
        place();
      }
      this.swivel[side] = phi;
      if (side === 'L') under = this.handBalls('L');
    });

    this.animateFace(dt, emotion, speaking);
    this.animateSpeech(dt, speaking, audioLevel);
  }

  dispose() {
    this.mixer.stopAllAction();
    this.motion?.dispose();
  }
}
