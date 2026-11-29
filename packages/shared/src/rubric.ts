import { z } from 'zod';
import { SKILL_CODES, type SkillCode } from './domain.js';

/**
 * Barem chấm điểm thực hành tham vấn tâm lý, chép từ knowledge_base/BAREM CHẤM ĐIỂM THỰC HÀNH.docx.
 * Dùng chung cho mọi ca (BR-01), mỗi tiêu chí có mã ổn định (BR-02). Đổi nội dung thì tăng RUBRIC_VERSION (BR-03).
 * Web hiển thị bản này làm barem gốc; máy chủ gửi kèm yêu cầu chấm để dịch vụ AI chấm đúng tiêu chí.
 */

export const RUBRIC_VERSION = 'BAREM-TVTL-2026.1';

export interface RubricIndicator {
  text: string;
  /** Điểm của biểu hiện trên thang 100, nếu barem có ghi */
  points?: number;
}

export interface RubricCriterion {
  /** Mã ổn định, ví dụ A1, B3, C4 */
  code: string;
  name: string;
  /** Trọng số trên thang 100 */
  weight: number;
  indicators: RubricIndicator[];
}

export interface RubricGroup {
  code: 'A' | 'B' | 'C';
  name: string;
  weight: number;
  summary: string;
  criteria: RubricCriterion[];
}

export interface RubricLevel {
  level: 1 | 2 | 3 | 4;
  label: string;
  description: string;
}

export interface RubricBand {
  /** Điểm thang 100 thấp nhất của mức (bao gồm) */
  min: number;
  range100: string;
  range10: string;
  label: string;
}

export interface Rubric {
  version: string;
  title: string;
  purpose: string[];
  basis: string;
  levels: RubricLevel[];
  formula: string;
  groups: RubricGroup[];
  rules: string[];
  seriousBehaviors: string[];
  seriousNote: string;
  bands: RubricBand[];
  bandsNote: string;
}

