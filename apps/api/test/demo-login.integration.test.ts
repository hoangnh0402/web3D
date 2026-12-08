import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, createUser, CSRF, TEST_DB } from './helpers';

/** Đăng nhập trải nghiệm theo vai trò, không cần mật khẩu */
describe.skipIf(!TEST_DB)('Đăng nhập trải nghiệm (tích hợp)', () => {
  let app: INestApplication;

  afterEach(async () => {
    await app?.close();
  });

  it('mặc định tắt: không tạo được phiên', async () => {
    const ctx = await createApp();
    app = ctx.app;
    await createUser(ctx.prisma, ctx.passwords, 'admin', 'ADMIN');
    const res = await request(app.getHttpServer()).post('/api/auth/demo-login').set(CSRF).send({ role: 'ADMIN' }).expect(404);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('khi bật: vào thẳng cả ba vai trò, không bị bắt đổi mật khẩu; tài khoản bị khóa thì từ chối', async () => {
    const ctx = await createApp({ DEMO_LOGIN_ENABLED: 'true' });
    app = ctx.app;
    const http = app.getHttpServer();
    expect((await request(http).get('/api/auth/options').expect(200)).body.demoLoginEnabled).toBe(true);
    for (const [role, username, page] of [
      ['STUDENT', 'sinhvien1', '/api/assignments/mine'],
      ['LECTURER', 'giangvien', '/api/lecturer/classes'],
      ['ADMIN', 'admin', '/api/admin/users'],
    ] as const) {
      const user = await createUser(ctx.prisma, ctx.passwords, username, role);
      await ctx.prisma.user.update({ where: { id: user.id }, data: { mustChangePassword: true, status: 'ACTIVE' } });
      const agent = request.agent(http);
      const res = await agent.post('/api/auth/demo-login').set(CSRF).send({ role }).expect(200);
      expect(res.body).toMatchObject({ username, role, mustChangePassword: false });
      await agent.get(page).expect(200);
    }
    await ctx.prisma.user.update({ where: { username: 'sinhvien1' }, data: { status: 'LOCKED' } });
    await request(http).post('/api/auth/demo-login').set(CSRF).send({ role: 'STUDENT' }).expect(404);
    await request(http).post('/api/auth/demo-login').set(CSRF).send({ role: 'KHAC' }).expect(400);
  });
});
