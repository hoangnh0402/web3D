'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Emotion, PedagogyAvatarKey, TalkSetting } from '@lab-fourt/shared';
import { FACES, lookOf, placeOf, type Look, type Place } from './characters';
import type { Activity } from './rig';
import { FpsProbe, FrameLimiter } from './scene-utils';

/**
 * Phòng sư phạm 3D: lớp học, góc lớp khi trao đổi riêng, hoặc phòng làm việc khi gặp phụ huynh, đồng nghiệp.
 * Toàn bộ dựng bằng hình khối của Three.js theo phong cách minh họa, không tải tài sản ngoài.
 * Góc nhìn là của giáo viên đứng đối diện người đối thoại (tài liệu mở rộng sư phạm mục 8.1).
 */

const MAX_YAW = 0.28;
const MAX_PITCH = 0.1;

const mat = (color: string, roughness = 0.85) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });

// ---------- Nhân vật ----------

interface CharacterProps {
  look: Look;
  emotion: Emotion;
  activity: Activity;
  position: [number, number, number];
  /** Ngồi trên ghế: hạ thân xuống */
  seated?: boolean;
}

const Character = ({ look, emotion, activity, position, seated }: CharacterProps) => {
  const h = look.height;
  const headR = h * (look.kind === 'child' ? 0.09 : look.kind === 'teen' ? 0.082 : 0.074);
  const headY = h - headR;
  const shoulderY = headY - headR * 1.85;
  const hipY = h * 0.5;
  const torsoR = h * (look.kind === 'adult' && !look.female ? 0.115 : 0.1);
  const torsoLen = Math.max(0.05, shoulderY - hipY - torsoR);
  const m = useMemo(
    () => ({
      skin: mat(look.skin, 0.7),
      hair: mat(look.hair, 0.6),
      top: mat(look.top),
      bottom: mat(look.bottom),
      jacket: look.jacket ? mat(look.jacket) : null,
      dark: mat('#2A2320', 0.4),
      lip: mat('#8A3F35', 0.6),
      scarf: mat('#D93A2E', 0.7),
      glass: mat('#333333', 0.4),
      blush: new THREE.MeshBasicMaterial({ color: '#E8826E', transparent: true, opacity: 0, depthWrite: false }),
    }),
    [look],
  );

  const root = useRef<THREE.Group>(null);
  const torso = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const eyes = useRef<THREE.Group>(null);
  const browL = useRef<THREE.Mesh>(null);
  const browR = useRef<THREE.Mesh>(null);
  const mouth = useRef<THREE.Mesh>(null);
  const talk = useRef<THREE.Mesh>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const state = useRef({ emotion, activity, f: { ...FACES[emotion] }, blink: 3 });
  state.current.emotion = emotion;
  state.current.activity = activity;

  useFrame(({ clock }, dt) => {
    const s = state.current;
    const t = clock.elapsedTime;
    const k = 1 - Math.exp(-dt * 4);
    const target = FACES[s.emotion];
    for (const key of Object.keys(target) as (keyof typeof target)[]) s.f[key] += (target[key] - s.f[key]) * k;
    const f = s.f;
    const thinking = s.activity === 'thinking';
    const talking = s.activity === 'responding';
    const listening = s.activity === 'listening';

    if (torso.current) torso.current.scale.y = 1 + Math.sin(t * 1.6) * 0.012;
    if (root.current) root.current.rotation.y = Math.sin(t * 0.35) * 0.03;
    if (head.current) {
      head.current.rotation.x = f.nod + (thinking ? -0.12 : 0) + (listening ? Math.max(0, Math.sin(t * 1.3)) * 0.05 : 0);
      head.current.rotation.z = f.tilt + (thinking ? 0.12 : 0) + Math.sin(t * 0.7) * 0.015;
      head.current.rotation.y = thinking ? 0.25 : Math.sin(t * 0.45) * 0.05;
    }
    // Chớp mắt ngẫu nhiên vài giây một lần
    s.blink -= dt;
    const closing = s.blink < 0.12;
    if (s.blink < 0) s.blink = 2.5 + Math.random() * 3;
    if (eyes.current) eyes.current.scale.y = closing ? 0.1 : f.eyes;
    if (browL.current) browL.current.rotation.z = -f.brow * 0.45;
    if (browR.current) browR.current.rotation.z = f.brow * 0.45;
    if (mouth.current) {
      // Cung ∩ khi buồn, xoay ngược thành ∪ khi vui
      mouth.current.rotation.z = f.mouth >= 0 ? Math.PI : 0;
      mouth.current.scale.y = Math.max(0.12, Math.abs(f.mouth));
      mouth.current.visible = !talking;
    }
    if (talk.current) {
      talk.current.visible = talking;
      talk.current.scale.y = 0.35 + Math.abs(Math.sin(t * 13)) * 0.65;
    }
    m.blush.opacity = f.blush * 0.6;
    // Lo lắng, do dự: hai tay đan trước bụng; bực tức: khoanh tay; còn lại buông xuôi
    const fold = s.emotion === 'ANXIOUS' || s.emotion === 'HESITANT' ? 0.7 : s.emotion === 'ANGRY' ? 1.25 : 0.05;
    for (const [arm, side] of [
      [armL.current, -1],
      [armR.current, 1],
    ] as const) {
      if (!arm) continue;
      arm.rotation.x += (-fold * 0.9 - arm.rotation.x) * k;
      arm.rotation.z += (side * (0.08 - fold * 0.35) - arm.rotation.z) * k;
    }
  });

  const hairCap = (
    <mesh position={[0, headR * 0.04, -headR * 0.06]} rotation={[-0.5, 0, 0]} material={m.hair}>
      <sphereGeometry args={[headR * 1.07, 24, 16, 0, Math.PI * 2, 0, 1.45]} />
    </mesh>
  );
  const armLen = h * 0.28;
  const arm = (side: -1 | 1, ref: React.RefObject<THREE.Group | null>) => (
    <group ref={ref} position={[side * (torsoR + h * 0.03), shoulderY - h * 0.02, 0]}>
      <mesh position={[0, -armLen / 2, 0]} material={m.jacket ?? m.top}>
        <capsuleGeometry args={[h * 0.033, armLen - h * 0.066, 4, 10]} />
      </mesh>
      <mesh position={[0, -armLen - h * 0.01, 0]} material={m.skin}>
        <sphereGeometry args={[h * 0.034, 12, 10]} />
      </mesh>
    </group>
  );

  return (
    <group ref={root} position={[position[0], position[1] - (seated ? h * 0.27 : 0), position[2]]}>
      {/* Chân */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * h * 0.05, hipY / 2, 0]} material={m.bottom}>
          <cylinderGeometry args={[h * 0.045, h * 0.04, hipY, 10]} />
        </mesh>
      ))}
      <group ref={torso} position={[0, hipY, 0]}>
        <mesh position={[0, (shoulderY - hipY) / 2, 0]} scale={[1, 1, 0.7]} material={m.jacket ?? m.top}>
          <capsuleGeometry args={[torsoR, torsoLen, 6, 16]} />
        </mesh>
        {m.jacket && (
          <mesh position={[0, (shoulderY - hipY) / 2 + torsoLen * 0.15, torsoR * 0.7]} material={m.top}>
            <boxGeometry args={[torsoR * 0.55, torsoLen * 0.9, 0.01]} />
          </mesh>
        )}
      </group>
      {look.scarf && (
        <mesh position={[0, shoulderY - h * 0.035, torsoR * 0.72]} rotation={[Math.PI, 0, 0]} material={m.scarf}>
          <coneGeometry args={[h * 0.07, h * 0.1, 3]} />
        </mesh>
      )}
      {arm(-1, armL)}
      {arm(1, armR)}
      <mesh position={[0, shoulderY + headR * 0.35, 0]} material={m.skin}>
        <cylinderGeometry args={[headR * 0.32, headR * 0.36, headR * 0.7, 10]} />
      </mesh>
      <group ref={head} position={[0, headY, 0]}>
        <mesh material={m.skin} scale={[1, 1.05, 0.98]}>
          <sphereGeometry args={[headR, 28, 20]} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * headR * 0.98, -headR * 0.05, 0]} scale={[0.5, 1, 0.7]} material={m.skin}>
            <sphereGeometry args={[headR * 0.22, 10, 8]} />
          </mesh>
        ))}
        {hairCap}
        {look.hairStyle === 'long' && (
          <mesh position={[0, -headR * 0.75, -headR * 0.45]} scale={[1, 1, 0.55]} material={m.hair}>
            <capsuleGeometry args={[headR * 0.98, headR * 1.3, 6, 16]} />
          </mesh>
        )}
        {look.hairStyle === 'ponytail' && (
          <mesh position={[0, -headR * 0.2, -headR * 1.08]} scale={[0.55, 1, 0.55]} material={m.hair}>
            <sphereGeometry args={[headR * 0.55, 14, 10]} />
          </mesh>
        )}
        {look.hairStyle === 'bun' && (
          <mesh position={[0, headR * 0.65, -headR * 0.75]} material={m.hair}>
            <sphereGeometry args={[headR * 0.4, 14, 10]} />
          </mesh>
        )}
        <group ref={eyes} position={[0, headR * 0.05, headR * 0.9]}>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * headR * 0.36, 0, 0]} scale={[1, 1.5, 0.6]} material={m.dark}>
              <sphereGeometry args={[headR * 0.09, 10, 8]} />
            </mesh>
          ))}
        </group>
        <mesh ref={browL} position={[-headR * 0.36, headR * 0.34, headR * 0.92]} material={m.hair}>
          <boxGeometry args={[headR * 0.36, headR * 0.07, headR * 0.06]} />
        </mesh>
        <mesh ref={browR} position={[headR * 0.36, headR * 0.34, headR * 0.92]} material={m.hair}>
          <boxGeometry args={[headR * 0.36, headR * 0.07, headR * 0.06]} />
        </mesh>
        <mesh ref={mouth} position={[0, -headR * 0.42, headR * 0.93]} material={m.lip}>
          <torusGeometry args={[headR * 0.2, headR * 0.035, 6, 18, Math.PI]} />
        </mesh>
        <mesh ref={talk} position={[0, -headR * 0.45, headR * 0.94]} scale={[1, 0.6, 0.4]} material={m.lip} visible={false}>
          <sphereGeometry args={[headR * 0.15, 12, 8]} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * headR * 0.55, -headR * 0.2, headR * 0.86]} material={m.blush}>
            <circleGeometry args={[headR * 0.15, 16]} />
          </mesh>
        ))}
        {look.glasses && (
          <group position={[0, headR * 0.05, headR * 0.98]}>
            {[-1, 1].map((side) => (
              <mesh key={side} position={[side * headR * 0.36, 0, 0]} material={m.glass}>
                <torusGeometry args={[headR * 0.2, headR * 0.025, 6, 20]} />
              </mesh>
            ))}
            <mesh material={m.glass}>
              <boxGeometry args={[headR * 0.32, headR * 0.04, headR * 0.03]} />
            </mesh>
          </group>
        )}
      </group>
    </group>
  );
};

