import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Emotion } from '@lab-fourt/shared';
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ENV, type Env } from '../config/env';
import { AiServiceError } from './ai-gateway.types';

export interface TtsSynthesizeRequest {
  requestId: string;
  text: string;
  voiceName: string;
  emotion?: Emotion;
}

export interface TtsSynthesizeResult {
  audio: Buffer;
  mimeType: string;
  voiceName: string;
  characters: number;
  audioSeconds: number;
}

export interface TtsHealth {
  status: 'ok' | 'error' | 'disabled';
  provider: 'none' | 'mock' | 'google' | 'gemini' | 'soniox';
  voice?: string;
}

export interface RealtimeSttToken {
  apiKey: string;
  wsUrl: string;
  model: string;
  language: string;
  expiresAt: string;
}

interface ServiceAccount {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

const DEFAULT_TTS_BASE = 'https://texttospeech.googleapis.com/v1';
const DEFAULT_GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_SONIOX_TTS_URL = 'https://tts-rt.soniox.com/tts';
const DEFAULT_SONIOX_API_BASE = 'https://api.soniox.com/v1';
const DEFAULT_SONIOX_STT_WS = 'wss://stt-rt.soniox.com/transcribe-websocket';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const TTS_SCOPE = 'https://www.googleapis.com/auth/cloud-platform';
const MAX_TTS_CHARS = 2_000;

const EMOTION_DIRECTIONS: Record<Emotion, string> = {
  NEUTRAL: 'tự nhiên, vừa phải',
  HESITANT: 'dè dặt, nhỏ nhẹ, hơi ngập ngừng',
  ANXIOUS: 'lo lắng, hơi gấp nhưng tự nhiên',
  SAD: 'trầm lắng, buồn nhẹ, chậm rãi',
  TENSE: 'căng thẳng, hơi phòng vệ',
  RELIEVED: 'nhẹ nhõm, ấm áp, bình tĩnh hơn',
  ANGRY: 'bực bội, dứt khoát nhưng không la hét',
};

const asRecord = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const textOf = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const base64Url = (input: string | Buffer) => Buffer.from(input).toString('base64url');

/** Bỏ ký hiệu Markdown để nhân vật không đọc thành chữ các dấu sao hoặc tiêu đề */
export const cleanTextForSpeech = (raw: string): string =>
  raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_`~#>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TTS_CHARS);

/** Lấy tên giọng ngắn (Aoede, Charon, Kore, Puck) từ mã đầy đủ vi-VN-Chirp3-HD-* cho Gemini TTS */
export const shortVoiceName = (voiceName: string): string => {
  const parts = voiceName.split('-');
  return parts[parts.length - 1] || 'Aoede';
};

/** Bọc dữ liệu PCM 16-bit mono (little-endian) thành tệp WAV chuẩn phát được trên mọi trình duyệt */
export const wrapPcm16AsWav = (pcm: Buffer, sampleRate = 24_000): { buffer: Buffer; seconds: number } => {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  const seconds = Math.max(0.2, Number((pcm.length / (sampleRate * 2)).toFixed(2)));
  return { buffer: Buffer.concat([header, pcm]), seconds };
};

/** Tạo tệp WAV PCM 16-bit mono hợp lệ (âm rất nhẹ theo nhịp âm tiết) cho chế độ giả lập và kiểm thử */
export const buildMockWav = (textLength: number): { buffer: Buffer; seconds: number } => {
  const sampleRate = 8_000;
  const seconds = Math.max(0.6, Math.min(2.4, Number((textLength / 28).toFixed(2))));
  const samples = Math.floor(sampleRate * seconds);
  const pcm = Buffer.alloc(samples * 2);

  // Sóng rất nhỏ theo nhịp ~4 Hz để kiểm thử Web Audio AnalyserNode mà không gây khó chịu
  for (let i = 0; i < samples; i++) {
    const t = i / sampleRate;
    const envelope = Math.max(0, Math.sin(Math.PI * 4 * t)) * Math.min(1, t * 10, (seconds - t) * 10);
    const sample = Math.round(Math.sin(2 * Math.PI * 240 * t) * envelope * 420);
    pcm.writeInt16LE(sample, i * 2);
  }
  return wrapPcm16AsWav(pcm, sampleRate);
};

const parseServiceAccount = (raw: string | undefined): ServiceAccount | null => {
  if (!raw) return null;
  const trimmed = raw.trim();
  const text = trimmed.startsWith('{') ? trimmed : readFileSync(trimmed, 'utf8');
  const parsed = JSON.parse(text) as Partial<ServiceAccount>;
  if (!parsed.client_email || !parsed.private_key) {
    throw new Error('GOOGLE_TTS_CREDENTIALS_JSON thiếu client_email hoặc private_key');
  }
  return { client_email: parsed.client_email, private_key: parsed.private_key, token_uri: parsed.token_uri };
};

/**
 * Bộ chuyển đổi văn bản sang giọng nói tiếng Việt:
 * - `soniox`: Soniox Text-to-Speech (`tts-rt-v2`, độ trễ thấp, REST trả thẳng MP3)
 * - `gemini`: Google AI Studio (`gemini-2.5-flash-preview-tts`, bộ giọng Aoede/Charon/Kore/Puck, đọc theo cảm xúc)
 * - `google`: Google Cloud Text-to-Speech (Chirp 3 HD `vi-VN`, hỗ trợ API Key hoặc Service Account JSON)
 * - `mock`: tạo WAV cục bộ để kiểm thử không tốn API
 * - `none`: tắt TTS
 * Chỉ dùng fetch và node:crypto sẵn có của Node.js, không thêm thư viện ngoài COPYRIGHT.md.
 */
@Injectable()
export class TtsService {
  private readonly logger = new Logger(TtsService.name);
  private readonly provider: Env['TTS_PROVIDER'];
  private readonly baseUrl: string;
  private readonly sonioxTtsUrl: string;
  private readonly sonioxApiBaseUrl: string;
  private readonly sonioxSttWsUrl: string;
  private readonly sonioxSttModel: string;
  private readonly sonioxApiKey: string | undefined;
  private readonly sonioxModel: string;
  private readonly sonioxVoiceFemale: string;
  private readonly sonioxVoiceMale: string;
  private readonly sonioxVoiceFemaleAlt: string;
  private readonly sonioxVoiceMaleAlt: string;
  private readonly language: string;
  private readonly geminiBaseUrl: string;
  private readonly geminiApiKey: string | undefined;
  private readonly geminiModel: string;
  private readonly apiKey: string | undefined;
  private readonly serviceAccount: ServiceAccount | null;
  private readonly voiceFemale: string;
  private readonly voiceMale: string;
  private readonly voiceFemaleAlt: string;
  private readonly voiceMaleAlt: string;
  private readonly speakingRate: number;
  private cachedToken: { value: string; expiresAt: number } | null = null;

  constructor(@Inject(ENV) env: Env) {
    this.provider = env.TTS_PROVIDER;
    this.baseUrl = (env.TTS_BASE_URL ?? DEFAULT_TTS_BASE).replace(/\/+$/, '');
    this.sonioxTtsUrl = (env.SONIOX_TTS_URL ?? DEFAULT_SONIOX_TTS_URL).replace(/\/+$/, '');
    this.sonioxApiBaseUrl = (env.SONIOX_API_BASE_URL ?? DEFAULT_SONIOX_API_BASE).replace(/\/+$/, '');
    this.sonioxSttWsUrl = (env.SONIOX_STT_WS_URL ?? DEFAULT_SONIOX_STT_WS).replace(/\/+$/, '');
    this.sonioxSttModel = env.SONIOX_STT_MODEL;
    this.sonioxApiKey = env.SONIOX_API_KEY;
    this.sonioxModel = env.SONIOX_TTS_MODEL;
    this.sonioxVoiceFemale = env.SONIOX_VOICE_FEMALE;
    this.sonioxVoiceMale = env.SONIOX_VOICE_MALE;
    this.sonioxVoiceFemaleAlt = env.SONIOX_VOICE_FEMALE_ALT;
    this.sonioxVoiceMaleAlt = env.SONIOX_VOICE_MALE_ALT;
    this.language = env.STT_LANGUAGE;
    this.geminiBaseUrl = (env.GEMINI_BASE_URL ?? DEFAULT_GEMINI_BASE).replace(/\/+$/, '');
    this.geminiApiKey = env.GEMINI_API_KEY ?? env.GOOGLE_TTS_API_KEY;
    this.geminiModel = env.GEMINI_TTS_MODEL;
    this.apiKey = env.GOOGLE_TTS_API_KEY;
    this.serviceAccount = env.TTS_PROVIDER === 'google' && !env.GOOGLE_TTS_API_KEY ? parseServiceAccount(env.GOOGLE_TTS_CREDENTIALS_JSON) : null;
    this.voiceFemale = env.TTS_VOICE_FEMALE;
    this.voiceMale = env.TTS_VOICE_MALE;
    this.voiceFemaleAlt = env.TTS_VOICE_FEMALE_ALT;
    this.voiceMaleAlt = env.TTS_VOICE_MALE_ALT;
    this.speakingRate = env.TTS_SPEAKING_RATE;
  }

  get providerName() {
    return this.provider;
  }

  isEnabled(): boolean {
    return this.provider !== 'none';
  }

  /** Bật nhận diện giọng nói thời gian thực (Soniox WebSocket) khi máy chủ đã cấu hình SONIOX_API_KEY */
  isRealtimeSttEnabled(): boolean {
    return Boolean(this.sonioxApiKey);
  }

  /** Cấp khóa tạm thời ngắn hạn (5 phút, chỉ dùng cho WebSocket STT) để trình duyệt kết nối Soniox mà không lộ khóa chính */
  async createRealtimeSttToken(signal?: AbortSignal): Promise<RealtimeSttToken> {
    if (!this.sonioxApiKey) {
      throw new AiServiceError('Chưa cấu hình SONIOX_API_KEY cho giọng nói thời gian thực', 503, false);
    }
    let res: Response;
    try {
      res = await fetch(`${this.sonioxApiBaseUrl}/auth/temporary-api-key`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.sonioxApiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          usage_type: 'transcribe_websocket',
          expires_in_seconds: 300,
        }),
        signal,
      });
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new AiServiceError('Không kết nối được Soniox để cấp phiên giọng nói thời gian thực', null, true);
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      const retryable = res.status === 408 || res.status === 429 || res.status >= 500;
      if (res.status === 401 || res.status === 403) {
        this.logger.error({ status: res.status }, 'Soniox từ chối cấp khóa tạm thời cho WebSocket STT');
      }
      throw new AiServiceError(`Soniox từ chối cấp khóa tạm thời (${res.status})`, res.status, retryable);
    }
    const json = asRecord(await res.json());
    const apiKey = textOf(json.api_key);
    const expiresAt = textOf(json.expires_at) || new Date(Date.now() + 300_000).toISOString();
    if (!apiKey) throw new AiServiceError('Soniox trả về khóa tạm thời rỗng', res.status, true);
    return {
      apiKey,
      wsUrl: this.sonioxSttWsUrl,
      model: this.sonioxSttModel,
      language: this.language,
      expiresAt,
    };
  }

  isConfigured(): boolean {
    if (this.provider === 'none') return false;
    if (this.provider === 'mock') return true;
    if (this.provider === 'soniox') return Boolean(this.sonioxApiKey);
    if (this.provider === 'gemini') return Boolean(this.geminiApiKey);
    return Boolean(this.apiKey || this.serviceAccount);
  }

  /** Chọn giọng tiếng Việt phù hợp giới tính và vai trò nhân vật trong hồ sơ ca */
  selectVoice(caseProfile: unknown, avatarKey?: string): string {
    const p = asRecord(caseProfile);
    const gender = textOf(p.clientGender).toLowerCase();
    const role = textOf(p.counterpartRole).toUpperCase();
    const age = typeof p.clientAge === 'number' ? p.clientAge : null;

    const isMale =
      /\bnam\b/i.test(gender) ||
      (!/\bnữ\b/i.test(gender) && (avatarKey === 'b' || Boolean(avatarKey && avatarKey.endsWith('m'))));
    const isAdultOrAlt =
      role === 'PARENT' || role === 'COLLEAGUE' || avatarKey === 'c' || (age !== null && age >= 25);

    if (this.provider === 'soniox') {
      if (isMale) return isAdultOrAlt ? this.sonioxVoiceMaleAlt : this.sonioxVoiceMale;
      return isAdultOrAlt ? this.sonioxVoiceFemaleAlt : this.sonioxVoiceFemale;
    }

    if (isMale) return isAdultOrAlt ? this.voiceMaleAlt : this.voiceMale;
    return isAdultOrAlt ? this.voiceFemaleAlt : this.voiceFemale;
  }

  async synthesize(req: TtsSynthesizeRequest, signal?: AbortSignal): Promise<TtsSynthesizeResult> {
    if (this.provider === 'none') {
      throw new AiServiceError('Dịch vụ đọc giọng nói chưa được bật', 503, false);
    }
    const text = cleanTextForSpeech(req.text);
    if (!text) {
      throw new AiServiceError('Không có nội dung văn bản để tạo giọng nói', 400, false);
    }

    if (this.provider === 'mock') {
      const wav = buildMockWav(text.length);
      return {
        audio: wav.buffer,
        mimeType: 'audio/wav',
        voiceName: req.voiceName,
        characters: text.length,
        audioSeconds: wav.seconds,
      };
    }

    if (this.provider === 'soniox') {
      return this.synthesizeSoniox(text, req.voiceName, signal);
    }

    if (this.provider === 'gemini') {
      return this.synthesizeGemini(text, req.voiceName, req.emotion, signal);
    }

    return this.synthesizeGoogleCloud(text, req.voiceName, signal);
  }

  private async synthesizeSoniox(
    text: string,
    voiceName: string,
    signal?: AbortSignal,
  ): Promise<TtsSynthesizeResult> {
    if (!this.sonioxApiKey) throw new AiServiceError('Thiếu SONIOX_API_KEY', 401, false);
    const speed = Number(Math.min(1.3, Math.max(0.7, this.speakingRate)).toFixed(2));
    let res: Response;
    try {
      res = await fetch(this.sonioxTtsUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg, application/json',
          Authorization: `Bearer ${this.sonioxApiKey}`,
        },
        body: JSON.stringify({
          model: this.sonioxModel,
          text,
          voice: voiceName,
          language: this.language,
          audio_format: 'mp3',
          sample_rate: 44_100,
          bitrate: 128_000,
          speed,
        }),
        signal,
      });
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new AiServiceError('Không kết nối được dịch vụ Soniox TTS', null, true);
    }

    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      const retryable = res.status === 408 || res.status === 429 || res.status >= 500;
      if (res.status === 401 || res.status === 403) {
        this.logger.error({ status: res.status }, 'Soniox TTS từ chối khóa API');
      }
      throw new AiServiceError(`Soniox TTS trả lỗi (${res.status})`, res.status, retryable);
    }

    const audio = Buffer.from(await res.arrayBuffer());
    if (!audio.length) throw new AiServiceError('Soniox TTS trả về âm thanh rỗng', res.status, true);
    const mimeType = (res.headers.get('content-type') ?? 'audio/mpeg').split(';')[0]!.trim() || 'audio/mpeg';
    // MP3 128 kbps ≈ 16.000 byte/giây
    const audioSeconds = Math.max(0.4, Number((audio.length / 16_000).toFixed(2)));
    return {
      audio,
      mimeType,
      voiceName: `${this.sonioxModel}/${voiceName}`,
      characters: text.length,
      audioSeconds,
    };
  }

  private async synthesizeGemini(
    text: string,
    voiceName: string,
    emotion: Emotion | undefined,
    signal?: AbortSignal,
  ): Promise<TtsSynthesizeResult> {
    if (!this.geminiApiKey) throw new AiServiceError('Thiếu GEMINI_API_KEY', 401, false);
    const prebuiltVoice = shortVoiceName(voiceName);
    const tone = emotion ? EMOTION_DIRECTIONS[emotion] : EMOTION_DIRECTIONS.NEUTRAL;
    const prompt = `Hãy đọc đúng nguyên văn câu thoại tiếng Việt sau với giọng ${tone}, không thêm bớt từ:\n${text}`;

    let res: Response;
    try {
      res = await fetch(`${this.geminiBaseUrl}/models/${this.geminiModel}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'x-goog-api-key': this.geminiApiKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: prebuiltVoice },
              },
            },
          },
        }),
        signal,
      });
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new AiServiceError('Không kết nối được dịch vụ Gemini TTS', null, true);
    }

    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      const retryable = res.status === 408 || res.status === 429 || res.status >= 500;
      if (res.status === 401 || res.status === 403) {
        this.logger.error({ status: res.status }, 'Gemini TTS từ chối khóa API');
      }
      throw new AiServiceError(`Gemini TTS trả lỗi (${res.status})`, res.status, retryable);
    }

    const json = asRecord(await res.json());
    const candidates = Array.isArray(json.candidates) ? json.candidates : [];
    const parts = Array.isArray(asRecord(asRecord(candidates[0]).content).parts)
      ? (asRecord(asRecord(candidates[0]).content).parts as unknown[])
      : [];
    const inline = parts.map((p) => asRecord(asRecord(p).inlineData)).find((d) => textOf(d.data));
    const dataB64 = inline ? textOf(inline.data) : '';
    const inlineMime = inline ? textOf(inline.mimeType) : '';
    if (!dataB64) throw new AiServiceError('Gemini TTS không trả về dữ liệu âm thanh', res.status, true);

    const raw = Buffer.from(dataB64, 'base64');
    const isPcm = /L16|pcm/i.test(inlineMime) || !inlineMime;
    if (isPcm) {
      const rateMatch = inlineMime.match(/rate=(\d+)/);
      const sampleRate = rateMatch ? Number(rateMatch[1]) : 24_000;
      const wav = wrapPcm16AsWav(raw, sampleRate);
      return {
        audio: wav.buffer,
        mimeType: 'audio/wav',
        voiceName: `${this.geminiModel}/${prebuiltVoice}`,
        characters: text.length,
        audioSeconds: wav.seconds,
      };
    }

    const audioSeconds = Math.max(0.5, Number((raw.length / 4_000).toFixed(2)));
    return {
      audio: raw,
      mimeType: inlineMime,
      voiceName: `${this.geminiModel}/${prebuiltVoice}`,
      characters: text.length,
      audioSeconds,
    };
  }

  private async synthesizeGoogleCloud(
    text: string,
    voiceName: string,
    signal?: AbortSignal,
  ): Promise<TtsSynthesizeResult> {
    const headers = await this.authHeaders(signal);
    const languageCode = voiceName.split('-').slice(0, 2).join('-') || 'vi-VN';
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/text:synthesize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
        body: JSON.stringify({
          input: { text },
          voice: { languageCode, name: voiceName },
          audioConfig: { audioEncoding: 'MP3', speakingRate: this.speakingRate },
        }),
        signal,
      });
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new AiServiceError('Không kết nối được dịch vụ Google TTS', null, true);
    }

    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      const retryable = res.status === 408 || res.status === 429 || res.status >= 500;
      if (res.status === 401 || res.status === 403) {
        this.logger.error({ status: res.status }, 'Google Cloud TTS từ chối thông tin xác thực');
      }
      throw new AiServiceError(`Google Cloud TTS trả lỗi (${res.status})`, res.status, retryable);
    }

    const json = asRecord(await res.json());
    const audioBase64 = textOf(json.audioContent);
    if (!audioBase64) throw new AiServiceError('Google Cloud TTS không trả về dữ liệu âm thanh', res.status, true);
    const audio = Buffer.from(audioBase64, 'base64');
    // MP3 mặc định của Google TTS ~32 kbps (4.000 byte/giây), dùng để đối chiếu thời lượng ước tính
    const audioSeconds = Math.max(0.5, Number((audio.length / 4_000).toFixed(2)));
    return {
      audio,
      mimeType: 'audio/mpeg',
      voiceName,
      characters: text.length,
      audioSeconds,
    };
  }

  async health(): Promise<TtsHealth> {
    if (this.provider === 'none') return { status: 'disabled', provider: 'none' };
    if (this.provider === 'mock') return { status: 'ok', provider: 'mock', voice: this.voiceFemale };
    if (this.provider === 'soniox') {
      if (!this.sonioxApiKey) return { status: 'error', provider: 'soniox' };
      try {
        const timeout = AbortSignal.timeout(5_000);
        const res = await fetch(`${this.sonioxApiBaseUrl}/tts-models`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${this.sonioxApiKey}`, Accept: 'application/json' },
          signal: timeout,
        });
        if (!res.ok) return { status: 'error', provider: 'soniox' };
        return { status: 'ok', provider: 'soniox', voice: `${this.sonioxModel}/${this.sonioxVoiceFemale}` };
      } catch {
        return { status: 'error', provider: 'soniox' };
      }
    }
    if (this.provider === 'gemini') {
      if (!this.geminiApiKey) return { status: 'error', provider: 'gemini' };
      try {
        const timeout = AbortSignal.timeout(5_000);
        const res = await fetch(`${this.geminiBaseUrl}/models/${this.geminiModel}`, {
          method: 'GET',
          headers: { 'x-goog-api-key': this.geminiApiKey },
          signal: timeout,
        });
        if (!res.ok) return { status: 'error', provider: 'gemini' };
        return { status: 'ok', provider: 'gemini', voice: `${this.geminiModel}/${shortVoiceName(this.voiceFemale)}` };
      } catch {
        return { status: 'error', provider: 'gemini' };
      }
    }
    try {
      const timeout = AbortSignal.timeout(5_000);
      const headers = await this.authHeaders(timeout);
      const res = await fetch(`${this.baseUrl}/voices?languageCode=vi-VN`, { method: 'GET', headers, signal: timeout });
      if (!res.ok) return { status: 'error', provider: 'google' };
      return { status: 'ok', provider: 'google', voice: this.voiceFemale };
    } catch {
      return { status: 'error', provider: 'google' };
    }
  }

  private async authHeaders(signal?: AbortSignal): Promise<Record<string, string>> {
    if (this.apiKey) return { 'X-Goog-Api-Key': this.apiKey };
    if (!this.serviceAccount) {
      throw new AiServiceError('Thiếu thông tin xác thực Google Cloud TTS', 401, false);
    }
    const token = await this.accessToken(this.serviceAccount, signal);
    return { Authorization: `Bearer ${token}` };
  }

  private async accessToken(sa: ServiceAccount, signal?: AbortSignal): Promise<string> {
    const now = Date.now();
    if (this.cachedToken && this.cachedToken.expiresAt - 60_000 > now) return this.cachedToken.value;

    const iat = Math.floor(now / 1000);
    const tokenUri = sa.token_uri ?? DEFAULT_TOKEN_URI;
    const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const payload = base64Url(
      JSON.stringify({ iss: sa.client_email, scope: TTS_SCOPE, aud: tokenUri, iat, exp: iat + 3600 }),
    );
    const unsigned = `${header}.${payload}`;
    const signer = createSign('RSA-SHA256');
    signer.update(unsigned);
    signer.end();
    const assertion = `${unsigned}.${signer.sign(sa.private_key, 'base64url')}`;

    const body = new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    });
    const res = await fetch(tokenUri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal,
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      throw new AiServiceError(`Không lấy được access token Google TTS (${res.status})`, res.status, res.status >= 500);
    }
    const json = asRecord(await res.json());
    const accessToken = textOf(json.access_token);
    const expiresIn = typeof json.expires_in === 'number' ? json.expires_in : 3600;
    if (!accessToken) throw new AiServiceError('Google OAuth trả về access token rỗng', res.status, true);
    this.cachedToken = { value: accessToken, expiresAt: now + expiresIn * 1000 };
    return accessToken;
  }
}
