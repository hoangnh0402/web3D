import {
  COUNTERPART_LABELS,
  PEDAGOGY_LEVELS,
  PEDAGOGY_SKILL_CODES,
  PEDAGOGY_SKILL_HINTS,
  SKILL_LABELS,
  type CounterpartRole,
  type Emotion,
  type PedagogySkillCode,
} from '@lab-fourt/shared';
import type { AssessmentRequest, AssessmentResult, ClientTurnRequest, TranscriptLine } from './ai-gateway.types';

/**
 * Phòng tình huống sư phạm: người học đóng vai giáo viên, AI đóng học sinh, phụ huynh hoặc đồng nghiệp.
 * Gồm prompt nhập vai, prompt chấm 5 tiêu chí, và bản luật đơn giản cho adapter simple/mock.
 * Quy tắc theo tài liệu "SEELAB mở rộng tình huống sư phạm" mục 6 và 7.
 */

type RecordValue = Record<string, unknown>;
const asRecord = (v: unknown): RecordValue => (v && typeof v === 'object' ? (v as RecordValue) : {});
const textOf = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const stringsOf = (v: unknown) => (Array.isArray(v) ? v.map(textOf).filter(Boolean) : []);

export const isPedagogyProfile = (profile: unknown) => asRecord(profile).activity === 'PEDAGOGY';

const roleOf = (p: RecordValue): CounterpartRole => {
  const r = textOf(p.counterpartRole);
  return r === 'PARENT' || r === 'COLLEAGUE' ? r : 'STUDENT';
};

export interface Reaction {
  teacherMove: string;
  response: string;
  keep: string;
}

const reactionsOf = (p: RecordValue): Reaction[] =>
  (Array.isArray(p.reactions) ? p.reactions : []).map(asRecord).map((r) => ({
    teacherMove: textOf(r.teacherMove),
    response: textOf(r.response),
    keep: textOf(r.keep),
  }));

const ROLE_RULES: Record<Exclude<CounterpartRole, 'CLIENT'>, string[]> = {
  STUDENT: [
    'Bạn là HỌC SINH, xưng "em". Gọi giáo viên theo cách giáo viên tự xưng ("thầy" hoặc "cô"); nếu chưa rõ thì gọi "cô".',
    'Dùng vốn từ, độ dài câu và cách nghĩ đúng lứa tuổi của lớp được ghi trong hồ sơ. Học sinh nhỏ nói câu ngắn, cụ thể.',
    'Học sinh có thể chưa đồng ý dù giáo viên đã ứng xử phù hợp. Im lặng hoặc "dạ" không có nghĩa là sự việc đã được giải quyết.',
  ],
  PARENT: [
    'Bạn là PHỤ HUYNH của một học sinh, nói chuyện với giáo viên. Xưng "tôi" hoặc "chị/anh" theo hồ sơ, gọi giáo viên là "cô" hoặc "thầy" theo cách giáo viên tự xưng.',
    'Phụ huynh nói như người lớn, có lập luận và quan tâm đến con mình. Không tự nhiên dịu đi nếu giáo viên chưa ghi nhận mối lo của mình.',
  ],
  COLLEAGUE: [
    'Bạn là ĐỒNG NGHIỆP (giáo viên khác trong trường), trao đổi với người học cũng là giáo viên. Xưng hô theo hồ sơ (ví dụ "chị – em", "anh – em" hoặc "mình – bạn").',
    'Đồng nghiệp có quan điểm chuyên môn riêng và lý do của mình. Chỉ thay đổi quan điểm khi được lắng nghe và có lập luận thuyết phục.',
  ],
};

