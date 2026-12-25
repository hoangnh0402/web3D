'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Emotion } from '@lab-fourt/shared';
import type { Variant } from './assets';
import { Avatar } from './Avatar';
import { PLATE } from './layout';
import { PLACES, type PlaceKey, type RoomPlace } from './places';
import { judge, QUALITIES, recall, remember } from './quality';
import type { Activity } from './rig';
import { sendMetric, watchFreeze } from '@/lib/metrics';
import { FpsProbe, FrameLimiter } from './scene-utils';

export type { Activity };

const MAX_YAW = .3, MAX_PITCH = .1;
const rad = THREE.MathUtils.degToRad;

// Hướng máy quay lúc dựng ảnh nền. Camera nhìn theo trục -z, nên dựng một camera tạm để lấy đúng hướng.
const baseOf = (place: RoomPlace) => {
  const base = new THREE.PerspectiveCamera();
  base.position.set(...place.cam);
  base.lookAt(...place.look);
  return base;
};

// Góc lệch tối đa để khung nhìn luôn nằm gọn trong ảnh nền
const limits = (fov: number, aspect: number) => {
  const half = rad(fov) / 2, halfH = Math.atan(Math.tan(half) * aspect);
  return { yaw: Math.max(0, Math.min(MAX_YAW, rad(PLATE.hfov) / 2 - halfH - .04)), pitch: Math.max(0, Math.min(MAX_PITCH, rad(PLATE.vfov) / 2 - half - .04)) };
};

const CameraRig = ({ place, base, yawRef, pitchRef, range }: { place: RoomPlace; base: THREE.Camera; yawRef: React.RefObject<number>; pitchRef: React.RefObject<number>; range: React.RefObject<{ yaw: number; pitch: number }> }) => {
  const { camera, size } = useThree();
  const cur = useRef({ y: 0, p: 0 });
  const aspect = size.width / size.height;
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const dist = new THREE.Vector3(...place.cam).distanceTo(new THREE.Vector3(...place.look));
    const fit = 2 * THREE.MathUtils.radToDeg(Math.atan(place.frameWidth / 2 / dist / aspect));
    cam.fov = Math.min(Math.max(30, fit), 58);
    cam.position.set(...place.cam);
    cam.updateProjectionMatrix();
    range.current = limits(cam.fov, aspect);
  }, [camera, aspect, range, place]);
  const turn = useMemo(() => ({ euler: new THREE.Euler(0, 0, 0, 'YXZ'), quat: new THREE.Quaternion() }), []);
  useFrame((_, dt) => {
    const k = 1 - Math.exp(-dt * 6), r = range.current;
    const yaw = Math.max(-r.yaw, Math.min(r.yaw, yawRef.current)), pitch = Math.max(-r.pitch, Math.min(r.pitch, pitchRef.current));
    cur.current.y += (yaw - cur.current.y) * k;
    cur.current.p += (pitch - cur.current.p) * k;
    turn.euler.set(cur.current.p, -cur.current.y, 0);
    camera.quaternion.copy(base.quaternion).multiply(turn.quat.setFromEuler(turn.euler));
  });
  return null;
};

