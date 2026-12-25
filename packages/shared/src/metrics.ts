import { z } from 'zod';

/**
 * Số đo tốc độ trên máy người dùng thật. Ẩn danh: không có tài khoản, địa chỉ IP, mã phiên hay nội dung hội thoại.
 * PAGE: một lần mở trang. ROOM: một lần vào phòng 3D. ROOM_LOST: phòng 3D gặp lỗi đồ họa và chuyển sang ảnh tĩnh.
 */
export const METRIC_KINDS = ['PAGE', 'ROOM', 'ROOM_LOST'] as const;
export type MetricKind = (typeof METRIC_KINDS)[number];

const millis = z.number().int().min(0).max(600_000);

export const clientMetricSchema = z.strictObject({
  kind: z.enum(METRIC_KINDS),
  /** Mẫu đường dẫn, mã định danh đã thay bằng :id. Có mã thật thì bị từ chối. */
  page: z
    .string()
    .max(80)
    .regex(/^\/(?:(?:[a-z-]+|:id)(?:\/(?:[a-z-]+|:id))*)?$/, 'Đường dẫn không hợp lệ'),
  /** Thời gian tới khi nội dung chính hiện ra */
  readyMs: millis,
  /** Lần đứng hình dài nhất trong lúc tải */
  freezeMs: millis.nullable().default(null),
  /** Khung hình mỗi giây của phòng 3D khi đã ổn định; mức tối đa lúc không thao tác là 30 */
  fps: z.number().min(0).max(500).nullable().default(null),
  /** Mức đồ họa đang dùng: 0 là cao nhất */
  quality: z.number().int().min(0).max(9).nullable().default(null),
  /** Số nhân xử lý, để biết nhóm máy nào chậm */
  cores: z.number().int().min(1).max(256).nullable().default(null),
  mobile: z.boolean(),
});
export type ClientMetricInput = z.input<typeof clientMetricSchema>;
export type ClientMetric = z.output<typeof clientMetricSchema>;

const ID = /^(?=.*\d)[0-9a-z-]{6,}$/i;
/** /session/0198…/ thành /session/:id, để gom số đo theo trang và không lưu mã của ai */
export const pagePattern = (path: string) =>
  path
    .split('/')
    .map((part) => (ID.test(part) ? ':id' : part))
    .join('/')
    .slice(0, 80) || '/';

/** Dòng tổng hợp ở trang Trạng thái hệ thống */
export interface MetricSummary {
  kind: MetricKind;
  page: string;
  samples: number;
  /** Trung vị và mức mà 90% số lần nhanh hơn */
  readyP50: number;
  readyP90: number;
  freezeP90: number | null;
  fpsP50: number | null;
  /** Tỉ lệ lần vào phòng phải hạ mức đồ họa, 0 đến 1 */
  reducedShare: number | null;
}
