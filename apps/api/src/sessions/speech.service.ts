import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AI_GATEWAY, type AiGateway } from '../ai-gateway/ai-gateway.types';
import { TtsService } from '../ai-gateway/tts.service';
import { PrismaService } from '../prisma/prisma.service';
import type { SessionUser } from '../common/request';
import { SessionAccessService } from './session-access.service';
import { SessionLifecycleService } from './session-lifecycle.service';

/** Định dạng trình duyệt ghi được (docs/srs/06 mục 5.3) */
const ACCEPTED = /^audio\/(webm|mp4|ogg|wav|x-m4a|mpeg)(;.*)?$/;
export const AUDIO_MAX_BYTES = 10 * 1024 * 1024;
const STT_TIMEOUT_MS = 15_000;
const TTS_TIMEOUT_MS = 45_000;
const TTS_CACHE_MAX = 60;

export interface UploadedAudio {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

export interface SynthesizedSpeech {
  audio: Buffer;
  mimeType: string;
  voiceName: string;
}

/**
 * Xử lý giọng nói đầu vào (STT) và đầu ra (TTS) cho phiên thực hành:
 * - STT: chuyển tiếp âm thanh sang Groq/OpenAI Whisper, trả văn bản để sinh viên sửa trước khi gửi (FR-CONV-04).
 *   Âm thanh đầu vào chỉ nằm trong bộ nhớ yêu cầu, không lưu đĩa hay CSDL (FR-CONV-09).
 * - TTS: tạo giọng nói tiếng Việt Google Chirp 3 HD cho đúng lời nhân vật trong phiên (có bộ đệm ngắn trong RAM
 *   để bấm Phát lại không tốn thêm lượt gọi API).
 */
@Injectable()
export class SpeechService {
  private readonly ttsCache = new Map<string, SynthesizedSpeech>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: SessionAccessService,
    private readonly lifecycle: SessionLifecycleService,
    @Inject(AI_GATEWAY) private readonly ai: AiGateway,
    private readonly tts: TtsService,
  ) {}

  async transcribe(sessionId: string, user: SessionUser, file: UploadedAudio | undefined) {
    const session = await this.access.loadOwned(sessionId, user);
    if (session.status !== 'IN_PROGRESS') throw new ConflictException('Phiên này đã kết thúc');
    if (this.lifecycle.isOverdue(session.startedAt, session.caseVersion.maxDurationMin)) {
      throw new ConflictException('Phiên đã hết thời gian và được lưu lại');
    }
    if (!file?.size) throw new BadRequestException('Không nhận được âm thanh, hãy thử nói lại');
    if (!ACCEPTED.test(file.mimetype)) throw new BadRequestException('Định dạng âm thanh không được hỗ trợ');

    const started = Date.now();
    const signal = AbortSignal.timeout(STT_TIMEOUT_MS);
    try {
      const result = await this.ai.transcribe(
        { requestId: randomUUID(), sessionId, audio: file.buffer, mimeType: file.mimetype },
        signal,
      );
      await this.prisma.aiUsage.create({
        data: {
          sessionId,
          kind: 'STT',
          model: result.usage?.model ?? null,
          audioSeconds: result.durationSeconds ?? null,
          latencyMs: Date.now() - started,
          outcome: 'SUCCESS',
        },
      });
      return { text: result.text, confidence: result.confidence ?? null };
    } catch {
      await this.prisma.aiUsage.create({
        data: { sessionId, kind: 'STT', latencyMs: Date.now() - started, outcome: signal.aborted ? 'TIMEOUT' : 'ERROR' },
      });
      throw new BadGatewayException('Chưa nhận dạng được giọng nói. Hãy nói lại hoặc nhập văn bản.');
    } finally {
      // Xóa tham chiếu tới âm thanh ngay sau khi xử lý
      file.buffer = Buffer.alloc(0);
    }
  }

