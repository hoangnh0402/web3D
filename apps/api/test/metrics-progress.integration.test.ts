import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type TestAgent from 'supertest/lib/agent';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createApp, createUser, CSRF, login, TEST_DB } from './helpers';

/** Số đo tốc độ ẩn danh và tiến bộ theo kỹ năng */
describe.skipIf(!TEST_DB)('Số đo tốc độ và tiến bộ (tích hợp)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let student: TestAgent;
  let other: TestAgent;
  let admin: TestAgent;
  let studentId: string;
  let versionId: string;

  beforeAll(async () => {
    const ctx = await createApp();
    app = ctx.app;
    prisma = ctx.prisma;
    const owner = await createUser(prisma, ctx.passwords, 'gv_do', 'LECTURER');
    studentId = (await createUser(prisma, ctx.passwords, 'sv_do', 'STUDENT')).id;
    await createUser(prisma, ctx.passwords, 'sv_do_khac', 'STUDENT');
    await createUser(prisma, ctx.passwords, 'qtv_do', 'ADMIN');
    const c = await prisma.case.create({ data: { title: 'Ca tiến bộ', ownerId: owner.id, status: 'PUBLISHED' } });
    versionId = (
      await prisma.caseVersion.create({
        data: { caseId: c.id, versionNo: 1, profile: { clientName: 'Hà Linh' }, rubric: {}, difficulty: 1, skills: ['EMPATHY'], maxDurationMin: 25, avatarKey: 'a' },
      })
    ).id;
    student = (await login(app, 'sv_do')).agent;
    other = (await login(app, 'sv_do_khac')).agent;
    admin = (await login(app, 'qtv_do')).agent;
  });

  afterAll(async () => {
    await app?.close();
  });

  const room = { kind: 'ROOM', page: '/session/:id', readyMs: 2000, freezeMs: 180, fps: 29.5, quality: 0, cores: 8, mobile: false };

  it('chỉ người đã đăng nhập gửi được, từ chối mã thật và trường lạ, không lưu người gửi', async () => {
    await request(app.getHttpServer()).post('/api/metrics').set(CSRF).send(room).expect(401);
    await student.post('/api/metrics').send(room).expect(403);
    await student.post('/api/metrics').set(CSRF).send({ ...room, page: '/session/0198c2f0-7a1b-7c3d-9e4f-0123456789ab' }).expect(400);
    await student.post('/api/metrics').set(CSRF).send({ ...room, noiDung: 'x' }).expect(400);
    await student.post('/api/metrics').set(CSRF).send(room).expect(204);
    const [row] = await prisma.clientMetric.findMany();
    expect(Object.keys(row!).sort()).toEqual(['cores', 'createdAt', 'fps', 'freezeMs', 'id', 'kind', 'mobile', 'page', 'quality', 'readyMs']);
  });

  it('quản trị viên thấy số tổng hợp', async () => {
    await student.post('/api/metrics').set(CSRF).send({ ...room, readyMs: 4000, fps: 20, quality: 1 }).expect(204);
    await student.post('/api/metrics').set(CSRF).send({ kind: 'PAGE', page: '/student', readyMs: 800, mobile: true }).expect(204);
    const speed = (await admin.get('/api/admin/status').expect(200)).body.speed;
    expect(speed.find((s: { kind: string }) => s.kind === 'ROOM')).toMatchObject({ page: '/session/:id', samples: 2, readyP50: 3000, readyP90: 3800, freezeP90: 180, fpsP50: 25, reducedShare: 0.5 });
    expect(speed.find((s: { kind: string }) => s.kind === 'PAGE')).toMatchObject({ samples: 1, readyP50: 800, freezeP90: null, fpsP50: null, reducedShare: null });
    await student.get('/api/admin/status').expect(403);
  });

  it('tiến bộ chỉ gồm phiên của mình đã có báo cáo và còn hiệu lực, ưu tiên mức giảng viên', async () => {
    const session = (day: number, aiLevel: number, over: { lecturerLevel?: number; status?: 'READY' | 'PENDING'; recordStatus?: 'ACTIVE' | 'DELETED' } = {}) =>
      prisma.practiceSession.create({
        data: {
          userId: studentId,
          caseVersionId: versionId,
          status: 'ENDED',
          endedAt: new Date(Date.UTC(2026, 11, day)),
          recordStatus: over.recordStatus ?? 'ACTIVE',
          assessment: { create: { status: over.status ?? 'READY', scores: { create: [{ skillCode: 'EMPATHY', aiLevel, lecturerLevel: over.lecturerLevel ?? null }] } } },
        },
      });
    await session(3, 2, { lecturerLevel: 3 });
    await session(1, 1);
    await session(4, 4, { status: 'PENDING' });
    await session(5, 4, { recordStatus: 'DELETED' });
    const mine = (await student.get('/api/progress').expect(200)).body;
    expect(mine.map((p: { levels: { level: number }[] }) => p.levels[0]!.level)).toEqual([1, 3]);
    expect(mine[0]).toMatchObject({ caseTitle: 'Ca tiến bộ', activity: 'COUNSELING' });
    expect((await other.get('/api/progress').expect(200)).body).toEqual([]);
    await admin.get('/api/progress').expect(403);
  });
});