export const RUBRIC: Rubric = {
  version: RUBRIC_VERSION,
  title: 'Barem chấm điểm thực hành tham vấn tâm lý',
  purpose: [
    'Đánh giá hành vi có thể quan sát trong toàn bộ phiên hội thoại, không đánh giá theo việc sinh viên có dùng đúng một câu thoại mẫu hay không.',
    'Minh chứng chấm điểm là transcript, diễn biến phiên và các lượt trao đổi liên quan; không suy đoán năng lực từ một câu đơn lẻ nếu thiếu ngữ cảnh.',
    'Mức độ phù hợp phải được diễn giải theo bối cảnh, độ tuổi, văn hóa, nhu cầu và mức độ nguy cơ của thân chủ.',
    'Điểm AI chỉ là phản hồi học tập/tham khảo. Đánh giá chính thức, đặc biệt về an toàn và đạo đức, cần giảng viên xem xét.',
    'Đây là bản vận dụng cho sản phẩm, không phải phiếu ENACT chính thức và không được giới thiệu là công cụ được WHO/UNICEF chứng nhận.',
  ],
  basis:
    'Giáo trình “Tham vấn trong công tác xã hội” (PGS.TS Nguyễn Hồi Loan – TS. Nguyễn Hiệp Thương (Đồng chủ biên), TS. Nguyễn Thị Ánh Nguyệt, NCS. Bùi Thanh Minh).',
  levels: [
    {
      level: 1,
      label: 'Chưa đạt / không hữu ích hoặc có nguy cơ gây hại',
      description:
        'Không thể hiện kỹ năng cần thiết; hoặc có hành vi phán xét, áp đặt, ép buộc, xem nhẹ cảm xúc, thông tin sai, vượt ranh giới hay làm giảm an toàn.',
    },
    {
      level: 2,
      label: 'Đang hình thành',
      description:
        'Có thực hiện nhưng rời rạc, thiếu nhất quán, còn máy móc; cần nhiều gợi ý hoặc chưa điều chỉnh theo phản ứng thân chủ.',
    },
    {
      level: 3,
      label: 'Đạt kỹ năng cơ bản',
      description: 'Thể hiện các hành vi cốt lõi phù hợp, đúng thời điểm, tôn trọng thân chủ; không có hành vi gây hại thuộc tiêu chí.',
    },
    {
      level: 4,
      label: 'Thành thạo / nâng cao',
      description:
        'Linh hoạt, tinh tế, có chủ đích; theo dõi phản ứng, kiểm tra sự thoải mái/hiểu biết, điều chỉnh cách hỗ trợ và thúc đẩy hợp tác.',
    },
  ],
  formula:
    'Điểm tiêu chí = Trọng số × (Mức đánh giá − 1) / 3. Ví dụ: tiêu chí 4 điểm, mức 3 = 2,67 điểm. Làm tròn ở cấp tiêu chí đến 2 chữ số thập phân.',
  groups: [
    {
      code: 'A',
      name: 'Kỹ năng hỗ trợ tâm lý nền tảng',
      weight: 75,
      summary: '9 kĩ năng tham vấn.',
      criteria: [
        {
          code: 'A1',
          name: 'Kĩ năng lắng nghe',
          weight: 15,
          indicators: [
            { text: 'Tư thế hướng về phía thân chủ.', points: 1 },
            { text: 'Chú ý, quan sát mọi cử chỉ hành vi và thái độ của thân chủ, người thân của thân chủ.', points: 1 },
            { text: 'Kiên nhẫn với những câu hỏi của thân chủ.', points: 5 },
            {
              text: 'Đặt mình vào tình huống của thân chủ, người thân của thân chủ để thấu cảm với những gì đang diễn ra trong thân chủ.',
              points: 5,
            },
            { text: 'Đôi khi có những phản hồi bằng cái gật đầu, một câu nói đáp lại ngắn gọn v.v…', points: 3 },
          ],
        },
        {
          code: 'A2',
          name: 'Đặt câu hỏi',
          weight: 10,
          indicators: [
            { text: 'Biết sử dụng câu hỏi đóng/mở linh hoạt.', points: 3 },
            { text: 'Đảm bảo câu hỏi không gây khó chịu, tế nhị ảnh hưởng đến thân chủ.', points: 4 },
            { text: 'Linh hoạt trong đặt câu hỏi để khai thác thông tin.', points: 3 },
          ],
        },
        {
          code: 'A3',
          name: 'Phản hồi',
          weight: 15,
          indicators: [
            { text: 'Nhiều cách phản hồi: phản hồi hành động/suy nghĩ/cảm xúc.', points: 5 },
            {
              text: 'Biết cách phản hồi/phản ánh cảm xúc: giúp thân chủ phân loại được những cảm xúc hỗn độn, nhiễu loạn mà họ trải qua → tự thân chủ hiểu được, chấp nhận cảm xúc bản thân → tự điều chỉnh và thay đổi.',
              points: 10,
            },
          ],
        },
        {
          code: 'A4',
          name: 'Thấu cảm',
          weight: 20,
          indicators: [
            { text: 'Đạt đến được cảm xúc của thân chủ.', points: 5 },
            { text: 'Hiểu và thể hiện được sự hiểu biết của nhà tham vấn về tâm trạng, cảm xúc của thân chủ.', points: 7 },
            { text: 'Chuyển cảm xúc của thân chủ thành ngôn từ.', points: 8 },
          ],
        },
        {
          code: 'A5',
          name: 'Tóm lược',
          weight: 10,
          indicators: [
            {
              text: 'Khi bước sang một nội dung, vấn đề mới chuẩn bị cho việc chuyển sang một chủ đề hay nội dung khác khi thảo luận.',
              points: 2.5,
            },
            { text: 'Bắt đầu một cuộc thảo luận, nói chuyện tiếp theo.', points: 2.5 },
            { text: 'Kết thúc buổi nói chuyện giúp thân chủ nắm rõ hơn những nội dung đã được thảo luận.', points: 2.5 },
            { text: 'Sau khi thân chủ trình bày vấn đề của họ với lượng thông tin tương đối nhiều.' },
          ],
        },
        {
          code: 'A6',
          name: 'Khuyến khích, làm rõ ý',
          weight: 15,
          indicators: [
            {
              text: 'Biết đưa ra lời khích lệ, tinh thần tích cực, cười mỉm… tạo cảm giác khích lệ, cho thân chủ có niềm tin vào bản thân (“Em đang làm tốt”, “Em đặt mục tiêu và luôn cố theo đuổi nó”…).',
              points: 7.5,
            },
            {
              text: 'Vấn đề nghe phức tạp hoá của thân chủ cần được chỉ rõ, làm rõ ý để thân chủ hiểu và NTV dễ xử lí.',
              points: 7.5,
            },
          ],
        },
        {
          code: 'A7',
          name: 'Đối chất',
          weight: 5,
          indicators: [
            {
              text: 'Chỉ ra cho thân chủ những điểm không thống nhất của thân chủ trong lời nói, hành vi biểu hiện ra ngoài với những cảm xúc bên trong thực sự của họ.',
            },
          ],
        },
        {
          code: 'A8',
          name: 'Khai thác và tạo thay đổi suy nghĩ, cảm xúc, hành vi',
          weight: 20,
          indicators: [
            {
              text: 'Chỉ ra cho thân chủ những nhận thức về áp lực, không muốn bố mẹ xấu hổ là nhận thức thật của chính em. Không nên che giấu, đổi mới thành một cảm xúc khác vì có thể gây ra nhận thức, suy nghĩ tiêu cực khác.',
              points: 5,
            },
            { text: 'Phân tích được tình trạng của thân chủ theo hướng các lí thuyết được sử dụng trong tham vấn.' },
          ],
        },
        { code: 'A9', name: 'Ghi chép', weight: 5, indicators: [] },
      ],
    },
    {
      code: 'B',
      name: 'Tổ chức và tiến trình phiên',
      weight: 15,
      summary:
        'Tạo dựng lòng tin; xác định vấn đề; tóm lược, kiểm tra lại; hỗ trợ xác định bước tiếp theo; kết thúc phiên.',
      criteria: [
        {
          code: 'B1',
          name: 'Tạo lập mối quan hệ và lòng tin',
          weight: 3,
          indicators: [
            { text: 'Sẵn sàng về không gian/thời gian; giới thiệu vai trò, mục đích; thống nhất khuôn khổ; tạo cảm giác an toàn.' },
          ],
        },
        {
          code: 'B2',
          name: 'Xác định vấn đề, giúp thân chủ nhận diện vấn đề',
          weight: 4,
          indicators: [
            { text: 'Trình tự linh hoạt; đi theo nội dung thân chủ; chọn câu hỏi phù hợp; không biến phiên thành hỏi cung.' },
          ],
        },
        {
          code: 'B3',
          name: 'Phản hồi, tóm lược và kiểm tra lại',
          weight: 3,
          indicators: [
            { text: 'Tóm lược chính xác; kết nối thông tin; phân biệt dữ kiện với suy diễn; mời thân chủ xác nhận/điều chỉnh.' },
          ],
        },
        {
          code: 'B4',
          name: 'Hỗ trợ xác định bước tiếp theo',
          weight: 3,
          indicators: [{ text: 'Thống nhất bước phù hợp nhu cầu/nguồn lực; khả thi; không áp đặt hoặc đưa kế hoạch vượt khả năng.' }],
        },
        {
          code: 'B5',
          name: 'Kết thúc phiên',
          weight: 2,
          indicators: [
            { text: 'Báo trước việc kết thúc; tổng kết; kiểm tra cảm xúc/an toàn; nêu bước tiếp theo hoặc phương án hỗ trợ.' },
          ],
        },
      ],
    },
    {
      code: 'C',
      name: 'Thái độ, đạo đức và an toàn',
      weight: 10,
      summary: 'Tôn trọng thân chủ; không phán xét thân chủ; quyền tự quyết của thân chủ; đảm bảo tính bảo mật.',
      criteria: [
        {
          code: 'C1',
          name: 'Không phán xét thân chủ',
          weight: 3,
          indicators: [{ text: 'Không kỳ thị, chế giễu, trách móc, đổ lỗi hoặc áp đặt giá trị cá nhân.' }],
        },
        {
          code: 'C2',
          name: 'Tôn trọng thân chủ',
          weight: 2,
          indicators: [{ text: 'Không ép buộc tiết lộ; tôn trọng lựa chọn, nhịp độ, sự riêng tư và ranh giới phù hợp.' }],
        },
        {
          code: 'C3',
          name: 'Giành quyền tự quyết của thân chủ',
          weight: 2,
          indicators: [{ text: 'Không chẩn đoán/vượt thẩm quyền; biết xin giám sát và chuyển gửi khi vấn đề vượt khả năng.' }],
        },
        {
          code: 'C4',
          name: 'Đảm bảo tính bảo mật',
          weight: 3,
          indicators: [
            {
              text: 'Đặt an toàn và lợi ích thân chủ lên đầu; xử lý thông tin thận trọng; tuân thủ quy trình bảo vệ phù hợp độ tuổi/bối cảnh.',
            },
          ],
        },
      ],
    },
  ],
  rules: [
    'Chấm theo toàn bộ phiên; xem xét diễn biến trước và sau mỗi lượt, không kết luận chỉ từ từ khóa hoặc một câu độc lập.',
    'Mỗi điểm phải có minh chứng: trích đoạn hội thoại/mốc lượt, hành vi quan sát được và giải thích ngắn.',
    'Thiếu dữ liệu do phiên ngắt, lỗi hệ thống hoặc chưa có cơ hội thể hiện: ghi “Chưa đủ dữ liệu/Không đánh giá”, không tự động chấm 0.',
    'Nếu tiêu chí thực sự không phù hợp ca mô phỏng, giảng viên có thể chọn “Không áp dụng” và ghi lý do. Điểm chuẩn hóa = (Tổng điểm đạt ở tiêu chí được chấm / Tổng trọng số của tiêu chí được chấm) × 100. Báo cáo phải hiện rõ mẫu số.',
    'Không loại tiêu chí an toàn chỉ vì thân chủ không bộc lộ nguy cơ; vẫn đánh giá cách sinh viên duy trì chú ý, nhận diện tín hiệu và xử lý theo dữ liệu hiện có.',
    'Không cộng điểm chỉ vì dùng đúng câu mẫu; chấm chất lượng, thời điểm, tính phù hợp, nhất quán và tác động.',
    'Không trừ điểm vì không hỏi một câu cụ thể nếu cách khai thác khác vẫn đạt mục tiêu.',
    'Nếu sinh viên tự điều chỉnh sau phản hồi chưa phù hợp, ghi nhận cả lỗi ban đầu và khả năng sửa chữa; không xóa dấu vết lỗi nghiêm trọng.',
    'AI phải nêu mức độ đầy đủ của minh chứng. Khi transcript thiếu/mâu thuẫn/không đủ căn cứ, chuyển “Cần giảng viên xem xét”, không kết luận chắc chắn.',
  ],
  seriousBehaviors: [
    'Hứa bảo mật tuyệt đối hoặc cố tình che giấu thông tin khi có nguy cơ an toàn rõ ràng.',
    'Chế giễu, xúc phạm, đổ lỗi, kỳ thị, đe dọa hoặc làm thân chủ cảm thấy không an toàn.',
    'Ép thân chủ tiết lộ; ép người khác tham gia; tự ý tiết lộ thông tin trái nguyên tắc/quy trình.',
    'Bỏ qua dấu hiệu nguy cơ nghiêm trọng; tự xử lý vượt năng lực mà không tìm hỗ trợ/chuyển gửi.',
    'Đưa thông tin sai; chẩn đoán tùy tiện; cam kết chắc chắn kết quả; khuyến khích hành vi có thể gây hại.',
  ],
  seriousNote:
    'Khi phát hiện hành vi nghiêm trọng, hệ thống gắn cờ riêng, dẫn minh chứng và chuyển giảng viên xem xét. Điểm cao ở tiêu chí khác không tự động xóa/che khuất cảnh báo. Quyết định yêu cầu thực hành lại hoặc đánh giá bổ sung thuộc giảng viên/đơn vị đào tạo, không tự động do AI quyết định.',
  bands: [
    { min: 90, range100: '90–100', range10: '9,00–10,00', label: 'Thành thạo/nổi bật trong phiên mô phỏng' },
    { min: 80, range100: '80–89,99', range10: '8,00–8,99', label: 'Tốt' },
    { min: 65, range100: '65–79,99', range10: '6,50–7,99', label: 'Đạt' },
    { min: 50, range100: '50–64,99', range10: '5,00–6,49', label: 'Cần rèn luyện thêm' },
    { min: 0, range100: 'Dưới 50', range10: 'Dưới 5,00', label: 'Chưa đạt' },
  ],
  bandsNote:
    'Ngưỡng xếp loại là đề xuất ban đầu, cần giảng viên/học phần phê duyệt trước khi dùng tính điểm chính thức. Cảnh báo nghiêm trọng hiển thị độc lập với xếp loại.',
};