// Ảnh căn phòng dựng sẵn bằng path tracing, đặt đúng mặt phẳng ảnh của máy quay lúc dựng.
// Máy chỉ xoay tại chỗ nên phối cảnh giữ đúng ở mọi góc nhìn.
const PLATE_DIST = 14;
const Backplate = ({ plate, base, onReady }: { plate: string; base: THREE.Camera; onReady: () => void }) => {
  const gl = useThree(s => s.gl);
  const [map, setMap] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    let alive = true;
    let t: THREE.Texture | null = null;
    // Ảnh nền 5 triệu điểm ảnh: giải mã ở luồng nền, để luồng chính chỉ còn việc đưa lên GPU
    new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).loadAsync(plate).then(image => {
      if (!alive) { image.close(); return; }
      t = new THREE.Texture(image);
      t.flipY = false;
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      gl.initTexture(t);
      setMap(t);
      onReady();
    });
    return () => { alive = false; if (t) { t.dispose(); (t.image as ImageBitmap).close(); } };
    // Ảnh nền chỉ tải một lần cho mỗi renderer và phòng, không phụ thuộc callback của cha
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, plate]);
  const w = 2 * PLATE_DIST * Math.tan(rad(PLATE.hfov) / 2), h = 2 * PLATE_DIST * Math.tan(rad(PLATE.vfov) / 2);
  const position = new THREE.Vector3(0, 0, -PLATE_DIST).applyQuaternion(base.quaternion).add(base.position);
  if (!map) return null;
  return <mesh position={position} quaternion={base.quaternion} renderOrder={-1}><planeGeometry args={[w, h]} /><meshBasicMaterial map={map} toneMapped={false} depthWrite={false} depthTest={false} /></mesh>;
};

// Ánh sáng thật đo tại chỗ ngồi của nhân vật, cùng lần dựng với ảnh nền, nên nhân vật hòa vào căn phòng.
const PROBE = { w: 256, h: 128 };

/**
 * Biên dịch trước shader lọc ánh sáng của PMREM. fromEquirectangular biên dịch nó ngay trên luồng chính, đứng hình hơn nửa giây
 * ở lần đầu trên mỗi máy. three.js chưa có hàm công khai cho việc này nên phải dùng thành phần nội bộ của bản 0.186.1 đang ghim;
 * nếu bản sau đổi tên thì chỉ mất phần làm trước này, kết quả vẫn đúng.
 */
const precompile = async (gl: THREE.WebGLRenderer, pmrem: THREE.PMREMGenerator) => {
  const inner = pmrem as unknown as { _setSize?: (n: number) => void; _allocateTargets?: () => THREE.WebGLRenderTarget; _ggxMaterial?: THREE.Material | null; _lodMeshes?: THREE.Mesh[] };
  if (!inner._setSize || !inner._allocateTargets) return;
  inner._setSize(PROBE.w / 4);
  const target = inner._allocateTargets();
  const shape = inner._lodMeshes?.[0]?.geometry;
  if (inner._ggxMaterial && shape) {
    // Shader phụ thuộc đích vẽ và thuộc tính của lưới, nên biên dịch với đúng đích và đúng lưới sẽ dùng
    const before = gl.getRenderTarget();
    gl.setRenderTarget(target);
    const done = gl.compileAsync(new THREE.Mesh(shape, inner._ggxMaterial), new THREE.OrthographicCamera());
    gl.setRenderTarget(before);
    await done;
  }
  target.dispose();
};
const Environment = ({ probe, white, intensity }: { probe: string; white: readonly number[]; intensity: number }) => {
  const { gl, scene } = useThree();
  useEffect(() => {
    let alive = true;
    let env: THREE.Texture | null = null;
    const pmrem = new THREE.PMREMGenerator(gl);
    Promise.all([fetch(probe).then(r => r.arrayBuffer()), precompile(gl, pmrem)]).then(([buf]) => {
      if (!alive) return;
      const src = new Uint16Array(buf), data = new Float32Array(PROBE.w * PROBE.h * 4);
      for (let i = 0; i < PROBE.w * PROBE.h; i++) {
        for (let c = 0; c < 3; c++) { const v = src[i * 3 + c] / 65535; data[i * 4 + c] = v * v * 64 * white[c]; }
        data[i * 4 + 3] = 1;
      }
      const hdr = new THREE.DataTexture(data, PROBE.w, PROBE.h, THREE.RGBAFormat, THREE.FloatType);
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      hdr.minFilter = hdr.magFilter = THREE.LinearFilter;
      hdr.needsUpdate = true;
      env = pmrem.fromEquirectangular(hdr).texture;
      scene.environment = env;
      scene.environmentIntensity = intensity;
      hdr.dispose();
    }).finally(() => pmrem.dispose());
    return () => { alive = false; env?.dispose(); scene.environment = null; };
  }, [gl, scene, probe, white, intensity]);
  return null;
};