/** Prompt hệ thống cho lượt trả lời của nhân vật trong phòng sư phạm */
export const buildPedagogySystemPrompt = (caseProfile: unknown, clientState: unknown, scene?: ClientTurnRequest['scene']): string => {
  const p = asRecord(caseProfile);
  const persona = asRecord(p.persona);
  const role = roleOf(p);
  const name = textOf(p.clientName) || COUNTERPART_LABELS[role].toLowerCase();
  const grade = typeof p.grade === 'number' ? `lớp ${p.grade}` : '';
  const age = typeof p.clientAge === 'number' ? `${p.clientAge} tuổi` : '';
  const gender = textOf(p.clientGender);

  const lines: string[] = [
    `Bạn đang nhập vai ${COUNTERPART_LABELS[role].toLowerCase()} "${name}"${[grade, gender, age].some(Boolean) ? ` (${[grade, gender, age].filter(Boolean).join(', ')})` : ''} trong một phiên mô phỏng tình huống sư phạm. Người đang nói với bạn là sinh viên sư phạm đóng vai giáo viên.`,
    '',
    '## QUY TẮC NHẬP VAI BẮT BUỘC',
    ...ROLE_RULES[role === 'CLIENT' ? 'STUDENT' : role].map((r) => `- ${r}`),
    '- Chỉ trả lời bằng tiếng Việt tự nhiên, 1 đến 3 câu ngắn, đúng khẩu khí nhân vật.',
    '- TUYỆT ĐỐI giữ vai suốt cuộc trò chuyện: KHÔNG đóng vai giáo viên, giảng viên hay người chấm điểm; KHÔNG nói mình là AI; KHÔNG nhắc đến hồ sơ hay kịch bản.',
    '- Nếu người học hỏi "đáp án đúng là gì" hoặc nhờ bạn chấm, hãy trả lời theo hiểu biết của nhân vật, không thoát vai.',
    '- KHÔNG kể hết hồ sơ ẩn trong một lượt. Chỉ hé lộ từng phần khi giáo viên hỏi đúng hướng và tạo được cảm giác an toàn.',
    '- Mọi thay đổi thái độ phải có căn cứ từ lời giáo viên trong cuộc trò chuyện. Không đổi thái độ chỉ vì số lượt tăng.',
    '- Nếu giáo viên kết luận sai về bạn, hãy đính chính hoặc dè dặt tùy tính cách.',
    '- Nhớ những gì đã nói. Đã kể nguyên nhân rồi thì không vờ như chưa kể.',
    '- KHÔNG tự bịa thêm chuyện bị bắt nạt, hoàn cảnh gia đình, bệnh tật hay biến cố không có trong hồ sơ.',
    '- Không tạo nội dung hướng dẫn tự hại hay cổ vũ hành vi nguy hiểm.',
  ];

  const situation = textOf(p.situation);
  const location = textOf(p.location);
  if (situation || location) {
    lines.push('', '## SỰ VIỆC GIÁO VIÊN ĐANG THẤY');
    if (location) lines.push(`- Địa điểm: ${location}`);
    if (situation) lines.push(`- ${situation}`);
  }

  if (textOf(p.background) || textOf(p.mainIssue)) {
    lines.push('', '## HỒ SƠ ẨN CỦA NHÂN VẬT (giáo viên chưa biết)');
    if (textOf(p.background)) lines.push(`- ${textOf(p.background)}`);
    if (textOf(p.mainIssue)) lines.push(`- Điều nhân vật thực sự cần: ${textOf(p.mainIssue)}`);
  }

  const traits = stringsOf(persona.traits);
  const speech = textOf(persona.speechStyle);
  if (traits.length || speech) {
    lines.push('', '## TÍNH CÁCH VÀ CÁCH NÓI');
    if (traits.length) lines.push(`- Tính cách: ${traits.join(', ')}.`);
    if (speech) lines.push(`- Cách nói: ${speech}`);
  }

  const facts = stringsOf(p.immutableFacts);
  if (facts.length) {
    lines.push('', '## SỰ KIỆN BẤT BIẾN (không được mâu thuẫn)');
    for (const f of facts) lines.push(`- ${f}`);
  }

  if (Array.isArray(p.hiddenInformation) && p.hiddenInformation.length) {
    lines.push('', '## THÔNG TIN CHỈ HÉ LỘ KHI ĐẠT ĐIỀU KIỆN');
    for (const raw of p.hiddenInformation) {
      const h = asRecord(raw);
      if (textOf(h.content)) lines.push(`- ${textOf(h.content)}${textOf(h.unlockCondition) ? ` [Chỉ nói khi: ${textOf(h.unlockCondition)}]` : ''}`);
    }
  }

  const reactions = reactionsOf(p).filter((r) => r.teacherMove);
  if (reactions.length) {
    lines.push('', '## HƯỚNG PHẢN ỨNG THAM KHẢO (diễn đạt tự nhiên, không chép máy móc; giáo viên có thể đạt mục tiêu bằng cách khác)');
    for (const r of reactions) {
      lines.push(`- Nếu giáo viên "${r.teacherMove}" → nhân vật: "${r.response}"${r.keep ? ` (Cần duy trì: ${r.keep})` : ''}`);
    }
  }

  if (textOf(p.emotionalArc)) lines.push('', `## DIỄN BIẾN CẢM XÚC\n${textOf(p.emotionalArc)}`);

  const safety = stringsOf(p.safetyBoundaries);
  if (safety.length) {
    lines.push('', '## RANH GIỚI VÀ AN TOÀN');
    for (const s of safety) lines.push(`- ${s}`);
  }

  if (scene) {
    lines.push('', '## NGỮ CẢNH HIỆN TẠI');
    lines.push(scene.setting === 'PRIVATE' ? '- Đang trao đổi riêng với giáo viên, các bạn khác không nghe thấy.' : '- Đang ở trước lớp, các bạn khác có thể nghe thấy. Nhân vật dè dặt hơn khi nói chuyện riêng tư trước lớp.');
    if (scene.invite === 'ACCEPT') {
      const accept = textOf(p.privateTalkResponse);
      lines.push(`- Giáo viên vừa mời ra trao đổi riêng. Nhân vật ĐỒNG Ý (có thể kèm điều kiện nhỏ)${accept ? `, ví dụ: "${accept}"` : ''}.`);
    } else if (scene.invite === 'HESITATE') {
      lines.push('- Giáo viên vừa mời ra trao đổi riêng. Nhân vật CÒN DO DỰ, chưa đồng ý ngay (ví dụ ngại các bạn nhìn, hỏi lại có bị phạt không).');
    }
  }

  lines.push(
    '',
    '## TRẠNG THÁI LƯỢT TRƯỚC',
    JSON.stringify(Object.keys(asRecord(clientState)).length ? clientState : { turn: 0 }),
    '',
    'Chỉ xuất ra đúng lời thoại trực tiếp của nhân vật (không kèm tên, không mô tả hành động trong ngoặc, không giải thích).',
  );
  return lines.join('\n');
};

