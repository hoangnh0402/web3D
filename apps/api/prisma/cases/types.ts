import type { AvatarKey, SkillCode } from '@lab-fourt/shared';
import type { Prisma } from '../../src/generated/prisma/client';

/** Một ca trong dữ liệu ban đầu. Nội dung là bản thảo chờ nhóm chuyên môn duyệt. */
export interface SeedCase {
  title: string;
  avatarKey: AvatarKey;
  difficulty: 1 | 2 | 3;
  minutes: number;
  skills: SkillCode[];
  contentReviewStatus?: 'PENDING' | 'APPROVED';
  /** Cập nhật lại hồ sơ cho bản hiện hành nếu đã tồn tại từ trước */
  syncProfile?: boolean;
  /**
   * Không xuất bản kể cả ở môi trường phát triển, cho đến khi có quy trình xử lý nội dung nguy cơ cao (OI-03).
   * Ca vẫn được tạo ở trạng thái Nháp để giảng viên soạn và duyệt.
   */
  holdUntilSafetyProtocol?: boolean;
  profile: Prisma.InputJsonValue;
}
