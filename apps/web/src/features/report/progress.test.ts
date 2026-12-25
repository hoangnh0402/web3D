import type { ProgressEntry } from '@lab-fourt/shared';
import { describe, expect, it } from 'vitest';
import { MAX_POINTS, progressOf } from './progress';

const entry = (i: number, empathy: number | null, listening: number | null = null, activity: 'COUNSELING' | 'PEDAGOGY' = 'COUNSELING'): ProgressEntry => ({
  sessionId: `s${i}`,
  endedAt: new Date(2026, 0, i + 1).toISOString(),
  caseTitle: `Ca ${i}`,
  activity,
  levels: [
    { skill: 'EMPATHY', level: empathy },
    { skill: 'ACTIVE_LISTENING', level: listening },
  ],
});
const trend = (p: ReturnType<typeof progressOf>, skill: string) => p.trends.find((t) => t.skill === skill)!;

describe('tiến bộ theo kỹ năng', () => {
  it('giữ chỗ cho phiên thiếu dữ liệu, tính mức gần nhất và chênh lệch', () => {
    const p = progressOf([entry(0, 1, 3), entry(1, null, 3), entry(2, 3, 3)], 'COUNSELING');
    expect(trend(p, 'EMPATHY')).toMatchObject({ levels: [1, null, 3], latest: 3, change: 2 });
    expect(trend(p, 'AUTONOMY')).toMatchObject({ levels: [null, null, null], latest: null, change: null });
    expect(p.focus).toBe('EMPATHY');
  });

  it('không gợi ý luyện khi mọi kỹ năng đã vững hoặc chưa có dữ liệu', () => {
    expect(progressOf([entry(0, 3, 4)], 'COUNSELING').focus).toBeNull();
    expect(progressOf([entry(0, null)], 'COUNSELING').focus).toBeNull();
  });

  it('bỏ qua phiên không có kỹ năng nào đủ dữ liệu', () => {
    expect(progressOf([entry(0, null), entry(1, 2)], 'COUNSELING').sessions.map((s) => s.sessionId)).toEqual(['s1']);
  });

  it('tách hai hoạt động và chỉ lấy các phiên gần nhất', () => {
    const many = Array.from({ length: MAX_POINTS + 3 }, (_, i) => entry(i, 2));
    const p = progressOf([...many, entry(99, 4, 4, 'PEDAGOGY')], 'COUNSELING');
    expect(p.sessions).toHaveLength(MAX_POINTS);
    expect(p.sessions[0]!.sessionId).toBe('s3');
  });
});
