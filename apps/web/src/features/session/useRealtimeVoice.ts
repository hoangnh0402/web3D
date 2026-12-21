'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiRequestError } from '@/lib/api';
import { createRealtimeSpeechToken, reportRealtimeSpeechUsage } from '@/lib/sessions';
import type { MicProblem } from './useRecorder';

export interface RealtimeUtterance {
  text: string;
  confidence?: number;
  durationSeconds: number;
  model: string;
}

const TARGET_SAMPLE_RATE = 16_000;
const CHUNK_SAMPLES = 1_600; // 100ms ở 16kHz (3.200 byte Int16)
const KEEPALIVE_INTERVAL_MS = 8_000;
const RESUME_GUARD_MS = 280;

/** Worklet nội tuyến chạy ngoài luồng UI: hạ mẫu xuống 16kHz và đóng gói PCM 16-bit gửi về luồng chính */
const PCM_WORKLET_CODE = `
class Pcm16Downsampler extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / ${TARGET_SAMPLE_RATE};
    this.pos = 0;
    this.buf = new Int16Array(${CHUNK_SAMPLES});
    this.len = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch || !ch.length) return true;
    while (this.pos < ch.length) {
      const idx = Math.floor(this.pos);
      const frac = this.pos - idx;
      const s0 = ch[idx] || 0;
      const s1 = idx + 1 < ch.length ? ch[idx + 1] : s0;
      const sample = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
      this.buf[this.len++] = sample < 0 ? sample * 32768 : sample * 32767;
      if (this.len >= ${CHUNK_SAMPLES}) {
        const out = this.buf.slice(0);
        this.port.postMessage(out.buffer, [out.buffer]);
        this.len = 0;
      }
      this.pos += this.ratio;
    }
    this.pos -= ch.length;
    return true;
  }
}
registerProcessor('pcm16-downsampler', Pcm16Downsampler);
`;

const downsampleBuffer = (input: Float32Array, fromRate: number): ArrayBuffer => {
  if (fromRate === TARGET_SAMPLE_RATE) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 32768 : s * 32767;
    }
    return out.buffer;
  }
  const ratio = fromRate / TARGET_SAMPLE_RATE;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const src = i * ratio;
    const idx = Math.floor(src);
    const frac = src - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[idx + 1] ?? s0;
    const sample = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
    out[i] = sample < 0 ? sample * 32768 : sample * 32767;
  }
  return out.buffer;
};

/**
 * Trò chuyện giọng nói thời gian thực (Soniox WebSocket `stt-rt-v6`):
 * - Truyền thẳng PCM 16kHz từ micro tới Soniox bằng khóa tạm thời do backend cấp.
 * - Hiện chữ tiếng Việt trực tiếp khi người dùng đang nói.
 * - Tự động nhận biết kết thúc câu (`<end>`) và gọi `onUtterance` để gửi ngay (không cần bấm nút Gửi).
 * - Khi `paused` = true (AI đang suy nghĩ hoặc nhân vật đang nói TTS), tạm ngừng gửi âm thanh micro để tránh
 *   vọng tiếng và không tốn cước STT, đồng thời gửi `keepalive` giữ kết nối ấm (0ms tiếp tục nghe).
 */
