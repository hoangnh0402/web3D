import type { Role } from '@lab-fourt/shared';

/** Tài khoản mẫu do seed tạo, dùng cho Đăng nhập trải nghiệm (DEMO_LOGIN_ENABLED) */
export const DEMO_ACCOUNTS: Record<Role, string> = {
  STUDENT: 'sinhvien1',
  LECTURER: 'giangvien',
  ADMIN: 'admin',
};

export const isDemoAccount = (username: string) => Object.values(DEMO_ACCOUNTS).includes(username);
