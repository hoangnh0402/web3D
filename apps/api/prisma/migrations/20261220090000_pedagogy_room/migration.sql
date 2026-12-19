-- Phòng tình huống sư phạm: cảm xúc Bực tức, 5 tiêu chí sư phạm và ngữ cảnh Trước lớp / Trao đổi riêng của từng lượt.
-- Chỉ thêm giá trị và cột cho phép null, dữ liệu tham vấn hiện có không đổi.
ALTER TYPE "Emotion" ADD VALUE IF NOT EXISTS 'ANGRY';

ALTER TYPE "SkillCode" ADD VALUE IF NOT EXISTS 'PED_INQUIRY';
ALTER TYPE "SkillCode" ADD VALUE IF NOT EXISTS 'PED_COMMUNICATION';
ALTER TYPE "SkillCode" ADD VALUE IF NOT EXISTS 'PED_CLASSROOM';
ALTER TYPE "SkillCode" ADD VALUE IF NOT EXISTS 'PED_RESOLUTION';
ALTER TYPE "SkillCode" ADD VALUE IF NOT EXISTS 'PED_SAFETY';

CREATE TYPE "TalkSetting" AS ENUM ('CLASS', 'PRIVATE');

ALTER TABLE "messages" ADD COLUMN "setting" "TalkSetting";