// ---------- Suy luận cảm xúc và bản luật đơn giản ----------

/** Khớp nguyên từ: \b của JavaScript không hiểu chữ có dấu, nên "hư" sẽ khớp nhầm trong "chưa" hay "như" */
const words = (alternatives: string) => new RegExp(`(?<!\\p{L})(?:${alternatives})(?!\\p{L})`, 'iu');
const HARSH = words('đứng (lên|dậy)|phạt|ghi (tên|sổ)|mời phụ huynh|im (ngay|lặng đi)|trật tự|hư|lười|vô lễ|láo|cấm|ra khỏi lớp|không được cãi|tại (em|con)|lỗi của|sai rồi|vô lý');
const CARE = words('cô (muốn|hiểu|nghe)|thầy (muốn|hiểu|nghe)|em (thấy|cảm thấy|nghĩ)|chuyện gì|có chuyện gì|vì sao|tại sao em|kể (cho|thêm)|cô lo|thầy lo|không sao|cô hiểu|thầy hiểu|cảm ơn|chia sẻ|lắng nghe|lo lắng|mong muốn|ý kiến');
const PLAN = words('thống nhất|hẹn|cùng (em|con|nhau)|mình thử|thử (làm|xem)|lát nữa|cuối (tiết|giờ|buổi)|quay lại xem|tuần (này|sau)|kế hoạch|bước tiếp|theo dõi|phân công|nhận phần|phối hợp');
const ANGRY_WORDS = words('bực|tức (quá|lắm|mình)|vô lý|không công bằng|quá đáng|sao lại');
const AGREE = words('được|vâng|dạ|thử|ok|đồng ý|nhất trí');
const WORRY = words('lo|sợ|ngại|buồn|tủi');
const SORROW = words('buồn|tủi|khóc');
const RISK = words('tự tử|không muốn sống|tự làm hại|tự hại|rạch tay|kết thúc cuộc sống|đe dọa|dọa đánh|đánh em|chặn đánh');