// ---------- Bạn cùng lớp ngồi phía sau, chỉ làm nền ----------

const Classmate = ({ position, seed, kind }: { position: [number, number, number]; seed: number; kind: Look['kind'] }) => {
  const h = { child: 1.25, teen: 1.45, senior: 1.6, adult: 1.65 }[kind];
  const shirt = useMemo(() => mat(['#F4F4EE', '#E8EEF6', '#F2EFE6'][seed % 3]!), [seed]);
  const hair = useMemo(() => mat(['#2B211C', '#3A2A22', '#1E1A18'][seed % 3]!, 0.6), [seed]);
  const skin = useMemo(() => mat(['#F2C9A6', '#E8B892', '#D9A57E'][(seed >> 1) % 3]!, 0.7), [seed]);
  const headR = h * 0.075;
  const seatY = 0.42;
  return (
    <group position={position}>
      <mesh position={[0, seatY + h * 0.16, 0]} scale={[1, 1, 0.7]} material={shirt}>
        <capsuleGeometry args={[h * 0.09, h * 0.16, 4, 10]} />
      </mesh>
      <group position={[0, seatY + h * 0.38, 0.02]} rotation={[0.45, 0, 0]}>
        <mesh material={skin}>
          <sphereGeometry args={[headR, 14, 10]} />
        </mesh>
        <mesh position={[0, headR * 0.05, -headR * 0.05]} rotation={[-0.3, 0, 0]} material={hair}>
          <sphereGeometry args={[headR * 1.08, 14, 10, 0, Math.PI * 2, 0, 1.6]} />
        </mesh>
      </group>
    </group>
  );
};

