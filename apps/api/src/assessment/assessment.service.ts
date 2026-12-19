import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  BAREM_CRITERIA,
  BAREM_VERSION,
  baremCriterionCodeSchema,
  baremCriterionStatusSchema,
  computeBaremSummary,
  computeCriterionScore,
  deriveLegacySkillLevels,
  PEDAGOGY_RUBRIC_VERSION,
  skillsFor,
  renderBaremMarkdown,
  RUBRIC,
  RUBRIC_MARKDOWN_MAX,
  SEVERE_WARNING_LABELS,
  severeWarningTypeSchema,
  skillCodeSchema,
  type BaremCriterionCode,
  type BaremCriterionEvaluationDto,
  type BaremCriterionStatus,
  type BaremSevereWarningDto,
  type RubricReportDto,
  type SkillCode,
} from '@lab-fourt/shared';
import { AI_GATEWAY, retryDelay, type AiGateway, type AssessmentResult } from '../ai-gateway/ai-gateway.types';
import { AUDIT, AuditService } from '../audit/audit.service';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { verifyEvidence } from './evidence';
import { activityOf, profileForAi } from '../cases/case-profile';

/** Theo docs/srs/07 mục 7: chờ tối đa 180 giây, thử 3 lần (giá trị đề xuất, chờ thống nhất) */
export const ASSESS_LIMITS = { timeoutMs: 180_000, attempts: 3, backoffMs: 2_000 };

const levelSchema = z.number().int().min(1).max(4).nullable();
const evidenceSchema = z.object({ seq: z.number().int(), quote: z.string() });

const rubricCriterionResultSchema = z.object({
  code: baremCriterionCodeSchema,
  status: baremCriterionStatusSchema,
  level: levelSchema,
  rationale: z.string().default(''),
  improvementSuggestion: z.string().nullable().optional(),
  evidenceSufficiency: z.enum(['SUFFICIENT', 'PARTIAL', 'INSUFFICIENT']).default('PARTIAL'),
  evidence: z.array(evidenceSchema).default([]),
});

const rubricEvaluationSchema = z.object({
  rubricVersion: z.string().default(BAREM_VERSION),
  criteria: z.array(rubricCriterionResultSchema).default([]),
  severeWarnings: z
    .array(
      z.object({
        type: severeWarningTypeSchema,
        reason: z.string(),
        evidence: z.array(evidenceSchema).default([]),
      }),
    )
    .default([]),
  reliabilityNote: z.string().optional(),
});

const resultSchema = z.object({
  summary: z.string().default(''),
  scores: z
    .array(
      z.object({
        skill: z.string(),
        level: levelSchema,
        rationale: z.string().default(''),
        evidence: z.array(evidenceSchema).default([]),
      }),
    )
    .default([]),
  rubricEvaluation: rubricEvaluationSchema.optional(),
  strengths: z.array(z.string()).default([]),
  improvements: z.array(z.object({ point: z.string(), alternativePhrase: z.string().optional() })).default([]),
  reflectionQuestions: z.array(z.string()).default([]),
  practiceGoals: z.array(z.string()).default([]),
  limitationNote: z.string().optional(),
  // Quá dài thì bỏ hẳn thay vì cắt, để không hiển thị một bảng bị cắt dở
  rubricMarkdown: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() && v.length <= RUBRIC_MARKDOWN_MAX ? v.trim() : undefined)),
  usage: z
    .object({
      model: z.string().optional(),
      inputTokens: z.number().int().optional(),
      outputTokens: z.number().int().optional(),
    })
    .optional(),
});

/**
 * Tạo báo cáo sau phiên ở nền (FR-RPT-01 đến FR-RPT-06, BR-01 đến BR-09):
 * gọi dịch vụ đánh giá, bắt buộc đủ 18 tiêu chí Barem, đối chiếu từng dẫn chứng với transcript,
 * loại dẫn chứng không khớp, tính điểm chuẩn hóa ở backend và đánh dấu tiêu chí cần giảng viên xem lại.
 */
@Injectable()
export class AssessmentService {
  private readonly logger = new Logger(AssessmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(AI_GATEWAY) private readonly ai: AiGateway,
  ) {}

