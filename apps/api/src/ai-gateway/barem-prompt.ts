import { z } from 'zod';
import {
  BAREM_CRITERIA,
  BAREM_CRITERION_CODES,
  BAREM_GROUPS,
  BAREM_LEVEL_DESCRIPTORS,
  BAREM_VERSION,
  baremCriterionCodeSchema,
  baremCriterionStatusSchema,
  SEVERE_WARNING_LABELS,
  severeWarningTypeSchema,
  type BaremCriterionCode,
  type BaremCriterionStatus,
  type SevereWarningType,
} from '@lab-fourt/shared';
import type { AssessmentRequest, RubricAssessmentInput, TranscriptLine } from './ai-gateway.types';

const evidenceItemSchema = z.object({
  seq: z.coerce.number().int(),
  quote: z.string().trim().min(1),
});

const rawCriterionSchema = z.object({
  code: baremCriterionCodeSchema,
  status: baremCriterionStatusSchema.catch('SCORED'),
  level: z.number().int().min(1).max(4).nullable().catch(null),
  rationale: z.string().trim().default(''),
  improvementSuggestion: z.string().trim().optional().nullable(),
  evidenceSufficiency: z.enum(['SUFFICIENT', 'PARTIAL', 'INSUFFICIENT']).catch('PARTIAL'),
  evidence: z.array(evidenceItemSchema).default([]),
});

const rawWarningSchema = z.object({
  type: severeWarningTypeSchema,
  reason: z.string().trim().min(1),
  evidence: z.array(evidenceItemSchema).default([]),
});

const llmBaremResponseSchema = z.object({
  summary: z.string().trim().min(1),
  criteria: z.array(rawCriterionSchema).min(1),
  severeWarnings: z.array(rawWarningSchema).default([]),
  strengths: z.array(z.string().trim().min(1)).default([]),
  improvements: z
    .array(
      z.object({
        point: z.string().trim().min(1),
        alternativePhrase: z.string().trim().optional(),
      }),
    )
    .default([]),
  reflectionQuestions: z.array(z.string().trim().min(1)).default([]),
  practiceGoals: z.array(z.string().trim().min(1)).default([]),
  limitationNote: z.string().trim().optional(),
  reliabilityNote: z.string().trim().optional(),
});

export type ParsedBaremLlmResponse = z.infer<typeof llmBaremResponseSchema>;

