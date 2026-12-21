-- Theo dõi mức dùng giọng nói đầu ra (TTS Chirp 3 HD) để đối chiếu chi phí
ALTER TYPE "AiUsageKind" ADD VALUE IF NOT EXISTS 'TTS';

ALTER TABLE "ai_usage" ADD COLUMN IF NOT EXISTS "characters" INTEGER;
