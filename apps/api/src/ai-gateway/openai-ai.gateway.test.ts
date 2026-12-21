import { afterEach, describe, expect, it, vi } from 'vitest';
import { BAREM_CRITERION_CODES, BAREM_VERSION, RUBRIC } from '@lab-fourt/shared';
import { loadEnv } from '../config/env';
import { AiServiceError } from './ai-gateway.types';
import { MINH_ANH_CASE } from './case-guidance';
import { SimpleAiGateway } from './simple-ai.gateway';
import { OpenAiAiGateway } from './openai-ai.gateway';

const makeEnv = () =>
  loadEnv({
    DATABASE_URL: 'postgresql://test',
    AI_PROVIDER: 'http',
    AI_PROTOCOL: 'openai',
    AI_BASE_URL: 'http://proxy.test/v1',
    AI_API_KEY: 'proxy-test-key',
    AI_MODEL: 'xgeni-router/gpt-6-luna',
  });

describe('OpenAiAiGateway', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('giữ khoảng trắng giữa các delta khi ghép câu trả lời stream và đưa đủ hướng dẫn nhân vật Nguyễn Minh Anh vào system prompt', async () => {
    const env = makeEnv();
    const chunks = ['Dạ,', ' không phải', ' bố mẹ ép em ạ.'];
    let sentBody: { messages?: { role: string; content: string }[] } | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: unknown, init?: RequestInit) => {
        sentBody = JSON.parse(String(init?.body ?? '{}')) as { messages?: { role: string; content: string }[] };
        return new Response(
          chunks.map((content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`).join('') + 'data: [DONE]\n\n',
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        );
      }),
    );

    const deltas: string[] = [];
    const done = await new OpenAiAiGateway(env, new SimpleAiGateway()).clientTurn(
      {
        requestId: 'request-1',
        sessionId: 'session-1',
        caseProfile: MINH_ANH_CASE.profile,
        clientState: { turn: 0, readinessState: 'Dè dặt' },
        history: [],
        utterance: { seq: 1, content: 'Có phải bố mẹ em ép em học nhiều quá không?', inputMode: 'TEXT' },
      },
      (text) => deltas.push(text),
    );

    expect(deltas).toEqual(chunks);
    expect(done.text).toBe('Dạ, không phải bố mẹ ép em ạ.');
    const systemPrompt = sentBody?.messages?.[0]?.content ?? '';
    expect(systemPrompt).toContain('Nguyễn Minh Anh');
    expect(systemPrompt).toContain('7,75 điểm');
    expect(systemPrompt).toContain('BẢN ĐỒ TIẾT LỘ THÔNG TIN 3 LỚP');
    expect(systemPrompt).toContain('CƠ CHẾ PHẢN ỨNG THEO KỸ NĂNG SINH VIÊN');
  });

  it('bắt buộc đánh giá đủ 18 tiêu chí Barem qua LLM thật và ném lỗi retryable nếu phản hồi thiếu tiêu chí', async () => {
    const env = makeEnv();
    const fullPayload = {
      summary: 'Sinh viên lắng nghe ấm áp và đặt câu hỏi mở phù hợp.',
      criteria: BAREM_CRITERION_CODES.map((code) => ({
        code,
        status: code === 'A9_NOTE_TAKING' ? 'INSUFFICIENT_DATA' : 'SCORED',
        level: code === 'A9_NOTE_TAKING' ? null : 3,
        rationale: `Nhận xét cho ${code}`,
        improvementSuggestion: 'Gợi ý luyện tập thêm',
        evidenceSufficiency: code === 'A9_NOTE_TAKING' ? 'INSUFFICIENT' : 'SUFFICIENT',
        evidence: code === 'A9_NOTE_TAKING' ? [] : [{ seq: 2, quote: 'Em có thể kể thêm điều gì làm em căng thẳng nhất không?' }],
      })),
      severeWarnings: [],
      strengths: ['Lắng nghe không phán xét'],
      improvements: [{ point: 'Tóm lược trước khi chuyển chủ đề', alternativePhrase: 'Nghe em kể có vẻ...' }],
      reflectionQuestions: ['Điều gì giúp thân chủ mở lòng?'],
      practiceGoals: ['Luyện tóm lược kiểm tra lại'],
      limitationNote: 'Điểm AI chỉ mang tính tham khảo.',
      reliabilityNote: 'Đã rà soát đủ 18 tiêu chí.',
    };

    let sentAssessmentPrompt = '';
    const serialized = JSON.stringify(fullPayload);
    const mid = Math.floor(serialized.length / 2);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: unknown, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as { messages?: { content: string }[]; stream?: boolean };
        expect(body.stream).toBe(true);
        sentAssessmentPrompt = body.messages?.[0]?.content ?? '';
        const sse =
          `data: ${JSON.stringify({ choices: [{ delta: { content: serialized.slice(0, mid) } }] })}\n\n` +
          `data: ${JSON.stringify({ choices: [{ delta: { content: serialized.slice(mid) } }], usage: { prompt_tokens: 1200, completion_tokens: 800 } })}\n\n` +
          'data: [DONE]\n\n';
        return new Response(sse, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
      }),
    );

    const gw = new OpenAiAiGateway(env, new SimpleAiGateway());
    const result = await gw.assess({
      requestId: 'req-assess-1',
      sessionId: 'ses-1',
      caseProfile: MINH_ANH_CASE.profile,
      rubric: { skills: [], levels: [1, 2, 3, 4] },
      activity: 'COUNSELING' as const,
      barem: RUBRIC,
      transcript: [
        { seq: 1, speaker: 'CLIENT', content: MINH_ANH_CASE.profile.opening.text },
        { seq: 2, speaker: 'STUDENT', content: 'Em có thể kể thêm điều gì làm em căng thẳng nhất không?' },
      ],
    });

    for (const code of BAREM_CRITERION_CODES) expect(sentAssessmentPrompt).toContain(code);
    expect(result.rubricEvaluation?.rubricVersion).toBe(BAREM_VERSION);
    expect(result.rubricEvaluation?.criteria).toHaveLength(18);
    expect(result.usage).toEqual({ model: 'xgeni-router/gpt-6-luna', inputTokens: 1200, outputTokens: 800 });

    // Nếu LLM trả thiếu tiêu chí -> bắt buộc báo lỗi retryable, không âm thầm chấp nhận
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify({ ...fullPayload, criteria: fullPayload.criteria.slice(0, 5) }) } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );
    const err = await gw
      .assess({
        requestId: 'req-assess-2',
        sessionId: 'ses-1',
        caseProfile: MINH_ANH_CASE.profile,
        rubric: { skills: [], levels: [1, 2, 3, 4] },
        activity: 'COUNSELING' as const,
      barem: RUBRIC,
        transcript: [{ seq: 2, speaker: 'STUDENT', content: 'Chào em.' }],
      })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiServiceError);
    expect((err as AiServiceError).retryable).toBe(true);
  });

  it('gửi bản ghi tới Groq Whisper riêng (whisper-large-v3-turbo), đọc duration và độ tin cậy từ verbose_json', async () => {
    const env = loadEnv({
      DATABASE_URL: 'postgresql://test',
      AI_PROVIDER: 'http',
      AI_PROTOCOL: 'openai',
      AI_BASE_URL: 'http://llm.test/v1',
      AI_API_KEY: 'llm-key',
      AI_MODEL: 'xgeni-router/gpt-6-luna',
      STT_BASE_URL: 'https://api.groq.com/openai/v1',
      STT_API_KEY: 'groq-test-key',
    });

    let sentUrl = '';
    let sentAuth = '';
    let sentModel = '';
    let sentLang = '';
    let sentFormat = '';
    let sentFilename = '';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: unknown, init?: RequestInit) => {
        sentUrl = String(url);
        sentAuth = ((init?.headers ?? {}) as Record<string, string>).Authorization ?? '';
        if (sentUrl.endsWith('/audio/transcriptions')) {
          const form = init?.body as FormData;
          sentModel = String(form.get('model') ?? '');
          sentLang = String(form.get('language') ?? '');
          sentFormat = String(form.get('response_format') ?? '');
          const file = form.get('file') as File | null;
          sentFilename = file?.name ?? '';
          return new Response(
            JSON.stringify({
              text: 'Chào em, hôm nay em thấy thế nào?',
              duration: 4.2,
              segments: [{ avg_logprob: -0.12 }, { avg_logprob: -0.08 }],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ data: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }),
    );

    const gw = new OpenAiAiGateway(env, new SimpleAiGateway());
    const result = await gw.transcribe({
      requestId: 'stt-1',
      sessionId: 'ses-1',
      audio: Buffer.from('fake-audio'),
      mimeType: 'audio/mp4',
    });

    expect(sentUrl).toBe('https://api.groq.com/openai/v1/audio/transcriptions');
    expect(sentAuth).toBe('Bearer groq-test-key');
    expect(sentModel).toBe('whisper-large-v3-turbo');
    expect(sentLang).toBe('vi');
    expect(sentFormat).toBe('verbose_json');
    expect(sentFilename).toBe('audio.m4a');
    expect(result.text).toBe('Chào em, hôm nay em thấy thế nào?');
    expect(result.durationSeconds).toBe(4.2);
    expect(result.confidence).toBeCloseTo(Math.exp(-0.1), 2);
    expect(result.usage?.model).toBe('whisper-large-v3-turbo');

    const health = await gw.sttHealth();
    expect(health).toEqual({ status: 'ok', version: 'openai-compatible-stt', model: 'whisper-large-v3-turbo' });
  });
});