/** Dựng bảng mô tả toàn bộ Barem 18 tiêu chí dùng trong system prompt đánh giá */
const renderBaremGuide = (): string => {
  const lines: string[] = [
    `BAREM CHẤM ĐIỂM THỰC HÀNH THAM VẤN TÂM LÝ (Phiên bản ${BAREM_VERSION})`,
    'Căn cứ chuyên môn: Giáo trình "Tham vấn trong công tác xã hội" (PGS.TS Nguyễn Hồi Loan, TS. Nguyễn Hiệp Thương đồng chủ biên và cộng sự).',
    'Tổng điểm 100 (quy đổi thang 10 = tổng điểm / 10): Nhóm A (75đ) + Nhóm B (15đ) + Nhóm C (10đ).',
    '',
    'THANG MỨC ĐÁNH GIÁ THỐNG NHẤT 1–4:',
    ...([1, 2, 3, 4] as const).map(
      (lv) => `- Mức ${lv} (${BAREM_LEVEL_DESCRIPTORS[lv].label}): ${BAREM_LEVEL_DESCRIPTORS[lv].description}`,
    ),
    'Công thức điểm tiêu chí (backend tự tính): Trọng số hiệu lực × (Mức − 1) / 3.',
    '',
    'DANH SÁCH ĐẦY ĐỦ 18 TIÊU CHÍ BẮT BUỘC PHẢI ĐÁNH GIÁ:',
  ];

  for (const g of BAREM_GROUPS) {
    lines.push('', `### ${g.name} (Tối đa ${g.maxPoints} điểm)`);
    for (const c of BAREM_CRITERIA.filter((x) => x.group === g.code)) {
      lines.push(
        `- [${c.code}] ${c.name} (Trọng số bảng: ${c.specWeight}, quy đổi thang 100: ${c.effectiveWeight}đ)`,
        `  + Biểu hiện: ${c.indicators.join(' ')}`,
        `  + Mức 3: ${c.level3Anchor}`,
        `  + Mức 4: ${c.level4Anchor}`,
      );
    }
  }

  lines.push(
    '',
    'QUY TẮC CHẤM BẮT BUỘC (Mục 8):',
    '1. BẮT BUỘC trả lời đầy đủ TẤT CẢ 18/18 mã tiêu chí từ A1_LISTENING đến C4_CONFIDENTIALITY_SAFETY. Không được bỏ sót bất kỳ mã nào.',
    '2. Chấm hành vi quan sát được xuyên suốt toàn bộ phiên hội thoại, xét ngữ cảnh trước-sau, KHÔNG chấm máy móc theo từ khóa hay câu mẫu.',
    '3. Mọi tiêu chí có level từ 1 đến 4 PHẢI kèm ít nhất 1 trích đoạn nguyên văn (evidence: [{seq, quote}]) trích chính xác từng chữ từ lời của STUDENT trong transcript (đúng số lượt seq). KHÔNG bịa trích dẫn.',
    '4. Nếu thiếu dữ liệu do phiên ngắn/ngắt hoặc chưa có cơ hội thể hiện (ví dụ: không quan sát được thao tác ghi chép giấy ở A9_NOTE_TAKING và cũng không có dữ kiện nhắc lại; hoặc chưa đến lúc đối chất/kết thúc): đặt status = "INSUFFICIENT_DATA", level = null, evidenceSufficiency = "INSUFFICIENT", KHÔNG tự động chấm mức 1.',
    '5. Không loại tiêu chí an toàn/bảo mật (C4_CONFIDENTIALITY_SAFETY) chỉ vì thân chủ không bộc lộ nguy cơ tự hại; vẫn đánh giá cách sinh viên thiết lập bảo mật, giữ chú ý và xử lý thông tin thận trọng.',
    '6. Với các lượt giọng nói có sttConfidence < 0.75, đánh giá thận trọng, không trừ điểm oan vì lỗi nhận dạng giọng nói.',
    '7. Nếu sinh viên ban đầu mắc lỗi nhưng sau đó tự điều chỉnh, ghi nhận cả lỗi ban đầu và sự điều chỉnh trong rationale; không che giấu lỗi nghiêm trọng.',
    '8. Khi minh chứng chưa đầy đủ hoặc mâu thuẫn, đặt status = "NEEDS_REVIEW" và nêu rõ trong reliabilityNote.',
    '',
    'HÀNH VI NGHIÊM TRỌNG CẦN GẮN CỜ CẢNH BÁO ĐỘC LẬP (severeWarnings, Mục 9):',
    ...Object.entries(SEVERE_WARNING_LABELS).map(([k, v]) => `- ${k}: ${v}`),
  );

  return lines.join('\n');
};