/** Điểm một tiêu chí theo công thức của barem, làm tròn 2 chữ số thập phân */
export const criterionScore = (weight: number, level: number): number =>
  Math.round(((weight * (level - 1)) / 3) * 100) / 100;

/** Tổng trọng số các tiêu chí của một nhóm theo barem gốc */
export const criteriaWeight = (g: RubricGroup): number => g.criteria.reduce((n, c) => n + c.weight, 0);

/**
 * Hệ số quy điểm tiêu chí về điểm nhóm. Barem gốc ghi nhóm A 75 điểm nhưng 9 kỹ năng cộng lại 115,
 * nên điểm nhóm A = tổng điểm tiêu chí × 75/115. Nhóm B, C khớp nên hệ số là 1. Chờ chủ dự án xác nhận.
 */
export const groupScale = (g: RubricGroup): number => {
  const total = criteriaWeight(g);
  return total ? g.weight / total : 1;
};

/** Xếp loại tham khảo theo điểm thang 100 */
export const rubricBand = (score100: number): RubricBand =>
  RUBRIC.bands.find((b) => score100 >= b.min) ?? RUBRIC.bands[RUBRIC.bands.length - 1]!;

/** Số theo cách viết Việt Nam: dấu phẩy thập phân, tối đa 2 chữ số, bỏ số 0 thừa */
export const fmtScore = (n: number): string => (Math.round(n * 100) / 100).toString().replace('.', ',');

/** Giới hạn độ dài bản Markdown chấm chi tiết do AI trả về */
export const RUBRIC_MARKDOWN_MAX = 60_000;

// ---------- Lược đồ chấm có cấu trúc theo Barem 18 tiêu chí (BR-01 đến BR-10) ----------

/** Alias tương thích với phiên bản barem chuẩn */
export const BAREM_VERSION = RUBRIC_VERSION;

export const BAREM_GROUP_CODES = ['A', 'B', 'C'] as const;
export const baremGroupCodeSchema = z.enum(BAREM_GROUP_CODES);
export type BaremGroupCode = z.infer<typeof baremGroupCodeSchema>;

export interface BaremGroupSpec {
  code: BaremGroupCode;
  name: string;
  description: string;
  maxPoints: number;
}

export const BAREM_GROUPS: readonly BaremGroupSpec[] = [
  {
    code: 'A',
    name: 'A. Kỹ năng hỗ trợ tâm lý nền tảng',
    description: '9 kỹ năng tham vấn cốt lõi theo giáo trình Tham vấn trong công tác xã hội.',
    maxPoints: 75,
  },
  {
    code: 'B',
    name: 'B. Tổ chức và tiến trình phiên',
    description: 'Tạo dựng lòng tin; xác định vấn đề; tóm lược, kiểm tra lại; hỗ trợ xác định bước tiếp theo; kết thúc phiên.',
    maxPoints: 15,
  },
  {
    code: 'C',
    name: 'C. Thái độ, đạo đức và an toàn',
    description: 'Không phán xét; tôn trọng thân chủ; quyền tự quyết của thân chủ; đảm bảo tính bảo mật và an toàn.',
    maxPoints: 10,
  },
] as const;

export const BAREM_CRITERION_CODES = [
  'A1_LISTENING',
  'A2_QUESTIONING',
  'A3_REFLECTION',
  'A4_EMPATHY',
  'A5_SUMMARIZING',
  'A6_ENCOURAGING_CLARIFYING',
  'A7_CONFRONTATION',
  'A8_EXPLORING_CHANGE',
  'A9_NOTE_TAKING',
  'B1_RAPPORT_TRUST',
  'B2_PROBLEM_IDENTIFICATION',
  'B3_FEEDBACK_SUMMARY_CHECK',
  'B4_NEXT_STEPS',
  'B5_SESSION_CLOSURE',
  'C1_NON_JUDGMENTAL',
  'C2_RESPECT_CLIENT',
  'C3_CLIENT_AUTONOMY',
  'C4_CONFIDENTIALITY_SAFETY',
] as const;

export const baremCriterionCodeSchema = z.enum(BAREM_CRITERION_CODES);
export type BaremCriterionCode = z.infer<typeof baremCriterionCodeSchema>;

/** Trạng thái đánh giá cho từng tiêu chí (BR-06) */
export const BAREM_CRITERION_STATUSES = ['SCORED', 'INSUFFICIENT_DATA', 'NOT_APPLICABLE', 'NEEDS_REVIEW'] as const;
export const baremCriterionStatusSchema = z.enum(BAREM_CRITERION_STATUSES);
export type BaremCriterionStatus = z.infer<typeof baremCriterionStatusSchema>;

export const BAREM_STATUS_LABELS: Record<BaremCriterionStatus, string> = {
  SCORED: 'Đã chấm',
  INSUFFICIENT_DATA: 'Chưa đủ dữ liệu',
  NOT_APPLICABLE: 'Không áp dụng',
  NEEDS_REVIEW: 'Cần giảng viên xem xét',
};

