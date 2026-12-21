import { z } from 'zod';

/** Biến tùy chọn để trống (ví dụ `AI_BASE_URL=` trong .env hay Compose) được coi như chưa đặt */
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === '' ? undefined : v), schema.optional());

/** Biến môi trường của API và worker, kiểm tra ngay lúc khởi động để báo lỗi sớm */
const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().default(4000),
    DATABASE_URL: z.string().min(1, 'Thiếu DATABASE_URL'),
    /** Thời hạn phiên đăng nhập, tính bằng giờ */
    SESSION_TTL_HOURS: z.coerce.number().positive().default(12),
    /** Đặt false khi chạy http://localhost lúc phát triển. Production luôn bật. */
    COOKIE_SECURE: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),
    /**
     * Cho vào thẳng ba tài khoản mẫu mà không cần mật khẩu, kể cả quản trị viên.
     * Chỉ bật ở bản demo, không bật ở hệ thống có dữ liệu thật.
     */
    DEMO_LOGIN_ENABLED: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    /** Adapter dịch vụ AI và STT (docs/srs/07 mục 9) */
    AI_PROVIDER: z.enum(['mock', 'simple', 'http']).default('mock'),
    /** Giao thức của provider http: hợp đồng /v1/client-turns hoặc OpenAI Chat Completions. */
    AI_PROTOCOL: z.enum(['contract', 'openai']).default('contract'),
    AI_MODEL: z.string().min(1).default('gpt-4o-mini'),
    /** Địa chỉ và khóa AI/proxy OpenAI-compatible, chỉ nằm ở máy chủ. */
    AI_BASE_URL: optional(z.string().url()),
    AI_API_KEY: optional(z.string().min(1)),
    /** Dịch vụ STT, nếu chạy ở địa chỉ khác dịch vụ AI (ví dụ Groq https://api.groq.com/openai/v1). Bỏ trống thì dùng AI_BASE_URL và AI_API_KEY. */
    STT_BASE_URL: optional(z.string().url()),
    STT_API_KEY: optional(z.string().min(1)),
    /** Tên model STT (ví dụ whisper-large-v3-turbo với Groq). Bỏ trống thì tự chọn theo STT_BASE_URL. */
    STT_MODEL: optional(z.string().min(1)),
    STT_LANGUAGE: z.string().min(2).max(10).default('vi'),
    /** Dịch vụ đọc giọng nói đầu ra (TTS): none (tắt), mock (giả lập), soniox (Soniox TTS), gemini (Google AI Studio), google (Cloud Chirp 3 HD). */
    TTS_PROVIDER: z.enum(['none', 'mock', 'google', 'gemini', 'soniox']).default('none'),
    TTS_BASE_URL: optional(z.string().url()),
    /** Khóa API Soniox TTS (chỉ nằm ở máy chủ). */
    SONIOX_API_KEY: optional(z.string().min(1)),
    SONIOX_TTS_URL: optional(z.string().url()),
    SONIOX_API_BASE_URL: optional(z.string().url()),
    SONIOX_STT_WS_URL: optional(z.string().url()),
    SONIOX_STT_MODEL: z.string().min(1).default('stt-rt-v6'),
    SONIOX_TTS_MODEL: z.string().min(1).default('tts-rt-v2'),
    SONIOX_VOICE_FEMALE: z.string().min(1).default('Linh'),
    SONIOX_VOICE_MALE: z.string().min(1).default('Daniel'),
    SONIOX_VOICE_FEMALE_ALT: z.string().min(1).default('Huong'),
    SONIOX_VOICE_MALE_ALT: z.string().min(1).default('Adrian'),
    /** Khóa API Google AI Studio dùng cho TTS_PROVIDER=gemini (chỉ nằm ở máy chủ). */
    GEMINI_API_KEY: optional(z.string().min(1)),
    GEMINI_BASE_URL: optional(z.string().url()),
    GEMINI_TTS_MODEL: z.string().min(1).default('gemini-2.5-flash-preview-tts'),
    /** Khóa API Google Cloud Text-to-Speech (chỉ nằm ở máy chủ). */
    GOOGLE_TTS_API_KEY: optional(z.string().min(1)),
    /** JSON Service Account hoặc đường dẫn tệp JSON cho Google Cloud TTS (tùy chọn thay cho API key). */
    GOOGLE_TTS_CREDENTIALS_JSON: optional(z.string().min(1)),
    /** Giọng tiếng Việt Google Chirp 3 HD / Gemini TTS mặc định theo giới tính nhân vật. */
    TTS_VOICE_FEMALE: z.string().min(1).default('vi-VN-Chirp3-HD-Aoede'),
    TTS_VOICE_MALE: z.string().min(1).default('vi-VN-Chirp3-HD-Charon'),
    TTS_VOICE_FEMALE_ALT: z.string().min(1).default('vi-VN-Chirp3-HD-Kore'),
    TTS_VOICE_MALE_ALT: z.string().min(1).default('vi-VN-Chirp3-HD-Puck'),
    TTS_SPEAKING_RATE: z.coerce.number().min(0.5).max(1.5).default(1),
  })
  .superRefine((env, ctx) => {
    if (env.AI_PROVIDER === 'http') {
      if (!env.AI_BASE_URL) ctx.addIssue({ code: 'custom', path: ['AI_BASE_URL'], message: 'Bắt buộc khi AI_PROVIDER=http' });
      if (!env.AI_API_KEY) ctx.addIssue({ code: 'custom', path: ['AI_API_KEY'], message: 'Bắt buộc khi AI_PROVIDER=http' });
    }
    if (env.TTS_PROVIDER === 'google' && !env.GOOGLE_TTS_API_KEY && !env.GOOGLE_TTS_CREDENTIALS_JSON) {
      ctx.addIssue({
        code: 'custom',
        path: ['GOOGLE_TTS_API_KEY'],
        message: 'Bắt buộc có GOOGLE_TTS_API_KEY hoặc GOOGLE_TTS_CREDENTIALS_JSON khi TTS_PROVIDER=google',
      });
    }
    if (env.TTS_PROVIDER === 'gemini' && !env.GEMINI_API_KEY && !env.GOOGLE_TTS_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['GEMINI_API_KEY'],
        message: 'Bắt buộc có GEMINI_API_KEY khi TTS_PROVIDER=gemini',
      });
    }
    if (env.TTS_PROVIDER === 'soniox' && !env.SONIOX_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['SONIOX_API_KEY'],
        message: 'Bắt buộc có SONIOX_API_KEY khi TTS_PROVIDER=soniox',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export const loadEnv = (source: NodeJS.ProcessEnv = process.env): Env => {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Cấu hình môi trường không hợp lệ: ${issues}`);
  }
  const env = parsed.data;
  // Không cho tắt cookie Secure ở production
  if (env.NODE_ENV === 'production') env.COOKIE_SECURE = true;
  return env;
};

export const ENV = Symbol('ENV');