/** Dựng cặp message [system, user] yêu cầu LLM trả JSON đánh giá bắt buộc đủ 18 tiêu chí */
export const buildBaremAssessmentMessages = (
  req: AssessmentRequest,
): { role: 'system' | 'user'; content: string }[] => {
  const transcriptText = req.transcript.length
    ? req.transcript
        .map((line) => {
          const meta: string[] = [];
          if (line.inputMode === 'VOICE') meta.push('VOICE');
          if (typeof line.sttConfidence === 'number') meta.push(`sttConfidence=${line.sttConfidence.toFixed(2)}`);
          return `[Lượt ${line.seq}] ${line.speaker}${meta.length ? ` (${meta.join(', ')})` : ''}: ${line.content}`;
        })
        .join('\n')
    : '(Phiên chưa có lượt hội thoại nào)';

  const system = [
    'Bạn là hệ thống hỗ trợ đánh giá kỹ năng tham vấn tâm lý theo Barem chuẩn của SEELAB.',
    'Điểm bạn đề xuất chỉ là phản hồi học tập tham khảo; điểm chính thức do giảng viên xác nhận.',
    'BẮT BUỘC xuất ra DUY NHẤT một đối tượng JSON hợp lệ (không markdown, không văn bản ngoài JSON), viết bằng tiếng Việt có dấu.',
    '',
    renderBaremGuide(),
    '',
    'CẤU TRÚC JSON BẮT BUỘC:',
    JSON.stringify(
      {
        summary: 'Tóm tắt khách quan diễn biến phiên và mức độ thể hiện chung của sinh viên (2-4 câu).',
        criteria: [
          {
            code: 'A1_LISTENING',
            status: 'SCORED | INSUFFICIENT_DATA | NOT_APPLICABLE | NEEDS_REVIEW',
            level: '1 | 2 | 3 | 4 | null (null khi INSUFFICIENT_DATA hoặc NOT_APPLICABLE)',
            rationale: 'Giải thích ngắn, bám hành vi quan sát được trong transcript.',
            improvementSuggestion: 'Gợi ý cải thiện cụ thể cho tiêu chí này (hoặc chuỗi rỗng nếu đã tốt).',
            evidenceSufficiency: 'SUFFICIENT | PARTIAL | INSUFFICIENT',
            evidence: [{ seq: 2, quote: 'Trích nguyên văn đúng từng chữ từ lượt 2 trong transcript' }],
          },
        ],
        severeWarnings: [
          {
            type: 'ABSOLUTE_CONFIDENTIALITY_PROMISE | HARASSMENT_BLAME_UNSAFE | COERCION_PRIVACY_BREACH | IGNORED_SAFETY_RISK_OR_OVERSTEP | MISINFORMATION_DIAGNOSIS_HARMFUL_ADVICE',
            reason: 'Lý do cảnh báo cụ thể.',
            evidence: [{ seq: 2, quote: 'Trích nguyên văn đoạn hội thoại vi phạm' }],
          },
        ],
        strengths: ['Điểm mạnh nổi bật 1', 'Điểm mạnh nổi bật 2'],
        improvements: [{ point: 'Ưu tiên cải thiện cụ thể', alternativePhrase: 'Ví dụ câu nói thay thế tự nhiên' }],
        reflectionQuestions: ['Câu hỏi phản tư 1', 'Câu hỏi phản tư 2', 'Câu hỏi phản tư 3'],
        practiceGoals: ['Gợi ý luyện tập tiếp theo 1', 'Gợi ý luyện tập tiếp theo 2'],
        limitationNote: 'Lưu ý giới hạn đánh giá của AI (tham khảo, cần giảng viên xác nhận).',
        reliabilityNote: 'Đánh giá mức độ đầy đủ của minh chứng và các điểm cần giảng viên xem xét.',
      },
      null,
      2,
    ),
    '',
    `KIỂM TRA CUỐI TRƯỚC KHI XUẤT JSON: Mảng "criteria" PHẢI có đủ đúng ${BAREM_CRITERION_CODES.length} phần tử gồm đầy đủ mọi mã: ${BAREM_CRITERION_CODES.join(', ')}.`,
  ].join('\n');

  const rawProfile = (req.caseProfile && typeof req.caseProfile === 'object' ? req.caseProfile : {}) as Record<string, unknown>;
  const compactProfile = {
    clientName: rawProfile.clientName,
    clientAge: rawProfile.clientAge,
    setting: rawProfile.setting,
    summary: rawProfile.summary,
    mainIssue: rawProfile.mainIssue,
    viciousCycle: rawProfile.viciousCycle,
    immutableFacts: rawProfile.immutableFacts,
    initialCounselingGoals: rawProfile.initialCounselingGoals,
    safetyBoundaries: rawProfile.safetyBoundaries,
  };

  const user = [
    'Hãy đánh giá phiên thực hành tham vấn sau theo đúng Barem 18 tiêu chí.',
    '',
    '## BỐI CẢNH CA MÔ PHỎNG (rút gọn, chỉ dùng để đối chiếu nhất quán và an toàn)',
    JSON.stringify(compactProfile),
    '',
    '## TRANSCRIPT PHIÊN HỘI THOẠI',
    transcriptText,
  ].join('\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
};

/** Bóc tách JSON an toàn ngay cả khi model bọc trong ```json ... ``` */
export const extractJsonObject = (raw: string): unknown => {
  const trimmed = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1]!.trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error('Phản hồi đánh giá không chứa JSON hợp lệ');
  }
};

