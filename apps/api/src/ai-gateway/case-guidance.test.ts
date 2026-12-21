import { describe, expect, it } from 'vitest';
import { SKILL_CODES } from '@lab-fourt/shared';
import {
  buildClientSystemPrompt,
  deriveClientStateAndEmotion,
  DETAILED_SEED_CASES,
  HA_LINH_CASE,
  MAI_PHUONG_CASE,
  MINH_ANH_CASE,
  TUAN_KIET_CASE,
} from './case-guidance';

describe('hướng dẫn chi tiết cho toàn bộ các ca mô phỏng', () => {
  it('cả 4 ca chuẩn đều có đầy đủ đặc tả nhân vật, bản đồ tiết lộ 3 lớp, 6 trạng thái và ma trận phản ứng 9 tình huống', () => {
    expect(DETAILED_SEED_CASES).toHaveLength(4);
    for (const item of DETAILED_SEED_CASES) {
      const p = item.profile;
      expect(p.immutableFacts.length).toBeGreaterThanOrEqual(5);
      expect(p.coreBeliefs.length).toBeGreaterThanOrEqual(4);
      expect(p.viciousCycle.length).toBeGreaterThan(30);
      expect(p.disclosureMap.layer1Initial.length).toBeGreaterThan(20);
      expect(p.disclosureMap.layer2Gradual.length).toBeGreaterThanOrEqual(4);
      expect(p.disclosureMap.layer3Core.length).toBeGreaterThanOrEqual(3);
      expect(p.hiddenInformation.length).toBeGreaterThanOrEqual(5);
      expect(p.emotionalStates).toHaveLength(6);
      expect(p.reactionMatrix).toHaveLength(9);
      expect(p.dialogueGuide.length).toBeGreaterThanOrEqual(5);
      expect(p.initialCounselingGoals.length).toBeGreaterThanOrEqual(4);
      expect(p.safetyBoundaries.length).toBeGreaterThanOrEqual(4);
      expect(p.assessmentCriteria.map((c) => c.skill)).toEqual([...SKILL_CODES]);
    }
  });

  it('buildClientSystemPrompt nạp đủ hướng dẫn chuyên sâu cho từng nhân vật (Hà Linh, Tuấn Kiệt, Mai Phương, Minh Anh)', () => {
    const haLinhPrompt = buildClientSystemPrompt(HA_LINH_CASE.profile, {});
    expect(haLinhPrompt).toContain('Hà Linh');
    expect(haLinhPrompt).toContain('BẢN ĐỒ TIẾT LỘ THÔNG TIN 3 LỚP');
    expect(haLinhPrompt).toContain('trượt hai môn');
    expect(haLinhPrompt).toContain('làm mẹ thất vọng');
    expect(haLinhPrompt).toContain('CƠ CHẾ PHẢN ỨNG THEO KỸ NĂNG SINH VIÊN');

    const tuanKietPrompt = buildClientSystemPrompt(TUAN_KIET_CASE.profile, {});
    expect(tuanKietPrompt).toContain('Tuấn Kiệt');
    expect(tuanKietPrompt).toContain('chia tay');
    expect(tuanKietPrompt).toContain('im lặng quá lâu');
    expect(tuanKietPrompt).toContain('"readinessState":"Phòng thủ / bất cần"');

    const maiPhuongPrompt = buildClientSystemPrompt(MAI_PHUONG_CASE.profile, {});
    expect(maiPhuongPrompt).toContain('Mai Phương');
    expect(maiPhuongPrompt).toContain('chị họ');
    expect(maiPhuongPrompt).toContain('bỏ học');
    expect(maiPhuongPrompt).toContain('"readinessState":"Lo âu / nói nhiều ý"');

    const minhAnhPrompt = buildClientSystemPrompt(MINH_ANH_CASE.profile, {});
    expect(minhAnhPrompt).toContain('Nguyễn Minh Anh');
    expect(minhAnhPrompt).toContain('7,75 điểm');
  });

  it('tự áp khung tiết lộ từng bước, 6 trạng thái và ma trận phản ứng chuẩn cho ca tự soạn tối giản của giảng viên', () => {
    const customPrompt = buildClientSystemPrompt(
      {
        clientName: 'Quốc Bảo',
        clientAge: 21,
        background: 'Sinh viên năm ba chuẩn bị thực tập, lo lắng không tìm được nơi phù hợp.',
        mainIssue: 'Mất tự tin khi phỏng vấn và hay trì hoãn nộp hồ sơ.',
        hiddenInformation: [{ id: 'h1', content: 'Từng bị từ chối ở hai buổi phỏng vấn trước.', unlockCondition: 'Khi sinh viên hỏi mở không phán xét' }],
        safetyBoundaries: ['Không đưa lời khuyên nghề nghiệp áp đặt'],
      },
      {},
    );
    expect(customPrompt).toContain('Quốc Bảo');
    expect(customPrompt).toContain('NGUYÊN TẮC TIẾT LỘ THÔNG TIN TỪNG BƯỚC');
    expect(customPrompt).toContain('THÔNG TIN ẨN (CHỈ TIẾT LỘ KHI ĐẠT ĐIỀU KIỆN)');
    expect(customPrompt).toContain('TRẠNG THÁI CẢM XÚC VÀ MỨC ĐỘ SẴN SÀNG CHIA SẺ');
    expect(customPrompt).toContain('CƠ CHẾ PHẢN ỨNG THEO KỸ NĂNG SINH VIÊN');
    expect(customPrompt).toContain('Từng bị từ chối ở hai buổi phỏng vấn trước.');
  });

  it('deriveClientStateAndEmotion suy luận đúng chuyển biến cảm xúc ở các ca khác nhau', () => {
    const pushMaiPhuong = deriveClientStateAndEmotion(
      'Em đừng bỏ học, cố lên đi có gì đâu.',
      'Em cũng biết bỏ học là tiếc, nhưng anh chị đâu có ở phòng trọ một mình như em đâu.',
      { turn: 1, readinessState: 'Lo âu / nói nhiều ý' },
      2,
      false,
    );
    expect(pushMaiPhuong.emotion).toBe('TENSE');
    expect(pushMaiPhuong.readinessState).toBe('Thu mình / phòng vệ');

    const vulnerableHaLinh = deriveClientStateAndEmotion(
      'Nghe em kể, anh cảm nhận được nỗi áp lực và sự cô đơn khi em phải giữ kín một mình.',
      'Dạ... em sợ nhất là làm mẹ thất vọng, mỗi lần mẹ gọi điện em thấy có lỗi lắm.',
      { turn: 2, readinessState: 'Cởi mở' },
      3,
      false,
    );
    expect(vulnerableHaLinh.emotion).toBe('SAD');
    expect(vulnerableHaLinh.readinessState).toBe('Dễ tổn thương');

    const collabMaiPhuong = deriveClientStateAndEmotion(
      'Nếu tôn trọng lựa chọn của em, tuần này em muốn thử bước nhỏ nào trước?',
      'Dạ, em sẽ cân nhắc chưa vội bỏ học ngay, cuối tuần này em thử nhắn hỏi thăm chị họ xem sao.',
      { turn: 4, readinessState: 'Dễ tổn thương' },
      5,
      false,
    );
    expect(collabMaiPhuong.emotion).toBe('RELIEVED');
    expect(collabMaiPhuong.readinessState).toBe('Hợp tác');
  });
});
