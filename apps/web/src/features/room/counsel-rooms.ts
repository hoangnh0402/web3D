import { hash } from './characters';

// Các phòng tham vấn dựng sẵn. Phòng gốc 'counsel' lấy từ prototype đã duyệt, bốn phòng còn lại dựng bằng
// tools/blender/bake-counsel.py. Tệp này không kéo theo three.js nên dùng được ở thẻ ca và trang chuẩn bị.
export const COUNSEL_ROOMS = ['counsel', 'garden', 'library', 'school', 'evening'] as const;
export type CounselRoom = (typeof COUNSEL_ROOMS)[number];

export const COUNSEL_ROOM_LABELS: Record<CounselRoom, string> = {
  counsel: 'Phòng tham vấn cổ điển',
  garden: 'Phòng nhìn ra vườn',
  library: 'Góc thư viện',
  school: 'Phòng tham vấn học đường',
  evening: 'Phòng ấm buổi tối',
};

// Số trong chuỗi băm chọn sao cho các ca mẫu chia đều năm phòng và các thẻ ca cạnh nhau không trùng phòng
/** Mỗi thân chủ luôn gặp ở cùng một phòng, để thẻ ca, trang chuẩn bị và mọi lần luyện lại khớp nhau */
export const counselRoomOf = (clientName: string): CounselRoom =>
  clientName ? COUNSEL_ROOMS[hash(`phong8465:${clientName.trim()}`) % COUNSEL_ROOMS.length]! : 'counsel';