const Desk = ({ position, width = 1.1, height = 0.72, material }: { position: [number, number, number]; width?: number; height?: number; material: THREE.Material }) => (
  <group position={position}>
    <mesh position={[0, height, 0]} material={material}>
      <boxGeometry args={[width, 0.05, 0.5]} />
    </mesh>
    <mesh position={[0, height / 2, -0.22]} material={material}>
      <boxGeometry args={[width - 0.06, height, 0.03]} />
    </mesh>
    {[-1, 1].map((side) => (
      <mesh key={side} position={[side * (width / 2 - 0.04), height / 2, 0]} material={material}>
        <boxGeometry args={[0.04, height, 0.46]} />
      </mesh>
    ))}
  </group>
);

// ---------- Căn phòng ----------

const Room = ({ place, kind }: { place: Place; kind: Look['kind'] }) => {
  const m = useMemo(
    () => ({
      wall: mat(place === 'office' ? '#EFE6D8' : '#F3EBDD', 0.95),
      floor: mat(place === 'office' ? '#B79470' : '#C9A57A', 0.8),
      wood: mat('#B98A5E', 0.7),
      darkWood: mat('#8E6B49', 0.7),
      board: mat('#2F5A4C', 0.9),
      window: new THREE.MeshBasicMaterial({ color: '#D8ECF5' }),
      frame: mat('#FFFFFF', 0.6),
      notice: mat('#F6EEDD', 0.9),
      paper: ['#F2B8A0', '#A9CBE0', '#BBD8A6', '#E9D27C'].map((c) => mat(c, 0.9)),
      books: ['#6C8EAD', '#C47A5A', '#8FB07A', '#D9B65C', '#9C7FB0'].map((c) => mat(c, 0.8)),
    }),
    [place],
  );
  const deskH = kind === 'child' ? 0.6 : 0.72;
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} material={m.floor}>
        <planeGeometry args={[14, 14]} />
      </mesh>
      <mesh position={[0, 1.6, -5]} material={m.wall}>
        <planeGeometry args={[14, 3.2]} />
      </mesh>
      <mesh position={[-4.2, 1.6, 0]} rotation={[0, Math.PI / 2, 0]} material={m.wall}>
        <planeGeometry args={[14, 3.2]} />
      </mesh>
      <mesh position={[4.2, 1.6, 0]} rotation={[0, -Math.PI / 2, 0]} material={m.wall}>
        <planeGeometry args={[14, 3.2]} />
      </mesh>
      {/* Cửa sổ tường trái */}
      {[-3.2, -0.8].map((z) => (
        <group key={z} position={[-4.18, 1.7, z]} rotation={[0, Math.PI / 2, 0]}>
          <mesh material={m.frame}>
            <planeGeometry args={[1.6, 1.4]} />
          </mesh>
          <mesh position={[0, 0, 0.01]} material={m.window}>
            <planeGeometry args={[1.45, 1.25]} />
          </mesh>
        </group>
      ))}
      {place === 'office' ? (
        <>
          <group position={[2.2, 0, -4.8]}>
            <mesh position={[0, 1.1, 0]} material={m.wood}>
              <boxGeometry args={[1.6, 2.2, 0.35]} />
            </mesh>
            {[0, 1, 2, 3].map((row) =>
              [0, 1, 2, 3, 4, 5].map((i) => (
                <mesh key={`${row}-${i}`} position={[-0.6 + i * 0.24, 0.35 + row * 0.5, 0.12]} material={m.books[(row + i) % 5]}>
                  <boxGeometry args={[0.16, 0.36, 0.2]} />
                </mesh>
              )),
            )}
          </group>
          {/* Bàn làm việc giữa giáo viên và người đối thoại */}
          <mesh position={[0, 0.74, 0.55]} material={m.wood}>
            <boxGeometry args={[2.2, 0.06, 1]} />
          </mesh>
          <mesh position={[0, 0.37, 0.55]} material={m.darkWood}>
            <boxGeometry args={[2.1, 0.74, 0.9]} />
          </mesh>
          <mesh position={[0, 0.85, -0.25]} material={m.darkWood}>
            <boxGeometry args={[0.6, 0.9, 0.06]} />
          </mesh>
        </>
      ) : (
        <>
          {/* Bảng tin và bảng phụ cuối lớp */}
          <mesh position={[-0.6, 1.75, -4.97]} material={m.board}>
            <planeGeometry args={[3.2, 1.2]} />
          </mesh>
          <group position={[2.4, 1.75, -4.97]}>
            <mesh material={m.notice}>
              <planeGeometry args={[1.6, 1.1]} />
            </mesh>
            {[0, 1, 2, 3].map((i) => (
              <mesh key={i} position={[-0.5 + (i % 2) * 0.7 + 0.15, 0.2 - Math.floor(i / 2) * 0.45, 0.01]} material={m.paper[i]}>
                <planeGeometry args={[0.5, 0.35]} />
              </mesh>
            ))}
          </group>
          {/* Bàn của người đối thoại */}
          <Desk position={[0, 0, 0.42]} height={deskH} material={m.wood} />
          {/* Các dãy bàn phía sau, ẩn khi đã ra góc trao đổi riêng */}
          {place === 'classroom' &&
            [
              [-2.4, -1.4],
              [-1.1, -2.2],
              [1.3, -1.5],
              [2.6, -2.4],
              [-2.6, -3.4],
              [0.2, -3.6],
              [2.3, -3.9],
            ].map(([x, z], i) => (
              <group key={i}>
                <Desk position={[x!, 0, z! + 0.42]} height={deskH} material={m.wood} />
                <Classmate position={[x!, 0, z!]} seed={i * 7 + 3} kind={kind} />
              </group>
            ))}
        </>
      )}
    </group>
  );
};

