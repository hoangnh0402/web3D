import { talkSettingSchema, type TalkSetting } from '@lab-fourt/shared';

/** Ngữ cảnh hiện tại của phòng sư phạm, lưu trong clientState. Phòng tham vấn không có ngữ cảnh. */
export const settingOf = (clientState: unknown, applies: boolean): TalkSetting | null => {
  if (!applies) return null;
  const raw = clientState && typeof clientState === 'object' ? (clientState as Record<string, unknown>).setting : undefined;
  return talkSettingSchema.safeParse(raw).data ?? 'CLASS';
};