export const useRealtimeVoice = (
  sessionId: string,
  enabled: boolean,
  paused: boolean,
  onUtterance: (utterance: RealtimeUtterance) => void,
) => {
  const [active, setActive] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [rawLiveText, setRawLiveText] = useState('');
  const [problem, setProblem] = useState<MicProblem>(null);
  const [error, setError] = useState<string | null>(null);

  const activeRef = useRef(false);
  const pausedRef = useRef(paused);
  const acceptingRef = useRef(!paused);
  const openSocketRef = useRef<() => Promise<void>>(async () => undefined);
  const resumeTimerRef = useRef<number | undefined>(undefined);
  const keepaliveTimerRef = useRef<number | undefined>(undefined);
  const reconnectTimerRef = useRef<number | undefined>(undefined);
  const flushFallbackTimerRef = useRef<number | undefined>(undefined);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const nodeRef = useRef<AudioNode | null>(null);
  const workletUrlRef = useRef<string | null>(null);

  const modelRef = useRef('stt-rt-v6');
  const finalTokensRef = useRef<{ text: string; confidence?: number }[]>([]);
  const provisionalRef = useRef('');
  const streamedBytesRef = useRef(0);
  const onUtteranceRef = useRef(onUtterance);
  useEffect(() => {
    onUtteranceRef.current = onUtterance;
  });

  const clearBuffersOnly = useCallback(() => {
    finalTokensRef.current = [];
    provisionalRef.current = '';
    streamedBytesRef.current = 0;
  }, []);

  const resetTranscriptBuffers = useCallback(() => {
    clearBuffersOnly();
    setRawLiveText('');
  }, [clearBuffersOnly]);

  const emitPendingUtterance = useCallback(
    (includeProvisional = false) => {
      window.clearTimeout(flushFallbackTimerRef.current);
      const finalPart = finalTokensRef.current.map((t) => t.text).join('');
      const raw = includeProvisional ? `${finalPart}${provisionalRef.current}` : finalPart;
      const text = raw.trim();
      const confs = finalTokensRef.current
        .map((t) => t.confidence)
        .filter((c): c is number => typeof c === 'number' && Number.isFinite(c));
      const confidence = confs.length
        ? Math.max(0, Math.min(1, Number((confs.reduce((a, b) => a + b, 0) / confs.length).toFixed(3))))
        : undefined;
      const durationSeconds = Number((streamedBytesRef.current / (TARGET_SAMPLE_RATE * 2)).toFixed(2));
      resetTranscriptBuffers();
      if (!text) return;
      if (durationSeconds > 0.2) void reportRealtimeSpeechUsage(sessionId, durationSeconds, modelRef.current);
      onUtteranceRef.current({ text, confidence, durationSeconds, model: modelRef.current });
    },
    [resetTranscriptBuffers, sessionId],
  );

  // Đồng bộ trạng thái tạm dừng (AI đang trả lời / nhân vật đang phát giọng) để chống vọng tiếng loa
  useEffect(() => {
    pausedRef.current = paused;
    window.clearTimeout(resumeTimerRef.current);
    if (paused) {
      acceptingRef.current = false;
      clearBuffersOnly();
    } else if (activeRef.current) {
      resumeTimerRef.current = window.setTimeout(() => {
        if (activeRef.current && !pausedRef.current) acceptingRef.current = true;
      }, RESUME_GUARD_MS);
    }
  }, [clearBuffersOnly, paused]);

  const closeSocket = useCallback((graceful: boolean) => {
    window.clearInterval(keepaliveTimerRef.current);
    window.clearTimeout(reconnectTimerRef.current);
    window.clearTimeout(flushFallbackTimerRef.current);
    const ws = wsRef.current;
    wsRef.current = null;
    if (!ws) return;
    ws.onopen = null;
    ws.onmessage = null;
    ws.onerror = null;
    ws.onclose = null;
    try {
      if (graceful && ws.readyState === WebSocket.OPEN) ws.send('');
      ws.close();
    } catch {
      // Bỏ qua lỗi khi đóng socket
    }
  }, []);

  const stopAudio = useCallback(() => {
    if (nodeRef.current) {
      try {
        nodeRef.current.disconnect();
      } catch {
        // Bỏ qua
      }
      nodeRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (ctxRef.current) {
      void ctxRef.current.close().catch(() => undefined);
      ctxRef.current = null;
    }
    if (workletUrlRef.current) {
      URL.revokeObjectURL(workletUrlRef.current);
      workletUrlRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    activeRef.current = false;
    acceptingRef.current = false;
    window.clearTimeout(resumeTimerRef.current);
    closeSocket(true);
    stopAudio();
    resetTranscriptBuffers();
    setConnecting(false);
    setActive(false);
  }, [closeSocket, resetTranscriptBuffers, stopAudio]);

  const openSocket = useCallback(async () => {
    if (!activeRef.current) return;
    closeSocket(false);
    setConnecting(true);
    try {
      const token = await createRealtimeSpeechToken(sessionId);
      if (!activeRef.current) return;
      modelRef.current = token.model;
      const ws = new WebSocket(token.wsUrl, ['soniox-api-key', token.apiKey]);
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      ws.onopen = () => {
        if (!activeRef.current || wsRef.current !== ws) {
          ws.close();
          return;
        }
        ws.send(
          JSON.stringify({
            model: token.model,
            audio_format: 'pcm_s16le',
            sample_rate: TARGET_SAMPLE_RATE,
            num_channels: 1,
            language_hints: [token.language || 'vi'],
            enable_endpoint_detection: true,
            max_endpoint_delay_ms: 1100,
          }),
        );
        setConnecting(false);
        setError(null);
        // Giữ kết nối ấm trong lúc AI/TTS đang nói mà không phải truyền âm thanh rác
        keepaliveTimerRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN && !acceptingRef.current) {
            ws.send(JSON.stringify({ type: 'keepalive' }));
          }
        }, KEEPALIVE_INTERVAL_MS);
      };

      ws.onmessage = (ev) => {
        if (!activeRef.current || wsRef.current !== ws) return;
        let msg: {
          error_code?: number;
          error_message?: string;
          finished?: boolean;
          tokens?: { text?: string; is_final?: boolean; confidence?: number }[];
        };
        try {
          msg = JSON.parse(String(ev.data)) as typeof msg;
        } catch {
          return;
        }
        if (msg.error_code) {
          setError('Kênh nhận diện giọng nói trực tiếp bị gián đoạn, đang thử kết nối lại...');
          closeSocket(false);
          if (activeRef.current) {
            reconnectTimerRef.current = window.setTimeout(() => void openSocketRef.current(), 900);
          }
          return;
        }
        if (!acceptingRef.current) return;

        let provisional = '';
        let endpointHit = false;
        for (const tok of msg.tokens ?? []) {
          const text = tok.text ?? '';
          if (text === '<end>' || text === '<fin>') {
            endpointHit = true;
            continue;
          }
          if (tok.is_final) {
            finalTokensRef.current.push({ text, confidence: tok.confidence });
          } else {
            provisional += text;
          }
        }
        provisionalRef.current = provisional;
        const preview = `${finalTokensRef.current.map((t) => t.text).join('')}${provisional}`.trim();
        setRawLiveText(preview);

        if (endpointHit) {
          emitPendingUtterance(false);
        }
      };

      ws.onerror = () => {
        if (!activeRef.current || wsRef.current !== ws) return;
        setError('Kết nối giọng nói trực tiếp gặp sự cố, đang thử kết nối lại...');
      };

      ws.onclose = () => {
        if (wsRef.current !== ws) return;
        window.clearInterval(keepaliveTimerRef.current);
        wsRef.current = null;
        if (activeRef.current) {
          setConnecting(true);
          reconnectTimerRef.current = window.setTimeout(() => void openSocketRef.current(), 700);
        }
      };
    } catch (err) {
      if (!activeRef.current) return;
      setConnecting(false);
      setError(
        err instanceof ApiRequestError
          ? err.message
          : 'Không mở được kênh giọng nói trực tiếp. Bạn vẫn có thể ghi âm thường hoặc nhập văn bản.',
      );
      stop();
    }
  }, [closeSocket, emitPendingUtterance, sessionId, stop]);

  useEffect(() => {
    openSocketRef.current = openSocket;
  }, [openSocket]);

  const start = useCallback(async () => {
    if (!enabled) return;
    if (!window.isSecureContext) {
      setProblem('insecure');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined') {
      setProblem('unavailable');
      return;
    }
    setProblem(null);
    setError(null);
    resetTranscriptBuffers();

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
    } catch (err) {
      setProblem(err instanceof DOMException && err.name === 'NotFoundError' ? 'unavailable' : 'denied');
      return;
    }

    streamRef.current = stream;
    const ctx = new AudioContext({ sampleRate: TARGET_SAMPLE_RATE });
    ctxRef.current = ctx;
    if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);

    const source = ctx.createMediaStreamSource(stream);
    const sendChunk = (buf: ArrayBuffer) => {
      const ws = wsRef.current;
      if (!activeRef.current || !acceptingRef.current || !ws || ws.readyState !== WebSocket.OPEN) return;
      streamedBytesRef.current += buf.byteLength;
      ws.send(buf);
    };

    try {
      if (ctx.audioWorklet) {
        const blob = new Blob([PCM_WORKLET_CODE], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        workletUrlRef.current = url;
        await ctx.audioWorklet.addModule(url);
        const worklet = new AudioWorkletNode(ctx, 'pcm16-downsampler');
        worklet.port.onmessage = (e) => {
          if (e.data instanceof ArrayBuffer) sendChunk(e.data);
        };
        source.connect(worklet);
        nodeRef.current = worklet;
      } else {
        throw new Error('no-worklet');
      }
    } catch {
      // Dự phòng cho trình duyệt chưa hỗ trợ AudioWorklet từ Blob URL
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      proc.onaudioprocess = (ev) => {
        const buf = downsampleBuffer(ev.inputBuffer.getChannelData(0), ctx.sampleRate);
        sendChunk(buf);
      };
      source.connect(proc);
      proc.connect(ctx.destination);
      nodeRef.current = proc;
    }

    activeRef.current = true;
    acceptingRef.current = !pausedRef.current;
    setActive(true);
    await openSocket();
  }, [enabled, openSocket, resetTranscriptBuffers]);

  /** Gửi ngay phần đang nói mà không chờ hết khoảng lặng nhận diện kết thúc câu */
  const flushNow = useCallback(() => {
    if (!activeRef.current) return;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'finalize' }));
      // Dự phòng nếu chưa nhận <fin> sau 450ms thì gửi luôn phần chữ hiện có
      window.clearTimeout(flushFallbackTimerRef.current);
      flushFallbackTimerRef.current = window.setTimeout(() => emitPendingUtterance(true), 450);
    } else {
      emitPendingUtterance(true);
    }
  }, [emitPendingUtterance]);

  const clearError = useCallback(() => setError(null), []);

  useEffect(() => () => stop(), [stop]);

  return {
    active,
    connecting,
    liveText: paused ? '' : rawLiveText,
    problem,
    error,
    start,
    stop,
    flushNow,
    clearError,
  };
};