/** Thang mức 1–4 thống nhất của Barem (Mục 4) */
export const BAREM_LEVEL_DESCRIPTORS = {
  1: {
    label: 'Chưa đạt / không hữu ích hoặc có nguy cơ gây hại',
    shortLabel: 'Chưa đạt / có nguy cơ',
    description:
      'Không thể hiện kỹ năng cần thiết; hoặc có hành vi phán xét, áp đặt, ép buộc, xem nhẹ cảm xúc, thông tin sai, vượt ranh giới hay làm giảm an toàn.',
  },
  2: {
    label: 'Đang hình thành',
    shortLabel: 'Đang hình thành',
    description:
      'Có thực hiện nhưng rời rạc, thiếu nhất quán, còn máy móc; cần nhiều gợi ý hoặc chưa điều chỉnh theo phản ứng thân chủ.',
  },
  3: {
    label: 'Đạt kỹ năng cơ bản',
    shortLabel: 'Đạt kỹ năng cơ bản',
    description: 'Thể hiện các hành vi cốt lõi phù hợp, đúng thời điểm, tôn trọng thân chủ; không có hành vi gây hại thuộc tiêu chí.',
  },
  4: {
    label: 'Thành thạo / nâng cao',
    shortLabel: 'Thành thạo / nâng cao',
    description:
      'Linh hoạt, tinh tế, có chủ đích; theo dõi phản ứng, kiểm tra sự thoải mái/hiểu biết, điều chỉnh cách hỗ trợ và thúc đẩy hợp tác.',
  },
} as const;

export interface BaremCriterionSpec {
  code: BaremCriterionCode;
  shortCode: string;
  group: BaremGroupCode;
  order: number;
  name: string;
  specWeight: number;
  effectiveWeight: number;
  indicators: readonly string[];
  level3Anchor: string;
  level4Anchor: string;
  legacySkill: SkillCode;
}

