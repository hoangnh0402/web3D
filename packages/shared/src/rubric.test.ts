import { describe, expect, it } from 'vitest';
import {
  BAREM_CRITERIA,
  BAREM_GROUPS,
  BAREM_VERSION,
  classifyBaremScore,
  computeBaremSummary,
  computeCriterionScore,
  deriveLegacySkillLevels,
  renderBaremMarkdown,
  round2,
} from './rubric.js';

describe('Barem chấm điểm 18 tiêu chí', () => {
  it('có đủ 18 tiêu chí thuộc 3 nhóm và tổng trọng số hiệu lực đúng 100,00 điểm (A=75, B=15, C=10)', () => {
    expect(BAREM_CRITERIA).toHaveLength(18);
    for (const g of BAREM_GROUPS) {
      const sum = round2(BAREM_CRITERIA.filter((c) => c.group === g.code).reduce((acc, c) => acc + c.effectiveWeight, 0));
      expect(sum).toBe(g.maxPoints);
    }
    const totalWeight = round2(BAREM_CRITERIA.reduce((acc, c) => acc + c.effectiveWeight, 0));
    expect(totalWeight).toBe(100);
  });

  it('tính đúng công thức Trọng số × (Mức − 1) / 3 và ví dụ 4 điểm mức 3 = 2,67', () => {
    expect(computeCriterionScore(4, 3, 'SCORED')).toBe(2.67);
    expect(computeCriterionScore(4, 1, 'SCORED')).toBe(0);
    expect(computeCriterionScore(4, 4, 'SCORED')).toBe(4);
    expect(computeCriterionScore(4, null, 'INSUFFICIENT_DATA')).toBeNull();
    expect(computeCriterionScore(4, 3, 'NOT_APPLICABLE')).toBeNull();
  });

  it('tính tổng điểm đúng 100/100 khi tất cả mức 4 và đúng 66,67 khi tất cả mức 3', () => {
    const all4 = computeBaremSummary(BAREM_CRITERIA.map((c) => ({ code: c.code, status: 'SCORED', level: 4 })));
    expect(all4.rawTotal).toBe(100);
    expect(all4.scale10).toBe(10);
    expect(all4.classification.code).toBe('EXCELLENT');
    expect(all4.groups.map((g) => g.rawScore)).toEqual([75, 15, 10]);

    const all3 = computeBaremSummary(BAREM_CRITERIA.map((c) => ({ code: c.code, status: 'SCORED', level: 3 })));
    expect(all3.rawTotal).toBeGreaterThanOrEqual(66.65);
    expect(all3.rawTotal).toBeLessThanOrEqual(66.69);
    expect(all3.classification.code).toBe('PASS');
  });

  it('không đổi Chưa đủ dữ liệu / Không áp dụng thành 0 và tính điểm chuẩn hóa theo mẫu số trọng số đã chấm', () => {
    const rows = BAREM_CRITERIA.map((c) =>
      c.code === 'A9_NOTE_TAKING'
        ? { code: c.code, status: 'INSUFFICIENT_DATA' as const, level: null }
        : c.code === 'A7_CONFRONTATION'
          ? { code: c.code, status: 'NOT_APPLICABLE' as const, level: null }
          : { code: c.code, status: 'SCORED' as const, level: 4 },
    );
    const summary = computeBaremSummary(rows);
    expect(summary.hasUnscoredCriteria).toBe(true);
    expect(summary.counts.scored).toBe(16);
    expect(summary.counts.insufficientData).toBe(1);
    expect(summary.counts.notApplicable).toBe(1);
    expect(summary.scoredWeight).toBe(93.48);
    expect(summary.rawTotal).toBe(93.48);
    expect(summary.normalizedTotal).toBe(100);
    expect(summary.scale10).toBe(10);
  });

  it('xếp loại đúng các ngưỡng Mục 10 và ánh xạ về đủ 6 kỹ năng cũ', () => {
    expect(classifyBaremScore(90).code).toBe('EXCELLENT');
    expect(classifyBaremScore(80).code).toBe('GOOD');
    expect(classifyBaremScore(65).code).toBe('PASS');
    expect(classifyBaremScore(50).code).toBe('NEEDS_PRACTICE');
    expect(classifyBaremScore(49.99).code).toBe('FAIL');
    expect(classifyBaremScore(null).code).toBe('UNRATED');

    const legacy = deriveLegacySkillLevels(
      BAREM_CRITERIA.map((c) => ({
        code: c.code,
        status: 'SCORED',
        level: 3,
        rationale: 'Đạt chuẩn',
        evidence: [{ seq: 2, quote: 'Em có thể kể thêm không?' }],
      })),
    );
    expect(legacy).toHaveLength(6);
    expect(legacy.every((l) => l.level === 3)).toBe(true);
  });

  it('kết xuất bảng Markdown chuẩn docs/tich-hop/barem-markdown.md đủ 18 tiêu chí và liên kết lượt', () => {
    const criteria = BAREM_CRITERIA.map((c) => ({
      code: c.code,
      group: c.group,
      name: c.name,
      specWeight: c.specWeight,
      effectiveWeight: c.effectiveWeight,
      status: c.code === 'A9_NOTE_TAKING' ? ('INSUFFICIENT_DATA' as const) : ('SCORED' as const),
      level: c.code === 'A9_NOTE_TAKING' ? null : 3,
      score: c.code === 'A9_NOTE_TAKING' ? null : computeCriterionScore(c.effectiveWeight, 3, 'SCORED'),
      rationale: 'Có minh chứng rõ ràng',
      improvementSuggestion: 'Gợi ý cải thiện',
      evidenceSufficiency: c.code === 'A9_NOTE_TAKING' ? ('INSUFFICIENT' as const) : ('SUFFICIENT' as const),
      evidence: c.code === 'A9_NOTE_TAKING' ? [] : [{ seq: 2, quote: 'Chào em' }],
      needsReview: false,
      lecturerStatus: null,
      lecturerLevel: null,
      lecturerScore: null,
      lecturerNote: null,
    }));
    const md = renderBaremMarkdown({
      rubricVersion: BAREM_VERSION,
      aiSummary: computeBaremSummary(criteria.map((c) => ({ code: c.code, status: c.status, level: c.level }))),
      lecturerSummary: null,
      criteria,
      severeWarnings: [],
      reliability: { insufficientCriteria: ['A9_NOTE_TAKING'], needsReviewCriteria: [], note: 'Ổn định', requiresLecturerReview: true },
    });
    expect(md).toContain('# Kết quả chấm theo barem');
    expect(md).toContain('BAREM-TVTL-2026.1');
    expect(md).toContain('| A1 |');
    expect(md).toContain('| C4 |');
    expect(md).toContain('Lượt 2: “Chào em”');
    expect(md).toContain('Chưa đủ dữ liệu');
    expect(md).toContain('Không phát hiện hành vi nghiêm trọng');
  });
});
