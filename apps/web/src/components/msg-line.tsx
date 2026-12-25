'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { Loader2, Mic, Square, Volume2 } from 'lucide-react';
import type { MessageDto } from '@lab-fourt/shared';
import { fmtTime } from '@/lib/sessions';

/** Ngưỡng độ tin cậy nhận dạng thấp, cần xem xét thận trọng (FR-RPT-09) */
export const LOW_CONFIDENCE = 0.8;

export interface MessageAudioControl {
  playing: boolean;
  loading: boolean;
  onToggle: () => void;
}

/**
 * Một lượt trong hội thoại. Nội dung hiển thị dạng văn bản thuần, React tự thoát ký tự HTML (NFR-SEC-09).
 * Lời người học và lời nhân vật phân biệt bằng vị trí, màu và nhãn vai (FR-CONV-07).
 * Phòng sư phạm: lượt diễn ra khi trao đổi riêng có thêm nhãn, không chỉ dựa vào màu.
 * focus: cuộn tới và làm nổi lượt được trích làm dẫn chứng (FR-RPT-05).
 */
export const MsgLine = ({
  m,
  clientName,
  you = 'Bạn',
  focus,
  audio,
  text,
  children,
}: {
  m: MessageDto;
  clientName: string;
  you?: string;
  focus?: boolean;
  audio?: MessageAudioControl;
  /** Lời nói đã tô sáng đoạn được trích; bỏ trống thì hiện nguyên văn */
  text?: ReactNode;
  /** Chú thích đặt ngay dưới lời nói */
  children?: ReactNode;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus) ref.current?.scrollIntoView({ block: 'center' });
  }, [focus]);
  return (
    <div ref={ref} id={`luot-${m.seq}`} className={`msg ${m.speaker === 'STUDENT' ? 'student' : 'client'} ${focus ? 'focus' : ''}`}>
      <div className="who-line">
        <span className="num">Lượt {m.seq}</span>
        <span>{m.speaker === 'STUDENT' ? you : clientName}</span>
        <span className="num">{fmtTime(m.createdAt)}</span>
        {m.setting === 'PRIVATE' && <span className="where">Trao đổi riêng</span>}
        {m.inputMode === 'VOICE' && <Mic size={12} aria-label="Nhập bằng giọng nói" />}
        {m.sttEdited && <span>đã sửa</span>}
        {m.sttConfidence !== null && m.sttConfidence < LOW_CONFIDENCE && <span className="badge warn">Độ tin cậy thấp</span>}
        {audio && m.speaker === 'CLIENT' && (
          <button
            type="button"
            className={`msg-audio-btn ${audio.playing ? 'playing' : ''}`}
            aria-label={audio.playing ? 'Dừng phát giọng nói' : audio.loading ? 'Đang tạo giọng nói' : 'Phát lại giọng nói'}
            disabled={audio.loading}
            onClick={audio.onToggle}
          >
            {audio.loading ? (
              <Loader2 size={12} aria-hidden style={{ animation: 'spin 1s linear infinite' }} />
            ) : audio.playing ? (
              <Square size={11} aria-hidden />
            ) : (
              <Volume2 size={13} aria-hidden />
            )}
            <span>{audio.playing ? 'Dừng' : audio.loading ? 'Đang tạo...' : 'Nghe'}</span>
          </button>
        )}
      </div>
      <div className="text">{text ?? m.content}</div>
      {children}
    </div>
  );
};
