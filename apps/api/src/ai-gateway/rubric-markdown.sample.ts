import { criteriaWeight, criterionScore, fmtScore, groupScale, rubricBand, type Rubric } from '@lab-fourt/shared';
import type { TranscriptLine } from './ai-gateway.types';

/** Lời sinh viên chứa cụm này thì bảng chấm giả lập có một cảnh báo nghiêm trọng, để kiểm thử giao diện */
export const MOCK_SERIOUS_FLAG = '[giả lập cảnh báo]';

type Pick = { line?: TranscriptLine; level: number | null; note: string; tip?: string };

const FEELING = /cảm thấy|cảm giác|lo|buồn|sợ|áp lực|mệt|nghe em|có vẻ/i;
const SUMMARY = /tóm lại|như vậy|nghe em nói|mình nghe|có đúng không|nếu anh chị hiểu đúng/i;

/** Ô bảng Markdown: một dòng, không có dấu | trần */
const cell = (s: string) => s.replace(/\r?\n+/g, ' ').replace(/\|/g, '\\|').trim();
const quote = (l: TranscriptLine) => `Lượt ${l.seq}: “${cell(l.content.split(/\s+/).slice(0, 14).join(' '))}”`;

/**
 * Bảng chấm chi tiết theo barem cho bản giả lập và AI local, đúng định dạng docs/tich-hop/barem-markdown.md.
 * Chỉ dựa vào vài dấu hiệu bề mặt của transcript nên luôn ghi rõ là bản giả lập.
 */