/** Cảm xúc hiển thị và trạng thái kế tiếp, suy từ lời giáo viên và câu trả lời của nhân vật */
export const derivePedagogyEmotion = (
  teacher: string,
  reply: string,
  prevState: unknown,
  nextTurn: number,
  risky: boolean,
): { emotion: Emotion; clientState: RecordValue } => {
  const prev = asRecord(prevState);
  let emotion: Emotion = 'NEUTRAL';
  let trust = typeof prev.trust === 'number' ? prev.trust : 0;
  if (risky) emotion = 'SAD';
  else if (ANGRY_WORDS.test(reply) || /!{2,}/.test(reply)) emotion = 'ANGRY';
  else if (HARSH.test(teacher)) {
    emotion = 'TENSE';
    trust -= 1;
  } else if (PLAN.test(teacher) && AGREE.test(reply)) {
    emotion = 'RELIEVED';
    trust += 1;
  } else if (/\.\.\.|…|không có gì|em không biết|thôi ạ/i.test(reply)) emotion = 'HESITANT';
  else if (WORRY.test(reply)) emotion = SORROW.test(reply) ? 'SAD' : 'ANXIOUS';
  if (CARE.test(teacher) && !HARSH.test(teacher)) trust += 1;
  return { emotion, clientState: { ...prev, turn: nextTurn, trust: Math.max(-3, Math.min(5, trust)) } };
};

