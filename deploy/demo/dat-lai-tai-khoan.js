// Chạy bên trong container api (đã có argon2 và biến SEED_ADMIN_*), đọc từ stdin: node -
// In ra câu lệnh SQL đặt lại 4 tài khoản demo về đúng mật khẩu trong tài liệu hướng dẫn.
// Không in mật khẩu, chỉ in mã băm.
const argon2 = require('argon2');

// Trùng với DEV_PASSWORD trong apps/api/prisma/seed.ts
const DEV_PASSWORD = 'LabFourT2026';
const adminUser = process.env.SEED_ADMIN_USERNAME;
const adminPass = process.env.SEED_ADMIN_PASSWORD;
if (!adminUser || !adminPass) {
  console.error('Thiếu SEED_ADMIN_USERNAME hoặc SEED_ADMIN_PASSWORD');
  process.exit(1);
}

const accounts = [
  [adminUser, adminPass],
  ['giangvien', DEV_PASSWORD],
  ['sinhvien1', DEV_PASSWORD],
  ['sinhvien2', DEV_PASSWORD],
];
// Cùng tham số với seed.ts và PasswordService
const hash = (p) => argon2.hash(p, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

(async () => {
  const lines = ['begin;'];
  for (const [username, password] of accounts) {
    lines.push(
      `update users set password_hash = ${q(await hash(password))}, must_change_password = false, status = 'ACTIVE',` +
        ` failed_login_count = 0, locked_until = null, updated_at = now() where username = ${q(username)};`,
    );
  }
  // Đăng xuất mọi phiên cũ của các tài khoản này
  lines.push(`delete from auth_sessions where user_id in (select id from users where username in (${accounts.map((a) => q(a[0])).join(',')}));`);
  lines.push('commit;');
  process.stdout.write(lines.join('\n') + '\n');
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
