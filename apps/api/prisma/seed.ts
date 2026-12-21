/**
 * Dữ liệu ban đầu theo docs/srs/04 mục 6:
 * - Một quản trị viên đầu tiên, lấy từ SEED_ADMIN_USERNAME và SEED_ADMIN_PASSWORD.
 * - Ca tham vấn (ca chuẩn Minh Anh, 3 ca mẫu, thư viện 16 chủ đề) và 16 tình huống sư phạm, tham số hệ thống mặc định.
 *   Production: ca ở trạng thái Nháp chờ giảng viên duyệt. Dev: ca được xuất bản sẵn để thử phiên thực hành.
 * - Ngoài production: thêm tài khoản thử và một lớp mẫu để phát triển.
 * Chạy lại nhiều lần vẫn an toàn: bản ghi đã có thì giữ nguyên.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import * as argon2 from 'argon2';
import { BAREM_CRITERIA, BAREM_VERSION, PEDAGOGY_RUBRIC_VERSION, PEDAGOGY_SKILL_CODES, SKILL_CODES } from '@lab-fourt/shared';
import { COUNSELING_LIBRARY } from './cases/counseling-library';
import { PEDAGOGY_CASES } from './cases/pedagogy';
import type { SeedCase } from './cases/types';
import { DETAILED_SEED_CASES } from '../src/ai-gateway/case-guidance';
import { PrismaClient, type Prisma, type Role } from '../src/generated/prisma/client';
import { DEFAULT_SETTINGS } from '../src/settings/settings.service';

try {
  process.loadEnvFile();
} catch {
  // Không có .env: dùng biến môi trường của hệ thống
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Thiếu DATABASE_URL');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
const production = process.env.NODE_ENV === 'production';
const hash = (p: string) => argon2.hash(p, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });

/** Tài khoản thử, chỉ tạo ngoài production. Mật khẩu chung để dễ thử, buộc đổi ở lần đăng nhập đầu. */
export const DEV_PASSWORD = 'LabFourT2026';
const DEV_USERS: { username: string; fullName: string; role: Role }[] = [
  { username: 'giangvien', fullName: 'Nguyễn Thu Trang', role: 'LECTURER' },
  { username: 'sinhvien1', fullName: 'Trần Minh Anh', role: 'STUDENT' },
  { username: 'sinhvien2', fullName: 'Lê Hoàng Nam', role: 'STUDENT' },
];

const RUBRIC = {
  version: BAREM_VERSION,
  skills: SKILL_CODES,
  criteria: BAREM_CRITERIA.map((c) => c.code),
  levels: [1, 2, 3, 4],
};

/** Phòng sư phạm chấm 5 tiêu chí riêng, không dùng Barem tham vấn */
const PEDAGOGY_RUBRIC = { version: PEDAGOGY_RUBRIC_VERSION, skills: PEDAGOGY_SKILL_CODES, levels: [1, 2, 3, 4] };

const rubricOf = (c: SeedCase) =>
  (c.profile as { activity?: string }).activity === 'PEDAGOGY' ? PEDAGOGY_RUBRIC : RUBRIC;

/**
 * Toàn bộ 4 ca mẫu chuẩn với đặc tả nhân vật chi tiết (bản đồ tiết lộ 3 lớp,
 * 6 trạng thái cảm xúc, ma trận phản ứng 9 tình huống và ranh giới an toàn):
 * 1. "Áp lực trong học tập" — Nguyễn Minh Anh (17 tuổi, lớp 12, đã duyệt chuyên môn)
 * 2. "Áp lực học tập" — Hà Linh (20 tuổi, sinh viên năm hai)
 * 3. "Khó khăn trong mối quan hệ" — Tuấn Kiệt (22 tuổi, sinh viên năm cuối)
 * 4. "Thích nghi với thay đổi" — Mai Phương (19 tuổi, tân sinh viên)
 */
const CASES: SeedCase[] = [
  ...DETAILED_SEED_CASES.map(
    (c): SeedCase => ({
      title: c.title,
      avatarKey: c.avatarKey,
      difficulty: c.difficulty,
      minutes: c.minutes,
      skills: c.skills,
      contentReviewStatus: c.contentReviewStatus,
      syncProfile: c.syncProfile,
      profile: c.profile as unknown as Prisma.InputJsonValue,
    }),
  ),
  ...COUNSELING_LIBRARY,
  ...PEDAGOGY_CASES,
];