// ---------- Máy quay ----------

const VIEWS: Record<Place, { cam: [number, number, number]; look: number }> = {
  classroom: { cam: [0.55, 1.62, 2.7], look: 0.82 },
  corner: { cam: [0.4, 1.45, 2.55], look: 0.84 },
  office: { cam: [0.2, 1.3, 2.6], look: 0.72 },
};

const CameraRig = ({ place, height, yaw, pitch }: { place: Place; height: number; yaw: React.RefObject<number>; pitch: React.RefObject<number> }) => {
  const { camera, size } = useThree();
  const cur = useRef({ y: 0, p: 0, pos: new THREE.Vector3(...VIEWS[place].cam) });
  const turn = useMemo(() => ({ base: new THREE.Quaternion(), euler: new THREE.Euler(0, 0, 0, 'YXZ'), q: new THREE.Quaternion(), tmp: new THREE.Camera() }), []);
  useFrame((_, dt) => {
    const v = VIEWS[place];
    const k = 1 - Math.exp(-dt * 3);
    cur.current.pos.lerp(new THREE.Vector3(...v.cam), k);
    const cam = camera as THREE.PerspectiveCamera;
    // Khung hẹp (điện thoại dọc) thì mở rộng góc nhìn để nhân vật không bị cắt
    const aspect = size.width / size.height;
    const fov = aspect < 1 ? 52 : 38;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    camera.position.copy(cur.current.pos);
    // Dùng Camera để tính hướng: lookAt của Object3D thường quay trục +z về mục tiêu, còn máy quay nhìn theo trục -z
    turn.tmp.position.copy(cur.current.pos);
    turn.tmp.lookAt(0, height * v.look, 0);
    turn.base.copy(turn.tmp.quaternion);
    cur.current.y += (yaw.current - cur.current.y) * (1 - Math.exp(-dt * 6));
    cur.current.p += (pitch.current - cur.current.p) * (1 - Math.exp(-dt * 6));
    turn.euler.set(cur.current.p, -cur.current.y, 0);
    camera.quaternion.copy(turn.base).multiply(turn.q.setFromEuler(turn.euler));
  });
  return null;
};