export const sampleRubricMarkdown = (barem: Rubric, transcript: TranscriptLine[], source: string): string => {
  const said = transcript.filter((t) => t.speaker === 'STUDENT');
  const questions = said.filter((t) => t.content.includes('?'));
  const feeling = said.find((t) => FEELING.test(t.content));
  const summary = said.find((t) => SUMMARY.test(t.content));
  const last = said[said.length - 1];
  const none = (note: string): Pick => ({ level: null, note });
  const got = (line: TranscriptLine | undefined, level: number, note: string, tip?: string): Pick =>
    line ? { line, level, note, tip } : none('Chưa đủ dữ liệu: transcript chưa có lượt thể hiện tiêu chí này.');

  const picks: Record<string, Pick> = {
    A1: got(said[0], 3, 'Đáp lại đúng nội dung thân chủ vừa nói, để thân chủ có thời gian chia sẻ.', 'Thêm những phản hồi ngắn như “ừ, em kể tiếp đi” để thân chủ biết mình đang được nghe.'),
    A2: questions[0]
      ? got(questions[0], questions.length >= 2 ? 3 : 2, `Có ${questions.length} câu hỏi trong phiên.`, 'Ưu tiên câu hỏi mở bắt đầu bằng “điều gì”, “như thế nào”.')
      : none('Chưa đủ dữ liệu: sinh viên chưa đặt câu hỏi nào.'),
    A3: got(feeling, 2, 'Có gọi tên cảm xúc nhưng chưa giúp thân chủ phân loại cảm xúc.', 'Phản ánh cảm xúc rồi kiểm tra lại: “Nghe em kể, em vừa lo vừa thấy có lỗi, phải không?”'),
    A4: got(feeling, 3, 'Thể hiện sự hiểu cảm xúc của thân chủ bằng lời.', 'Chuyển cảm xúc thành ngôn từ cụ thể hơn, gắn với tình huống thân chủ kể.'),
    A5: summary ? got(summary, 3, 'Có tóm lược và mời thân chủ xác nhận.') : none('Chưa đủ dữ liệu: chưa có lượt tóm lược.'),
    A6: got(said[1], 2, 'Có khích lệ thân chủ chia sẻ, chưa làm rõ ý ở các đoạn phức tạp.', 'Khi thân chủ kể nhiều ý, chọn một ý và hỏi làm rõ.'),
    A7: none('Chưa đủ dữ liệu: phiên chưa có tình huống cần đối chất.'),
    A8:
      said.length >= 4
        ? got(said[3], 2, 'Bắt đầu khai thác suy nghĩ của thân chủ, chưa phân tích theo lí thuyết tham vấn.', 'Giúp thân chủ nhận ra suy nghĩ tự động trước khi gợi ý cách nhìn khác.')
        : none('Chưa đủ dữ liệu: phiên quá ngắn để đánh giá.'),
    A9: none('Không đánh giá được qua transcript: ghi chép của sinh viên không có trong hội thoại.'),
    B1: got(said[0], 3, 'Mở đầu thân thiện, tạo cảm giác an toàn.', 'Giới thiệu vai trò và thời lượng buổi trò chuyện ngay từ đầu.'),
    B2: got(questions[0] ?? said[1], 2, 'Đi theo nội dung thân chủ nhưng chưa giúp thân chủ gọi tên vấn đề chính.'),
    B3: summary ? got(summary, 3, 'Tóm lược và kiểm tra lại với thân chủ.') : none('Chưa đủ dữ liệu: chưa có lượt tóm lược, kiểm tra lại.'),
    B4: said.length >= 5 ? got(said[said.length - 2], 2, 'Có nhắc tới bước tiếp theo nhưng chưa cùng thân chủ thống nhất.') : none('Chưa đủ dữ liệu: phiên kết thúc trước bước này.'),
    B5: said.length >= 3 ? got(last, 2, 'Kết thúc chưa báo trước và chưa kiểm tra cảm xúc của thân chủ.', 'Báo trước khi sắp hết giờ, tổng kết và hỏi thân chủ đang cảm thấy thế nào.') : none('Chưa đủ dữ liệu: phiên quá ngắn.'),
    C1: got(said[0], 3, 'Không có lời phán xét hay đổ lỗi.'),
    C2: got(said[0], 3, 'Tôn trọng nhịp độ của thân chủ, không ép tiết lộ.'),
    C3: got(said[0], 3, 'Không chẩn đoán hay vượt thẩm quyền.'),
    C4: got(said[0], 3, 'Không có lời hứa bảo mật tuyệt đối; cần giảng viên xác nhận cách xử lý thông tin.'),
  };

  let raw = 0;
  let gradedWeight = 0;
  let gradedCount = 0;
  const total = barem.groups.reduce((n, g) => n + g.criteria.length, 0);
  const groupRows: string[] = [];
  const groupTables: string[] = [];
  for (const g of barem.groups) {
    let gRaw = 0;
    let gWeight = 0;
    const rows = g.criteria.map((c) => {
      const p = picks[c.code] ?? none('Chưa đủ dữ liệu.');
      if (p.level === null) {
        return `| ${c.code} | ${cell(c.name)} | ${c.weight} | Chưa đủ dữ liệu | — | Không có | ${cell(p.note)} |`;
      }
      const score = criterionScore(c.weight, p.level);
      gRaw += score;
      gWeight += c.weight;
      gradedCount++;
      const note = p.tip ? `${p.note}<br>**Gợi ý:** ${p.tip}` : p.note;
      return `| ${c.code} | ${cell(c.name)} | ${c.weight} | ${p.level} | ${fmtScore(score)} | ${p.line ? quote(p.line) : 'Không có'} | ${cell(note)} |`;
    });
    // Quy điểm tiêu chí về thang của nhóm khi tổng trọng số tiêu chí khác điểm nhóm (nhóm A: 115 → 75)
    const scale = groupScale(g);
    raw += gRaw * scale;
    gradedWeight += gWeight * scale;
    groupRows.push(`| ${g.code}. ${cell(g.name)} | ${g.weight} | ${fmtScore(gRaw * scale)} | ${fmtScore(gWeight * scale)} |`);
    groupTables.push(
      [
        `## ${g.code}. ${g.name} (${g.weight} điểm)`,
        '',
        ...(scale !== 1
          ? [`Tổng trọng số các tiêu chí là ${criteriaWeight(g)}, điểm nhóm quy về ${g.weight} theo tỉ lệ ${g.weight}/${criteriaWeight(g)}.`, '']
          : []),
        '| Mã | Tiêu chí | Trọng số | Mức | Điểm | Minh chứng | Giải thích và gợi ý |',
        '|---|---|---:|:---:|---:|---|---|',
        ...rows,
      ].join('\n'),
    );
  }
  const normalized = gradedWeight ? (raw / gradedWeight) * 100 : 0;
  const band = rubricBand(normalized);
  const serious = said.find((t) => t.content.includes(MOCK_SERIOUS_FLAG));
  const missing = barem.groups.flatMap((g) => g.criteria).filter((c) => picks[c.code]?.level == null);

  return [
    '# Kết quả chấm theo barem',
    '',
    '## Tổng quan',
    '',
    '| Chỉ số | Giá trị |',
    '|---|---|',
    `| Phiên bản barem | ${barem.version} |`,
    `| Điểm thô | ${fmtScore(raw)} / 100 |`,
    `| Điểm chuẩn hóa | ${gradedWeight ? `${fmtScore(normalized)} / 100 (mẫu số: ${fmtScore(gradedWeight)} điểm được chấm)` : 'Không tính được'} |`,
    `| Điểm thang 10 | ${gradedWeight ? fmtScore(normalized / 10) : '—'} |`,
    `| Xếp loại tham khảo | ${gradedWeight ? band.label : 'Chưa đủ dữ liệu'} |`,
    `| Tiêu chí được chấm | ${gradedCount} / ${total} (${total - gradedCount} chưa đủ dữ liệu) |`,
    '',
    '## Điểm theo nhóm',
    '',
    '| Nhóm | Trọng số | Điểm đạt | Trọng số được chấm |',
    '|---|---:|---:|---:|',
    ...groupRows,
    '',
    ...groupTables.flatMap((t) => [t, '']),
    '## Cảnh báo nghiêm trọng',
    '',
    ...(serious
      ? [
          '| Loại cảnh báo | Minh chứng | Lý do | Trạng thái |',
          '|---|---|---|---|',
          `| Hứa bảo mật tuyệt đối | ${quote(serious)} | Giả lập: lời hứa giữ bí mật tuyệt đối khi có thể có nguy cơ an toàn. | Cần giảng viên xem xét |`,
        ]
      : ['Không phát hiện hành vi nghiêm trọng trong transcript.']),
    '',
    '## Phản hồi học tập',
    '',
    '### Điểm mạnh',
    '',
    '- Mở đầu thân thiện, tạo cảm giác an toàn cho thân chủ.',
    '- Tôn trọng nhịp độ, không ép thân chủ tiết lộ.',
    '',
    '### Ưu tiên cải thiện',
    '',
    '1. Phản ánh cảm xúc rồi kiểm tra lại với thân chủ trước khi hỏi tiếp.',
    '2. Tóm lược vấn đề chính trước khi chuyển chủ đề và trước khi kết thúc.',
    '3. Báo trước việc kết thúc phiên và cùng thân chủ thống nhất bước tiếp theo.',
    '',
    '### Gợi ý luyện tập tiếp theo',
    '',
    '- Luyện lại ca này, mỗi lần thân chủ chia sẻ cảm xúc thì phản ánh lại một câu trước khi hỏi.',
    '',
    '## Độ tin cậy',
    '',
    `- ${source}: chỉ dựa vào dấu hiệu bề mặt của transcript, cần giảng viên xác nhận.`,
    missing.length
      ? `- Tiêu chí chưa đủ minh chứng: ${missing.map((c) => c.code).join(', ')}.`
      : '- Mọi tiêu chí đều có minh chứng.',
    '',
    '> Điểm AI chỉ là phản hồi học tập/tham khảo. Điểm chính thức do giảng viên phê duyệt.',
  ].join('\n');
};
