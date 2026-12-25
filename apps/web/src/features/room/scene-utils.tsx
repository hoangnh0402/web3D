'use client';

import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';

// Nhân vật chỉ thở, chớp mắt và đổi tư thế chậm, 30 khung hình/giây là đủ mượt (máy yếu lùi xuống 24, xem quality.ts). Vẽ theo tần số màn hình
// (60 đến 144 Hz) làm GPU chạy hết công suất, quạt kêu, pin tụt và giật cả phần hội thoại bên cạnh.
// Khi người dùng đang kéo xoay góc nhìn thì vẽ đủ tốc độ màn hình để thao tác không bị khựng.
export const FrameLimiter = ({ interacting, fps }: { interacting: React.RefObject<boolean>; fps: number }) => {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let id = 0, last = -Infinity;
    // Trừ 2 ms để màn hình 60 Hz vẽ đều mỗi 2 khung, không lúc 2 lúc 3 vì sai số thời gian
    const gap = 1000 / fps - 2;
    const tick = (t: number) => {
      id = requestAnimationFrame(tick);
      if (interacting.current || t - last >= gap) { last = t; invalidate(); }
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [invalidate, interacting, fps]);
  return null;
};

export const FpsProbe = ({ onFps }: { onFps?: (fps: number) => void }) => {
  const acc = useRef({ t: 0, n: 0, warmup: 3, long: 0 });
  useFrame((_, dt) => {
    const a = acc.current;
    // Một khung hình dài đơn lẻ là lúc tab vừa hiện lại hoặc đang biên dịch shader. Dài liên tiếp mới là máy chậm thật.
    if (dt > .5) {
      if (++a.long < 3) return;
    } else a.long = 0;
    if (a.warmup > 0 && a.long === 0) { a.warmup -= dt; return; }
    a.t += dt; a.n++;
    if (a.t >= 2) {
      onFps?.(a.n / a.t);
      acc.current = { t: 0, n: 0, warmup: 0, long: 0 };
    }
  });
  return null;
};