  /** Trả trạng thái cuối cùng, hoặc null nếu báo cáo không ở trạng thái chờ (đã có worker khác nhận) */
  async generate(sessionId: string): Promise<'READY' | 'FAILED' | null> {
    // Nhận việc một cách nguyên tử để hai worker không cùng xử lý một báo cáo
    const claimed = await this.prisma.assessment.updateMany({
      where: { sessionId, status: 'PENDING' },
      data: { status: 'PROCESSING' },
    });
    if (!claimed.count) return null;

    const session = await this.prisma.practiceSession.findUniqueOrThrow({
      where: { id: sessionId },
      include: { caseVersion: true, messages: { orderBy: { seq: 'asc' } }, assessment: true },
    });
    const assessmentId = session.assessment!.id;
    const transcript = session.messages
      .filter((m) => m.speaker !== 'SYSTEM')
      .map((m) => ({
        seq: m.seq,
        speaker: m.speaker as 'STUDENT' | 'CLIENT',
        content: m.content,
        ...(m.inputMode ? { inputMode: m.inputMode } : {}),
        ...(m.sttConfidence !== null ? { sttConfidence: m.sttConfidence } : {}),
      }));
    // Phòng sư phạm chấm 5 tiêu chí riêng, không dùng Barem tham vấn (tài liệu mở rộng sư phạm mục 7)
    const activity = activityOf(session.caseVersion.profile);
    const pedagogy = activity === 'PEDAGOGY';
    const skills = skillsFor(activity);
    const request = {
      requestId: randomUUID(),
      sessionId,
      caseProfile: profileForAi(session.caseVersion.profile),
      activity,
      rubric: { skills: [...skills], levels: [1, 2, 3, 4], ...(pedagogy ? { version: PEDAGOGY_RUBRIC_VERSION } : {}) },
      ...(pedagogy ? {} : { barem: RUBRIC }),
      transcript,
    };

    const started = Date.now();
    let result: z.infer<typeof resultSchema> | undefined;
    let lastError: unknown;
    for (let attempt = 1; attempt <= ASSESS_LIMITS.attempts && !result; attempt++) {
      try {
        const raw: AssessmentResult = await this.ai.assess(request, AbortSignal.timeout(ASSESS_LIMITS.timeoutMs));
        result = resultSchema.parse(raw);
      } catch (err) {
        lastError = err;
        this.logger.warn({ sessionId, attempt, err: err instanceof Error ? err.message : err }, 'Tạo báo cáo chưa thành công');
        // 400, 401 không thử lại; 429 chờ theo Retry-After (docs/srs/07 mục 7)
        const delay = retryDelay(err, ASSESS_LIMITS.backoffMs * attempt);
        if (delay === null) break;
        if (attempt < ASSESS_LIMITS.attempts) await new Promise((r) => setTimeout(r, delay));
      }
    }

    if (!result) {
      await this.prisma.assessment.update({ where: { id: assessmentId }, data: { status: 'FAILED' } });
      await this.prisma.aiUsage.create({
        data: { sessionId, kind: 'ASSESSMENT', latencyMs: Date.now() - started, outcome: 'ERROR' },
      });
      await this.audit.record({
        action: AUDIT.ASSESSMENT_FAILED,
        entityType: 'practice_session',
        entityId: sessionId,
        after: { reason: lastError instanceof Error ? lastError.message.slice(0, 200) : 'unknown' },
      });
      return 'FAILED';
    }

    const byseq = new Map(session.messages.map((m) => [m.seq, { id: m.id, content: m.content }]));
    const rubricReport = pedagogy ? null : this.buildRubricReport(result.rubricEvaluation, byseq);

    // Giữ tương thích 6 kỹ năng cũ: dùng trực tiếp scores nếu gateway trả, ngược lại suy ra từ 18 tiêu chí Barem
    const rawLegacyScores =
      result.scores.length > 0 || !rubricReport
        ? result.scores
        : deriveLegacySkillLevels(
            rubricReport.criteria.map((c) => ({
              code: c.code,
              status: c.status,
              level: c.level,
              rationale: c.rationale,
              evidence: c.evidence
                .filter((e): e is { seq: number; quote: string } => e.seq !== null)
                .map((e) => ({ seq: e.seq, quote: e.quote })),
            })),
          );

    const scores = skills.map((skill) => {
      const s = rawLegacyScores.find((x) => skillCodeSchema.safeParse(x.skill).success && x.skill === skill);
      const verified = (s?.evidence ?? []).map((e) => verifyEvidence(e, byseq)).filter((e) => e !== null);
      const rejected = (s?.evidence.length ?? 0) - verified.length;
      // Mức khác null phải có ít nhất một dẫn chứng thật; thiếu thì đánh dấu cần xem lại
      const needsReview = rejected > 0 || (s?.level != null && verified.length === 0);
      return { skill: skill as SkillCode, level: s?.level ?? null, rationale: s?.rationale ?? 'Chưa đủ dữ liệu', verified, needsReview };
    });

    await this.prisma.$transaction(async (tx) => {
      // Chạy lại thì thay toàn bộ phần đánh giá của AI cũ
      await tx.assessmentEvidence.deleteMany({ where: { score: { assessmentId } } });
      await tx.assessmentScore.deleteMany({ where: { assessmentId } });
      for (const s of scores) {
        await tx.assessmentScore.create({
          data: {
            assessmentId,
            skillCode: s.skill,
            aiLevel: s.level,
            aiRationale: s.rationale,
            needsReview: s.needsReview,
            evidence: { create: s.verified.map((e) => ({ messageId: e.messageId, quote: e.quote, verified: true })) },
          },
        });
      }
      await tx.assessment.update({
        where: { id: assessmentId },
        data: {
          status: 'READY',
          summary: result.summary,
          strengths: result.strengths.slice(0, 3),
          improvements: result.improvements.slice(0, 3),
          reflectionQuestions: result.reflectionQuestions,
          practiceGoals: result.practiceGoals,
          limitationNote: result.limitationNote ?? null,
          // Có đánh giá Barem có cấu trúc thì dựng Markdown từ chính báo cáo đó, để trang báo cáo và trang chi tiết barem
          // luôn cùng một số liệu. Markdown do AI gửi kèm chỉ dùng khi AI không trả đánh giá có cấu trúc.
          rubricMarkdown: rubricReport
            ? ((!result.rubricEvaluation ? result.rubricMarkdown : undefined) ??
              renderBaremMarkdown(rubricReport, {
                strengths: result.strengths.slice(0, 3),
                improvements: result.improvements.slice(0, 3),
                practiceGoals: result.practiceGoals,
              }))
            : null,
          rubricVersion: pedagogy ? PEDAGOGY_RUBRIC_VERSION : RUBRIC.version,
          aiVersion: result.usage?.model ?? null,
          rubricReport: rubricReport ? (rubricReport as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
        },
      });
    });
    await this.prisma.aiUsage.create({
      data: {
        sessionId,
        kind: 'ASSESSMENT',
        model: result.usage?.model ?? null,
        inputTokens: result.usage?.inputTokens ?? null,
        outputTokens: result.usage?.outputTokens ?? null,
        latencyMs: Date.now() - started,
        outcome: 'SUCCESS',
      },
    });
    return 'READY';
  }

  /**
   * Chuẩn hóa, kiểm chứng toàn bộ trích dẫn của đủ 18 tiêu chí Barem và tính điểm chính xác ở backend.
   * Không bao giờ bỏ sót tiêu chí nào (luôn đủ A1–A9, B1–B5, C1–C4).
   */
  private buildRubricReport(
    raw: z.infer<typeof rubricEvaluationSchema> | undefined,
    byseq: Map<number, { id: string; content: string }>,
  ): RubricReportDto {
    const byCode = new Map((raw?.criteria ?? []).map((c) => [c.code, c]));
    const criteria: BaremCriterionEvaluationDto[] = BAREM_CRITERIA.map((spec) => {
      const item = byCode.get(spec.code);
      if (!item) {
        return {
          code: spec.code,
          group: spec.group,
          name: spec.name,
          specWeight: spec.specWeight,
          effectiveWeight: spec.effectiveWeight,
          status: 'INSUFFICIENT_DATA',
          level: null,
          score: null,
          rationale: 'Chưa đủ dữ liệu đánh giá tiêu chí này trong phiên.',
          improvementSuggestion: null,
          evidenceSufficiency: 'INSUFFICIENT',
          evidence: [],
          needsReview: true,
          lecturerStatus: null,
          lecturerLevel: null,
          lecturerScore: null,
          lecturerNote: null,
        };
      }
      const verified = item.evidence.map((e) => verifyEvidence(e, byseq)).filter((e) => e !== null);
      const rejected = item.evidence.length - verified.length;
      const isUnscored = item.status === 'INSUFFICIENT_DATA' || item.status === 'NOT_APPLICABLE' || item.level === null;
      const level = isUnscored ? null : item.level;
      const needsReview = item.status === 'NEEDS_REVIEW' || rejected > 0 || (level !== null && verified.length === 0);
      const status: BaremCriterionStatus = isUnscored
        ? item.status === 'NOT_APPLICABLE'
          ? 'NOT_APPLICABLE'
          : 'INSUFFICIENT_DATA'
        : needsReview
          ? 'NEEDS_REVIEW'
          : 'SCORED';
      const score = computeCriterionScore(spec.effectiveWeight, level, status);
      return {
        code: spec.code,
        group: spec.group,
        name: spec.name,
        specWeight: spec.specWeight,
        effectiveWeight: spec.effectiveWeight,
        status,
        level,
        score,
        rationale: item.rationale || (isUnscored ? 'Chưa đủ dữ liệu trong hội thoại.' : 'Đã đánh giá theo transcript.'),
        improvementSuggestion: item.improvementSuggestion?.trim() || null,
        evidenceSufficiency: verified.length === 0 && level !== null ? 'INSUFFICIENT' : item.evidenceSufficiency,
        evidence: verified.map((e) => ({ seq: e.seq, quote: e.quote })),
        needsReview,
        lecturerStatus: null,
        lecturerLevel: null,
        lecturerScore: null,
        lecturerNote: null,
      };
    });

    // Hành vi nghiêm trọng (Mục 9, BR-07): luôn giữ lại để giảng viên xem xét kể cả khi trích dẫn cần kiểm chứng thêm
    const severeWarnings: BaremSevereWarningDto[] = (raw?.severeWarnings ?? []).map((w) => {
      const verified = w.evidence.map((e) => verifyEvidence(e, byseq)).filter((e) => e !== null);
      return {
        type: w.type,
        label: SEVERE_WARNING_LABELS[w.type],
        reason: w.reason,
        evidence: verified.map((e) => ({ seq: e.seq, quote: e.quote })),
        needsLecturerReview: true,
      };
    });

    const aiSummary = computeBaremSummary(criteria.map((c) => ({ code: c.code, status: c.status, level: c.level })));
    const insufficientCriteria: BaremCriterionCode[] = criteria.filter((c) => c.status === 'INSUFFICIENT_DATA').map((c) => c.code);
    const needsReviewCriteria: BaremCriterionCode[] = criteria.filter((c) => c.needsReview).map((c) => c.code);
    const requiresLecturerReview = severeWarnings.length > 0 || needsReviewCriteria.length > 0 || insufficientCriteria.length > 0;

    return {
      rubricVersion: raw?.rubricVersion || BAREM_VERSION,
      aiSummary,
      lecturerSummary: null,
      criteria,
      severeWarnings,
      reliability: {
        insufficientCriteria,
        needsReviewCriteria,
        note:
          raw?.reliabilityNote?.trim() ||
          (requiresLecturerReview
            ? 'Một số tiêu chí chưa đủ minh chứng hoặc cần giảng viên rà soát lại trực tiếp trên transcript.'
            : 'Các tiêu chí được chấm đều có minh chứng khớp với transcript; điểm AI vẫn mang tính tham khảo chờ giảng viên xác nhận.'),
        requiresLecturerReview,
      },
    };
  }

  /** Quản trị viên chạy lại báo cáo lỗi (FR-RPT-02). Trả false nếu báo cáo không ở trạng thái lỗi. */
  async resetFailed(sessionId: string, actorId: string) {
    const r = await this.prisma.assessment.updateMany({ where: { sessionId, status: 'FAILED' }, data: { status: 'PENDING' } });
    if (r.count) {
      await this.audit.record({ actorId, action: AUDIT.ASSESSMENT_RERUN, entityType: 'practice_session', entityId: sessionId });
    }
    return r.count > 0;
  }
}
