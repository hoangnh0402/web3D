import type { Activity, BaremCriterionCode, BaremCriterionStatus, Emotion, Rubric, SevereWarningType, SkillCode, TalkSetting } from '@lab-fourt/shared';

/** Hợp đồng với dịch vụ AI và STT theo docs/srs/07. Phần web chỉ phụ thuộc vào các kiểu này. */

export interface TranscriptLine {
  seq: number;
  speaker: 'STUDENT' | 'CLIENT';
  content: string;
  inputMode?: 'VOICE' | 'TEXT';
  sttConfidence?: number;
}

export interface ClientTurnRequest {
  requestId: string;
  sessionId: string;
  caseProfile: unknown;
  clientState: unknown;
  history: TranscriptLine[];
  utterance: { seq: number; content: string; inputMode: 'VOICE' | 'TEXT' };
  /**
   * Chỉ có ở phòng sư phạm với học sinh. setting là ngữ cảnh trước lượt này.
   * invite khác null khi giáo viên vừa mời trao đổi riêng: backend đã quyết học sinh đồng ý hay còn do dự,
   * dịch vụ AI chỉ cần nói đúng như vậy.
   */
  scene?: { setting: TalkSetting | null; invite: 'ACCEPT' | 'HESITATE' | null };
}

export interface Usage {
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
}

export interface ClientTurnDone {
  text: string;
  emotion?: Emotion;
  clientState: unknown;
  riskFlag: { level: 'HIGH'; reason: string } | null;
  usage?: Usage;
}

export interface AssessmentRequest {
  requestId: string;
  sessionId: string;
  caseProfile: unknown;
  /** Loại hoạt động. PEDAGOGY chấm theo 5 tiêu chí sư phạm trong rubric.skills, không dùng barem. */
  activity: Activity;
  rubric: { skills: SkillCode[]; levels: number[]; version?: string };
  /** Barem chấm điểm tham vấn đầy đủ (nhóm A/B/C, tiêu chí, trọng số, thang mức). Không có ở phòng sư phạm. */
  barem?: Rubric;
  transcript: TranscriptLine[];
}

export interface RubricCriterionRawInput {
  code: BaremCriterionCode;
  status: BaremCriterionStatus;
  level: number | null;
  rationale: string;
  improvementSuggestion?: string | null;
  evidenceSufficiency: 'SUFFICIENT' | 'PARTIAL' | 'INSUFFICIENT';
  evidence: { seq: number; quote: string }[];
}

export interface RubricAssessmentInput {
  rubricVersion: string;
  criteria: RubricCriterionRawInput[];
  severeWarnings: {
    type: SevereWarningType;
    reason: string;
    evidence: { seq: number; quote: string }[];
  }[];
  reliabilityNote?: string;
}

export interface AssessmentResult {
  summary: string;
  scores: { skill: SkillCode; level: number | null; rationale: string; evidence: { seq: number; quote: string }[] }[];
  rubricEvaluation?: RubricAssessmentInput;
  strengths: string[];
  improvements: { point: string; alternativePhrase?: string }[];
  reflectionQuestions: string[];
  practiceGoals: string[];
  limitationNote?: string;
  /** Bảng chấm chi tiết theo barem, Markdown theo docs/tich-hop/barem-markdown.md. Không bắt buộc. */
  rubricMarkdown?: string;
  usage?: Usage;
}

export interface SttRequest {
  requestId: string;
  sessionId: string;
  audio: Buffer;
  mimeType: string;
}

export interface SttResult {
  text: string;
  confidence?: number;
  durationSeconds?: number;
  usage?: Usage;
}

export interface AiHealth {
  status: 'ok' | 'error';
  version?: string;
  model?: string;
}

export interface AiGateway {
  /** onDelta nhận từng phần lời thân chủ khi dịch vụ trả dần */
  clientTurn(req: ClientTurnRequest, onDelta?: (text: string) => void, signal?: AbortSignal): Promise<ClientTurnDone>;
  assess(req: AssessmentRequest, signal?: AbortSignal): Promise<AssessmentResult>;
  transcribe(req: SttRequest, signal?: AbortSignal): Promise<SttResult>;
  /** Trạng thái dịch vụ AI (hội thoại, đánh giá) */
  health(): Promise<AiHealth>;
  /** Trạng thái dịch vụ STT. Trùng với health() khi STT dùng chung địa chỉ với AI. */
  sttHealth(): Promise<AiHealth>;
}

export const AI_GATEWAY = Symbol('AI_GATEWAY');

/**
 * Lỗi từ dịch vụ AI hoặc STT, phân loại theo docs/srs/07 mục 7.
 * Thông điệp chỉ chứa mã HTTP, không chứa nội dung phản hồi (có thể lặp lại lời hội thoại).
 */
export class AiServiceError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly retryable: boolean,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'AiServiceError';
  }
}

/** Chờ Retry-After tối đa chừng này, để không vượt thời gian chờ toàn bộ lượt */
const MAX_RETRY_AFTER_MS = 30_000;

/**
 * Thời gian chờ trước lần thử kế tiếp, hoặc null nếu lỗi không nên thử lại (400, 401).
 * Lỗi 429 chờ theo Retry-After; lỗi khác dùng thời gian chờ tăng dần của nơi gọi.
 */
export const retryDelay = (err: unknown, backoffMs: number): number | null => {
  if (!(err instanceof AiServiceError)) return backoffMs;
  if (!err.retryable) return null;
  return err.retryAfterMs !== undefined ? Math.min(Math.max(err.retryAfterMs, backoffMs), MAX_RETRY_AFTER_MS) : backoffMs;
};
