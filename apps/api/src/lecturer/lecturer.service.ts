import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  BAREM_CRITERIA_MAP,
  BULK_STUDENTS_MAX,
  ALL_SKILL_CODES,
  SKILL_CODES,
  USERNAME_PATTERN,
  type BulkAddResult,
  type BulkAddRow,
  type ClassMember,
  type ClassSkillStats,
  type LecturerClass,
  type ReviewInput,
  type SkillCode,
  type SubmissionReview,
} from '@lab-fourt/shared';
import type { Prisma } from '../generated/prisma/client';
import { temporaryPassword } from '../admin/admin-users.service';
import { AUDIT, AuditService } from '../audit/audit.service';
import { PasswordService } from '../auth/password.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReportService } from '../assessment/report.service';
import { sessionInclude } from '../sessions/session-access.service';
import { toMessageDto } from '../sessions/session.mapper';
import { LecturerScopeService } from './lecturer-scope.service';

@Injectable()
export class LecturerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: LecturerScopeService,
    private readonly reports: ReportService,
    private readonly audit: AuditService,
    private readonly passwords: PasswordService,
  ) {}

  async classes(lecturerId: string): Promise<LecturerClass[]> {
    const rows = await this.prisma.class.findMany({
      where: { id: { in: await this.scope.classIds(lecturerId) } },
      include: { _count: { select: { members: { where: { memberRole: 'STUDENT' } } } } },
      orderBy: { name: 'asc' },
    });
    return rows.map((c) => ({ id: c.id, name: c.name, term: c.term, studentCount: c._count.members }));
  }

  async members(lecturerId: string, classId: string): Promise<ClassMember[]> {
    await this.scope.assertClass(lecturerId, classId);
    const rows = await this.prisma.classMember.findMany({
      where: { classId, memberRole: 'STUDENT' },
      include: { user: { select: { id: true, username: true, fullName: true } } },
      orderBy: { user: { fullName: 'asc' } },
    });
    return rows.map((m) => ({ userId: m.user.id, username: m.user.username, fullName: m.user.fullName }));
  }

  /** Giảng viên thêm sinh viên đã có tài khoản vào lớp mình phụ trách (FR-USR-04) */
  async addStudent(lecturerId: string, classId: string, username: string) {
    await this.scope.assertClass(lecturerId, classId);
    const user = await this.prisma.user.findUnique({ where: { username } });
    if (!user || user.role !== 'STUDENT' || user.status === 'DISABLED') {
      throw new BadRequestException('Không tìm thấy sinh viên có tên đăng nhập này');
    }
    await this.prisma.classMember.upsert({
      where: { classId_userId: { classId, userId: user.id } },
      update: {},
      create: { classId, userId: user.id, memberRole: 'STUDENT' },
    });
    await this.audit.record({
      actorId: lecturerId,
      action: AUDIT.CLASS_MEMBER_ADDED,
      entityType: 'class',
      entityId: classId,
      after: { userId: user.id },
    });
    return this.members(lecturerId, classId);
  }

  /**
   * Thêm nhiều sinh viên một lần, mỗi dòng một người. Email chưa có tài khoản thì cấp tài khoản sinh viên mới
   * với mật khẩu tạm (buộc đổi ở lần đăng nhập đầu). Dòng lỗi không chặn các dòng khác.
   */
  async bulkAddStudents(lecturerId: string, classId: string, text: string): Promise<BulkAddResult> {
    await this.scope.assertClass(lecturerId, classId);
    const lines = text
      .split(/\r?\n/)
      .map((raw, i) => ({ line: i + 1, raw: raw.trim() }))
      .filter((l) => l.raw);
    if (lines.length > BULK_STUDENTS_MAX) {
      throw new BadRequestException(`Mỗi lần thêm tối đa ${BULK_STUDENTS_MAX} sinh viên, danh sách đang có ${lines.length} dòng`);
    }
    const inClass = new Set(
      (await this.prisma.classMember.findMany({ where: { classId }, select: { userId: true } })).map((m) => m.userId),
    );
    const seen = new Set<string>();
    const rows: BulkAddRow[] = [];
    for (const { line, raw } of lines) {
      const row: BulkAddRow = { line, input: raw, status: 'ERROR', username: null, fullName: null, temporaryPassword: null, message: null };
      rows.push(row);
      const cells = raw
        .split(/[,;\t]/)
        .map((c) => c.trim().replace(/^"|"$/g, '').trim())
        .filter(Boolean);
      // Ô có @ là email, các ô còn lại ghép thành họ tên; không có email thì ô đầu là tên đăng nhập
      const emailCell = cells.find((c) => c.includes('@'));
      const username = (emailCell ?? cells[0] ?? '').toLowerCase();
      const name = cells.filter((c) => c !== emailCell && (emailCell || c !== cells[0])).join(' ').replace(/\s+/g, ' ').slice(0, 120);
      if (!username || username.length > 64 || !USERNAME_PATTERN.test(username)) {
        row.message = emailCell ? 'Email không hợp lệ' : 'Tên đăng nhập không hợp lệ';
        continue;
      }
      row.username = username;
      if (seen.has(username)) {
        row.message = 'Trùng với một dòng phía trên';
        continue;
      }
      seen.add(username);

      const existing = await this.prisma.user.findUnique({ where: { username } });
      if (existing) {
        row.fullName = existing.fullName;
        if (existing.role !== 'STUDENT') {
          row.message = 'Tài khoản này không phải sinh viên';
          continue;
        }
        if (existing.status === 'DISABLED') {
          row.message = 'Tài khoản đã bị vô hiệu hóa, liên hệ quản trị viên';
          continue;
        }
        if (inClass.has(existing.id)) {
          row.status = 'ALREADY_IN_CLASS';
          continue;
        }
        await this.addMember(lecturerId, classId, existing.id);
        inClass.add(existing.id);
        row.status = 'ADDED';
        continue;
      }
      if (!emailCell) {
        row.message = 'Không tìm thấy sinh viên có tên đăng nhập này. Dùng email để cấp tài khoản mới';
        continue;
      }
      const temp = temporaryPassword();
      const fullName = name || username.split('@')[0]!;
      const user = await this.prisma.user.create({
        data: { username, fullName, role: 'STUDENT', passwordHash: await this.passwords.hash(temp), mustChangePassword: true },
      });
      await this.audit.record({
        actorId: lecturerId,
        action: AUDIT.USER_CREATED,
        entityType: 'user',
        entityId: user.id,
        after: { role: user.role, classId },
      });
      await this.addMember(lecturerId, classId, user.id);
      inClass.add(user.id);
      Object.assign(row, { status: 'CREATED', fullName, temporaryPassword: temp });
    }
    return { rows, members: await this.members(lecturerId, classId) };
  }

  private async addMember(lecturerId: string, classId: string, userId: string) {
    await this.prisma.classMember.upsert({
      where: { classId_userId: { classId, userId } },
      update: {},
      create: { classId, userId, memberRole: 'STUDENT' },
    });
    await this.audit.record({ actorId: lecturerId, action: AUDIT.CLASS_MEMBER_ADDED, entityType: 'class', entityId: classId, after: { userId } });
  }

  async removeStudent(lecturerId: string, classId: string, userId: string) {
    await this.scope.assertClass(lecturerId, classId);
    const r = await this.prisma.classMember.deleteMany({ where: { classId, userId, memberRole: 'STUDENT' } });
    if (!r.count) throw new NotFoundException('Sinh viên không có trong lớp');
    await this.audit.record({
      actorId: lecturerId,
      action: AUDIT.CLASS_MEMBER_REMOVED,
      entityType: 'class',
      entityId: classId,
      before: { userId },
    });
  }

  /**
   * Bài nộp trong phạm vi (FR-LEC-02): bài do giảng viên giao hoặc giao cho lớp mình phụ trách,
   * và phiên còn Đang hiệu lực. Phiên luyện tự do không bao giờ mở được ở đây (OI-11).
   */
  private async loadSubmission(lecturerId: string, submissionId: string) {
    const classes = await this.scope.classIds(lecturerId);
    const sub = await this.prisma.submission.findFirst({
      where: {
        id: submissionId,
        status: 'SUBMITTED',
        session: { recordStatus: 'ACTIVE' },
        assignment: { OR: [{ createdById: lecturerId }, { targets: { some: { classId: { in: classes } } } }] },
      },
      include: { assignment: true, student: { select: { fullName: true } }, session: { include: sessionInclude } },
    });
    if (!sub) throw new NotFoundException('Không tìm thấy bài nộp trong phạm vi của bạn');
    return sub;
  }

  async submission(lecturerId: string, submissionId: string): Promise<SubmissionReview> {
    const sub = await this.loadSubmission(lecturerId, submissionId);
    const assessment = await this.prisma.assessment.findUnique({
      where: { sessionId: sub.sessionId },
      include: { reviewedBy: { select: { fullName: true } } },
    });
    const reflection = await this.reports.reflectionOf(sub.sessionId);
    return {
      submissionId: sub.id,
      sessionId: sub.sessionId,
      studentName: sub.student.fullName,
      assignmentTitle: sub.assignment.title,
      isLate: sub.isLate,
      submittedAt: sub.submittedAt.toISOString(),
      report: await this.reports.build(sub.session),
      messages: sub.session.messages.map(toMessageDto),
      reflection: reflection.submittedAt ? reflection : null,
      reviewedBy: assessment?.reviewedBy?.fullName ?? null,
      reviewedAt: assessment?.reviewedAt?.toISOString() ?? null,
    };
  }

  /** Đánh giá của giảng viên lưu ở cột riêng, không ghi đè đề xuất của AI (FR-LEC-03, BR-05) */
  async review(lecturerId: string, submissionId: string, input: ReviewInput & { comment: string }) {
    const sub = await this.loadSubmission(lecturerId, submissionId);
    const assessment = await this.prisma.assessment.findUnique({ where: { sessionId: sub.sessionId }, include: { scores: true } });
    if (assessment?.status !== 'READY') throw new ConflictException('Báo cáo của phiên chưa sẵn sàng để đánh giá');

    const rubricItems = input.rubricItems ?? [];
    const hasRubricItems = rubricItems.length > 0;
    let legacyScores = input.scores ?? [];
    // Nếu giảng viên chấm theo bảng Barem 18 tiêu chí mà chưa truyền mảng 6 kỹ năng cũ thì tự tổng hợp để đồng bộ
    if (!legacyScores.length && hasRubricItems) {
      const grouped = new Map<SkillCode, number[]>();
      for (const item of rubricItems) {
        if (item.level !== null && item.status !== 'INSUFFICIENT_DATA' && item.status !== 'NOT_APPLICABLE') {
          const legacy = BAREM_CRITERIA_MAP[item.code].legacySkill;
          grouped.set(legacy, [...(grouped.get(legacy) ?? []), item.level]);
        }
      }
      legacyScores = SKILL_CODES.map((skill) => {
        const vals = grouped.get(skill) ?? [];
        return {
          skill,
          level: vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null,
          note: '',
        };
      });
    }

    await this.prisma.$transaction([
      ...legacyScores.map((s) =>
        this.prisma.assessmentScore.updateMany({
          where: { assessmentId: assessment.id, skillCode: s.skill },
          data: { lecturerLevel: s.level, lecturerNote: s.note?.trim() || null },
        }),
      ),
      this.prisma.assessment.update({
        where: { id: assessment.id },
        data: {
          lecturerComment: input.comment || null,
          ...(hasRubricItems ? { lecturerRubricReview: rubricItems as unknown as Prisma.InputJsonValue } : {}),
          reviewedById: lecturerId,
          reviewedAt: new Date(),
        },
      }),
    ]);
    await this.audit.record({ actorId: lecturerId, action: AUDIT.REVIEW_SAVED, entityType: 'submission', entityId: submissionId });
    return this.submission(lecturerId, submissionId);
  }

  /**
   * Thống kê mức theo kỹ năng của lớp (FR-LEC-05), tính theo đề xuất của AI.
   * Gồm cả phiên luyện tự do và phiên Đã lưu trữ ở dạng tổng hợp (OI-11, FR-DATA-07), bỏ phiên Đã xóa.
   */
  async stats(lecturerId: string, classId: string): Promise<ClassSkillStats> {
    await this.scope.assertClass(lecturerId, classId);
    const cls = await this.prisma.class.findUniqueOrThrow({ where: { id: classId }, select: { name: true } });
    const studentIds = (await this.prisma.classMember.findMany({ where: { classId, memberRole: 'STUDENT' }, select: { userId: true } })).map(
      (m) => m.userId,
    );
    const where = { status: 'READY' as const, session: { userId: { in: studentIds }, recordStatus: { not: 'DELETED' as const } } };
    const [sessionCount, groups] = await Promise.all([
      this.prisma.assessment.count({ where }),
      this.prisma.assessmentScore.groupBy({ by: ['skillCode', 'aiLevel'], where: { assessment: where }, _count: { _all: true } }),
    ]);
    return {
      classId,
      className: cls.name,
      sessionCount,
      // Tiêu chí sư phạm chỉ hiện khi lớp đã có phiên sư phạm
      skills: ALL_SKILL_CODES.filter((skill) => SKILL_CODES.includes(skill as never) || groups.some((g) => g.skillCode === skill)).map((skill) => {
        const counts: [number, number, number, number, number] = [0, 0, 0, 0, 0];
        for (const g of groups.filter((x) => x.skillCode === skill)) counts[g.aiLevel ?? 0] += g._count._all;
        return { skill, counts };
      }),
    };
  }
}
