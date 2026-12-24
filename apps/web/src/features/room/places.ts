// Các phòng có ảnh nền dựng sẵn. Phòng tham vấn dựng trong prototype (layout.ts);
// lớp học và góc lớp dựng bằng tools/blender/bake-classroom.py từ cùng tệp places.json này.
import baked from './places.json';
import type { CounselRoom } from './counsel-rooms';
import { CAM, LOOK, SEAT, SEAT_HIP } from './layout';

type V3 = [number, number, number];

export type PlaceKey = CounselRoom | 'classroom' | 'corner';

export interface RoomPlace {
  plate: string;
  probe: string;
  cam: V3;
  look: V3;
  seat: { x: number; z: number; yaw: number };
  /** Độ cao hông khi ngồi, theo chiều cao nhân vật */
  hip: (height: number) => V3;
  /** Tỷ lệ chân so với người lớn, để bàn chân chạm sàn trước ghế */
  legs: (height: number) => number;
  /** Hông lùi sâu vào ghế bao nhiêu mét khi ngồi tựa lưng. Ghế học sinh nhỏ, ngồi thẳng nên bằng 0 */
  recline: number;
  /** Bề ngang khung hình cần chứa ở khoảng cách của nhân vật */
  frameWidth: number;
  /** Cân bằng trắng của đầu dò ánh sáng cho khớp với ảnh nền */
  white: V3;
  envIntensity: number;
  loading: string;
  label: string;
}

const school = (p: (typeof baked)['classroom'], loading: string, label: string): RoomPlace => {
  // Mặt ghế học sinh cao 0,5 m ở cỡ người lớn, thu nhỏ theo chairScale; hông nằm trên mặt ghế một đoạn theo vóc người
  const seatY = .5 * p.chairScale;
  return {
    plate: p.plate, probe: p.probe, cam: p.cam as V3, look: p.look as V3, seat: p.seat, frameWidth: p.frameWidth,
    hip: h => [0, seatY + .085 * h / 1.7, 0],
    legs: h => Math.min(1, h / 1.65),
    recline: 0,
    white: [1, 1, 1], envIntensity: 1, loading, label,
  };
};

// Mọi phòng tham vấn dùng chung máy quay, chỗ ngồi và độ cao ghế với phòng gốc, chỉ khác ảnh nền và ánh sáng
const counsel = (key: string, envIntensity: number, label: string, white: V3 = [1.02, .95, 1.06]): RoomPlace => ({
  plate: `/3d/${key}-plate.webp`, probe: `/3d/${key}-probe.bin`, cam: CAM, look: LOOK, seat: SEAT, frameWidth: 2,
  hip: () => SEAT_HIP, legs: () => 1, recline: .09, white, envIntensity,
  loading: 'Đang chuẩn bị phòng tham vấn',
  label: `${label} 3D. Dùng phím mũi tên hoặc kéo chuột để xoay góc nhìn.`,
});

export const PLACES: Record<PlaceKey, RoomPlace> = {
  // Cùng cân bằng trắng với ảnh nền trong tools/grade-plate.py của prototype
  counsel: counsel('room', 1.5, 'Phòng tham vấn'),
  garden: counsel('garden', .85, 'Phòng tham vấn nhìn ra vườn', [1, 1, 1]),
  library: counsel('library', 1.4, 'Góc thư viện', [1, .97, 1.08]),
  school: counsel('school', 1, 'Phòng tham vấn học đường', [1, 1, 1]),
  evening: counsel('evening', 1.35, 'Phòng tham vấn buổi tối', [1, .97, 1.1]),
  classroom: school(baked.classroom, 'Đang chuẩn bị lớp học', 'Lớp học 3D. Dùng phím mũi tên hoặc kéo chuột để xoay góc nhìn.'),
  corner: school(baked.corner, 'Đang chuẩn bị góc trò chuyện', 'Góc trò chuyện riêng trong lớp học 3D. Dùng phím mũi tên hoặc kéo chuột để xoay góc nhìn.'),
};
