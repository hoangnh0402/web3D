import { Inject, Injectable, Logger } from '@nestjs/common';
import { BAREM_VERSION, deriveLegacySkillLevels } from '@lab-fourt/shared';
import { ENV, type Env } from '../config/env';
import { SimpleAiGateway } from './simple-ai.gateway';
import { buildBaremAssessmentMessages, extractJsonObject, parseMandatoryBaremResponse } from './barem-prompt';
import { buildClientSystemPrompt, deriveClientStateAndEmotion } from './case-guidance';
import {
  buildPedagogyAssessmentMessages,
  buildPedagogySystemPrompt,
  derivePedagogyEmotion,
  isPedagogyProfile,
  parsePedagogyAssessment,
} from './pedagogy-guidance';
import {
  AiServiceError,
  type AiGateway,
  type AiHealth,
  type AssessmentRequest,
  type AssessmentResult,
  type ClientTurnDone,
  type ClientTurnRequest,
  type SttRequest,
  type SttResult,
} from './ai-gateway.types';

type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };
type RecordValue = Record<string, unknown>;

const asRecord = (value: unknown): RecordValue => (value && typeof value === 'object' ? (value as RecordValue) : {});
const textOf = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
/** Nội dung delta phải giữ nguyên khoảng trắng đầu/cuối để ghép token chính xác. */
const deltaTextOf = (value: unknown) => (typeof value === 'string' ? value : '');
const RISK_WORDS = /tự tử|không muốn sống|tự làm hại|kết thúc cuộc sống|chết đi/i;
const waitSignal = (signal?: AbortSignal) => signal?.aborted === true;

/** Adapter cho OpenAI-compatible Chat Completions (XGENI proxy), giữ nguyên hợp đồng AiGateway của web3D. */
@Injectable()
export class OpenAiAiGateway implements AiGateway {
  private readonly logger = new Logger(OpenAiAiGateway.name);
  private readonly base: string;
  private readonly key: string;
  private readonly model: string;
  private readonly sttBase: string;
  private readonly sttKey: string;
  private readonly sttModel: string;
  private readonly sttLanguage: string;