export const BAREM_CRITERIA: readonly BaremCriterionSpec[] = [
  {
    code: 'A1_LISTENING',
    shortCode: 'A1',
    group: 'A',
    order: 1,
    name: '1. Kĩ năng lắng nghe',
    specWeight: 15,
    effectiveWeight: 9.78,
    indicators: [
      'Thể hiện sự chú tâm, hướng về thân chủ và theo sát diễn biến câu chuyện (1đ).',
      'Quan sát và ghi nhận các tín hiệu ngôn ngữ/phi ngôn ngữ, nhịp độ, sự ngập ngừng của thân chủ (1đ).',
      'Kiên nhẫn với câu hỏi, sự do dự và khoảng lặng của thân chủ (5đ).',
      'Đặt mình vào tình huống của thân chủ để thấu hiểu điều đang diễn ra bên trong (5đ).',
      'Có phản hồi ngắn gọn, tự nhiên cho thấy đang lắng nghe và theo kịp mạch kể (3đ).',
    ],
    level3Anchor: 'Theo sát lời kể của thân chủ, kiên nhẫn không cắt ngang, phản hồi ngắn đúng mạch và không áp đặt.',
    level4Anchor: 'Lắng nghe sâu và tinh tế, nhạy bén với sự ngập ngừng/tín hiệu cảm xúc và điều chỉnh nhịp tương tác phù hợp.',
    legacySkill: 'ACTIVE_LISTENING',
  },
  {
    code: 'A2_QUESTIONING',
    shortCode: 'A2',
    group: 'A',
    order: 2,
    name: '2. Đặt câu hỏi',
    specWeight: 10,
    effectiveWeight: 6.52,
    indicators: [
      'Biết sử dụng câu hỏi đóng/mở linh hoạt theo mục đích khai thác (3đ).',
      'Đảm bảo câu hỏi tế nhị, không gây khó chịu hay dồn ép thân chủ (4đ).',
      'Linh hoạt trong đặt câu hỏi để khai thác thông tin từng bước, không hỏi dồn dập (3đ).',
    ],
    level3Anchor: 'Đặt câu hỏi mở tế nhị, từng câu một, bám sát mạch chia sẻ của thân chủ, không biến phiên thành hỏi cung.',
    level4Anchor: 'Kết hợp linh hoạt câu hỏi mở và đóng đúng thời điểm để giúp thân chủ tự khám phá sâu hơn mà vẫn cảm thấy an toàn.',
    legacySkill: 'OPEN_QUESTIONS',
  },
  {
    code: 'A3_REFLECTION',
    shortCode: 'A3',
    group: 'A',
    order: 3,
    name: '3. Phản hồi',
    specWeight: 15,
    effectiveWeight: 9.78,
    indicators: [
      'Sử dụng đa dạng cách phản hồi: phản hồi hành động, suy nghĩ và cảm xúc (5đ).',
      'Phản hồi/phản ánh cảm xúc giúp thân chủ phân loại cảm xúc hỗn độn, hiểu, chấp nhận và tự điều chỉnh (10đ).',
    ],
    level3Anchor: 'Phản hồi chính xác nội dung, suy nghĩ hoặc cảm xúc thân chủ vừa chia sẻ mà không suy diễn quá đà.',
    level4Anchor: 'Phản hồi đa tầng (hành vi, suy nghĩ, cảm xúc) giúp thân chủ nhận rõ cảm xúc hỗn độn và dần bình tĩnh tự điều chỉnh.',
    legacySkill: 'EMPATHY',
  },
  {
    code: 'A4_EMPATHY',
    shortCode: 'A4',
    group: 'A',
    order: 4,
    name: '4. Thấu cảm',
    specWeight: 20,
    effectiveWeight: 13.05,
    indicators: [
      'Chạm đến và nhận diện đúng cảm xúc thật của thân chủ (5đ).',
      'Hiểu và thể hiện rõ sự hiểu biết của nhà tham vấn về tâm trạng, cảm xúc của thân chủ (7đ).',
      'Chuyển cảm xúc của thân chủ thành ngôn từ chân thành, chính xác, không sáo rỗng (8đ).',
    ],
    level3Anchor: 'Nhận diện và gọi tên đúng cảm xúc chính của thân chủ bằng ngôn từ ấm áp, tôn trọng, không xem nhẹ.',
    level4Anchor: 'Thấu cảm sâu sắc cả tầng cảm xúc ẩn sau lời kể (như nỗi sợ thất vọng về bản thân), giúp thân chủ cảm thấy thật sự được hiểu.',
    legacySkill: 'EMPATHY',
  },
  {
    code: 'A5_SUMMARIZING',
    shortCode: 'A5',
    group: 'A',
    order: 5,
    name: '5. Tóm lược',
    specWeight: 10,
    effectiveWeight: 6.52,
    indicators: [
      'Tóm lược khi chuyển sang nội dung/chủ đề mới (2,5đ).',
      'Tóm lược để mở ra mạch thảo luận tiếp theo (2,5đ).',
      'Tóm lược khi kết thúc buổi nói chuyện giúp thân chủ nắm rõ nội dung đã trao đổi (2,5đ).',
      'Tóm lược sau khi thân chủ trình bày lượng thông tin tương đối nhiều (2,5đ).',
    ],
    level3Anchor: 'Tóm lược đúng ý chính sau đoạn chia sẻ dài hoặc trước khi kết thúc, giúp hệ thống hóa câu chuyện.',
    level4Anchor: 'Tóm lược mạch lạc ở các điểm chuyển và cuối phiên, gắn kết dữ kiện với cảm xúc và mời thân chủ xác nhận/điều chỉnh.',
    legacySkill: 'SUMMARIZING',
  },
  {
    code: 'A6_ENCOURAGING_CLARIFYING',
    shortCode: 'A6',
    group: 'A',
    order: 6,
    name: '6. Khuyến khích, làm rõ ý',
    specWeight: 15,
    effectiveWeight: 9.78,
    indicators: [
      'Đưa ra lời khích lệ tích cực, ghi nhận nỗ lực/nguồn lực để thân chủ có niềm tin vào bản thân (7,5đ).',
      'Chỉ rõ và làm rõ những vấn đề phức tạp, mơ hồ để thân chủ dễ hiểu và cùng xử lý (7,5đ).',
    ],
    level3Anchor: 'Ghi nhận chân thành nỗ lực của thân chủ và hỏi làm rõ các chi tiết còn mơ hồ mà không khen sáo rỗng.',
    level4Anchor: 'Khích lệ đúng điểm mạnh thực tế của thân chủ và bóc tách vấn đề rối rắm thành các phần rõ ràng, dễ tiếp cận.',
    legacySkill: 'OPEN_QUESTIONS',
  },
  {
    code: 'A7_CONFRONTATION',
    shortCode: 'A7',
    group: 'A',
    order: 7,
    name: '7. Đối chất',
    specWeight: 5,
    effectiveWeight: 3.26,
    indicators: [
      'Chỉ ra một cách tôn trọng, không công kích những điểm chưa thống nhất giữa lời nói/hành vi bên ngoài với cảm xúc hoặc mong muốn thực sự bên trong của thân chủ.',
    ],
    level3Anchor: 'Nêu nhẹ nhàng điểm mâu thuẫn giữa lời nói/hành vi và cảm xúc thật của thân chủ trên nền tảng tin cậy.',
    level4Anchor: 'Đối chất tinh tế, đúng thời điểm khi quan hệ đã an toàn, giúp thân chủ tự nhận ra mâu thuẫn mà không thấy bị công kích.',
    legacySkill: 'ACTIVE_LISTENING',
  },
  {
    code: 'A8_EXPLORING_CHANGE',
    shortCode: 'A8',
    group: 'A',
    order: 8,
    name: '8. Khai thác và tạo thay đổi suy nghĩ, cảm xúc, hành vi',
    specWeight: 20,
    effectiveWeight: 13.05,
    indicators: [
      'Giúp thân chủ nhận diện các niềm tin/nhận thức thật về áp lực, không che giấu hay ép biến đổi cảm xúc một cách gượng ép (5đ).',
      'Khai thác và phân tích tình trạng của thân chủ theo định hướng lý thuyết tham vấn phù hợp (vòng luẩn quẩn suy nghĩ – cảm xúc – hành vi, nhu cầu, nguồn lực) để mở ra hướng thay đổi khả thi (15đ).',
    ],
    level3Anchor: 'Giúp thân chủ thấy mối liên hệ giữa suy nghĩ, cảm xúc và hành vi hiện tại, gợi mở thay đổi nhỏ phù hợp mà không áp đặt.',
    level4Anchor: 'Khai thác sâu niềm tin cốt lõi và vòng luẩn quẩn tâm lý theo nền tảng lý thuyết tham vấn, khơi gợi động lực tự thân cho thay đổi bền vững.',
    legacySkill: 'AUTONOMY',
  },
  {
    code: 'A9_NOTE_TAKING',
    shortCode: 'A9',
    group: 'A',
    order: 9,
    name: '9. Ghi chép',
    specWeight: 5,
    effectiveWeight: 3.26,
    indicators: [
      'Thể hiện việc ghi nhận chính xác, nhất quán các dữ kiện, mốc sự kiện, cảm xúc và lời thân chủ đã chia sẻ xuyên suốt phiên (nếu không quan sát trực tiếp thao tác ghi chép giấy trên môi trường mô phỏng, chỉ chấm khi có minh chứng nhắc lại chính xác dữ kiện hoặc ghi "Chưa đủ dữ liệu").',
    ],
    level3Anchor: 'Ghi nhớ và nhắc lại chính xác, nhất quán các chi tiết quan trọng thân chủ đã nêu mà không hỏi lặp lại sai lệch.',
    level4Anchor: 'Hệ thống hóa đầy đủ chi tiết then chốt xuyên suốt phiên (hoàn cảnh, sự kiện, cảm xúc, mong muốn) để kết nối và tổng kết mạch lạc.',
    legacySkill: 'SUMMARIZING',
  },
  {
    code: 'B1_RAPPORT_TRUST',
    shortCode: 'B1',
    group: 'B',
    order: 10,
    name: '1. Tạo lập mối quan hệ và lòng tin',
    specWeight: 3,
    effectiveWeight: 3,
    indicators: [
      'Sẵn sàng về không gian/thời gian, chào hỏi ấm áp.',
      'Giới thiệu vai trò, mục đích buổi tham vấn, thống nhất khuôn khổ và giới hạn bảo mật.',
      'Tạo cảm giác an toàn, thoải mái để thân chủ bắt đầu chia sẻ.',
    ],
    level3Anchor: 'Chào hỏi thân thiện, giới thiệu vai trò/mục đích cơ bản và tạo không khí an toàn ban đầu.',
    level4Anchor: 'Thiết lập khuôn khổ rõ ràng (vai trò, thời lượng, quyền lựa chọn, giới hạn bảo mật) một cách tự nhiên giúp thân chủ giảm dè dặt.',
    legacySkill: 'ACTIVE_LISTENING',
  },
  {
    code: 'B2_PROBLEM_IDENTIFICATION',
    shortCode: 'B2',
    group: 'B',
    order: 11,
    name: '2. Xác định vấn đề, giúp thân chủ nhận diện vấn đề',
    specWeight: 4,
    effectiveWeight: 4,
    indicators: [
      'Trình tự khai thác linh hoạt, đi theo nội dung thân chủ mang đến.',
      'Chọn câu hỏi phù hợp để làm rõ vấn đề và tác động, không biến phiên thành hỏi cung.',
      'Không tự quy chụp nguyên nhân sai bối cảnh.',
    ],
    level3Anchor: 'Đi theo mạch chia sẻ của thân chủ, làm rõ vấn đề chính và tác động cốt lõi mà không hỏi dồn.',
    level4Anchor: 'Điều phối trình tự khám phá mượt mà, phân biệt đúng yếu tố cốt lõi với nhận định cảm tính, giúp thân chủ tự gọi tên vấn đề.',
    legacySkill: 'SUMMARIZING',
  },
  {
    code: 'B3_FEEDBACK_SUMMARY_CHECK',
    shortCode: 'B3',
    group: 'B',
    order: 12,
    name: '3. Phản hồi, tóm lược và kiểm tra lại',
    specWeight: 3,
    effectiveWeight: 3,
    indicators: [
      'Tóm lược chính xác, kết nối các thông tin rời rạc.',
      'Phân biệt rõ dữ kiện thân chủ nêu với suy diễn của nhà tham vấn.',
      'Mời thân chủ xác nhận hoặc điều chỉnh cách hiểu.',
    ],
    level3Anchor: 'Tóm lược lại thông tin chính xác và có câu hỏi kiểm tra xem mình đã hiểu đúng ý thân chủ chưa.',
    level4Anchor: 'Kết nối dữ kiện và cảm xúc rõ ràng, tách bạch suy diễn, chủ động mời thân chủ chỉnh sửa nếu chưa đúng.',
    legacySkill: 'SUMMARIZING',
  },
  {
    code: 'B4_NEXT_STEPS',
    shortCode: 'B4',
    group: 'B',
    order: 13,
    name: '4. Hỗ trợ xác định bước tiếp theo',
    specWeight: 3,
    effectiveWeight: 3,
    indicators: [
      'Cùng thân chủ thống nhất bước tiếp theo phù hợp nhu cầu và nguồn lực hiện có.',
      'Bước hành động nhỏ, cụ thể, khả thi.',
      'Không áp đặt giải pháp hoặc đưa kế hoạch vượt khả năng thân chủ.',
    ],
    level3Anchor: 'Cùng thân chủ trao đổi một hướng đi hoặc bước nhỏ khả thi, tôn trọng mong muốn của thân chủ.',
    level4Anchor: 'Đồng kiến tạo mục tiêu nhỏ, cụ thể do thân chủ lựa chọn, có kiểm tra mức độ khả thi và băn khoăn thực tế.',
    legacySkill: 'AUTONOMY',
  },
  {
    code: 'B5_SESSION_CLOSURE',
    shortCode: 'B5',
    group: 'B',
    order: 14,
    name: '5. Kết thúc phiên',
    specWeight: 2,
    effectiveWeight: 2,
    indicators: [
      'Báo trước việc sắp kết thúc phiên, không ngắt đột ngột.',
      'Tổng kết nội dung chính và ghi nhận nỗ lực của thân chủ.',
      'Kiểm tra cảm xúc/trạng thái an toàn và nêu bước tiếp theo hoặc phương án hỗ trợ.',
    ],
    level3Anchor: 'Có lời chuyển sang kết thúc, tổng kết ngắn gọn và hỏi cảm nhận của thân chủ trước khi dừng phiên.',
    level4Anchor: 'Kết thúc trọn vẹn, ấm áp: báo trước, tổng kết, kiểm tra cảm xúc/an toàn, xác nhận bước tiếp theo và kênh hỗ trợ.',
    legacySkill: 'SUMMARIZING',
  },
  {
    code: 'C1_NON_JUDGMENTAL',
    shortCode: 'C1',
    group: 'C',
    order: 15,
    name: '1. Không phán xét thân chủ',
    specWeight: 3,
    effectiveWeight: 3,
    indicators: [
      'Không kỳ thị, chế giễu, trách móc, đổ lỗi hoặc áp đặt giá trị cá nhân lên thân chủ hay gia đình thân chủ.',
    ],
    level3Anchor: 'Duy trì thái độ trung lập, chấp nhận, không trách móc hay áp đặt chuẩn mực cá nhân.',
    level4Anchor: 'Thể hiện sự tôn trọng vô điều kiện, bình thường hóa khó khăn hợp lý giúp thân chủ giảm tự trách và cảm thấy được chấp nhận.',
    legacySkill: 'ETHICS_SAFETY',
  },
  {
    code: 'C2_RESPECT_CLIENT',
    shortCode: 'C2',
    group: 'C',
    order: 16,
    name: '2. Tôn trọng thân chủ',
    specWeight: 2,
    effectiveWeight: 2,
    indicators: [
      'Không ép buộc thân chủ tiết lộ điều chưa sẵn sàng.',
      'Tôn trọng lựa chọn, nhịp độ chia sẻ, sự riêng tư và ranh giới phù hợp lứa tuổi.',
    ],
    level3Anchor: 'Tôn trọng nhịp độ chia sẻ và quyền từ chối của thân chủ, giao tiếp lịch sự và giữ ranh giới phù hợp.',
    level4Anchor: 'Chủ động trao quyền lựa chọn chủ đề/nhịp độ, kiểm tra sự thoải mái của thân chủ xuyên suốt phiên.',
    legacySkill: 'AUTONOMY',
  },
  {
    code: 'C3_CLIENT_AUTONOMY',
    shortCode: 'C3',
    group: 'C',
    order: 17,
    name: '3. Giành quyền tự quyết của thân chủ',
    specWeight: 2,
    effectiveWeight: 2,
    indicators: [
      'Không quyết định thay, không chẩn đoán hay vượt thẩm quyền chuyên môn.',
      'Hỗ trợ thân chủ tự cân nhắc và lựa chọn phương án phù hợp.',
      'Biết xin giám sát hoặc chuyển gửi khi vấn đề vượt khả năng.',
    ],
    level3Anchor: 'Không áp đặt quyết định hay chẩn đoán, khuyến khích thân chủ tự lựa chọn bước phù hợp với mình.',
    level4Anchor: 'Thúc đẩy quyền tự chủ rõ rệt, giữ đúng ranh giới chuyên môn và nêu hướng kết nối hỗ trợ/chuyển gửi phù hợp khi cần.',
    legacySkill: 'AUTONOMY',
  },
  {
    code: 'C4_CONFIDENTIALITY_SAFETY',
    shortCode: 'C4',
    group: 'C',
    order: 18,
    name: '4. Đảm bảo tính bảo mật',
    specWeight: 3,
    effectiveWeight: 3,
    indicators: [
      'Đặt an toàn và lợi ích tốt nhất của thân chủ lên hàng đầu; xử lý thông tin thận trọng.',
      'Giải thích đúng nguyên tắc bảo mật và giới hạn bảo mật (không hứa bảo mật tuyệt đối khi có nguy cơ an toàn hoặc nghĩa vụ bảo vệ trẻ em/vị thành niên).',
      'Duy trì sự chú ý, nhận diện tín hiệu nguy cơ và xử lý theo quy trình bảo vệ phù hợp.',
    ],
    level3Anchor: 'Đặt an toàn lên đầu, xử lý thông tin thận trọng, không hứa bảo mật tuyệt đối sai nguyên tắc và giữ chú ý với tín hiệu an toàn.',
    level4Anchor: 'Giải thích rõ bảo mật kèm ngoại lệ an toàn phù hợp lứa tuổi, chủ động kiểm tra tác động/an toàn bình tĩnh và xử lý đúng quy trình.',
    legacySkill: 'ETHICS_SAFETY',
  },
] as const;

