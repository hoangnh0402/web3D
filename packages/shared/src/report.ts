import { z } from 'zod';
import type { Activity, CounterpartRole, SkillCode } from './domain.js';
import type { RubricReportDto } from './rubric.js';

export type AssessmentStatus = 'PENDING' | 'PROCESSING' | 'READY' | 'FAILED';

export interface EvidenceDto {
  seq: number | null;
  quote: string;
}

export interface SkillScoreDto {
  skill: SkillCode;
  /** 1 đến 4. null là chưa đủ dữ liệu (FR-RPT-04) */
  level: number | null;
  rationale: string | null;
  /** Dẫn chứng đã đối chiếu với transcript (FR-RPT-06) */
  evidence: EvidenceDto[];
  /** Có dẫn chứng bị loại vì không khớp transcript, cần giảng viên xem lại */
  needsReview: boolean;
  lecturerLevel: number | null;
  lecturerNote: string | null;
}

export interface ReportDto {
  sessionId: string;
  status: AssessmentStatus;
  caseId: string;
  caseTitle: string;
  activity: Activity;
  clientName: string;
  counterpartRole: CounterpartRole;
  startedAt: string;
  endedAt: string | null;
  studentTurns: number;
  /** Có lượt nhận dạng giọng nói độ tin cậy thấp (FR-RPT-09) */
  hasLowConfidence: boolean;
  summary: string | null;
  scores: SkillScoreDto[];
  strengths: string[];
  improvements: { point: string; alternativePhrase?: string }[];
  reflectionQuestions: string[];
  practiceGoals: string[];
  limitationNote: string | null;
  lecturerComment: string | null;
  /** Bảng chấm chi tiết theo barem (Markdown do AI trả, xem docs/tich-hop/barem-markdown.md). null là AI chưa trả. */
  rubricMarkdown: string | null;
  /** Phiên bản barem áp dụng cho phiên này (BR-03) */
  rubricVersion: string | null;
  /** Báo cáo đầy đủ theo Barem 18 tiêu chí (A/75, B/15, C/10), null với phiên cũ trước khi áp dụng barem */
  rubric?: RubricReportDto | null;
}

/** Mức từng kỹ năng của một phiên đã có báo cáo, để vẽ tiến bộ qua các phiên */
export interface ProgressEntry {
  sessionId: string;
  endedAt: string;
  caseTitle: string;
  activity: Activity;
  /** Mức giảng viên chấm được ưu tiên hơn mức AI. null là chưa đủ dữ liệu. */
  levels: { skill: SkillCode; level: number | null }[];
}

/** Câu hỏi phản tư mặc định của phòng sư phạm (mục 7.3) */
export const PEDAGOGY_REFLECTION_QUESTIONS = [
  'Lượt nói nào của bạn làm thay đổi phản ứng của người đối thoại rõ nhất? Vì sao?',
  'Có lúc nào bạn kết luận trước khi hỏi thêm không? Khi đó bạn có thể hỏi gì?',
  'Lần sau bạn muốn thay đổi điều gì?',
];

/** Câu hỏi phản tư mặc định khi báo cáo chưa có hoặc không trả câu hỏi */
export const DEFAULT_REFLECTION_QUESTIONS = [
  'Điều gì bạn thấy mình làm tốt nhất trong phiên này?',
  'Có lúc nào bạn thấy lúng túng không? Khi đó bạn có thể làm khác đi thế nào?',
  'Thân chủ có thể đã cảm thấy thế nào sau buổi trò chuyện?',
];

export const REFLECTION_MAX_LENGTH = 4000;

/** Lưu nháp hoặc hoàn thành phản tư (FR-REF-01). Hoàn thành thì phải trả lời đủ. */
export const reflectionSchema = z
  .object({
    answers: z.array(z.string().max(REFLECTION_MAX_LENGTH)).max(10),
    nextGoal: z.string().max(REFLECTION_MAX_LENGTH).default(''),
    submit: z.boolean().default(false),
  })
  .refine((v) => !v.submit || (v.answers.length > 0 && v.answers.every((a) => a.trim()) && v.nextGoal.trim()), {
    path: ['answers'],
    message: 'Hãy trả lời đủ các câu hỏi và mục tiêu lần sau trước khi hoàn thành',
  });
export type ReflectionInput = z.input<typeof reflectionSchema>;

export interface ReflectionDto {
  questions: string[];
  answers: string[];
  nextGoal: string;
  submittedAt: string | null;
}