/** Xuất bản ngay khi ca đã duyệt, hoặc ở môi trường dev; ca nguy cơ cao luôn giữ Nháp (OI-03) */
const publish = (c: SeedCase) => !c.holdUntilSafetyProtocol && (!production || c.contentReviewStatus === 'APPROVED');

async function upsertUser(username: string, fullName: string, role: Role, password: string) {
  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) return existing;
  return prisma.user.create({
    data: { username, fullName, role, passwordHash: await hash(password), mustChangePassword: true },
  });
}

async function main() {
  const adminUser = process.env.SEED_ADMIN_USERNAME;
  const adminPass = process.env.SEED_ADMIN_PASSWORD;
  if (!adminUser || !adminPass) throw new Error('Thiếu SEED_ADMIN_USERNAME hoặc SEED_ADMIN_PASSWORD');
  if (production && adminPass.length < 12) throw new Error('Mật khẩu quản trị viên đầu tiên cần ít nhất 12 ký tự');
  const admin = await upsertUser(adminUser, 'Quản trị viên', 'ADMIN', adminPass);

  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await prisma.systemSetting.upsert({ where: { key }, update: {}, create: { key, value } });
  }

  let owner = admin;
  if (!production) {
    const users = [];
    for (const u of DEV_USERS) users.push(await upsertUser(u.username, u.fullName, u.role, DEV_PASSWORD));
    owner = users[0]!;
    const cls =
      (await prisma.class.findFirst({ where: { name: 'Tham vấn K68' } })) ??
      (await prisma.class.create({ data: { name: 'Tham vấn K68', term: 'Học kỳ 1, 2026-2027' } }));
    for (const u of users) {
      await prisma.classMember.upsert({
        where: { classId_userId: { classId: cls.id, userId: u.id } },
        update: {},
        create: { classId: cls.id, userId: u.id, memberRole: u.role === 'LECTURER' ? 'LECTURER' : 'STUDENT' },
      });
    }
  }

  for (const c of CASES) {
    const existing = await prisma.case.findFirst({ where: { title: c.title }, include: { currentVersion: true } });
    if (existing) {
      // Cập nhật hồ sơ chuẩn hoặc xuất bản bản nháp ở môi trường dev
      if (c.holdUntilSafetyProtocol) continue;
      if (existing.currentVersion && (c.syncProfile || (!production && !existing.currentVersion.publishedAt))) {
        await prisma.caseVersion.update({
          where: { id: existing.currentVersion.id },
          data: {
            profile: c.profile,
            rubric: rubricOf(c),
            difficulty: c.difficulty,
            skills: c.skills,
            maxDurationMin: c.minutes,
            avatarKey: c.avatarKey,
            ...(c.contentReviewStatus ? { contentReviewStatus: c.contentReviewStatus } : {}),
            ...(!production && !existing.currentVersion.publishedAt ? { publishedAt: new Date() } : {}),
          },
        });
        if (!production) await prisma.case.update({ where: { id: existing.id }, data: { status: 'PUBLISHED' } });
      }
      continue;
    }
    const created = await prisma.case.create({ data: { title: c.title, ownerId: owner.id, status: 'DRAFT' } });
    const version = await prisma.caseVersion.create({
      data: {
        caseId: created.id,
        versionNo: 1,
        profile: c.profile,
        rubric: rubricOf(c),
        difficulty: c.difficulty,
        skills: c.skills,
        maxDurationMin: c.minutes,
        avatarKey: c.avatarKey,
        contentReviewStatus: c.contentReviewStatus ?? 'PENDING',
        // Ca đã được phê duyệt hoặc môi trường dev: xuất bản sẵn để thực hành ngay
        publishedAt: publish(c) ? new Date() : null,
      },
    });
    await prisma.case.update({
      where: { id: created.id },
      data: { currentVersionId: version.id, status: publish(c) ? 'PUBLISHED' : 'DRAFT' },
    });
  }

  console.log(`Seed xong: quản trị viên "${adminUser}"${production ? '' : `, tài khoản thử dùng mật khẩu ${DEV_PASSWORD}`}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
