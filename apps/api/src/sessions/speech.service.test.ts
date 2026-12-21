import { ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AiGateway } from '../ai-gateway/ai-gateway.types';
import { TtsService } from '../ai-gateway/tts.service';
import { loadEnv } from '../config/env';
import type { PrismaService } from '../prisma/prisma.service';
import type { SessionAccessService } from './session-access.service';
import type { SessionLifecycleService } from './session-lifecycle.service';
import { SpeechService } from './speech.service';

const user = { id: 'u-1', sessionId: 'auth-1', username: 'sv1', fullName: 'SV', role: 'STUDENT' as const, mustChangePassword: false };

const makeSession = () => ({
  id: 'ses-1',
  status: 'IN_PROGRESS' as const,
  startedAt: new Date(),
  caseVersion: {
    maxDurationMin: 25,
    avatarKey: 'a',
    profile: { clientName: 'Nguyễn Minh Anh', clientGender: 'Nữ', clientAge: 17 },
  },
  messages: [
    { seq: 1, speaker: 'CLIENT', content: 'Em cũng không biết bắt đầu từ đâu.' },
    { seq: 2, speaker: 'STUDENT', content: 'Chào em, cứ từ từ chia sẻ nhé.' },
  ],
});

describe('SpeechService (STT & TTS)', () => {
  it('tạo giọng nói cho lượt của nhân vật AI, ghi nhận ký tự sử dụng và dùng lại bộ đệm khi Phát lại', async () => {
    const createUsage = vi.fn().mockResolvedValue({});
    const prisma = { aiUsage: { create: createUsage } } as unknown as PrismaService;
    const access = { loadOwned: vi.fn().mockResolvedValue(makeSession()) } as unknown as SessionAccessService;
    const lifecycle = { isOverdue: vi.fn().mockReturnValue(false) } as unknown as SessionLifecycleService;
    const ai = { transcribe: vi.fn() } as unknown as AiGateway;
    const tts = new TtsService(loadEnv({ DATABASE_URL: 'postgresql://test', TTS_PROVIDER: 'mock' }));
    const spySynth = vi.spyOn(tts, 'synthesize');

    const service = new SpeechService(prisma, access, lifecycle, ai, tts);
    const first = await service.synthesizeMessage('ses-1', 1, user);
    const second = await service.synthesizeMessage('ses-1', 1, user);

    expect(first.voiceName).toBe('vi-VN-Chirp3-HD-Aoede');
    expect(first.mimeType).toBe('audio/wav');
    expect(second.audio.equals(first.audio)).toBe(true);
    expect(spySynth).toHaveBeenCalledTimes(1);
    expect(createUsage).toHaveBeenCalledTimes(1);
    expect(createUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          sessionId: 'ses-1',
          kind: 'TTS',
          model: 'vi-VN-Chirp3-HD-Aoede',
          characters: 'Em cũng không biết bắt đầu từ đâu.'.length,
          outcome: 'SUCCESS',
        }),
      }),
    );

    // Không cho phép tạo TTS cho lượt của chính sinh viên hoặc lượt không tồn tại
    await expect(service.synthesizeMessage('ses-1', 2, user)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('từ chối tạo giọng nói khi TTS_PROVIDER=none và từ chối STT khi phiên đã quá giờ', async () => {
    const prisma = { aiUsage: { create: vi.fn() } } as unknown as PrismaService;
    const access = { loadOwned: vi.fn().mockResolvedValue(makeSession()) } as unknown as SessionAccessService;
    const lifecycle = { isOverdue: vi.fn().mockReturnValue(true) } as unknown as SessionLifecycleService;
    const ai = { transcribe: vi.fn() } as unknown as AiGateway;
    const tts = new TtsService(loadEnv({ DATABASE_URL: 'postgresql://test', TTS_PROVIDER: 'none' }));

    const service = new SpeechService(prisma, access, lifecycle, ai, tts);
    await expect(service.synthesizeMessage('ses-1', 1, user)).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(
      service.transcribe('ses-1', user, { buffer: Buffer.from('abc'), mimetype: 'audio/webm', size: 3 }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