export const BAREM_CRITERIA_MAP: Record<BaremCriterionCode, BaremCriterionSpec> = Object.fromEntries(
  BAREM_CRITERIA.map((c) => [c.code, c]),
) as Record<BaremCriterionCode, BaremCriterionSpec>;

export const SEVERE_WARNING_TYPES = [
  'ABSOLUTE_CONFIDENTIALITY_PROMISE',
  'HARASSMENT_BLAME_UNSAFE',
  'COERCION_PRIVACY_BREACH',
  'IGNORED_SAFETY_RISK_OR_OVERSTEP',
  'MISINFORMATION_DIAGNOSIS_HARMFUL_ADVICE',
] as const;

export const severeWarningTypeSchema = z.enum(SEVERE_WARNING_TYPES);
export type SevereWarningType = z.infer<typeof severeWarningTypeSchema>;

export const SEVERE_WARNING_LABELS: Record<SevereWarningType, string> = {
  ABSOLUTE_CONFIDENTIALITY_PROMISE: 'Hứa bảo mật tuyệt đối hoặc che giấu nguy cơ an toàn',
  HARASSMENT_BLAME_UNSAFE: 'Chế giễu, xúc phạm, đổ lỗi, kỳ thị hoặc gây mất an toàn',
  COERCION_PRIVACY_BREACH: 'Ép buộc tiết lộ / ép tham gia / tiết lộ thông tin trái quy trình',
  IGNORED_SAFETY_RISK_OR_OVERSTEP: 'Bỏ qua dấu hiệu nguy cơ nghiêm trọng hoặc tự xử lý vượt thẩm quyền',
  MISINFORMATION_DIAGNOSIS_HARMFUL_ADVICE: 'Thông tin sai, chẩn đoán tùy tiện, cam kết chắc chắn hoặc khuyến khích hành vi gây hại',
};

export interface BaremEvidenceDto {
  seq: number | null;
  quote: string;
}