export interface SceneProps {
  variant: Variant; emotion: Emotion; activity: Activity; speechLevelRef?: React.RefObject<number | null>; poster?: string; play?: boolean; onLost?: () => void; onFps?: (fps: number) => void;
  /** Phòng dựng sẵn để đặt nhân vật vào; mặc định là phòng tham vấn */
  place?: PlaceKey;
}

export default function Scene({ variant, emotion, activity, speechLevelRef, poster, onLost, onFps, place: placeKey = 'counsel' }: SceneProps) {
  const place = PLACES[placeKey];
  const base = useMemo(() => baseOf(place), [place]);
  const yaw = useRef(0), pitch = useRef(0), range = useRef({ yaw: MAX_YAW, pitch: MAX_PITCH });
  const drag = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);
  // Đang kéo chuột, chạm hoặc vừa bấm phím mũi tên: vẽ đủ tốc độ cho tới khi máy quay dừng hẳn
  const interacting = useRef(false);
  const settle = useRef<number | undefined>(undefined);
  const nudge = () => {
    interacting.current = true;
    window.clearTimeout(settle.current);
    if (!drag.current) settle.current = window.setTimeout(() => { interacting.current = false; }, 800);
  };
  const [loaded, setLoaded] = useState({ room: false, cast: false });
  const [level, setLevel] = useState(recall);
  const quality = QUALITIES[level]!;
  const pace = useRef({ level, slow: 0 });
  const small = typeof window !== 'undefined' && window.innerWidth < 700;
  const clampYaw = (v: number) => Math.max(-range.current.yaw, Math.min(range.current.yaw, v));
  const clampPitch = (v: number) => Math.max(-range.current.pitch, Math.min(range.current.pitch, v));
  const ready = loaded.room && loaded.cast;
  // Số đo ẩn danh cho mỗi lần vào phòng: bao lâu thì hiện, đứng hình lâu nhất bao nhiêu, chạy bao nhiêu khung hình
  const visit = useRef<{ start: number; readyMs: number | null; freeze: ReturnType<typeof watchFreeze> | null; sent: boolean }>({ start: 0, readyMs: null, freeze: null, sent: false });
  useEffect(() => {
    const v = visit.current;
    v.start = performance.now();
    v.freeze = watchFreeze(v.start);
    return () => { v.freeze?.stop(); };
  }, []);
  useEffect(() => { if (ready && visit.current.readyMs === null) visit.current.readyMs = Math.round(performance.now() - visit.current.start); }, [ready]);
  const measure = (fps: number) => {
    // Cửa sổ không được chọn bị trình duyệt bóp số khung hình, không phải do máy yếu
    if (!document.hasFocus()) return;
    const v = visit.current;
    if (!v.sent && v.readyMs !== null) {
      v.sent = true;
      sendMetric({ kind: 'ROOM', readyMs: Math.min(600_000, v.readyMs), freezeMs: v.freeze?.stop() ?? null, fps: Math.min(500, Math.round(fps * 10) / 10), quality: pace.current.level });
    }
    const next = judge(pace.current, fps);
    if (next.level !== pace.current.level) { remember(next.level); setLevel(next.level); }
    pace.current = next;
    // Chỉ báo chậm khi đã hết mức để lùi
    if (next.exhausted) onFps?.(fps);
  };
  const lost = () => {
    sendMetric({ kind: 'ROOM_LOST', readyMs: Math.min(600_000, Math.round(performance.now() - visit.current.start)), quality: pace.current.level });
    onLost?.();
  };
  // Khi tháo Canvas, thư viện tự làm mất WebGL context để giải phóng GPU. Đó không phải lỗi đồ họa nên không được báo.
  const mounted = useRef(true);
  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  return (
    <div
      className="scene-wrap" style={{ width: '100%', height: '100%' }} tabIndex={0} role="application" data-ready={ready || undefined}
      aria-label={place.label}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, yaw: yaw.current, pitch: pitch.current }; nudge(); }}
      onPointerMove={e => {
        if (!drag.current) return;
        yaw.current = clampYaw(drag.current.yaw + (e.clientX - drag.current.x) * .0018);
        pitch.current = clampPitch(drag.current.pitch - (e.clientY - drag.current.y) * .0014);
      }}
      onPointerUp={() => { drag.current = null; nudge(); }} onPointerCancel={() => { drag.current = null; nudge(); }}
      onKeyDown={e => {
        nudge();
        const m: Record<string, () => void> = {
          ArrowLeft: () => { yaw.current = clampYaw(yaw.current - .05); }, ArrowRight: () => { yaw.current = clampYaw(yaw.current + .05); },
          ArrowUp: () => { pitch.current = clampPitch(pitch.current + .025); }, ArrowDown: () => { pitch.current = clampPitch(pitch.current - .025); },
        };
        if (m[e.key]) { e.preventDefault(); m[e.key](); }
      }}
    >
      <Canvas
        // Màn hình mật độ cao ở 2x phải tô gấp 4 lần số điểm ảnh. 1.5x vẫn nét với ảnh nền và nhân vật này.
        dpr={[Math.min(1, quality.dpr), small ? Math.min(1.25, quality.dpr) : quality.dpr]} camera={{ position: place.cam, fov: 32, near: .1, far: 30 }}
        frameloop="demand"
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => {
          // Đọc log shader bắt luồng chính đợi trình điều khiển đồ họa. Chỉ cần khi phát triển.
          gl.debug.checkShaderErrors = process.env.NODE_ENV !== 'production';
          gl.toneMapping = THREE.NeutralToneMapping;
          gl.toneMappingExposure = 1;
          gl.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); if (mounted.current) lost(); });
        }}
      >
        <color attach="background" args={['#B5AD9E']} />
        <Backplate plate={place.plate} base={base} onReady={() => setLoaded(l => ({ ...l, room: true }))} />
        <Environment probe={place.probe} white={place.white} intensity={place.envIntensity} />
        {/* Ánh sáng từ cửa sổ bên trái làm rõ khối khuôn mặt. Bóng của người đã nằm sẵn trong ảnh nền. */}
        <directionalLight position={[-3.2, 2.1, 1]} intensity={1.1} color="#FFF8F0" />
        {/* Đèn phụ từ phía người tham vấn làm sáng mặt, đèn viền phía sau tách tóc và vai khỏi bức tường tối màu.
            Ảnh nền đã tính sẵn ánh sáng nên các đèn này chỉ tác động lên nhân vật. */}
        <directionalLight position={[-.6, 1.5, 3]} intensity={.45} color="#FFF4EA" />
        <directionalLight position={[2, 2.6, -3]} intensity={.9} color="#E8F0FF" />
        <Avatar variant={variant} place={place} emotion={emotion} activity={activity} speechLevelRef={speechLevelRef} onReady={() => setLoaded(l => ({ ...l, cast: true }))} onFail={lost} />
        <CameraRig place={place} base={base} yawRef={yaw} pitchRef={pitch} range={range} />
        <FpsProbe onFps={measure} />
        <FrameLimiter interacting={interacting} fps={quality.fps} />
      </Canvas>
      {!ready && <div className="scene-loading" style={poster ? { backgroundImage: `url(${poster})` } : undefined}><span className="glass">{place.loading}</span></div>}
    </div>
  );
}

// Trình duyệt chỉ cho phép khoảng 16 WebGL context, vượt quá thì hủy context cũ nhất, có thể chính là phòng 3D đang chạy.
// Vì vậy chỉ dò một lần và trả ngay context dùng để dò.
let webgl: boolean | undefined;
export const webglSupported = () => {
  if ((window as unknown as { __noWebGL?: boolean }).__noWebGL) return false;
  if (webgl === undefined) {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      webgl = !!gl;
    } catch { webgl = false; }
  }
  return webgl;
};
