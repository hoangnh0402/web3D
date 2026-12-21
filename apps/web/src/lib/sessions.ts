'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  Activity,
  CaseDetail,
  CaseSummary,
  MessageDto,
  RenderMode,
  SessionDetail,
  SessionListItem,
  StartSessionInput,
  TurnInput,
} from '@lab-fourt/shared';
import { api, ApiRequestError } from './api';

export const useCases = () => useQuery({ queryKey: ['cases'], queryFn: () => api<CaseSummary[]>('/cases') });

export const useCase = (id: string) => useQuery({ queryKey: ['cases', id], queryFn: () => api<CaseDetail>(`/cases/${id}`) });

export const useActiveSession = () =>
  useQuery({
    queryKey: ['sessions', 'active'],
    queryFn: () => api<{ session: { id: string } | null }>('/sessions/active').then((r) => r.session),
  });

export const useSessions = () => useQuery({ queryKey: ['sessions'], queryFn: () => api<SessionListItem[]>('/sessions') });

export const sessionKey = (id: string) => ['sessions', id] as const;

export const useSession = (id: string) =>
  useQuery({ queryKey: sessionKey(id), queryFn: () => api<SessionDetail>(`/sessions/${id}`), refetchOnWindowFocus: false });

export const useStartSession = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: StartSessionInput) => api<{ id: string }>('/sessions', { method: 'POST', body: input }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['sessions'] }),
  });
};

export const sendTurn = (id: string, turn: TurnInput) => api<MessageDto>(`/sessions/${id}/turns`, { method: 'POST', body: turn });

export const endSession = (id: string) => api<SessionDetail>(`/sessions/${id}/end`, { method: 'POST' });

export const setRenderMode = (id: string, renderMode: RenderMode) =>
  api<void>(`/sessions/${id}`, { method: 'PATCH', body: { renderMode } });

export const transcribe = (id: string, audio: Blob) => {
  const form = new FormData();
  const ext = audio.type.includes('mp4') ? 'mp4' : audio.type.includes('ogg') ? 'ogg' : 'webm';
  form.append('audio', audio, `loi-noi.${ext}`);
  return api<{ text: string; confidence: number | null }>(`/sessions/${id}/speech`, { method: 'POST', body: form });
};

export interface RealtimeSpeechToken {
  apiKey: string;
  wsUrl: string;
  model: string;
  language: string;
  expiresAt: string;
}

/** Lấy khóa tạm thời ngắn hạn để trình duyệt kết nối trực tiếp Soniox Realtime WebSocket STT */
export const createRealtimeSpeechToken = (id: string) =>
  api<RealtimeSpeechToken>(`/sessions/${id}/realtime-speech/token`, { method: 'POST' });

/** Ghi nhận thời lượng âm thanh STT realtime lên máy chủ để thống kê chi phí */
export const reportRealtimeSpeechUsage = (id: string, durationSeconds: number, model: string) =>
  api<void>(`/sessions/${id}/realtime-speech/usage`, { method: 'POST', body: { durationSeconds, model } }).catch(() => undefined);

/** Lấy tệp âm thanh giọng nói nhân vật (Google Chirp 3 HD) cho một lượt trả lời cụ thể */
export const synthesizeMessage = async (id: string, seq: number, signal?: AbortSignal): Promise<Blob> => {
  let res: Response;
  try {
    res = await fetch(`/api/sessions/${id}/messages/${seq}/speech`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'lab-fourt' },
      signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new ApiRequestError(0, 'Không kết nối được máy chủ để tạo giọng nói.');
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new ApiRequestError(res.status, data?.message ?? 'Chưa tạo được giọng nói lúc này. Nội dung vẫn hiển thị trên màn hình.');
  }
  return res.blob();
};

/** Người học tạo lại báo cáo bị lỗi của phiên mình (mục 8.2) */
export const regenerateReport = (id: string) => api<{ status: 'PENDING' }>(`/sessions/${id}/report/regenerate`, { method: 'POST' });

/** Đường dẫn của từng hoạt động; ?hoat-dong=su-pham mở thẳng thư viện tình huống sư phạm */
export const ACTIVITY_PARAM: Record<Activity, string> = { COUNSELING: 'tham-van', PEDAGOGY: 'su-pham' };
export const libraryHref = (activity: Activity) => `/student/cases?hoat-dong=${ACTIVITY_PARAM[activity]}`;

export const DIFFICULTY_LABELS: Record<number, string> = { 1: 'Cơ bản', 2: 'Trung bình', 3: 'Nâng cao' };

export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
