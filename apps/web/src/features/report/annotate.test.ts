import type { ReportDto } from '@lab-fourt/shared';
import { describe, expect, it } from 'vitest';
import { annotate, highlight } from './annotate';

const score = (over: object) => ({ skill: 'EMPATHY', level: 3, rationale: 'Gọi đúng cảm xúc', evidence: [{ seq: 2, quote: 'rất lo lắng' }], needsReview: false, lecturerLevel: null, lecturerNote: null, ...over });
const report = (over: object) => ({ status: 'READY', rubric: null, scores: [score({})], ...over }) as unknown as ReportDto;

describe('chú thích hội thoại', () => {
  it('gắn nhận xét vào đúng lượt, mức giảng viên thay cho mức AI', () => {
    expect(annotate(report({})).get(2)).toEqual([
      { label: 'Thấu cảm và phản hồi cảm xúc', tone: 'good', level: 3, quote: 'rất lo lắng', rationale: 'Gọi đúng cảm xúc', tip: null },
    ]);
    const reviewed = annotate(report({ scores: [score({ lecturerLevel: 1, lecturerNote: 'Còn vội' })] })).get(2)![0]!;
    expect(reviewed).toMatchObject({ tone: 'improve', level: 1, rationale: 'Còn vội' });
  });

  it('bỏ dẫn chứng không có lượt, không lặp cùng tiêu chí, báo cáo chưa xong thì trống', () => {
    const twice = annotate(report({ scores: [score({ evidence: [{ seq: 2, quote: 'a' }, { seq: 2, quote: 'b' }, { seq: null, quote: 'c' }] })] }));
    expect([...twice.keys()]).toEqual([2]);
    expect(twice.get(2)).toHaveLength(1);
    expect(annotate(report({ status: 'PENDING' })).size).toBe(0);
  });

  it('dùng tiêu chí barem khi có, cảnh báo nghiêm trọng đứng trước', () => {
    const c = { name: '4. Câu hỏi mở', status: 'SCORED', level: 2, rationale: 'Hỏi đóng', improvementSuggestion: 'Hỏi "như thế nào"', evidence: [{ seq: 4, quote: 'có không' }], lecturerStatus: null, lecturerLevel: null, lecturerNote: null };
    const w = { label: 'Bỏ sót nguy cơ', reason: 'Chưa hỏi an toàn', evidence: [{ seq: 4, quote: 'có không' }] };
    const notes = annotate(report({ rubric: { criteria: [c], severeWarnings: [w] } })).get(4)!;
    expect(notes.map((n) => [n.label, n.tone, n.tip])).toEqual([['Bỏ sót nguy cơ', 'alert', null], ['Câu hỏi mở', 'improve', 'Hỏi "như thế nào"']]);
  });

  it('tô sáng đúng đoạn trích và giữ nguyên toàn văn', () => {
    const parts = highlight('Có vẻ em đang Rất lo lắng, đúng không?', ['rất lo lắng']);
    expect(parts.map((p) => p.mark)).toEqual([false, true, false]);
    expect(parts.map((p) => p.text).join('')).toBe('Có vẻ em đang Rất lo lắng, đúng không?');
    expect(highlight('Chào em', ['không có'])).toEqual([{ text: 'Chào em', mark: false }]);
  });
});