  constructor(@Inject(ENV) env: Env, private readonly local: SimpleAiGateway) {
    this.base = (env.AI_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
    this.key = env.AI_API_KEY ?? '';
    this.model = env.AI_MODEL;
    if (!this.key) throw new Error('AI_PROVIDER=http với AI_PROTOCOL=openai cần AI_API_KEY');
    this.sttBase = (env.STT_BASE_URL ?? this.base).replace(/\/+$/, '');
    this.sttKey = env.STT_API_KEY ?? this.key;
    this.sttModel = env.STT_MODEL ?? (this.sttBase.includes('groq.com') ? 'whisper-large-v3-turbo' : 'whisper-1');
    this.sttLanguage = env.STT_LANGUAGE;
  }

  async clientTurn(req: ClientTurnRequest, onDelta?: (text: string) => void, signal?: AbortSignal): Promise<ClientTurnDone> {
    const history: ChatMessage[] = req.history.map((line) => ({
      role: line.speaker === 'CLIENT' ? 'assistant' : 'user',
      content: line.content,
    }));
    const pedagogy = isPedagogyProfile(req.caseProfile);
    const messages: ChatMessage[] = [
      {
        role: 'system',
        content: pedagogy ? buildPedagogySystemPrompt(req.caseProfile, req.clientState, req.scene) : buildClientSystemPrompt(req.caseProfile, req.clientState),
      },
      ...history,
      { role: 'user', content: req.utterance.content },
    ];
    const body = { model: this.model, messages, stream: true, temperature: 0.7 };
    const res = await this.call(
      '/chat/completions',
      { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' }, body: JSON.stringify(body), signal },
      signal,
    );
    const result = await this.readStream(res, onDelta, signal);
    const student = req.utterance.content;
    const risky = RISK_WORDS.test(student) || RISK_WORDS.test(result.text) || (pedagogy && /đe dọa|dọa đánh|tự hại/i.test(result.text));
    const nextTurn = req.history.filter((line) => line.speaker === 'CLIENT').length + 1;
    const derived = pedagogy
      ? derivePedagogyEmotion(student, result.text, req.clientState, nextTurn, risky)
      : deriveClientStateAndEmotion(student, result.text, req.clientState, nextTurn, risky);
    return {
      text: result.text,
      emotion: derived.emotion,
      clientState: derived.clientState,
      riskFlag: risky ? { level: 'HIGH', reason: 'Hội thoại xuất hiện tín hiệu liên quan tới nguy cơ tự hại hoặc không muốn sống' } : null,
      usage: { model: this.model, inputTokens: result.inputTokens, outputTokens: result.outputTokens },
    };
  }

  /**
   * Đánh giá sau phiên bằng LLM thật theo đúng Barem 18 tiêu chí (A/75, B/15, C/10).
   * Dùng stream SSE để tránh lỗi 502 timeout ở proxy khi phản hồi JSON 18 tiêu chí dài; vẫn chấp nhận JSON một lần.
   * Bắt buộc trả đủ toàn bộ 18 tiêu chí; nếu thiếu hoặc sai JSON thì ném lỗi retryable để thử lại.
   */
  async assess(req: AssessmentRequest, signal?: AbortSignal): Promise<AssessmentResult> {
    if (!req.transcript.some((line) => line.speaker === 'STUDENT')) {
      return this.local.assess(req);
    }
    const pedagogy = req.activity === 'PEDAGOGY';
    const messages = pedagogy ? buildPedagogyAssessmentMessages(req) : buildBaremAssessmentMessages(req);
    const body = { model: this.model, messages, stream: true, temperature: 0.2 };
    const res = await this.call(
      '/chat/completions',
      { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream, application/json' }, body: JSON.stringify(body), signal },
      signal,
    );

    let content: string;
    let inputTokens: number | undefined;
    let outputTokens: number | undefined;
    if ((res.headers.get('content-type') ?? '').includes('text/event-stream')) {
      const streamed = await this.readStream(res, undefined, signal);
      content = streamed.text;
      inputTokens = streamed.inputTokens;
      outputTokens = streamed.outputTokens;
    } else {
      let json: RecordValue;
      try {
        json = asRecord(await res.json());
      } catch {
        throw new AiServiceError('OpenAI trả về phản hồi đánh giá không phải JSON', res.status, true);
      }
      const choices = Array.isArray(json.choices) ? json.choices : [];
      content = textOf(asRecord(asRecord(choices[0]).message).content);
      const usage = asRecord(json.usage);
      inputTokens = typeof usage.prompt_tokens === 'number' ? usage.prompt_tokens : undefined;
      outputTokens = typeof usage.completion_tokens === 'number' ? usage.completion_tokens : undefined;
    }
    if (!content) throw new AiServiceError('OpenAI trả về nội dung đánh giá rỗng', res.status, true);

    if (pedagogy) {
      let json: unknown;
      try {
        json = extractJsonObject(content);
      } catch {
        throw new AiServiceError('Phản hồi đánh giá sư phạm không phải JSON', res.status, true);
      }
      return {
        ...parsePedagogyAssessment(json),
        limitationNote: 'Nhận xét của AI chỉ phục vụ luyện tập, không dùng để xếp loại. Giảng viên có thể bổ sung nhận xét chuyên môn.',
        usage: { model: this.model, inputTokens, outputTokens },
      };
    }

    let parsed: ReturnType<typeof parseMandatoryBaremResponse>;
    try {
      parsed = parseMandatoryBaremResponse(content);
    } catch (err) {
      this.logger.warn({ reason: err instanceof Error ? err.message : 'invalid-barem-json' }, 'Phản hồi đánh giá AI chưa đủ 18 tiêu chí barem');
      throw new AiServiceError('Phản hồi đánh giá chưa đủ toàn bộ tiêu chí barem', res.status, true);
    }

    return {
      summary: parsed.summary,
      scores: deriveLegacySkillLevels(parsed.criteria),
      rubricEvaluation: {
        rubricVersion: BAREM_VERSION,
        criteria: parsed.criteria,
        severeWarnings: parsed.severeWarnings,
        reliabilityNote: parsed.reliabilityNote,
      },
      strengths: parsed.strengths,
      improvements: parsed.improvements,
      reflectionQuestions: parsed.reflectionQuestions,
      practiceGoals: parsed.practiceGoals,
      limitationNote:
        parsed.limitationNote ??
        'Điểm AI chỉ là phản hồi học tập tham khảo theo barem mô phỏng; đánh giá chính thức cần giảng viên xem xét và xác nhận.',
      usage: { model: this.model, inputTokens, outputTokens },
    };
  }

  async transcribe(req: SttRequest, signal?: AbortSignal): Promise<SttResult> {
    const ext = req.mimeType.includes('mp4') || req.mimeType.includes('m4a')
      ? 'm4a'
      : req.mimeType.includes('ogg')
        ? 'ogg'
        : req.mimeType.includes('wav')
          ? 'wav'
          : req.mimeType.includes('mpeg')
            ? 'mp3'
            : 'webm';
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(req.audio)], { type: req.mimeType }), `audio.${ext}`);
    form.append('model', this.sttModel);
    form.append('language', this.sttLanguage);
    form.append('response_format', 'verbose_json');
    form.append('temperature', '0');
    const res = await this.callEndpoint(
      this.sttBase,
      this.sttKey,
      '/audio/transcriptions',
      { method: 'POST', headers: { Accept: 'application/json' }, body: form, signal },
      signal,
    );
    const json = asRecord(await res.json());
    const text = textOf(json.text);
    if (!text) throw new AiServiceError('Dịch vụ STT trả về transcript rỗng', res.status, true);
    const durationSeconds = typeof json.duration === 'number' && Number.isFinite(json.duration) ? json.duration : undefined;
    const segments = Array.isArray(json.segments) ? json.segments : [];
    const logProbs = segments
      .map((s) => asRecord(s).avg_logprob)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const confidence = logProbs.length
      ? Math.max(0, Math.min(1, Number(Math.exp(logProbs.reduce((a, b) => a + b, 0) / logProbs.length).toFixed(3))))
      : undefined;
    return {
      text,
      ...(confidence !== undefined ? { confidence } : {}),
      ...(durationSeconds !== undefined ? { durationSeconds } : {}),
      usage: { model: this.sttModel },
    };
  }

