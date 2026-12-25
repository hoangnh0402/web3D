'use client';

import dynamic from 'next/dynamic';
import { Component, memo, useEffect, useState, type ReactNode } from 'react';
import { isPedagogyAvatar, type AvatarKey, type Emotion, type TalkSetting } from '@lab-fourt/shared';
import { classroomImage } from './classroom-art';
import { placeOf } from './characters';
import { counselRoomOf, type CounselRoom } from './counsel-rooms';
import type { Activity } from './rig';
import type { Variant } from './assets';
import type { PlaceKey } from './places';

// Chỉ khai báo kiểu từ assets.ts: tệp đó kéo theo three.js, phải để dành cho phần tải chậm
const SEATED: readonly Variant[] = ['a', 'b', 'c', 'pam', 'paf', 'com', 'cof', 'k1m', 'k1f', 'k2m', 'k2f', 'k3m', 'k3f'];
const isSeatedVariant = (k: string): k is Variant => (SEATED as readonly string[]).includes(k);

/**
 * Ảnh tĩnh cho chế độ nhẹ 2D, thẻ ca và khi đang tải. Phòng tham vấn dùng ảnh dựng sẵn từ chính cảnh 3D;
 * phòng sư phạm dùng ảnh minh họa vẽ bằng mã, đổi theo cảm xúc và bối cảnh trước lớp hay trao đổi riêng.
 */
export const roomImage = (variant: AvatarKey, emotion: Emotion = 'NEUTRAL', setting: TalkSetting | null = null, seed = '', room: CounselRoom = counselRoomOf(seed)) => {
  if (isPedagogyAvatar(variant)) return classroomImage(variant, emotion, setting, seed);
  // Ảnh dựng sẵn chưa có cảm xúc Bực tức, dùng ảnh Căng thẳng gần nhất
  const e = emotion === 'ANGRY' ? 'TENSE' : emotion;
  return `/rooms/${room === 'counsel' ? 'room' : room}-${variant}-${e.toLowerCase()}.jpg`;
};

/** Ảnh nhỏ cho thẻ ca: thẻ rộng chừng 340 px nên không cần ảnh 1280 px. Tạo bằng tools/render-posters.mjs. */
export const roomThumb = (variant: AvatarKey, setting: TalkSetting | null = null, seed = '') => {
  if (isPedagogyAvatar(variant)) return classroomImage(variant, 'NEUTRAL', setting, seed);
  const room = counselRoomOf(seed);
  return `/rooms/thumb/${room === 'counsel' ? 'room' : room}-${variant}.webp`;
};

// Three.js chỉ chạy ở trình duyệt và nặng, nên chỉ tải khi trang thật sự cần phòng 3D
const Scene = dynamic(() => import('./Scene'), { ssr: false });

/** Phòng 3D mà nhân vật sẽ ngồi */
const placeFor = (variant: Variant, setting: TalkSetting | null, seed: string, room?: CounselRoom): PlaceKey => {
  // Học sinh MPFB ngồi trong lớp học hoặc góc lớp; phụ huynh gặp ở phòng tham vấn học đường, đồng nghiệp ở góc thư viện
  const where = isPedagogyAvatar(variant) ? placeOf(variant, setting) : null;
  if (where === 'classroom' || where === 'corner') return where;
  return room ?? (where ? (variant.startsWith('pa') ? 'school' : 'library') : counselRoomOf(seed));
};

/**
 * Tải sẵn mã 3D, nhân vật và ảnh nền trong lúc sinh viên còn đọc trang chuẩn bị, để vào phòng là có ngay.
 * Trả về hàm hủy. Lỗi được bỏ qua: vào phòng sẽ tải lại như bình thường.
 */
export const preloadRoom = (variant: AvatarKey, setting: TalkSetting | null, seed: string, delay = 900) => {
  if (!isSeatedVariant(variant) || !hasWebGL2()) return () => {};
  const start = () => {
    void Promise.all([import('./Scene'), import('./assets'), import('./places')])
      .then(([, { loadCast }, { PLACES }]) => {
        const { plate, probe } = PLACES[placeFor(variant, setting, seed)];
        return Promise.all([loadCast(variant), ...[plate, probe].map((url) => fetch(url).then((r) => r.arrayBuffer()))]);
      })
      .catch(() => undefined);
  };
  // Đợi trang chuẩn bị hiện xong rồi mới tải
  const timer = window.setTimeout(start, delay);
  return () => window.clearTimeout(timer);
};

