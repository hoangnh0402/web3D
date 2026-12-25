import { describe, expect, it } from 'vitest';
import { clientMetricSchema, pagePattern } from './metrics.js';

const base = { kind: 'PAGE', readyMs: 900, mobile: false } as const;

describe('số đo tốc độ ẩn danh', () => {
  it('thay mã định danh trong đường dẫn', () => {
    expect(pagePattern('/session/0198c2f0-7a1b-7c3d-9e4f-0123456789ab')).toBe('/session/:id');
    expect(pagePattern('/student/history/0198c2f0-7a1b-7c3d-9e4f-0123456789ab/transcript')).toBe('/student/history/:id/transcript');
    expect(pagePattern('/student/room-preview')).toBe('/student/room-preview');
    expect(pagePattern('/')).toBe('/');
  });
  it('chỉ nhận mẫu đường dẫn, từ chối mã thật và trường lạ', () => {
    expect(clientMetricSchema.safeParse({ ...base, page: '/session/:id' }).success).toBe(true);
    expect(clientMetricSchema.safeParse({ ...base, page: '/' }).success).toBe(true);
    expect(clientMetricSchema.safeParse({ ...base, page: '/session/0198c2f0-7a1b' }).success).toBe(false);
    expect(clientMetricSchema.safeParse({ ...base, page: '/x?ten=An' }).success).toBe(false);
    expect(clientMetricSchema.safeParse({ ...base, page: '/', username: 'an' }).success).toBe(false);
  });
});