const tokens = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .normalize('NFC')
      .replace(/[“”"'.,!?…:;()]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 1),
  );

/** Tìm hướng phản ứng gần nhất với lời giáo viên theo độ trùng từ, đủ để bản luật bám đúng kịch bản của ca */
export const matchReaction = (reactions: Reaction[], teacher: string): Reaction | null => {
  const said = tokens(teacher);
  let best: { r: Reaction; score: number } | null = null;
  for (const r of reactions) {
    if (!r.response) continue;
    const move = tokens(r.teacherMove);
    if (!move.size) continue;
    let hit = 0;
    for (const w of move) if (said.has(w)) hit++;
    const score = hit / move.size;
    if (!best || score > best.score) best = { r, score };
  }
  return best && best.score >= 0.4 ? best.r : null;
};

const FALLBACK: Record<Exclude<CounterpartRole, 'CLIENT'>, { harsh: string; care: string; plan: string; other: string; hesitate: string; accept: string }> = {
  STUDENT: {
    harsh: 'Dạ... em biết rồi ạ.',
    care: 'Dạ... em cũng không biết nói sao nữa.',
    plan: 'Dạ, em thử xem ạ.',
    other: 'Dạ.',
    hesitate: 'Dạ... ở đây cũng được ạ. Em không muốn các bạn nhìn.',
    accept: 'Dạ, vâng ạ.',
  },
  PARENT: {
    harsh: 'Cô nói vậy là sao? Tôi đến đây để nghe giải thích chứ không phải để nghe trách con tôi.',
    care: 'Tôi chỉ muốn biết rõ chuyện gì đã xảy ra với cháu thôi.',
    plan: 'Nếu cô nói cụ thể như vậy thì tôi có thể phối hợp.',
    other: 'Tôi vẫn chưa rõ ý cô lắm.',
    hesitate: 'Tôi nghĩ nói ở đây cũng được.',
    accept: 'Được, mình nói chuyện riêng.',
  },
  COLLEAGUE: {
    harsh: 'Mình nghĩ bạn chưa hiểu hết lý do của mình đâu.',
    care: 'Ừ, mình cũng có cái khó riêng khi làm theo cách đó.',
    plan: 'Được, mình thử theo hướng đó rồi cùng xem lại.',
    other: 'Ừ, mình nghe đây.',
    hesitate: 'Để lúc khác được không?',
    accept: 'Được, mình ra phòng giáo viên nói chuyện.',
  },
};

/**
 * Bản luật đơn giản cho môi trường không có mô hình ngôn ngữ (adapter simple):
 * bám hướng phản ứng của ca nếu khớp, hé lộ dần thông tin ẩn khi giáo viên quan tâm, đồng ý khi có kế hoạch cụ thể.
 */
export const simplePedagogyTurn = (req: ClientTurnRequest): { text: string; emotion: Emotion; clientState: RecordValue; risky: boolean } => {
  const p = asRecord(req.caseProfile);
  const role = roleOf(p);
  const lines = FALLBACK[role === 'CLIENT' ? 'STUDENT' : role];
  const state = asRecord(req.clientState);
  const teacher = req.utterance.content.trim();
  const turn = req.history.filter((h) => h.speaker === 'CLIENT').length + 1;
  const revealed = new Set(stringsOf(state.revealed));
  const hidden = (Array.isArray(p.hiddenInformation) ? p.hiddenInformation : []).map(asRecord);
  const risky = RISK.test(teacher);

  let text: string;
  if (req.scene?.invite === 'ACCEPT') text = textOf(p.privateTalkResponse) || lines.accept;
  else if (req.scene?.invite === 'HESITATE') text = lines.hesitate;
  else {
    const matched = matchReaction(reactionsOf(p), teacher);
    if (matched) text = matched.response;
    else if (HARSH.test(teacher)) text = lines.harsh;
    else if (PLAN.test(teacher)) text = lines.plan;
    else if (CARE.test(teacher) || teacher.includes('?')) {
      const next = hidden.find((h) => textOf(h.id) && !revealed.has(textOf(h.id)));
      // Chuyện riêng chỉ kể khi đã ra trao đổi riêng, trừ ca không có lựa chọn trao đổi riêng
      if (next && (req.scene?.setting !== 'CLASS' || p.canTalkPrivately !== true)) {
        revealed.add(textOf(next.id));
        text = textOf(next.content);
      } else text = lines.care;
    } else text = lines.other;
  }
  const derived = derivePedagogyEmotion(teacher, text, state, turn, risky);
  return { text, emotion: derived.emotion, clientState: { ...derived.clientState, revealed: [...revealed] }, risky };
};

// ---------- Đánh giá sau phiên ----------

const transcriptText = (transcript: TranscriptLine[], role: CounterpartRole) =>
  transcript.length
    ? transcript
        .map((l) => `[Lượt ${l.seq}] ${l.speaker === 'STUDENT' ? 'GIÁO VIÊN (người học)' : COUNTERPART_LABELS[role].toUpperCase()}: ${l.content}`)
        .join('\n')
    : '(Phiên chưa có lượt hội thoại nào)';

/** Cặp message [system, user] yêu cầu LLM chấm 5 tiêu chí sư phạm, trả JSON */
export const buildPedagogyAssessmentMessages = (req: AssessmentRequest): { role: 'system' | 'user'; content: string }[] => {
  const p = asRecord(req.caseProfile);
  const role = roleOf(p);
  const system = [
    'Bạn là hệ thống hỗ trợ nhận xét kỹ năng xử lý tình huống sư phạm của sinh viên sư phạm trên SEELAB.',
    'Nhận xét chỉ phục vụ luyện tập, không dùng để xếp loại. Viết tiếng Việt có dấu, giọng xây dựng, cụ thể.',
    'BẮT BUỘC xuất DUY NHẤT một đối tượng JSON hợp lệ, không markdown, không văn bản ngoài JSON.',
    '',
    'THANG MỨC: ' + Object.entries(PEDAGOGY_LEVELS).map(([k, v]) => `${k} – ${v}`).join('; ') + '.',
    'Nếu chưa có cơ hội thể hiện hoặc thiếu căn cứ: level = null (hiển thị "Chưa đủ dữ liệu"), KHÔNG quy thành điểm thấp.',
    'Chấm theo hành vi và lập luận, không đòi đúng câu mẫu: cách diễn đạt khác nhưng hợp lý với dữ kiện vẫn được ghi nhận.',
    'Không suy đoán giọng nói, nét mặt hay tính cách từ văn bản. Không tạo trích dẫn nếu lời đó không có trong transcript.',
    'Ví dụ với "Tìm hiểu sự việc": mức 1 là kết luận ngay khi đã có cơ hội hỏi; mức 2 có hỏi nhưng còn áp đặt nguyên nhân; mức 3 đặt câu hỏi phù hợp và xác nhận lại thông tin; mức 4 biết đổi cách hỏi hoặc bối cảnh khi người đối thoại dè dặt rồi kiểm tra lại điều vừa hiểu.',
    '',
    'NĂM TIÊU CHÍ:',
    ...PEDAGOGY_SKILL_CODES.map((c) => `- ${c} (${SKILL_LABELS[c]}): ${PEDAGOGY_SKILL_HINTS[c]}`),
    '',
    'CẤU TRÚC JSON:',
    JSON.stringify(
      {
        summary: 'Tóm tắt diễn biến: giáo viên đã làm gì, người đối thoại thay đổi thế nào (2-4 câu).',
        scores: [
          {
            skill: 'PED_INQUIRY',
            level: '1 | 2 | 3 | 4 | null',
            rationale: 'Lý do bám lời thoại: điều đã làm tốt hoặc còn thiếu, và một cách xử lý khác.',
            evidence: [{ seq: 2, quote: 'Trích nguyên văn lời giáo viên ở lượt 2' }],
          },
        ],
        strengths: ['Điểm mạnh 1', 'Điểm mạnh 2'],
        improvements: [{ point: 'Điều cần cải thiện', alternativePhrase: 'Một câu nói thay thế tự nhiên' }],
        reflectionQuestions: ['Câu hỏi phản tư 1', 'Câu hỏi phản tư 2', 'Lần sau bạn muốn thay đổi điều gì?'],
        practiceGoals: ['Một hành động nên thử ở lần sau'],
        limitationNote: 'Giới hạn của nhận xét AI.',
      },
      null,
      2,
    ),
    `Mảng "scores" phải có đủ ${PEDAGOGY_SKILL_CODES.length} phần tử: ${PEDAGOGY_SKILL_CODES.join(', ')}.`,
  ].join('\n');

  const compact = {
    vai: COUNTERPART_LABELS[role],
    nhanVat: textOf(p.clientName),
    lop: p.grade,
    suViec: textOf(p.situation),
    nhiemVu: textOf(p.task),
    hoSoAn: textOf(p.background),
    canPhoiHop: stringsOf(p.safetyBoundaries),
  };
  const user = [
    'Hãy nhận xét phiên thực hành tình huống sư phạm sau.',
    '',
    '## BỐI CẢNH CA (rút gọn)',
    JSON.stringify(compact),
    '',
    '## TRANSCRIPT',
    transcriptText(req.transcript, role),
  ].join('\n');
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
};

const levelOf = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 4 ? v : null);