export const RoomStill = ({
  variant,
  emotion,
  label,
  setting = null,
  seed = '',
  room,
}: {
  variant: AvatarKey;
  emotion: Emotion;
  label?: string;
  setting?: TalkSetting | null;
  seed?: string;
  room?: CounselRoom;
}) => (
  <div
    className="stage-2d"
    role="img"
    aria-label={label ?? 'Thân chủ trong phòng tham vấn, ảnh tĩnh'}
    style={{ backgroundImage: `url("${roomImage(variant, emotion, setting, seed, room)}")` }}
  />
);

/** Lỗi trong Canvas không được làm hỏng phần còn lại của trang (FR-3D-08) */
class SceneBoundary extends Component<{ fallback: ReactNode; onError?: () => void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onError?.();
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

let webgl: boolean | undefined;
export const FORCE_LITE_KEY = 'lf.forceLite';
/** Dò WebGL 2 một lần rồi trả lại ngữ cảnh, vì trình duyệt giới hạn số ngữ cảnh WebGL */
export const hasWebGL2 = () => {
  if (webgl !== undefined) return webgl;
  try {
    // Ép chế độ nhẹ: dùng cho máy rất yếu và cho kiểm thử tự động, tránh dựng 3D bằng CPU
    if (localStorage.getItem(FORCE_LITE_KEY) === '1') return (webgl = false);
  } catch {
    // Không đọc được bộ nhớ trình duyệt thì dò WebGL như bình thường
  }
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    webgl = !!gl;
  } catch {
    webgl = false;
  }
  return webgl;
};

/** Hook đọc khả năng WebGL sau khi đã ở trình duyệt. null là đang dò. */
export const useWebGL2 = () => {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- đọc khả năng thiết bị một lần sau khi mount
    setOk(hasWebGL2());
  }, []);
  return ok;
};

/**
 * Vùng hiển thị phòng tham vấn: 3D khi có thể, ảnh tĩnh khi chọn chế độ nhẹ hoặc 3D lỗi.
 * memo: màn hình phiên render lại mỗi giây (đồng hồ), mỗi phím gõ và mỗi đoạn chữ AI trả về.
 * Phòng 3D chỉ cần cập nhật khi cảm xúc, hoạt động hoặc chế độ xem đổi.
 */
export const RoomStage = memo(function RoomStage({
  variant,
  emotion,
  activity = 'idle',
  speechLevelRef,
  view,
  onLost,
  onFps,
  label,
  setting = null,
  seed = '',
  room,
}: {
  variant: AvatarKey;
  emotion: Emotion;
  activity?: Activity;
  speechLevelRef?: React.RefObject<number | null>;
  view: '3D' | '2D';
  onLost?: () => void;
  onFps?: (fps: number) => void;
  label?: string;
  /** Phòng sư phạm: trước lớp hay trao đổi riêng */
  setting?: TalkSetting | null;
  /** Tên nhân vật: quyết định phòng tham vấn, và đổi nhẹ ngoại hình trong ảnh minh họa sư phạm */
  seed?: string;
  /** Chỉ định phòng tham vấn; bỏ trống thì lấy theo tên thân chủ */
  room?: CounselRoom;
}) {
  const still = <RoomStill variant={variant} emotion={emotion} label={label} setting={setting} seed={seed} room={room} />;
  if (view === '2D') return still;
  if (!isSeatedVariant(variant)) return still;
  const place = placeFor(variant, setting, seed, room);
  return (
    <SceneBoundary fallback={still} onError={onLost}>
      <Scene
        variant={variant}
        place={place}
        emotion={emotion}
        activity={activity}
        speechLevelRef={speechLevelRef}
        poster={roomImage(variant, emotion, setting, seed, room)}
        onLost={onLost}
        onFps={onFps}
      />
    </SceneBoundary>
  );
});

/** Phòng xem thử: tự chuyển sang ảnh tĩnh khi thiết bị không có WebGL 2 hoặc mất ngữ cảnh đồ họa */
export const RoomView = ({ variant, emotion, setting = null, room }: { variant: AvatarKey; emotion: Emotion; setting?: TalkSetting | null; room?: CounselRoom }) => {
  const webglOk = useWebGL2();
  const [lost, setLost] = useState(false);
  const view = webglOk && !lost ? '3D' : '2D';
  const note = webglOk === false ? 'Thiết bị không hỗ trợ WebGL 2, đang dùng chế độ nhẹ.' : lost ? 'Đồ họa 3D gặp sự cố, đã chuyển sang chế độ nhẹ.' : '';
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      {webglOk === null ? (
        <RoomStill variant={variant} emotion={emotion} setting={setting} room={room} />
      ) : (
        <RoomStage variant={variant} emotion={emotion} view={view} setting={setting} room={room} onLost={() => setLost(true)} />
      )}
      {note && (
        <p className="glass" role="status" style={{ position: 'absolute', left: 16, bottom: 16 }}>
          {note}
        </p>
      )}
    </div>
  );
};
