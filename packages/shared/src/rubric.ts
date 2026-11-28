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
