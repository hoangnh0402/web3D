import { beforeEach, describe, expect, it } from 'vitest';
import { judge, QUALITIES, recall, remember } from './quality';

const DAY = 86_400_000;

describe('mức đồ họa tự động', () => {
  beforeEach(() => localStorage.clear());

  it('giữ nguyên khi đủ khung hình, và một lần khựng lẻ không làm hạ mức', () => {
    expect(judge({ level: 0, slow: 0 }, 30)).toEqual({ level: 0, slow: 0, exhausted: false });
    const once = judge({ level: 0, slow: 0 }, 12);
    expect(once).toEqual({ level: 0, slow: 1, exhausted: false });
    expect(judge(once, 29)).toEqual({ level: 0, slow: 0, exhausted: false });
  });

  it('chậm liên tiếp thì lùi từng mức, hết mức mới đề nghị chế độ nhẹ', () => {
    let s: ReturnType<typeof judge> = { level: 0, slow: 0, exhausted: false };
    const levels: number[] = [];
    for (let i = 0; i < 2 * QUALITIES.length; i++) {
      s = judge(s, 10);
      levels.push(s.level);
      expect(s.exhausted).toBe(i === 2 * QUALITIES.length - 1);
    }
    expect(levels).toEqual([0, 1, 1, 2, 2, 2]);
  });

  it('nhớ mức cho lần sau, vài ngày sau thử lại cao hơn một bậc, dữ liệu hỏng thì về mức cao nhất', () => {
    expect(recall()).toBe(0);
    remember(2, 0);
    expect(recall(DAY)).toBe(2);
    expect(recall(4 * DAY)).toBe(1);
    localStorage.setItem('lf.room.quality', '{"level":99,"at":0}');
    expect(recall(0)).toBe(0);
    localStorage.setItem('lf.room.quality', 'hỏng');
    expect(recall(0)).toBe(0);
  });
});
