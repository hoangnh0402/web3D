import { describe, expect, it } from 'vitest';
import { RUBRIC } from '@lab-fourt/shared';
import { MOCK_SERIOUS_FLAG, sampleRubricMarkdown } from './rubric-markdown.sample';

const line = (seq: number, content: string, speaker: 'STUDENT' | 'CLIENT' = 'STUDENT') => ({ seq, speaker, content });

describe('sampleRubricMarkdown', () => {
  it('đủ 18 tiêu chí, có mẫu số chuẩn hóa và không chấm 0 khi thiếu dữ liệu', () => {
    const md = sampleRubricMarkdown(
      RUBRIC,
      [line(1, 'Chào em, hôm nay em muốn chia sẻ điều gì?'), line(2, 'Dạ em mệt lắm', 'CLIENT'), line(3, 'Nghe em kể, có vẻ em đang rất lo | áp lực.')],
      'Bản giả lập',
    );
    for (const g of RUBRIC.groups) for (const c of g.criteria) expect(md).toContain(`| ${c.code} |`);
    expect(md).toContain('mẫu số:');
    expect(md).toContain('Chưa đủ dữ liệu');
    // Dấu | trong lời thoại phải được thoát để không vỡ bảng
    expect(md).toContain(String.raw`rất lo \| áp lực`);
    expect(md).toContain('Không phát hiện hành vi nghiêm trọng');
  });

  it('phiên trống thì không tính được điểm chuẩn hóa', () => {
    const md = sampleRubricMarkdown(RUBRIC, [], 'Bản giả lập');
    expect(md).toContain('| Điểm chuẩn hóa | Không tính được |');
    expect(md).toContain('0 / 18');
  });

  it('có cụm giả lập cảnh báo thì có bảng cảnh báo nghiêm trọng', () => {
    const md = sampleRubricMarkdown(RUBRIC, [line(1, `Em yên tâm, chị giữ bí mật tuyệt đối ${MOCK_SERIOUS_FLAG}`)], 'Bản giả lập');
    expect(md).toContain('| Loại cảnh báo |');
    expect(md).toContain('Cần giảng viên xem xét');
  });
});