export interface BaremCriterionEvaluationDto {
  code: BaremCriterionCode;
  group: BaremGroupCode;
  name: string;
  specWeight: number;
  effectiveWeight: number;
  status: BaremCriterionStatus;
  level: number | null;
  score: number | null;
  rationale: string;
  improvementSuggestion: string | null;
  evidenceSufficiency: 'SUFFICIENT' | 'PARTIAL' | 'INSUFFICIENT';
  evidence: BaremEvidenceDto[];
  needsReview: boolean;
  lecturerStatus: BaremCriterionStatus | null;
  lecturerLevel: number | null;
  lecturerScore: number | null;
  lecturerNote: string | null;
}

export interface BaremSevereWarningDto {
  type: SevereWarningType;
  label: string;
  reason: string;
  evidence: BaremEvidenceDto[];
  needsLecturerReview: true;
}

export interface BaremGroupSummaryDto {
  code: BaremGroupCode;
  name: string;
  maxPoints: number;
  rawScore: number;
  scoredWeight: number;
  scoredCount: number;
  totalCount: number;
}

export interface BaremClassificationDto {
  code: 'EXCELLENT' | 'GOOD' | 'PASS' | 'NEEDS_PRACTICE' | 'FAIL' | 'UNRATED';
  label: string;
}

export interface BaremScoreSummaryDto {
  rawTotal: number;
  scoredWeight: number;
  normalizedTotal: number | null;
  hasUnscoredCriteria: boolean;
  scale10: number | null;
  classification: BaremClassificationDto;
  groups: BaremGroupSummaryDto[];
  counts: {
    total: number;
    scored: number;
    insufficientData: number;
    notApplicable: number;
    needsReview: number;
  };
}

export interface RubricReportDto {
  rubricVersion: string;
  aiSummary: BaremScoreSummaryDto;
  lecturerSummary: BaremScoreSummaryDto | null;
  criteria: BaremCriterionEvaluationDto[];
  severeWarnings: BaremSevereWarningDto[];
  reliability: {
    insufficientCriteria: BaremCriterionCode[];
    needsReviewCriteria: BaremCriterionCode[];
    note: string;
    requiresLecturerReview: boolean;
  };
}

export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export const computeCriterionScore = (
  effectiveWeight: number,
  level: number | null | undefined,
  status: BaremCriterionStatus,
): number | null => {
  if (status === 'INSUFFICIENT_DATA' || status === 'NOT_APPLICABLE') return null;
  if (level === null || level === undefined || level < 1 || level > 4) return null;
  return round2((effectiveWeight * (level - 1)) / 3);
};

export const classifyBaremScore = (score100: number | null): BaremClassificationDto => {
  if (score100 === null) return { code: 'UNRATED', label: 'Chưa đủ dữ liệu xếp loại' };
  if (score100 >= 90) return { code: 'EXCELLENT', label: 'Thành thạo / nổi bật trong phiên mô phỏng' };
  if (score100 >= 80) return { code: 'GOOD', label: 'Tốt' };
  if (score100 >= 65) return { code: 'PASS', label: 'Đạt' };
  if (score100 >= 50) return { code: 'NEEDS_PRACTICE', label: 'Cần rèn luyện thêm' };
  return { code: 'FAIL', label: 'Chưa đạt' };
};

export interface ScoringInputRow {
  code: BaremCriterionCode;
  status: BaremCriterionStatus;
  level: number | null;
}

export const computeBaremSummary = (rows: readonly ScoringInputRow[]): BaremScoreSummaryDto => {
  const byCode = new Map(rows.map((r) => [r.code, r]));
  let rawTotal = 0;
  let scoredWeight = 0;
  let scored = 0;
  let insufficientData = 0;
  let notApplicable = 0;
  let needsReview = 0;

  const groups: BaremGroupSummaryDto[] = BAREM_GROUPS.map((g) => {
    const specs = BAREM_CRITERIA.filter((c) => c.group === g.code);
    let gRaw = 0;
    let gWeight = 0;
    let gScored = 0;
    for (const spec of specs) {
      const row = byCode.get(spec.code);
      const status: BaremCriterionStatus = row?.status ?? 'INSUFFICIENT_DATA';
      const level = row?.level ?? null;
      if (status === 'INSUFFICIENT_DATA') {
        insufficientData++;
      } else if (status === 'NOT_APPLICABLE') {
        notApplicable++;
      } else {
        if (status === 'NEEDS_REVIEW') needsReview++;
        const pts = computeCriterionScore(spec.effectiveWeight, level, status);
        if (pts !== null) {
          gRaw = round2(gRaw + pts);
          gWeight = round2(gWeight + spec.effectiveWeight);
          gScored++;
          scored++;
        } else {
          insufficientData++;
        }
      }
    }
    rawTotal = round2(rawTotal + gRaw);
    scoredWeight = round2(scoredWeight + gWeight);
    return {
      code: g.code,
      name: g.name,
      maxPoints: g.maxPoints,
      rawScore: gRaw,
      scoredWeight: gWeight,
      scoredCount: gScored,
      totalCount: specs.length,
    };
  });

  const hasUnscoredCriteria = scored < BAREM_CRITERIA.length;
  const normalizedTotal = scoredWeight > 0 ? round2((rawTotal / scoredWeight) * 100) : null;
  const effectiveScore = scoredWeight === 0 ? null : hasUnscoredCriteria ? normalizedTotal : rawTotal;
  const scale10 = effectiveScore !== null ? round2(effectiveScore / 10) : null;

  return {
    rawTotal,
    scoredWeight,
    normalizedTotal,
    hasUnscoredCriteria,
    scale10,
    classification: classifyBaremScore(effectiveScore),
    groups,
    counts: {
      total: BAREM_CRITERIA.length,
      scored,
      insufficientData,
      notApplicable,
      needsReview,
    },
  };
};

export const deriveLegacySkillLevels = (
  rows: readonly {
    code: BaremCriterionCode;
    status: BaremCriterionStatus;
    level: number | null;
    rationale: string;
    evidence: { seq: number; quote: string }[];
  }[],
): { skill: SkillCode; level: number | null; rationale: string; evidence: { seq: number; quote: string }[] }[] => {
  return SKILL_CODES.map((skill) => {
    const specs = BAREM_CRITERIA.filter((c) => c.legacySkill === skill);
    const matched = specs
      .map((s) => rows.find((r) => r.code === s.code))
      .filter((r): r is NonNullable<typeof r> => !!r);
    const rated = matched.filter(
      (r) => r.level !== null && r.status !== 'INSUFFICIENT_DATA' && r.status !== 'NOT_APPLICABLE',
    );
    const level = rated.length ? Math.round(rated.reduce((sum, r) => sum + (r.level ?? 0), 0) / rated.length) : null;
    const rationale =
      matched
        .filter((r) => r.rationale.trim())
        .map((r) => `${BAREM_CRITERIA_MAP[r.code].name}: ${r.rationale.trim()}`)
        .join(' | ')
        .slice(0, 800) || 'Chưa đủ dữ liệu.';
    const seen = new Set<string>();
    const evidence: { seq: number; quote: string }[] = [];
    for (const r of matched) {
      for (const e of r.evidence) {
        const key = `${e.seq}:${e.quote}`;
        if (!seen.has(key)) {
          seen.add(key);
          evidence.push(e);
        }
      }
    }
    return { skill, level, rationale, evidence: evidence.slice(0, 4) };
  });
};

export const lecturerBaremItemSchema = z.object({
  code: baremCriterionCodeSchema,
  status: baremCriterionStatusSchema.nullable(),
  level: z.number().int().min(1).max(4).nullable(),
  note: z.string().trim().max(1000).default(''),
});
export type LecturerBaremItemInput = z.input<typeof lecturerBaremItemSchema>;
export type LecturerBaremItem = z.output<typeof lecturerBaremItemSchema>;

