// Mức đồ họa của phòng 3D. Máy yếu tự lùi từng mức thay vì phải bỏ hẳn 3D; mức đã chọn được nhớ cho lần sau.

export interface Quality {
  /** Mật độ điểm ảnh tối đa khi vẽ. Phần nền và nhân vật tốn GPU theo số điểm ảnh. */
  dpr: number;
  /** Khung hình mỗi giây khi không thao tác */
  fps: number;
}
export const QUALITIES: readonly Quality[] = [
  { dpr: 1.5, fps: 30 },
  { dpr: 1, fps: 30 },
  { dpr: 0.75, fps: 24 },
];
const LAST = QUALITIES.length - 1;

/** Dưới tỉ lệ này so với số khung hình muốn đạt thì coi là máy không theo kịp */
const SLOW = 0.8;
/** Phải chậm liên tiếp chừng này lần đo (mỗi lần 2 giây) mới hạ, để một cú khựng thoáng qua không làm mờ hình */
const PATIENCE = 2;

export interface QualityState {
  level: number;
  slow: number;
}

/** Trạng thái mới sau một lần đo. exhausted: đã ở mức thấp nhất mà vẫn chậm, nên đề nghị chế độ nhẹ 2D. */
export const judge = (s: QualityState, fps: number): QualityState & { exhausted: boolean } => {
  if (fps >= QUALITIES[s.level]!.fps * SLOW) return { level: s.level, slow: 0, exhausted: false };
  if (s.slow + 1 < PATIENCE) return { level: s.level, slow: s.slow + 1, exhausted: false };
  if (s.level === LAST) return { level: s.level, slow: PATIENCE - 1, exhausted: true };
  return { level: s.level + 1, slow: 0, exhausted: false };
};

const KEY = 'lf.room.quality';
/** Sau chừng này ngày thì thử lại mức cao hơn một bậc: lần chậm trước có thể do máy đang bận việc khác */
const RETRY_AFTER = 3 * 86_400_000;

export const recall = (now = Date.now()): number => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { level?: unknown; at?: unknown } | null;
    if (typeof saved?.level !== 'number' || typeof saved.at !== 'number' || !QUALITIES[saved.level]) return 0;
    return now - saved.at > RETRY_AFTER ? Math.max(0, saved.level - 1) : saved.level;
  } catch {
    return 0;
  }
};

export const remember = (level: number, now = Date.now()) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ level, at: now }));
  } catch {
    // Không lưu được thì lần sau đo lại từ đầu
  }
};
