import {
  activitySchema,
  counterpartRoleSchema,
  emotionSchema,
  schoolLevelOf,
  type Activity,
  type CounterpartRole,
  type PedagogyBrief,
  type SchoolLevel,
} from '@lab-fourt/shared';
import { z } from 'zod';

/**
 * Hồ sơ ca lưu trong case_versions.profile (docs/srs/04 mục 5).
 * Chỉ kiểm tra các trường phần web cần đọc; phần còn lại gửi nguyên vẹn cho dịch vụ AI.
 * Hồ sơ không có activity là ca tham vấn (dữ liệu trước khi có phòng sư phạm).
 */
export const caseProfileSchema = z
  .object({
    activity: activitySchema.catch('COUNSELING').default('COUNSELING'),
    counterpartRole: counterpartRoleSchema.optional().catch(undefined),
    grade: z.number().int().min(1).max(12).optional().catch(undefined),
    topicGroup: z.string().default(''),
    clientName: z.string(),
    clientAge: z.number().int().optional(),
    summary: z.string().default(''),
    background: z.string().default(''),
    mainIssue: z.string().default(''),
    learningObjectives: z.array(z.string()).default([]),
    /** Câu mở đầu của nhân vật, hiện ngay khi vào phòng */
    opening: z.object({ text: z.string(), emotion: emotionSchema.optional() }).optional(),
    // Phần công khai của tình huống sư phạm
    situation: z.string().default(''),
    location: z.string().default(''),
    learnerRole: z.string().default(''),
    task: z.string().default(''),
    canTalkPrivately: z.boolean().default(false),
  })
  .passthrough();

export type CaseProfile = z.infer<typeof caseProfileSchema>;

const EMPTY: CaseProfile = {
  activity: 'COUNSELING',
  topicGroup: '',
  clientName: 'Thân chủ',
  summary: '',
  background: '',
  mainIssue: '',
  learningObjectives: [],
  situation: '',
  location: '',
  learnerRole: '',
  task: '',
  canTalkPrivately: false,
};

export const readProfile = (value: unknown): CaseProfile => {
  const parsed = caseProfileSchema.safeParse(value);
  return parsed.success ? parsed.data : EMPTY;
};

export const activityOf = (value: unknown): Activity => readProfile(value).activity;

/** Vai AI đóng: ca tham vấn luôn là thân chủ, ca sư phạm mặc định là học sinh */
export const counterpartOf = (p: CaseProfile): CounterpartRole =>
  p.activity === 'PEDAGOGY' ? (p.counterpartRole && p.counterpartRole !== 'CLIENT' ? p.counterpartRole : 'STUDENT') : 'CLIENT';

export const schoolLevelOfProfile = (p: CaseProfile): SchoolLevel | null => schoolLevelOf(p.grade);

/** Phần công khai của ca sư phạm cho trang chuẩn bị và phòng thực hành. Không chứa hồ sơ ẩn. */
export const pedagogyBriefOf = (p: CaseProfile): PedagogyBrief | null =>
  p.activity === 'PEDAGOGY'
    ? {
        situation: p.situation,
        location: p.location,
        learnerRole: p.learnerRole || 'Giáo viên',
        task: p.task,
        canTalkPrivately: p.canTalkPrivately && counterpartOf(p) === 'STUDENT',
      }
    : null;

/** Hồ sơ gửi dịch vụ AI: luôn kèm activity để dịch vụ chọn đúng vai và bộ tiêu chí */
export const profileForAi = (value: unknown): unknown => {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  return { ...raw, activity: activityOf(value), counterpartRole: counterpartOf(readProfile(value)) };
};
