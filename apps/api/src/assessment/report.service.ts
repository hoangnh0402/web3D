import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  computeBaremSummary,
  computeCriterionScore,
  ALL_SKILL_CODES,
  DEFAULT_REFLECTION_QUESTIONS,
  PEDAGOGY_REFLECTION_QUESTIONS,
  lecturerBaremItemSchema,
  type BaremCriterionCode,
  type BaremCriterionStatus,
  type LecturerBaremItem,
  type ProgressEntry,
  type ReflectionDto,
  type ReflectionInput,
  type ReportDto,
  type RubricReportDto,
  type SkillCode,
} from '@lab-fourt/shared';
import { AUDIT, AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { activityOf, counterpartOf, readProfile } from '../cases/case-profile';
import type { SessionUser } from '../common/request';
import { LOW_CONFIDENCE } from '../sessions/session.mapper';
import { SessionAccessService, type LoadedSession } from '../sessions/session-access.service';
import { ASSESSMENT_QUEUE, type AssessmentQueue } from '../queue/queues';
import { AssessmentService } from './assessment.service';

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** Ghép bản đánh giá AI gốc (không bị ghi đè) với bản xác nhận/điều chỉnh riêng của giảng viên (BR-05) */
export const mergeLecturerRubric = (rawReport: unknown, rawReview: unknown): RubricReportDto | null => {
  if (!rawReport || typeof rawReport !== 'object') return null;
  const base = rawReport as RubricReportDto;
  if (!Array.isArray(base.criteria) || !base.criteria.length) return null;

  const reviewItems = Array.isArray(rawReview)
    ? rawReview
        .map((item) => lecturerBaremItemSchema.safeParse(item))
        .filter((r): r is { success: true; data: LecturerBaremItem } => r.success)
        .map((r) => r.data)
    : [];
  const byCode = new Map<BaremCriterionCode, LecturerBaremItem>(reviewItems.map((item) => [item.code, item]));

  const criteria = base.criteria.map((c) => {
    const rev = byCode.get(c.code);
    if (!rev || (rev.status === null && rev.level === null && !rev.note)) {
      return {
        ...c,
        lecturerStatus: null,
        lecturerLevel: null,
        lecturerScore: null,
        lecturerNote: null,
      };
    }
    const lecturerStatus: BaremCriterionStatus | null = rev.status ?? (rev.level !== null ? 'SCORED' : null);
    const lecturerLevel = lecturerStatus === 'INSUFFICIENT_DATA' || lecturerStatus === 'NOT_APPLICABLE' ? null : rev.level;
    const lecturerScore = lecturerStatus ? computeCriterionScore(c.effectiveWeight, lecturerLevel, lecturerStatus) : null;
    return {
      ...c,
      lecturerStatus,
      lecturerLevel,
      lecturerScore,
      lecturerNote: rev.note || null,
    };
  });

  const hasLecturerDecision = criteria.some((c) => c.lecturerStatus !== null || c.lecturerLevel !== null);
  const lecturerSummary = hasLecturerDecision
    ? computeBaremSummary(
        criteria.map((c) => ({
          code: c.code,
          status: c.lecturerStatus ?? c.status,
          level: c.lecturerStatus !== null ? c.lecturerLevel : c.level,
        })),
      )
    : null;

  return {
    ...base,
    aiSummary: computeBaremSummary(criteria.map((c) => ({ code: c.code, status: c.status, level: c.level }))),
    lecturerSummary,
    criteria,
  };
};

@Injectable()
export class ReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: SessionAccessService,
    private readonly assessments: AssessmentService,
    private readonly audit: AuditService,
    @Inject(ASSESSMENT_QUEUE) private readonly queue: AssessmentQueue,
  ) {}

  /** Báo cáo của chính sinh viên (SCR-07). Phiên chưa kết thúc thì chưa có báo cáo. */
  async report(sessionId: string, user: SessionUser): Promise<ReportDto> {
    const s = await this.access.loadOwned(sessionId, user);
    if (s.status !== 'ENDED') throw new ConflictException('Phiên chưa kết thúc nên chưa có báo cáo');
    return this.build(s);
  }

  /** Dựng báo cáo từ phiên đã tải và đã kiểm tra quyền. Giảng viên dùng lại khi xem bài nộp. */
  async build(s: LoadedSession): Promise<ReportDto> {
    const sessionId = s.id;
    const a = await this.prisma.assessment.findUnique({
      where: { sessionId },
      include: { scores: { include: { evidence: { include: { message: { select: { seq: true } } } } } } },
    });
    const profile = readProfile(s.caseVersion.profile);
    const ready = a?.status === 'READY';
    const order = (code: SkillCode) => ALL_SKILL_CODES.indexOf(code);
    return {
      sessionId,
      status: a?.status ?? 'PENDING',
      caseId: s.caseVersion.caseId,
      caseTitle: s.caseVersion.case.title,
      activity: profile.activity,
      clientName: profile.clientName,
      counterpartRole: counterpartOf(profile),
      startedAt: s.startedAt.toISOString(),
      endedAt: s.endedAt?.toISOString() ?? null,
      studentTurns: s.messages.filter((m) => m.speaker === 'STUDENT').length,
      hasLowConfidence: s.messages.some((m) => m.sttConfidence !== null && m.sttConfidence < LOW_CONFIDENCE),
      summary: ready ? a.summary : null,
      scores: ready
        ? [...a.scores]
            .sort((x, y) => order(x.skillCode) - order(y.skillCode))
            .map((sc) => ({
              skill: sc.skillCode,
              level: sc.aiLevel,
              rationale: sc.aiRationale,
              evidence: sc.evidence.filter((e) => e.verified).map((e) => ({ seq: e.message?.seq ?? null, quote: e.quote })),
              needsReview: sc.needsReview,
              lecturerLevel: sc.lecturerLevel,
              lecturerNote: sc.lecturerNote,
            }))
        : [],
      strengths: ready ? strings(a.strengths) : [],
      improvements: ready && Array.isArray(a.improvements) ? (a.improvements as ReportDto['improvements']) : [],
      reflectionQuestions: ready ? strings(a.reflectionQuestions) : [],
      practiceGoals: ready ? strings(a.practiceGoals) : [],
      limitationNote: ready ? a.limitationNote : null,
      lecturerComment: a?.lecturerComment ?? null,
      rubricMarkdown: ready ? a.rubricMarkdown : null,
      rubricVersion: ready ? a.rubricVersion : null,
      rubric: ready ? mergeLecturerRubric(a.rubricReport, a.lecturerRubricReview) : null,
    };
  }

  /** Mức kỹ năng qua các phiên còn hiệu lực của chính người học, cũ nhất trước */
  async progress(user: SessionUser): Promise<ProgressEntry[]> {
    const rows = await this.prisma.practiceSession.findMany({
      where: { userId: user.id, status: 'ENDED', recordStatus: 'ACTIVE', endedAt: { not: null }, assessment: { status: 'READY' } },
      orderBy: { endedAt: 'asc' },
      select: {
        id: true,
        endedAt: true,
        caseVersion: { select: { profile: true, case: { select: { title: true } } } },
        assessment: { select: { scores: { select: { skillCode: true, aiLevel: true, lecturerLevel: true } } } },
      },
    });
    return rows.map((s) => ({
      sessionId: s.id,
      endedAt: s.endedAt!.toISOString(),
      caseTitle: s.caseVersion.case.title,
      activity: activityOf(s.caseVersion.profile),
      levels: (s.assessment?.scores ?? []).map((x) => ({ skill: x.skillCode, level: x.lecturerLevel ?? x.aiLevel })),
    }));
  }

  private async questionsFor(sessionId: string) {
    const a = await this.prisma.assessment.findUnique({
      where: { sessionId },
      select: { status: true, reflectionQuestions: true, session: { select: { caseVersion: { select: { profile: true } } } } },
    });
    const fromReport = a?.status === 'READY' ? strings(a.reflectionQuestions) : [];
    if (fromReport.length) return fromReport.slice(0, 5);
    return a && activityOf(a.session.caseVersion.profile) === 'PEDAGOGY' ? PEDAGOGY_REFLECTION_QUESTIONS : DEFAULT_REFLECTION_QUESTIONS;
  }

  /** Người học tạo lại báo cáo bị lỗi của chính phiên vừa kết thúc, không phải thực hành lại (mục 8.2) */
  async regenerate(sessionId: string, user: SessionUser) {
    const s = await this.access.loadOwned(sessionId, user);
    if (s.status !== 'ENDED') throw new ConflictException('Phiên chưa kết thúc nên chưa có báo cáo');
    // Phần tham vấn giữ nguyên quy trình cũ: chỉ quản trị viên chạy lại (FR-RPT-02)
    if (activityOf(s.caseVersion.profile) !== 'PEDAGOGY') throw new ConflictException('Hãy liên hệ quản trị viên để chạy lại báo cáo này');
    if (!(await this.assessments.resetFailed(sessionId, user.id))) {
      throw new ConflictException('Chỉ tạo lại được báo cáo đang ở trạng thái lỗi');
    }
    await this.queue.enqueue(sessionId);
    return { status: 'PENDING' as const };
  }

  async getReflection(sessionId: string, user: SessionUser): Promise<ReflectionDto> {
    const s = await this.access.loadOwned(sessionId, user);
    if (s.status !== 'ENDED') throw new ConflictException('Phiên chưa kết thúc');
    return this.reflectionOf(sessionId);
  }

  async reflectionOf(sessionId: string): Promise<ReflectionDto> {
    const r = await this.prisma.reflection.findUnique({ where: { sessionId } });
    return {
      questions: await this.questionsFor(sessionId),
      answers: strings(r?.answers),
      nextGoal: r?.nextGoal ?? '',
      submittedAt: r?.submittedAt?.toISOString() ?? null,
    };
  }

  /** Lưu nháp hoặc hoàn thành phản tư (FR-REF-01). Nộp bài được giao làm ở nhiệm vụ giao bài. */
  async saveReflection(sessionId: string, user: SessionUser, input: ReflectionInput & { submit: boolean; nextGoal: string }) {
    const s = await this.access.loadOwned(sessionId, user);
    if (s.status !== 'ENDED') throw new ConflictException('Phiên chưa kết thúc');
    const questions = await this.questionsFor(sessionId);
    const answers = questions.map((_, i) => input.answers[i] ?? '');
    const existing = await this.prisma.reflection.findUnique({ where: { sessionId } });
    const submittedAt = existing?.submittedAt ?? (input.submit ? new Date() : null);
    await this.prisma.reflection.upsert({
      where: { sessionId },
      update: { answers, nextGoal: input.nextGoal, submittedAt },
      create: { sessionId, answers, nextGoal: input.nextGoal, submittedAt },
    });
    if (input.submit && !existing?.submittedAt) {
      await this.audit.record({ actorId: user.id, action: AUDIT.REFLECTION_SUBMITTED, entityType: 'practice_session', entityId: sessionId });
    }
    return this.getReflection(sessionId, user);
  }

  /** FR-RPT-02: quản trị viên chạy lại báo cáo bị lỗi */
  async rerun(sessionId: string, actorId: string) {
    const exists = await this.prisma.assessment.findUnique({ where: { sessionId }, select: { status: true } });
    if (!exists) throw new NotFoundException('Không tìm thấy báo cáo của phiên này');
    if (!(await this.assessments.resetFailed(sessionId, actorId))) {
      throw new ConflictException('Chỉ chạy lại được báo cáo đang ở trạng thái lỗi');
    }
    await this.queue.enqueue(sessionId);
    return { status: 'PENDING' as const };
  }
}
