'use client';

import { useEffect } from 'react';
import { pagePattern, type ClientMetricInput } from '@lab-fourt/shared';
import { api } from './api';

// Số đo tốc độ ẩn danh, chỉ gửi về máy chủ của đơn vị (không dịch vụ bên ngoài). Lỗi gửi được bỏ qua.

const mobile = () => window.matchMedia('(pointer: coarse)').matches && window.innerWidth < 900;

export const sendMetric = (metric: Omit<ClientMetricInput, 'page' | 'cores' | 'mobile'>) => {
  void api<void>('/metrics', {
    method: 'POST',
    body: {
      ...metric,
      page: pagePattern(window.location.pathname),
      cores: navigator.hardwareConcurrency || null,
      mobile: mobile(),
    } satisfies ClientMetricInput,
  }).catch(() => undefined);
};

/** Lần đứng hình dài nhất kể từ `since` (mốc performance.now). null là trình duyệt không đo được. */
export const watchFreeze = (since = 0) => {
  if (typeof PerformanceObserver === 'undefined' || !PerformanceObserver.supportedEntryTypes?.includes('longtask')) return { stop: () => null };
  let worst = 0;
  const take = (list: PerformanceEntry[]) => list.forEach((e) => { if (e.startTime + e.duration >= since) worst = Math.max(worst, e.duration); });
  const observer = new PerformanceObserver((l) => take(l.getEntries()));
  observer.observe({ type: 'longtask', buffered: true });
  return { stop: () => { take(observer.takeRecords()); observer.disconnect(); return Math.min(600_000, Math.round(worst)); } };
};

let measured = false;
/** Đo một lần cho mỗi lượt tải trang: lúc nội dung lớn nhất hiện ra và lần đứng hình dài nhất trong vài giây đầu */
export const usePageMetric = (enabled: boolean) => {
  useEffect(() => {
    if (!enabled || measured || typeof PerformanceObserver === 'undefined') return;
    // Tab mở ngầm bị trình duyệt làm chậm, số đo không phản ánh tốc độ thật
    if (document.visibilityState !== 'visible' || !PerformanceObserver.supportedEntryTypes?.includes('largest-contentful-paint')) return;
    let paint = 0;
    const observer = new PerformanceObserver((l) => l.getEntries().forEach((e) => { paint = Math.max(paint, e.startTime); }));
    observer.observe({ type: 'largest-contentful-paint', buffered: true });
    const freeze = watchFreeze();
    const page = window.location.pathname;
    const timer = window.setTimeout(() => {
      measured = true;
      observer.disconnect();
      const freezeMs = freeze.stop();
      if (paint > 0 && window.location.pathname === page) sendMetric({ kind: 'PAGE', readyMs: Math.min(600_000, Math.round(paint)), freezeMs });
    }, 5000);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      freeze.stop();
    };
  }, [enabled]);
};
