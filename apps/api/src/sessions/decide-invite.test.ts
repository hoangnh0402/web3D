import { describe, expect, it } from 'vitest';
import { decideInvite } from './conversation.service';

describe('decideInvite', () => {
  it('đồng ý ngay khi ca không có lượt do dự', () => {
    expect(decideInvite({}, 0)).toBe('ACCEPT');
  });
  it('do dự đúng số lần ca quy định rồi mới đồng ý', () => {
    const p = { privateTalkHesitations: 1 };
    expect(decideInvite(p, 0)).toBe('HESITATE');
    expect(decideInvite(p, 1)).toBe('ACCEPT');
  });
  it('giới hạn số lần do dự ở 3', () => {
    expect(decideInvite({ privateTalkHesitations: 99 }, 3)).toBe('ACCEPT');
  });
});