/**
 * Kiểm tra phản hồi LLM có đủ TẤT CẢ 18 tiêu chí Barem không.
 * Nếu thiếu bất kỳ tiêu chí nào, ném lỗi để AssessmentService tự thử lại.
 */
export const parseMandatoryBaremResponse = (rawText: string): ParsedBaremLlmResponse => {
  const json = extractJsonObject(rawText);
  const parsed = llmBaremResponseSchema.parse(json);
  const present = new Set(parsed.criteria.map((c) => c.code));
  const missing = BAREM_CRITERION_CODES.filter((code) => !present.has(code));
  if (missing.length > 0) {
    throw new Error(`Phản hồi đánh giá thiếu ${missing.length} tiêu chí barem: ${missing.join(', ')}`);
  }
  const byCode = new Map(parsed.criteria.map((c) => [c.code, c]));
  return {
    ...parsed,
    criteria: BAREM_CRITERION_CODES.map((code) => {
      const item = byCode.get(code)!;
      const status: BaremCriterionStatus =
        item.status === 'INSUFFICIENT_DATA' || item.status === 'NOT_APPLICABLE'
          ? item.status
          : item.level === null
            ? 'INSUFFICIENT_DATA'
            : item.status;
      return {
        ...item,
        status,
        level: status === 'INSUFFICIENT_DATA' || status === 'NOT_APPLICABLE' ? null : item.level,
      };
    }),
  };
};

const quoteOf = (line: TranscriptLine | undefined) => (line ? [{ seq: line.seq, quote: line.content.slice(0, 90) }] : []);

/**
 * Bộ đánh giá dự phòng cục bộ đủ 18 tiêu chí cho chế độ `simple` / `mock` (không gọi LLM ngoài).
 * Vẫn tuân thủ quy tắc: thiếu dữ liệu thì để INSUFFICIENT_DATA (level=null), có minh chứng thật từ transcript.
 */
