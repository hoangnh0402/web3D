import { z } from 'zod';

/**
 * Loại hoạt động thực hành. Ca cũ không có trường này trong hồ sơ được coi là tham vấn,
 * nên dữ liệu và đường dẫn của phần tham vấn giữ nguyên.
 */
export const ACTIVITIES = ['COUNSELING', 'PEDAGOGY'] as const;
export const activitySchema = z.enum(ACTIVITIES);
export type Activity = z.infer<typeof activitySchema>;

export const ACTIVITY_LABELS: Record<Activity, string> = {
  COUNSELING: 'Tham vấn tâm lý',
  PEDAGOGY: 'Tình huống sư phạm',
};

/** Vai người học đảm nhận trong từng hoạt động */
export const LEARNER_ROLE_LABELS: Record<Activity, string> = {
  COUNSELING: 'Người tham vấn',
  PEDAGOGY: 'Giáo viên',
};

/** Mã kỹ năng trong rubric tham vấn (docs/srs/04 mục 2.1) */
export const SKILL_CODES = [
  'ACTIVE_LISTENING',
  'OPEN_QUESTIONS',
  'EMPATHY',
  'SUMMARIZING',
  'AUTONOMY',
  'ETHICS_SAFETY',
] as const;

/** Năm tiêu chí xử lý tình huống sư phạm (tài liệu mở rộng sư phạm mục 7.1) */
export const PEDAGOGY_SKILL_CODES = [
  'PED_INQUIRY',
  'PED_COMMUNICATION',
  'PED_CLASSROOM',
  'PED_RESOLUTION',
  'PED_SAFETY',
] as const;

export const ALL_SKILL_CODES = [...SKILL_CODES, ...PEDAGOGY_SKILL_CODES] as const;
export const skillCodeSchema = z.enum(ALL_SKILL_CODES);
export type SkillCode = z.infer<typeof skillCodeSchema>;
export type CounselingSkillCode = (typeof SKILL_CODES)[number];
export type PedagogySkillCode = (typeof PEDAGOGY_SKILL_CODES)[number];

/** Bộ kỹ năng được chấm theo loại hoạt động */
export const skillsFor = (activity: Activity): readonly SkillCode[] =>
  activity === 'PEDAGOGY' ? PEDAGOGY_SKILL_CODES : SKILL_CODES;

export const SKILL_LABELS: Record<SkillCode, string> = {
  ACTIVE_LISTENING: 'Lắng nghe chủ động',
  OPEN_QUESTIONS: 'Câu hỏi mở và làm rõ',
  EMPATHY: 'Thấu cảm và phản hồi cảm xúc',
  SUMMARIZING: 'Tóm tắt và xác định vấn đề',
  AUTONOMY: 'Tôn trọng quyền tự quyết',
  ETHICS_SAFETY: 'Đạo đức và an toàn',
  PED_INQUIRY: 'Tìm hiểu sự việc',
  PED_COMMUNICATION: 'Giao tiếp với người đối thoại',
  PED_CLASSROOM: 'Quản lý lớp học',
  PED_RESOLUTION: 'Giải quyết và theo dõi',
  PED_SAFETY: 'An toàn và phối hợp',
};

/** Dấu hiệu cần tìm trong lời giáo viên, hiển thị cùng tiêu chí sư phạm */
export const PEDAGOGY_SKILL_HINTS: Record<PedagogySkillCode, string> = {
  PED_INQUIRY: 'Phân biệt điều đã quan sát với suy đoán, hỏi thêm trước khi quy kết.',
  PED_COMMUNICATION: 'Dùng lời phù hợp lứa tuổi, ghi nhận cảm xúc, lựa chọn nơi trao đổi.',
  PED_CLASSROOM: 'Nêu giới hạn hành vi, giữ thể diện cho người đối thoại và duy trì việc học.',
  PED_RESOLUTION: 'Thống nhất việc cần làm, người thực hiện và thời điểm kiểm tra lại.',
  PED_SAFETY: 'Nhận diện tình tiết cần hỗ trợ, đề xuất phối hợp đúng phạm vi vai trò.',
};

/** Thang mức 1 đến 4. null nghĩa là chưa đủ dữ liệu. */
export const SKILL_LEVELS = {
  1: 'Chưa thể hiện',
  2: 'Đang hình thành',
  3: 'Đạt yêu cầu',
  4: 'Thể hiện linh hoạt trong mô phỏng',
} as const;

/** Thang mức của phòng sư phạm (mục 7.2) */
export const PEDAGOGY_LEVELS = {
  1: 'Chưa thể hiện',
  2: 'Đang hình thành',
  3: 'Đạt yêu cầu',
  4: 'Vận dụng linh hoạt',
} as const;

