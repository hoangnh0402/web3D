import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type TestAgent from 'supertest/lib/agent';
import { ASSESS_LIMITS, AssessmentService } from '../src/assessment/assessment.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createApp, createUser, CSRF, login, TEST_DB, until } from './helpers';

/** Phòng tình huống sư phạm: trước lớp và trao đổi riêng, nhận xét 5 tiêu chí, luyện lại và tạo lại báo cáo */
describe.skipIf(!TEST_DB)('Tình huống sư phạm (tích hợp)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let assessments: AssessmentService;
  let student: TestAgent;
  let caseId: string;
  let sessionId: string;

  beforeAll(async () => {
    ASSESS_LIMITS.backoffMs = 10;
    const ctx = await createApp();
    app = ctx.app;
    prisma = ctx.prisma;
    assessments = app.get(AssessmentService);
    const owner = await createUser(prisma, ctx.passwords, 'gv_sp', 'LECTURER');
    await createUser(prisma, ctx.passwords, 'sv_sp', 'STUDENT');
    const c = await prisma.case.create({ data: { title: 'Học sinh không làm việc nhóm', ownerId: owner.id, status: 'PUBLISHED' } });
    const v = await prisma.caseVersion.create({
      data: {
        caseId: c.id,
        versionNo: 1,
        profile: {
          activity: 'PEDAGOGY',
          counterpartRole: 'STUDENT',
          grade: 7,
          clientName: 'Minh',
          summary: 'Minh ngồi im trong giờ hoạt động nhóm.',
          background: 'HỒ SƠ ẨN: tối qua bố mẹ Minh cãi nhau.',
          mainIssue: 'Minh mệt và lo chuyện nhà.',
          situation: 'Cả nhóm đang thảo luận, Minh úp mặt xuống bàn.',
          location: 'Lớp 7A, giờ Ngữ văn',
          learnerRole: 'Giáo viên bộ môn',
          task: 'Tìm hiểu nguyên nhân và giúp Minh quay lại nhóm.',
          canTalkPrivately: true,
          privateTalkHesitations: 1,
          hiddenInformation: [{ id: 'h1', content: 'Tối qua bố mẹ em cãi nhau.' }],
          opening: { text: 'Dạ...', emotion: 'HESITANT' },
        },
        rubric: {},
        difficulty: 1,
        skills: ['PED_INQUIRY', 'PED_COMMUNICATION'],
        maxDurationMin: 15,
        avatarKey: 'k2m',
        publishedAt: new Date(),
      },
    });
    await prisma.case.update({ where: { id: c.id }, data: { currentVersionId: v.id } });
    caseId = c.id;
    student = (await login(app, 'sv_sp')).agent;
  });

  afterAll(async () => {
    await app?.close();
  });

  const turn = (id: string, content: string, intent?: 'INVITE_PRIVATE') =>
    student.post(`/api/sessions/${id}/turns`).set(CSRF).send({ clientTurnId: randomUUID(), content, inputMode: 'TEXT', ...(intent ? { intent } : {}) });
  const replies = (id: string) => prisma.message.count({ where: { sessionId: id, speaker: 'CLIENT' } });

  it('thư viện có loại hoạt động và lớp, chi tiết ca ẩn hồ sơ nhưng có nhiệm vụ', async () => {
    const list = (await student.get('/api/cases').expect(200)).body;
    const row = list.find((x: { id: string }) => x.id === caseId);
    expect(row).toMatchObject({ activity: 'PEDAGOGY', counterpartRole: 'STUDENT', grade: 7, schoolLevel: 'LOWER_SECONDARY' });
    const detail = (await student.get(`/api/cases/${caseId}`).expect(200)).body;
    expect(JSON.stringify(detail)).not.toContain('HỒ SƠ ẨN');
    expect(detail.pedagogy).toMatchObject({ task: 'Tìm hiểu nguyên nhân và giúp Minh quay lại nhóm.', canTalkPrivately: true });
  });

  it('bắt đầu trước lớp; lời mời đầu còn do dự, lời mời thứ hai chuyển sang trao đổi riêng', async () => {
    const res = await student.post('/api/sessions').set(CSRF).send({ caseId, acceptedRules: true }).expect(201);
    sessionId = res.body.id;
    let s = (await student.get(`/api/sessions/${sessionId}`).expect(200)).body;
    expect(s.setting).toBe('CLASS');
    expect(s.messages[0].setting).toBe('CLASS');

    await turn(sessionId, 'Minh ơi, em ra đây cô hỏi chút nhé?', 'INVITE_PRIVATE').expect(202);
    await until(async () => (await replies(sessionId)) === 2);
    s = (await student.get(`/api/sessions/${sessionId}`).expect(200)).body;
    expect(s.setting).toBe('CLASS');

    await turn(sessionId, 'Mình ra góc lớp nói riêng một chút nhé, em?', 'INVITE_PRIVATE').expect(202);
    await until(async () => (await replies(sessionId)) === 3);
    s = (await student.get(`/api/sessions/${sessionId}`).expect(200)).body;
    expect(s.setting).toBe('PRIVATE');

    await turn(sessionId, 'Có chuyện gì làm em mệt vậy?').expect(202);
    await until(async () => (await replies(sessionId)) === 4);
    s = (await student.get(`/api/sessions/${sessionId}`).expect(200)).body;
    expect(s.messages.at(-2)).toMatchObject({ speaker: 'STUDENT', setting: 'PRIVATE' });
  });

  it('nhận xét theo 5 tiêu chí sư phạm, không dùng barem tham vấn, và tạo lại được báo cáo', async () => {
    await student.post(`/api/sessions/${sessionId}/end`).set(CSRF).expect(200);
    expect(await assessments.generate(sessionId)).toBe('READY');
    const report = (await student.get(`/api/sessions/${sessionId}/report`).expect(200)).body;
    expect(report).toMatchObject({ status: 'READY', activity: 'PEDAGOGY', caseId });
    expect(report.scores.map((s: { skill: string }) => s.skill)).toEqual([
      'PED_INQUIRY',
      'PED_COMMUNICATION',
      'PED_CLASSROOM',
      'PED_RESOLUTION',
      'PED_SAFETY',
    ]);
    expect(report.rubric ?? null).toBeNull();

    // Báo cáo đã có thì không tạo lại; báo cáo lỗi thì sinh viên tự tạo lại được
    await student.post(`/api/sessions/${sessionId}/report/regenerate`).set(CSRF).expect(409);
    await prisma.assessment.update({ where: { sessionId }, data: { status: 'FAILED' } });
    await student.post(`/api/sessions/${sessionId}/report/regenerate`).set(CSRF).expect(202);
    expect((await prisma.assessment.findUnique({ where: { sessionId } }))?.status).toBe('PENDING');
  });

  it('luyện lại dùng đúng phiên bản ca của phiên trước', async () => {
    const res = await student.post('/api/sessions').set(CSRF).send({ caseId, acceptedRules: true, retryOf: sessionId }).expect(201);
    const [a, b] = await Promise.all([
      prisma.practiceSession.findUnique({ where: { id: sessionId } }),
      prisma.practiceSession.findUnique({ where: { id: res.body.id } }),
    ]);
    expect(b?.caseVersionId).toBe(a?.caseVersionId);
    await student.post(`/api/sessions/${res.body.id}/end`).set(CSRF).expect(200);
  });
});