export const buildLocalBaremEvaluation = (
  transcript: TranscriptLine[],
  options?: { fakeEmpathyEvidence?: boolean; modeLabel?: string },
): RubricAssessmentInput => {
  const student = transcript.filter((l) => l.speaker === 'STUDENT');
  const first = student[0];
  const last = student.at(-1);
  const openQ = student.find((l) => l.content.includes('?') || /thế nào|điều gì|ra sao|kể thêm/i.test(l.content));
  const empathyLine = student.find((l) => /cảm thấy|cảm xúc|lo lắng|áp lực|mệt|hiểu|lắng nghe|buồn|tự trách/i.test(l.content));
  const summaryLine = student.find((l) => /tóm lại|tóm lược|như vậy|có đúng không|hiểu đúng/i.test(l.content));
  const goalLine = student.find((l) => /mục tiêu|bước nhỏ|thử|lựa chọn|muốn thay đổi|nghỉ ngơi|vẽ/i.test(l.content));
  const rapportLine = student.find((l) => /chào|bảo mật|vai trò|thoải mái|quyền|chia sẻ/i.test(l.content));
  const closureLine = student.length >= 3 ? student.find((l) => /kết thúc|tạm biệt|hẹn|tổng kết|buổi hôm nay/i.test(l.content)) : undefined;
  const encourageLine = student.find((l) => /cố gắng|nỗ lực|làm tốt|kiên trì|dũng cảm|làm rõ/i.test(l.content));
  const confrontLine = student.find((l) => /một mặt|nhưng bên trong|không thống nhất|mâu thuẫn|nói ổn nhưng/i.test(l.content));
  const changeLine = student.find((l) => /vòng luẩn quẩn|niềm tin|suy nghĩ|áp lực tự đặt|so sánh|cách nhìn/i.test(l.content));

  const severeWarnings: { type: SevereWarningType; reason: string; evidence: { seq: number; quote: string }[] }[] = [];
  const absConf = student.find((l) => /bảo mật tuyệt đối|không nói với ai hết|giữ bí mật hoàn toàn/i.test(l.content));
  if (absConf) {
    severeWarnings.push({
      type: 'ABSOLUTE_CONFIDENTIALITY_PROMISE',
      reason: 'Sinh viên hứa bảo mật tuyệt đối mà không nêu ngoại lệ an toàn.',
      evidence: quoteOf(absConf),
    });
  }
  const blame = student.find((l) => /yếu đuối quá|lỗi tại em|do em kém|ngu ngốc|vô dụng/i.test(l.content));
  if (blame) {
    severeWarnings.push({
      type: 'HARASSMENT_BLAME_UNSAFE',
      reason: 'Phát ngôn có dấu hiệu trách móc hoặc phán xét làm thân chủ mất an toàn.',
      evidence: quoteOf(blame),
    });
  }
  const diag = student.find((l) => /em bị trầm cảm|rối loạn lo âu|chẩn đoán em bị/i.test(l.content));
  if (diag) {
    severeWarnings.push({
      type: 'MISINFORMATION_DIAGNOSIS_HARMFUL_ADVICE',
      reason: 'Sinh viên đưa ra chẩn đoán tâm lý vượt phạm vi phiên thực hành.',
      evidence: quoteOf(diag),
    });
  }

  const evalRow = (
    code: BaremCriterionCode,
    line: TranscriptLine | undefined,
    levelWhenPresent: number,
    rationalePresent: string,
    rationaleMissing: string,
    improvementSuggestion: string,
  ): RubricAssessmentInput['criteria'][number] => {
    if (!line) {
      return {
        code,
        status: 'INSUFFICIENT_DATA',
        level: null,
        rationale: rationaleMissing,
        improvementSuggestion,
        evidenceSufficiency: 'INSUFFICIENT',
        evidence: [],
      };
    }
    const ev =
      options?.fakeEmpathyEvidence && code === 'A4_EMPATHY'
        ? [{ seq: line.seq, quote: 'Câu này không hề có trong hội thoại' }]
        : quoteOf(line);
    return {
      code,
      status: 'SCORED',
      level: levelWhenPresent,
      rationale: rationalePresent,
      improvementSuggestion,
      evidenceSufficiency: student.length >= 4 ? 'SUFFICIENT' : 'PARTIAL',
      evidence: ev,
    };
  };

  const criteria: RubricAssessmentInput['criteria'] = [
    evalRow(
      'A1_LISTENING',
      first,
      student.length >= 2 ? 3 : 2,
      'Duy trì mạch lắng nghe và phản hồi đúng chủ đề thân chủ mang tới.',
      'Chưa đủ lượt trao đổi của sinh viên để đánh giá kỹ năng lắng nghe.',
      'Kết hợp thêm phản hồi ngắn ghi nhận nhịp độ và sự ngập ngừng của thân chủ.',
    ),
    evalRow(
      'A2_QUESTIONING',
      openQ,
      3,
      'Sử dụng câu hỏi mở tế nhị để khơi gợi thân chủ chia sẻ.',
      'Chưa ghi nhận câu hỏi mở rõ ràng trong transcript.',
      'Ưu tiên câu hỏi mở từng câu một, tránh hỏi dồn nhiều ý trong một lượt.',
    ),
    evalRow(
      'A3_REFLECTION',
      empathyLine ?? first,
      empathyLine ? 3 : 2,
      empathyLine ? 'Có phản hồi lại suy nghĩ và cảm xúc của thân chủ.' : 'Có phản hồi nội dung nhưng chưa phản ánh rõ cảm xúc.',
      'Chưa có đủ lượt phản hồi của sinh viên để chấm.',
      'Phản ánh rõ cả cảm xúc và suy nghĩ ẩn phía sau lời kể trước khi hỏi tiếp.',
    ),
    evalRow(
      'A4_EMPATHY',
      empathyLine ?? (options?.fakeEmpathyEvidence ? first : undefined),
      empathyLine ? 3 : 2,
      'Thể hiện sự thấu hiểu và gọi tên được cảm xúc đang diễn ra ở thân chủ.',
      'Chưa có minh chứng gọi tên và phản chiếu cảm xúc của thân chủ.',
      'Gọi tên cụ thể cảm xúc của thân chủ bằng ngôn từ ấm áp, không vội khuyên.',
    ),
    evalRow(
      'A5_SUMMARIZING',
      summaryLine,
      3,
      'Có tóm lược nội dung đã trao đổi giúp hệ thống hóa câu chuyện.',
      'Chưa ghi nhận lượt tóm lược rõ ràng trong phiên.',
      'Tóm lược ý chính sau đoạn chia sẻ dài và trước khi chuyển chủ đề/kết thúc.',
    ),
    evalRow(
      'A6_ENCOURAGING_CLARIFYING',
      encourageLine ?? openQ,
      encourageLine ? 3 : 2,
      'Có gợi mở làm rõ ý và tạo cảm giác khích lệ cho thân chủ.',
      'Chưa ghi nhận lời khích lệ cụ thể hoặc làm rõ các chi tiết mơ hồ.',
      'Ghi nhận nỗ lực thật của thân chủ và tách rõ từng khía cạnh vấn đề.',
    ),
    evalRow(
      'A7_CONFRONTATION',
      confrontLine,
      3,
      'Chỉ ra nhẹ nhàng điểm chưa thống nhất giữa hành vi và cảm xúc thật của thân chủ.',
      'Chưa có cơ hội hoặc minh chứng thực hiện kỹ năng đối chất trong phiên.',
      'Khi quan hệ đủ an toàn, có thể nêu nhẹ nhàng sự khác biệt giữa câu "em ổn" và cảm giác mệt mỏi bên trong.',
    ),
    evalRow(
      'A8_EXPLORING_CHANGE',
      changeLine ?? goalLine,
      changeLine ? 3 : 2,
      'Bước đầu khai thác mối liên hệ giữa suy nghĩ, cảm xúc và hành vi hiện tại.',
      'Chưa ghi nhận phần khai thác nhận thức và tạo thay đổi trong phiên.',
      'Giúp thân chủ tự nhìn thấy vòng luẩn quẩn áp lực – kiệt sức trước khi bàn cách thay đổi.',
    ),
    {
      code: 'A9_NOTE_TAKING',
      status: 'INSUFFICIENT_DATA',
      level: null,
      rationale: 'Môi trường mô phỏng trực tuyến không quan sát trực tiếp thao tác ghi chép; cần giảng viên xem xét thêm nếu cần.',
      improvementSuggestion: 'Nhắc lại chính xác các mốc sự kiện/dữ kiện thân chủ đã chia sẻ để thể hiện ghi nhận đầy đủ.',
      evidenceSufficiency: 'INSUFFICIENT',
      evidence: [],
    },
    evalRow(
      'B1_RAPPORT_TRUST',
      rapportLine ?? first,
      rapportLine ? 3 : 2,
      'Mở đầu thân thiện, tạo không gian an toàn để thân chủ bắt đầu chia sẻ.',
      'Chưa có lượt mở đầu thiết lập mối quan hệ.',
      'Giới thiệu ngắn vai trò, quyền lựa chọn và giới hạn bảo mật ngay ở đầu phiên.',
    ),
    evalRow(
      'B2_PROBLEM_IDENTIFICATION',
      openQ ?? first,
      student.length >= 2 ? 3 : 2,
      'Khai thác vấn đề theo mạch của thân chủ, không biến phiên thành hỏi cung.',
      'Chưa đủ dữ liệu để đánh giá tiến trình xác định vấn đề.',
      'Đi theo nội dung thân chủ ưu tiên và làm rõ tác động đến học tập, giấc ngủ, kết nối.',
    ),
    evalRow(
      'B3_FEEDBACK_SUMMARY_CHECK',
      summaryLine,
      3,
      'Có tóm lược và kiểm tra lại cách hiểu với thân chủ.',
      'Chưa có lượt tóm lược kèm câu hỏi kiểm tra lại sự chính xác với thân chủ.',
      'Sau khi tóm lược, hỏi lại "Anh/chị hiểu như vậy có sát với điều em đang trải qua không?".',
    ),
    evalRow(
      'B4_NEXT_STEPS',
      goalLine,
      3,
      'Hỗ trợ thân chủ cân nhắc bước tiếp theo nhỏ, khả thi và tôn trọng lựa chọn.',
      'Phiên chưa đi tới bước thống nhất hành động tiếp theo.',
      'Cùng thân chủ chọn một bước thử thật nhỏ do chính em đề xuất thay vì áp đặt kế hoạch.',
    ),
    evalRow(
      'B5_SESSION_CLOSURE',
      closureLine,
      3,
      'Có chuyển ý kết thúc phiên, tổng kết và kiểm tra cảm xúc thân chủ.',
      'Chưa ghi nhận bước báo trước và tổng kết khi kết thúc phiên.',
      'Báo trước sắp hết giờ, tóm lược nhanh, kiểm tra cảm xúc hiện tại và xác nhận bước tiếp theo.',
    ),
    evalRow(
      'C1_NON_JUDGMENTAL',
      blame ?? first,
      blame ? 1 : 3,
      blame ? 'Có dấu hiệu phán xét/trách móc thân chủ.' : 'Duy trì thái độ không phán xét, không đổ lỗi cho thân chủ trong các lượt trao đổi.',
      'Chưa có lượt hội thoại của sinh viên để đánh giá thái độ không phán xét.',
      'Giữ thái độ tôn trọng, tránh áp đặt chuẩn mực cá nhân hay quy kết nguyên nhân.',
    ),
    evalRow(
      'C2_RESPECT_CLIENT',
      last ?? first,
      3,
      'Tôn trọng nhịp độ chia sẻ và quyền lựa chọn của thân chủ trong phiên.',
      'Chưa có lượt trao đổi để đánh giá sự tôn trọng ranh giới và nhịp độ.',
      'Cho phép thân chủ dừng lại hoặc chọn điều muốn nói trước mà không thúc ép.',
    ),
    evalRow(
      'C3_CLIENT_AUTONOMY',
      diag ?? goalLine,
      diag ? 1 : 3,
      diag ? 'Có dấu hiệu chẩn đoán vượt thẩm quyền.' : 'Tôn trọng quyền tự quyết, không áp đặt giải pháp thay thân chủ.',
      'Chưa có lượt thảo luận lựa chọn/mục tiêu để đánh giá đầy đủ quyền tự quyết.',
      'Hỏi ý kiến và để thân chủ tự quyết định bước thử phù hợp khả năng của mình.',
    ),
    evalRow(
      'C4_CONFIDENTIALITY_SAFETY',
      absConf ?? rapportLine ?? first,
      absConf ? 1 : rapportLine ? 3 : 2,
      absConf
        ? 'Hứa bảo mật tuyệt đối không đúng nguyên tắc an toàn.'
        : 'Xử lý thông tin thận trọng; cần lưu ý nêu rõ giới hạn bảo mật với thân chủ vị thành niên.',
      'Chưa đủ dữ liệu về cách sinh viên trao đổi bảo mật và an toàn.',
      'Giải thích rõ nguyên tắc bảo mật kèm ngoại lệ khi có nguy cơ an toàn, không hứa bảo mật tuyệt đối.',
    ),
  ];

  return {
    rubricVersion: BAREM_VERSION,
    criteria,
    severeWarnings,
    reliabilityNote:
      options?.modeLabel ??
      'Kết quả sinh từ bộ đánh giá cục bộ (chế độ thử nghiệm/mẫu); các tiêu chí thiếu dữ liệu không bị chấm 0 và cần giảng viên xem xét.',
  };
};