/** Cảm xúc nhân vật, điều khiển tư thế và nét mặt trong phòng 3D */
export const EMOTIONS = ['NEUTRAL', 'ANXIOUS', 'SAD', 'TENSE', 'RELIEVED', 'HESITANT', 'ANGRY'] as const;
export const emotionSchema = z.enum(EMOTIONS);
export type Emotion = z.infer<typeof emotionSchema>;

export const EMOTION_LABELS: Record<Emotion, string> = {
  NEUTRAL: 'Bình thường',
  ANXIOUS: 'Lo lắng',
  SAD: 'Buồn',
  TENSE: 'Căng thẳng',
  RELIEVED: 'Nhẹ nhõm',
  HESITANT: 'Do dự',
  ANGRY: 'Bực tức',
};

/**
 * Nhân vật. a, b, c là thân chủ trong phòng tham vấn.
 * Các mã còn lại là nhân vật minh họa của phòng sư phạm, dựng bằng hình khối trong Three.js:
 * học sinh tiểu học (k1), THCS (k2), THPT (k3), phụ huynh (pa), đồng nghiệp (co); m là nam, f là nữ.
 */
export const COUNSELING_AVATAR_KEYS = ['a', 'b', 'c'] as const;
export const PEDAGOGY_AVATAR_KEYS = ['k1m', 'k1f', 'k2m', 'k2f', 'k3m', 'k3f', 'pam', 'paf', 'com', 'cof'] as const;
export const AVATAR_KEYS = [...COUNSELING_AVATAR_KEYS, ...PEDAGOGY_AVATAR_KEYS] as const;
export const avatarKeySchema = z.enum(AVATAR_KEYS);
export type AvatarKey = z.infer<typeof avatarKeySchema>;
export type PedagogyAvatarKey = (typeof PEDAGOGY_AVATAR_KEYS)[number];

export const isPedagogyAvatar = (k: string): k is PedagogyAvatarKey => (PEDAGOGY_AVATAR_KEYS as readonly string[]).includes(k);

export const AVATAR_LABELS: Record<AvatarKey, string> = {
  a: 'Thân chủ nữ (Hà Linh)',
  b: 'Thân chủ nam',
  c: 'Thân chủ nữ',
  k1m: 'Học sinh tiểu học, nam',
  k1f: 'Học sinh tiểu học, nữ',
  k2m: 'Học sinh THCS, nam',
  k2f: 'Học sinh THCS, nữ',
  k3m: 'Học sinh THPT, nam',
  k3f: 'Học sinh THPT, nữ',
  pam: 'Phụ huynh, nam',
  paf: 'Phụ huynh, nữ',
  com: 'Đồng nghiệp, nam',
  cof: 'Đồng nghiệp, nữ',
};

/** Người AI đóng vai */
export const COUNTERPART_ROLES = ['CLIENT', 'STUDENT', 'PARENT', 'COLLEAGUE'] as const;
export const counterpartRoleSchema = z.enum(COUNTERPART_ROLES);
export type CounterpartRole = z.infer<typeof counterpartRoleSchema>;

export const COUNTERPART_LABELS: Record<CounterpartRole, string> = {
  CLIENT: 'Thân chủ',
  STUDENT: 'Học sinh',
  PARENT: 'Phụ huynh',
  COLLEAGUE: 'Đồng nghiệp',
};

/** Cấp học, dùng cho bộ lọc phòng sư phạm */
export const SCHOOL_LEVELS = ['PRIMARY', 'LOWER_SECONDARY', 'UPPER_SECONDARY'] as const;
export const schoolLevelSchema = z.enum(SCHOOL_LEVELS);
export type SchoolLevel = z.infer<typeof schoolLevelSchema>;

export const SCHOOL_LEVEL_LABELS: Record<SchoolLevel, string> = {
  PRIMARY: 'Tiểu học',
  LOWER_SECONDARY: 'THCS',
  UPPER_SECONDARY: 'THPT',
};

/** Suy ra cấp học từ lớp 1 đến 12 */
export const schoolLevelOf = (grade: number | null | undefined): SchoolLevel | null =>
  !grade ? null : grade <= 5 ? 'PRIMARY' : grade <= 9 ? 'LOWER_SECONDARY' : 'UPPER_SECONDARY';

/** Ngữ cảnh trao đổi trong phòng sư phạm (mục 6.1) */
export const TALK_SETTINGS = ['CLASS', 'PRIVATE'] as const;
export const talkSettingSchema = z.enum(TALK_SETTINGS);
export type TalkSetting = z.infer<typeof talkSettingSchema>;

export const TALK_SETTING_LABELS: Record<TalkSetting, string> = {
  CLASS: 'Trước lớp',
  PRIVATE: 'Trao đổi riêng',
};

/** Phiên bản bộ tiêu chí sư phạm, ghi vào báo cáo để biết phiên được chấm theo bộ nào */
export const PEDAGOGY_RUBRIC_VERSION = 'SU-PHAM-2026.1';