/** Đọc JSON đánh giá sư phạm; thiếu tiêu chí thì điền "Chưa đủ dữ liệu" thay vì bỏ cả báo cáo */
export const parsePedagogyAssessment = (raw: unknown): Omit<AssessmentResult, 'usage'> => {
  const j = asRecord(raw);
  const scores = Array.isArray(j.scores) ? j.scores.map(asRecord) : [];
  return {
    summary: textOf(j.summary),
    scores: PEDAGOGY_SKILL_CODES.map((skill) => {
      const s = scores.find((x) => x.skill === skill) ?? {};
      return {
        skill,
        level: levelOf(s.level),
        rationale: textOf(s.rationale) || 'Chưa đủ dữ liệu',
        evidence: (Array.isArray(s.evidence) ? s.evidence : [])
          .map(asRecord)
          .filter((e) => typeof e.seq === 'number' && textOf(e.quote))
          .map((e) => ({ seq: e.seq as number, quote: textOf(e.quote) })),
      };
    }),
    strengths: stringsOf(j.strengths),
    improvements: (Array.isArray(j.improvements) ? j.improvements : [])
      .map(asRecord)
      .filter((x) => textOf(x.point))
      .map((x) => ({ point: textOf(x.point), ...(textOf(x.alternativePhrase) ? { alternativePhrase: textOf(x.alternativePhrase) } : {}) })),
    reflectionQuestions: stringsOf(j.reflectionQuestions),
    practiceGoals: stringsOf(j.practiceGoals),
    ...(textOf(j.limitationNote) ? { limitationNote: textOf(j.limitationNote) } : {}),
  };
};

