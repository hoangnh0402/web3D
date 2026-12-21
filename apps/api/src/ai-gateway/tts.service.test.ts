import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../config/env';
import { AiServiceError } from './ai-gateway.types';
import { buildMockWav, cleanTextForSpeech, TtsService } from './tts.service';

const makeEnv = (overrides: Record<string, string | undefined> = {}) =>
  loadEnv({
    DATABASE_URL: 'postgresql://test',
    ...overrides,
  });

describe('TtsService (Google Cloud Chirp 3 HD & mock)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('làm sạch ký hiệu markdown trước khi đọc và tạo WAV giả lập hợp lệ', () => {
    expect(cleanTextForSpeech('**Dạ**, em *cũng* không rõ #lắm\n```code```')).toBe('Dạ , em cũng không rõ lắm');
    const wav = buildMockWav(60);
    expect(wav.buffer.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(wav.buffer.subarray(8, 12).toString('ascii')).toBe('WAVE');
    expect(wav.seconds).toBeGreaterThanOrEqual(0.6);
  });

  it('chọn đúng giọng Chirp 3 HD tiếng Việt theo giới tính và vai trò nhân vật', () => {
    const tts = new TtsService(makeEnv({ TTS_PROVIDER: 'mock' }));
    expect(tts.selectVoice({ clientGender: 'Nữ', clientAge: 17 }, 'a')).toBe('vi-VN-Chirp3-HD-Aoede');
    expect(tts.selectVoice({ clientGender: 'Nam', clientAge: 22 }, 'b')).toBe('vi-VN-Chirp3-HD-Charon');
    expect(tts.selectVoice({ clientGender: 'Nữ', counterpartRole: 'PARENT' }, 'paf')).toBe('vi-VN-Chirp3-HD-Kore');
    expect(tts.selectVoice({ clientGender: 'Nam', counterpartRole: 'COLLEAGUE' }, 'com')).toBe('vi-VN-Chirp3-HD-Puck');
    expect(tts.selectVoice({}, 'k1m')).toBe('vi-VN-Chirp3-HD-Charon');
    expect(tts.selectVoice({}, 'k2f')).toBe('vi-VN-Chirp3-HD-Aoede');
  });

  it('tạo âm thanh WAV trong chế độ mock và báo lỗi khi tắt (none)', async () => {
    const disabled = new TtsService(makeEnv({ TTS_PROVIDER: 'none' }));
    expect(disabled.isEnabled()).toBe(false);
    await expect(disabled.health()).resolves.toMatchObject({ status: 'disabled', provider: 'none' });
    await expect(
      disabled.synthesize({ requestId: 'r1', text: 'Xin chào', voiceName: 'vi-VN-Chirp3-HD-Aoede' }),
    ).rejects.toBeInstanceOf(AiServiceError);

    const mock = new TtsService(makeEnv({ TTS_PROVIDER: 'mock' }));
    expect(mock.isEnabled()).toBe(true);
    const result = await mock.synthesize({ requestId: 'r2', text: 'Dạ, em chào anh chị ạ.', voiceName: 'vi-VN-Chirp3-HD-Aoede' });
    expect(result.mimeType).toBe('audio/wav');
    expect(result.characters).toBe('Dạ, em chào anh chị ạ.'.length);
    expect(result.audio.subarray(0, 4).toString('ascii')).toBe('RIFF');
  });

  it('gửi đúng payload tới Google Cloud TTS Chirp 3 HD bằng X-Goog-Api-Key và giải mã MP3 base64', async () => {
    const env = makeEnv({
      TTS_PROVIDER: 'google',
      TTS_BASE_URL: 'https://tts.test/v1',
      GOOGLE_TTS_API_KEY: 'google-test-key',
      TTS_SPEAKING_RATE: '1.05',
    });
    const fakeMp3 = Buffer.from('ID3-fake-mp3-audio-bytes');
    let sentUrl = '';
    let sentHeaders: Record<string, string> = {};
    let sentBody: Record<string, unknown> = {};
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: unknown, init?: RequestInit) => {
        sentUrl = String(url);
        sentHeaders = (init?.headers ?? {}) as Record<string, string>;
        sentBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return new Response(JSON.stringify({ audioContent: fakeMp3.toString('base64') }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );

    const tts = new TtsService(env);
    const result = await tts.synthesize({
      requestId: 'r3',
      text: 'Dạ, bố mẹ em không ép điểm đâu ạ.',
      voiceName: 'vi-VN-Chirp3-HD-Aoede',
    });

    expect(sentUrl).toBe('https://tts.test/v1/text:synthesize');
    expect(sentHeaders['X-Goog-Api-Key']).toBe('google-test-key');
    expect(sentBody).toEqual({
      input: { text: 'Dạ, bố mẹ em không ép điểm đâu ạ.' },
      voice: { languageCode: 'vi-VN', name: 'vi-VN-Chirp3-HD-Aoede' },
      audioConfig: { audioEncoding: 'MP3', speakingRate: 1.05 },
    });
    expect(result.mimeType).toBe('audio/mpeg');
    expect(result.audio.equals(fakeMp3)).toBe(true);
    expect(result.characters).toBe('Dạ, bố mẹ em không ép điểm đâu ạ.'.length);
  });

  it('gọi Google AI Studio Gemini TTS (gemini-2.5-flash-preview-tts) và bọc PCM 24kHz thành WAV chuẩn', async () => {
    const env = makeEnv({
      TTS_PROVIDER: 'gemini',
      GEMINI_BASE_URL: 'https://gemini.test/v1beta',
      GEMINI_API_KEY: 'AQ.test-gemini-key',
      GEMINI_TTS_MODEL: 'gemini-2.5-flash-preview-tts',
    });
    const fakePcm = Buffer.alloc(48_000); // 1 giây PCM 16-bit 24kHz mono
    let sentUrl = '';
    let sentHeaders: Record<string, string> = {};
    let sentBody: Record<string, unknown> = {};
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: unknown, init?: RequestInit) => {
        sentUrl = String(url);
        sentHeaders = (init?.headers ?? {}) as Record<string, string>;
        sentBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: fakePcm.toString('base64') } }],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const tts = new TtsService(env);
    const result = await tts.synthesize({
      requestId: 'r4',
      text: 'Em cũng không biết bắt đầu từ đâu.',
      voiceName: 'vi-VN-Chirp3-HD-Aoede',
      emotion: 'HESITANT',
    });

    expect(sentUrl).toBe('https://gemini.test/v1beta/models/gemini-2.5-flash-preview-tts:generateContent');
    expect(sentHeaders['x-goog-api-key']).toBe('AQ.test-gemini-key');
    expect(JSON.stringify(sentBody)).toContain('"voiceName":"Aoede"');
    expect(JSON.stringify(sentBody)).toContain('dè dặt');
    expect(result.mimeType).toBe('audio/wav');
    expect(result.audio.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(result.audio.length).toBe(44 + fakePcm.length);
    expect(result.audioSeconds).toBe(1);
    expect(result.voiceName).toBe('gemini-2.5-flash-preview-tts/Aoede');
  });

  it('gọi Soniox TTS (tts-rt-v2) với giọng theo giới tính, language=vi, nén tốc độ 0.7..1.3 và nhận MP3 nhị phân', async () => {
    const env = makeEnv({
      TTS_PROVIDER: 'soniox',
      SONIOX_API_KEY: 'soniox-test-key',
      SONIOX_TTS_URL: 'https://tts.soniox.test/tts',
      SONIOX_API_BASE_URL: 'https://api.soniox.test/v1',
      TTS_SPEAKING_RATE: '1.4',
    });
    const fakeMp3 = Buffer.alloc(32_000, 7);
    let sentUrl = '';
    let sentAuth = '';
    let sentBody: Record<string, unknown> = {};
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: unknown, init?: RequestInit) => {
        sentUrl = String(url);
        sentAuth = ((init?.headers ?? {}) as Record<string, string>).Authorization ?? '';
        if (sentUrl.endsWith('/tts')) {
          sentBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
          return new Response(fakeMp3, { status: 200, headers: { 'Content-Type': 'audio/mpeg' } });
        }
        return new Response(JSON.stringify({ models: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }),
    );

    const tts = new TtsService(env);
    expect(tts.selectVoice({ clientGender: 'Nữ', clientAge: 17 }, 'a')).toBe('Linh');
    expect(tts.selectVoice({ clientGender: 'Nam', clientAge: 22 }, 'b')).toBe('Daniel');
    expect(tts.selectVoice({ clientGender: 'Nữ', counterpartRole: 'PARENT' }, 'paf')).toBe('Huong');
    expect(tts.selectVoice({ clientGender: 'Nam', counterpartRole: 'COLLEAGUE' }, 'com')).toBe('Adrian');

    const result = await tts.synthesize({
      requestId: 'r5',
      text: 'Dạ, em chào anh chị ạ.',
      voiceName: 'Linh',
    });

    expect(sentUrl).toBe('https://tts.soniox.test/tts');
    expect(sentAuth).toBe('Bearer soniox-test-key');
    expect(sentBody).toEqual({
      model: 'tts-rt-v2',
      text: 'Dạ, em chào anh chị ạ.',
      voice: 'Linh',
      language: 'vi',
      audio_format: 'mp3',
      sample_rate: 44100,
      bitrate: 128000,
      speed: 1.3,
    });
    expect(result.mimeType).toBe('audio/mpeg');
    expect(result.audio.equals(fakeMp3)).toBe(true);
    expect(result.audioSeconds).toBe(2);
    expect(result.voiceName).toBe('tts-rt-v2/Linh');

    await expect(tts.health()).resolves.toEqual({ status: 'ok', provider: 'soniox', voice: 'tts-rt-v2/Linh' });
  });

  it('cấp khóa tạm thời ngắn hạn cho Soniox Realtime WebSocket STT (stt-rt-v6)', async () => {
    const env = makeEnv({
      TTS_PROVIDER: 'soniox',
      SONIOX_API_KEY: 'soniox-master-key',
      SONIOX_API_BASE_URL: 'https://api.soniox.test/v1',
      SONIOX_STT_WS_URL: 'wss://stt.soniox.test/transcribe-websocket',
    });
    let sentUrl = '';
    let sentBody: Record<string, unknown> = {};
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: unknown, init?: RequestInit) => {
        sentUrl = String(url);
        sentBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return new Response(JSON.stringify({ api_key: 'temp:rt-token', expires_at: '2026-12-21T12:00:00Z' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );

    const tts = new TtsService(env);
    expect(tts.isRealtimeSttEnabled()).toBe(true);
    const token = await tts.createRealtimeSttToken();
    expect(sentUrl).toBe('https://api.soniox.test/v1/auth/temporary-api-key');
    expect(sentBody).toEqual({ usage_type: 'transcribe_websocket', expires_in_seconds: 300 });
    expect(token).toEqual({
      apiKey: 'temp:rt-token',
      wsUrl: 'wss://stt.soniox.test/transcribe-websocket',
      model: 'stt-rt-v6',
      language: 'vi',
      expiresAt: '2026-12-21T12:00:00Z',
    });
  });

  it('báo lỗi cấu hình khi bật TTS_PROVIDER=google, gemini hoặc soniox mà thiếu khóa xác thực', () => {
    expect(() => makeEnv({ TTS_PROVIDER: 'google' })).toThrow(/GOOGLE_TTS_API_KEY/);
    expect(() => makeEnv({ TTS_PROVIDER: 'gemini' })).toThrow(/GEMINI_API_KEY/);
    expect(() => makeEnv({ TTS_PROVIDER: 'soniox' })).toThrow(/SONIOX_API_KEY/);
  });
});