  async health(): Promise<AiHealth> {
    try {
      // XGENI proxy exposes the OpenAI-compatible collection endpoint; it does
      // not guarantee the optional /models/:id route.
      const res = await this.call('/models', { method: 'GET', signal: AbortSignal.timeout(5_000) }, AbortSignal.timeout(5_000));
      if (!res.ok) return { status: 'error' };
      return { status: 'ok', version: 'openai-compatible', model: this.model };
    } catch {
      return { status: 'error' };
    }
  }

  async sttHealth(): Promise<AiHealth> {
    if (this.sttBase === this.base && this.sttKey === this.key) return this.health();
    try {
      const timeout = AbortSignal.timeout(5_000);
      const res = await this.callEndpoint(this.sttBase, this.sttKey, '/models', { method: 'GET', signal: timeout }, timeout);
      if (!res.ok) return { status: 'error' };
      return { status: 'ok', version: 'openai-compatible-stt', model: this.sttModel };
    } catch {
      return { status: 'error' };
    }
  }

  private call(path: string, init: RequestInit, signal?: AbortSignal): Promise<Response> {
    return this.callEndpoint(this.base, this.key, path, init, signal);
  }

  private async callEndpoint(base: string, key: string, path: string, init: RequestInit, signal?: AbortSignal): Promise<Response> {
    if (waitSignal(signal)) throw new Error('aborted');
    let res: Response;
    try {
      res = await fetch(`${base}${path}`, { ...init, headers: { ...init.headers, Authorization: `Bearer ${key}` } });
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new AiServiceError(`Không kết nối được dịch vụ tại ${path}`, null, true);
    }
    if (res.ok) return res;
    await res.body?.cancel().catch(() => undefined);
    const retryable = res.status === 408 || res.status === 429 || res.status >= 500;
    if (res.status === 401 || res.status === 403) this.logger.error({ path, status: res.status }, 'Dịch vụ AI/STT từ chối API key');
    throw new AiServiceError(`Dịch vụ AI/STT trả lỗi (${res.status})`, res.status, retryable);
  }

  private async readStream(res: Response, onDelta?: (text: string) => void, signal?: AbortSignal) {
    if (!res.body) throw new AiServiceError('OpenAI không trả về luồng', res.status, true);
    const decoder = new TextDecoder();
    let buffer = '';
    let text = '';
    let inputTokens: number | undefined;
    let outputTokens: number | undefined;
    for await (const chunk of res.body) {
      if (waitSignal(signal)) throw new Error('aborted');
      buffer += decoder.decode(chunk, { stream: true }).replace(/\r\n?/g, '\n');
      let end: number;
      while ((end = buffer.indexOf('\n\n')) >= 0) {
        const event = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const data = event
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trim())
          .join('');
        if (!data || data === '[DONE]') continue;
        let parsed: RecordValue;
        try {
          parsed = JSON.parse(data) as RecordValue;
        } catch {
          throw new AiServiceError('OpenAI trả về SSE sai cấu trúc', res.status, true);
        }
        const choices = Array.isArray(parsed.choices) ? parsed.choices : [];
        const delta = deltaTextOf(asRecord(choices[0]).delta && asRecord(asRecord(choices[0]).delta).content);
        if (delta) {
          text += delta;
          onDelta?.(delta);
        }
        const usage = asRecord(parsed.usage);
        if (typeof usage.prompt_tokens === 'number') inputTokens = usage.prompt_tokens;
        if (typeof usage.completion_tokens === 'number') outputTokens = usage.completion_tokens;
      }
    }
    if (!text.trim()) throw new AiServiceError('OpenAI trả về nội dung rỗng', res.status, true);
    return { text: text.trim(), inputTokens, outputTokens };
  }
}