export interface ClassroomSceneProps {
  avatar: PedagogyAvatarKey;
  seed?: string;
  emotion: Emotion;
  activity: Activity;
  setting: TalkSetting | null;
  poster?: string;
  onLost?: () => void;
  onFps?: (fps: number) => void;
}

export default function ClassroomScene({ avatar, seed = '', emotion, activity, setting, poster, onLost, onFps }: ClassroomSceneProps) {
  const look = useMemo(() => lookOf(avatar, seed), [avatar, seed]);
  const place = placeOf(avatar, setting);
  const yaw = useRef(0);
  const pitch = useRef(0);
  const drag = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);
  const interacting = useRef(false);
  const settle = useRef<number | undefined>(undefined);
  const [ready, setReady] = useState(false);
  const mounted = useRef(true);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const nudge = () => {
    interacting.current = true;
    window.clearTimeout(settle.current);
    if (!drag.current) settle.current = window.setTimeout(() => (interacting.current = false), 800);
  };
  const clamp = (v: number, r: number) => Math.max(-r, Math.min(r, v));
  const small = typeof window !== 'undefined' && window.innerWidth < 700;
  const label = place === 'office' ? 'Phòng làm việc 3D' : place === 'corner' ? 'Góc lớp học 3D, đang trao đổi riêng' : 'Lớp học 3D';

  return (
    <div
      className="scene-wrap"
      style={{ width: '100%', height: '100%' }}
      tabIndex={0}
      role="application"
      data-ready={ready || undefined}
      aria-label={`${label}. Dùng phím mũi tên hoặc kéo chuột để xoay góc nhìn.`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, yaw: yaw.current, pitch: pitch.current };
        nudge();
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        yaw.current = clamp(drag.current.yaw + (e.clientX - drag.current.x) * 0.0018, MAX_YAW);
        pitch.current = clamp(drag.current.pitch - (e.clientY - drag.current.y) * 0.0014, MAX_PITCH);
      }}
      onPointerUp={() => {
        drag.current = null;
        nudge();
      }}
      onPointerCancel={() => {
        drag.current = null;
        nudge();
      }}
      onKeyDown={(e) => {
        nudge();
        const step: Record<string, () => void> = {
          ArrowLeft: () => (yaw.current = clamp(yaw.current - 0.05, MAX_YAW)),
          ArrowRight: () => (yaw.current = clamp(yaw.current + 0.05, MAX_YAW)),
          ArrowUp: () => (pitch.current = clamp(pitch.current + 0.025, MAX_PITCH)),
          ArrowDown: () => (pitch.current = clamp(pitch.current - 0.025, MAX_PITCH)),
        };
        if (step[e.key]) {
          e.preventDefault();
          step[e.key]!();
        }
      }}
    >
      <Canvas
        dpr={small ? [1, 1.25] : [1, 1.5]}
        camera={{ position: VIEWS[place].cam, fov: 38, near: 0.1, far: 30 }}
        frameloop="demand"
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.NeutralToneMapping;
          gl.domElement.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            if (mounted.current) onLost?.();
          });
          setReady(true);
        }}
      >
        <color attach="background" args={['#EDE4D4']} />
        <hemisphereLight args={['#FFF8EE', '#B89A78', 1.5]} />
        {/* Nắng từ cửa sổ bên trái và đèn trần dịu */}
        <directionalLight position={[-4, 3.5, 1.5]} intensity={1.6} color="#FFF4E2" />
        <directionalLight position={[1.5, 3, 3]} intensity={0.7} color="#F4F6FF" />
        <Room place={place} kind={look.kind} />
        <Character look={look} emotion={emotion} activity={activity} position={[0, 0, place === 'office' ? -0.1 : 0]} seated={place === 'office'} />
        <CameraRig place={place} height={look.height} yaw={yaw} pitch={pitch} />
        <FpsProbe onFps={onFps} />
        <FrameLimiter interacting={interacting} />
      </Canvas>
      {!ready && (
        <div className="scene-loading" style={poster ? { backgroundImage: `url("${poster}")` } : undefined}>
          <span className="glass">Đang chuẩn bị phòng học</span>
        </div>
      )}
    </div>
  );
}