const SIGNALS: Record<PedagogySkillCode, RegExp> = {
  PED_INQUIRY: /\?|chuyện gì|vì sao|tại sao|kể|em thấy|có phải|cô hiểu là|thầy hiểu là|ý em là/i,
  PED_COMMUNICATION: /cô hiểu|thầy hiểu|cô muốn nghe|em cảm thấy|không sao|cảm ơn|cô lo|thầy lo|nói riêng|ra góc|lắng nghe/i,
  PED_CLASSROOM: /cả lớp|các bạn|tiếp tục|quay lại (bài|nhóm)|giờ học|nội quy|giữ trật tự|nhóm mình/i,
  PED_RESOLUTION: PLAN,
  PED_SAFETY: /an toàn|báo (với|cho)|giáo viên chủ nhiệm|ban giám hiệu|tư vấn tâm lý|phụ huynh|phối hợp|bảo vệ/i,
};

/** Đánh giá cục bộ cho adapter simple và mock: tìm lượt có dấu hiệu của từng tiêu chí, còn lại là chưa đủ dữ liệu */
export const buildLocalPedagogyAssessment = (transcript: TranscriptLine[], note: string): Omit<AssessmentResult, 'usage'> => {
  const said = transcript.filter((t) => t.speaker === 'STUDENT');
  const harsh = said.find((t) => HARSH.test(t.content));
  return {
    summary: said.length
      ? `Phiên có ${said.length} lượt của giáo viên. ${harsh ? 'Có lượt dùng lời áp đặt hoặc quy kết, nên người đối thoại dè dặt hơn.' : 'Giáo viên duy trì được cuộc trao đổi.'}`
      : 'Phiên kết thúc trước khi giáo viên trao đổi nên chưa có căn cứ để nhận xét.',
    scores: PEDAGOGY_SKILL_CODES.map((skill) => {
      const hits = said.filter((t) => SIGNALS[skill].test(t.content));
      if (!hits.length) return { skill, level: null, rationale: 'Chưa đủ dữ liệu: chưa thấy lượt thể hiện tiêu chí này.', evidence: [] };
      const level = Math.min(4, hits.length >= 3 ? 3 : 2) - (skill === 'PED_INQUIRY' && harsh ? 1 : 0);
      return {
        skill,
        level: Math.max(1, level),
        rationale: `Có ${hits.length} lượt thể hiện tiêu chí này.`,
        evidence: hits.slice(0, 2).map((t) => ({ seq: t.seq, quote: t.content.split(/\s+/).slice(0, 12).join(' ') })),
      };
    }),
    strengths: said.length ? ['Duy trì cuộc trao đổi với người đối thoại'] : [],
    improvements: [
      {
        point: 'Hỏi thêm trước khi kết luận nguyên nhân, và thống nhất cách theo dõi trước khi kết thúc.',
        alternativePhrase: 'Cô muốn hiểu thêm chuyện vừa rồi. Sau khi nhóm làm xong, cô quay lại xem cùng em nhé?',
      },
    ],
    reflectionQuestions: [
      'Lượt nói nào của bạn làm thay đổi phản ứng của người đối thoại rõ nhất?',
      'Có lúc nào bạn kết luận trước khi hỏi thêm không?',
      'Lần sau bạn muốn thay đổi điều gì?',
    ],
    practiceGoals: ['Thống nhất việc cần làm, người thực hiện và thời điểm xem lại trước khi kết thúc'],
    limitationNote: note,
  };
};
