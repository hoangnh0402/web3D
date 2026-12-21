'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiRequestError } from '@/lib/api';
import { synthesizeMessage } from '@/lib/sessions';

const MUTE_KEY = 'lf.room.ttsMuted';

/**
 * Phát giọng nói nhân vật (Google Chirp 3 HD) cho từng lượt AI trả lời:
 * - Tự phát câu trả lời mới (khi chưa tắt tiếng), hỗ trợ Dừng, Phát lại và Tắt tiếng.
 * - Lưu bộ đệm Blob URL theo số lượt ngay trên trình duyệt để bấm Phát lại không gọi lại API.
 * - Đo cường độ âm thanh thời gian thực (0..1) qua Web Audio AnalyserNode vào ref `speechLevelRef`
 *   để điều khiển miệng nhân vật 3D mà không gây render lại React mỗi khung hình.
 */
export const useSpeechPlayer = (sessionId: string, enabled: boolean) => {
  const [muted, setMuted] = useState(false);
  const [loadingSeq, setLoadingSeq] = useState<number | null>(null);
  const [playingSeq, setPlayingSeq] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mutedRef = useRef(false);
  const speechLevelRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const samplesRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const rafRef = useRef<number>(0);
  const abortRef = useRef<AbortController | null>(null);
  const urlsRef = useRef<Map<number, string>>(new Map());
  const activeRunRef = useRef(0);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(MUTE_KEY) === '1';
      mutedRef.current = saved;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- đọc tùy chọn tắt tiếng từ trình duyệt sau khi mount
      setMuted(saved);
    } catch {
      // Bỏ qua nếu trình duyệt chặn bộ nhớ cục bộ
    }
  }, []);

  const stopMeter = useCallback(() => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    speechLevelRef.current = null;
  }, []);

  const ensureAudio = useCallback(() => {
    if (audioRef.current) return audioRef.current;
    const el = new Audio();
    el.preload = 'auto';
    audioRef.current = el;
    // Gắn AnalyserNode một lần duy nhất cho phần tử audio này để đo cường độ giọng nói
    if (typeof window !== 'undefined' && typeof window.AudioContext !== 'undefined') {
      try {
        const ctx = new window.AudioContext();
        const source = ctx.createMediaElementSource(el);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.65;
        source.connect(analyser);
        analyser.connect(ctx.destination);
        ctxRef.current = ctx;
        analyserRef.current = analyser;
        samplesRef.current = new Uint8Array(new ArrayBuffer(analyser.fftSize));
      } catch {
        // Thiết bị không hỗ trợ Web Audio: vẫn phát âm thanh bình thường, không đồng bộ cường độ
      }
    }
    return el;
  }, []);

  const startMeter = useCallback(() => {
    stopMeter();
    const analyser = analyserRef.current;
    const samples = samplesRef.current;
    if (!analyser || !samples) return;
    let smoothed = 0;
    const tick = () => {
      const el = audioRef.current;
      if (!el || el.paused || el.ended) {
        speechLevelRef.current = null;
        rafRef.current = 0;
        return;
      }
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (let i = 0; i < samples.length; i++) {
        const v = (samples[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / samples.length);
      const normalized = Math.min(1, Math.max(0, (rms - 0.012) * 4.5));
      smoothed += (normalized - smoothed) * 0.45;
      speechLevelRef.current = smoothed;
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
  }, [stopMeter]);

  /** Gọi trong sự kiện bấm của người dùng để mở khóa AudioContext theo chính sách trình duyệt */
  const unlock = useCallback(() => {
    if (!enabled) return;
    ensureAudio();
    if (ctxRef.current?.state === 'suspended') {
      void ctxRef.current.resume().catch(() => undefined);
    }
  }, [enabled, ensureAudio]);

  const stop = useCallback(() => {
    activeRunRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    stopMeter();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setLoadingSeq(null);
    setPlayingSeq(null);
  }, [stopMeter]);

  const play = useCallback(
    async (seq: number, options: { auto?: boolean } = {}) => {
      if (!enabled) return;
      if (options.auto && mutedRef.current) return;

      stop();
      const runId = activeRunRef.current;
      setError(null);

      let url = urlsRef.current.get(seq);
      if (!url) {
        const controller = new AbortController();
        abortRef.current = controller;
        setLoadingSeq(seq);
        try {
          const blob = await synthesizeMessage(sessionId, seq, controller.signal);
          if (activeRunRef.current !== runId) return;
          url = URL.createObjectURL(blob);
          urlsRef.current.set(seq, url);
        } catch (err) {
          if (activeRunRef.current !== runId || controller.signal.aborted) return;
          setError(
            err instanceof ApiRequestError
              ? err.message
              : 'Chưa tạo được giọng nói lúc này. Nội dung câu trả lời vẫn hiển thị trên màn hình.',
          );
          return;
        } finally {
          if (activeRunRef.current === runId) {
            abortRef.current = null;
            setLoadingSeq(null);
          }
        }
      }

      if (activeRunRef.current !== runId) return;
      const el = ensureAudio();
      if (ctxRef.current?.state === 'suspended') {
        await ctxRef.current.resume().catch(() => undefined);
      }
      el.src = url;
      el.onended = () => {
        if (activeRunRef.current !== runId) return;
        stopMeter();
        setPlayingSeq(null);
      };
      el.onerror = () => {
        if (activeRunRef.current !== runId) return;
        stopMeter();
        setPlayingSeq(null);
        setError('Không phát được âm thanh trên thiết bị này. Nội dung câu trả lời vẫn hiển thị trên màn hình.');
      };

      try {
        setPlayingSeq(seq);
        await el.play();
        if (activeRunRef.current !== runId) {
          el.pause();
          return;
        }
        startMeter();
      } catch (err) {
        if (activeRunRef.current !== runId) return;
        stopMeter();
        setPlayingSeq(null);
        if (err instanceof DOMException && err.name === 'NotAllowedError') {
          setError('Trình duyệt tạm chặn tự phát âm thanh. Bấm biểu tượng loa ở tin nhắn để nghe.');
        } else {
          setError('Không phát được âm thanh lúc này. Nội dung câu trả lời vẫn hiển thị trên màn hình.');
        }
      }
    },
    [enabled, ensureAudio, sessionId, startMeter, stop, stopMeter],
  );

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      mutedRef.current = next;
      try {
        localStorage.setItem(MUTE_KEY, next ? '1' : '0');
      } catch {
        // Bỏ qua lỗi bộ nhớ cục bộ
      }
      if (next) stop();
      return next;
    });
  }, [stop]);

  const clearError = useCallback(() => setError(null), []);

  useEffect(() => {
    const urls = urlsRef.current;
    return () => {
      stop();
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
      void ctxRef.current?.close().catch(() => undefined);
      ctxRef.current = null;
      analyserRef.current = null;
      audioRef.current = null;
    };
  }, [sessionId, stop]);

  return {
    muted,
    loadingSeq,
    playingSeq,
    error,
    speechLevelRef,
    play,
    stop,
    toggleMute,
    unlock,
    clearError,
  };
};