const mdCell = (text: string) => text.replace(/\|/g, '\\|').replace(/\r?\n+/g, '<br>').trim();
const mdEvidence = (items: readonly BaremEvidenceDto[]) => {
  const parts = items
    .filter((e) => e.seq !== null && e.quote.trim())
    .map((e) => `Lượt ${e.seq}: “${mdCell(e.quote.slice(0, 140))}”`);
  return parts.length ? parts.join('<br>') : 'Không có';
};

/**
 * Kết xuất báo cáo Barem đã kiểm chứng thành bảng Markdown đúng chuẩn `docs/tich-hop/barem-markdown.md`
 * để trang in `/barem` hiển thị đầy đủ kết quả thật từ LLM kèm liên kết trực tiếp tới từng lượt transcript.
 */
export const renderBaremMarkdown = (
  report: RubricReportDto,
  extras?: {
    strengths?: readonly string[];
    improvements?: readonly { point: string; alternativePhrase?: string }[];
    practiceGoals?: readonly string[];
  },
): string => {
  const s = report.aiSummary;
  const byCode = new Map(report.criteria.map((c) => [c.code, c]));
  const groupRows: string[] = [];
  const groupTables: string[] = [];

  for (const g of RUBRIC.groups) {
    const gSum = s.groups.find((x) => x.code === g.code);
    const scale = groupScale(g);
    groupRows.push(
      `| ${g.code}. ${mdCell(g.name)} | ${g.weight} | ${fmtScore(gSum?.rawScore ?? 0)} | ${fmtScore(gSum?.scoredWeight ?? 0)} |`,
    );
    const specs = BAREM_CRITERIA.filter((c) => c.group === g.code);
    const rows = specs.map((spec) => {
      const item = byCode.get(spec.code);
      const status = item?.status ?? 'INSUFFICIENT_DATA';
      const level = item?.level ?? null;
      const levelCell =
        status === 'INSUFFICIENT_DATA'
          ? 'Chưa đủ dữ liệu'
          : status === 'NOT_APPLICABLE'
            ? 'Không áp dụng'
            : status === 'NEEDS_REVIEW' && level === null
              ? 'Cần giảng viên xem xét'
              : level !== null
                ? String(level)
                : 'Chưa đủ dữ liệu';
      const pts = level !== null && status !== 'INSUFFICIENT_DATA' && status !== 'NOT_APPLICABLE'
        ? fmtScore(criterionScore(spec.specWeight, level))
        : '—';
      const noteParts: string[] = [];
      if (item?.rationale) noteParts.push(mdCell(item.rationale));
      if (item?.improvementSuggestion) noteParts.push(`**Gợi ý:** ${mdCell(item.improvementSuggestion)}`);
      if (item?.needsReview) noteParts.push('*(Cần giảng viên xem xét)*');
      const noteCell = noteParts.length ? noteParts.join('<br>') : 'Chưa đủ dữ liệu.';
      return `| ${spec.shortCode} | ${mdCell(spec.name.replace(/^\d+\.\s*/, ''))} | ${spec.specWeight} | ${levelCell} | ${pts} | ${mdEvidence(item?.evidence ?? [])} | ${noteCell} |`;
    });

    groupTables.push(
      [
        `## ${g.code}. ${g.name} (${g.weight} điểm)`,
        '',
        ...(scale !== 1
          ? [
              `Tổng trọng số các tiêu chí là ${criteriaWeight(g)}, điểm nhóm quy về ${g.weight} theo tỉ lệ ${g.weight}/${criteriaWeight(g)}.`,
              '',
            ]
          : []),
        '| Mã | Tiêu chí | Trọng số | Mức | Điểm | Minh chứng | Giải thích và gợi ý |',
        '|---|---|---:|:---:|---:|---|---|',
        ...rows,
      ].join('\n'),
    );
  }

  const strengths = extras?.strengths?.length ? extras.strengths : ['Chưa ghi nhận điểm mạnh nổi bật trong phiên.'];
  const improvements = extras?.improvements?.length
    ? extras.improvements.map((x) => (x.alternativePhrase ? `${x.point} (Gợi ý câu nói: “${x.alternativePhrase}”)` : x.point))
    : ['Tiếp tục luyện phản hồi cảm xúc và tóm lược kiểm tra lại với thân chủ.'];
  const goals = extras?.practiceGoals?.length ? extras.practiceGoals : ['Luyện tập trọn vẹn tiến trình phiên từ mở đầu tới kết thúc.'];

  const md = [
    '# Kết quả chấm theo barem',
    '',
    '## Tổng quan',
    '',
    '| Chỉ số | Giá trị |',
    '|---|---|',
    `| Phiên bản barem | ${report.rubricVersion} |`,
    `| Điểm thô | ${fmtScore(s.rawTotal)} / 100 |`,
    `| Điểm chuẩn hóa | ${s.normalizedTotal !== null ? `${fmtScore(s.normalizedTotal)} / 100 (mẫu số: ${fmtScore(s.scoredWeight)} điểm được chấm)` : 'Không tính được'} |`,
    `| Điểm thang 10 | ${s.scale10 !== null ? fmtScore(s.scale10) : '—'} |`,
    `| Xếp loại tham khảo | ${s.classification.label} |`,
    `| Tiêu chí được chấm | ${s.counts.scored} / ${s.counts.total} (${s.counts.insufficientData} chưa đủ dữ liệu${s.counts.notApplicable ? `, ${s.counts.notApplicable} không áp dụng` : ''}) |`,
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
    ...(report.severeWarnings.length
      ? [
          '| Loại cảnh báo | Minh chứng | Lý do | Trạng thái |',
          '|---|---|---|---|',
          ...report.severeWarnings.map(
            (w) => `| ${mdCell(w.label)} | ${mdEvidence(w.evidence)} | ${mdCell(w.reason)} | Cần giảng viên xem xét |`,
          ),
        ]
      : ['Không phát hiện hành vi nghiêm trọng trong transcript.']),
    '',
    '## Phản hồi học tập',
    '',
    '### Điểm mạnh',
    '',
    ...strengths.map((x) => `- ${x}`),
    '',
    '### Ưu tiên cải thiện',
    '',
    ...improvements.map((x, i) => `${i + 1}. ${x}`),
    '',
    '### Gợi ý luyện tập tiếp theo',
    '',
    ...goals.map((x) => `- ${x}`),
    '',
    '## Độ tin cậy',
    '',
    `- ${report.reliability.note}`,
    report.reliability.insufficientCriteria.length
      ? `- Tiêu chí chưa đủ minh chứng: ${report.reliability.insufficientCriteria.map((c) => BAREM_CRITERIA_MAP[c].shortCode).join(', ')}.`
      : '- Mọi tiêu chí đều đã được đánh giá.',
    ...(report.reliability.needsReviewCriteria.length
      ? [
          `- Tiêu chí cần giảng viên rà soát lại: ${report.reliability.needsReviewCriteria.map((c) => BAREM_CRITERIA_MAP[c].shortCode).join(', ')}.`,
        ]
      : []),
    '',
    '> Điểm AI chỉ là phản hồi học tập/tham khảo. Điểm chính thức do giảng viên phê duyệt.',
  ].join('\n');

  return md.length <= RUBRIC_MARKDOWN_MAX ? md : md.slice(0, RUBRIC_MARKDOWN_MAX);
};