  /** Cấp khóa tạm thời ngắn hạn để trình duyệt kết nối trực tiếp Soniox Realtime WebSocket STT */
  async createRealtimeToken(sessionId: string, user: SessionUser) {
    if (!this.tts.isRealtimeSttEnabled()) {
      throw new ServiceUnavailableException('Tính năng trò chuyện giọng nói thời gian thực chưa được bật trên máy chủ');
    }
    const session = await this.access.loadOwned(sessionId, user);
    if (session.status !== 'IN_PROGRESS') throw new ConflictException('Phiên này đã kết thúc');
    if (this.lifecycle.isOverdue(session.startedAt, session.caseVersion.maxDurationMin)) {
      throw new ConflictException('Phiên đã hết thời gian và được lưu lại');
    }
    const signal = AbortSignal.timeout(10_000);
    try {
      return await this.tts.createRealtimeSttToken(signal);
    } catch {
      throw new BadGatewayException('Chưa khởi tạo được kênh giọng nói trực tiếp. Bạn có thể ghi âm thường hoặc nhập văn bản.');
    }
  }

  /** Ghi nhận thời lượng âm thanh của một lượt nói realtime để đối chiếu mức dùng STT */
  async recordRealtimeUsage(sessionId: string, user: SessionUser, durationSeconds: number, model: string) {
    await this.access.loadOwned(sessionId, user);
    const safeSeconds = Math.max(0.2, Math.min(300, Number(durationSeconds.toFixed(2))));
    await this.prisma.aiUsage.create({
      data: {
        sessionId,
        kind: 'STT',
        model: model.slice(0, 64),
        audioSeconds: safeSeconds,
        outcome: 'SUCCESS',
      },
    });
  }

  /** Chuyển lời nhân vật AI (lượt seq thuộc phiên của người dùng) thành âm thanh phát trên trình duyệt */
  async synthesizeMessage(sessionId: string, seq: number, user: SessionUser): Promise<SynthesizedSpeech> {
    if (!this.tts.isEnabled()) {
      throw new ServiceUnavailableException('Tính năng đọc giọng nói nhân vật chưa được bật trên máy chủ');
    }
    const session = await this.access.loadOwned(sessionId, user);
    const message = session.messages.find((m) => m.seq === seq && m.speaker === 'CLIENT');
    if (!message) throw new NotFoundException('Không tìm thấy câu trả lời của nhân vật để phát giọng nói');

    const voiceName = this.tts.selectVoice(session.caseVersion.profile, session.caseVersion.avatarKey);
    const cacheKey = `${sessionId}:${seq}:${voiceName}:${message.emotion ?? ''}`;
    const cached = this.ttsCache.get(cacheKey);
    if (cached) {
      // Đưa mục vừa dùng lên cuối Map theo kiểu LRU
      this.ttsCache.delete(cacheKey);
      this.ttsCache.set(cacheKey, cached);
      return cached;
    }

    const started = Date.now();
    const signal = AbortSignal.timeout(TTS_TIMEOUT_MS);
    try {
      const result = await this.tts.synthesize(
        {
          requestId: randomUUID(),
          text: message.content,
          voiceName,
          ...(message.emotion ? { emotion: message.emotion } : {}),
        },
        signal,
      );
      await this.prisma.aiUsage.create({
        data: {
          sessionId,
          kind: 'TTS',
          model: result.voiceName,
          characters: result.characters,
          audioSeconds: result.audioSeconds,
          latencyMs: Date.now() - started,
          outcome: 'SUCCESS',
        },
      });
      const entry: SynthesizedSpeech = {
        audio: result.audio,
        mimeType: result.mimeType,
        voiceName: result.voiceName,
      };
      if (this.ttsCache.size >= TTS_CACHE_MAX) {
        const oldest = this.ttsCache.keys().next().value;
        if (oldest) this.ttsCache.delete(oldest);
      }
      this.ttsCache.set(cacheKey, entry);
      return entry;
    } catch {
      await this.prisma.aiUsage.create({
        data: {
          sessionId,
          kind: 'TTS',
          model: voiceName,
          characters: message.content.length,
          latencyMs: Date.now() - started,
          outcome: signal.aborted ? 'TIMEOUT' : 'ERROR',
        },
      });
      throw new BadGatewayException('Chưa tạo được giọng nói lúc này. Nội dung câu trả lời vẫn hiển thị trên màn hình.');
    }
  }
}
